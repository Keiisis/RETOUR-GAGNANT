/* Ablawa, l'assistante (carte-g n° 52, ge-ablawa.html) : pile Messages, gabarit G7.
   Barre : retour, identité au centre (rond jaune « A » + nom écrit, comme dans Messages),
   rond téléphone « Parler à un conseiller ». La voix d'Ablawa s'écrit en prose pleine largeur,
   sans bulle ; la question du client en bulle. Suggestions en puces au-dessus du champ, elles
   disparaissent dès la première question. « Ablawa réfléchit… » en texte fixe. Question non
   partie : la bulle reste, marquée « Non envoyé », avec « Réessayer » ou « Écrire à l'équipe ».
   Le fil vit sur le téléphone (MMKV) et repart avec chaque question (route /api/mobile/ablawa).
   Aucun nom de fournisseur. */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Picto } from '../../components/g/Picto'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, polices, rayons, texte } from '../../config/theme'
import { fetchWithTimeout } from '../../lib/fetch'
import { cleDuClient, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
/** Ce qu'on renvoie au serveur pour qu'elle garde le fil. */
const MAX_HISTORIQUE = 12

type Nav = NativeStackNavigationProp<RootStackParamList, 'Ablawa'>
interface Tour { id: string; role: 'user' | 'assistant'; content: string; at: string; echec?: boolean }

const AMORCES = [
    'Comment obtenir la nationalité béninoise ?',
    'Où en est mon dossier ?',
    'Quels documents dois-je préparer ?',
]

export default function AblawaScreen({ navigation }: { navigation: Nav }) {
    const insets = useSafeAreaInsets()
    const { t, lang } = useLang()
    const { profile } = useAuth()
    const cleFil = cleDuClient(profile?.id, 'ablawa-fil')
    const [tours, setTours] = useState<Tour[]>(() => etatMemorise<Tour[]>(cleFil, []))
    const [question, setQuestion] = useState('')
    const [envoi, setEnvoi] = useState(false)
    const [avis, setAvis] = useState<string | null>(null)
    const liste = useRef<FlatList<Tour>>(null)

    useEffect(() => { ecrireMemoire(cleFil, tours.slice(-60)) }, [tours, cleFil])
    const versLeBas = useCallback(() => requestAnimationFrame(() => liste.current?.scrollToEnd({ animated: true })), [])

    const envoyer = useCallback(async (q: string, reprise?: string) => {
        if (!q || envoi) return
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
        setEnvoi(true)
        setAvis(null)
        const id = reprise ?? `u-${Date.now()}`
        /* L'historique ENVOYÉ n'inclut pas la question du moment, ni les questions non parties. */
        const historique = tours.filter(x => !x.echec && x.id !== id).slice(-MAX_HISTORIQUE).map(x => ({ role: x.role, content: x.content }))
        setTours(prev => reprise
            ? prev.map(x => (x.id === id ? { ...x, echec: false } : x))
            : [...prev, { id, role: 'user', content: q, at: new Date().toISOString() }])
        versLeBas()
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/ablawa`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 30000,
                body: JSON.stringify({ question: q, historique, langue: lang }),
            })
            const json = await res.json().catch(() => ({}))
            const dit = String(json?.reponse || json?.repli || '').trim()
            if (!dit) {
                /* La phrase dit ce qui s'est passé : session, saturation ou panne n'ont pas le même visage. */
                setAvis(res.status === 401 ? t('Session expirée. Reconnectez-vous.')
                    : res.status === 429 ? t('Trop de questions d’un coup. Laissez-lui un instant.')
                        : t('Ablawa n’a pas pu répondre. Réessayez, ou écrivez à l’équipe.'))
                setTours(prev => prev.map(x => (x.id === id ? { ...x, echec: true } : x)))
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
                return
            }
            setTours(prev => [...prev, { id: `a-${Date.now()}`, role: 'assistant', content: dit, at: new Date().toISOString() }])
            versLeBas()
        } catch {
            setAvis(t('Votre question n’est pas partie. Réessayez, ou écrivez à l’équipe.'))
            setTours(prev => prev.map(x => (x.id === id ? { ...x, echec: true } : x)))
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
        } finally {
            setEnvoi(false)
        }
    }, [envoi, tours, lang, t, versLeBas])

    const demander = (texteQ?: string) => {
        const q = (texteQ ?? question).trim()
        if (!q) return
        setQuestion('')
        void envoyer(q)
    }
    const dernierEchec = [...tours].reverse().find(x => x.echec)

    const rendu = ({ item }: { item: Tour }) => {
        if (item.role === 'assistant') {
            return (
                <View style={styles.prose} accessible accessibilityLabel={`${t('Ablawa')} : ${item.content}`}>
                    <Text style={[texte.corps, styles.encre]} selectable>{item.content}</Text>
                </View>
            )
        }
        return (
            <View style={styles.rangMoi}>
                <View style={[styles.bulleMoi, item.echec && styles.bulleEchec]}>
                    <Text style={[texte.corps, styles.surEncre]} selectable>{item.content}</Text>
                </View>
                {item.echec ? (
                    <View style={styles.nonEnvoye} accessible accessibilityLabel={t('Non envoyé')}>
                        <View style={styles.exclamation}><Text style={styles.exclamationTexte} allowFontScaling={false}>!</Text></View>
                        <Text style={[texte.note, styles.erreur]}>{t('Non envoyé')}</Text>
                    </View>
                ) : null}
                {item.echec && item === dernierEchec && avis ? (
                    <View style={styles.avis} accessibilityRole="alert">
                        <Text style={[texte.corpsFort, styles.encre]}>{t('Connexion interrompue')}</Text>
                        <Text style={[texte.sous, styles.gris]}>{avis}</Text>
                        <View style={styles.avisActions}>
                            <Bouton libelle={t('Réessayer')} onPress={() => void envoyer(item.content, item.id)} />
                            <Bouton libelle={t('Écrire à l’équipe')} variante="texte" onPress={() => allerOnglet(navigation, 'Messages')} />
                        </View>
                    </View>
                ) : null}
            </View>
        )
    }

    return (
        <KeyboardAvoidingView style={styles.ecran} behavior="padding">
            <View style={[styles.barre, { paddingTop: insets.top }]}>
                <BoutonRond picto="retour-and" libelle={t('Retour')} onPress={navigation.goBack} />
                <View style={styles.identite} accessible accessibilityRole="header" accessibilityLabel={t('Ablawa')}>
                    <View style={styles.rondA}><Text style={styles.lettreA} allowFontScaling={false}>A</Text></View>
                    <Text style={[texte.corpsFort, styles.encre]}>{t('Ablawa')}</Text>
                </View>
                <BoutonRond picto="telephone" libelle={t('Parler à un conseiller')} onPress={() => navigation.navigate('Call', { sujet: t('Question posée à Ablawa') })} />
            </View>

            <FlatList
                ref={liste}
                data={tours}
                keyExtractor={x => x.id}
                renderItem={rendu}
                contentContainerStyle={styles.fil}
                onContentSizeChange={versLeBas}
                keyboardShouldPersistTaps="handled"
                ListHeaderComponent={
                    <View style={styles.accueil}>
                        <Text style={[texte.titreFort, styles.encre]}>{t('Bonjour, je suis Ablawa')}</Text>
                        <Text style={[texte.note, styles.gris]}>{t('Assistante, répond tout de suite')}</Text>
                        <Text style={[texte.corps, styles.encre, styles.accueilTexte]}>
                            {t('Posez-moi vos questions sur la nationalité, la recherche ancestrale, le logement, vos dossiers : je réponds tout de suite. Pour un litige ou un dossier bloqué, je vous passe l’équipe.')}
                        </Text>
                    </View>
                }
                ListFooterComponent={envoi ? <Text style={[texte.sous, styles.gris, styles.prose]} accessibilityLiveRegion="polite">{t('Ablawa réfléchit…')}</Text> : null}
            />

            {tours.length === 0 ? (
                <View style={styles.puces}>
                    {AMORCES.map(a => (
                        <Pressable key={a} onPress={() => demander(t(a))} accessibilityRole="button" android_ripple={{ color: couleurs.presse }} style={styles.puce}>
                            <Text style={[texte.sous, styles.encre]}>{t(a)}</Text>
                        </Pressable>
                    ))}
                </View>
            ) : null}

            <View style={styles.compo}>
                <TextInput
                    style={[texte.corps, styles.champ]}
                    value={question}
                    onChangeText={setQuestion}
                    placeholder={t('Écrivez à Ablawa…')}
                    placeholderTextColor={couleurs.texte2}
                    accessibilityLabel={t('Écrivez à Ablawa…')}
                    selectionColor={couleurs.action}
                    multiline
                    maxLength={1000}
                />
                <Pressable
                    onPress={() => demander()}
                    disabled={!question.trim() || envoi}
                    accessibilityRole="button"
                    accessibilityLabel={t('Envoyer')}
                    accessibilityState={{ disabled: !question.trim() || envoi, busy: envoi }}
                    style={[styles.envoyer, !!question.trim() && !envoi && styles.envoyerActif]}
                >
                    <Picto name="envoyer" size={20} color={question.trim() && !envoi ? couleurs.surAction : couleurs.inactifTexte} strokeWidth={1.8} />
                </Pressable>
            </View>
            <Text style={[texte.note, styles.gris, styles.mention]}>{t('Ablawa est une assistante. Pour un engagement ferme, l’équipe reprend la main.')}</Text>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    erreur: { color: couleurs.erreurTexte },
    surEncre: { color: couleurs.surEncre },
    barre: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: espace.e1 },
    identite: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.e2 },
    rondA: { width: 32, height: 32, borderRadius: 16, backgroundColor: couleurs.attente, alignItems: 'center', justifyContent: 'center' },
    lettreA: { fontFamily: polices.fort, fontSize: 16, color: couleurs.surAttente },
    fil: { paddingHorizontal: espace.marge, paddingBottom: espace.e4, gap: espace.e3 },
    accueil: { paddingTop: espace.e4, paddingBottom: espace.e2, gap: espace.e1 },
    accueilTexte: { marginTop: espace.e2 },
    prose: { paddingVertical: espace.e1 },
    rangMoi: { alignItems: 'flex-end', gap: espace.e1 },
    bulleMoi: { maxWidth: '82%', backgroundColor: couleurs.bulleMoi, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: espace.e4, paddingVertical: espace.e3 },
    bulleEchec: { opacity: 0.7 },
    nonEnvoye: { flexDirection: 'row', alignItems: 'center', gap: espace.e1 },
    exclamation: { width: 14, height: 14, borderRadius: 7, backgroundColor: couleurs.erreur, alignItems: 'center', justifyContent: 'center' },
    exclamationTexte: { fontFamily: polices.fort, fontSize: 10, lineHeight: 12, color: couleurs.surEncre },
    avis: { alignSelf: 'stretch', marginTop: espace.e2, padding: espace.e4, gap: espace.e2, borderRadius: rayons.tuile, backgroundColor: couleurs.surface },
    avisActions: { flexDirection: 'row', alignItems: 'center', gap: espace.e2, marginTop: espace.e1 },
    puces: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.e2, paddingHorizontal: espace.marge, paddingBottom: espace.e2 },
    puce: { minHeight: 40, justifyContent: 'center', paddingHorizontal: espace.e4, borderRadius: rayons.petit, borderWidth: 1, borderColor: couleurs.contour, backgroundColor: couleurs.surface },
    compo: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e2, paddingHorizontal: espace.marge, paddingTop: espace.e3, backgroundColor: couleurs.surface },
    champ: { flex: 1, maxHeight: 120, minHeight: 48, borderRadius: 24, paddingHorizontal: espace.e4, paddingVertical: espace.e3, backgroundColor: couleurs.fond, color: couleurs.texte },
    envoyer: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.inactif },
    envoyerActif: { backgroundColor: couleurs.action },
    mention: { textAlign: 'center', backgroundColor: couleurs.surface, paddingHorizontal: espace.marge, paddingTop: espace.e1, paddingBottom: espace.e2 },
})
