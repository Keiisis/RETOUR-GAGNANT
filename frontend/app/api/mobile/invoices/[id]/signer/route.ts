// ══════════════════════════════════════════════════════════════
//  POST /api/mobile/invoices/[id]/signer — signer un DEVIS depuis l'app.
//
//  Même écriture que le portail (/api/documents/sign) : le devis passe
//  « accepte » avec la signature et l'heure, AUCUNE facture n'est créée (elle
//  naît au paiement). Différence voulue : seul un devis « envoye » se signe,
//  comme le bouton « Signer ce devis » de l'espace client (canSign).
//
//  Signature : même règle que /api/mobile/proposals/[id]/sign — tracé
//  transmis, ou signature enregistrée appliquée d'office si le client a
//  choisi auto_sign = 'auto'. Identité : le jeton, jamais le corps.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { getMobileUser, refusMobile } from '@/lib/mobile-auth'
import { guardPublic } from '@/lib/api-guard'
import { PAYMENT_ROUTE_LIMIT } from '@/lib/rate-limit'
import { supabaseServeur as supabase } from '@/lib/supabase-serveur'
import { documentDuClient } from '@/lib/mobile-document-actions'

const nonSignable = (statut?: string) => NextResponse.json(
    { error: 'Ce devis ne peut plus être signé.', code: 'NON_SIGNABLE', statut },
    { status: 409 },
)

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const compte = await getMobileUser(req)
    if (!compte) return refusMobile(req)
    const clientId = compte.id
    const trop = guardPublic(req, 'mobile/invoices/signer', PAYMENT_ROUTE_LIMIT, clientId)
    if (trop) return trop

    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const doc = await documentDuClient(id, compte)
    if (!doc) return NextResponse.json({ error: 'Document introuvable' }, { status: 404 })
    if (doc.type !== 'devis' || doc.status !== 'envoye') return nonSignable(doc.status)

    const { data: sig } = await supabase
        .from('client_signatures')
        .select('signature_data, auto_sign')
        .eq('client_id', clientId)
        .maybeSingle()

    const traceFournie = String(body?.signature_data || '').trim()
    if (traceFournie && (!traceFournie.startsWith('data:image/') || traceFournie.length > 700_000)) {
        return NextResponse.json({ error: 'Format de signature invalide.' }, { status: 400 })
    }
    const automatique = !traceFournie && sig?.auto_sign === 'auto' && !!sig?.signature_data
    const trace = traceFournie || (automatique ? String(sig!.signature_data) : '')
    if (!trace) {
        return NextResponse.json(
            { error: 'Signature requise.', signature_enregistree: !!sig?.signature_data, auto_sign: sig?.auto_sign || 'ask' },
            { status: 400 },
        )
    }

    const signedAt = new Date().toISOString()
    const { data: signe, error } = await supabase
        .from('documents_financiers')
        .update({ status: 'accepte', signature_url: trace, signed_at: signedAt })
        .eq('id', doc.id)
        // Garde atomique : deux signatures simultanées ne passent pas toutes deux.
        .eq('status', 'envoye')
        .select('id')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    // Course perdue : le devis a changé d'état entre la lecture et l'écriture.
    if (!signe || signe.length === 0) return nonSignable()

    if (traceFournie && body?.memoriser === true) {
        await supabase.from('client_signatures').upsert({
            client_id: clientId,
            signature_data: traceFournie,
            auto_sign: ['ask', 'auto', 'never'].includes(String(body.auto_sign)) ? String(body.auto_sign) : 'ask',
            updated_at: signedAt,
        }, { onConflict: 'client_id' }).then(() => undefined, () => undefined)
    }

    return NextResponse.json({ success: true, automatique, signed_at: signedAt })
}
