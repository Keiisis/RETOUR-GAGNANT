import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyApiAuth } from '@/lib/api-auth'
import { lireTauxCommission, toutLire } from '@/lib/encaissements-serveur'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY!

// GET /api/admin/comptabilite
// Retourne toutes les données ERP avec la service role key (bypass RLS)
export async function GET(request: NextRequest) {
    const auth = await verifyApiAuth(request, 'admin')
    if (!auth.authenticated) return auth.error!

    if (!serviceKey) {
        return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY manquante' }, { status: 500 })
    }

    const supabase = createClient(supabaseUrl, serviceKey)

    /* Lues en entier : PostgREST rend 1 000 lignes au plus, quel que soit
       `limit`. Une lecture en échec rend une erreur : avant, des listes vides,
       donc un aperçu à 0 FCFA présenté comme réel. */
    const lecture = await Promise.all([
        toutLire((de, a) => supabase
            .from('documents_financiers')
            .select(`
                id, type, numero,
                client_nom, client_prenom, client_email, client_phone, client_adresse,
                items, sous_total, total_tva, remise, notes, conditions,
                total, status, created_at, paid_at, agent_id, currency,
                exchange_rate_applied, payment_transaction_id,
                signature_url, signed_at
            `)
            .order('created_at', { ascending: false }).order('id').range(de, a)),
        toutLire((de, a) => supabase
            .from('orders')
            .select('id,customer_name,customer_email,product_title,amount,currency,payment_status,payment_method,created_at,transaction_id,shipping_zone,shipping_address')
            .order('created_at', { ascending: false }).order('id').range(de, a)),
        toutLire((de, a) => supabase
            .from('depenses')
            // NB : PAS de colonne `notes` sur depenses (colonnes réelles :
            // titre, categorie, montant, devise, date_depense, agent_id) : la
            // demander faisait ECHOUER toute la requete → l'admin ne voyait
            // AUCUNE depense (dont celles des agents), faussant Dépenses Totales.
            .select('id,titre,categorie,montant,devise,date_depense,agent_id')
            .order('date_depense', { ascending: false }).order('id').range(de, a)),
        lireTauxCommission(supabase),
        toutLire((de, a) => supabase
            .from('paiements_manuels')
            .select('id,document_id,type,montant,date_paiement,reference,notes,agent_id')
            .order('date_paiement', { ascending: false }).order('id').range(de, a)),
        supabase
            .from('user_profiles')
            .select('id,full_name,role')
            .in('role', ['agent', 'admin', 'super_admin']),
        supabase
            .from('clotures_mensuelles')
            .select('id,periode,date_cloture,cloture_par_nom,total_encaisse,total_depenses,total_tva,benefice_net,total_commissions,benefice_net_final,nb_documents,nb_paiements,nb_depenses,notes,hash_integrite,status,reopened_at,reopened_par_nom,reopen_count')
            .order('periode', { ascending: false }),
    ]).catch((e: Error) => e)
    if (lecture instanceof Error) {
        return NextResponse.json({ error: `Lecture comptable impossible : ${lecture.message}` }, { status: 500 })
    }
    const [docs, orders, depenses, commissionRate, paiements, agentsRes, cloturesRes] = lecture

    return NextResponse.json({
        docs, orders, depenses, paiements,
        agents:         agentsRes.data   || [],
        clotures:       cloturesRes.data || [],
        commissionRate,
        errors: {
            agents:   agentsRes.error?.message   || null,
            clotures: cloturesRes.error?.message || null,
        }
    })
}
