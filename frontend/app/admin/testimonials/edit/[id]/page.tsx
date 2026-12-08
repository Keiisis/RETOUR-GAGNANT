'use client';

import { useTranslation, T } from '@/lib/translation';
import { useForm, useNavigation } from "@refinedev/core";
import { ArrowLeft, FloppyDisk as Save, User, Quotes as Quote, Star, CircleNotch as Loader2, Sparkle as Sparkles, ShieldCheck } from '@phosphor-icons/react';
import Image from "next/image";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { Testimonial } from "../../page";
import { annoncer } from '@/components/panel/Retours'

export default function TestimonialsEdit() {
    const { t } = useTranslation();
    const { id } = useParams();
    const { list } = useNavigation();

    const { onFinish, query, formLoading } = useForm<Testimonial>({
        resource: "testimonials",
        id: id as string,
        redirect: "list",
        action: "edit",
        // Aucun notificationProvider Refine : sans ceci un refus restait muet.
        onMutationError: (err) => annoncer(`Enregistrement impossible : ${err?.message || 'erreur'}`),
    });

    const record = query?.data?.data;
    const [formData, setFormData] = useState<Partial<Testimonial>>({
        name: "",
        location: "",
        text: "",
        rating: 5,
        service: "",
        photo: "",
        approved: false
    });

    useEffect(() => {
        if (record) {
            setFormData({
                name: record.name || "",
                location: record.location || "",
                text: record.text || "",
                rating: record.rating || 5,
                service: record.service || "",
                photo: record.photo || record.photo_url || "",
                approved: record.approved || false
            });
        }
    }, [record]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        onFinish(formData);
    };

    const [isOptimizing, setIsOptimizing] = useState(false);

    const handleOptimize = async () => {
        if (!formData.text) return;
        setIsOptimizing(true);
        try {
            const resp = await fetch('/api/ai/optimize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: formData.text,
                    type: 'testimonial'
                })
            });
            const data = await resp.json();
            if (data.text) {
                setFormData((prev) => ({ ...prev, text: data.text }));
            }
        } catch (error) {
            console.error(error);
        } finally {
            setIsOptimizing(false);
        }
    };

    if (formLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-40">
                <Loader2 className="animate-spin text-panel-muted opacity-50 mb-4" size={48} />
                <p className="text-panel-faint font-medium   text-xs"><T>Ouverture du registre...</T></p>
            </div>
        );
    }

    return (
        <div className="max-w-6xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-6 duration-1000 pb-20">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8">
                <div className="flex items-center gap-6">
                    <button
                        onClick={() => list("testimonials")}
                        title={t("Retour à la liste")}
                        className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-heading hover:border-panel-border transition-colors shadow-2xl group"
                    >
                        <ArrowLeft size={24} className=" transition-transform" />
                    </button>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Édition</T> <span className="text-panel-heading"><T>ambassadeur</T></span></h1>
                    </div>
                </div>

                <Button
                    onClick={handleSave}
                    disabled={formLoading}
                    className="w-full md:w-auto bg-panel-action text-panel-on-action h-16 px-10 rounded-[1.5rem] font-medium  gap-3 hover:bg-panel-action-hover transition-colors"
                >
                    <Save size={20} /> SAUVEGARDER L&apos;AVIS
                </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                {/* Form Section */}
                <div className="lg:col-span-7 space-y-8">
                    <Card className="bg-panel-surface border-panel-border p-10 rounded-[3rem] shadow-3xl relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-full h-1 bg-panel-action opacity-30" />

                        <form className="space-y-10">
                            {/* Author Info */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>Identité de l&apos;auteur</T></label>
                                    <input aria-label="Identité de l&apos;auteur"
                                        name="name"
                                        value={formData.name || ''}
                                        onChange={handleChange}
                                        placeholder={t("Ex: Koffi Mensah")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>Localisation / Diaspora</T></label>
                                    <input aria-label="Localisation / Diaspora"
                                        name="location"
                                        value={formData.location || ''}
                                        onChange={handleChange}
                                        placeholder={t("Ex: Paris, France")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                </div>
                            </div>

                            {/* Service and Rating */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>Service concerné</T></label>
                                    <input aria-label="Service Concerné"
                                        name="service"
                                        value={formData.service || ''}
                                        onChange={handleChange}
                                        placeholder={t("Ex: Construction immobilière")}
                                        className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-border transition-colors"
                                    />
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>Note de satisfaction</T></label>
                                    <div className="flex gap-4 p-4 bg-panel-surface rounded-xl border-2 border-panel-border">
                                        {[1, 2, 3, 4, 5].map((s) => (
                                            <button
                                                key={s}
                                                type="button"
                                                onClick={() => setFormData((prev) => ({ ...prev, rating: s }))}
                                                title={`Note ${s} étoile${s > 1 ? 's' : ''}`}
                                                className={cn(
                                                    "transition-colors transform ",
                                                    (formData.rating ?? 5) >= s ? "text-panel-accent" : "text-panel-faint"
                                                )}
                                            >
                                                <Star size={24} fill={(formData.rating ?? 5) >= s ? "currentColor" : "none"} />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Testimonial Core */}
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center justify-between">
                                    <span className="flex items-center gap-2">Contenu du Témoignage {isOptimizing && <Loader2 size={12} className="animate-spin text-panel-muted" />}</span>
                                    <button
                                        type="button"
                                        onClick={handleOptimize}
                                        disabled={isOptimizing || !formData.text}
                                        className="text-panel-muted hover:text-panel-heading transition-colors flex items-center gap-1 group"
                                    >
                                        <Sparkles size={12} className="" />
                                        <span><T>Optimiser par IA</T></span>
                                    </button>
                                </label>
                                <textarea
                                    name="text"
                                    value={formData.text || ''}
                                    onChange={handleChange}
                                    rows={8}
                                    placeholder={t("Copiez ici le témoignage brut reçu...")}
                                    className="w-full bg-panel-badge border-2 border-panel-border rounded-[2rem] py-6 px-8 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-border transition-colors resize-none italic leading-relaxed"
                                />
                            </div>

                            {/* Photo URL */}
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>URL de la photo de profil</T></label>
                                <input aria-label="URL de la photo de profil"
                                    name="photo"
                                    value={formData.photo || ''}
                                    onChange={handleChange}
                                    placeholder="https://..."
                                    className="w-full bg-panel-surface border-2 border-panel-border rounded-xl py-4 px-6 text-panel-heading text-xs font-mono focus:outline-none focus:border-panel-border transition-colors"
                                />
                            </div>
                        </form>
                    </Card>
                </div>

                {/* Status and Preview */}
                <div className="lg:col-span-5 space-y-8">
                    {/* Moderation Panel */}
                    <Card className="bg-panel-surface border-panel-border p-8 rounded-[2.5rem] shadow-3xl">
                        <h3 className="text-panel-heading font-medium font-heading text-lg mb-6 flex items-center gap-3">
                            <ShieldCheck size={20} className="text-panel-muted" /> Contrôle Editorial
                        </h3>

                        <div className="space-y-6">
                            <div className="flex items-center justify-between p-6 bg-panel-badge rounded-[1.5rem] border border-panel-border">
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-panel-heading  "><T>Statut de publication</T></p>
                                    <p className="text-xs text-panel-muted"><T>Visible sur la page d&apos;accueil</T></p>
                                </div>
                                <button
                                    onClick={() => setFormData((prev) => ({ ...prev, approved: !prev.approved }))}
                                    title={formData.approved ? "Désactiver" : "Activer"}
                                    className={cn(
                                        "w-16 h-8 rounded-full transition-colors relative p-1",
                                        formData.approved ? "bg-panel-action" : "bg-panel-alt"
                                    )}
                                >
                                    <div className={cn(
                                        "w-6 h-6 bg-white rounded-full transition-colors shadow-lg",
                                        formData.approved ? "translate-x-8" : "translate-x-0"
                                    )} />
                                </button>
                            </div>

                            <div className="flex items-center gap-6 p-6 bg-panel-badge rounded-[1.5rem] border border-panel-border">
                                <Sparkles size={24} className="text-panel-muted" />
                                <p className="text-xs text-panel-muted font-medium leading-relaxed  ">
                                    Les témoignages approuvés sont affichés de manière aléatoire dans le carrousel principal.
                                </p>
                            </div>
                        </div>
                    </Card>

                    {/* Final Rendering Preview */}
                    <div className="space-y-4">
                        <span className="text-xs font-medium text-panel-muted   ml-1"><T>Rendu de la carte</T></span>
                        <Card className="bg-panel-surface border-panel-border rounded-[2.5rem] p-10 shadow-3xl relative overflow-hidden group border-2 border-panel-border">
                            <div className="absolute top-0 right-0 w-32 h-32 bg-panel-badge rounded-full blur-[60px] pointer-events-none" />

                            <div className="relative space-y-6">
                                <div className="flex justify-between items-start">
                                    <div className="flex items-center gap-4">
                                        <div className="w-16 h-16 rounded-2xl bg-panel-action p-1 shadow-2xl">
                                            <div className="w-full h-full bg-panel-surface rounded-[1.2rem] flex items-center justify-center overflow-hidden">
                                                {formData.photo ? <Image src={formData.photo} alt={t("Avatar")} fill className="object-cover" /> : <User size={24} className="text-panel-faint" />}
                                            </div>
                                        </div>
                                        <div>
                                            <h4 className="text-panel-heading font-medium text-xl leading-none">{formData.name || 'Prénom nom'}</h4>
                                            <p className="text-xs text-panel-muted font-medium   mt-2">{formData.location || 'Localisation'}</p>
                                        </div>
                                    </div>
                                    <div className="flex gap-1">
                                        {[...Array(5)].map((_, i) => (
                                            <Star key={i} size={12} className={i < (formData.rating ?? 5) ? "fill-[#FCD116] text-panel-accent" : "text-panel-faint"} />
                                        ))}
                                    </div>
                                </div>

                                <div className="relative">
                                    <Quote size={40} className="absolute -top-4 -left-4 text-panel-muted" />
                                    <p className="text-panel-muted text-sm leading-relaxed font-medium italic relative">
                                        &quot;{formData.text || 'Entrez un témoignage pour voir le rendu...'}&quot;
                                    </p>
                                </div>

                                <div className="pt-6 border-t border-panel-border">
                                    <span className="text-xs font-medium text-panel-faint   bg-panel-badge px-4 py-1.5 rounded-full border border-panel-border">
                                        {formData.service || 'Service global'}
                                    </span>
                                </div>
                            </div>
                        </Card>
                    </div>
                </div>
            </div>
        </div>
    );
}
