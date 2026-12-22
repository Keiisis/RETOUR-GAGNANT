/* Navigation principale G (carte-g.md, « Structure ») :
   4 destinations : Aujourd'hui · Démarches · Séjours · Messages,
   + Recherche (catalogue des services).
   · Android (M3) : barre de navigation à 4 destinations, indicateur en pilule
     derrière l'icône (56 × 32), libellé sous chaque icône. Recherche n'est pas une
     destination : on l'ouvre par la loupe de la barre d'application de chaque
     racine (ActionsRacine) ; sur Recherche, aucune destination n'est active.
   · iOS (prévu, non fini) : mêmes 4 lieux + rond Recherche séparé à droite.
   · Compte : plus d'onglet ; l'avatar l'ouvre en plein écran (AppNavigator, « Profil »).
   Les noms de routes historiques sont gardés (Home, Dossier, Events, Messages,
   Services) : les écrans qui y naviguent continuent de fonctionner. */

import React, { useEffect } from 'react'
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs'
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { couleurs, espace, estIOS, texte } from '../config/theme'
import { useLang } from '../contexts/LangContext'
import { Picto, type NomPicto } from '../components/g/Picto'

import { Pastille } from '../components/g/Badge'
import { useCompteurs } from '../lib/compteurs'
import { PileAujourdhui, PileDemarches, PileMessages, PileRecherche, PileSejours } from './PilesOnglets'

export type MainTabParamList = {
    /** Aujourd'hui. */
    Home: undefined
    /** Démarches : liste des démarches (le suivi d'une démarche est poussé). */
    Dossier: undefined
    /** Séjours (séjours, passes, événements). */
    Events: undefined
    Messages: undefined
    /** Recherche : catalogue des services. */
    Services: undefined
}

const Tab = createBottomTabNavigator<MainTabParamList>()

const DESTINATIONS: { route: keyof MainTabParamList; libelle: string; picto: NomPicto }[] = [
    { route: 'Home', libelle: 'Aujourd’hui', picto: 'maison' },
    { route: 'Dossier', libelle: 'Démarches', picto: 'dossier' },
    { route: 'Events', libelle: 'Séjours', picto: 'valise' },
    { route: 'Messages', libelle: 'Messages', picto: 'bulle' },
]

function BarreNavigation({ state, navigation, descriptors }: BottomTabBarProps) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const courante = state.routes[state.index]?.name
    const { messages, rafraichir } = useCompteurs()
    /* Pastille de l'onglet Messages : même source que l'écran Aujourd'hui
       (lib/compteurs). Relue à chaque changement d'onglet ; sur Messages elle
       disparaît, la conversation est ouverte et marquée lue. */
    useEffect(() => { void rafraichir() }, [state.index, rafraichir])
    const nonLus = courante === 'Messages' ? 0 : messages
    /* Une fiche à action collée en bas (FicheService) demande que la barre se retire. */
    const masquee = (descriptors[state.routes[state.index].key].options.tabBarStyle as ViewStyle | undefined)?.display === 'none'

    const aller = (route: keyof MainTabParamList, cle: string) => {
        const evt = navigation.emit({ type: 'tabPress', target: cle, canPreventDefault: true })
        if (courante !== route && !evt.defaultPrevented) {
            Haptics.selectionAsync().catch(() => {})
            navigation.navigate(route)
        }
    }

    if (masquee) return null
    return (
        <View style={[styles.barre, { paddingBottom: insets.bottom + espace.e3 }]} accessibilityRole="tablist">
            {DESTINATIONS.map(d => {
                const r = state.routes.find(x => x.name === d.route)
                if (!r) return null
                const actif = courante === d.route
                const libelle = t(d.libelle)
                const nb = d.route === 'Messages' ? nonLus : 0
                const lu = nb > 0 ? `${libelle}, ${nb} ${t(nb > 1 ? 'messages non lus' : 'message non lu')}` : libelle
                return (
                    <Pressable
                        key={d.route}
                        onPress={() => aller(d.route, r.key)}
                        onLongPress={() => navigation.emit({ type: 'tabLongPress', target: r.key })}
                        accessibilityRole="tab"
                        accessibilityLabel={lu}
                        accessibilityState={{ selected: actif }}
                        /* Retour visuel à l'appui : ondulation centrée sur la pilule (M3). */
                        android_ripple={{ color: couleurs.presse, borderless: true, radius: 36 }}
                        style={styles.destination}
                    >
                        <View style={[styles.indicateur, actif && styles.indicateurActif]}>
                            <Picto
                                name={d.picto}
                                size={24}
                                strokeWidth={1.6}
                                filled={actif}
                                color={actif ? couleurs.indicateurEncre : couleurs.barreNavTexte}
                            />
                            {nb > 0 ? <View style={styles.pastille}><Pastille valeur={nb} /></View> : null}
                        </View>
                        <Text
                            style={[texte.onglet, { color: actif ? couleurs.texte : couleurs.barreNavTexte }]}
                            numberOfLines={1}
                            maxFontSizeMultiplier={1.3}
                        >
                            {libelle}
                        </Text>
                    </Pressable>
                )
            })}
            {estIOS ? (
                /* iOS (prévu) : rond Recherche séparé. Non relu sur appareil. */
                <Pressable
                    onPress={() => navigation.navigate('Services')}
                    accessibilityRole="button"
                    accessibilityLabel={t('Rechercher un service')}
                    accessibilityState={{ selected: courante === 'Services' }}
                    style={styles.destination}
                >
                    <View style={[styles.indicateur, courante === 'Services' && styles.indicateurActif]}>
                        <Picto name="loupe" size={24} strokeWidth={1.6} color={couleurs.barreNavTexte} />
                    </View>
                </Pressable>
            ) : null}
        </View>
    )
}

export default function MainTabNavigator() {
    const { t } = useLang()
    return (
        <Tab.Navigator
            screenOptions={{
                headerShown: false,
                tabBarHideOnKeyboard: true,
                sceneStyle: { backgroundColor: couleurs.fond },
                animation: 'fade',
            }}
            tabBar={props => <BarreNavigation {...props} />}
        >
            <Tab.Screen name="Home" component={PileAujourdhui} options={{ title: t('Aujourd’hui') }} />
            <Tab.Screen name="Dossier" component={PileDemarches} options={{ title: t('Démarches') }} />
            <Tab.Screen name="Events" component={PileSejours} options={{ title: t('Séjours') }} />
            <Tab.Screen name="Messages" component={PileMessages} options={{ title: t('Messages') }} />
            <Tab.Screen name="Services" component={PileRecherche} options={{ title: t('Rechercher') }} />
        </Tab.Navigator>
    )
}

const styles = StyleSheet.create({
    barre: {
        flexDirection: 'row',
        backgroundColor: couleurs.barreNav,
        paddingTop: espace.e3,
    },
    destination: { flex: 1, alignItems: 'center', gap: espace.e1, minHeight: 48 },
    indicateur: { width: 56, height: 32, borderRadius: 16, overflow: 'hidden', backgroundColor: couleurs.barreNav, alignItems: 'center', justifyContent: 'center' },
    pastille: { position: 'absolute', top: -2, right: 4 },
    indicateurActif: { backgroundColor: couleurs.indicateur },
})
