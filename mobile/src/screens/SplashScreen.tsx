/* Premier lancement : choix de la langue en liste native (lignes radio, la langue courante cochée puisque
   c'est l'état du téléphone, pas un choix imposé), puis « Continuer ». L'animation du logo est dans
   components/g/Lancement.tsx. */
import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bouton } from '../components/g/Bouton'
import { Groupe, Ligne } from '../components/g/Liste'
import { SUPPORTED_LANGUAGES, type LangCode, useLang } from '../contexts/LangContext'
import { couleurs, espace, texte } from '../config/theme'

export default function ChoixLangue({ onContinue }: { onContinue: () => void }) {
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
                        <Ligne key={l.code} type="radio" titre={l.nativeLabel} sous={l.label === l.nativeLabel ? undefined : l.label} coche={choisie === l.code} onPress={() => setChoisie(l.code)} />
                    ))}
                </Groupe>
            </ScrollView>
            <Bouton libelle="Continuer" plein onPress={() => { setLang(choisie); onContinue() }} style={styles.action} />
        </View>
    )
}

const styles = StyleSheet.create({
    langue: { flex: 1, backgroundColor: couleurs.fond },
    defile: { paddingHorizontal: espace.marge, gap: espace.e2, paddingBottom: espace.e6 },
    sous: { marginBottom: espace.e4 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    action: { marginHorizontal: espace.marge },
})
