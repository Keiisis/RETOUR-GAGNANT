// ══════════════════════════════════════════════════════════════
//  Saisie de l'offre des séjours événementiels (panneaux Admin ET Agent).
//
//  Sous /api/agent : le middleware y admet agents et administrateurs, et
//  chaque méthode revérifie avec requireStaff(…, 'agent'). Kevin exige que
//  l'agent saisisse prix, coûts, capacités et horaires comme l'admin.
//
//  Colonnes éditables : liste blanche CHAMPS_OFFRE (lib/sejours), seule
//  source pour l'API et les formulaires.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { chargerOffreInterne } from '@/lib/sejours-serveur'
import { TABLES_OFFRE, estTableOffre, planDuplication, verifierChamps, type TableOffre } from '@/lib/sejours'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const erreurBase = (e: { code?: string; message: string }) => {
    if (e.code === '23505') return NextResponse.json({ error: 'Cette adresse de page est déjà prise.', champ: 'slug' }, { status: 409 })
    if (e.code === '23503') return NextResponse.json({ error: 'Des réservations utilisent cet élément : annulez-les ou désactivez l’élément.' }, { status: 409 })
    if (e.code === '23514') return NextResponse.json({ error: 'Valeurs incohérentes (dates ou montants).' }, { status: 400 })
    return NextResponse.json({ error: e.message }, { status: 500 })
}

// GET : liste des événements ; ?evenement_id=… ajoute l'offre complète et les réservations.
export async function GET(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const { data: evenements, error } = await db
        .from('sejour_evenements').select('*').order('date_debut', { ascending: false })
    if (error) return erreurBase(error)

    const id = request.nextUrl.searchParams.get('evenement_id')
    if (!id) return NextResponse.json({ evenements: evenements || [], offre: null })
    if (!UUID.test(id)) return NextResponse.json({ error: 'evenement_id invalide' }, { status: 400 })

    try {
        const offre = await chargerOffreInterne(id)
        if (!offre) return NextResponse.json({ error: 'Événement introuvable.' }, { status: 404 })
        return NextResponse.json({ evenements: evenements || [], offre })
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, { status: 500 })
    }
}

/**
 * Copie d'une occasion (planDuplication) : événement, puis logements,
 * forfaits, options, circuits, bus et départs. Sans transaction côté client
 * Supabase : si une insertion échoue, l'événement créé est supprimé, et
 * avec lui (ON DELETE CASCADE) tout ce qui a déjà été copié.
 */
async function dupliquer(body: Record<string, unknown>) {
    const sourceId = String(body.source_id || '')
    if (!UUID.test(sourceId)) return NextResponse.json({ error: 'source_id invalide' }, { status: 400 })

    const offre = await chargerOffreInterne(sourceId)
    if (!offre) return NextResponse.json({ error: 'Événement à copier introuvable.' }, { status: 404 })
    const plan = planDuplication(offre.catalogue, body)
    if (!plan.ok) return NextResponse.json({ error: plan.erreur }, { status: 400 })
    const p = plan.valeur

    const ev = await db.from(TABLES_OFFRE.evenements).insert(p.evenement).select().single()
    if (ev.error) return erreurBase(ev.error)

    // Les circuits avant les bus, les bus avant les départs : chacun référence le précédent.
    const etapes: [TableOffre, Record<string, unknown>[]][] = [
        ['logements', p.logements], ['forfaits', p.forfaits], ['options', p.options],
        ['navettes', p.navettes], ['vehicules', p.vehicules], ['departs', p.departs],
    ]
    for (const [table, lignes] of etapes) {
        if (!lignes.length) continue
        const { error } = await db.from(TABLES_OFFRE[table]).insert(lignes)
        if (error) {
            await db.from(TABLES_OFFRE.evenements).delete().eq('id', p.evenement.id)
            return erreurBase(error)
        }
    }

    return NextResponse.json({
        success: true,
        evenement: ev.data,
        copies: Object.fromEntries(etapes.map(([table, lignes]) => [table, lignes.length])),
        decalage: p.decalage,
        forfaits_hors_periode: p.forfaits_hors_periode,
    })
}

// POST { table, evenement_id?, ...champs } : création.
// POST { action: 'dupliquer', source_id, titre, slug, date_debut, date_fin } : copie d'une occasion.
export async function POST(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const body: Record<string, unknown> = await request.json().catch(() => ({}))
    if (body.action === 'dupliquer') {
        try {
            return await dupliquer(body)
        } catch (e) {
            return NextResponse.json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, { status: 500 })
        }
    }
    const table = body.table
    if (!estTableOffre(table)) return NextResponse.json({ error: 'table invalide' }, { status: 400 })
    // Même contrôle que le formulaire du navigateur ; `champ` désigne le champ fautif.
    const champs = verifierChamps(table, body, false)
    if (champs.erreurs.length) return NextResponse.json({ error: champs.erreurs[0].message, champ: champs.erreurs[0].cle }, { status: 400 })

    const ligne: Record<string, unknown> = { ...champs.valeurs }
    if (table !== 'evenements') {
        const evenementId = String(body.evenement_id || '')
        if (!UUID.test(evenementId)) return NextResponse.json({ error: 'evenement_id requis' }, { status: 400 })
        ligne.evenement_id = evenementId
    }

    const { data, error } = await db.from(TABLES_OFFRE[table]).insert(ligne).select().single()
    if (error) return erreurBase(error)
    return NextResponse.json({ success: true, ligne: data })
}

// PATCH { table, id, ...champs } : mise à jour partielle.
export async function PATCH(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const body: Record<string, unknown> = await request.json().catch(() => ({}))
    const table = body.table
    if (!estTableOffre(table)) return NextResponse.json({ error: 'table invalide' }, { status: 400 })
    const id = String(body.id || '')
    if (!UUID.test(id)) return NextResponse.json({ error: 'id requis' }, { status: 400 })
    const champs = verifierChamps(table, body, true)
    if (champs.erreurs.length) return NextResponse.json({ error: champs.erreurs[0].message, champ: champs.erreurs[0].cle }, { status: 400 })
    if (!Object.keys(champs.valeurs).length) return NextResponse.json({ error: 'Aucun champ à modifier.' }, { status: 400 })

    const { data, error } = await db
        .from(TABLES_OFFRE[table])
        .update({ ...champs.valeurs, updated_at: new Date().toISOString() })
        .eq('id', id).select().single()
    if (error) return erreurBase(error)
    return NextResponse.json({ success: true, ligne: data })
}

// DELETE ?table=…&id=… : refusé par la base si des réservations en dépendent.
export async function DELETE(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const table = request.nextUrl.searchParams.get('table')
    const id = request.nextUrl.searchParams.get('id') || ''
    if (!estTableOffre(table)) return NextResponse.json({ error: 'table invalide' }, { status: 400 })
    if (!UUID.test(id)) return NextResponse.json({ error: 'id requis' }, { status: 400 })

    const { error } = await db.from(TABLES_OFFRE[table]).delete().eq('id', id)
    if (error) return erreurBase(error)
    return NextResponse.json({ success: true })
}
