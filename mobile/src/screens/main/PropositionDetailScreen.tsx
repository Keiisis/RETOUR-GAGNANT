/* Proposition de voyage (carte-g n° 49, ge-propositions.html écran 2) : pile Compte, gabarit G1.
   Couverture photo (visuels téléversés par le conseiller, sinon la photo des séjours) puis feuille blanche : titre, dates,
   prestations (chacune gardée ou retirée par une ligne-interrupteur, rien d'imposé : tout est
   retenu au départ, comme la proposition du conseiller), total, prochaines étapes en jalons,
   conseiller joignable. « Signer et régler » ouvre la feuille unique (SignatureDevis, puis le
   paiement). Sans prestations : « Itinéraire en préparation » et « Contacter mon conseiller ».
   Prix lus à l'API à chaque ouverture (fraîcheur zéro), jamais dans le code. */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Image, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import { BarreCouverture, FondCouverture, useCouverture } from '../../components/g/Couverture'
import { Statut } from '../../components/g/Badge'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { EtatErreur, Squelette, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { type Jalon, Jalons } from '../../components/g/Jalons'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'
import { useLang } from '../../contexts/LangContext'
import { useAuth } from '../../contexts/AuthContext'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'
import { usePaiementSuivi } from '../../lib/paiement-suivi'
import { authHeaders } from '../../config/api'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { dateLongue as ecrireDate } from '../../lib/dates'
import { telechargerDocument } from '../../lib/documents'
import { toast } from '../../lib/feedback'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { formaterMontant } from '../../lib/montant'
import { envoyerOuMettreEnFile } from '../../lib/file-envois'
import { TVA_ENABLED, TVA_LABEL, ttcFromHt } from '../../lib/tax'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

const PHOTO_SEJOURS = require('../../../assets/images/sejour-zangbeto.jpg')

type Nav = NativeStackNavigationProp<RootStackParamList, 'PropositionDetail'>
type Route = RouteProp<RootStackParamList, 'PropositionDetail'>

interface Prestation {
    id: string
    type: string | null
    title: string | null
    subtitle?: string | null
    description?: string | null
    location?: string | null
    image_url?: string | null
    images?: string[]
    selling_price: number | null
    /* `client_retenu` : choix enregistré par /api/mobile/proposals/[id]/sign. */
    metadata?: { client_retenu?: boolean } | null
}
interface Conseiller { id: number; nom: string; role: string; avatar_url: string | null }
interface Proposition {
    id: string
    secret_key: string
    destination: string | null
    start_date: string | null
    end_date: string | null
    total_amount: number | null
    currency: string | null
    status: string | null
    signed_at?: string | null
    intro_title?: string | null
    intro_text?: string | null
    intro_image?: string | null
    intro_images?: string[]
    nb_voyageurs?: number | null
    conseiller?: Conseiller | null
}
interface Donnees { proposal: Proposition; prestations: Prestation[] }
interface MessageAssistant { id?: string; role: 'user' | 'assistant'; content: string }

const FAMILLES: Record<string, string> = {
    hotel: 'Hébergement', hebergement: 'Hébergement', restaurant: 'Restauration',
    activity: 'Activité', activite: 'Activité', transport: 'Transport',
}
const famille = (type: string | null) => FAMILLES[String(type || '').toLowerCase()] || 'Expérience'
const somme = (v: number | null | undefined) => (typeof v === 'number' && v > 0 ? v : 0)
const dateLongue = (iso: string | null, annee = false) => {
    if (!iso) return null
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? null : ecrireDate(d, { day: 'numeric', month: 'long', ...(annee ? { year: 'numeric' } : {}) })
}

export default function PropositionDetailScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const { proposalId } = route.params
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const { width } = useWindowDimensions()
    const hCouverture = Math.round(width * 0.78)
    const { profile } = useAuth()
    /* Donnée personnelle : clé du compte (le compte suivant ne la voit pas). */
    const cle = cleDuClient(profile?.id, `proposition:${proposalId}`)
    /* Paiement de cette proposition en vérification (DevisPaiement) : aucun second règlement. */
    const cibleSuivi = `proposition:${proposalId}`
    const { suivi, relire, confirme } = usePaiementSuivi(profile?.id, cibleSuivi)
    const memorise = etatMemorise<Donnees | null>(cle, null)
    const [donnees, setDonnees] = useState<Donnees | null>(memorise)
    const [retenues, setRetenues] = useState<Set<string>>(() => new Set((memorise?.prestations ?? []).map(p => p.id)))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [assistant, setAssistant] = useState(false)
    const [devisEnCours, setDevisEnCours] = useState(false)
    /* La barre du bas grandit avec le bloc « en vérification » : le contenu garde sa hauteur mesurée. */
    const [hauteurBarre, setHauteurBarre] = useState(140)

    const charger = useCallback(async () => {
        /* Fraîcheur zéro : la proposition porte des PRIX, le réseau est toujours interrogé. */
        const r = await avecMemoire<Donnees>(cle, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/proposals/${encodeURIComponent(proposalId)}`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.proposal) throw new Error(`HTTP ${res.status}`)
            return { proposal: json.proposal, prestations: Array.isArray(json.prestations) ? json.prestations : [] }
        }, v => {
            setDonnees(v)
            /* Devis déjà signé : on reprend la sélection signée ; sinon tout est retenu au départ. */
            const choixSigne = !!v.proposal.signed_at && v.prestations.some(p => typeof p.metadata?.client_retenu === 'boolean')
            setRetenues(new Set((choixSigne ? v.prestations.filter(p => p.metadata?.client_retenu === true) : v.prestations).map(p => p.id)))
        }, { fraicheurMs: 0 })
        setErreur(!r.ok)
        setChargement(false)
    }, [cle, proposalId])
    useEffect(() => { void charger() }, [charger])

    const prop = donnees?.proposal ?? null
    const prestations = donnees?.prestations ?? []
    const signee = !!prop?.signed_at
    /* Réglée : statut serveur, ou paiement confirmé à la relecture du verrou (commande payée par le webhook
       alors que l'app était fermée). Jamais « Régler » sur une proposition payée. */
    const reglee = prop?.status === 'paid' || !!confirme
    /* Confirmé à la relecture : la proposition est marquée réglée côté serveur (route idempotente, file de reprise). */
    useEffect(() => {
        if (!confirme) return
        void envoyerOuMettreEnFile({ chemin: '/api/ai/proposal-paid', corps: { proposal_id: proposalId }, service: 'Séjour', reference: proposalId })
    }, [confirme, proposalId])
    /* Montants dans la devise RÉELLE de la proposition. `selling_price` est HORS TAXE : le client voit le
       TTC, celui que le serveur encaisse (même taux que frontend/lib/tax). Le montant XOF encaissé reste
       celui que rend le serveur à la création de la commande (DevisPaiement, amount_xof). */
    const devise = prop?.currency || 'XOF'
    const argent = (v: number) => formaterMontant(v, devise)
    const totalHt = useMemo(() => prestations.filter(p => retenues.has(p.id)).reduce((s, p) => s + somme(p.selling_price), 0), [prestations, retenues])
    const total = ttcFromHt(totalHt, devise)

    const basculer = (id: string) => {
        if (signee) {
            toast(t('Devis signé'), t('La sélection signée ne peut plus être modifiée. Contactez votre conseiller pour l’ajuster.'))
            return
        }
        Haptics.selectionAsync().catch(() => {})
        setRetenues(prev => { const s = new Set(prev); if (s.has(id)) s.delete(id); else s.add(id); return s })
    }

    const partager = () => {
        if (!prop) return
        const lien = `${API_BASE}/p/${prop.secret_key}`
        Share.share({ message: t('Ma proposition Retour Gagnant : {u}', { u: lien }), url: lien }).catch(() => {})
    }

    /* Le devis PDF tel que le client l'a composé : seules les prestations RETENUES. */
    const telechargerDevis = async () => {
        if (!prop || devisEnCours) return
        setDevisEnCours(true)
        try {
            const r = await telechargerDocument(
                `${API_BASE}/api/proposals/${prop.id}/devis?selection=${encodeURIComponent([...retenues].join(','))}`,
                `Devis-${(prop.destination || 'sejour').replace(/\s+/g, '-')}`,
            )
            if (!r.ok) toast(t('Téléchargement impossible'), t(r.erreur || 'Réessayez dans un instant.'))
            else if (!r.partage) toast(t('Devis enregistré'), t('Le document est sur votre téléphone.'))
        } finally { setDevisEnCours(false) }
    }

    const signer = () => {
        if (!prop) return
        navigation.navigate('SignatureDevis', { proposalId: prop.id, secretKey: prop.secret_key, selection: [...retenues] })
    }
    const regler = () => {
        if (!prop) return
        navigation.navigate('DevisPaiement', { secretKey: prop.secret_key, proposalId: prop.id, selection: [...retenues] })
    }

    const photo = prop?.intro_images?.[0] || prop?.intro_image || prestations.find(p => p.images?.[0] || p.image_url)?.images?.[0] || prestations.find(p => p.image_url)?.image_url || null
    /* Sans visuel, la bande d’encre est courte : la barre s’éclaircit plus tôt. */
    const couv = useCouverture(hCouverture)
    const retour = (
        <BarreCouverture
            couv={couv}
            titre={prop?.intro_title || prop?.destination || t('Séjour Bénin')}
            claire={!chargement && !prop}
            onRetour={navigation.goBack}
            droite={surPhoto => (prop ? <BoutonRond picto="partager" libelle={t('Partager')} onPress={partager} surPhoto={surPhoto} /> : null)}
        />
    )

    if (chargement) {
        return (
            <View style={styles.ecran}>
                <View style={{ height: hCouverture, backgroundColor: couleurs.emblemeFond }} />
                <View style={styles.feuille}><Squelette largeur="70%" hauteur={28} /><Squelette largeur="45%" /><SqueletteListe n={3} /></View>
                {retour}
            </View>
        )
    }
    if (!prop) {
        return (
            <View style={[styles.ecran, { paddingTop: insets.top + 64 }]}>
                <EtatErreur phrase={t('Cette proposition ne se charge pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
                {retour}
            </View>
        )
    }

    const titre = prop.intro_title || prop.destination || t('Séjour Bénin')
    const periode = [dateLongue(prop.start_date), dateLongue(prop.end_date, true)].filter(Boolean).join(' au ')
    const voyageurs = Math.max(1, Number(prop.nb_voyageurs) || 1)
    const vide = prestations.length === 0
    const statut = reglee ? { etat: 'fait' as const, libelle: t('Réglée') }
        : suivi ? { etat: 'attente' as const, libelle: t('Paiement en vérification') }
        : signee ? { etat: 'attente' as const, libelle: t('Signée, à régler') }
            : vide ? { etat: 'attente' as const, libelle: t('En préparation') }
                : { etat: 'attente' as const, libelle: t('À signer') }
    const jalons: Jalon[] = [
        { titre: t('Demande envoyée'), detail: t('Séjour sur mesure'), etat: 'fait' },
        { titre: vide ? t('Proposition en préparation') : t('Proposition reçue'), detail: t('Hébergements, guides, expériences'), etat: vide ? 'encours' : 'fait' },
        { titre: t('Devis publié dans l’app'), detail: t('Une notification vous prévient'), etat: vide ? 'avenir' : 'fait' },
        { titre: t('Signer et régler'), detail: t('Ici même, dans Factures et devis'), etat: reglee ? 'fait' : vide ? 'avenir' : 'encours' },
    ]
    const conseiller = prop.conseiller ?? null

    return (
        <View style={styles.ecran}>
            <Animated.ScrollView onScroll={couv.onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: hauteurBarre + espace.e4 }} showsVerticalScrollIndicator={false}>
                <View style={{ height: hCouverture, backgroundColor: couleurs.emblemeFond, overflow: 'hidden' }}>
                    <FondCouverture couv={couv}><Image source={photo ? { uri: photo } : PHOTO_SEJOURS} style={{ position: 'absolute', top: 0, left: 0, width, height: hCouverture }} resizeMode="cover" accessible={!!photo} accessibilityLabel={photo ? titre : undefined} /></FondCouverture>
                </View>
                <View style={styles.feuille}>
                    <Text textBreakStrategy="balanced" style={[texte.grandTitre, styles.encre]} accessibilityRole="header">{titre}</Text>
                    <Text style={[texte.sous, styles.gris]}>
                        {periode || t('Dates à confirmer avec votre conseiller')}{voyageurs > 1 ? `, ${voyageurs} ${t('voyageurs')}` : ''}
                    </Text>
                    <Statut etat={statut.etat} libelle={statut.libelle} />
                    {prop.intro_text ? <Text style={[texte.corps, styles.encre, styles.intro]}>{prop.intro_text}</Text> : null}
                </View>

                {vide ? (
                    <Section titre={t('Itinéraire en préparation')}>
                        <Text style={[texte.corps, styles.encre, styles.phrase]}>{t('Votre conseiller affine actuellement la sélection de vos hébergements, guides et expériences au Bénin.')}</Text>
                    </Section>
                ) : (
                    <Section titre={t('Prestations')} pied={signee ? t('La sélection signée ne peut plus être modifiée.') : t('Retirez ce que vous ne souhaitez pas : le total suit.')}>
                        <Groupe>
                            {prestations.map(p => {
                                const prix = argent(somme(p.selling_price)) ?? t('Prix indisponible')
                                const lieu = [t(famille(p.type)), p.location].filter(Boolean).join(', ')
                                return (
                                    <Ligne
                                        key={p.id}
                                        type={signee ? 'valeur' : 'interrupteur'}
                                        coche={retenues.has(p.id)}
                                        titre={p.title || t(famille(p.type))}
                                        sous={`${lieu} · ${prix}`}
                                        onPress={signee ? undefined : () => basculer(p.id)}
                                        accessibilityLabel={`${p.title || t(famille(p.type))}, ${lieu}, ${prix}`}
                                    />
                                )
                            })}
                            {TVA_ENABLED ? <Ligne type="valeur" titre={t('Total HT')} valeur={argent(totalHt) ?? t('Montant à préciser')} /> : null}
                            {TVA_ENABLED ? <Ligne type="valeur" titre={t(TVA_LABEL)} valeur={argent(total - totalHt) ?? ''} /> : null}
                            <Ligne type="valeur" titre={TVA_ENABLED ? t('Total TTC') : t('Total retenu')} valeur={argent(total) ?? t('Montant à préciser')} />
                        </Groupe>
                    </Section>
                )}

                <Section titre={t('Où en est votre séjour')}>
                    <Jalons jalons={jalons} />
                </Section>

                <Section titre={conseiller?.role || t('Conseiller séjour diaspora')}>
                    <Groupe>
                        <Ligne
                            titre={conseiller?.nom || t('Votre conseiller')}
                            sous={t('Poser une question sur ce séjour')}
                            picto="bulle"
                            onPress={() => setAssistant(true)}
                        />
                        {!vide ? <Ligne titre={t('Télécharger le devis')} sous={t('PDF de votre sélection')} picto="telecharger" onPress={() => void telechargerDevis()} desactive={devisEnCours} /> : null}
                    </Groupe>
                </Section>
            </Animated.ScrollView>

            {retour}

            {/* `key` : sans elle, React recycle une vue de l'écran de chargement et `onLayout` n'est pas rappelé. */}
            <View key="barre" onLayout={e => setHauteurBarre(e.nativeEvent.layout.height)} style={[styles.barre, { paddingBottom: Math.max(insets.bottom, espace.e3) + espace.e2 }]}>
                {vide ? (
                    <Bouton libelle={t('Contacter mon conseiller')} picto="bulle" onPress={() => allerOnglet(navigation, 'Messages')} plein />
                ) : reglee ? (
                    <Bouton libelle={t('Contacter mon conseiller')} variante="tonal" onPress={() => allerOnglet(navigation, 'Messages')} plein />
                ) : suivi ? (
                    <BlocPaiementSuivi suivi={suivi} onActualiser={relire} />
                ) : signee ? (
                    <Bouton libelle={`${t('Régler')} ${argent(total) ?? ''}`.trim()} onPress={regler} plein />
                ) : (
                    <Bouton
                        libelle={t('Signer et régler')}
                        onPress={signer}
                        desactive={retenues.size === 0}
                        raison={t('Gardez au moins une prestation pour signer.')}
                        note={argent(total) ? `${TVA_ENABLED ? t('Total TTC') : t('Total retenu')} : ${argent(total)}` : undefined}
                        plein
                    />
                )}
            </View>

            <FeuilleConseiller visible={assistant} onFermer={() => setAssistant(false)} proposalId={prop.id} nom={conseiller?.nom || t('Votre conseiller')} />
        </View>
    )
}

/* Questions sur la proposition : l'assistant de l'agence ne connaît que les prestations réelles
   de cette proposition (route /api/mobile/proposals/[id]/assistant), il n'invente aucun tarif. */
function FeuilleConseiller({ visible, onFermer, proposalId, nom }: { visible: boolean; onFermer: () => void; proposalId: string; nom: string }) {
    const { t } = useLang()
    const [messages, setMessages] = useState<MessageAssistant[]>([])
    const [question, setQuestion] = useState('')
    const [envoi, setEnvoi] = useState(false)

    useEffect(() => {
        if (!visible) return
        let vivant = true
        ;(async () => {
            try {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/proposals/${proposalId}/assistant`, { headers: { ...(await authHeaders()) }, timeoutMs: 12000 })
                const json = await res.json().catch(() => ({}))
                if (vivant && Array.isArray(json.messages)) setMessages(json.messages)
            } catch { /* le fil s'ouvre vide, ce n'est pas bloquant */ }
        })()
        return () => { vivant = false }
    }, [visible, proposalId])

    const demander = async (q0?: string) => {
        const q = (q0 ?? question).trim()
        if (!q || envoi) return
        setQuestion('')
        setMessages(m => [...m, { role: 'user', content: q }])
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/proposals/${proposalId}/assistant`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, timeoutMs: 30000,
                body: JSON.stringify({ question: q }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.reponse) throw new Error(`HTTP ${res.status} ${json.error ?? ''}`)
            setMessages(m => [...m, { role: 'assistant', content: String(json.reponse) }])
        } catch (e) {
            if (__DEV__) console.warn('[Proposition] conseiller', e)
            toast(t('Réponse indisponible'), t('Réessayez dans un instant.'))
        } finally { setEnvoi(false) }
    }

    const SUGGESTIONS = ['Que comprend exactement ce séjour\u00a0?', 'Puis-je modifier les dates\u00a0?', 'Comment se règle le devis\u00a0?']

    return (
        <Feuille
            visible={visible}
            onFermer={onFermer}
            titre={nom}
            sousTitre={t('Questions sur cette proposition')}
            crans={['large']}
            pied={
                /* La feuille remonte d'elle-même au-dessus du clavier (Feuille). */
                <View style={styles.compo}>
                    <TextInput
                        value={question}
                        onChangeText={setQuestion}
                        placeholder={t('Votre question')}
                        placeholderTextColor={couleurs.texte2}
                        accessibilityLabel={t('Votre question')}
                        multiline
                        maxLength={600}
                        style={[texte.corps, styles.saisie]}
                    />
                    <BoutonRond picto="envoyer" libelle={t('Envoyer')} onPress={() => void demander()} couleur={question.trim() ? couleurs.actionTexte : couleurs.texte3} />
                </View>
            }
        >
            {messages.length === 0 ? (
                <View style={styles.suggestions}>
                    <Text style={[texte.sous, styles.gris]}>{t('Prix, lieux, ce qui est compris : posez votre question sur cette proposition.')}</Text>
                    {SUGGESTIONS.map(s => <Bouton key={s} libelle={t(s)} variante="neutre" onPress={() => void demander(t(s))} />)}
                </View>
            ) : (
                <View style={styles.fil}>
                    {messages.map((m, i) => (
                        <View key={m.id || `${m.role}-${i}`} style={[styles.bulle, m.role === 'user' ? styles.bulleMoi : styles.bulleAgence]}>
                            <Text style={[texte.corps, { color: m.role === 'user' ? couleurs.surEncre : couleurs.texte }]}>{m.content}</Text>
                        </View>
                    ))}
                    {envoi ? (
                        <View style={[styles.bulle, styles.bulleAgence]} accessibilityLabel={t('Réponse en cours')}>
                            <Picto name="points" size={20} color={couleurs.texte2} />
                        </View>
                    ) : null}
                </View>
            )}
        </Feuille>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    feuille: {
        marginTop: -rayons.feuille, backgroundColor: couleurs.fond, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille,
        paddingHorizontal: espace.marge + 4, paddingTop: espace.e6, gap: espace.e2,
    },
    intro: { marginTop: espace.e2 },
    phrase: { paddingHorizontal: espace.e1 },
    barre: {
        position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: espace.marge, paddingTop: espace.e3,
        backgroundColor: couleurs.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: couleurs.filet,
    },
    suggestions: { gap: espace.e3, paddingTop: espace.e2 },
    fil: { gap: espace.e2, paddingTop: espace.e2 },
    bulle: { maxWidth: '85%', borderRadius: 20, paddingHorizontal: espace.e4, paddingVertical: espace.e3 },
    bulleMoi: { alignSelf: 'flex-end', backgroundColor: couleurs.bulleMoi },
    bulleAgence: { alignSelf: 'flex-start', backgroundColor: couleurs.bulleAgence },
    compo: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e2 },
    saisie: {
        flex: 1, minHeight: 48, maxHeight: 120, color: couleurs.texte, borderRadius: 24, borderWidth: 1, borderColor: couleurs.contour,
        paddingHorizontal: espace.e4, paddingVertical: espace.e3,
    },
})
