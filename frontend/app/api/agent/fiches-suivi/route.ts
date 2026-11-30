// ══════════════════════════════════════════════════════════════
// Fiches de suivi client RGB (agents et admins)
//
//  GET  ?mois=AAAA-MM&q=&page=  → fiches du mois (mois en cours par défaut) ;
//                                  une recherche (numéro, nom, e-mail,
//                                  téléphone) porte sur tous les mois
//  POST                          → nouvelle fiche saisie à la main, datée du
//                                  mois en cours (numéro attribué par la base)
//
// Les fiches des inscrits sont créées par la base elle-même
// (supabase_fiches_suivi_client.sql), pas par cette route.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyApiAuth } from '@/lib/api-auth'
import { aujourdhuiCotonou, bornesMois, estMois, moisDe, moisEnCours, nettoyerSaisie, refusCreation } from '@/lib/fiche-suivi'

export const dynamic = 'force-dynamic'

const PAR_PAGE = 50
const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

export async function GET(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'agent')
    if (!auth.authenticated) return auth.error!

    const url = new URL(request.url)
    // Les caractères de syntaxe PostgREST (virgule, parenthèses, %, *) sont retirés de la recherche.
    const q = (url.searchParams.get('q') || '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 80)
    const page = Math.max(0, Number.parseInt(url.searchParams.get('page') || '0', 10) || 0)
    const demande = url.searchParams.get('mois')
    const mois = estMois(demande) ? demande : moisEnCours()

    let requete = db().from('fiches_suivi_client').select('*', { count: 'exact' })
    if (q) requete = requete.or(['numero', 'nom_complet', 'email', 'telephone'].map(c => `${c}.ilike.%${q}%`).join(','))
    else {
        const { debut, fin } = bornesMois(mois)
        requete = requete.gte('date_fiche', debut).lte('date_fiche', fin)
    }
    const [liste, premiere] = await Promise.all([
        requete.order('created_at', { ascending: false }).range(page * PAR_PAGE, page * PAR_PAGE + PAR_PAGE - 1),
        // Mois de la plus ancienne fiche : début de la liste des mois.
        db().from('fiches_suivi_client').select('date_fiche').order('date_fiche', { ascending: true }).limit(1).maybeSingle(),
    ])

    const error = liste.error ?? premiere.error
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(
        {
            fiches: liste.data ?? [], total: liste.count ?? 0, parPage: PAR_PAGE,
            mois, moisEnCours: moisEnCours(), premierMois: premiere.data ? moisDe(premiere.data.date_fiche) : null,
        },
        { headers: { 'Cache-Control': 'private, no-store' } },
    )
}

export async function POST(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'agent')
    if (!auth.authenticated) return auth.error!

    const corps = await request.json().catch(() => null)
    const saisie = nettoyerSaisie({ date_fiche: aujourdhuiCotonou(), statut_dossier: 'nouveau', ...(corps ?? {}) })
    if (!saisie.ok) return NextResponse.json({ error: saisie.erreur }, { status: 400 })
    const refus = refusCreation(saisie.valeurs.date_fiche as string)
    if (refus) return NextResponse.json({ error: refus }, { status: 400 })

    const { data, error } = await db()
        .from('fiches_suivi_client')
        .insert({ ...saisie.valeurs, source: 'manuel', cree_par: auth.userId ?? null })
        .select('*')
        .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ fiche: data }, { status: 201 })
}
