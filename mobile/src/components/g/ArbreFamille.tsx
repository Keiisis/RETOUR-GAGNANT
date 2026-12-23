/* L'arbre de famille : vous au ras du sol, l'arbre de l'emblème au-dessus de vous, vos ascendants dans
   les racines. À l'ouverture les racines descendent, une génération après l'autre. Une personne retrouvée
   a sa racine et fait grandir l'arbre ; une place vide reste en pointillés. Un doigt déplace la vue, deux
   doigts la grossissent, un appui ouvre la fiche. Tout tourne sur le fil d'affichage. */
import React, { useEffect, useMemo, useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Svg, { Path } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'
import Animated, { Easing, FadeIn, FadeOut, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDecay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated'
import { couleurs, espace, mouvement, palette, polices, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { compterRetrouvees, nomDe, placer, type Noeud, type Personne, type Racine } from '../../lib/arbre-famille'
import { Appui } from './Appui'
import { ArbreVivant, PathAnime, borner } from './ArbreVivant'
import { dessiner, membre } from './arbre'
import { BoutonRond } from './Bouton'

const PORTRAIT = 60
const MOI = 76
const COLONNE = 98
/** Portrait et ses deux textes. */
const CASE = 140
const RANGEE = CASE + 46
/** Du sol aux parents : votre demi-portrait, votre nom, l'élan des racines. */
const PREMIERE = 160
const CIEL = 198
/** Du sol au nœud où la fratrie rejoint votre racine : juste sous votre nom. */
const NOEUD = 106
const BORD = espace.e2
/** Largeur des racines, génération par génération : larges à votre pied, fines au bout. */
const TRAITS = [20, 11, 7, 5, 3.5, 3]
/** Ascendants à retrouver pour que l'arbre soit entier : parents et grands-parents. */
const ENTIER = 6
/** Pointillés des places à retrouver, sur la terre. */
const POINTILLES = '#7383AE'

const cote = (n: Noeud, vous: Noeud) => (n === vous ? MOI : PORTRAIT)
const haut = (n: Noeud, vous: Noeud) => (n.niveau > 0 ? CIEL + PREMIERE + (n.niveau - 1) * RANGEE : n.niveau < 0 ? CIEL - RANGEE : CIEL - cote(n, vous) / 2)

/** Part d'une génération dans la pousse générale (0 à 1). */
const etape = (p: number, rang: number, total: number) => {
    'worklet'
    return borner(p * (total + 1) - rang)
}

type Point = [number, number]

/** Une racine descend droit derrière le nom, puis file vers son portrait. Fratrie : elle rejoint la vôtre.
    Enfant : une tige monte de vous jusqu'à son nom. */
function tracer(r: Racine, vous: Noeud): { points: Point[]; largeurs: number[] } {
    const { de, vers, niveau } = r
    if (niveau < 0) {
        const [x0, y0, x1, y1] = [vers.x, CIEL - 14, de.x, haut(de, vous) + PORTRAIT + 38]
        const dx = x1 - x0
        return { points: [[x0, y0], [x0 + dx * 0.45, y0 - 16], [x0 + dx * 0.92, y0 - 26], [x1, y1]], largeurs: [6, 5, 4, 3] }
    }
    const [x0, y0] = [de.x, haut(de, vous) + cote(de, vous) - 8]
    const fratrie = vers === vous
    const [x1, y1] = fratrie ? [vous.x, CIEL + NOEUD] : [vers.x, haut(vers, vous) + 4]
    const [dx, dy] = [x1 - x0, y1 - y0]
    if (fratrie) return { points: [[x0, y0], [x0, y0 + dy * 0.62], [x0 + dx * 0.3, y0 + dy * 0.96], [x1, y1]], largeurs: [6, 6, 6, 8] }
    const e = TRAITS[Math.min(niveau, TRAITS.length - 1)]
    const f = TRAITS[Math.min(niveau + 1, TRAITS.length - 1)] * 0.85
    return { points: [[x0, y0], [x0, y0 + dy * 0.5], [x0 + dx * 0.14, y0 + dy * 0.64], [x0 + dx * 0.82, y0 + dy * 0.8], [x1, y1]], largeurs: [e, e, e * 0.95, f * 1.15, f] }
}

function Trace({ r, vous, p, total }: { r: Racine; vous: Noeud; p: SharedValue<number>; total: number }) {
    const rang = Math.max(0, r.niveau)
    const { gauche, sommet, l, h, bois, d } = useMemo(() => {
        const { points, largeurs } = tracer(r, vous)
        const marge = 16
        const [xs, ys] = [points.map(q => q[0]), points.map(q => q[1])]
        const [g, s] = [Math.min(...xs) - marge, Math.min(...ys) - marge]
        const local = points.map(([a, b]): Point => [a - g, b - s])
        const m = membre(local, largeurs, 0, 1)
        /* La même ligne centrale, en pointillés, pour une place à retrouver. */
        let trait = ''
        for (let i = 0; i < m.m.length; i += 5) trait += `${i ? 'L' : 'M'}${m.m[i].toFixed(1)} ${m.m[i + 1].toFixed(1)}`
        return { gauche: g, sommet: s, l: Math.max(...xs) - g + marge, h: Math.max(...ys) - s + marge, bois: [m], d: trait }
    }, [r, vous])
    const pousse = useAnimatedProps(() => ({ d: dessiner(bois, etape(p.get(), rang + 0.2, total), 0, 0, 1) }))
    const fondu = useAnimatedStyle(() => ({ opacity: etape(p.get(), rang + 0.6, total) }))
    const cadre = [styles.pose, { left: gauche, top: sommet, width: l, height: h }]
    return r.connue ? (
        <View style={cadre} pointerEvents="none"><Svg width={l} height={h}><PathAnime animatedProps={pousse} fill={r.niveau < 0 ? palette.vert : palette.rouge} /></Svg></View>
    ) : (
        <Animated.View style={[cadre, fondu]} pointerEvents="none">
            <Svg width={l} height={h}><Path d={d} stroke={POINTILLES} strokeWidth={1.5} strokeDasharray={[3, 6]} strokeLinecap="round" fill="none" /></Svg>
        </Animated.View>
    )
}

export function Portrait({ personne, vous, photo, taille = PORTRAIT }: { personne: Personne | null; vous?: boolean; photo?: string | null; taille?: number }) {
    const uri = personne?.avatar_url || photo
    const rond = { width: taille, height: taille, borderRadius: taille / 2 }
    if (uri) return <Image source={{ uri }} style={[rond, styles.photo]} accessibilityIgnoresInvertColors />
    const initiales = personne ? `${(personne.first_name || '').charAt(0)}${(personne.last_name || '').charAt(0)}`.toUpperCase() : ''
    if (!initiales) return <View style={[rond, styles.vide]} />
    return (
        <View style={[rond, styles.plein, vous && styles.vous]}>
            <Text style={{ fontFamily: polices.fort, fontSize: taille * 0.34, color: couleurs.emblemeFond }} allowFontScaling={false}>{initiales}</Text>
        </View>
    )
}

function Case({ n, vous, p, total, photo, onPress }: { n: Noeud; vous: Noeud; p: SharedValue<number>; total: number; photo?: string | null; onPress: (personne: Personne) => void }) {
    const { t } = useLang()
    const rang = Math.max(0, n.niveau)
    const arrive = useAnimatedStyle(() => {
        const a = n === vous ? 1 : etape(p.get(), rang, total)
        return { opacity: a, transform: [{ scale: 0.86 + 0.14 * a }] }
    })
    const nom = n.personne ? nomDe(n.personne) : ''
    const ciel = n.niveau < 0
    const fond = ciel ? styles.surCiel : styles.surTerre
    const contenu = (
        <>
            <Portrait personne={n.personne} vous={n === vous} photo={photo} taille={cote(n, vous)} />
            {/* Fond de la couleur du sol : la racine passe derrière le nom sans le barrer. */}
            <View style={[styles.textes, fond]}>
                <Text style={[texte.note, styles.lisible, styles.nom, { color: ciel ? couleurs.emblemeFond : nom ? couleurs.surEncre : couleurs.surEncre2 }]} numberOfLines={2} maxFontSizeMultiplier={1.2}>{nom || t('À retrouver')}</Text>
                <Text style={[texte.note, styles.lisible, styles.centre, { color: ciel ? couleurs.emblemeFond : couleurs.surEncre2 }]} numberOfLines={2} maxFontSizeMultiplier={1.2}>{t(n.lien)}</Text>
            </View>
        </>
    )
    return (
        <Animated.View style={[styles.pose, { left: n.x - COLONNE / 2, top: haut(n, vous), width: COLONNE }, arrive]}>
            {n.personne && nom ? (
                <Appui enfonce={0.94} onPress={() => onPress(n.personne as Personne)} accessibilityRole="button" accessibilityLabel={`${t(n.lien)}, ${nom}`} style={styles.case}>{contenu}</Appui>
            ) : (
                <View style={styles.case} accessible accessibilityLabel={`${t(n.lien)}, ${t('à retrouver')}`}>{contenu}</View>
            )}
        </Animated.View>
    )
}

export function ArbreFamille({ personnes, photoVous, bas = 0, onPersonne }: { personnes: Personne[]; photoVous?: string | null; /** Marge basse de l'écran. */ bas?: number; onPersonne: (p: Personne) => void }) {
    const { t } = useLang()
    const plan = useMemo(() => placer(personnes, COLONNE), [personnes])
    const { vous, niveaux } = plan
    const [cadre, setCadre] = useState<{ l: number; h: number } | null>(null)
    const p = useSharedValue(0)
    const x = useSharedValue(0)
    const y = useSharedValue(0)
    const k = useSharedValue(1)
    const depart = useSharedValue({ x: 0, y: 0, k: 1 })
    const L = plan.largeur + BORD * 2
    const H = CIEL + PREMIERE + (niveaux - 1) * RANGEE + CASE + bas + espace.e4

    /* Ouverture : toute la largeur si elle tient ; sinon vous au milieu, la lignée dessous. */
    const ouverture = useMemo(() => {
        if (!cadre) return { x: 0, k: 1 }
        const e = Math.max(0.86, Math.min(1.15, cadre.l / L))
        return { k: e, x: L * e <= cadre.l ? (cadre.l - L * e) / 2 : Math.max(cadre.l - L * e, Math.min(0, cadre.l / 2 - (vous.x + BORD) * e)) }
    }, [cadre, L, vous.x])

    useEffect(() => {
        if (!cadre) return
        x.set(ouverture.x); y.set(0); k.set(ouverture.k)
        p.set(withTiming(1, { duration: 700 + niveaux * 450, easing: Easing.bezier(0.3, 0.1, 0.2, 1) }))
    }, [cadre, ouverture, niveaux, p, x, y, k])

    /** Bornes du déplacement à l'échelle `e` : on ne perd jamais l'arbre de vue. */
    const bornes = (e: number) => {
        'worklet'
        const [l, h] = cadre ? [cadre.l, cadre.h] : [0, 0]
        const milieu = (l - L * e) / 2
        return { x0: Math.min(milieu, l - L * e), x1: Math.max(milieu, 0), y0: Math.min(0, h - H * e), y1: 0, libre: L * e > l }
    }
    const glisser = Gesture.Pan().minDistance(8).averageTouches(true)
        .onStart(() => { depart.set({ x: x.get(), y: y.get(), k: k.get() }) })
        .onUpdate(e => {
            const b = bornes(k.get())
            const [g, d] = b.libre ? [b.x0, b.x1] : [b.x0 / 2 + b.x1 / 2, b.x0 / 2 + b.x1 / 2]
            x.set(borner(depart.get().x + e.translationX, g - 40, d + 40))
            y.set(borner(depart.get().y + e.translationY, b.y0 - 40, b.y1 + 40))
        })
        .onEnd(e => {
            const b = bornes(k.get())
            const centre = b.x0 / 2 + b.x1 / 2
            x.set(b.libre ? withDecay({ velocity: e.velocityX, clamp: [b.x0, b.x1], rubberBandEffect: true, rubberBandFactor: 0.8 }) : withSpring(centre, mouvement.ressorts.partie))
            y.set(b.y0 < 0 ? withDecay({ velocity: e.velocityY, clamp: [b.y0, 0], rubberBandEffect: true, rubberBandFactor: 0.8 }) : withSpring(0, mouvement.ressorts.partie))
        })
    const pincer = Gesture.Pinch()
        .onStart(() => { depart.set({ x: x.get(), y: y.get(), k: k.get() }) })
        .onUpdate(e => {
            const d = depart.get()
            const n = borner(d.k * e.scale, 0.45, 1.8)
            k.set(n)
            x.set(e.focalX - (e.focalX - d.x) * (n / d.k))
            y.set(e.focalY - (e.focalY - d.y) * (n / d.k))
        })
        .onEnd(() => {
            const b = bornes(k.get())
            const centre = b.x0 / 2 + b.x1 / 2
            x.set(withSpring(b.libre ? borner(x.get(), b.x0, b.x1) : centre, mouvement.ressorts.partie))
            y.set(withSpring(borner(y.get(), b.y0, 0), mouvement.ressorts.partie))
        })
    const toile = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: k.get() }] }))
    /* « Revenir à vous » n'apparaît que lorsque la vue s'est éloignée. */
    const [loin, setLoin] = useState(false)
    useAnimatedReaction(
        () => Math.abs(x.get() - ouverture.x) > 60 || y.get() < -60 || Math.abs(k.get() - ouverture.k) > 0.12,
        (a, avant) => { if (avant !== null && a !== avant) scheduleOnRN(setLoin, a) },
        [ouverture],
    )
    const recentrer = () => {
        x.set(withSpring(ouverture.x, mouvement.ressorts.plein))
        y.set(withSpring(0, mouvement.ressorts.plein))
        k.set(withSpring(ouverture.k, mouvement.ressorts.plein))
    }

    return (
        <View style={styles.cadre} onLayout={e => { const { width: l, height: h } = e.nativeEvent.layout; setCadre(c => (c && c.l === l && c.h === h ? c : { l, h })) }}>
            <GestureDetector gesture={Gesture.Simultaneous(glisser, pincer)}>
                <View style={styles.cadre} collapsable={false}>
                    {cadre ? (
                        <Animated.View style={[styles.toile, { width: L, height: H }, toile]}>
                            {/* Le ciel déborde largement : aucun bord ne paraît quand la vue glisse ou rétrécit. */}
                            <View style={styles.ciel} />
                            <View style={styles.dedans}>
                                {/* Relevé de 26 : le pied se cache derrière votre portrait et la première pousse dépasse entière. */}
                                <View style={[styles.pose, { left: vous.x - 110, top: -26 }]} pointerEvents="none">
                                    <ArbreVivant largeur={220} ciel={CIEL} k={0.47} part={Math.min(1, compterRetrouvees(personnes) / ENTIER)} souffle={0} />
                                </View>
                                {/* Les places à retrouver d'abord : une racine pleine couvre les pointillés qui partent du même pied. */}
                                {[...plan.racines].sort((a, b) => Number(a.connue) - Number(b.connue)).map(r => <Trace key={r.cle} r={r} vous={vous} p={p} total={niveaux} />)}
                                {plan.noeuds.map(n => <Case key={n.cle} n={n} vous={vous} p={p} total={niveaux} photo={n === vous ? photoVous : undefined} onPress={onPersonne} />)}
                            </View>
                        </Animated.View>
                    ) : null}
                </View>
            </GestureDetector>
            {loin ? <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={[styles.recentrer, { bottom: bas + espace.marge }]}><BoutonRond picto="repere" libelle={t('Revenir à vous')} onPress={recentrer} /></Animated.View> : null}
        </View>
    )
}

const styles = StyleSheet.create({
    cadre: { flex: 1, overflow: 'hidden', backgroundColor: couleurs.emblemeFond },
    toile: { position: 'absolute', left: 0, top: 0, transformOrigin: ['0%', '0%', 0] },
    ciel: { position: 'absolute', left: -1200, right: -1200, top: -900, height: CIEL + 900, backgroundColor: palette.jaune },
    dedans: { position: 'absolute', left: BORD, top: 0, right: BORD, bottom: 0 },
    pose: { position: 'absolute' },
    case: { alignItems: 'center' },
    photo: { backgroundColor: couleurs.avatarFond },
    plein: { backgroundColor: couleurs.avatarFond, alignItems: 'center', justifyContent: 'center' },
    vous: { backgroundColor: couleurs.surface },
    vide: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: POINTILLES, backgroundColor: couleurs.emblemeFond },
    textes: { paddingTop: espace.e1, paddingHorizontal: espace.e1, paddingBottom: 2, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
    surTerre: { backgroundColor: couleurs.emblemeFond },
    surCiel: { backgroundColor: palette.jaune },
    /* L'arbre s'ouvre réduit jusqu'à 0,86 : 14 ici = 12 à l'écran. */
    lisible: { fontSize: 14, lineHeight: 17, letterSpacing: 0 },
    nom: { fontFamily: polices.fort, textAlign: 'center' },
    centre: { textAlign: 'center' },
    recentrer: { position: 'absolute', right: espace.marge, borderRadius: 24, backgroundColor: couleurs.surface },
})
