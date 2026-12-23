'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { FloppyDisk as Save, CircleNotch as Loader2, Plus, Trash as Trash2, CurrencyDollar as DollarSign, FileText, Globe as Globe2, CheckCircle as CheckCircle2, ArrowLeft, CreditCard, Info } from '@phosphor-icons/react';
import Link from 'next/link'

interface RequiredDoc {
    label: string
    multi: boolean
    hint?: string
}

interface FormSettings {
    amount: number
    currency: string
    payment_description: string
    required_documents: RequiredDoc[]
    recherche_ancestrale_amount?: number
    recherche_ancestrale_currency?: string
}

const CURRENCIES = [
    { code: 'XOF', label: 'Franc CFA (XOF)' },
    { code: 'USD', label: 'Dollar US (USD)' },
    { code: 'EUR', label: 'Euro (EUR)' },
    { code: 'GBP', label: 'Livre sterling (GBP)' },
    { code: 'CAD', label: 'Dollar canadien (CAD)' },
    { code: 'BRL', label: 'Réal brésilien (BRL)' },
]

const IC = 'w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent focus:ring-1 focus:ring-panel-accent-soft placeholder:text-panel-faint transition-colors'
const LC = 'text-xs font-medium text-panel-muted mb-1.5 block'

export default function NationaliteSettingsPage() {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)
    const [erreurSauvegarde, setErreurSauvegarde] = useState('')
    // Contenu complet chargé : les clés que cette page n'édite pas (ex. `doc_slots`,
    // lu par le formulaire) doivent survivre à l'enregistrement.
    const contenuInitialRef = useRef<Record<string, unknown>>({})
    const [sectionId, setSectionId] = useState<string | null>(null)

    // 0 : aucun tarif enregistré, le champ reste vide.
    const [amount, setAmount] = useState(0)
    const [currency, setCurrency] = useState('USD')
    // Forfait recherche ancestrale (complément payant, mobile + web).
    const [rechercheAmount, setRechercheAmount] = useState(0)
    const [rechercheCurrency, setRechercheCurrency] = useState('EUR')
    const [paymentDescription, setPaymentDescription] = useState('')
    const [requiredDocs, setRequiredDocs] = useState<RequiredDoc[]>([])

    // New document fields
    const [newDocLabel, setNewDocLabel] = useState('')
    const [newDocMulti, setNewDocMulti] = useState(false)
    const [newDocHint, setNewDocHint] = useState('')

    useEffect(() => {
        const load = async () => {
            const { data } = await supabase
                .from('page_sections')
                .select('*')
                .eq('page', 'nationalite')
                .eq('section_key', 'form_settings')
                .single()

            if (data) {
                setSectionId(data.id)
                const c = data.content as FormSettings
                contenuInitialRef.current = (data.content || {}) as Record<string, unknown>
                setAmount(c.amount || 0)
                setCurrency(c.currency || 'USD')
                setRechercheAmount(c.recherche_ancestrale_amount || 0)
                setRechercheCurrency(c.recherche_ancestrale_currency || 'EUR')
                setPaymentDescription(c.payment_description || '')
                setRequiredDocs(c.required_documents || [])
            }
            setLoading(false)
        }
        load()
    }, [])

    const handleSave = async () => {
        setErreurSauvegarde('')
        /* Garde-fou : un champ vidé donnait Number('') = 0, accepté — le
           formulaire public aurait encaissé 0. */
        if (!(Number(amount) > 0)) { setErreurSauvegarde('Le tarif de la demande doit être supérieur à 0.'); return }
        if (!(Number(rechercheAmount) > 0)) { setErreurSauvegarde('Le tarif de la recherche ancestrale doit être supérieur à 0.'); return }
        setSaving(true)
        setSaved(false)

        const content = {
            ...contenuInitialRef.current,
            amount,
            currency,
            recherche_ancestrale_amount: rechercheAmount,
            recherche_ancestrale_currency: rechercheCurrency,
            payment_description: paymentDescription,
            required_documents: requiredDocs,
        }

        let erreur: string | null = null
        if (sectionId) {
            const { data: maj, error } = await supabase
                .from('page_sections')
                .update({
                    content,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', sectionId)
                .select('id')
            // 0 ligne sans erreur = refus silencieux des règles d'accès.
            erreur = error?.message || (!maj?.length ? 'Enregistrement refusé (droits insuffisants).' : null)
        } else {
            const { data, error } = await supabase
                .from('page_sections')
                .insert({
                    page: 'nationalite',
                    section_key: 'form_settings',
                    title: 'Paramètres du formulaire de nationalité',
                    content,
                    sort_order: 1,
                    is_active: true,
                })
                .select()
                .single()
            if (data) setSectionId(data.id)
            erreur = error?.message || null
        }

        setSaving(false)
        if (erreur) { setErreurSauvegarde(erreur); return }
        contenuInitialRef.current = content as Record<string, unknown>
        setSaved(true)
        setTimeout(() => setSaved(false), 3000)
    }

    const addDocument = () => {
        if (!newDocLabel.trim()) return
        setRequiredDocs(prev => [...prev, {
            label: newDocLabel.trim(),
            multi: newDocMulti,
            hint: newDocHint.trim() || undefined,
        }])
        setNewDocLabel('')
        setNewDocMulti(false)
        setNewDocHint('')
    }

    const removeDocument = (index: number) => {
        setRequiredDocs(prev => prev.filter((_, i) => i !== index))
    }

    const updateDocLabel = (index: number, label: string) => {
        setRequiredDocs(prev => prev.map((d, i) => i === index ? { ...d, label } : d))
    }

    const toggleDocMulti = (index: number) => {
        setRequiredDocs(prev => prev.map((d, i) => i === index ? { ...d, multi: !d.multi } : d))
    }

    if (loading) {
        return (
            <div className="flex justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-panel-accent" />
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-panel-surface py-8 px-4">
            <div className="max-w-3xl mx-auto space-y-8">

                {/* Header */}
                <div className="flex items-center justify-between flex-wrap gap-4">
                    <div>
                        <Link
                            href="/admin/nationalite"
                            className="text-xs text-panel-muted hover:text-panel-heading flex items-center gap-1.5 mb-2 transition-colors"
                        >
                            <ArrowLeft size={12} /> Retour aux demandes
                        </Link>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading flex items-center gap-3"> Paramètres du formulaire
                        </h1>
                        <p className="text-xs text-panel-muted mt-1">
                            Configurez le montant, la devise et les documents requis pour le formulaire de nationalité.
                        </p>
                    </div>
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="bg-panel-action      text-panel-on-action font-medium text-sm px-6 py-3 rounded-xl transition-colors flex items-center gap-2  disabled:opacity-50"
                    >
                        {saving ? <Loader2 size={16} className="animate-spin" /> : saved ? <CheckCircle2 size={16} /> : <Save size={16} />}
                        {saving ? 'Enregistrement...' : saved ? 'Enregistré !' : 'Enregistrer'}
                    </button>
                </div>

                {erreurSauvegarde && (
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-4">
                        <p className="text-sm text-panel-retard font-medium">{erreurSauvegarde}</p>
                    </div>
                )}

                {saved && (
                    <div className="bg-panel-accent-soft border border-panel-border-strong rounded-xl p-4 flex items-center gap-3">
                        <CheckCircle2 size={18} className="text-panel-accent" />
                        <p className="text-sm text-panel-accent font-medium"><T>Paramètres enregistrés avec succès. Les changements sont immédiatement appliqués.</T></p>
                    </div>
                )}

                {/* ═══ SECTION 1: Tarification ═══ */}
                <div className="bg-panel-surface border border-panel-border rounded-xl p-6 space-y-5">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 rounded-xl bg-panel-badge border border-panel-border-strong flex items-center justify-center">
                            <DollarSign size={20} className="text-panel-accent" />
                        </div>
                        <div>
                            <h2 className="text-lg font-medium text-panel-heading"><T>Tarification</T></h2>
                            <p className="text-xs text-panel-muted   font-medium"><T>Montant et devise des frais de dossier</T></p>
                                <p className="text-xs text-panel-accent font-medium mt-1"><T>Depuis l’agrément, la demande de nationalité est gratuite : ce montant n’est plus affiché ni demandé aux clients. Il ne sert qu’aux dossiers saisis à la main avec un règlement.</T></p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className={LC}>
                                Montant des frais de dossier <span className="text-panel-retard">*</span>
                            </label>
                            <div className="relative">
                                <input aria-label="Montant des frais de dossier"
                                    type="number"
                                    value={amount || ''}
                                    onChange={e => setAmount(Number(e.target.value))}
                                    min={0}
                                    step={1}
                                    className={IC}
                                />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-panel-muted">{currency}</span>
                            </div>
                            {!amount && <p className="text-xs text-panel-retard mt-1.5"><T>Non enregistré : saisissez un tarif puis enregistrez.</T></p>}
                            <p className="text-xs text-panel-faint mt-1.5 flex items-center gap-1">
                                <Info size={10} /> Ce montant sera affiché et facturé au demandeur.
                            </p>
                        </div>

                        <div>
                            <label className={LC}>
                                Devise <span className="text-panel-retard">*</span>
                            </label>
                            <select aria-label="Devise"
                                title={t("Devise")}
                                value={currency}
                                onChange={e => setCurrency(e.target.value)}
                                className={IC}
                            >
                                {CURRENCIES.map(c => (
                                    <option key={c.code} value={c.code}>{c.label}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Forfait recherche ancestrale (complément) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 mt-2 border-t border-panel-border">
                        <div>
                            <label className={LC}>
                                Forfait recherche ancestrale <span className="text-panel-retard">*</span>
                            </label>
                            <div className="relative">
                                <input aria-label="Forfait recherche ancestrale"
                                    type="number"
                                    value={rechercheAmount || ''}
                                    onChange={e => setRechercheAmount(Number(e.target.value))}
                                    min={0}
                                    step={1}
                                    className={IC}
                                />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-panel-muted">{rechercheCurrency}</span>
                            </div>
                            {!rechercheAmount && <p className="text-xs text-panel-retard mt-1.5"><T>Non enregistré : saisissez un tarif puis enregistrez.</T></p>}
                            <p className="text-xs text-panel-faint mt-1.5 flex items-center gap-1">
                                <Info size={10} /> Proposé au client (app + site) quand des pièces d&apos;ancêtres manquent.
                            </p>
                        </div>
                        <div>
                            <label className={LC}>
                                Devise <span className="text-panel-retard">*</span>
                            </label>
                            <select aria-label="Devise"
                                title={t("Devise recherche ancestrale")}
                                value={rechercheCurrency}
                                onChange={e => setRechercheCurrency(e.target.value)}
                                className={IC}
                            >
                                {CURRENCIES.map(c => (
                                    <option key={c.code} value={c.code}>{c.label}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className={LC}><T>Description du paiement</T></label>
                        <input aria-label="Description du paiement"
                            type="text"
                            value={paymentDescription}
                            onChange={e => setPaymentDescription(e.target.value)}
                            className={IC}
                            placeholder={t("Frais de traitement de dossier de reconnaissance de nationalité béninoise")}
                        />
                        <p className="text-xs text-panel-faint mt-1.5 flex items-center gap-1">
                            <Info size={10} /> Affiché lors du paiement (passerelle).
                        </p>
                    </div>

                    {/* Quick preview */}
                    <div className="   border border-panel-border-strong rounded-xl p-5 text-center">
                        <p className="text-xs text-panel-muted   font-medium mb-1"><T>Aperçu du montant affiché</T></p>
                        <p className="text-3xl font-medium text-panel-heading">
                            {amount ? `${amount.toLocaleString('fr-FR')} ${currency}` : '—'}
                        </p>
                    </div>
                </div>

                {/* ═══ SECTION 2: Documents requis ═══ */}
                <div className="bg-panel-surface border border-panel-border rounded-xl p-6 space-y-5">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 rounded-xl bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center">
                            <FileText size={20} className="text-panel-accent" />
                        </div>
                        <div>
                            <h2 className="text-lg font-medium text-panel-heading"><T>Documents requis</T></h2>
                            <p className="text-xs text-panel-muted   font-medium">
                                Pièces jointes demandées au candidat ({requiredDocs.length})
                            </p>
                        </div>
                    </div>

                    {/* List of existing documents */}
                    <div className="space-y-2">
                        {requiredDocs.map((doc, i) => (
                            <div
                                key={i}
                                className="flex items-center gap-3 bg-panel-surface border border-panel-border rounded-xl p-4 group hover:border-panel-border-strong transition-colors"
                            >
                                <div className="w-8 h-8 rounded-lg bg-panel-accent-soft flex items-center justify-center text-panel-accent text-xs font-medium shrink-0">
                                    {i + 1}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <input
                                        type="text"
                                        value={doc.label}
                                        onChange={e => updateDocLabel(i, e.target.value)}
                                        className="bg-transparent text-panel-heading text-sm font-medium w-full focus:outline-none border-b border-transparent focus:border-panel-accent pb-0.5"
                                    />
                                    {doc.hint && (
                                        <p className="text-xs text-panel-faint mt-0.5">{doc.hint}</p>
                                    )}
                                </div>
                                <button
                                    onClick={() => toggleDocMulti(i)}
                                    className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors shrink-0 ${doc.multi
                                        ? 'bg-panel-badge text-panel-muted border border-panel-border'
                                        : 'bg-panel-badge text-panel-muted border border-panel-border'
                                        }`}
                                >
                                    {doc.multi ? 'Multi-fichier ' : 'Un seul'}
                                </button>
                                <button
                                    title={t("Supprimer ce document")}
                                    onClick={() => removeDocument(i)}
                                    className="p-2 text-panel-retard hover:text-panel-retard hover:bg-panel-hover rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        ))}
                    </div>

                    {/* Add new document */}
                    <div className="bg-panel-surface border border-dashed border-panel-border rounded-xl p-5 space-y-3">
                        <p className="text-xs font-medium text-panel-muted flex items-center gap-2">
                            <Plus size={14} className="text-panel-accent" /> Ajouter un document requis
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <label className={LC}><T>Nom du document</T></label>
                                <input aria-label="Nom du document"
                                    type="text"
                                    value={newDocLabel}
                                    onChange={e => setNewDocLabel(e.target.value)}
                                    className={IC}
                                    placeholder={t("Ex: Acte de naissance")}
                                    onKeyDown={e => e.key === 'Enter' && addDocument()}
                                />
                            </div>
                            <div>
                                <label className={LC}><T>Indice / aide (optionnel)</T></label>
                                <input aria-label="Indice / aide (optionnel)"
                                    type="text"
                                    value={newDocHint}
                                    onChange={e => setNewDocHint(e.target.value)}
                                    className={IC}
                                    placeholder={t("Ex: Vous pouvez charger plusieurs fichiers")}
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    title={t("Autoriser multi-fichier")}
                                    type="checkbox"
                                    checked={newDocMulti}
                                    onChange={e => setNewDocMulti(e.target.checked)}
                                    className="w-4 h-4 accent-emerald-500"
                                />
                                <span className="text-xs text-panel-muted"><T>Autoriser plusieurs fichiers</T></span>
                            </label>
                            <button
                                onClick={addDocument}
                                disabled={!newDocLabel.trim()}
                                className="bg-panel-accent-soft text-panel-accent hover:bg-panel-hover font-medium text-xs px-4 py-2 rounded-xl flex items-center gap-2 disabled:opacity-30 transition-colors"
                            >
                                <Plus size={14} /> Ajouter
                            </button>
                        </div>
                    </div>
                </div>

                {/* ═══ INFO ═══ */}
                <div className="bg-panel-surface border border-panel-border rounded-xl p-5 flex items-start gap-4">
                    <Globe2 size={20} className="text-panel-muted shrink-0 mt-0.5" />
                    <div className="text-xs text-panel-muted space-y-1">
                        <p className="font-medium text-panel-muted"><T>Comment ça fonctionne ?</T></p>
                        <p><T>Le montant et la devise sont affichés au demandeur dans le formulaire de nationalité. Le paiement est ensuite effectué via les passerelles activées (Kkiapay, FedaPay, Zeyow).</T></p>
                        <p><T>Les documents listés ci-dessus sont obligatoires : le demandeur ne pourra pas passer à l&apos;étape suivante sans les avoir tous fournis.</T></p>
                        <p className="flex items-center gap-2 mt-2">
                            <CreditCard size={12} className="text-panel-muted" />
                            <Link href="/admin/settings/payment" className="inline-flex items-center min-h-11 text-panel-muted hover:underline font-medium">
                                Configurer les passerelles de paiement →
                            </Link>
                        </p>
                    </div>
                </div>

                {/* Bottom save button */}
                <div className="flex justify-end">
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="bg-panel-action      text-panel-on-action font-medium text-sm px-8 py-3 rounded-xl transition-colors flex items-center gap-2  disabled:opacity-50"
                    >
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        {saving ? 'Enregistrement...' : 'Enregistrer les paramètres'}
                    </button>
                </div>
            </div>
        </div>
    )
}
