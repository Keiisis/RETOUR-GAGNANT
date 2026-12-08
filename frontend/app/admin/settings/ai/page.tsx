'use client'

import { useTranslation, T } from '@/lib/translation';
import { useList, useUpdate } from '@refinedev/core'
import { useState, useEffect } from 'react'
import { Key, ChatText as MessageSquare, Sliders, FloppyDisk as Save, CircleNotch as Loader2, Eye, EyeSlash as EyeOff, Sparkle as Sparkles, CheckCircle as CheckCircle2, Warning as AlertTriangle, Cpu, Lightning as Zap } from '@phosphor-icons/react';
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const PROVIDERS = [
    {
        id: 'groq',
        name: 'Groq',
        logo: '',
        color: '#f97316',
        description: 'Ultra-rapide, Llama 3.3',
        models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.6-27b'],
    },
    {
        id: 'openai',
        name: 'OpenAI (GPT)',
        logo: '',
        color: '#10a37f',
        description: 'GPT-4o, GPT-4o-mini',
        models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
    },
    {
        id: 'anthropic',
        name: 'Claude AI',
        logo: '',
        color: '#d97706',
        description: 'Claude 3.5 Sonnet',
        models: ['claude-3-5-sonnet-20241022', 'claude-3-haiku-20240307', 'claude-3-opus-20240229'],
    },
    {
        id: 'google',
        name: 'Google Gemini',
        logo: '',
        color: '#4285f4',
        description: 'Gemini 2.0 Flash',
        models: ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash'],
    },
]

export default function AIConfigPage() {
    const { t } = useTranslation();
    const queryResult = useList({
        resource: 'ai_config',
        pagination: { pageSize: 1 },
        sorters: [{ field: 'id', order: 'desc' }],
    })

    const data = (queryResult as any).data || (queryResult as any).query?.data
    const isLoading = (queryResult as any).isLoading || (queryResult as any).query?.isLoading

    const { mutate: updateConfig } = useUpdate()

    const currentConfig = data?.data?.[0]

    const [form, setForm] = useState({
        provider: 'groq',
        api_key: '',
        model: 'openai/gpt-oss-120b',
        system_prompt: '',
        personality: '',
        tone: '',
        max_tokens: 400,
        temperature: 0.7,
    })

    const [showKey, setShowKey] = useState(false)
    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)
    const [testing, setTesting] = useState(false)
    const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

    useEffect(() => {
        if (currentConfig) {
            setForm({
                provider: currentConfig.provider || 'groq',
                api_key: currentConfig.api_key || '',
                model: currentConfig.model || 'openai/gpt-oss-120b',
                system_prompt: currentConfig.system_prompt || '',
                personality: currentConfig.personality || '',
                tone: currentConfig.tone || '',
                max_tokens: currentConfig.max_tokens || 400,
                temperature: parseFloat(currentConfig.temperature) || 0.7,
            })
        }
    }, [currentConfig])

    const selectedProvider = PROVIDERS.find((p) => p.id === form.provider)

    const handleSave = async () => {
        if (!currentConfig?.id) return
        setSaving(true)
        setTestResult(null)
        // « SAUVEGARDÉ » seulement après confirmation de la base (mutate n'est pas awaitable).
        updateConfig({
            resource: 'ai_config',
            id: currentConfig.id,
            values: {
                ...form,
                updated_at: new Date().toISOString(),
            },
        }, {
            onSuccess: () => {
                setSaved(true)
                setTimeout(() => setSaved(false), 3000)
            },
            onError: (err) => {
                setTestResult({ ok: false, message: `Sauvegarde impossible : ${err?.message || 'erreur inconnue'}` })
            },
            onSettled: () => setSaving(false),
        })
    }

    const handleTest = async () => {
        setTesting(true)
        setTestResult(null)
        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: [{ role: 'user', content: 'Bonjour, peux-tu me dire qui tu es en une phrase ?' }],
                    context: 'admin',
                }),
            })
            const data = await response.json()
            if (response.ok && data.reply) {
                setTestResult({ ok: true, message: data.reply })
            } else {
                setTestResult({ ok: false, message: data.reply || 'Erreur de connexion' })
            }
        } catch {
            setTestResult({ ok: false, message: 'Impossible de contacter l\'API' })
        } finally {
            setTesting(false)
        }
    }

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-32 space-y-4">
                <Loader2 className="animate-spin text-panel-accent" size={40} />
                <p className="text-panel-muted font-mono text-sm"><T>Chargement de la configuration IA...</T></p>
            </div>
        )
    }

    return (
        <div className="max-w-7xl mx-auto space-y-10 animate-in fade-in duration-700 pb-20">
            {/* Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                <div className="space-y-2">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        ASSISTANT <span className=" text-panel-heading   ">IA</span>
                    </h1>
                    <p className="text-panel-muted max-w-xl font-medium text-sm">
                        Configurez le cerveau IA, changez de provider, ajustez la personnalité et testez en temps réel.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <Button
                        onClick={handleTest}
                        disabled={testing}
                        variant="outline"
                        className="h-14 px-6 rounded-xl border-panel-border bg-panel-surface text-panel-muted font-medium text-xs   hover:bg-panel-hover"
                    >
                        {testing ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Zap size={16} className="mr-2" />}
                        TESTER L’IA
                    </Button>
                    <Button
                        onClick={handleSave}
                        disabled={saving}
                        className={cn(
                            'h-14 px-8 rounded-2xl font-medium  gap-2 shadow-xl transition-colors',
                            saved
                                ? 'bg-panel-action text-panel-on-action '
                                : 'bg-panel-action text-panel-on-action '
                        )}
                    >
                        {saving ? <Loader2 size={20} className="animate-spin" /> : saved ? <CheckCircle2 size={20} /> : <Save size={20} />}
                        {saved ? 'SAUVEGARDÉ !' : 'DÉPLOYER'}
                    </Button>
                </div>
            </div>

            {/* Test Result */}
            {testResult && (
                <Card className={cn(
                    'border rounded-xl p-6',
                    testResult.ok
                        ? 'bg-panel-accent-soft border-panel-border-strong'
                        : 'bg-panel-badge border-panel-border'
                )}>
                    <div className="flex items-start gap-4">
                        {testResult.ok ? (
                            <CheckCircle2 size={24} className="text-panel-accent shrink-0 mt-1" />
                        ) : (
                            <AlertTriangle size={24} className="text-panel-retard shrink-0 mt-1" />
                        )}
                        <div>
                            <h4 className={cn('font-medium text-sm mb-1', testResult.ok ? 'text-panel-accent' : 'text-panel-retard')}>
                                {testResult.ok ? 'IA Opérationnelle ' : 'Erreur de connexion'}
                            </h4>
                            <p className="text-panel-muted text-sm leading-relaxed">{testResult.message}</p>
                        </div>
                    </div>
                </Card>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-10">
                {/* Left: Provider + Config */}
                <div className="xl:col-span-8 space-y-8">
                    {/* Provider Selection */}
                    <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                        <h3 className="text-xl font-medium text-panel-heading font-heading mb-6 flex items-center gap-3">
                            <Cpu size={20} className="text-panel-accent" /> Fournisseur IA
                        </h3>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {PROVIDERS.map((provider) => (
                                <button
                                    key={provider.id}
                                    onClick={() => setForm((prev) => ({ ...prev, provider: provider.id, model: provider.models[0] }))}
                                    className={cn(
                                        'relative p-6 rounded-2xl border-2 transition-colors duration-300 text-left group',
                                        form.provider === provider.id
                                            ? 'border-panel-accent bg-panel-badge '
                                            : 'border-panel-border bg-panel-badge hover:border-panel-border-strong'
                                    )}
                                >
                                    <div className="text-3xl mb-3">{provider.logo}</div>
                                    <h4 className={cn(
                                        'font-medium text-sm mb-1 transition-colors',
                                        form.provider === provider.id ? 'text-panel-accent' : 'text-panel-heading'
                                    )}>
                                        {provider.name}
                                    </h4>
                                    <p className="text-xs text-panel-muted">{provider.description}</p>
                                    {form.provider === provider.id && (
                                        <div className="absolute top-3 right-3 w-3 h-3 rounded-full bg-panel-attente  " />
                                    )}
                                </button>
                            ))}
                        </div>
                    </Card>

                    {/* API Key + Model */}
                    <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                        <h3 className="text-xl font-medium text-panel-heading font-heading mb-6 flex items-center gap-3">
                            <Key size={20} className="text-panel-muted" /> Clé API & Modèle
                        </h3>
                        <div className="space-y-6">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted  ">
                                    Clé API {selectedProvider?.name}
                                </label>
                                <div className="relative">
                                    <input
                                        aria-label="Clé API"
                                        type={showKey ? 'text' : 'password'}
                                        value={form.api_key}
                                        onChange={(e) => setForm((prev) => ({ ...prev, api_key: e.target.value }))}
                                        placeholder={t("sk-... ou gsk_...")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 pr-14 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowKey((p) => !p)}
                                        aria-label={showKey ? 'Masquer la clé' : 'Afficher la clé'}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 text-panel-muted hover:text-panel-heading transition-colors"
                                    >
                                        {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted  ">
                                    Modèle IA
                                </label>
                                <select aria-label="Modèle IA"
                                    value={form.model}
                                    onChange={(e) => setForm((prev) => ({ ...prev, model: e.target.value }))}
                                    className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none appearance-none"
                                >
                                    {selectedProvider?.models.map((model) => (
                                        <option key={model} value={model}>{model}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted  ">
                                        Température : {form.temperature}
                                    </label>
                                    <input
                                        aria-label="Température"
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.1"
                                        value={form.temperature}
                                        onChange={(e) => setForm((prev) => ({ ...prev, temperature: parseFloat(e.target.value) }))}
                                        className="w-full accent-[#FCD116]"
                                    />
                                    <div className="flex justify-between text-xs text-panel-faint">
                                        <span><T>Précis</T></span>
                                        <span><T>Créatif</T></span>
                                    </div>
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted  ">
                                        Max Tokens
                                    </label>
                                    <input aria-label="Max Tokens"
                                        type="number"
                                        value={form.max_tokens}
                                        onChange={(e) => setForm((prev) => ({ ...prev, max_tokens: parseInt(e.target.value) || 400 }))}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-mono focus:outline-none"
                                    />
                                </div>
                            </div>
                        </div>
                    </Card>

                    {/* System Prompt */}
                    <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                        <h3 className="text-xl font-medium text-panel-heading font-heading mb-6 flex items-center gap-3">
                            <MessageSquare size={20} className="text-panel-accent" /> Prompt Système
                        </h3>
                        <div className="space-y-3">
                            <label className="text-xs font-medium text-panel-muted  ">
                                Instructions pour l’IA (comportement, connaissances, limites)
                            </label>
                            <textarea aria-label="Instructions pour l'IA (comportement, connaissances, limites)"
                                value={form.system_prompt}
                                onChange={(e) => setForm((prev) => ({ ...prev, system_prompt: e.target.value }))}
                                rows={16}
                                className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-5 px-6 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-accent transition-colors resize-none leading-relaxed"
                                placeholder={t("Décrivez le comportement de l'assistant...")}
                            />
                        </div>
                    </Card>
                </div>

                {/* Right: Personality + Preview */}
                <div className="xl:col-span-4 space-y-8">
                    <div className="sticky top-10 space-y-8">
                        {/* Status */}
                        <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                            <h4 className="text-lg font-medium text-panel-heading font-heading mb-4 flex items-center gap-2">
                                <Sparkles size={16} className="text-panel-accent" /> Statut Actuel
                            </h4>
                            <div className="space-y-4">
                                <div className="flex justify-between items-center bg-panel-badge p-4 rounded-2xl">
                                    <span className="text-xs font-medium text-panel-muted  "><T>Provider</T></span>
                                    <span className="text-sm font-medium text-panel-accent">{selectedProvider?.name}</span>
                                </div>
                                <div className="flex justify-between items-center bg-panel-badge p-4 rounded-2xl">
                                    <span className="text-xs font-medium text-panel-muted  "><T>Modèle</T></span>
                                    <span className="text-xs font-mono text-panel-heading">{form.model}</span>
                                </div>
                                <div className="flex justify-between items-center bg-panel-badge p-4 rounded-2xl">
                                    <span className="text-xs font-medium text-panel-muted  "><T>Clé API</T></span>
                                    <span className={cn(
                                        'text-xs font-medium first-letter:uppercase px-2 py-0.5 rounded-full',
                                        form.api_key ? 'text-panel-accent bg-panel-accent-soft' : 'text-panel-retard bg-panel-badge'
                                    )}>
                                        {form.api_key ? ' Configurée' : ' Manquante'}
                                    </span>
                                </div>
                            </div>
                        </Card>

                        {/* Personality */}
                        <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                            <h4 className="text-lg font-medium text-panel-heading font-heading mb-6 flex items-center gap-2">
                                <Sliders size={16} className="text-panel-muted" /> Personnalité
                            </h4>
                            <div className="space-y-5">
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted  ">
                                        Traits de Personnalité
                                    </label>
                                    <input aria-label="Traits de Personnalité"
                                        value={form.personality}
                                        onChange={(e) => setForm((prev) => ({ ...prev, personality: e.target.value }))}
                                        placeholder={t("Ex: Chaleureux, professionnel...")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm focus:outline-none"
                                    />
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted  ">
                                        Ton de Communication
                                    </label>
                                    <input aria-label="Ton de Communication"
                                        value={form.tone}
                                        onChange={(e) => setForm((prev) => ({ ...prev, tone: e.target.value }))}
                                        placeholder={t("Ex: Amical et informatif")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm focus:outline-none"
                                    />
                                </div>
                            </div>
                        </Card>

                        {/* Context Info */}
                        <Card className="bg-panel-surface border-panel-border-strong p-8 rounded-[2.5rem]">
                            <h4 className="text-sm font-medium text-panel-heading   mb-4"><T>Modes Contextuels</T></h4>
                            <div className="space-y-3 text-xs text-panel-muted">
                                <div className="flex gap-2 items-start">
                                    <span className="w-2 h-2 rounded-full bg-panel-ok mt-1.5 shrink-0" />
                                    <span><strong className="text-panel-heading"><T>Frontend</T></strong> <T>-Ton chaleureux, pas d&apos;infos confidentielles</T></span>
                                </div>
                                <div className="flex gap-2 items-start">
                                    <span className="w-2 h-2 rounded-full bg-panel-attente mt-1.5 shrink-0" />
                                    <span><strong className="text-panel-heading"><T>Agent</T></strong> <T>-Opérationnel, accès données, professionnel</T></span>
                                </div>
                                <div className="flex gap-2 items-start">
                                    <span className="w-2 h-2 rounded-full bg-panel-attente mt-1.5 shrink-0" />
                                    <span><strong className="text-panel-heading"><T>Admin</T></strong> <T>-Accès complet, analytique, exhaustif</T></span>
                                </div>
                            </div>
                        </Card>
                    </div>
                </div>
            </div>
        </div>
    )
}
