'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { Calculator, FileText, FloppyDisk as Save, CircleNotch as Loader2, ArrowClockwise as RefreshCw, Percent, Envelope as Mail } from '@phosphor-icons/react';
import { annoncer } from '@/components/panel/Retours'

export default function ERPSettingsPage() {
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)

    const [commissionRate, setCommissionRate] = useState(10)
    const [devisHeader, setDevisHeader] = useState('')
    const [devisFooter, setDevisFooter] = useState('')
    const [devisPresidentName, setDevisPresidentName] = useState('')
    const [devisPresidentTitle, setDevisPresidentTitle] = useState('')

    const [emailHeader, setEmailHeader] = useState('')
    const [emailFooter, setEmailFooter] = useState('')

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true)
            
            // 1. Paramètres ERP (Commission, etc)
            const { data: settings } = await supabase
                .from('system_settings')
                .select('*')
                .eq('id', 'comptabilite_erp')
                .single()
            
            if (settings?.value) {
                setCommissionRate(settings.value.commission_rate * 100)
            }

            // 2. Templates Devis/Facture
            const { data: devisTemplate } = await supabase
                .from('document_templates')
                .select('*')
                .eq('id', 'official_devis_facture')
                .single()

            if (devisTemplate?.content) {
                setDevisHeader(devisTemplate.content.header || '')
                setDevisFooter(devisTemplate.content.footer || '')
                setDevisPresidentName(devisTemplate.content.signature_name || '')
                setDevisPresidentTitle(devisTemplate.content.signature_title || '')
            }

            // 3. Templates Email
            const { data: emailTemplate } = await supabase
                .from('document_templates')
                .select('*')
                .eq('id', 'official_email')
                .single()

            if (emailTemplate?.content) {
                setEmailHeader(emailTemplate.content.header || '')
                setEmailFooter(emailTemplate.content.footer || '')
            }

            setLoading(false)
        }

        fetchData()
    }, [])

    const handleSave = async () => {
        setSaving(true)
        try {
            // Chaque écriture est vérifiée : sans cela, l'alerte de succès
            // s'affichait même quand la base refusait la mise à jour.
            // Update Commission Rate
            const { error: errTaux } = await supabase
                .from('system_settings')
                .update({ value: { commission_rate: commissionRate / 100, default_currency: 'XOF' } })
                .eq('id', 'comptabilite_erp')
            if (errTaux) throw errTaux

            // Update Devis/Facture Template
            const { error: errDevis } = await supabase
                .from('document_templates')
                .update({ 
                    content: { 
                        header: devisHeader, 
                        footer: devisFooter,
                        signature_name: devisPresidentName,
                        signature_title: devisPresidentTitle
                    } 
                })
                .eq('id', 'official_devis_facture')
            if (errDevis) throw errDevis
            
            // Update Email Template
            const { error: errEmail } = await supabase
                .from('document_templates')
                .update({ 
                    content: { 
                        header: emailHeader, 
                        footer: emailFooter 
                    } 
                })
                .eq('id', 'official_email')
            if (errEmail) throw errEmail

            annoncer('Paramètres enregistrés avec succès.')
        } catch (error) {
            console.error('Erreur lors de la sauvegarde', error)
            annoncer(`Erreur lors de la sauvegarde : ${(error as { message?: string })?.message || 'inconnue'}`)
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return (
            <div className="flex h-[50vh] items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-panel-accent" />
            </div>
        )
    }

    return (
        <div className="space-y-8 p-6 lg:p-12">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading flex items-center gap-3"> Configurations ERP
                    </h1>
                    <p className="text-panel-muted mt-2">Gérez les paramètres globaux de comptabilité, facturation et emails.</p>
                </div>
                <button 
                    onClick={handleSave} 
                    disabled={saving}
                    className="flex items-center gap-2 bg-panel-action text-panel-on-action px-6 py-3 rounded-xl font-medium hover:bg-panel-action-hover transition-colors shadow-lg  disabled:opacity-50"
                >
                    {saving ? <RefreshCw className="animate-spin w-5 h-5" /> : <Save className="w-5 h-5" />}
                    Enregistrer
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* SETTINGS: TAUX GLOBAL */}
                <div className="glass-nexus-card p-6 space-y-6">
                    <h2 className="text-xl font-medium text-panel-heading flex items-center gap-2 border-b border-panel-border pb-4">
                        <Calculator size={20} className="text-panel-accent" /> Taux & Paramètres
                    </h2>
                    
                    <div>
                        <label className="block text-xs font-medium text-panel-muted   mb-2">
                            Taux de Commission Agent (%)
                        </label>
                        <div className="relative">
                            <Percent size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted" />
                            <input 
                                title="Taux de commission"
                                type="number" 
                                value={commissionRate} 
                                onChange={(e) => setCommissionRate(Number(e.target.value))}
                                className="w-full bg-panel-surface border border-panel-border rounded-xl pl-12 pr-4 py-3 text-panel-heading focus:border-panel-accent outline-none text-sm"
                            />
                        </div>
                        <p className="text-xs text-panel-muted mt-2">Définit le pourcentage pris par les agents (ex: 10 pour 10%). S&apos;appliquera sur leurs bilans comptables.</p>
                    </div>
                </div>

                {/* SETTINGS: EMAIL OFFICIEL */}
                <div className="glass-nexus-card p-6 space-y-6">
                    <h2 className="text-xl font-medium text-panel-heading flex items-center gap-2 border-b border-panel-border pb-4">
                        <Mail size={20} className="text-panel-muted" /> Canevas Email Officiel
                    </h2>
                    
                    <div>
                        <label className="block text-xs font-medium text-panel-muted   mb-2">En-tête de l&apos;Email</label>
                        <textarea aria-label="En-tête de l&apos;Email" 
                            title="En-tête de l'email"
                            value={emailHeader} 
                            onChange={(e) => setEmailHeader(e.target.value)}
                            rows={3}
                            className="w-full bg-panel-surface border border-panel-border rounded-xl p-4 text-panel-heading focus:border-panel-border outline-none text-sm resize-none"
                            placeholder="RETOUR GAGNANT BÉNIN..."
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-panel-muted   mb-2">Pied de page de l&apos;Email</label>
                        <textarea aria-label="Pied de page de l&apos;Email" 
                            title="Pied de page de l'email"
                            value={emailFooter} 
                            onChange={(e) => setEmailFooter(e.target.value)}
                            rows={3}
                            className="w-full bg-panel-surface border border-panel-border rounded-xl p-4 text-panel-heading focus:border-panel-border outline-none text-sm resize-none"
                        />
                    </div>
                </div>

                {/* SETTINGS: DEVIS & FACTURE */}
                <div className="lg:col-span-2 glass-nexus-card p-6 space-y-6">
                    <h2 className="text-xl font-medium text-panel-heading flex items-center gap-2 border-b border-panel-border pb-4">
                        <FileText size={20} className="text-panel-muted" /> Canevas Documents PDF (Devis / Facture)
                    </h2>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-2">En-tête (header PDF)</label>
                            <textarea aria-label="En-tête (Header PDF)" 
                                title="En-tête de facture"
                                value={devisHeader} 
                                onChange={(e) => setDevisHeader(e.target.value)}
                                rows={4}
                                className="w-full bg-panel-surface border border-panel-border rounded-xl p-4 text-panel-heading focus:border-panel-accent outline-none text-sm resize-none whitespace-pre-line"
                            />
                            <p className="text-xs text-panel-muted mt-2">Sera affiché en haut à droite des PDFs.</p>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-2">Pied de page (footer PDF)</label>
                            <textarea aria-label="Pied de page (Footer PDF)" 
                                title="Pied de page de facture"
                                value={devisFooter} 
                                onChange={(e) => setDevisFooter(e.target.value)}
                                rows={4}
                                className="w-full bg-panel-surface border border-panel-border rounded-xl p-4 text-panel-heading focus:border-panel-accent outline-none text-sm resize-none whitespace-pre-line"
                            />
                            <p className="text-xs text-panel-muted mt-2">Sera affiché tout en bas du document.</p>
                        </div>

                        <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-2">Nom de signature (présidence)</label>
                            <input aria-label="Nom de Signature (Présidence)" 
                                title="Nom de signature"
                                type="text" 
                                value={devisPresidentName} 
                                onChange={(e) => setDevisPresidentName(e.target.value)}
                                className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:border-panel-accent outline-none text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-panel-muted   mb-2">Titre de signature</label>
                            <input aria-label="Titre de Signature" 
                                title="Titre de signature"
                                type="text" 
                                value={devisPresidentTitle} 
                                onChange={(e) => setDevisPresidentTitle(e.target.value)}
                                className="w-full bg-panel-surface border border-panel-border rounded-xl px-4 py-3 text-panel-heading focus:border-panel-accent outline-none text-sm"
                            />
                        </div>
                    </div>
                </div>

            </div>
        </div>
    )
}
