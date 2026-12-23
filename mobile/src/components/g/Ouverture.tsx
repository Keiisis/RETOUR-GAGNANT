/* Fond de la connexion et de l'inscription : le ciel jaune et l'arbre de l'emblème, planté sur le panneau
   blanc du formulaire. Il finit ce que l'ouverture et l'accueil ont commencé. Connexion : l'arbre entier ;
   inscription : le même, petit et à droite, qui laisse la place au formulaire. */
import React from 'react'
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { couleurs, espace, palette, rayons, texte } from '../../config/theme'
import { ArbreVivant } from './ArbreVivant'

export function FondOuverture({ children, court }: {
    children: React.ReactNode
    /** Formulaire long : peu de ciel. */
    court?: boolean
}) {
    const insets = useSafeAreaInsets()
    const { width, height } = useWindowDimensions()
    const ciel = Math.round(height * (court ? 0.18 : 0.46))
    const largeur = court ? 120 : width
    /* À l'échelle 1, l'arbre entier mesure environ 375 sur 375 ; il reste sous le nom, ou à côté. */
    const k = court ? Math.min(0.3, (ciel - insets.top - espace.e4) / 375) : Math.min((ciel - insets.top - 68) / 375, (width - espace.e8) / 375)
    return (
        <View style={styles.ecran}>
            <StatusBar style="dark" />
            <ScrollView contentContainerStyle={styles.defile} keyboardShouldPersistTaps="handled" bounces={false}>
                <View style={[styles.tete, { paddingTop: insets.top + espace.e4, minHeight: ciel }]}>
                    <Text style={[texte.titreFort, styles.nom]}>Retour Gagnant Bénin</Text>
                    <View style={[styles.arbre, { width: largeur, right: court ? espace.e2 : 0 }]}>
                        <ArbreVivant largeur={largeur} ciel={ciel} k={k} part={1} souffle={0} />
                    </View>
                </View>
                <View style={[styles.panneau, { paddingBottom: insets.bottom + espace.e5 }]}>{children}</View>
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: palette.jaune },
    defile: { flexGrow: 1 },
    tete: { paddingHorizontal: espace.gouttiere },
    nom: { color: palette.encreSurJaune },
    arbre: { position: 'absolute', bottom: 0 },
    panneau: {
        flexGrow: 1,
        backgroundColor: couleurs.surface, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille,
        paddingHorizontal: espace.gouttiere, paddingTop: espace.e6, gap: espace.e3,
    },
})
