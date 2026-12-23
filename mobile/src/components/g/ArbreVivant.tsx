/* L'arbre de l'emblème, vivant : tronc et branches qui poussent, feuilles qui s'ouvrent, pousse à deux
   feuilles. Partagé par l'accueil du premier lancement (OnboardingScreen, conduit au doigt) et par
   Aujourd'hui (CarteMaintenant, sa taille = l'avancement de la démarche).
   Le pied est posé au milieu du bas d'un cadre `largeur` × `ciel`. Tout tourne sur le fil d'affichage. */
import React, { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated'
import { palette } from '../../config/theme'
import { BRANCHES, FEUILLES, TRACE_FEUILLE, dessiner, type Feuille } from './arbre'
import { useOuvert } from './Lancement'

export const PathAnime = Animated.createAnimatedComponent(Path)

/** Racines sous un texte : la même terre, à peine plus claire, pour que le texte reste net. */
export const RACINES_SOUS_TEXTE = '#1D3160'
/** Rapport entre la taille dessinée et la taille posée : la feuille reste nette quand l'arbre approche. */
const NET = 1.5

export const borner = (v: number, min = 0, max = 1) => {
    'worklet'
    return Math.min(max, Math.max(min, v))
}
export const tenir = (a: number, b: number, t: number) => {
    'worklet'
    return a + (b - a) * t
}
/** Taille de l'arbre selon sa croissance : pousse, puis arbre entier. */
export const stature = (g: number) => {
    'worklet'
    return tenir(0.4, 1, g)
}
/** Gonflement du pied quand la sève y arrive (0 à 1). */
const battre = (c: number) => {
    'worklet'
    return Math.max(0, 1 - Math.abs(c - 0.84) / 0.12)
}

export interface Scene {
    largeur: number
    ciel: number
    k: number
    /** Croissance, bornée à 0-1 (l'accueil la dépasse pour ses étapes suivantes). */
    p: SharedValue<number>
    /** Arrivée de la pousse, 0 à 1. */
    intro: SharedValue<number>
    /** Phase du vent, en radians. */
    vent: SharedValue<number>
    /** Battement de la sève, 0 à 1. */
    coeur: SharedValue<number>
}

/** Tronc et branches, pied sur l'horizon. */
export function Bois({ largeur, ciel, k, p, intro }: Scene) {
    const trace = useAnimatedProps(() => {
        const g = borner(p.get())
        const e = k * stature(g) * borner((intro.get() - 0.35) / 0.4, 0.02)
        return { d: dessiner(BRANCHES, g, largeur / 2, ciel, e) }
    })
    return <Svg width={largeur} height={ciel} style={styles.sol}><PathAnime animatedProps={trace} fill={palette.rouge} /></Svg>
}

export function Feuillage({ cote, fonce }: { cote: number; fonce: boolean }) {
    const [corps, nervure] = fonce ? [palette.vertTexte, palette.vert] : [palette.vert, palette.vertTexte]
    return (
        <Svg width={cote} height={cote} viewBox="0 0 100 100">
            <Path d={TRACE_FEUILLE} fill={corps} />
            <Path d="M50 97L50 32" stroke={nervure} strokeWidth={2.4} strokeLinecap="round" />
        </Svg>
    )
}

export function FeuilleVive({ f, largeur, k, p, vent }: Scene & { f: Feuille }) {
    const cote = f.taille * k * NET
    const style = useAnimatedStyle(() => {
        const g = borner(p.get())
        const e = k * stature(g)
        const ouverte = borner((g - f.seuil) / 0.16)
        return {
            transform: [
                { translateX: largeur / 2 + f.x * e - cote / 2 }, { translateY: f.y * e },
                { rotate: `${f.angle + Math.sin(vent.get() + f.phase) * 0.09}rad` }, { scale: (1 - (1 - ouverte) * (1 - ouverte)) / NET },
            ],
        }
    })
    return <Animated.View style={[styles.sol, styles.attache, { width: cote, height: cote }, style]}><Feuillage cote={cote} fonce={f.fonce} /></Animated.View>
}

/** Les deux premières feuilles de la pousse : elles s'effacent quand les branches les remplacent. */
export function Pousse({ sens, largeur, k, p, intro, vent, coeur }: Scene & { sens: 1 | -1 }) {
    const cote = 50 * k * 2
    const style = useAnimatedStyle(() => {
        const g = borner(p.get())
        const nee = borner((intro.get() - 0.55 - (sens > 0 ? 0.08 : 0)) / 0.35)
        const a = (1 - (1 - nee) * (1 - nee)) * (1 - borner((g - 0.18) / 0.25))
        const leve = borner((intro.get() - 0.35) / 0.4)
        return {
            transform: [
                { translateX: largeur / 2 - cote / 2 }, { translateY: -150 * k * stature(g) * leve },
                { rotate: `${sens * (0.95 + Math.sin(vent.get() + sens) * 0.07 - battre(coeur.get()) * 0.2)}rad` }, { scale: (a / 2) * (1 + battre(coeur.get()) * 0.16) },
            ],
        }
    })
    return <Animated.View style={[styles.sol, styles.attache, { width: cote, height: cote }, style]}><Feuillage cote={cote} fonce={sens < 0} /></Animated.View>
}

/** L'arbre seul, à la croissance `part` (0 : pousse, 1 : arbre entier). Il pousse à l'arrivée, puis
    chaque nouveau `souffle` lui envoie un coup de vent (retour sur l'écran, doigt posé). */
export function ArbreVivant({ largeur, ciel, k, part, souffle }: { largeur: number; ciel: number; k: number; part: number; souffle: number }) {
    const p = useSharedValue(0)
    const intro = useSharedValue(0)
    const vent = useSharedValue(0)
    const coeur = useSharedValue(0)
    const ouvert = useOuvert()
    useEffect(() => { if (ouvert) intro.set(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) })) }, [ouvert, intro])
    useEffect(() => { if (ouvert) p.set(withDelay(350, withTiming(part, { duration: 1700, easing: Easing.bezier(0.3, 0.1, 0.2, 1) }))) }, [ouvert, part, p])
    useEffect(() => {
        vent.set(0)
        vent.set(withTiming(Math.PI * 4, { duration: 2600, easing: Easing.bezier(0.2, 0.5, 0.4, 1) }))
    }, [souffle, vent])
    const scene = { largeur, ciel, k, p, intro, vent, coeur }
    return (
        <View style={{ width: largeur, height: ciel }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Bois {...scene} />
            <Pousse sens={-1} {...scene} />
            <Pousse sens={1} {...scene} />
            {FEUILLES.map((f, i) => (f.seuil < part ? <FeuilleVive key={i} f={f} {...scene} /> : null))}
        </View>
    )
}

const styles = StyleSheet.create({
    sol: { position: 'absolute', left: 0, bottom: 0 },
    /** Pivot au pied de la feuille. */
    attache: { transformOrigin: ['50%', '98%', 0] },
})
