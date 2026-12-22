/* États du canon G (g-vide-chargement-erreur.html, gabarit G11).
   · EtatVide : pourquoi c'est vide + action suivante.
   · Squelette : chargement SEULEMENT, à la forme du contenu, IMMOBILE (aucune pulsation).
   · EtatErreur : picto + titre + phrase + « Réessayer » ; haptique d'erreur une fois. */

import React, { useEffect } from 'react'
import { StyleSheet, Text, View, type DimensionValue } from 'react-native'
import * as Haptics from 'expo-haptics'
import Svg, { Path } from 'react-native-svg'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { Bouton } from './Bouton'
import { Picto, type NomPicto } from './Picto'

/* Trait « ! » de la grille 20 des pictos (Picto.tsx n'en a pas) : barre puis point. */
const POINT_EXCLAMATION = 'M10 4.5V11M10 14.8h.01'

export function EtatVide({ picto = 'dossier', titre, phrase, action, onAction }: {
    picto?: NomPicto; titre: string; phrase?: string; action?: string; onAction?: () => void
}) {
    return (
        <View style={styles.bloc}>
            <View style={styles.rond}><Picto name={picto} size={28} color={couleurs.texte2} /></View>
            <Text style={[texte.titreFort, styles.encre, styles.centre]} accessibilityRole="header">{titre}</Text>
            {phrase ? <Text style={[texte.sous, styles.gris, styles.centre]}>{phrase}</Text> : null}
            {action && onAction ? <Bouton libelle={action} onPress={onAction} style={styles.action} /> : null}
        </View>
    )
}

export function EtatErreur({ titre, phrase, onReessayer, horsLigne = false }: {
    titre?: string; phrase?: string; onReessayer?: () => void; horsLigne?: boolean
}) {
    const { t } = useLang()
    useEffect(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}) }, [])
    const tt = titre ?? (horsLigne ? t('Pas de connexion') : t('Chargement impossible'))
    const pp = phrase ?? (horsLigne
        ? t('Vérifiez votre connexion. Ce qui était déjà affiché reste disponible.')
        : t('Le service ne répond pas pour le moment.'))
    return (
        <View style={styles.bloc} accessibilityRole="alert" accessibilityLiveRegion="assertive">
            {horsLigne ? (
                <View style={styles.rond}><Picto name="hors-ligne" size={28} color={couleurs.texte2} /></View>
            ) : (
                <View style={[styles.rond, styles.rondErreur]}>
                    <Svg width={28} height={28} viewBox="0 0 20 20">
                        <Path d={POINT_EXCLAMATION} fill="none" stroke={couleurs.surEncre} strokeWidth={2} strokeLinecap="round" />
                    </Svg>
                </View>
            )}
            <Text style={[texte.titreFort, styles.encre, styles.centre]}>{tt}</Text>
            <Text style={[texte.sous, styles.gris, styles.centre]}>{pp}</Text>
            {onReessayer ? <Bouton libelle={t('Réessayer')} picto="rafraichir" variante="tonal" onPress={onReessayer} style={styles.action} /> : null}
        </View>
    )
}

/** Bloc gris immobile à la forme du contenu attendu. */
export function Squelette({ largeur = '100%', hauteur = 16, rond = false }: { largeur?: DimensionValue; hauteur?: number; rond?: boolean }) {
    return <View style={{ width: largeur, height: hauteur, borderRadius: rond ? hauteur / 2 : 6, backgroundColor: couleurs.squelette }} />
}

/** Squelette d'une liste groupée de `n` lignes à deux niveaux. */
export function SqueletteListe({ n = 3 }: { n?: number }) {
    const { t } = useLang()
    return (
        <View style={styles.groupe} accessible accessibilityLabel={t('Chargement')} accessibilityState={{ busy: true }}>
            {Array.from({ length: n }, (_, i) => (
                <View key={i} style={[styles.ligne, i > 0 && styles.filet]}>
                    <Squelette largeur={24} hauteur={24} rond />
                    <View style={styles.textes}>
                        <Squelette largeur="60%" hauteur={16} />
                        <Squelette largeur="40%" hauteur={12} />
                    </View>
                </View>
            ))}
        </View>
    )
}

/** Squelette de la carte Maintenant : mêmes mesures (emblème, nom, mot d'étape, ligne, prochaine étape). */
export function SqueletteMaintenant() {
    const { t } = useLang()
    return (
        <View style={styles.carte} accessible accessibilityLabel={t('Chargement')} accessibilityState={{ busy: true }}>
            <View style={styles.carteHaut}>
                <Squelette largeur={32} hauteur={32} rond />
                <View style={styles.textes}><Squelette largeur="55%" hauteur={16} /></View>
                <Squelette largeur={64} hauteur={12} />
            </View>
            <Squelette largeur="62%" hauteur={40} />
            <Squelette hauteur={4} rond />
            <View style={styles.carteBas}>
                <Squelette largeur={96} hauteur={14} />
                <Squelette largeur={72} hauteur={14} />
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    carte: { backgroundColor: couleurs.surface, borderRadius: rayons.carte, padding: espace.e5, gap: espace.e3 },
    carteHaut: { flexDirection: 'row', alignItems: 'center', gap: espace.e3 },
    carteBas: { flexDirection: 'row', justifyContent: 'space-between', gap: espace.e3 },
    bloc: { alignItems: 'center', gap: espace.e3, paddingHorizontal: espace.e6, paddingVertical: espace.e8 },
    rond: { width: 64, height: 64, borderRadius: 32, backgroundColor: couleurs.surfaceVariante, alignItems: 'center', justifyContent: 'center', marginBottom: espace.e1 },
    rondErreur: { backgroundColor: couleurs.erreur },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    centre: { textAlign: 'center' },
    action: { marginTop: espace.e2 },
    groupe: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, overflow: 'hidden' },
    ligne: { flexDirection: 'row', alignItems: 'center', gap: espace.e4, paddingHorizontal: espace.e4, minHeight: 72 },
    filet: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet },
    textes: { flex: 1, gap: espace.e2 },
})
