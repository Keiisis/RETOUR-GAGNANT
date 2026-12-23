/* Consultation du Fa & Racines (g-services\gs-fa.html).
   Fiche (couverture graphique + article) puis feuille « Réservation » :
   « Étape 1 sur 2 : choisir, puis payer » ; l'étape 2 est la feuille de paiement
   du canon (KkiapayModal). Seul service payable depuis sa fiche (lib/service-mode.ts).
   Consomme /api/fa-priests (annuaire, facultatif), /api/services/fa-checkout
   (commande serveur), Kkiapay, /api/checkout/verify : LOGIQUE inchangée.
   PRIX : lus à /api/services/consultation-fa-racines (pricing_options), jamais
   écrits dans le code. Sans lecture : « Prix indisponible », pas de bouton Payer.
   Le dessin de couverture (opèlè, signe Gbe Medji) reste en attente de
   validation par l'équipe RGB. */

import React, { useCallback, useEffect, useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { toast } from '../../lib/feedback'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Feuille } from '../../components/g/Feuille'
import { FicheService, LigneCompte, Paragraphe, Questions } from '../../components/g/FicheService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { issueAffichee, textesPaiementSuivi, usePaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'
import { CODE_COMPTE_SANS_EMAIL, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { authHeaders } from '../../config/api'
import { avecMemoire, etatMemorise } from '../../lib/memoire'
import { couleurs, espace, polices, texte } from '../../config/theme'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const CIBLE_FA = 'service:fa'

interface Priest {
    id: string; nom: string; prenom: string; titre?: string | null; localisation?: string | null; bio?: string | null; photo_url?: string | null
    prestations?: { label: string; description?: string; price?: string }[] | null
    certifications?: { label: string; issuer?: string; year?: string }[] | null
    langues?: string[] | null; experience_ans?: number | null
    rating_avg?: number; rating_count?: number
    reviews?: { author_name: string; rating: number; comment: string | null }[]
}
const nomPretre = (p: Priest) => `${p.prenom} ${p.nom}`.trim()

/** Photo du prêtre, ou ses initiales. */
function Portrait({ p, taille }: { p: Priest; taille: number }) {
    const forme = { width: taille, height: taille, borderRadius: taille / 2 }
    return p.photo_url
        ? <Image source={{ uri: p.photo_url }} style={[styles.portrait, forme]} accessibilityIgnoresInvertColors />
        : <View style={[styles.portrait, forme]}><Text style={styles.initiales} allowFontScaling={false}>{`${p.prenom.charAt(0)}${p.nom.charAt(0)}`.toUpperCase()}</Text></View>
}
interface PricingOption { label: string; price: string }
type Mode = 'presentiel' | 'visio'
interface Annuaire { priests: Priest[]; prices: { presentiel?: string; visio?: string } }

/* Texte de la page web (frontend/lib/content/fa.ts, DEFAULT_FA). */
const FORMULES: { cle: Mode; titre: string; desc: string }[] = [
    { cle: 'presentiel', titre: 'Présentiel', desc: 'Accueil, rendez-vous avec le prêtre, hôtel, change' },
    { cle: 'visio', titre: 'Visio', desc: 'Assistance et veille à distance de bout en bout' },
]

const FAQ = [
    { q: 'Quelle est la différence entre présentiel et visio ?', r: 'En présentiel, nous organisons toute votre venue (accueil, RDV, hôtel, change). En visio, nous assurons la liaison avec le Bokonon et une veille technique pendant la séance.' },
    { q: 'Comment garantissez-vous le sérieux du prêtre ?', r: "Nous ne travaillons qu’avec des Bokonon reconnus et expérimentés, et un accord de mise en relation encadre la procédure." },
    { q: 'Dans quelle langue se déroule la consultation ?', r: "La séance est accompagnée pour lever la barrière de la langue ; nous vous précisons les modalités lors de l’organisation." },
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function FaScreen({ navigation }: { navigation: any }) {
    const { profile } = useAuth()
    const { t } = useLang()

    const memorise = etatMemorise<Annuaire>('fa-annuaire-tarifs', { priests: [], prices: {} })
    const [priests, setPriests] = useState<Priest[]>(memorise.priests)
    const [prices, setPrices] = useState<Annuaire['prices']>(memorise.prices)
    const [lu, setLu] = useState(false)
    const [horsLigne, setHorsLigne] = useState(false)

    const [ouvert, setOuvert] = useState(false)
    const [mode, setMode] = useState<Mode | null>(null)
    const [pretre, setPretre] = useState<Priest | null>(null)
    const [pretresOuverts, setPretresOuverts] = useState(false)
    const [fiche, setFiche] = useState<Priest | null>(null)
    const [telephone, setTelephone] = useState('')
    const [clause, setClause] = useState(false)
    const [envoi, setEnvoi] = useState(false)
    const [payAmount, setPayAmount] = useState('')
    const [pendingOrder, setPendingOrder] = useState<string | null>(null)
    const [showPay, setShowPay] = useState(false)
    /* Paiement Fa en vérification : aucune nouvelle réservation payante tant que le serveur n'a pas tranché. */
    const { suivi, relire, rafraichir, conclure, enCours } = usePaiementSuivi(profile?.id, CIBLE_FA)

    /* Annuaire ET tarifs. Peints depuis la dernière version connue, mais le réseau
       est TOUJOURS interrogé (fraîcheur 0) : un prix gardé en cache ne fait jamais
       autorité. Le serveur recalcule de toute façon le montant à l'encaissement. */
    useEffect(() => {
        let vivant = true
        void avecMemoire<Annuaire>(
            'fa-annuaire-tarifs',
            async () => {
                const [pRes, sRes] = await Promise.all([
                    fetchWithTimeout(`${API_BASE}/api/fa-priests`, { timeoutMs: 15000 }).catch(() => null),
                    fetchWithTimeout(`${API_BASE}/api/services/consultation-fa-racines`, { timeoutMs: 15000 }),
                ])
                if (!sRes.ok) throw new Error(`HTTP ${sRes.status}`)
                const pData = pRes?.ok ? await pRes.json().catch(() => ({ priests: [] })) : { priests: [] }
                const liste: Priest[] = Array.isArray(pData.priests) ? pData.priests : []
                const sData = await sRes.json().catch(() => ({}))
                const svc = sData?.service || sData || {}
                const opts: PricingOption[] = svc.pricing_options || []
                const chercher = (mots: string[]) => opts.find(o => mots.some(m => (o.label || '').toLowerCase().includes(m)))?.price
                let presentiel = chercher(['présentiel', 'presentiel', 'sur place', 'in-person', 'in person'])
                let visio = chercher(['visio', 'distance', 'video', 'vidéo', 'ligne'])
                if (!presentiel || !visio) {
                    const ligne: string = svc.price_display || svc.price || ''
                    for (const part of ligne.split(/[·|,;]/)) {
                        const bas = part.toLowerCase()
                        const montant = part.replace(/^[^0-9]*/, '').trim()
                        if (!montant) continue
                        if (!presentiel && /présentiel|presentiel|sur place|in-person|in person/.test(bas)) presentiel = montant
                        if (!visio && /visio|distance|video|vidéo|ligne/.test(bas)) visio = montant
                    }
                }
                return { priests: liste, prices: { presentiel, visio } }
            },
            (v) => { if (vivant) { setPriests(v.priests); setPrices(v.prices); setLu(true); setHorsLigne(false) } },
            { fraicheurMs: 0 },
        ).then(r => { if (vivant && !r.ok) setHorsLigne(true) })
        return () => { vivant = false }
    }, [])

    const prixMode = (m: Mode) => prices[m]
    const prixIndispo = t('Prix indisponible')
    /* « À partir de » = la formule la moins chère des deux (montant lu, jamais écrit ici). */
    const chiffre = (p: string) => Number(p.replace(/\D/g, '')) || Infinity
    const lus = [prices.presentiel, prices.visio].filter((p): p is string => !!p)
    const aPartirDe = lus.length ? lus.reduce((min, p) => (chiffre(p) < chiffre(min) ? p : min)) : undefined
    const sansPrix = (lu || horsLigne) && !aPartirDe

    const ouvrir = useCallback((choisi?: Priest) => {
        setMode(null); setPretre(choisi ?? null); setPretresOuverts(false); setClause(false)
        setTelephone(profile?.phone || '')
        setOuvert(true)
    }, [profile])

    const nom = `${profile?.prenom || ''} ${profile?.nom || ''}`.trim()
    const manque = !mode ? t('Choisissez une formule')
        : !prixMode(mode) ? t('Prix indisponible pour cette formule')
            : telephone.trim().length < 6 ? t('Indiquez votre téléphone')
                : !clause ? t('Acceptez la clause pour continuer') : null

    const continuer = useCallback(async () => {
        if (!mode) return
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/services/fa-checkout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 20000,
                body: JSON.stringify({
                    mode,
                    priest_id: pretre?.id || null,
                    customer_name: nom,
                    customer_email: (profile?.email || '').trim().toLowerCase(),
                    customer_phone: telephone.trim(),
                    clause_accepted: true,
                    payment_method: 'kkiapay',
                }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.success) {
                if (__DEV__) console.warn('[Fa] réservation refusée', res.status, data.error)
                const refus = phraseRefus(res.status, data.code)
                toast(t(data.code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Réservation impossible'), refus ? t(refus) : t('Réessayez dans un instant.'))
                return
            }
            /* Montant XOF du SERVEUR uniquement ; absent → pas de paiement. */
            const xof = Number(data.amount_xof)
            if (!Number.isFinite(xof) || xof <= 0) {
                toast(t('Montant indisponible'), t('Le montant à régler n’a pas pu être confirmé. Réessayez dans quelques minutes.'))
                return
            }
            setPendingOrder(String(data.order_id))
            setPayAmount(`${Math.round(xof)} FCFA`)
            setOuvert(false)
            setShowPay(true)
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }, [mode, pretre, nom, profile, telephone, t])

    /* Après le succès du widget : la commande n'est jamais annulée ; verify seul. Le dossier (formule, prêtre,
       créneau relus dans la commande) est ouvert par le SERVEUR quand il solde la commande, verify ou
       webhook : l'app n'en crée plus (frontend/lib/commande-apres-paiement). */
    const surPaiement = useCallback(async (txId: string) => {
        setShowPay(false)
        const oid = pendingOrder
        if (!oid) return
        const issue = issueAffichee(await conclure({ order_id: oid, transaction_id: txId, service: 'Consultation Fa' }), txId)
        setPendingOrder(null)
        navigation.navigate('ResultatPaiement', {
            etat: issue.etat,
            titre: issue.titre ? t(issue.titre) : undefined,
            objet: t('Consultation Fa & Racines'),
            message: issue.phrases.length
                ? issue.phrases.map(x => t(x)).join(' ')
                : t('Notre équipe vous contactera pour fixer le rendez-vous. Une facture vous a été envoyée par e-mail.'),
            reference: txId || oid,
            actionLabel: t('Voir mes démarches'),
            actionRoute: 'Main',
            actionParams: { screen: 'Dossier' },
        })
    }, [pendingOrder, navigation, t, conclure])

    return (
        <>
            <FicheService
                titre={t('Consultation du Fa')}
                sousTitre={t('Rencontrez un Bokonon : la sagesse du Fa, dans un cadre organisé')}
                motif="opele"
                navigation={navigation}
                partage="Consultez un prêtre du Fa avec Retour Gagnant : https://www.retourgagnantbenin.bj/services/consultation-fa-racines"
                resume={{ libelle: t('À partir de'), valeur: aPartirDe ?? (lu || horsLigne ? prixIndispo : '') }}
                action={{
                    libelle: t('Réserver ma consultation'),
                    onPress: () => ouvrir(),
                    chargement: enCours,
                    desactive: sansPrix || !!suivi,
                    raison: suivi ? t(textesPaiementSuivi(suivi).titre) : sansPrix ? prixIndispo : undefined,
                }}
            >
                {suivi ? <BlocPaiementSuivi suivi={suivi} onActualiser={relire} enCours={enCours} /> : null}
                <Paragraphe>{t("Le Fa est l’un des plus anciens systèmes de sagesse d’Afrique de l’Ouest, inscrit au patrimoine culturel immatériel de l’humanité. Nous vous mettons en relation avec un prêtre du Fa reconnu, en présentiel au Bénin ou en visioconférence.")}</Paragraphe>
                <Section titre={t('Formules')}>
                    <Groupe>
                        {FORMULES.map(f => (
                            <Ligne key={f.cle} type="valeur" titre={t(f.titre)} sous={t(f.desc)} valeur={prixMode(f.cle) ?? (lu || horsLigne ? prixIndispo : undefined)} />
                        ))}
                    </Groupe>
                </Section>
                {priests.length ? (
                    <Section titre={t('Les prêtres du Fa')}>
                        <Groupe>
                            {priests.map(p => (
                                <Ligne
                                    key={p.id}
                                    titre={nomPretre(p)}
                                    sous={[p.titre, p.localisation].filter(Boolean).join(', ') || undefined}
                                    droite={<Portrait p={p} taille={48} />}
                                    onPress={() => setFiche(p)}
                                />
                            ))}
                        </Groupe>
                    </Section>
                ) : null}
                <Questions titre={t('Questions fréquentes')} items={FAQ.map(f => ({ q: t(f.q), r: t(f.r) }))} />
            </FicheService>

            <Feuille
                visible={!!fiche}
                onFermer={() => setFiche(null)}
                titre={fiche ? nomPretre(fiche) : undefined}
                sousTitre={[fiche?.titre, fiche?.localisation].filter(Boolean).join(', ') || undefined}
                crans={['large']}
                pied={fiche && !sansPrix && !suivi
                    ? <Bouton libelle={t('Réserver avec {nom}', { nom: fiche.prenom })} onPress={() => { const p = fiche; setFiche(null); ouvrir(p) }} plein />
                    : undefined}
            >
                {fiche ? (
                    <>
                        <View style={styles.tete}><Portrait p={fiche} taille={112} /></View>
                        {fiche.bio ? <Text style={[texte.corps, styles.bio]}>{fiche.bio}</Text> : null}
                        {fiche.experience_ans || fiche.langues?.length || fiche.rating_count ? (
                            <Section>
                                <Groupe>
                                    {fiche.experience_ans ? <Ligne type="valeur" titre={t('Expérience')} valeur={t('{n} ans', { n: String(fiche.experience_ans) })} /> : null}
                                    {fiche.langues?.length ? <Ligne type="valeur" titre={t('Langues')} valeur={fiche.langues.join(', ')} /> : null}
                                    {fiche.rating_count ? <Ligne type="valeur" titre={t('Avis')} valeur={`${String(fiche.rating_avg).replace('.', ',')} / 5 (${fiche.rating_count})`} /> : null}
                                </Groupe>
                            </Section>
                        ) : null}
                        {fiche.prestations?.length ? (
                            <Section titre={t('Prestations')}>
                                <Groupe>{fiche.prestations.map((x, i) => <Ligne key={i} type="valeur" titre={x.label} sous={x.description || undefined} valeur={x.price || undefined} />)}</Groupe>
                            </Section>
                        ) : null}
                        {fiche.certifications?.length ? (
                            <Section titre={t('Reconnaissances')}>
                                <Groupe>{fiche.certifications.map((x, i) => <Ligne key={i} type="valeur" titre={x.label} sous={[x.issuer, x.year].filter(Boolean).join(', ') || undefined} />)}</Groupe>
                            </Section>
                        ) : null}
                        {fiche.reviews?.some(r => r.comment) ? (
                            <Section titre={t('Avis de clients')}>
                                <Groupe>{fiche.reviews.filter(r => r.comment).slice(0, 5).map((r, i) => <Ligne key={i} type="valeur" titre={`${r.author_name}, ${r.rating} / 5`} sous={r.comment ?? undefined} />)}</Groupe>
                            </Section>
                        ) : null}
                    </>
                ) : null}
            </Feuille>

            <Feuille
                visible={ouvert}
                onFermer={() => setOuvert(false)}
                titre={t('Réservation')}
                sousTitre={t('Étape 1 sur 2 : choisir, puis payer')}
                crans={['large']}
                fermable={!envoi}
                pied={<Bouton libelle={manque ?? t('Continuer vers le paiement')} desactive={!!manque} chargement={envoi} onPress={() => void continuer()} plein />}
            >
                <Section titre={t('Formule')}>
                    <Groupe role="radiogroup" libelle={t('Formule')}>
                        {FORMULES.map(f => (
                            <Ligne key={f.cle} type="radio" titre={t(f.titre)} valeur={prixMode(f.cle) ?? prixIndispo} coche={mode === f.cle} onPress={() => setMode(f.cle)} />
                        ))}
                    </Groupe>
                </Section>
                {priests.length ? (
                    <Section titre={t('Prêtre')} pied={t('Facultatif : sans choix, l’équipe vous oriente vers le prêtre le plus adapté')}>
                        <Groupe>
                            <Ligne
                                titre={pretre ? `${pretre.prenom} ${pretre.nom}` : t('Choisir un prêtre')}
                                sous={pretre?.localisation ?? undefined}
                                onPress={() => setPretresOuverts(o => !o)}
                            />
                        </Groupe>
                        {pretresOuverts ? (
                            <View style={{ marginTop: espace.e2 }}>
                                <Groupe role="radiogroup" libelle={t('Prêtre')}>
                                    {priests.map(p => (
                                        <Ligne key={p.id} type="radio" titre={`${p.prenom} ${p.nom}`} sous={p.localisation ?? undefined} coche={pretre?.id === p.id} onPress={() => { setPretre(p); setPretresOuverts(false) }} />
                                    ))}
                                </Groupe>
                            </View>
                        ) : null}
                    </Section>
                ) : null}
                <Section titre={t('Vos coordonnées')}>
                    <LigneCompte onModifier={() => { setOuvert(false); navigation.navigate('EditProfil') }} />
                    {!profile?.phone ? (
                        <View style={{ marginTop: espace.e3 }}>
                            <Champ libelle={t('Téléphone ou WhatsApp (obligatoire)')} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" autoComplete="tel" />
                        </View>
                    ) : null}
                </Section>
                <Section>
                    <Groupe>
                        <Ligne
                            type="interrupteur"
                            titre={t('J’accepte la clause de mise en relation')}
                            sous={t('Retour Gagnant facilite le contact avec le prêtre et n’est pas responsable du contenu spirituel de la consultation.')}
                            coche={clause}
                            onPress={() => setClause(c => !c)}
                        />
                    </Groupe>
                </Section>
            </Feuille>

            <KkiapayModal
                visible={showPay}
                amount={payAmount}
                serviceName={t('Consultation Fa & Racines')}
                etape={t('Étape 2 sur 2 : payer')}
                onClose={() => setShowPay(false)}
                onTransaction={surPaiement}
                orderId={pendingOrder}
                cible={CIBLE_FA}
                onCancel={(initie) => { if (initie) { setPendingOrder(null); rafraichir() } }}
            />
        </>
    )
}

const styles = StyleSheet.create({
    portrait: { backgroundColor: couleurs.avatarFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    initiales: { fontFamily: polices.fort, fontSize: 16, color: couleurs.texte },
    tete: { alignItems: 'center', paddingVertical: espace.e3 },
    bio: { color: couleurs.texte },
})
