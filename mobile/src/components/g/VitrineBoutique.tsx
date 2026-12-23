/* Entrée de la boutique : trois vraies photos de pièces en vente, bord à bord, et leur nombre.
   Rien ne s'affiche tant que la base n'a pas trois pièces photographiées. */

import React from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { useProduits } from '../../lib/boutique'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { Appui } from './Appui'

export function VitrineBoutique({ produits }: { produits: ReturnType<typeof useProduits>['produits'] }) {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { t } = useLang()
    const enVente = produits.filter(p => p.is_active !== false && p.stock > 0)
    const photos = enVente.filter(p => p.images?.[0]).slice(0, 3)
    if (photos.length < 3) return null
    return (
        <Appui
            onPress={() => navigation.navigate('Boutique')}
            accessibilityRole="link"
            accessibilityLabel={`${t('Boutique')}, ${t('{n} pièces en vente', { n: String(enVente.length) })}`}
            style={styles.carte}
        >
            <View style={styles.photos}>
                {photos.map(p => <Image key={p.id} source={{ uri: p.images![0] }} style={styles.photo} resizeMode="cover" accessibilityIgnoresInvertColors />)}
            </View>
            <View style={styles.textes}>
                <Text style={[texte.titreFort, styles.encre]}>{t('Boutique')}</Text>
                <Text style={[texte.sous, styles.gris]}>{t('{n} pièces en vente', { n: String(enVente.length) })}</Text>
            </View>
        </Appui>
    )
}

const styles = StyleSheet.create({
    carte: { marginHorizontal: espace.marge, marginTop: espace.e5, borderRadius: rayons.carte, overflow: 'hidden', backgroundColor: couleurs.surface },
    photos: { flexDirection: 'row', height: 148, gap: 2 },
    photo: { flex: 1, height: 148, backgroundColor: couleurs.squelette },
    textes: { padding: espace.e4 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
