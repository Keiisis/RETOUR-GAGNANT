/* Écran d'ouverture (gabarit G9, g-ouverture-connexion.html) : vraie photo plein cadre (Parc de
   la Pendjari, banque du site), voile sombre en haut pour la barre d'état, emblème réel et nom ;
   titre composé ligne à ligne (chaque ligne monte dans son masque, une fois ; Reanimated applique
   « Réduire les animations »). Le contenu (connexion, inscription) se pose dessous en panneau
   blanc arrondi, comme une feuille. Aucun carrousel. */
import React, { useEffect } from 'react'
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { couleurs, espace, polices, rayons, texte } from '../../config/theme'

function LigneTitre({ texteLigne, rang }: { texteLigne: string; rang: number }) {
    const y = useSharedValue(1)
    useEffect(() => {
        y.value = withDelay(rang * 70, withTiming(0, { duration: 560, easing: Easing.bezier(0.05, 0.7, 0.1, 1) }))
    }, [rang, y])
    const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * 48 }], opacity: 1 - y.value * 0.6 }))
    return (
        <View style={styles.masque}>
            <Animated.Text style={[styles.titre, style]}>{texteLigne}</Animated.Text>
        </View>
    )
}

export function FondOuverture({ lignesTitre, phrase, children, haut = 0.5 }: {
    /** Titre animé, une ligne par entrée ; absent : emblème et nom seulement. */
    lignesTitre?: string[]
    phrase?: string
    children: React.ReactNode
    /** Part de l'écran laissée à la photo au-dessus du panneau. */
    haut?: number
}) {
    const insets = useSafeAreaInsets()
    const { width, height } = useWindowDimensions()
    return (
        <View style={styles.ecran}>
            <StatusBar style="light" />
            <Image source={require('../../../assets/images/ouverture-pendjari.jpg')} style={[styles.photo, { width, height }]} resizeMode="cover" accessible={false} />
            <View style={styles.voile} />
            <ScrollView contentContainerStyle={styles.defile} keyboardShouldPersistTaps="handled" bounces={false}>
                <View style={[styles.tete, { paddingTop: insets.top + espace.e4, minHeight: `${Math.round(haut * 100)}%` }]}>
                    <View style={styles.marque}>
                        <View style={styles.embleme}>
                            <Image source={require('../../../assets/images/logo-transparent.png')} style={styles.emblemeImg} accessibilityIgnoresInvertColors />
                        </View>
                        <Text style={[texte.corpsFort, styles.surEncre]}>Retour Gagnant Bénin</Text>
                    </View>
                    {lignesTitre ? (
                        <View style={styles.bloc} accessible accessibilityRole="header" accessibilityLabel={lignesTitre.join(' ')}>
                            {lignesTitre.map((l, i) => <LigneTitre key={l} texteLigne={l} rang={i} />)}
                            {phrase ? <Text style={[texte.corps, styles.surEncre, styles.phrase]}>{phrase}</Text> : null}
                        </View>
                    ) : null}
                </View>
                <View style={[styles.panneau, { paddingBottom: insets.bottom + espace.e5 }]}>{children}</View>
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre },
    photo: { position: 'absolute', top: 0, left: 0 },
    /* Encre 0,62 : texte blanc à 5,57:1 au pire cas (photo blanche). */
    voile: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(11,12,12,0.62)' },
    defile: { flexGrow: 1, justifyContent: 'space-between' },
    tete: { paddingHorizontal: espace.marge + 4, justifyContent: 'space-between', paddingBottom: espace.e6 },
    marque: { flexDirection: 'row', alignItems: 'center', gap: espace.e3 },
    embleme: { width: 44, height: 44, borderRadius: 22, backgroundColor: couleurs.emblemeFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    emblemeImg: { width: 36, height: 36 },
    bloc: { marginTop: espace.e8 },
    masque: { overflow: 'hidden' },
    titre: { fontFamily: polices.fort, fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: couleurs.surEncre },
    phrase: { marginTop: espace.e3 },
    surEncre: { color: couleurs.surEncre },
    panneau: {
        backgroundColor: couleurs.surface, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille,
        paddingHorizontal: espace.marge + 4, paddingTop: espace.e6, gap: espace.e3,
    },
})
