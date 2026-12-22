/* Aller à un onglet depuis un écran poussé, SANS empiler un second « Main ».
   React Navigation 7 : `navigate('Main', …)` pousse une nouvelle route quand on
   n'est pas déjà dessus ; `popTo` revient à la route existante et lui passe
   l'onglet cible (node_modules/@react-navigation/routers, StackActions.popTo).
   L'action remonte d'elle-même de la pile d'onglet jusqu'à la pile racine. */

import { StackActions, type NavigationAction } from '@react-navigation/native'
import type { MainTabParamList } from './MainTabNavigator'

export function allerOnglet(navigation: { dispatch: (action: NavigationAction) => void }, onglet: keyof MainTabParamList) {
    navigation.dispatch(StackActions.popTo('Main', { screen: onglet }))
}
