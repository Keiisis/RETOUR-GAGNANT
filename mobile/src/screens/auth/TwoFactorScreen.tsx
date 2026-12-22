/* Vérification en deux étapes : code à 6 chiffres de l'application d'authentification.
   Logique et preuve 2FA inchangées (verifyTwoFactor, retryTwoFactor, signOut). */
import React, { useState } from 'react'
import { KeyboardAvoidingView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, texte } from '../../config/theme'

export default function TwoFactorScreen() {
    const { verifyTwoFactor, signOut, twoFactorUnreachable, retryTwoFactor } = useAuth()
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const [code, setCode] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    /* Hors réseau, la sécurité du compte ne peut pas être vérifiée : on bloque au lieu de laisser passer. */
    if (twoFactorUnreachable) {
        const reessayer = async () => { setLoading(true); await retryTwoFactor(); setLoading(false) }
        return (
            <View style={[styles.ecran, { paddingTop: insets.top + espace.e10 }]}>
                <Text style={[texte.titre, styles.encre]} accessibilityRole="header">{t('Connexion requise')}</Text>
                <Text style={[texte.corps, styles.gris]}>{t('Impossible de vérifier la sécurité de votre compte sans connexion Internet. Vérifiez votre réseau puis réessayez.')}</Text>
                <Bouton libelle={t('Réessayer')} plein chargement={loading} onPress={() => void reessayer()} style={styles.action} />
                <Bouton libelle={t('Se déconnecter')} variante="texte" onPress={signOut} />
            </View>
        )
    }

    const submit = async () => {
        if (!/^\d{6}$/.test(code)) { setError(t('Entrez le code à 6 chiffres.')); return }
        setLoading(true); setError('')
        const { error: err } = await verifyTwoFactor(code)
        setLoading(false)
        if (err) {
            if (__DEV__) console.warn('[TwoFactor]', err.message)
            setError(t('Le code n’a pas pu être vérifié. Vérifiez-le puis réessayez.'))
        }
    }

    return (
        <KeyboardAvoidingView behavior="padding" style={[styles.ecran, { paddingTop: insets.top + espace.e10 }]}>
            <Text style={[texte.titre, styles.encre]} accessibilityRole="header">{t('Vérification en deux étapes')}</Text>
            <Text style={[texte.corps, styles.gris]}>{t("Entrez le code à 6 chiffres de votre application d’authentification.")}</Text>
            <View style={styles.champ}>
                <Champ
                    libelle={t('Code à 6 chiffres')}
                    value={code}
                    onChangeText={v => setCode(v.replace(/\D/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    autoFocus
                    erreur={error || undefined}
                />
            </View>
            <Bouton libelle={t('Vérifier')} plein chargement={loading} onPress={() => void submit()} />
            <Bouton libelle={t('Se déconnecter')} variante="texte" onPress={signOut} style={styles.action} />
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond, paddingHorizontal: espace.marge, gap: espace.e2 },
    champ: { marginVertical: espace.e5 },
    action: { marginTop: espace.e4 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
