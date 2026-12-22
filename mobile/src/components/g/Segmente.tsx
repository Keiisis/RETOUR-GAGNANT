/* Contrôle segmenté (M3 Segmented button, .and-segments) : NAVIGATION INTERNE
   seulement (filtres d'affichage « À régler / Devis / Réglées »). Un segment
   reste toujours actif : ce n'est pas un choix de donnée (notes-g § 7).
   Pour choisir une donnée (Visio / Présentiel / Téléphone), utiliser ChoixSegmente
   (rôle radio, rien de choisi d'office). */

import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { cibles, couleurs, espace, texte } from '../../config/theme'
import { Picto } from './Picto'

export interface Segment<K extends string> { cle: K; libelle: string }

function Segments<K extends string>({
    segments, valeur, onChange, role, libelle,
}: {
    segments: Segment<K>[]
    valeur: K | null
    onChange: (cle: K) => void
    role: 'tab' | 'radio'
    libelle?: string
}) {
    return (
        <View style={styles.cadre} accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'} accessibilityLabel={libelle}>
            {segments.map((s, i) => {
                const actif = s.cle === valeur
                return (
                    <Pressable
                        key={s.cle}
                        onPress={() => onChange(s.cle)}
                        accessibilityRole={role}
                        accessibilityState={role === 'tab' ? { selected: actif } : { checked: actif }}
                        android_ripple={{ color: couleurs.presse }}
                        style={[styles.segment, i > 0 && styles.separe, actif && styles.actif]}
                    >
                        {actif ? <Picto name="coche" size={16} color={couleurs.indicateurEncre} strokeWidth={2.2} /> : null}
                        <Text style={[texte.bouton, { color: actif ? couleurs.indicateurEncre : couleurs.texte }]} numberOfLines={1}>
                            {s.libelle}
                        </Text>
                    </Pressable>
                )
            })}
        </View>
    )
}

export function Segmente<K extends string>(p: { segments: Segment<K>[]; valeur: K; onChange: (cle: K) => void; libelle?: string }) {
    return <Segments {...p} role="tab" />
}

export function ChoixSegmente<K extends string>(p: { segments: Segment<K>[]; valeur: K | null; onChange: (cle: K) => void; libelle?: string }) {
    return <Segments {...p} role="radio" />
}

const styles = StyleSheet.create({
    cadre: {
        flexDirection: 'row', borderRadius: 20, borderWidth: 1, borderColor: couleurs.contour, overflow: 'hidden',
    },
    segment: {
        flex: 1, minHeight: cibles.min, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: espace.e1, paddingHorizontal: espace.e2,
    },
    separe: { borderLeftWidth: 1, borderLeftColor: couleurs.contour },
    actif: { backgroundColor: couleurs.indicateur },
})
