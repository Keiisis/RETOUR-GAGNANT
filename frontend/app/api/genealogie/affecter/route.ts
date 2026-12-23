// ══════════════════════════════════════════════════════════════
//  /api/genealogie/affecter : relier un arbre au compte d'un client.
//
//  GET  : comptes que l'administration peut choisir. Les clients (site et
//         application) vivent dans `client_profiles` ; `user_profiles` ne
//         contient que l'équipe. L'écran ne lisait que la seconde table :
//         aucun client n'apparaissait dans la liste.
//  POST : { tree_id, user_id | null } : relie (ou détache) l'arbre et la
//         personne « vous », puis prévient le client dans l'application.
//         La RLS réserve l'écriture des notifications au service role.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as supabase } from '@/lib/supabase-serveur'
import { estUuid } from '@/lib/mobile-paiement'

export async function GET(request: NextRequest) {
    const garde = await requireStaff(request, 'admin')
    if (!garde.ok) return garde.response!

    const { data, error } = await supabase
        .from('client_profiles')
        .select('id, nom, prenom, email')
        .order('nom', { ascending: true })
        .limit(1000)
    if (error) return NextResponse.json({ error: 'Lecture des comptes impossible.', comptes: [] }, { status: 500 })

    return NextResponse.json({
        comptes: (data || []).map(c => ({
            id: c.id,
            full_name: `${c.prenom || ''} ${c.nom || ''}`.trim() || null,
            email: c.email ?? null,
        })),
    })
}

export async function POST(request: NextRequest) {
    const garde = await requireStaff(request, 'admin')
    if (!garde.ok) return garde.response!

    const body = await request.json().catch(() => ({}))
    const treeId = String(body.tree_id || '').trim()
    const userId = String(body.user_id || '').trim() || null
    if (!estUuid(treeId) || (userId && !estUuid(userId))) {
        return NextResponse.json({ error: 'Arbre ou compte invalide.' }, { status: 400 })
    }

    const { data: arbre } = await supabase.from('trees').select('id, user_id').eq('id', treeId).maybeSingle()
    if (!arbre) return NextResponse.json({ error: 'Arbre introuvable.' }, { status: 404 })

    const { error } = await supabase.from('trees').update({ user_id: userId }).eq('id', treeId)
    if (error) return NextResponse.json({ error: 'Le compte n’a pas pu être relié à cet arbre.' }, { status: 500 })

    const { error: errPersonne } = await supabase.from('persons')
        .update({ user_id: userId }).eq('tree_id', treeId).eq('is_self', true)
    if (errPersonne) return NextResponse.json({ error: 'Arbre relié, mais la personne principale n’a pas été mise à jour.' }, { status: 500 })

    /* Nouveau destinataire seulement : ré-enregistrer le même compte ne renvoie pas de notification. */
    if (userId && userId !== arbre.user_id) {
        await supabase.from('notifications').insert({
            user_id: userId,
            title: 'Votre arbre généalogique est prêt',
            body: 'Votre plan de composition de famille est disponible dans l’application. Il s’enrichit au fil des recherches.',
            type: 'genealogie',
            is_read: false,
            created_at: new Date().toISOString(),
        }).then(() => undefined, () => undefined)
    }

    return NextResponse.json({ success: true })
}
