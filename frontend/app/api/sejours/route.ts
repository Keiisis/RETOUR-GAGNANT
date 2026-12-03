import { NextResponse } from 'next/server'
import { guardPublic, TELEMETRY_LIMIT } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'

// GET /api/sejours : occasions ouvertes du service « Séjours & navettes »
// (Vodun Days, fêtes de fin d'année…). Seules les occasions marquées
// « visible sur le site » et pas encore terminées ; aucune donnée interne.
export async function GET(request: Request) {
    const trop = guardPublic(request, 'sejours-liste', TELEMETRY_LIMIT)
    if (trop) return trop
    try {
        const aujourdhui = new Date().toISOString().slice(0, 10)
        const { data, error } = await db.from('sejour_evenements')
            .select('slug, titre, lieu, date_debut, date_fin, preresa_active, paiement_actif')
            .eq('publie', true)
            .gte('date_fin', aujourdhui)
            .order('date_debut')
        if (error) throw new Error(error.message)
        return NextResponse.json({ occasions: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (e) {
        console.error('[sejours/liste]', e)
        return NextResponse.json({ error: 'Service momentanément indisponible.' }, { status: 500 })
    }
}
