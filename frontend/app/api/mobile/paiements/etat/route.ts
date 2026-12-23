// ══════════════════════════════════════════════════════════════
//  GET /api/mobile/paiements/etat?type=<commande|proposition|document|billet>&id=<uuid>&tx=<transaction>
//
//  Où en est ce paiement ? Une seule réponse, sens des états dans
//  lib/etat-paiement. Lecture seule : solder reste à /api/checkout/verify,
//  aux routes de confirmation et au webhook.
//  Identité : le jeton. Cible d'un autre compte = 404, comme une inconnue.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { supabaseServeur as supabase } from '@/lib/supabase-serveur'
import { getMobileUser, refusMobile } from '@/lib/mobile-auth'
import { guardPublic } from '@/lib/api-guard'
import { VERIFY_LIMIT } from '@/lib/rate-limit'
import { estUuid } from '@/lib/mobile-paiement'
import { etatPaiement, TYPES_PAIEMENT } from '@/lib/etat-paiement'

export async function GET(req: NextRequest) {
    const compte = await getMobileUser(req)
    if (!compte) return refusMobile(req)
    const trop = guardPublic(req, 'mobile/paiements/etat', VERIFY_LIMIT, compte.id)
    if (trop) return trop

    const q = req.nextUrl.searchParams
    const type = TYPES_PAIEMENT.find(t => t === q.get('type'))
    const id = String(q.get('id') || '').trim().toLowerCase()
    const tx = String(q.get('tx') || '').trim()
    if (!type || tx.length > 128) return NextResponse.json({ error: 'Paramètres invalides' }, { status: 400 })

    const r = estUuid(id) ? await etatPaiement(supabase, { type, id, tx, compte }) : 'introuvable'
    if (r === 'introuvable') return NextResponse.json({ error: 'Paiement introuvable' }, { status: 404 })
    if (r === 'indisponible') return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
    return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } })
}
