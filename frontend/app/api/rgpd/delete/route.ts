import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { effacerPersonne, collectByEmail } from '@/lib/rgpd/erase'
import { verifyRgpdToken } from '@/lib/rgpd/token'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export const maxDuration = 300 // lecture de tous les dossiers et brouillons avant de supprimer

// ══════════════════════════════════════════════════════════════
// POST /api/rgpd/delete  { token }
// Efface/anonymise les données de l'email VÉRIFIÉ par le jeton,
// et supprime son compte de connexion (jamais celui d'un membre de l'équipe).
// Retourne le rapport + un nouvel aperçu (devrait être vide) pour
// permettre au client de constater immédiatement l'effacement.
// ══════════════════════════════════════════════════════════════

export async function POST(request: NextRequest) {
    const body = await request.json().catch(() => ({}))
    const verified = verifyRgpdToken(String(body.token || ''))
    if (!verified) {
        return NextResponse.json({ error: 'Lien invalide ou expiré. Refaites une demande depuis la page « Mes données ».' }, { status: 401 })
    }

    const supabase = createClient(supabaseUrl, serviceKey)
    const resultat = await effacerPersonne(supabase, verified.email).catch(err => {
        console.error('[RGPD] effacement interrompu :', err)
        return null
    })
    if (!resultat) {
        return NextResponse.json({ error: 'La suppression n’a pas pu aboutir. Rouvrez le lien reçu par e-mail dans quelques minutes et recommencez.' }, { status: 500 })
    }
    const { report, compteFerme } = resultat

    // Preuve de traitement RGPD (sans stocker l'email en clair dans un champ public)
    try {
        await supabase.from('security_logs').insert({
            action: 'rgpd_erasure_self',
            details: { email: verified.email, report, at: new Date().toISOString(), source: 'self-service' },
        })
    } catch { /* table optionnelle */ }

    if (!compteFerme) {
        return NextResponse.json({ error: 'Vos données sont effacées, mais votre compte de connexion n’a pas pu être fermé. Rouvrez le lien reçu par e-mail et recommencez.' }, { status: 500 })
    }

    // Re-collecte pour confirmer
    const after = await collectByEmail(supabase, verified.email)

    return NextResponse.json({
        success: true,
        report,
        cleared: !after.found, // les lignes anonymisées ne matchent plus l'email
        remaining: after.totalRecords,
    })
}
