// ══════════════════════════════════════════════════════════════
//  Suites d'une commande soldée, côté serveur.
//
//  À appeler par le SEUL appelant dont la garde atomique
//  (pending|failed → completed) a modifié la ligne : /api/checkout/verify,
//  webhooks, capture PayPal. Une commande ne passe donc ici qu'une fois :
//  ni double décrément du stock, ni second dossier.
//
//  · Stock : chaque article baisse de sa quantité (site et application).
//  · Commande boutique de l'application (source 'mobile', lignes produit),
//    créée AVANT le paiement par POST /api/mobile/orders { a_payer } : coupon,
//    expédition « preparing » et premier événement de suivi — ce que la route
//    faisait quand la commande naissait déjà payée.
//  · Consultation Fa : le créneau payé entre au calendrier (rdv_requests).
//  · Consultation Fa, Permis, frais de dossier Logement : le dossier de suivi
//    s'ouvre ici, plus dans l'application (qui perdait le dossier si elle
//    perdait la confirmation). Un dossier par commande : clé = transaction de
//    la commande (index unique RGB-dossier-tx-unique-20261221.sql, une
//    violation 23505 vaut « déjà ouvert »).
//  · Proposition (shipping_zone 'proposal') : passée « payée » ici
//    (marquerPropositionPayee, même transition que /api/ai/proposal-paid).
//
//  Ne lève jamais : un incident est journalisé et tracé (webhook_failures),
//  le paiement encaissé reste confirmé.
//
//  Avant le solde, statutsSoldables dit depuis quels statuts la garde atomique
//  peut partir : une commande close (cron orders-abandon) puis payée est
//  soldée si elle est encore honorable, sinon l'appelant trace.
// ══════════════════════════════════════════════════════════════
import type { SupabaseClient } from '@supabase/supabase-js'
import { idCompteParEmail } from '@/lib/auth-lookup'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { estUuid } from '@/lib/mobile-paiement'
import { ZONE_COMMANDE_SEJOUR } from '@/lib/sejours-paiement'
import { marquerPropositionPayee } from '@/lib/proposal-classify'
import { estPasse } from '@/components/evenements/evenement'
import { retirerStock } from '@/lib/stock-restore'
import { STATUTS_ACTIFS, reglerDossierOuvert } from '@/lib/dossier-service'

/** `cart_items[0].service` (fa-checkout, permis-checkout, logements/dossier-fee/checkout) → `service_type` du dossier, celui que l'app envoyait. */
export const DOSSIER_PAR_SERVICE: Readonly<Record<string, string>> = {
    'consultation-fa-racines': 'Consultation Fa',
    'permis-conduire': 'Permis de Conduire',
    'logement-dossier': 'Logement',
}

type LigneCommande = Record<string, unknown>
interface Commande {
    id: string
    source?: string | null
    payment_status?: string | null
    payment_method?: string | null
    transaction_id?: string | null
    product_id?: string | null
    quantity?: number | null
    amount?: number | null
    cart_items?: unknown
    coupon_id?: string | null
    shipping_zone?: string | null
    /** Proposition : son identifiant (orders.product_id a une clé étrangère vers products). */
    shipping_address?: string | null
    customer_name?: string | null
    customer_email?: string | null
    customer_phone?: string | null
}

const texte = (v: unknown) => String(v ?? '').trim()

/**
 * Service payé par une commande de service (lignes sans produit posées par
 * fa-checkout, permis-checkout, logements/dossier-fee/checkout) : `service_type`
 * du dossier, aussi libellé de sa facture. `undefined` pour une commande boutique.
 */
export function serviceDeLaCommande(cartItems: unknown): string | undefined {
    const lignes = (Array.isArray(cartItems) ? cartItems : []) as LigneCommande[]
    if (lignes.length === 0 || !lignes.every(l => !l?.product_id)) return undefined
    return DOSSIER_PAR_SERVICE[texte(lignes[0]?.service)]
}

/* « failed » : un premier essai a échoué, le client a réessayé sur la même commande. */
const SOLDABLES = ['pending', 'failed']

/**
 * Statuts depuis lesquels un paiement VÉRIFIÉ solde cette commande (verify,
 * webhooks Kkiapay et FedaPay). « abandoned » s'y ajoute si elle est encore
 * honorable : le stock, la place ou la proposition ne sont jamais réservés par
 * une commande en attente, donc sa clôture n'a rien libéré.
 * Lève si la base est illisible : l'appelant répond 5xx, à reprendre.
 */
export async function statutsSoldables(db: SupabaseClient, orderId: string, statut: unknown): Promise<string[]> {
    return statut === 'abandoned' && await encoreHonorable(db, orderId) ? [...SOLDABLES, 'abandoned'] : [...SOLDABLES]
}

const lu = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message)
    return r.data
}

async function encoreHonorable(db: SupabaseClient, orderId: string): Promise<boolean> {
    const o = lu(await db.from('orders')
        .select('id, created_at, amount, product_id, product_title, quantity, cart_items, customer_email, customer_phone, shipping_zone, shipping_address')
        .eq('id', orderId).maybeSingle())
    if (!o) return false

    // Proposition : même règle que sa mise en paiement (/api/checkout), une seule commande la règle.
    if (o.shipping_zone === 'proposal') {
        const p = lu(await db.from('ai_client_proposals').select('status').eq('id', texte(o.shipping_address)).maybeSingle())
        const reglees = lu(await db.from('orders').select('id')
            .eq('shipping_address', texte(o.shipping_address)).eq('shipping_zone', 'proposal').eq('payment_status', 'completed').limit(1))
        return !!p && p.status !== 'paid' && !reglees?.length
    }
    /* Séjour : la place est revérifiée sous verrou par confirmerPaiementSejour, qui la confirme
       ou passe la réservation « à rembourser » en prévenant l'équipe. */
    if (o.shipping_zone === ZONE_COMMANDE_SEJOUR) {
        const r = lu(await db.from('sejour_reservations').select('statut').eq('order_id', o.id).maybeSingle())
        return r?.statut === 'attente_paiement'
    }
    const inscription = lu(await db.from('event_registrations').select('event_id, email, ticket_type').eq('order_id', o.id).limit(1).maybeSingle())
    if (inscription) return placeLibre(db, inscription)

    // Le client a refait la même commande et l'a payée : honorer celle-ci livrerait deux fois.
    const [champ, client] = texte(o.customer_email) ? ['customer_email', o.customer_email] : ['customer_phone', o.customer_phone]
    if (texte(client)) {
        const refaites = lu(await db.from('orders').select('id')
            .eq(champ, client).eq('product_title', o.product_title).eq('amount', o.amount)
            .eq('payment_status', 'completed').gte('created_at', o.created_at).neq('id', o.id).limit(1))
        if (refaites?.length) return false
    }
    const lignes = (Array.isArray(o.cart_items) ? o.cart_items : []) as LigneCommande[]
    if (serviceDeLaCommande(lignes)) return true // rien à réserver : le dossier s'ouvre
    const articles = lignes.length ? lignes.map(l => ({ id: texte(l?.product_id), quantite: Number(l?.quantity) || 1 }))
        : o.product_id ? [{ id: String(o.product_id), quantite: Number(o.quantity) || 1 }] : []
    for (const a of articles) {
        if (!a.id) return false
        const p = lu(await db.from('products').select('stock, is_active').eq('id', a.id).maybeSingle())
        if (!p?.is_active || !(Number(p.stock) >= a.quantite)) return false
    }
    return articles.length > 0
}

/** Mêmes plafonds que /api/events/[id]/register, événement à venir, client pas déjà inscrit. */
async function placeLibre(db: SupabaseClient, i: { event_id: string; email: string | null; ticket_type: string | null }): Promise<boolean> {
    const ev = lu(await db.from('events').select('status, start_date, end_date, max_capacity, max_vip_seats').eq('id', i.event_id).maybeSingle())
    if (ev?.status !== 'published' || estPasse(ev, Date.now())) return false
    const payees = () => db.from('event_registrations').select('id', { count: 'exact' }).eq('event_id', i.event_id).eq('payment_status', 'completed')
    const compter = async (q: ReturnType<typeof payees>) => {
        const { count, error } = await q.limit(1)
        if (error) throw new Error(error.message)
        return count ?? 0
    }
    if (await compter(payees().eq('email', texte(i.email)))) return false
    if (ev.max_capacity > 0 && await compter(payees()) >= ev.max_capacity) return false
    return !(i.ticket_type === 'vip' && ev.max_vip_seats > 0 && await compter(payees().eq('ticket_type', 'vip')) >= ev.max_vip_seats)
}

export async function apresPaiementCommande(db: SupabaseClient, orderId: string): Promise<void> {
    try {
        const { data: o, error } = await db
            .from('orders')
            .select('*')
            .eq('id', orderId)
            .maybeSingle()
        if (error || !o) throw new Error(`commande illisible ${error?.message ?? ''}`)
        const commande = o as Commande
        if (commande.payment_status !== 'completed') return

        /* Proposition : passée « payée » ICI, au solde serveur, et non plus
           seulement par l'appel de l'application (/api/ai/proposal-paid) : une
           app tuée après le débit laissait la proposition « à régler » et un
           second paiement complet passait. */
        if (commande.shipping_zone === 'proposal') {
            const proposition = texte(commande.shipping_address)
            if (proposition && await marquerPropositionPayee(db, proposition, commande.amount) === null) {
                await logWebhookFailure(db, {
                    provider: String(commande.payment_method || 'inconnu'), eventType: 'proposition_non_marquee',
                    reference: texte(commande.transaction_id), payload: { order_id: commande.id, proposal_id: proposition },
                    error: 'Paiement confirmé, proposition non passée « payée » : à marquer à la main.',
                })
            }
            return
        }

        if (commande.shipping_zone === ZONE_COMMANDE_SEJOUR) return
        await retirerStock(db, commande).catch(async (e: unknown) => {
            // Le stock faux n'arrête pas la suite : expédition, dossier et rendez-vous restent dus.
            await logWebhookFailure(db, {
                provider: 'commande', eventType: 'stock_non_retire', reference: orderId, payload: { order_id: orderId },
                error: `Commande payée, stock à corriger à la main. ${e instanceof Error ? e.message : String(e)}`,
            })
        })
        const lignes = (Array.isArray(commande.cart_items) ? commande.cart_items : []) as LigneCommande[]
        if (lignes.length === 0) return

        if (commande.source === 'mobile' && lignes.every(l => estUuid(l?.product_id))) {
            await boutiqueMobile(db, commande)
            return
        }
        const serviceType = serviceDeLaCommande(lignes)
        if (serviceType) {
            await rendezVousFa(db, commande, lignes[0])
            await ouvrirDossier(db, commande, lignes[0], serviceType)
        }
    } catch (e) {
        /* Commande déjà soldée : ni verify ni une relivraison du webhook ne
           repassent ici. Sans trace, dossier, stock ou proposition étaient
           perdus sans que personne ne le sache. */
        const erreur = e instanceof Error ? e.message : String(e)
        console.error('[apres-paiement]', orderId, erreur)
        await logWebhookFailure(db, {
            provider: 'commande', eventType: 'suites_paiement_interrompues', reference: orderId, payload: { order_id: orderId },
            error: `Paiement confirmé, suites de la commande non faites (stock, dossier, rendez-vous ou proposition) : à vérifier à la main. ${erreur}`,
        })
    }
}

/* Mêmes écritures que POST /api/mobile/orders (commande née payée). */
async function boutiqueMobile(db: SupabaseClient, o: Commande) {
    if (o.coupon_id) {
        const { error } = await db.rpc('increment_coupon_use', { c_id: o.coupon_id })
        if (error) console.error('[apres-paiement] increment_coupon_use :', o.coupon_id, error.message)
    }
    const { error: exp } = await db.from('orders').update({ shipping_status: 'preparing' }).eq('id', o.id)
    if (exp) console.error('[apres-paiement] expédition non lancée :', o.id, exp.message)
    const { error: trk } = await db.from('order_tracking_events').insert({
        order_id: o.id,
        status: 'preparing',
        label: 'Commande en préparation',
        description: 'Votre commande a été confirmée et est en cours de préparation par notre équipe.',
    })
    if (trk) console.error('[apres-paiement] suivi initial non créé :', trk.message)
}

/** Consultation Fa payée : son créneau entre au calendrier, où il n'est plus réservable. Idempotent. */
async function rendezVousFa(db: SupabaseClient, o: Commande, l: LigneCommande) {
    const [date, heure] = [texte(l.rdv_date), texte(l.rdv_heure)]
    if (l.service !== 'consultation-fa-racines' || !date || !heure) return
    const ref = `FA-${o.id.slice(0, 8).toUpperCase()}`
    const { data: deja } = await db.from('rdv_requests').select('id').ilike('notes', `%${ref}%`).limit(1).maybeSingle()
    if (deja) return
    const { error } = await db.from('rdv_requests').insert({
        client_email: o.customer_email || null,
        date,
        heure,
        type: 'consultation-fa',
        motif: `Consultation Fa & Racines (${l.mode === 'visio' ? 'Visio' : 'Présentiel'})${texte(l.priest_name) ? ` : ${texte(l.priest_name)}` : ''}`,
        notes: `${ref} : paiement confirmé. Client : ${o.customer_name || ''} ${o.customer_phone || ''}`.trim(),
        statut: 'confirme',
    })
    if (!error) return
    console.error('[apres-paiement] rendez-vous Fa non créé :', o.id, error.message)
    await logWebhookFailure(db, {
        provider: String(o.payment_method || 'inconnu'), eventType: 'rendez_vous_fa_non_cree', reference: texte(o.transaction_id),
        payload: { order_id: o.id, date, heure },
        error: `Consultation Fa payée, créneau absent du calendrier : à inscrire à la main. ${error.message}`,
    })
}

/* Notes du dossier : ce que l'application écrivait, relu dans la ligne de commande. */
function notesDossier(service: string, l: LigneCommande): string {
    if (service === 'consultation-fa-racines') {
        return [
            `Consultation ${l.mode === 'presentiel' ? 'en présentiel' : 'en visio'}.`,
            texte(l.priest_name)
                ? `Prêtre demandé : ${texte(l.priest_name)}${texte(l.priest_localisation) ? ` (${texte(l.priest_localisation)})` : ''}.`
                : 'Aucun prêtre présélectionné : à orienter par l’équipe.',
            texte(l.rdv_date) && texte(l.rdv_heure) ? `Créneau souhaité : ${texte(l.rdv_date)} à ${texte(l.rdv_heure)}.` : null,
        ].filter(Boolean).join(' ')
    }
    if (service === 'logement-dossier') {
        return [
            'Frais de constitution de dossier réglés.',
            texte(l.notes_client) || 'Aucun bien précis : projet à qualifier.',
            `Formule souhaitée : ${texte(l.formule) || 'À définir'}.`,
            texte(l.lead_id) ? `Prospect : ${texte(l.lead_id)}.` : null,
        ].filter(Boolean).join(' ')
    }
    return [
        texte(l.permis_label) ? `Catégorie : ${texte(l.permis_label)}.` : null,
        texte(l.duration) ? `Durée prévue : ${texte(l.duration)}.` : null,
        texte(l.school_name) ? `Auto-école choisie : ${texte(l.school_name)}.` : 'Aucune auto-école choisie : à orienter par l’équipe.',
    ].filter(Boolean).join(' ')
}

async function ouvrirDossier(db: SupabaseClient, o: Commande, ligne: LigneCommande, serviceType: string) {
    const tx = texte(o.transaction_id)
    if (!tx) return
    const { data: deja, error: errDeja } = await db.from('dossier_tracking').select('id').eq('transaction_id', tx).limit(1).maybeSingle()
    if (errDeja) { await tracer(db, o, tx, errDeja.message); return }
    if (deja) return

    const email = texte(o.customer_email).toLowerCase()
    /* Compte : seulement pour une commande de l'application (source 'mobile' :
       e-mail pris sur le JETON). Une commande anonyme du site porte un e-mail
       SAISI, sans preuve : rattacher son dossier au compte de cette adresse
       laissait n'importe qui écrire dans le compte d'un tiers. Le dossier reste
       sans client_id, rattachable plus tard par l'équipe. */
    const clientId = email && o.source === 'mobile' ? await idCompteParEmail(db, email) : null
    const { data: cp } = clientId
        ? await db.from('client_profiles').select('nom, prenom, phone').eq('id', clientId).maybeSingle()
        : { data: null }
    const nowIso = new Date().toISOString()
    // Dossier ouvert plus tôt avec un rendez-vous : ce paiement le règle, pas de second dossier.
    const { data: ouvert } = clientId
        ? await db.from('dossier_tracking').select('id, notes, notes_internes')
            .eq('client_id', clientId).eq('service_type', serviceType).in('statut', STATUTS_ACTIFS)
            .is('transaction_id', null).limit(1).maybeSingle()
        : { data: null }
    const regle = !!ouvert && await reglerDossierOuvert(db, ouvert, {
        tx, moyen: o.payment_method || null, notes: notesDossier(texte(ligne.service), ligne),
    })
    const { data: cree, error } = regle ? { data: ouvert, error: null } : await db.from('dossier_tracking').insert({
        client_id: clientId,
        num_dossier: `DOS-${Date.now().toString(36).toUpperCase()}`,
        client_nom: cp?.nom || texte(o.customer_name),
        client_prenom: cp?.prenom || '',
        client_email: email,
        client_phone: cp?.phone || texte(o.customer_phone),
        service_type: serviceType,
        statut: 'reception',
        progression: 10,
        etapes: [],
        notes: notesDossier(texte(ligne.service), ligne),
        source: o.source === 'mobile' ? 'mobile' : 'web',
        transaction_id: tx,
        payment_method: o.payment_method || null,
        created_at: nowIso,
        updated_at: nowIso,
    }).select('id').maybeSingle()
    // Index unique (migration RGB-dossier-tx-unique) : une livraison concurrente l'a déjà ouvert.
    if (error?.code === '23505') return
    if (error) { await tracer(db, o, tx, error.message); return }

    // Logement : frais réglés, le prospect passe en « traité ».
    if (texte(ligne.lead_id)) {
        const { error: prospect } = await db.from('logement_leads').update({ statut: 'traite' }).eq('id', texte(ligne.lead_id))
        if (prospect) console.error('[apres-paiement] prospect non traité :', texte(ligne.lead_id), prospect.message)
    }

    if (clientId) {
        const { error: notif } = await db.from('notifications').insert({
            user_id: clientId,
            title: 'Dossier créé',
            body: `Votre dossier "${serviceType}" a été créé. Notre équipe vous contactera sous 24h.`,
            type: 'dossier',
            data: cree ? { dossier_id: cree.id } : null,
            is_read: false,
            created_at: nowIso,
        })
        if (notif) console.error('[apres-paiement] notification :', notif.message)
    }
}

async function tracer(db: SupabaseClient, o: Commande, tx: string, erreur: string) {
    console.error('[apres-paiement] dossier non ouvert :', o.id, erreur)
    await logWebhookFailure(db, {
        provider: String(o.payment_method || 'inconnu'), eventType: 'dossier_non_ouvert', reference: tx,
        payload: { order_id: o.id },
        error: `Paiement confirmé, dossier de suivi non ouvert : à ouvrir à la main. ${erreur}`,
    })
}
