'use client'

// ══════════════════════════════════════════════════════════════
//  Paiement d'une réservation de séjour (nouvelle réservation ou relance
//  par code depuis « Retrouver ma réservation »).
//
//  Moyens proposés : ceux ouverts dans les réglages (GET /api/settings/payment)
//  parmi Kkiapay et FedaPay. Stripe et PayPal acceptent les commandes de
//  séjour côté serveur, mais leur parcours navigateur n'existe que recopié
//  dans les fenêtres de la boutique : il n'est pas branché ici.
//  Le montant vient TOUJOURS de la réponse du serveur (commande relue en
//  base) ; la confirmation passe par lib/verifier-paiement.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/translation'
import { ensureFedaPaySDK, ensureKkiapaySDK } from '@/lib/ensurePaymentSDK'
import { ouvrirKkiapay } from '@/lib/kkiapay'
import { useSuiviPaiement, TEXTES_PAIEMENT } from '@/lib/verifier-paiement'

export type Methode = 'kkiapay' | 'fedapay'
/** 'suivi' : paiement lancé, pas (encore) rattaché. Aucun bouton de paiement dans cet état. */
export type EtatPaiement = 'repos' | 'en_cours' | 'verification' | 'paye' | 'suivi' | 'echec' | 'annule'

export interface Commande { order_id: string; amount: number; currency?: string; code: string }
export interface Client { nom: string; email?: string; telephone?: string }

/** `occasion` : slug de l'événement payé ('' tant qu'il est inconnu). Un paiement lancé y est repris au chargement. */
export function usePaiementSejour(occasion: string) {
    const { t } = useTranslation()
    const [reglages, setReglages] = useState<Record<string, string>>({})
    const [etat, setEtat] = useState<EtatPaiement>('repos')
    const [message, setMessage] = useState('')

    useEffect(() => {
        let vivant = true
        fetch('/api/settings/payment').then(r => r.json()).then(d => { if (vivant) setReglages(d ?? {}) }).catch(() => { })
        return () => { vivant = false }
    }, [])

    const methodes: Methode[] = (['kkiapay', 'fedapay'] as const).filter(m => reglages[`${m}_enabled`] === 'true')

    const finir = (e: EtatPaiement, m = '') => { setEtat(e); setMessage(m) }
    const suite = useRef<(() => void) | null>(null)
    // a_regulariser couvre aussi l'argent reçu sans place (échéance passée, place revendue).
    const { suivi, verifier, garder } = useSuiviPaiement(occasion ? `sejour:${occasion}` : null, issue => {
        if (issue === 'confirme') { finir('paye'); suite.current?.() }
        else finir('echec', t(TEXTES_PAIEMENT.refuse))
    })

    const confirmer = async (c: Commande, tx: string, methode: Methode) => {
        setEtat('verification')
        await verifier({ order_id: c.order_id, transaction_id: tx, payment_method: methode }, tx || c.code)
    }

    /** Ouvre le module de paiement pour une commande déjà créée par le serveur ; `onPaye` seulement si le serveur confirme. */
    const payer = async (c: Commande, methode: Methode, client: Client, onPaye: () => void) => {
        suite.current = onPaye
        finir('en_cours')
        try {
            if (methode === 'fedapay') {
                await ensureFedaPaySDK()
                const FP = (window as unknown as { FedaPay?: { init: (o: object) => { open: () => void } } }).FedaPay
                if (!FP) throw new Error('sdk')
                FP.init({
                    public_key: reglages.fedapay_public_key,
                    environment: reglages.fedapay_sandbox === 'true' ? 'sandbox' : 'live',
                    transaction: { amount: Math.round(c.amount), description: `${t('Séjour')} ${c.code}`, currency: { iso: c.currency || 'XOF' } },
                    customer: { email: client.email || undefined, lastname: client.nom || 'Client' },
                    onComplete: (r: { reason?: string; transaction?: { id?: string | number; status?: string } }) => {
                        const tx = r?.transaction
                        if (r?.reason === 'checkout complete' || r?.reason === 'APPROVED' || tx?.status === 'approved') confirmer(c, String(tx?.id ?? ''), 'fedapay')
                        // FedaPay ne distingue pas ici « fermé » de « refusé ».
                        else finir('echec', t('Paiement non finalisé. Vous pouvez réessayer.'))
                    },
                }).open()
                return
            }
            await ensureKkiapaySDK()
            const bac = reglages.kkiapay_sandbox === 'true'
            const ok = ouvrirKkiapay({
                amount: Math.round(c.amount), position: 'center', sandbox: bac,
                key: bac ? (reglages.kkiapay_sandbox_public_key || reglages.kkiapay_public_key) : reglages.kkiapay_public_key,
                email: client.email || undefined, phone: client.telephone || undefined, name: client.nom || undefined,
                data: JSON.stringify({ order_id: c.order_id }),
            }, {
                onTransaction: tx => { void confirmer(c, tx, 'kkiapay') },
                onIncertain: () => garder({ order_id: c.order_id }, c.code),
                onEchec: () => finir('echec', t('Le paiement a échoué ou a été refusé. Vous pouvez réessayer.')),
                onAnnule: () => finir('annule', t('Paiement annulé. Rien n’a été débité.')),
            })
            if (!ok) finir('echec', t('Impossible d’ouvrir le module de paiement. Réessayez.'))
        } catch {
            finir('echec', t('Impossible d’ouvrir le module de paiement. Vérifiez votre connexion puis réessayez.'))
        }
    }

    const { titre, texte } = suivi ? TEXTES_PAIEMENT[suivi.issue] : { titre: '', texte: '' }
    return {
        methodes, payer, reinitialiser: () => finir('repos'),
        etat: (suivi ? 'suivi' : etat) as EtatPaiement,
        message: suivi ? `${t(titre)}. ${t(texte)} ${t('Référence :')} ${suivi.ref}` : message,
        occupe: !suivi && (etat === 'en_cours' || etat === 'verification'),
    }
}
