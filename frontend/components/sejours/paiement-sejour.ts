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
//  base) ; la confirmation passe par /api/checkout/verify.
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/translation'
import { ensureFedaPaySDK, ensureKkiapaySDK } from '@/lib/ensurePaymentSDK'
import { ouvrirKkiapay } from '@/lib/kkiapay'

export type Methode = 'kkiapay' | 'fedapay'
export type EtatPaiement = 'repos' | 'en_cours' | 'verification' | 'paye' | 'recu' | 'echec' | 'annule'

export interface Commande { order_id: string; amount: number; currency?: string; code: string }
export interface Client { nom: string; email?: string; telephone?: string }

export function usePaiementSejour() {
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

    /** Vérifie la transaction côté serveur ; `onPaye` seulement si le serveur confirme. */
    const confirmer = async (c: Commande, tx: string, methode: Methode, onPaye: () => void) => {
        setEtat('verification')
        try {
            const r = await fetch('/api/checkout/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: c.order_id, transaction_id: tx, payment_method: methode }) })
            const d = await r.json()
            if (d.success) { finir('paye'); onPaye(); return }
        } catch { /* confirmation reprise par le webhook */ }
        finir('recu', t('Paiement reçu : confirmation en cours. Votre justificatif arrivera par e-mail.'))
    }

    /** Ouvre le module de paiement pour une commande déjà créée par le serveur. */
    const payer = async (c: Commande, methode: Methode, client: Client, onPaye: () => void) => {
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
                        if (r?.reason === 'checkout complete' || r?.reason === 'APPROVED' || tx?.status === 'approved') confirmer(c, String(tx?.id ?? ''), 'fedapay', onPaye)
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
                onSucces: tx => confirmer(c, tx, 'kkiapay', onPaye),
                onEchec: () => finir('echec', t('Le paiement a échoué ou a été refusé. Vous pouvez réessayer.')),
                onAnnule: () => finir('annule', t('Paiement annulé. Rien n’a été débité.')),
            })
            if (!ok) finir('echec', t('Impossible d’ouvrir le module de paiement. Réessayez.'))
        } catch {
            finir('echec', t('Impossible d’ouvrir le module de paiement. Vérifiez votre connexion puis réessayez.'))
        }
    }

    return { methodes, etat, message, payer, occupe: etat === 'en_cours' || etat === 'verification', reinitialiser: () => finir('repos') }
}
