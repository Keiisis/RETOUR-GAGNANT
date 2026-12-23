'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { CheckCircle as CheckCircle2, WarningCircle as AlertCircle, CircleNotch as Loader2, ShoppingBag } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { useTranslation, T } from '@/lib/translation'
import { verifierPaiement, TEXTES_PAIEMENT, type IssuePaiement } from '@/lib/verifier-paiement'

function ZeyowReturnContent() {
    const searchParams = useSearchParams()
    const router = useRouter()
    const { t } = useTranslation()

    const orderId = searchParams.get('order_id')
    const status = searchParams.get('status')
    const transactionId = searchParams.get('transaction_id') || searchParams.get('txn_id')

    const ref = (orderId || '').slice(0, 8).toUpperCase()
    // Échec annoncé dans l'adresse par Zeyow : rien à demander au serveur.
    const echecAnnonce = !orderId ? 'Référence de commande introuvable.'
        : ['cancelled', 'cancel', 'failed', 'failure', '0'].includes(status || '') ? 'Le paiement a été annulé ou refusé.' : ''
    const [issue, setIssue] = useState<IssuePaiement | null>(null)

    /* /api/checkout/zeyow/confirm ne complète JAMAIS la commande : elle lit le statut posé
       par le webhook Zeyow (seul flux de confiance). Pas tranché après une minute, réseau
       coupé : « en cours de vérification », jamais « échoué ». */
    useEffect(() => {
        if (echecAnnonce) return
        void verifierPaiement({ order_id: orderId }, '/api/checkout/zeyow/confirm').then(r => setIssue(r.issue))
    }, [orderId, echecAnnonce])

    if (!echecAnnonce && !issue) {
        return (
            <div className="flex flex-col items-center justify-center py-24 space-y-6">
                <Loader2 size={56} className="animate-spin text-[#FCD116]" />
                <div className="text-center">
                    <p className="text-white font-bold text-lg"><T>Vérification du paiement...</T></p>
                    <p className="text-gray-500 text-sm mt-1"><T>Ne fermez pas cette page</T></p>
                </div>
            </div>
        )
    }

    if (!echecAnnonce && issue === 'confirme') {
        return (
            <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center justify-center py-24 space-y-8"
            >
                <div className="w-28 h-28 rounded-full bg-[#008751]/20 border-2 border-[#008751] flex items-center justify-center">
                    <CheckCircle2 size={56} className="text-[#008751]" />
                </div>
                <div className="text-center space-y-3">
                    <h1 className="text-4xl font-black text-white font-display"><T>Paiement confirmé !</T></h1>
                    <p className="text-gray-400 text-base max-w-md">
                        <T>Votre commande a été validée avec succès. Vous recevrez les détails par téléphone ou email.</T>
                    </p>
                    {ref && (
                        <p className="text-xs text-gray-600 font-mono mt-2">
                            <T>Référence :</T> <span className="text-[#FCD116]">{ref}</span>
                        </p>
                    )}
                </div>
                <div className="flex gap-4">
                    <Link href="/boutique">
                        <Button className="h-14 px-8 rounded-2xl bg-[#FCD116] text-[#0f141e] font-black hover:bg-[#008751] hover:text-white transition-all">
                            <ShoppingBag size={18} className="mr-2" />
                            <T>Continuer les achats</T>
                        </Button>
                    </Link>
                    <Link href="/mon-compte">
                        <Button variant="outline" className="h-14 px-8 rounded-2xl border-white/10 text-white font-bold">
                            <T>Mes commandes</T>
                        </Button>
                    </Link>
                </div>
            </motion.div>
        )
    }

    if (!echecAnnonce && (issue === 'attente' || issue === 'a_regulariser')) {
        return (
            <div role="status" className="flex flex-col items-center justify-center py-24 space-y-6 text-center">
                <Loader2 size={56} className="text-[#FCD116]" />
                <h1 className="text-3xl font-black text-white font-display">{t(TEXTES_PAIEMENT[issue].titre)}</h1>
                <p className="text-gray-400 text-base max-w-md">{t(TEXTES_PAIEMENT[issue].texte)}</p>
                <p className="text-sm text-gray-400"><T>Référence :</T> <span className="font-mono text-[#FCD116]">{ref}</span></p>
                <Link href="/contact" className="text-white font-bold underline underline-offset-4"><T>Contacter le support</T></Link>
            </div>
        )
    }

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center py-24 space-y-8"
        >
            <div className="w-28 h-28 rounded-full bg-[#E8112D]/20 border-2 border-[#E8112D] flex items-center justify-center">
                <AlertCircle size={56} className="text-[#E8112D]" />
            </div>
            <div className="text-center space-y-3">
                <h1 className="text-4xl font-black text-white font-display"><T>Paiement échoué</T></h1>
                <p className="text-gray-400 text-base max-w-md">
                    {t(echecAnnonce || 'Le paiement a été annulé ou refusé.')}
                </p>
            </div>
            <div className="flex gap-4">
                <Link href="/boutique">
                    <Button className="h-14 px-8 rounded-2xl bg-white/10 text-white font-bold hover:bg-white/20 transition-all">
                        <T>Retour à la boutique</T>
                    </Button>
                </Link>
                <Link href="/contact">
                    <Button variant="outline" className="h-14 px-8 rounded-2xl border-white/10 text-white font-bold">
                        <T>Contacter le support</T>
                    </Button>
                </Link>
            </div>
        </motion.div>
    )
}

export default function ZeyowReturnPage() {
    return (
        <div className="min-h-screen bg-[#0f141e] flex flex-col">
            <div className="flex-1 container mx-auto px-4 max-w-2xl">
                <Suspense
                    fallback={
                        <div className="flex justify-center py-24">
                            <Loader2 size={48} className="animate-spin text-[#FCD116]" />
                        </div>
                    }
                >
                    <ZeyowReturnContent />
                </Suspense>
            </div>
        </div>
    )
}
