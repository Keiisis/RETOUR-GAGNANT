'use client'

import { useTranslation, T } from '@/lib/translation'
import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FileText, FloppyDisk as Save, CircleNotch as Loader2, Plus, Trash as Trash2, ArrowUp, ArrowDown, Download, Printer, WarningCircle as AlertCircle, CheckCircle as CheckCircle2, Bank as Landmark, ArrowClockwise as RefreshCw } from '@phosphor-icons/react';
import { cn } from '@/lib/utils'
import { annoncer, confirmer } from '@/components/panel/Retours'

interface TariffRowOption {
    label: string
    price_fcfa: string
    price_eur: string
}

interface TariffRow {
    no: string
    service: string
    details: string
    price_fcfa: string
    price_eur: string
    options?: TariffRowOption[]
}

interface TariffGrid {
    id: string
    title: string
    rows: TariffRow[]
}

interface Toast {
    id: number
    type: 'success' | 'error'
    msg: string
}

export default function AdminGrilleTarifaire() {
    const { t } = useTranslation()
    const [grids, setGrids] = useState<TariffGrid[]>([])
    const [activeGridId, setActiveGridId] = useState<string>('')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [toasts, setToasts] = useState<Toast[]>([])
    const [toastCounter, setToastCounter] = useState(0)

    const addToast = useCallback((type: Toast['type'], msg: string) => {
        const id = toastCounter + 1
        setToastCounter(id)
        setToasts(t => [...t, { id, type, msg }])
        setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000)
    }, [toastCounter])

    const fetchGrids = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch('/api/admin/settings?t=' + Date.now(), { cache: 'no-store' })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Erreur lors du chargement des paramètres')

            const rawValue = data.settings?.find((s: any) => s.key === 'grilles_tarifaires')?.value
            if (rawValue) {
                try {
                    const parsed = JSON.parse(rawValue)
                    // Normalize older schema structure (price, unit, delay) to the new structure (price_fcfa, price_eur)
                    const normalized = parsed.map((grid: any) => ({
                        ...grid,
                        rows: grid.rows.map((row: any) => {
                            let price_fcfa = row.price_fcfa || ''
                            let price_eur = row.price_eur || ''
                            if (!price_fcfa && row.price) {
                                const parts = row.price.split('/')
                                price_fcfa = parts[0]?.trim() || ''
                                price_eur = parts[1]?.trim() || ''
                            }
                            return {
                                no: row.no || '',
                                service: row.service || '',
                                details: row.details || '',
                                price_fcfa,
                                price_eur,
                                options: row.options || undefined
                            }
                        })
                    }))
                    setGrids(normalized)
                    if (normalized.length > 0) {
                        setActiveGridId(normalized[0].id)
                    }
                } catch (e) {
                    throw new Error('Format de données corrompu pour la grille tarifaire')
                }
            } else {
                // Prepopulate with a default grid
                const defaultGrids: TariffGrid[] = [
                    {
                        id: 'documents-identite',
                        title: 'DOCUMENTS & IDENTITÉ',
                        rows: [
                            { no: '1', service: 'Acte de naissance béninois (sécurisé)', details: 'Copie intégrale certifiée conforme', price_fcfa: '15 000 FCFA', price_eur: '23 €' },
                            { no: '2', service: 'Passeport biométrique béninois', details: 'Inclus dans la demande de nationalité, remis par l\'État lors de la cérémonie officielle', price_fcfa: 'Gratuit', price_eur: 'Gratuit' },
                            { no: '3', service: 'Carte Nationale d\'Identité (CNIB)', details: 'Inscription, prise d\'empreintes, retrait', price_fcfa: '30 000 FCFA', price_eur: '46 €' },
                            { no: '4', service: 'Certificat d\'Identification Personnelle (CIP)', details: 'Vérification d\'identité officielle', price_fcfa: '10 000 FCFA', price_eur: '15 €' },
                            { no: '5', service: 'Casier judiciaire béninois', details: 'Extrait de casier judiciaire B3', price_fcfa: '12 000 FCFA', price_eur: '18 €' }
                        ]
                    }
                ]
                setGrids(defaultGrids)
                setActiveGridId(defaultGrids[0].id)
            }
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        fetchGrids()
    }, [fetchGrids])

    const saveAllGrids = async (currentGrids = grids) => {
        setSaving(true)
        try {
            const res = await fetch('/api/admin/settings', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    key: 'grilles_tarifaires',
                    value: JSON.stringify(currentGrids),
                    category: 'frontend'
                })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Erreur lors de la sauvegarde')

            addToast('success', t('Grilles tarifaires sauvegardées avec succès'))
            fetchGrids()
        } catch (e) {
            addToast('error', e instanceof Error ? e.message : 'Erreur inconnue')
        } finally {
            setSaving(false)
        }
    }

    const activeGrid = grids.find(g => g.id === activeGridId)

    // Add a new grid
    const handleAddGrid = () => {
        const title = prompt(t('Entrez le titre de la nouvelle grille :'))
        if (!title || !title.trim()) return

        const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString().slice(-4)
        const newGrid: TariffGrid = {
            id,
            title: title.trim().toUpperCase(),
            rows: [
                { no: '1', service: t('Exemple de service'), details: '', price_fcfa: '50 000 FCFA', price_eur: '76 €' }
            ]
        }

        const updated = [...grids, newGrid]
        setGrids(updated)
        setActiveGridId(id)
        saveAllGrids(updated)
    }

    // Rename active grid
    const handleRenameGrid = () => {
        if (!activeGrid) return
        const newTitle = prompt(t('Renommer la grille :'), activeGrid.title)
        if (!newTitle || !newTitle.trim()) return

        const updated = grids.map(g => g.id === activeGrid.id ? { ...g, title: newTitle.trim().toUpperCase() } : g)
        setGrids(updated)
        saveAllGrids(updated)
    }

    // Delete active grid
    const handleDeleteGrid = async () => {
        if (!activeGrid) return
        if (grids.length <= 1) {
            annoncer(t('Vous devez conserver au moins une grille tarifaire.'))
            return
        }
        if (!await confirmer(t(`Êtes-vous sûr de vouloir supprimer la grille "${activeGrid.title}" ?`))) return

        const updated = grids.filter(g => g.id !== activeGrid.id)
        setGrids(updated)
        setActiveGridId(updated[0].id)
        saveAllGrids(updated)
    }

    // Row updates
    const handleRowChange = (rowIndex: number, field: keyof TariffRow, value: string) => {
        if (!activeGrid) return
        const updatedRows = activeGrid.rows.map((row, idx) => {
            if (idx === rowIndex) {
                return { ...row, [field]: value }
            }
            return row
        })

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    const handleOptionChange = (rowIndex: number, optionIndex: number, field: keyof TariffRowOption, value: string) => {
        if (!activeGrid) return
        const updatedRows = activeGrid.rows.map((row, idx) => {
            if (idx === rowIndex) {
                const options = [...(row.options || [])]
                options[optionIndex] = { ...options[optionIndex], [field]: value }
                return { ...row, options }
            }
            return row
        })

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    const handleAddOption = (rowIndex: number) => {
        if (!activeGrid) return
        const updatedRows = activeGrid.rows.map((row, idx) => {
            if (idx === rowIndex) {
                const options = [...(row.options || [])]
                if (options.length === 0) {
                    options.push({
                        label: row.details || '',
                        price_fcfa: row.price_fcfa || '',
                        price_eur: row.price_eur || ''
                    })
                }
                options.push({ label: '', price_fcfa: '', price_eur: '' })
                return { ...row, options }
            }
            return row
        })

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    const handleDeleteOption = (rowIndex: number, optionIndex: number) => {
        if (!activeGrid) return
        const updatedRows = activeGrid.rows.map((row, idx) => {
            if (idx === rowIndex) {
                const options = (row.options || []).filter((_, oIdx) => oIdx !== optionIndex)
                if (options.length <= 1) {
                    const firstOpt = options[0]
                    return {
                        ...row,
                        details: firstOpt?.label || '',
                        price_fcfa: firstOpt?.price_fcfa || '',
                        price_eur: firstOpt?.price_eur || '',
                        options: undefined
                    }
                }
                return { ...row, options }
            }
            return row
        })

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    const handleAddRow = () => {
        if (!activeGrid) return
        const nextNo = (activeGrid.rows.length + 1).toString()
        const newRow: TariffRow = { no: nextNo, service: '', details: '', price_fcfa: '', price_eur: '' }
        const updatedRows = [...activeGrid.rows, newRow]

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    const handleDeleteRow = (rowIndex: number) => {
        if (!activeGrid) return
        // Keep at least one row
        const filteredRows = activeGrid.rows.filter((_, idx) => idx !== rowIndex)
        // Re-index No. column
        const updatedRows = filteredRows.map((row, idx) => ({ ...row, no: (idx + 1).toString() }))

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    const handleMoveRow = (rowIndex: number, direction: 'up' | 'down') => {
        if (!activeGrid) return
        const rows = [...activeGrid.rows]
        if (direction === 'up' && rowIndex === 0) return
        if (direction === 'down' && rowIndex === rows.length - 1) return

        const targetIndex = direction === 'up' ? rowIndex - 1 : rowIndex + 1
        const temp = rows[rowIndex]
        rows[rowIndex] = rows[targetIndex]
        rows[targetIndex] = temp

        // Re-index No. column
        const updatedRows = rows.map((row, idx) => ({ ...row, no: (idx + 1).toString() }))

        const updatedGrids = grids.map(g => g.id === activeGrid.id ? { ...g, rows: updatedRows } : g)
        setGrids(updatedGrids)
    }

    // Opens printed tab
    const handlePrintGrid = (single = true) => {
        if (!activeGrid) return
        const url = single ? `/api/grille-tarifaire/print?gridId=${activeGrid.id}` : '/api/grille-tarifaire/print'
        window.open(url, '_blank')
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {/* Toast Notifications */}
            <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
                <AnimatePresence>
                    {toasts.map(t => (
                        <motion.div
                            key={t.id}
                            initial={{ opacity: 0, y: 16, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            className={cn(
                                'flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-xl text-sm font-medium pointer-events-auto border',
                                t.type === 'success' ? 'bg-panel-surface border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-muted'
                            )}
                        >
                            {t.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                            {t.msg}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {/* Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                <div className="space-y-1">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Grilles <span className="text-panel-accent"><T>tarifaires</T></span>
                    </h1>
                    <p className="text-panel-muted text-xs">
                        Configurez les grilles de tarifs et téléchargez des versions PDF officielles très bien structurées.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                    <button
                        onClick={fetchGrids}
                        disabled={loading}
                        className="p-3 bg-panel-surface border border-panel-border hover:bg-panel-hover text-panel-muted hover:text-panel-heading rounded-xl transition-colors"
                        title={t("Rafraîchir")}
                    >
                        <RefreshCw size={16} className={cn(loading && "animate-spin")} />
                    </button>
                    <button
                        onClick={() => handlePrintGrid(false)}
                        className="flex items-center gap-2 bg-panel-surface border border-panel-border-strong hover:bg-panel-hover text-panel-accent font-medium text-xs px-4 py-3 rounded-xl transition-colors"
                    >
                        <Download size={14} />
                        <T>Télécharger toutes les grilles</T>
                    </button>
                    <button
                        onClick={() => saveAllGrids()}
                        disabled={saving || loading}
                        className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs px-5 py-3 rounded-xl transition-colors shadow-md  disabled:opacity-40"
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        <T>Sauvegarder les modifications</T>
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-4 rounded-xl bg-panel-surface border border-panel-border text-panel-retard text-sm">
                    {error}
                </div>
            )}

            {loading ? (
                <div className="flex justify-center items-center py-20 bg-panel-surface border border-panel-border rounded-xl">
                    <Loader2 className="animate-spin text-panel-accent" size={36} />
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Sidebar Tabs */}
                    <div className="lg:col-span-3 space-y-3">
                        <p className="text-xs font-medium text-panel-muted   px-2"><T>Vos grilles tarifaires</T></p>
                        <div className="space-y-1">
                            {grids.map(g => (
                                <button
                                    key={g.id}
                                    onClick={() => setActiveGridId(g.id)}
                                    className={cn(
                                        "w-full text-left flex items-center justify-between p-3.5 rounded-xl text-xs font-medium transition-colors border",
                                        g.id === activeGridId
                                            ? "bg-panel-accent-soft text-panel-accent border-panel-border-strong"
                                            : "bg-panel-badge text-panel-muted hover:text-panel-heading hover:bg-panel-hover border-panel-border"
                                    )}
                                >
                                    <span className="truncate pr-2">{g.title}</span>
                                    <span className="text-xs border border-panel-border px-2 py-0.5 rounded-full shrink-0">
                                        {g.rows.length} {t('lignes')}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <button
                            onClick={handleAddGrid}
                            className="w-full flex items-center justify-center gap-2 p-3 border border-dashed border-panel-border hover:border-panel-border-strong hover:bg-panel-hover rounded-xl text-xs font-medium text-panel-muted hover:text-panel-heading transition-colors"
                        >
                            <Plus size={14} />
                            <T>Ajouter une grille</T>
                        </button>
                    </div>

                    {/* Active Grid Editor */}
                    <div className="lg:col-span-9">
                        {activeGrid ? (
                            <div className="bg-panel-surface border border-panel-border rounded-2xl overflow-hidden">
                                {/* Tab Header Controls */}
                                <div className="p-5 bg-panel-badge border-b border-panel-border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                    <div>
                                        <h3 className="font-medium text-panel-heading text-base flex items-center gap-2">
                                            <FileText size={18} className="text-panel-accent" />
                                            {activeGrid.title}
                                        </h3>
                                        <p className="text-xs text-panel-muted mt-1">ID : {activeGrid.id}</p>
                                    </div>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={handleRenameGrid}
                                            className="text-xs font-medium px-3.5 py-2 bg-panel-badge border border-panel-border hover:border-panel-border hover:bg-panel-hover text-panel-text hover:text-panel-heading rounded-lg transition-colors"
                                        >
                                            <T>Renommer</T>
                                        </button>
                                        <button
                                            onClick={() => handlePrintGrid(true)}
                                            className="flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 bg-panel-accent-soft border border-panel-border-strong hover:bg-panel-hover text-panel-accent rounded-lg transition-colors"
                                        >
                                            <Printer size={13} />
                                            <T>Imprimer grille</T>
                                        </button>
                                        <button
                                            onClick={handleDeleteGrid}
                                            className="text-xs font-medium px-3.5 py-2 bg-panel-badge border border-panel-border hover:bg-panel-hover text-panel-retard rounded-lg transition-colors"
                                        >
                                            <T>Supprimer la grille</T>
                                        </button>
                                    </div>
                                </div>

                                {/* Table Body */}
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[900px] border-collapse">
                                        <thead>
                                            <tr className="border-b border-panel-border text-xs font-medium text-panel-muted   bg-panel-badge">
                                                <th className="p-4 text-center w-14">N°</th>
                                                <th className="p-4 text-left">Service / Prestation</th>
                                                <th className="p-4 text-left">Détails inclus</th>
                                                <th className="p-4 text-left w-48">Tarif (FCFA)</th>
                                                <th className="p-4 text-left w-48">Tarif (EUR)</th>
                                                <th className="p-4 text-center w-28">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-panel-border">
                                            {activeGrid.rows.map((row, idx) => (
                                                <tr key={idx} className="hover:bg-panel-hover transition-colors group">
                                                    {/* Row No */}
                                                    <td className="p-3 text-center">
                                                        <input
                                                            type="text"
                                                            value={row.no}
                                                            onChange={e => handleRowChange(idx, 'no', e.target.value)}
                                                            className="w-11 bg-transparent border-0 text-center text-xs font-medium text-panel-muted focus:outline-none focus:ring-0 focus:text-panel-heading"
                                                            title={t("N°")}
                                                        />
                                                    </td>

                                                    {/* Service */}
                                                    <td className="p-3">
                                                        <input
                                                            type="text"
                                                            value={row.service}
                                                            onChange={e => handleRowChange(idx, 'service', e.target.value)}
                                                            placeholder={t("ex: Acte de naissance béninois sécurisé")}
                                                            className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-heading focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                            title={t("Service")}
                                                        />
                                                        <button
                                                            onClick={() => handleAddOption(idx)}
                                                            className="mt-1.5 flex items-center gap-1 text-xs font-medium text-panel-accent hover:text-panel-muted transition-colors"
                                                        >
                                                            <Plus size={10} />
                                                            {row.options && row.options.length > 0 ? t("Ajouter une option") : t("Créer des options multiples")}
                                                        </button>
                                                    </td>

                                                    {/* Détails inclus */}
                                                    <td className="p-3">
                                                        {row.options && row.options.length > 0 ? (
                                                            <div className="flex flex-col gap-2">
                                                                {row.options.map((opt, oIdx) => (
                                                                    <input
                                                                        key={oIdx}
                                                                        type="text"
                                                                        value={opt.label}
                                                                        onChange={e => handleOptionChange(idx, oIdx, 'label', e.target.value)}
                                                                        placeholder={t("ex: Entrée Unique 30 jours")}
                                                                        className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-text italic focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                                        title={t("Détail de l'option")}
                                                                    />
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <input
                                                                type="text"
                                                                value={row.details || ''}
                                                                onChange={e => handleRowChange(idx, 'details', e.target.value)}
                                                                placeholder={t("ex: Copie intégrale certifiée")}
                                                                className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-text italic focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                                title={t("Détails inclus")}
                                                            />
                                                        )}
                                                    </td>

                                                    {/* Price FCFA */}
                                                    <td className="p-3">
                                                        {row.options && row.options.length > 0 ? (
                                                            <div className="flex flex-col gap-2">
                                                                {row.options.map((opt, oIdx) => (
                                                                    <input
                                                                        key={oIdx}
                                                                        type="text"
                                                                        value={opt.price_fcfa}
                                                                        onChange={e => handleOptionChange(idx, oIdx, 'price_fcfa', e.target.value)}
                                                                        placeholder={t("ex: 15 000 FCFA")}
                                                                        className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-accent font-medium focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                                        title={t("Tarif (FCFA)")}
                                                                    />
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <input
                                                                type="text"
                                                                value={row.price_fcfa}
                                                                onChange={e => handleRowChange(idx, 'price_fcfa', e.target.value)}
                                                                placeholder={t("ex: 15 000 FCFA")}
                                                                className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-accent font-medium focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                                title={t("Tarif (FCFA)")}
                                                            />
                                                        )}
                                                    </td>

                                                    {/* Price EUR */}
                                                    <td className="p-3">
                                                        {row.options && row.options.length > 0 ? (
                                                            <div className="flex flex-col gap-2">
                                                                {row.options.map((opt, oIdx) => (
                                                                    <div key={oIdx} className="flex items-center gap-1.5">
                                                                        <input
                                                                            type="text"
                                                                            value={opt.price_eur}
                                                                            onChange={e => handleOptionChange(idx, oIdx, 'price_eur', e.target.value)}
                                                                            placeholder={t("ex: 23 €")}
                                                                            className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-heading focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                                            title={t("Tarif (EUR)")}
                                                                        />
                                                                        <button
                                                                            onClick={() => handleDeleteOption(idx, oIdx)}
                                                                            className="p-1.5 hover:bg-panel-hover text-panel-muted hover:text-panel-retard rounded-md transition-colors shrink-0"
                                                                            title={t("Supprimer l'option")}
                                                                        >
                                                                            <Trash2 size={12} />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <input
                                                                type="text"
                                                                value={row.price_eur}
                                                                onChange={e => handleRowChange(idx, 'price_eur', e.target.value)}
                                                                placeholder={t("ex: 23 €")}
                                                                className="w-full bg-panel-badge border border-panel-border rounded-lg px-3 py-2 text-xs text-panel-heading focus:outline-none focus:border-panel-accent focus:bg-panel-hover transition-colors"
                                                                title={t("Tarif (EUR)")}
                                                            />
                                                        )}
                                                    </td>

                                                    {/* Row manipulation */}
                                                    <td className="p-3 text-center">
                                                        <div className="flex items-center justify-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                                                            <button
                                                                onClick={() => handleMoveRow(idx, 'up')}
                                                                disabled={idx === 0}
                                                                title={t("Monter")}
                                                                className="p-1.5 hover:bg-panel-hover hover:text-panel-heading text-panel-muted rounded-md transition-colors disabled:opacity-20"
                                                            >
                                                                <ArrowUp size={12} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleMoveRow(idx, 'down')}
                                                                disabled={idx === activeGrid.rows.length - 1}
                                                                title={t("Descendre")}
                                                                className="p-1.5 hover:bg-panel-hover hover:text-panel-heading text-panel-muted rounded-md transition-colors disabled:opacity-20"
                                                            >
                                                                <ArrowDown size={12} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteRow(idx)}
                                                                title={t("Supprimer")}
                                                                className="p-1.5 hover:bg-panel-hover hover:text-panel-retard text-panel-muted rounded-md transition-colors"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Table footer control */}
                                <div className="p-4 bg-panel-badge border-t border-panel-border">
                                    <button
                                        onClick={handleAddRow}
                                        className="flex items-center justify-center gap-1.5 text-xs font-medium text-panel-muted hover:text-panel-heading bg-panel-surface hover:bg-panel-hover px-4 py-2.5 rounded-xl border border-panel-border transition-colors"
                                    >
                                        <Plus size={14} />
                                        <T>Ajouter une ligne de tarif</T>
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="p-12 text-center bg-panel-surface border border-panel-border rounded-xl text-panel-muted">
                                <Landmark size={32} className="mx-auto mb-3 text-panel-muted" />
                                <T>Veuillez sélectionner ou créer une grille tarifaire.</T>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
