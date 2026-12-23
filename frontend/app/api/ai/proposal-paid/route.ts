import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { classifyProposalPayment, marquerPropositionPayee } from '@/lib/proposal-classify'
import { guardPublic } from '@/lib/api-guard'
import { PAYMENT_ROUTE_LIMIT } from '@/lib/rate-limit'
import { preuveFacultative, refusMobile } from '@/lib/mobile-auth'
import { libreOuAuClient } from '@/lib/mobile-paiement'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

export async function POST(req: Request) {
    try {
        // Route publique (appelée depuis /p/[secret]/paiement) mais qui écrit
        // en comptabilité : on plafonne le débit avant toute lecture de base.
        const trop = guardPublic(req, 'proposal-paid', PAYMENT_ROUTE_LIMIT)
        if (trop) return trop

        const supabase = createClient(supabaseUrl, supabaseKey)
        const body = await req.json()
        /* `client_email` / `client_name` du corps sont IGNORÉS : le reçu partait
           vers l'adresse que l'appelant choisissait. Seule l'adresse stockée sur
           la proposition fait foi. */
        const { proposal_id } = body

        if (!proposal_id || typeof proposal_id !== 'string' || proposal_id.length > 64) {
            return NextResponse.json({ error: 'proposal_id requis' }, { status: 400 })
        }

        // Second plafond, par proposition : la même proposition ne peut être
        // martelée depuis plusieurs IP.
        const tropProposition = guardPublic(req, 'proposal-paid:prop', PAYMENT_ROUTE_LIMIT, `p:${proposal_id}`)
        if (tropProposition) return tropProposition

        /* Application : jeton refusé → 401 ; jeton valide → la proposition doit
           être sans propriétaire ou à ce compte (403 sinon), et se rattache au
           compte si elle n'en a pas. Page /p/[secret] sans jeton : inchangée. */
        const preuve = await preuveFacultative(req)
        if (preuve === 'invalide') return refusMobile(req)
        let rattacher = false
        let rattacherParEmail = false
        if (preuve) {
            const { data: proprio, error: proprioErr } = await supabase
                .from('ai_client_proposals').select('client_id, client_email').eq('id', proposal_id).maybeSingle()
            if (proprioErr) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
            if (!libreOuAuClient({ clientId: proprio?.client_id, email: proprio?.client_email }, preuve.id, preuve.email)) {
                return NextResponse.json({ error: 'Proposition non autorisée.' }, { status: 403 })
            }
            rattacher = !!proprio && !proprio.client_id
            // E-mail de la proposition = e-mail du COMPTE (comparé par libreOuAuClient) : preuve d'appartenance.
            rattacherParEmail = rattacher && !!String(proprio?.client_email || '').trim()
        }
        /* Rattachement au compte du jeton. Proposition portant l'e-mail du
           compte : toujours, même déjà soldée par le serveur (verify ou webhook
           passé avant cet appel). Proposition sans e-mail : seulement au passage
           « payée » de CET appel, sinon une proposition réglée serait offerte au
           premier porteur de jeton qui connaît son identifiant. */
        const rattacherAuCompte = async () => {
            if (!preuve) return
            await supabase.from('ai_client_proposals')
                .update({ client_id: preuve.id }).eq('id', proposal_id).is('client_id', null)
        }

        // ═══════════════════════════════════════════════════════════
        //  PREUVE DE PAIEMENT OBLIGATOIRE
        //  Cette route est appelée par le NAVIGATEUR du client après le
        //  widget. Sans contrôle, un simple POST { proposal_id } suffisait
        //  à marquer « payé », émettre une facture et envoyer un reçu.
        //  L'autorité reste la commande encaissée et vérifiée serveur
        //  (checkout/verify ou webhook) : pas de commande completed,
        //  pas d'écriture comptable.
        // ═══════════════════════════════════════════════════════════
        const { data: linkedOrder } = await supabase
            .from('orders')
            // transaction et moyen : portés par l'écriture comptable (sans eux, la transaction pouvait resservir) ; cart_items : prestations choisies.
            .select('id, amount, currency, payment_status, transaction_id, payment_method, cart_items')
            .eq('shipping_address', proposal_id)
            .eq('shipping_zone', 'proposal')
            .eq('payment_status', 'completed')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()

        if (!linkedOrder) {
            /* Le serveur a déjà soldé la proposition (lib/commande-apres-paiement,
               au passage « completed » de la commande), et la classification a
               pu supprimer la commande redondante : rejeu, succès sans écriture. */
            const { data: dejaPayee } = await supabase
                .from('ai_client_proposals').select('status').eq('id', proposal_id).maybeSingle()
            if (dejaPayee?.status === 'paid') {
                if (rattacherParEmail) await rattacherAuCompte()
                return NextResponse.json({ success: true, deja_payee: true })
            }
            return NextResponse.json(
                { error: 'Aucun paiement encaissé pour cette proposition.' },
                { status: 402 },
            )
        }

        // Proposition « payée » : transition conditionnelle partagée avec le
        // serveur ; seule la première bascule envoie la confirmation de voyage.
        const premierPassage = await marquerPropositionPayee(supabase, proposal_id, linkedOrder.amount)
        if (premierPassage === null) {
            return NextResponse.json({ error: 'Mise à jour échouée' }, { status: 500 })
        }

        // Règle du rattachement : voir rattacherAuCompte plus haut.
        if (rattacher && (premierPassage || rattacherParEmail)) await rattacherAuCompte()

        // ═══════════════════════════════════════════════════════════
        //  CLASSIFICATION UNIQUE (anti-doublon) selon la catégorie choisie
        //  (Factures / Boutique / Paiements). Autorité partagée avec
        //  checkout/verify et les webhooks (erp-invoice) → un seul
        //  enregistrement comptable par proposition. La confirmation de
        //  voyage part de marquerPropositionPayee (premier passage seulement).
        // ═══════════════════════════════════════════════════════════
        try {
            // On réutilise la commande DÉJÀ vérifiée plus haut (payment_status
            // = 'completed') : refaire la requête sans ce filtre rouvrirait
            // exactement la brèche que le contrôle ferme.
            await classifyProposalPayment(supabase, proposal_id, linkedOrder)
        } catch (erpErr) {
            console.error('[ERP] classification proposition:', erpErr)
        }

        return NextResponse.json({ success: true })

    } catch (err) {
        console.error('Erreur API proposal-paid:', err)
        return NextResponse.json({ error: 'Erreur interne' }, { status: 500 })
    }
}
