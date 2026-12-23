/* À propos (carte-g n° 59, ge-a-propos.html) : pile Compte, couverture récit G1. Vraie photo
   (tata somba, sur ce seul écran), emblème réel et nom posés dessus, version lue dans app.json ;
   contenu en feuille : la mission, puis les liens (site, e-mail). « Conditions » et
   « Confidentialité » vivent dans Compte → Mentions légales, seule entrée. Ni porte, ni arche,
   ni carte du Bénin. Retirés : sous-titre « Expertise & Racines », cartes à icônes, sur-titres. */
import React from 'react'
import { Image, Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Constants from 'expo-constants'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import { BarreCouverture, FondCouverture, TexteCouverture, useCouverture } from '../../components/g/Couverture'
import { Embleme } from '../../components/g/Embleme'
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
    const couv = useCouverture(hCouverture)
    const ouvrir = (url: string) => { Linking.openURL(url).catch(() => {}) }

    return (
        <View style={styles.ecran}>
            <Animated.ScrollView onScroll={couv.onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: espace.e10 + insets.bottom }}>
                <View style={{ height: hCouverture, overflow: 'hidden' }}>
                    <FondCouverture couv={couv}>
                    <Image source={require('../../../assets/images/a-propos-tata-somba.jpg')} style={{ position: 'absolute', top: 0, left: 0, width, height: hCouverture }} resizeMode="cover" accessible={false} />
                    <View style={styles.voile} />
                    </FondCouverture>
                    <View style={styles.identite}><TexteCouverture couv={couv}>
                        <Embleme taille={72} style={styles.embleme} />
                        <Text style={[texte.grandTitre, styles.surEncre]} accessibilityRole="header">Retour Gagnant Bénin</Text>
                        <Text style={[texte.sous, styles.surEncre]}>{VERSION ? `${t('Version')} ${VERSION} · ` : ''}{t('Cotonou, Bénin')}</Text>
                    </TexteCouverture></View>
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
                            <Ligne titre={t('Nous contacter')} sous="contact@retourgagnantbenin.bj" picto="courriel" onPress={() => ouvrir('mailto:contact@retourgagnantbenin.bj')} />
                            <Ligne titre="WhatsApp" sous="+229 01 94 35 50 50" picto="bulle" onPress={() => ouvrir('https://wa.me/2290194355050')} />
                        </Groupe>
                    </Section>
                    <Section titre={t('Nous suivre')} style={styles.sansMarge}>
                        <Groupe>
                            <Ligne titre="Instagram" sous="@retourgagnantbenin" picto="sortie" onPress={() => ouvrir('https://www.instagram.com/retourgagnantbenin')} />
                            <Ligne titre="LinkedIn" sous="Retour Gagnant Bénin" picto="sortie" onPress={() => ouvrir('https://www.linkedin.com/company/retour-gagnant-benin')} />
                        </Groupe>
                    </Section>
                </View>
            </Animated.ScrollView>
            <BarreCouverture couv={couv} titre="Retour Gagnant Bénin" onRetour={navigation.goBack} />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    surEncre: { color: couleurs.surEncre },
    /* Encre 0,62 : texte blanc à 5,57:1 au pire cas (photo blanche). */
    voile: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(11,12,12,0.62)' },
    identite: { position: 'absolute', left: espace.marge + 4, right: espace.marge + 4, bottom: rayons.feuille + espace.e6 },
    embleme: { marginBottom: espace.e2 },
    feuille: { marginTop: -rayons.feuille, backgroundColor: couleurs.fond, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille, paddingHorizontal: espace.marge, paddingTop: espace.e2 },
    sansMarge: { marginHorizontal: 0 },
    mission: { paddingHorizontal: espace.e1 },
})
