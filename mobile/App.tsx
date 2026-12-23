import React, { useCallback, useEffect, useState } from 'react'
import { NavigationContainer, createNavigationContainerRef, getStateFromPath } from '@react-navigation/native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Linking, Alert } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useFonts } from 'expo-font'
import { FICHIERS_POLICES } from './src/config/polices'
import * as Notifications from 'expo-notifications'

import { reprendreDonneesAsyncStorage, rejouerOnboardingEnDev } from './src/lib/stockage'
import { surveillerFile } from './src/lib/file-envois'
import { ouvrirBase } from './src/lib/db/base'
import { AuthProvider } from './src/contexts/AuthContext'
import { LangProvider } from './src/contexts/LangContext'
import { FeedbackProvider } from './src/components/FeedbackProvider'
import { PaymentSettingsProvider } from './src/contexts/PaymentSettingsContext'
import { CartProvider } from './src/contexts/CartContext'
import AppNavigator from './src/navigation/AppNavigator'
import { Lancement, OuvertFournisseur } from './src/components/g/Lancement'
import PrechauffagePaiement from './src/components/PrechauffagePaiement'
import OfflineBanner from './src/components/OfflineBanner'
import { couleurs } from './src/config/theme'

/* ── Notification handler global (doit être défini avant tout rendu) ── */
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
    }),
})

/* ── Référence de navigation (pour ouvrir un écran depuis une notification) ── */
export const navigationRef = createNavigationContainerRef()

/* ── Configuration Deep Links ── */
const linking = {
    prefixes: ['retourgagnant://', 'https://www.retourgagnantbenin.bj', 'https://retourgagnantbenin.bj'],
    config: {
        screens: {
            Main: 'main',
            ServiceDetails: 'service/:serviceId',
            // Ancien lien « payments » : les règlements vivent dans Factures et devis (carte-g n° 44).
            Invoices: 'payments',
            // Galerie des composants G : développement seulement.
            ...(__DEV__ ? { Galerie: 'galerie' } : {}),
        },
    },
    /* « payments » = l'historique des règlements : segment « Réglées » (paramètre de requête → paramètre de route). */
    getStateFromPath: (chemin: string, options?: Parameters<typeof getStateFromPath>[1]) =>
        getStateFromPath(/^\/?payments\/?$/.test(chemin) ? 'payments?segment=reglees' : chemin, options),
}

export default function App() {
    /* ── Amorcage du stockage ──────────────────────────────────────
       Deux choses avant le premier rendu :
       1. la REPRISE des donnees deja presentes dans AsyncStorage (langue,
          onboarding, cache de traduction). Elle doit finir avant que les
          contextes ne lisent MMKV, sinon un habitue reverrait l'onboarding ;
       2. l'ouverture de la base locale, lancee en meme temps.
       L'attente s'ajoute a celle des polices : elle ne rallonge rien. */
    const [stockagePret, setStockagePret] = useState(false)
    useEffect(() => {
        let vivant = true
        reprendreDonneesAsyncStorage()
            .finally(() => {
                /* APRES la reprise, jamais avant : `reprendreDonneesAsyncStorage`
                   recopie `onboarding_complete_v2` depuis AsyncStorage, et
                   effacer d'abord aurait donc ete annule dans la foulee sur un
                   telephone n'ayant pas encore migre. Ici l'effacement a le
                   dernier mot, et il reste devant le premier rendu puisque
                   `stockagePret` ne bascule qu'ensuite. Sans effet en production. */
                rejouerOnboardingEnDev('2026-08-21')
                if (vivant) setStockagePret(true)
            })
        // La base s'ouvre en arriere-plan : les depots l'attendront d'eux-memes.
        ouvrirBase().catch(e => { if (__DEV__) console.warn('[db] ouverture impossible :', e) })

        /* Envois restes en souffrance apres un paiement : on les rejoue des
           maintenant, puis a chaque retour du reseau et du premier plan.
           Sans cela, une coupure d'une seconde au mauvais moment faisait
           disparaitre un dossier deja paye. */
        const arreterFile = surveillerFile()

        return () => { vivant = false; arreterFile() }
    }, [])

    // Direction G : Geist (400, 500, 600) porte toute l'interface, Geist Mono les références.
    const [fontsLoaded] = useFonts(FICHIERS_POLICES)

    /* ── Écouter les deep links entrants (retour paiement Kkiapay) ── */
    useEffect(() => {
        const handleDeepLink = (event: { url: string }) => {
            const url = event.url
            if (url.includes('payment-success')) {
                const txMatch = url.match(/transactionId=([^&]+)/)
                const txId = txMatch ? txMatch[1] : 'N/A'
                Alert.alert(
                    'Paiement confirmé',
                    `Votre paiement a bien été reçu.\nRéférence : ${txId}\n\nVotre dossier est en cours de création.`,
                    [{ text: 'OK', style: 'default' }]
                )
            } else if (url.includes('payment-failed')) {
                Alert.alert(
                    'Paiement non abouti',
                    'Le paiement n\'a pas pu être finalisé. Veuillez réessayer.',
                    [{ text: 'OK', style: 'cancel' }]
                )
            } else if (url.includes('payment-canceled')) {
                Alert.alert(
                    'Paiement annulé',
                    'Vous avez annulé le paiement. Vous pouvez réessayer à tout moment.',
                    [{ text: 'OK', style: 'default' }]
                )
            }
        }

        // Écoute les liens reçus quand l'app est déjà ouverte
        const sub = Linking.addEventListener('url', handleDeepLink)

        // Vérifie si l'app a été ouverte par un deep link
        Linking.getInitialURL().then((url) => {
            if (url) handleDeepLink({ url })
        })

        return () => sub.remove()
    }, [])

    /* ── Tap sur une notification push → ouvre l'écran Notifications ── */
    useEffect(() => {
        const sub = Notifications.addNotificationResponseReceivedListener(() => {
            if (navigationRef.isReady()) {
                // @ts-expect-error navigation dynamique
                navigationRef.navigate('Notifications')
            }
        })
        return () => sub.remove()
    }, [])

    /* Ouverture (Lancement) : posée par-dessus dès la première image. L'app se monte derrière, polices
       et stockage lus ; `ouvert` bascule quand le logo la découvre. */
    const [monte, setMonte] = useState(false)
    const [ouvert, setOuvert] = useState(false)
    const [enLancement, setEnLancement] = useState(true)
    const surPret = useCallback(() => setMonte(true), [])
    const surOuverture = useCallback(() => setOuvert(true), [])
    const surFin = useCallback(() => setEnLancement(false), [])

    return (
        <OuvertFournisseur value={ouvert}>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: couleurs.fond }}>
        {fontsLoaded && stockagePret ? <SafeAreaProvider>
                <PaymentSettingsProvider>
                    <LangProvider>
                        <AuthProvider>
                            <CartProvider>
                                <FeedbackProvider>
                                    <NavigationContainer ref={navigationRef} linking={linking}>
                                        <StatusBar style="dark" />
                                        <AppNavigator onPret={surPret} />
                                        <OfflineBanner />
                                        {/* Telecharge en silence les ressources du widget de
                                            paiement (1,33 Mo non compresses chez Kkiapay) pendant
                                            que le client consulte ses dossiers. Voir les quatre
                                            garde-fous dans le composant. */}
                                        <PrechauffagePaiement />
                                    </NavigationContainer>
                                </FeedbackProvider>
                            </CartProvider>
                        </AuthProvider>
                    </LangProvider>
                </PaymentSettingsProvider>
        </SafeAreaProvider> : null}
        {enLancement ? <Lancement pret={monte} onOuvrir={surOuverture} onFini={surFin} /> : null}
        </GestureHandlerRootView>
        </OuvertFournisseur>
    )
}
