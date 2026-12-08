'use client'

import { useState, useEffect } from 'react'
import { forceRefreshRates } from '@/lib/currency'
import { ArrowLeft, ArrowClockwise as RefreshCw, FloppyDisk as Save, CurrencyDollar as DollarSign, CurrencyEur as Euro, Coins, Info, CheckCircle, Warning as AlertTriangle } from '@phosphor-icons/react';
import Link from 'next/link'

interface Currency {
    code: string
    name: string
    symbol: string
    exchange_rate_to_base: number
    is_base: boolean
    updated_at: string
}

export default function CurrencySettingsPage() {
    const [currencies, setCurrencies] = useState<Currency[]>([])
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    useEffect(() => {
        fetchCurrencies()
    }, [])

    const fetchCurrencies = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/settings/currency')
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data: Currency[] = await res.json()
            setCurrencies(data)
        } catch (err) {
            console.error('fetchCurrencies error:', err)
            setMessage({ type: 'error', text: 'Impossible de charger les devises depuis la base de données.' })
        }
        setLoading(false)
    }

    const handleRateChange = (code: string, newRate: string) => {
        setCurrencies(prev => prev.map(c =>
            c.code === code ? { ...c, exchange_rate_to_base: Number(newRate) } : c
        ))
    }

    const saveChanges = async () => {
        setSaving(true)
        setMessage(null)

        try {
            const updatable = currencies.filter(c => !c.is_base)
            const res = await fetch('/api/settings/currency', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updatable),
            })

            const json = await res.json()

            if (!res.ok || json.error) {
                setMessage({ type: 'error', text: json.error || 'Erreur lors de la sauvegarde.' })
                return
            }

            // Mettre à jour l'affichage avec les données confirmées par le serveur
            if (json.currencies) {
                setCurrencies(json.currencies)
            }

            // Invalider le cache client pour que les nouvelles conversions utilisent les nouveaux taux
            await forceRefreshRates()

            setMessage({ type: 'success', text: 'Taux de change mis à jour avec succès. Le cache a été rechargé.' })
            setTimeout(() => setMessage(null), 5000)
        } catch (err) {
            console.error('saveChanges error:', err)
            setMessage({ type: 'error', text: 'Erreur réseau lors de la sauvegarde.' })
        } finally {
            setSaving(false)
        }
    }

    const getIcon = (code: string) => {
        if (code === 'EUR') return <Euro size={20} className="text-panel-muted" />
        if (code === 'USD') return <DollarSign size={20} className="text-panel-accent" />
        if (code === 'GBP') return <DollarSign size={20} className="text-panel-muted" />
        return <Coins size={20} className="text-panel-accent" /> // XOF
    }

    return (
        <div className="space-y-6 max-w-4xl mx-auto pb-20">
            {/* Action Bar */}
            <div className="flex items-center justify-between bg-[var(--panel-surface)] p-4 rounded-xl border border-[var(--panel-border)] sticky top-4 z-40  shadow-xl">
                <div className="flex items-center gap-4">
                    <Link aria-label="Retour" href="/admin/settings" className="w-10 h-10 bg-[var(--panel-surface-alt)] border border-[var(--panel-border)] rounded-xl flex items-center justify-center text-[var(--panel-text-muted)] hover:text-[var(--panel-text-heading)] hover:bg-[var(--panel-surface-alt)] transition-colors">
                        <ArrowLeft size={18} />
                    </Link>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Devises et taux de change</h1>
                        <p className="text-panel-accent text-xs font-medium ">Moteur monétaire ERP</p>
                    </div>
                </div>

                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={fetchCurrencies}
                        disabled={loading}
                        title="Actualiser"
                        className="w-10 h-10 bg-[var(--panel-surface-alt)] rounded-xl flex items-center justify-center text-[var(--panel-text-muted)] hover:text-[var(--panel-text-heading)] transition-colors"
                    >
                        <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
                    </button>
                    <button
                        type="button"
                        onClick={saveChanges}
                        disabled={saving || loading}
                        className="bg-panel-action hover:bg-panel-action-hover text-panel-on-action px-5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
                    >
                        {saving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
                        {saving ? 'Sauvegarde...' : 'Enregistrer les taux'}
                    </button>
                </div>
            </div>

            {/* Message de retour */}
            {message && (
                <div className={`p-4 rounded-xl text-sm font-medium flex items-center gap-3 ${
                    message.type === 'success'
                        ? 'bg-panel-accent-soft text-panel-accent border border-panel-border-strong'
                        : 'bg-panel-badge text-panel-retard border border-panel-border'
                }`}>
                    {message.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
                    {message.text}
                </div>
            )}

            <div className="bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-xl p-6 md:p-8 shadow-xl">
                <div className="mb-8 p-4 bg-panel-surface border border-panel-border rounded-xl flex items-start gap-3">
                    <Info size={20} className="text-panel-muted flex-shrink-0 mt-0.5" />
                    <div className="text-sm text-panel-muted">
                        <p className="font-medium mb-1">Comment fonctionnent les devises ?</p>
                        <p className="leading-relaxed">
                            Le <strong>Franc CFA (XOF)</strong> est la devise de référence (base = 1.0).
                            Modifiez un taux ici pour l&apos;appliquer instantanément à tous les paiements.
                            La sauvegarde recharge le cache de conversion automatiquement.
                        </p>
                    </div>
                </div>

                {loading ? (
                    <div className="h-40 flex items-center justify-center">
                        <RefreshCw size={24} className="animate-spin text-panel-accent" />
                    </div>
                ) : currencies.length === 0 ? (
                    <div className="h-40 flex flex-col items-center justify-center gap-3 text-[var(--panel-text-muted)]">
                        <AlertTriangle size={28} />
                        <p className="text-sm">Aucune devise trouvée en base de données.</p>
                        <p className="text-xs">Vérifiez que la table <code className="font-mono bg-[var(--panel-surface-alt)] px-1 rounded">currencies</code> existe dans Supabase.</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {currencies.map((currency) => (
                            <div
                                key={currency.code}
                                className={`flex flex-col md:flex-row md:items-center justify-between p-5 rounded-xl border gap-4 ${
                                    currency.is_base
                                        ? 'bg-panel-accent-soft border-panel-border-strong'
                                        : 'bg-[var(--panel-surface-alt)] border-[var(--panel-border)]'
                                }`}
                            >
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-[var(--panel-surface-alt)] flex items-center justify-center border border-[var(--panel-border)]">
                                        {getIcon(currency.code)}
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="text-lg font-medium text-[var(--panel-text-heading)]">{currency.code}</h3>
                                            <span className="text-xs bg-[var(--panel-surface-alt)] text-panel-text px-2 py-0.5 rounded-full font-mono">{currency.symbol}</span>
                                            {currency.is_base && (
                                                <span className="text-xs font-medium bg-panel-accent-soft text-panel-accent px-2 py-0.5 rounded-full   border border-panel-border-strong">Devise de base</span>
                                            )}
                                        </div>
                                        <p className="text-[var(--panel-text-muted)] text-sm mt-0.5">{currency.name}</p>
                                        <p className="text-xs text-[var(--panel-text-muted)] mt-1">
                                            Dernière maj: {new Date(currency.updated_at).toLocaleString('fr-FR')}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    <div className="text-sm text-[var(--panel-text-muted)] font-mono whitespace-nowrap">1 {currency.code} =</div>
                                    <div className="relative w-36">
                                        <input
                                            type="number"
                                            step="0.001"
                                            min="0.001"
                                            title={`Taux de change pour ${currency.code}`}
                                            aria-label={`Taux de change pour ${currency.code}`}
                                            value={currency.exchange_rate_to_base}
                                            onChange={(e) => handleRateChange(currency.code, e.target.value)}
                                            disabled={currency.is_base}
                                            className={`w-full bg-panel-bg border border-[var(--panel-border)] rounded-lg px-3 py-2 text-[var(--panel-text-heading)] font-mono text-right focus:outline-none focus:border-panel-accent transition-colors pr-12 ${
                                                currency.is_base ? 'opacity-50 cursor-not-allowed' : 'hover:border-panel-border-strong'
                                            }`}
                                        />
                                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--panel-text-muted)] text-xs font-medium">
                                            XOF
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
