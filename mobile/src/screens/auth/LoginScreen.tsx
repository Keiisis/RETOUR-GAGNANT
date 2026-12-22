/* Connexion (carte-g n° 3, g-ouverture-connexion.html) : panneau posé sur l'ouverture (photo, emblème),
   champs M3 du canon, œil en fin du champ mot de passe, une seule action verte.
   Logique inchangée : signIn, compte non confirmé, renvoi du lien de confirmation. Hors ligne, 429 et
   panne du service ont leur phrase : jamais « mot de passe incorrect » pour une coupure réseau. */
import React, { useEffect, useState } from 'react'
import { KeyboardAvoidingView, StyleSheet, Text, View } from 'react-native'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { FondOuverture } from '../../components/g/Ouverture'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, texte } from '../../config/theme'
import { toast, confirm } from '../../lib/feedback'
import NetInfo from '@react-native-community/netinfo'
import { fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { lire, supprimer } from '../../lib/stockage'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

interface Props { navigation: { goBack: () => void; navigate: (r: string) => void } }

export default function LoginScreen({ navigation }: Props) {
    const { signIn } = useAuth()
    const { t } = useLang()

    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [loading, setLoading] = useState(false)
    /* Écrit au-dessus de « Se connecter » : la barre d'information couvrait ce bouton. */
    const [echec, setEchec] = useState<string | null>(null)
    const [voir, setVoir] = useState(false)
    const [tentative, setTentative] = useState(false)

    /* Venue de l'ouverture par « Créer un compte » : on passe une fois à l'inscription. */
    useEffect(() => {
        if (lire('acces_suite') !== 'Register') return
        supprimer('acces_suite')
        navigation.navigate('Register')
    }, [navigation])

    const renvoyerConfirmation = async () => {
        if (!email.trim()) { toast(t('E-mail requis'), t('Saisissez votre adresse pour recevoir le lien.')); return }
        setLoading(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/client/resend-confirmation`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, timeoutMs: 15000,
                body: JSON.stringify({ email: email.trim().toLowerCase() }),
            })
            const json = await res.json().catch(() => ({}))
            if (res.ok) toast(t('Lien envoyé'), t('Un nouveau lien de confirmation vient de partir vers votre adresse.'), 'success')
            else {
                if (__DEV__) console.warn('[Login] renvoi', res.status, json.error)
                toast(t('Envoi impossible'), t(phraseRefus(res.status === 429 ? 429 : 0) ?? 'Réessayez dans quelques minutes.'))
            }
        } catch {
            toast(t('Erreur réseau'), t('Vérifiez votre connexion et réessayez.'))
        } finally { setLoading(false) }
    }

    const handleLogin = async () => {
        setTentative(true)
        if (!email.trim() || !password.trim()) return
        setEchec(null)
        setLoading(true)
        const { error } = await signIn(email.trim(), password)
        setLoading(false)
        if (!error) return
        /* Erreur Supabase : `status` 0 / AuthRetryableFetchError = réseau ; 429 = trop d'essais ; 5xx = service.
           Seul un 400 « identifiants » dit « mot de passe incorrect ». */
        const e = error as Error & { status?: number; code?: string }
        const msg = (e.message || '').toLowerCase()
        if (__DEV__) console.warn('[Login]', e.name, e.status, e.code, e.message)
        const horsLigne = e.name === 'AuthRetryableFetchError' || e.status === 0 || /network|fetch|timeout|abort/.test(msg)
            || (await NetInfo.fetch().catch(() => null))?.isConnected === false
        if (horsLigne) { setEchec(t('Pas de connexion. Vérifiez votre réseau, puis réessayez.')); return }
        if (e.status === 429) { setEchec(t('Trop d’essais. Réessayez dans quelques minutes.')); return }
        if (e.status && e.status >= 500) { setEchec(t('Le service ne répond pas pour le moment. Réessayez dans quelques minutes.')); return }
        if (e.code === 'email_not_confirmed' || msg.includes('not confirmed')) {
            confirm({
                title: t('Compte à activer'),
                message: t("Votre compte existe mais n’est pas encore activé. Vérifiez votre boîte mail (et vos spams) pour le lien de confirmation. Vous renvoyer ce lien ?"),
                confirmLabel: t('Renvoyer le lien'),
                cancelLabel: t('Plus tard'),
                onConfirm: () => { void renvoyerConfirmation() },
            })
            return
        }
        setEchec(t('E-mail ou mot de passe incorrect.'))
    }

    return (
        <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
            <FondOuverture>
                <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">{t('Connexion')}</Text>
                <Text style={[texte.corps, styles.gris]}>{t('Connectez-vous pour suivre votre dossier.')}</Text>
                <View style={styles.champs}>
                    <Champ
                        libelle={t('Adresse e-mail')} value={email} onChangeText={setEmail}
                        keyboardType="email-address" autoComplete="email" textContentType="username" autoCapitalize="none" autoCorrect={false}
                        erreur={tentative && !email.trim() ? t('Saisissez votre adresse e-mail.') : undefined}
                    />
                    <Champ
                        libelle={t('Mot de passe')} value={password} onChangeText={setPassword}
                        secureTextEntry={!voir} autoCapitalize="none" autoComplete="current-password" textContentType="password"
                        erreur={tentative && !password.trim() ? t('Saisissez votre mot de passe.') : undefined}
                        fin={<BoutonRond picto={voir ? 'oeil-barre' : 'oeil'} libelle={voir ? t('Masquer le mot de passe') : t('Afficher le mot de passe')} onPress={() => setVoir(v => !v)} couleur={couleurs.texte2} />}
                    />
                    <Bouton libelle={t('Mot de passe oublié ?')} variante="texte" onPress={() => navigation.navigate('ForgotPassword')} style={styles.droite} />
                </View>
                {echec ? <Text style={[texte.sous, styles.echec]} accessibilityRole="alert" accessibilityLiveRegion="assertive">{echec}</Text> : null}
                <Bouton libelle={t('Se connecter')} plein chargement={loading} onPress={() => void handleLogin()} />
                <View style={styles.liens}>
                    <Text style={[texte.sous, styles.gris]}>{t('Pas encore de compte ?')}</Text>
                    <Bouton libelle={t('Créer un compte')} variante="texte" onPress={() => navigation.navigate('Register')} />
                </View>
            </FondOuverture>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre },
    champs: { gap: espace.e4, marginTop: espace.e3 },
    droite: { alignSelf: 'flex-end' },
    echec: { color: couleurs.erreurTexte },
    liens: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.e1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
