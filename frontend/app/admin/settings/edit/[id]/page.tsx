'use client';

import { useTranslation, T } from '@/lib/translation';
import { useForm, useNavigation, useOne } from "@refinedev/core";
import { ArrowLeft, FloppyDisk as Save, ShieldCheck, Database, GridFour as LayoutGrid, CircleNotch as Loader2 } from '@phosphor-icons/react';
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useParams } from "next/navigation";
import { annoncer } from '@/components/panel/Retours'

interface Setting {
    id: string;
    key: string;
    value: string;
    category?: string;
}

export default function SettingsEdit() {
    const { t } = useTranslation();
    const params = useParams();
    // La table `settings` n'a PAS de colonne id : sa clé primaire est `key`.
    // Avant, useOne/useForm filtraient sur id → lecture vide et enregistrement en échec.
    const id = decodeURIComponent(params.id as string);
    const { list } = useNavigation();

    const queryResult = useOne<Setting>({
        resource: "settings",
        id,
        meta: { idColumnName: "key" },
    });
    const queryInternal = queryResult as unknown as Record<string, unknown>
    const queryObj = (queryInternal.query ?? queryInternal) as Record<string, boolean | undefined>
    const itemData = queryResult.result
        ? { data: queryResult.result }
        : (queryInternal.data as { data?: Setting } | undefined)
    const isFetching = queryObj.isLoading ?? false

    const { onFinish, formLoading } = useForm({
        resource: "settings",
        action: "edit",
        id,
        redirect: "list",
        meta: { idColumnName: "key" },
        // Aucun notificationProvider Refine : sans ceci un refus restait muet.
        onMutationError: (err) => annoncer(`Réglage non enregistré : ${err?.message || 'erreur'}`),
    });

    const [formData, setFormData] = useState<Partial<Setting>>({
        key: "",
        value: ""
    });

    useEffect(() => {
        if (itemData?.data) {
            setFormData({
                key: itemData.data.key || "",
                value: itemData.data.value || ""
            });
        }
    }, [itemData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData((prev: Partial<Setting>) => ({ ...prev, [name]: value }));
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        // La clé (clé primaire) n'est pas réécrite : seule la valeur change.
        onFinish({ value: formData.value ?? "", updated_at: new Date().toISOString() });
    };

    if (isFetching) {
        return (
            <div className="min-h-[50vh] flex flex-col items-center justify-center">
                <Loader2 className="animate-spin text-panel-accent mb-4" size={40} />
                <p className="text-xs text-panel-muted font-medium  "><T>Chargement du bloc...</T></p>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8 bg-panel-surface p-6 rounded-[2.5rem] border border-panel-border ">
                <div className="flex items-center gap-6">
                    <button
                        onClick={() => list("settings")}
                        title="Retour aux réglages"
                        className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-accent transition-colors"
                    >
                        <ArrowLeft size={24} />
                    </button>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Réglage</T> <span className=" text-panel-heading   "><T>noeud</T></span></h1>
                        <p className="text-xs text-panel-muted font-medium   mt-1"><T>Paramètres avancés</T></p>
                    </div>
                </div>

                <Button
                    onClick={handleSave}
                    disabled={formLoading}
                    className="w-full md:w-auto bg-panel-action text-panel-on-action hover:bg-panel-action-hover h-16 px-10 rounded-[1.5rem] font-medium  gap-3"
                >
                    {formLoading ? <Loader2 size={24} className="animate-spin" /> : <Save size={20} />}
                    ENREGISTRER
                </Button>
            </div>

            <Card className="bg-panel-surface border-panel-border p-12 rounded-[3.5rem] shadow-3xl">
                <form className="space-y-10">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                        {/* Clé */}
                        <div className="space-y-4">
                            <label className="text-xs font-medium text-panel-accent   ml-1 flex items-center gap-2">
                                <Database size={14} /> Clé Identifiant
                            </label>
                            <input aria-label="Clé Identifiant"
                                name="key"
                                value={formData.key || ''}
                                readOnly
                                title="Clé primaire : non modifiable"
                                placeholder={t("ex: contact_email")}
                                className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-5 px-6 text-panel-heading text-sm font-medium font-mono focus:outline-none focus:border-panel-accent transition-colors"
                            />
                            <p className="text-xs text-panel-muted font-medium ml-1 uppercase"><T>Identifiant utilisé dans le code (minuscules, sans espace)</T></p>
                        </div>
                    </div>

                    {/* Valeur */}
                    <div className="space-y-4">
                        <label className="text-xs font-medium text-panel-accent   ml-1 flex items-center gap-2">
                            <LayoutGrid size={14} /> Valeur
                        </label>
                        <textarea aria-label="Valeur"
                            name="value"
                            value={formData.value || ''}
                            onChange={handleChange}
                            rows={8}
                            placeholder={t("ex: contact@retour-gagnant.com")}
                            className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-6 px-8 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-accent transition-colors font-mono"
                        />
                        <p className="text-xs text-panel-muted font-medium ml-1 uppercase"><T>La valeur peut être du texte, JSON, ou une URL</T></p>
                    </div>
                </form>
            </Card>

            {/* Warning block */}
            <div className="bg-panel-badge border border-panel-border rounded-[2rem] p-6 flex items-start gap-6">
                <div className="w-12 h-12 rounded-xl bg-panel-badge text-panel-retard flex items-center justify-center shrink-0">
                    <ShieldCheck size={24} />
                </div>
                <div>
                    <h4 className="text-panel-retard font-medium text-sm   mb-1"><T>Attention</T></h4>
                    <p className="text-panel-muted text-xs font-medium leading-relaxed">
                        La modification de ces variables système peut altérer le fonctionnement public de l’application. Soyez certain des changements apportés.
                    </p>
                </div>
            </div>
        </div>
    );
}
