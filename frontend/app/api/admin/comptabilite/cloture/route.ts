import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createHash } from 'crypto'
import { verifyApiAuth } from '@/lib/api-auth'
import { bornesMois, enXof } from '@/lib/encaissements'
import { lireEncaissements, lireTauxCommission, tauxServeur } from '@/lib/encaissements-serveur'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY!

const isValidPeriode = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p)

// ══════════════════════════════════════════════════════════════
// GET /api/admin/comptabilite/cloture
// Retourne la liste des périodes clôturées
// ══════════════════════════════════════════════════════════════
export async function GET(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!

    const supabase = createClient(supabaseUrl, serviceKey)
    const { data, error } = await supabase
        .from('clotures_mensuelles')
        .select('*')
        .order('periode', { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ clotures: data || [] })
}

// ══════════════════════════════════════════════════════════════
// POST /api/admin/comptabilite/cloture
// Body: { periode: 'YYYY-MM', notes?: string, fichier_export_url?: string }
// Clôture la période = snapshot figé + verrou UI
// ══════════════════════════════════════════════════════════════
export async function POST(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!

    const body = await request.json().catch(() => ({}))
    const periode: string = body.periode
    const notes: string | null = body.notes ?? null
    const fichier_export_url: string | null = body.fichier_export_url ?? null

    if (!periode || !isValidPeriode(periode)) {
        return NextResponse.json({ error: 'Période invalide (format attendu YYYY-MM)' }, { status: 400 })
    }

    const supabase = createClient(supabaseUrl, serviceKey)

    // Une période 'closed' ne peut pas être reclôturée. Une période 'reopened'
    // peut l'être (recalcul du snapshot) → UPDATE au lieu d'INSERT.
    const { data: existing } = await supabase
        .from('clotures_mensuelles')
        .select('id, periode, status, hash_integrite')
        .eq('periode', periode)
        .maybeSingle()

    if (existing && ((existing.status as string) ?? 'closed') === 'closed') {
        return NextResponse.json({ error: 'Période déjà clôturée' }, { status: 409 })
    }
    const isRecloture = !!existing // existait → forcément 'reopened' ici

    const bornes = bornesMois(periode)
    const start = bornes.start.toISOString()
    const end = bornes.end.toISOString()

    // Snapshot : on calcule les totaux figés sur la période
    const [docsRes, depRes, lecture] = await Promise.all([
        supabase.from('documents_financiers')
            .select('id, type, total, total_tva, status, created_at, currency, exchange_rate_applied')
            .gte('created_at', start).lt('created_at', end),
        supabase.from('depenses')
            .select('id, montant, devise, date_depense')
            .gte('date_depense', start.slice(0, 10)).lt('date_depense', end.slice(0, 10)),
        // Encaissements : même calcul que le tableau de bord (aperçu) et l'export FEC
        Promise.all([lireEncaissements(supabase, bornes.start, bornes.end), lireTauxCommission(supabase), tauxServeur()])
            .catch((e: Error) => e),
    ])

    // Une lecture ratée donnait un snapshot à ZÉRO, haché puis figé : la
    // période était close sur des totaux faux. On refuse de clôturer.
    const erreurLecture = lecture instanceof Error ? lecture : docsRes.error || depRes.error
    if (erreurLecture || lecture instanceof Error) {
        return NextResponse.json({ error: `Lecture comptable impossible, clôture refusée : ${erreurLecture?.message}` }, { status: 500 })
    }

    const docs = docsRes.data || []
    const depenses = depRes.data || []
    const [encaissements, commissionRate, taux] = lecture

    const totalEncaisse = encaissements.total
    let totalDepenses: number, totalTVA: number
    try {
        totalDepenses = depenses.reduce((s, d) => s + enXof(d.montant, d.devise, taux), 0)
        totalTVA = docs
            .filter(d => d.type === 'facture' && d.status === 'paye')
            .reduce((s, d) => s + enXof(d.total_tva, d.currency, taux, d.exchange_rate_applied), 0)
    } catch (e) {
        return NextResponse.json({ error: `Clôture refusée : ${(e as Error).message}` }, { status: 500 })
    }
    const beneficeNet = totalEncaisse - totalDepenses

    // Commissions agents : déduites APRÈS la marge opérationnelle (visibilité).
    // Base et taux des écrans admin et agent : la facturation, au taux des
    // Paramètres ERP. Une commande sans facture n'a pas d'agent.
    const totalCommissions = Math.round(encaissements.facturation * commissionRate)
    const beneficeNetFinal = beneficeNet - totalCommissions

    // Récupérer le nom du clôtureur
    const { data: profile } = await supabase
        .from('user_profiles')
        .select('full_name, role')
        .eq('id', auth.userId!)
        .maybeSingle()

    // Hash d'intégrité = snapshot des IDs + totaux (détecte les altérations)
    const snapshotPayload = JSON.stringify({
        periode,
        doc_ids: docs.map(d => d.id).sort(),
        paiement_ids: encaissements.paiements.map(p => p.id).sort(),
        facture_en_ligne_ids: encaissements.facturesEnLigne.map(f => f.id).sort(),
        commande_ids: encaissements.commandesSansFacture.map(c => c.id).sort(),
        depense_ids: depenses.map(d => d.id).sort(),
        totalEncaisse, totalDepenses, totalTVA, beneficeNet, totalCommissions, beneficeNetFinal,
    })
    const hash = createHash('sha256').update(snapshotPayload).digest('hex')

    const payload = {
        cloture_par: auth.userId,
        cloture_par_nom: profile?.full_name || null,
        total_encaisse: totalEncaisse,
        total_depenses: totalDepenses,
        total_tva: totalTVA,
        benefice_net: beneficeNet,
        total_commissions: totalCommissions,
        benefice_net_final: beneficeNetFinal,
        nb_documents: docs.length,
        nb_paiements: encaissements.lignes.length,
        nb_depenses: depenses.length,
        fichier_export_url,
        hash_integrite: hash,
        notes,
        status: 'closed',
        date_cloture: new Date().toISOString(),
    }

    let inserted: unknown = null
    let error: { message: string } | null = null

    if (isRecloture) {
        // Reclôture d'une période rouverte : on referme + on conserve l'historique
        const res = await supabase.from('clotures_mensuelles')
            .update(payload).eq('periode', periode).select().single()
        inserted = res.data; error = res.error
    } else {
        const res = await supabase.from('clotures_mensuelles')
            .insert({ periode, ...payload }).select().single()
        inserted = res.data; error = res.error
        // Contrainte UNIQUE(periode) → race de double clôture concurrente
        if (error && /duplicate key|unique/i.test(error.message)) {
            return NextResponse.json({ error: 'Période déjà clôturée' }, { status: 409 })
        }
    }

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Trace d'audit permanente (jamais supprimée) — erreur journalisée, plus tue.
    const { error: errAuditCloture } = await supabase.from('clotures_audit').insert({
        periode,
        action: isRecloture ? 're-cloture' : 'cloture',
        acteur_id: auth.userId,
        acteur_nom: profile?.full_name || null,
        hash_avant: isRecloture ? (existing?.hash_integrite ?? null) : null,
        hash_apres: hash,
        details: {
            totalEncaisse, totalDepenses, beneficeNet, totalCommissions, beneficeNetFinal, commissionRate,
            nbSaisis: encaissements.paiements.length,
            nbFacturesEnLigne: encaissements.facturesEnLigne.length,
            nbCommandesSansFacture: encaissements.commandesSansFacture.length,
        },
    })
    if (errAuditCloture) console.error('[cloture] trace d’audit non écrite :', errAuditCloture.message)

    return NextResponse.json({ success: true, cloture: inserted })
}

// ══════════════════════════════════════════════════════════════
// DELETE /api/admin/comptabilite/cloture?periode=YYYY-MM
// RÉOUVERTURE (admin/ceo). N'efface PLUS la ligne : soft-reopen audité.
// Le snapshot + hash d'origine sont conservés ; le verrou DB est levé
// (status='reopened'). Toute reclôture recalculera un nouveau hash, et
// l'écart hash_avant/hash_apres reste tracé dans clotures_audit → toute
// altération entre réouverture et reclôture est détectable a posteriori.
// ══════════════════════════════════════════════════════════════
export async function DELETE(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!

    const { searchParams } = new URL(request.url)
    const periode = searchParams.get('periode')
    if (!periode || !isValidPeriode(periode)) {
        return NextResponse.json({ error: 'Période invalide' }, { status: 400 })
    }

    const supabase = createClient(supabaseUrl, serviceKey)

    const { data: existing } = await supabase
        .from('clotures_mensuelles')
        .select('id, status, hash_integrite, reopen_count')
        .eq('periode', periode)
        .maybeSingle()

    if (!existing) {
        return NextResponse.json({ error: 'Période non clôturée' }, { status: 404 })
    }
    if (((existing.status as string) ?? 'closed') === 'reopened') {
        return NextResponse.json({ error: 'Période déjà rouverte' }, { status: 409 })
    }

    const { data: profile } = await supabase
        .from('user_profiles').select('full_name').eq('id', auth.userId!).maybeSingle()

    const { error } = await supabase
        .from('clotures_mensuelles')
        .update({
            status: 'reopened',
            reopened_at: new Date().toISOString(),
            reopened_by: auth.userId,
            reopened_par_nom: profile?.full_name || null,
            reopen_count: (Number(existing.reopen_count) || 0) + 1,
        })
        .eq('periode', periode)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const { error: errAuditReouv } = await supabase.from('clotures_audit').insert({
        periode,
        action: 'reopen',
        acteur_id: auth.userId,
        acteur_nom: profile?.full_name || null,
        hash_avant: existing.hash_integrite ?? null,
        hash_apres: null,
        details: { reopen_count: (Number(existing.reopen_count) || 0) + 1 },
    })
    if (errAuditReouv) console.error('[cloture] trace d’audit de réouverture non écrite :', errAuditReouv.message)

    return NextResponse.json({ success: true, reopened: true })
}
