import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { scanRequestBody } from '@/lib/waf'
import { getMobileUser, refusMobile, exige2FA } from '@/lib/mobile-auth'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { facturerPaiementService } from '@/lib/service-invoice'
import {
    verifierKkiapay, montantCouvert, usagesTransaction, appartientAuClient, motifOuRien, factureDeCePaiement,
    estForfait, forfaitService, tarifIndisponible,
} from '@/lib/mobile-paiement'
import { DOSSIER_VERS_MOBILE, DOSSIER_STATUTS_ACTIFS, normaliserStatutDossier } from '@/lib/constants/statuts'
import { chargerDocSlots, lireLigneDocument } from '@/lib/nationality-docs'
import { MENTION_SANS_PAIEMENT, reglerDossierOuvert } from '@/lib/dossier-service'

// Service role : bypasse RLS pour créer/lire les dossiers depuis l'app mobile
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
)

/* ⚠️ SOURCE DE VÉRITÉ = `dossier_tracking` (le tracker admin/agent).
   La table `dossiers` est celle de la GÉNÉALOGIE (tree_id/dossier_type) : elle
   n'a PAS de client_id/service_type et faisait échouer toute création. On lit
   et écrit donc les dossiers de SERVICE dans `dossier_tracking`, ce qui unifie
   mobile <-> admin <-> agent sur une seule table + les statuts globaux. */
/* Statut suivi → statut mobile : RÉFÉRENCE UNIQUE (lib/constants/statuts).
   L'ancienne table locale ignorait les valeurs historiques encore écrites
   (`en_cours` par la synchro boutique, `verifie`, `completed`…) : elles
   retombaient sur « soumis », un dossier en traitement paraissait tout juste
   déposé. On normalise d'abord (alias), puis on traduit. */
function statutMobile(statut: unknown): string {
    const n = normaliserStatutDossier(String(statut || ''))
    return (DOSSIER_VERS_MOBILE as Record<string, string>)[n] || 'soumis'
}
const ACTIVE_TRACKING_STATUTS: string[] = DOSSIER_STATUTS_ACTIFS

// ─── GET : tous les dossiers d'un client avec leurs documents ────────────────
export async function GET(req: NextRequest) {
    try {
        // Identité dérivée du jeton (anti-IDOR) : on ignore tout client_id fourni
        const compte = await getMobileUser(req)
        if (!compte) return refusMobile(req)
        const { id: clientId, email } = compte

        // Rattachement par identifiant OU par EMAIL.
        //
        // Mesuré en base le 2026-08-18 : 23 dossiers sur 25 n'ont PAS de
        // client_id — les dossiers ouverts depuis le site ne portent que
        // l'email. Filtrer sur le seul client_id revenait donc à cacher au
        // client la quasi-totalité de ses dossiers (compteur « 00 » sur le
        // profil, onglet Dossier vide).
        //
        // L'email est celui du COMPTE d'authentification, jamais un paramètre
        // ni client_profiles.email (que le client réécrit lui-même) : sinon il
        // suffirait d'y mettre l'email d'autrui pour lire ses dossiers.

        /* DEUX lectures plutôt qu'un `.or()` : l'email était injecté brut dans
           le filtre PostgREST (une virgule ou une parenthèse dans l'adresse
           cassait ou élargissait la requête) et comparé à la casse près — un
           dossier saisi « Jean@x.com » sur le site restait invisible. */
        const CHAMPS_DOSSIER = 'id, dossier_ref_id, num_dossier, service, statut, progression, service_type, notes, created_at, updated_at'
        const [parCompte, parEmail] = await Promise.all([
            supabase.from('dossier_tracking').select(CHAMPS_DOSSIER)
                .eq('client_id', clientId).order('created_at', { ascending: false }).limit(200),
            email
                ? supabase.from('dossier_tracking').select(CHAMPS_DOSSIER)
                    .ilike('client_email', motifOuRien(email)).order('created_at', { ascending: false }).limit(200)
                : Promise.resolve({ data: [], error: null }),
        ])
        const error = parCompte.error || parEmail.error
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        const vus = new Set<string>()
        const tracking = [...(parCompte.data || []), ...(parEmail.data || [])]
            .filter(t => (vus.has(t.id) ? false : (vus.add(t.id), true)))
            .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))

        /* Les pièces, en DEUX requêtes — pas deux par dossier.
           L'ancien code interrogeait la base pour CHAQUE dossier, et une
           seconde fois quand la première ne rendait rien : un client avec dix
           dossiers déclenchait jusqu'à vingt allers-retours à chaque ouverture
           de l'onglet. Multiplié par une base d'utilisateurs, c'est la base de
           données qui paie. Ici on demande toutes les pièces d'un coup, puis
           on les distribue en mémoire. */
        const tousLesIds = (tracking || [])
            .flatMap(t => [t.id, t.dossier_ref_id])
            .filter(Boolean) as string[]

        const CHAMPS_PIECE = 'id, dossier_id, file_name, file_url, file_type, status, created_at'
        type Piece = {
            id: string; dossier_id: string; file_name: string | null
            file_url: string | null; file_type: string | null
            status: string | null; created_at: string | null
            doc_key?: string | null
        }
        /* `doc_key` (migration RGB-doc-key-20261221.sql) : demandée d'abord ;
           colonne absente → PostgREST refuse la requête, on relit sans elle. */
        const lirePieces = async (table: 'dossier_documents' | 'documents') => {
            const avecCle = await supabase.from(table).select(`${CHAMPS_PIECE}, doc_key`)
                .in('dossier_id', tousLesIds).order('created_at', { ascending: false })
            if (!avecCle.error) return avecCle.data as Piece[] | null
            const sansCle = await supabase.from(table).select(CHAMPS_PIECE)
                .in('dossier_id', tousLesIds).order('created_at', { ascending: false })
            return sansCle.data as Piece[] | null
        }

        let piecesParDossier = new Map<string, Piece[]>()
        if (tousLesIds.length > 0) {
            const [principales, deSecours] = await Promise.all([
                lirePieces('dossier_documents'),
                // La table historique : certains dossiers anciens n'ont que celle-ci.
                lirePieces('documents'),
            ])

            const indexer = (lignes: Piece[] | null) => {
                const carte = new Map<string, Piece[]>()
                for (const p of lignes || []) {
                    const liste = carte.get(p.dossier_id) || []
                    liste.push(p)
                    carte.set(p.dossier_id, liste)
                }
                return carte
            }
            const carteA = indexer(principales)
            const carteB = indexer(deSecours)
            // Priorité à la table courante ; la table historique ne sert qu'à
            // combler un dossier qui n'y a rien — exactement l'ancien repli.
            piecesParDossier = new Map([...carteB, ...carteA])
        }

        /* ── Pièces nommées ─────────────────────────────────────────────
           Mêmes clés que le formulaire nationalité (lib/nationality-docs,
           surchargeables depuis l'admin). Clé lue en colonne `doc_key` si la
           migration est passée, sinon déduite du nom de fichier
           (« <clé>_… », comme les dépôts du formulaire). */
        const slots = await chargerDocSlots(supabase)
        const parCle = new Map(slots.map(s => [s.key, s]))
        const clesParLongueur = slots.map(s => s.key).sort((a, b) => b.length - a.length)
        const cleDe = (p: Piece): string | null => {
            const brute = String(p.doc_key || '').trim()
            if (parCle.has(brute)) return brute
            const nom = String(p.file_name || '').toLowerCase()
            return clesParLongueur.find(k => nom.startsWith(k) && (nom.length === k.length || /^[_.-]/.test(nom.slice(k.length)))) ?? null
        }

        /* Dossiers de nationalité : les pièces du formulaire vivent dans
           nationality_applications.documents_uploaded (« clé:Libellé: nat-… »),
           retrouvé par la référence du suivi (num_dossier = application_ref). */
        const estNationalite = (t: { num_dossier?: string | null; service?: string | null; service_type?: string | null }) => {
            const type = canonique(String(t.service_type || ''))
            return String(t.num_dossier || '').startsWith('RG-NAT-') || t.service === 'nationalite'
                || type.startsWith('nationalite') || type.includes('reconnaissance-de-nationalite')
        }
        const refsNat = tracking.filter(estNationalite)
            .map(t => String(t.num_dossier || '')).filter(r => r.startsWith('RG-NAT-'))
        const formulaires = new Map<string, { cles: Set<string>; enfants: number }>()
        if (refsNat.length) {
            const { data: apps } = await supabase.from('nationality_applications')
                .select('application_ref, documents_uploaded, nombre_enfants').in('application_ref', refsNat)
            for (const a of apps || []) {
                const lignes: unknown[] = Array.isArray(a.documents_uploaded) ? a.documents_uploaded : []
                const cles = new Set<string>()
                for (const l of lignes) {
                    const lue = lireLigneDocument(l)
                    if (lue?.ok && lue.cle) cles.add(lue.cle)
                }
                formulaires.set(String(a.application_ref), { cles, enfants: Number(a.nombre_enfants) || 0 })
            }
        }

        const dossiersWithDocs = (tracking || []).map((t) => {
            const ids = [t.id, t.dossier_ref_id].filter(Boolean) as string[]
            const documents = ids.flatMap(id => piecesParDossier.get(id) || []).map(p => {
                const doc_key = cleDe(p)
                return { ...p, doc_key, libelle: (doc_key && parCle.get(doc_key)?.label) || p.file_name || 'Document' }
            })
            let pieces_attendues: { doc_key: string; libelle: string; obligatoire: boolean; fournie: boolean }[] = []
            if (estNationalite(t)) {
                const f = formulaires.get(String(t.num_dossier || ''))
                const fournies = new Set<string>(f?.cles || [])
                for (const d of documents) if (d.doc_key) fournies.add(d.doc_key)
                pieces_attendues = slots
                    .filter(s => !s.conditional || (s.conditional === 'has_children' && (f?.enfants || 0) > 0))
                    .map(s => ({ doc_key: s.key, libelle: s.label, obligatoire: !!s.required, fournie: fournies.has(s.key) }))
            }
            return {
                id: t.id,
                status: statutMobile(t.statut),
                progress: typeof t.progression === 'number' ? t.progression : 0,
                service_type: t.service_type,
                notes: t.notes,
                created_at: t.created_at,
                updated_at: t.updated_at,
                documents,
                pieces_attendues,
            }
        })

        // ─── Conseiller assigné ───────────────────────────────────────────
        // L'assignation vit dans dossier_tracking.agent_assigne (voir
        // /api/admin/dossiers/assign). On remonte le dossier suivi le plus
        // récent qui possède un agent, puis son nom d'affichage.
        // On n'expose QUE le nom : ni l'e-mail, ni l'identifiant de l'agent.
        let advisor: { name: string } | null = null
        try {
            /* Même rattachement que la liste : compte OU email du compte. Sur le
               seul client_id, les dossiers déposés depuis le site (sans compte)
               n'avaient jamais de conseiller affiché. */
            const lireAgent = (q: ReturnType<typeof supabase.from>) => q
                .select('agent_assigne, updated_at')
                .not('agent_assigne', 'is', null)
                .order('updated_at', { ascending: false })
                .limit(1)
            const [aCompte, aEmail] = await Promise.all([
                lireAgent(supabase.from('dossier_tracking')).eq('client_id', clientId),
                email
                    ? lireAgent(supabase.from('dossier_tracking')).ilike('client_email', motifOuRien(email))
                    : Promise.resolve({ data: [] as Array<{ agent_assigne: string; updated_at: string }> }),
            ])
            const tracking = [...(aCompte.data || []), ...(aEmail.data || [])]
                .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0]

            if (tracking?.agent_assigne) {
                const { data: agent } = await supabase
                    .from('user_profiles')
                    .select('full_name, role')
                    .eq('id', tracking.agent_assigne)
                    .eq('role', 'agent')
                    .maybeSingle()

                const name = (agent?.full_name || '').trim()
                if (name) advisor = { name }
            }
        } catch {
            // Pas de conseiller remonté : l'app retombe sur « Équipe RGB ».
        }

        return NextResponse.json({ dossiers: dossiersWithDocs, advisor })
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, { status: 500 })
    }
}

/* ─── Services ouverts SANS paiement ────────────────────────────────────────
   Règle métier : seule la NATIONALITÉ est gratuite (avec le récap
   MyAfroOrigins et le passeport, inclus) ; RGB vend tout le reste. Sans
   transaction vérifiée, aucun autre dossier ne s'ouvre : avant, n'importe
   quel `service_type` passait.
   Comparaison sur la valeur CANONIQUE de `service_type` (la valeur stockée),
   égalité stricte : slugs de lib/constants/rdv-services et valeurs fixes
   envoyées par les écrans de rendez-vous de l'application. `service_id`
   n'entre pas en compte : il n'est pas ce que l'équipe lit sur le dossier. */
const SERVICES_SANS_PAIEMENT = new Set([
    'nationalite', 'nationalite-vip', 'nationalite-beninoise',
    'passeport', 'passeport-beninois',
    'recap-myafroorigins', 'recap-de-dossier-myafroorigins',
])
const canonique = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/* Dossiers qu'une COMMANDE réglée peut ouvrir avec sa transaction :
   `cart_items[0].service` posé par fa-checkout / permis-checkout → valeurs
   canoniques de `service_type` acceptées (« Consultation Fa » et « Permis de
   Conduire » envoyés par l'application). Toute autre commande : 409. */
const SERVICES_PAR_COMMANDE = new Map<string, Set<string>>([
    ['consultation-fa-racines', new Set(['consultation-fa', 'consultation-fa-racines', 'consultation-fa-et-racines'])],
    ['permis-conduire', new Set(['permis-de-conduire', 'permis-conduire', 'permis-de-conduire-beninois'])],
    // Frais de dossier Logement (/api/logements/dossier-fee/checkout) ; tarif rapproché quand même plus bas.
    ['logement-dossier', new Set(['logement'])],
])

// ─── POST : créer un dossier (commande service depuis mobile) ─────────────────
//   Body : { client_id, service_type, service_id?, notes?, payment_tx_id?, transaction_id? }
//   Si payment_tx_id (ou transaction_id) est fourni : vérification Kkiapay côté serveur
//   pour éviter qu'un client malveillant crée un dossier sans payer.
//   Sans transaction : les services de SERVICES_SANS_PAIEMENT, ou un service pour
//   lequel le client a un rendez-vous en cours (dossier marqué sans paiement) ; sinon 402.
export async function POST(req: NextRequest) {
    try {
        // ── WAF #2 : analyse structurelle du body (proto pollution / RCE / SSRF / DoS) ──
        const { body: scanned, rejection } = await scanRequestBody(req)
        if (rejection) return rejection
        // Identité dérivée du jeton (anti-IDOR) : on ignore tout client_id du corps
        const compte = await getMobileUser(req)

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body = (scanned ?? {}) as any
        // Les montants du corps (payment_amount, payment_currency) sont IGNORÉS :
        // seul le montant confirmé par la passerelle compte.
        const service_type = String(body.service_type || '').trim().slice(0, 120)
        const service_id = body.service_id ? String(body.service_id).trim().slice(0, 120) : null
        const notes = body.notes ? String(body.notes).slice(0, 4000) : null
        const txBrut = body.payment_tx_id || body.transaction_id
        const transactionId: string | undefined = txBrut ? String(txBrut).trim().slice(0, 128) : undefined

        if (!compte) {
            /* Ancienne application : elle n'envoie pas la preuve 2FA et prend ce 401 pour un refus
               définitif, après avoir fait payer. Le refus reste ; un paiement vérifié et inutilisé
               prévient l'équipe. */
            if (transactionId && exige2FA(req)) {
                const { usages, erreur } = await usagesTransaction(supabase, transactionId)
                const paye = !erreur && usages.length === 0 ? await verifierKkiapay(supabase, transactionId) : null
                if (paye?.ok) await logWebhookFailure(supabase, {
                    provider: 'kkiapay', eventType: 'dossier_2fa_manquante', reference: transactionId, unique: true,
                    payload: { encaisse_xof: paye.montant, service_type, notes: notes?.slice(0, 500) ?? null },
                    error: 'Service payé depuis une ancienne version de l’application, dossier refusé : le compte a la double authentification et cette version ne la transmet pas. Ouvrir le dossier à la main.',
                })
            }
            return refusMobile(req)
        }
        const { id: client_id, email: emailClient } = compte

        if (!service_type) {
            return NextResponse.json(
                { error: 'service_type est requis' },
                { status: 400 }
            )
        }

        const payant = !SERVICES_SANS_PAIEMENT.has(canonique(service_type))
        const surRendezVous = payant && !transactionId
        if (surRendezVous) {
            /* L'application envoie d'abord /api/rendez-vous : `motif` y est ce même libellé. */
            const { data: rdv, error: errRdv } = await supabase
                .from('rdv_requests').select('id')
                .eq('client_id', client_id).eq('motif', service_type).in('statut', ['en_attente', 'confirme'])
                .limit(1).maybeSingle()
            if (errRdv) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
            if (!rdv) {
                return NextResponse.json({
                    error: `« ${service_type} » est un service payant : le dossier s'ouvre avec un rendez-vous ou une fois le paiement effectué.`,
                    code: 'PAIEMENT_REQUIS',
                }, { status: 402 })
            }
        }

        // ── Idempotence paiement + anti-fraude Kkiapay ──
        /* Montant CONFIRMÉ par la passerelle : il servira de base à la facture.
           Jamais celui annoncé par le téléphone — c'est la règle depuis
           l'incident des 0,39 € sur la nationalité. */
        let montantEncaisseXof = 0
        let noteMontant: string | null = null
        if (transactionId) {
            const { usages, erreur } = await usagesTransaction(supabase, transactionId)
            if (erreur) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })

            // Rejeu : le dossier de CETTE transaction existe déjà.
            const dejaDossier = usages.find(u => u.table === 'dossier_tracking')
            if (dejaDossier) {
                let aLui = appartientAuClient(dejaDossier, client_id, emailClient)
                /* Dossier sans compte ouvert par la COMMANDE de cette transaction (Fa, Permis payés
                   sans jeton, e-mail saisi différent) : la référence, connue du seul payeur, le rattache. */
                if (!aLui && !dejaDossier.clientId && usages.some(u => u.table === 'orders' && u.statut === 'completed')) {
                    const { data: rattache } = await supabase.from('dossier_tracking')
                        .update({ client_id }).eq('id', dejaDossier.id).is('client_id', null).select('id')
                    aLui = !!rattache?.length
                }
                if (!aLui) {
                    /* Dossier déjà ouvert pour cette transaction sous un autre
                       email (ex. Recherche Ancestrale enregistrée sur l'email du
                       dossier nationalité) : succès idempotent pour la file de
                       reprise, mais rien n'est révélé de ce dossier. */
                    return NextResponse.json({ exists: true, message: 'Already created' }, { status: 200 })
                }
                const dejaFacture = usages.find(u => u.table === 'documents_financiers')
                const { data: f } = dejaFacture
                    ? await supabase.from('documents_financiers').select('id, numero').eq('id', dejaFacture.id).maybeSingle()
                    : { data: null }
                return NextResponse.json({
                    id: dejaDossier.id, exists: true, message: 'Already created',
                    facture_id: f?.id || null,
                    facture_numero: f?.numero || null,
                }, { status: 200 })
            }

            /* Une transaction déjà consommée ne s'emploie qu'une fois. Seule
               exception : la COMMANDE réglée (Fa, Permis : /api/checkout puis ce
               dossier avec la même référence) et sa facture. L'email de la
               commande est celui SAISI au formulaire, pas forcément celui du
               compte : la possession de la référence de transaction (connue du
               seul payeur) fait foi, et le dossier n'est ouvert qu'une fois. */
            const commandeLiee = usages.find(u => u.table === 'orders' && u.statut === 'completed')
            /* La commande ne vaut que pour SON service : sans ce contrôle, une
               commande boutique (ou une commande sans article, au montant choisi
               par le client) ouvrait un dossier Logement ou Recherche ancestrale
               sans le rapprochement au tarif. */
            if (commandeLiee) {
                const { data: cmd, error: errCmd } = await supabase
                    .from('orders').select('cart_items, shipping_zone').eq('id', commandeLiee.id).maybeSingle()
                if (errCmd) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
                /* Ligne posée par fa-checkout / permis-checkout : sans produit.
                   /api/checkout exige un produit par ligne et range le panier du
                   client tel quel : un champ `service` ajouté à la main sur une
                   commande boutique ou une proposition n'ouvre donc rien. */
                const lignes = (Array.isArray(cmd?.cart_items) ? cmd.cart_items : []) as { service?: unknown; product_id?: unknown }[]
                const serviceCommande = lignes.length > 0 && cmd?.shipping_zone !== 'proposal' && lignes.every(l => !l?.product_id)
                    ? String(lignes[0]?.service || '')
                    : ''
                if (!SERVICES_PAR_COMMANDE.get(serviceCommande)?.has(canonique(service_type))) {
                    return NextResponse.json({
                        error: 'Cette transaction a réglé un autre achat : elle n’ouvre pas ce dossier.',
                        code: 'TRANSACTION_AUTRE_SERVICE',
                    }, { status: 409 })
                }
            }
            for (const u of usages) {
                /* Facture admise : celle née de CE paiement de service (essai
                   précédent de cette route, clé `paiement:<tx>`), ou celle de la
                   commande liée. Une facture RÉGLÉE par cette transaction (devis
                   voyage, facture du portail) n'ouvre aucun dossier. */
                const permis = (u.table === 'orders' && u.statut === 'completed' && u.id === commandeLiee?.id)
                    || (u.table === 'documents_financiers' && ((factureDeCePaiement(u, transactionId) && appartientAuClient(u, client_id, emailClient))
                        || (!!commandeLiee && appartientAuClient(u, null, String(commandeLiee.email || '')))))
                    // Frais de nationalité ou de récap : seulement pour les services qu'ils couvrent.
                    || ((u.table === 'nationality_applications' || u.table === 'myafro_recap_requests')
                        && SERVICES_SANS_PAIEMENT.has(canonique(service_type)) && appartientAuClient(u, null, emailClient))
                if (!permis) return NextResponse.json({ error: 'Transaction déjà utilisée' }, { status: 409 })
            }

            const verify = await verifierKkiapay(supabase, transactionId)
            if (!verify.ok) {
                console.warn(`[mobile/dossiers] Paiement non confirmé : ${verify.status}`)
                return NextResponse.json({ error: `Paiement non confirmé (${verify.status})` }, { status: 402 })
            }
            // Payé sans montant : rien n'est prouvé. 502, la file de l'application redemande (une commande liée est déjà rapprochée).
            if (!(verify.montant > 0) && !commandeLiee) {
                return NextResponse.json({ error: 'Paiement non confirmé (montant absent) : vérification à reprendre.' }, { status: 502 })
            }
            montantEncaisseXof = verify.montant

            /* Rapprochement au tarif serveur, TOUJOURS appliqué quand le service
               en a un : Logement et Recherche Ancestrale (lib/mobile-paiement,
               FORFAITS). Une commande liée ne l'en dispense plus ; tarif retiré
               depuis, elle a déjà été rapprochée par /api/checkout/verify. Sans
               commande ni tarif lisible : 503, rien d'ouvert. */
            const service = canonique(service_type)
            const tarif = estForfait(service) ? await forfaitService(supabase, service) : null
            if (tarif) {
                // 2 % de tolérance hors XOF : le téléphone convertit avec son propre taux.
                const plancher = tarif.devise === 'XOF' ? tarif.xof : Math.floor(tarif.xof * 0.98)
                if (!montantCouvert(montantEncaisseXof, plancher)) {
                    console.warn(`[mobile/dossiers] Montant insuffisant ${montantEncaisseXof} < ${tarif.xof} XOF (tx ${transactionId})`)
                    return NextResponse.json(
                        { error: `Montant encaissé insuffisant (${montantEncaisseXof} XOF pour ${tarif.xof} XOF). Référence : ${transactionId}` },
                        { status: 402 },
                    )
                }
            } else if (!commandeLiee && estForfait(service)) {
                const r = await tarifIndisponible(supabase, {
                    provider: 'kkiapay', transactionId, service, encaisseXof: montantEncaisseXof, details: { client_id, email: emailClient },
                })
                return NextResponse.json(r.corps, { status: r.status })
            } else if (!commandeLiee) {
                // Service sans forfait en base : aucun tarif ne sera jamais saisi, un refus bloquerait un client débité.
                noteMontant = `Montant encaissé : ${montantEncaisseXof} XOF (tx ${transactionId}) : aucun tarif serveur pour « ${service_type} », à rapprocher.`
            }
        }

        // S'assurer que le client existe dans client_profiles + récupérer son identité
        let cp = (await supabase.from('client_profiles')
            .select('id, nom, prenom, email, phone').eq('id', client_id).maybeSingle()).data
        if (!cp) {
            const { data: authUser } = await supabase.auth.admin.getUserById(client_id)
            if (authUser?.user) {
                await supabase.from('client_profiles').upsert({
                    id: client_id,
                    email: authUser.user.email || '',
                    nom: authUser.user.user_metadata?.nom || null,
                    prenom: authUser.user.user_metadata?.prenom || null,
                    phone: authUser.user.user_metadata?.phone || null,
                    pays: 'France',
                }, { onConflict: 'id' })
                cp = (await supabase.from('client_profiles')
                    .select('id, nom, prenom, email, phone').eq('id', client_id).maybeSingle()).data
            }
        }

        /* ── FACTURE ────────────────────────────────────────────────────
           Un service payé donne lieu à une facture, point. Elle est établie
           AVANT la déduplication de dossier : un client qui règle une seconde
           prestation alors qu'un dossier du même type est encore ouvert a
           quand même payé, et doit recevoir sa facture. L'idempotence tient à
           la transaction, pas au dossier. */
        let facture: { id?: string; numero?: string } = {}
        if (transactionId && montantEncaisseXof > 0) {
            const r = await facturerPaiementService({
                transactionId,
                montantXof: montantEncaisseXof,
                libelle: String(service_type),
                clientId: client_id,
                clientNom: cp?.nom || null,
                clientPrenom: cp?.prenom || null,
                clientEmail: emailClient || null,
                clientPhone: cp?.phone || null,
                provider: 'kkiapay',
                source: 'Application mobile',
            })
            if (r.ok) facture = { id: r.id, numero: r.numero }
            else await logWebhookFailure(supabase, {
                provider: 'kkiapay', eventType: 'facture_non_creee', reference: transactionId, unique: true,
                payload: { encaisse_xof: montantEncaisseXof, service_type, email: emailClient, erreur: r.erreur },
                error: 'Service payé depuis l’application, facture non établie : la créer à la main, sinon la vente manque en comptabilité.',
            })
        }

        // ── Anti-doublon : un dossier ACTIF pour ce service ne se recrée pas ──
        const { data: existing } = await supabase
            .from('dossier_tracking')
            .select('id, transaction_id, notes, notes_internes')
            .eq('client_id', client_id)
            .eq('service_type', service_type)
            .in('statut', ACTIVE_TRACKING_STATUTS)
            .limit(1)
            .maybeSingle()
        if (existing) {
            // Dossier ouvert avec le rendez-vous, payé ensuite : l'équipe doit le voir réglé.
            if (payant && transactionId && !existing.transaction_id) {
                await reglerDossierOuvert(supabase, existing, { tx: transactionId, moyen: 'kkiapay', notes, interne: noteMontant })
            }
            return NextResponse.json({ exists: true, id: existing.id, facture_id: facture.id || null, facture_numero: facture.numero || null }, { status: 200 })
        }

        // ── Créer le dossier de SERVICE dans dossier_tracking (source unique,
        //    statut global 'reception', visible admin/agent + onglet Service Mobile) ──
        const numDossier = `DOS-${Date.now().toString(36).toUpperCase()}`
        const nowIso = new Date().toISOString()
        const { data, error } = await supabase
            .from('dossier_tracking')
            .insert({
                client_id,
                num_dossier: numDossier,
                client_nom: cp?.nom || '',
                client_prenom: cp?.prenom || '',
                client_email: emailClient,
                client_phone: cp?.phone || '',
                service_type,
                service_id: service_id || null,
                statut: 'reception',
                progression: 10,
                etapes: [],
                notes: (surRendezVous ? [MENTION_SANS_PAIEMENT, notes].filter(Boolean).join('\n') : notes) || null,
                notes_internes: surRendezVous ? MENTION_SANS_PAIEMENT : noteMontant,
                source: 'mobile',
                transaction_id: transactionId || null,
                payment_method: transactionId ? 'kkiapay' : null,
                created_at: nowIso,
                updated_at: nowIso,
            })
            .select('id')
            .single()

        /* Index unique sur la transaction (RGB-dossier-tx-unique-20261221.sql) : le serveur
           (lib/commande-apres-paiement) a ouvert ce dossier entre notre lecture et ici. */
        if (error?.code === '23505' && transactionId) {
            const { data: deja } = await supabase.from('dossier_tracking').select('id').eq('transaction_id', transactionId).limit(1).maybeSingle()
            return NextResponse.json({ exists: true, id: deja?.id ?? null, message: 'Already created', facture_id: facture.id || null, facture_numero: facture.numero || null }, { status: 200 })
        }
        if (error) {
            console.error('[api/mobile/dossiers POST]', error)
            return NextResponse.json({ error: error.message, code: error.code }, { status: 500 })
        }

        // Notification client (cloche in-app)
        await supabase.from('notifications').insert({
            user_id: client_id,
            title: 'Dossier créé',
            body: `Votre dossier "${service_type}" a été créé. Notre équipe vous contactera sous 24h.`,
            type: 'dossier',
            data: { dossier_id: data.id },
            is_read: false,
            created_at: nowIso,
        })

        return NextResponse.json({ id: data.id, facture_id: facture.id || null, facture_numero: facture.numero || null }, { status: 201 })
    } catch (e) {
        return NextResponse.json(
            { error: e instanceof Error ? e.message : 'Erreur serveur' },
            { status: 500 }
        )
    }
}
