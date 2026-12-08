'use client';

import { useTranslation, T } from '@/lib/translation';
import { useList } from "@refinedev/core";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, FloppyDisk as Save, FilmStrip as Film, TextT as Type, CircleNotch as Loader2, Link as LinkIcon, Plus, Trash as Trash2, Palette, GridFour as LayoutGrid, Info } from '@phosphor-icons/react';
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { annoncer } from '@/components/panel/Retours'

/* Enregistre un réglage par sa CLÉ (la table `settings` n'a pas de colonne
   `id`) : la page envoyait des mises à jour par identifiant qui ne visaient
   aucune ligne, puis affichait « succès ». Chaque échec est remonté. */
async function enregistrerReglage(key: string, value: string, category: string): Promise<string | null> {
    try {
        const res = await fetch('/api/admin/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value, category }),
        })
        if (res.ok) return null
        const j = await res.json().catch(() => ({}))
        return `${key} : ${j.error || `HTTP ${res.status}`}`
    } catch (e) {
        return `${key} : ${e instanceof Error ? e.message : 'réseau'}`
    }
}


interface SettingItem {
    id: string;
    key: string;
    value: string;
    description?: string;
}

export default function FrontendSettingsPage() {
    const { t } = useTranslation();
    const queryResult = useList<SettingItem>({
        resource: "settings",
        pagination: { mode: "off" }
    });

    const settingsData = queryResult.query?.data;
    const isLoading = queryResult.query?.isLoading;

    const [isSaving, setIsSaving] = useState(false);

    const [form, setForm] = useState({
        frontend_hero_video: "",
        frontend_hero_audio: "",
        frontend_hero_title: "",
        frontend_hero_subtitle: "",
        frontend_colors_primary: "#008751",
        passeport_show_calculator: "false",
        services_show_calculator: "true",
        autres_services_json: "",
        about_us_title: "",
        about_us_video: "",
        about_us_text: "",
    });

    // Navbar links managed separately as an array
    const [navbarLinks, setNavbarLinks] = useState<{ label: string, href: string }[]>([]);

    // Mapping of key values in DB to their IDs internally so we can update them
    const [settingIds, setSettingIds] = useState<Record<string, string>>({});

    useEffect(() => {
        if (settingsData?.data) {
            const newForm = { ...form };
            const newIds: Record<string, string> = {};
            let loadedLinks: { label: string, href: string }[] = [];

            settingsData.data.forEach((item) => {
                if (item.key in newForm) {
                    (newForm as Record<string, string>)[item.key] = item.value || "";
                    newIds[item.key] = item.id;
                }

                if (item.key === 'frontend_navbar_json') {
                    newIds[item.key] = item.id;
                    try {
                        loadedLinks = JSON.parse(item.value);
                    } catch (e) { }
                }
            });

            setForm(newForm);
            setSettingIds(newIds);
            if (loadedLinks.length > 0) setNavbarLinks(loadedLinks);
        }
    }, [settingsData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleLinkChange = (index: number, field: 'label' | 'href', value: string) => {
        const newLinks = [...navbarLinks];
        newLinks[index][field] = value;
        setNavbarLinks(newLinks);
    };

    const addLink = () => {
        setNavbarLinks([...navbarLinks, { label: "Nouveau lien", href: "/" }]);
    };

    const removeLink = (index: number) => {
        const newLinks = [...navbarLinks];
        newLinks.splice(index, 1);
        setNavbarLinks(newLinks);
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const erreurs = (await Promise.all([
                ...Object.entries(form).map(([key, value]) => enregistrerReglage(key, String(value ?? ''), key.startsWith('about_us') ? 'general' : 'frontend')), // catégorie d'origine conservée
                enregistrerReglage('frontend_navbar_json', JSON.stringify(navbarLinks), 'frontend'),
            ])).filter((e): e is string => !!e);
            if (erreurs.length) annoncer(`Certains réglages n'ont pas été enregistrés :\n${erreurs.join('\n')}`);
            else annoncer("Paramètres publics sauvegardés avec succès !");
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return (
            <div className="min-h-[50vh] flex flex-col items-center justify-center">
                <Loader2 className="animate-spin text-panel-muted mb-4" size={40} />
                <p className="text-xs text-panel-muted font-medium  "><T>Chargement de l&apos;interface visuelle...</T></p>
            </div>
        );
    }

    return (
        <div className="max-w-5xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8 bg-panel-surface p-6 rounded-[2.5rem] border border-panel-border ">
                <div className="flex items-center gap-6">
                    <Link aria-label="Retour" href="/admin/settings" className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-muted transition-colors">
                        <ArrowLeft size={24} />
                    </Link>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><span className=" text-panel-heading   "><T>Vitrine</T></span> <T>publique</T></h1>
                        <p className="text-xs text-panel-muted font-medium   mt-1"><T>Personnalisation du FrontEnd</T></p>
                    </div>
                </div>

                <div className="flex gap-4 w-full md:w-auto">
                    <Button onClick={handleSave} disabled={isSaving} className="bg-panel-alt w-full md:w-auto      text-panel-heading h-16 px-8 rounded-[1.5rem] font-medium  gap-2  transition-colors">
                        {isSaving ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
                        PUBLIER LES CHANGEMENTS
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">

                {/* Textes & Identité */}
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl relative">
                    <div className="p-10 space-y-8 relative z-10">
                        <div className="flex items-center gap-4 border-b border-panel-border pb-8 mb-8">
                            <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                <Type size={24} className="text-panel-muted" />
                            </div>
                            <div>
                                <h3 className="text-xl font-medium text-panel-heading"><T>Identité visuelle</T></h3>
                                <p className="text-xs text-panel-muted"><T>Textes d&apos;accroche et couleurs</T></p>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Grand titre (hero)</T></label>
                                <input aria-label="Grand Titre (Hero)"
                                    name="frontend_hero_title"
                                    value={form.frontend_hero_title}
                                    onChange={handleChange}
                                    placeholder={t("VOTRE VISION, NOTRE MISSION")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border transition-colors font-medium text-sm"
                                />
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Sous-Titre descriptif</T></label>
                                <textarea aria-label="Sous-Titre Descriptif"
                                    name="frontend_hero_subtitle"
                                    value={form.frontend_hero_subtitle}
                                    onChange={handleChange}
                                    rows={4}
                                    placeholder={t("Bâtissons l&apos;avenir...")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border transition-colors font-medium text-sm"
                                />
                            </div>

                            <div className="space-y-3 pb-4">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                    <Palette size={14} /> Couleur Primaire
                                </label>
                                <div className="flex gap-4 items-center">
                                    <input
                                        type="color"
                                        aria-label="Couleur (sélecteur)"
                                        name="frontend_colors_primary"
                                        value={form.frontend_colors_primary}
                                        onChange={handleChange}
                                        className="w-14 h-14 rounded-2xl cursor-pointer bg-transparent border-none outline-none overflow-hidden"
                                    />
                                    <input
                                        name="frontend_colors_primary"
                                        aria-label="Couleur primaire (code)"
                                        value={form.frontend_colors_primary}
                                        onChange={handleChange}
                                        className="bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none font-mono text-sm w-full"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </Card>

                {/* Immersion Multimédia */}
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl relative">
                    <div className="p-10 space-y-8 relative z-10">
                        <div className="flex items-center gap-4 border-b border-panel-border pb-8 mb-8">
                            <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                <Film size={24} className="text-panel-muted" />
                            </div>
                            <div>
                                <h3 className="text-xl font-medium text-panel-heading"><T>Création d&apos;Ambiance</T></h3>
                                <p className="text-xs text-panel-muted"><T>Multimédia d&apos;arrière-plan interactif</T></p>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>URL vidéo d&apos;Arrière-plan (MP4 ou lien web)</T></label>
                                <input aria-label="URL Vidéo d&apos;Arrière-plan (MP4 ou lien web)"
                                    name="frontend_hero_video"
                                    value={form.frontend_hero_video}
                                    onChange={handleChange}
                                    placeholder={t("/videos/hero-bg.mp4")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border-strong shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-mono text-sm"
                                />
                                <p className="text-xs text-panel-muted font-medium ml-1">Utilisez un lien absolu (https://...) ou un fichier placé dans /public</p>
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>URL musique d&apos;Ambiance (MP3)</T></label>
                                <input aria-label="URL Musique d&apos;Ambiance (MP3)"
                                    name="frontend_hero_audio"
                                    value={form.frontend_hero_audio}
                                    onChange={handleChange}
                                    placeholder={t("/audio/ambient.mp3")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border-strong shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-mono text-sm"
                                />
                                <p className="text-xs text-panel-muted font-medium ml-1"><T>Le son s&apos;activera au clic ou à l&apos;interaction de l&apos;utilisateur.</T></p>
                            </div>

                            {form.frontend_hero_video && (
                                <div className="mt-6 aspect-video rounded-3xl overflow-hidden border border-panel-border relative group">
                                    <div className="absolute inset-0 bg-panel-bg flex items-center justify-center z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <div className="text-panel-heading font-medium  text-xs py-2 px-4 bg-panel-bg  rounded-xl"><T>Aperçu vidéo</T></div>
                                    </div>
                                    <video src={form.frontend_hero_video} autoPlay muted loop playsInline className="w-full h-full object-cover" />
                                </div>
                            )}
                        </div>
                    </div>
                </Card>

                {/* Qui Sommes-Nous */}
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl relative lg:col-span-2">
                    <div className="p-10 space-y-8 relative z-10">
                        <div className="flex items-center gap-4 border-b border-panel-border pb-8 mb-8">
                            <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border-strong flex items-center justify-center">
                                <Info size={24} className="text-panel-muted" />
                            </div>
                            <div>
                                <h3 className="text-xl font-medium text-panel-heading"><T>Section : Qui Sommes-Nous</T></h3>
                                <p className="text-xs text-panel-muted"><T>La section décrivant la mission et les objectifs (présentée avec vidéo)</T></p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                            <div className="space-y-6">
                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>Titre de la section</T></label>
                                    <input aria-label="Titre de la section"
                                        name="about_us_title"
                                        value={form.about_us_title}
                                        onChange={handleChange}
                                        placeholder={t("L'Excellence au Service de vos Racines")}
                                        className="w-full bg-panel-surface border border-panel-border-strong rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-accent shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-medium text-sm"
                                    />
                                </div>

                                <div className="space-y-3">
                                    <label className="text-xs font-medium text-panel-muted   ml-1"><T>URL vidéo centrale (ex: Logo animé MP4)</T></label>
                                    <input aria-label="URL Vidéo Centrale (Ex: Logo Animé MP4)"
                                        name="about_us_video"
                                        value={form.about_us_video}
                                        onChange={handleChange}
                                        placeholder={t("/videos/logo animé.mp4")}
                                        className="w-full bg-panel-surface border border-panel-border-strong rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-accent shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-mono text-sm"
                                    />
                                    <p className="text-xs text-panel-muted font-medium ml-1"><T>La vidéo joue en boucle (autoplay, muted).</T></p>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Copywriting expert (L&apos;histoire)</T></label>
                                <textarea aria-label="Copywriting Expert (L&apos;histoire)"
                                    name="about_us_text"
                                    value={form.about_us_text}
                                    onChange={handleChange}
                                    rows={10}
                                    placeholder={t("Depuis la création...")}
                                    className="w-full bg-panel-surface border border-panel-border-strong rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-accent shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-medium text-sm leading-relaxed"
                                />
                                <p className="text-xs text-panel-muted font-medium ml-1"><T>Séparez vos paragraphes par un saut de ligne. Affichage de prestige automatique.</T></p>
                            </div>
                        </div>
                    </div>
                </Card>

                {/* Services : Toggle calculateur + JSON autres services */}
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl relative lg:col-span-2">
                    <div className="p-10 space-y-8 relative z-10">
                        <div className="flex items-center gap-4 border-b border-panel-border pb-8 mb-8">
                            <div className="w-14 h-14 rounded-2xl bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center">
                                <LayoutGrid size={24} className="text-panel-accent" />
                            </div>
                            <div>
                                <h3 className="text-xl font-medium text-panel-heading"><T>Services</T></h3>
                                <p className="text-xs text-panel-muted"><T>Calculateur de prix et services complémentaires</T></p>
                            </div>
                        </div>

                        <div className="space-y-8">
                            {/* Toggle GLOBAL : Calculateurs intelligents (tous les services) */}
                            <div className="flex items-center justify-between p-4 rounded-xl bg-panel-accent-soft border border-panel-border-strong">
                                <div>
                                    <p className="text-sm font-medium text-panel-heading"><T>Calculateurs intelligents (tous les services)</T></p>
                                    <p className="text-xs text-panel-muted mt-1"><T>Active ou désactive le calculateur de prix sur toutes les pages service en une fois.</T></p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setForm(prev => ({ ...prev, services_show_calculator: prev.services_show_calculator === 'true' ? 'false' : 'true' }))}
                                    title={form.services_show_calculator === 'true' ? 'Désactiver tous les calculateurs' : 'Activer tous les calculateurs'}
                                    aria-label={form.services_show_calculator === 'true' ? 'Désactiver tous les calculateurs' : 'Activer tous les calculateurs'}
                                    className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors duration-300 focus:outline-none ${form.services_show_calculator === 'true' ? 'bg-panel-action' : 'bg-panel-active'}`}
                                >
                                    <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-300 ${form.services_show_calculator === 'true' ? 'translate-x-8' : 'translate-x-1'}`} />
                                </button>
                            </div>

                            {/* Toggle PricingCalculator : spécifique Passeport / Nationalité béninoise */}
                            <div className="flex items-center justify-between p-4 rounded-xl bg-panel-surface border border-panel-border">
                                <div>
                                    <p className="text-sm font-medium text-panel-heading"><T>Afficher le calculateur de prix</T></p>
                                    <p className="text-xs text-panel-muted mt-1"><T>Page Passeport / Nationalité Béninoise (ignoré si le réglage global est désactivé)</T></p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setForm(prev => ({ ...prev, passeport_show_calculator: prev.passeport_show_calculator === 'true' ? 'false' : 'true' }))}
                                    title={form.passeport_show_calculator === 'true' ? 'Désactiver le calculateur' : 'Activer le calculateur'}
                                    aria-label={form.passeport_show_calculator === 'true' ? 'Désactiver le calculateur' : 'Activer le calculateur'}
                                    className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors duration-300 focus:outline-none ${form.passeport_show_calculator === 'true' ? 'bg-panel-action' : 'bg-panel-active'}`}
                                >
                                    <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-300 ${form.passeport_show_calculator === 'true' ? 'translate-x-8' : 'translate-x-1'}`} />
                                </button>
                            </div>

                            {/* JSON autres services */}
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-accent   ml-1">
                                    <T>Services complémentaires (JSON)</T>
                                </label>
                                <textarea aria-label="Services complémentaires (JSON)"
                                    name="autres_services_json"
                                    value={form.autres_services_json}
                                    onChange={handleChange}
                                    rows={8}
                                    placeholder={`[\n  { "icon": "Car", "title": "Transport", "description": "Description..." },\n  { "icon": "HeartPulse", "title": "Santé", "description": "Description..." }\n]`}
                                    className="w-full bg-panel-surface border border-panel-border-strong rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-accent shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-mono text-xs"
                                />
                                <p className="text-xs text-panel-muted font-medium ml-1">
                                    <T>Icônes disponibles : Car, HeartPulse, GraduationCap, FileCheck, Home, Briefcase, Star, Globe</T>
                                </p>
                            </div>
                        </div>
                    </div>
                </Card>

                {/* Structure de la Navigation */}
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl relative lg:col-span-2">
                    <div className="p-10 space-y-8 relative z-10">
                        <div className="flex items-center justify-between border-b border-panel-border pb-8 mb-8">
                            <div className="flex items-center gap-4">
                                <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                    <LinkIcon size={24} className="text-panel-muted" />
                                </div>
                                <div>
                                    <h3 className="text-xl font-medium text-panel-heading"><T>Barre de navigation</T></h3>
                                    <p className="text-xs text-panel-muted"><T>Gérez les menus visibles par le public (En haut à droite du site)</T></p>
                                </div>
                            </div>
                            <Button onClick={addLink} variant="outline" className="border-panel-border text-panel-muted hover:bg-panel-hover h-10 px-4 rounded-xl gap-2 font-medium text-xs uppercase">
                                <Plus size={16} /> Ajouter un lien
                            </Button>
                        </div>

                        <div className="grid gap-4">
                            <AnimatePresence>
                                {navbarLinks.map((link, index) => (
                                    <motion.div
                                        key={index}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                        className="flex items-center gap-4 p-4 rounded-xl bg-panel-surface border border-panel-border hover:border-panel-border transition-colors"
                                    >
                                        <div className="w-8 h-8 rounded-full bg-panel-badge flex items-center justify-center text-xs font-medium text-panel-muted shrink-0">
                                            {index + 1}
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
                                            <div>
                                                <input
                                                    value={link.label}
                                                    onChange={(e) => handleLinkChange(index, 'label', e.target.value)}
                                                    placeholder={t("Titre du lien (ex: Accueil)")}
                                                    aria-label={t("Titre du lien")}
                                                    className="w-full bg-transparent border-b border-panel-border py-2 px-1 text-panel-heading focus:outline-none focus:border-panel-border-strong transition-colors font-medium text-sm"
                                                />
                                            </div>
                                            <div>
                                                <input
                                                    value={link.href}
                                                    onChange={(e) => handleLinkChange(index, 'href', e.target.value)}
                                                    placeholder={t("Destination (ex: /boutique)")}
                                                    aria-label={t("Destination du lien")}
                                                    className="w-full bg-transparent border-b border-panel-border py-2 px-1 text-panel-muted focus:outline-none focus:border-panel-border-strong transition-colors font-mono text-sm"
                                                />
                                            </div>
                                        </div>
                                        <button aria-label="Supprimer"
                                            onClick={() => removeLink(index)}
                                            className="p-3 text-panel-muted hover:text-panel-retard hover:bg-panel-hover rounded-xl transition-colors"
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </motion.div>
                                ))}
                            </AnimatePresence>
                            {navbarLinks.length === 0 && (
                                <div className="text-center py-10 opacity-50">
                                    <p className="text-sm font-medium text-panel-heading mb-2"><T>Aucun lien défini.</T></p>
                                    <p className="text-xs text-panel-muted"><T>Ajoutez des liens pour construire le menu principal.</T></p>
                                </div>
                            )}
                        </div>
                    </div>
                </Card>
            </div>
        </div>
    );
}
