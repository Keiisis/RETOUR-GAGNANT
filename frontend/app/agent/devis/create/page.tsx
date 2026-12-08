'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { FileText, Plus, Trash as Trash2, CircleNotch as Loader2, PaperPlaneTilt as Send, FloppyDisk as Save, ArrowLeft, Calculator, Receipt, User, Eye } from '@phosphor-icons/react';
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { convertFromBaseSync, getCurrentRates, type CurrencyCode } from '@/lib/currency'
import { TVA_RATE } from '@/lib/tax'
import DescriptionEditeur from '@/components/shared/DescriptionEditeur'
import DescriptionLignes from '@/components/shared/DescriptionLignes'
import { normaliserDescription } from '@/lib/description-lignes'
import ChoixLangueDocument from '@/components/shared/ChoixLangueDocument'
import type { LangueDoc } from '@/lib/document-langues'
import { annoncer } from '@/components/panel/Retours'

interface DevisItem {
    description: string
    quantity: number
    unit_price: number
    unit_cost: number
    tva: number
}

const defaultConditions = `• Validité : 30 jours à compter de la date d'émission
• Paiement : 50% à la commande, solde à la livraison
• Les tarifs sont exprimés en FCFA (XOF)
• TVA applicable selon la législation béninoise en vigueur`

export default function AgentCreateDocumentPage() {
    const router = useRouter()
    const [saving, setSaving] = useState(false)
    const [langueClient, setLangueClient] = useState<LangueDoc>('fr')
    const [showPreview, setShowPreview] = useState(false)
    const [formType, setFormType] = useState<'devis' | 'facture'>('devis')
    const [currency, setCurrency] = useState<'XOF' | 'EUR' | 'USD'>('XOF')

    const [clientNom, setClientNom] = useState('')
    const [clientPrenom, setClientPrenom] = useState('')
    const [clientEmail, setClientEmail] = useState('')
    const [clientPhone, setClientPhone] = useState('')
    const [clientAdresse, setClientAdresse] = useState('')

    const [items, setItems] = useState<DevisItem[]>([{ description: '', quantity: 1, unit_price: 0, unit_cost: 0, tva: TVA_RATE }])
    const [remise, setRemise] = useState(0)
    const [notes, setNotes] = useState('')
    const [conditions, setConditions] = useState(defaultConditions)
    const [validite, setValidite] = useState('30 jours')
    const [rates, setRates] = useState<Record<string, number>>(getCurrentRates())

    const [services, setServices] = useState<{ id: string, title: string, base_price: number, cost_price: number }[]>([])

    useEffect(() => {
        const fetchServices = async () => {
            const { data } = await supabase.from('inventory_items').select('id, title, base_price, cost_price').eq('is_published', true)
            if (data) setServices(data as { id: string, title: string, base_price: number, cost_price: number }[])
            setRates(getCurrentRates())
        }
        fetchServices()
    }, [])

    const generateNumero = (type: 'devis' | 'facture') => {
        const prefix = type === 'devis' ? 'DEV' : 'FAC'
        const date = new Date()
        const yr = date.getFullYear()
        const mn = String(date.getMonth() + 1).padStart(2, '0')
        const rand = String(Math.floor(Math.random() * 9999)).padStart(4, '0')
        return `${prefix}-${yr}${mn}-${rand}`
    }

    const sousTotal = items.reduce((sum, it) => sum + (it.quantity * it.unit_price), 0)
    const totalTVA = items.reduce((sum, it) => sum + (it.quantity * it.unit_price * it.tva / 100), 0)
    const totalFinal = sousTotal + totalTVA - remise
    const totalCost = items.reduce((sum, it) => sum + (it.quantity * (it.unit_cost || 0)), 0)
    const margeNette = totalFinal - totalCost

    const addItem = () => setItems(prev => [...prev, { description: '', quantity: 1, unit_price: 0, unit_cost: 0, tva: TVA_RATE }])
    const removeItem = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i))
    const updateItem = (i: number, field: keyof DevisItem, value: string | number) => {
        setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: value } : it))
    }

    const handleProductSelect = (i: number, title: string) => {
        const service = services.find(s => s.title === title)
        if (service) {
            const convertedPrice = convertFromBaseSync(service.base_price, currency as CurrencyCode)
            const convertedCost = convertFromBaseSync(service.cost_price, currency as CurrencyCode)
            setItems(prev => prev.map((it, idx) => idx === i ? {
                ...it,
                description: service.title,
                unit_price: convertedPrice,
                unit_cost: convertedCost
            } : it))
        } else {
            updateItem(i, 'description', title)
        }
    }

    const handleSave = async (status: string = 'brouillon') => {
        if (!clientNom.trim() || items.length === 0 || !items[0].description) {
            annoncer('Veuillez remplir le nom du client et au moins un service.')
            return
        }
        setSaving(true)

        // Récupérer l'ID de l'agent via le client browser (auth uniquement, pas de table users)
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            annoncer('Session expirée. Veuillez vous reconnecter.')
            setSaving(false)
            return
        }

        const currentRate = rates[currency] || 1

        // Passer par l'API server-side (service_role) pour éviter l'erreur RLS "permission denied for table users"
        const res = await fetch('/api/agent/devis', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                agent_id: user.id,
                type: formType,
                numero: generateNumero(formType),
                client_nom: clientNom,
                client_prenom: clientPrenom,
                client_email: clientEmail,
                client_phone: clientPhone,
                client_adresse: clientAdresse,
                currency,
                exchange_rate_applied: currentRate,
                items: items.map(it => ({
                    description: normaliserDescription(it.description),
                    quantity: it.quantity,
                    unit_price: it.unit_price,
                    tva: it.tva,
                    unit_cost: it.unit_cost,
                })),
                sous_total: (currency === 'XOF') ? Math.round(sousTotal) : Math.round(sousTotal * 100) / 100,
                total_tva: (currency === 'XOF') ? Math.round(totalTVA) : Math.round(totalTVA * 100) / 100,
                remise: (currency === 'XOF') ? Math.round(remise) : Math.round(remise * 100) / 100,
                total: ((currency === 'XOF') ? Math.round(sousTotal) : Math.round(sousTotal * 100) / 100) +
                       ((currency === 'XOF') ? Math.round(totalTVA) : Math.round(totalTVA * 100) / 100) -
                       ((currency === 'XOF') ? Math.round(remise) : Math.round(remise * 100) / 100),
                status,
                notes,
                conditions,
                validite,
            }),
        }).catch(() => null)

        if (!res) {
            annoncer('Réseau indisponible : document non enregistré. Réessayez.')
            setSaving(false)
            return
        }

        // Réponse non-JSON (page d'erreur, WAF) : le bouton restait bloqué sur « Enregistrement… ».
        const result = await res.json().catch(() => ({ error: `Réponse inattendue du serveur (HTTP ${res.status})` }))

        if (!res.ok) {
            console.error('Erreur création devis:', result)
            annoncer(`Erreur (${result.code || res.status}) : ${result.error}\n\nDetails: ${result.details ?? null}`)
            setSaving(false)
        } else {
            // Client non francophone : le document s'ouvre sur sa traduction, à relire avant envoi.
            router.push(langueClient !== 'fr' && result.id ? `/agent/devis?ouvrir=${result.id}&langue=${langueClient}` : '/agent/devis')
        }
    }

    return (
        <div className="space-y-6 max-w-5xl mx-auto pb-20">
            {/* Header */}
            <div className="flex items-center gap-4">
                <Link href="/agent/devis" aria-label="Retour aux devis" className="w-10 h-10 bg-panel-badge border border-panel-border rounded-xl flex items-center justify-center text-panel-muted hover:text-panel-heading transition-colors">
                    <ArrowLeft size={18} />
                </Link>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Nouveau document</h1>
                    <p className="text-panel-muted text-sm mt-1">Générez un devis pro-forma ou une facture officielle pour Return Gagnant.</p>
                </div>
            </div>

            <div className="bg-panel-surface border border-panel-border rounded-xl p-6 shadow-xl">
                {/* Type & Config */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8 border-b border-panel-border pb-8">
                    <div>
                        <label className="block text-xs font-medium text-panel-muted   mb-3">Type de document</label>
                        <div className="flex gap-2 p-1 bg-panel-surface border border-panel-border rounded-xl">
                            {(['devis', 'facture'] as const).map(t => (
                                <button key={t} type="button" onClick={() => setFormType(t)} className={`flex-1 py-3 px-4 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 ${formType === t ? (t === 'devis' ? 'bg-panel-badge text-panel-muted shadow-md' : 'bg-panel-accent-soft text-panel-accent shadow-md') : 'text-panel-muted hover:text-panel-heading hover:bg-panel-hover'}`}>
                                    {t === 'devis' ? <FileText size={16} /> : <Receipt size={16} />}
                                    {t === 'devis' ? 'Devis Pro-forma' : 'Facture Officielle'}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-panel-muted   mb-3">Devise de l’Offre</label>
                        <select aria-label="Devise de l'Offre" title="Devise" value={currency} onChange={e => setCurrency(e.target.value as 'XOF' | 'EUR' | 'USD')} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3.5 text-panel-heading text-sm focus:outline-none focus:border-panel-accent appearance-none font-mono">
                            <option value="XOF">XOF : Francs CFA (Afrique de l’Ouest)</option>
                            <option value="EUR">EUR : Euro (€)</option>
                            <option value="USD">USD : Dollar américain ($)</option>
                        </select>
                    </div>
                </div>

                {/* Client Infos */}
                <div className="mb-8 border-b border-panel-border pb-8">
                    <div className="flex items-center gap-2 mb-4">
                        <User size={16} className="text-panel-accent" />
                        <h2 className="text-sm font-medium text-panel-heading  ">Client</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <input aria-label="Nom du client *" title="Nom" placeholder="Nom du client *" value={clientNom} onChange={e => setClientNom(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm font-medium" />
                        <input aria-label="Prénom" title="Prénom" placeholder="Prénom" value={clientPrenom} onChange={e => setClientPrenom(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        <input aria-label="Adresse Email" title="Email" type="email" placeholder="Adresse Email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        <input aria-label="Numéro Whatsapp (+229...)" title="Téléphone" type="tel" placeholder="Numéro Whatsapp (+229...)" value={clientPhone} onChange={e => setClientPhone(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        <div className="md:col-span-2">
                            <input aria-label="Adresse, Ville, Pays" title="Adresse" type="text" placeholder="Adresse, Ville, Pays" value={clientAdresse} onChange={e => setClientAdresse(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        </div>
                    </div>
                </div>

                {/* Services/Lignes */}
                <div className="mb-8 border-b border-panel-border pb-8">
                     <div className="flex flex-col sm:flex-row items-baseline justify-between mb-4 gap-2">
                        <div className="flex items-center gap-2">
                            <Calculator size={16} className="text-panel-accent" />
                            <h2 className="text-sm font-medium text-panel-heading  ">Détail des prestations</h2>
                        </div>
                        <p className="text-xs text-panel-accent font-medium bg-panel-accent-soft px-2.5 py-1 rounded-md">Dev. base : auto-compétion Bénin</p>
                    </div>

                    <div className="space-y-3">
                        {items.map((item, i) => (
                            <div key={i} className="flex flex-col sm:flex-row gap-3 items-start bg-panel-surface p-3 rounded-xl border border-panel-border group">
                                <div className="flex-1 w-full relative">
                                    <DescriptionEditeur
                                        title="Description"
                                        placeholder="Création de Société, Visa... (Entrée = élément suivant, même prix)"
                                        value={item.description}
                                        onChange={v => handleProductSelect(i, v)}
                                        className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-border-strong text-sm"
                                        suggestions="services-list"
                                    />
                                    <datalist id="services-list">
                                        {services.map(s => <option key={s.id} value={s.title}>{s.base_price} XOF</option>)}
                                    </datalist>
                                </div>
                                <div className="flex gap-3 w-full sm:w-auto">
                                    <div className="w-20">
                                        <label className="text-xs text-panel-muted uppercase font-medium block mb-1">Qté</label>
                                        <input aria-label="Qté" title="Quantité" type="number" min="1" value={item.quantity} onChange={e => updateItem(i, 'quantity', Number(e.target.value))} className="w-full bg-panel-badge border border-panel-border rounded-lg px-2 py-2 text-panel-heading outline-none font-mono text-sm text-center" />
                                    </div>
                                    <div className="w-32">
                                        <label className="text-xs text-panel-muted uppercase font-medium block mb-1">PU (HT)</label>
                                        <input aria-label="PU (HT)" title="Prix Unitaire" type="number" min="0" value={item.unit_price} onChange={e => updateItem(i, 'unit_price', Number(e.target.value))} className="w-full bg-panel-badge border border-panel-border rounded-lg px-2 py-2 text-panel-heading outline-none font-mono text-sm text-right" />
                                    </div>
                                    <div className="w-20">
                                        <label className="text-xs text-panel-muted uppercase font-medium block mb-1">TVA %</label>
                                        <select aria-label="TVA %" title="TVA" value={item.tva} onChange={e => updateItem(i, 'tva', Number(e.target.value))} className="w-full bg-panel-badge border border-panel-border rounded-lg px-2 py-2 text-panel-heading outline-none font-mono text-sm appearance-none text-center">
                                            <option value={18}>18%</option>
                                            <option value={0}>0%</option>
                                        </select>
                                    </div>
                                    <div className="w-10 flex items-end">
                                        <button title="Supprimer" type="button" onClick={() => removeItem(i)} disabled={items.length === 1} className="w-10 h-[38px] flex items-center justify-center text-panel-faint hover:text-panel-retard hover:bg-panel-hover rounded-lg transition-colors disabled:opacity-30 disabled:hover:bg-transparent"><Trash2 size={16} /></button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <button type="button" onClick={addItem} className="mt-3 flex items-center gap-2 text-xs font-medium text-panel-muted hover:text-panel-accent transition-colors bg-panel-badge px-4 py-2 rounded-lg">
                        <Plus size={14} /> Ajouter une ligne
                    </button>
                </div>

                {/* Recap & Totals */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <div className="space-y-4">
                         <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-1">Notes internes <span className="text-panel-faint lowercase">(ex: RIB, recommandations...)</span></label>
                            <textarea aria-label="Notes internes (ex: RIB, recommandations...)" title="Notes" value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm resize-none" />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-panel-muted   mb-1">Validité / Délai</label>
                                <input aria-label="Validité / Délai" title="Validité" type="text" value={validite} onChange={e => setValidite(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2 text-panel-heading outline-none text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-panel-muted   mb-1">Remise globale</label>
                                <input aria-label="Remise globale" title="Remise" type="number" min="0" value={remise || ''} onChange={e => setRemise(Number(e.target.value))} className="w-full bg-panel-surface border border-panel-border-strong rounded-xl px-4 py-2 text-panel-heading outline-none text-sm font-mono text-right focus:border-panel-accent focus:bg-panel-hover transition-colors" placeholder="0" />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-1">Conditions générales</label>
                            <textarea aria-label="Conditions générales" title="Conditions" value={conditions} onChange={e => setConditions(e.target.value)} rows={4} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm resize-none" />
                        </div>
                    </div>

                    <div className="bg-panel-surface border border-panel-border rounded-xl p-6 self-start">
                        <p className="text-xs font-medium text-panel-accent   mb-4">Récapitulatif TTC</p>
                        <div className="space-y-3 font-mono text-sm text-panel-text">
                            <div className="flex justify-between pb-3 border-b border-panel-border">
                                <span>Total HT</span>
                                <span>{sousTotal.toLocaleString('fr-FR')} {currency}</span>
                            </div>
                            <div className="flex justify-between pb-3 border-b border-panel-border">
                                <span>TVA totale</span>
                                <span>+ {totalTVA.toLocaleString('fr-FR')} {currency}</span>
                            </div>
                            {remise > 0 && (
                                <div className="flex justify-between pb-3 border-b border-panel-border text-panel-muted">
                                    <span>Remise exceptionnelle</span>
                                    <span>- {remise.toLocaleString('fr-FR')} {currency}</span>
                                </div>
                            )}
                            <div className="flex justify-between items-center pt-2">
                                <span className="text-panel-muted font-sans font-medium   text-xs">Total</span>
                                <span className="text-2xl font-medium text-panel-accent">{totalFinal.toLocaleString('fr-FR')} {currency}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Submits */}
                <div className="mt-8 pt-8 border-t border-panel-border flex flex-wrap items-center justify-end gap-3">
                    <Link href="/agent/devis" className="px-6 py-3.5 text-sm font-medium text-panel-muted hover:text-panel-heading mr-auto">Annuler</Link>

                    <button type="button" onClick={() => setShowPreview(true)} className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-panel-surface text-panel-muted hover:bg-panel-hover border border-panel-border font-medium text-sm transition-colors">
                        <Eye size={16} /> Aperçu avant sauvegarde
                    </button>

                    <ChoixLangueDocument value={langueClient} onChange={setLangueClient} className="text-panel-text" titre="Langue du client (le document s'ouvre ensuite pour relire la traduction)" />

                    <button type="button" onClick={() => handleSave('brouillon')} disabled={saving} className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-panel-surface text-panel-text hover:bg-panel-hover font-medium text-sm transition-colors border border-panel-border">
                        <Save size={16} /> Enregistrer Brouillon
                    </button>

                    <button type="button" onClick={() => handleSave('envoye')} disabled={saving} className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-panel-accent-soft text-panel-accent hover:bg-panel-hover border border-panel-border-strong font-medium text-sm transition-colors shadow-lg">
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                        Générer et Obtenir le Lien
                    </button>

                </div>

            </div>

            {/* PREVIEW MODAL */}
            <AnimatePresence>
                {showPreview && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-50 p-4" onClick={() => setShowPreview(false)}>
                        <motion.div initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 10 }} onClick={e => e.stopPropagation()} className="bg-panel-surface border border-panel-border rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col">
                            {/* Flag stripe */}
                            <div className="h-1 flex flex-shrink-0">
                                <div className="flex-1 bg-panel-action" />
                                <div className="flex-1 bg-panel-action" />
                                <div className="flex-1 bg-[var(--panel-danger)]" />
                            </div>

                            {/* Header */}
                            <div className="bg-panel-surface border-b border-panel-border p-5 flex items-start justify-between flex-shrink-0">
                                <div className="flex items-center gap-3">
                                    <img src="/logo.jpg" alt="Logo" className="w-12 h-12 rounded-lg object-cover" />
                                    <div>
                                        <p className="text-panel-accent text-xl font-medium ">Retour Gagnant Bénin</p>
                                        <p className="text-panel-faint text-xs mt-0.5">Agence de services internationaux</p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <p className={`text-3xl font-medium ${formType === 'devis' ? 'text-panel-muted' : 'text-panel-accent'}`}>
                                        {formType === 'devis' ? 'DEVIS' : 'FACTURE'}
                                    </p>
                                    <p className="text-xs text-panel-muted mt-1 font-mono">N° {generateNumero(formType)}</p>
                                </div>
                            </div>

                            <div className="overflow-y-auto flex-1 p-5 space-y-5">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="bg-panel-badge p-4 rounded-xl">
                                        <p className="text-xs text-panel-muted font-medium uppercase mb-1">Client</p>
                                        <p className="text-panel-heading font-medium">{clientNom || 'Nom du client'} {clientPrenom}</p>
                                        <p className="text-panel-muted text-xs mt-1">{clientEmail}</p>
                                        <p className="text-panel-muted text-xs">{clientPhone}</p>
                                        <p className="text-panel-muted text-xs">{clientAdresse}</p>
                                    </div>
                                    <div className="bg-panel-badge p-4 rounded-xl">
                                        <p className="text-xs text-panel-muted font-medium uppercase mb-1">Récapitulatif total</p>
                                        <p className="text-2xl text-panel-heading font-medium font-mono mt-1">{totalFinal.toLocaleString('fr-Fr')} {currency}</p>
                                    </div>
                                </div>

                                <div className="border border-panel-border rounded-xl overflow-hidden">
                                    <table className="w-full text-xs">
                                        <thead className="bg-panel-badge text-panel-muted text-left">
                                            <tr>
                                                <th className="p-3">Description</th>
                                                <th className="p-3 text-center">Qté</th>
                                                <th className="p-3 text-right">PU</th>
                                                <th className="p-3 text-right">TVA</th>
                                                <th className="p-3 text-right">Total HT</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {items.map((it, i) => (
                                                <tr key={i} className="border-t border-panel-border">
                                                    <td className="p-3 text-panel-text"><DescriptionLignes texte={it.description} /></td>
                                                    <td className="p-3 text-panel-muted text-center">{it.quantity}</td>
                                                    <td className="p-3 text-panel-muted text-right font-mono">{it.unit_price.toLocaleString('fr-FR')}</td>
                                                    <td className="p-3 text-panel-muted text-right">{it.tva}%</td>
                                                    <td className="p-3 text-panel-heading font-medium text-right font-mono">{(it.quantity * it.unit_price).toLocaleString('fr-FR')}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
