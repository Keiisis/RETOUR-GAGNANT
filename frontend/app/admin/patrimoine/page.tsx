'use client';

import { useTranslation, T } from '@/lib/translation';
import { useList, useNavigation, useDelete, useUpdate } from "@refinedev/core";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Pencil as Edit2, Trash as Trash2, MapPin, MagnifyingGlass as Search, BookOpen, Image as ImageIcon, CaretRight as ChevronRight, Globe } from '@phosphor-icons/react';
import Image from "next/image";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BaseRecord } from "@refinedev/core";
import { annoncer, confirmer } from '@/components/panel/Retours'

export interface Patrimoine extends BaseRecord {
    id: string;
    title?: string;
    description?: string;
    location?: string;
    imagename?: string;
    imageName?: string;
    gallery?: string[];
    created_at?: string;
}

export default function PatrimonioList() {
    const { t } = useTranslation();
    const { create, edit } = useNavigation();
    const queryResult = useList<Patrimoine>({
        resource: "patrimoine",
        pagination: { pageSize: 12 },
        sorters: [{ field: "created_at", order: "desc" }]
    });

    const { mutate: deleteItem } = useDelete();
    const { mutate: updateItem } = useUpdate();
    // Aucun notificationProvider Refine : sans onError, un échec était muet.
    const echec = (quoi: string) => (err: unknown) =>
        annoncer(`${quoi} : ${(err as { message?: string })?.message || 'erreur'}`);
    const [searchTerm, setSearchTerm] = useState("");
    const [categoryFilter, setCategoryFilter] = useState('all');

    const returnedData = (queryResult as unknown as { data?: { data: Patrimoine[] }, query?: { data?: { data: Patrimoine[] } } }).data ||
        (queryResult as unknown as { query?: { data?: { data: Patrimoine[] } } }).query?.data;
    const isLoading = (queryResult as unknown as { isLoading?: boolean }).isLoading ||
        (queryResult as unknown as { query?: { isLoading?: boolean } }).query?.isLoading;

    const items = returnedData?.data || [];

    const filteredItems = items.filter((item) =>
        item.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.location?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <div className="space-y-12 animate-in fade-in slide-in-from-top-4 duration-1000">
            {/* ═══════════════════════════════════════════ */}
            {/* ARCHIVE HEADER */}
            {/* ═══════════════════════════════════════════ */}
            <div className="flex flex-col xl:flex-row justify-between items-start xl:items-end gap-10">
                <div className="space-y-4">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading text-7xl">
                        Heritage <span><T>vault</T></span>
                    </h1>
                    <p className="text-panel-muted max-w-2xl font-medium text-lg leading-relaxed">
                        Gérez le patrimoine culturel et historique du Bénin. Chaque archive est un pont entre le passé glorieux et le futur numérique.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-6 w-full xl:w-auto">
                    <div className="relative flex-1 min-w-[320px]">
                        <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-panel-muted" size={20} />
                        <input
                            type="text"
                            placeholder={t("Rechercher dans les archives...")}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full bg-panel-surface border-2 border-panel-border rounded-[2rem] py-5 pl-14 pr-6 text-panel-heading text-sm font-medium focus:outline-none focus:border-panel-accent transition-colors placeholder:text-panel-muted"
                        />
                    </div>

                    <Button
                        onClick={() => create("patrimoine")}
                        className="h-16 px-10 rounded-[1.5rem] bg-panel-action text-panel-on-action font-medium  gap-3 hover:bg-panel-action-hover transition-colors transform  group"
                    >
                        <Plus size={24} className="group-hover:rotate-90 transition-transform" /> ARCHIVER UN TRÉSOR
                    </Button>
                </div>
            </div>

            {/* ═══════════════════════════════════════════ */}
            {/* HERITAGE GRID - CINEMATIC CARDS */}
            {/* ═══════════════════════════════════════════ */}
            {isLoading ? (
                <div className="flex flex-col items-center justify-center py-60">
                    <div className="relative">
                        <div className="w-24 h-24 border-b-2 border-t-2 border-panel-accent rounded-full animate-spin" />
                        <div className="absolute inset-0 flex items-center justify-center">
                            <BookOpen size={32} className="text-panel-accent " />
                        </div>
                    </div>
                    <p className="mt-8 text-xs text-panel-faint font-medium   "><T>Ouverture des sceaux...</T></p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-10">
                    <AnimatePresence mode="popLayout">
                        {filteredItems.map((item, index: number) => (
                            <motion.div
                                key={item.id}
                                layout
                                initial={{ opacity: 0, y: 30 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.9 }}
                                transition={{ duration: 0.6, delay: index * 0.08 }}
                            >
                                <Card className="group relative bg-panel-surface border-panel-border rounded-[3rem] overflow-hidden shadow-3xl hover:border-panel-border-strong transition-colors duration-700 h-[500px]">
                                    {/* Ambient Glow */}
                                    <div className="absolute top-0 right-0 w-32 h-32 bg-panel-action opacity-0 group-hover:opacity-10 blur-[60px] transition-opacity" />

                                    {/* Image Base */}
                                    <div className="absolute inset-0">
                                        {(() => {
                                            const imageSource = item.imagename || item.imageName;
                                            return (
                                                <Image
                                                    src={imageSource ? (imageSource.startsWith('http') ? imageSource : `/assets/patrimoine/${imageSource}`) : '/images/placeholder.jpg'}
                                                    alt={item.title || 'Patrimoine'}
                                                    fill
                                                    className="object-cover  transition-transform duration-1000 grayscale-[0.2] group-hover:grayscale-0"
                                                />
                                            );
                                        })()}
                                        <div className="bg-panel-alt absolute inset-0    " />
                                    </div>

                                    {/* Top Metadata */}
                                    <div className="absolute top-8 left-8 right-8 flex justify-between items-start opacity-0 group-hover:opacity-100 transition-colors duration-500 translate-y-[-10px] ">
                                        <div className="px-5 py-2 bg-panel-bg  border border-panel-border rounded-full flex items-center gap-2">
                                            <MapPin size={14} className="text-panel-accent" />
                                            <span className="text-xs font-medium text-panel-heading  ">{item.location || 'BÉNIN'}</span>
                                        </div>

                                        <div className="flex gap-2">
                                            <button
                                                onClick={(e) => { e.stopPropagation(); edit("patrimoine", item.id); }}
                                                title="Modifier cette archive"
                                                className="w-12 h-12 bg-panel-active  border border-panel-border rounded-2xl flex items-center justify-center text-panel-heading hover:bg-white hover:text-black transition-colors"
                                            >
                                                <Edit2 size={18} />
                                            </button>
                                            <button
                                                onClick={async (e) => {
                                                    e.stopPropagation();
                                                    if (await confirmer("Supprimer définitivement cette archive ?")) deleteItem({ resource: "patrimoine", id: item.id }, { onError: echec("Suppression impossible") });
                                                }}
                                                className="w-12 h-12 bg-panel-badge  border border-panel-border rounded-2xl flex items-center justify-center text-panel-retard hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors"
                                                title="Supprimer cette archive"
                                            >
                                                <Trash2 size={18} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Bottom Info */}
                                    <div className="absolute bottom-0 left-0 w-full p-10 space-y-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-2 h-2 rounded-full bg-panel-ok" />
                                            <span className="text-xs font-medium text-panel-heading  "><T>Archive déployée</T></span>
                                        </div>

                                        <h3 className="text-3xl font-medium text-panel-heading font-heading leading-none group-hover:text-panel-accent transition-colors">
                                            {item.title}
                                        </h3>

                                        <p className="text-panel-muted text-sm font-medium leading-relaxed line-clamp-2 opacity-60 group-hover:opacity-100 group-hover:text-panel-text transition-colors duration-500">
                                            {item.description}
                                        </p>

                                        <div className="pt-4 flex items-center gap-6">
                                            <button
                                                onClick={() => edit("patrimoine", item.id)}
                                                className="group/btn flex items-center gap-3 text-xs font-medium text-panel-heading  "
                                            >
                                                Configuration
                                                <ChevronRight size={14} className="group-hover/btn:translate-x-1 transition-transform" />
                                            </button>

                                            <div className="h-[1px] flex-1 bg-panel-active" />

                                            <div className="flex items-center gap-2">
                                                <ImageIcon size={14} className="text-panel-faint" />
                                                <span className="text-xs font-mono text-panel-faint">{(item.gallery?.length || 0) + 1}</span>
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            </motion.div>
                        ))}
                    </AnimatePresence>

                    {/* Create New Card (Ghost) */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="group relative bg-panel-badge border-4 border-dashed border-panel-border rounded-[3rem] overflow-hidden flex flex-col items-center justify-center p-10 hover:bg-panel-hover hover:border-panel-border-strong transition-colors cursor-pointer h-[500px]"
                        onClick={() => create("patrimoine")}
                    >
                        <div className="w-24 h-24 rounded-[2rem] bg-panel-badge border border-panel-border flex items-center justify-center mb-6  group-hover:border-panel-border-strong transition-colors">
                            <Plus size={40} className="text-panel-faint group-hover:text-panel-accent" />
                        </div>
                        <h3 className="text-panel-heading font-medium font-heading text-xl   text-center"><T>Ajouter un joyau</T></h3>
                        <p className="text-xs text-panel-faint font-medium   mt-2"><T>Expansion de l&apos;Archive</T></p>
                    </motion.div>
                </div>
            )}

            {/* QUICK STATS VAULT */}
            <div className="flex flex-wrap gap-8 py-10 border-t border-panel-border">
                <div className="flex items-baseline gap-4">
                    <span className="text-6xl font-medium text-panel-heading font-heading">{items.length}</span>
                    <span className="text-xs font-medium text-panel-accent  "><T>Trésors répertoriés</T></span>
                </div>
                <div className="h-16 w-[1px] bg-panel-badge hidden md:block" />
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-panel-badge rounded-2xl text-panel-accent">
                        <Globe size={24} />
                    </div>
                    <div>
                        <p className="text-xs font-medium text-panel-muted  "><T>Couverture géographique</T></p>
                        <p className="text-panel-heading font-medium text-sm"><T>Pancan-Bénin • Diaspora</T></p>
                    </div>
                </div>
            </div>
        </div>
    );
}
