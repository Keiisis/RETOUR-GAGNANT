import React, { useEffect, useState, useMemo } from 'react'
import { Platform } from 'react-native'
import {
    createNativeStackNavigator,
    NativeStackNavigationOptions,
} from '@react-navigation/native-stack'
import { lire, ecrire } from '../lib/stockage'
import { useAuth } from '../contexts/AuthContext'
import { useDeverrouillage } from '../lib/biometrie'
import { EcranVerrou } from '../components/g/Verrou'

import LoginScreen from '../screens/auth/LoginScreen'
import RegisterScreen from '../screens/auth/RegisterScreen'
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen'
import ConfirmEmailScreen from '../screens/auth/ConfirmEmailScreen'
import AblawaScreen from '../screens/main/AblawaScreen'
import TwoFactorScreen from '../screens/auth/TwoFactorScreen'
import MainTabNavigator from './MainTabNavigator'
import SplashScreen from '../screens/SplashScreen'
import OnboardingScreen from '../screens/OnboardingScreen'
import ServiceDetailsScreen from '../screens/main/ServiceDetailsScreen'
import EventDetailScreen from '../screens/main/EventDetailScreen'
import EditProfilScreen from '../screens/main/EditProfilScreen'
import SecurityScreen from '../screens/main/SecurityScreen'
import NotificationsScreen from '../screens/main/NotificationsScreen'
import AppointmentsScreen from '../screens/main/AppointmentsScreen'
import FAQScreen from '../screens/main/FAQScreen'
import AboutScreen from '../screens/main/AboutScreen'
import BoutiqueScreen from '../screens/main/BoutiqueScreen'
import ProductDetailScreen from '../screens/main/ProductDetailScreen'
import CheckoutScreen from '../screens/main/CheckoutScreen'
import OrdersScreen from '../screens/main/OrdersScreen'
import OrderDetailScreen from '../screens/main/OrderDetailScreen'
import OrderConfirmationScreen from '../screens/main/OrderConfirmationScreen'
import SignatureScreen from '../screens/main/SignatureScreen'
import DocumentsScreen from '../screens/main/DocumentsScreen'
import CallScreen from '../screens/main/CallScreen'
import InvoicesScreen from '../screens/main/InvoicesScreen'
import NationaliteFormScreen from '../screens/main/NationaliteFormScreen'
import AncestralProposalScreen from '../screens/main/AncestralProposalScreen'
import LegalScreen from '../screens/main/LegalScreen'
import FaScreen from '../screens/main/FaScreen'
import PermisScreen from '../screens/main/PermisScreen'
import LogementScreen from '../screens/main/LogementScreen'
import BusinessScreen from '../screens/main/BusinessScreen'
import InvestissementScreen from '../screens/main/InvestissementScreen'
import CultureScreen from '../screens/main/CultureScreen'
import PasseportScreen from '../screens/main/PasseportScreen'
import ConstructionScreen from '../screens/main/ConstructionScreen'
import LanguesScreen from '../screens/main/LanguesScreen'
import RechercheAncestraleScreen from '../screens/main/RechercheAncestraleScreen'
import TicketsScreen from '../screens/main/TicketsScreen'
import SejourRequestScreen from '../screens/main/SejourRequestScreen'
import MesPropositionsScreen from '../screens/main/MesPropositionsScreen'
import RecapMyafroScreen from '../screens/main/RecapMyafroScreen'
import RecapMyafroDemandeScreen from '../screens/main/RecapMyafroDemandeScreen'
import ResultatPaiementScreen from '../screens/main/ResultatPaiementScreen'
import type { ParamsResultatPaiement } from '../screens/main/ResultatPaiementScreen'
import PropositionDetailScreen from '../screens/main/PropositionDetailScreen'
import SignatureDevisScreen from '../screens/main/SignatureDevisScreen'
import DevisPaiementScreen from '../screens/main/DevisPaiementScreen'
import AutresScreen from '../screens/main/AutresScreen'
import NationaliteVipScreen from '../screens/main/NationaliteVipScreen'
import GenealogieScreen from '../screens/main/GenealogieScreen'
import SejoursScreen from '../screens/main/SejoursScreen'
import CompteScreen from '../screens/main/CompteScreen'
import DossierScreen from '../screens/main/DossierScreen'
import type { NavigatorScreenParams } from '@react-navigation/native'
import type { MainTabParamList } from './MainTabNavigator'

/* ── Types de navigation ── */
export interface BoutiqueProduct {
    id: string
    title: string
    description: string
    long_description: string
    price: number
    sale_price: number | null
    currency: string
    images: string[]
    category: string
    stock: number
    is_active: boolean
    is_featured: boolean
}

export interface CartItemNav {
    product: BoutiqueProduct
    quantity: number
}

export type RootStackParamList = {
    Onboarding: undefined
    Login: undefined
    Register: undefined
    ConfirmEmail: { email: string }
    ForgotPassword: undefined
    TwoFactor: undefined
    Main: NavigatorScreenParams<MainTabParamList> | undefined
    /** Compte : plein écran ouvert par l'avatar (ancien onglet Profil). */
    Profil: undefined
    /** Suivi d'une démarche, poussé depuis la liste Démarches. */
    DossierDetail: { dossierId?: string; ajouter?: boolean } | undefined
    /** Galerie des composants G, développement seulement. */
    Galerie: undefined
    ServiceDetails: {
        serviceId: string
        title: string
        desc: string
        color: string
        icon: string
    }
    EventDetail: { event: Record<string, unknown> }
    EditProfil: undefined
    Security: undefined
    Notifications: undefined
    Appointments: { openRequest?: boolean; serviceLabel?: string } | undefined
    Call: { sujet?: string } | undefined
    FAQ: undefined
    About: undefined
    Boutique: undefined
    ProductDetail: { product: BoutiqueProduct }
    Checkout: {
        cart: CartItemNav[]
        total: number
    }
    Orders: undefined
    OrderDetail: {
        orderId: string
        trackingCode?: string
    }
    /** Résultat de la commande boutique (fusion : état final du paiement du panier). */
    OrderConfirmation: {
        orderId: string
        transactionId: string
        /** Total payé (devis serveur) et nombre de pièces, pour le récapitulatif. */
        montant?: number
        pieces?: number
    }
    Signature: undefined
    Documents: undefined
    Ablawa: undefined
    // `ouvrir` : fiche à rouvrir au retour (devis signé → règlement).
    // `segment` : « Réglées » ouvert d'office (notification de règlement ; ancienne route Payments, carte-g n° 44).
    Invoices: { ouvrir?: string; segment?: 'traiter' | 'reglees' } | undefined
    NationaliteForm: undefined
    AncestralProposal: { ref?: string; missing?: string[] } | undefined
    Legal: { doc?: 'cgu' | 'privacy' } | undefined
    Fa: undefined
    Permis: undefined
    Logement: undefined
    Business: undefined
    Investissement: undefined
    Culture: undefined
    Passeport: undefined
    Construction: undefined
    Langues: undefined
    RechercheAncestrale: undefined
    Tickets: { ouvrir?: string; segment?: 'billets' | 'sejours' } | undefined
    SejourRequest: undefined
    MesPropositions: undefined
    RecapMyafro: undefined
    RecapMyafroDemande: undefined
    // Résultat de paiement, commun à tous les services (succès/échec/annulé).
    ResultatPaiement: ParamsResultatPaiement
    PropositionDetail: { proposalId: string }
    // Proposition de séjour, ou devis du site (documents_financiers) ouvert depuis « Mes documents ».
    SignatureDevis: { proposalId: string; secretKey?: string; selection?: string[] } | { documentId: string }
    DevisPaiement: { secretKey?: string; proposalId?: string; selection?: string[] }
    Autres: undefined
    NationaliteVip: undefined
    Genealogie: undefined
    // Séjours & navettes (≠ SejourRequest, « Préparer mon séjour »).
    Sejours: { occasion?: string } | undefined
}

const Stack = createNativeStackNavigator<RootStackParamList>()

const isIOS = Platform.OS === 'ios'

/* ──────────────────────────────────────────────────────────────
   PRESETS : 100 % natifs, calibrés sur iOS UIKit / SwiftUI.
   Aucune transition de type "web" : tout glisse, respire,
   et respecte le rythme tactile du système.
   ────────────────────────────────────────────────────────────── */

// Push iOS premium : slide horizontal + parallax de la vue précédente
// + swipe-back depuis n'importe où sur l'écran.
const pushIOS: NativeStackNavigationOptions = {
    /* Transition SYSTÈME sur les deux plateformes (Android : celle du système, pas un glissement façon iOS). */
    animation: 'default',
    animationDuration: 380,
    gestureEnabled: true,
    fullScreenGestureEnabled: true,
    animationTypeForReplace: 'push',
    contentStyle: { backgroundColor: '#FFFFFF' },
    freezeOnBlur: true,
}

// Modale plein écran (flux long, focus total).
const modalIOS: NativeStackNavigationOptions = {
    presentation: 'modal',
    animation: 'slide_from_bottom',
    animationDuration: 420,
    gestureEnabled: true,
    gestureDirection: 'vertical',
    contentStyle: { backgroundColor: '#FFFFFF' },
    statusBarStyle: 'light',
    statusBarAnimation: 'fade',
}

// Form sheet façon iOS 17 : la vue parent reste visible derrière,
// coins arrondis, grabber, détents adaptatifs.
const formSheetIOS: NativeStackNavigationOptions = {
    presentation: isIOS ? 'formSheet' : 'modal',
    animation: 'slide_from_bottom',
    animationDuration: 420,
    gestureEnabled: true,
    gestureDirection: 'vertical',
    sheetGrabberVisible: true,
    sheetCornerRadius: 28,
    sheetAllowedDetents: 'fitToContents',
    sheetExpandsWhenScrolledToEdge: false,
    contentStyle: { backgroundColor: '#FFFFFF' },
}

// Présentation des routes « pile » et « plein écran » de la carte G. Pile = écran POUSSÉ sur les deux
// plateformes (transition système d'Android, plus de fiche qui « monte du bas » comme un dialogue, 21/12) ;
// plein écran = modal plein écran sur iOS, modal sur Android.
const pileRoute: NativeStackNavigationOptions = pushIOS
const pleinEcranRoute: NativeStackNavigationOptions = isIOS
    ? { presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: '#FFFFFF' } }
    : formSheetIOS

// Transparent modal : la page précédente reste pleinement visible derrière
// (parfait pour ProductDetail avec image héro qui "monte" du fond).
const transparentPushIOS: NativeStackNavigationOptions = {
    animation: 'default',
    animationDuration: 400,
    gestureEnabled: true,
    fullScreenGestureEnabled: true,
    contentStyle: { backgroundColor: '#FFFFFF' },
}

// Fade impactant pour les écrans "résultat".
const fadeReveal: NativeStackNavigationOptions = {
    animation: 'fade',
    animationDuration: 320,
    gestureEnabled: false,
    contentStyle: { backgroundColor: '#FFFFFF' },
}

// Switch root sans animation visible (Login ⇄ Main après auth).
const rootSwitch: NativeStackNavigationOptions = {
    animation: 'fade',
    animationDuration: 260,
    gestureEnabled: false,
    contentStyle: { backgroundColor: '#FFFFFF' },
}

export default function AppNavigator() {
    const { session, loading, twoFactorRequired, twoFactorUnreachable, signOut } = useAuth()
    /* Verrou biométrique (Connexion et sécurité) : voile l'app connectée tant que le téléphone n'a pas reconnu son propriétaire. */
    const verrou = useDeverrouillage(!!session)
    /* Lecture immediate : ces deux drapeaux decidaient quel ecran montrer, et
       leur lecture asynchrone imposait un passage par l'ecran d'attente A CHAQUE
       lancement, meme pour un habitue. MMKV les rend sur-le-champ. */
    const [onboardingDone, setOnboardingDone] = useState(() => lire('onboarding_complete_v2') === 'true')
    const [langChosen, setLangChosen] = useState(() => lire('lang_chosen') === 'true')

    const globalScreenOptions = useMemo<NativeStackNavigationOptions>(
        () => ({
            headerShown: false,
            animation: 'fade',
            animationDuration: 320,
            contentStyle: { backgroundColor: '#FFFFFF' },
            statusBarAnimation: 'fade',
            statusBarStyle: 'dark',
            statusBarTranslucent: true,
            navigationBarColor: '#FFFFFF',
            navigationBarHidden: false,
            // Évite que les écrans non visibles consomment du CPU
            // (animations, vidéos, listes virtualisées) : gain de fluidité réel.
            freezeOnBlur: true,
        }),
        []
    )

    if (loading) {
        return <SplashScreen isLoading />
    }

    if (session && !verrou.ouvert) {
        return <EcranVerrou onOuvert={verrou.ouvrir} onDeconnexion={() => { verrou.ouvrir(); void signOut() }} />
    }

    if (!langChosen) {
        return (
            <SplashScreen
                onContinue={() => {
                    ecrire('lang_chosen', 'true')
                    setLangChosen(true)
                }}
            />
        )
    }

    return (
        <Stack.Navigator screenOptions={globalScreenOptions}>
            {!onboardingDone ? (
                <Stack.Screen
                    name="Onboarding"
                    options={{ gestureEnabled: false, animation: 'fade' }}
                    children={() => (
                        <OnboardingScreen
                            onComplete={(suite) => {
                                /* « Créer un compte » : la connexion s'ouvre directement sur l'inscription (lu une fois par LoginScreen). */
                                if (suite) ecrire('acces_suite', suite)
                                ecrire('onboarding_complete_v2', 'true')
                                setOnboardingDone(true)
                            }}
                        />
                    )}
                />
            ) : !session ? (
                <Stack.Group screenOptions={rootSwitch}>
                    <Stack.Screen name="Login" component={LoginScreen} />
                    <Stack.Screen
                        name="Register"
                        component={RegisterScreen}
                        options={pushIOS}
                    />
                    <Stack.Screen
                        name="ConfirmEmail"
                        component={ConfirmEmailScreen}
                        options={pushIOS}
                    />
                    <Stack.Screen
                        name="ForgotPassword"
                        component={ForgotPasswordScreen}
                        options={pushIOS}
                    />
                </Stack.Group>
            ) : twoFactorRequired || twoFactorUnreachable ? (
                // Connecté mais 2FA non validée (ou invérifiable hors réseau) → défi obligatoire
                <Stack.Screen name="TwoFactor" component={TwoFactorScreen} options={{ gestureEnabled: false, animation: 'fade' }} />
            ) : (
                <>
                    {/* Racine authentifiée : tabs */}
                    <Stack.Screen
                        name="Main"
                        component={MainTabNavigator}
                        options={rootSwitch}
                    />

                    {/* Compte : plein écran à pile propre, ouvert par l'avatar.
                        Ses écrans (EditProfil, Invoices, Security…) se poussent au-dessus. */}
                    <Stack.Screen
                        name="Profil"
                        component={CompteScreen}
                        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: true }}
                    />

                    {/* Push iOS standard */}
                    <Stack.Group screenOptions={pushIOS}>
                        <Stack.Screen name="DossierDetail" component={DossierScreen} />
                        <Stack.Screen name="ServiceDetails" component={ServiceDetailsScreen} />
                        <Stack.Screen name="EventDetail" component={EventDetailScreen} />
                        <Stack.Screen name="Security" component={SecurityScreen} />
                        <Stack.Screen name="Notifications" component={NotificationsScreen} />
                        <Stack.Screen name="Appointments" component={AppointmentsScreen} />
                        <Stack.Screen name="FAQ" component={FAQScreen} />
                        <Stack.Screen name="About" component={AboutScreen} />
                        <Stack.Screen name="Boutique" component={BoutiqueScreen} />
                        {/* Commande : feuille au cran grand posée sur la Boutique (carte-g n° 39, ge-commande.html). */}
                        <Stack.Screen name="Checkout" component={CheckoutScreen} options={{ presentation: 'formSheet', sheetAllowedDetents: [0.95], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
                        <Stack.Screen name="Orders" component={OrdersScreen} />
                        <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
                        <Stack.Screen name="Invoices" component={InvoicesScreen} />
                        <Stack.Screen name="Legal" component={LegalScreen} />
                    </Stack.Group>

                    {/* Push immersif : image héro qui monte du fond */}
                    <Stack.Screen
                        name="ProductDetail"
                        component={ProductDetailScreen}
                        options={transparentPushIOS}
                    />

                    {/* iOS, d'après la carte G (carte-g.md) : formulaires en étapes (G5), appel (G8),
                        paiement et résultat en PLEIN ÉCRAN ; les feuilles du canon vivent DANS ces écrans
                        (composant Feuille), jamais une feuille de route qui en contiendrait une autre.
                        Android : présentation inchangée. */}
                    <Stack.Group screenOptions={pleinEcranRoute}>
                        <Stack.Screen name="Call" component={CallScreen} />
                        <Stack.Screen name="SejourRequest" component={SejourRequestScreen} />
                        <Stack.Screen name="RecapMyafroDemande" component={RecapMyafroDemandeScreen} />
                        <Stack.Screen
                            name="ResultatPaiement"
                            component={ResultatPaiementScreen}
                            options={{ gestureEnabled: false }}
                        />
                        <Stack.Screen name="SignatureDevis" component={SignatureDevisScreen} />
                        <Stack.Screen name="DevisPaiement" component={DevisPaiementScreen} />
                    </Stack.Group>

                    {/* Fiches et listes : pile (poussées) sur les deux plateformes, comme la carte G. */}
                    <Stack.Group screenOptions={pileRoute}>
                        <Stack.Screen name="EditProfil" component={EditProfilScreen} />
                        <Stack.Screen name="Signature" component={SignatureScreen} />
                        <Stack.Screen name="Documents" component={DocumentsScreen} />
                        <Stack.Screen name="Ablawa" component={AblawaScreen} />
                        <Stack.Screen name="Fa" component={FaScreen} />
                        <Stack.Screen name="Permis" component={PermisScreen} />
                        <Stack.Screen name="Logement" component={LogementScreen} />
                        <Stack.Screen name="Business" component={BusinessScreen} />
                        <Stack.Screen name="Investissement" component={InvestissementScreen} />
                        <Stack.Screen name="Culture" component={CultureScreen} />
                        <Stack.Screen name="Passeport" component={PasseportScreen} />
                        <Stack.Screen name="Construction" component={ConstructionScreen} />
                        <Stack.Screen name="Langues" component={LanguesScreen} />
                        <Stack.Screen name="RechercheAncestrale" component={RechercheAncestraleScreen} />
                        <Stack.Screen name="Tickets" component={TicketsScreen} />
                        <Stack.Screen name="MesPropositions" component={MesPropositionsScreen} />
                        <Stack.Screen name="RecapMyafro" component={RecapMyafroScreen} />
                        <Stack.Screen name="PropositionDetail" component={PropositionDetailScreen} />
                        <Stack.Screen name="Autres" component={AutresScreen} />
                        <Stack.Screen name="NationaliteVip" component={NationaliteVipScreen} />
                        <Stack.Screen name="Genealogie" component={GenealogieScreen} />
                        <Stack.Screen name="Sejours" component={SejoursScreen} />
                    </Stack.Group>

                    {/* Formulaire G5 : plein écran sur les deux plateformes, sans geste de fermeture
                        (le retour revient à la partie précédente, usePreventRemove). */}
                    <Stack.Screen
                        name="NationaliteForm"
                        component={NationaliteFormScreen}
                        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false }}
                    />
                    <Stack.Screen
                        name="AncestralProposal"
                        component={AncestralProposalScreen}
                        options={{ gestureEnabled: false }}
                    />

                    {/* Confirmation : fade dramatique, pas de retour gestuel */}
                    <Stack.Screen
                        name="OrderConfirmation"
                        component={OrderConfirmationScreen}
                        options={fadeReveal}
                    />

                    {/* Galerie des composants G : route cachée, développement seulement
                        (appui long sur la loupe d'une racine, ou retourgagnant://galerie). */}
                    {/* require() sous __DEV__ : l'écran (et ses données de démonstration) reste hors du paquet de production. */}
                    {__DEV__ ? <Stack.Screen name="Galerie" getComponent={() => (require('../screens/dev/GalerieScreen') as typeof import('../screens/dev/GalerieScreen')).default} options={pushIOS} /> : null}
                </>
            )}
        </Stack.Navigator>
    )
}
