/* Logement (Acheter ou Louer) : catalogue + constitution de dossier.
   Maquette : g-services\gs-logement.html (couverture graphique, plan d'un F4).

   MODÈLE ÉCONOMIQUE : Retour Gagnant ne vend PAS le bien. Les prix des biens sont
   ceux du partenaire SIMAU, à titre d'information ; le logement se règle ensuite
   auprès de lui. RGB encaisse les FRAIS DE CONSTITUTION DE DOSSIER.

   FRAIS : lus à GET /api/logements/dossier-fee (page_sections logement /
   form_settings, éditable en admin). `amount: null` = frais non fixés : état
   « Frais non fixés », AUCUN bouton Payer ; le client peut seulement demander à être
   recontacté (POST /api/logements/lead, existant). Jamais de montant de repli.
   Le prospect est enregistré AVANT le paiement : rien n'est perdu à l'abandon. */

import React, { useCallback, useEffect, useState } from 'react'
import { Image, Linking, Text, View } from 'react-native'
import { toast } from '../../lib/feedback'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Feuille } from '../../components/g/Feuille'
import { Etapes, FicheService, LigneCompte, Paragraphe, Questions } from '../../components/g/FicheService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { CODE_COMPTE_SANS_EMAIL, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { authHeaders } from '../../config/api'
import { avecMemoire, etatMemorise } from '../../lib/memoire'
import { issueAffichee, textesPaiementSuivi, usePaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const CIBLE_LOGEMENT = 'service:logement'

interface Logement {
    id: string
    nom: string
    type: string | null
    ville: string | null
    surface_m2: number | null
    chambres: number | null
    prix_comptant: number | null
    devise: string | null
    mensualite: number | null
    duree_annees: number | null
    programme: string | null
    description: string | null
    atouts: string[] | null
    images: string[] | null
    plan_url: string | null
    visite_url: string | null
}
/* `feeLu` : la route des frais a répondu (amount null = « Frais non fixés ») ; faux = lecture impossible. */
interface Catalogue { logements: Logement[]; amount: number | null; currency: string | null; feeLu?: boolean }

const SYMBOLE: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', XOF: 'FCFA', XAF: 'FCFA' }
const fmt = (n: number | null, devise: string | null) => {
    if (!n || n <= 0) return null
    const cur = (devise || 'XOF') === 'XOF' ? 'FCFA' : (SYMBOLE[devise ?? ''] || devise || '')
    return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} ${cur}`.trim()
}

/* Textes MOT POUR MOT du site (vérité, 21/12) : étapes = frontend/app/(routes)/services/logement/page.tsx l.27-31 ;
   réponse de la FAQ = frontend/app/(routes)/services/logement/programme/page.tsx l.619. Les autres phrases
   (« l’essentiel de nos clients réside hors du Bénin », location-accession, « jusqu’aux clés ») sont retirées. */
const ETAPES = [
    { titre: 'Éligibilité', desc: 'Nous vérifions votre profil (nationalité, non-propriété, revenus, diaspora).' },
    { titre: 'Constitution du dossier', desc: 'Nous réunissons et fiabilisons chaque pièce pour un dossier viable.' },
    { titre: 'Transmission', desc: 'Nous transmettons votre demande au programme pour une acceptation rapide.' },
]
const FAQ = [
    { q: 'Que paie-t-on exactement sur l’application ?', r: 'Nous montons votre dossier complet et le transmettons à notre partenaire agréé. Le prix du logement se règle ensuite directement auprès de lui.' },
]
const FORMULES = ['Comptant', 'Mensualité', 'À définir'] as const

/** Parties du sous-titre d'un bien qui ne répètent ni son nom ni une autre partie. */
const sansRepetition = (nom: string, parties: (string | null)[]) => {
    const vus: string[] = [nom.toLowerCase()]
    return parties.filter((x): x is string => {
        if (!x) return false
        const b = x.toLowerCase()
        if (vus.some(v => v.includes(b) || b.includes(v))) return false
        vus.push(b)
        return true
    })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function LogementScreen({ navigation }: { navigation: any }) {
    const { profile } = useAuth()
    const { t } = useLang()

    const memorise = etatMemorise<Catalogue>('logements-catalogue', { logements: [], amount: null, currency: null, feeLu: false })
    const [logements, setLogements] = useState<Logement[]>(memorise.logements)
    const [montant, setMontant] = useState<number | null>(memorise.amount)
    const [devise, setDevise] = useState<string>(memorise.currency || 'EUR')
    /* Le montant peint depuis la mémoire ne sert qu'à l'affichage : c'est le serveur
       qui le confirme avant toute ouverture du paiement. */
    const [confirme, setConfirme] = useState(false)
    const [lu, setLu] = useState(false)

    const [detail, setDetail] = useState<Logement | null>(null)
    const [bien, setBien] = useState<Logement | null>(null)
    const [projet, setProjet] = useState(false)
    const [ville, setVille] = useState('')
    const [budget, setBudget] = useState('')
    const [formule, setFormule] = useState<(typeof FORMULES)[number] | null>(null)
    const [message, setMessage] = useState('')
    const [typeBien, setTypeBien] = useState('')
    const [residentEtranger, setResidentEtranger] = useState<boolean | null>(null)
    const [envoi, setEnvoi] = useState(false)
    const [showPay, setShowPay] = useState(false)
    const [leadId, setLeadId] = useState<string | null>(null)
    /* Commande des frais de la tentative en cours (order_id + montant XOF du serveur), pour CE choix de formule et de bien. */
    const [commande, setCommande] = useState<{ orderId: string; xof: number; choix: string } | null>(null)
    const { suivi, relire, rafraichir, conclure, enCours } = usePaiementSuivi(profile?.id, CIBLE_LOGEMENT)

    useEffect(() => {
        let vivant = true
        void avecMemoire<Catalogue>(
            'logements-catalogue',
            async () => {
                const [lRes, fRes] = await Promise.all([
                    fetchWithTimeout(`${API_BASE}/api/logements`, { timeoutMs: 12000 }),
                    fetchWithTimeout(`${API_BASE}/api/logements/dossier-fee`, { timeoutMs: 12000 }),
                ])
                if (!lRes.ok) throw new Error(`HTTP ${lRes.status}`)
                const json = await lRes.json().catch(() => ({}))
                const fee = fRes.ok ? await fRes.json().catch(() => ({})) : {}
                return {
                    logements: Array.isArray(json.logements) ? json.logements : [],
                    amount: typeof fee?.amount === 'number' && fee.amount > 0 ? fee.amount : null,
                    currency: fee?.currency ? String(fee.currency) : null,
                    feeLu: fRes.ok,
                }
            },
            (v, depuisCache) => {
                if (!vivant) return
                setLogements(v.logements)
                if (depuisCache || v.feeLu) setMontant(v.amount)
                if (v.currency) setDevise(v.currency)
                if (!depuisCache) { setConfirme(!!v.feeLu); setLu(true) }
            },
            { fraicheurMs: 0 },
        ).finally(() => { if (vivant) setLu(true) })
        return () => { vivant = false }
    }, [])

    const tarifConnu = montant != null && montant > 0
    const fraisLibelle = tarifConnu ? fmt(montant, devise) : null
    const nom = `${profile?.prenom || ''} ${profile?.nom || ''}`.trim()
    /* Diaspora : lue au pays du compte ; sans pays connu, une question sans réponse d'office. */
    const pays = profile?.pays?.trim()
    const diaspora: boolean | null = pays ? !/b[ée]nin/i.test(pays) : residentEtranger
    /* Frais : lus (montant ou « non fixés »), ou lecture impossible (rien à payer, action grisée). */
    const fraisIndispo = lu && !confirme && !tarifConnu

    const ouvrirProjet = useCallback(() => {
        setVille(''); setBudget(''); setFormule(null); setMessage(''); setResidentEtranger(null)
        setTypeBien(bien?.type ?? '')
        setProjet(true)
    }, [bien])

    /* Commande des frais, créée par le SERVEUR (POST /api/logements/dossier-fee/checkout) : il rend
       l'order_id et le montant XOF à encaisser. Chaque appel crée une commande : une tentative en
       cours la réutilise tant que la formule et le bien n'ont pas changé. La commande porte ce dont le dossier a besoin
       (formule, prospect, bien visé) : le SERVEUR ouvre le dossier quand il la solde. `lead` : celui
       que l'envoi du projet vient de rendre (l'état React n'est pas encore à jour). */
    const ouvrirPaiement = useCallback(async (lead?: string | null) => {
        if (suivi) return
        const choix = `${formule}|${bien?.id}`
        if (commande?.choix === choix) { setShowPay(true); return }
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/logements/dossier-fee/checkout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 20000,
                body: JSON.stringify({
                    payment_method: 'kkiapay',
                    formule: formule ?? 'À définir',
                    lead_id: lead ?? leadId ?? undefined,
                    notes: bien ? `Bien visé : ${bien.nom}${bien.ville ? ` (${bien.ville})` : ''}.` : undefined,
                }),
            })
            const data = await res.json().catch(() => ({}))
            const xof = Number(data.amount_xof)
            if (!res.ok || !data.order_id || !Number.isInteger(xof) || xof <= 0) {
                if (__DEV__) console.warn('[Logement] commande des frais refusée', res.status, data.error)
                if (data.code === 'FRAIS_NON_FIXES') {
                    setMontant(null)
                    toast(t('Frais non fixés'), t('Les frais de dossier ne sont pas encore fixés. L’équipe vous recontacte.'))
                    return
                }
                const refus = phraseRefus(res.status === 403 && data.code !== CODE_COMPTE_SANS_EMAIL ? 0 : res.status, data.code)
                toast(t(data.code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Paiement indisponible'),
                    t(refus ?? 'Le montant à régler n’a pas pu être confirmé. Réessayez dans quelques minutes.'))
                return
            }
            setCommande({ orderId: String(data.order_id), xof, choix })
            setShowPay(true)
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        }
    }, [suivi, commande, t, formule, leadId, bien])

    /* Après le succès du widget : la commande n'est jamais annulée ; verify seul. Le dossier est ouvert par le
       SERVEUR quand il solde la commande, verify ou webhook : l'app n'en crée plus (frontend/lib/commande-apres-paiement). */
    const surPaiement = useCallback(async (transactionId: string) => {
        setShowPay(false)
        const c = commande
        if (!c) return
        const issue = issueAffichee(await conclure({ order_id: c.orderId, transaction_id: transactionId, service: 'Logement' }), transactionId)
        setCommande(null)
        setLeadId(null)
        navigation.navigate('ResultatPaiement', {
            etat: issue.etat,
            titre: issue.titre ? t(issue.titre) : undefined,
            objet: t('Frais de dossier, Logement'),
            /* Phrase du site : frontend/app/(routes)/services/logement/programme/page.tsx l.599. */
            message: issue.phrases.length
                ? issue.phrases.map(x => t(x)).join(' ')
                : t('Vos frais de constitution de dossier sont réglés. Notre équipe monte votre dossier et le transmet à notre partenaire agréé, puis vous recontacte.'),
            reference: transactionId || c.orderId,
            montant: c.xof,
            devise: 'XOF',
            actionLabel: t('Voir mes démarches'),
            actionRoute: 'Main',
            actionParams: { screen: 'Dossier' },
        })
    }, [commande, navigation, t, conclure])

    const envoyerProjet = useCallback(async () => {
        setEnvoi(true)
        try {
            /* Champs du serveur : nom, prénom, e-mail, téléphone, formule, message. Type de
               bien, ville et budget n'ont pas de colonne : ils partent dans `message`. */
            const detailProjet = [
                bien ? `Bien visé : ${bien.nom}${bien.type ? ` (${bien.type})` : ''}.` : null,
                typeBien.trim() ? `Type de bien : ${typeBien.trim()}.` : null,
                ville.trim() ? `Ville : ${ville.trim()}.` : null,
                budget.trim() ? `Budget indicatif : ${budget.trim()}.` : null,
                message.trim() || null,
            ].filter(Boolean).join(' ')
            const res = await fetchWithTimeout(`${API_BASE}/api/logements/lead`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 20000,
                body: JSON.stringify({
                    logement_id: bien?.id || undefined,
                    logement_nom: bien?.nom || undefined,
                    programme: bien?.programme || undefined,
                    nom: (profile?.nom || nom || 'Client').trim(),
                    prenom: profile?.prenom?.trim() || undefined,
                    email: (profile?.email || '').trim().toLowerCase() || undefined,
                    telephone: profile?.phone?.trim() || undefined,
                    diaspora: diaspora === true,
                    formule_souhaitee: formule ?? 'À définir',
                    message: detailProjet || undefined,
                }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.success) {
                const refus = phraseRefus(res.status, data.code)
                toast(t(data.code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Envoi impossible'), t(refus ?? 'Réessayez dans un instant.'))
                return
            }
            setLeadId(data.lead_id || null)
            setProjet(false)
            if (!tarifConnu) {
                toast(t('Demande envoyée'), t('Les frais de dossier ne sont pas encore fixés. L’équipe vous recontacte.'), 'success')
                return
            }
            if (!confirme) {
                toast(t('Tarif en cours de vérification'), t('Votre demande est enregistrée. Relancez le paiement dans un instant.'))
                return
            }
            await ouvrirPaiement(data.lead_id || null)
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }, [bien, typeBien, ville, budget, message, formule, diaspora, profile, nom, tarifConnu, confirme, t, ouvrirPaiement])

    const bouton = tarifConnu ? t('Continuer vers le paiement') : t('Envoyer ma demande')
    const manque = !formule ? t('Choisissez une formule') : diaspora === null ? t('Indiquez où vous résidez') : null
    const afficherPrix = logements.some(l => fmt(l.prix_comptant, l.devise))

    return (
        <>
            <FicheService
                titre={t('Acheter ou louer au Bénin')}
                sousTitre={t('Programme national des 20 000 logements')}
                motif="plan-f4"
                navigation={navigation}
                partage="Acheter ou louer au Bénin avec Retour Gagnant : https://www.retourgagnantbenin.bj/services/logement"
                resume={{ libelle: t('Frais de dossier'), valeur: fraisLibelle ?? (!lu ? '' : fraisIndispo ? t('Prix indisponible') : t('Frais non fixés')) }}
                action={{
                    libelle: t('Constituer mon dossier'), onPress: ouvrirProjet, chargement: enCours, desactive: fraisIndispo || !!suivi,
                    raison: suivi ? t(textesPaiementSuivi(suivi).titre) : fraisIndispo ? t('Réessayez dans un instant.') : undefined,
                }}
            >
                {suivi ? <BlocPaiementSuivi suivi={suivi} onActualiser={relire} enCours={enCours} /> : null}
                <Section titre={t('Logements disponibles')} pied={afficherPrix ? t('Le prix du logement se règle ensuite directement auprès de notre partenaire agréé.') : undefined}>
                    <Groupe>
                        {logements.length ? logements.map(l => (
                            <Ligne
                                key={l.id}
                                titre={l.nom}
                                sous={sansRepetition(l.nom, [l.type, l.programme]).join(', ') || undefined}
                                valeur={fmt(l.prix_comptant, l.devise) ?? undefined}
                                picto={l.images?.[0] ? undefined : 'maison'}
                                onPress={() => setDetail(l)}
                            />
                        )) : <Ligne type="valeur" titre={lu ? t('Aucun bien publié pour le moment') : t('Chargement')} />}
                    </Groupe>
                </Section>
                {/* frontend/app/(routes)/services/logement/page.tsx l.54 */}
                <Paragraphe>{t('Accédez aux logements économiques et sociaux du Programme national. Retour Gagnant ne vend pas les logements : nous composons votre dossier pour qu’il soit viable et rapidement accepté.')}</Paragraphe>
                <Etapes titre={t('Les étapes')} etapes={ETAPES.map(e => ({ titre: t(e.titre), desc: t(e.desc) }))} />
                <Questions titre={t('Questions fréquentes')} items={FAQ.map(f => ({ q: t(f.q), r: t(f.r) }))} />
            </FicheService>

            {/* Fiche d'un bien */}
            <Feuille
                visible={!!detail}
                onFermer={() => setDetail(null)}
                titre={detail?.nom}
                crans={['large']}
                pied={<Bouton libelle={t('Choisir ce bien')} onPress={() => { setBien(detail); setDetail(null) }} plein />}
            >
                {detail ? (
                    <View>
                        {detail.images?.[0] ? (
                            <Image source={{ uri: detail.images[0] }} style={{ height: 180, borderRadius: rayons.tuile, backgroundColor: couleurs.squelette }} resizeMode="cover" accessibilityIgnoresInvertColors />
                        ) : null}
                        <Section>
                            <Groupe>
                                {detail.type ? <Ligne type="valeur" titre={t('Type')} valeur={detail.type} /> : null}
                                {detail.programme ? <Ligne type="valeur" titre={t('Programme')} valeur={detail.programme} /> : null}
                                {detail.ville ? <Ligne type="valeur" titre={t('Ville')} valeur={detail.ville} /> : null}
                                {detail.surface_m2 ? <Ligne type="valeur" titre={t('Surface')} valeur={`${detail.surface_m2} m²`} /> : null}
                                {detail.chambres ? <Ligne type="valeur" titre={t('Chambres')} valeur={String(detail.chambres)} /> : null}
                                {fmt(detail.prix_comptant, detail.devise) ? <Ligne type="valeur" titre={t('Comptant')} valeur={fmt(detail.prix_comptant, detail.devise) ?? ''} /> : null}
                                {fmt(detail.mensualite, detail.devise) ? <Ligne type="valeur" titre={t('Mensualité')} valeur={fmt(detail.mensualite, detail.devise) ?? ''} /> : null}
                            </Groupe>
                        </Section>
                        {detail.description ? <Text style={[texte.sous, { color: couleurs.texte2, marginTop: espace.e4, paddingHorizontal: espace.e1 }]}>{detail.description}</Text> : null}
                        {detail.plan_url || detail.visite_url ? (
                            <Section>
                                <Groupe>
                                    {detail.plan_url ? <Ligne titre={t('Voir le plan')} picto="document" onPress={() => void Linking.openURL(detail.plan_url as string)} /> : null}
                                    {detail.visite_url ? <Ligne titre={t('Visite virtuelle')} picto="camera" onPress={() => void Linking.openURL(detail.visite_url as string)} /> : null}
                                </Groupe>
                            </Section>
                        ) : null}
                    </View>
                ) : null}
            </Feuille>

            {/* Mon projet : feuille unique, puis les frais de dossier */}
            <Feuille
                visible={projet}
                onFermer={() => setProjet(false)}
                titre={t('Mon projet')}
                sousTitre={tarifConnu ? t('Étape 1 sur 2 : décrire, puis payer') : t('Les frais de dossier ne sont pas encore fixés')}
                crans={['large']}
                fermable={!envoi}
                pied={<Bouton libelle={manque ?? bouton} desactive={!!manque} chargement={envoi} onPress={() => void envoyerProjet()} plein />}
            >
                {bien ? (
                    <Section titre={t('Logement choisi')}>
                        <Groupe>
                            <Ligne titre={bien.nom} sous={sansRepetition(bien.nom, [bien.type, bien.programme]).join(', ') || undefined} valeur={t('Changer')} onPress={() => { setProjet(false); setBien(null) }} />
                        </Groupe>
                    </Section>
                ) : null}
                <Section titre={t('Formule')}>
                    <Groupe role="radiogroup" libelle={t('Formule')}>
                        {FORMULES.map(f => <Ligne key={f} type="radio" titre={t(f)} coche={formule === f} onPress={() => setFormule(f)} />)}
                    </Groupe>
                </Section>
                <Section titre={t('Votre projet')}>
                    <View style={{ gap: espace.e4 }}>
                        <Champ libelle={t('Type de bien')} value={typeBien} onChangeText={setTypeBien} />
                        <Champ libelle={t('Ville souhaitée')} value={ville} onChangeText={setVille} />
                        <Champ libelle={t('Budget indicatif')} value={budget} onChangeText={setBudget} />
                        <Champ libelle={t('Message')} value={message} onChangeText={setMessage} multiline />
                    </View>
                </Section>
                {pays ? null : (
                    <Section titre={t('Résidez-vous hors du Bénin ?')}>
                        <Groupe role="radiogroup" libelle={t('Résidez-vous hors du Bénin ?')}>
                            <Ligne type="radio" titre={t('Oui')} coche={residentEtranger === true} onPress={() => setResidentEtranger(true)} />
                            <Ligne type="radio" titre={t('Non')} coche={residentEtranger === false} onPress={() => setResidentEtranger(false)} />
                        </Groupe>
                    </Section>
                )}
                <Section titre={t('Vos coordonnées')}>
                    <LigneCompte onModifier={() => { setProjet(false); navigation.navigate('EditProfil') }} />
                </Section>
            </Feuille>

            <KkiapayModal
                visible={showPay && !!commande}
                amount={String(commande?.xof ?? 0)}
                serviceName={t('Frais de dossier, Logement')}
                etape={t('Étape 2 sur 2 : payer')}
                onClose={() => setShowPay(false)}
                onTransaction={surPaiement}
                orderId={commande?.orderId}
                cible={CIBLE_LOGEMENT}
                onCancel={(initie) => { if (initie) { setCommande(null); rafraichir() } }}
            />
        </>
    )
}
