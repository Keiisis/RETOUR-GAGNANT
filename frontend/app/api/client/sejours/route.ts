// GET /api/client/sejours : justificatifs de séjour du client connecté.
// L'espace client relie déjà les commandes par l'adresse e-mail du compte ;
// les réservations payées le sont de la même façon. Seul le lien signé du
// justificatif sort (la table reste fermée à la clé publique).
import { NextRequest, NextResponse } from 'next/server'
import { getClientUser } from '@/lib/client-auth'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { lienJustificatif } from '@/lib/sejours-paiement'

export async function GET(request: NextRequest) {
    const user = await getClientUser(request)
    if (!user?.email) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    const { data, error } = await db.from('sejour_reservations')
        .select('code_qr, date_arrivee, date_depart, personnes, created_at, sejour_evenements(titre)')
        .eq('email', user.email)
        .eq('statut', 'payee')
        .order('created_at', { ascending: false })
    if (error) return NextResponse.json({ error: 'Justificatifs indisponibles.' }, { status: 500 })

    try {
        const sejours = (data ?? []).map(r => {
            const ev = r.sejour_evenements as { titre?: string } | { titre?: string }[] | null
            const titre = (Array.isArray(ev) ? ev[0]?.titre : ev?.titre) ?? ''
            return {
                code: r.code_qr,
                titre,
                date_arrivee: r.date_arrivee,
                date_depart: r.date_depart,
                personnes: r.personnes,
                lien: lienJustificatif(String(r.code_qr)),
            }
        })
        return NextResponse.json({ sejours }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (e) {
        console.error('[client/sejours]', e)
        return NextResponse.json({ error: 'Justificatifs indisponibles.' }, { status: 503 })
    }
}
