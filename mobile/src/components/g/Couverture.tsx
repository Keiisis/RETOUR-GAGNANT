/* Écran à couverture (photo ou dessin plein bord), partie commune.
   · À l'ouverture la photo se pose (léger recul), puis elle suit le défilement moins vite que la page.
   · En haut, une seule barre : ronds sombres sur la photo ; passé la couverture, elle prend le fond de
     la page, ses icônes repassent à l'encre et le titre y monte. Sans elle, les ronds blancs
     disparaissaient sur la feuille blanche et le texte passait sous l'heure (vu sur Galaxy A56).
   L'écran défile dans un Animated.ScrollView : onScroll={couv.onScroll} scrollEventThrottle={16}. */
import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
    Easing, interpolate, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { cibles, couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { BarreClaire } from './BarreClaire'
import { BoutonRond } from './Bouton'

export const HAUTEUR_BARRE = cibles.min + espace.e2 * 2
const POSE = Easing.bezier(0.23, 1, 0.32, 1)

export function useCouverture(hauteur: number) {
    const insets = useSafeAreaInsets()
    const y = useSharedValue(0)
    const [pleine, setPleine] = useState(false)
    const seuil = Math.max(24, hauteur - insets.top - HAUTEUR_BARRE - rayons.feuille)
    const onScroll = useAnimatedScrollHandler(e => { y.set(e.contentOffset.y) })
    useAnimatedReaction(() => y.get() > seuil, (p, avant) => { if (p !== avant) scheduleOnRN(setPleine, p) }, [seuil])
    return { y, onScroll, pleine, seuil }
}
export type Couv = ReturnType<typeof useCouverture>

/** Photo, dessin et voile de la couverture ; son parent coupe ce qui dépasse. */
export function FondCouverture({ couv, children }: { couv: Couv; children: React.ReactNode }) {
    const reduit = useReducedMotion()
    const pose = useSharedValue(reduit ? 1 : 0)
    useEffect(() => { pose.set(withTiming(1, { duration: 1100, easing: POSE })) }, [pose])
    const style = useAnimatedStyle(() => ({
        transform: [{ translateY: reduit ? 0 : couv.y.get() * 0.42 }, { scale: 1.12 - 0.12 * pose.get() }],
    }))
    return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
}

/** Titre posé sur la couverture : il monte à l'ouverture et s'efface avant de passer sous la barre. */
export function TexteCouverture({ couv, children }: { couv: Couv; children: React.ReactNode }) {
    const reduit = useReducedMotion()
    const e = useSharedValue(reduit ? 1 : 0)
    const haut = useSharedValue(0)
    useEffect(() => { e.set(withTiming(1, { duration: 620, easing: POSE })) }, [e])
    const style = useAnimatedStyle(() => {
        /* Plus le texte est haut, plus tôt il touche la barre : il est éteint quand il l'atteint. */
        const fin = Math.max(24, couv.seuil + rayons.feuille - haut.get())
        return {
            opacity: e.get() * interpolate(couv.y.get(), [fin * 0.3, fin], [1, 0], 'clamp'),
            transform: [{ translateY: (1 - e.get()) * 44 }],
        }
    })
    return <Animated.View onLayout={ev => haut.set(ev.nativeEvent.layout.height)} style={[{ gap: espace.e2 }, style]}>{children}</Animated.View>
}

export function BarreCouverture({ couv, titre, onRetour, libelleRetour, claire = false, droite }: {
    couv: Couv
    /** Lu dans la barre une fois la couverture passée. */
    titre: string
    onRetour: () => void
    libelleRetour?: string
    /** Fond déjà clair sous la barre (objet détouré, fiche sans visuel, chargement). */
    claire?: boolean
    droite?: (surPhoto: boolean) => React.ReactNode
}) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { pleine } = couv
    const surPhoto = !pleine && !claire
    const p = useSharedValue(0)
    useEffect(() => { p.set(withTiming(pleine ? 1 : 0, { duration: 200, easing: POSE })) }, [pleine, p])
    const fond = useAnimatedStyle(() => ({ opacity: p.get() }))
    const nom = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ translateY: (1 - p.get()) * 16 }] }))
    return (
        <View style={[styles.barre, { paddingTop: insets.top + espace.e2 }]} pointerEvents="box-none">
            {surPhoto ? <BarreClaire /> : null}
            <Animated.View style={[StyleSheet.absoluteFill, styles.fond, fond]} pointerEvents="none" />
            <BoutonRond picto="retour-and" libelle={libelleRetour ?? t('Retour')} onPress={onRetour} surPhoto={surPhoto} />
            <View style={styles.masque} pointerEvents="none">
                <Animated.Text style={[texte.titre, styles.titre, nom]} numberOfLines={1} importantForAccessibility="no" accessibilityElementsHidden>{titre}</Animated.Text>
            </View>
            {droite?.(surPhoto)}
        </View>
    )
}

const styles = StyleSheet.create({
    barre: {
        position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: espace.e2,
        paddingHorizontal: espace.e2, paddingBottom: espace.e2,
    },
    fond: { backgroundColor: couleurs.fond, borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: couleurs.filet },
    masque: { flex: 1, overflow: 'hidden' },
    titre: { color: couleurs.texte },
})
