/* Carte Maintenant (base D, notes-g « Base D », g-android-aujourdhui.html) :
   objet à l'encre en tête d'Aujourd'hui = la démarche en cours.
   Emblème + nom de la démarche + « Étape N sur M », mot d'étape en grand,
   ligne d'avancement CONTINUE (jamais de segments), prochaine étape.
   La ligne avance une fois (scaleX, 600 ms) ; « réduire les animations » :
   Reanimated pose la valeur finale. La carte entière est un seul lien lu. */

import React, { useEffect } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { couleurs, echelleM3, espace, mouvement, ombres, polices, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'

export interface CarteMaintenantProps {
    demarche: string
    etape: number
    etapes: number
    /** « Traitement ». */
    mot: string
    /** 0 à 1, valeur serveur (DOSSIER_PROGRESSION / 100). */
    part: number
    prochaine?: string
    onPress?: () => void
}

/** Ligne d'avancement continue ; `surEncre` sur la carte, sinon sur fond clair. */
export function Avance({ part, surEncre = false, libelle }: { part: number; surEncre?: boolean; libelle?: string }) {
    const p = Math.max(0, Math.min(1, part))
    const x = useSharedValue(0)
    useEffect(() => {
        x.value = withDelay(300, withTiming(1, { duration: mouvement.durees.signature, easing: Easing.bezier(...mouvement.courbe) }))
    }, [p, x])
    const style = useAnimatedStyle(() => ({ transform: [{ scaleX: x.value }] }))
    return (
        <View
            style={[styles.piste, { backgroundColor: surEncre ? couleurs.filetEncre : couleurs.inactif }]}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={libelle}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(p * 100) }}
        >
            <Animated.View
                style={[styles.barre, { width: `${p * 100}%`, backgroundColor: surEncre ? couleurs.vertSurEncre : couleurs.action }, style]}
            />
        </View>
    )
}

export function CarteMaintenant({ demarche, etape, etapes, mot, part, prochaine, onPress }: CarteMaintenantProps) {
    const { t } = useLang()
    const lu = `${t('Démarche en cours')} : ${demarche}, ${t('étape')} ${etape} ${t('sur')} ${etapes}, ${mot}.`
        + (prochaine ? ` ${t('Prochaine étape')} : ${prochaine}.` : '')
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole={onPress ? 'link' : undefined}
            accessibilityLabel={lu}
            style={({ pressed }) => [styles.carte, ombres.objet, pressed && styles.presse]}
        >
            <View style={styles.haut}>
                <View style={styles.embleme}>
                    <Image source={require('../../../assets/images/logo-transparent.png')} style={styles.emblemeImg} accessibilityIgnoresInvertColors />
                </View>
                <Text style={[texte.corpsFort, styles.blanc, styles.flex]} numberOfLines={1}>{demarche}</Text>
                <Text style={[texte.note, styles.gris]}>{t('Étape')} {etape} {t('sur')} {etapes}</Text>
            </View>
            <Text style={[styles.mot, styles.blanc]} numberOfLines={1} adjustsFontSizeToFit>{mot}</Text>
            <Avance part={part} surEncre />
            {prochaine ? (
                <View style={styles.bas}>
                    <Text style={[texte.sous, styles.gris]}>{t('Prochaine étape')}</Text>
                    <Text style={[texte.sous, styles.blanc, styles.fort]}>{prochaine}</Text>
                </View>
            ) : null}
        </Pressable>
    )
}

const styles = StyleSheet.create({
    carte: { backgroundColor: couleurs.encre, borderRadius: rayons.carte, padding: espace.e5, gap: espace.e3 },
    presse: { opacity: 0.92 },
    haut: { flexDirection: 'row', alignItems: 'center', gap: espace.e3 },
    embleme: { width: 32, height: 32, borderRadius: 16, backgroundColor: couleurs.emblemeFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    emblemeImg: { width: 26, height: 26 },
    flex: { flex: 1 },
    blanc: { color: couleurs.surEncre },
    gris: { color: couleurs.surEncre2 },
    fort: { fontFamily: polices.fort },
    mot: { ...echelleM3.displaySmall, fontFamily: polices.fort, fontSize: 40, lineHeight: 48, letterSpacing: -0.8 },
    piste: { height: 4, borderRadius: 2, overflow: 'hidden' },
    barre: { height: 4, borderRadius: 2, transformOrigin: 'left' },
    bas: { flexDirection: 'row', justifyContent: 'space-between', gap: espace.e3 },
})
