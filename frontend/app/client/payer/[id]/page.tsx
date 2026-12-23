'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CreditCard, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, Receipt, Shield, Lock, DeviceMobile as Smartphone, Globe, CaretRight as ChevronRight } from '@phosphor-icons/react';
import CurrencySelector from '@/components/boutique/CurrencySelector'
import { type CurrencyCode, getCurrencyForLang, formatPriceWithMargin, formatPrice } from '@/lib/currency'
import { useTranslation } from '@/lib/translation'
import { ouvrirKkiapay } from '@/lib/kkiapay'
import { useSuiviPaiement, TEXTES_PAIEMENT } from '@/lib/verifier-paiement'

interface Doc {
    id: string
    numero: string
    client_nom: string
    client_prenom: string
    client_email: string
    total: number
    currency: string
    status: string
    type: string
}

interface Settings {
    kkiapay_enabled: string
    kkiapay_public_key: string
    kkiapay_sandbox: string
    fedapay_enabled: string
    fedapay_public_key: string
    fedapay_sandbox: string
    stripe_enabled: string
    stripe_public_key: string
    paypal_enabled: string
    paypal_client_id: string
    paypal_currency: string
    paypal_sandbox: string
}

// Les SDKs de paiement sont accédés via (window as any) pour éviter les
// conflits avec les déclarations globales existantes dans PaymentModal.tsx
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const win = () => window as any

const fmtN = (n: number, currency: string) =>
    `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ${currency}`

export default function ClientPayerPage() {
    const { id } = useParams<{ id: string }>()
    const [doc, setDoc] = useState<Doc | null>(null)
    const [settings, setSettings] = useState<Settings | null>(null)
    const [loading, setLoading] = useState(true)
    /** Reste dû en XOF, calculé par le serveur (acomptes déduits) ; null : inconnu, rien n'est encaissé. */
    const [du, setDu] = useState<{ reste: number; dejaPaye: number } | null>(null)
    const [step, setStep] = useState<'select' | 'processing' | 'success' | 'error'>('select')
    const [selectedProvider, setSelectedProvider] = useState<string | null>(null)
    const [error, setError] = useState('')
    const [userId, setUserId] = useState('')
    const [userEmail, setUserEmail] = useState('')
    const paypalRendered = useRef(false)
    const scriptsLoaded = useRef<Set<string>>(new Set())
    const { lang, t } = useTranslation()
    const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(() => getCurrencyForLang(lang))
    useEffect(() => { setSelectedCurrency(getCurrencyForLang(lang)) }, [lang])

    const loadScript = useCallback((src: string): Promise<void> => {
        if (scriptsLoaded.current.has(src)) return Promise.resolve()
        return new Promise((resolve, reject) => {
            const script = document.createElement('script')
            script.src = src
            script.async = true
            script.onload = () => { scriptsLoaded.current.add(src); resolve() }
            script.onerror = reject
            document.head.appendChild(script)
        })
    }, [])

    const { suivi, verifier, garder } = useSuiviPaiement(doc && doc.status !== 'paye' ? `document:${id}` : null, issue => {
        if (issue === 'confirme') setStep('success')
        else { setError(t(TEXTES_PAIEMENT.refuse)); setStep('error') }
    })
    const confirmPayment = useCallback(async (provider: string, transactionId?: string) => {
        setStep('processing')
        const ref = transactionId || id.slice(0, 8).toUpperCase()
        // PayPal : l'approbation ne débite rien, c'est la capture qui encaisse.
        if (provider === 'paypal') await verifier({ paypal_order_id: transactionId, doc_id: id }, ref, '/api/client/payment/paypal/capture')
        else await verifier({ doc_id: id, provider, transaction_id: transactionId }, ref, '/api/client/payment/confirm')
    }, [id, verifier])

    // Initial load + handle redirects from Stripe/PayPal
    useEffect(() => {
        const load = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) { window.location.href = '/client/login'; return }

            const uid = session.user.id
            const uemail = session.user.email || ''
            setUserId(uid)
            setUserEmail(uemail)

            const { data: docData } = await supabase
                .from('documents_financiers')
                .select('id, numero, client_nom, client_prenom, client_email, total, currency, status, type')
                .eq('id', id)
                .or(`client_id.eq.${uid},client_email.eq.${uemail}`)
                .single()

            if (!docData) { window.location.href = '/client/documents'; return }
            if (docData.type !== 'facture') { window.location.href = `/client/documents/${id}`; return }

            setDoc(docData as Doc)

            if (docData.status === 'paye') {
                setStep('success')
                setLoading(false)
                return
            }

            const [res, resDu] = await Promise.all([
                fetch('/api/settings/payment'),
                fetch(`/api/portail/${id}`, { cache: 'no-store' }).catch(() => null),
            ])
            if (res.ok) {
                const data = await res.json()
                setSettings(data)
            }
            const portail = resDu?.ok ? await resDu.json().catch(() => null) : null
            if (typeof portail?.reste_xof === 'number') {
                setDu({ reste: portail.reste_xof, dejaPaye: Number(portail.deja_paye) || 0 })
                // Versements qui couvrent déjà le total : rien à encaisser.
                if (portail.reste_xof === 0) { setStep('success'); setLoading(false); return }
            }

            setLoading(false)

            // Handle Stripe redirect return
            const params = new URLSearchParams(window.location.search)
            if (params.get('stripe_success') === '1') {
                const sessionId = params.get('session_id')
                if (sessionId) {
                    // Verify Stripe session server-side
                    const verRes = await fetch(`/api/client/payment/stripe?session_id=${sessionId}&doc_id=${id}&user_id=${uid}&email=${encodeURIComponent(uemail)}`)
                    const verData = await verRes.json()
                    if (verData.success) setStep('success')
                    else { setError(verData.error || 'Paiement non confirmé'); setStep('error') }
                }
                window.history.replaceState({}, '', window.location.pathname)
                return
            }

            // Handle PayPal redirect return
            if (params.get('paypal_success') === '1') {
                const paypalOrderId = params.get('token') || params.get('paypal_order_id')
                if (paypalOrderId) {
                    const capRes = await fetch('/api/client/payment/paypal/capture', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ paypal_order_id: paypalOrderId, doc_id: id, user_id: uid, email: uemail }),
                    })
                    const capData = await capRes.json()
                    if (capData.success) setStep('success')
                    else { setError(capData.error || 'Capture PayPal échouée'); setStep('error') }
                }
                window.history.replaceState({}, '', window.location.pathname)
                return
            }

            if (params.get('stripe_cancelled') === '1' || params.get('paypal_cancelled') === '1') {
                setError('Paiement annulé.')
                window.history.replaceState({}, '', window.location.pathname)
            }
        }
        load()
    }, [id, loadScript])

    // Load SDKs after settings are loaded
    useEffect(() => {
        if (!settings) return
        if (settings.kkiapay_enabled === 'true' && settings.kkiapay_public_key) {
            loadScript('https://cdn.kkiapay.me/k.js').catch(console.error)
        }
        if (settings.fedapay_enabled === 'true' && settings.fedapay_public_key) {
            loadScript('https://cdn.fedapay.com/checkout.js?v=1.1.7').catch(console.error)
        }
        if (settings.stripe_enabled === 'true' && settings.stripe_public_key) {
            loadScript('https://js.stripe.com/v3/').catch(console.error)
        }
    }, [settings, loadScript])

    // Render PayPal buttons when selected
    useEffect(() => {
        if (selectedProvider !== 'paypal' || !settings?.paypal_client_id || !doc || paypalRendered.current) return

        const currency = (settings.paypal_currency || 'EUR').toUpperCase()
        const sdkUrl = `https://www.paypal.com/sdk/js?client-id=${settings.paypal_client_id}&currency=${currency}&locale=fr_FR&intent=capture`

        loadScript(sdkUrl).then(() => {
            if (paypalRendered.current) return
            paypalRendered.current = true
            win().paypal?.Buttons({
                style: { layout: 'vertical', color: 'blue', shape: 'rect', label: 'pay' },
                createOrder: async () => {
                    const res = await fetch('/api/client/payment/paypal/create', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ doc_id: id, user_id: userId, email: userEmail }),
                    })
                    const data = await res.json()
                    if (!res.ok) throw new Error(data.error)
                    return data.paypal_order_id
                },
                onApprove: async (data: { orderID: string }) => {
                    await confirmPayment('paypal', data.orderID)
                },
                onError: (err: unknown) => {
                    setError(err instanceof Error ? err.message : 'Erreur PayPal')
                    setStep('error')
                },
            }).render('#paypal-buttons')
        }).catch(console.error)
    }, [selectedProvider, settings, doc, id, userId, userEmail, loadScript, confirmPayment])

    const payWithKkiapay = () => {
        if (!settings?.kkiapay_public_key || !doc || !du) return
        setStep('processing')
        const ouvert = ouvrirKkiapay({
            amount: du.reste,
            position: 'center',
            // data JSON structuré : permet au webhook Kkiapay serveur de marquer
            // la facture payée même si le navigateur meurt après le paiement.
            data: JSON.stringify({ context: 'client-facture', doc_id: id }),
            theme: '#3b82f6',
            key: settings.kkiapay_public_key,
            sandbox: settings.kkiapay_sandbox === 'true',
        }, {
            onTransaction: tx => { void confirmPayment('kkiapay', tx) },
            onIncertain: () => garder({ doc_id: id, provider: 'kkiapay' }, doc.numero || id.slice(0, 8).toUpperCase(), '/api/client/payment/confirm'),
            onEchec: () => { setError(t('Le paiement a échoué ou a été refusé.')); setStep('error') },
            onAnnule: () => { setError('Paiement annulé. Rien n’a été débité.'); setStep('error') },
        })
        if (!ouvert) { setError(t("Le module de paiement n'est pas encore chargé. Patientez quelques secondes puis réessayez.")); setStep('error') }
    }

    const payWithFedaPay = () => {
        if (!settings?.fedapay_public_key || !doc || !du) return
        const FP = win().FedaPay
        if (!FP) return
        // FedaPay et KKiapay traitent uniquement en XOF : le sélecteur de devise est informatif
        FP.init({
            public_key: settings.fedapay_public_key,
            transaction: {
                amount: du.reste,
                description: `Facture ${doc.numero}`,
                currency: { iso: 'XOF' },
            },
            customer: {
                email: doc.client_email || userEmail,
                firstname: doc.client_prenom || '',
                lastname: doc.client_nom || '',
            },
            onComplete(object: { reason: string; transaction?: { id: number } }) {
                if (object.reason === FP.DIALOG_DISMISSED) return
                if (object.reason === FP.TRANSACTION_APPROVED) {
                    confirmPayment('fedapay', object.transaction?.id?.toString())
                } else {
                    setError('Paiement annulé ou échoué.')
                    setStep('error')
                }
            },
        }).open()
    }

    const payWithStripe = async () => {
        if (!doc) return
        setStep('processing')
        try {
            const res = await fetch('/api/client/payment/stripe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ doc_id: id, user_id: userId, email: userEmail }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            // Redirect to Stripe Checkout
            window.location.href = data.url
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur Stripe')
            setStep('error')
        }
    }

    if (loading) return (
        <div className="flex items-center justify-center h-64">
            <div className="w-7 h-7 border-2 border-[var(--panel-accent)]/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
    )

    if (!doc) return null

    const providers = [
        {
            id: 'kkiapay',
            label: 'Kkiapay',
            sublabel: 'Mobile Money, CB locale',
            icon: Smartphone,
            color: 'text-panel-muted',
            bg: 'bg-panel-badge border-panel-border',
            hoverBg: 'hover:bg-panel-hover',
            enabled: settings?.kkiapay_enabled === 'true' && !!settings?.kkiapay_public_key,
            action: payWithKkiapay,
            inline: false,
        },
        {
            id: 'fedapay',
            label: 'FedaPay',
            sublabel: 'Mobile Money, virement',
            icon: Smartphone,
            color: 'text-[var(--panel-accent)]',
            bg: 'bg-[var(--panel-accent-soft)] border-[var(--panel-accent)]/20',
            hoverBg: 'hover:bg-[var(--panel-accent-soft)]',
            enabled: settings?.fedapay_enabled === 'true' && !!settings?.fedapay_public_key,
            action: payWithFedaPay,
            inline: false,
        },
        {
            id: 'stripe',
            label: 'Stripe',
            sublabel: 'Carte bancaire internationale',
            icon: CreditCard,
            color: 'text-[var(--panel-accent)]',
            bg: 'bg-[var(--panel-accent-soft)] border-[var(--panel-accent)]/20',
            hoverBg: 'hover:bg-[var(--panel-accent-soft)]',
            enabled: settings?.stripe_enabled === 'true' && !!settings?.stripe_public_key,
            action: payWithStripe,
            inline: false,
        },
        {
            id: 'paypal',
            label: 'PayPal',
            sublabel: 'Compte PayPal, CB',
            icon: Globe,
            color: 'text-[var(--panel-accent)]',
            bg: 'bg-[var(--panel-accent-soft)] border-[var(--panel-accent)]/20',
            hoverBg: 'hover:bg-[var(--panel-accent-soft)]',
            enabled: settings?.paypal_enabled === 'true' && !!settings?.paypal_client_id,
            action: () => { setSelectedProvider('paypal'); paypalRendered.current = false },
            inline: true,
        },
    ].filter(p => p.enabled)

    return (
        <div className="max-w-xl mx-auto space-y-5">
            {/* Back */}
            <Link href={`/client/documents/${id}`} className="inline-flex items-center gap-2 text-panel-muted hover:text-panel-heading text-sm transition-colors">
                <ArrowLeft size={15} /> Retour au document
            </Link>

            {/* Invoice header */}
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
                className="bg-panel-surface border border-panel-border rounded-xl p-6">
                <div className="flex items-center gap-4 mb-4">
                    <div className="p-3 rounded-xl bg-panel-accent-soft text-panel-accent">
                        <Receipt size={24} />
                    </div>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">{doc.numero}</h1>
                    </div>
                </div>
                <div className="bg-panel-badge rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-sm text-panel-muted">Montant à payer</span>
                        <CurrencySelector
                            value={selectedCurrency}
                            onChange={setSelectedCurrency}
                            baseAmountXOF={du?.reste ?? doc.total}
                        />
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-2xl font-medium text-panel-heading font-mono">
                            {!du ? fmtN(doc.total, doc.currency || 'XOF') : selectedCurrency === 'XOF'
                                ? fmtN(du.reste, 'XOF')
                                : formatPriceWithMargin(du.reste, selectedCurrency)
                            }
                        </span>
                        {du && selectedCurrency !== 'XOF' && (
                            <span className="text-xs text-panel-muted bg-panel-badge border border-panel-border px-2 py-1 rounded-full">
                                encaissé en {formatPrice(du.reste, 'XOF').replace(/\s/g, '\u00A0')} XOF
                            </span>
                        )}
                    </div>
                    {!!du?.dejaPaye && <p className="text-xs text-panel-muted">Déjà réglé : {fmtN(du.dejaPaye, 'XOF')}</p>}
                </div>
            </motion.div>

            <AnimatePresence mode="wait">
                {step === 'success' ? (
                    <motion.div key="success" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                        className="bg-panel-surface border border-panel-border-strong rounded-xl p-8 text-center">
                        <div className="w-16 h-16 rounded-full bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center mx-auto mb-4">
                            <CheckCircle2 size={32} className="text-panel-accent" />
                        </div>
                        <h2 className="text-xl font-medium text-panel-heading mb-2">Paiement confirmé !</h2>
                        <p className="text-panel-muted text-sm mb-5">Votre paiement a été enregistré avec succès.</p>
                        <Link href="/client/documents"
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-panel-accent-soft hover:bg-panel-hover border border-panel-border-strong rounded-xl text-panel-accent font-medium text-sm transition-colors">
                            Mes documents <ChevronRight size={14} />
                        </Link>
                    </motion.div>

                ) : suivi ? (
                    /* Paiement lancé, pas (encore) rattaché : aucun bouton de paiement */
                    <motion.div key="suivi" role="status" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                        className="bg-panel-surface border border-panel-border-strong rounded-xl p-8 text-center">
                        <Shield size={32} className="text-panel-accent mx-auto mb-3" />
                        <h2 className="text-xl font-medium text-panel-heading mb-2">{t(TEXTES_PAIEMENT[suivi.issue].titre)}</h2>
                        <p className="text-panel-muted text-sm mb-3">{t(TEXTES_PAIEMENT[suivi.issue].texte)}</p>
                        <p className="text-panel-muted text-sm">{t('Référence')} : <span className="font-mono text-panel-heading break-all">{suivi.ref}</span></p>
                    </motion.div>

                ) : step === 'error' ? (
                    <motion.div key="error" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                        className="bg-panel-surface border border-panel-border rounded-xl p-8 text-center">
                        <AlertCircle size={32} className="text-panel-retard mx-auto mb-3" />
                        <h2 className="text-xl font-medium text-panel-heading mb-2">Paiement échoué</h2>
                        <p className="text-panel-retard text-sm mb-5">{error}</p>
                        <button onClick={() => { setStep('select'); setError('') }}
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-panel-surface hover:bg-panel-hover border border-panel-border rounded-xl text-panel-heading font-medium text-sm transition-colors">
                            Réessayer
                        </button>
                    </motion.div>

                ) : step === 'processing' ? (
                    <motion.div key="processing" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                        className="bg-panel-surface border border-panel-border rounded-xl p-12 text-center">
                        <Loader2 className="animate-spin text-[var(--panel-accent)] mx-auto mb-3" size={32} />
                        <p className="text-panel-heading font-medium">Traitement en cours...</p>
                        <p className="text-panel-muted text-sm mt-1">Ne fermez pas cette page.</p>
                    </motion.div>

                ) : (
                    <motion.div key="select" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                        className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                        <div className="p-5 border-b border-panel-border">
                            <div className="flex items-center gap-2">
                                <Shield size={15} className="text-[var(--panel-accent)]" />
                                <h2 className="font-medium text-panel-heading text-sm">Choisissez votre moyen de paiement</h2>
                            </div>
                        </div>

                        {!du ? (
                            <div className="p-8 text-center">
                                <Lock size={28} className="text-panel-faint mx-auto mb-3" />
                                <p className="text-panel-muted font-medium text-sm">Montant à régler indisponible pour le moment</p>
                                <p className="text-panel-faint text-xs mt-1">Rechargez la page dans quelques minutes ou contactez votre agent.</p>
                            </div>
                        ) : providers.length === 0 ? (
                            <div className="p-8 text-center">
                                <Lock size={28} className="text-panel-faint mx-auto mb-3" />
                                <p className="text-panel-muted font-medium text-sm">Aucun moyen de paiement configuré</p>
                                <p className="text-panel-faint text-xs mt-1">Contactez votre agent pour procéder au paiement.</p>
                            </div>
                        ) : (
                            <div className="p-4 space-y-3">
                                {providers.map(provider => {
                                    const Icon = provider.icon
                                    const isSelected = selectedProvider === provider.id
                                    return (
                                        <div key={provider.id}>
                                            <button
                                                disabled={provider.inline && isSelected}
                                                className={`w-full flex items-center gap-4 p-4 rounded-xl border transition-colors text-left ${
                                                    isSelected
                                                        ? `${provider.bg} border-opacity-50`
                                                        : `bg-panel-badge border-panel-border ${provider.hoverBg} hover:border-panel-border`
                                                }`}
                                                onClick={provider.action}
                                            >
                                                <div className={`p-2.5 rounded-xl ${isSelected ? provider.bg : 'bg-panel-badge'}`}>
                                                    <Icon size={18} className={isSelected ? provider.color : 'text-panel-muted'} />
                                                </div>
                                                <div className="flex-1">
                                                    <p className={`font-medium text-sm ${isSelected ? 'text-panel-heading' : 'text-panel-text'}`}>{provider.label}</p>
                                                    <p className="text-xs text-panel-muted">{provider.sublabel}</p>
                                                </div>
                                                {!provider.inline && (
                                                    <div className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg ${provider.bg} ${provider.color}`}>
                                                        Payer <ChevronRight size={12} />
                                                    </div>
                                                )}
                                                {provider.inline && !isSelected && (
                                                    <ChevronRight size={15} className="text-panel-faint" />
                                                )}
                                            </button>
                                            {/* PayPal inline buttons */}
                                            {provider.id === 'paypal' && isSelected && (
                                                <motion.div
                                                    initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                                                    className="mt-2 px-2">
                                                    <div id="paypal-buttons" className="min-h-[50px]" />
                                                </motion.div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        )}

                        <div className="px-5 pb-5 flex items-start gap-2">
                            <Lock size={11} className="text-panel-faint mt-0.5 shrink-0" />
                            <p className="text-xs text-panel-faint">
                                Vos nom, e-mail et téléphone servent uniquement à traiter ce paiement, établir le reçu et suivre votre dossier. Vos données bancaires sont gérées par le prestataire de paiement sécurisé et ne sont jamais stockées sur nos serveurs.{' '}
                                <a href="/confidentialite" target="_blank" rel="noopener noreferrer" className="underline hover:text-panel-muted">Politique de confidentialité</a>.
                            </p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
