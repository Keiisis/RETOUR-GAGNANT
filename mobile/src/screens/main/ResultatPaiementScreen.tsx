/* Résultat d'un paiement, au retour de la page sécurisée hors de la feuille : même contenu que la
   feuille de résultat du canon (notes-g § 12.1), en plein écran. Quatre états d'entrée : succès,
   en vérification, échec, interrompu (fenêtre fermée : un paiement validé sur le téléphone peut encore arriver). Le numéro de facture est lu au serveur par
   la transaction ; le reçu reste dans Factures et devis, Réglées. */
import React, { useEffect, useState } from 'react'
import { EcranResultat, type LigneResume } from '../../components/g/Resultat'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { fetchWithTimeout } from '../../lib/fetch'
import { formaterFcfa } from '../../lib/montant'
import { allerOnglet } from '../../navigation/aller'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* `attente` : la passerelle a encaissé mais le SERVEUR n'a pas encore confirmé l'enregistrement
   (réseau coupé → file de reprise). Afficher « confirmé » dans ce cas serait un faux succès. */
export type EtatPaiement = 'succes' | 'echec' | 'annule' | 'attente'

export interface ParamsResultatPaiement {
    etat: EtatPaiement
    /** Titre propre au cas (« Paiement non confirmé »…) ; sinon celui de l’état. */
    titre?: string
    /** Paiement lancé qui peut encore arriver : pas de « Réessayer le paiement ». */
    sansReessai?: boolean
    /** Ce qui a été payé, en clair : « Consultation Fa », « Pass Événement »… */
    objet: string
    /** Phrase d'accompagnement, propre au service. */
    message?: string
    montant?: number
    devise?: string
    /** Référence de transaction : la seule preuve que garde le client. */
    reference?: string
    /** Transaction de la passerelle, quand elle diffère de la référence AFFICHÉE. */
    tx?: string
    moyen?: string
    /** Destination du bouton principal. Par défaut, retour à l'accueil. */
    actionLabel?: string
    actionRoute?: string
    actionParams?: { screen?: string } & Record<string, unknown>
}

const montantLisible = (v?: number, devise?: string): string | null => {
    if (typeof v !== 'number' || v <= 0) return null
    const d = (devise || 'XOF').toUpperCase()
    if (d === 'XOF') return formaterFcfa(Math.round(v))
    const n = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)
    return d === 'USD' ? `$${n}` : `${n} ${d === 'EUR' ? '€' : d}`
}

interface Props {
    navigation: { navigate: (r: string, p?: object) => void; goBack: () => void; canGoBack: () => boolean; dispatch: (a: Readonly<{ type: string; payload?: object; source?: string; target?: string }>) => void }
    route?: { params?: ParamsResultatPaiement }
}

export default function ResultatPaiementScreen({ navigation, route }: Props) {
    const { t } = useLang()
    const p: ParamsResultatPaiement = route?.params || { etat: 'annule', objet: '' }
    const succes = p.etat === 'succes'
    const tx = p.tx || p.reference
    const [numeroFacture, setNumeroFacture] = useState<string | null>(null)

    /* La facture est établie par le serveur à l'encaissement : on n'en lit que le NUMÉRO, par la transaction. */
    useEffect(() => {
        if (!succes || !tx) return
        let vivant = true
        const minuteries: ReturnType<typeof setTimeout>[] = []
        const essayer = async (rang: number) => {
            if (!vivant) return
            let trouve = false
            try {
                const r = await fetchWithTimeout(`${API_BASE}/api/mobile/facture?tx=${encodeURIComponent(tx)}`, { timeoutMs: 9000, headers: { ...(await authHeaders()) } })
                const d = await r.json().catch(() => ({}))
                if (r.ok && d?.facture?.id) { trouve = true; if (vivant) setNumeroFacture(d.facture.numero || null) }
            } catch { /* réseau : on retentera */ }
            if (!vivant || trouve || rang >= 2) return
            minuteries.push(setTimeout(() => void essayer(rang + 1), rang === 0 ? 2200 : 5000))
        }
        void essayer(0)
        return () => { vivant = false; minuteries.forEach(clearTimeout) }
    }, [succes, tx])

    /** Retour à l'écran d'où le paiement est parti. */
    const revenir = () => { if (navigation.canGoBack()) navigation.goBack(); else allerOnglet(navigation, 'Home') }
    const sortir = () => {
        if (p.actionRoute === 'Main') allerOnglet(navigation, (p.actionParams?.screen as 'Home' | undefined) ?? 'Home')
        else if (p.actionRoute) navigation.navigate(p.actionRoute, p.actionParams)
        else revenir()
    }

    const montant = montantLisible(p.montant, p.devise)
    const resume: LigneResume[] = [
        ...(p.objet ? [{ libelle: t('Objet'), valeur: p.objet }] : []),
        ...(montant ? [{ libelle: t('Montant'), valeur: montant }] : []),
        ...(p.moyen ? [{ libelle: t('Moyen'), valeur: t(p.moyen) }] : []),
        ...(numeroFacture ? [{ libelle: t('Facture'), valeur: numeroFacture, mono: true }] : []),
        /* Référence = celle du PAIEMENT (transaction) ; un numéro de document distinct a sa propre ligne. */
        ...(p.tx && p.reference && p.reference !== p.tx ? [{ libelle: t('Document'), valeur: p.reference, mono: true }] : []),
        ...(tx ? [{ libelle: t('Référence'), valeur: tx, mono: true }] : []),
    ]

    if (p.etat === 'annule') {
        return (
            <EcranResultat
                etat="annule"
                titre={t('Paiement interrompu')}
                phrase={p.message}
                resume={resume}
                onReessayer={p.sansReessai ? undefined : revenir}
                onFermer={p.sansReessai ? revenir : () => allerOnglet(navigation, 'Home')}
            />
        )
    }
    if (p.etat === 'echec') {
        return (
            <EcranResultat
                etat="echec"
                titre={p.titre || t('Le paiement n’a pas abouti')}
                phrase={p.message || t('L’opérateur n’a pas validé ce paiement. Vous pouvez réessayer. Si votre compte a été débité, contactez l’agence avec la référence.')}
                resume={resume}
                onReessayer={revenir}
                recours={{ libelle: t('Appeler l’agence'), onPress: () => navigation.navigate('Call', { sujet: [p.objet, tx].filter(Boolean).join(', ') || undefined }) }}
                onFermer={() => allerOnglet(navigation, 'Home')}
            />
        )
    }
    if (p.etat === 'attente') {
        return (
            <EcranResultat
                etat="attente"
                titre={p.titre || t('Paiement en cours de vérification')}
                phrase={p.message || t('Votre paiement a été accepté, mais il n’est pas encore enregistré chez nous. L’envoi repartira dès le retour du réseau. Conservez la référence.')}
                resume={resume}
                onFermer={sortir}
            />
        )
    }
    return (
        <EcranResultat
            etat="succes"
            titre={t('Paiement reçu')}
            phrase={p.message}
            resume={resume}
            action={{ libelle: t('Voir mon reçu'), onPress: () => navigation.navigate('Invoices', { segment: 'reglees' }) }}
            onFermer={sortir}
        />
    )
}
