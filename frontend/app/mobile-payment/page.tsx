"use client"

// Force dynamic rendering : useSearchParams() requires it even with Suspense (Next.js 15)
export const dynamic = 'force-dynamic'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CircleNotch as Loader2 } from '@phosphor-icons/react';
import { ouvrirKkiapay } from '@/lib/kkiapay'
import { TEXTES_PAIEMENT } from '@/lib/verifier-paiement'

function MobilePaymentContent() {
    const searchParams = useSearchParams()
    const amount = searchParams.get('amount')
    const serviceName = searchParams.get('service')
    const clientId = searchParams.get('clientId')
    const callbackUrl = searchParams.get('callbackUrl')
    const isSandbox = process.env.NEXT_PUBLIC_KKIAPAY_SANDBOX === 'true'
    const publicKey = isSandbox ? process.env.NEXT_PUBLIC_KKIAPAY_SANDBOX_PUBLIC_KEY : process.env.NEXT_PUBLIC_KKIAPAY_PUBLIC_KEY

    // Dérive l'état initial directement : évite setState synchrone dans l'effet
    const isInvalid = !amount || !publicKey
    const [status, setStatus] = useState(
        isInvalid ? 'Paramètres de paiement invalides.' : 'Chargement du module de paiement...'
    )

    useEffect(() => {
        if (isInvalid || !amount || !publicKey) return

        /* Un seul retour à l'application, celui de ouvrirKkiapay : la fermeture de la fenêtre,
           qui suit un succès, renvoyait « annulé » par-dessus. Adresse de retour : web ou
           application seulement (jamais `javascript:`). */
        const retour = callbackUrl && /^(https?|exps?|retourgagnant):/i.test(callbackUrl) ? callbackUrl : null
        const rendre = (statut: 'success' | 'pending' | 'failed' | 'canceled', texte: string, tx = '') => {
            setStatus(texte)
            const id = tx ? `transactionId=${encodeURIComponent(tx)}` : ''
            window.location.href = retour
                ? `${retour}?status=${statut}${id && `&${id}`}`
                : `retourgagnant://payment-${statut}${id && `?${id}`}`
        }
        const { titre, texte } = TEXTES_PAIEMENT.attente

        const script = document.createElement('script')
        script.src = 'https://cdn.kkiapay.me/k.js'
        script.onload = () => {
            const ouvert = ouvrirKkiapay({
                amount: parseInt(amount, 10),
                position: "center",
                theme: "#0E9F6E",
                sandbox: isSandbox,
                key: publicKey,
                name: "Retour Gagnant",
                reason: `Service : ${serviceName}`,
            }, {
                onTransaction: (tx, reussie) => reussie
                    ? rendre('success', "Paiement réussi ! Redirection vers l'application...", tx)
                    : rendre('pending', `${titre}. ${texte} ${tx}`, tx),
                onIncertain: () => rendre('pending', `${titre}. ${texte}`),
                onEchec: () => rendre('failed', 'Le paiement a échoué.'),
                onAnnule: () => rendre('canceled', 'Paiement annulé. Rien n’a été débité : vous pouvez fermer cette page.'),
            })
            if (!ouvert) setStatus('Le module de paiement n’a pas pu s’ouvrir. Rechargez la page.')
        }
        document.body.appendChild(script)

        return () => { document.body.removeChild(script) }
    }, [amount, serviceName, clientId, callbackUrl, publicKey, isSandbox, isInvalid])

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' }}>
            <Loader2 className="animate-spin text-emerald-500 mb-4" size={48} />
            <p style={{ color: 'white', fontFamily: 'sans-serif' }}>{status}</p>
        </div>
    )
}

export default function MobilePaymentPage() {
    return (
        <Suspense fallback={
            <div style={{ display: 'flex', height: '100vh', justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' }}>
                <Loader2 className="animate-spin text-emerald-500" size={48} />
            </div>
        }>
            <MobilePaymentContent />
        </Suspense>
    )
}
