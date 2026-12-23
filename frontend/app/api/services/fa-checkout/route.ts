import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { scanRequestBody } from '@/lib/waf'
import { toXOFStrict } from '@/lib/server-rates'
import { isSlotBookable } from '@/lib/availability'
import { guardPublic } from '@/lib/api-guard'
import { PAYMENT_ROUTE_LIMIT } from '@/lib/rate-limit'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
)

// ══════════════════════════════════════════════════════════════
// POST /api/services/fa-checkout : Consultation Fa & Racines.
// Crée la commande CÔTÉ SERVEUR avec le PRIX FIXÉ ICI (jamais celui du
// client), lu depuis les tarifs admin du service, converti en XOF (taux BCEAO).
// La commande entre ensuite dans le pipeline standard : widget Kkiapay/
// FedaPay avec { order_id } → /api/checkout/verify → webhook (filet) →
// facture + reçu automatiques.
// L'acceptation de la clause de mise en relation est OBLIGATOIRE et
// horodatée dans la commande.
// ══════════════════════════════════════════════════════════════

/** Extrait un montant EUR d'un libellé tarifaire (« 350 € », « 1 200 € »). */
function parseEur(s: string): number | null {
    const clean = String(s || '').replace(/[^\d,.]/g, '')
    const m = clean.match(/(\d+(?:[.,]\d+)?)/)
    if (!m) return null
    const n = Number(m[1].replace(',', '.'))
    return isFinite(n) && n > 0 ? n : null
}

/**
 * Tarifs pilotés EXCLUSIVEMENT depuis l'admin (services.pricing_options du
 * service « consultation-fa-racines ») : MÊME source que la page et le
 * calculateur. AUCUN prix codé en dur : si le tarif n'est pas configuré,
 * la commande est refusée (jamais de montant de repli obsolète facturé).
 * Le prix reste fixé CÔTÉ SERVEUR : le client ne l'envoie jamais.
 */
async function getPriceEUR(mode: 'presentiel' | 'visio'): Promise<number | null> {
    const { data } = await supabase
        .from('services').select('pricing_options').eq('slug', 'consultation-fa-racines').maybeSingle()
    const opts = data?.pricing_options as Array<{ label: string; price: string }> | undefined
    if (!Array.isArray(opts)) return null
    const find = (needle: string) => {
        const o = opts.find(x => (x.label || '').toLowerCase().includes(needle))
        return o ? parseEur(o.price) : null
    }
    return mode === 'presentiel' ? (find('présentiel') ?? find('presentiel')) : find('visio')
}

export async function POST(request: NextRequest) {
    const trop = guardPublic(request, 'services/fa-checkout', PAYMENT_ROUTE_LIMIT)
    if (trop) return trop

    try {
        const { body: scanned, rejection } = await scanRequestBody(request)
        if (rejection) return rejection
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body = (scanned ?? {}) as any

        const mode = body.mode === 'visio' ? 'visio' as const : body.mode === 'presentiel' ? 'presentiel' as const : null
        const priestId = String(body.priest_id || '').trim() || null
        // Creneau souhaite (facultatif tant qu'aucun horaire n'est configure)
        const rdvDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.rdv_date || '')) ? String(body.rdv_date) : null
        const rdvHeure = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.rdv_heure || '')) ? String(body.rdv_heure).slice(0, 5) : null
        const customerName = String(body.customer_name || '').trim()
        // Application : commande au nom du compte du jeton (e-mail du compte) ; jeton refusé → 401.
        const preuve = await preuveFacultative(request)
        if (preuve === 'invalide') return refusMobile(request)
        if (preuve && !preuve.email) return refusCompteSansEmail()
        const customerEmail = preuve ? preuve.email : String(body.customer_email || '').trim().toLowerCase()
        const customerPhone = String(body.customer_phone || '').trim()
        const clauseAccepted = body.clause_accepted === true

        if (!mode) return NextResponse.json({ error: 'Formule invalide (présentiel ou visio).' }, { status: 400 })
        if (!customerName || !customerPhone) return NextResponse.json({ error: 'Nom et téléphone requis.' }, { status: 400 })
        if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
            return NextResponse.json({ error: 'Email invalide.' }, { status: 400 })
        }
        if (!clauseAccepted) {
            return NextResponse.json({ error: 'Vous devez accepter la clause de mise en relation pour poursuivre.' }, { status: 400 })
        }

        // Prix fixé serveur (source admin uniquement) : jamais fourni par le client
        const amountEUR = await getPriceEUR(mode)
        if (!amountEUR) {
            return NextResponse.json(
                { error: 'Tarif non configuré pour cette formule. Contactez-nous : nous régularisons immédiatement.' },
                { status: 503 },
            )
        }
        // Conversion par l'autorité unique serveur (taux réels de la table
        // currencies). Si le taux manque, on refuse plutôt que de facturer faux.
        const amountXOF = await toXOFStrict(amountEUR, 'EUR')
        if (amountXOF === null || amountXOF <= 0) {
            return NextResponse.json(
                { error: 'Taux de change EUR indisponible. Réessayez dans un instant.' },
                { status: 503 },
            )
        }

        // Prêtre choisi (facultatif) : validé en base : actif uniquement.
        let priestLabel = ''
        let priestRef: string | null = null
        let priestLieu: string | null = null
        if (priestId) {
            const { data: priest } = await supabase
                .from('fa_priests').select('id, nom, prenom, titre, localisation')
                .eq('id', priestId).eq('is_active', true).maybeSingle()
            if (!priest) {
                return NextResponse.json({ error: 'Prêtre indisponible. Actualisez la page.' }, { status: 400 })
            }
            priestRef = priest.id
            priestLabel = `${priest.prenom || ''} ${priest.nom || ''}`.trim()
            // Lieu du prêtre, relu en base (jamais celui du client), borné : notes du dossier.
            priestLieu = String(priest.localisation || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null
        }

        // Le creneau doit encore etre libre au moment de payer
        if (rdvDate && rdvHeure) {
            const { ok, reason } = await isSlotBookable(supabase, rdvDate, rdvHeure, 'fa')
            if (!ok && reason !== 'Horaires non configurés') {
                return NextResponse.json(
                    { error: `Ce creneau n'est plus disponible : ${reason}. Choisissez-en un autre.` },
                    { status: 409 },
                )
            }
        }

        const modeLabel = mode === 'presentiel' ? 'Présentiel' : 'Visio'
        const title = `Consultation Fa & Racines : ${modeLabel} (${amountEUR} €)`
            + (priestLabel ? ` : ${priestLabel}` : '')

        const { data: order, error } = await supabase
            .from('orders')
            .insert({
                product_id: null,
                product_title: title,
                quantity: 1,
                amount: amountXOF,
                currency: 'XOF',
                customer_name: customerName,
                customer_email: customerEmail,
                customer_phone: customerPhone,
                payment_method: body.payment_method === 'fedapay' ? 'fedapay' : 'kkiapay',
                payment_status: 'pending',
                // Origine du dossier ouvert au paiement (lib/commande-apres-paiement).
                ...(preuve ? { source: 'mobile' } : {}),
                cart_items: [{
                    title,
                    quantity: 1,
                    price: amountXOF,
                    service: 'consultation-fa-racines',
                    mode,
                    price_eur: amountEUR,
                    priest_id: priestRef,
                    priest_name: priestLabel || null,
                    priest_localisation: priestLieu,
                    rdv_date: rdvDate,
                    rdv_heure: rdvHeure,
                    clause_mise_en_relation_acceptee_le: new Date().toISOString(),
                }],
            })
            .select('id')
            .single()

        if (error) {
            console.error('[fa-checkout] insert error:', error.message)
            return NextResponse.json({ error: `Erreur DB: ${error.message}` }, { status: 500 })
        }

        return NextResponse.json({
            success: true,
            order_id: order.id,
            amount_xof: amountXOF,
            amount_eur: amountEUR,
            mode,
        })
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, { status: 500 })
    }
}
