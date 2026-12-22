/* Mot de passe oublié : un champ, une action. Logique inchangée : resetPassword puis retour à la connexion. */
import React, { useState } from 'react'
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Bouton } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, texte } from '../../config/theme'
import { toast } from '../../lib/feedback'

interface Props { navigation: { goBack: () => void; navigate: (r: string) => void } }

export default function ForgotPasswordScreen({ navigation }: Props) {
    const { resetPassword } = useAuth()
    const { t } = useLang()
    const [email, setEmail] = useState('')
    const [loading, setLoading] = useState(false)
    const [tentative, setTentative] = useState(false)

    const handleReset = async () => {
        setTentative(true)
        if (!email.trim()) return
        setLoading(true)
        const { error } = await resetPassword(email.trim())
        setLoading(false)
        if (error) {
            if (__DEV__) console.warn('[ForgotPassword]', error.message)
            toast(t('Envoi impossible'), t('L’e-mail n’a pas pu être envoyé. Vérifiez l’adresse puis réessayez dans quelques minutes.'))
            return
        }
        toast(t('E-mail envoyé'), t('Vérifiez votre boîte de réception pour réinitialiser votre mot de passe.'), 'success')
        navigation.navigate('Login')
    }

    return (
        <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
            <Entete mode="poussee" titre={t('Mot de passe oublié')} onRetour={navigation.goBack} />
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={[texte.corps, styles.gris]}>{t('Entrez votre e-mail pour recevoir un lien de réinitialisation.')}</Text>
                <View style={styles.champ}>
                    <Champ
                        libelle={t('Adresse e-mail')} value={email} onChangeText={setEmail}
                        keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false}
                        onSubmitEditing={() => void handleReset()}
                        erreur={tentative && !email.trim() ? t('Saisissez votre adresse e-mail.') : undefined}
                    />
                </View>
                <Bouton libelle={t('Envoyer le lien')} plein chargement={loading} onPress={() => void handleReset()} />
            </ScrollView>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    scroll: { paddingHorizontal: espace.marge, paddingTop: espace.e4 },
    champ: { marginVertical: espace.e5 },
    gris: { color: couleurs.texte2 },
})
