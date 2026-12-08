'use client'

import { useTranslation, T } from '@/lib/translation';
import { useForm, useNavigation } from '@refinedev/core'
import { useState } from 'react'
import { ArrowLeft, FloppyDisk as Save, CircleNotch as Loader2 } from '@phosphor-icons/react';
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { GoldenIcon } from '@/components/ui/GoldenIcon'
import { annoncer } from '@/components/panel/Retours'

const ICON_TYPES = ['cowrie', 'recade', 'drum', 'tata', 'assin', 'passport', 'tree']

export default function ProcessStepCreate() {
    const { t } = useTranslation();
    const { list } = useNavigation()
    const { onFinish, formLoading } = useForm({
        resource: 'process_steps',
        redirect: 'list',
        action: 'create',
        // Aucun notificationProvider Refine : sans ceci un refus restait muet.
        onMutationError: (err) => annoncer(`Enregistrement impossible : ${err?.message || 'erreur'}`),
    })

    const [formData, setFormData] = useState({
        title: '',
        description: '',
        icon_type: 'cowrie',
        order: 1,
        is_active: true,
    })

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault()
        onFinish(formData)
    }

    return (
        <div className="max-w-3xl mx-auto space-y-8 animate-in fade-in duration-700 pb-20">
            <div className="flex items-center gap-6">
                <button
                    onClick={() => list('process_steps')}
                    title={t("Retour à la liste")}
                    className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-accent transition-colors"
                >
                    <ArrowLeft size={24} />
                </button>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Nouvelle étape</T></h1>
                    <p className="text-xs text-panel-muted mt-1"><T>Section &quot;Votre Parcours&quot;</T></p>
                </div>
            </div>

            <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem]">
                <form onSubmit={handleSave} className="space-y-6">
                    <div className="space-y-3">
                        <label htmlFor="title" className="text-xs font-medium text-panel-muted  "><T>Titre de l&apos;étape</T></label>
                        <input
                            id="title"
                            value={formData.title}
                            onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))}
                            placeholder={t("Ex: Prise de contact")}
                            required
                            className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-lg font-medium focus:outline-none focus:border-panel-accent"
                        />
                    </div>
                    <div className="space-y-3">
                        <label htmlFor="description" className="text-xs font-medium text-panel-muted  "><T>Description</T></label>
                        <textarea
                            id="description"
                            value={formData.description}
                            onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                            placeholder={t("Description courte...")}
                            rows={3}
                            required
                            className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm focus:outline-none resize-none"
                        />
                    </div>
                    <div className="space-y-3">
                        <label className="text-xs font-medium text-panel-muted  "><T>Icône</T></label>
                        <div className="flex gap-3 flex-wrap">
                            {ICON_TYPES.map((type) => (
                                <button
                                    key={type}
                                    type="button"
                                    onClick={() => setFormData((p) => ({ ...p, icon_type: type }))}
                                    aria-label={`Icône ${type}`}
                                    aria-pressed={formData.icon_type === type}
                                    className={`p-4 rounded-xl border-2 transition-colors ${formData.icon_type === type ? 'border-panel-accent bg-panel-surface' : 'border-panel-border bg-panel-surface'}`}
                                >
                                    {/* @ts-expect-error type is string from map but GoldenIcon expects specific union */}
                                    <GoldenIcon type={type} size={24} />
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="space-y-3">
                        <label htmlFor="order" className="text-xs font-medium text-panel-muted  "><T>Ordre d&apos;affichage</T></label>
                        <input
                            id="order"
                            type="number"
                            value={formData.order}
                            onChange={(e) => setFormData((p) => ({ ...p, order: parseInt(e.target.value) || 1 }))}
                            title={t("Ordre d'affichage")}
                            placeholder="1"
                            className="w-32 bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading font-mono focus:outline-none"
                        />
                    </div>
                    <Button type="submit" disabled={formLoading} className="bg-panel-action text-panel-on-action h-14 px-10 rounded-2xl font-medium  gap-3">
                        {formLoading ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
                        CRÉER L&apos;ÉTAPE
                    </Button>
                </form>
            </Card>
        </div>
    )
}
