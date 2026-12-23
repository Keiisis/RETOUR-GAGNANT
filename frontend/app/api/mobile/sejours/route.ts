// ══════════════════════════════════════════════════════════════
//  /api/mobile/sejours : « Séjours & navettes » dans l'application.
//
//  • POST { slug, ...choix } : devis SANS réservation. Même moteur que la
//    page du site et que les routes de réservation (calculerDevis), même
//    contrôle des places (verifierCapacites) : le prix affiché par l'app
//    vient du serveur, jamais d'un calcul fait sur le téléphone. Rien
//    n'est enregistré.
//  • GET : réservations du client connecté. Même source que
//    /api/client/sejours (sejour_reservations, rattachées par l'e-mail du
//    compte), tous statuts : une pré-réservation ou une réservation en
//    attente de paiement doit rester visible.
//  • GET ?code=SEJ-… : une réservation du client, avec ses QR signés
//    quand elle est payée (mêmes passes que le justificatif du site).
//
//  Réserver et payer passent par les routes du site, inchangées :
//  /api/sejours/[slug]/reservation, /pre-reservation, /api/checkout/verify.
//  Identité : jeton (getMobileUserId, 2FA comprise). L'e-mail est celui du
//  compte d'authentification, jamais un e-mail fourni par la requête.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { getMobileUserId, refusMobile } from '@/lib/mobile-auth'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { motifEmailExact } from '@/lib/email-motif'
import { qrDataUri } from '@/lib/event-tickets'
import { chargerOffreVente } from '@/lib/sejours-serveur'
import { chargerJustificatif, lienJustificatif } from '@/lib/sejours-paiement'
import {
    LIBELLES_STATUT, calculerDevis, estExpiree, lireDemande, verifierCapacites,
    type LigneOption, type SejourReservation,
} from '@/lib/sejours'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const RE_CODE = /^SEJ-[0-9A-F]{12}$/
const SANS_CACHE = { 'Cache-Control': 'private, no-store' }
const INTROUVABLE = 'Réservation introuvable.'

type Ligne = Pick<SejourReservation,
    'evenement_id' | 'code_qr' | 'statut' | 'expire_le' | 'personnes' | 'logement_id' | 'unites' | 'date_arrivee'
    | 'date_depart' | 'nuits' | 'journees' | 'options' | 'montant_total' | 'devise' | 'created_at'>

/**
 * E-mail du compte d'authentification (minuscules), '' si absent : la même
 * clé que /api/client/sejours. Pas l'e-mail de client_profiles, que l'app
 * met à jour elle-même : le changer pour celui d'un autre client ouvrirait
 * ses justificatifs (QR de montée compris).
 */
async function emailDuCompte(clientId: string): Promise<string> {
    const { data } = await db.auth.admin.getUserById(clientId)
    return String(data?.user?.email || '').trim().toLowerCase()
}

// POST : devis serveur, sans réservation.
export async function POST(req: NextRequest) {
    const clientId = await getMobileUserId(req)
    if (!clientId) return refusMobile(req)

    const corps: unknown = await req.json().catch(() => null)
    const slug = String((corps && typeof corps === 'object' ? (corps as Record<string, unknown>).slug : '') ?? '')
    if (!SLUG.test(slug)) return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })

    try {
        const offre = await chargerOffreVente(slug)
        if (!offre || !offre.evenement.publie) return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })
        const devis = calculerDevis(lireDemande(corps), offre.catalogue)
        if (!devis.ok) return NextResponse.json({ error: devis.erreur }, { status: 400 })
        const place = verifierCapacites(devis.valeur, offre.reservations, offre.catalogue)
        if (!place.ok) return NextResponse.json({ error: place.erreur }, { status: 409 })
        return NextResponse.json({ devis: devis.valeur }, { headers: SANS_CACHE })
    } catch (e) {
        console.error('[mobile/sejours] devis', e)
        return NextResponse.json({ error: 'Devis momentanément indisponible.' }, { status: 500 })
    }
}

// GET : mes réservations, ou l'une d'elles (?code=) avec ses QR.
export async function GET(req: NextRequest) {
    const clientId = await getMobileUserId(req)
    if (!clientId) return refusMobile(req, { reservations: [] })

    try {
        const email = await emailDuCompte(clientId)
        const code = (req.nextUrl.searchParams.get('code') || '').trim().toUpperCase()
        if (code) return await detail(code, email)

        const motif = motifEmailExact(email)
        if (!motif) return NextResponse.json({ reservations: [] }, { headers: SANS_CACHE })
        const { data, error } = await db.from('sejour_reservations')
            .select('evenement_id, code_qr, statut, expire_le, personnes, logement_id, unites, date_arrivee, date_depart, nuits, journees, options, montant_total, devise, created_at')
            .ilike('email', motif)
            .order('created_at', { ascending: false })
            .limit(100)
        if (error) throw new Error(error.message)
        const lignes = (data ?? []) as Ligne[]
        if (!lignes.length) return NextResponse.json({ reservations: [] }, { headers: SANS_CACHE })

        const evIds = [...new Set(lignes.map(r => r.evenement_id))]
        const lgIds = [...new Set(lignes.map(r => r.logement_id).filter((x): x is string => !!x))]
        const [ev, lg, na] = await Promise.all([
            db.from('sejour_evenements').select('id, slug, titre, lieu, publie, paiement_actif, delai_paiement_minutes').in('id', evIds),
            lgIds.length ? db.from('sejour_logements').select('id, type, site').in('id', lgIds) : Promise.resolve({ data: [] }),
            db.from('sejour_navettes').select('id, circuit').in('evenement_id', evIds),
        ])
        type Ev = { id: string; slug: string; titre: string; lieu: string; publie: boolean; paiement_actif: boolean; delai_paiement_minutes: number | null }
        const evenements = new Map(((ev.data ?? []) as Ev[]).map(e => [e.id, e]))
        const logements = new Map(((lg.data ?? []) as { id: string; type: string; site: string }[]).map(l => [l.id, l]))
        const circuits = new Map(((na.data ?? []) as { id: string; circuit: string }[]).map(n => [n.id, n.circuit]))

        const reservations = lignes.map(r => {
            const e = evenements.get(r.evenement_id)
            const l = r.logement_id ? logements.get(r.logement_id) : undefined
            const expiree = estExpiree(r)
            const paiementOuvert = !!e?.publie && !!e?.paiement_actif && Number(e?.delai_paiement_minutes) > 0
            return {
                code: r.code_qr,
                statut: r.statut,
                statut_libelle: LIBELLES_STATUT[r.statut] ?? r.statut,
                expiree,
                paiement_possible: r.statut === 'attente_paiement' && !expiree && paiementOuvert,
                echeance: r.statut === 'attente_paiement' ? r.expire_le ?? null : null,
                occasion: e ? { slug: e.slug, titre: e.titre, lieu: e.lieu } : null,
                personnes: r.personnes,
                logement: l ? { type: l.type, site: l.site, unites: r.unites } : null,
                date_arrivee: r.date_arrivee,
                date_depart: r.date_depart,
                nuits: r.nuits,
                journees: Array.isArray(r.journees) ? r.journees : [],
                options: ((r.options ?? []) as LigneOption[]).map(o => ({
                    libelle: o.libelle, type: o.type, quantite: o.quantite, jours: o.jours ?? [], total: o.total,
                    circuit: o.navette_id ? circuits.get(o.navette_id) ?? null : null,
                })),
                montant_total: r.montant_total,
                devise: r.devise,
                cree_le: r.created_at,
            }
        })
        return NextResponse.json({ reservations }, { headers: SANS_CACHE })
    } catch (e) {
        console.error('[mobile/sejours] liste', e)
        return NextResponse.json({ error: 'Réservations momentanément indisponibles.', reservations: [] }, { status: 500 })
    }
}

/** Une réservation du client. Celle d'un autre répond comme si elle n'existait pas. */
async function detail(code: string, email: string): Promise<NextResponse> {
    if (!RE_CODE.test(code) || !email) return NextResponse.json({ error: INTROUVABLE }, { status: 404 })
    const j = await chargerJustificatif(db, { code })
    if (!j || String(j.email || '').trim().toLowerCase() !== email) {
        return NextResponse.json({ error: INTROUVABLE }, { status: 404 })
    }
    const payee = j.statut === 'payee'
    // QR seulement pour une réservation payée : c'est elle qui ouvre le logement et la navette.
    const passes = payee
        ? await Promise.all(j.passes.map(async p => ({ passager: p.passager, contenu: p.contenu, qr: await qrDataUri(p.contenu, 360) })))
        : []
    return NextResponse.json({
        justificatif: {
            code: j.code,
            statut: j.statut,
            statut_libelle: LIBELLES_STATUT[j.statut] ?? j.statut,
            nom: j.nom,
            prenom: j.prenom,
            personnes: j.personnes,
            unites: j.unites,
            date_arrivee: j.date_arrivee,
            date_depart: j.date_depart,
            nuits: j.nuits,
            journees: j.journees,
            unite_attribuee: j.unite_attribuee,
            montant_total: j.montant_total,
            devise: j.devise,
            evenement: j.evenement,
            logement: j.logement,
            options: j.options,
            navettes: j.navettes,
            passes,
            lien: payee ? lienJustificatif(j.code) : null,
        },
    }, { headers: SANS_CACHE })
}
