/* Listes groupées du canon G (g.css .groupe/.ligne ; Android .and-liste/.and-item).
   · Section : titre + groupe + note de bas.
   · Groupe : surface blanche arrondie, filets en retrait entre les lignes.
   · Ligne : la ligne ENTIÈRE est la cible (un seul élément lu).
       lien         → chevron (Android : aucun, la ligne suffit ; iOS : chevron) ;
       valeur       → valeur à droite, ligne statique ;
       interrupteur → rôle switch porté par toute la ligne (rien d'activé d'office) ;
       radio        → rôle radio, rond M3 à gauche (rien de coché d'office). */

import React, { createContext, useContext, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { cibles, couleurs, espace, estIOS, rayons, texte } from '../../config/theme'
import { Picto, PictoVif, type NomPicto } from './Picto'

/** Vrai dans une feuille du bas : elle porte déjà la marge de 16 dp. Intitulés et textes de ligne partent alors
    du même bord que son titre, et la ligne pressée va d'un bord à l'autre. Un groupe qui a son propre fond ou
    son propre contour (style) garde sa forme de carte. */
export const DansFeuille = createContext(false)

export function Section({ titre, pied, children, style }: {
    titre?: string; pied?: string; children: React.ReactNode; style?: StyleProp<ViewStyle>
}) {
    const feuille = useContext(DansFeuille)
    return (
        <View style={[styles.section, feuille && styles.sansMarge, style]}>
            {titre ? <Text style={[texte.titreSection, styles.sectionTitre, feuille && styles.sansRetrait]} accessibilityRole="header">{titre}</Text> : null}
            {children}
            {pied ? <Text style={[texte.note, styles.sectionPied, feuille && styles.sansRetrait]}>{pied}</Text> : null}
        </View>
    )
}

export function Groupe({ children, role, libelle, style }: {
    children: React.ReactNode
    /** radiogroup pour une liste de radios. */
    role?: 'radiogroup'
    libelle?: string
    style?: StyleProp<ViewStyle>
}) {
    const bordABord = useContext(DansFeuille) && !style
    const lignes = React.Children.toArray(children).filter(Boolean)
    return (
        <View style={[styles.groupe, bordABord && styles.bordABord, style]} accessibilityRole={role} accessibilityLabel={libelle}>
            {lignes.map((l, i) => (
                <React.Fragment key={i}>
                    {i > 0 ? <View style={styles.filet} /> : null}
                    {l}
                </React.Fragment>
            ))}
        </View>
    )
}

export interface LigneProps {
    titre: string
    sous?: string
    valeur?: string
    /** Picto au trait, sans carré teinté. */
    picto?: NomPicto
    /** Contenu libre à droite (Statut, Bouton petit). */
    droite?: React.ReactNode
    type?: 'lien' | 'valeur' | 'interrupteur' | 'radio'
    coche?: boolean
    onPress?: () => void
    mono?: boolean
    desactive?: boolean
    /** Action destructive (supprimer, annuler) : titre et picto en rouge texte. */
    danger?: boolean
    accessibilityLabel?: string
}

export function Ligne({
    titre, sous, valeur, picto, droite, type = 'lien', coche = false, onPress, mono, desactive, danger, accessibilityLabel,
}: LigneProps) {
    const interactive = type !== 'valeur' && !!onPress
    const role = type === 'interrupteur' ? 'switch' : type === 'radio' ? 'radio' : interactive ? 'button' : undefined
    const etat = type === 'interrupteur' || type === 'radio'
        ? { checked: coche, disabled: !!desactive }
        : { disabled: !!desactive }
    const hauteur = type === 'interrupteur' ? cibles.ligneInterrupteur : sous ? cibles.ligneDouble : cibles.ligne

    const [joue, setJoue] = useState(0)
    const contenu = (
        <>
            {type === 'radio' ? <Radio coche={coche} /> : null}
            {picto ? <PictoVif name={picto} size={24} color={danger ? couleurs.erreurTexte : couleurs.texte} joue={joue} /> : null}
            <View style={styles.texte}>
                <Text style={[texte.corpsFort, danger ? styles.danger : styles.encre]}>{titre}</Text>
                {sous ? <Text style={[texte.sous, styles.gris]}>{sous}</Text> : null}
            </View>
            {valeur ? <Text style={[mono ? texte.mono : texte.corps, styles.gris, styles.valeur]}>{valeur}</Text> : null}
            {droite}
            {type === 'interrupteur' ? <Interrupteur actif={coche} /> : null}
            {type === 'lien' && interactive && estIOS ? <Picto name="chevron-d" size={16} color={couleurs.texte3} /> : null}
        </>
    )

    if (!interactive) {
        return (
            <View style={[styles.ligne, { minHeight: hauteur }]} accessible accessibilityLabel={accessibilityLabel}>
                {contenu}
            </View>
        )
    }
    return (
        <Pressable
            onPressIn={picto && !desactive ? () => setJoue(n => n + 1) : undefined}
            onPress={desactive ? undefined : onPress}
            accessibilityRole={role}
            accessibilityState={etat}
            accessibilityLabel={accessibilityLabel}
            android_ripple={{ color: couleurs.presse }}
            style={({ pressed }) => [styles.ligne, { minHeight: hauteur }, pressed && estIOS && styles.presse, desactive && styles.desactive]}
        >
            {contenu}
        </Pressable>
    )
}

/** 0 ou 1, qui glisse de l'un à l'autre quand l'état change (posé d'emblée au premier rendu). */
function useBascule(actif: boolean) {
    const p = useSharedValue(actif ? 1 : 0)
    useEffect(() => { p.set(withSpring(actif ? 1 : 0, { duration: 340, dampingRatio: 0.72 })) }, [actif, p])
    return p
}

/** Rond radio M3 (20 dp) ; la cible est la ligne. */
export function Radio({ coche }: { coche: boolean }) {
    const p = useBascule(coche)
    const point = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get() * 2), transform: [{ scale: 0.4 + 0.6 * p.get() }] }))
    return (
        <View style={[styles.radio, coche && styles.radioCoche]} importantForAccessibility="no-hide-descendants">
            <Animated.View style={[styles.radioPoint, point]} />
        </View>
    )
}

/** Interrupteur M3 52 × 32 (piste claire cerclée quand éteint). Visuel seul. */
export function Interrupteur({ actif }: { actif: boolean }) {
    const p = useBascule(actif)
    const plein = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, p.get())) }))
    const pouce = useAnimatedStyle(() => ({
        backgroundColor: interpolateColor(p.get(), [0, 1], [couleurs.contour, couleurs.surface]),
        transform: [{ translateX: 20 * p.get() }, { scale: 0.67 + 0.33 * p.get() }],
    }))
    return (
        <View style={styles.piste} importantForAccessibility="no-hide-descendants">
            <Animated.View style={[styles.pisteActive, plein]} />
            <Animated.View style={[styles.pouce, pouce]}>
                <Animated.View style={plein}><Picto name="coche" size={16} color={couleurs.action} strokeWidth={2.6} /></Animated.View>
            </Animated.View>
        </View>
    )
}

const styles = StyleSheet.create({
    section: { marginHorizontal: espace.marge, marginTop: espace.e5 },
    sectionTitre: { color: couleurs.texte, paddingHorizontal: espace.e1, marginBottom: espace.e2 },
    sectionPied: { color: couleurs.texte2, paddingHorizontal: espace.e1, marginTop: espace.e2 },
    groupe: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, overflow: 'hidden' },
    sansMarge: { marginHorizontal: 0 },
    sansRetrait: { paddingHorizontal: 0 },
    bordABord: { marginHorizontal: -espace.e4, borderRadius: 0 },
    filet: { height: StyleSheet.hairlineWidth * 2, backgroundColor: couleurs.filet, marginLeft: espace.e4 },
    ligne: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e4,
        paddingHorizontal: espace.e4, paddingVertical: espace.e2,
    },
    presse: { backgroundColor: couleurs.presse },
    desactive: { opacity: 0.5 },
    texte: { flex: 1, minWidth: 0 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    danger: { color: couleurs.erreurTexte },
    /* Une valeur longue passe à la ligne au lieu d'écraser le libellé (« For / mat / s »). */
    valeur: { textAlign: 'right', flexShrink: 1, maxWidth: '60%' },
    radio: {
        width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: couleurs.contour,
        alignItems: 'center', justifyContent: 'center',
    },
    radioCoche: { borderColor: couleurs.action },
    radioPoint: { width: 10, height: 10, borderRadius: 5, backgroundColor: couleurs.action },
    piste: { width: 52, height: 32, borderRadius: 16, backgroundColor: couleurs.filet, borderWidth: 2, borderColor: couleurs.contour },
    /* Couvre aussi le contour gris de la piste éteinte. */
    pisteActive: { position: 'absolute', top: -2, left: -2, width: 52, height: 32, borderRadius: 16, backgroundColor: couleurs.action },
    pouce: { position: 'absolute', top: 2, left: 2, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})
