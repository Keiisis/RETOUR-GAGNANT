/* Ouverture (carte-g n° 2, g-ouverture-connexion.html) : un seul écran au premier lancement, sans
   carrousel. Vraie photo plein cadre, emblème réel, titre « Bienvenue chez vous, au Bénin » composé
   ligne à ligne, une phrase, puis le panneau posé dessous : « Se connecter » (action) et « Créer
   un compte ». Les deux mènent à l'accès (AppNavigator garde le drapeau onboarding_complete_v2). */
import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Bouton } from '../components/g/Bouton'
import { FondOuverture } from '../components/g/Ouverture'
import { useLang } from '../contexts/LangContext'
import { couleurs, espace, texte } from '../config/theme'

export default function OnboardingScreen({ onComplete }: { onComplete: (suite?: 'Register') => void }) {
    const { t } = useLang()
    return (
        <View style={styles.ecran}>
            <FondOuverture
                haut={0.72}
                lignesTitre={[t('Bienvenue chez vous, au Bénin')]}
                phrase={t('Au-delà des papiers, c’est une nouvelle vie qui commence.')}
            >
                <Bouton libelle={t('Se connecter')} plein onPress={() => onComplete()} />
                <View style={styles.liens}>
                    <Text style={[texte.sous, styles.gris]}>{t('Pas encore de compte ?')}</Text>
                    <Bouton libelle={t('Créer un compte')} variante="texte" onPress={() => onComplete('Register')} />
                </View>
            </FondOuverture>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre },
    gris: { color: couleurs.texte2 },
    liens: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.e1 },
})
