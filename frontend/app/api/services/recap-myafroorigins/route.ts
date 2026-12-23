// ══════════════════════════════════════════════════════════════
//  Service « Récap de dossier MyAfroOrigins » — dépôt d'une demande.
//
//  Jusqu'ici, reprendre un dossier bloqué chez MyAfroOrigins supposait qu'un
//  agent envoie un lien au client. Le client ne pouvait pas venir de lui-même.
//  Cette route ouvre la porte dans l'autre sens : il décrit sa situation, et
//  une fiche d'analyse est produite puis remise à l'équipe.
//
//  Agence agréée (novembre 2026) : le récap est GRATUIT. Une demande sans
//  référence de paiement est enregistrée « gratuit », montant 0, sans
//  facture. Deux cas portent encore un règlement et restent vérifiés :
//  le lien de reprise émis « déjà payé » (la facture en fait foi) et
//  l'ancienne version de l'application, qui encaissait avant d'envoyer —
//  la transaction est alors PROUVÉE avant la moindre écriture (leçon du
//  2026-08-19 : vérifier qu'elle couvre le tarif lu en base).
//
//  Données personnelles (Code du numérique béninois, loi n° 2017-20) :
//  consentement explicite exigé et horodaté, collecte minimale, échéance de
//  conservation posée dès l'enregistrement.
// ══════════════════════════════════════════════════════════════
import { randomBytes } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { guardPublic, PUBLIC_FORM_LIMIT, flowKey } from '@/lib/api-guard'
import { toXOFStrict } from '@/lib/server-rates'
import { ttcFromHt } from '@/lib/tax'
import { genererRecap } from '@/lib/recap-analyse'
import { sendEmail, EMAIL_WRAPPER, emailInfoCard } from '@/lib/email'
import { ouvrirDossier } from '@/lib/dossier-service'
import { facturerPaiementService } from '@/lib/service-invoice'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'
import { decodeMyafroToken } from '@/lib/nationality-token'
import { usagesTransaction, appartientAuClient, factureDeCePaiement } from '@/lib/mobile-paiement'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

/** Version du texte d'information soumis au client : elle est consignée avec
 *  le consentement, faute de quoi on ne saurait pas à QUOI il a consenti. */
const VERSION_CONSENTEMENT = '2026-12-21' // conservation 3 → 5 ans

/** Conservation : 5 ans après le dépôt, comme les mentions légales (décision
 *  de Kevin du 21/12/2026 ; la fiche et le formulaire l'annoncent). */
const CONSERVATION_ANNEES = 5

const LIMITES = { court: 120, moyen: 200, long: 4000 }

/** Tarif officiel du récap, en XOF TTC. `null` si introuvable. */
async function tarifRecapXof(): Promise<{ xof: number | null; montant: number; devise: string }> {
    const { data } = await supabase
        .from('page_sections').select('content')
        .eq('page', 'recap-myafroorigins').eq('section_key', 'form_settings').maybeSingle()

    const c = (data?.content || {}) as Record<string, unknown>
    const montant = Number(c.amount) > 0 ? Number(c.amount) : 50
    const devise = String(c.currency || 'EUR').toUpperCase()
    const brut = await toXOFStrict(montant, devise)
    return { xof: brut === null ? null : ttcFromHt(brut, 'XOF'), montant, devise }
}

/**
 * Facture qui prouve le règlement préalable d'une reprise sur invitation.
 *
 * Le lien signé porte l'identifiant de la facture choisie par l'équipe ; on
 * ne le croit pas sur parole pour autant. Au moment du dépôt, la facture doit
 * toujours exister, être une facture payée, et ne justifier AUCUN autre
 * dossier — sans quoi un même encaissement compterait deux fois.
 *
 * Renvoie la facture, ou le motif du refus (avec la référence existante
 * quand le même client renvoie simplement sa demande).
 */
async function factureDeReprise(
    invoiceId: string | null,
    email: string,
): Promise<{ id: string; numero: string } | { refus: string; reference?: string }> {
    if (!invoiceId) return { refus: 'Ce lien ne mentionne aucune facture. Demandez un nouveau lien à votre conseiller.' }

    const { data: f } = await supabase
        .from('documents_financiers')
        .select('id, numero, type, status, source_ref')
        .eq('id', invoiceId)
        .maybeSingle()
    if (!f || f.type !== 'facture' || f.status !== 'paye') {
        return { refus: 'Le règlement associé à ce lien est introuvable. Contactez votre conseiller.' }
    }
    if (f.source_ref) {
        return { refus: 'Le règlement associé à ce lien justifie déjà un autre dossier. Contactez votre conseiller.' }
    }

    const { data: deja } = await supabase
        .from('myafro_recap_requests').select('reference, email').eq('facture_id', f.id).limit(1)
    if (deja && deja.length) {
        // Même client qui renvoie : c'est un rejeu, pas une fraude.
        if (String(deja[0].email || '').toLowerCase() === email) return { refus: '', reference: deja[0].reference }
        return { refus: 'Ce lien a déjà servi. Demandez un nouveau lien à votre conseiller.' }
    }
    return { id: f.id, numero: f.numero }
}

/** Confronte la transaction à la passerelle PUIS au tarif. `null` = conforme. */
async function refusPaiement(provider: string, txId: string, attenduXof: number | null): Promise<string | null> {
    if (!txId) return 'Référence de transaction manquante.'

    // Fail-closed : montant absent chez la passerelle ou tarif introuvable = refus,
    // jamais un contrôle sauté.
    if (attenduXof === null) return 'Vérification du tarif indisponible.'
    const sousPaye = (paye: number) => !(isFinite(paye) && paye > 0) || paye < attenduXof * 0.98

    if (provider === 'kkiapay') {
        const { data: rows } = await supabase.from('settings').select('key, value')
            .in('key', ['kkiapay_private_key', 'kkiapay_secret_key', 'kkiapay_sandbox'])
        const sm: Record<string, string> = {}
        for (const r of rows || []) sm[r.key] = r.value
        // Fail-closed : sans clé, aucune preuve possible.
        if (!sm.kkiapay_private_key || !sm.kkiapay_secret_key) return 'Vérification indisponible.'

        const base = sm.kkiapay_sandbox === 'true' ? 'https://api-sandbox.kkiapay.me' : 'https://api.kkiapay.me'
        try {
            const res = await fetch(`${base}/api/v1/transactions/status`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-private-key': sm.kkiapay_private_key,
                    'x-secret-key': sm.kkiapay_secret_key,
                },
                body: JSON.stringify({ transactionId: txId }),
            })
            const d = await res.json().catch(() => ({}))
            if (d?.status !== 'SUCCESS') return `Paiement non confirmé (${d?.status || 'inconnu'}).`
            if (sousPaye(Number(d?.amount))) {
                return `Montant insuffisant : ${d?.amount ?? '?'} XOF reçus pour ${attenduXof} XOF attendus.`
            }
            return null
        } catch { return 'Passerelle injoignable.' }
    }

    if (provider === 'fedapay') {
        const { data: rows } = await supabase.from('settings').select('key, value')
            .in('key', ['fedapay_secret_key', 'fedapay_sandbox'])
        const sm: Record<string, string> = {}
        for (const r of rows || []) sm[r.key] = r.value
        if (!sm.fedapay_secret_key) return 'Vérification indisponible.'

        const base = sm.fedapay_sandbox === 'true' ? 'https://sandbox-api.fedapay.com' : 'https://api.fedapay.com'
        try {
            const res = await fetch(`${base}/v1/transactions/${encodeURIComponent(txId)}`, {
                headers: { Authorization: `Bearer ${sm.fedapay_secret_key}` },
            })
            const d = await res.json().catch(() => ({}))
            const tx = d?.['v1/transaction'] || d?.transaction || d
            if (String(tx?.status).toLowerCase() !== 'approved') {
                return `Paiement non confirmé (${tx?.status || 'inconnu'}).`
            }
            if (sousPaye(Number(tx?.amount))) {
                return `Montant insuffisant : ${tx?.amount ?? '?'} XOF reçus pour ${attenduXof} XOF attendus.`
            }
            return null
        } catch { return 'Passerelle injoignable.' }
    }

    return 'Ce moyen de paiement doit être confirmé par nos équipes.'
}

export async function POST(request: NextRequest) {
    const trop = guardPublic(request, 'services/recap-myafroorigins', PUBLIC_FORM_LIMIT, flowKey(request))
    if (trop) return trop

    // Application : demande rattachée au compte du jeton ; jeton refusé → 401.
    const preuve = await preuveFacultative(request)
    if (preuve === 'invalide') return refusMobile(request)
    if (preuve && !preuve.email) return refusCompteSansEmail()

    const body = await request.json().catch(() => ({}))

    const txt = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
    const nom = txt(body.nom, LIMITES.court)
    const prenom = txt(body.prenom, LIMITES.court)
    const email = preuve ? preuve.email : txt(body.email, LIMITES.moyen).toLowerCase()
    const telephone = txt(body.telephone, 40)
    const situation = txt(body.situation, LIMITES.long)

    if (!nom || !prenom || !email || !telephone || !situation) {
        return NextResponse.json({ error: 'Nom, prénom, email, téléphone et description sont requis.' }, { status: 400 })
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return NextResponse.json({ error: 'Adresse email invalide.' }, { status: 400 })
    }
    if (situation.length < 40) {
        return NextResponse.json(
            { error: 'Décrivez votre situation en quelques phrases : c’est la matière de l’analyse.' },
            { status: 400 },
        )
    }

    // ── Consentement : condition d'existence de la donnée ──────────
    if (body.consentement !== true) {
        return NextResponse.json(
            { error: 'Votre consentement au traitement de vos données est nécessaire pour poursuivre.' },
            { status: 400 },
        )
    }

    // ── Reprise sur invitation : lien signé depuis l'onglet MyAfroOrigins ──
    //  Le jeton est vérifié (signature + expiration) côté serveur. S'il
    //  annonce un règlement déjà fait, c'est la FACTURE qui en fait foi, pas
    //  la case cochée par l'équipe.
    const jetonBrut = body.reprise_token ? String(body.reprise_token) : ''
    const reprise = jetonBrut ? decodeMyafroToken(jetonBrut) : null
    if (jetonBrut && !reprise) {
        return NextResponse.json(
            { error: 'Ce lien de reprise a expiré ou n’est pas valide. Demandez-en un nouveau à votre conseiller.' },
            { status: 400 },
        )
    }

    /* L'application à jour envoie `payment_method` / `payment_status`
       « gratuit », `amount` 0 et aucune référence : rien à vérifier. */
    const paymentRef = txt(body.payment_ref, LIMITES.moyen)
    const annonceGratuit = body.payment_method === 'gratuit' || body.payment_status === 'gratuit'
    const gratuit = !reprise?.paid && (!paymentRef || annonceGratuit)
    const tarif = gratuit ? { xof: 0, montant: 0, devise: 'EUR' } : await tarifRecapXof()
    let facturePrepayee: { id: string; numero: string } | null = null

    if (gratuit) {
        /* Sans référence de paiement, plus rien ne distingue un renvoi
           (réponse perdue, double clic, file hors ligne de l'app) d'une
           nouvelle demande : un récap gratuit du même email reçu dans les
           15 dernières minutes est le même. `paiement_moyen` sert de repère
           parce qu'il vaut « gratuit » avant comme après la migration. */
        const { data: recent } = await supabase
            .from('myafro_recap_requests').select('reference')
            .eq('email', email).eq('paiement_moyen', 'gratuit')
            .gte('created_at', new Date(Date.now() - 15 * 60_000).toISOString())
            .order('created_at', { ascending: false })
            .limit(1).maybeSingle()
        if (recent?.reference) {
            return NextResponse.json({ success: true, reference: recent.reference, deja_enregistre: true })
        }
    } else if (reprise?.paid) {
        const verdict = await factureDeReprise(reprise.invoice_id, email)
        if ('refus' in verdict) {
            if (verdict.reference) {
                return NextResponse.json({ success: true, reference: verdict.reference, deja_enregistre: true })
            }
            return NextResponse.json({ error: verdict.refus }, { status: 409 })
        }
        facturePrepayee = verdict
    } else {
        // ── Preuve de paiement AVANT toute écriture ────────────────
        const refus = await refusPaiement(
            String(body.payment_provider || ''),
            String(body.payment_ref || ''),
            tarif.xof,
        )
        if (refus) {
            console.warn(`[recap-myafro] REFUS (${email}) : ${refus}`)
            return NextResponse.json({ error: refus }, { status: 402 })
        }

        // Idempotence : le navigateur peut rejouer l'envoi (réseau, double clic).
        const { data: deja } = await supabase
            .from('myafro_recap_requests').select('reference')
            .eq('paiement_ref', String(body.payment_ref)).maybeSingle()
        if (deja?.reference) {
            return NextResponse.json({ success: true, reference: deja.reference, deja_enregistre: true })
        }

        /* Transaction déjà consommée par un AUTRE parcours (commande, billet,
           dossier, nationalité) : sans ce contrôle, un reçu d'un montant au
           moins égal payait aussi le récap. Sa propre facture (même email,
           rejeu après échec d'insertion) ne compte pas. */
        const { usages, erreur } = await usagesTransaction(supabase, String(body.payment_ref))
        if (erreur) return NextResponse.json({ error: 'Vérification indisponible.' }, { status: 503 })
        // Facture admise : seulement celle née de CE paiement (clé `paiement:<tx>`), pas une facture qu'il a réglée.
        if (usages.some(u => !(factureDeCePaiement(u, String(body.payment_ref)) && appartientAuClient(u, null, email)))) {
            console.warn(`[recap-myafro] transaction déjà utilisée (${email})`)
            return NextResponse.json({ error: 'Transaction déjà utilisée.' }, { status: 409 })
        }
    }

    const maintenant = new Date()
    const purge = new Date(maintenant)
    purge.setFullYear(purge.getFullYear() + CONSERVATION_ANNEES)

    /* Suffixe aléatoire cryptographique (8 caractères hexadécimaux, 2^32
       valeurs) : avec 4 chiffres, référence + e-mail se devinaient et
       ouvraient les pièces du récap. Même préfixe : les anciennes références
       (RG-RECAP-AAAA-NNNN) restent valides. */
    const reference = `RG-RECAP-${maintenant.getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`

    const donnees = {
        reference,
        nom, prenom, email, telephone,
        pays_residence: txt(body.pays_residence, LIMITES.court) || null,
        myafro_reference: txt(body.myafro_reference, LIMITES.court) || null,
        depuis_quand: txt(body.depuis_quand, LIMITES.court) || null,
        situation,
        attentes: txt(body.attentes, LIMITES.long) || null,
        montant: tarif.montant,
        devise: tarif.devise,
        paiement_statut: gratuit ? 'gratuit' : 'paye',
        ...(gratuit
            ? { paiement_ref: null, paiement_moyen: 'gratuit' }
            : facturePrepayee
            ? {
                // Réglé avant l'invitation : la facture émise en est la preuve.
                paiement_ref: `facture:${facturePrepayee.numero}`,
                paiement_moyen: 'facture',
                facture_id: facturePrepayee.id,
                paiement_confirme_le: maintenant.toISOString(),
            }
            : {
                paiement_ref: txt(body.payment_ref, LIMITES.moyen),
                paiement_moyen: txt(body.payment_provider, 40),
            }),
        statut: 'nouveau',
        consentement: true,
        consentement_le: maintenant.toISOString(),
        consentement_version: VERSION_CONSENTEMENT,
        purge_apres: purge.toISOString().slice(0, 10),
    }

    let { data: cree, error } = await supabase
        .from('myafro_recap_requests').insert(donnees).select('id, reference').single()

    /* Filet : tant que la migration 20261118_recap_myafro_gratuit.sql n'est
       pas jouée, la contrainte CHECK refuse « gratuit ». La demande est alors
       écrite « paye » mais reste reconnaissable (paiement_moyen « gratuit »,
       montant 0) : aucun dépôt n'est perdu. */
    if (error && gratuit && (error.code === '23514' || error.message?.includes('paiement_statut'))) {
        ({ data: cree, error } = await supabase
            .from('myafro_recap_requests').insert({ ...donnees, paiement_statut: 'paye' })
            .select('id, reference').single())
    }

    if (error || !cree) {
        if (gratuit) {
            console.error('[recap-myafro] INSERT ÉCHOUÉ (gratuit)', { reference, email, erreur: error?.message })
            return NextResponse.json(
                { error: 'L’enregistrement de votre demande a échoué. Réessayez dans un instant ou écrivez-nous.' },
                { status: 500 },
            )
        }
        // L'argent est encaissé : la trace doit survivre à l'échec d'insertion.
        console.error('[recap-myafro] INSERT ÉCHOUÉ — paiement encaissé', {
            reference, email, tx: donnees.paiement_ref, erreur: error?.message,
        })
        return NextResponse.json(
            {
                error: 'Votre règlement est bien reçu mais l’enregistrement a échoué. '
                    + 'Conservez cette référence de transaction et contactez-nous, nous reprenons la main.',
                reference_transaction: donnees.paiement_ref,
            },
            { status: 500 },
        )
    }

    /* Deux dépôts simultanés avec le même lien prépayé passeraient tous deux
       le contrôle ci-dessus. Le second à s'écrire s'efface au profit du
       premier : une facture, un récap. */
    if (facturePrepayee) {
        const { data: jumeaux } = await supabase
            .from('myafro_recap_requests').select('id, reference, created_at')
            .eq('facture_id', facturePrepayee.id).order('created_at', { ascending: true })
        if (jumeaux && jumeaux.length > 1 && jumeaux[0].id !== cree.id) {
            await supabase.from('myafro_recap_requests').delete().eq('id', cree.id)
            return NextResponse.json({ success: true, reference: jumeaux[0].reference, deja_enregistre: true })
        }
    }

    // ── Le récap devient un DOSSIER, comme les autres services ─────
    //  Sans cela, la prestation existait en comptabilité mais dans aucun
    //  suivi : ni l'onglet Dossiers, ni l'application ne la voyaient passer.
    const dossierId = await ouvrirDossier({
        service_type: 'Récap MyAfroOrigins',
        nom, prenom, email, telephone,
        notes: [
            `Réf. récap : ${reference}`,
            donnees.myafro_reference ? `Réf. MyAfroOrigins : ${donnees.myafro_reference}` : '',
            donnees.depuis_quand ? `Sans nouvelle depuis : ${donnees.depuis_quand}` : '',
            '',
            situation.slice(0, 1500),
        ].filter(Boolean).join('\n'),
        source: String(body.source) === 'mobile' ? 'mobile' : 'web',
        transaction_id: donnees.paiement_ref,
        payment_method: donnees.paiement_moyen,
        client_id: preuve?.id ?? null,
    })

    if (dossierId) {
        await supabase.from('myafro_recap_requests')
            .update({ dossier_id: dossierId }).eq('id', cree.id)
            .then(() => undefined, () => undefined)
    }

    /* ── FACTURE ────────────────────────────────────────────────────
       La prestation était encaissée sans qu'aucune facture ne soit établie :
       ni pour le client, ni pour la comptabilité. Le montant facturé est le
       tarif VÉRIFIÉ à l'instant (`tarif.xof`), celui que la passerelle a
       confirmé couvrir — jamais un montant venu du navigateur.
       Le compte client, quand la demande vient de l'application, permet
       d'apposer le paraphe enregistré sur le « Bon pour accord ». */
    const compteClient = preuve?.id ?? null
    // Reprise prépayée : la facture existe déjà — en émettre une seconde
    // doublerait la recette. Récap gratuit : rien à facturer.
    if (!facturePrepayee && !gratuit) void facturerPaiementService({
        transactionId: String(donnees.paiement_ref),
        montantXof: Number(tarif.xof) || 0,
        libelle: 'Récap de dossier MyAfroOrigins',
        clientId: compteClient,
        clientNom: nom, clientPrenom: prenom, clientEmail: email, clientPhone: telephone,
        provider: String(body.payment_provider || 'kkiapay'),
        source: String(body.source) === 'mobile' ? 'Application mobile' : 'Site web',
        reference,
    })

    // ── Fiche d'analyse (non bloquante) ────────────────────────────
    const recap = await genererRecap({
        nom, prenom, situation,
        pays_residence: donnees.pays_residence || '',
        myafro_reference: donnees.myafro_reference || '',
        depuis_quand: donnees.depuis_quand || '',
        attentes: donnees.attentes || '',
    })
    if (recap) {
        await supabase.from('myafro_recap_requests')
            .update({ recap_ia: recap, recap_genere_le: new Date().toISOString(), statut: 'en_analyse' })
            .eq('id', cree.id)
            .then(() => undefined, () => undefined)
    }

    // ── Courriers (non bloquants) ──────────────────────────────────
    const { data: contactRow } = await supabase
        .from('settings').select('value').eq('key', 'contact_email').maybeSingle()
    const staff = String(contactRow?.value || '').trim()

    const corpsClient = await EMAIL_WRAPPER(
        `<p style="margin:0 0 16px">Bonjour ${prenom},</p>
         <p style="margin:0 0 16px">Votre demande de <strong>récap de dossier MyAfroOrigins</strong> est enregistrée${gratuit ? '' : `
         et votre règlement est confirmé`}. Un analyste reprend votre situation.</p>
         ${emailInfoCard([
            ['Référence', reference],
            gratuit
                ? ['Frais', 'Gratuit — Retour Gagnant Bénin, agence agréée']
                : ['Montant réglé', `${tarif.montant} ${tarif.devise}`],
            ['Délai de réponse', '48 heures ouvrées'],
        ])}
         <p style="margin:16px 0 0;font-size:13px;color:#666">
         Vos données ne servent qu’à traiter cette demande. Vous pouvez à tout moment demander à
         les consulter, les corriger ou les faire effacer en répondant à cet email.</p>`,
        'fr',
        { preheader: `Récap de dossier — ${reference}`, heroTitle: 'Demande enregistrée' },
    )
    sendEmail({
        to: email,
        subject: `Récap de dossier MyAfroOrigins — ${reference}`,
        html: corpsClient,
        context: 'recap-myafroorigins',
        relatedId: cree.id,
    }).catch(() => undefined)

    if (staff) {
        const corpsStaff = await EMAIL_WRAPPER(
            `<p style="margin:0 0 16px"><strong>Nouveau récap de dossier MyAfroOrigins${gratuit ? '' : ' réglé'}.</strong></p>
             ${emailInfoCard([
                ['Référence', reference],
                ['Client', `${prenom} ${nom}`],
                ['Email', email],
                ['Téléphone', telephone],
                ['Depuis', donnees.depuis_quand || 'non précisé'],
                ['Réf. MyAfroOrigins', donnees.myafro_reference || 'non communiquée'],
                ['Montant', gratuit
                    ? 'Gratuit'
                    : facturePrepayee
                    ? `réglé avant l’invitation — facture ${facturePrepayee.numero}`
                    : `${tarif.montant} ${tarif.devise}`],
                ['Origine', reprise ? 'Lien de reprise envoyé par l’équipe' : preuve ? 'Application mobile' : 'Page publique du service'],
                ['Dossier de suivi', dossierId ? 'Ouvert' : 'NON OUVERT : à créer dans l’onglet Dossiers'],
            ])}
             <p style="margin:16px 0 8px"><strong>Situation décrite :</strong></p>
             <p style="margin:0;white-space:pre-wrap">${situation.replace(/</g, '&lt;')}</p>`,
            'fr',
            { preheader: `${prenom} ${nom} — ${reference}`, heroTitle: 'Récap MyAfroOrigins' },
        )
        sendEmail({
            to: staff,
            subject: `[RÉCAP MYAFRO] ${prenom} ${nom} — ${reference}`,
            html: corpsStaff,
            replyTo: email,
            context: 'recap-myafroorigins-staff',
            relatedId: cree.id,
        }).catch(() => undefined)
    }

    return NextResponse.json({ success: true, reference, recap_disponible: !!recap })
}
