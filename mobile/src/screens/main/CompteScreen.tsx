/* Racine de l'onglet Compte : grand titre qui défile (EcranRacine), contenu dans ProfilScreen.
   Ses écrans (Profil, Factures et devis, Documents, Connexion et sécurité, Aide…) se poussent
   sur la pile racine (AppNavigator). */

import React from 'react'
import { useLang } from '../../contexts/LangContext'
import { EcranRacine } from '../../components/g/EcranRacine'
import ProfilScreen from './ProfilScreen'

export default function CompteScreen() {
    const { t } = useLang()
    return <EcranRacine titre={t('Compte')} actions={null}><ProfilScreen /></EcranRacine>
}
