'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { Tag, Plus, Trash as Trash2, CircleNotch as Loader2, MagnifyingGlass as Search, FloppyDisk as Save, Copy, ArrowLeft, Percent, Hash } from '@phosphor-icons/react';
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { annoncer, confirmer } from '@/components/panel/Retours'

interface Coupon {
    id: string
    code: string
    discount_type: 'percentage' | 'fixed'
    discount_value: number
    min_order_amount: number
    max_uses: number
    current_uses: number
    is_active: boolean
    expires_at: string | null
    created_at: string
}

export default function CouponsPage() {
    const { t } = useTranslation();
    const [coupons, setCoupons] = useState<Coupon[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [showForm, setShowForm] = useState(false)
    const [saving, setSaving] = useState(false)

    // New coupon form
    const [newCode, setNewCode] = useState('')
    const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage')
    const [discountValue, setDiscountValue] = useState(10)
    const [minOrder, setMinOrder] = useState(0)
    const [maxUses, setMaxUses] = useState(100)
    const [expiresAt, setExpiresAt] = useState('')

    const loadCoupons = useCallback(async () => {
        const { data } = await supabase
            .from('coupons')
            .select('*')
            .order('created_at', { ascending: false })
        setCoupons(data || [])
        setLoading(false)
    }, [])

    const [mounted, setMounted] = useState(false)
    useEffect(() => {
        setMounted(true)
        loadCoupons()
    }, [loadCoupons])

    const formatDateSafe = (val: string | null) => {
        if (!mounted || !val) return '-'
        const d = new Date(val)
        return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('fr-FR')
    }

    const generateCode = () => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
        let code = 'RG-'
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)]
        setNewCode(code)
    }

    const createCoupon = async () => {
        if (!newCode.trim()) return
        setSaving(true)
        const { error } = await supabase.from('coupons').insert({
            code: newCode.toUpperCase(),
            discount_type: discountType,
            discount_value: discountValue,
            min_order_amount: minOrder,
            max_uses: maxUses,
            current_uses: 0,
            is_active: true,
            expires_at: expiresAt || null,
        })
        setSaving(false)
        // Formulaire conservé si la création a échoué (sinon la saisie est perdue).
        if (error) { annoncer(`Création du coupon impossible : ${error.message}`); return }
        setShowForm(false)
        setNewCode('')
        loadCoupons()
    }

    // .select('id') : sous RLS, une écriture refusée ne lève pas d'erreur (0 ligne touchée).
    const toggleCoupon = async (id: string, active: boolean) => {
        const { data, error } = await supabase.from('coupons').update({ is_active: !active }).eq('id', id).select('id')
        if (error || !data?.length) annoncer(`Statut du coupon non modifié : ${error?.message || 'aucune ligne mise à jour (droits insuffisants ?)'}`)
        loadCoupons()
    }

    const deleteCoupon = async (id: string) => {
        if (!await confirmer('Supprimer définitivement ce coupon ?')) return
        const { data, error } = await supabase.from('coupons').delete().eq('id', id).select('id')
        // Un coupon déjà utilisé par une commande (orders.coupon_id) peut être protégé par clé étrangère.
        if (error || !data?.length) annoncer(`Suppression impossible : ${error?.message || 'aucune ligne supprimée (droits insuffisants ?)'}`)
        loadCoupons()
    }

    const filtered = coupons.filter(c =>
        c.code.toLowerCase().includes(search.toLowerCase())
    )

    const formatPrice = (n: number) => new Intl.NumberFormat('fr-FR').format(n)

    if (loading) {
        return (
            <div className="flex justify-center py-32">
                <Loader2 size={48} className="animate-spin text-panel-accent" />
            </div>
        )
    }

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                <div className="flex items-center gap-4">
                    <Link href="/admin/boutique">
                        <button className="p-3 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-heading transition-colors" title={t("Retour")}>
                            <ArrowLeft size={18} />
                        </button>
                    </Link>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                            Gestion des <span className=" text-panel-heading   "><T>coupons</T></span>
                        </h1>
                    </div>
                </div>

                <Button
                    onClick={() => { setShowForm(true); generateCode() }}
                    className="h-14 px-8 rounded-2xl bg-panel-action text-panel-on-action font-medium  gap-2 shadow-xl hover:bg-panel-action-hover hover:text-panel-heading"
                >
                    <Plus size={18} /> NOUVEAU COUPON
                </Button>
            </div>

            {/* Search */}
            <div className="relative max-w-md">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-faint" />
                <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder={t("Rechercher un code...")}
                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 pl-11 pr-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent transition-colors"
                />
            </div>

            {/* New Coupon Form */}
            {showForm && (
                <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
                    <Card className="bg-panel-surface border-panel-border rounded-[2rem] overflow-hidden">
                        <CardHeader className="p-8 border-b border-panel-border">
                            <CardTitle className="text-lg font-medium text-panel-heading font-heading"><T>Créer un coupon</T></CardTitle>
                        </CardHeader>
                        <CardContent className="p-8 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label htmlFor="coupon-code" className="text-xs font-medium text-panel-muted   mb-1.5 block"><T>Code *</T></label>
                                    <div className="flex gap-2">
                                        <input id="coupon-code" type="text" value={newCode} onChange={e => setNewCode(e.target.value.toUpperCase())} placeholder={t("BENIN10")} className="flex-1 bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-accent" />
                                        <button onClick={generateCode} className="px-4 rounded-xl bg-panel-surface border border-panel-border text-panel-muted hover:text-panel-accent transition-colors" title={t("Générer un code")}>
                                            <Hash size={16} />
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <label className="text-xs font-medium text-panel-muted   mb-1.5 block"><T>Type de réduction</T></label>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => setDiscountType('percentage')}
                                            className={cn('flex-1 py-3 rounded-xl text-sm font-medium border transition-colors', discountType === 'percentage' ? 'bg-panel-surface border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-muted')}
                                        >
                                            <Percent size={14} className="inline mr-1" /> Pourcentage
                                        </button>
                                        <button
                                            onClick={() => setDiscountType('fixed')}
                                            className={cn('flex-1 py-3 rounded-xl text-sm font-medium border transition-colors', discountType === 'fixed' ? 'bg-panel-surface border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-muted')}
                                        >
                                            XOF Fixe
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <label htmlFor="coupon-value" className="text-xs font-medium text-panel-muted   mb-1.5 block">Valeur {discountType === 'percentage' ? '(%)' : '(XOF)'}</label>
                                    <input id="coupon-value" type="number" value={discountValue} onChange={e => setDiscountValue(Number(e.target.value))} className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                </div>

                                <div>
                                    <label htmlFor="coupon-min" className="text-xs font-medium text-panel-muted   mb-1.5 block"><T>Commande minimum (XOF)</T></label>
                                    <input id="coupon-min" type="number" value={minOrder} onChange={e => setMinOrder(Number(e.target.value))} className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                </div>

                                <div>
                                    <label htmlFor="coupon-max" className="text-xs font-medium text-panel-muted   mb-1.5 block"><T>Utilisations max</T></label>
                                    <input id="coupon-max" type="number" value={maxUses} onChange={e => setMaxUses(Number(e.target.value))} className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                </div>

                                <div>
                                    <label htmlFor="coupon-expires" className="text-xs font-medium text-panel-muted   mb-1.5 block"><T>Expire le (optionnel)</T></label>
                                    <input id="coupon-expires" type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                </div>
                            </div>

                            <div className="flex justify-end gap-3">
                                <Button onClick={() => setShowForm(false)} variant="outline" className="h-12 px-6 rounded-xl border-panel-border text-panel-muted"><T>Annuler</T></Button>
                                <Button onClick={createCoupon} disabled={saving || !newCode.trim()} className="h-12 px-8 rounded-xl bg-panel-action text-panel-on-action font-medium gap-2">
                                    {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                    Créer
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </motion.div>
            )}

            {/* Coupons List */}
            <div className="space-y-4">
                {filtered.length === 0 ? (
                    <div className="text-center py-20">
                        <Tag size={48} className="text-panel-muted mx-auto mb-4" />
                        <p className="text-panel-muted font-medium"><T>Aucun coupon</T></p>
                    </div>
                ) : (
                    filtered.map((coupon, i) => {
                        const expired = mounted && coupon.expires_at && !isNaN(new Date(coupon.expires_at).getTime())
                            ? (new Date(coupon.expires_at) < new Date())
                            : false
                        const exhausted = coupon.current_uses >= coupon.max_uses
                        const isValid = coupon.is_active && !expired && !exhausted

                        return (
                            <motion.div
                                key={coupon.id}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: i * 0.05 }}
                            >
                                <div className={cn(
                                    'flex flex-col md:flex-row items-start md:items-center justify-between p-6 rounded-xl border transition-colors',
                                    isValid ? 'bg-panel-badge border-panel-border' : 'bg-panel-badge border-panel-border opacity-50'
                                )}>
                                    <div className="flex items-center gap-5">
                                        <div className={cn(
                                            'w-14 h-14 rounded-2xl flex items-center justify-center font-medium text-lg border',
                                            isValid ? 'bg-panel-badge border-panel-border-strong text-panel-accent' : 'bg-panel-badge border-panel-border text-panel-faint'
                                        )}>
                                            <Tag size={20} />
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-3">
                                                <span className="text-lg font-medium text-panel-heading font-mono ">{coupon.code}</span>
                                                <button
                                                    onClick={() => navigator.clipboard.writeText(coupon.code)}
                                                    className="text-panel-faint hover:text-panel-accent transition-colors"
                                                    title={t("Copier le code")}
                                                >
                                                    <Copy size={14} />
                                                </button>
                                                {isValid ? (
                                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium   bg-panel-accent-soft text-panel-accent border border-panel-border-strong"><T>Actif</T></span>
                                                ) : expired ? (
                                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium   bg-panel-badge text-panel-retard border border-panel-border"><T>Expire</T></span>
                                                ) : exhausted ? (
                                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium   bg-panel-badge text-panel-muted border border-panel-border"><T>Épuisé</T></span>
                                                ) : (
                                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium   bg-panel-badge text-panel-muted border border-panel-border"><T>Inactif</T></span>
                                                )}
                                            </div>
                                            <p className="text-xs text-panel-muted mt-1">
                                                -{coupon.discount_type === 'percentage' ? `${coupon.discount_value}\u202f%` : `${formatPrice(coupon.discount_value)} XOF`}
                                                {coupon.min_order_amount > 0 && ` • Min. ${formatPrice(coupon.min_order_amount)} XOF`}
                                                {coupon.expires_at && ` • Expire: ${formatDateSafe(coupon.expires_at)}`}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-4 mt-4 md:mt-0">
                                        <span className="text-xs text-panel-muted font-mono">{coupon.current_uses}/{coupon.max_uses} utilisations</span>
                                        <button onClick={() => toggleCoupon(coupon.id, coupon.is_active)} className={cn('px-4 py-2 rounded-xl text-xs font-medium   border transition-colors', coupon.is_active ? 'border-panel-border text-panel-retard hover:bg-panel-hover' : 'border-panel-border-strong text-panel-accent hover:bg-panel-hover')}>
                                            {coupon.is_active ? 'Désactiver' : 'Activer'}
                                        </button>
                                        <button onClick={() => deleteCoupon(coupon.id)} className="p-2 rounded-xl text-panel-faint hover:text-panel-retard hover:bg-panel-hover transition-colors" title={t("Supprimer le coupon")}>
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            </motion.div>
                        )
                    })
                )}
            </div>
        </div>
    )
}
