import { NextRequest, NextResponse, after } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'
import Groq from 'groq-sdk'
import { getGroqApiKey, customGroqFetch, GROQ_MODEL } from '@/lib/groq'
import { scanRequestBody } from '@/lib/waf'
import { verifierCodeInvitation, consommerCodeInvitation } from '@/lib/nationality-invitation'
import { verifyMyafroToken, decodeMyafroToken } from '@/lib/nationality-token'
import { analyserPiecesManquantes } from '@/lib/nationality-analyse'
import { preuveFacultative, refusMobile, refusCompteSansEmail } from '@/lib/mobile-auth'
import { guardPublic, flowKey } from '@/lib/api-guard'
import type { RateLimitConfig } from '@/lib/rate-limit'
import { escapeHtml, assainirHtmlGenere } from '@/lib/security'

/** Dépôt d'une demande : 5 par flux et par 10 min (×5 par IP, voir guardPublic). */
const LIMITE_DEMANDE: RateLimitConfig = {
    limit: 5,
    window: 10 * 60_000,
    blockDuration: 30 * 60_000,
    blockMultiplier: 3,
    maxBlockDuration: 24 * 60 * 60_000,
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
// On préfère la clé Service Role côté serveur pour contourner les restrictions RLS (sécurité maximale)
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const supabase = createClient(supabaseUrl, supabaseKey)

const apiKey = getGroqApiKey()
const groq = apiKey ? new Groq({ apiKey, fetch: customGroqFetch /* rotation : clé refusée → suivante */ }) : null

const sendConfirmationEmail = async (data: {
    nom: string
    prenom: string
    email: string
    nationalite: string
    refId: string
    baseUrl: string
}) => {
    try {
        let emailContent = ''

        if (groq) {
            try {
                const completion = await groq.chat.completions.create({
                    messages: [
                        {
                            role: 'system',
                            content: `Tu es le rédacteur institutionnel de "Retour Gagnant Bénin", la plateforme officielle de reconnaissance de la nationalité béninoise pour les afro-descendants. Ton rôle est de rédiger un email de confirmation de réception de dossier extrêmement formel, prestigieux, élégant et chaleureux. 
RÈGLES ABSOLUES :
1. AUCUN EMOJI. C'est strictement interdit.
2. Ton retour doit être au format HTML, uniquement la partie "corps du texte" (utilise des balises <p>, <strong>, <ul>... mais pas de <html> ni de <body>).
3. Adapte le discours à la personne (Nom, Nationalité d'origine).
4. Précise que le dossier est en cours de traitement par le service juridique et qu'ils peuvent suivre l'évolution via leur numéro de référence.
5. Sois solennel. C'est une démarche symbolique forte (le retour aux sources, la terre des ancêtres).`
                        },
                        {
                            role: 'user',
                            content: `Voici les informations du demandeur :\n- Nom complet : M/Mme ${data.prenom} ${data.nom}\n- Nationalité d'origine : ${data.nationalite}\n- Numéro de Référence : ${data.refId}\nRédige le corps de l'email de confirmation.`
                        }
                    ],
                    model: GROQ_MODEL,
                    temperature: 0.3,
                })
                emailContent = assainirHtmlGenere(completion.choices[0]?.message?.content || '')
            } catch (err) {
                console.error('[EMAIL] Erreur lors de la génération Groq, repli sur le texte par défaut.', err)
            }
        }

        // Fallback or Wrap inside a prestigious HTML container
        if (!emailContent) {
            emailContent = `
                <p>Cher(e) ${escapeHtml(data.prenom)} ${escapeHtml(data.nom)},</p>
                <p>Nous vous confirmons la bonne réception de votre demande de reconnaissance de la nationalité béninoise.</p>
                <p>Votre dossier porte la référence officielle : <strong>${data.refId}</strong>.</p>
                <p>Notre service juridique a d’ores et déjà entamé l’examen de vos pièces. Nous vous tiendrons informé(e) des prochaines étapes.</p>
                <p>La terre de vos ancêtres vous attend. Soyez le ou la bienvenu(e) au Bénin.</p>
                <p>Très respectueusement,<br>L'équipe Retour Gagnant Bénin</p>
            `
        }

        // 2. Fetch SMTP settings + agency info from DB
        const { data: settingsData } = await supabase
            .from('settings')
            .select('key, value')
            .in('key', [
                'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass',
                'smtp_from_email', 'smtp_from_name', 'hero_title',
                'contact_email', 'contact_phone', 'contact_address'
            ])

        const settings: Record<string, string> = {}
        for (const s of settingsData || []) {
            settings[s.key] = s.value
        }

        const senderName = settings.smtp_from_name || 'Retour Gagnant Bénin'
        const siteName = settings.hero_title || 'Retour Gagnant Bénin'
        const logoUrl = `${data.baseUrl}/logo.jpg`
        const agencyEmail = settings.contact_email || settings.smtp_from_email || 'contact@retourgagnantbenin.bj'
        const agencyPhone = settings.contact_phone || ''
        const agencyAddress = settings.contact_address || 'Haie-Vive Cocotiers, Carré n°1158, Cotonou : République du Bénin'
        const trackingUrl = `${data.baseUrl}/suivi-dossier`

        // Email HTML professionnel avec infos agence complètes
        const htmlBody = `
        <div style="font-family: 'Segoe UI', Helvetica, Arial, sans-serif; max-width: 650px; margin: 0 auto; background-color: #ffffff; border: 1px solid #d4d4d4;">

            <!-- EN-TETE AVEC LOGO ET NOM -->
            <div style="background: linear-gradient(135deg, #006b40, #008751); padding: 28px 40px; text-align: center;">
                <img src="${logoUrl}" alt="${siteName}" width="64" height="64" style="border-radius: 14px; object-fit: cover; border: 3px solid rgba(255,255,255,0.4); margin-bottom: 12px;" />
                <h1 style="color: #ffffff; font-size: 22px; font-weight: 700; margin: 0; letter-spacing: 1px;">${siteName}</h1>
                <p style="color: #FCD116; font-size: 11px; text-transform: uppercase; letter-spacing: 3px; margin: 6px 0 0 0; font-weight: 600;">Service de Reconnaissance de la Nationalite Beninoise</p>
            </div>

            <!-- REFERENCE DOSSIER -->
            <div style="background: #f0fdf6; padding: 16px 40px; border-bottom: 1px solid #e5e7eb; text-align: center;">
                <p style="margin: 0; font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 1px;">Dossier N&deg;</p>
                <p style="margin: 4px 0 0; font-size: 22px; font-weight: 800; color: #008751; font-family: monospace; letter-spacing: 3px;">${data.refId}</p>
            </div>

            <!-- CORPS DU MESSAGE (Groq AI ou Fallback) -->
            <div style="padding: 36px 40px; color: #1a1a1a; font-size: 15px; line-height: 1.85; text-align: justify;">
                ${emailContent}
            </div>

            <!-- BOUTON SUIVI -->
            <div style="padding: 0 40px 32px; text-align: center;">
                <a href="${trackingUrl}" style="display: inline-block; background: #008751; color: #ffffff; text-decoration: none; padding: 14px 36px; border-radius: 10px; font-weight: 700; font-size: 14px; letter-spacing: 0.5px;">
                    Suivre l'avancement de mon dossier
                </a>
                <p style="margin: 10px 0 0; font-size: 11px; color: #9ca3af;">Utilisez votre reference ${data.refId} et votre email pour consulter l'etat de votre demande.</p>
            </div>

            <!-- INFORMATIONS DE L'AGENCE -->
            <div style="background: #f9fafb; padding: 24px 40px; border-top: 1px solid #e5e7eb;">
                <p style="margin: 0 0 8px; font-size: 13px; font-weight: 700; color: #1a1a1a;">Nous contacter</p>
                <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #4b5563;">
                    <tr>
                        <td style="padding: 4px 0; vertical-align: top; width: 80px; font-weight: 600; color: #6b7280;">Email</td>
                        <td style="padding: 4px 0;"><a href="mailto:${agencyEmail}" style="color: #008751; text-decoration: none;">${agencyEmail}</a></td>
                    </tr>
                    ${agencyPhone ? `<tr>
                        <td style="padding: 4px 0; vertical-align: top; font-weight: 600; color: #6b7280;">Tel.</td>
                        <td style="padding: 4px 0;">${agencyPhone}</td>
                    </tr>` : ''}
                    <tr>
                        <td style="padding: 4px 0; vertical-align: top; font-weight: 600; color: #6b7280;">Adresse</td>
                        <td style="padding: 4px 0;">${agencyAddress}</td>
                    </tr>
                </table>
            </div>

            <!-- PIED DE PAGE -->
            <div style="padding: 16px 40px; background: #0d1117; text-align: center;">
                <p style="margin: 0; color: #6b7280; font-size: 11px; line-height: 1.6;">
                    &copy; ${new Date().getFullYear()} ${siteName}. Tous droits reserves.<br>
                    <a href="${data.baseUrl}" style="color: #008751; text-decoration: none;">${data.baseUrl.replace('https://', '')}</a>
                </p>
            </div>
        </div>`

        // Already fetched above, omitting re-fetch

        if (settings.smtp_host && settings.smtp_user && settings.smtp_pass) {
            const transporter = nodemailer.createTransport({
                host: settings.smtp_host,
                port: Number(settings.smtp_port) || 465,
                secure: Number(settings.smtp_port) === 465,
                auth: {
                    user: settings.smtp_user,
                    pass: settings.smtp_pass
                }
            })

            const fromString = `"${senderName}" <${settings.smtp_from_email || settings.smtp_user}>`

            await transporter.sendMail({
                from: fromString,
                to: data.email,
                replyTo: settings.smtp_from_email || settings.smtp_user,
                subject: `Confirmation de reception - Dossier N° ${data.refId}`,
                html: htmlBody,
            })

            return true
        }

        console.log('[EMAIL] Mode simulation (SMTP non configuré) -> Envoi bloqué vers :', data.email)
        return false // On retourne false pour ne pas marquer "envoyé" s'il n'y a pas de vraie config SMTP
    } catch (error) {
        console.error('[EMAIL] Erreur fatale lors de l\'envoi via SMTP/Groq:', error)
        return false
    }
}

export async function POST(request: NextRequest) {
    /* Route anonyme qui écrit en base, appelle Groq et envoie un e-mail : débit
       plafonné. Le middleware exempte /api/nationality* de son propre limiteur
       (IP partagées), chaque route doit donc porter le sien. Par flux quand le
       formulaire en donne un, et toujours par IP (voir guardPublic). */
    const trop = guardPublic(request, 'nationality', LIMITE_DEMANDE, flowKey(request))
    if (trop) return trop
    try {
        // Liens et logo de l'e-mail : adresse du site configurée, jamais l'en-tête Origin de l'appelant.
        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.retourgagnantbenin.bj'
        // ── WAF #2 : analyse structurelle du body (proto pollution / RCE / SSRF / DoS) ──
        const { body: scanned, rejection } = await scanRequestBody(request)
        if (rejection) return rejection
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body = (scanned ?? {}) as any
        /* Application : le dossier se rattache au compte du jeton (son id et
           l'e-mail du compte d'authentification), jamais à l'e-mail saisi.
           Jeton présent mais refusé : 401. Formulaire web sans jeton : inchangé. */
        const preuve = await preuveFacultative(request)
        if (preuve === 'invalide') return refusMobile(request)
        if (preuve && !preuve.email) return refusCompteSansEmail()
        const { nom, prenom } = body
        const email = preuve ? preuve.email : body.email

        if (!nom || !prenom || !email) {
            return NextResponse.json(
                { error: 'Nom, prénom et email sont requis' },
                { status: 400 }
            )
        }

        /* ── CODE D'INVITATION ───────────────────────────────────────
           Le client n'a pas pu payer en ligne — carte étrangère refusée par
           sa banque, cas devenu courant — et l'agence lui a remis un code
           qui tient lieu de règlement.

           La validité est établie ICI, par le serveur, contre la base. Le
           navigateur ne fait que proposer une chaîne de caractères : ce
           qu'il affirme par ailleurs (« paiement effectué », un montant, un
           faux identifiant de transaction) n'entre pas en ligne de compte.

           Le code n'est pas encore CONSOMMÉ à cet instant : il le sera une
           fois le dossier réellement enregistré, plus bas. Consommer trop
           tôt le perdrait pour le client si l'enregistrement échouait. */
        let invitation: { code: string; couvreDossier: boolean; couvreAncestrale: boolean } | null = null
        if (body.invitation_code) {
            const verdict = await verifierCodeInvitation(supabase, body.invitation_code, email)
            if (!verdict.valide || !verdict.code) {
                return NextResponse.json(
                    { error: verdict.motif || 'Code d’invitation refusé.' },
                    { status: 402 },
                )
            }
            if (!verdict.code.couvre_dossier) {
                return NextResponse.json(
                    { error: 'Ce code ne couvre pas les frais de dossier.' },
                    { status: 402 },
                )
            }
            invitation = {
                code: verdict.code.code,
                couvreDossier: true,
                couvreAncestrale: verdict.code.couvre_ancestrale,
            }
        }

        /* La demande est gratuite : une référence de paiement (ancienne version
           de l'app, rejeu d'une file d'envoi) n'ouvre plus rien. Elle n'est ni
           vérifiée ni enregistrée comme règlement, seulement consignée dans les
           notes pour un éventuel remboursement. */
        const refPaiementIgnoree = body.payment_ref ? String(body.payment_ref).slice(0, 120) : null
        if (refPaiementIgnoree) {
            console.warn(`[nationality] payment_ref ${refPaiementIgnoree} reçu (${String(body.payment_method || '?')}) : ignoré, demande gratuite`)
        }

        const ref = `RG-NAT-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`

        // ══════════════════════════════════════════════════════════════
        // WHITELIST: Only insert columns that exist in the DB table.
        // Using ...body caused PostgreSQL errors because the client
        // sends extra fields (documents, last_step_completed, etc.)
        // that don't exist as columns in nationality_applications.
        // ══════════════════════════════════════════════════════════════
        // ── Mode MyAfroOrigins : tarif réduit 50 € autorisé par jeton signé.
        //    Le montant est FIXÉ SERVEUR (jamais celui du client) et le dossier
        //    entre en file de revue documents (status 'revue_myafro') avant d'être
        //    approuvé vers la file nationalité standard.
        const myafroPayload = body.myafro_token ? decodeMyafroToken(String(body.myafro_token)) : null
        const isMyafro = !!myafroPayload
        const initialStatus = isMyafro ? 'revue_myafro' : 'soumis'
        // Le montant consigné vient de la BASE (tarif admin), jamais du corps
        // de la requête : un dossier facturé 0,39 € en comptabilité était la
        // conséquence directe de `body.amount`.
        const { data: fsRow } = await supabase
            .from('page_sections').select('content')
            .eq('page', 'nationalite').eq('section_key', 'form_settings').maybeSingle()
        const fsContent = (fsRow?.content || {}) as Record<string, unknown>
        const tarifBase = Number(fsContent.amount)
        const deviseBase = String(fsContent.currency || 'EUR').toUpperCase()

        const isPrepaid = myafroPayload?.paid ?? false
        /* Agence agréée (novembre 2026) : la demande de nationalité est
           GRATUITE. Hors code d'invitation et facture MyAfroOrigins déjà
           émise, le dossier est enregistré « gratuit », montant 0 : rien à
           encaisser, rien à facturer. */
        const gratuit = !invitation && !isPrepaid

        /* Sans référence de paiement, plus rien ne distingue un renvoi (réponse
           perdue, file hors ligne de l'app) d'une nouvelle demande : un dossier
           gratuit du même email reçu dans les 15 dernières minutes est le même. */
        if (gratuit && !isMyafro) {
            const { data: recent } = await supabase
                .from('nationality_applications')
                .select('application_ref')
                .eq('email', email)
                .eq('payment_status', 'gratuit')
                .gte('submitted_at', new Date(Date.now() - 15 * 60_000).toISOString())
                .order('submitted_at', { ascending: false })
                .limit(1)
                .maybeSingle()
            if (recent?.application_ref) {
                return NextResponse.json({
                    success: true,
                    reference: recent.application_ref,
                    message: 'Demande déjà enregistrée.',
                })
            }
        }

        const secureAmount = gratuit ? 0 : isMyafro
            ? 50
            : (isFinite(tarifBase) && tarifBase > 0 ? tarifBase : (body.amount ?? 250))
        const secureCurrency = gratuit ? 'EUR' : isMyafro
            ? 'EUR'
            : (isFinite(tarifBase) && tarifBase > 0 ? deviseBase : (body.currency || 'USD'))
        const invoiceRef = myafroPayload?.invoice_id ? `facture_${myafroPayload.invoice_id}` : null

        /* Un code d'invitation vaut règlement : le dossier est « payé » et
           entre dans la file normale. Mais le MOYEN reste nommé pour ce qu'il
           est — `invitation` — et la référence porte le code. Deux raisons :
           la comptabilité ne doit jamais compter des frais jamais encaissés
           (cette route n'émet aucune facture), et « qui a
           obtenu un dossier gratuit, avec quel code » doit rester lisible. */
        const paymentStatus = gratuit ? 'gratuit' : 'payé'
        const paymentRef = invitation ? `invitation:${invitation.code}` : (isPrepaid ? (invoiceRef || 'manuel_prepaid') : null)
        const paymentMethod = gratuit ? 'gratuit' : invitation ? 'invitation' : 'manuel'
        const montantLu = gratuit ? 'Gratuit (agence agréée)' : `${secureAmount} ${secureCurrency}`

        const insertData: Record<string, unknown> = {
            application_ref: ref,
            status: initialStatus,
            submitted_at: new Date().toISOString(),
            // Identity
            nom,
            prenom,
            email,
            genre: body.genre || null,
            date_naissance: body.date_naissance || null,
            pays_naissance: body.pays_naissance || null,
            ville_naissance: body.ville_naissance || null,
            nationalite: body.nationalite || 'Non spécifiée',
            pays_residence: body.pays_residence || null,
            adresse_residence: body.adresse_residence || null,
            telephone: body.telephone || null,
            profession: body.profession || null,
            demande_depuis_benin: body.demande_depuis_benin ?? false,
            // Law
            knows_about_law: body.knows_about_law ?? false,
            is_afro_descendant: body.is_afro_descendant ?? null,
            afro_descendant_description: body.afro_descendant_description || body.motivation || '',
            // Ancestor 1
            ancestor1_nom: body.ancestor1_nom || null,
            ancestor1_prenom: body.ancestor1_prenom || null,
            ancestor1_date_naissance: body.ancestor1_date_naissance || null,
            ancestor1_lien_parente: body.ancestor1_lien_parente || null,
            ancestor1_vivant: body.ancestor1_vivant ?? null,
            ancestor1_nationalite: body.ancestor1_nationalite || null,
            ancestor1_pays_residence: body.ancestor1_pays_residence || null,
            ancestor1_autres_infos: body.ancestor1_autres_infos || null,
            // Ancestor 2
            ancestor2_nom: body.ancestor2_nom || null,
            ancestor2_prenom: body.ancestor2_prenom || null,
            ancestor2_date_naissance: body.ancestor2_date_naissance || null,
            ancestor2_lien_parente: body.ancestor2_lien_parente || null,
            ancestor2_vivant: body.ancestor2_vivant ?? null,
            ancestor2_nationalite: body.ancestor2_nationalite || null,
            ancestor2_pays_residence: body.ancestor2_pays_residence || null,
            ancestor2_autres_infos: body.ancestor2_autres_infos || null,
            // Document
            type_document_identite: body.type_document_identite || null,
            numero_document: body.numero_document || null,
            date_expiration_document: body.date_expiration_document || null,
            pays_delivrance: body.pays_delivrance || null,
            lieu_delivrance: body.lieu_delivrance || null,
            autorite_delivrance: body.autorite_delivrance || null,
            // Parents
            pere_nom: body.pere_nom || null,
            pere_prenom: body.pere_prenom || null,
            pere_date_naissance: body.pere_date_naissance || null,
            mere_nom: body.mere_nom || null,
            mere_prenom: body.mere_prenom || null,
            mere_date_naissance: body.mere_date_naissance || null,
            // Documents & Payment
            documents_uploaded: body.documents_uploaded || body.documents || [],
            amount: secureAmount,
            currency: secureCurrency,
            payment_status: paymentStatus,
            payment_ref: paymentRef,
            payment_method: paymentMethod,
            last_step_completed: body.last_step_completed ?? 6,
            admin_notes: [
                isMyafro ? `[MYAFROORIGINS] Dossier bloqué sur MyAfroOrigins : reçu via le lien de complément (tarif 50 €).${isPrepaid ? ` Associé au paiement manuel de la facture ${invoiceRef || ''}.` : ''} À vérifier puis approuver vers la file Nationalité.` : '',
                refPaiementIgnoree ? `Référence de paiement reçue et ignorée (demande gratuite) : ${refPaiementIgnoree}. Vérifier qu’aucun montant n’a été encaissé, sinon le rembourser.` : '',
            ].filter(Boolean).join('\n') || null,
            // New fields
            situation_matrimoniale: body.situation_matrimoniale || null,
            nombre_enfants: body.nombre_enfants ?? 0,
            motivation_lettre: body.motivation_lettre || null,
            consentement_rgpd: body.consentement_rgpd ?? false,
            myafro_date: body.myafro_date || null,
        }

        let { error: insertError } = await supabase
            .from('nationality_applications')
            .insert([insertData])

        // Filet : colonne myafro_date absente (migration non appliquée) →
        // réessai sans elle, la soumission ne doit jamais échouer pour ça.
        if (insertError && insertError.message?.includes('myafro_date')) {
            const { myafro_date: _md, ...withoutMyafro } = insertData as Record<string, unknown>
            void _md
            const retry = await supabase.from('nationality_applications').insert([withoutMyafro])
            insertError = retry.error
        }

        if (insertError) {
            console.error('Insert error:', JSON.stringify(insertError))
            return NextResponse.json(
                { error: `Erreur DB: ${insertError.message}` },
                { status: 500 }
            )
        }

        /* Pièces manquantes : analysées par le serveur, pour le site comme
           pour l'app, une fois par dossier créé (un renvoi qui retombe sur un
           dossier existant repart plus haut sans passer ici). Après la
           réponse : un échec ne touche ni le dossier ni le demandeur. */
        after(() => analyserPiecesManquantes(supabase, { ref, email, prenom, nom, baseUrl }))

        // 2. Auto-create Nexus Tracker entry for this nationality dossier
        const nationalitySteps = [
            { id: 1, label: 'Réception du dossier', status: 'completed', date: new Date().toISOString().split('T')[0], note: 'Soumission en ligne' },
            { id: 2, label: 'Vérification des pièces justificatives', status: 'pending', date: null, note: '' },
            { id: 3, label: 'Contrôle de conformité juridique', status: 'pending', date: null, note: '' },
            { id: 4, label: 'Instruction du dossier (Ministère)', status: 'pending', date: null, note: '' },
            { id: 5, label: 'Commission de validation', status: 'pending', date: null, note: '' },
            { id: 6, label: 'Décision et notification', status: 'pending', date: null, note: '' },
            { id: 7, label: 'Délivrance du certificat', status: 'pending', date: null, note: '' },
        ]

        await supabase.from('dossier_tracking').insert({
            client_id: preuve?.id ?? null,
            num_dossier: ref,
            client_nom: nom,
            client_prenom: prenom,
            client_email: email.toLowerCase(),
            client_whatsapp: body.telephone || '',
            client_phone: body.telephone || '',
            service_type: 'Reconnaissance de Nationalité',
            service: 'nationalite',
            statut: 'reception',
            etapes: nationalitySteps,
            progression: Math.round((1 / nationalitySteps.length) * 100),
            /* Aucun montant de repli : « 250 » écrit ici quand la requête n'en
               portait pas donnait une note interne qui affirmait un tarif
               jamais encaissé. Quand le montant est absent, on le dit. */
            notes_internes: `Dossier créé automatiquement depuis le formulaire en ligne.\nMontant (tarif) : ${montantLu}\nPaiement: ${gratuit ? 'Aucun (demande gratuite)' : 'Payé (' + paymentRef + ')'}`,
        }).then(({ error: trackError }) => {
            if (trackError) console.error('[TRACKER] Erreur création dossier_tracking:', trackError.message)
            else console.log(`[TRACKER] Dossier ${ref} créé dans le Nexus Tracker`)
        })

        // 3. Create message for admin/agents (only valid columns)
        await supabase.from('messages').insert([{
            nom: `${prenom} ${nom}`,
            email,
            telephone: body.telephone || null,
            sujet: `Demande de nationalité #${ref}`,
            message: `Nouvelle demande de nationalité béninoise.\n\nNom: ${prenom} ${nom}\nEmail: ${email}\nTéléphone: ${body.telephone || 'N/A'}\nRéférence: ${ref}\nMontant (tarif) : ${montantLu}\n\nAfro-descendance: ${body.afro_descendant_description || 'Non précisée'}\n\nStatut Paiement: ${gratuit ? 'Gratuit' : 'Payé'}`,
            type: 'nationality',
            lu: false,
        }])

        /* ── CONSOMMATION DU CODE D'INVITATION ────────────────────────
           Ici, et pas avant : le dossier est enregistré, son suivi créé.
           Consommer plus tôt aurait brûlé le code d'un client dont
           l'enregistrement échoue ensuite — il se serait retrouvé sans
           dossier ET sans code.

           L'opération est atomique côté base (mise à jour conditionnée sur
           l'état `actif`). Si elle échoue, c'est qu'un autre envoi a pris le
           code entre-temps : le dossier existe déjà, on le laisse vivre et
           on inscrit l'anomalie dans les notes plutôt que de le détruire.
           Un dossier réel vaut mieux qu'un code parfaitement compté. */
        if (invitation) {
            const conso = await consommerCodeInvitation(supabase, invitation.code, { ref, email })
            if (!conso.ok) {
                console.warn(`[nationality] code ${invitation.code} non consommé pour ${ref} : ${conso.motif}`)
                await supabase.from('nationality_applications')
                    .update({
                        admin_notes: `⚠️ Code d'invitation ${invitation.code} : ${conso.motif || 'consommation refusée'}. À vérifier avant traitement.`,
                    })
                    .eq('application_ref', ref)
            }
        }

        // 3. Send auto email to client
        const emailSent = await sendConfirmationEmail({
            nom,
            prenom,
            email,
            nationalite: body.nationalite || 'Non spécifiée',
            refId: ref,
            baseUrl,
        })

        return NextResponse.json({
            success: true,
            reference: ref,
            emailSent,
            message: 'Votre demande a été reçue avec succès.',
        }, { status: 201 })
    } catch (error: unknown) {
        const errMsg = error instanceof Error ? error.message : 'Unknown error'
        console.error('Nationality API error:', errMsg)
        return NextResponse.json(
            { error: 'Une erreur est survenue lors du traitement. Veuillez réessayer.' },
            { status: 500 }
        )
    }
}
