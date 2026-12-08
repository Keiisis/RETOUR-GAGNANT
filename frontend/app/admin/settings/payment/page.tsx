'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { Shield, FloppyDisk as Save, CircleNotch as Loader2, ArrowLeft, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, Eye, EyeSlash as EyeOff, ToggleLeft, ToggleRight, ArrowSquareOut as ExternalLink, Lightning as Zap, Key, Globe, TestTube as TestTube2, Rocket } from '@phosphor-icons/react';
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { RoleGuard } from '@/components/admin/RoleGuard'

interface GatewayConfig {
    id: string
    name: string
    description: string
    classes: string
    icon: string
    fields: GatewayField[]
    docsUrl: string
}

interface GatewayField {
    key: string
    label: string
    placeholder: string
    type: 'text' | 'password' | 'url'
    required: boolean
    isSecret: boolean
    helpText?: string
    /** Liste fermee : rend le champ non saisissable a la main (devises). */
    options?: string[]
}

const GATEWAYS: GatewayConfig[] = [
    {
        id: 'kkiapay',
        name: 'Kkiapay',
        description: 'Mobile Money (MTN, Moov) + Cartes bancaires. Leader au Benin.',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'K',
        docsUrl: 'https://docs.kkiapay.me',
        fields: [
            { key: 'kkiapay_public_key', label: ' Clé Publique (LIVE)', placeholder: 'pk_xxx...', type: 'text', required: true, isSecret: false, helpText: 'Clé publique PRODUCTION : depuis le dashboard Kkiapay (mode Live)' },
            { key: 'kkiapay_private_key', label: ' Clé Privée (LIVE)', placeholder: 'prk_xxx...', type: 'password', required: true, isSecret: true, helpText: 'Clé privée PRODUCTION : pour vérifier les transactions' },
            { key: 'kkiapay_secret_key', label: ' Clé Secrète (LIVE)', placeholder: 'sk_xxx...', type: 'password', required: false, isSecret: true, helpText: 'Clé secrète PRODUCTION : vérification serveur des transactions' },
            { key: 'kkiapay_webhook_secret', label: ' Secret du webhook', placeholder: 'celui saisi dans Kkiapay → Webhook', type: 'password', required: false, isSecret: true, helpText: 'Recopiez ici le secret défini dans le tableau de bord Kkiapay (Paramètres → Webhook). Adresse du webhook à déclarer chez Kkiapay : https://www.retourgagnantbenin.bj/api/webhooks/kkiapay. Obligatoire : sans lui, toutes les notifications Kkiapay sont refusées (le filet de sécurité nationalité ne tourne plus).' },
            { key: 'kkiapay_sandbox_public_key', label: ' Clé Publique (SANDBOX)', placeholder: 'pk_test_xxx...', type: 'text', required: false, isSecret: false, helpText: 'Clé publique TEST : depuis le dashboard Kkiapay (mode Sandbox)' },
            { key: 'kkiapay_sandbox_private_key', label: ' Clé Privée (SANDBOX)', placeholder: 'prk_test_xxx...', type: 'password', required: false, isSecret: true, helpText: 'Clé privée TEST : pour vérifier les transactions en sandbox' },
        ],
    },
    {
        id: 'fedapay',
        name: 'FedaPay',
        description: 'Solution de paiement africaine. Mobile Money + Cartes.',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'F',
        docsUrl: 'https://docs.fedapay.com',
        fields: [
            { key: 'fedapay_public_key', label: 'Clé publique', placeholder: 'pk_live_xxx...', type: 'text', required: true, isSecret: false, helpText: 'Utilisée pour Checkout.js côté client' },
            { key: 'fedapay_secret_key', label: 'Clé secrète', placeholder: 'sk_live_xxx...', type: 'password', required: true, isSecret: true, helpText: 'Pour les appels API serveur et vérification' },
        ],
    },
    {
        id: 'zeyow',
        name: 'Zeyow',
        description: 'Cartes virtuelles et paiements par redirection.',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'Z',
        docsUrl: 'https://zeyow.com',
        fields: [
            { key: 'zeyow_redirect_url', label: 'URL de redirection', placeholder: 'https://pay.zeyow.com/checkout', type: 'url', required: true, isSecret: false, helpText: 'URL vers laquelle le client est redirigé pour payer. Le webhook Zeyow doit pointer vers /api/webhooks/zeyow' },
            { key: 'zeyow_webhook_secret', label: 'Secret du webhook', placeholder: 'votre chaîne secrète', type: 'password', required: false, isSecret: true, helpText: 'Chaîne partagée que Zeyow envoie à chaque notification (en-tête x-zeyow-secret, x-webhook-secret ou Authorization: Bearer). Webhook à déclarer : /api/webhooks/zeyow. Sans ce secret, toutes les notifications Zeyow sont refusées.' },
        ],
    },
    {
        id: 'stripe',
        name: 'Stripe',
        description: 'Cartes bancaires internationales (Visa, Mastercard, AMEX). Supporte XOF.',
        classes: 'bg-panel-badge border-panel-border text-panel-heading',
        icon: 'S',
        docsUrl: 'https://dashboard.stripe.com/apikeys',
        fields: [
            { key: 'stripe_public_key', label: 'Clé publique (publishable key)', placeholder: 'pk_live_xxx... ou pk_test_xxx...', type: 'text', required: true, isSecret: false, helpText: 'Clé publique Stripe : commence par pk_live_ (production) ou pk_test_ (sandbox)' },
            { key: 'stripe_secret_key', label: 'Clé secrète (secret key)', placeholder: 'sk_live_xxx... ou sk_test_xxx...', type: 'password', required: true, isSecret: true, helpText: 'Clé secrète Stripe : commence par sk_live_ ou sk_test_. Ne jamais exposer.' },
            { key: 'stripe_webhook_secret', label: 'Webhook signing secret', placeholder: 'whsec_xxx...', type: 'password', required: false, isSecret: true, helpText: 'Secret de signature des webhooks Stripe. Configurer le webhook vers /api/webhooks/stripe dans le Dashboard Stripe.' },
        ],
    },
    {
        id: 'paypal',
        name: 'PayPal Business',
        description: 'Compte PayPal Business. Paiements internationaux via compte PayPal ou carte.',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'P',
        docsUrl: 'https://developer.paypal.com/dashboard/',
        fields: [
            { key: 'paypal_client_id', label: 'Client ID', placeholder: 'AXxx...', type: 'text', required: true, isSecret: false, helpText: 'Client ID de votre application PayPal (sandbox ou live)' },
            { key: 'paypal_client_secret', label: 'Client secret', placeholder: 'EXxx...', type: 'password', required: true, isSecret: true, helpText: 'Client Secret de votre application PayPal. Ne jamais exposer.' },
            { key: 'paypal_currency', label: 'Devise PayPal', placeholder: 'EUR', type: 'text', required: false, isSecret: false, helpText: 'EUR ou USD recommandé : PayPal ne supporte pas XOF. Les prix XOF sont convertis automatiquement (taux fixe BCEAO: 1 EUR = 655,957 XOF).' },
            { key: 'paypal_webhook_id', label: 'Webhook ID (optionnel)', placeholder: 'WH-xxx...', type: 'password', required: false, isSecret: true, helpText: 'ID du webhook PayPal pour vérification de signature. Configurer /api/webhooks/paypal dans le Developer Dashboard.' },
        ],
    },
    {
        id: 'revolut',
        name: 'Revolut Pay',
        description: 'Compte Revolut Business. Paiement par compte Revolut, carte, Apple Pay et Google Pay. Ne tient PAS le XOF : les prix sont convertis vers la devise du compte.',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'R',
        docsUrl: 'https://business.revolut.com/merchant/api',
        fields: [
            { key: 'revolut_secret_key', label: 'Clé secrète marchand (secret key)', placeholder: 'sk_xxx...', type: 'password', required: true, isSecret: true, helpText: 'Revolut Business → Merchant API → clé SECRÈTE (commence par sk_). Prenez la clé Sandbox si le mode test est actif : les deux environnements sont séparés et une clé de production ne fonctionne pas en sandbox.' },
            { key: 'revolut_webhook_secret', label: 'Secret de signature du webhook', placeholder: 'wsk_xxx...', type: 'password', required: false, isSecret: true, helpText: 'Renvoyé UNE SEULE FOIS à la création du webhook (commence par wsk_). Déclarez le webhook vers /api/webhooks/revolut avec les événements ORDER_COMPLETED et ORDER_AUTHORISED. Sans ce secret, les notifications sont refusées — un paiement abouti hors du navigateur resterait en attente.' },
            { key: 'revolut_currency', label: 'Devise encaissée', placeholder: 'EUR', type: 'text', required: true, isSecret: false, options: ['EUR', 'GBP', 'USD', 'CHF', 'PLN', 'RON', 'SEK', 'NOK', 'DKK'], helpText: 'Devise de votre compte Revolut Business. ⚠️ Revolut N’ENCAISSE PAS le franc CFA : une commande en XOF est convertie vers cette devise, frais de service compris, et le montant débité est affiché au client AVANT qu’il paie. Pour encaisser réellement du XOF, utilisez Paystack, Flutterwave, Kkiapay ou FedaPay.' },
        ],
    },
    {
        id: 'paystack',
        name: 'Paystack',
        description: 'Carte, Mobile Money et virement. Encaisse DIRECTEMENT en FCFA (XOF) : aucune conversion, contrairement à Revolut et PayPal.',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'P',
        docsUrl: 'https://dashboard.paystack.com/#/settings/developers',
        fields: [
            { key: 'paystack_secret_key', label: 'Clé secrète (secret key)', placeholder: 'sk_test_xxx... ou sk_live_xxx...', type: 'password', required: true, isSecret: true, helpText: 'Paystack → Settings → API Keys & Webhooks. Le mode test dépend de la CLÉ (sk_test_ ou sk_live_), pas d’une URL : il n’y a pas de sandbox séparée. Cette même clé sert à signer les webhooks — ne jamais l’exposer.' },
            { key: 'paystack_public_key', label: 'Clé publique (optionnelle)', placeholder: 'pk_test_xxx...', type: 'text', required: false, isSecret: false, helpText: 'Non utilisée par notre intégration : le paiement passe par la page hébergée Paystack. Renseignez-la seulement si vous ajoutez un jour le widget embarqué.' },
            { key: 'paystack_currency', label: 'Devise de repli', placeholder: 'XOF', type: 'text', required: true, isSecret: false, options: ['XOF', 'USD', 'NGN', 'GHS', 'ZAR', 'KES'], helpText: 'Paystack encaisse EN DIRECT : XOF, USD, NGN, GHS, ZAR, KES — franc CFA et dollar compris. ⚠️ Ni EUR ni GBP : une commande dans ces devises sera CONVERTIE vers celle choisie ici. Pour encaisser vraiment en euros ou en livres, passez par Flutterwave, Stripe ou Revolut.' },
        ],
    },
    {
        id: 'flutterwave',
        name: 'Flutterwave',
        description: 'Carte, Mobile Money et virement bancaire africain. Encaisse DIRECTEMENT en FCFA (XOF).',
        classes: 'bg-panel-badge border-panel-border text-panel-muted',
        icon: 'F',
        docsUrl: 'https://app.flutterwave.com/dashboard/settings/apis',
        fields: [
            { key: 'flutterwave_secret_key', label: 'Clé secrète (secret key)', placeholder: 'FLWSECK_TEST-xxx... ou FLWSECK-xxx...', type: 'password', required: true, isSecret: true, helpText: 'Flutterwave → Settings → API. Le mode test dépend de la CLÉ (FLWSECK_TEST-) : il n’y a pas d’URL séparée. Ne jamais l’exposer.' },
            { key: 'flutterwave_secret_hash', label: 'Secret hash (webhook)', placeholder: 'votre chaîne secrète', type: 'password', required: false, isSecret: true, helpText: 'Chaîne que VOUS choisissez dans Settings → Webhooks, puis recopiez ici. Déclarez le webhook vers /api/webhooks/flutterwave. Sans elle, les notifications sont refusées — un paiement abouti après fermeture de l’onglet resterait en attente.' },
            { key: 'flutterwave_currency', label: 'Devise de repli', placeholder: 'XOF', type: 'text', required: true, isSecret: false, options: ['XOF', 'EUR', 'USD', 'GBP', 'XAF', 'NGN', 'GHS', 'KES', 'UGX', 'TZS', 'ZAR'], helpText: 'Flutterwave est la passerelle la plus couvrante : elle encaisse EN DIRECT le XOF, l’EUR, l’USD et le GBP — vos quatre devises — sans aucune conversion. Ce réglage ne sert que si une commande arrive dans une devise absente de la liste.' },
        ],
    },
]



function PaymentSettingsContent() {
    const { t } = useTranslation();
    const [settings, setSettings] = useState<Record<string, string>>({})
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)
    const [error, setError] = useState('')
    const [visibleSecrets, setVisibleSecrets] = useState<Record<string, boolean>>({})
    const [testResults, setTestResults] = useState<Record<string, {
        status: 'idle' | 'testing' | 'success' | 'error'
        message?: string
    }>>({})

    // Load all payment settings from Supabase
    const loadSettings = useCallback(async () => {
        try {
            const { data, error: fetchError } = await supabase
                .from('settings')
                .select('key, value')
                .eq('category', 'payment')

            if (fetchError) throw fetchError

            const map: Record<string, string> = {}
            for (const item of data || []) {
                map[item.key] = item.value || ''
            }
            setSettings(map)
        } catch {
            setError('Impossible de charger les reglages')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { loadSettings() }, [loadSettings])

    const updateSetting = (key: string, value: string) => {
        setSettings(prev => ({ ...prev, [key]: value }))
        setSaved(false)
    }

    const toggleGateway = (gatewayId: string) => {
        const key = `${gatewayId}_enabled`
        const current = settings[key]
        updateSetting(key, current === 'true' ? 'false' : 'true')
    }

    const toggleSandbox = (gatewayId: string) => {
        const key = `${gatewayId}_sandbox`
        const current = settings[key]
        updateSetting(key, current === 'true' ? 'false' : 'true')
    }

    const isGatewayEnabled = (gatewayId: string) => settings[`${gatewayId}_enabled`] === 'true'
    const isSandbox = (gatewayId: string) => settings[`${gatewayId}_sandbox`] === 'true'

    const isGatewayConfigured = (gateway: GatewayConfig) => {
        return gateway.fields
            .filter(f => f.required)
            .every(f => settings[f.key] && settings[f.key].trim() !== '')
    }

    const toggleSecretVisibility = (key: string) => {
        setVisibleSecrets(prev => ({ ...prev, [key]: !prev[key] }))
    }

    // Test connectivity for a gateway
    const testGateway = async (gatewayId: string) => {
        setTestResults(prev => ({ ...prev, [gatewayId]: { status: 'testing' } }))

        try {
            const res = await fetch('/api/settings/payment/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ gateway: gatewayId, settings }),
            })
            const data = await res.json()
            setTestResults(prev => ({
                ...prev,
                [gatewayId]: {
                    status: data.success ? 'success' : 'error',
                    message: data.success ? data.message : data.error,
                },
            }))
        } catch (err) {
            setTestResults(prev => ({
                ...prev,
                [gatewayId]: { status: 'error', message: err instanceof Error ? err.message : 'Erreur réseau' },
            }))
        }

        // Reset after 8s
        setTimeout(() => {
            setTestResults(prev => ({ ...prev, [gatewayId]: { status: 'idle' } }))
        }, 8000)
    }

    // Save all settings to Supabase
    const saveAll = async () => {
        setSaving(true)
        setError('')
        setSaved(false)

        try {
            const entries = Object.entries(settings)
            for (const [key, value] of entries) {
                const { error: upsertError } = await supabase
                    .from('settings')
                    .upsert(
                        { key, value, category: 'payment' },
                        { onConflict: 'key' }
                    )
                if (upsertError) throw upsertError
            }

            setSaved(true)
            setTimeout(() => setSaved(false), 3000)
        } catch {
            setError('Erreçur lors de la sauvegarde')
        } finally {
            setSaving(false)
        }
    }

    // Count active gateways
    const activeCount = GATEWAYS.filter(g => isGatewayEnabled(g.id) && isGatewayConfigured(g)).length

    if (loading) {
        return (
            <div className="flex justify-center py-32">
                <Loader2 size={48} className="animate-spin text-panel-accent" />
            </div>
        )
    }

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* HEADER */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                <div className="flex items-center gap-4">
                    <Link href="/admin/settings">
                        <button type="button" className="p-3 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-heading transition-colors" title={t("Retour aux reglages")}>
                            <ArrowLeft size={18} />
                        </button>
                    </Link>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                            Configuration <span className=" text-panel-heading   "><T>paiement</T></span>
                        </h1>
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    {/* Status indicator */}
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-panel-surface border border-panel-border">
                        <div className={cn('w-2.5 h-2.5 rounded-full', activeCount > 0 ? 'bg-panel-ok ' : 'bg-gray-600')} />
                        <span className="text-xs font-medium text-panel-muted">
                            {activeCount} passerelle{activeCount > 1 ? 's' : ''} active{activeCount > 1 ? 's' : ''}
                        </span>
                    </div>

                    <Button
                        onClick={saveAll}
                        disabled={saving}
                        className={cn(
                            'h-14 px-8 rounded-2xl font-medium  gap-2 shadow-xl transition-colors',
                            saved
                                ? 'bg-panel-action text-panel-on-action'
                                : 'bg-panel-action text-panel-on-action hover:bg-panel-action-hover hover:text-panel-on-action'
                        )}
                    >
                        {saving ? <Loader2 size={18} className="animate-spin" /> :
                            saved ? <CheckCircle2 size={18} /> : <Save size={18} />}
                        {saved ? 'SAUVEGARDE' : 'TOUT SAUVEGARDER'}
                    </Button>
                </div>
            </div>

            {error && (
                <div className="p-4 rounded-xl bg-panel-surface border border-panel-border text-panel-retard text-sm font-medium flex items-center gap-2">
                    <AlertCircle size={18} /> {error}
                </div>
            )}

            {/* Gateways */}
            <div className="space-y-8">
                {GATEWAYS.map((gateway, gi) => {
                    const enabled = isGatewayEnabled(gateway.id)
                    const sandbox = isSandbox(gateway.id)
                    const configuréed = isGatewayConfigured(gateway)
                    const testResult = testResults[gateway.id] || { status: 'idle' }
                    const testStatus = testResult.status

                    return (
                        <motion.div
                            key={gateway.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: gi * 0.1 }}
                        >
                            <Card className={cn(
                                'bg-panel-surface border rounded-[2rem] overflow-hidden shadow-2xl transition-colors duration-500',
                                enabled
                                    ? 'border-panel-border'
                                    : 'border-panel-border opacity-60'
                            )}>
                                {/* Gateway header */}
                                <CardHeader className="p-8 border-b border-panel-border">
                                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                                        <div className="flex items-center gap-5">
                                            {/* Icon */}
                                            <div
                                                className={`w-16 h-16 rounded-2xl flex items-center justify-center text-3xl font-medium border ${gateway.classes}`}
                                            >
                                                {gateway.icon}
                                            </div>

                                            <div>
                                                <div className="flex items-center gap-3">
                                                    <h3 className="text-xl font-medium text-panel-heading font-heading">{gateway.name}</h3>

                                                    {/* Status badges */}
                                                    {enabled && configuréed && (
                                                        <span className={cn(
                                                            'px-2.5 py-1 rounded-full text-xs font-medium   border',
                                                            sandbox
                                                                ? 'bg-panel-badge text-panel-accent border-panel-border-strong'
                                                                : 'bg-panel-accent-soft text-panel-accent border-panel-border-strong'
                                                        )}>
                                                            {sandbox ? 'SANDBOX' : 'PRODUCTION'}
                                                        </span>
                                                    )}
                                                    {enabled && !configuréed && (
                                                        <span className="px-2.5 py-1 rounded-full text-xs font-medium   bg-panel-badge text-panel-retard border border-panel-border">
                                                            NON CONFIGURE
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-panel-muted mt-0.5">{gateway.description}</p>
                                            </div>
                                        </div>

                                        <div className="flex flex-col items-end gap-2">
                                            <div className="flex items-center gap-4">
                                            {/* Test button */}
                                            {enabled && configuréed && (
                                                <Button
                                                    onClick={() => testGateway(gateway.id)}
                                                    disabled={testStatus === 'testing'}
                                                    variant="outline"
                                                    className={cn(
                                                        'h-11 px-5 rounded-xl text-xs font-medium   border gap-2 transition-colors',
                                                        testStatus === 'success' ? 'border-panel-border-strong text-panel-accent' :
                                                            testStatus === 'error' ? 'border-panel-border text-panel-retard' :
                                                                'border-panel-border text-panel-muted'
                                                    )}
                                                >
                                                    {testStatus === 'testing' ? <Loader2 size={14} className="animate-spin" /> :
                                                        testStatus === 'success' ? <CheckCircle2 size={14} /> :
                                                            testStatus === 'error' ? <AlertCircle size={14} /> :
                                                                <Zap size={14} />}
                                                    {testStatus === 'testing' ? 'Test...' :
                                                        testStatus === 'success' ? 'Connecte' :
                                                            testStatus === 'error' ? 'Echec' :
                                                                'Tester'}
                                                </Button>
                                            )}

                                            {/* Enable/Disable toggle */}
                                            <button
                                                type="button"
                                                onClick={() => toggleGateway(gateway.id)}
                                                className="flex items-center gap-2 group"
                                                title={enabled ? 'Désactiver cette passerelle' : 'Activer cette passerelle'}
                                            >
                                                {enabled ? (
                                                    <ToggleRight size={40} className="text-panel-accent group-hover:text-panel-accent transition-colors" />
                                                ) : (
                                                    <ToggleLeft size={40} className="text-panel-faint group-hover:text-panel-muted transition-colors" />
                                                )}
                                                <span className={cn(
                                                    'text-xs font-medium  ',
                                                    enabled ? 'text-panel-accent' : 'text-panel-faint'
                                                )}>
                                                    {enabled ? 'Active' : 'Inactive'}
                                                </span>
                                            </button>
                                            </div>{/* end flex items-center gap-4 */}

                                            {/* Message résultat du test */}
                                            {testResult.message && testStatus !== 'idle' && testStatus !== 'testing' && (
                                                <p className={cn(
                                                    'text-xs font-medium max-w-[280px] text-right leading-snug',
                                                    testStatus === 'success' ? 'text-panel-accent' : 'text-panel-retard'
                                                )}>
                                                    {testResult.message}
                                                </p>
                                            )}
                                        </div>{/* end flex flex-col items-end gap-2 */}
                                    </div>
                                </CardHeader>

                                {/* Gateway body : only visible when enabled */}
                                {enabled && (
                                    <CardContent className="p-8 space-y-6">
                                        {/* Mode toggle: Sandbox / Production */}
                                        <div className="flex items-center justify-between p-5 rounded-xl bg-panel-surface border border-panel-border">
                                            <div className="flex items-center gap-3">
                                                {sandbox ? (
                                                    <TestTube2 size={20} className="text-panel-accent" />
                                                ) : (
                                                    <Rocket size={20} className="text-panel-accent" />
                                                )}
                                                <div>
                                                    <p className="text-sm font-medium text-panel-heading">
                                                        Mode {sandbox ? 'Sandbox (Test)' : 'Production (live)'}
                                                    </p>
                                                    <p className="text-xs text-panel-muted">
                                                        {sandbox
                                                            ? 'Les paiements ne sont pas reels. Utilisez les numeros de test du fournisseur.'
                                                            : 'Les paiements sont reels. Les clients seront debites.'}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => toggleSandbox(gateway.id)}
                                                className={cn(
                                                    'px-5 py-2.5 rounded-xl text-xs font-medium   border transition-colors',
                                                    sandbox
                                                        ? 'bg-panel-accent-soft text-panel-accent border-panel-border-strong hover:bg-panel-action-hover hover:text-panel-heading'
                                                        : 'bg-panel-badge text-panel-accent border-panel-border-strong hover:bg-panel-action-hover hover:text-panel-on-action'
                                                )}
                                            >
                                                {sandbox ? 'Passer en Production' : 'Passer en sandbox'}
                                            </button>
                                        </div>

                                        {/* API fields */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            {gateway.fields.map(field => (
                                                <div key={field.key} className={field.type === 'url' ? 'md:col-span-2' : ''}>
                                                    <div className="flex items-center justify-between mb-2">
                                                        <label htmlFor={field.key} className="text-xs font-medium text-panel-muted   flex items-center gap-1.5">
                                                            {field.isSecret ? <Key size={10} /> : <Globe size={10} />}
                                                            {field.label}
                                                            {field.required && <span className="text-panel-retard">*</span>}
                                                        </label>
                                                        {field.isSecret && (
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleSecretVisibility(field.key)}
                                                                className="text-panel-faint hover:text-panel-heading transition-colors"
                                                                title={visibleSecrets[field.key] ? 'Masquer' : 'Afficher'}
                                                            >
                                                                {visibleSecrets[field.key] ? <EyeOff size={14} /> : <Eye size={14} />}
                                                            </button>
                                                        )}
                                                    </div>
                                                    {/* UNE DEVISE NE SE TAPE PAS À LA MAIN.
                                                        En saisie libre, le champ pouvait être VIDÉ ou
                                                        recevoir « Euro », « xof » ou une faute de frappe :
                                                        la passerelle recevait alors un code qu'elle ne
                                                        connaît pas, et le paiement échouait sans cause
                                                        lisible. Une liste fermée rend l'erreur impossible
                                                        à commettre, et n'expose que les devises que CETTE
                                                        passerelle encaisse réellement. */}
                                                    {field.options ? (
                                                        <select
                                                            id={field.key}
                                                            value={settings[field.key] || field.options[0]}
                                                            onChange={e => updateSetting(field.key, e.target.value)}
                                                            className={cn(
                                                                'w-full bg-panel-surface border rounded-xl py-3.5 px-4 text-panel-heading text-sm font-mono focus:outline-none transition-colors',
                                                                settings[field.key] && settings[field.key].trim()
                                                                    ? 'border-panel-border-strong focus:border-panel-accent'
                                                                    : 'border-panel-border focus:border-panel-accent'
                                                            )}
                                                        >
                                                            {field.options.map(opt => (
                                                                <option key={opt} value={opt} className="bg-panel-surface">{opt}</option>
                                                            ))}
                                                        </select>
                                                    ) : (
                                                    <input
                                                        id={field.key}
                                                        type={field.isSecret && !visibleSecrets[field.key] ? 'password' : 'text'}
                                                        value={settings[field.key] || ''}
                                                        onChange={e => updateSetting(field.key, e.target.value)}
                                                        placeholder={field.placeholder}
                                                        className={cn(
                                                            'w-full bg-panel-surface border rounded-xl py-3.5 px-4 text-panel-heading text-sm font-mono focus:outline-none transition-colors',
                                                            settings[field.key] && settings[field.key].trim()
                                                                ? 'border-panel-border-strong focus:border-panel-accent'
                                                                : field.required
                                                                    ? 'border-panel-border focus:border-panel-border'
                                                                    : 'border-panel-border focus:border-panel-accent'
                                                        )}
                                                    />
                                                    )}
                                                    {field.helpText && (
                                                        <p className="text-xs text-panel-faint mt-1.5">{field.helpText}</p>
                                                    )}
                                                </div>
                                            ))}
                                        </div>

                                        {/* Configuration status */}
                                        <div className="flex items-center justify-between pt-4 border-t border-panel-border">
                                            <div className="flex items-center gap-2">
                                                {configuréed ? (
                                                    <>
                                                        <CheckCircle2 size={16} className="text-panel-accent" />
                                                        <span className="text-xs font-medium text-panel-accent"><T>Configuration complete</T></span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <AlertCircle size={16} className="text-panel-retard" />
                                                        <span className="text-xs font-medium text-panel-retard"><T>Champs obligatoires manquants</T></span>
                                                    </>
                                                )}
                                            </div>
                                            <a
                                                href={gateway.docsUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center gap-1.5 text-xs text-panel-muted hover:text-panel-accent transition-colors font-medium  "
                                            >
                                                Documentation <ExternalLink size={10} />
                                            </a>
                                        </div>
                                    </CardContent>
                                )}
                            </Card>
                        </motion.div>
                    )
                })}
            </div>

            {/* Security notice */}
            <div className="p-6 rounded-xl bg-panel-surface border border-panel-border flex items-start gap-4">
                <Shield size={24} className="text-panel-accent flex-shrink-0 mt-0.5" />
                <div>
                    <p className="text-sm font-medium text-panel-heading mb-1"><T>Sécurité des clés API</T></p>
                    <ul className="text-xs text-panel-muted space-y-1 leading-relaxed">
                        <li><T>Les cles privees et secretes ne sont jamais exposees au navigateur du client.</T></li>
                        <li><T>Toutes les vérifications de paiement sont effectuées côté serveur.</T></li>
                        <li><T>Utilisez le mode Sandbox pour tester avant de passer en Production.</T></li>
                        <li><T>Changez vos cles immediatement si vous suspectez une fuite.</T></li>
                    </ul>
                </div>
            </div>
        </div>
    )
}

export default function PaymentSettingsPage() {
    return (
        <RoleGuard allowedRoles={['superadmin']}>
            <PaymentSettingsContent />
        </RoleGuard>
    )
}
