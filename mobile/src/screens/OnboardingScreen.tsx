/* Accueil du premier lancement : une seule scène, conduite au doigt en trois temps, aux couleurs de
   l'emblème (terre bleu nuit, ciel jaune, arbre rouge, feuilles vertes).
     0. sous terre : chaque racine part d'un lieu de la diaspora, et sa sève remonte vers la pousse,
        toutes ensemble, comme un battement ;
     1. l'arbre grandit, et ses branches portent ce que l'agence règle ;
     2. les feuilles couvrent le ciel, puis s'écartent sur une vraie remise de la nationalité
        (public/images/histoire/attestation-3.jpeg du site).
   Les phrases reprennent la voix de la publicité validée (Com RGB/video2).
   Tout part de `p` (0 à 2) : le doigt (vers le haut ou vers la gauche) ou « Continuer » le font avancer,
   Retour le ramène. « J'ai déjà un compte » passe tout. Réduire les animations : les états se posent
   sans trajet (Reanimated). AppNavigator garde le drapeau onboarding_complete_v2. */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { BackHandler, Image, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Haptics from 'expo-haptics'
import Svg from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'
import Animated, {
    Easing, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming,
} from 'react-native-reanimated'
import { FEUILLES, RACINES, dessiner, seve } from '../components/g/arbre'
import { Bois, Feuillage, FeuilleVive, PathAnime, Pousse, RACINES_SOUS_TEXTE, borner, stature, tenir, type Scene } from '../components/g/ArbreVivant'
import { Bouton } from '../components/g/Bouton'
import { useOuvert } from '../components/g/Lancement'
import { useLang } from '../contexts/LangContext'
import { couleurs, espace, palette, polices, texte } from '../config/theme'

const ETAPES = [
    { titre: 'Vos racines sont ici', phrase: 'Vos ancêtres n’ont pas choisi de partir. Vous\u00A0pouvez choisir de revenir.' },
    { titre: 'Oui, c’est possible', phrase: 'Retour Gagnant Bénin est agréée par l’État. Un conseiller vous suit à chaque étape.' },
    { titre: 'Vous êtes chez vous', phrase: 'Ils viennent de recevoir leur nationalité béninoise. À votre tour.' },
] as const
const FIN = ETAPES.length - 1

/** Grandes racines (sans leurs radicelles) : la sève les remonte. */
const GRANDES = RACINES.slice(0, 7)
/** Lieux de la diaspora, au bout des racines (pointe en repère d'arbre, côté où le mot s'aligne). */
const LIEUX: { nom: string; x: number; y: number; cote: 'left' | 'center' | 'right' }[] = [
    { nom: 'Martinique', x: -172, y: 190, cote: 'left' },
    { nom: 'Haïti', x: 182, y: 168, cote: 'right' },
    { nom: 'Guadeloupe', x: -92, y: 262, cote: 'center' },
    { nom: 'Brésil', x: 112, y: 250, cote: 'center' },
    { nom: 'États-Unis', x: 12, y: 300, cote: 'center' },
]
/** Ce que l'agence règle, au bout des branches (attache en repère d'arbre). */
const SOLUTIONS: { mot: string; x: number; y: number }[] = [
    { mot: 'Nationalité', x: -26, y: -322 }, { mot: 'Passeport', x: 34, y: -344 },
    { mot: 'Logement', x: -66, y: -254 }, { mot: 'Entreprise', x: 62, y: -272 },
    { mot: 'Séjours', x: -84, y: -188 }, { mot: 'Ancêtres', x: 78, y: -200 },
]
/** Largeur réservée à une solution : le mot s'aligne sur son attache. */
const SOLUTION = 170
/** Durée d'un battement : la sève part des pointes et arrive au pied. */
const BATTEMENT = 2600

/* ── Rideau de feuilles (étape 2) ──
   Positions des centres : x en part de la largeur depuis le milieu, y en part du ciel depuis l'horizon. */
const TROU = 0.5 // Moment où le ciel est entièrement couvert : le décor change derrière.
const RIDEAU = [-0.95, -0.65, -0.35, -0.05].flatMap((y, rang) =>
    [-0.42, -0.14, 0.14, 0.42].map((x, i) => ({
        x: x + (rang % 2 ? 0.07 : -0.05), y,
        angle: ((rang * 4 + i) * 2.4) % (Math.PI * 2) - Math.PI,
        fonce: (rang + i) % 2 === 0,
        retard: Math.min(0.18, Math.hypot(x, y + 0.6) * 0.24),
        phase: rang * 1.3 + i * 2.1,
    })))
/* Feuilles qui restent pour encadrer la photo : attache, direction, taille (dp pour 384 de large).
   Elles sortent de terre, au pied du groupe : visages, poing et documents levés restent dégagés. */
const CADRE: [number, number, number, number][] = [
    [-0.47, 0.03, 0.22, 138], [-0.24, 0.05, -0.24, 96], [-0.56, -0.12, 0.8, 104], [-0.04, 0.05, 0.12, 66],
    [0.47, 0.03, -0.24, 142], [0.22, 0.05, 0.26, 92], [0.56, -0.13, -0.82, 108],
]
/** Place dans CADRE des feuilles gardées : les plus hautes, chacune de son côté. Les autres sortent. */
const PLACES = (() => {
    const libres = RIDEAU.map((f, i) => ({ f, i }))
    const places = new Map<number, number>()
    CADRE.forEach(([x], rang) => {
        const k = libres.findIndex(({ f }) => (x < 0) === (f.x < 0))
        places.set(libres[k].i, rang)
        libres.splice(k, 1)
    })
    return places
})()

/** Racines : tracées à l'arrivée, rouges sous terre, puis fondues dans la terre quand l'arbre sort. */
function Racines({ largeur, etire, p, intro, coeur }: Pick<Scene, 'largeur' | 'p' | 'intro' | 'coeur'> & { etire: number }) {
    const k = largeur / 384
    const hauteur = 320 * k
    const trace = useAnimatedProps(() => ({ d: dessiner(RACINES, borner((intro.get() - 0.16) / 0.84), largeur / 2, 6 * k, k) }))
    const lumiere = useAnimatedProps(() => ({ d: intro.get() < 1 ? 'M0 0' : seve(GRANDES, coeur.get(), 0.13, largeur / 2, 6 * k, k) }))
    const vives = useAnimatedStyle(() => ({ opacity: 1 - borner((p.get() - 0.08) / 0.5) }))
    // Petit écran : les racines s'étalent au lieu de passer sous le titre, puis reprennent leur hauteur.
    const pose = useAnimatedStyle(() => ({ transform: [{ scaleY: tenir(etire, 1, borner(p.get())) }] }))
    return (
        <View style={{ width: largeur, height: hauteur, marginTop: -6 * k }}>
            <Animated.View style={[styles.pose, styles.dHaut, { width: largeur, height: hauteur }, pose]}>
                <Svg width={largeur} height={hauteur} style={styles.pose}><PathAnime animatedProps={trace} fill={RACINES_SOUS_TEXTE} /></Svg>
                <Animated.View style={[styles.pose, vives]}>
                    <Svg width={largeur} height={hauteur}>
                        <PathAnime animatedProps={trace} fill={palette.rouge} />
                        <PathAnime animatedProps={lumiere} stroke={palette.jaune} strokeWidth={3.4 * k} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </Svg>
                </Animated.View>
            </Animated.View>
            {LIEUX.map((l, i) => <Lieu key={l.nom} l={l} rang={i} k={k} etire={etire} largeur={largeur} p={p} intro={intro} />)}
        </View>
    )
}

/** Nom de lieu sous la pointe de sa racine, posé quand elle y arrive. */
function Lieu({ l, rang, k, etire, largeur, p, intro }: { l: (typeof LIEUX)[number]; rang: number; k: number; etire: number } & Pick<Scene, 'largeur' | 'p' | 'intro'>) {
    const { t } = useLang()
    const style = useAnimatedStyle(() => {
        const vu = borner((intro.get() - 0.62 - rang * 0.06) / 0.14)
        return { opacity: vu * (1 - borner(p.get() / 0.22)), transform: [{ translateY: (1 - vu) * 10 }] }
    })
    const place = l.cote === 'center' ? { left: largeur / 2 + l.x * k - 70 } : l.cote === 'left' ? { left: espace.marge } : { right: espace.marge }
    return (
        <Animated.Text style={[styles.lieu, { top: 6 * k + l.y * k * etire + 5, textAlign: l.cote }, place, style]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {t(l.nom)}
        </Animated.Text>
    )
}

/** Une solution au bout de sa branche : feuille blanche à pointe, tournée vers l'attache. */
function Solution({ s, rang, largeur, k, p, vent }: Scene & { s: (typeof SOLUTIONS)[number]; rang: number }) {
    const { t } = useLang()
    const droite = s.x > 0
    const taille = borner(k, 0.76, 1)
    const style = useAnimatedStyle(() => {
        const g = borner(p.get())
        const n = borner((g - 0.56 - rang * 0.045) / 0.2)
        const e = 1 - (1 - n) * (1 - n) * (1 - n)
        const sens = droite ? 1 : -1
        return {
            opacity: n > 0 ? 1 : 0,
            transform: [
                { translateX: largeur / 2 + s.x * k * stature(g) - (droite ? 0 : SOLUTION) }, { translateY: s.y * k * stature(g) },
                { rotate: `${sens * ((1 - e) * -0.9 + Math.sin(vent.get() + rang * 1.3) * 0.022)}rad` }, { scale: tenir(0.3, 1, e) * taille },
            ],
        }
    })
    return (
        <Animated.View style={[styles.sol, styles.solution, droite ? styles.solutionD : styles.solutionG, style]}>
            <View style={[styles.feuilleMot, droite ? styles.pointeG : styles.pointeD]}>
                <Text style={styles.motSolution} numberOfLines={1} allowFontScaling={false}>{t(s.mot)}</Text>
            </View>
        </Animated.View>
    )
}

/** Feuille du rideau : jaillit du houppier, couvre sa part de ciel, puis va encadrer la photo ou sort. */
function FeuilleRideau({ f, place, largeur, ciel, p, vent }: Scene & { f: (typeof RIDEAU)[number]; place?: number }) {
    const dp = largeur / 384
    const cote = 168 * dp
    const couvre = Math.max(largeur * 0.82, ciel * 0.62) / cote
    const cadre = place === undefined ? undefined : CADRE[place]
    const fin = cadre
        ? {
            x: cadre[0] * largeur + Math.sin(cadre[2]) * cadre[3] * dp * 0.48,
            y: cadre[1] * ciel - Math.cos(cadre[2]) * cadre[3] * dp * 0.48,
            // Même tour, par le plus court chemin.
            angle: f.angle + Math.atan2(Math.sin(cadre[2] - f.angle), Math.cos(cadre[2] - f.angle)),
            echelle: (cadre[3] * dp) / cote,
        }
        : { x: Math.sign(f.x) * largeur * 1.05, y: f.y * ciel + 40, angle: f.angle + Math.sign(f.x) * 0.9, echelle: couvre * 0.8 }
    const style = useAnimatedStyle(() => {
        const u = borner(p.get() - 1)
        const n = borner((u - f.retard) / 0.3)
        const nee = 1 - (1 - n) * (1 - n)
        const o = borner((u - TROU) / (1 - TROU))
        const ouvre = 1 - (1 - o) * (1 - o) * (1 - o)
        const loin = tenir(0.3, 1, nee)
        const x = f.x * largeur * loin
        const y = tenir(-0.55, f.y, loin) * ciel
        return {
            opacity: n > 0 ? 1 : 0,
            transform: [
                { translateX: largeur / 2 - cote / 2 + tenir(x, fin.x, ouvre) },
                { translateY: cote / 2 + tenir(y, fin.y, ouvre) },
                { rotate: `${tenir(f.angle - (1 - nee) * 1.2, fin.angle, ouvre) + Math.sin(vent.get() + f.phase) * 0.045}rad` },
                { scale: tenir(couvre * nee, fin.echelle, ouvre) },
            ],
        }
    })
    return <Animated.View style={[styles.sol, { width: cote, height: cote }, style]}><Feuillage cote={cote} fonce={f.fonce} /></Animated.View>
}

/** Un mot du titre : il monte à sa place en suivant le doigt, puis s'échappe par le haut. */
function Mot({ mot, rang, etape, p, intro }: { mot: string; rang: number; etape: number } & Pick<Scene, 'p' | 'intro'>) {
    const style = useAnimatedStyle(() => {
        const v = p.get()
        const entre = etape === 0 ? borner((intro.get() - 0.4 - rang * 0.05) / 0.35) : borner((v - etape + 0.6 - rang * 0.035) / 0.3)
        const sort = borner((v - etape - rang * 0.02) / 0.28)
        return { opacity: entre * (1 - sort), transform: [{ translateY: (1 - entre) * 34 - sort * 34 }] }
    })
    return <Animated.Text style={[styles.titre, style]}>{mot}</Animated.Text>
}

function TexteEtape({ etape, actif, p, intro, onHauteur }: { etape: number; actif: boolean; onHauteur: (h: number) => void } & Pick<Scene, 'p' | 'intro'>) {
    const { t } = useLang()
    const titre = t(ETAPES[etape].titre)
    const mots = titre.split(' ')
    const phrase = useAnimatedStyle(() => {
        const v = p.get()
        const entre = etape === 0 ? borner((intro.get() - 0.7) / 0.3) : borner((v - etape + 0.38) / 0.26)
        return { opacity: entre * (1 - borner((v - etape) / 0.2)) }
    })
    return (
        <View
            style={styles.texteEtape}
            onLayout={e => onHauteur(e.nativeEvent.layout.height)}
            accessible={actif}
            accessibilityRole="header"
            accessibilityLabel={`${titre}. ${t(ETAPES[etape].phrase)}`}
            accessibilityElementsHidden={!actif}
            importantForAccessibility={actif ? 'yes' : 'no-hide-descendants'}
        >
            <View style={styles.mots}>
                {mots.map((mot, i) => <Mot key={`${mot}${i}`} mot={mot} rang={i} etape={etape} p={p} intro={intro} />)}
            </View>
            <Animated.Text style={[texte.corps, styles.phrase, phrase]} textBreakStrategy="balanced">{t(ETAPES[etape].phrase)}</Animated.Text>
        </View>
    )
}

export default function OnboardingScreen({ onComplete }: { onComplete: (suite?: 'Register') => void }) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const [cadre, setCadre] = useState({ largeur: 0, hauteur: 0 })
    const [hTextes, setHTextes] = useState(0)
    const [hBas, setHBas] = useState(0)
    const [etape, setEtape] = useState(0)

    const p = useSharedValue(0)
    const intro = useSharedValue(0)
    const vent = useSharedValue(0)
    const coeur = useSharedValue(0)
    const depart = useSharedValue(0)

    const ouvert = useOuvert()
    const { largeur, hauteur } = cadre
    const pret = largeur > 0 && hBas > 0
    const haut = insets.top + 64
    /** Horizon : haut sous terre (étape 0), puis posé sur le bloc de texte. */
    const horizonRacines = haut + borner(hauteur * 0.11, 60, 92)
    const ciel = Math.max(horizonRacines, hauteur - hBas)
    const k = Math.min((largeur - 12) / 388, (ciel - haut) / 402)
    /** Hauteur laissée aux racines et à leurs noms au-dessus du titre, sur leur hauteur naturelle. */
    const etire = borner((ciel - horizonRacines - 26) / ((306 * largeur) / 384), 0.3, 1)

    const premierBattement = useCallback(() => {
        const coup = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}) }
        coup()
        setTimeout(coup, 150)
    }, [])

    useEffect(() => {
        if (!pret || !ouvert) return
        intro.set(withDelay(120, withTiming(1, { duration: 2300, easing: Easing.bezier(0.3, 0.6, 0.3, 1) })))
        vent.set(withRepeat(withTiming(Math.PI * 2, { duration: 5200, easing: Easing.linear }), -1))
        coeur.set(withDelay(2420, withRepeat(withTiming(1, { duration: BATTEMENT, easing: Easing.linear }), -1)))
    }, [pret, ouvert, intro, vent, coeur])
    /* La première fois que la sève atteint la pousse, le téléphone bat avec elle. */
    const senti = useSharedValue(false)
    useAnimatedReaction(() => coeur.get() > 0.8 && p.get() < 0.3, atteint => {
        if (!atteint || senti.get()) return
        senti.set(true)
        scheduleOnRN(premierBattement)
    })

    const aller = useCallback((n: number) => {
        p.set(withTiming(n, { duration: n === FIN ? 2100 : 1700, easing: Easing.bezier(0.5, 0.04, 0.24, 1) }))
    }, [p])

    const changer = useCallback((n: number) => {
        setEtape(n)
        const retour = n === FIN ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        retour.catch(() => {})
    }, [])
    useAnimatedReaction(() => Math.round(p.get()), (n, avant) => {
        if (avant !== null && n !== avant) scheduleOnRN(changer, n)
    })

    useEffect(() => {
        const abonnement = BackHandler.addEventListener('hardwareBackPress', () => {
            if (etape === 0) return false
            aller(etape - 1)
            return true
        })
        return () => abonnement.remove()
    }, [etape, aller])

    const geste = useMemo(() => {
        const course = Math.max(1, hauteur * 0.5)
        return Gesture.Pan()
            .activeOffsetX([-14, 14])
            .activeOffsetY([-14, 14])
            .onStart(() => { depart.set(p.get()) })
            .onUpdate(e => {
                const pousse = Math.abs(e.translationX) > Math.abs(e.translationY) ? -e.translationX : -e.translationY
                const v = depart.get() + pousse / course
                // Aux deux bouts, la scène résiste au lieu de s'arrêter net.
                p.set(v < 0 ? v * 0.12 : v > FIN ? FIN + (v - FIN) * 0.12 : v)
            })
            .onEnd(e => {
                const vitesse = -(Math.abs(e.velocityX) > Math.abs(e.velocityY) ? e.velocityX : e.velocityY) / course
                const cible = borner(Math.round(p.get() + vitesse * 0.22), 0, FIN)
                p.set(withSpring(cible, { duration: 900, dampingRatio: 1, velocity: vitesse }))
            })
    }, [hauteur, p, depart])

    const horizon = useAnimatedStyle(() => {
        const leve = borner(intro.get() / 0.5)
        const pose = tenir(horizonRacines, ciel, borner(p.get()))
        return { transform: [{ translateY: tenir(hauteur, pose, 1 - (1 - leve) * (1 - leve)) }] }
    })
    /* L'œil approche de l'arbre ; une fois le ciel couvert de feuilles, la photo prend sa place derrière elles. */
    const arbre = useAnimatedStyle(() => {
        const u = borner(p.get() - 1)
        return { opacity: u < TROU ? 1 : 0, transform: [{ scale: 1 + u * 1.6 }] }
    })
    const photo = useAnimatedStyle(() => {
        const u = borner(p.get() - 1)
        return { opacity: u < TROU ? 0 : 1, transform: [{ scale: 1.36 - 0.36 * u }] }
    })
    const marque = useAnimatedStyle(() => ({ opacity: borner(intro.get() / 0.3) * (1 - borner((p.get() - 1.05) / 0.25)) }))

    const scene = { largeur, ciel, k, p, intro, vent, coeur }
    const dernier = etape === FIN
    return (
        <GestureDetector gesture={geste}>
            <View style={styles.ecran} onLayout={e => setCadre({ largeur: e.nativeEvent.layout.width, hauteur: e.nativeEvent.layout.height })}>
                <StatusBar style={dernier ? 'light' : 'dark'} />
                {pret ? (
                    <View style={[styles.pose, { width: largeur, height: hauteur }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <Animated.View style={[styles.pose, horizon]}><Racines largeur={largeur} etire={etire} p={p} intro={intro} coeur={coeur} /></Animated.View>
                        <Animated.View style={[styles.ciel, { top: -hauteur, width: largeur, height: hauteur }, horizon]}>
                            <Animated.View style={[styles.sol, { width: largeur, height: ciel }, photo]}>
                                <Image source={require('../../assets/images/accueil-ceremonie.jpg')} style={{ width: largeur, height: ciel }} resizeMode="cover" />
                            </Animated.View>
                            <Animated.View style={[styles.sol, { width: largeur, height: ciel, transformOrigin: ['50%', ciel - 230 * k, 0] }, arbre]}>
                                <Bois {...scene} />
                                <Pousse sens={-1} {...scene} />
                                <Pousse sens={1} {...scene} />
                                {FEUILLES.map((f, i) => <FeuilleVive key={i} f={f} {...scene} />)}
                                {SOLUTIONS.map((s, i) => <Solution key={s.mot} s={s} rang={i} {...scene} />)}
                            </Animated.View>
                            {RIDEAU.map((f, i) => <FeuilleRideau key={i} f={f} place={PLACES.get(i)} {...scene} />)}
                        </Animated.View>
                    </View>
                ) : null}

                <Animated.View style={[styles.marque, { top: insets.top + espace.e3 }, marque]} pointerEvents="none">
                    <Text style={[texte.titreFort, styles.nom]}>Retour Gagnant Bénin</Text>
                </Animated.View>

                <View style={[styles.bas, { paddingBottom: insets.bottom + espace.e4 }]} onLayout={e => setHBas(e.nativeEvent.layout.height)}>
                    <View style={{ height: hTextes }} accessibilityLiveRegion="polite">
                        {ETAPES.map((_, i) => (
                            <TexteEtape key={i} etape={i} actif={i === etape} p={p} intro={intro} onHauteur={h => setHTextes(avant => Math.max(avant, h))} />
                        ))}
                    </View>
                    <Bouton
                        libelle={dernier ? t('Créer mon compte') : t('Continuer')}
                        plein
                        onPress={() => (dernier ? onComplete('Register') : aller(etape + 1))}
                        style={styles.action}
                    />
                    <View style={styles.liens}>
                        <Bouton libelle={t('J’ai déjà un compte')} variante="texte-encre" onPress={() => onComplete()} />
                    </View>
                </View>
            </View>
        </GestureDetector>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.emblemeFond, overflow: 'hidden' },
    pose: { position: 'absolute', top: 0, left: 0 },
    ciel: { position: 'absolute', left: 0, backgroundColor: palette.jaune, overflow: 'hidden' },
    sol: { position: 'absolute', left: 0, bottom: 0 },
    marque: { position: 'absolute', left: espace.gouttiere },
    nom: { color: palette.encreSurJaune, letterSpacing: -0.4 },
    bas: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: espace.gouttiere, paddingTop: espace.e6 },
    texteEtape: { position: 'absolute', top: 0, left: 0, right: 0 },
    mots: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 9 },
    titre: { fontFamily: polices.fort, fontSize: 34, lineHeight: 39, letterSpacing: -0.9, color: couleurs.surEncre },
    phrase: { color: couleurs.surEncre, marginTop: espace.e3 },
    action: { marginTop: espace.e6 },
    liens: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: espace.e2 },
    dHaut: { transformOrigin: ['50%', 0, 0] },
    lieu: { position: 'absolute', width: 140, fontFamily: polices.moyen, fontSize: 13, lineHeight: 17, color: couleurs.surEncre },
    solution: { width: SOLUTION, height: 38 },
    solutionG: { alignItems: 'flex-end', transformOrigin: ['100%', '100%', 0] },
    solutionD: { alignItems: 'flex-start', transformOrigin: [0, '100%', 0] },
    feuilleMot: { height: 38, borderRadius: 19, paddingHorizontal: 15, justifyContent: 'center', backgroundColor: couleurs.surface },
    pointeG: { borderBottomLeftRadius: 2 },
    pointeD: { borderBottomRightRadius: 2 },
    motSolution: { fontFamily: polices.fort, fontSize: 15, lineHeight: 20, color: couleurs.texte },
})
