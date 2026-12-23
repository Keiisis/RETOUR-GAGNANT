/* Écran racine d'onglet (M3 « large top app bar ») : les actions restent fixes sous l'heure, le grand
   titre défile avec la page puis revient en petit dans la barre. À la première ouverture de l'onglet,
   le titre sort de son masque et le contenu monte derrière lui ; ensuite l'onglet reste en place.
   Toucher l'onglet déjà ouvert remonte en haut (useScrollToTop). */
import React, { useEffect, useRef } from 'react'
import { StyleSheet, Text, View, type ScrollViewProps } from 'react-native'
import { useScrollToTop } from '@react-navigation/native'
import Animated, {
    Easing, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { couleurs, espace, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { BoutonRond } from './Bouton'
import { HAUTEUR_BARRE } from './Couverture'
import { useOuvert } from './Lancement'

const POSE = Easing.bezier(0.23, 1, 0.32, 1)

export function EcranRacine({ titre, sousTitre, actions, onRetour, basPage = espace.e8, children, ...defile }: {
    titre: string
    sousTitre?: string
    actions: React.ReactNode
    /** Racine absente de la barre du bas (Services, ouvert par la loupe) : flèche vers l'onglet quitté. */
    onRetour?: () => void
    /** Marge sous le contenu. */
    basPage?: number
    children: React.ReactNode
} & Pick<ScrollViewProps, 'refreshControl' | 'keyboardShouldPersistTaps'>) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const reduit = useReducedMotion()
    const ouvert = useOuvert()
    const ref = useRef<Animated.ScrollView>(null)
    useScrollToTop(ref as unknown as React.RefObject<{ scrollTo: (o: { y?: number; animated?: boolean }) => void }>)
    const y = useSharedValue(0)
    const onScroll = useAnimatedScrollHandler(e => { y.set(e.contentOffset.y) })
    const haut = useSharedValue(reduit ? 1 : 0)
    const bas = useSharedValue(reduit ? 1 : 0)
    useEffect(() => {
        if (!ouvert) return
        haut.set(withTiming(1, { duration: 620, easing: POSE }))
        bas.set(withDelay(90, withTiming(1, { duration: 680, easing: POSE })))
    }, [ouvert, haut, bas])

    const grand = useAnimatedStyle(() => ({
        opacity: interpolate(y.get(), [8, 44], [1, 0], 'clamp'),
        transform: [{ translateY: (1 - haut.get()) * 44 }],
    }))
    const petit = useAnimatedStyle(() => {
        const p = interpolate(y.get(), [36, 64], [0, 1], 'clamp')
        return { opacity: p, transform: [{ translateY: (1 - p) * 18 }] }
    })
    const filet = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [44, 72], [0, 1], 'clamp') }))
    const contenu = useAnimatedStyle(() => ({ opacity: bas.get(), transform: [{ translateY: (1 - bas.get()) * 56 }] }))

    return (
        <View style={[styles.ecran, { paddingTop: insets.top }]}>
            <View style={[styles.barre, onRetour && styles.barreRetour]}>
                {onRetour ? <BoutonRond picto="retour-and" libelle={t('Retour')} onPress={onRetour} /> : null}
                <View style={styles.masque} pointerEvents="none">
                    <Animated.Text style={[texte.titre, styles.encre, petit]} numberOfLines={1} importantForAccessibility="no" accessibilityElementsHidden>{titre}</Animated.Text>
                </View>
                {actions}
                <Animated.View style={[styles.filet, filet]} />
            </View>
            <Animated.ScrollView ref={ref} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: basPage }} {...defile}>
                <View style={styles.bloc}>
                    <Animated.View style={grand}>
                        <Text style={[texte.grandTitre, styles.encre]} accessibilityRole="header">{titre}</Text>
                        {sousTitre ? <Text style={[texte.sous, styles.gris]}>{sousTitre}</Text> : null}
                    </Animated.View>
                </View>
                <Animated.View style={contenu}>{children}</Animated.View>
            </Animated.ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    barre: { height: HAUTEUR_BARRE, flexDirection: 'row', alignItems: 'center', gap: espace.e2, paddingLeft: espace.gouttiere, paddingRight: espace.e3 },
    barreRetour: { paddingLeft: espace.e2 },
    masque: { flex: 1, overflow: 'hidden' },
    filet: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth * 2, backgroundColor: couleurs.filet },
    /* Coupe le titre pendant qu'il monte. */
    bloc: { paddingHorizontal: espace.gouttiere, paddingBottom: espace.e4, overflow: 'hidden' },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2, marginTop: espace.e1 },
})
