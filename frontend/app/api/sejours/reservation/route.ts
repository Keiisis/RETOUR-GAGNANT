// ══════════════════════════════════════════════════════════════
//  « Retrouver ma réservation » (Séjours & navettes, 02/12/2026).
//
//  GET /api/sejours/reservation?code=SEJ-XXXXXXXXXXXX&email=...
//
//  • Répond seulement si le code ET l'e-mail de la réservation
//    correspondent. Code inconnu et e-mail faux donnent la MÊME réponse
//    404 : la route ne dit jamais qu'un code existe.
//  • Débit plafonné deux fois : par adresse IP (balayage) et par code
//    (essais d'e-mails sur un code lu sur un pass).
//  • Renvoie ce que le client a réservé (statut, dates, logement,
//    options, montant, échéance) ; aucun coût interne, aucune note de
//    l'équipe, aucun identifiant de commande.
//
//  Note : le segment fixe « reservation » passe avant /api/sejours/[slug] ;
//  une occasion ne peut donc pas avoir le slug « reservation ».
// ══════════════════════════════════════════════════════════════
import { NextResponse } from 'next/server'
import { guardPublic, egalTempsConstant, PUBLIC_FORM_LIMIT, TELEMETRY_LIMIT } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { LIBELLES_STATUT, estExpiree, type LigneOption, type SejourReservation } from '@/lib/sejours'

const RE_CODE = /^SEJ-[0-9A-F]{12}$/
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const INTROUVABLE = 'Réservation introuvable. Vérifiez le code et l’adresse e-mail.'
const SANS_CACHE = { 'Cache-Control': 'no-store' }

type Ligne = Pick<SejourReservation,
    'evenement_id' | 'code_qr' | 'statut' | 'email' | 'personnes' | 'logement_id' | 'unites' | 'date_arrivee'
    | 'date_depart' | 'nuits' | 'prix_nuit' | 'montant_logement' | 'options' | 'montant_total' | 'devise' | 'expire_le' | 'created_at'>

export async function GET(request: Request) {
    const trop = guardPublic(request, 'sejours-retrouver', TELEMETRY_LIMIT)
    if (trop) return trop

    const url = new URL(request.url)
    const code = (url.searchParams.get('code') ?? '').trim().toUpperCase()
    const email = (url.searchParams.get('email') ?? '').trim().toLowerCase()
    if (!RE_CODE.test(code) || email.length > 254 || !RE_EMAIL.test(email)) {
        return NextResponse.json({ error: 'Saisissez le code reçu (SEJ-…) et votre adresse e-mail.' }, { status: 400, headers: SANS_CACHE })
    }

    // Essais par code : quelques erreurs de frappe passent, un balayage d'e-mails non.
    const tropParCode = guardPublic(request, 'sejours-retrouver-code', PUBLIC_FORM_LIMIT, code)
    if (tropParCode) return tropParCode

    try {
        const { data, error } = await db.from('sejour_reservations')
            .select('evenement_id, code_qr, statut, email, personnes, logement_id, unites, date_arrivee, date_depart, nuits, prix_nuit, montant_logement, options, montant_total, devise, expire_le, created_at')
            .eq('code_qr', code)
            .maybeSingle()
        if (error) throw new Error(error.message)
        const r = data as Ligne | null
        if (!r || !egalTempsConstant(email, String(r.email || '').trim().toLowerCase())) {
            return NextResponse.json({ error: INTROUVABLE }, { status: 404, headers: SANS_CACHE })
        }

        const [{ data: ev }, { data: lg }, { data: navettes }] = await Promise.all([
            db.from('sejour_evenements')
                .select('slug, titre, lieu, date_debut, date_fin, publie, paiement_actif, delai_paiement_minutes, telephone_permanence, conditions_annulation')
                .eq('id', r.evenement_id).maybeSingle(),
            r.logement_id
                ? db.from('sejour_logements').select('type, site, temps_trajet').eq('id', r.logement_id).maybeSingle()
                : Promise.resolve({ data: null }),
            db.from('sejour_navettes').select('id, circuit').eq('evenement_id', r.evenement_id),
        ])
        const circuits = new Map(((navettes ?? []) as { id: string; circuit: string }[]).map(n => [n.id, n.circuit]))
        const expiree = estExpiree(r)
        const paiementOuvert = !!ev?.publie && !!ev?.paiement_actif && Number(ev?.delai_paiement_minutes) > 0

        return NextResponse.json({
            code: r.code_qr,
            statut: r.statut,
            statut_libelle: LIBELLES_STATUT[r.statut] ?? r.statut,
            expiree,
            paiement_possible: r.statut === 'attente_paiement' && !expiree && paiementOuvert,
            echeance: r.statut === 'attente_paiement' ? r.expire_le ?? null : null,
            occasion: ev ? {
                slug: ev.slug, titre: ev.titre, lieu: ev.lieu, date_debut: ev.date_debut, date_fin: ev.date_fin,
                telephone_permanence: ev.telephone_permanence, conditions_annulation: ev.conditions_annulation,
            } : null,
            personnes: r.personnes,
            logement: lg ? { type: lg.type, site: lg.site, temps_trajet: lg.temps_trajet, unites: r.unites } : null,
            date_arrivee: r.date_arrivee,
            date_depart: r.date_depart,
            nuits: r.nuits,
            prix_nuit: r.prix_nuit,
            montant_logement: r.montant_logement,
            options: ((r.options ?? []) as LigneOption[]).map(o => ({
                libelle: o.libelle, type: o.type, quantite: o.quantite, jours: o.jours ?? [], total: o.total,
                circuit: o.navette_id ? circuits.get(o.navette_id) ?? null : null,
            })),
            montant_total: r.montant_total,
            devise: r.devise,
            cree_le: r.created_at,
        }, { headers: SANS_CACHE })
    } catch (e) {
        console.error('[sejours/retrouver]', e)
        return NextResponse.json({ error: 'Recherche momentanément indisponible.' }, { status: 500, headers: SANS_CACHE })
    }
}
