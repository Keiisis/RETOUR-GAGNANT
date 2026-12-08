'use client';

import { useTranslation, T } from '@/lib/translation';
import { useForm, useNavigation, useOne } from "@refinedev/core";
import { ArrowLeft, FloppyDisk as Save, Image as ImageIcon, CloudArrowUp as CloudUpload, CircleNotch as Loader2, Tag, TextT as Type } from '@phosphor-icons/react';
import Image from "next/image";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useParams } from "next/navigation";
import { GalleryItem } from "../../page";
import { annoncer } from '@/components/panel/Retours'

export default function GalleryEdit() {
    const { t } = useTranslation();
    const params = useParams();
    const id = params.id as string;
    const { list } = useNavigation();

    const galleryQuery = useOne<GalleryItem>({
        resource: "gallery",
        id,
    });
    const galleryInternal = galleryQuery as unknown as Record<string, unknown>
    const isFetching = (galleryInternal.query as Record<string, boolean> | undefined)?.isLoading ?? false
    const itemData = galleryQuery.result ?? (galleryInternal.data as { data?: GalleryItem } | undefined)?.data;

    const { onFinish, formLoading } = useForm<GalleryItem>({
        resource: "gallery",
        action: "edit",
        id,
        redirect: "list",
        // Aucun notificationProvider Refine : sans ceci un refus restait muet.
        onMutationError: (err) => annoncer(`Enregistrement impossible : ${err?.message || 'erreur'}`),
    });

    const [formData, setFormData] = useState<Partial<GalleryItem> & { alt?: string }>({
        url: "",
        title: "",
        category: "general",
        alt: ""
    });

    useEffect(() => {
        if (itemData) {
            setFormData({
                url: itemData.url || itemData.image || itemData.image_url || "",
                title: itemData.title || "",
                category: itemData.category || itemData.type || "general",
                alt: itemData.title || ""
            });
        }
    }, [itemData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData((prev: Partial<GalleryItem> & { alt?: string }) => ({ ...prev, [name]: value }));
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        onFinish({
            url: formData.url,
            title: formData.title,
            category: formData.category,
            // Plus de `alt` (colonne inexistante dans gallery → chaque mise à jour
            // échouait) ni d'écrasement de `type` (valeur réelle 'image') par la catégorie.
        });
    };

    if (isFetching) {
        return (
            <div className="min-h-[50vh] flex flex-col items-center justify-center">
                <Loader2 className="animate-spin text-panel-accent mb-4" size={40} />
                <p className="text-xs text-panel-muted font-medium  "><T>Chargement de l&apos;image...</T></p>
            </div>
        );
    }

    return (
        <div className="max-w-5xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8 bg-panel-surface p-6 rounded-[2.5rem] border border-panel-border ">
                <div className="flex items-center gap-6">
                    <button
                        onClick={() => list("gallery")}
                        title="Retour à la galerie"
                        className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-accent transition-colors"
                    >
                        <ArrowLeft size={24} />
                    </button>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>ÉDITER l&apos;</T><span><T>Acte visuel</T></span></h1>
                        <p className="text-xs text-panel-muted font-medium   mt-1"><T>Imagerie &amp; esthétique Diaspora</T></p>
                    </div>
                </div>

                <Button
                    onClick={handleSave}
                    disabled={formLoading}
                    className="w-full md:w-auto bg-panel-action text-panel-on-action h-16 px-10 rounded-[1.5rem] font-medium  gap-3 shadow-2xl"
                >
                    {formLoading ? <Loader2 size={24} className="animate-spin" /> : <Save size={20} />}
                    METTRE A JOUR
                </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
                {/* Form Section */}
                <div className="space-y-8">
                    <Card className="bg-panel-surface border-panel-border p-10 rounded-[3rem] shadow-3xl">
                        <form className="space-y-8">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                    <CloudUpload size={14} className="text-panel-muted" /> URL de l&apos;Image
                                </label>
                                <input aria-label="URL de l&apos;Image"
                                    name="url"
                                    value={formData.url || ''}
                                    onChange={handleChange}
                                    placeholder="https://..."
                                    className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-xs font-mono focus:outline-none focus:border-panel-border transition-colors"
                                />
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                    <Type size={14} /> Titre de l&apos;image
                                </label>
                                <input aria-label="Titre de l&apos;image"
                                    name="title"
                                    value={formData.title || ''}
                                    onChange={handleChange}
                                    placeholder={t("Ex: Villa Cotonou 2024")}
                                    className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none"
                                />
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                    <Tag size={14} /> Catégorie
                                </label>
                                <select aria-label="Catégorie"
                                    name="category"
                                    title="Sélectionner une catégorie"
                                    value={formData.category}
                                    onChange={handleChange}
                                    className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none appearance-none"
                                >
                                    <option value="general"><T>Général</T></option>
                                    <option value="heritage"><T>Patrimoine</T></option>
                                    <option value="construction"><T>Chantiers</T></option>
                                    <option value="tourisme"><T>Tourisme</T></option>
                                    <option value="hero"><T>Bannière</T></option>
                                    <option value="gallery"><T>Galerie normale</T></option>
                                </select>
                            </div>
                        </form>
                    </Card>
                </div>

                {/* Preview Section */}
                <div className="space-y-8">
                    <span className="text-xs font-medium text-panel-muted   ml-1"><T>Développement visuel</T></span>
                    <div className="aspect-square relative rounded-[3.5rem] overflow-hidden border-4 border-panel-border shadow-3xl bg-panel-badge flex flex-col items-center justify-center p-10">
                        {formData.url ? (
                            <>
                                <Image src={formData.url} alt={t("Preview")} fill className="object-cover animate-in fade-in duration-1000" />
                                <div className="absolute inset-0 bg-panel-bg  opacity-0 hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-12 text-center text-panel-heading">
                                    <h3 className="text-2xl font-medium font-heading mb-2">{formData.title || 'Sans titre'}</h3>
                                    <span className="text-xs font-medium   text-panel-accent">{formData.category}</span>
                                </div>
                            </>
                        ) : (
                            <div className="text-center space-y-4">
                                <div className="w-20 h-20 rounded-3xl bg-panel-badge flex items-center justify-center mx-auto mb-6">
                                    <ImageIcon size={40} className="text-panel-faint" />
                                </div>
                                <p className="text-xs text-panel-faint font-medium  "><T>En attente de liaison...</T></p>
                                <p className="text-xs text-panel-faint uppercase"><T>L&apos;aperçu se générera automatiquement</T></p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
