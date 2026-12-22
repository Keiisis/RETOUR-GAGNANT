/* Bandeau hors ligne : posé sous la barre d'état quand le téléphone perd Internet, retiré dès le
   retour du réseau. Surface inverse (encre) + picto + mot : un état, pas une alerte rouge. */
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import NetInfo from '@react-native-community/netinfo'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { couleurs, espace, mouvement, texte } from '../config/theme'
import { useLang } from '../contexts/LangContext'
import { Picto } from './g/Picto'

export default function OfflineBanner() {
    const [horsLigne, setHorsLigne] = useState(false)
    const y = useSharedValue(-80)
    const { t } = useLang()
    const insets = useSafeAreaInsets()

    useEffect(() => NetInfo.addEventListener(etat => {
        const coupe = !(etat.isConnected && etat.isInternetReachable !== false)
        setHorsLigne(coupe)
        y.value = withSpring(coupe ? 0 : -80, mouvement.ressorts.partie)
    }), [y])

    const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))
    if (!horsLigne) return null
    return (
        <Animated.View style={[styles.bandeau, { paddingTop: insets.top + espace.e2 }, style]} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Picto name="hors-ligne" size={18} color={couleurs.surEncre} />
            <Text style={[texte.sous, styles.texte]}>{t('Pas de connexion Internet')}</Text>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    bandeau: {
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 9999, elevation: 20,
        backgroundColor: couleurs.encre, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: espace.e2, paddingBottom: espace.e3, paddingHorizontal: espace.e5,
    },
    texte: { color: couleurs.surEncre },
})
