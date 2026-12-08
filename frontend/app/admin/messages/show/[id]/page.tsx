'use client';

import { useShow, useNavigation, useDelete, useUpdate } from "@refinedev/core";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Envelope as Mail, Phone, Calendar, Clock, Trash as Trash2, User, ShieldCheck, ChatText as MessageSquare, ArrowBendUpLeft as Reply, Globe, Download, Printer, CheckCircle as CheckCircle2, HardDrive, ShareNetwork as Share2, Sparkle as Sparkles, CircleNotch as Loader2, PaperPlaneTilt as Send, Translate as Languages } from '@phosphor-icons/react';
import { useParams } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { annoncer, confirmer } from '@/components/panel/Retours'

interface ChatMessage {
    id: string;
    conversation_id: string;
    role: 'agent' | 'client';
    content: string;
    created_at: string;
}

interface MessageRecord {
    id: string;
    type: string;
    nom: string;
    prenom: string;
    email: string;
    telephone?: string;
    sujet?: string;
    message: string;
    created_at: string;
    lu?: boolean;
    date_rdv?: string;
    duree?: string;
}

export default function MessageShow() {
    const { id } = useParams();
    const { list } = useNavigation();
    const { query } = useShow<MessageRecord>({
        resource: "messages",
        id: id as string,
    });

    const { mutate: deleteItem } = useDelete();
    const { mutate: updateItem } = useUpdate();
    // Aucun notificationProvider Refine : sans onError, un échec était muet.
    const echec = (quoi: string) => (err: unknown) =>
        annoncer(`${quoi} : ${(err as { message?: string })?.message || 'erreur'}`);

    const record = query?.data?.data;
    const isLoading = query?.isLoading;

    const [isDrafting, setIsDrafting] = useState(false);
    const [draft, setDraft] = useState("");

    const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
    const [chatInput, setChatInput] = useState("");
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const [translations, setTranslations] = useState<Record<string, { translated?: string, sourceLanguage?: string, translating?: boolean }>>({});
    const [detectedClientLanguage, setDetectedClientLanguage] = useState<string>("Anglais"); // Defaults to English for outgoing if unknown
    const [translatingOwn, setTranslatingOwn] = useState(false);

    // Live chat effect
    useEffect(() => {
        if (!record || record.type !== 'support') return;

        const fetchMessages = async () => {
            const { data } = await supabase
                .from('chat_messages')
                .select('*')
                .eq('conversation_id', id)
                .order('created_at', { ascending: true });
            if (data) setLiveMessages(data);
        };
        fetchMessages();

        const channel = supabase.channel(`admin_chat_${id}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages',
                filter: `conversation_id=eq.${id}`
            }, (payload) => {
                const newMsg = payload.new as ChatMessage;
                setLiveMessages(prev => {
                    if (prev.find(m => m.id === newMsg.id)) return prev;
                    return [...prev, newMsg];
                });
                setTimeout(() => {
                    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
                }, 100);
            })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [record, id]);

    // Trigger Auto-translate for client messages
    useEffect(() => {
        liveMessages.forEach(msg => {
            if (msg.role === 'client' && !translations[msg.id]) {
                setTranslations(prev => {
                    if (prev[msg.id]) return prev;
                    return { ...prev, [msg.id]: { translating: true } };
                });

                fetch('/api/ai/translate-message', {
                    method: 'POST',
                    body: JSON.stringify({ text: msg.content, mode: 'detect_and_translate' })
                })
                    .then(r => r.json())
                    .then(data => {
                        if (data.translated) {
                            setTranslations(prev => ({
                                ...prev,
                                [msg.id]: { translated: data.translated, sourceLanguage: data.sourceLanguage }
                            }));
                            const langLow = data.sourceLanguage?.toLowerCase() || '';
                            if (!langLow.includes('franç') && !langLow.includes('french') && data.sourceLanguage !== "Inconnue") {
                                setDetectedClientLanguage(data.sourceLanguage);
                            }
                        }
                    })
                    .catch(console.error);
            }
        });
    }, [liveMessages, translations]);

    const handleTranslateOutbox = async () => {
        if (!chatInput.trim()) return;
        setTranslatingOwn(true);
        try {
            const res = await fetch('/api/ai/translate-message', {
                method: 'POST',
                body: JSON.stringify({ text: chatInput, mode: 'translate_to', targetLanguage: detectedClientLanguage })
            });
            const data = await res.json();
            if (data.translated) {
                setChatInput(data.translated);
            }
        } catch (e) {
            console.error(e);
        } finally {
            setTranslatingOwn(false);
        }
    };

    // Send admin msg
    const sendAdminMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!chatInput.trim()) return;

        const msg = chatInput.trim();
        setChatInput("");

        const { error } = await supabase.from('chat_messages').insert({
            conversation_id: id,
            role: 'agent',
            content: msg
        });
        if (error) {
            // Message non enregistré : on rend le texte au lieu de le perdre.
            setChatInput(msg);
            annoncer(`Message non envoyé : ${error.message}`);
        }
    };

    useEffect(() => {
        if (record?.type === 'support') {
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
            }, 100);
        }
    }, [liveMessages, record]);

    const handleDraftReply = async () => {
        if (!record?.message) return;
        setIsDrafting(true);
        try {
            const resp = await fetch('/api/ai/admin-help', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: `Rédige une réponse professionnelle, chaleureçuse et stratégique au message suivant de ${record.nom} ${record.prenom}. 
                    Le but est de montrer que Retour Gagnant est à l'écoute et prêt à accompagner. 
                    Si c'est un RDV, confirmée l'intérêt. 
                    Ton : Premium, Expert, Bienveillant. 
                    Langue : Français.
                    
                    Message du client :
                    "${record.message}"`
                })
            });
            const data = await resp.json();
            if (data.text) {
                setDraft(data.text);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setIsDrafting(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-60">
                <div className="w-16 h-16 border-t-2 border-panel-border-strong border-b-2 border-panel-border rounded-full animate-spin" />
                <p className="mt-6 text-xs text-panel-faint font-medium  ">Décryptage de la liaison...</p>
            </div>
        );
    }

    if (!record) return null;

    return (
        <div className="max-w-6xl mx-auto space-y-12 animate-in fade-in zoom-in-95 duration-700 pb-20">
            {/* ═══════════════════════════════════════════ */}
            {/* DOSSIER HEADER */}
            {/* ═══════════════════════════════════════════ */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8">
                <div className="flex items-center gap-6">
                    <button
                        onClick={() => list("messages")}
                        title="Retour aux messages"
                        className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-heading hover:bg-panel-hover transition-colors shadow-2xl group"
                    >
                        <ArrowLeft size={24} className=" transition-transform" />
                    </button>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Communication <span className="text-panel-retard">#{id?.toString().slice(-4).toUpperCase()}</span></h1>
                    </div>
                </div>

                <div className="flex items-center gap-4 w-full md:w-auto">
                    <Button
                        onClick={async () => {
                            if (await confirmer("Archiver definitivement cette liaison ?")) {
                                // Retour à la liste seulement après suppression effective
                                // (avant : navigation immédiate, échec invisible).
                                deleteItem({ resource: "messages", id: id as string }, {
                                    onSuccess: () => list("messages"),
                                    onError: echec("Suppression impossible"),
                                });
                            }
                        }}
                        className="flex-1 md:flex-none h-14 px-6 rounded-xl bg-panel-surface text-panel-retard border border-panel-border hover:bg-[var(--panel-danger)] hover:text-panel-heading transition-colors font-medium"
                    >
                        <Trash2 size={18} className="mr-2" /> SUPPRIMER
                    </Button>
                    <Button
                        className="flex-1 md:flex-none h-14 px-8 rounded-2xl bg-panel-action text-panel-on-action font-medium  gap-2 shadow-xl "
                        onClick={() => {
                            const body = draft ? encodeURIComponent(draft) : "";
                            window.location.href = `mailto:${record.email}?subject=RE: ${record.sujet || 'Retour Gagnant'}&body=${body}`;
                        }}
                    >
                        <Reply size={20} /> RÉPONDRE
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                {/* ═══════════════════════════════════════════ */}
                {/* LEFT COLUMN: THE MESSAGE BODY */}
                {/* ═══════════════════════════════════════════ */}
                <div className="lg:col-span-8 space-y-8">
                    {record.type === 'support' ? (
                        <Card className="bg-panel-surface border-panel-border rounded-[3rem] shadow-3xl overflow-hidden relative flex flex-col h-[750px]">
                            {/* Live Chat Header */}
                            <div className="p-8 border-b border-panel-border    flex items-center gap-4">
                                <div className="w-12 h-12 rounded-2xl bg-panel-badge border border-panel-border-strong flex items-center justify-center">
                                    <MessageSquare className="text-panel-accent" size={24} />
                                </div>
                                <div>
                                    <h2 className="text-xl font-medium text-panel-heading font-heading tracking-tight">Support direct session</h2>
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className="w-2 h-2 rounded-full bg-panel-ok " />
                                        <span className="text-xs text-panel-muted font-medium  ">Liaison active</span>
                                    </div>
                                </div>
                            </div>

                            {/* Chat Messages */}
                            <div className="flex-1 overflow-y-auto p-8 space-y-6 scrollbar-premium relative bg-panel-badge">
                                {liveMessages.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-panel-muted opacity-50">
                                        <Loader2 className="animate-spin mb-4" />
                                        <p className="text-xs font-medium  ">Chargement de la conversation…</p>
                                    </div>
                                ) : (
                                    liveMessages.map((msg, idx) => (
                                        <motion.div
                                            initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}
                                            key={idx}
                                            className={`flex gap-3 ${msg.role === 'agent' ? 'justify-end' : 'justify-start'}`}
                                        >
                                            {msg.role === 'client' && (
                                                <div className="w-8 h-8 rounded-full bg-panel-badge border border-panel-border flex items-center justify-center shrink-0 mt-1">
                                                    <User size={14} className="text-panel-muted" />
                                                </div>
                                            )}
                                            <div className="flex flex-col gap-1 max-w-[80%]">
                                                <div className={`px-5 py-4 rounded-2xl text-[14px] leading-relaxed shadow-xl ${msg.role === 'agent'
                                                    ? 'bg-panel-action text-panel-on-action rounded-tr-sm border border-panel-border-strong'
                                                    : 'bg-panel-badge text-panel-text rounded-tl-sm border border-panel-border'
                                                    }`}>
                                                    {msg.content}
                                                </div>
                                                {msg.role === 'client' && translations[msg.id]?.translated && translations[msg.id]?.translated !== msg.content && (
                                                    <div className="text-xs text-panel-muted bg-panel-surface border border-panel-border p-3 rounded-xl flex flex-col gap-1 mt-1 font-mono">
                                                        <span className="text-panel-accent font-medium"><Languages size={12} className="inline mr-1" /> Traduit de: {translations[msg.id]?.sourceLanguage}</span>
                                                        <span>{translations[msg.id]?.translated}</span>
                                                    </div>
                                                )}
                                                {msg.role === 'client' && translations[msg.id]?.translating && !translations[msg.id]?.translated && (
                                                    <span className="text-xs text-panel-muted  ml-2"><Languages size={10} className="inline mr-1" /> Traduction auto...</span>
                                                )}
                                            </div>
                                            {msg.role === 'agent' && (
                                                <div className="w-8 h-8 rounded-full bg-panel-badge border border-panel-border-strong flex items-center justify-center shrink-0 mt-1 ">
                                                    <ShieldCheck size={14} className="text-panel-accent" />
                                                </div>
                                            )}
                                        </motion.div>
                                    ))
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            {/* Chat Input */}
                            <div className="p-6 bg-panel-surface border-t border-panel-border z-10 space-y-3">
                                <form onSubmit={sendAdminMessage} className="flex gap-3">
                                    <input aria-label="Rédigez votre réponse en direct pour ce client..."
                                        type="text"
                                        value={chatInput}
                                        onChange={(e) => setChatInput(e.target.value)}
                                        placeholder="Rédigez votre réponse en direct pour ce client..."
                                        className="flex-1 bg-panel-surface border border-panel-border rounded-xl py-4 pl-6 pr-4 text-panel-heading placeholder:text-panel-muted focus:outline-none focus:border-panel-accent transition-colors font-medium text-sm"
                                    />
                                    <Button
                                        type="submit"
                                        disabled={!chatInput.trim()}
                                        className="w-14 h-[58px] p-0 rounded-2xl bg-panel-action hover:bg-panel-action-hover disabled:opacity-50 transition-colors shadow-xl"
                                    >
                                        <Send size={20} className="text-panel-on-action ml-0.5" />
                                    </Button>
                                </form>
                                <div className="flex items-center justify-between px-2">
                                    <div className="flex items-center gap-2 text-xs text-panel-muted">
                                        <Languages size={14} className="text-panel-accent" />
                                        Langue détectée (client) : <span className="font-medium text-panel-text">{detectedClientLanguage}</span>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={handleTranslateOutbox}
                                        disabled={!chatInput.trim() || translatingOwn}
                                        className="text-xs text-panel-accent hover:text-panel-muted hover:bg-panel-hover"
                                    >
                                        {translatingOwn ? <Loader2 size={14} className="animate-spin mr-1" /> : <Languages size={14} className="mr-1" />}
                                        Traduire mon texte avant envoi
                                    </Button>
                                </div>
                            </div>                </Card>
                    ) : (
                        <>
                            <Card className="bg-panel-surface border-panel-border rounded-[3rem] shadow-3xl overflow-hidden relative">
                                {/* Dossier Aesthetic Strip */}
                                <div className="absolute top-0 right-0 w-32 h-full bg-panel-badge pointer-events-none" />

                                <div className="p-12 space-y-10">
                                    {/* Subject Line */}
                                    <div className="space-y-2">
                                        <span className="text-xs font-medium text-panel-faint  ">Sujet de la liaison</span>
                                        <h2 className="text-3xl font-medium text-panel-heading font-heading leading-tight italic">
                                            « {record.sujet || (record.type === 'rdv' ? 'Demande de Rendez-vous Stratégique' : 'Interaction Générale')} »
                                        </h2>
                                    </div>

                                    {/* Message Body */}
                                    <div className="relative">
                                        <div className="absolute -left-6 top-0 bottom-0 w-1 bg-panel-action opacity-20" />
                                        <div className="bg-panel-surface p-8 rounded-xl border border-panel-border min-h-[300px]">
                                            <p className="text-xl text-panel-text leading-relaxed font-serif">
                                                {record.message}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Interaction Type Specifics */}
                                    {record.type === 'rdv' && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <DataField label="Date Souhaitée" value={record.date_rdv || 'Non spécifiée'} icon={Calendar} color="#3b82f6" />
                                            <DataField label="Durée / Motif" value={record.duree || 'Standard (30min)'} icon={Clock} color="#FCD116" />
                                        </div>
                                    )}

                                    {/* Metadata Footer */}
                                    <div className="pt-10 border-t border-panel-border flex flex-wrap gap-8 items-center text-xs font-medium   text-panel-faint font-mono">
                                        <div className="flex items-center gap-2">
                                            <Globe size={14} /> BJ NODE L-09
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <ShieldCheck size={14} /> AES-256 ENCRYPTED
                                        </div>
                                        <div className="ml-auto text-gray-800">
                                            UUID: {record.id}
                                        </div>
                                    </div>
                                </div>
                            </Card>

                            {/* Quick Response Suggestion IA */}
                            <AnimatePresence mode="wait">
                                {!draft ? (
                                    <motion.div
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                    >
                                        <Card className="bg-panel-action p-[1px] rounded-[2.5rem] shadow-3xl group">
                                            <div className="bg-panel-surface rounded-[2.45rem] p-8 flex flex-col md:flex-row items-center justify-between gap-6">
                                                <div className="flex items-center gap-6">
                                                    <div className="w-16 h-16 rounded-2xl bg-panel-badge flex items-center justify-center text-panel-heading">
                                                        {isDrafting ? <Loader2 size={32} className="animate-spin" /> : <HardDrive size={32} className="" />}
                                                    </div>
                                                    <div>
                                                        <h4 className="text-panel-heading font-medium font-heading text-lg">Générer une réponse stratégique ?</h4>
                                                        <p className="text-sm text-panel-muted font-medium">L&apos;assistant peut rédiger un brouillon adapté au ton du client.</p>
                                                    </div>
                                                </div>
                                                <Button
                                                    onClick={handleDraftReply}
                                                    disabled={isDrafting}
                                                    className="w-full md:w-auto bg-panel-action text-panel-on-action font-medium   text-xs h-12 px-6 rounded-xl hover:bg-white transition-colors"
                                                >
                                                    {isDrafting ? "ANALYSE EN COURS..." : "ANALYSER & RÉDIGER"}
                                                </Button>
                                            </div>
                                        </Card>
                                    </motion.div>
                                ) : (
                                    <motion.div
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                    >
                                        <Card className="bg-panel-surface border-2 border-panel-border-strong rounded-[2.5rem] p-10 shadow-3xl">
                                            <div className="flex items-center justify-between mb-6">
                                                <div className="flex items-center gap-3 text-panel-accent">
                                                    <Sparkles size={20} />
                                                    <h4 className="font-medium font-heading   text-sm text-panel-heading">Brouillon stratégique généré</h4>
                                                </div>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setDraft("")}
                                                    className="text-panel-muted hover:text-panel-heading"
                                                >
                                                    Effacer
                                                </Button>
                                            </div>
                                            <div className="bg-panel-surface p-6 rounded-xl border border-panel-border mb-6">
                                                <p className="text-panel-text text-sm leading-relaxed whitespace-pre-wrap italic">
                                                    {draft}
                                                </p>
                                            </div>
                                            <Button
                                                className="w-full bg-panel-action text-panel-on-action font-medium  h-14 rounded-xl"
                                                onClick={() => {
                                                    const body = encodeURIComponent(draft);
                                                    window.location.href = `mailto:${record.email}?subject=RE: ${record.sujet || 'Retour Gagnant'}&body=${body}`;
                                                }}
                                            >
                                                UTILISER CE BROUILLON (MAILTO)
                                            </Button>
                                        </Card>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </>
                    )}
                </div>

                {/* ═══════════════════════════════════════════ */}
                {/* RIGHT COLUMN: SENDER INTEL */}
                {/* ═══════════════════════════════════════════ */}
                <div className="lg:col-span-4 space-y-8">
                    {/* User Profile Card */}
                    <Card className="bg-panel-surface border-panel-border rounded-[3rem] p-10 shadow-3xl overflow-hidden relative group">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-panel-badge rounded-full blur-[60px] pointer-events-none" />

                        <div className="relative z-10 flex flex-col items-center text-center space-y-6">
                            <div className="w-32 h-32 rounded-[2.5rem] bg-panel-action p-1 group-hover:rotate-3 transition-transform duration-700 shadow-2xl">
                                <div className="w-full h-full bg-panel-surface rounded-[2.3rem] flex items-center justify-center">
                                    <User size={64} className="text-panel-muted" />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <h3 className="text-3xl font-medium text-panel-heading font-heading tracking-tight">{record.nom} {record.prenom}</h3>
                                <div className="flex items-center justify-center gap-2 text-panel-accent">
                                    <CheckCircle2 size={14} />
                                    <span className="text-xs font-medium  ">Identité vérifiée</span>
                                </div>
                            </div>

                            <div className="w-full space-y-4 pt-6">
                                <ContactInfo icon={Mail} value={record.email} label="Email Officiel" />
                                <ContactInfo icon={Phone} value={record.telephone || 'Non renseigné'} label="Canal Téléphonique" />
                                <ContactInfo icon={Calendar} value={!record.created_at || isNaN(new Date(record.created_at).getTime()) ? '-' : new Date(record.created_at).toLocaleDateString()} label="Transmission Initiale" />
                            </div>

                            {/* Status Toggle */}
                            <div className="w-full pt-8">
                                <label className="block text-xs font-medium text-panel-faint   mb-4">Statut de la liaison</label>
                                <div className="flex items-center gap-2 p-1.5 bg-panel-surface rounded-xl border border-panel-border">
                                    <button
                                        onClick={() => updateItem({ resource: "messages", id: id as string, values: { lu: false } }, { onError: echec("Statut non modifié") })}
                                        className={cn(
                                            "flex-1 py-3 rounded-xl text-xs font-medium   transition-colors",
                                            !record.lu ? "bg-[var(--panel-danger)] text-panel-on-action shadow-lg" : "text-panel-muted hover:text-panel-heading"
                                        )}
                                    >
                                        NON LU
                                    </button>
                                    <button
                                        onClick={() => updateItem({ resource: "messages", id: id as string, values: { lu: true } }, { onError: echec("Statut non modifié") })}
                                        className={cn(
                                            "flex-1 py-3 rounded-xl text-xs font-medium   transition-colors",
                                            record.lu ? "bg-panel-action text-panel-on-action shadow-lg" : "text-panel-muted hover:text-panel-heading"
                                        )}
                                    >
                                        TRAITÉ
                                    </button>
                                </div>
                            </div>
                        </div>
                    </Card>

                    {/* Quick Tools */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <ToolButton icon={Printer} label="Imprimer Dossier" onClick={() => window.print()} />
                        <ToolButton icon={Download} label="Exporter (.txt)" onClick={() => {
                            if (!record) return
                            // Texte lisible (pas de JSON : décision du 13/08/2026).
                            const texte = [
                                `Message du ${new Date(record.created_at).toLocaleString('fr-FR')}`,
                                `De : ${record.prenom || ''} ${record.nom || ''} <${record.email}>${record.telephone ? ' — ' + record.telephone : ''}`,
                                `Type : ${record.type}${record.sujet ? ' — Sujet : ' + record.sujet : ''}`,
                                '', record.message || '',
                            ].join('\n')
                            const url = URL.createObjectURL(new Blob([texte], { type: 'text/plain;charset=utf-8' }))
                            const a = document.createElement('a'); a.href = url; a.download = `message-${record.id.slice(0, 8)}.txt`; a.click()
                            URL.revokeObjectURL(url)
                        }} />
                        <ToolButton icon={Share2} label="Relayer par email" onClick={() => {
                            if (!record) return
                            const corps = `Message de ${record.prenom || ''} ${record.nom || ''} (${record.email}) :\n\n${record.message || ''}`
                            window.location.href = `mailto:?subject=${encodeURIComponent('Fwd : ' + (record.sujet || 'Message client'))}&body=${encodeURIComponent(corps)}`
                        }} />
                        {/* « Signaler » retiré : aucun circuit de signalement n'existe (bouton sans effet). */}
                    </div>
                </div>
            </div>
        </div>
    );
}

function ContactInfo({ icon: Icon, value, label }: { icon: React.ComponentType<{ size?: number; className?: string }>, value: string, label: string }) {
    return (
        <div className="flex items-center justify-between p-4 bg-panel-surface rounded-xl border border-panel-border hover:border-panel-border transition-colors text-left">
            <div>
                <p className="text-xs font-medium text-panel-faint   mb-1">{label}</p>
                <p className="text-xs font-medium text-panel-heading max-w-[150px] truncate">{value}</p>
            </div>
            <div className="p-2 rounded-lg bg-panel-badge text-panel-muted group-hover:text-panel-heading">
                <Icon size={16} />
            </div>
        </div>
    );
}

function DataField({ label, value, icon: Icon, color }: { label: string, value: string, icon: React.ComponentType<{ size?: number; className?: string }>, color: string }) {
    return (
        <div className="p-6 bg-panel-surface border border-panel-border rounded-xl flex items-center gap-5">
            <div className="p-3 rounded-xl bg-panel-badge" style={{ color }}>
                <Icon size={20} />
            </div>
            <div>
                <p className="text-xs font-medium text-panel-faint   mb-1">{label}</p>
                <p className="text-sm font-medium text-panel-heading">{value}</p>
            </div>
        </div>
    );
}

function ToolButton({ icon: Icon, label, onClick }: { icon: React.ComponentType<{ size?: number; className?: string }>, label: string, onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="flex flex-col items-center justify-center p-6 bg-panel-surface border border-panel-border rounded-[1.5rem] hover:bg-panel-hover transition-colors group">
            <Icon size={20} className="text-panel-faint group-hover:text-panel-heading transition-colors mb-2" />
            <span className="text-xs font-medium text-panel-muted   group-hover:text-panel-heading">{label}</span>
        </button>
    );
}
