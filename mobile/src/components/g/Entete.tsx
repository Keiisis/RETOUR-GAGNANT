/* En-têtes du canon G (notes-g § 4, g-android-*.html).
   Android (M3) :
     · racine d'onglet : barre d'application à actions (Rechercher, cloche, avatar)
       puis grand titre aligné à gauche (and-barre + and-titre) ;
     · écran poussé : flèche retour + titre aligné à gauche (Top app bar small) ;
     · plein écran : croix de fermeture + titre (Full-screen dialog).
   iOS (prévu, non relu sur appareil) : grand titre à la racine, titre en ligne
   centré dans la pile, « Fermer » / « OK » en bouton texte. */

import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { cibles, couleurs, espace, estIOS, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { BoutonRond } from './Bouton'

export interface EnteteProps {
    titre: string
    /** racine : grand titre ; poussee : retour + titre ; plein : fermer + titre. */
    mode?: 'racine' | 'poussee' | 'plein'
    sousTitre?: string
    onRetour?: () => void
    /** Actions à droite (BoutonRond, Avatar). */
    actions?: React.ReactNode
    /** false quand l'écran est sous une barre déjà décalée (feuille, galerie). */
    marge?: boolean
}

export function Entete({ titre, mode = 'racine', sousTitre, onRetour, actions, marge = true }: EnteteProps) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const haut = marge ? insets.top : 0

    if (mode === 'racine') {
        return (
            <View style={{ paddingTop: haut }}>
                <View style={styles.barre}>
                    <View style={styles.vide} />
                    <View style={styles.actions}>{actions}</View>
                </View>
                <View style={styles.grandBloc}>
                    <Text style={[texte.grandTitre, styles.encre]} accessibilityRole="header">{titre}</Text>
                    {sousTitre ? <Text style={[texte.sous, styles.gris]}>{sousTitre}</Text> : null}
                </View>
            </View>
        )
    }

    const plein = mode === 'plein'
    const gauche = onRetour ? (
        estIOS ? (
            <Pressable onPress={onRetour} accessibilityRole="button" style={styles.texteIos} hitSlop={8}>
                <Text style={[texte.corps, { color: couleurs.actionTexte }]}>{plein ? t('Fermer') : t('Retour')}</Text>
            </Pressable>
        ) : (
            <BoutonRond picto={plein ? 'croix' : 'retour-and'} libelle={plein ? t('Fermer') : t('Retour')} onPress={onRetour} />
        )
    ) : <View style={styles.vide} />

    return (
        <View style={[styles.fond, { paddingTop: haut }]}>
            <View style={styles.barre}>
                {gauche}
                <Text
                    style={[texte.titre, styles.encre, estIOS ? styles.titreCentre : styles.titreGauche]}
                    numberOfLines={1}
                    accessibilityRole="header"
                >
                    {titre}
                </Text>
                <View style={styles.actions}>{actions}</View>
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    fond: { backgroundColor: couleurs.fond },
    barre: {
        minHeight: 64,
        paddingHorizontal: espace.e1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: espace.e1,
    },
    vide: { width: espace.e3 },
    actions: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: espace.e1, paddingRight: espace.e2 },
    grandBloc: { paddingHorizontal: espace.marge + 4, paddingBottom: espace.e4, gap: espace.e1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    titreGauche: { flexShrink: 1, marginLeft: espace.e1 },
    titreCentre: { position: 'absolute', left: 96, right: 96, textAlign: 'center' },
    texteIos: { minHeight: cibles.min, justifyContent: 'center', paddingHorizontal: espace.e3 },
})
