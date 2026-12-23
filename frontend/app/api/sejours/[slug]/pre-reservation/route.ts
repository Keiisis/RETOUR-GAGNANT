// ══════════════════════════════════════════════════════════════
//  Pré-réservation d'un séjour événementiel (phase 1, sans paiement).
//
//  Le navigateur n'envoie que des choix (personnes, logement, forfait ou
//  dates, options) : les prix sont relus en base et le total recalculé
//  ici. Les capacités (logement par nuit, navette par jour, options
//  plafonnées) sont contrôlées avant l'enregistrement.
//
//  Anti-abus : même garde que les autres formulaires publics
//  (guardPublicBody : débit par IP + analyse WAF du corps).
// ══════════════════════════════════════════════════════════════
import { NextResponse, after } from 'next/server'
import crypto from 'crypto'
import { guardPublicBody, PUBLIC_FORM_LIMIT } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { chargerOffreVente } from '@/lib/sejours-serveur'
import { calculerDevis, lireDemande, validerContact, verifierCapacites, type ContactClient, type Devis } from '@/lib/sejours'
import { sendEmail, getEmailConfig, emailInfoCard } from '@/lib/email'
import { sendWhatsAppNotification } from '@/lib/whatsapp'
import { avecVerrou, stockageSupabase, VerrouOccupe } from '@/lib/sejours-verrou'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Code unique de la réservation : il deviendra le contenu du justificatif QR (phase 2). */
const nouveauCode = () => `SEJ-${crypto.randomBytes(6).toString('hex').toUpperCase()}`

const ENTITES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ENTITES[c])

/**
 * Prévient l'équipe, comme les autres formulaires publics : e-mail à
 * l'adresse admin des réglages, puis WhatsApp (sans effet si non configuré).
 * Exécuté après la réponse ; un échec n'annule pas la pré-réservation.
 */
async function notifierEquipe(titre: string, code: string, contact: ContactClient, d: Devis, libelleLogement: string) {
    const lignes: Array<[string, string]> = [
        ['Code', code],
        ['Client', `${contact.prenom} ${contact.nom}`.trim()],
        ['E-mail', contact.email || '-'],
        ['Téléphone', contact.telephone || '-'],
        ['Pays', contact.pays || '-'],
        ['Personnes', String(d.personnes)],
        ['Logement', libelleLogement || 'Non logé'],
        ['Dates', d.date_arrivee ? `${d.date_arrivee} → ${d.date_depart} (${d.nuits} nuit(s), ${d.unites} unité(s))` : '-'],
        ['Options', d.options.map(o => `${o.libelle} × ${o.quantite}`).join(', ') || '-'],
        ['Montant', `${d.montant_total} ${d.devise}`],
    ]
    try {
        const config = await getEmailConfig()
        if (config.adminEmail) {
            const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1B2A4A;">
                <h2 style="color:#008751;">Nouvelle pré-réservation : ${esc(titre)}</h2>
                ${emailInfoCard(lignes.map(([k, v]): [string, string] => [esc(k), esc(v)]))}
                ${contact.message_client ? `<p><strong>Message :</strong> ${esc(contact.message_client)}</p>` : ''}
            </div>`
            const r = await sendEmail({
                to: config.adminEmail,
                subject: `Pré-réservation ${titre} : ${`${contact.prenom} ${contact.nom}`.trim()}`,
                html,
                context: 'admin_notification',
                relatedId: code,
            })
            if (!r.success) console.error('[sejours/pre-reservation] e-mail équipe non envoyé :', r.error)
        }
    } catch (e) {
        console.error('[sejours/pre-reservation] e-mail équipe :', e)
    }
    try {
        await sendWhatsAppNotification(`Nouvelle pré-réservation ${titre}\n${lignes.map(([k, v]) => `${k} : ${v}`).join('\n')}`)
    } catch (e) {
        console.error('[sejours/pre-reservation] WhatsApp :', e)
    }
}

// POST /api/sejours/[slug]/pre-reservation
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
    const { body, rejection } = await guardPublicBody(request, 'sejours-pre-reservation', PUBLIC_FORM_LIMIT)
    if (rejection) return rejection

    const { slug } = await params
    if (!SLUG.test(slug)) return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })

    // Application : pré-réservation au nom du compte du jeton (e-mail du compte) ; jeton refusé → 401.
    const preuve = await preuveFacultative(request)
    if (preuve === 'invalide') return refusMobile(request)
    if (preuve && !preuve.email) return refusCompteSansEmail()
    const contact = validerContact(preuve?.email && body && typeof body === 'object' ? { ...body, email: preuve.email } : body)
    if (!contact.ok) return NextResponse.json({ error: contact.erreur }, { status: 400 })

    try {
        const premiere = await chargerOffreVente(slug)
        if (!premiere || !premiere.evenement.publie) {
            return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 })
        }
        if (!premiere.evenement.preresa_active) {
            return NextResponse.json({ error: 'Les pré-réservations ne sont pas ouvertes.' }, { status: 403 })
        }
        // Contrôle des places + insertion sous le verrou de l'événement :
        // l'offre (et les réservations) est relue une fois le verrou pris.
        return await avecVerrou(stockageSupabase(db), premiere.evenement.id, () => enregistrer(slug, body, contact.valeur))
    } catch (e) {
        if (e instanceof VerrouOccupe) return NextResponse.json({ error: e.message }, { status: 503 })
        console.error('[sejours/pre-reservation]', e)
        return NextResponse.json({ error: 'Pré-réservation momentanément indisponible.' }, { status: 500 })
    }
}

/** Relit l'offre, contrôle les places et insère. Appelé sous le verrou de l'événement. */
async function enregistrer(slug: string, body: unknown, contact: ContactClient): Promise<NextResponse> {
        const offre = await chargerOffreVente(slug)
        if (!offre || !offre.evenement.publie || !offre.evenement.preresa_active) {
            return NextResponse.json({ error: 'Les pré-réservations ne sont pas ouvertes.' }, { status: 403 })
        }

        const devis = calculerDevis(lireDemande(body), offre.catalogue)
        if (!devis.ok) return NextResponse.json({ error: devis.erreur }, { status: 400 })
        const place = verifierCapacites(devis.valeur, offre.reservations, offre.catalogue)
        if (!place.ok) return NextResponse.json({ error: place.erreur }, { status: 409 })

        const d = devis.valeur
        const ligne = {
            evenement_id: offre.evenement.id,
            statut: 'pre_reservation',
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

        // Une collision de code (contrainte d'unicité, 23505) est la seule
        // raison de réessayer ; toute autre erreur est renvoyée telle quelle.
        let code = ''
        let echec: { code?: string; message: string } | null = null
        for (let essai = 0; essai < 3; essai++) {
            code = nouveauCode()
            const { error } = await db.from('sejour_reservations').insert({ ...ligne, code_qr: code })
            echec = error
            if (!error || error.code !== '23505') break
        }
        if (echec) {
            console.error('[sejours/pre-reservation]', echec)
            return NextResponse.json({ error: 'Pré-réservation non enregistrée. Réessayez.' }, { status: 500 })
        }

        const lg = offre.catalogue.logements.find(l => l.id === d.logement_id)
        after(() => notifierEquipe(offre.evenement.titre, code, contact, d, lg ? `${lg.site} · ${lg.type}` : ''))

        return NextResponse.json({
            success: true,
            code,
            statut: 'pre_reservation',
            montant_total: d.montant_total,
            devise: d.devise,
            devis: d,
        }, { status: 201 })
}
