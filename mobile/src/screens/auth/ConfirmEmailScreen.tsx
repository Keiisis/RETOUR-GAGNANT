/* Vérifier l'e-mail (carte-g n° 5, ge-inscription.html écran 2) : plein écran, gabarit G11.
   Code en cases (8 chiffres, CODE_LEN) sur un seul champ oneTimeCode : le clavier propose le code
   reçu ; saisie complète = vérification automatique (« Vérifier » gardé pour le lecteur d'écran).
   « Renvoyer le code » inactif avec décompte, puis actif. Erreur écrite sous les cases, haptique
   Error. Logique inchangée : verifyOtp confirme le compte ET ouvre la session (bascule seule). */
import React, { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { EmailOtpType } from '@supabase/supabase-js'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { supabase } from '../../config/supabase'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, polices, rayons, texte } from '../../config/theme'
import { toast } from '../../lib/feedback'
import { fetchWithTimeout } from '../../lib/fetch'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
/* La configuration Supabase du projet émet 8 chiffres (vérifié en conditions réelles). */
const CODE_LEN = 8
/* Inscription (`signup`) et renvoi (`magiclink`) n'émettent pas le même jeton : chaque type est
   essayé ; un type qui ne correspond pas échoue SANS consommer le jeton. */
const OTP_TYPES: EmailOtpType[] = ['signup', 'magiclink', 'email']

type Nav = NativeStackNavigationProp<RootStackParamList, 'ConfirmEmail'>
type Route = RouteProp<RootStackParamList, 'ConfirmEmail'>

export default function ConfirmEmailScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const email = route.params?.email || ''
    const [code, setCode] = useState('')
    const [envoi, setEnvoi] = useState(false)
    const [erreur, setErreur] = useState<string | null>(null)
    const [attente, setAttente] = useState(45)
    const [renvoi, setRenvoi] = useState(false)
    const champ = useRef<TextInput>(null)

    useEffect(() => {
        if (attente <= 0) return
        const id = setInterval(() => setAttente(s => s - 1), 1000)
        return () => clearInterval(id)
    }, [attente])

    const verifier = async (valeur: string) => {
        if (envoi) return
        if (valeur.length < CODE_LEN) { setErreur(t('Saisissez les {n} chiffres du code.', { n: CODE_LEN })); return }
        setEnvoi(true)
        try {
            for (const type of OTP_TYPES) {
                const { data, error } = await supabase.auth.verifyOtp({ email, token: valeur, type })
                if (!error && data?.session) return // AuthContext capte la session : l'app bascule seule
                /* Réseau ou service absent : le code n'a pas été jugé, il reste saisi. */
                if (error?.name === 'AuthRetryableFetchError') { setErreur(t('Vérifiez votre connexion et réessayez.')); return }
            }
            echec()
        } catch { echec() } finally { setEnvoi(false) }
    }
    const echec = () => {
        setErreur(t('Vérifiez le code reçu par e-mail et réessayez.'))
        setCode('')
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
        setTimeout(() => champ.current?.focus(), 100)
    }
    const changer = (v: string) => {
        const propre = v.replace(/\D/g, '').slice(0, CODE_LEN)
        setCode(propre)
        setErreur(null)
        if (propre.length === CODE_LEN) void verifier(propre)
    }

    const renvoyer = async () => {
        if (renvoi || attente > 0 || !email) return
        setRenvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/client/resend-confirmation`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, timeoutMs: 15000, body: JSON.stringify({ email }),
            })
            const json = await res.json().catch(() => ({}))
            if (res.ok) { toast(t('Code renvoyé'), t('Un nouveau code vient de partir vers votre adresse.'), 'success'); setAttente(45) }
            else {
                if (__DEV__) console.warn('[ConfirmEmail] renvoi', res.status, json.error)
                toast(t('Envoi impossible'), t(res.status === 429 ? 'Trop d’essais. Réessayez dans quelques minutes.' : 'Réessayez dans un instant.'))
            }
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        } finally { setRenvoi(false) }
    }

    return (
        <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
            <Entete mode="poussee" titre={t('Vérification')} onRetour={navigation.goBack} />
            <View style={[styles.corps, { paddingBottom: insets.bottom + espace.e5 }]}>
                <Text style={[texte.corps, styles.encre]}>
                    {email ? t('Nous avons envoyé un code à {n} chiffres à {e}.', { n: CODE_LEN, e: email }) : t('Nous avons envoyé un code à {n} chiffres à votre adresse e-mail.', { n: CODE_LEN })}
                </Text>
                <Pressable onPress={() => champ.current?.focus()} accessible={false} style={styles.cases}>
                    {Array.from({ length: CODE_LEN }, (_, i) => (
                        <View key={i} style={[styles.case, i === code.length && styles.caseActive, !!erreur && styles.caseErreur]} importantForAccessibility="no-hide-descendants">
                            <Text style={styles.chiffre}>{code[i] ?? ''}</Text>
                        </View>
                    ))}
                </Pressable>
                {/* Un seul vrai champ, invisible, porte la saisie et le remplissage automatique. */}
                <TextInput
                    ref={champ}
                    value={code}
                    onChangeText={changer}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="one-time-code"
                    maxLength={CODE_LEN}
                    autoFocus
                    accessibilityLabel={t('Code reçu par e-mail, {n} chiffres', { n: CODE_LEN })}
                    accessibilityHint={erreur ?? undefined}
                    style={styles.invisible}
                />
                {erreur ? <Text style={[texte.sous, styles.erreur]} accessibilityLiveRegion="polite">{erreur}</Text> : <Text style={[texte.sous, styles.gris]}>{t('Pensez à vérifier vos courriers indésirables.')}</Text>}
                <View style={styles.flex} />
                <Bouton libelle={t('Vérifier')} plein chargement={envoi} desactive={code.length !== CODE_LEN} raison={t('Saisissez les {n} chiffres du code.', { n: CODE_LEN })} onPress={() => void verifier(code)} />
                <Bouton
                    libelle={attente > 0 ? `${t('Renvoyer le code')} (${attente} s)` : t('Renvoyer le code')}
                    variante="neutre"
                    desactive={attente > 0}
                    chargement={renvoi}
                    onPress={() => void renvoyer()}
                    plein
                />
            </View>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    corps: { flex: 1, paddingHorizontal: espace.marge + 4, paddingTop: espace.e2, gap: espace.e4 },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    erreur: { color: couleurs.erreurTexte },
    cases: { flexDirection: 'row', gap: espace.e2, marginTop: espace.e2 },
    case: {
        flex: 1, minWidth: 0, aspectRatio: 0.8, maxHeight: 56, borderRadius: rayons.champ, borderWidth: 1, borderColor: couleurs.contour,
        backgroundColor: couleurs.surface, alignItems: 'center', justifyContent: 'center',
    },
    caseActive: { borderWidth: 2, borderColor: couleurs.action },
    caseErreur: { borderWidth: 2, borderColor: couleurs.erreur },
    chiffre: { fontFamily: polices.fort, fontSize: 22, color: couleurs.texte, fontVariant: ['tabular-nums'] },
    invisible: { position: 'absolute', opacity: 0, width: 1, height: 1 },
})
