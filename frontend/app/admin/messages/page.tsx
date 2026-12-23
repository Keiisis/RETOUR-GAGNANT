'use client';

import { useTranslation, T } from '@/lib/translation';
import { useList, useNavigation, useDelete, useUpdate } from "@refinedev/core";
import { motion, AnimatePresence } from "framer-motion";
import { ChatText as MessageSquare, Trash as Trash2, MagnifyingGlass as Search, Envelope as Mail, Calendar, Clock, CaretRight as ChevronRight, User, CircleNotch as Loader2, Tray as Inbox, WarningCircle as AlertCircle, Icon as LucideIcon } from '@phosphor-icons/react';
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { annoncer, confirmer } from '@/components/panel/Retours'

interface MessageItem {
    id: string
    nom?: string
    prenom?: string
    email?: string
    sujet?: string
    message?: string
    type?: string
    lu?: boolean
    created_at: string
}

export default function MessagesList() {
    const { t } = useTranslation();
    const { show } = useNavigation();
    const queryResult = useList<MessageItem>({
        resource: "messages",
        pagination: { pageSize: 20 },
        // Non lus d'abord : une relance dans un ancien fil repasse `lu` à faux sans changer sa date.
        sorters: [{ field: "lu", order: "asc" }, { field: "created_at", order: "desc" }],
        filters: [
            { field: "type", operator: "ne", value: "nationality" }
        ]
    });

    const { mutate: deleteItem } = useDelete();
    const { mutate: updateItem } = useUpdate();
    // Aucun notificationProvider Refine : sans onError, un échec était muet.
    const echec = (quoi: string) => (err: unknown) =>
        annoncer(`${quoi} : ${(err as { message?: string })?.message || 'erreur'}`);
    const [searchTerm, setSearchTerm] = useState("");
    const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all');

    const data = queryResult.query?.data;
    const isLoading = queryResult.query?.isLoading;
    const items: MessageItem[] = data?.data || [];
    const filteredItems = items.filter((item) => {
        const matchesSearch = item.nom?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.prenom?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.sujet?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesFilter = filter === 'all' ||
            (filter === 'unread' && !item.lu) ||
            (filter === 'read' && item.lu);
        return matchesSearch && matchesFilter;
    });

    return (
        <div className="space-y-10 animate-in fade-in slide-in-from-left-4 duration-1000">
            {/* ═══════════════════════════════════════════ */}
            {/* NEXUS HEADER */}
            {/* ═══════════════════════════════════════════ */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
                <div className="space-y-1">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading flex items-center gap-3"> <T>Messages</T>
                    </h1>
                    <p className="text-sm text-panel-muted"><T>Conversations de l’app mobile et du site, formulaire de contact, demandes de rendez-vous.</T></p>
                </div>

                <div className="flex flex-wrap items-center gap-4 w-full lg:w-auto">
                    <div className="relative w-full lg:w-80">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-panel-muted" size={16} />
                        <input
                            type="text"
                            placeholder={t("Rechercher un nom ou un sujet")}
                            aria-label={t("Rechercher un nom ou un sujet")}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full bg-panel-surface border border-panel-border rounded-xl py-3.5 pl-12 pr-4 text-panel-heading text-xs font-medium focus:outline-none focus:border-panel-border transition-colors"
                        />
                    </div>

                    <div className="flex bg-panel-surface p-1 rounded-xl border border-panel-border">
                        {(['all', 'unread', 'read'] as const).map((f) => (
                            <button
                                key={f}
                                onClick={() => setFilter(f)}
                                className={cn(
                                    "px-4 py-2 rounded-lg text-xs font-medium   transition-colors",
                                    filter === f ? "bg-panel-alt text-panel-heading border border-panel-border" : "text-panel-muted hover:text-panel-heading"
                                )}
                            >
                                {f === 'all' ? 'Tous' : f === 'unread' ? 'Non lus' : 'Lus'}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* ═══════════════════════════════════════════ */}
            {/* MESSAGES LISTING */}
            {/* ═══════════════════════════════════════════ */}
            <Card className="bg-panel-surface border-panel-border rounded-[2.5rem] overflow-hidden shadow-3xl">
                <div className="grid grid-cols-1 divide-y divide-panel-border">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center py-40">
                            <Loader2 className="animate-spin text-panel-retard mb-4" size={40} />
                            <p className="text-sm text-panel-muted text-center"><T>Chargement des messages…</T></p>
                        </div>
                    ) : filteredItems.length > 0 ? (
                        <AnimatePresence mode="popLayout">
                            {filteredItems.map((item, index: number) => (
                                <motion.div
                                    key={item.id}
                                    layout
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: 20 }}
                                    transition={{ duration: 0.3, delay: index * 0.03 }}
                                    className={cn(
                                        "group flex flex-col md:flex-row items-start md:items-center gap-6 p-8 hover:bg-panel-hover transition-colors cursor-pointer relative",
                                        !item.lu && "bg-panel-badge"
                                    )}
                                    onClick={() => {
                                        if (!item.lu) updateItem({ resource: "messages", id: item.id, values: { lu: true } }, { onError: echec("Message non marqué comme lu") });
                                        show("messages", item.id);
                                    }}
                                >
                                    {/* Status Indicator */}
                                    <div className={cn(
                                        "absolute left-0 top-0 bottom-0 w-1 transition-colors opacity-0 group-hover:opacity-100",
                                        !item.lu ? "bg-[var(--panel-danger)]" : "bg-panel-alt"
                                    )} />

                                    {/* Sender Avatar */}
                                    <div className="relative">
                                        <div className={cn(
                                            "w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors duration-500 group-hover:rotate-3",
                                            !item.lu ? "bg-panel-badge border-panel-border" : "bg-panel-badge border-panel-border"
                                        )}>
                                            <User size={24} className={!item.lu ? "text-panel-retard" : "text-panel-muted"} />
                                        </div>
                                        {!item.lu && (
                                            <div className="absolute -top-1 -right-1 w-4 h-4 bg-[var(--panel-danger)] border-3 border-panel-border rounded-full  " />
                                        )}
                                    </div>

                                    {/* Sender Info */}
                                    <div className="w-full md:w-56 overflow-hidden">
                                        <h4 className={cn(
                                            "text-sm font-medium truncate tracking-tight transition-colors",
                                            !item.lu ? "text-panel-heading" : "text-panel-muted group-hover:text-panel-heading"
                                        )}>
                                            {item.nom} {item.prenom}
                                        </h4>
                                        <div className="flex items-center gap-2 mt-1">
                                            <Mail size={10} className="text-panel-faint" />
                                            <p className="text-xs text-panel-muted truncate lowercase">{item.email}</p>
                                        </div>
                                    </div>

                                    {/* Message Content Preview */}
                                    <div className="flex-1 overflow-hidden">
                                        <div className="flex items-center gap-2 mb-1">
                                            {item.type === 'rdv' && (
                                                <span className="px-2 py-0.5 rounded-full bg-panel-badge text-panel-muted text-xs font-medium border border-panel-border">
                                                    RDV
                                                </span>
                                            )}
                                            {(item.type === 'support' || item.type === 'chat') && (
                                                <span className="px-2 py-0.5 rounded-full bg-panel-badge text-panel-accent text-xs font-medium border border-panel-border-strong ">
                                                    {item.type === 'chat' ? 'App mobile' : 'Chat du site'}
                                                </span>
                                            )}
                                            <h5 className={cn(
                                                "text-xs font-medium truncate transition-colors",
                                                !item.lu ? "text-panel-accent" : "text-panel-muted group-hover:text-panel-accent"
                                            )}>
                                                {item.sujet || (item.type === 'rdv' ? 'Demande de Rendez-vous' : item.type === 'support' ? "Assistance Client" : 'Prise de contact')}
                                            </h5>
                                        </div>
                                        <p className="text-xs text-panel-muted line-clamp-1 italic font-medium group-hover:text-panel-muted">
                                            &ldquo;{item.message}&rdquo;
                                        </p>
                                    </div>

                                    {/* Metadata & Actions */}
                                    <div className="flex items-center gap-8 flex-shrink-0">
                                        <div className="text-right hidden sm:block">
                                            <div className="flex items-center justify-end gap-2 text-panel-faint mb-0.5">
                                                <Clock size={10} />
                                                <span className="text-xs font-medium  ">{!item.created_at || isNaN(new Date(item.created_at).getTime()) ? '-' : new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                            </div>
                                            <div className="text-xs text-panel-muted font-mono tracking-tighter">
                                                {!item.created_at || isNaN(new Date(item.created_at).getTime()) ? '-' : new Date(item.created_at).toLocaleDateString()}
                                            </div>
                                        </div>

                                        <div className="flex gap-2">
                                            <button
                                                onClick={async (e) => {
                                                    e.stopPropagation();
                                                    if (await confirmer("Supprimer ce message ?")) deleteItem({ resource: "messages", id: item.id }, { onError: echec("Suppression impossible") });
                                                }}
                                                title="Supprimer ce message"
                                                className="p-3 rounded-xl bg-panel-badge text-panel-faint hover:bg-panel-hover hover:text-panel-retard transition-colors opacity-0 group-hover:opacity-100"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                            <div className="p-3 rounded-xl bg-panel-badge text-panel-faint group-hover:bg-panel-action-hover group-hover:text-panel-on-action transition-colors">
                                                <ChevronRight size={18} />
                                            </div>
                                        </div>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    ) : (
                        <div className="py-24 px-6 flex flex-col items-center justify-center text-center">
                            <Inbox size={40} className="text-panel-muted mb-4" />
                            <p className="text-panel-heading font-medium text-base"><T>Aucun message</T></p>
                            <p className="text-sm text-panel-muted mt-1"><T>Les messages envoyés depuis le site s’afficheront ici.</T></p>
                        </div>
                    )}
                </div>
            </Card>

            {/* QUICK STATS FOOTER */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <QuickStat value={items.length} label="Messages" icon={MessageSquare} />
                <QuickStat value={items.filter((i) => !i.lu).length} label="Non lus" icon={AlertCircle} color="#E8112D" />
                <QuickStat value={items.filter((i) => i.type === 'rdv').length} label="Rendez-vous" icon={Calendar} color="#3b82f6" />
            </div>
        </div>
    );
}

interface QuickStatProps {
    value: number
    label: string
    icon: LucideIcon
    color?: string
}

function QuickStat({ value, label, icon: Icon, color = "gray" }: QuickStatProps) {
    return (
        <Card className="bg-panel-surface border-panel-border p-6 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-4">
                <div className="p-3 rounded-2xl bg-panel-badge">
                    <Icon size={20} style={{ color }} />
                </div>
                <div>
                    <p className="text-xs font-medium text-panel-muted  ">{label}</p>
                    <h5 className="text-2xl font-medium text-panel-heading font-heading leading-tight">{value}</h5>
                </div>
            </div>
            <div className="w-12 h-1 bg-panel-badge rounded-full overflow-hidden">
                <div className="h-full bg-panel-action w-1/2" />
            </div>
        </Card>
    );
}
