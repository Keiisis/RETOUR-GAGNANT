// ══════════════════════════════════════════════════════════════
// RGPD : Moteur de collecte (droit d'accès) et d'effacement (droit à l'oubli)
// Utilisé par l'admin ET par le self-service public.
// Tolérant : table/colonne absente = ignorée silencieusement.
// ══════════════════════════════════════════════════════════════

import type { SupabaseClient } from '@supabase/supabase-js'
import { motifEmailExact } from '@/lib/email-motif'
import { trouverUtilisateurParEmail } from '@/lib/auth-lookup'
import { RGPD_TABLES, PII_COLUMNS, ANON, safePreviewRow, type RgpdKind } from './tables'


const COMPTE = 'Compte de connexion'

export interface PreviewSection {
    table: string
    label: string
    kind: RgpdKind
    count: number
    rows: Record<string, unknown>[] // vide pour kind 'document'
}

export interface PreviewResult {
    email: string
    found: boolean
    totalRecords: number
    documentCount: number
    sections: PreviewSection[]
    generatedAt: string
}

// ── Aperçu : ce qu'on détient (documents = comptés, jamais affichés) ──
export async function collectByEmail(supabase: SupabaseClient, email: string): Promise<PreviewResult> {
    const target = email.toLowerCase().trim()
    // Jokers ILIKE échappés : sinon l'adresse d'une autre personne pouvait correspondre.
    const motif = motifEmailExact(target)
    const sections: PreviewSection[] = []
    let totalRecords = 0
    let documentCount = 0

    for (const cfg of RGPD_TABLES) {
        const seen = new Map<string, Record<string, unknown>>() // dédoublonne si match multi-colonnes
        for (const col of cfg.emailCols) {
            try {
                if (!motif) continue
                const { data, error } = await supabase.from(cfg.table).select('*').ilike(col, motif)
                if (error || !data) continue
                for (const row of data) {
                    const key = (row as Record<string, unknown>).id != null
                        ? String((row as Record<string, unknown>).id)
                        : JSON.stringify(row)
                    seen.set(key, row as Record<string, unknown>)
                }
            } catch { /* table/colonne absente */ }
        }
        const rows = [...seen.values()]
        if (rows.length === 0) continue

        totalRecords += rows.length
        if (cfg.kind === 'document') {
            documentCount += rows.length
            sections.push({ table: cfg.table, label: cfg.label, kind: 'document', count: rows.length, rows: [] })
        } else {
            sections.push({
                table: cfg.table, label: cfg.label, kind: 'data', count: rows.length,
                rows: rows.map(safePreviewRow).filter(r => Object.keys(r).length > 0),
            })
        }
    }

    // Le compte Supabase Auth n'est pas une table : sans cette ligne, une personne
    // dont il ne reste que le compte passait pour entièrement effacée.
    const compte = await trouverUtilisateurParEmail(supabase, target)
    if (compte) {
        totalRecords += 1
        sections.push({
            table: 'auth.users', label: COMPTE, kind: 'data', count: 1,
            rows: [safePreviewRow({ email: compte.email, created_at: compte.created_at })],
        })
    }

    return {
        email: target,
        found: totalRecords > 0,
        totalRecords,
        documentCount,
        sections,
        generatedAt: new Date().toISOString(),
    }
}

export interface EraseReport { [table: string]: string }

// ── Effacement : suppression OU anonymisation selon la table ──
export async function eraseByEmail(supabase: SupabaseClient, email: string): Promise<EraseReport> {
    const target = email.toLowerCase().trim()
    // Jokers ILIKE échappés : « a_b@x » effaçait aussi « aXb@x ».
    const motif = motifEmailExact(target)
    const report: EraseReport = {}
    if (!motif) return report

    for (const cfg of RGPD_TABLES) {
        let affected = 0
        let touched = false
        for (const col of cfg.emailCols) {
            try {
                if (cfg.mode === 'delete') {
                    const { data, error } = await supabase.from(cfg.table).delete().ilike(col, motif).select('id')
                    if (!error && data) { affected += data.length; touched = true }
                } else {
                    // Anonymisation : neutralise les champs PII RÉELLEMENT présents.
                    // L'ancien patch envoyait les 16 colonnes PII à chaque table ;
                    // aucune table ne les a toutes, PostgREST rejetait donc
                    // l'update (colonne inconnue) et le repli n'effaçait que
                    // l'e-mail : noms, téléphones et adresses restaient en clair.
                    const { data: exemple, error: errLecture } = await supabase
                        .from(cfg.table).select('*').ilike(col, motif).limit(1)
                    if (errLecture || !exemple || exemple.length === 0) continue
                    const colonnes = Object.keys(exemple[0] as Record<string, unknown>)
                    const patch: Record<string, string> = { [col]: ANON }
                    for (const f of PII_COLUMNS) if (colonnes.includes(f)) patch[f] = ANON
                    const { data, error } = await supabase.from(cfg.table).update(patch).ilike(col, motif).select('id')
                    if (!error && data) { affected += data.length; touched = true }
                    else if (error) {
                        // repli minimal : n'anonymiser que la colonne email connue
                        const { data: d2 } = await supabase.from(cfg.table).update({ [col]: ANON }).ilike(col, motif).select('id')
                        if (d2) { affected += d2.length; touched = true }
                        report[`${cfg.label} (erreur)`] = error.message
                    }
                }
            } catch { /* table/colonne absente */ }
        }
        if (touched) {
            report[cfg.label] = cfg.mode === 'delete' ? `supprimé (${affected})` : `anonymisé (${affected})`
        }
    }

    return report
}

/**
 * Supprime un compte de connexion. Lève une erreur s'il reste utilisable.
 *
 * Certaines clés étrangères vers client_profiles n'ont pas de règle ON DELETE :
 * une seule facture bloquait la suppression. On détache donc d'abord. Une
 * facture d'un mois clos ne se modifie plus : le compte ne peut alors pas
 * disparaître, il est vidé et désactivé sans retour (suppression douce de
 * Supabase : e-mail masqué, mot de passe retiré, sessions fermées).
 */
export async function fermerCompte(supabase: SupabaseClient, id: string): Promise<string> {
    for (const table of ['documents_financiers', 'dossier_tracking', 'messages', 'rdv_requests']) {
        await supabase.from(table).update({ client_id: null }).eq('client_id', id)
    }
    await supabase.from('user_profiles').delete().eq('id', id).eq('role', 'client')

    const { error } = await supabase.auth.admin.deleteUser(id)
    if (!error) return 'supprimé (1)'

    // Ce que la suppression du compte aurait emporté en cascade.
    for (const table of ['trees', 'persons', 'genealogy_documents', 'dossiers']) {
        await supabase.from(table).delete().eq('user_id', id)
    }
    const { error: refus } = await supabase.auth.admin.deleteUser(id, true)
    if (refus) throw new Error(refus.message)
    return 'désactivé définitivement (1)'
}

/**
 * Efface une personne : ses données ET son compte de connexion.
 * Un compte de l'équipe n'est jamais supprimé ici (Admin → Utilisateurs).
 * Lève une erreur AVANT tout effacement si le compte ou son rôle est illisible.
 */
export async function effacerPersonne(
    supabase: SupabaseClient,
    email: string,
): Promise<{ report: EraseReport; compteFerme: boolean }> {
    // Cherché avant l'effacement, qui anonymise le profil servant à le trouver.
    const compte = await trouverUtilisateurParEmail(supabase, email, { strict: true })
    let equipe = false
    if (compte) {
        const { data, error } = await supabase.from('user_profiles').select('role').eq('id', compte.id).maybeSingle()
        if (error) throw new Error(`Rôle du compte illisible : ${error.message}`)
        equipe = !!data && data.role !== 'client'
    }

    const report = await eraseByEmail(supabase, email)
    if (!compte) return { report, compteFerme: true }
    if (equipe) {
        report[COMPTE] = 'conservé (compte de l’équipe)'
        return { report, compteFerme: true }
    }
    try {
        report[COMPTE] = await fermerCompte(supabase, compte.id)
        return { report, compteFerme: true }
    } catch (e) {
        report[COMPTE] = `échec : ${e instanceof Error ? e.message : 'erreur inconnue'}`
        return { report, compteFerme: false }
    }
}
