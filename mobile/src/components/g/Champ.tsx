/* Champs M3 « outlined » (.and-champ) : libellé TOUJOURS visible, posé sur le trait ;
   indice gris quand vide ; erreur écrite sous le champ ; trait vert au focus.
   iOS (prévu) : champ groupé, libellé au-dessus. */

import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle } from 'react-native'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { Picto } from './Picto'

export interface ChampProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
    libelle: string
    aide?: string
    erreur?: string
    /** Icône d'action en fin de champ (œil du mot de passe) : BoutonRond. */
    fin?: React.ReactNode
}

/** Libellé posé sur le trait : une bande de la hauteur du trait le coupe derrière le texte. */
function Libelle({ texte: contenu, style }: { texte: string; style?: StyleProp<TextStyle> }) {
    return (
        <View style={styles.lib} pointerEvents="none">
            <View style={styles.coupe} />
            <Text style={[texte.legende, styles.libTexte, style]} numberOfLines={1}>{contenu}</Text>
        </View>
    )
}

export function Champ({ libelle, aide, erreur, fin, onFocus, onBlur, ...reste }: ChampProps) {
    const [actif, setActif] = useState(false)
    return (
        <View style={styles.bloc}>
            <View style={[styles.cadre, actif && styles.cadreActif, !!erreur && styles.cadreErreur, !!fin && styles.avecFin]}>
                <Libelle texte={libelle} style={[actif && styles.libActif, !!erreur && styles.libErreur]} />
                <TextInput
                    {...reste}
                    accessibilityLabel={libelle}
                    accessibilityHint={erreur ?? aide}
                    placeholderTextColor={couleurs.texte2}
                    onFocus={e => { setActif(true); onFocus?.(e) }}
                    onBlur={e => { setActif(false); onBlur?.(e) }}
                    style={[texte.corps, styles.saisie, reste.multiline && styles.long, !!fin && styles.flex]}
                />
                {fin}
            </View>
            {erreur ? <Text style={[texte.note, styles.erreur]}>{erreur}</Text> : aide ? <Text style={[texte.note, styles.aide]}>{aide}</Text> : null}
        </View>
    )
}

/** Champ qui ouvre un choix (motif, pays) : « Choisir » tant que rien n'est choisi. */
export function ChampChoix({ libelle, valeur, onPress, ouvert = false }: {
    libelle: string; valeur: string | null; onPress: () => void; ouvert?: boolean
}) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`${libelle}, ${valeur ?? 'Choisir'}`}
            accessibilityState={{ expanded: ouvert }}
            style={[styles.cadre, styles.choix, ouvert && styles.cadreActif]}
        >
            <Libelle texte={libelle} style={ouvert && styles.libActif} />
            <Text style={[texte.corps, styles.flex, { color: valeur ? couleurs.texte : couleurs.texte2 }]}>{valeur ?? 'Choisir'}</Text>
            <Picto name={ouvert ? 'chevron-h' : 'chevron-b'} size={20} color={couleurs.texte} />
        </Pressable>
    )
}

const styles = StyleSheet.create({
    bloc: { gap: espace.e1 },
    cadre: {
        minHeight: 56, borderRadius: rayons.champ, borderWidth: 1, borderColor: couleurs.contour,
        backgroundColor: couleurs.surface, paddingHorizontal: espace.e4, justifyContent: 'center',
    },
    cadreActif: { borderWidth: 2, borderColor: couleurs.action },
    cadreErreur: { borderWidth: 2, borderColor: couleurs.erreur },
    avecFin: { flexDirection: 'row', alignItems: 'center', paddingRight: espace.e1 },
    choix: { flexDirection: 'row', alignItems: 'center', gap: espace.e3 },
    lib: {
        position: 'absolute', top: -9, left: espace.e3, paddingHorizontal: espace.e1, maxWidth: '94%',
    },
    coupe: { position: 'absolute', left: 0, right: 0, top: 7, height: 3, backgroundColor: couleurs.surface },
    libTexte: { color: couleurs.texte2 },
    libActif: { color: couleurs.actionTexte },
    libErreur: { color: couleurs.erreurTexte },
    saisie: { color: couleurs.texte, paddingVertical: espace.e3 },
    /* Un récit s'écrit au large : six lignes visibles avant de défiler. */
    long: { minHeight: 160, textAlignVertical: 'top', paddingTop: espace.e4 },
    flex: { flex: 1 },
    erreur: { color: couleurs.erreurTexte, paddingHorizontal: espace.e4 },
    aide: { color: couleurs.texte2, paddingHorizontal: espace.e4 },
})
