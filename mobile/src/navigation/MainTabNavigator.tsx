/* Navigation principale G (carte-g.md, « Structure ») :
   5 destinations : Aujourd'hui · Démarches · Séjours · Messages · Compte (Kevin, 22/12 : le
   Compte reste en bas avec les autres, plus d'avatar à côté de la cloche).
   · UNE pilule (60 × 32) file d'une icône à l'autre en s'étirant, puis l'icône d'arrivée joue
     son geste ; libellé sous chaque icône. Aucune ondulation : la pilule est le seul fond coloré.
   · Recherche (catalogue des services) n'est pas une destination : on l'ouvre par la loupe de
     la barre d'application (ActionsRacine) ; aucune destination n'est alors active.
   Les noms de routes historiques sont gardés (Home, Dossier, Events, Messages,
   Services) : les écrans qui y naviguent continuent de fonctionner. */

import React, { useEffect, useState } from 'react'
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs'
import { StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { couleurs, espace, texte } from '../config/theme'
import { useLang } from '../contexts/LangContext'
import { Appui } from '../components/g/Appui'
import { PictoVif, type NomPicto } from '../components/g/Picto'

import { Pastille } from '../components/g/Badge'
import { useCompteurs } from '../lib/compteurs'
import CompteScreen from '../screens/main/CompteScreen'
import { PileAujourdhui, PileDemarches, PileMessages, PileRecherche, PileSejours } from './PilesOnglets'

export type MainTabParamList = {
    /** Aujourd'hui. */
    Home: undefined
    /** Démarches : liste des démarches (le suivi d'une démarche est poussé). */
    Dossier: undefined
    /** Séjours (séjours, passes, événements). */
    Events: undefined
    Messages: undefined
    /** Compte : ses écrans (profil, factures, sécurité…) se poussent sur la pile racine. */
    Compte: undefined
    /** Recherche : catalogue des services. */
    Services: undefined
}

const Tab = createBottomTabNavigator<MainTabParamList>()

const DESTINATIONS: { route: keyof MainTabParamList; libelle: string; picto: NomPicto }[] = [
    { route: 'Home', libelle: 'Aujourd’hui', picto: 'maison' },
    { route: 'Dossier', libelle: 'Démarches', picto: 'dossier' },
    { route: 'Events', libelle: 'Séjours', picto: 'valise' },
    { route: 'Messages', libelle: 'Messages', picto: 'bulle' },
    { route: 'Compte', libelle: 'Compte', picto: 'personne' },
]

const PILULE = 60
const COURBE = Easing.bezier(0.23, 1, 0.32, 1)

/** Les deux bords de la pilule partent ensemble, le bord d'avant arrive en premier : elle s'étire puis se
    referme sur la nouvelle icône. `rang` < 0 : aucune destination active (Recherche), elle s'efface. */
function Pilule({ rang, largeur }: { rang: number; largeur: number }) {
    const x = largeur * Math.max(0, rang) + (largeur - PILULE) / 2
    const g = useSharedValue(x)
    const d = useSharedValue(x + PILULE)
    const o = useSharedValue(rang < 0 ? 0 : 1)
    useEffect(() => {
        o.set(withTiming(rang < 0 ? 0 : 1, { duration: 160 }))
        if (rang < 0) return
        const versDroite = x > g.get()
        g.set(withTiming(x, { duration: versDroite ? 420 : 240, easing: COURBE }))
        d.set(withTiming(x + PILULE, { duration: versDroite ? 240 : 420, easing: COURBE }))
    }, [rang, x, g, d, o])
    /* Vue absolue sans enfant : animer sa largeur ne remet rien d'autre en page et garde ses bouts ronds. */
    const style = useAnimatedStyle(() => ({ opacity: o.get(), width: d.get() - g.get(), transform: [{ translateX: g.get() }] }))
    return <Animated.View style={[styles.pilule, style]} />
}

function Destination({ picto, libelle, lu, actif, nb, onPress, onLongPress }: {
    picto: NomPicto; libelle: string; lu: string; actif: boolean; nb: number; onPress: () => void; onLongPress: () => void
}) {
    const [joue, setJoue] = useState(0)
    const p = useSharedValue(actif ? 1 : 0)
    useEffect(() => { p.set(withTiming(actif ? 1 : 0, { duration: 180 })) }, [actif, p])
    const vu = useAnimatedStyle(() => ({ opacity: p.get() }))
    const cache = useAnimatedStyle(() => ({ opacity: 1 - p.get() }))
    return (
        <Appui
            enfonce={0.9}
            onPressIn={() => setJoue(n => n + 1)}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="tab"
            accessibilityLabel={lu}
            accessibilityState={{ selected: actif }}
            style={styles.destination}
        >
            <View style={styles.icone}>
                <Animated.View style={cache}><PictoVif name={picto} size={26} color={couleurs.barreNavTexte} joue={joue} /></Animated.View>
                <Animated.View style={[styles.dessus, vu]}><PictoVif name={picto} size={26} color={couleurs.indicateurEncre} detail={couleurs.action} fond={couleurs.surface} joue={joue} /></Animated.View>
                {nb > 0 ? <View style={styles.pastille}><Pastille valeur={nb} /></View> : null}
            </View>
            <Text style={[texte.onglet, { color: actif ? couleurs.texte : couleurs.barreNavTexte }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                {libelle}
            </Text>
        </Appui>
    )
}

function BarreNavigation({ state, navigation, descriptors }: BottomTabBarProps) {
    const insets = useSafeAreaInsets()
    const { width } = useWindowDimensions()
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
            <Pilule rang={DESTINATIONS.findIndex(d => d.route === courante)} largeur={width / DESTINATIONS.length} />
            {DESTINATIONS.map(d => {
                const r = state.routes.find(x => x.name === d.route)
                if (!r) return null
                const actif = courante === d.route
                const libelle = t(d.libelle)
                const nb = d.route === 'Messages' ? nonLus : 0
                const lu = nb > 0 ? `${libelle}, ${nb} ${t(nb > 1 ? 'messages non lus' : 'message non lu')}` : libelle
                return (
                    <Destination
                        key={d.route}
                        picto={d.picto}
                        libelle={libelle}
                        lu={lu}
                        actif={actif}
                        nb={nb}
                        onPress={() => aller(d.route, r.key)}
                        onLongPress={() => navigation.emit({ type: 'tabLongPress', target: r.key })}
                    />
                )
            })}
        </View>
    )
}

export default function MainTabNavigator() {
    const { t } = useLang()
    return (
        <Tab.Navigator
            /* Retour = l'onglet quitté (la loupe ouvre Services depuis n'importe lequel), pas toujours Aujourd'hui. */
            backBehavior="history"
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
            <Tab.Screen name="Compte" component={CompteScreen} options={{ title: t('Compte') }} />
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
    pilule: { position: 'absolute', left: 0, top: espace.e3, height: 32, borderRadius: 16, backgroundColor: couleurs.indicateur },
    icone: { height: 32, width: PILULE, alignItems: 'center', justifyContent: 'center' },
    dessus: { position: 'absolute' },
    pastille: { position: 'absolute', top: -2, right: 6 },
})
