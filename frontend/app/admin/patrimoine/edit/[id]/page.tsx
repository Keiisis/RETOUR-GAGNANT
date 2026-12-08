'use client';

import { useTranslation, T } from '@/lib/translation';
import { useForm, useNavigation, useList } from "@refinedev/core";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, FloppyDisk as Save, MapPin, Image as ImageIcon, Sparkle as Sparkles, CircleNotch as Loader2, Plus, Trash as Trash2, GridFour as Grid, Check, X } from '@phosphor-icons/react';
import Image from "next/image";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { Patrimoine } from "../../page";
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

export default function PatrimonioEdit() {
    const { t } = useTranslation();
    const { id } = useParams();
    const { list } = useNavigation();

    const { onFinish, query, formLoading } = useForm<Patrimoine>({
        resource: "patrimoine",
        id: id as string,
        redirect: "list",
        action: "edit",
        // Aucun notificationProvider Refine : sans ceci un refus restait muet.
        onMutationError: (err) => annoncer(`Enregistrement impossible : ${err?.message || 'erreur'}`),
    });

    const { query: galleryQuery } = useList<{ id: string, url?: string, image_url?: string }>({
        resource: "gallery",
        pagination: { pageSize: 100 }
    });

    const galleryData = galleryQuery?.data;
    const record = query?.data?.data;
    const [formData, setFormData] = useState<Partial<Patrimoine>>({
        title: "",
        location: "",
        description: "",
        imagename: "",
        gallery: []
    });

    const [isGalleryModalOpen, setIsGalleryModalOpen] = useState(false);

    useEffect(() => {
        if (record) {
            setFormData({
                title: record.title || "",
                location: record.location || "",
                description: record.description || "",
                imagename: record.imagename || record.imageName || "",
                gallery: record.gallery || []
            });
        }
    }, [record]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const toggleGalleryImage = (url: string) => {
        const currentGallery = [...(formData.gallery || [])];
        const index = currentGallery.indexOf(url);
        if (index > -1) {
            currentGallery.splice(index, 1);
        } else {
            currentGallery.push(url);
        }
        setFormData((prev) => ({ ...prev, gallery: currentGallery }));
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        onFinish(formData);
    };

    const [isOptimizing, setIsOptimizing] = useState(false);

    const handleOptimize = async () => {
        if (!formData.description) return;
        setIsOptimizing(true);
        try {
            const resp = await fetch('/api/ai/optimize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: formData.description,
                    type: 'patrimoine'
                })
            });
            const data = await resp.json();
            if (data.text) {
                setFormData((prev) => ({ ...prev, description: data.text }));
            }
        } catch (error) {
            console.error(error);
        } finally {
            setIsOptimizing(false);
        }
    };

    if (formLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-32 space-y-4">
                <Loader2 className="animate-spin text-panel-accent" size={40} />
                <p className="text-panel-muted font-mono text-sm"><T>Synchronisation avec l&apos;archive...</T></p>
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto space-y-12 animate-in slide-in-from-bottom-4 duration-700 pb-20">
            {/* Navigation Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-8 bg-panel-surface p-6 rounded-[2.5rem] border border-panel-border ">
                <div className="flex items-center gap-6">
                    <button
                        onClick={() => list("patrimoine")}
                        title="Retour au patrimoine"
                        className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-accent hover:bg-panel-hover transition-colors shadow-2xl group"
                    >
                        <ArrowLeft size={24} className=" transition-transform" />
                    </button>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Configuration de l&apos;archive</T></h1>
                        <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs text-panel-muted font-medium  "><T>Node ID:</T></span>
                            <span className="text-panel-heading font-mono text-xs">{id}</span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-4 w-full lg:w-auto">
                    <Button
                        onClick={handleSave}
                        disabled={formLoading}
                        className="flex-1 lg:flex-none bg-panel-action text-panel-on-action font-medium  gap-3 px-10 h-16 rounded-[1.5rem]   transition-colors border-none"
                    >
                        <Save size={20} /> PUBLIER LES MISES À JOUR
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-12">
                {/* Form Section */}
                <div className="xl:col-span-8 space-y-8">
                    {/* Basic Info */}
                    <Card className="bg-panel-surface border-panel-border p-10 rounded-[3rem] shadow-3xl overflow-hidden relative">
                        <div className="absolute top-0 left-0 w-full h-1 bg-panel-action opacity-30" />
                        <form className="space-y-10">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-heading   ml-1 flex items-center gap-2">
                                    <Sparkles size={14} /> Désignation Officielle
                                </label>
                                <input aria-label="Désignation Officielle"
                                    name="title"
                                    value={formData.title || ''}
                                    onChange={handleChange}
                                    placeholder={t("Ex: Palais Royaux d'Abomey")}
                                    className="w-full bg-panel-badge border-2 border-panel-border rounded-[1.5rem] py-5 px-8 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors text-2xl font-medium font-heading placeholder:text-panel-muted"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                        <MapPin size={14} className="text-panel-accent" /> Emplacement Stratégique
                                    </label>
                                    <input aria-label="Emplacement Stratégique"
                                        name="location"
                                        value={formData.location || ''}
                                        onChange={handleChange}
                                        placeholder={t("Ex: Abomey, sud Bénin")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-accent transition-colors"
                                    />
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                        <ImageIcon size={14} className="text-panel-muted" /> Image de Couverture (URL)
                                    </label>
                                    <input aria-label="Image de Couverture (URL)"
                                        name="imagename"
                                        value={formData.imagename || ''}
                                        onChange={handleChange}
                                        placeholder="image.jpg ou https://..."
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-xs font-mono focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                </div>
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1">
                                    Récit Historique & Description Immersive
                                </label>
                                <textarea aria-label="Récit Historique & Description Immersive"
                                    name="description"
                                    value={formData.description || ''}
                                    onChange={handleChange}
                                    rows={8}
                                    placeholder={t("Déployez l'histoire captivante de ce lieu...")}
                                    className="w-full bg-panel-badge border-2 border-panel-border rounded-[2rem] py-6 px-8 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors resize-none leading-relaxed text-sm font-medium"
                                />
                            </div>
                        </form>
                    </Card>

                    {/* ═══════════════════════════════════════════ */}
                    {/* EDITABLE GALLERY - PHOTO MANAGER */}
                    {/* ═══════════════════════════════════════════ */}
                    <Card className="bg-panel-surface border-panel-border p-10 rounded-[3rem] shadow-3xl overflow-hidden group">
                        <div className="flex justify-between items-center mb-8">
                            <div className="space-y-1">
                                <h3 className="text-2xl font-medium text-panel-heading font-heading"><T>Galerie média</T></h3>
                                <p className="text-xs text-panel-muted font-medium  "><T>Gérez l&apos;immersion visuelle</T></p>
                            </div>
                            <Button
                                onClick={() => setIsGalleryModalOpen(true)}
                                className="bg-panel-surface border border-panel-border hover:bg-panel-action-hover hover:text-panel-on-action rounded-xl h-12 px-6 text-xs font-medium   transition-colors shadow-xl"
                            >
                                <Plus size={16} className="mr-2" /> AJOUTER DES PHOTOS
                            </Button>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {formData.gallery && formData.gallery.length > 0 ? (
                                formData.gallery.map((url: string, idx: number) => (
                                    <motion.div
                                        key={idx}
                                        initial={{ opacity: 0, scale: 0.9 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        className="aspect-square relative rounded-2xl overflow-hidden border border-panel-border group/img shadow-2xl"
                                    >
                                        <Image src={url} alt={`Gallery ${idx}`} fill className="object-cover transition-transform group-hover/img:scale-110" />
                                        <div className="absolute inset-0 bg-panel-bg opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                            <button
                                                onClick={() => toggleGalleryImage(url)}
                                                title="Retirer cette image"
                                                className="p-2 bg-[var(--panel-danger)] text-panel-on-action rounded-lg  transition-transform"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </motion.div>
                                ))
                            ) : (
                                <div
                                    onClick={() => setIsGalleryModalOpen(true)}
                                    className="col-span-full py-16 border-2 border-dashed border-panel-border rounded-[2rem] flex flex-col items-center justify-center cursor-pointer hover:bg-panel-hover hover:border-panel-border-strong transition-colors"
                                >
                                    <Grid size={32} className="text-gray-800 mb-4" />
                                    <p className="text-panel-faint font-medium   text-xs"><T>La galerie est vide.</T></p>
                                    <p className="text-panel-muted text-xs mt-2 uppercase"><T>Cliquez pour synchroniser des médias</T></p>
                                </div>
                            )}
                        </div>
                    </Card>
                </div>

                {/* Live Preview & Meta */}
                <div className="xl:col-span-4 space-y-8">
                    <div className="sticky top-10 space-y-8">
                        {/* Status Hub */}
                        <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                            <div className="space-y-6">
                                <div className="flex items-center gap-3">
                                    <div className="w-2 h-2 rounded-full bg-panel-ok  " />
                                    <span className="text-xs font-medium text-panel-heading  "><T>Live sur le portail</T></span>
                                </div>

                                <div className="space-y-4 pt-4 border-t border-panel-border">
                                    <div className="flex justify-between items-center bg-panel-surface p-4 rounded-xl border border-panel-border">
                                        <span className="text-xs font-medium text-panel-muted  "><T>Visibilité</T></span>
                                        <span className="text-xs font-medium text-panel-accent uppercase"><T>Max immersion</T></span>
                                    </div>
                                    <div className="flex justify-between items-center bg-panel-surface p-4 rounded-xl border border-panel-border">
                                        <span className="text-xs font-medium text-panel-muted  "><T>Médias liés</T></span>
                                        <span className="text-xs font-medium text-panel-heading">{formData.gallery?.length || 0} Photos</span>
                                    </div>
                                </div>
                            </div>
                        </Card>

                        {/* Real-time Card Preview */}
                        <div className="space-y-4">
                            <span className="text-xs font-medium text-panel-muted   ml-1"><T>Rendu final temps réel</T></span>
                            <div className="relative aspect-[3/4] rounded-[3rem] overflow-hidden shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)] border-4 border-panel-border group">
                                <Image
                                    src={formData.imagename ? (formData.imagename.startsWith('http') ? formData.imagename : `/assets/patrimoine/${formData.imagename}`) : '/images/placeholder.jpg'}
                                    alt={t("Preview")}
                                    fill
                                    className="object-cover  transition-transform duration-1000"
                                />
                                <div className="absolute inset-0    " />
                                <div className="absolute bottom-0 left-0 w-full p-10">
                                    <div className="flex items-center gap-2 mb-3">
                                        <MapPin size={16} className="text-panel-accent" />
                                        <span className="text-panel-accent text-xs font-medium  ">{formData.location || "BÉNIN"}</span>
                                    </div>
                                    <h2 className="text-4xl font-medium text-panel-heading font-heading leading-[0.9] mb-4">{formData.title || "Archive"}</h2>
                                    <div className="h-1.5 w-20 bg-panel-action rounded-full" />
                                </div>
                            </div>
                        </div>

                        {/* IA Optimization Trigger */}
                        <motion.button
                            whileHover={{ y: -5 }}
                            onClick={handleOptimize}
                            disabled={isOptimizing}
                            className={cn(
                                "w-full bg-panel-badge border border-panel-border-strong py-6 rounded-[2rem] flex items-center justify-center gap-4 group hover:bg-panel-hover transition-colors",
                                isOptimizing && "opacity-50 cursor-not-allowed"
                            )}
                        >
                            <div className="w-10 h-10 rounded-xl bg-panel-action flex items-center justify-center text-panel-on-action shadow-lg">
                                {isOptimizing ? <Loader2 size={20} className="animate-spin" /> : <Sparkles size={20} />}
                            </div>
                            <div className="text-left">
                                <h4 className="text-panel-heading font-medium text-xs"><T>Optimisation narrative IA</T></h4>
                                <p className="text-xs text-panel-muted font-medium lowercase"><T>Llama 3 • SEO & storytelling</T></p>
                            </div>
                        </motion.button>
                    </div>
                </div>
            </div>

            {/* ═══════════════════════════════════════════ */}
            {/* GALLERY PICKER MODAL */}
            {/* ═══════════════════════════════════════════ */}
            <AnimatePresence>
                {isGalleryModalOpen && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 md:p-20">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-panel-bg "
                            onClick={() => setIsGalleryModalOpen(false)}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 40 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 40 }}
                            className="relative w-full max-w-6xl max-h-[85vh] bg-panel-surface border border-panel-border rounded-[4rem] shadow-3xl overflow-hidden flex flex-col"
                        >
                            <div className="p-10 border-b border-panel-border flex justify-between items-center bg-panel-badge">
                                <div className="space-y-1">
                                    <h2 className="text-3xl font-medium text-panel-heading font-heading"><T>Archives média</T></h2>
                                    <p className="text-xs text-panel-muted font-medium  "><T>Sélectionnez les visuels pour cette archive</T></p>
                                </div>
                                <button
                                    onClick={() => setIsGalleryModalOpen(false)}
                                    title="Fermer la galerie"
                                    className="p-4 bg-panel-badge rounded-2xl text-panel-muted hover:text-panel-heading transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6 scrollbar-hide">
                                {galleryData?.data?.map((img) => {
                                    const imageSource = img.url || img.image_url;
                                    const isSelected = formData.gallery?.includes(imageSource || "");
                                    return (
                                        <div
                                            key={img.id}
                                            onClick={() => {
                                                if (imageSource) toggleGalleryImage(imageSource);
                                            }}
                                            className={cn(
                                                "aspect-square relative rounded-[2rem] overflow-hidden cursor-pointer transition-colors duration-500 group border-2",
                                                isSelected ? "border-panel-accent scale-95 " : "border-transparent group-hover:border-panel-border-strong"
                                            )}
                                        >
                                            <Image src={imageSource || ''} alt={t("Gallery")} fill className="object-cover" />
                                            <div className={cn(
                                                "absolute inset-0 transition-colors duration-500",
                                                isSelected ? "bg-panel-badge" : "bg-panel-bg group-hover:bg-panel-bg"
                                            )} />
                                            {isSelected && (
                                                <div className="absolute top-4 right-4 w-8 h-8 rounded-xl bg-panel-action text-panel-on-action flex items-center justify-center shadow-2xl animate-in zoom-in">
                                                    <Check size={18} />
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>

                            <div className="p-10 border-t border-panel-border bg-panel-badge flex justify-between items-center">
                                <span className="text-xs font-medium text-panel-muted  ">{formData.gallery?.length || 0} {pluriel(formData.gallery?.length || 0, 'élément sélectionné', 'éléments sélectionnés')}</span>
                                <Button
                                    onClick={() => setIsGalleryModalOpen(false)}
                                    className="bg-panel-action text-panel-on-action h-14 px-10 rounded-2xl font-medium "
                                >
                                    CONFIRMER LA SÉLECTION
                                </Button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
