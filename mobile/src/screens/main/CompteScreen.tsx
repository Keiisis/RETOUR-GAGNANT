/* Compte (carte-g.md, n° 13) : plus d'onglet Profil ; l'avatar ouvre le Compte
   en PLEIN ÉCRAN avec sa pile (Profil, Factures et devis, Documents, Connexion
   et sécurité, Aide…). Android : croix de fermeture (Full-screen dialog M3).
   Lot 1 : le contenu reste celui de ProfilScreen, redessiné au lot suivant. */

import React from 'react'
import { StyleSheet, View } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { couleurs } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { Entete } from '../../components/g/Entete'
import ProfilScreen from './ProfilScreen'

export default function CompteScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Profil'>) {
    const { t } = useLang()
    return (
        <View style={styles.ecran}>
            <Entete mode="plein" titre={t('Compte')} onRetour={() => navigation.goBack()} />
            <View style={styles.contenu}><ProfilScreen /></View>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    contenu: { flex: 1 },
})
