/* Ouverture de l'app (démarrage à froid seulement). Le logo officiel, découpé en calques
   (assets/lancement, 696 px pour 232 dp), se compose puis devient la porte d'entrée :
     soleil      le point doré de l'écran natif (app.json, graine.png : même taille, même place) se lève ;
     nuit        le bleu et l'arbre se découvrent ensemble depuis le pied : jamais de disque sombre vide,
                 et ce qui reste du soleil est l'anneau du logo ;
     feuilles    cinq vagues, du cœur vers le bord ;
     arcs        les traits verts arrivent en tournant autour de l'anneau et se posent ;
     entrée      le logo prend son élan, l'anneau grandit et l'app apparaît à l'intérieur.
   Calques posés = logo d'origine. Une seule horloge par temps, tout sur le fil d'affichage, transform et
   opacity seulement. L'app se charge derrière ; toucher l'écran abrège. « Réduire les animations » :
   Reanimated pose les états finals (logo, puis app). */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Haptics from 'expo-haptics'
import { scheduleOnRN } from 'react-native-worklets'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated'
import { couleurs, palette } from '../../config/theme'

/** Vrai dès que l'app se découvre : les écrans d'arrivée attendent ce moment pour jouer leur entrée. */
const Ouvert = createContext(true)
export const OuvertFournisseur = Ouvert.Provider
export const useOuvert = () => useContext(Ouvert)

const COTE = 232
/** Diamètre du point de départ, et de l'anneau posé. */
const GRAINE = 16
const ANNEAU = 197
/** Pied du tronc, cœur du feuillage, rayon qui découvre tout l'arbre. */
const PIED = { x: 121, y: 161 }
const COEUR = { x: 118, y: 122 }
const RAYON = 142
/** Or moyen de l'anneau, sous le calque du soleil. */
const OR = '#E4B417'

const DUREE = 1500
const ENTREE = 800

const part = (t: number, de: number, a: number) => {
    'worklet'
    return Math.min(1, Math.max(0, (t - de) / (a - de)))
}
/** Départ franc, arrivée très douce. */
const pose = (u: number, force = 4) => {
    'worklet'
    return 1 - Math.pow(1 - u, force)
}

const FEUILLES = [
    require('../../../assets/lancement/feuilles0.webp'), require('../../../assets/lancement/feuilles1.webp'),
    require('../../../assets/lancement/feuilles2.webp'), require('../../../assets/lancement/feuilles3.webp'),
    require('../../../assets/lancement/feuilles4.webp'),
] as const
const CALQUES = 4 + FEUILLES.length

function Vague({ source, rang, t, onLoad }: { source: number; rang: number; t: SharedValue<number>; onLoad: () => void }) {
    const style = useAnimatedStyle(() => {
        const u = part(t.get(), 560 + rang * 80, 1030 + rang * 80)
        const e = pose(u, 3)
        return { opacity: Math.min(1, u * 3), transform: [{ rotate: `${(1 - e) * -14}deg` }, { scale: 0.62 + 0.38 * e }] }
    })
    return <Animated.Image source={source} onLoad={onLoad} fadeDuration={0} style={[styles.calque, styles.coeur, style]} />
}

export function Lancement({ pret, onOuvrir, onFini }: {
    /** L'app est montée derrière (polices, stockage, session). */
    pret: boolean
    onOuvrir: () => void
    onFini: () => void
}) {
    const { width, height } = useWindowDimensions()
    const t = useSharedValue(0)
    const x = useSharedValue(0)
    const [compose, setCompose] = useState(false)
    const finir = useCallback(() => setCompose(true), [])

    /* Départ quand tous les calques sont décodés, pour qu'aucune feuille ne surgisse en retard. */
    const partie = useRef(false)
    const partir = useCallback(() => {
        if (partie.current) return
        partie.current = true
        t.set(withTiming(DUREE, { duration: DUREE, easing: Easing.linear }, fini => { if (fini) scheduleOnRN(finir) }))
    }, [t, finir])
    const charges = useRef(0)
    const charge = useCallback(() => { if (++charges.current >= CALQUES) partir() }, [partir])
    useEffect(() => {
        const id = setTimeout(partir, 500)
        return () => clearTimeout(id)
    }, [partir])

    useEffect(() => {
        if (!compose || !pret) return
        onOuvrir()
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
        x.set(withDelay(60, withTiming(1, { duration: ENTREE, easing: Easing.linear }, () => { scheduleOnRN(onFini) })))
    }, [compose, pret, onOuvrir, onFini, x])
    const abreger = () => {
        if (compose) return
        partie.current = true
        t.set(withTiming(DUREE, { duration: 220 }, fini => { if (fini) scheduleOnRN(finir) }))
    }

    /** Assez grand pour que l'anneau sorte des quatre coins. */
    const diagonale = Math.hypot(width, height)
    const loin = (diagonale * 1.12) / (ANNEAU - 16)
    const zoom = (v: number) => {
        'worklet'
        const elan = part(v, 0, 0.26)
        const va = part(v, 0.2, 1)
        // Élan : il recule à peine. Puis l'agrandissement garde une vitesse constante à l'œil (exponentielle).
        return (1 - 0.07 * Math.sin((elan * Math.PI) / 2) * (1 - va)) * Math.exp(Math.log(loin) * va * va * (3 - 2 * va))
    }

    const graine = useAnimatedStyle(() => {
        const v = t.get()
        const u = part(v, 100, 760)
        // Le point se ramasse, puis s'ouvre et dépasse à peine sa taille.
        const e = u <= 0 ? 0 : pose(u, 4) + Math.sin(u * Math.PI) * 0.035 * u
        const depart = (GRAINE / ANNEAU) * (1 - 0.35 * Math.sin((part(v, 0, 100) * Math.PI) / 2))
        return { transform: [{ scale: depart + (1 - depart) * e }] }
    })
    const masque = useAnimatedStyle(() => ({ opacity: t.get() > 260 ? 1 : 0, transform: [{ scale: 0.05 + 0.95 * pose(part(t.get(), 260, 1060), 2.2) }] }))
    const contre = useAnimatedStyle(() => ({ transform: [{ scale: 1 / (0.05 + 0.95 * pose(part(t.get(), 260, 1060), 2.2)) }] }))
    const arcs = useAnimatedStyle(() => {
        const e = pose(part(t.get(), 360, 1480), 3.4)
        return { opacity: part(t.get(), 360, 580), transform: [{ rotate: `${(1 - e) * -330}deg` }, { scale: 0.84 + 0.16 * e }] }
    })

    const logo = useAnimatedStyle(() => ({ opacity: 1 - part(x.get(), 0.42, 0.55), transform: [{ scale: zoom(x.get()) }] }))
    const anneau = useAnimatedStyle(() => ({ opacity: x.get() > 0 ? 1 : 0, transform: [{ scale: zoom(x.get()) }] }))
    const plein = useAnimatedStyle(() => ({ opacity: x.get() > 0 ? 0 : 1 }))

    /* Fond percé d'un rond : une bordure plus large que l'écran autour du vide de l'anneau. */
    const bord = Math.ceil(diagonale / 2)
    const perce = ANNEAU - 4 + bord * 2
    return (
        <View style={styles.tout} onTouchStart={abreger} pointerEvents={compose && pret ? 'none' : 'auto'} accessible accessibilityLabel="Retour Gagnant Bénin">
            <StatusBar style="dark" />
            <Animated.View style={[styles.centre, anneau]}>
                <View style={{ position: 'absolute', width: perce, height: perce, borderRadius: perce / 2, borderWidth: bord, borderColor: couleurs.fond }} />
                <View style={styles.anneau} />
            </Animated.View>
            <Animated.View style={[styles.tout, styles.plein, plein]} />
            <Animated.View style={[styles.centre, logo]}>
                <View style={styles.logo}>
                    <Animated.Image source={require('../../../assets/lancement/arcs.webp')} onLoad={charge} fadeDuration={0} style={[styles.calque, arcs]} />
                    <Animated.View style={[styles.calque, styles.milieu, graine]}>
                        {/* Même disque, dessiné : visible dès la première image, avant le décodage du calque. */}
                        <View style={styles.disque} />
                        <Image source={require('../../../assets/lancement/soleil.webp')} onLoad={charge} fadeDuration={0} style={styles.calque} />
                    </Animated.View>
                    <Animated.View style={[styles.masque, masque]}>
                        <Animated.View style={[styles.dansMasque, contre]}>
                            <Image source={require('../../../assets/lancement/nuit.webp')} onLoad={charge} fadeDuration={0} style={[styles.calque, { left: RAYON - PIED.x, top: RAYON - PIED.y }]} />
                            <Image source={require('../../../assets/lancement/arbre.webp')} onLoad={charge} fadeDuration={0} style={[styles.calque, { left: RAYON - PIED.x, top: RAYON - PIED.y }]} />
                        </Animated.View>
                    </Animated.View>
                    {FEUILLES.map((f, i) => <Vague key={i} source={f} rang={i} t={t} onLoad={charge} />)}
                </View>
            </Animated.View>
        </View>
    )
}

const styles = StyleSheet.create({
    tout: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    plein: { backgroundColor: couleurs.fond },
    centre: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
    logo: { width: COTE, height: COTE },
    calque: { position: 'absolute', top: 0, left: 0, width: COTE, height: COTE },
    milieu: { alignItems: 'center', justifyContent: 'center' },
    disque: { width: ANNEAU - 2, height: ANNEAU - 2, borderRadius: ANNEAU, backgroundColor: OR },
    anneau: { position: 'absolute', width: ANNEAU, height: ANNEAU, borderRadius: ANNEAU / 2, borderWidth: 8, borderColor: palette.jaune },
    masque: { position: 'absolute', left: PIED.x - RAYON, top: PIED.y - RAYON, width: RAYON * 2, height: RAYON * 2, borderRadius: RAYON, overflow: 'hidden' },
    dansMasque: { width: RAYON * 2, height: RAYON * 2 },
    coeur: { transformOrigin: [COEUR.x, COEUR.y, 0] },
})
