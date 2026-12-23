/* Tête d'Aujourd'hui : l'arbre de l'accueil, qui grandit avec la démarche du client.
   · CarteMaintenant : la démarche en cours. Ciel jaune (grand chiffre d'étape, arbre à la taille de
     l'étape atteinte), terre bleu nuit (démarche, phrase adressée au client, ligne CONTINUE, étape et suite).
     `couv` : la même scène en tête du suivi (DossierScreen), d'un bord à l'autre.
   · CartePousse : la même scène au premier jour. Aujourd'hui sans démarche, début de la demande de nationalité.
   L'arbre pousse à l'arrivée ; ensuite un seul coup de vent à chaque retour sur l'écran ou sous le
   doigt, jamais de boucle. « Réduire les animations » : Reanimated pose l'état final. */

import React, { useCallback, useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import Svg, { Path } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { couleurs, echelleM3, espace, mouvement, palette, polices, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { Appui } from './Appui'
import { RACINES, dessiner } from './arbre'
import { ArbreVivant, RACINES_SOUS_TEXTE } from './ArbreVivant'
import { HAUTEUR_BARRE, TexteCouverture, type Couv } from './Couverture'

export interface CarteMaintenantProps {
    demarche: string
    /** 0 : dossier annulé, ni chiffre ni ligne d'avancement. */
    etape: number
    etapes: number
    /** « Traitement ». */
    mot: string
    /** « L’administration étudie votre dossier » (lib/statuts). */
    phrase: string
    prenom?: string | null
    prochaine?: string
    onPress?: () => void
    /** En tête du suivi : sans marge ni coins, sous la barre de l'écran. */
    couv?: Couv
}

/** La phrase s'adresse au client par son prénom, quand le compte le connaît (« JEAN » s'écrit « Jean »). */
function aVous(phrase: string, prenom?: string | null) {
    const p = (prenom ?? '').trim()
    if (!p) return phrase
    const nom = p === p.toUpperCase() ? p.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()) : p
    return `${nom}, ${phrase.charAt(0).toLowerCase()}${phrase.slice(1)}`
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

/** Hauteur du ciel, largeur réservée à l'arbre. */
export const CIEL = 188
const SCENE = 216
/** Échelle de l'arbre entier et de la pousse seule, pour tenir dans le ciel. */
const K_ARBRE = 0.44
const K_SUIVI = 0.56
const K_POUSSE = 1.5

/** Les racines ne bougent pas : un seul tracé, calculé une fois par échelle. */
function Racines({ k, largeur = SCENE }: { k: number; largeur?: number }) {
    const [trace] = useState(() => dessiner(RACINES, 1, largeur / 2, 4 * k, k))
    return <Svg width={largeur} height={300 * k}><Path d={trace} fill={RACINES_SOUS_TEXTE} /></Svg>
}

/** Un coup de vent à chaque retour sur l'écran, plus un à la demande. */
function useSouffle() {
    const [souffle, setSouffle] = useState(0)
    const souffler = useCallback(() => setSouffle(n => n + 1), [])
    useFocusEffect(souffler)
    return { souffle, souffler }
}

export function CarteMaintenant({ demarche, etape, etapes, mot, phrase, prenom, prochaine, onPress, couv }: CarteMaintenantProps) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const { souffle, souffler } = useSouffle()
    const part = etape / etapes
    /* L'arbre prend de l'avance sur la ligne : à mi-parcours il porte déjà un vrai feuillage. */
    const croissance = part + 0.8 * Math.max(0, part - 1 / etapes) * (1 - part)
    const adresse = aVous(phrase, prenom)
    const k = couv ? K_SUIVI : K_ARBRE
    const ciel = couv ? insets.top + HAUTEUR_BARRE + CIEL : CIEL
    const lu = `${couv ? '' : `${t('Démarche en cours')} : `}${demarche}${etape ? `, ${t('étape')} ${etape} ${t('sur')} ${etapes}` : ''}, ${mot}. ${adresse}.`
        + (prochaine ? ` ${t('Prochaine étape')} : ${prochaine}.` : '')
    const compte = etape ? (
        <>
            <Text style={[texte.corpsFort, styles.nuit]}>{t('Étape')}</Text>
            <View style={styles.chiffres}>
                <Text style={[styles.chiffre, styles.nuit]} allowFontScaling={false}>{etape}</Text>
                <Text style={[texte.corpsFort, styles.nuit, styles.sur]}>{t('sur')} {etapes}</Text>
            </View>
        </>
    ) : null
    return (
        <Appui
            onPress={onPress}
            onPressIn={souffler}
            accessibilityRole={onPress ? 'link' : undefined}
            accessibilityLabel={lu}
            style={couv ? undefined : styles.ombre}
        >
            <View style={couv ? undefined : styles.carte}>
                <View style={[styles.ciel, { height: ciel }]}>
                    {/* Dans le suivi, le chiffre s'efface avant de passer sous la barre. */}
                    <View style={styles.compte}>{couv ? <TexteCouverture couv={couv}>{compte}</TexteCouverture> : compte}</View>
                    <View style={styles.arbre}><ArbreVivant largeur={SCENE} ciel={ciel} k={k} part={croissance} souffle={souffle} /></View>
                </View>
                <View style={[styles.terre, couv && styles.terreSuivi]}>
                    <View style={styles.racinesArbre} pointerEvents="none"><Racines k={k} /></View>
                    <Text style={[texte.corpsFort, styles.gris]} numberOfLines={2}>{demarche}</Text>
                    <Text textBreakStrategy="balanced" style={[styles.phrase, styles.blanc]} accessibilityRole={couv ? 'header' : undefined}>{adresse}</Text>
                    {etape ? <Avance part={part} surEncre /> : null}
                    <View style={styles.bas}>
                        <Text style={[texte.sous, styles.blanc, styles.fort]}>{mot}</Text>
                        {prochaine ? <Text style={[texte.sous, styles.gris, styles.suite]}>{t('Ensuite')}{'\u00A0: '}{prochaine}</Text> : null}
                    </View>
                </View>
            </View>
        </Appui>
    )
}

export function CartePousse({ titre, phrase, children }: { titre: string; phrase: string; children?: React.ReactNode }) {
    const { souffle, souffler } = useSouffle()
    return (
        <View style={styles.ombre} onTouchStart={souffler}>
            <View style={styles.carte}>
                <View style={[styles.ciel, styles.centre]}><ArbreVivant largeur={SCENE} ciel={CIEL} k={K_POUSSE} part={0} souffle={souffle} /></View>
                <View style={styles.terre}>
                    <View style={styles.racinesPousse} pointerEvents="none"><Racines k={0.9} largeur={SCENE * 2} /></View>
                    <Text style={[styles.titrePousse, styles.blanc]} accessibilityRole="header">{titre}</Text>
                    <Text style={[texte.corps, styles.blanc]}>{phrase}</Text>
                    {children ? <View style={styles.action}>{children}</View> : null}
                </View>
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    /* L'ombre reste dehors : la carte coupe l'arbre et les racines à ses bords. */
    /* boxShadow et non elevation : l'ombre n'exige aucun fond, donc aucun filet sombre aux coins du ciel. */
    ombre: { borderRadius: rayons.carte, boxShadow: '0 12px 20px rgba(0, 0, 0, 0.22)' },
    carte: { borderRadius: rayons.carte, overflow: 'hidden' },
    ciel: { backgroundColor: palette.jaune },
    centre: { height: CIEL, alignItems: 'center' },
    compte: { position: 'absolute', left: espace.e5, bottom: espace.e2 },
    chiffres: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e2 },
    chiffre: { fontFamily: polices.fort, fontSize: 112, lineHeight: 112, letterSpacing: -4, fontVariant: ['tabular-nums'] },
    sur: { paddingBottom: espace.e4 },
    arbre: { position: 'absolute', right: -espace.e1, bottom: 0 },
    terre: { padding: espace.e5, gap: espace.e2, backgroundColor: couleurs.emblemeFond },
    /* La feuille blanche du suivi remonte de 24 dp sur la terre. */
    terreSuivi: { paddingBottom: espace.e6 + espace.e5 },
    racinesArbre: { position: 'absolute', top: 0, right: -espace.e1 },
    racinesPousse: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
    nuit: { color: couleurs.emblemeFond },
    blanc: { color: couleurs.surEncre },
    gris: { color: couleurs.surEncre2 },
    fort: { fontFamily: polices.fort },
    phrase: { ...echelleM3.headlineMedium, fontFamily: polices.fort, lineHeight: 34, letterSpacing: -0.6, marginBottom: espace.e2 },
    /* Coupe après « retour » : pas de mot seul sur la deuxième ligne. */
    titrePousse: { ...echelleM3.headlineMedium, fontFamily: polices.fort, letterSpacing: -0.6, maxWidth: 272 },
    action: { marginTop: espace.e3 },
    piste: { height: 4, borderRadius: 2, overflow: 'hidden' },
    barre: { height: 4, borderRadius: 2, transformOrigin: 'left' },
    bas: { flexDirection: 'row', justifyContent: 'space-between', gap: espace.e3, marginTop: espace.e1 },
    suite: { flexShrink: 1, textAlign: 'right' },
})
