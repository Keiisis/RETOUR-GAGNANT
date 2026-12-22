/* Lancement (carte-g n° 1) : emblème réel sur l'encre, sans animation ni témoin qui tourne ; même
   fond que l'écran de lancement natif (app.json, expo-splash-screen), donc aucun éclair entre les deux.
   Premier lancement : choix de la langue en liste native (lignes radio, la langue courante cochée
   puisque c'est l'état du téléphone, pas un choix imposé), puis « Continuer ».
   Contrat avec AppNavigator : `isLoading` (attente de session) ou `onContinue` (langue choisie). */
import React, { useEffect, useState } from 'react'
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bouton } from '../components/g/Bouton'
import { Groupe, Ligne } from '../components/g/Liste'
import { SUPPORTED_LANGUAGES, type LangCode, useLang } from '../contexts/LangContext'
import { couleurs, espace, texte } from '../config/theme'

export default function SplashScreen({ isLoading = false, onContinue }: { isLoading?: boolean; onContinue?: () => void }) {
    const [ecran, setEcran] = useState<'lancement' | 'langue'>('lancement')
    useEffect(() => {
        if (isLoading || !onContinue) return
        const id = setTimeout(() => setEcran('langue'), 900)
        return () => clearTimeout(id)
    }, [isLoading, onContinue])
    return ecran === 'lancement' || isLoading ? <Lancement /> : <ChoixLangue onContinue={onContinue} />
}

function Lancement() {
    return (
        <View style={styles.lancement} accessible accessibilityLabel="Retour Gagnant Bénin">
            <StatusBar style="light" />
            <Image source={require('../../assets/splash-icon.png')} style={styles.embleme} resizeMode="contain" />
        </View>
    )
}

function ChoixLangue({ onContinue }: { onContinue?: () => void }) {
    const { lang, setLang } = useLang()
    const insets = useSafeAreaInsets()
    const [choisie, setChoisie] = useState<LangCode>(lang)
    return (
        <View style={[styles.langue, { paddingTop: insets.top + espace.e8, paddingBottom: Math.max(insets.bottom, espace.e3) + espace.e3 }]}>
            <StatusBar style="dark" />
            <ScrollView contentContainerStyle={styles.defile}>
                <Text style={[texte.grandTitre, styles.encre]} accessibilityRole="header">Bienvenue</Text>
                <Text style={[texte.sous, styles.gris, styles.sous]}>Choisissez votre langue · Choose your language</Text>
                <Groupe role="radiogroup" libelle="Langue">
                    {SUPPORTED_LANGUAGES.map(l => (
                        <Ligne key={l.code} type="radio" titre={l.nativeLabel} sous={l.label} coche={choisie === l.code} onPress={() => setChoisie(l.code)} />
                    ))}
                </Groupe>
            </ScrollView>
            <Bouton libelle="Continuer" plein onPress={() => { setLang(choisie); onContinue?.() }} style={styles.action} />
        </View>
    )
}

const styles = StyleSheet.create({
    lancement: { flex: 1, backgroundColor: couleurs.encre, alignItems: 'center', justifyContent: 'center' },
    embleme: { width: 200, height: 200 },
    langue: { flex: 1, backgroundColor: couleurs.fond },
    defile: { paddingHorizontal: espace.marge, gap: espace.e2, paddingBottom: espace.e6 },
    sous: { marginBottom: espace.e4 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    action: { marginHorizontal: espace.marge },
})
