'use client'

import { useTranslation, T } from '@/lib/translation';
import { useForm, useNavigation } from '@refinedev/core'
import { useParams } from 'next/navigation'
import { useState, useEffect } from 'react'
import { ArrowLeft, FloppyDisk as Save, CircleNotch as Loader2 } from '@phosphor-icons/react';
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { GoldenIcon } from '@/components/ui/GoldenIcon'
import { ProcessStep } from '../../page'
import { annoncer } from '@/components/panel/Retours'

const ICON_TYPES = ['cowrie', 'recade', 'drum', 'tata', 'assin', 'passport', 'tree']

export default function ProcessStepEdit() {
    const { t } = useTranslation();
    const { id } = useParams()
    const { list } = useNavigation()
    const { onFinish, query, formLoading } = useForm<ProcessStep>({
        resource: 'process_steps',
        id: id as string,
        redirect: 'list',
        action: 'edit',
        // Aucun notificationProvider Refine : sans ceci un refus restait muet.
        onMutationError: (err) => annoncer(`Enregistrement impossible : ${err?.message || 'erreur'}`),
    })

    const record = query?.data?.data as ProcessStep | undefined

    const [formData, setFormData] = useState<Partial<ProcessStep> & { is_active?: boolean }>({
        title: '',
        description: '',
        icon_type: 'cowrie',
        order: 1,
        is_active: true,
    })

    const [initialized, setInitialized] = useState(false)
    useEffect(() => {
        if (record && !initialized) {
            setFormData({
                title: record.title || '',
                description: record.description || '',
                icon_type: (record.icon_type as any) || 'cowrie',
                order: record.order || 1,
                is_active: (record as unknown as { is_active?: boolean }).is_active !== false,
            })
            setInitialized(true)
        }
    }, [record, initialized])

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault()
        onFinish(formData)
    }

    if (formLoading && !record) {
        return (
            <div className="flex flex-col items-center justify-center py-32">
                <Loader2 className="animate-spin text-panel-accent" size={40} />
            </div>
        )
    }

    return (
        <div className="max-w-3xl mx-auto space-y-8 animate-in fade-in duration-700 pb-20">
            <div className="flex items-center gap-6">
                <button onClick={() => list('process_steps')} title={t("Retour à la liste")} className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-accent transition-colors">
                    <ArrowLeft size={24} />
                </button>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Modifier l&apos;étape</T></h1>
                    <p className="text-xs text-panel-muted mt-1">ID: {id}</p>
                </div>
            </div>

            <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem]">
                <form onSubmit={handleSave} className="space-y-6">
                    <div className="space-y-3">
                        <label htmlFor="title" className="text-xs font-medium text-panel-muted  "><T>Titre</T></label>
                        <input id="title" placeholder={t("Titre de l'étape")} value={formData.title || ''} onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))} required className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-lg font-medium focus:outline-none focus:border-panel-accent" />
                    </div>
                    <div className="space-y-3">
                        <label htmlFor="description" className="text-xs font-medium text-panel-muted  "><T>Description</T></label>
                        <textarea id="description" placeholder={t("Description de l'étape")} value={formData.description || ''} onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))} rows={3} required className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm focus:outline-none resize-none" />
                    </div>
                    <div className="space-y-3">
                        <label className="text-xs font-medium text-panel-muted  "><T>Icône</T></label>
                        <div className="flex gap-3 flex-wrap">
                            {ICON_TYPES.map((type) => (
                                <button key={type} type="button" onClick={() => setFormData((p) => ({ ...p, icon_type: type }))} aria-label={`Icône ${type}`} aria-pressed={formData.icon_type === type} className={`p-4 rounded-xl border-2 transition-colors ${formData.icon_type === type ? 'border-panel-accent bg-panel-surface' : 'border-panel-border bg-panel-surface'}`}>
                                    {/* @ts-expect-error: GoldenIcon type is historically flexible */}
                                    <GoldenIcon type={type} size={24} />
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div className="space-y-3">
                            <label htmlFor="order" className="text-xs font-medium text-panel-muted  "><T>Ordre</T></label>
                            <input id="order" type="number" placeholder="1" value={formData.order ?? 1} onChange={(e) => setFormData((p) => ({ ...p, order: parseInt(e.target.value) || 1 }))} className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading font-mono focus:outline-none" />
                        </div>
                        <div className="space-y-3">
                            <label className="text-xs font-medium text-panel-muted  "><T>Visible</T></label>
                            <button
                                type="button"
                                onClick={() => setFormData((p) => ({ ...p, is_active: !p.is_active }))}
                                className={`w-full py-4 px-6 rounded-xl font-medium text-sm transition-colors ${formData.is_active ? 'bg-panel-accent-soft text-panel-accent border-2 border-panel-border-strong' : 'bg-panel-surface text-panel-retard border-2 border-panel-border'}`}
                            >
                                {formData.is_active ? ' Active' : ' Masquée'}
                            </button>
                        </div>
                    </div>
                    <Button type="submit" disabled={formLoading} className="bg-panel-action text-panel-on-action h-14 px-10 rounded-2xl font-medium  gap-3">
                        {formLoading ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
                        METTRE À JOUR
                    </Button>
                </form>
            </Card>
        </div>
    )
}
