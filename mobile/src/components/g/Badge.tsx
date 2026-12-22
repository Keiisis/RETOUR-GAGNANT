/* Badges du canon G.
   · Pastille : compteur rouge de non-lus (cloche « 2 », onglet Messages).
     Le nombre se lit sur le PARENT (« Notifications, 2 non lues »).
   · PastilleCompte : quantité à l'encre (panier « 2 »).
   · Statut : forme + mot, jamais la couleur seule (coche « Fait », point jaune
     cerclé « En attente », « ! » rouge « Refusé », anneau « À venir »). */

import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { couleurs, espace, polices, texte } from '../../config/theme'
import { Picto } from './Picto'

const affiche = (n: number) => (n > 99 ? '99+' : String(n))

export function Pastille({ valeur }: { valeur: number }) {
    if (valeur <= 0) return null
    return (
        <View style={styles.pastille} accessible={false} importantForAccessibility="no-hide-descendants">
            <Text style={styles.pastilleTexte} allowFontScaling={false}>{affiche(valeur)}</Text>
        </View>
    )
}

export function PastilleCompte({ valeur }: { valeur: number }) {
    if (valeur <= 0) return null
    return (
        <View style={[styles.pastille, styles.compte]} accessible={false} importantForAccessibility="no-hide-descendants">
            <Text style={styles.pastilleTexte} allowFontScaling={false}>{affiche(valeur)}</Text>
        </View>
    )
}

export type EtatStatut = 'fait' | 'attente' | 'erreur' | 'avenir'

export function Statut({ etat, libelle }: { etat: EtatStatut; libelle: string }) {
    return (
        <View style={styles.statut} accessible accessibilityLabel={libelle}>
            {etat === 'fait' ? (
                <View style={[styles.forme, { backgroundColor: couleurs.action }]}>
                    <Picto name="coche" size={10} color={couleurs.surAction} strokeWidth={2.6} />
                </View>
            ) : etat === 'attente' ? (
                <View style={[styles.forme, styles.attente]} />
            ) : etat === 'erreur' ? (
                <View style={[styles.forme, { backgroundColor: couleurs.erreur }]}>
                    <Text style={styles.exclamation} allowFontScaling={false}>!</Text>
                </View>
            ) : (
                <View style={[styles.forme, styles.avenir]} />
            )}
            <Text style={[texte.sous, { color: couleurs.texte2 }]}>{libelle}</Text>
        </View>
    )
}

const styles = StyleSheet.create({
    pastille: {
        minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4,
        backgroundColor: couleurs.erreur, alignItems: 'center', justifyContent: 'center',
    },
    compte: { backgroundColor: couleurs.encre },
    pastilleTexte: { fontFamily: polices.fort, fontSize: 11, lineHeight: 16, color: couleurs.surEncre },
    statut: { flexDirection: 'row', alignItems: 'center', gap: espace.e2 },
    forme: { width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    attente: { backgroundColor: couleurs.attente, borderWidth: 1.5, borderColor: 'rgba(23,23,23,0.28)' },
    avenir: { borderWidth: 1.5, borderColor: couleurs.texte3 },
    exclamation: { fontFamily: polices.fort, fontSize: 10, lineHeight: 12, color: couleurs.surEncre },
})
