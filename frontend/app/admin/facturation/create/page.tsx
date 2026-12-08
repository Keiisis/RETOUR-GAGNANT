'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { nextDocumentNumber } from '@/lib/document-numbering'
import { FileText, Plus, Trash as Trash2, CircleNotch as Loader2, ArrowLeft, User, FloppyDisk as Save, CheckCircle as CheckCircle2, Calculator, Receipt } from '@phosphor-icons/react';
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { convertFromBaseSync, getCurrentRates, formatCurrencySync, refreshRates } from '@/lib/currency'
import { TVA_RATE } from '@/lib/tax'
import DescriptionEditeur from '@/components/shared/DescriptionEditeur'
import { normaliserDescription } from '@/lib/description-lignes'
import ChoixLangueDocument from '@/components/shared/ChoixLangueDocument'
import type { LangueDoc } from '@/lib/document-langues'
import { annoncer } from '@/components/panel/Retours'

interface DevisItem {
    description: string
    quantity: number
    unit_price: number // in the selected currency
    unit_cost: number  // in the selected currency
    tva: number
}

const defaultConditions = `• Validité : 30 jours à compter de la date d'émission
• Paiement : 50% à la commande, solde à la livraison
• Les tarifs sont exprimés en FCFA (XOF)
• TVA applicable selon la législation béninoise en vigueur`


export default function CreateDocumentPage() {
    const router = useRouter()
    const [saving, setSaving] = useState(false)
    const [langueClient, setLangueClient] = useState<LangueDoc>('fr')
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

    // Suggestions de catalogue
    const [services, setServices] = useState<{ id: string, title: string, base_price: number, cost_price: number }[]>([])

    // Taux de change : rechargés depuis la DB au montage. Le changement de
    // `ratesReady` force un re-rendu → les conversions d'affichage
    // (convertFromBaseSync / formatCurrencySync) relisent les taux frais.
    const [ratesReady, setRatesReady] = useState(false)
    void ratesReady

    useEffect(() => {
        const fetchServices = async () => {
            // Load base products from our new unified inventory
            const { data } = await supabase.from('inventory_items').select('id, title, base_price, cost_price')
            if (data) setServices(data)
        }
        fetchServices()
        // CRITIQUE : charger les VRAIS taux depuis la DB avant toute conversion
        // ou stockage. Sans ça, EUR/USD utilisaient les taux de secours codés
        // (USD=600 au lieu du taux réel ~574) → montants et exchange_rate_applied
        // faux. On force le rafraîchissement puis on re-rend.
        refreshRates().then(() => setRatesReady(true)).catch(() => setRatesReady(true))
    }, [])

    const sousTotal = items.reduce((sum, it) => sum + (it.quantity * it.unit_price), 0)
    const totalTVA = items.reduce((sum, it) => sum + (it.quantity * it.unit_price * it.tva / 100), 0)
    const totalFinal = sousTotal + totalTVA - remise

    // Total Cost (for margin calculation)
    const totalCost = items.reduce((sum, it) => sum + (it.quantity * it.unit_cost), 0)
    const margeNette = sousTotal - totalCost

    const addItem = () => setItems(prev => [...prev, { description: '', quantity: 1, unit_price: 0, unit_cost: 0, tva: TVA_RATE }])
    const removeItem = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i))
    const updateItem = (i: number, field: keyof DevisItem, value: string | number) => {
        setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: value } : it))
    }

    const handleProductSelect = (i: number, title: string) => {
        const service = services.find(s => s.title === title)
        if (service) {
            // Converts from DB Base (XOF) to selected currency
            const convertedPrice = convertFromBaseSync(service.base_price, currency)
            const convertedCost = convertFromBaseSync(service.cost_price, currency)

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
            annoncer('Veuillez remplir le nom du client et au moins un service/produit.')
            return
        }
        setSaving(true)
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            annoncer('Vous devez être connecté.')
            setSaving(false)
            return
        }

        // Snapshot the current exchange rate for immutability
        // Taux lu à l'instant de l'enregistrement (après refresh DB) : snapshot
        // immuable pour ce document (EUR = parité fixe 655,957 ; USD = taux DB réel)
        await refreshRates().catch(() => {})
        const currentRate = getCurrentRates()[currency] || 1

        // Numéro séquentiel officiel (compteur atomique en base)
        const numero = await nextDocumentNumber(supabase, formType)

        const { data: cree, error } = await supabase.from('documents_financiers').insert({
            agent_id: user.id,
            type: formType,
            numero,
            client_nom: clientNom,
            client_prenom: clientPrenom,
            client_email: clientEmail,
            client_phone: clientPhone,
            client_adresse: clientAdresse,
            currency: currency,
            exchange_rate_applied: currentRate,
            items: items.map(it => ({ description: normaliserDescription(it.description), quantity: it.quantity, unit_price: it.unit_price, tva: it.tva, unit_cost: it.unit_cost })),
            sous_total: sousTotal,
            total_tva: totalTVA,
            remise,
            total: totalFinal,
            // Une facture émise manuellement atteste d'un paiement déjà reçu :
            // statut « payé » automatique (jamais « envoyé »), méthode manuelle tracée
            status: formType === 'facture' ? 'paye' : status,
            ...(formType === 'facture' ? { payment_method: 'manuel', paid_at: new Date().toISOString() } : {}),
            notes,
            conditions,
            validite,
        }).select('id').single()

        if (error) {
            console.error('Erreur SQL:', error)
            annoncer('Erreur lors de la sauvegarde du document.')
            setSaving(false)
        } else {
            // Client non francophone : le document s'ouvre sur sa traduction, à relire avant envoi.
            router.push(langueClient !== 'fr' && cree?.id ? `/admin/facturation?ouvrir=${cree.id}&langue=${langueClient}` : '/admin/facturation')
        }
    }

    return (
        <div className="space-y-6 max-w-5xl mx-auto pb-20">
            {/* Header */}
            <div className="flex items-center gap-4">
                <Link href="/admin/facturation" aria-label="Retour à la facturation" className="w-10 h-10 bg-panel-badge border border-panel-border rounded-xl flex items-center justify-center text-panel-muted hover:text-panel-heading transition-colors">
                    <ArrowLeft size={18} />
                </Link>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Nouveau document</h1>
                    <p className="text-panel-muted text-sm mt-1">Générez un devis ou une facture officielle Béninoise.</p>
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
                        <label className="block text-xs font-medium text-panel-muted   mb-3">Devise du client</label>
                        <select aria-label="Devise du client" title="Devise du client" value={currency} onChange={e => setCurrency(e.target.value as 'XOF' | 'EUR' | 'USD')} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3.5 text-panel-heading text-sm focus:outline-none focus:border-panel-accent appearance-none font-mono">
                            <option value="XOF">XOF : Francs CFA (Afrique de l’Ouest)</option>
                            <option value="EUR">EUR : Euro (€)</option>
                            <option value="USD">USD : Dollar Am&eacute;ricain ($)</option>
                        </select>
                    </div>
                </div>

                {/* Client Ingos */}
                <div className="mb-8 border-b border-panel-border pb-8">
                    <div className="flex items-center gap-2 mb-4">
                        <User size={16} className="text-panel-accent" />
                        <h2 className="text-sm font-medium text-panel-heading  ">Informations client</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <input aria-label="Nom du client *" type="text" placeholder="Nom du client *" value={clientNom} onChange={e => setClientNom(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm font-medium" />
                        <input aria-label="Prénom" type="text" placeholder="Prénom" value={clientPrenom} onChange={e => setClientPrenom(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        <input aria-label="Adresse Email" type="email" placeholder="Adresse Email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        <input aria-label="Numéro de téléphone (avec code pays)" type="tel" placeholder="Numéro de téléphone (avec code pays)" value={clientPhone} onChange={e => setClientPhone(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                        <div className="md:col-span-2">
                            <input aria-label="Adresse complète, Ville, Pays" type="text" placeholder="Adresse complète, Ville, Pays" value={clientAdresse} onChange={e => setClientAdresse(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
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
                        <p className="text-xs text-panel-accent font-medium bg-panel-accent-soft px-2.5 py-1 rounded-md">Dev. base : tapez pour auto-compétion</p>
                    </div>

                    <div className="space-y-3">
                        {items.map((item, i) => (
                            <div key={i} className="flex flex-col sm:flex-row gap-3 items-start bg-panel-surface p-3 rounded-xl border border-panel-border group">
                                <div className="flex-1 w-full relative">
                                    <DescriptionEditeur
                                        placeholder="Description du service (Entrée = élément suivant, même prix)"
                                        value={item.description}
                                        onChange={v => handleProductSelect(i, v)}
                                        className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-border-strong text-sm"
                                        suggestions="services-list"
                                    />
                                    <datalist id="services-list">
                                        {services.map(s => <option key={s.id} value={s.title}>{formatCurrencySync(convertFromBaseSync(s.base_price, currency), currency)}</option>)}
                                    </datalist>
                                </div>
                                <div className="flex gap-3 w-full sm:w-auto">
                                    <div className="w-20">
                                        <label className="text-xs text-panel-muted uppercase font-medium block mb-1">Qté</label>
                                        <input aria-label="Qté" title="Quantité" placeholder="1" type="number" min="1" value={item.quantity} onChange={e => updateItem(i, 'quantity', Number(e.target.value))} className="w-full bg-panel-badge border border-panel-border rounded-lg px-2 py-2 text-panel-heading outline-none font-mono text-sm text-center" />
                                    </div>
                                    <div className="w-32">
                                        <label className="text-xs text-panel-muted uppercase font-medium block mb-1">PU (HT)</label>
                                        <input aria-label="PU (HT)" title="Prix Unitaire HT" placeholder="0" type="number" min="0" value={item.unit_price} onChange={e => updateItem(i, 'unit_price', Number(e.target.value))} className="w-full bg-panel-badge border border-panel-border rounded-lg px-2 py-2 text-panel-heading outline-none font-mono text-sm text-right" />
                                    </div>
                                    <div className="w-20">
                                        <label className="text-xs text-panel-muted uppercase font-medium block mb-1">TVA %</label>
                                        <select aria-label="TVA %" title="Taux TVA" value={item.tva} onChange={e => updateItem(i, 'tva', Number(e.target.value))} className="w-full bg-panel-badge border border-panel-border rounded-lg px-2 py-2 text-panel-heading outline-none font-mono text-sm appearance-none text-center">
                                            <option value={18}>18%</option>
                                            <option value={0}>0%</option>
                                        </select>
                                    </div>
                                    <div className="w-10 flex items-end">
                                        <button title="Supprimer la ligne" type="button" onClick={() => removeItem(i)} disabled={items.length === 1} className="w-10 h-[38px] flex items-center justify-center text-panel-faint hover:text-panel-retard hover:bg-panel-hover rounded-lg transition-colors disabled:opacity-30 disabled:hover:bg-transparent"><Trash2 size={16} /></button>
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
                            <label className="block text-xs font-medium text-panel-muted   mb-1">Notes client <span className="text-panel-faint lowercase">(ex: RIB, recommandations...)</span></label>
                            <textarea aria-label="Notes client (ex: RIB, recommandations...)" title="Notes client" placeholder="Notes (Optionnel)" value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm resize-none" />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-panel-muted   mb-1">Validité / Délai</label>
                                <input aria-label="Validité / Délai" title="Validité" placeholder="ex: 15 jours" type="text" value={validite} onChange={e => setValidite(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-2 text-panel-heading outline-none text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-panel-muted   mb-1">Remise globale</label>
                                <input aria-label="Remise globale" title="Remise" type="number" min="0" value={remise || ''} onChange={e => setRemise(Number(e.target.value))} className="w-full bg-panel-surface border border-panel-border-strong rounded-xl px-4 py-2 text-panel-heading outline-none text-sm font-mono text-right focus:border-panel-accent focus:bg-panel-hover transition-colors" placeholder="0" />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-1">Conditions générales</label>
                            <textarea aria-label="Conditions générales" value={conditions} onChange={e => setConditions(e.target.value)} rows={4} className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm resize-none" />
                        </div>
                    </div>

                    <div className="bg-panel-surface border border-panel-border rounded-xl p-6 self-start">
                        <p className="text-xs font-medium text-panel-accent   mb-4">Récapitulatif TTC</p>
                        <div className="space-y-3 font-mono text-sm text-panel-text">
                            <div className="flex justify-between pb-3 border-b border-panel-border">
                                <span>Total HT</span>
                                <span>{formatCurrencySync(sousTotal, currency)}</span>
                            </div>
                            <div className="flex justify-between pb-3 border-b border-panel-border">
                                <span>TVA totale</span>
                                <span>+ {formatCurrencySync(totalTVA, currency)}</span>
                            </div>
                            {remise > 0 && (
                                <div className="flex justify-between pb-3 border-b border-panel-border text-panel-muted">
                                    <span>Remise exceptionnelle</span>
                                    <span>- {formatCurrencySync(remise, currency)}</span>
                                </div>
                            )}
                            <div className="flex justify-between items-center pt-2">
                                <span className="text-panel-muted font-sans font-medium   text-xs">Total général</span>
                                <span className="text-2xl font-medium text-panel-accent">{formatCurrencySync(totalFinal, currency)}</span>
                            </div>

                            {/* Marge Commerciale UI */}
                            {margeNette > 0 && (
                                <div className="flex justify-between items-center pt-4 mt-4 border-t border-dashed border-panel-border">
                                    <span className="text-panel-muted font-sans font-medium   text-xs">Marge commerciale (est.)</span>
                                    <span className="text-sm font-medium text-panel-muted">{formatCurrencySync(margeNette, currency)} ({Math.round((margeNette/sousTotal)*100)}&#8239;%)</span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Submits */}
                <div className="mt-8 pt-8 border-t border-panel-border flex flex-wrap items-center justify-end gap-3">
                    <Link href="/admin/facturation" className="px-6 py-3.5 text-sm font-medium text-panel-muted hover:text-panel-heading mr-auto">Annuler</Link>

                    <ChoixLangueDocument value={langueClient} onChange={setLangueClient} className="text-panel-text" titre="Langue du client (le document s'ouvre ensuite pour relire la traduction)" />

                    <button type="button" onClick={() => handleSave('brouillon')} disabled={saving} className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-panel-surface text-panel-text hover:bg-panel-hover font-medium text-sm transition-colors border border-panel-border">
                        <Save size={16} /> Enregistrer Brouillon
                    </button>

                    <button type="button" onClick={() => handleSave('accepte')} disabled={saving} className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-panel-accent-soft text-panel-accent hover:bg-panel-hover border border-panel-border-strong font-medium text-sm transition-colors shadow-lg">
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                        Enregistrer en {formType === 'devis' ? 'Devis Actif' : 'Facture À Payer'}
                    </button>

                </div>

            </div>
        </div>
    )
}
