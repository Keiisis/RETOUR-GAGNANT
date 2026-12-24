import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyApiAuth } from '@/lib/api-auth'
import { toutesLesLignes } from '@/lib/lire-tout'
import { lireAdresses, MAX_ADRESSES, type AjoutAbonnes } from '@/lib/newsletter'

// Abonnés de la newsletter vus et ajoutés par l'équipe (panneaux Admin et Agent).
// L'envoi d'une campagne reste à /api/admin/newsletter (administrateurs seulement).

const base = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

export async function GET(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'agent')
    if (!auth.authenticated) return auth.error!
    try {
        return NextResponse.json({ abonnes: await toutesLesLignes(base(), 'newsletter_subscribers', 'id, email, status, source, subscribed_at') })
    } catch (e) {
        console.error('[newsletter] liste :', e)
        return NextResponse.json({ error: 'Liste des abonnés illisible' }, { status: 500 })
    }
}

/** Corps : { adresses: string (texte collé), accord: true }. */
export async function POST(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'agent')
    if (!auth.authenticated) return auth.error!

    const corps = await request.json().catch(() => null) as { adresses?: unknown; accord?: unknown } | null
    if (typeof corps?.adresses !== 'string') return NextResponse.json({ error: 'Adresses manquantes' }, { status: 400 })
    if (corps.accord !== true) {
        return NextResponse.json({ error: 'Confirmez que ces personnes ont accepté de recevoir la newsletter' }, { status: 400 })
    }
    const { valides, invalides } = lireAdresses(corps.adresses)
    if (!valides.length) return NextResponse.json({ error: 'Aucune adresse e-mail valide', invalides }, { status: 400 })
    if (valides.length > MAX_ADRESSES) {
        return NextResponse.json({ error: `${MAX_ADRESSES} adresses au plus à la fois (${valides.length} reçues)` }, { status: 400 })
    }

    const sb = base()
    const { data: profil } = await sb.from('user_profiles').select('full_name').eq('id', auth.userId!).maybeSingle()
    // Qui a ajouté, et quand (subscribed_at) : la trace de l'accord recueilli par l'équipe.
    const source = `Ajout manuel, ${profil?.full_name || (auth.role === 'agent' ? 'agent' : 'administration')}`

    // `ignoreDuplicates` : une adresse déjà en base n'est pas touchée, une personne désabonnée le reste.
    const { data: crees, error } = await sb.from('newsletter_subscribers')
        .upsert(valides.map(email => ({ email, status: 'active', source })), { onConflict: 'email', ignoreDuplicates: true })
        .select('email')
    if (error) {
        console.error('[newsletter] ajout :', error.message)
        return NextResponse.json({ error: 'Ajout impossible, rien n’a été enregistré' }, { status: 500 })
    }

    const nouvelles = new Set((crees || []).map(l => l.email as string))
    const connues = valides.filter(a => !nouvelles.has(a))
    const desabonnees: string[] = []
    for (let i = 0; i < connues.length; i += 100) {
        const { data } = await sb.from('newsletter_subscribers').select('email').neq('status', 'active').in('email', connues.slice(i, i + 100))
        desabonnees.push(...(data || []).map(l => l.email as string))
    }
    const reponse: AjoutAbonnes = {
        ajoutees: [...nouvelles],
        dejaInscrites: connues.filter(a => !desabonnees.includes(a)),
        desabonnees,
        invalides,
    }
    return NextResponse.json(reponse)
}
