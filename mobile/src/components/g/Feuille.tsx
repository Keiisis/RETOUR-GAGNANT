/* Feuille du bas (M3 Bottom sheet modale, .and-feuille) : voile, rayon 28,
   poignée 48 dp, crans « moyen » et « large », une seule feuille à la fois.
   Modal natif + react-native-gesture-handler (pas de @gorhom/bottom-sheet).
   Mouvement : transform seulement, ressort « partie » (700/48) à l'entrée,
   150 ms à la sortie ; Reanimated 4 applique ReduceMotion.System.
   Le pied (action collée au bas) reste au bas de l'écran quel que soit le cran, et au-dessus du clavier.
   La barre d'information (toast) émise pendant que la feuille est ouverte s'affiche dans la feuille.
   iOS (prévu) : « Annuler » en bouton texte dans la tête. */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { NavigationContext } from '@react-navigation/native'
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { couleurs, espace, estIOS, mouvement, ombres, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { useBarreRetours } from '../../lib/feedback'
import { DansFeuille } from './Liste'

export type Cran = 'moyen' | 'large'

/* `poserPied` et `bloquer` n'existent qu'à l'intérieur d'une feuille : un contenu
   qui change d'étape DANS la même feuille (signer → payer → résultat) y pose son
   action du bas (PiedFeuille) et y suspend la fermeture pendant un envoi. */
export interface ContexteFeuilleValeur {
    fermer: () => void
    poserPied?: (pied: React.ReactNode) => void
    bloquer?: (bloque: boolean) => void
}
export const ContexteFeuille = createContext<ContexteFeuilleValeur>({ fermer: () => {} })
/** Ferme la feuille avec son mouvement de sortie (bouton « OK » d'un résultat…). */
export const useFeuille = () => useContext(ContexteFeuille)

/** Action collée au bas de la feuille qui contient ce composant (remplace la prop `pied`). */
export function PiedFeuille({ children }: { children: React.ReactNode }) {
    const { poserPied } = useContext(ContexteFeuille)
    useEffect(() => { poserPied?.(children) })
    useEffect(() => () => poserPied?.(null), [poserPied])
    return null
}

export interface FeuilleProps {
    visible: boolean
    onFermer: () => void
    titre?: string
    sousTitre?: string
    crans?: Cran[]
    cranInitial?: Cran
    /** Action collée au bas (Bouton plein + note). */
    pied?: React.ReactNode
    /** false : ni geste, ni voile, ni retour système ne ferment (paiement en cours). */
    fermable?: boolean
    children: React.ReactNode
}

export function Feuille({
    visible, onFermer, titre, sousTitre, crans = ['moyen', 'large'], cranInitial, pied: piedProp, fermable: fermableProp = true, children,
}: FeuilleProps) {
    const { t } = useLang()
    const [piedPose, setPiedPose] = useState<React.ReactNode>(null)
    const [bloque, setBloque] = useState(false)
    const pied = piedProp ?? piedPose
    const fermable = fermableProp && !bloque
    /* Un autre écran passe devant (lien d'une notification, retour de la page sécurisée) : la feuille se retire
       au lieu de rester posée sur l'écran suivant. Sans navigateur (galerie hors pile), rien à écouter. */
    const navigation = useContext(NavigationContext)
    const rappel = useRef({ onFermer, fermable })
    rappel.current = { onFermer, fermable }
    useEffect(() => {
        if (!visible || !navigation) return
        return navigation.addListener('blur', () => { if (rappel.current.fermable) rappel.current.onFermer() })
    }, [visible, navigation])
    const { height: H } = useWindowDimensions()
    const insets = useSafeAreaInsets()
    const hLarge = Math.round(H - insets.top - 40)
    const hMoyen = Math.min(hLarge, Math.round(H * 0.62))
    /* Décalage vers le bas depuis la position « large ». */
    const decalage = useMemo(() => ({ large: 0, moyen: hLarge - hMoyen }), [hLarge, hMoyen])
    const permis = crans.map(c => decalage[c]).sort((a, b) => a - b)
    const dernier = permis[permis.length - 1]
    const initial = cranInitial ?? crans[0]

    const [cran, setCran] = useState<Cran>(initial)
    const [hPied, setHPied] = useState(0)
    const y = useSharedValue(hLarge)
    const voile = useSharedValue(0)
    const depart = useSharedValue(0)

    /* Clavier : la feuille remonte au-dessus de lui (champs et pied visibles). iOS : la fenêtre ne change
       pas de taille, on décale de la hauteur du clavier. Android : le Modal est en `adjustResize` ; s'il a
       déjà rétréci la fenêtre (mesurée par onLayout), on ne décale que le reste. */
    const [hClavier, setHClavier] = useState(0)
    const [hRacine, setHRacine] = useState(0)
    const hRacineMax = useRef(0)
    const cranRef = useRef(cran)
    cranRef.current = cran
    useEffect(() => {
        if (!visible) return
        const montre = Keyboard.addListener(estIOS ? 'keyboardWillShow' : 'keyboardDidShow', e => {
            setHClavier(Math.max(0, e.endCoordinates.height))
            y.value = withSpring(0, mouvement.ressorts.partie)
        })
        const cache = Keyboard.addListener(estIOS ? 'keyboardWillHide' : 'keyboardDidHide', () => {
            setHClavier(0)
            y.value = withSpring(decalage[cranRef.current], mouvement.ressorts.partie)
        })
        return () => { montre.remove(); cache.remove(); setHClavier(0) }
    }, [visible, decalage, y])
    const retreci = hRacine > 0 ? Math.max(0, hRacineMax.current - hRacine) : 0
    const chute = Math.max(hClavier, retreci)
    const leve = Math.max(0, hClavier - retreci)

    useEffect(() => {
        if (!visible) return
        setCran(initial)
        y.value = hLarge
        voile.value = withTiming(1, { duration: mouvement.durees.court })
        y.value = withSpring(decalage[initial], mouvement.ressorts.partie)
    }, [visible]) // l'entrée ne se rejoue qu'à l'ouverture

    const fermer = useCallback(() => {
        voile.value = withTiming(0, { duration: mouvement.durees.sortie })
        y.value = withTiming(hLarge, { duration: mouvement.durees.sortie }, (fini) => {
            if (fini) runOnJS(onFermer)()
        })
    }, [hLarge, onFermer, voile, y])

    const allerA = useCallback((c: Cran) => {
        setCran(c)
        y.value = withSpring(decalage[c], mouvement.ressorts.partie)
    }, [decalage, y])

    /* Contenu qui change d'état dans la même feuille (paiement → résultat) :
       la feuille rejoint le cran demandé, sans se refermer. */
    useEffect(() => { if (visible) allerA(initial) }, [initial]) // seul le cran demandé déclenche

    const geste = Gesture.Pan()
        .onStart(() => { depart.value = y.value })
        .onUpdate((e) => {
            const cible = depart.value + e.translationY
            y.value = Math.max(0, fermable ? cible : Math.min(cible, dernier))
        })
        .onEnd((e) => {
            if (fermable && (y.value > dernier + 80 || e.velocityY > 1400)) {
                runOnJS(fermer)()
                return
            }
            let proche = permis[0]
            for (const p of permis) if (Math.abs(p - y.value) < Math.abs(proche - y.value)) proche = p
            const c: Cran = proche === 0 ? 'large' : 'moyen'
            runOnJS(allerA)(c)
        })

    const styleFeuille = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))
    /* Le pied compense le décalage du cran : il reste collé au bas de l'écran. */
    const stylePied = useAnimatedStyle(() => ({
        transform: [{ translateY: -Math.min(y.value, decalage.moyen) }],
    }))
    const styleVoile = useAnimatedStyle(() => ({ opacity: voile.value }))

    const contexte = useMemo<ContexteFeuilleValeur>(
        () => ({ fermer, poserPied: setPiedPose, bloquer: setBloque }),
        [fermer],
    )
    const basculer = crans.length > 1 ? () => allerA(cran === 'large' ? 'moyen' : 'large') : undefined
    const reserve = hPied + (cran === 'moyen' && !chute ? decalage.moyen : 0) + espace.e4
    /* Erreurs émises pendant que la feuille est ouverte : affichées DANS sa fenêtre (FeedbackProvider). */
    const barreRetours = useBarreRetours(visible, (chute ? espace.e2 : Math.max(insets.bottom, espace.e4)) + leve + hPied + espace.e2)

    return (
        <Modal
            visible={visible}
            transparent
            animationType="none"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={fermable ? fermer : () => {}}
        >
            <GestureHandlerRootView
                style={styles.racine}
                onLayout={e => {
                    const h = e.nativeEvent.layout.height
                    if (h > hRacineMax.current) hRacineMax.current = h
                    setHRacine(h)
                }}
            >
                <ContexteFeuille.Provider value={contexte}>
                    <Animated.View style={[StyleSheet.absoluteFill, styles.voile, styleVoile]}>
                        <Pressable
                            style={StyleSheet.absoluteFill}
                            onPress={fermable ? fermer : undefined}
                            accessible={false}
                            importantForAccessibility="no"
                        />
                    </Animated.View>
                    <Animated.View
                        style={[styles.feuille, { height: hLarge - chute, bottom: leve }, ombres.feuille, styleFeuille]}
                        accessibilityViewIsModal
                    >
                        <GestureDetector gesture={geste}>
                            <View>
                                {estIOS ? (
                                    <View style={styles.teteIos}>
                                        {fermable ? (
                                            <Pressable onPress={fermer} accessibilityRole="button" hitSlop={8} style={styles.annulerIos}>
                                                <Text style={[texte.corps, { color: couleurs.actionTexte }]}>{t('Annuler')}</Text>
                                            </Pressable>
                                        ) : null}
                                    </View>
                                ) : (
                                    <Pressable
                                        onPress={basculer}
                                        disabled={!basculer}
                                        accessibilityRole={basculer ? 'button' : undefined}
                                        accessibilityLabel={basculer ? (cran === 'large' ? t('Réduire la feuille') : t('Agrandir la feuille')) : undefined}
                                        importantForAccessibility={basculer ? 'yes' : 'no'}
                                        style={styles.poignee}
                                    >
                                        <View style={styles.poigneeTrait} />
                                    </Pressable>
                                )}
                                {titre ? (
                                    <View style={styles.tete}>
                                        <Text style={[texte.titre, styles.encre]} accessibilityRole="header">{titre}</Text>
                                        {sousTitre ? <Text style={[texte.sous, styles.gris]}>{sousTitre}</Text> : null}
                                    </View>
                                ) : null}
                            </View>
                        </GestureDetector>
                        <ScrollView
                            style={styles.corps}
                            contentContainerStyle={{ paddingBottom: reserve, paddingHorizontal: espace.e4 }}
                            keyboardShouldPersistTaps="handled"
                        >
                            <DansFeuille.Provider value>{children}</DansFeuille.Provider>
                        </ScrollView>
                        {pied ? (
                            <Animated.View
                                style={[styles.pied, { paddingBottom: (chute ? espace.e2 : Math.max(insets.bottom, espace.e4)) + espace.e2 }, stylePied]}
                                onLayout={e => setHPied(e.nativeEvent.layout.height)}
                            >
                                {pied}
                            </Animated.View>
                        ) : null}
                    </Animated.View>
                    {barreRetours}
                </ContexteFeuille.Provider>
            </GestureHandlerRootView>
        </Modal>
    )
}

const styles = StyleSheet.create({
    racine: { flex: 1 },
    voile: { backgroundColor: couleurs.voile },
    feuille: {
        position: 'absolute', left: 0, right: 0, bottom: 0,
        backgroundColor: couleurs.surface,
        borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille,
        overflow: 'hidden',
    },
    poignee: { height: 48, alignItems: 'center', justifyContent: 'center' },
    poigneeTrait: { width: 32, height: 4, borderRadius: 2, backgroundColor: couleurs.poignee, opacity: 0.5 },
    teteIos: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: espace.e2 },
    annulerIos: { minHeight: 44, justifyContent: 'center', paddingHorizontal: espace.e2 },
    /* Un seul bord gauche : titre, intitulés et blocs partent tous du bord du corps (16 dp). */
    tete: { paddingHorizontal: espace.e4, paddingBottom: espace.e2, gap: espace.e1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    corps: { flex: 1 },
    pied: {
        position: 'absolute', left: 0, right: 0, bottom: 0,
        paddingHorizontal: espace.e4, paddingTop: espace.e3,
        backgroundColor: couleurs.surface,
    },
})
