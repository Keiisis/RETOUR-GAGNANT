// ══════════════════════════════════════════════════════════════
//  SÉJOURS ÉVÉNEMENTIELS — phase 2 : paiement, justificatif, montées
//  (SERVEUR uniquement : HMAC, base, e-mail).
//
//  Parcours, calqué sur les billets d'événement :
//   1. /api/sejours/[slug]/reservation crée la réservation
//      « attente_paiement » sous le verrou, puis la commande `orders`
//      (shipping_zone = 'sejour') dont le montant est RELU dans la
//      réservation en base ;
//   2. le navigateur encaisse avec l'order_id (Kkiapay, FedaPay, Stripe,
//      PayPal) ; /api/checkout/verify et les webhooks marquent la
//      commande payée puis appellent confirmerPaiementSejour ;
//   3. confirmerPaiementSejour passe la réservation à « payee » par un
//      UPDATE conditionnel (idempotent) et envoie le justificatif.
//
//  QR : un pass par personne, `SEJ-XXXXXXXXXXXX-n-SIGNATURE`, signé en
//  HMAC-SHA256 avec TICKET_HMAC_SECRET (le secret des billets). Sans ce
//  secret, rien n'est signé : pas de secret de repli dans le code.
// ══════════════════════════════════════════════════════════════
import crypto from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail, emailInfoCard, getEmailConfig, type EmailAttachment } from '@/lib/email'
import { sendWhatsAppNotification } from '@/lib/whatsapp'
import { qrDataUri } from '@/lib/event-tickets'
import { avecVerrou, stockageSupabase } from '@/lib/sejours-verrou'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { chargerOffreInterne } from '@/lib/sejours-serveur'
import {
    LIBELLES_TYPE_OPTION, estExpiree, monteLe, passagersNavette, verifierCapacites,
    type LigneOption, type SejourDepart, type SejourReservation, type SensDepart, type StatutReservation, type TypeOption,
} from '@/lib/sejours'

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'

/** Moyens de paiement acceptés pour un séjour (ceux du module événements). */
export const METHODES_SEJOUR = ['kkiapay', 'fedapay', 'stripe', 'paypal'] as const
/** Marque d'une commande de séjour dans `orders.shipping_zone`. */
export const ZONE_COMMANDE_SEJOUR = 'sejour'

type Ko = { ok: false; erreur: string; statut: number }
const ko = (erreur: string, statut: number): Ko => ({ ok: false, erreur, statut })

// ─── Signature ────────────────────────────────────────────────

function secret(): string {
    const s = process.env.TICKET_HMAC_SECRET
    if (!s) throw new Error('TICKET_HMAC_SECRET absent : justificatifs de séjour impossibles à signer.')
    return s
}

const hmac = (texte: string) => crypto.createHmac('sha256', secret()).update(texte).digest('hex').toUpperCase()

function egal(a: string, b: string): boolean {
    const x = Buffer.from(a)
    const y = Buffer.from(b)
    return x.length === y.length && crypto.timingSafeEqual(x, y)
}

const RE_PASS = /^(SEJ-[0-9A-F]{12})-([1-9]\d{0,2})-([0-9A-F]{16})$/

/** Contenu du QR d'un passager : lisible, assez court pour être saisi à la main. */
export function signerPass(code: string, passager: number): string {
    return `${code}-${passager}-${hmac(`sejour-pass|${code}|${passager}`).slice(0, 16)}`
}

/** Vérifie un pass scanné ou saisi. null si le format ou la signature est faux. */
export function lirePass(brut: string): { code: string; passager: number } | null {
    const m = RE_PASS.exec(String(brut || '').trim().toUpperCase())
    if (!m) return null
    const [, code, rang, signature] = m
    const passager = Number(rang)
    return egal(signature, hmac(`sejour-pass|${code}|${passager}`).slice(0, 16)) ? { code, passager } : null
}

/** Clé de consultation du justificatif : le code seul (imprimé sur chaque pass) ne suffit pas. */
export const jetonJustificatif = (code: string) => hmac(`sejour-justificatif|${code}`).slice(0, 32).toLowerCase()

export function jetonValide(code: string, jeton: string): boolean {
    try {
        return egal(String(jeton || '').toLowerCase(), jetonJustificatif(code))
    } catch {
        return false
    }
}

export const lienJustificatif = (code: string) =>
    `${SITE}/justificatif-sejour/${encodeURIComponent(code)}?t=${jetonJustificatif(code)}`

// ─── Contrôle à la montée (logique pure) ──────────────────────

/**
 * Le pass donne-t-il accès à ce circuit ce jour-là, et à CE départ quand le
 * circuit a des départs (`depart` fourni) ? La signature est vérifiée avant
 * (lirePass) ; l'unicité de la montée l'est par la base.
 */
export function controlerMontee(
    r: Pick<SejourReservation, 'evenement_id' | 'statut' | 'personnes' | 'options'>,
    passager: number,
    evenementId: string,
    navetteId: string,
    jour: string,
    depart?: Pick<SejourDepart, 'id' | 'heure' | 'sens'> | null,
    /** Départs du circuit : pour dire à l'agent sur quel départ le passager est réservé. */
    departs: Pick<SejourDepart, 'id' | 'heure' | 'sens'>[] = [],
): { ok: true } | Ko {
    if (r.evenement_id !== evenementId) return ko('Justificatif d’un autre événement.', 403)
    if (r.statut !== 'payee') return ko('Réservation non payée : montée refusée.', 403)
    if (passager > r.personnes) return ko('Passager inconnu sur cette réservation.', 403)
    if (!monteLe(r, navetteId, jour)) return ko('Pas de pass pour ce circuit aujourd’hui.', 403)
    if (depart && !monteLe(r, navetteId, jour, depart.id)) {
        const siens = (r.options ?? []).filter(l => l.navette_id === navetteId)
            .flatMap(l => (l.creneaux ?? []).filter(c => c.jour === jour))
            .map(c => departs.find(x => x.id === c.depart_id))
            .filter((x): x is Pick<SejourDepart, 'id' | 'heure' | 'sens'> => !!x)
            .map(x => `${x.heure} (${x.sens})`)
        return ko(`Pas réservé sur le départ de ${depart.heure} (${depart.sens})${siens.length ? `. Réservé : ${siens.join(', ')}` : ''}.`, 403)
    }
    return { ok: true }
}

// ─── Commande de paiement ─────────────────────────────────────

/** Le moyen de paiement est-il dans la liste et activé dans les réglages ? */
export async function methodeOuverte(db: SupabaseClient, methode: unknown): Promise<boolean> {
    if (typeof methode !== 'string' || !(METHODES_SEJOUR as readonly string[]).includes(methode)) return false
    const { data } = await db.from('settings').select('value').eq('key', `${methode}_enabled`).maybeSingle()
    return data?.value === 'true'
}

export type CommandeSejour = {
    ok: true; order_id: string; montant: number; devise: string; payment_method: string; reutilisee: boolean; expire_le: string | null
}

/**
 * Commande `orders` d'une réservation en attente de paiement. Le montant et
 * la devise sont RELUS dans la réservation en base : rien ne vient du
 * navigateur. Une commande encore « pending » est réutilisée (un paiement
 * peut être en cours) ; une commande échouée est remplacée.
 * À appeler sous le verrou de l'événement.
 */
export async function commandePourReservation(
    db: SupabaseClient,
    reservationId: string,
    methode: string,
): Promise<CommandeSejour | Ko> {
    const { data, error } = await db.from('sejour_reservations')
        .select('id, evenement_id, code_qr, statut, montant_total, devise, nom, prenom, email, telephone, expire_le, order_id')
        .eq('id', reservationId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return ko('Réservation introuvable.', 404)
    const r = data as Pick<SejourReservation,
        'id' | 'evenement_id' | 'code_qr' | 'statut' | 'montant_total' | 'devise' | 'nom' | 'prenom' | 'email' | 'telephone' | 'expire_le' | 'order_id'>

    if (r.statut === 'payee') return ko('Cette réservation est déjà payée.', 409)
    if (r.statut !== 'attente_paiement') return ko('Cette réservation n’attend pas de paiement.', 409)
    if (estExpiree(r)) return ko('Délai de paiement dépassé : les places ont été libérées. Refaites une réservation.', 410)
    const montant = Number(r.montant_total)
    if (!(montant > 0)) return ko('Montant nul : rien à payer.', 400)

    if (r.order_id) {
        const { data: o } = await db.from('orders').select('id, payment_status, payment_method').eq('id', r.order_id).maybeSingle()
        if (o?.payment_status === 'pending') {
            return {
                ok: true, order_id: String(o.id), montant, devise: r.devise,
                payment_method: String(o.payment_method), reutilisee: true, expire_le: r.expire_le ?? null,
            }
        }
        if (o?.payment_status === 'completed') return ko('Paiement déjà reçu : confirmation en cours.', 409)
    }

    const { data: ev } = await db.from('sejour_evenements').select('titre').eq('id', r.evenement_id).maybeSingle()
    const { data: order, error: errCommande } = await db.from('orders').insert({
        product_title: `Séjour ${ev?.titre || ''} (${r.code_qr})`.replace(/\s+/g, ' '),
        quantity: 1,
        amount: montant,
        currency: r.devise,
        customer_name: `${r.prenom} ${r.nom}`.trim(),
        customer_email: r.email || null,
        customer_phone: r.telephone || '',
        payment_method: methode,
        payment_status: 'pending',
        cart_items: [],
        shipping_zone: ZONE_COMMANDE_SEJOUR,
        shipping_fee: 0,
    }).select('id').single()
    if (errCommande || !order) throw new Error(errCommande?.message || 'commande non créée')

    const { data: liee, error: errLien } = await db.from('sejour_reservations')
        .update({ order_id: order.id, updated_at: new Date().toISOString() })
        .eq('id', r.id).eq('statut', 'attente_paiement')
        .select('id')
    if (errLien || !liee?.length) {
        await db.from('orders').delete().eq('id', order.id).eq('payment_status', 'pending')
        throw new Error(errLien?.message || 'réservation non reliée à sa commande')
    }
    return {
        ok: true, order_id: String(order.id), montant, devise: r.devise,
        payment_method: methode, reutilisee: false, expire_le: r.expire_le ?? null,
    }
}

// ─── Confirmation du paiement (verify et webhooks) ────────────

export type EtatConfirmation = 'aucune' | 'non_payee' | 'deja' | 'payee' | 'a_rembourser' | 'erreur'

type Envoyer = (db: SupabaseClient, reservationId: string) => Promise<{ ok: boolean; erreur?: string }>

/**
 * Passe la réservation liée à la commande à « payee » si la commande est
 * payée, puis envoie le justificatif. Idempotent : seul l'appel qui fait
 * passer le statut envoie l'e-mail. Ne lève jamais : un incident ici ne
 * doit pas faire échouer un paiement encaissé.
 *
 * Paiement TARDIF (reçu après l'échéance, quand la place a pu être
 * revendue) — règle de Kevin du 02/12/2026 : sous le verrou de
 * l'événement, on revérifie les places. Encore libres : « payee » comme
 * d'habitude. Plus libres : « a_rembourser », aucun justificatif, et
 * l'équipe est alertée (e-mail admin + WhatsApp) pour rembourser.
 */
export async function confirmerPaiementSejour(
    db: SupabaseClient,
    orderId: string,
    envoyer: Envoyer = envoyerJustificatif,
): Promise<{ etat: EtatConfirmation; code?: string; tardive?: boolean }> {
    try {
        const { data } = await db.from('sejour_reservations').select('*').eq('order_id', orderId).maybeSingle()
        if (!data) return { etat: 'aucune' }
        const r = data as SejourReservation
        const { data: o } = await db.from('orders').select('payment_status, payment_method, transaction_id').eq('id', orderId).maybeSingle()
        if (o?.payment_status !== 'completed') return { etat: 'non_payee', code: r.code_qr }

        if (!estExpiree(r)) return await marquerPayee(db, r, envoyer, false)

        return await avecVerrou(stockageSupabase(db), r.evenement_id, async () => {
            const offre = await chargerOffreInterne(r.evenement_id)
            const place = offre
                ? verifierCapacites(r, offre.reservations, offre.catalogue, r.id)
                : { ok: false as const, erreur: 'Événement introuvable.' }
            if (place.ok) return marquerPayee(db, r, envoyer, true)

            const note = `Paiement reçu après l’échéance (${new Date().toISOString()}) : ${place.erreur} À rembourser.`
            const { data: maj, error } = await db.from('sejour_reservations')
                .update({ statut: 'a_rembourser', notes: [r.notes, note].filter(Boolean).join('\n'), updated_at: new Date().toISOString() })
                .eq('id', r.id).eq('statut', 'attente_paiement')
                .select('id')
            if (error) throw new Error(error.message)
            if (!maj?.length) return { etat: 'deja' as const, code: r.code_qr }
            console.error(`[sejours/paiement] ${r.code_qr} : payée après l’échéance, place revendue, à rembourser.`)
            await tracerSejour(db, o, orderId, `Séjour ${r.code_qr} payé après l’échéance, place revendue : à rembourser. ${place.erreur}`)
            await alerterRemboursement(r, orderId, place.erreur)
            return { etat: 'a_rembourser' as const, code: r.code_qr, tardive: true }
        })
    } catch (e) {
        console.error('[sejours/paiement] confirmation :', e)
        return { etat: 'erreur' }
    }
}

const tracerSejour = (db: SupabaseClient, o: { payment_method?: unknown; transaction_id?: unknown } | null, orderId: string, erreur: string) =>
    logWebhookFailure(db, {
        provider: String(o?.payment_method || 'inconnu'), eventType: 'sejour_a_regulariser', reference: String(o?.transaction_id || ''),
        payload: { order_id: orderId }, error: erreur,
    })

/** Commande séjour soldée : le client a-t-il sa place ? `a_regulariser` : place revendue, réservation annulée ou absente. */
export type EtatSejourPaye = 'confirme' | 'a_regulariser'

/**
 * État RÉEL de la réservation d'une commande séjour soldée, à renvoyer au
 * client (verify, webhook Kkiapay). Lecture seule.
 */
export async function etatSejourPaye(db: SupabaseClient, orderId: string): Promise<EtatSejourPaye> {
    const { data } = await db.from('sejour_reservations').select('statut').eq('order_id', orderId).maybeSingle()
    return data?.statut === 'payee' ? 'confirme' : 'a_regulariser'
}

/**
 * Après confirmerPaiementSejour, par l'appelant qui vient de solder la
 * commande : même état, et une trace si la réservation n'est pas confirmée
 * (annulée, introuvable, incident). « a_rembourser » est déjà tracé par
 * confirmerPaiementSejour.
 */
export async function sejourApresSolde(db: SupabaseClient, orderId: string, confirmation: EtatConfirmation | undefined): Promise<EtatSejourPaye> {
    const etat = await etatSejourPaye(db, orderId)
    if (etat === 'a_regulariser' && confirmation !== 'a_rembourser') {
        const { data: o } = await db.from('orders').select('payment_method, transaction_id').eq('id', orderId).maybeSingle()
        await tracerSejour(db, o, orderId, `Commande séjour payée, réservation non confirmée (${confirmation ?? 'inconnu'}) : à régulariser.`)
    }
    return etat
}

/** UPDATE conditionnel vers « payee » puis justificatif (un seul envoi). */
async function marquerPayee(db: SupabaseClient, r: SejourReservation, envoyer: Envoyer, tardive: boolean) {
    const { data: maj, error } = await db.from('sejour_reservations')
        .update({ statut: 'payee', updated_at: new Date().toISOString() })
        .eq('id', r.id).eq('statut', 'attente_paiement')
        .select('id')
    if (error) throw new Error(error.message)
    if (!maj?.length) {
        if (r.statut === 'annulee') console.error(`[sejours/paiement] ${r.code_qr} : paiement reçu sur une réservation annulée.`)
        return { etat: 'deja' as const, code: r.code_qr }
    }
    const envoi = await envoyer(db, String(r.id))
    if (!envoi.ok) console.error(`[sejours/paiement] justificatif ${r.code_qr} non envoyé :`, envoi.erreur)
    return { etat: 'payee' as const, code: r.code_qr, tardive }
}

/** Alerte l'équipe : paiement encaissé sans place disponible. Un échec d'envoi est journalisé, jamais levé. */
async function alerterRemboursement(r: SejourReservation, orderId: string, motif: string) {
    const lignes: Array<[string, string]> = [
        ['Code', r.code_qr],
        ['Commande', orderId],
        ['Client', `${r.prenom} ${r.nom}`.trim()],
        ['E-mail', r.email || '-'],
        ['Téléphone', r.telephone || '-'],
        ['Montant payé', `${r.montant_total} ${r.devise}`],
        ['Motif', motif],
    ]
    try {
        const config = await getEmailConfig()
        if (config.adminEmail) {
            const envoi = await sendEmail({
                to: config.adminEmail,
                subject: `À rembourser : séjour ${r.code_qr} payé après l’échéance`,
                html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1B2A4A;">
                    <h2 style="color:#E8112D;">Paiement reçu sans place disponible</h2>
                    <p>Le client a payé après l’échéance de sa réservation ; la place a été revendue entre-temps. Remboursez-le puis passez la réservation à « Annulée ».</p>
                    ${emailInfoCard(lignes.map(([k, v]): [string, string] => [esc(k), esc(v)]))}
                </div>`,
                context: 'admin_notification',
                relatedId: r.code_qr,
            })
            if (!envoi.success) console.error('[sejours/paiement] alerte remboursement non envoyée :', envoi.error)
        }
    } catch (e) {
        console.error('[sejours/paiement] alerte remboursement (e-mail) :', e)
    }
    try {
        await sendWhatsAppNotification(`À rembourser : séjour ${r.code_qr}\n${lignes.map(([k, v]) => `${k} : ${v}`).join('\n')}`)
    } catch (e) {
        console.error('[sejours/paiement] alerte remboursement (WhatsApp) :', e)
    }
}

// ─── Justificatif ─────────────────────────────────────────────

export interface Justificatif {
    id: string
    code: string
    statut: StatutReservation
    nom: string
    prenom: string
    email: string
    telephone: string
    personnes: number
    unites: number
    date_arrivee: string | null
    date_depart: string | null
    nuits: number
    /** Location à la journée : dates louées (vide : à la nuit). */
    journees: string[]
    unite_attribuee: string
    montant_total: number
    devise: string
    evenement: { titre: string; lieu: string; date_debut: string; date_fin: string; telephone_permanence: string; conditions_annulation: string }
    logement: { site: string; type: string; temps_trajet: string; heures_journee?: string } | null
    options: { libelle: string; type: TypeOption; type_libelle: string; quantite: number; jours: string[]; circuit: string }[]
    /** `trajets` : un par départ réservé (circuit à départs), triés par jour puis heure. */
    navettes: {
        circuit: string; points_prise_en_charge: string[]; horaires: string[]; jours: string[]
        trajets: { jour: string; heure: string; sens: SensDepart; point_depart: string }[]
    }[]
    /** Un pass par personne si la réservation comprend la navette, sinon un seul (le code de la réservation). */
    passes: { passager: number; contenu: string }[]
}

/** Tout ce qu'affiche le justificatif, lu en base (colonnes de vente seulement, aucun coût interne). */
export async function chargerJustificatif(
    db: SupabaseClient,
    cle: { id: string } | { code: string },
): Promise<Justificatif | null> {
    const base = db.from('sejour_reservations').select('*')
    const { data, error } = await ('id' in cle ? base.eq('id', cle.id) : base.eq('code_qr', cle.code)).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null
    const r = data as SejourReservation
    const lignes: LigneOption[] = Array.isArray(r.options) ? r.options : []
    const idsNavette = [...new Set(lignes.map(l => l.navette_id).filter((x): x is string => !!x))]
    const idsDepart = [...new Set(lignes.flatMap(l => (l.creneaux ?? []).map(c => c.depart_id)))]

    const [ev, lg, na, de] = await Promise.all([
        db.from('sejour_evenements')
            .select('titre, lieu, date_debut, date_fin, telephone_permanence, conditions_annulation')
            .eq('id', r.evenement_id).maybeSingle(),
        r.logement_id
            ? db.from('sejour_logements').select('site, type, temps_trajet, heures_journee').eq('id', r.logement_id).maybeSingle()
            : Promise.resolve({ data: null }),
        idsNavette.length
            ? db.from('sejour_navettes').select('id, circuit, points_prise_en_charge, horaires').in('id', idsNavette)
            : Promise.resolve({ data: [] }),
        idsDepart.length
            ? db.from('sejour_departs').select('id, sens, heure, point_depart').in('id', idsDepart)
            : Promise.resolve({ data: [] }),
    ])
    const navettes = (na.data ?? []) as { id: string; circuit: string; points_prise_en_charge: string[]; horaires: string[] }[]
    const departs = (de.data ?? []) as Pick<SejourDepart, 'id' | 'sens' | 'heure' | 'point_depart'>[]
    const trajetsDe = (id: string) => lignes.filter(l => l.navette_id === id).flatMap(l => l.creneaux ?? [])
        .flatMap(c => {
            const dep = departs.find(x => x.id === c.depart_id)
            return dep ? [{ jour: c.jour, heure: dep.heure, sens: dep.sens, point_depart: dep.point_depart ?? '' }] : []
        })
        .sort((a, b) => a.jour.localeCompare(b.jour) || a.heure.localeCompare(b.heure))
    const circuit = (id: string | null) => navettes.find(n => n.id === id)?.circuit ?? ''
    const joursDe = (id: string) => [...new Set(lignes.filter(l => l.navette_id === id).flatMap(l => l.jours ?? []))].sort()
    const e = (ev.data ?? {}) as Partial<Justificatif['evenement']>

    const avecNavette = passagersNavette(r).size > 0
    const nbPasses = avecNavette ? r.personnes : 1

    return {
        id: r.id,
        code: r.code_qr,
        statut: r.statut,
        nom: r.nom,
        prenom: r.prenom,
        email: r.email,
        telephone: r.telephone,
        personnes: r.personnes,
        unites: r.unites,
        date_arrivee: r.date_arrivee,
        date_depart: r.date_depart,
        nuits: r.nuits,
        journees: Array.isArray(r.journees) ? r.journees : [],
        unite_attribuee: r.unite_attribuee,
        montant_total: Number(r.montant_total) || 0,
        devise: r.devise,
        evenement: {
            titre: e.titre ?? '',
            lieu: e.lieu ?? '',
            date_debut: e.date_debut ?? '',
            date_fin: e.date_fin ?? '',
            telephone_permanence: e.telephone_permanence ?? '',
            conditions_annulation: e.conditions_annulation ?? '',
        },
        logement: lg.data ? (lg.data as Justificatif['logement']) : null,
        options: lignes.map(l => ({
            libelle: l.libelle,
            type: l.type,
            type_libelle: LIBELLES_TYPE_OPTION[l.type] ?? l.type,
            quantite: l.quantite,
            jours: l.jours ?? [],
            circuit: circuit(l.navette_id),
        })),
        navettes: navettes.map(n => ({
            circuit: n.circuit,
            points_prise_en_charge: n.points_prise_en_charge ?? [],
            horaires: n.horaires ?? [],
            jours: joursDe(n.id),
            trajets: trajetsDe(n.id),
        })),
        passes: Array.from({ length: nbPasses }, (_, i) => ({ passager: i + 1, contenu: signerPass(r.code_qr, i + 1) })),
    }
}

// ─── E-mail du justificatif ───────────────────────────────────

const ENTITES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ENTITES[c])
const dateFr = (iso: string | null) =>
    iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : ''
const montantFr = (n: number, devise: string) =>
    `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n)} ${devise === 'XOF' ? 'FCFA' : devise}`

/** « lundi 4 janvier : aller 07:00, retour 17:00 (Place du marché) », une ligne par jour. */
export function trajetsParJour(trajets: Justificatif['navettes'][number]['trajets']): string[] {
    return [...new Set(trajets.map(x => x.jour))].map(jour => `${dateFr(jour)} : ${trajets.filter(x => x.jour === jour)
        .map(x => `${x.sens} ${x.heure}${x.point_depart ? ` (${x.point_depart})` : ''}`).join(', ')}`)
}

/** Corps HTML du justificatif (tableaux et styles en ligne : Gmail et Outlook). Les QR sont en `cid:pass-n`. */
export function htmlJustificatif(j: Justificatif, lien: string): string {
    const police = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
    const lignes: Array<[string, string]> = [
        ['Code', j.code],
        ['Personnes', String(j.personnes)],
        ['Logement', j.logement ? `${j.logement.site} · ${j.logement.type}` : 'Non logé'],
    ]
    if (j.journees.length) {
        const heures = j.logement?.heures_journee ? `, ${j.logement.heures_journee}` : ''
        lignes.push(['Journées', `${j.journees.map(dateFr).join(', ')} (${j.journees.length} journée(s)${heures}, ${j.unites} logement(s))`])
    } else if (j.date_arrivee) lignes.push(['Dates', `${dateFr(j.date_arrivee)} → ${dateFr(j.date_depart)} (${j.nuits} nuit(s), ${j.unites} logement(s))`])
    if (j.unite_attribuee) lignes.push(['Logement attribué', j.unite_attribuee])
    if (j.options.length) lignes.push(['Options', j.options.map(o => `${o.libelle} × ${o.quantite}`).join(', ')])
    lignes.push(['Montant payé', montantFr(j.montant_total, j.devise)])

    const navettes = j.navettes.map(n => `
        <p style="margin:12px 0 0;${police};font-size:14px;color:#3C3C3C"><strong>${esc(n.circuit)}</strong></p>
        <p style="margin:4px 0 0;${police};font-size:13px;line-height:1.6;color:#505050">
          ${n.trajets.length
        ? trajetsParJour(n.trajets).map(esc).join('<br>')
        : `${esc(n.jours.map(dateFr).join(', '))}${n.horaires.length ? `<br>${esc(n.horaires.join(' · '))}` : ''}`}${n.points_prise_en_charge.length ? `<br>${esc(n.points_prise_en_charge.join(' · '))}` : ''}
        </p>`).join('')

    const passes = j.passes.map(p => `
        <tr><td align="center" style="padding:14px 0;border-top:1px solid #F0F0F0">
          <img src="cid:pass-${p.passager}" alt="QR" width="170" height="170" style="display:block;width:170px;height:170px;border:0" />
          <p style="margin:8px 0 0;${police};font-size:12px;font-weight:700;color:#008751">${j.passes.length > 1 ? `Passager ${p.passager} / ${j.passes.length}` : 'Justificatif'}</p>
          <p style="margin:4px 0 0;font-family:Consolas,'Courier New',monospace;font-size:13px;color:#3C3C3C">${esc(p.contenu)}</p>
        </td></tr>`).join('')

    return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Justificatif de séjour</title></head>
<body style="margin:0;padding:0;background:#EDF1EF">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;background:#EDF1EF">
  <tr><td align="center" style="padding:28px 12px 34px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;border-collapse:collapse;background:#FFFFFF">
      <tr><td style="padding:28px 30px 0;${police}">
        <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#008751">Retour Gagnant Bénin</p>
        <h1 style="margin:10px 0 0;font-size:22px;line-height:1.3;color:#3C3C3C">${esc(j.evenement.titre)}</h1>
        <p style="margin:14px 0 0;font-size:15px;line-height:1.65;color:#505050">
          ${j.prenom ? `Bonjour ${esc(j.prenom)},` : 'Bonjour,'}<br>
          votre séjour est payé. Gardez ce justificatif : il sert à l’arrivée au logement et à chaque montée dans la navette.
        </p>
        ${emailInfoCard(lignes.map(([k, v]): [string, string] => [esc(k), esc(v)]))}
        ${navettes ? `<p style="margin:18px 0 0;font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#8A8A8A">Navette</p>${navettes}` : ''}
      </td></tr>
      <tr><td style="padding:18px 30px 6px">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse">${passes}</table>
      </td></tr>
      <tr><td style="padding:6px 30px 26px;${police}">
        <p style="margin:0;font-size:12px;line-height:1.6;color:#505050">
          Chaque QR est personnel : il est lu une seule fois par jour et par circuit (par départ si vous avez choisi vos horaires), à la montée.
          ${j.evenement.telephone_permanence ? `Permanence : ${esc(j.evenement.telephone_permanence)}.` : ''}
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:18px">
          <tr><td style="background:#008751;padding:13px 26px" align="center">
            <a href="${esc(lien)}" style="${police};font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none">Voir et imprimer mon justificatif</a>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`
}

/** Envoie le justificatif au client (QR en pièces jointes inline). Ne lève jamais. */
export async function envoyerJustificatif(db: SupabaseClient, reservationId: string): Promise<{ ok: boolean; erreur?: string }> {
    try {
        const j = await chargerJustificatif(db, { id: reservationId })
        if (!j) return { ok: false, erreur: 'réservation introuvable' }
        if (j.statut !== 'payee') return { ok: false, erreur: 'réservation non payée' }
        if (!j.email) return { ok: false, erreur: 'aucun e-mail sur la réservation' }

        const pieces: EmailAttachment[] = await Promise.all(j.passes.map(async p => ({
            filename: `pass-${p.contenu}.png`,
            content: await qrDataUri(p.contenu, 360),
            contentType: 'image/png',
            cid: `pass-${p.passager}`,
        })))
        const envoi = await sendEmail({
            to: j.email,
            subject: `Votre justificatif de séjour : ${j.evenement.titre || j.code}`,
            html: htmlJustificatif(j, lienJustificatif(j.code)),
            context: 'sejour_justificatif',
            relatedId: j.code,
            attachments: pieces,
        })
        return envoi.success ? { ok: true } : { ok: false, erreur: envoi.error }
    } catch (e) {
        return { ok: false, erreur: e instanceof Error ? e.message : 'erreur inconnue' }
    }
}
