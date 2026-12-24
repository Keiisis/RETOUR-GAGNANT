'use client'

import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { ClientCallButton } from '@/components/client/ClientCallButton'
import { ChatText as MessageSquare, PaperPlaneTilt as Send, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle, Clock, CaretRight as ChevronRight, User } from '@phosphor-icons/react';
import { pluriel } from '@/lib/utils'
import { Enregistreur, LecteurVocal, type MessageVocal as ChatMessage } from '@/components/messages/Vocal'
import { estVocal } from '@/lib/messages-vocaux'

interface Message {
    id: string
    sujet: string
    message: string
    type: string
    lu: boolean
    created_at: string
}

interface Thread {
    msg: Message
    replies: ChatMessage[]
    hasUnread: boolean
}

const LAST_SEEN_KEY = 'client_messages_last_seen'

export default function ClientMessagesPage() {
    const [threads, setThreads] = useState<Thread[]>([])
    const [loading, setLoading] = useState(true)
    const [selected, setSelected] = useState<Thread | null>(null)
    const [form, setForm] = useState({ sujet: '', message: '' })
    const [sending, setSending] = useState(false)
    const [sent, setSent] = useState(false)
    const [error, setError] = useState('')
    const [clientInfo, setClientInfo] = useState({ nom: '', prenom: '', email: '', phone: '', id: '' })
    const [replyText, setReplyText] = useState('')
    const [sendingReply, setSendingReply] = useState(false)
    const bottomRef = useRef<HTMLDivElement>(null)
    const threadBottomRef = useRef<HTMLDivElement>(null)
    const textareaRef = useRef<HTMLTextAreaElement>(null)

    const getLastSeen = () => {
        try { return parseInt(localStorage.getItem(LAST_SEEN_KEY) || '0', 10) } catch { return 0 }
    }

    const markSeen = () => {
        try { localStorage.setItem(LAST_SEEN_KEY, Date.now().toString()) } catch { /* ignore */ }
    }

    const loadThreads = async (uid: string, email: string) => {
        const { data: msgs } = await supabase
            .from('messages')
            .select('id, sujet, message, type, lu, created_at')
            .or(`client_id.eq.${uid},email.eq.${email}`)
            .order('created_at', { ascending: false })

        const msgList = (msgs as Message[]) || []

        if (msgList.length === 0) {
            setThreads([])
            return
        }

        const ids = msgList.map(m => m.id)
        const { data: chats } = await supabase
            .from('chat_messages')
            .select('*')
            .in('conversation_id', ids)
            .order('created_at', { ascending: true })

        const chatList = (chats as ChatMessage[]) || []
        const lastSeen = getLastSeen()

        const built: Thread[] = msgList.map(msg => {
            const replies = chatList.filter(c => c.conversation_id === msg.id)
            const agentReplies = replies.filter(r => r.role === 'agent')
            const hasUnread = agentReplies.some(r => new Date(r.created_at).getTime() > lastSeen)
            return { msg, replies, hasUnread }
        })

        setThreads(built)
    }

    useEffect(() => {
        const load = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) return
            const email = session.user.email || ''

            const { data: profile } = await supabase
                .from('client_profiles')
                .select('nom, prenom, phone')
                .eq('id', session.user.id)
                .single()

            setClientInfo({ email, nom: profile?.nom || '', prenom: profile?.prenom || '', phone: profile?.phone || '', id: session.user.id })

            await loadThreads(session.user.id, email)
            setLoading(false)
        }
        load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    /** Ajoute un message à son fil, une seule fois : l'envoi et le temps réel peuvent le donner tous les deux. */
    const ajouterReponse = (r: ChatMessage) => {
        const avec = (t: Thread): Thread => t.msg.id !== r.conversation_id || t.replies.some(x => x.id === r.id) ? t : { ...t, replies: [...t.replies, r] }
        setSelected(prev => prev && avec(prev))
        setThreads(prev => prev.map(avec))
        setTimeout(() => threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    }

    // Supabase Realtime : reçoit les nouvelles réponses de l'agent en direct
    useEffect(() => {
        if (!selected) return

        const channel = supabase
            .channel(`chat-${selected.msg.id}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages',
                filter: `conversation_id=eq.${selected.msg.id}`,
            }, (payload) => {
                const newMsg = payload.new as ChatMessage
                ajouterReponse(newMsg)
                if (newMsg.role === 'agent') markSeen()
            })
            .subscribe()

        return () => { supabase.removeChannel(channel) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected?.msg.id])

    // Auto-resize du textarea de réponse
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto'
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 96)}px`
        }
    }, [replyText])

    const openThread = (thread: Thread) => {
        setSelected(thread)
        setReplyText('')
        markSeen()
        setThreads(prev => prev.map(t =>
            t.msg.id === thread.msg.id ? { ...t, hasUnread: false } : t
        ))
        setTimeout(() => threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 120)
    }

    const handleReply = async (e?: React.FormEvent) => {
        e?.preventDefault()
        if (!replyText.trim() || !selected || sendingReply) return
        setSendingReply(true)
        const content = replyText.trim()
        setReplyText('')

        const { data, error: insertErr } = await supabase
            .from('chat_messages')
            .insert({ conversation_id: selected.msg.id, role: 'client', content })
            .select()
            .single()

        if (!insertErr && data) ajouterReponse(data as ChatMessage)
        setSendingReply(false)
    }

    const handleReplyKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleReply()
        }
    }

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!form.sujet.trim() || !form.message.trim()) return
        setSending(true)
        setError('')

        try {
            const { error: insertErr } = await supabase
                .from('messages')
                .insert({
                    client_id: clientInfo.id || null,
                    nom: clientInfo.nom || clientInfo.email.split('@')[0],
                    prenom: clientInfo.prenom || '',
                    email: clientInfo.email,
                    telephone: clientInfo.phone,
                    sujet: form.sujet,
                    message: form.message,
                    type: 'support',
                    lu: false,
                })

            if (insertErr) throw new Error(insertErr.message)

            await loadThreads(clientInfo.id, clientInfo.email)
            setForm({ sujet: '', message: '' })
            setSent(true)
            setTimeout(() => setSent(false), 3000)
            setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur lors de l\'envoi.')
        }
        setSending(false)
    }

    // Un fil ouvert depuis l'app garde son premier message deux fois (fiche et fil) : affiché une seule.
    const premier = selected?.replies[0]
    const premierEnDouble = premier?.role === 'client' && premier.content.trim() === selected?.msg.message?.trim()

    const totalUnread = threads.filter(t => t.hasUnread).length
    const fmtTime = (d: string) => {
        if (!d) return '-'
        const dateObj = new Date(d)
        return isNaN(dateObj.getTime()) ? '-' : dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    }
    const fmtDate = (d: string) => {
        if (!d) return '-'
        const dateObj = new Date(d)
        return isNaN(dateObj.getTime()) ? '-' : dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading flex items-center gap-3">
                    Messages
                    {totalUnread > 0 && (
                        <span className="text-sm font-medium bg-panel-action text-panel-on-action px-2 py-0.5 rounded-full">
                            {totalUnread} nouvelle{totalUnread > 1 ? 's' : ''} réponse{totalUnread > 1 ? 's' : ''}
                        </span>
                    )}
                </h1>
                <p className="text-panel-muted text-sm mt-1">Échangez avec votre agent en temps réel.</p>
            </div>

            {/* Appel vocal direct : la voix passe en pair-à-pair, sans serveur intermédiaire. */}
            <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                <h2 className="font-medium text-panel-heading text-sm mb-1">Parler à un conseiller</h2>
                <p className="text-panel-muted text-xs mb-4">
                    Un agent disponible décroche directement depuis son poste.
                </p>
                <ClientCallButton sujet="Appel depuis l'espace client" />
            </div>

            <div className="grid lg:grid-cols-5 gap-5">
                {/* Formulaire nouveau message */}
                <div className="lg:col-span-2 bg-panel-surface border border-panel-border rounded-xl p-5">
                    <h2 className="font-medium text-panel-heading text-sm mb-4 flex items-center gap-2">
                        <Send size={15} className="text-panel-accent" /> Nouveau sujet
                    </h2>

                    <AnimatePresence>
                        {error && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                                <div className="flex items-start gap-2 p-3 rounded-xl bg-panel-surface border border-panel-border">
                                    <AlertCircle size={14} className="text-panel-retard flex-shrink-0 mt-0.5" />
                                    <p className="text-panel-retard text-[12px]">{error}</p>
                                </div>
                            </motion.div>
                        )}
                        {sent && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
                                <div className="flex items-center gap-2 p-3 rounded-xl bg-panel-accent-soft border border-panel-border-strong">
                                    <CheckCircle2 size={14} className="text-panel-accent" />
                                    <p className="text-panel-accent text-[12px] font-medium">Message envoyé !</p>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <form onSubmit={handleSend} className="space-y-4">
                        <div>
                            <label className="text-xs font-medium text-panel-muted   block mb-1.5">Sujet</label>
                            <input aria-label="Sujet" type="text" required value={form.sujet} onChange={e => setForm(f => ({ ...f, sujet: e.target.value }))}
                                placeholder="Ex: Question sur mon dossier"
                                className="w-full bg-panel-surface border border-panel-border focus:border-panel-accent rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm transition-colors" />
                        </div>
                        <div>
                            <label className="text-xs font-medium text-panel-muted   block mb-1.5">Message</label>
                            <textarea aria-label="Message" required rows={5} value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                                placeholder="Décrivez votre demande ou question..."
                                className="w-full bg-panel-surface border border-panel-border focus:border-panel-accent rounded-xl py-2.5 px-3 text-panel-heading placeholder:text-panel-faint focus:outline-none text-sm resize-none transition-colors" />
                        </div>
                        <motion.button type="submit" disabled={sending} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                            className="bg-panel-action w-full    text-panel-on-action font-medium h-11 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 transition-colors">
                            {sending ? <Loader2 className="animate-spin" size={16} /> : <><Send size={14} /> Envoyer</>}
                        </motion.button>
                    </form>
                </div>

                {/* Conversations + thread chat */}
                <div className={`lg:col-span-3 bg-panel-surface border border-panel-border rounded-2xl overflow-hidden flex flex-col ${selected ? 'h-[600px]' : 'min-h-[480px]'}`}>
                    {loading ? (
                        <div className="flex items-center justify-center flex-1 p-10">
                            <div className="w-6 h-6 border-2 border-[var(--panel-accent)]/30 border-t-blue-500 rounded-full animate-spin" />
                        </div>
                    ) : threads.length === 0 ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                            <MessageSquare size={28} className="text-panel-muted mb-2" />
                            <p className="text-panel-muted text-sm">Aucun message pour le moment.</p>
                            <p className="text-panel-faint text-xs mt-1">Envoyez votre premier message à votre agent.</p>
                        </div>
                    ) : selected ? (

                        /* ═══ Vue chat instantané ═══ */
                        <div className="flex flex-col h-full">

                            {/* Header fil */}
                            <div className="px-4 py-3 border-b border-panel-border flex items-center gap-3 flex-shrink-0">
                                <button type="button" aria-label="Retour" onClick={() => setSelected(null)}
                                    className="text-panel-muted hover:text-panel-heading transition-colors flex-shrink-0 p-1 rounded-lg hover:bg-panel-hover">
                                    <ChevronRight size={16} className="rotate-180" />
                                </button>
                                <div className="w-8 h-8 rounded-full    border border-panel-border-strong flex items-center justify-center flex-shrink-0">
                                    <User size={14} className="text-panel-heading" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="font-medium text-panel-heading text-sm truncate">{selected.msg.sujet}</p>
                                    <p className="mt-0.5 text-xs text-panel-muted">Votre agent</p>
                                </div>
                            </div>

                            {/* Zone messages : scrollable */}
                            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">

                                {/* Message initial du client */}
                                {!premierEnDouble && <div className="flex justify-end">
                                    <div className="max-w-[78%]">
                                        <div className="bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/20 rounded-xl rounded-tr-sm px-4 py-2.5">
                                            <p className="text-sm text-panel-text leading-relaxed whitespace-pre-line">{selected.msg.message}</p>
                                        </div>
                                        <p className="text-xs text-panel-faint mt-1 text-right pr-1">{fmtTime(selected.msg.created_at)}</p>
                                    </div>
                                </div>}

                                {/* Réponses (agent + client) */}
                                {selected.replies.map((reply) => (
                                    <motion.div
                                        key={reply.id}
                                        initial={{ opacity: 0, y: 8, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                                        className={`flex items-end gap-2 ${reply.role === 'agent' ? 'justify-start' : 'justify-end'}`}
                                    >
                                        {reply.role === 'agent' && (
                                            <div className="w-6 h-6 rounded-full    border border-panel-border-strong flex items-center justify-center flex-shrink-0 mb-4">
                                                <User size={11} className="text-panel-heading" />
                                            </div>
                                        )}
                                        <div className={`max-w-[78%] ${reply.role === 'agent' ? '' : ''}`}>
                                            <div className={`rounded-2xl px-4 py-2.5 ${reply.role === 'agent'
                                                ? 'bg-panel-surface border border-panel-border-strong rounded-bl-sm'
                                                : 'bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/20 rounded-br-sm'}`}>
                                                {estVocal(reply) ? <div className="text-panel-text"><LecteurVocal message={reply} /></div>
                                                    : <p className="text-sm text-panel-text leading-relaxed whitespace-pre-line">{reply.content}</p>}
                                            </div>
                                            <p className={`text-xs text-panel-faint mt-1 px-1 ${reply.role === 'agent' ? 'text-left' : 'text-right'}`}>
                                                {fmtTime(reply.created_at)}
                                            </p>
                                        </div>
                                    </motion.div>
                                ))}

                                {/* Aucune réponse encore */}
                                {selected.replies.filter(r => r.role === 'agent').length === 0 && (
                                    <div className="flex items-center justify-center gap-2 py-4">
                                        <Clock size={12} className="text-panel-faint" />
                                        <p className="text-xs text-panel-faint">En attente de réponse · Délai habituel : 24h</p>
                                    </div>
                                )}

                                <div ref={threadBottomRef} />
                            </div>

                            {/* Zone de réponse instantanée */}
                            <div className="border-t border-panel-border p-3 flex-shrink-0 bg-panel-surface">
                                <form onSubmit={handleReply} className="flex flex-wrap items-end gap-2">
                                  <Enregistreur key={selected.msg.id} conversation={selected.msg.id} role="client" onEnvoye={ajouterReponse}>
                                  {(micro) => <>
                                    <textarea aria-label="Répondre à votre agent…"
                                        ref={textareaRef}
                                        value={replyText}
                                        onChange={e => setReplyText(e.target.value)}
                                        onKeyDown={handleReplyKeyDown}
                                        placeholder="Votre réponse…"
                                        rows={1}
                                        className="flex-1 bg-panel-surface border border-panel-border focus:border-[var(--panel-accent)]/40 rounded-xl py-2.5 px-3.5 text-sm text-panel-heading placeholder:text-panel-faint focus:outline-none resize-none transition-colors leading-relaxed"
                                    />
                                    {!replyText.trim() && !sendingReply && micro}
                                    <motion.button
                                        type="submit"
                                        disabled={!replyText.trim() || sendingReply}
                                        whileTap={{ scale: 0.94 }}
                                        className="flex-shrink-0 w-10 h-10 rounded-xl bg-panel-action flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed transition-colors "
                                    >
                                        {sendingReply
                                            ? <Loader2 size={15} className="animate-spin text-panel-heading" />
                                            : <Send size={15} className="text-panel-heading" />
                                        }
                                    </motion.button>
                                  </>}
                                  </Enregistreur>
                                </form>
                                <p className="text-xs text-panel-muted mt-1.5 text-center select-none">
                                    ↵ Entrée pour envoyer &nbsp;·&nbsp; Shift+↵ pour saut de ligne
                                </p>
                            </div>
                        </div>

                    ) : (
                        /* ═══ Liste des conversations ═══ */
                        <div className="flex flex-col flex-1">
                            <div className="p-4 border-b border-panel-border">
                                <p className="font-medium text-panel-heading text-sm flex items-center gap-2">
                                    <Clock size={14} className="text-[var(--panel-accent)]" /> Conversations ({threads.length})
                                </p>
                            </div>
                            <div className="flex-1 overflow-y-auto divide-y divide-panel-border">
                                {threads.map(thread => (
                                    <button type="button" key={thread.msg.id} onClick={() => openThread(thread)}
                                        className="w-full text-left p-4 hover:bg-panel-hover transition-colors flex items-start gap-3">
                                        <div className={`w-2 h-2 rounded-full flex-shrink-0 mt-2 ${thread.hasUnread ? 'bg-panel-action ' : 'bg-transparent'}`} />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between gap-2">
                                                <p className={`text-sm truncate ${thread.hasUnread ? 'font-medium text-panel-heading' : 'font-semibold text-panel-text'}`}>
                                                    {thread.msg.sujet}
                                                </p>
                                                <span className="text-xs text-panel-faint flex-shrink-0">
                                                    {fmtDate(thread.msg.created_at)}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 mt-0.5">
                                                {thread.replies.filter(r => r.role === 'agent').length > 0 ? (
                                                    <>
                                                        <CheckCircle2 size={11} className={thread.hasUnread ? 'text-panel-accent' : 'text-panel-faint'} />
                                                        <p className={`text-xs truncate ${thread.hasUnread ? 'text-panel-accent font-medium' : 'text-panel-muted'}`}>
                                                            {thread.hasUnread
                                                                ? 'Nouvelle réponse de votre agent'
                                                                : `${thread.replies.filter(r => r.role === 'agent').length} ${pluriel(thread.replies.filter(r => r.role === 'agent').length, 'réponse', 'réponses')}`}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Clock size={11} className="text-panel-faint" />
                                                        <p className="text-xs text-panel-faint">En attente de réponse</p>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <ChevronRight size={13} className="text-panel-faint flex-shrink-0 mt-1" />
                                    </button>
                                ))}
                                <div ref={bottomRef} />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
