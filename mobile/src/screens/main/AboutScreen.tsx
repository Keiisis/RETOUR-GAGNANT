/* À propos (carte-g n° 59, ge-a-propos.html) : pile Compte, couverture récit G1. Vraie photo
   (tata somba, sur ce seul écran), emblème réel et nom posés dessus, version lue dans app.json ;
   contenu en feuille : la mission, puis les liens (site, e-mail). « Conditions » et
   « Confidentialité » vivent dans Compte → Mentions légales, seule entrée. Ni porte, ni arche,
   ni carte du Bénin. Retirés : sous-titre « Expertise & Racines », cartes à icônes, sur-titres. */
import React from 'react'
import { Image, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Constants from 'expo-constants'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import { BarreClaire } from '../../components/g/BarreClaire'
import { BoutonRond } from '../../components/g/Bouton'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, rayons, texte } from '../../config/theme'

const VERSION = Constants.expoConfig?.version ?? ''

export default function AboutScreen() {
    const navigation = useNavigation()
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const { width } = useWindowDimensions()
    const hCouverture = Math.round(width * 0.95)
    const ouvrir = (url: string) => { Linking.openURL(url).catch(() => {}) }

    return (
        <View style={styles.ecran}>
            <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 + insets.bottom }}>
                <View style={{ height: hCouverture, overflow: 'hidden' }}>
                    <Image source={require('../../../assets/images/a-propos-tata-somba.jpg')} style={{ position: 'absolute', top: 0, left: 0, width, height: hCouverture }} resizeMode="cover" accessible={false} />
                    <View style={styles.voile} />
                    <View style={styles.identite}>
                        <View style={styles.embleme}>
                            <Image source={require('../../../assets/images/logo-transparent.png')} style={styles.emblemeImg} accessibilityIgnoresInvertColors />
                        </View>
                        <Text style={[texte.grandTitre, styles.surEncre]} accessibilityRole="header">Retour Gagnant Bénin</Text>
                        <Text style={[texte.sous, styles.surEncre]}>{VERSION ? `${t('Version')} ${VERSION} · ` : ''}{t('Cotonou, Bénin')}</Text>
                    </View>
                </View>
                <View style={styles.feuille}>
                    <Section titre={t('Notre mission')} style={styles.sansMarge}>
                        <Text style={[texte.corps, styles.encre, styles.mission]}>
                            {t('Faciliter le retour de la diaspora afro-descendante vers sa terre d’origine en alliant sécurité juridique et reconnexion spirituelle.')}
                        </Text>
                    </Section>
                    <Section style={styles.sansMarge}>
                        <Groupe>
                            <Ligne titre={t('Site officiel')} sous="retourgagnantbenin.bj" picto="sortie" onPress={() => ouvrir('https://www.retourgagnantbenin.bj')} />
                            <Ligne titre={t('Nous contacter')} sous="contact@retourgagnantbenin.bj" picto="document" onPress={() => ouvrir('mailto:contact@retourgagnantbenin.bj')} />
                        </Groupe>
                    </Section>
                </View>
            </ScrollView>
            <View style={[styles.ronds, { top: insets.top + espace.e2 }]}>
                <BarreClaire />
                <BoutonRond picto="retour-and" libelle={t('Retour')} onPress={navigation.goBack} surPhoto />
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    surEncre: { color: couleurs.surEncre },
    /* Encre 0,62 : texte blanc à 5,57:1 au pire cas (photo blanche). */
    voile: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(11,12,12,0.62)' },
    identite: { position: 'absolute', left: espace.marge + 4, right: espace.marge + 4, bottom: rayons.feuille + espace.e6, gap: espace.e2 },
    embleme: { width: 56, height: 56, borderRadius: 28, backgroundColor: couleurs.emblemeFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: espace.e2 },
    emblemeImg: { width: 44, height: 44 },
    feuille: { marginTop: -rayons.feuille, backgroundColor: couleurs.fond, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille, paddingHorizontal: espace.marge, paddingTop: espace.e2 },
    sansMarge: { marginHorizontal: 0 },
    mission: { paddingHorizontal: espace.e1 },
    ronds: { position: 'absolute', left: espace.e2 },
})
