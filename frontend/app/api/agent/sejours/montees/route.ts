// GET /api/agent/sejours/montees?evenement_id=… : montées enregistrées
// (onglet « Montées » des panneaux Admin et Agent). Les noms viennent des
// réservations déjà chargées par le panneau : rien d'autre ne sort ici.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const evenementId = request.nextUrl.searchParams.get('evenement_id') || ''
    if (!UUID.test(evenementId)) return NextResponse.json({ error: 'evenement_id invalide' }, { status: 400 })

    const { data, error } = await db.from('sejour_montees')
        .select('id, reservation_id, navette_id, depart_id, jour, passager, created_at')
        .eq('evenement_id', evenementId)
        .order('created_at', { ascending: false })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ montees: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}
