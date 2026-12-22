/* Heure et icônes du système en blanc, tant que cet écran à couverture sombre est affiché. */
import React from 'react'
import { StatusBar } from 'expo-status-bar'
import { useIsFocused } from '@react-navigation/native'

export function BarreClaire() {
    return useIsFocused() ? <StatusBar style="light" /> : null
}
