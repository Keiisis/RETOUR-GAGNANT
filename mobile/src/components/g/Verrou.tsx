/* Écran de verrouillage biométrique : encre de l'îlot, emblème réel, une action
   (« Déverrouiller »), la reconnaissance se propose seule à l'ouverture. Sortie de repli :
   « Se déconnecter » (empreinte refusée, capteur indisponible). */
import React, { useEffect } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { couleurs, espace, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { reconnaitre } from '../../lib/biometrie'
import { Bouton } from './Bouton'

export function EcranVerrou({ onOuvert, onDeconnexion }: { onOuvert: () => void; onDeconnexion: () => void }) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const essayer = async () => {
        if (await reconnaitre(t('Déverrouiller Retour Gagnant Bénin'), t('Annuler'))) onOuvert()
    }
    useEffect(() => { void essayer() }, []) // proposé une fois à l'ouverture

    return (
        <View style={[styles.ecran, { paddingTop: insets.top + espace.e10, paddingBottom: insets.bottom + espace.e6 }]}>
            <StatusBar style="light" />
            <View style={styles.haut}>
                <View style={styles.embleme}>
                    <Image source={require('../../../assets/images/logo-transparent.png')} style={styles.emblemeImg} accessibilityIgnoresInvertColors />
                </View>
                <Text style={[texte.titreFort, styles.surEncre]} accessibilityRole="header">{t('Application verrouillée')}</Text>
                <Text style={[texte.sous, styles.surEncre2, styles.centre]}>{t('Utilisez votre empreinte, votre visage ou le code du téléphone.')}</Text>
            </View>
            <View style={styles.actions}>
                <Bouton libelle={t('Déverrouiller')} onPress={() => void essayer()} plein />
                <Bouton libelle={t('Se déconnecter')} variante="texte-encre" onPress={onDeconnexion} />
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre, paddingHorizontal: espace.marge, justifyContent: 'space-between' },
    haut: { alignItems: 'center', gap: espace.e3 },
    embleme: { width: 96, height: 96, borderRadius: 48, backgroundColor: couleurs.emblemeFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: espace.e3 },
    emblemeImg: { width: 76, height: 76 },
    surEncre: { color: couleurs.surEncre },
    surEncre2: { color: couleurs.surEncre2 },
    centre: { textAlign: 'center' },
    actions: { gap: espace.e2 },
})
