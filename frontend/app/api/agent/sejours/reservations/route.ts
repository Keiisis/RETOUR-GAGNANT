// ══════════════════════════════════════════════════════════════
//  Suivi des réservations de séjour (panneaux Admin ET Agent) :
//  statut, unité attribuée, notes internes.
//
//  Réactiver une réservation annulée revérifie les capacités : la place
//  a pu être revendue entre-temps.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { chargerOffreInterne } from '@/lib/sejours-serveur'
import { avecVerrou, stockageSupabase, VerrouOccupe } from '@/lib/sejours-verrou'
import { STATUTS_ACTIFS, STATUTS_RESERVATION, verifierCapacites, type SejourReservation, type StatutReservation } from '@/lib/sejours'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const estStatut = (s: unknown): s is StatutReservation =>
    typeof s === 'string' && (STATUTS_RESERVATION as readonly string[]).includes(s)

// PATCH { id, statut?, unite_attribuee?, notes? }
export async function PATCH(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const body: Record<string, unknown> = await request.json().catch(() => ({}))
    const id = String(body.id || '')
    if (!UUID.test(id)) return NextResponse.json({ error: 'id requis' }, { status: 400 })

    const maj: Record<string, unknown> = {}
    let statut: StatutReservation | null = null
    if ('statut' in body) {
        const s = body.statut
        if (!estStatut(s)) return NextResponse.json({ error: 'Statut inconnu.' }, { status: 400 })
        statut = s
        maj.statut = s
    }
    if ('unite_attribuee' in body) {
        const u = String(body.unite_attribuee ?? '').trim()
        if (u.length > 200) return NextResponse.json({ error: 'Unité attribuée trop longue.' }, { status: 400 })
        maj.unite_attribuee = u
    }
    if ('notes' in body) {
        const n = String(body.notes ?? '').trim()
        if (n.length > 5000) return NextResponse.json({ error: 'Notes trop longues.' }, { status: 400 })
        maj.notes = n
    }
    if (!Object.keys(maj).length) return NextResponse.json({ error: 'Aucun champ à modifier.' }, { status: 400 })

    const { data, error } = await db.from('sejour_reservations').select('*').eq('id', id).maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Réservation introuvable.' }, { status: 404 })
    const resa = data as SejourReservation

    const mettreAJour = async (): Promise<NextResponse> => {
        const { data: reservation, error: errMaj } = await db
            .from('sejour_reservations')
            .update({ ...maj, updated_at: new Date().toISOString() })
            .eq('id', id).select().single()
        if (errMaj) return NextResponse.json({ error: errMaj.message }, { status: 500 })
        return NextResponse.json({ success: true, reservation })
    }

    // Réactiver une réservation reprend des places : contrôle + mise à jour
    // sous le verrou de l'événement, comme une nouvelle pré-réservation.
    if (statut && STATUTS_ACTIFS.includes(statut) && !STATUTS_ACTIFS.includes(resa.statut)) {
        try {
            return await avecVerrou(stockageSupabase(db), resa.evenement_id, async () => {
                const offre = await chargerOffreInterne(resa.evenement_id)
                if (!offre) return NextResponse.json({ error: 'Événement introuvable.' }, { status: 404 })
                const place = verifierCapacites(resa, offre.reservations, offre.catalogue, resa.id)
                if (!place.ok) return NextResponse.json({ error: place.erreur }, { status: 409 })
                return mettreAJour()
            })
        } catch (e) {
            if (e instanceof VerrouOccupe) return NextResponse.json({ error: e.message }, { status: 503 })
            return NextResponse.json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, { status: 500 })
        }
    }

    return mettreAJour()
}
