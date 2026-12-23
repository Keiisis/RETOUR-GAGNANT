import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'
import { notifyStaffNationalityPayment } from '@/lib/nationality-payment-emails'
import { recordNationalityIncome } from '@/lib/nationality-income'
import { logWebhookFailure } from '@/lib/payment-integrity'
import { codeCouvreAncestrale } from '@/lib/nationality-invitation'
import { markClientConverted } from '@/lib/classement/track'
import { guardPublic, flowKey } from '@/lib/api-guard'
import { VERIFY_LIMIT } from '@/lib/rate-limit'
import {
    usagesTransaction, appartientAuClient, factureDeCePaiement, verifierKkiapay, reponseNonConfirmee,
    couvreDuXof, forfaitService, tarifIndisponible, type UsageTransaction,
} from '@/lib/mobile-paiement'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const supabase = createClient(supabaseUrl, supabaseKey)
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'


const EN_ATTENTE = { status: 503, corps: { success: false, pending: true } }
const refus = (status: number, error: string, code?: string) => ({ status, corps: { success: false, error, ...(code ? { code } : {}) } })

/**
 * Vérification serveur d'un paiement Recherche Ancestrale.
 *
 * Cette route marquait le dossier « payé » sur la seule foi du corps de la
 * requête : un POST avec une référence de dossier et un identifiant de
 * transaction inventé suffisait à obtenir la prestation. On confronte
 * désormais la transaction à la passerelle ; l'appelant compare son montant au
 * tarif en base.
 *
 * Renvoie le montant encaissé (XOF), sinon la réponse HTTP : mêmes codes que
 * /api/checkout/verify (400 PAIEMENT_REFUSE, 502), sauf « en attente » : 503
 * { pending } et non 202, que l'application publiée lit comme un succès (res.ok).
 * Payé mais montant absent de la réponse : rien n'est prouvé, 502.
 */
async function encaissementAncestral(
    provider: string,
    txId: string,
): Promise<{ xof: number } | { status: number; corps: Record<string, unknown> }> {
    if (!txId) return refus(400, 'Référence de transaction manquante.')
    const confirme = (xof: number) => (xof > 0 ? { xof } : refus(502, 'Montant absent de la réponse du prestataire : vérification à reprendre.'))

    if (provider === 'kkiapay') {
        const v = await verifierKkiapay(supabase, txId)
        if (v.issue === 'attente') return EN_ATTENTE
        return v.ok ? confirme(v.montant) : reponseNonConfirmee(v)
    }

    if (provider === 'fedapay') {
        const { data: settings } = await supabase
            .from('settings').select('key, value').in('key', ['fedapay_secret_key', 'fedapay_sandbox'])
        const sm: Record<string, string> = {}
        for (const x of settings || []) sm[x.key] = x.value
        if (!sm.fedapay_secret_key) return refus(503, 'Vérification indisponible.')

        const base = sm.fedapay_sandbox === 'true'
            ? 'https://sandbox-api.fedapay.com' : 'https://api.fedapay.com'
        try {
            const res = await fetch(`${base}/v1/transactions/${encodeURIComponent(txId)}`, {
                headers: { Authorization: `Bearer ${sm.fedapay_secret_key}` },
            })
            const d = await res.json().catch(() => ({}))
            const tx = d?.['v1/transaction'] || d?.transaction || d
            const statut = String(tx?.status || '').toLowerCase()
            if (statut !== 'approved' && statut !== 'transferred') {
                if (['declined', 'canceled', 'refunded'].includes(statut)) return refus(400, `Paiement non abouti (${statut}).`, 'PAIEMENT_REFUSE')
                return statut ? EN_ATTENTE : refus(502, 'FedaPay n’a pas répondu : vérification à reprendre.')
            }
            return confirme(Number(tx?.amount))
        } catch {
            return refus(502, 'Passerelle injoignable.')
        }
    }

    // Zeyow et tout autre canal : aucune API de contrôle ici. On refuse
    // l'enregistrement automatique — l'équipe régularise à la main plutôt que
    // d'ouvrir une prestation sur une simple déclaration du navigateur.
    return refus(402, 'Ce moyen de paiement doit être confirmé par nos équipes.')
}

/**
 * Recherche déjà réglée : a-t-elle été payée par une AUTRE transaction ? Lu sur
 * son suivi et sa facture. Ni l'un ni l'autre (appel simultané encore en train
 * d'écrire, dossier ancien) : rien ne prouve un second débit, donc non.
 */
async function payeeParUneAutre(searchRef: string | null, tx: string): Promise<boolean> {
    if (!searchRef) return false
    const suivi = await supabase.from('dossier_tracking').select('transaction_id').eq('num_dossier', searchRef).limit(1).maybeSingle()
    const facture = await supabase.from('documents_financiers').select('payment_transaction_id').eq('source_ref', `nationality:${searchRef}`).limit(1).maybeSingle()
    const erreur = suivi.error || facture.error
    if (erreur) throw new Error(erreur.message)
    if (!suivi.data && !facture.data) return false
    return suivi.data?.transaction_id !== tx && facture.data?.payment_transaction_id !== tx
}

// POST /api/nationality/recherche-ancestrale
// Enregistre le paiement Recherche Ancestrale lié à un dossier nationalité
export async function POST(request: NextRequest) {
    // Confirmation d'un paiement : la page redemande tant que rien n'est tranché (lib/verifier-paiement).
    const trop = guardPublic(request, 'nationality/recherche-ancestrale', VERIFY_LIMIT, flowKey(request))
    if (trop) return trop

    try {
        const body = await request.json()
        const { ref, payment_provider, payment_tx_id } = body

        if (!ref) return NextResponse.json({ error: 'Référence manquante' }, { status: 400 })

        /* ── CODE D'INVITATION ÉTENDU À LA RECHERCHE ─────────────────
           Quand le code utilisé pour le dossier couvrait AUSSI ce forfait,
           il n'y a pas de transaction à vérifier : la prestation est offerte.

           Deux conditions, toutes deux indispensables : le code doit porter
           `couvre_ancestrale`, ET avoir été consommé POUR CE DOSSIER. Sans
           la seconde, n'importe quel code couvrant l'ancestrale offrirait la
           recherche à n'importe quel dossier. */
        const parInvitation = body.invitation_code
            ? await codeCouvreAncestrale(supabase, body.invitation_code, String(ref))
            : false

        if (body.invitation_code && !parInvitation) {
            return NextResponse.json(
                { error: 'Ce code ne couvre pas la recherche ancestrale pour ce dossier.' },
                { status: 402 },
            )
        }

        // Tarif du serveur : le montant du corps de la requête n'a AUCUNE valeur.
        const tarif = await forfaitService(supabase, 'recherche-ancestrale')

        // ── Preuve de paiement AVANT toute écriture ──────────────────
        let encaisseXof = 0
        if (!parInvitation) {
            const paiement = await encaissementAncestral(String(payment_provider || ''), String(payment_tx_id || ''))
            const rejet = !('xof' in paiement) ? paiement
                : tarif && !couvreDuXof(paiement.xof, tarif.xof)
                    ? refus(400, `Montant insuffisant : ${paiement.xof} XOF reçus pour ${tarif.xof} XOF attendus.`, 'MONTANT_INCORRECT')
                    : null
            if (rejet) {
                console.warn(`[recherche-ancestrale] REFUS (${ref}) :`, rejet.status, rejet.corps)
                return NextResponse.json(rejet.corps, { status: rejet.status })
            }
            if ('xof' in paiement) encaisseXof = paiement.xof
        }

        // Générer une référence pour ce service de recherche
        const searchRef = `RG-ANC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`

        // Récupérer les infos du demandeur
        const { data: app, error: fetchErr } = await supabase
            .from('nationality_applications')
            .select('email, prenom, nom, missing_docs, recherche_ancestrale_paid, recherche_ancestrale_ref, telephone')
            .eq('application_ref', ref)
            .single()

        if (fetchErr && fetchErr.code !== 'PGRST116') return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
        if (!app) {
            return NextResponse.json({ error: 'Dossier introuvable', code: 'COMMANDE_INTROUVABLE' }, { status: 404 })
        }

        /* Idempotence : déjà enregistré (formulaire OU filet webhook Kkiapay)
           → aucun doublon de suivi/notification/email. Une autre transaction est un
           second débit : 409, et l'équipe est prévenue si elle n'a rien réglé d'autre. */
        const dejaReglee = async (refRecherche: string | null) => {
            if (!parInvitation && await payeeParUneAutre(refRecherche, String(payment_tx_id))) {
                const { usages } = await usagesTransaction(supabase, String(payment_tx_id))
                if (usages.length === 0) await logWebhookFailure(supabase, {
                    provider: String(payment_provider), eventType: 'recherche_ancestrale_deja_payee', reference: String(payment_tx_id), unique: true,
                    payload: { ref, search_ref: refRecherche, encaisse_xof: encaisseXof },
                    error: 'Second paiement reçu pour une recherche ancestrale déjà réglée : à rembourser ou à affecter.',
                })
                return NextResponse.json({
                    success: false, code: 'COMMANDE_NON_PAYABLE',
                    error: 'Cette recherche est déjà réglée. Notre équipe est prévenue de ce second paiement et vous recontacte.',
                }, { status: 409 })
            }
            return NextResponse.json({
                success: true,
                search_ref: refRecherche || null,
                message: 'Recherche ancestrale déjà enregistrée pour ce dossier.',
            })
        }
        if (app.recherche_ancestrale_paid) return dejaReglee(app.recherche_ancestrale_ref)

        /* Une transaction ne paie qu'une recherche : sans ce contrôle, le même
           reçu marquait « payée » la recherche de n'importe quel autre dossier. */
        if (!parInvitation && payment_tx_id) {
            const { usages, erreur } = await usagesTransaction(supabase, String(payment_tx_id))
            if (erreur) return NextResponse.json({ error: 'Vérification indisponible' }, { status: 503 })
            const emailApp = String(app.email || '').trim().toLowerCase()
            /* Seul l'usage NÉ de ce paiement est admis (même règle que
               /api/mobile/dossiers, B3 du 21/12) : le dossier « Recherche
               Ancestrale » ouvert avec cette transaction, et sa facture (clé
               `nationality:RG-ANC-…` de cette route, ou `paiement:<tx>` de
               /api/mobile/dossiers). Le paiement des frais du dossier
               nationalité, un récap, une autre facture du même e-mail ne
               paient pas la recherche. */
            const tx = String(payment_tx_id)
            const neDeCePaiement = (u: UsageTransaction) =>
                (u.table === 'dossier_tracking' && String(u.serviceType || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim() === 'recherche ancestrale')
                || (u.table === 'documents_financiers'
                    && (factureDeCePaiement(u, tx) || String(u.sourceRef || '').startsWith('nationality:RG-ANC-')))
            const autrui = usages.some(u => !(neDeCePaiement(u) && appartientAuClient(u, null, emailApp)))
            if (autrui) {
                console.warn(`[recherche-ancestrale] transaction déjà utilisée (${ref})`)
                return NextResponse.json({ error: 'Transaction déjà utilisée', code: 'TRANSACTION_DEJA_UTILISEE' }, { status: 409 })
            }
        }

        /* Payé, rien à comparer : aucune ouverture. Après l'idempotence et les
           usages : une recherche déjà ouverte le reste, une transaction qui a
           réglé autre chose n'alerte personne. */
        if (!parInvitation && !tarif) {
            const r = await tarifIndisponible(supabase, {
                provider: String(payment_provider), transactionId: String(payment_tx_id),
                service: 'recherche-ancestrale', encaisseXof, details: { ref },
            })
            return NextResponse.json(r.corps, { status: r.status })
        }
        const tarifLisible = tarif ? `${tarif.ht} ${tarif.devise} (${tarif.xof} XOF)` : 'non saisi'

        /* Mettre à jour le dossier nationalité, seulement s'il n'est pas déjà payé : page et
           webhook arrivent ensemble, un seul des deux ouvre le suivi et inscrit la recette. */
        const { data: maj, error: errMaj } = await supabase
            .from('nationality_applications')
            .update({
                recherche_ancestrale_paid: true,
                recherche_ancestrale_ref: searchRef,
                needs_recherche_ancestrale: false, // plus besoin de relances ancestrales
            })
            .eq('application_ref', ref)
            .not('recherche_ancestrale_paid', 'is', true)
            .select('id')
        if (errMaj) return NextResponse.json({ error: 'Enregistrement indisponible' }, { status: 503 })
        if (!maj?.length) {
            const { data: relu } = await supabase
                .from('nationality_applications').select('recherche_ancestrale_ref').eq('application_ref', ref).maybeSingle()
            return dejaReglee(relu?.recherche_ancestrale_ref ?? null)
        }

        // Créer un suivi dossier pour la recherche ancestrale
        const { error: errSuivi } = await supabase.from('dossier_tracking').insert({
            num_dossier: searchRef,
            client_nom: app.nom,
            client_prenom: app.prenom,
            client_email: app.email.toLowerCase(),
            service_type: 'Recherche Ancestrale',
            service: 'recherche-ancestrale',
            statut: 'reception',
            etapes: [
                { id: 1, label: 'Paiement reçu', status: 'completed', date: new Date().toISOString().split('T')[0], note: `Lié au dossier nationalité ${ref}` },
                { id: 2, label: 'Consultation des archives', status: 'pending', date: null, note: '' },
                { id: 3, label: 'Recherche dans les bases de données', status: 'pending', date: null, note: '' },
                { id: 4, label: 'Contact associations spécialisées', status: 'pending', date: null, note: '' },
                { id: 5, label: 'Compilation des résultats', status: 'pending', date: null, note: '' },
                { id: 6, label: 'Transmission au dossier nationalité', status: 'pending', date: null, note: '' },
            ],
            progression: Math.round((1 / 6) * 100),
            // La transaction sur le dossier : /api/mobile/dossiers, appelé juste
            // après par l'application avec la même référence, reconnaît ce
            // dossier au lieu d'en ouvrir un second.
            transaction_id: !parInvitation && payment_tx_id ? String(payment_tx_id) : null,
            payment_method: !parInvitation && payment_provider ? String(payment_provider) : null,
            notes_internes: `Recherche Ancestrale déclenchée depuis le dossier nationalité ${ref}.\nMontant (tarif) : ${tarifLisible}\nPaiement: ${parInvitation ? `offert par code d invitation ${body.invitation_code}` : `${payment_provider} : TX: ${payment_tx_id}`}`,
        })

        // 23505 : l'application a déjà ouvert ce dossier avec la même transaction.
        if (errSuivi && errSuivi.code !== '23505') await logWebhookFailure(supabase, {
            provider: String(payment_provider || 'invitation'), eventType: 'recherche_ancestrale_suivi_absent', reference: String(payment_tx_id || searchRef),
            payload: { ref, search_ref: searchRef, encaisse_xof: encaisseXof, erreur: errSuivi.message },
            error: 'Recherche ancestrale réglée, suivi non créé : ouvrir le dossier à la main.',
        })

        // Alerte email équipe + statut « Payé » au Classement (fire-and-forget)
        void notifyStaffNationalityPayment({
            nom: app.nom || '',
            prenom: app.prenom || '',
            email: app.email,
            telephone: app.telephone || null,
            refDossier: searchRef,
            amount: tarif?.ht ?? 0,
            currency: tarif?.devise ?? 'EUR',
            paymentMethod: String(payment_provider || 'en ligne'),
            paymentRef: payment_tx_id ? String(payment_tx_id) : null,
            service: 'Recherche Ancestrale',
        })
        /* Traçabilité comptable + FACTURE (PDF) envoyée au client.
           Écartée quand la prestation est offerte par code : rien n'a été
           encaissé, et facturer le forfait inscrirait une recette imaginaire. */
        if (!parInvitation && tarif) {
            void recordNationalityIncome(supabase, {
                ref: searchRef,
                nom: app.nom, prenom: app.prenom, email: app.email,
                phone: app.telephone || null,
                amount: tarif.ht,
                currency: tarif.devise,
                paymentMethod: String(payment_provider || 'en ligne'),
                txId: payment_tx_id ? String(payment_tx_id) : null,
                label: 'Recherche Ancestrale & Généalogique',
            })
        }
        void markClientConverted({
            email: app.email,
            full_name: `${app.prenom || ''} ${app.nom || ''}`.trim() || null,
            phone: app.telephone || null,
            serviceLabel: 'recherche-ancestrale',
            source: 'recherche-ancestrale',
        })

        // Créer un message admin
        await supabase.from('messages').insert([{
            nom: `${app.prenom} ${app.nom}`,
            email: app.email,
            sujet: `Recherche Ancestrale commandée : Dossier ${ref}`,
            message: `${app.prenom} ${app.nom} a commandé le service Recherche Ancestrale.\n\nDossier nationalité : ${ref}\nRéférence recherche : ${searchRef}\nMontant (tarif) : ${tarifLisible}\nProvider : ${payment_provider} : TX: ${payment_tx_id}\n\nDocuments ancestraux à retrouver :\n${(app.missing_docs || []).filter((d: { ancestral: boolean; label: string }) => d.ancestral).map((d: { label: string }) => `• ${d.label}`).join('\n')}`,
            type: 'recherche-ancestrale',
            lu: false,
        }])

        // Envoyer email de confirmation au client
        const { data: smtpData } = await supabase
            .from('settings')
            .select('key, value')
            .in('key', ['smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'smtp_from_email', 'smtp_from_name', 'hero_title'])

        const smtp: Record<string, string> = {}
        for (const s of smtpData || []) smtp[s.key] = s.value

        if (smtp.smtp_host && smtp.smtp_user && smtp.smtp_pass) {
            const siteName = smtp.hero_title || 'Retour Gagnant Bénin'
            const transporter = nodemailer.createTransport({
                host: smtp.smtp_host,
                port: Number(smtp.smtp_port) || 465,
                secure: Number(smtp.smtp_port) === 465,
                auth: { user: smtp.smtp_user, pass: smtp.smtp_pass },
            })
            await transporter.sendMail({
                from: `"${smtp.smtp_from_name || siteName}" <${smtp.smtp_from_email || smtp.smtp_user}>`,
                to: app.email,
                subject: `Recherche Ancestrale confirmée : Référence ${searchRef}`,
                html: `
                <div style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;max-width:650px;margin:0 auto;background:#fff;border:1px solid #d4d4d4;">
                    <div style="background:linear-gradient(135deg,#006b40,#008751);padding:26px 40px;text-align:center;">
                        <h1 style="color:#fff;font-size:20px;font-weight:700;margin:0;">${siteName}</h1>
                        <p style="color:#FCD116;font-size:11px;text-transform:uppercase;letter-spacing:3px;margin:5px 0 0;">Service Recherche Ancestrale</p>
                    </div>
                    <div style="background:#f0fdf6;padding:14px 40px;border-bottom:1px solid #e5e7eb;text-align:center;">
                        <p style="margin:0;font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:1px;">Référence Recherche</p>
                        <p style="margin:4px 0 0;font-size:20px;font-weight:800;color:#008751;font-family:monospace;letter-spacing:3px;">${searchRef}</p>
                    </div>
                    <div style="padding:32px 40px;color:#1a1a1a;font-size:14px;line-height:1.85;">
                        <p>Cher(e) ${app.prenom} ${app.nom},</p>
                        <p>Nous confirmons la bonne réception de votre paiement pour le service <strong>Recherche Ancestrale</strong>, rattaché à votre dossier de nationalité béninoise <strong>${ref}</strong>.</p>
                        <p>Notre équipe va immédiatement mobiliser ses ressources : archives officielles, bases de données spécialisées et associations partenaires : pour retrouver les actes de vos ancêtres.</p>
                        <p>Vous recevrez les résultats de nos recherches dès qu'ils seront disponibles. Ces documents seront directement intégrés à votre dossier de nationalité.</p>
                        <div style="margin:20px 0;padding:14px 20px;background:#f9fafb;border-radius:10px;border:1px solid #e5e7eb;">
                            <p style="margin:0;font-size:12px;color:#6b7280;">Référence dossier nationalité : <strong style="color:#1a1a1a;">${ref}</strong></p>
                            <p style="margin:6px 0 0;font-size:12px;color:#6b7280;">Référence recherche ancestrale : <strong style="color:#008751;">${searchRef}</strong></p>
                        </div>
                        <p>Suivez l'avancement de votre recherche depuis votre espace de suivi.</p>
                        <div style="text-align:center;margin:24px 0;">
                            <a href="${SITE_URL}/suivi-dossier" style="display:inline-block;background:#008751;color:#fff;text-decoration:none;padding:12px 28px;border-radius:10px;font-weight:700;font-size:13px;">Suivre ma Recherche Ancestrale</a>
                        </div>
                        <p>Très respectueusement,<br>L'équipe Retour Gagnant Bénin</p>
                    </div>
                    <div style="padding:14px 40px;background:#0d1117;text-align:center;">
                        <p style="margin:0;color:#6b7280;font-size:11px;">&copy; ${new Date().getFullYear()} ${siteName}</p>
                    </div>
                </div>`,
            })
        }

        return NextResponse.json({ success: true, search_ref: searchRef })
    } catch (error) {
        console.error('[RECHERCHE-ANCESTRALE] Erreur:', error)
        return NextResponse.json({ error: 'Erreur interne' }, { status: 500 })
    }
}
