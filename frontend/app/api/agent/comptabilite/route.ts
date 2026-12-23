// ══════════════════════════════════════════════════════════════
//  AGENT : lecture de SA comptabilité (documents, dépenses, paiements)
//
//  La page /agent/comptabilite lisait ces tables depuis le navigateur.
//  Les règles d'accès Postgres ouvrent ces tables à toute l'équipe :
//  la réserve « Comptabilité = Ornel » (décision du 16/07/2026) n'était
//  donc tenue que par l'interface. Cette route porte le contrôle côté
//  serveur ; la page ne lit plus rien en direct.
// ══════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as supabase } from '@/lib/supabase-serveur'
import { agentHasComptaAccess } from '@/lib/constants/compta'
import { commandesSansFacture } from '@/lib/encaissements'
import { lireEcritures, lireTauxCommission } from '@/lib/encaissements-serveur'

export const dynamic = 'force-dynamic'

/** Admins : accès. Agents : seulement ceux de COMPTA_AGENT_EMAILS. */
async function accesComptaAgent(garde: { isAdmin: boolean; userId?: string }): Promise<NextResponse | null> {
    if (garde.isAdmin) return null
    const { data } = await supabase.from('user_profiles').select('email').eq('id', garde.userId || '').maybeSingle()
    return agentHasComptaAccess(data?.email)
        ? null
        : NextResponse.json({ error: 'Comptabilité réservée à l’administration.' }, { status: 403 })
}

export async function GET(request: NextRequest) {
    const garde = await requireStaff(request, 'agent')
    if (!garde.ok) return garde.response!
    const refus = await accesComptaAgent(garde)
    if (refus) return refus
    const moi = garde.userId!

    /* Documents : les siens + ceux de l'AGENCE (agent_id vide) — factures
       émises automatiquement au paiement en ligne (nationalité, propositions,
       services…). Avant : visibles chez l'admin seulement ; la comptable ne
       les voyait pas, ses totaux divergeaient et elle risquait de refacturer
       (cas TOUCHE Teddy Mickaël, FAC-2026-0007). */
    const [docs, depenses, lecture] = await Promise.all([
        supabase.from('documents_financiers').select('*')
            .or(`agent_id.eq.${moi},agent_id.is.null`)
            .order('created_at', { ascending: false }),
        supabase.from('depenses').select('*').eq('agent_id', moi).order('date_depense', { ascending: false }),
        /* Commandes réglées sans facture : recette de l'agence, comptée ici
           comme chez l'admin. Cherchées sur TOUTES les factures : celles d'un
           collègue ne sont pas dans `docs`. */
        Promise.all([lireEcritures(supabase), lireTauxCommission(supabase)]).catch((e: Error) => e),
    ])
    const erreur = lecture instanceof Error ? lecture : docs.error || depenses.error
    if (erreur || lecture instanceof Error) {
        return NextResponse.json({ error: erreur?.message }, { status: 500 })
    }
    const [toutes, commission_rate] = lecture

    // Paiements : ceux qu'elle a saisis + ceux rattachés aux documents affichés
    // (saisis par l'admin, ou inscrits sans agent par un paiement en ligne),
    // sinon ces factures paraîtraient impayées et leurs acomptes manqueraient.
    const visibles = new Set((docs.data || []).map(d => String(d.id)))
    const paiements = toutes.paiements
        .filter(p => p.agent_id === moi || visibles.has(p.document_id || ''))
        .sort((a, b) => b.date_paiement.localeCompare(a.date_paiement))
        .map(({ id, document_id, type, montant, date_paiement, reference, notes }) => ({ id, document_id, type, montant, date_paiement, reference, notes }))

    return NextResponse.json({
        // `agence` : document émis automatiquement (aucun agent) — badge côté page
        documents: (docs.data || []).map(d => ({ ...d, agence: !d.agent_id })),
        depenses: depenses.data || [],
        paiements,
        // Sans adresse ni identité du client : la page n'en a pas l'usage.
        commandes: commandesSansFacture(toutes.commandes, toutes.factures, toutes.paiements).map(({ id, amount, currency, payment_status, payment_method, created_at }) =>
            ({ id, amount, currency, payment_status, payment_method, created_at })),
        commission_rate,
    })
}
