/* Racine web de développement : /galerie affiche la galerie G seule, sans
   connexion ni modules natifs de l'app (index.ts, __DEV__ et web seulement). */
import React from 'react'
import { useFonts } from 'expo-font'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { FICHIERS_POLICES } from '../../config/polices'
import GalerieScreen from './GalerieScreen'

export default function GalerieRacine() {
    const [pret] = useFonts(FICHIERS_POLICES)
    if (!pret) return null
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
                <GalerieScreen />
            </SafeAreaProvider>
        </GestureHandlerRootView>
    )
}
