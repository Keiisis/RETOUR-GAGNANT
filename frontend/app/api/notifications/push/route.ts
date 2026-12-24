import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { canalAlerte, sendExpoPush } from '@/lib/notify/push'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

// ══════════════════════════════════════════════════════════════
// POST /api/notifications/push  { user_id, title, body, type, id, data }
// Appelé par le trigger Postgres (via pg_net) quand une notification
// est créée. Envoie le push Expo au(x) token(s) du client.
// Sécurisé par un secret partagé (header x-push-secret).
// ══════════════════════════════════════════════════════════════

const PUSH_SECRET = process.env.PUSH_SECRET || process.env.CRON_SECRET || ''

export async function POST(request: NextRequest) {
    // Vérif du secret (le trigger l'envoie ; sans lui, refus)
    const provided = request.headers.get('x-push-secret') || ''
    if (!PUSH_SECRET || provided !== PUSH_SECRET) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const userId = String(body.user_id || '')
    const title = String(body.title || 'Retour Gagnant Bénin')
    const message = String(body.body || '')
    const type = String(body.type || 'general')
    const cible = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : {}
    if (!userId) return NextResponse.json({ error: 'user_id requis' }, { status: 400 })

    try {
        const { data: profile } = await supabase
            .from('client_profiles')
            .select('push_token')
            .eq('id', userId)
            .maybeSingle()

        const token = profile?.push_token
        if (!token) return NextResponse.json({ ok: true, sent: 0, reason: 'no_token' })

        const { count } = await supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('is_read', false)

        const { envoyes, perimes } = await sendExpoPush([token], {
            title,
            body: message,
            // L’app ouvre la cible, et marque l’alerte comme lue par son id.
            data: { ...cible, type, id: body.id ?? null },
            channelId: canalAlerte(type),
            categoryId: type === 'message' ? 'message' : undefined,
            badge: count ?? undefined,
        })
        // App désinstallée : jeton oublié, sauf si le client vient d’en enregistrer un autre.
        if (perimes.length > 0) {
            await supabase.from('client_profiles')
                .update({ push_token: null, push_token_updated_at: null })
                .eq('id', userId).eq('push_token', token)
        }
        return NextResponse.json({ ok: true, sent: envoyes })
    } catch (e) {
        console.error('[notifications/push]', e)
        return NextResponse.json({ error: 'push_failed' }, { status: 500 })
    }
}
