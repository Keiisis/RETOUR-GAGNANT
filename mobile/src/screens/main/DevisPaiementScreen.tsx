/* Règlement d'une proposition de séjour : flux à feuille unique du canon G
   (g-android-paiement.html). L'écran n'est qu'un récapitulatif ; payer, attendre la
   vérification et lire le résultat se passent dans la MÊME feuille (FeuillePaiement,
   via KkiapayModal). Les montants viennent de l'API, jamais du code.

   Mécanique serveur inchangée :
     1. /api/checkout (is_proposal) crée la commande : le serveur RECALCULE le montant
        depuis ai_proposal_items, le total envoyé n'est qu'un contrôle ;
     2. le widget Kkiapay natif encaisse en XOF ;
     3. /api/checkout/verify interroge Kkiapay : sans transaction confirmée, rien n'est validé ;
     4. /api/ai/proposal-paid marque la proposition réglée (exige une commande encaissée).
   /api/checkout/cancel seulement si AUCUN paiement n'a été lancé (commande sans montant, widget fermé
   avant validation). Après le succès du widget, la commande n'est JAMAIS annulée : verify en attente,
   refusé ou injoignable → « en vérification » (lib/paiement-suivi), aucun second paiement possible. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { Feuille } from '../../components/g/Feuille'
import { EtatErreur, SqueletteListe } from '../../components/g/Etats'
import { MOYENS_KKIAPAY, SuiviMoyen, type FeuillePaiementProps, type LigneMontant } from '../../components/g/FeuillePaiement'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { LigneCompte } from '../../components/g/FicheService'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, texte } from '../../config/theme'
import { Statut } from '../../components/g/Badge'
import { phraseConversion } from '../../lib/conversion'
import { localeActuelle, dateLongue } from '../../lib/dates'
import { CODE_COMPTE_SANS_EMAIL, CODE_DEJA_PAYEE, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { toast } from '../../lib/feedback'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { envoyerOuMettreEnFile } from '../../lib/file-envois'
import { issueAffichee, usePaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'
import { formaterFcfa } from '../../lib/montant'
import { TVA_ENABLED, TVA_LABEL, ttcFromHt, tvaFromHt } from '../../lib/tax'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

interface Prestation { id: string; type: string | null; title: string | null; selling_price: number | null }
interface Proposition {
    id: string; secret_key: string; client_name: string | null; destination: string | null
    start_date: string | null; end_date: string | null; currency: string | null; status: string | null
    nb_voyageurs?: number | null
}
interface Profil { prenom?: string; nom?: string; email?: string; telephone?: string; phone?: string }

const somme = (v: number | null | undefined) => (typeof v === 'number' && v > 0 ? v : 0)
const SYMBOLES: Record<string, string> = { XOF: 'FCFA', EUR: '€', USD: '$', GBP: '£' }
const argent = (v: number, devise: string) => {
    if (devise === 'XOF') return formaterFcfa(Math.round(v)) ?? ''
    const n = new Intl.NumberFormat(localeActuelle(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)
    return devise === 'USD' ? `$${n}` : `${n} ${SYMBOLES[devise] || devise}`
}
const dateCourte = (iso: string | null) => {
    if (!iso) return null
    try { return dateLongue(new Date(iso), { day: 'numeric', month: 'long', year: 'numeric' }) } catch { return null }
}

type ParamsDevisPaiement = { secretKey?: string; proposalId?: string; selection?: string[] }
interface Props {
    navigation: { goBack: () => void; navigate: (ecran: 'EditProfil') => void; addListener: (e: 'beforeRemove', f: (ev: { preventDefault: () => void }) => void) => () => void }
    route: { params?: ParamsDevisPaiement }
}

export default function DevisPaiementScreen({ navigation, route }: Props) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { profile } = useAuth()

    const proposalId = route?.params?.proposalId
    const selection = route?.params?.selection

    /* Ouverture sur la dernière version connue ; les éléments d'encaissement sont toujours
       redemandés au serveur (fraîcheur zéro) et remplacés avant tout paiement. */
    const clePaiement = cleDuClient(profile?.id, `sejour-paiement:${proposalId}`)
    const cible = `proposition:${proposalId}`
    const { suivi, relire, rafraichir, confirme, conclure, enCours: verification } = usePaiementSuivi(profile?.id, proposalId ? cible : null)
    const memorise = etatMemorise<{
        proposal: Proposition; prestations: Prestation[]; taux: Record<string, number>
    } | null>(clePaiement, null)

    const [prop, setProp] = useState<Proposition | null>(memorise?.proposal ?? null)
    const [prestations, setPrestations] = useState<Prestation[]>(memorise?.prestations ?? [])
    const [taux, setTaux] = useState<Record<string, number>>(memorise?.taux ?? { XOF: 1 })
    const [chargement, setChargement] = useState(() => !aEnMemoire(clePaiement))
    const [erreurChargement, setErreurChargement] = useState('')

    const [feuille, setFeuille] = useState(false)
    const [resultat, setResultat] = useState<FeuillePaiementProps['resultat']>(undefined)
    const [moyenCle, setMoyenCle] = useState<string | null>(null)
    const orderRef = useRef<string | null>(null)
    const enCreation = useRef(false)
    /* Montant XOF à encaisser, relu sur la commande créée par le serveur (jamais le calcul du téléphone). */
    const [montantServeur, setMontantServeur] = useState<number | null>(null)
    /* « Choisir un autre moyen » remonte la feuille de paiement sans moyen coché (remontage par clé). */
    const [essai, setEssai] = useState(0)

    const p = (profile ?? {}) as Profil
    const [nom, setNom] = useState(() => `${p.prenom || ''} ${p.nom || ''}`.trim())
    const [email, setEmail] = useState(p.email || '')
    const [tel, setTel] = useState(p.telephone || p.phone || '')
    /* Le compte connaît déjà ces trois informations : on ne les redemande que si l'une manque. */
    const coordonneesConnues = !!(profile && `${p.prenom || ''} ${p.nom || ''}`.trim() && p.email && (p.telephone || p.phone))
    /* Connecté : le serveur prend l'e-mail du compte ; on envoie donc le même. */
    const emailRecu = (p.email || email).trim()

    const charger = useCallback(async () => {
        setErreurChargement('')
        const r = await avecMemoire<{ proposal: Proposition; prestations: Prestation[]; taux: Record<string, number> }>(
            clePaiement,
            async () => {
                const entetes = await authHeaders()
                const [rProp, rTaux] = await Promise.all([
                    proposalId
                        ? fetchWithTimeout(`${API_BASE}/api/mobile/proposals/${proposalId}`, { headers: entetes, timeoutMs: 15000 })
                        : Promise.resolve(null),
                    fetchWithTimeout(`${API_BASE}/api/settings/currency`, { timeoutMs: 12000 }).catch(() => null),
                ])
                if (!rProp) throw new Error('Proposition inconnue.')
                const jProp = await rProp.json().catch(() => ({}))
                if (!rProp.ok) throw new Error(jProp.error || `Chargement impossible (erreur ${rProp.status}).`)
                const m: Record<string, number> = { XOF: 1 }
                if (rTaux) {
                    const jt = await rTaux.json().catch(() => [])
                    /* `exchange_rate_to_base` = combien de XOF valent 1 unité. */
                    for (const c of Array.isArray(jt) ? jt : []) {
                        const code = String(c.code || '').toUpperCase()
                        const tx = c.is_base ? 1 : Number(c.exchange_rate_to_base)
                        if (code && isFinite(tx) && tx > 0) m[code] = tx
                    }
                }
                return { proposal: jProp.proposal, prestations: Array.isArray(jProp.prestations) ? jProp.prestations : [], taux: m }
            },
            (v) => { setProp(v.proposal); setPrestations(v.prestations); setTaux(v.taux); setChargement(false) },
            { fraicheurMs: 0 },
        )
        if (!r.ok && r.erreur) {
            if (__DEV__) console.warn('[DevisPaiement] chargement', r.erreur)
            setErreurChargement(t('La proposition n’a pas pu être chargée. Vérifiez votre connexion, puis réessayez.'))
        }
        setChargement(false)
    }, [proposalId, clePaiement, t])
    useEffect(() => { void charger() }, [charger])

    /* Retour arrière PENDANT la vérification : le client doit voir l'issue de son paiement. */
    useEffect(() => navigation.addListener('beforeRemove', e => {
        if (!verification) return
        e.preventDefault()
        toast(t('Vérification du paiement'), t('Nous confirmons votre paiement. Ne quittez pas cet écran.'))
    }), [navigation, verification, t])

    /* ── Montants ── */
    const devise = (prop?.currency || 'XOF').toUpperCase()
    /* Le serveur n'accepte que des prestations facturables (prix > 0) dans `selected_item_ids`. */
    const retenues = useMemo(() => {
        const garde = selection && selection.length ? new Set(selection) : null
        return prestations.filter(x => (garde ? garde.has(x.id) : true) && somme(x.selling_price) > 0)
    }, [prestations, selection])
    /* `selling_price` est HORS TAXE ; le serveur encaisse le TTC (frontend/lib/tax, même taux que lib/tax). */
    const totalHt = useMemo(() => retenues.reduce((s, x) => s + somme(x.selling_price), 0), [retenues])
    const totalTtc = useMemo(() => ttcFromHt(totalHt, devise), [totalHt, devise])
    /* Kkiapay n'encaisse que le franc CFA : conversion avec les taux réels. */
    const totalXof = useMemo(() => {
        if (devise === 'XOF') return Math.round(totalTtc)
        const r = taux[devise]
        return r ? Math.round(totalTtc * r) : null
    }, [devise, totalTtc, taux])
    const lignes: LigneMontant[] | undefined = devise === 'XOF'
        ? [
            ...retenues.map(x => ({ libelle: x.title || t('Prestation'), montant: Math.round(somme(x.selling_price)) })),
            ...(TVA_ENABLED ? [{ libelle: t(TVA_LABEL), montant: tvaFromHt(totalHt) }] : []),
        ]
        : undefined
    /* Réglée : statut serveur, ou paiement confirmé à la relecture du verrou (commande payée, webhook). */
    const dejaRegle = prop?.status === 'paid' || !!confirme
    const objet = `${t('Séjour')} ${prop?.destination || ''}`.trim()

    const marquerReglee = useCallback(() => envoyerOuMettreEnFile({
        chemin: '/api/ai/proposal-paid',
        corps: { proposal_id: proposalId, client_email: emailRecu, client_name: nom.trim() },
        service: objet,
        reference: proposalId,
    }), [proposalId, emailRecu, nom, objet])
    /* Paiement confirmé à la relecture (app fermée avant la fin) : la proposition est marquée réglée
       (route idempotente, file de reprise) ; l'écran affiche « Réglée », jamais « Régler ». */
    const marqueeApresRelecture = useRef(false)
    useEffect(() => {
        if (!confirme || marqueeApresRelecture.current) return
        marqueeApresRelecture.current = true
        setProp(x => (x ? { ...x, status: 'paid' } : x))
        void marquerReglee()
    }, [confirme, marquerReglee])

    /* ── Paiement ── */
    /* Crée la commande ; le serveur rend le montant XOF à encaisser (`amount_xof`, calculé comme
       /api/checkout/verify). 503 = pas de taux : commande supprimée côté serveur, aucun paiement. */
    const creerCommande = async (): Promise<{ oid: string; xof: number } | null> => {
        if (!prop) return null
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/checkout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 25000,
                body: JSON.stringify({
                    product_id: prop.id,
                    product_title: `Séjour ${prop.destination || 'Bénin'} - ${prop.client_name || nom}`,
                    is_proposal: true, quantity: 1, amount: totalTtc,
                    selected_item_ids: retenues.map(x => x.id), currency: devise,
                    customer_name: nom.trim(), customer_email: emailRecu, customer_phone: tel.trim(),
                    payment_method: 'kkiapay', shipping_zone: 'digital', shipping_fee: 0,
                }),
            })
            const json = await res.json().catch(() => ({}))
            if (!json.order_id) {
                if (__DEV__) console.warn('[DevisPaiement] commande refusée', res.status, json.error)
                const refus = phraseRefus(res.status, json.code)
                if (json.code === CODE_DEJA_PAYEE) {
                    /* 409 : la proposition, ou une commande de cette proposition, est déjà payée (site, webhook,
                       autre appareil). Aucun paiement n'est demandé ; la proposition est marquée réglée. */
                    setProp(x => (x ? { ...x, status: 'paid' } : x))
                    void marquerReglee()
                    setResultat({
                        etat: 'succes', titre: t('Séjour déjà réglé'), resume: [{ libelle: t('Objet'), valeur: objet }],
                        note: t('Aucun nouveau paiement n’a été demandé. Votre reçu est dans Factures et devis, Réglées.'),
                    })
                    return null
                }
                if (json.code === CODE_COMPTE_SANS_EMAIL && refus) {
                    /* Aucun paiement n'a eu lieu, et l'app ne peut pas ajouter d'e-mail : ni « Réessayer », ni lien vers le profil. */
                    setResultat({ ...echec(t(refus)), titre: t(TITRE_COMPTE_SANS_EMAIL), onReessayer: undefined, onAutreMoyen: undefined })
                    return null
                }
                throw new Error(refus ? t(refus)
                    : res.status === 503 ? t('Le taux de change est indisponible pour le moment. Aucun paiement n’a été demandé. Réessayez dans quelques minutes.')
                    : t('Le service ne répond pas pour le moment. Réessayez dans quelques minutes.'))
            }
            const oid = String(json.order_id)
            const xof = Number(json.amount_xof)
            /* Serveur sans `amount_xof` : montant non confirmé, la commande est annulée, pas de paiement. */
            if (!Number.isInteger(xof) || xof <= 0) {
                await annulerCommande(oid)
                setResultat(echec(t('Le montant à régler n’a pas pu être confirmé. Réessayez dans quelques minutes.')))
                return null
            }
            orderRef.current = oid
            return { oid, xof }
        } catch (e) {
            const msg = e instanceof Error && !/network|fetch|abort|timeout|failed/i.test(e.message) ? e.message : t('Vérifiez votre connexion puis réessayez.')
            setResultat(echec(msg))
            return null
        }
    }

    const annulerCommande = async (oid: string) => {
        if (orderRef.current === oid) { orderRef.current = null; setMontantServeur(null) }
        try {
            await fetchWithTimeout(`${API_BASE}/api/checkout/cancel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 12000,
                body: JSON.stringify({ order_id: oid, customer_email: emailRecu, customer_phone: tel.trim() }),
            })
        } catch { /* la commande restera « pending », sans effet comptable */ }
    }

    const moyenLibelle = () => {
        const m = MOYENS_KKIAPAY.find(x => x.cle === moyenCle)
        return m ? [{ libelle: t('Moyen'), valeur: t(m.titre) }] : []
    }
    const resume = (transaction?: string) => [
        { libelle: t('Objet'), valeur: objet },
        { libelle: t('Montant'), valeur: formaterFcfa(montantServeur ?? totalXof) ?? t('Prix indisponible') },
        ...moyenLibelle(),
        ...(transaction ? [{ libelle: t('Transaction'), valeur: transaction, mono: true }] : []),
    ]
    const echec = (phrase: string): NonNullable<FeuillePaiementProps['resultat']> => ({
        etat: 'echec', phrase, resume: resume(),
        /* Réessayer garde le moyen choisi ; Autre moyen remonte la feuille sans moyen coché. */
        onReessayer: () => setResultat(undefined),
        onAutreMoyen: () => { setMoyenCle(null); setEssai(n => n + 1); setResultat(undefined) },
    })

    /* Avant d'ouvrir le widget : les coordonnées servent au reçu, la commande est créée une seule fois
       et le serveur rend son montant XOF. Rend le montant à encaisser, ou null (pas de paiement). */
    const avantPaiement = async (): Promise<{ montant: number; orderId: string } | null> => {
        if (!nom.trim() || !emailRecu || !tel.trim()) {
            toast(t('Coordonnées incomplètes'), t('Nom, e-mail et téléphone sont nécessaires pour le reçu.'))
            return null
        }
        if (totalXof === null) {
            toast(t('Devise non convertible'), t('Le taux de change est indisponible. Réessayez plus tard.'))
            return null
        }
        if (dejaRegle || enCreation.current || suivi) return null
        // Commande déjà créée et montant confirmé déjà affiché (aucun paiement lancé dessus) : on encaisse ce montant.
        if (orderRef.current && montantServeur != null) return { montant: montantServeur, orderId: orderRef.current }
        enCreation.current = true
        try {
            const commande = await creerCommande()
            if (!commande) return null
            const lu = commande.xof
            setMontantServeur(lu)
            if (lu !== totalXof) {
                toast(t('Montant confirmé'), t('Le montant à régler est de {m}. Vérifiez-le puis appuyez de nouveau sur Payer.', { m: formaterFcfa(lu) ?? '' }))
                return null
            }
            return { montant: lu, orderId: commande.oid }
        } finally { enCreation.current = false }
    }

    /* Kkiapay a rendu un identifiant : il ne prouve rien tant que le serveur ne l'a pas confronté à la passerelle.
       À partir d'ici la commande n'est plus jamais annulée par l'app. */
    const surTransaction = async (transactionId: string) => {
        const oid = orderRef.current
        if (!oid) { setResultat(echec(t('Commande introuvable.'))); return }
        setResultat({
            etat: 'attente', titre: t('Vérification du paiement'),
            phrase: t('Nous confirmons votre paiement. Ne quittez pas cet écran.'),
            resume: resume(transactionId),
        })
        const issue = await conclure({ order_id: oid, transaction_id: transactionId, service: objet })

        if (issue.etat !== 'paye') {
            const vu = issueAffichee(issue, transactionId)
            const phrase = vu.phrases.map(x => t(x)).join(' ')
            const refuse = issue.etat === 'nouvel_essai'
            Haptics.notificationAsync(refuse ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning).catch(() => undefined)
            /* Refus de l'opérateur : la commande reste ouverte, un nouvel essai est légitime. */
            setResultat({
                ...(refuse ? echec(phrase) : { etat: 'attente' as const, phrase }),
                titre: vu.titre ? t(vu.titre) : undefined, resume: resume(transactionId),
            })
            /* Encore en attente : la proposition sera marquée réglée dès la confirmation (file de reprise). */
            if (issue.etat === 'attente') void marquerReglee()
            return
        }
        /* Confirmé. Marquer la proposition réglée : la route exige une commande encaissée et ne renvoie
           l'e-mail qu'une fois ; en échec, l'envoi part en file de reprise (jamais un succès sec). */
        const marque = await marquerReglee()
        setProp(x => (x ? { ...x, status: 'paid' } : x))
        setResultat(marque.transmis
            ? { etat: 'succes', titre: t('Séjour réglé'), resume: resume(transactionId), note: t('Votre reçu part par e-mail et reste dans Factures et devis, Réglées.') }
            : {
                etat: 'attente', titre: t('Paiement confirmé'),
                phrase: marque.refus
                    ? `${t(marque.refus)} ${t('Votre paiement est confirmé ; la proposition sera mise à jour dès votre reconnexion.')}`
                    : t('Votre paiement est confirmé. La mise à jour de la proposition est en cours ; elle repartira toute seule si le réseau coupe.'),
                resume: resume(transactionId),
            })
    }

    const fermerFeuille = () => { if (!verification) { setFeuille(false); if (resultat?.etat === 'succes') navigation.goBack() } }

    /* ── Rendu ── */
    if (chargement) {
        return (
            <View style={styles.ecran}>
                <Entete mode="poussee" titre={t('Règlement du séjour')} onRetour={navigation.goBack} />
                <View style={styles.marges}><SqueletteListe n={4} /></View>
            </View>
        )
    }
    if (erreurChargement || !prop) {
        return (
            <View style={styles.ecran}>
                <Entete mode="poussee" titre={t('Règlement du séjour')} onRetour={navigation.goBack} />
                <EtatErreur phrase={erreurChargement || t('Proposition introuvable.')} onReessayer={() => { setChargement(true); void charger() }} />
            </View>
        )
    }

    const voyageurs = Math.max(1, Number(prop.nb_voyageurs) || 1)
    const du = dateCourte(prop.start_date)
    const au = dateCourte(prop.end_date)
    const peutPayer = !dejaRegle && retenues.length > 0 && totalXof !== null
    const raison = dejaRegle ? t('Cette proposition est déjà réglée.')
        : retenues.length === 0 ? t('Aucune prestation à régler.')
        : totalXof === null ? t('Le taux de change est indisponible pour le moment.')
        : !coordonneesConnues && (!nom.trim() || !emailRecu || !tel.trim()) ? t('Renseignez vos coordonnées pour recevoir le reçu.')
        : undefined

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Règlement du séjour')} onRetour={navigation.goBack} />
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + espace.e10 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Section titre={prop.destination || t('Votre séjour')}>
                    <Groupe>
                        {[
                            ...(du ? [<Ligne key="du" type="valeur" titre={t('Arrivée')} valeur={du} />] : []),
                            ...(au ? [<Ligne key="au" type="valeur" titre={t('Départ')} valeur={au} />] : []),
                            <Ligne key="v" type="valeur" titre={t('Voyageurs')} valeur={String(voyageurs)} />,
                        ]}
                    </Groupe>
                </Section>

                <Section titre={t('Prestations retenues')}>
                    <Groupe>
                        {retenues.map(x => (
                            <Ligne key={x.id} type="valeur" titre={x.title || t('Prestation')} valeur={argent(somme(x.selling_price), devise)} />
                        ))}
                        {retenues.length === 0 ? <Ligne key="vide" type="valeur" titre={t('Aucune prestation facturable')} />
                            : TVA_ENABLED ? [
                                <Ligne key="ht" type="valeur" titre={t('Total HT')} valeur={argent(totalHt, devise)} />,
                                <Ligne key="tva" type="valeur" titre={t(TVA_LABEL)} valeur={argent(totalTtc - totalHt, devise)} />,
                                <Ligne key="total" type="valeur" titre={t('Total TTC')} valeur={argent(totalTtc, devise)} />,
                            ] : <Ligne key="total" type="valeur" titre={t('Total')} valeur={argent(totalTtc, devise)} />}
                    </Groupe>
                </Section>

                {!coordonneesConnues ? (
                    <Section titre={t('Pour votre reçu')}>
                        {/* Connecté : l'e-mail du compte fait foi côté serveur, il n'est pas modifiable ici. */}
                        {p.email ? <LigneCompte onModifier={() => navigation.navigate('EditProfil')} /> : null}
                        <View style={styles.champs}>
                            {!p.email || !`${p.prenom || ''} ${p.nom || ''}`.trim() ? <Champ libelle={t('Nom complet')} value={nom} onChangeText={setNom} autoComplete="name" /> : null}
                            {!p.email ? <Champ libelle={t('E-mail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" /> : null}
                            {!p.email || !(p.telephone || p.phone) ? <Champ libelle={t('Téléphone ou WhatsApp')} value={tel} onChangeText={setTel} keyboardType="phone-pad" /> : null}
                        </View>
                    </Section>
                ) : null}

                <View style={styles.action}>
                    {dejaRegle ? (
                        <View style={styles.reglee}>
                            <Statut etat="fait" libelle={t('Réglée')} />
                            <Text style={[texte.sous, styles.gris]}>{t('Ce séjour est réglé. Votre reçu est dans Factures et devis, Réglées.')}</Text>
                        </View>
                    ) : suivi ? <BlocPaiementSuivi suivi={suivi} onActualiser={relire} /> : <Bouton
                        libelle={t('Régler le séjour')}
                        plein
                        desactive={!peutPayer || !!raison}
                        raison={raison}
                        onPress={() => { setResultat(undefined); setFeuille(true) }}
                    />}
                </View>
            </ScrollView>

            {/* Feuille unique : payer, vérifier, résultat. Le widget se referme sans fermer la feuille. */}
            <Feuille
                visible={feuille}
                onFermer={fermerFeuille}
                titre={resultat ? undefined : t('Payer')}
                crans={resultat ? ['moyen'] : ['large']}
                fermable={!verification}
            >
                <SuiviMoyen.Provider value={setMoyenCle}>
                    <KkiapayModal
                        key={essai}
                        visible={feuille}
                        amount={String(montantServeur ?? totalXof ?? 0)}
                        serviceName={objet}
                        lignes={lignes}
                        conversion={phraseConversion(montantServeur ?? totalXof, t)}
                        data={JSON.stringify({ proposal_id: prop.id, type: 'proposition' })}
                        avantPaiement={avantPaiement}
                        cible={cible}
                        resultat={resultat}
                        onClose={() => {}}
                        onTransaction={surTransaction}
                        onCancel={(initie) => { const oid = orderRef.current; if (oid && !initie) void annulerCommande(oid); if (initie) { orderRef.current = null; setMontantServeur(null); rafraichir() } }}
                    />
                </SuiviMoyen.Provider>
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge },
    champs: { gap: espace.e4, paddingTop: espace.e2 },
    action: { marginHorizontal: espace.marge, marginTop: espace.e6 },
    reglee: { gap: espace.e2, alignItems: 'flex-start' },
    gris: { color: couleurs.texte2 },
})
