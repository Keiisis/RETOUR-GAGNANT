// ══════════════════════════════════════════════════════════════
//  Réservation PAYANTE d'un séjour événementiel (phase 2).
//
//  Même schéma que l'inscription payante à un événement
//  (/api/events/[id]/register) : la route enregistre la demande puis crée
//  la commande `orders` ; le navigateur encaisse avec l'order_id, et
//  /api/checkout/verify ou le webhook confirment le paiement.
//
//  • Contrôle des places + insertion + commande sous le verrou de
//    l'événement, comme la pré-réservation.
//  • Le montant de la commande est relu dans la réservation en base
//    (lib/sejours-paiement : commandePourReservation) : tout montant envoyé
//    par le navigateur est ignoré.
//  • Échéance : expire_le = maintenant + délai saisi dans les panneaux.
//    Passé ce délai, la réservation ne retient plus de place.
//  • Relance : { code, payment_method } redonne une commande pour une
//    réservation encore dans les délais (paiement échoué ou abandonné).
// ══════════════════════════════════════════════════════════════
import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { guardPublicBody, PUBLIC_FORM_LIMIT } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { chargerOffreVente } from '@/lib/sejours-serveur'
import { calculerDevis, lireDemande, validerContact, verifierCapacites, type ContactClient, type SejourEvenement } from '@/lib/sejours'
import { avecVerrou, stockageSupabase, VerrouOccupe } from '@/lib/sejours-verrou'
import { commandePourReservation, methodeOuverte } from '@/lib/sejours-paiement'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const RE_CODE = /^SEJ-[0-9A-F]{12}$/
const nouveauCode = () => `SEJ-${crypto.randomBytes(6).toString('hex').toUpperCase()}`

const paiementOuvert = (ev: SejourEvenement) =>
    ev.publie && ev.paiement_actif && Number(ev.delai_paiement_minutes) > 0

// POST /api/sejours/[slug]/reservation
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
    const { body, rejection } = await guardPublicBody(request, 'sejours-reservation', PUBLIC_FORM_LIMIT)
    if (rejection) return rejection

    // Application : réservation au nom du compte du jeton (e-mail du compte) ; jeton refusé → 401.
    const preuve = await preuveFacultative(request)
    if (preuve === 'invalide') return refusMobile(request)
    if (preuve && !preuve.email) return refusCompteSansEmail()

    const { slug } = await params
    if (!SLUG.test(slug)) return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })

    const c = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    const methode = String(c.payment_method ?? '')
    const codeRelance = typeof c.code === 'string' ? c.code.trim().toUpperCase() : ''

    let contact: ContactClient | null = null
    if (codeRelance) {
        if (!RE_CODE.test(codeRelance)) return NextResponse.json({ error: 'Code de réservation invalide.' }, { status: 400 })
    } else {
        const v = validerContact(preuve?.email && body && typeof body === 'object' ? { ...body, email: preuve.email } : body)
        if (!v.ok) return NextResponse.json({ error: v.erreur }, { status: 400 })
        if (!v.valeur.email) return NextResponse.json({ error: 'Un e-mail est requis : le justificatif y est envoyé.' }, { status: 400 })
        contact = v.valeur
    }

    try {
        if (!(await methodeOuverte(db, methode))) {
            return NextResponse.json({ error: 'Moyen de paiement indisponible.' }, { status: 400 })
        }
        const premiere = await chargerOffreVente(slug)
        if (!premiere || !premiere.evenement.publie) {
            return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })
        }
        if (!paiementOuvert(premiere.evenement)) {
            return NextResponse.json({ error: 'La réservation payante n’est pas ouverte.' }, { status: 403 })
        }
        const evenementId = premiere.evenement.id
        return await avecVerrou(stockageSupabase(db), evenementId, () =>
            contact ? reserver(slug, body, contact, methode) : relancer(evenementId, codeRelance, methode))
    } catch (e) {
        if (e instanceof VerrouOccupe) return NextResponse.json({ error: e.message }, { status: 503 })
        console.error('[sejours/reservation]', e)
        return NextResponse.json({ error: 'Réservation momentanément indisponible.' }, { status: 500 })
    }
}

/** Relit l'offre, contrôle les places, insère la réservation puis sa commande. Sous le verrou. */
async function reserver(slug: string, body: unknown, contact: ContactClient, methode: string): Promise<NextResponse> {
    const offre = await chargerOffreVente(slug)
    if (!offre || !paiementOuvert(offre.evenement)) {
        return NextResponse.json({ error: 'La réservation payante n’est pas ouverte.' }, { status: 403 })
    }

    const devis = calculerDevis(lireDemande(body), offre.catalogue)
    if (!devis.ok) return NextResponse.json({ error: devis.erreur }, { status: 400 })
    if (!(devis.valeur.montant_total > 0)) return NextResponse.json({ error: 'Montant nul : rien à payer.' }, { status: 400 })
    const place = verifierCapacites(devis.valeur, offre.reservations, offre.catalogue)
    if (!place.ok) return NextResponse.json({ error: place.erreur }, { status: 409 })

    const d = devis.valeur
    const ligne = {
        evenement_id: offre.evenement.id,
        statut: 'attente_paiement',
        expire_le: new Date(Date.now() + Number(offre.evenement.delai_paiement_minutes) * 60_000).toISOString(),
        ...contact,
        personnes: d.personnes,
        logement_id: d.logement_id,
        unites: d.unites,
        forfait_id: d.forfait_id,
        date_arrivee: d.date_arrivee,
        date_depart: d.date_depart,
        // Location à la journée (migration 20261204) : seulement si des journées sont choisies.
        ...(d.journees?.length ? { journees: d.journees } : {}),
        nuits: d.nuits,
        prix_nuit: d.prix_nuit,
        montant_logement: d.montant_logement,
        options: d.options,
        montant_total: d.montant_total,
        devise: d.devise,
    }

    // Seule une collision de code (23505) justifie un nouvel essai.
    let code = ''
    let id = ''
    let echec: { code?: string; message: string } | null = null
    for (let essai = 0; essai < 3; essai++) {
        code = nouveauCode()
        const { data, error } = await db.from('sejour_reservations').insert({ ...ligne, code_qr: code }).select('id').single()
        echec = error
        if (!error) id = String(data?.id ?? '')
        if (!error || error.code !== '23505') break
    }
    if (echec || !id) {
        console.error('[sejours/reservation]', echec)
        return NextResponse.json({ error: 'Réservation non enregistrée. Réessayez.' }, { status: 500 })
    }

    const commande = await commandePourReservation(db, id, methode)
    if (!commande.ok) return NextResponse.json({ error: commande.erreur }, { status: commande.statut })

    return NextResponse.json({
        success: true,
        code,
        statut: 'attente_paiement',
        order_id: commande.order_id,
        requires_payment: true,
        amount: commande.montant,
        currency: commande.devise,
        payment_method: commande.payment_method,
        expire_le: commande.expire_le,
        devis: d,
    }, { status: 201 })
}

/** Nouvelle commande (ou commande en cours) pour une réservation existante. Sous le verrou. */
async function relancer(evenementId: string, code: string, methode: string): Promise<NextResponse> {
    const { data, error } = await db.from('sejour_reservations')
        .select('id').eq('code_qr', code).eq('evenement_id', evenementId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return NextResponse.json({ error: 'Réservation introuvable.' }, { status: 404 })

    const commande = await commandePourReservation(db, String(data.id), methode)
    if (!commande.ok) return NextResponse.json({ error: commande.erreur }, { status: commande.statut })
    return NextResponse.json({
        success: true,
        code,
        statut: 'attente_paiement',
        order_id: commande.order_id,
        requires_payment: true,
        amount: commande.montant,
        currency: commande.devise,
        payment_method: commande.payment_method,
        expire_le: commande.expire_le,
    })
}
