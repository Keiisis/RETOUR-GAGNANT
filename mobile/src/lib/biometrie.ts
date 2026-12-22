/* Verrou biométrique (Connexion et sécurité → « Déverrouiller avec l'empreinte ou le visage ») :
   expo-local-authentication. Éteint d'office. L'activer exige une reconnaissance réussie (on ne
   promet rien que le téléphone ne sait pas faire). Actif : l'app se verrouille au lancement et au
   retour après plus d'une minute en arrière-plan ; le code du téléphone reste accepté en repli.
   Préférence dans MMKV (pas un secret : un simple drapeau). */
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { ecrire, lire } from './stockage'

const CLE = 'verrou_biometrie'
const DELAI_MS = 60_000

export const verrouActif = () => lire(CLE) === 'true'
export const ecrireVerrou = (actif: boolean) => ecrire(CLE, actif ? 'true' : 'false')

/** Le téléphone sait-il reconnaître son propriétaire (capteur présent ET empreinte ou visage enregistré) ? */
export async function biometrieDisponible(): Promise<boolean> {
    try {
        return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync())
    } catch {
        return false
    }
}

export async function reconnaitre(raison: string, annuler: string): Promise<boolean> {
    try {
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: raison, cancelLabel: annuler })
        return r.success
    } catch {
        return false
    }
}

/** Faux tant que l'app doit rester voilée par l'écran de verrouillage. */
export function useDeverrouillage(actif: boolean) {
    const [ouvert, setOuvert] = useState(() => !(actif && verrouActif()))
    const quitte = useRef<number | null>(null)
    useEffect(() => {
        if (!actif) { setOuvert(true); return }
        const abo = AppState.addEventListener('change', (etat) => {
            if (etat === 'background') quitte.current = Date.now()
            if (etat === 'active' && quitte.current !== null) {
                if (verrouActif() && Date.now() - quitte.current > DELAI_MS) setOuvert(false)
                quitte.current = null
            }
        })
        return () => abo.remove()
    }, [actif])
    return { ouvert, ouvrir: () => setOuvert(true) }
}
