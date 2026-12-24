'use client'

import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { ChatText as MessageSquare, MagnifyingGlass as Search, Envelope as Mail, CheckCircle as CheckCircle2, User, WarningCircle as AlertCircle, Robot as Bot, Translate as Languages, CircleNotch as Loader2, ArrowLeft } from '@phosphor-icons/react';
import { annoncer } from '@/components/panel/Retours'
import { Bouton, classesSaisie } from '@/components/panel/ui'
import { Enregistreur, LecteurVocal, type MessageVocal as ChatMessage } from '@/components/messages/Vocal'
import { estVocal } from '@/lib/messages-vocaux'
import { cn, pluriel } from '@/lib/utils'

interface Message {
    id: string
    nom: string
    prenom: string
    email: string
    sujet: string
    message: string
    type: string
    lu: boolean
    created_at: string
}

export default function AgentMessagesPage() {
    const [messages, setMessages] = useState<Message[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<'all' | 'unread' | 'contact' | 'support'>('all')
    const [selected, setSelected] = useState<Message | null>(null)
    const [chatHistory, setChatHistory] = useState<ChatMessage[]>([])
    const [replyText, setReplyText] = useState('')
    const messagesEndRef = useRef<HTMLDivElement>(null)
    const [translations, setTranslations] = useState<Record<string, { translated?: string, sourceLanguage?: string, translating?: boolean }>>({});
    const [detectedClientLanguage, setDetectedClientLanguage] = useState<string>("Français");
    const [translatingOwn, setTranslatingOwn] = useState(false);
    const [clientTyping, setClientTyping] = useState(false);
    const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [replySuggestions, setReplySuggestions] = useState<string[]>([]);
    const [loadingSuggestions, setLoadingSuggestions] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);

    const fetchMessages = async () => {
        const { data, error } = await supabase
            .from('messages')
            .select('*')
            .neq('type', 'nationality')
            // Non lus d'abord : une relance dans un ancien fil repasse `lu` à faux sans changer sa date.
            .order('lu', { ascending: true })
            .order('created_at', { ascending: false })

        if (error) {
            console.error('[agent/messages] fetchMessages error:', error)
            setFetchError(`${error.code || 'ERR'} : ${error.message}${error.hint ? ` (${error.hint})` : ''}`)
        } else {
            console.info('[agent/messages] fetchMessages OK, count =', data?.length, data)
            setFetchError(null)
        }

        setMessages((data || []) as Message[])
        setLoading(false)
    }

    const fetchChatHistory = async (conversationId: string) => {
        const { data } = await supabase
            .from('chat_messages')
            .select('*')
            .eq('conversation_id', conversationId)
            .order('created_at', { ascending: true })

        setChatHistory((data || []) as ChatMessage[])
        setTimeout(scrollToBottom, 100)
    }

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }

    useEffect(() => {
        fetchMessages()

        // Abonnement Supabase Realtime (WebSocket) pour les conversations globales (tickets)
        const channel = supabase
            .channel('realtime_messages')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'messages' },
                (payload) => {
                    const newMsg = payload.new as Message
                    setMessages(prev => [newMsg, ...prev])
                }
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'messages' },
                (payload) => {
                    const updatedMsg = payload.new as Message
                    setMessages(prev => {
                        const others = prev.filter(m => m.id !== updatedMsg.id)
                        return [updatedMsg, ...others]
                    })
                    if (selected?.id === updatedMsg.id) {
                        setSelected(updatedMsg)
                    }
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [selected])

    // Abonnement aux messages du chat selectionné
    useEffect(() => {
        if (!selected) return

        fetchChatHistory(selected.id)

        const chatChannel = supabase
            .channel(`chat_messages_${selected.id}`)
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${selected.id}` },
                (payload) => {
                    const newChat = payload.new as ChatMessage
                    setChatHistory(prev => {
                        if (prev.some(m => m.id === newChat.id)) return prev
                        // Ma réponse affichée d'avance est remplacée ; deux messages identiques du client restent deux messages.
                        const i = prev.findIndex(m => m.id.startsWith('temp-') && m.role === newChat.role && m.content === newChat.content)
                        return i < 0 ? [...prev, newChat] : prev.map((m, j) => j === i ? newChat : m)
                    })
                    setTimeout(scrollToBottom, 100)
                }
            )
            .subscribe()

        // Typing presence channel
        const typingChannel = supabase
            .channel(`typing_${selected.id}`)
            .on('broadcast', { event: 'typing' }, (payload) => {
                if (payload.payload?.role === 'client') {
                    setClientTyping(true)
                    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
                    typingTimeoutRef.current = setTimeout(() => setClientTyping(false), 3000)
                }
            })
            .subscribe()

        return () => {
            supabase.removeChannel(chatChannel)
            supabase.removeChannel(typingChannel)
            setClientTyping(false)
        }
    }, [selected?.id])

    const markAsRead = async (msg: Message) => {
        if (!msg.lu) {
            await supabase.from('messages').update({ lu: true }).eq('id', msg.id)
        }
        setSelected(msg)
    }

    // Auto-translate client messages
    useEffect(() => {
        chatHistory.forEach(msg => {
            if (msg.role === 'client' && !estVocal(msg) && !translations[msg.id]) {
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
                            if (data.sourceLanguage && data.sourceLanguage !== "Inconnue") {
                                setDetectedClientLanguage(data.sourceLanguage);
                            }
                        }
                    })
                    .catch(console.error);
            }
        });
    }, [chatHistory, translations]);

    // Auto-suggestions IA quand le dernier message est du client
    useEffect(() => {
        const lastMsg = chatHistory[chatHistory.length - 1];
        if (!lastMsg || lastMsg.role !== 'client') return;

        setReplySuggestions([]);
        if (estVocal(lastMsg)) return;
        setLoadingSuggestions(true);

        const controller = new AbortController();
        fetch('/api/ai/translate-message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: lastMsg.content,
                mode: 'suggest_reply',
                language: detectedClientLanguage,
                history: chatHistory.filter(m => !estVocal(m)).slice(-6).map(m => ({ role: m.role, content: m.content }))
            }),
            signal: controller.signal
        })
            .then(r => r.json())
            .then(data => {
                if (data.suggestions?.length > 0) setReplySuggestions(data.suggestions);
            })
            .catch(err => { if (err.name !== 'AbortError') console.error(err); })
            .finally(() => setLoadingSuggestions(false));

        return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chatHistory.length]);

    // Clear suggestions when conversation changes
    useEffect(() => {
        setReplySuggestions([]);
        setDetectedClientLanguage("Français");
    }, [selected?.id]);

    const handleTranslateOutbox = async () => {
        if (!replyText.trim()) return;
        setTranslatingOwn(true);
        try {
            const res = await fetch('/api/ai/translate-message', {
                method: 'POST',
                body: JSON.stringify({ text: replyText, mode: 'translate_to', targetLanguage: detectedClientLanguage })
            });
            const data = await res.json();
            if (data.translated) {
                setReplyText(data.translated);
            }
        } catch (e) {
            console.error(e);
        } finally {
            setTranslatingOwn(false);
        }
    };

    const handleReply = async (method: 'chat' | 'email') => {
        if (!selected || !replyText.trim()) return

        const content = replyText.trim()
        setReplyText('') // Reset input immediately for UX

        // Optimistic update
        const tempMsg: ChatMessage = {
            id: `temp-${Date.now()}`,
            conversation_id: selected.id,
            role: 'agent',
            content: content,
            created_at: new Date().toISOString()
        }
        setChatHistory(prev => [...prev, tempMsg])
        setTimeout(scrollToBottom, 100)

        // Insert into chat_messages via API (bypasses RLS for reliability)
        // Message refusé : on retire la bulle optimiste et on rend le texte à l'agent.
        const annulerOptimiste = (raison: string) => {
            setChatHistory(prev => prev.filter(m => m.id !== tempMsg.id))
            setReplyText(content)
            annoncer(`Message non envoyé : ${raison}`)
        }
        try {
            const res = await fetch('/api/support/agent_reply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: selected.id, content }),
            })
            if (!res.ok) {
                annulerOptimiste((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`)
                return
            }
        } catch {
            annulerOptimiste('erreur réseau')
            return
        }

        // Also mark as read if it wasn't
        if (!selected.lu) {
            markAsRead(selected)
        }

        // If email method, send the email
        if (method === 'email') {
            try {
                const resEmail = await fetch('/api/email/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        to: selected.email,
                        subject: `Retour Gagnant : Réponse à : ${selected.sujet}`,
                        message: content,
                        clientName: `${selected.nom} ${selected.prenom}`.trim() || 'Client',
                        context: 'agent_reply',
                        relatedId: selected.id,
                        language: detectedClientLanguage
                    })
                });
                if (!resEmail.ok) {
                    const j = await resEmail.json().catch(() => ({}))
                    annoncer(`Réponse enregistrée dans le chat, mais email non envoyé : ${j.error || `HTTP ${resEmail.status}`}`)
                }
            } catch (err) {
                console.error("Erreur lors de l'envoi de l'email :", err);
                annoncer("Réponse enregistrée dans le chat, mais email non envoyé (erreur réseau).")
            }
        }
    }

    const vocalEnvoye = async (vocal: ChatMessage) => {
        setChatHistory(prev => prev.some(m => m.id === vocal.id) ? prev : [...prev, vocal])
        setTimeout(scrollToBottom, 100)
        if (!selected?.lu) await supabase.from('messages').update({ lu: true }).eq('id', vocal.conversation_id)
    }

    // Un vocal envoyé juste avant de changer de conversation ne s'affiche pas dans la suivante.
    const fil = chatHistory.filter(c => c.conversation_id === selected?.id)
    // Le premier message d'un chat est enregistré deux fois (fiche et fil) : affiché une seule.
    const premier = fil[0]?.role === 'client' && fil[0].content.trim() === selected?.message?.trim() ? fil[0] : null

    const filtered = messages.filter(m => {
        const matchSearch = m.nom?.toLowerCase().includes(search.toLowerCase()) ||
            m.email?.toLowerCase().includes(search.toLowerCase()) ||
            m.sujet?.toLowerCase().includes(search.toLowerCase())

        if (filter === 'unread') return matchSearch && !m.lu
        if (filter === 'contact') return matchSearch && m.type === 'contact'
        if (filter === 'support') return matchSearch && ['support', 'live_chat', 'chat'].includes(m.type)
        return matchSearch
    })

    const unreadCount = messages.filter(m => !m.lu).length

    if (loading) {
        return <div className="flex items-center justify-center h-96"><div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" /></div>
    }

    return (
        <div className="space-y-6">
            {/* Téléphone et tablette : la liste OU la conversation, en pleine hauteur ; côte à côte à partir de xl. */}
            <div className={cn('flex-col lg:flex-row lg:items-center justify-between gap-4', selected ? 'hidden xl:flex' : 'flex')}>
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Messages</h1>
                    <p className="text-panel-muted text-sm mt-1">{messages.length} {pluriel(messages.length, 'conversation', 'conversations')}, {unreadCount} {pluriel(unreadCount, 'non lue', 'non lues')}</p>
                    {fetchError && (
                        <div className="mt-2 px-3 py-2 rounded-lg bg-panel-badge border border-panel-border text-panel-retard text-xs font-mono max-w-xl">
                            <strong className="font-medium">Erreur Supabase :</strong> {fetchError}
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                        <input aria-label="Rechercher..." type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher..." className="bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-border text-sm w-56" />
                    </div>
                    <div className="flex gap-1 bg-panel-badge rounded-xl p-1">
                        {[{ key: 'all', label: 'Toutes' }, { key: 'unread', label: 'En attente' }, { key: 'contact', label: 'Contact' }, { key: 'support', label: 'Support' }].map((f) => (
                            <button key={f.key} onClick={() => setFilter(f.key as typeof filter)} className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${filter === f.key ? 'bg-panel-badge text-panel-muted' : 'text-panel-muted hover:text-panel-heading'}`}>{f.label}</button>
                        ))}
                    </div>
                </div>
            </div>

            <div className={cn('grid grid-cols-1 xl:grid-cols-7 gap-4 xl:min-h-[600px] xl:h-[calc(100vh-200px)]', selected && 'h-[calc(100dvh-180px)] min-h-[440px]')}>
                {/* Liste des discussions */}
                <div className={cn('xl:col-span-3 bg-panel-badge border border-panel-border rounded-2xl flex-col overflow-hidden', selected ? 'hidden xl:flex' : 'flex')}>
                    <div className="p-4 border-b border-panel-border bg-panel-badge">
                        <h2 className="text-sm font-medium text-panel-heading flex items-center gap-2">
                            Files d&apos;attente
                        </h2>
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y divide-panel-border custom-scrollbar">
                        <AnimatePresence>
                            {filtered.length === 0 ? (
                                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-12 text-center text-panel-muted text-sm">
                                    <CheckCircle2 className="mx-auto mb-2 text-panel-muted" size={32} />
                                    La file est vide
                                </motion.div>
                            ) : (
                                filtered.map((m) => (
                                    <motion.div
                                        layout
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        key={m.id}
                                        onClick={() => markAsRead(m)}
                                        className={`p-4 cursor-pointer transition-colors hover:bg-panel-hover ${selected?.id === m.id ? 'bg-panel-badge border-l-2 border-panel-border-strong' : 'border-l-2 border-transparent'} ${!m.lu ? 'bg-panel-badge' : ''}`}
                                    >
                                        <div className="flex items-start justify-between mb-1">
                                            <div className="flex items-center gap-2">
                                                {!m.lu ? (
                                                    <span className="w-2 h-2 rounded-full bg-panel-attente  flex-shrink-0" />
                                                ) : (
                                                    <div className="w-6 h-6 rounded-full bg-panel-badge flex items-center justify-center">
                                                        <User size={12} className="text-panel-muted" />
                                                    </div>
                                                )}
                                                <span className={`text-sm ${!m.lu ? 'text-panel-heading font-medium' : 'text-panel-muted font-semibold'}`}>{m.nom} {m.prenom}</span>
                                            </div>
                                            <span className={`text-xs ${!m.lu ? 'text-panel-muted font-medium' : 'text-panel-faint'} flex-shrink-0`}>
                                                {m.created_at && !isNaN(new Date(m.created_at).getTime()) ? new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '-'}
                                            </span>
                                        </div>
                                        <p className={`text-xs pl-8 ${!m.lu ? 'text-panel-text font-medium' : 'text-panel-muted'} truncate`}>{m.sujet}</p>
                                        <div className="flex justify-between items-center pl-8 mt-2">
                                            <span className="text-xs text-panel-faint truncate mr-2">{m.message}</span>
                                            <span className={`text-xs font-medium first-letter:uppercase px-2 py-0.5 rounded-full flex-shrink-0 ${m.sujet?.includes('Live Chat') ? 'bg-panel-accent-soft text-panel-accent' : m.type === 'support' ? 'bg-panel-badge text-panel-muted' : 'bg-panel-badge text-panel-muted'}`}>
                                                {m.sujet?.includes('Live Chat') ? 'Chat' : m.type === 'chat' ? 'App mobile' : m.type === 'support' ? 'Assistance' : m.type === 'contact' ? 'Contact' : m.type}
                                            </span>
                                        </div>
                                    </motion.div>
                                ))
                            )}
                        </AnimatePresence>
                    </div>
                </div>

                {/* Vue Chat (Message actuel) */}
                <div className={cn('xl:col-span-4 bg-panel-badge border border-panel-border rounded-2xl flex-col overflow-hidden relative', selected ? 'flex' : 'hidden xl:flex')}>
                    {selected ? (
                        <>
                            {/* Chat Header */}
                            <div className="p-4 border-b border-panel-border bg-panel-surface  z-10 flex items-center justify-between">
                                <div className="flex min-w-0 items-center gap-3">
                                    <button type="button" onClick={() => setSelected(null)} aria-label="Revenir à la liste des messages" className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-panel-heading hover:bg-panel-hover xl:hidden">
                                        <ArrowLeft size={20} />
                                    </button>
                                    <div className="hidden w-10 h-10 rounded-full sm:flex items-center justify-center border border-panel-border">
                                        <User size={18} className="text-panel-muted" />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-medium text-panel-heading flex items-center gap-2">
                                            {selected.nom} {selected.prenom}
                                            <span className={`text-xs font-medium   px-2 py-0.5 rounded-full border ${selected.type === 'support' ? 'border-panel-border text-panel-muted' : 'border-panel-border text-panel-muted'}`}>{selected.type}</span>
                                        </h3>
                                        <div className="flex items-center gap-3 text-xs text-panel-muted mt-0.5">
                                            <span className="flex items-center gap-1"><Mail size={10} /> {selected.email}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Chat Body */}
                            <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto space-y-6">
                                <div className="flex justify-center">
                                    <span className="text-xs first-letter:uppercase font-medium text-panel-faint bg-panel-badge px-3 py-1 rounded-full border border-panel-border">
                                        {selected.created_at && !isNaN(new Date(selected.created_at).getTime()) ? `${new Date(selected.created_at).toLocaleDateString('fr-FR')} à ${new Date(selected.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '-'}
                                    </span>
                                </div>

                                {/* First Message Bubble (From messages table) */}
                                <div className="flex items-start gap-3 max-w-[85%]">
                                    <div className="w-8 h-8 rounded-full bg-panel-active flex items-center justify-center flex-shrink-0 mt-auto">
                                        <User size={14} className="text-panel-muted" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="bg-panel-active border border-panel-border rounded-xl rounded-tl-sm p-4 text-sm text-panel-text leading-relaxed shadow-lg">
                                            <p className="font-medium text-panel-heading mb-2 pb-2 border-b border-panel-border text-xs">Objet: {selected.sujet}</p>
                                            {premier && estVocal(premier) ? <LecteurVocal message={premier} /> : <p className="whitespace-pre-wrap">{selected.message}</p>}
                                        </div>
                                    </div>
                                </div>

                                {/* Live Thread Bubbles */}
                                {fil.filter(c => c !== premier).map((chat) => (
                                    <div key={chat.id} className={`flex items-start gap-3 ${chat.role === 'agent' ? 'justify-end' : 'justify-start'}`}>
                                        {chat.role === 'client' && (
                                            <div className="w-8 h-8 rounded-full bg-panel-active flex items-center justify-center flex-shrink-0 mt-auto">
                                                <User size={14} className="text-panel-muted" />
                                            </div>
                                        )}
                                        <div className="flex flex-col gap-1 max-w-[70%]">
                                            <div className={`text-sm p-4 leading-relaxed shadow-lg
                                                ${chat.role === 'agent'
                                                    ? 'bg-panel-action text-panel-on-action rounded-2xl rounded-br-sm'
                                                    : 'bg-panel-active border border-panel-border text-panel-text rounded-2xl rounded-tl-sm'
                                                }`}
                                            >
                                                {estVocal(chat) ? <LecteurVocal message={chat} /> : <p className="whitespace-pre-wrap">{chat.content}</p>}
                                            </div>
                                            {chat.role === 'client' && translations[chat.id]?.translated && translations[chat.id]?.translated !== chat.content && (
                                                <div className="text-xs text-panel-muted bg-panel-surface border border-panel-border p-3 rounded-xl flex flex-col gap-1 mt-1 font-mono">
                                                    <span className="text-panel-muted font-medium"><Languages size={12} className="inline mr-1" /> Traduit de: {translations[chat.id]?.sourceLanguage}</span>
                                                    <span>{translations[chat.id]?.translated}</span>
                                                </div>
                                            )}
                                            {chat.role === 'client' && translations[chat.id]?.translating && !translations[chat.id]?.translated && (
                                                <span className="text-xs text-panel-muted  ml-2"><Languages size={10} className="inline mr-1" /> Traduction auto...</span>
                                            )}
                                        </div>
                                        {chat.role === 'agent' && (
                                            <div className="w-8 h-8 rounded-full bg-panel-badge flex items-center justify-center flex-shrink-0 mt-auto border border-panel-border">
                                                <Bot size={14} className="text-panel-muted" />
                                            </div>
                                        )}
                                    </div>
                                ))}

                                <div ref={messagesEndRef} />

                                {/* Typing indicator */}
                                {clientTyping && (
                                    <div className="flex items-start gap-3">
                                        <div className="w-8 h-8 rounded-full bg-panel-active flex items-center justify-center flex-shrink-0">
                                            <User size={14} className="text-panel-muted" />
                                        </div>
                                        <div className="bg-panel-active border border-panel-border rounded-xl rounded-tl-sm px-5 py-3 flex items-center gap-1">
                                            <span className="w-2 h-2 bg-panel-attente rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                            <span className="w-2 h-2 bg-panel-attente rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                            <span className="w-2 h-2 bg-panel-attente rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                        </div>
                                        <span className="text-xs text-panel-muted self-center ml-1">écrit...</span>
                                    </div>
                                )}
                            </div>

                            {/* Chat Input */}
                            <div className="p-4 bg-panel-badge border-t border-panel-border">
                                <Enregistreur key={selected.id} conversation={selected.id} role="agent" onEnvoye={vocalEnvoye}>
                                {(micro) => <>
                                <textarea
                                    aria-label={`Votre réponse à ${selected.prenom || ''} ${selected.nom || ''}`}
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); handleReply('chat'); }
                                    }}
                                    rows={replyText.length > 120 ? 5 : 2}
                                    placeholder={`Répondre à ${`${selected.prenom || ''} ${selected.nom || ''}`.trim() || 'ce client'}`}
                                    className={cn(classesSaisie, 'h-auto resize-none py-2.5 leading-relaxed')}
                                />
                                <div className="mt-2 flex flex-wrap justify-end gap-2">
                                    <Bouton onClick={() => handleReply('email')} disabled={!replyText.trim() || !selected.email} title="Répondre par Email" className="max-sm:h-11">
                                        <Mail size={16} /> E-mail
                                    </Bouton>
                                    <Bouton variante="principal" onClick={() => handleReply('chat')} disabled={!replyText.trim()} title="Répondre sur le Chat en direct" className="max-sm:h-11">
                                        <MessageSquare size={16} /> Répondre dans le chat
                                    </Bouton>
                                    {!replyText.trim() && micro}
                                </div>
                                </>}
                                </Enregistreur>
                                <div className="flex flex-wrap items-center justify-between gap-2 px-2 mt-3 border-t border-panel-border pt-3">
                                    <div className="flex items-center gap-2 text-xs text-panel-muted">
                                        <Languages size={14} className="text-panel-muted" />
                                        Langue détectée (client) : <span className="font-medium text-panel-text">{detectedClientLanguage}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleTranslateOutbox}
                                        disabled={!replyText.trim() || translatingOwn}
                                        className="text-xs font-medium text-panel-muted hover:text-panel-muted disabled:opacity-50 disabled:cursor-not-allowed bg-panel-badge hover:bg-panel-hover px-3 py-1.5 rounded-lg flex items-center gap-2 transition-colors"
                                    >
                                        {translatingOwn ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />}
                                        Traduire mon texte avant envoi
                                    </button>
                                </div>
                                {/* Suggestions IA */}
                                {(loadingSuggestions || replySuggestions.length > 0) && (
                                    <div className="mt-3 px-2">
                                        <p className="text-xs text-panel-muted  font-medium  mb-2 flex items-center gap-1.5">
                                            <Bot size={11} className="text-panel-muted" />
                                            Suggestions IA ({detectedClientLanguage})
                                            {loadingSuggestions && <Loader2 size={10} className="animate-spin text-panel-muted ml-1" />}
                                        </p>
                                        <div className="flex max-h-28 flex-col gap-1.5 overflow-y-auto xl:max-h-none">
                                            {loadingSuggestions && replySuggestions.length === 0 && (
                                                <div className="flex gap-2">
                                                    {[1, 2, 3].map(i => (
                                                        <div key={i} className="h-7 flex-1 bg-panel-badge rounded-lg " />
                                                    ))}
                                                </div>
                                            )}
                                            {replySuggestions.map((s, i) => (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    onClick={() => setReplyText(s)}
                                                    className="text-left text-xs text-panel-text bg-panel-surface hover:bg-panel-hover border border-panel-border hover:border-panel-border rounded-xl px-3 py-2 transition-colors leading-relaxed"
                                                >
                                                    <span className="text-panel-muted font-medium mr-1.5">#{i + 1}</span>{s}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="hidden items-center gap-2 mt-4 px-2 xl:flex">
                                    <AlertCircle size={10} className="text-panel-muted" />
                                    <p className="text-xs text-panel-muted font-medium">Répondez depuis cette console, l&apos;email sera envoyé via l&apos;adresse officielle.</p>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-panel-muted gap-4 p-8 bg-[url('/grid.svg')] bg-center opacity-70">
                            <div className="w-20 h-20 rounded-3xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                <MessageSquare size={32} className="text-panel-faint" />
                            </div>
                            <div className="text-center">
                                <h3 className="text-panel-heading font-medium mb-1">Aucune discussion sélectionnée</h3>
                                <p className="text-sm">Cliquez sur un message dans la file pour ouvrir le chat</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <style jsx global>{`
                .custom-scrollbar::-webkit-scrollbar {
                    width: 6px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.1);
                    border-radius: 10px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: rgba(255, 255, 255, 0.2);
                }
            `}</style>
        </div>
    )
}

