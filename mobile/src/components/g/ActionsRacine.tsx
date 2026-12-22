/* Actions de la barre d'application d'une racine d'onglet (Android M3) :
   Rechercher (catalogue des services), actions propres à l'écran, puis l'avatar
   qui ouvre le Compte en plein écran (pile propre). iOS (prévu) : la recherche
   sera le rond séparé de la barre d'onglets. */

import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import { cibles, couleurs } from '../../config/theme'
import { Picto } from './Picto'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { Avatar, BoutonRond } from './Bouton'
import { allerOnglet } from '../../navigation/aller'

/** Initiales du client ; chaîne vide tant qu'on ne les connaît pas (l'avatar montre alors un picto personne). */
export function initialesDe(prenom?: string | null, nom?: string | null): string {
    return `${(prenom ?? '').trim().charAt(0)}${(nom ?? '').trim().charAt(0)}`
}

export function ActionsRacine({ children, recherche = true }: { children?: React.ReactNode; recherche?: boolean }) {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { profile } = useAuth()
    const { t } = useLang()
    const initiales = initialesDe(profile?.prenom, profile?.nom)
    return (
        <View style={styles.rangee}>
            {recherche ? (
                <BoutonRond
                    picto="loupe"
                    libelle={t('Rechercher un service')}
                    onPress={() => allerOnglet(navigation, 'Services')}
                    /* Développement : appui long = galerie des composants G. */
                    onLongPress={__DEV__ ? () => navigation.navigate('Galerie') : undefined}
                />
            ) : null}
            {children}
            {initiales ? (
                <Avatar
                    initiales={initiales}
                    libelle={t('Compte')}
                    onPress={() => navigation.navigate('Profil')}
                />
            ) : (
                <Pressable
                    onPress={() => navigation.navigate('Profil')}
                    accessibilityRole="button"
                    accessibilityLabel={t('Compte')}
                    style={({ pressed }) => [styles.avatarVide, pressed && { opacity: 0.86 }]}
                >
                    <Picto name="personne" size={22} color={couleurs.texte} />
                </Pressable>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    rangee: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    avatarVide: { width: cibles.min, height: cibles.min, borderRadius: cibles.min / 2, backgroundColor: couleurs.avatarFond, alignItems: 'center', justifyContent: 'center' },
})
