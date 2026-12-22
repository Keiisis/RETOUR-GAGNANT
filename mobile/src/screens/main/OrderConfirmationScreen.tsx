/* Commande confirmée (carte-g n° 40, ge-commande-confirmee.html) : FUSION, l'état final du
   paiement du panier. Modèle unique de résultat (components/g/Resultat) : rond, titre, phrase,
   récapitulatif Objet / Montant / Référence, puis « Suivre ma commande » et la sortie « OK »,
   toujours en dernier (revient à la boutique). Aucun bouton en tête, aucune capitale. */
import React from 'react'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import { EcranResultat, type LigneResume } from '../../components/g/Resultat'
import { useLang } from '../../contexts/LangContext'
import { formaterFcfa } from '../../lib/montant'
import { referenceAffichee } from '../../lib/reference'
import type { RootStackParamList } from '../../navigation/AppNavigator'

type Nav = NativeStackNavigationProp<RootStackParamList, 'OrderConfirmation'>
type Route = RouteProp<RootStackParamList, 'OrderConfirmation'>

export default function OrderConfirmationScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const { orderId, transactionId, montant, pieces } = route.params
    const { t } = useLang()
    const montantTexte = formaterFcfa(montant)
    const resume: LigneResume[] = [
        { libelle: t('Objet'), valeur: pieces ? `${t('Commande boutique')}, ${pieces} ${pieces > 1 ? t('pièces') : t('pièce')}` : t('Commande boutique') },
        ...(montantTexte ? [{ libelle: t('Montant'), valeur: montantTexte }] : []),
        { libelle: t('Référence'), valeur: referenceAffichee(transactionId), mono: true },
    ]
    return (
        <EcranResultat
            etat="succes"
            titre={t('Commande confirmée')}
            phrase={t('Votre paiement a été reçu. Votre commande est désormais en préparation par notre équipe.')}
            resume={resume}
            action={{ libelle: t('Suivre ma commande'), onPress: () => navigation.replace('OrderDetail', { orderId }) }}
            onFermer={() => navigation.navigate('Boutique')}
            note={t('Vous recevrez votre facture par e-mail sous peu.')}
        />
    )
}
