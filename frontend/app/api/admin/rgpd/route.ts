import { NextRequest, NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { verifyApiAuth } from '@/lib/api-auth'
import { collectByEmail, effacerPersonne } from '@/lib/rgpd/erase'
import { isEmail } from '@/lib/rgpd/tables'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export const maxDuration = 300 // lecture de tous les dossiers et brouillons avant de supprimer

// ══════════════════════════════════════════════════════════════
// RGPD (admin) : Droit d'accès (GET) & droit à l'effacement (POST).
// Outil interne réservé à l'administration pour honorer une demande,
// identifié par email. Moteur partagé : lib/rgpd/erase.ts.
// ══════════════════════════════════════════════════════════════

// GET /api/admin/rgpd?email=… → aperçu complet des données liées
export async function GET(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!

    const email = (new URL(request.url).searchParams.get('email') || '').toLowerCase().trim()
    if (!isEmail(email)) return NextResponse.json({ error: 'Email invalide' }, { status: 400 })

    const supabase: SupabaseClient = createClient(supabaseUrl, serviceKey)
    const preview = await collectByEmail(supabase, email)
    return NextResponse.json(preview)
}

// POST /api/admin/rgpd { email, confirm: true } → efface/anonymise
export async function POST(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!

    const body = await request.json().catch(() => ({}))
    const email = String(body.email || '').toLowerCase().trim()
    if (!isEmail(email)) return NextResponse.json({ error: 'Email invalide' }, { status: 400 })
    if (body.confirm !== true) {
        return NextResponse.json({ error: 'Confirmation requise (confirm: true).' }, { status: 400 })
    }

    const supabase: SupabaseClient = createClient(supabaseUrl, serviceKey)
    const resultat = await effacerPersonne(supabase, email).catch(err => {
        console.error('[RGPD] effacement interrompu :', err)
        return null
    })
    if (!resultat) {
        return NextResponse.json({ error: 'L’effacement n’a pas pu aboutir (compte ou fichiers inaccessibles). Relancez-le dans quelques minutes.' }, { status: 500 })
    }
    const { report, compteFerme } = resultat

    // Journalise la demande (preuve de traitement RGPD)
    // Supabase ne lève pas d'exception : l'erreur se lit dans `error`.
    // Preuve de traitement RGPD : son absence doit au moins être journalisée.
    const { error: logErr } = await supabase.from('security_logs').insert({
        action: 'rgpd_erasure_admin',
        details: { email, report, by: auth.userId, at: new Date().toISOString() },
    })
    if (logErr) console.error('[RGPD] preuve d’effacement non journalisée :', logErr.message)

    if (!compteFerme) {
        return NextResponse.json({ error: 'Données effacées, mais le compte de connexion n’a pas pu être fermé. Relancez l’effacement.', report }, { status: 500 })
    }
    return NextResponse.json({ success: true, email, report })
}
