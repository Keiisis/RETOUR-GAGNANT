// ══════════════════════════════════════════════════════════════
//  POST /api/logements/dossier-fee/checkout : commande des frais de
//  dossier LOGEMENT, pour l'application et le site.
//
//  L'app encaissait un montant calculé sur le téléphone (parité, TTC, cache)
//  sans aucune commande serveur. Ici le serveur crée la commande `pending`
//  au tarif lu en base (même source que GET /api/logements/dossier-fee, TTC
//  converti en XOF comme le rapprochement de /api/mobile/dossiers), et rend
//  le seul montant à encaisser. Suite : widget avec { order_id } →
//  /api/checkout/verify (ou webhook) → le serveur ouvre le dossier Logement
//  (lib/commande-apres-paiement) avec { formule, lead_id, notes } du corps.
//
//  Application : preuve mobile, 401 si le jeton est refusé, 403 COMPTE_SANS_EMAIL.
//  Site, visiteur sans compte : { nom, prenom, email, telephone } saisis, comme
//  fa-checkout ; le dossier n'est alors rattaché à aucun compte. Ni jeton ni
//  coordonnées : 401. 409 FRAIS_NON_FIXES si l'admin n'a pas fixé le tarif.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { toXOFStrict } from '@/lib/server-rates'
import { ttcFromHt } from '@/lib/tax'
import { guardPublic } from '@/lib/api-guard'
import { PAYMENT_ROUTE_LIMIT } from '@/lib/rate-limit'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'
import { motifOuRien } from '@/lib/mobile-paiement'

/** Formules proposées par l'application (LogementScreen) et par le site (services/logement/programme). */
const FORMULES = ['Comptant', 'Mensualité', 'À définir', 'Location-accession', 'Comptant / crédit']
const saisi = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || '',
)

export async function POST(request: NextRequest) {
    const trop = guardPublic(request, 'logements/dossier-fee/checkout', PAYMENT_ROUTE_LIMIT)
    if (trop) return trop

    try {
        const preuve = await preuveFacultative(request)
        if (preuve === 'invalide') return refusMobile(request)
        if (preuve && !preuve.email) return refusCompteSansEmail()

        const body = await request.json().catch(() => ({})) as {
            payment_method?: unknown; formule?: unknown; lead_id?: unknown; notes?: unknown
            nom?: unknown; prenom?: unknown; email?: unknown; telephone?: unknown
        }
        const email = preuve ? preuve.email : saisi(body.email, 200).toLowerCase()
        const telephone = saisi(body.telephone, 40)
        if (!preuve && (!saisi(body.nom, 120) || (!email && !telephone))) return refusMobile(request)
        if (!preuve && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Email invalide.' }, { status: 400 })
        /* Ce dont le dossier a besoin, ouvert par le SERVEUR au paiement (lib/commande-apres-paiement) :
           formule (liste fermée), prospect (identifiant), notes du projet (texte borné). */
        const formule = FORMULES.includes(String(body.formule)) ? String(body.formule) : null
        let leadId = /^[A-Za-z0-9-]{1,64}$/.test(String(body.lead_id ?? '')) ? String(body.lead_id) : null
        /* Prospect : retenu seulement s'il a été déposé avec l'e-mail de CE compte
           (logement_leads.email, pris sur le jeton par /api/logements/lead) ou avec
           les coordonnées de ce visiteur. Sinon ignoré : le dossier ne pointe pas
           vers la fiche d'un tiers. */
        if (leadId) {
            const fiche = supabase.from('logement_leads').select('id').eq('id', leadId)
            const { data: lead, error: errLead } = await (email ? fiche.ilike('email', motifOuRien(email)) : fiche.eq('telephone', telephone)).maybeSingle()
            if (errLead || !lead) leadId = null
        }
        const notesClient = String(body.notes ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000) || null

        // Tarif : page_sections logement/form_settings, HT, comme GET /api/logements/dossier-fee.
        const { data: reglage, error: errReglage } = await supabase
            .from('page_sections').select('content')
            .eq('page', 'logement').eq('section_key', 'form_settings').maybeSingle()
        if (errReglage) return NextResponse.json({ error: 'Tarif indisponible. Réessayez dans un instant.' }, { status: 503 })
        const c = (reglage?.content || {}) as Record<string, unknown>
        const ht = Number(c.dossier_amount)
        if (!Number.isFinite(ht) || ht <= 0) {
            return NextResponse.json(
                { error: 'Les frais de dossier ne sont pas encore fixés.', code: 'FRAIS_NON_FIXES' },
                { status: 409 },
            )
        }
        const devise = String(c.dossier_currency || 'EUR').toUpperCase()
        const ttc = ttcFromHt(ht, devise)
        const amountXof = await toXOFStrict(ttc, devise)
        const htXof = await toXOFStrict(ht, devise)
        if (amountXof === null || amountXof <= 0 || htXof === null) {
            return NextResponse.json({ error: `Taux de change ${devise} indisponible. Réessayez dans un instant.` }, { status: 503 })
        }

        const { data: profil } = preuve
            ? await supabase.from('client_profiles').select('nom, prenom, phone').eq('id', preuve.id).maybeSingle()
            : { data: { nom: saisi(body.nom, 120), prenom: saisi(body.prenom, 120), phone: telephone } }
        const nom = [profil?.prenom, profil?.nom].map(s => String(s || '').trim()).filter(Boolean).join(' ')
        const title = 'Frais de constitution de dossier Logement'

        const { data: order, error } = await supabase
            .from('orders')
            .insert({
                product_id: null,
                product_title: title,
                quantity: 1,
                amount: amountXof,
                currency: 'XOF',
                customer_name: nom || email,
                customer_email: email || null,
                customer_phone: String(profil?.phone || ''),
                payment_method: body.payment_method === 'fedapay' ? 'fedapay' : 'kkiapay',
                payment_status: 'pending',
                // Ligne sans produit : /api/mobile/dossiers la reconnaît par `service`.
                // `price` HT : la facture de verify ajoute la TVA (total = amount).
                cart_items: [{
                    title,
                    quantity: 1,
                    price: htXof,
                    service: 'logement-dossier',
                    montant_ht: ht,
                    devise_tarif: devise,
                    formule,
                    lead_id: leadId,
                    notes_client: notesClient,
                }],
                // Origine du dossier ouvert au paiement (lib/commande-apres-paiement) : compte rattaché pour l'app seulement.
                ...(preuve ? { source: 'mobile' } : {}),
            })
            .select('id')
            .single()

        if (error || !order) {
            console.error('[logements/dossier-fee/checkout] insert:', error?.message)
            return NextResponse.json({ error: 'Commande non créée. Réessayez dans un instant.' }, { status: 500 })
        }

        return NextResponse.json({ order_id: order.id, amount_xof: amountXof })
    } catch (e) {
        console.error('[logements/dossier-fee/checkout]', e instanceof Error ? e.message : e)
        return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
    }
}
