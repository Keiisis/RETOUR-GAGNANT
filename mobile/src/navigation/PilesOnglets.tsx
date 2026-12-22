/* Une pile par onglet (notes-g § 4, règle des barres d'onglets) :
   la barre reste VISIBLE sur la racine d'un onglet et sur tout écran poussé
   depuis cet onglet. Elle disparaît seulement sous une feuille, dans un plein
   écran (Compte, formulaire, paiement, pass, résultat) ou sous une barre
   d'action collée : ces écrans restent sur la pile racine (AppNavigator).
   Un écran absent d'une pile d'onglet se pousse sur la pile racine (barre masquée). */

import React from 'react'
import { createNativeStackNavigator, type NativeStackNavigationOptions } from '@react-navigation/native-stack'
import { couleurs } from '../config/theme'
import type { RootStackParamList } from './AppNavigator'

import HomeScreen from '../screens/main/HomeScreen'
import DemarchesScreen from '../screens/main/DemarchesScreen'
import EventsScreen from '../screens/main/EventsScreen'
import MessagesScreen from '../screens/main/MessagesScreen'
import ServicesScreen from '../screens/main/ServicesScreen'
import DossierScreen from '../screens/main/DossierScreen'
import NotificationsScreen from '../screens/main/NotificationsScreen'
import GenealogieScreen from '../screens/main/GenealogieScreen'
import RecapMyafroScreen from '../screens/main/RecapMyafroScreen'
import EventDetailScreen from '../screens/main/EventDetailScreen'
import TicketsScreen from '../screens/main/TicketsScreen'
import AblawaScreen from '../screens/main/AblawaScreen'
import AppointmentsScreen from '../screens/main/AppointmentsScreen'
import ServiceDetailsScreen from '../screens/main/ServiceDetailsScreen'
import NationaliteVipScreen from '../screens/main/NationaliteVipScreen'
import PasseportScreen from '../screens/main/PasseportScreen'
import RechercheAncestraleScreen from '../screens/main/RechercheAncestraleScreen'
import FaScreen from '../screens/main/FaScreen'
import LanguesScreen from '../screens/main/LanguesScreen'
import PermisScreen from '../screens/main/PermisScreen'
import LogementScreen from '../screens/main/LogementScreen'
import BusinessScreen from '../screens/main/BusinessScreen'
import InvestissementScreen from '../screens/main/InvestissementScreen'
import ConstructionScreen from '../screens/main/ConstructionScreen'
import CultureScreen from '../screens/main/CultureScreen'
import AutresScreen from '../screens/main/AutresScreen'
import BoutiqueScreen from '../screens/main/BoutiqueScreen'
import OrdersScreen from '../screens/main/OrdersScreen'
import OrderDetailScreen from '../screens/main/OrderDetailScreen'

/** Chaque pile reprend les routes d'écran de la pile racine, plus sa racine. */
type ParamsPile = RootStackParamList & { Racine: undefined }
const Pile = createNativeStackNavigator<ParamsPile>()

const options: NativeStackNavigationOptions = {
    headerShown: false,
    animation: 'slide_from_right',
    gestureEnabled: true,
    contentStyle: { backgroundColor: couleurs.fond },
}

/* Le suivi d'une démarche s'ouvre depuis Aujourd'hui, Démarches et Messages (épingle). */
const suivi = <Pile.Screen name="DossierDetail" component={DossierScreen} />

export function PileAujourdhui() {
    return (
        <Pile.Navigator screenOptions={options} initialRouteName="Racine">
            <Pile.Screen name="Racine" component={HomeScreen} />
            <Pile.Screen name="Notifications" component={NotificationsScreen} />
            {suivi}
        </Pile.Navigator>
    )
}

export function PileDemarches() {
    return (
        <Pile.Navigator screenOptions={options} initialRouteName="Racine">
            <Pile.Screen name="Racine" component={DemarchesScreen} />
            {suivi}
            <Pile.Screen name="Genealogie" component={GenealogieScreen} />
            <Pile.Screen name="RecapMyafro" component={RecapMyafroScreen} />
        </Pile.Navigator>
    )
}

export function PileSejours() {
    return (
        <Pile.Navigator screenOptions={options} initialRouteName="Racine">
            <Pile.Screen name="Racine" component={EventsScreen} />
            <Pile.Screen name="EventDetail" component={EventDetailScreen} />
            <Pile.Screen name="Tickets" component={TicketsScreen} />
        </Pile.Navigator>
    )
}

export function PileMessages() {
    return (
        <Pile.Navigator screenOptions={options} initialRouteName="Racine">
            <Pile.Screen name="Racine" component={MessagesScreen} />
            <Pile.Screen name="Ablawa" component={AblawaScreen} />
            <Pile.Screen name="Appointments" component={AppointmentsScreen} />
            {suivi}
        </Pile.Navigator>
    )
}

export function PileRecherche() {
    return (
        <Pile.Navigator screenOptions={options} initialRouteName="Racine">
            <Pile.Screen name="Racine" component={ServicesScreen} />
            <Pile.Screen name="ServiceDetails" component={ServiceDetailsScreen} />
            <Pile.Screen name="NationaliteVip" component={NationaliteVipScreen} />
            <Pile.Screen name="Passeport" component={PasseportScreen} />
            <Pile.Screen name="RecapMyafro" component={RecapMyafroScreen} />
            <Pile.Screen name="RechercheAncestrale" component={RechercheAncestraleScreen} />
            <Pile.Screen name="Genealogie" component={GenealogieScreen} />
            <Pile.Screen name="Fa" component={FaScreen} />
            <Pile.Screen name="Langues" component={LanguesScreen} />
            <Pile.Screen name="Permis" component={PermisScreen} />
            <Pile.Screen name="Logement" component={LogementScreen} />
            <Pile.Screen name="Business" component={BusinessScreen} />
            <Pile.Screen name="Investissement" component={InvestissementScreen} />
            <Pile.Screen name="Construction" component={ConstructionScreen} />
            <Pile.Screen name="Culture" component={CultureScreen} />
            <Pile.Screen name="Autres" component={AutresScreen} />
            <Pile.Screen name="Boutique" component={BoutiqueScreen} />
            <Pile.Screen name="Orders" component={OrdersScreen} />
            <Pile.Screen name="OrderDetail" component={OrderDetailScreen} />
        </Pile.Navigator>
    )
}
