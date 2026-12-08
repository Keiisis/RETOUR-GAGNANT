'use client'

import { useTranslation, T } from '@/lib/translation';
import { useList, useNavigation, useDelete } from '@refinedev/core'
import { Plus, Trash as Trash2, Pencil as Edit2, DotsSixVertical as GripVertical, CircleNotch as Loader2 } from '@phosphor-icons/react';
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { GoldenIcon } from '@/components/ui/GoldenIcon'
import { BaseRecord } from '@refinedev/core'
import { annoncer, confirmer } from '@/components/panel/Retours'

export interface ProcessStep extends BaseRecord {
    id: string;
    title?: string;
    description?: string;
    icon_type?: string;
    order?: number;
    created_at?: string;
}

export default function ProcessStepsList() {
    const { t } = useTranslation();
    const { create, edit } = useNavigation()
    const queryResult = useList<ProcessStep>({
        resource: 'process_steps',
        sorters: [{ field: 'order', order: 'asc' }],
    })

    const returnedData = (queryResult as unknown as { data?: { data: ProcessStep[] }, query?: { data?: { data: ProcessStep[] } } }).data ||
        (queryResult as unknown as { query?: { data?: { data: ProcessStep[] } } }).query?.data;
    const isLoading = (queryResult as unknown as { isLoading?: boolean }).isLoading ||
        (queryResult as unknown as { query?: { isLoading?: boolean } }).query?.isLoading;

    const { mutate: deleteItem } = useDelete()

    const items = returnedData?.data || []

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-32">
                <Loader2 className="animate-spin text-panel-accent" size={40} />
            </div>
        )
    }

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
                <div className="space-y-2">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">
                        Votre <span className=" text-panel-heading   "><T>parcours</T></span>
                    </h1>
                    <p className="text-panel-muted max-w-xl text-sm"><T>Gérez les étapes de la démarche affichées sur le site public.</T></p>
                </div>
                <Button
                    onClick={() => create('process_steps')}
                    className="bg-panel-action text-panel-on-action h-14 px-8 rounded-2xl font-medium  gap-2 shadow-xl"
                >
                    <Plus size={20} /> AJOUTER UNE ÉTAPE
                </Button>
            </div>

            {/* Steps List */}
            <div className="space-y-4">
                {items.map((step, index: number) => (
                    <Card
                        key={step.id}
                        className="bg-panel-surface border-panel-border rounded-xl p-6 flex items-center justify-between hover:border-panel-border transition-colors group"
                    >
                        <div className="flex items-center gap-6">
                            <div className="text-panel-faint">
                                <GripVertical size={20} />
                            </div>
                            <div className="w-12 h-12 rounded-2xl bg-panel-badge border border-panel-border-strong flex items-center justify-center">
                                <span className="text-panel-accent font-medium text-lg">{index + 1}</span>
                            </div>
                            <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                {/* @ts-ignore */}
                                <GoldenIcon type={step.icon_type || 'cowrie'} size={24} />
                            </div>
                            <div>
                                <h3 className="text-panel-heading font-medium text-lg">{step.title}</h3>
                                <p className="text-panel-muted text-sm mt-1">{step.description}</p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                                onClick={() => edit('process_steps', step.id)}
                                className="p-3 bg-panel-badge text-panel-muted rounded-xl hover:bg-panel-action-hover hover:text-panel-on-action transition-colors"
                                title={t("Modifier")}
                            >
                                <Edit2 size={16} />
                            </button>
                            <button
                                onClick={async () => {
                                    if (await confirmer('Supprimer cette étape ?')) deleteItem({ resource: 'process_steps', id: step.id }, { onError: (err: unknown) => annoncer(`Suppression impossible : ${(err as { message?: string })?.message || 'erreur'}`) })
                                }}
                                className="p-3 bg-panel-badge text-panel-muted rounded-xl hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors"
                                title={t("Supprimer")}
                            >
                                <Trash2 size={16} />
                            </button>
                        </div>
                    </Card>
                ))}
            </div>
        </div>
    )
}
