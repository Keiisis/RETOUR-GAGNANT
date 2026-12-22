/* ═══════════════════════════════════════════════════════════
   Feuille de paiement — commune à TOUS les services de l'application.

   Le client arrive ici depuis dix parcours différents (Fa, permis, logement,
   événements, boutique, récap…). Il doit y trouver la même chose, présentée
   de la même façon : ce qu'il paie, combien, par quel moyen, et un bouton qui
   dit le montant. C'est le portage de la maquette Sleek « Moyens de paiement »
   déjà validée pour le règlement du séjour.

   Attention : ne PAS revenir à `KkiapayProvider` / `useKkiapay()`. Le provider du SDK
   rend `{!widgetOpened && children}` : ouvrir le widget démonte toute
   l'application, et la fermer la remonte à neuf — navigation réinitialisée,
   saisies perdues, écran de résultat impossible. Le widget passe donc par
   `KkiapayWidget`, notre hôte, qui vit dans une fenêtre séparée.

   Charte v2 : blanc porteur, tricolore en accent, aucun fond sombre.
═══════════════════════════════════════════════════════════ */
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { toast } from '../lib/feedback'
import { FeuillePaiement, type FeuillePaiementProps, type LigneMontant } from './g/FeuillePaiement'
import { useNavigation } from '@react-navigation/native'
import KkiapayWidget, { type ConfigKkiapay } from './KkiapayWidget'
import { useAuth } from '../contexts/AuthContext'
import { useLang } from '../contexts/LangContext'
import { usePaymentSettings } from '../contexts/PaymentSettingsContext'
import { localeActuelle } from '../lib/dates'
import { noterPaiementSuivi, PHRASE_INTERROMPU_SUITE, type PaiementSuivi } from '../lib/paiement-suivi'

interface KkiapayModalProps {
    visible: boolean
    amount: string
    serviceName: string
    onClose: () => void
    /* Appelé quand le widget se ferme sans issue. `paiementInitie` : le client avait lancé un
       paiement (demande Mobile Money envoyée…) ; il peut encore aboutir, la commande NE DOIT PAS
       être annulée. Faux : rien n'a été lancé, l'appelant peut annuler sa commande en attente. */
    onCancel?: (paiementInitie: boolean) => void
    /** `transactionId` vide : le widget n'a rendu aucune référence (paiement à confirmer par le serveur). */
    /** Le widget a rendu une transaction, réussie ou refusée : l'écran la fait trancher par le serveur
        (`conclure`, lib/paiement-suivi). Vide : succès annoncé sans transaction. */
    onTransaction: (transactionId: string) => void
    /* Données JSON attachées à la transaction (`data` du widget). Le webhook
       Kkiapay du site les relit : `{ order_id, doc_id }` lui permettent de solder la commande
       même si l'application se ferme avant la confirmation. `orderId` y est ajouté ici. */
    data?: string
    /** Commande serveur déjà créée (Fa, Permis, séjour, billet) : passée au widget dans `data.order_id`. */
    orderId?: string | null
    /** Cible du verrou « paiement en vérification » (lib/paiement-suivi) : posé dès que le client lance le
        paiement (une app tuée ensuite le retrouve), complété par la transaction quand le widget la rend. */
    cible?: string
    /** Sans commande (billet, devis) : identifiant relu par le verrou (inscription, document). Jamais mis dans `data`. */
    referenceSuivi?: string | null
    /** Boutique : pièces de la commande, gardées avec le verrou. */
    pieces?: PaiementSuivi['pieces']
    /** Complément de la feuille canon : référence (DEV-…, RG-CMD-…), détail, conversion, étape. */
    reference?: string
    lignes?: LigneMontant[]
    conversion?: string
    etape?: string
    /** Présent : la feuille affiche ce résultat à la place du formulaire (même feuille). */
    resultat?: FeuillePaiementProps['resultat']
    /** Appelé avant l'ouverture du widget (création de la commande). Renvoie le montant XOF
        LU AU SERVEUR à encaisser (il remplace `amount`) et la commande créée, ou null : on n'ouvre pas le paiement. */
    avantPaiement?: () => Promise<{ montant: number; orderId: string } | null>
}

/** `data` du widget avec `order_id` (lu par le webhook du site). */
function donneesAvecCommande(data: string | undefined, orderId: string | null | undefined): string | undefined {
    if (!orderId) return data
    let base: Record<string, unknown> = {}
    try { if (data) base = JSON.parse(data) as Record<string, unknown> } catch { /* data illisible : on repart de zéro */ }
    return JSON.stringify({ ...base, order_id: orderId })
}

export default function KkiapayModal({ visible, amount, serviceName, onClose, onTransaction, onCancel, data, orderId, cible, referenceSuivi, pieces, reference, lignes, conversion, etape, resultat, avantPaiement }: KkiapayModalProps) {
    /* La navigation vit ICI, pas dans chaque écran appelant. Répartie, elle
       produisait exactement ce qu'on voulait éviter : certains parcours
       menaient à l'écran de résultat, d'autres à une simple alerte. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = useNavigation<any>()
    const [loading, setLoading] = useState(false)
    const { profile } = useAuth()
    const { t } = useLang()
    const {
        kkiapayPublicKey: kkiapayKey, kkiapaySandbox: sandbox,
        kkiapayEnabled, loaded: reglagesLus, refresh: relireReglages,
    } = usePaymentSettings()
    /* Relu à chaque ouverture : un Kkiapay coupé par l'admin pendant que
       l'application tourne ne doit pas rester ouvert jusqu'au redémarrage. */
    const relireRef = useRef(relireReglages)
    useEffect(() => { relireRef.current = relireReglages }, [relireReglages])
    useEffect(() => { if (visible) relireRef.current() }, [visible])
    // Règle du web : Kkiapay activé par l'admin ET clé publique présente.
    const payable = kkiapayEnabled && !!kkiapayKey

    // Configuration du widget : `null` tant qu'aucun paiement n'est lancé.
    const [config, setConfig] = useState<ConfigKkiapay | null>(null)

    /* Moyen choisi. Les deux passent par la même passerelle — c'est elle qui
       présente ensuite le formulaire correspondant. Le choix n'est donc pas
       décoratif : il dit à la passerelle par quoi commencer, et il rassure le
       client qui cherche « carte bancaire » et ne voit que « Mobile Money ». */
    const [moyen, setMoyen] = useState<'momo' | 'carte' | null>(null)

    /* Les retours de l'écran appelant sont lus via des références : le widget
       peut conclure longtemps après le rendu qui l'a ouvert. */
    const onTransactionRef = useRef(onTransaction)
    const onCloseRef = useRef(onClose)
    const onCancelRef = useRef(onCancel)
    const serviceNameRef = useRef(serviceName)
    const montantRef = useRef(0)
    /* Commande encaissée par l’ouverture en cours (orderId ou celle créée par avantPaiement). */
    const commandeRef = useRef<string | null>(null)
    const cibleRef = useRef(cible)
    useEffect(() => { cibleRef.current = cible }, [cible])
    const suiviRef = useRef({ referenceSuivi, pieces })
    useEffect(() => { suiviRef.current = { referenceSuivi, pieces } }, [referenceSuivi, pieces])
    /** Pose le verrou « en vérification » de la cible (transaction vide : paiement lancé, issue inconnue). */
    const poserVerrou = useCallback((transactionId: string) => {
        const oid = commandeRef.current ?? suiviRef.current.referenceSuivi ?? null
        if (!oid || !cibleRef.current) return
        noterPaiementSuivi(profile?.id, {
            cible: cibleRef.current, order_id: oid, transaction_id: transactionId, service: serviceNameRef.current,
            date: Date.now(), etat: 'verification',
            pieces: suiviRef.current.pieces,
        })
    }, [profile?.id])
    // Un paiement a-t-il abouti pendant cette ouverture ? Sert à distinguer
    // « fermeture après issue » de « fermeture par abandon ».
    const abouti = useRef(false)

    useEffect(() => { onTransactionRef.current = onTransaction }, [onTransaction])
    useEffect(() => { onCloseRef.current = onClose }, [onClose])
    useEffect(() => { onCancelRef.current = onCancel }, [onCancel])
    useEffect(() => { serviceNameRef.current = serviceName }, [serviceName])
    // À chaque réouverture, on repart d'une ardoise propre.
    useEffect(() => { if (visible) abouti.current = false }, [visible])

    /* On masque D'ABORD, on agit ENSUITE : changer d'écran pendant qu'une
       fenêtre se ferme produit un affichage instable. */
    const terminer = useCallback((suite?: () => void) => {
        setConfig(null)
        onCloseRef.current()
        if (suite) setTimeout(suite, 320)
    }, [])

    const surInitie = useCallback(() => poserVerrou(''), [poserVerrou])

    /* Verrou posé AVANT le délai de fermeture : une app tuée dans ces 320 ms ne perd plus le paiement. */
    const surTransaction = useCallback((transactionId: string) => {
        abouti.current = true
        poserVerrou(transactionId)
        terminer(() => onTransactionRef.current(transactionId))
    }, [terminer, poserVerrou])

    /* Le moyen REELLEMENT choisi, pour le recapitulatif.
       L'ecran de resultat affichait « Mobile Money » en dur : quelqu'un ayant
       choisi la carte bancaire lisait donc le contraire de ce qu'il avait fait.
       La valeur suit ici la selection, et une reference evite de capturer un
       etat perime dans les rappels du widget. */
    const moyenRef = useRef<'momo' | 'carte' | null>(moyen)
    useEffect(() => { moyenRef.current = moyen }, [moyen])
    const libelleMoyen = () => (moyenRef.current === 'carte' ? 'Carte bancaire' : 'Mobile Money')

    /* Fermeture sans issue : le client doit le savoir sur un écran, pas dans une alerte qui
       disparaît en trois secondes. On ne sait pas s'il a validé sur son téléphone : aucune
       promesse « rien n'a été débité ». */
    const surAbandon = useCallback((initie: boolean) => {
        if (abouti.current) return
        // Paiement lancé : verrou reposé à l'heure de la fermeture, avant le délai.
        if (initie) poserVerrou('')
        terminer(() => {
            // D'abord la conséquence métier (annuler la commande SEULEMENT si rien n'a été lancé),
            // puis l'écran qui l'annonce.
            onCancelRef.current?.(initie)
            nav.navigate('ResultatPaiement', {
                etat: 'annule',
                objet: serviceNameRef.current,
                montant: montantRef.current,
                devise: 'XOF',
                moyen: libelleMoyen(),
                /* Lancé : il peut encore arriver, l'écran n'invite pas à repayer. */
                sansReessai: initie,
                message: t(initie ? PHRASE_INTERROMPU_SUITE : 'La fenêtre de paiement a été fermée avant l’envoi du paiement.'),
            })
        })
    }, [terminer, nav, poserVerrou, t])

    /* Croix de CETTE feuille : le widget n'est pas encore ouvert, il n'y a donc
       rien à annuler — on referme, simplement. */
    const fermer = useCallback(() => { terminer() }, [terminer])

    /* Le montant arrive parfois habillé (texte autour du nombre) : on en
       extrait le nombre, seule chose que la passerelle accepte. */
    const montant = (() => {
        const trouve = amount.match(/\d+([\s]?\d+)*/g)
        // Illisible → 0 : on REFUSE d'ouvrir le paiement (avant : un montant sans rapport encaissé
        // en silence, sans rapport avec le prix réel).
        const n = trouve?.length ? parseInt(trouve[0].replace(/\s/g, ''), 10) : 0
        return Number.isFinite(n) && n > 0 ? n : 0
    })()
    const montantLisible = `${montant.toLocaleString(localeActuelle())} FCFA`

    /* Verrou SYNCHRONE : un double appui sur « Payer » avant le rendu suivant créait deux
       commandes (avantPaiement appelé deux fois). Levé quand le widget est fermé. */
    const ouverture = useRef(false)
    useEffect(() => { if (!config) ouverture.current = false }, [config])
    const ouvrirWidget = async () => {
        if (ouverture.current) return
        ouverture.current = true
        const ouvert = await preparerWidget().catch(() => false)
        if (!ouvert) ouverture.current = false
    }

    /** Rend vrai si le widget a été ouvert. */
    const preparerWidget = async (): Promise<boolean> => {
        /* Réglages pas encore lus : on les relit et on juge sur la lecture fraîche,
           jamais sur l'état initial « fermé ». */
        let actif = kkiapayEnabled
        let cle = kkiapayKey
        let bac = sandbox
        if (!reglagesLus) {
            setLoading(true)
            const lu = await relireRef.current()
            setLoading(false)
            actif = lu.actif; cle = lu.cle; bac = lu.sandbox
        }
        if (!actif) {
            toast(t('Paiement indisponible'), t('Le paiement en ligne est momentanément fermé. Réessayez plus tard ou contactez-nous.'))
            return false
        }
        if (!cle) {
            toast(t('Paiement indisponible'), t('La clé de paiement n’est pas configurée. Contactez-nous.'))
            return false
        }
        /* La prop était déclarée mais jamais appelée : la commande d'un séjour n'était donc jamais
           créée avant l'encaissement. L'appelant crée la commande et rend le montant du serveur. */
        let aEncaisser = montant
        let commande = orderId ?? null
        if (avantPaiement) {
            setLoading(true)
            const lu = await avantPaiement().catch(() => null)
            setLoading(false)
            if (lu == null) return false
            aEncaisser = Math.round(lu.montant)
            commande = lu.orderId
        }
        if (aEncaisser <= 0) {
            toast(t('Paiement indisponible'), t('Le montant à régler est introuvable. Réessayez ou contactez-nous.'))
            return false
        }
        setLoading(true)
        montantRef.current = aEncaisser
        commandeRef.current = commande
        setConfig({
            amount: aEncaisser,
            api_key: cle,
            sandbox: bac, // Lu depuis settings.kkiapay_sandbox — jamais codé en dur.
            email: profile?.email || '',
            phone: profile?.phone || '',
            reason: serviceName || t('Paiement de service'),
            data: donneesAvecCommande(data, commande),
            /* Attention : on n'envoie PAS `paymentmethod`. Le widget attend un tableau et
               rejette la configuration — « paramètres invalides » — comme
               constaté sur le web (voir les trois pages de paiement, où le
               champ est explicitement écarté pour cette raison). Le choix
               ci-dessus reste utile : il dit au client que la carte est
               acceptée, et la passerelle lui présente les deux onglets. */
        })
        setLoading(false)
        return true
    }

    return (
        <>
            {/* Feuille de paiement unique du canon G : montant en tête, rien de coché,
                « Payer <montant> » inactif tant qu'aucun moyen n'est choisi. */}
            <FeuillePaiement
                visible={visible}
                onFermer={fermer}
                objet={serviceName}
                reference={reference}
                lignes={lignes}
                total={montant > 0 ? montant : null}
                conversion={conversion}
                etape={etape}
                indisponible={reglagesLus && !payable
                    ? t('Le paiement en ligne est momentanément fermé. Réessayez plus tard ou contactez-nous.')
                    : undefined}
                paiementEnCours={loading}
                onPayer={(cle) => { setMoyen(cle === 'carte' ? 'carte' : 'momo'); moyenRef.current = cle === 'carte' ? 'carte' : 'momo'; void ouvrirWidget() }}
                resultat={resultat}
            />

            {/* Le widget vit dans SA propre fenêtre : il ne démonte pas
                l'application, contrairement au provider du SDK. */}
            <KkiapayWidget
                visible={!!config}
                config={config}
                onInitie={surInitie}
                onTransaction={surTransaction}
                onAnnule={surAbandon}
            />
        </>
    )
}

