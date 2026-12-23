/* Actions de la barre d'application d'une racine d'onglet : Rechercher (catalogue des services),
   puis les actions propres à l'écran. Le Compte est un onglet (MainTabNavigator). */

import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import { useLang } from '../../contexts/LangContext'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { BoutonRond } from './Bouton'
import { allerOnglet } from '../../navigation/aller'

export function ActionsRacine({ children, recherche = true }: { children?: React.ReactNode; recherche?: boolean }) {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { t } = useLang()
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
        </View>
    )
}

const styles = StyleSheet.create({
    rangee: { flexDirection: 'row', alignItems: 'center', gap: 4 },
})
