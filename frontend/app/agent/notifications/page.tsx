'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { Bell, MagnifyingGlass as Search, Clock, ShieldCheck, Envelope as Mail, MapTrifold as Map, Archive, CircleNotch as Loader2, ShoppingCart, Warning as AlertTriangle, CheckCircle as CheckCircle2 } from '@phosphor-icons/react';
import { T } from '@/lib/translation'
import { titreDemande, resumeDemande } from '@/lib/resume-demande'
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

// Notification unifiée (messages de nationalité + alertes de commandes)
interface UnifiedNotification {
    id: string
    // Champs pour les messages (table messages)
    nom?: string
    prenom?: string
    email?: string
    sujet?: string
    message?: string
    type: string
    lu: boolean
    created_at: string
    // Champs pour les alertes commandes (table notifications)
    title?: string
    order_id?: string
    source: 'messages' | 'notifications'
}

export default function AgentNotificationsPage() {
    const [notifications, setNotifications] = useState<UnifiedNotification[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<'all' | 'unread' | 'abandoned'>('all')
    const [erreur, setErreur] = useState<string | null>(null)

    const fetchNotifications = async () => {
        // 1. Messages de nationalité (existant)
        const { data: { user } } = await supabase.auth.getUser()
        const { data: messages, error: errMessages } = await supabase
            .from('messages')
            .select('*')
            .eq('type', 'nationality')
            .order('created_at', { ascending: false })

        const msgNotifs: UnifiedNotification[] = (messages || []).map(m => ({
            id: m.id,
            nom: m.nom,
            prenom: m.prenom,
            email: m.email,
            sujet: m.sujet,
            message: m.message,
            type: m.type || 'nationality',
            lu: m.lu || false,
            created_at: m.created_at,
            source: 'messages' as const,
        }))

        // 2. Alertes commandes (paniers abandonnés + nouvelles commandes)
        // `notifications` mélange les alertes d'agence (user_id vide) et les
        // notifications PERSONNELLES des clients (app mobile, user_id = client).
        // Sans filtre, l'agent voyait — et pouvait marquer « lues » à la place
        // du client — les notifications de l'application d'un client.
        const { data: orderNotifs, error: errNotifs } = await supabase
            .from('notifications')
            .select('*')
            .or(user ? `user_id.is.null,user_id.eq.${user.id}` : 'user_id.is.null')
            .order('created_at', { ascending: false })
            .limit(50)
        const echec = errMessages || errNotifs
        setErreur(echec ? `Chargement incomplet : ${echec.message}` : null)

        const cmdNotifs: UnifiedNotification[] = (orderNotifs || []).map(n => ({
            id: n.id,
            title: n.title,
            message: n.message || n.body || '',
            type: n.type || 'order_update',
            lu: n.is_read || false,
            created_at: n.created_at,
            order_id: n.order_id,
            source: 'notifications' as const,
        }))

        // Fusionner et trier par date
        const all = [...msgNotifs, ...cmdNotifs].sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
        setNotifications(all)
        setLoading(false)
    }

    useEffect(() => {
        fetchNotifications()

        // Realtime sur les deux tables
        const ch1 = supabase
            .channel('agent_notifs_messages')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: "type=eq.nationality" }, () => {
                fetchNotifications()
            })
            .subscribe()

        const ch2 = supabase
            .channel('agent_notifs_orders')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
                fetchNotifications()
            })
            .subscribe()

        return () => {
            supabase.removeChannel(ch1)
            supabase.removeChannel(ch2)
        }
    }, [])

    const toggleReadStatus = async (notif: UnifiedNotification) => {
        const newStatus = !notif.lu
        const { error } = notif.source === 'messages'
            ? await supabase.from('messages').update({ lu: newStatus }).eq('id', notif.id)
            : await supabase.from('notifications').update({ is_read: newStatus }).eq('id', notif.id)
        if (error) { annoncer(`Mise à jour impossible : ${error.message}`); return }
        setNotifications(notifications.map(n => n.id === notif.id ? { ...n, lu: newStatus } : n))
    }

    const getIcon = (type: string) => {
        switch (type) {
            case 'cart_abandoned': return <ShoppingCart size={20} className="text-panel-muted" />
            case 'payment_success': return <CheckCircle2 size={20} className="text-panel-accent" />
            case 'nationality': return <Map size={20} />
            default: return <Bell size={20} />
        }
    }

    const getBadge = (type: string) => {
        switch (type) {
            case 'cart_abandoned': return { label: 'Panier Abandonné', classes: 'bg-panel-badge text-panel-muted border-panel-border' }
            case 'payment_success': return { label: 'Nouvelle Commande', classes: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' }
            case 'nationality': return { label: 'Demande Nationalité', classes: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' }
            default: return { label: 'Mise à jour', classes: 'bg-panel-badge text-panel-muted border-panel-border' }
        }
    }

    const filteredNotifications = notifications.filter(n => {
        const text = `${n.nom || ''} ${n.prenom || ''} ${n.email || ''} ${n.title || ''} ${n.message || ''} ${n.sujet || ''}`.toLowerCase()
        const matchesSearch = text.includes(search.toLowerCase())
        if (filter === 'abandoned') return matchesSearch && n.type === 'cart_abandoned'
        if (filter === 'unread') return matchesSearch && !n.lu
        return matchesSearch
    })

    const abandonedCount = notifications.filter(n => n.type === 'cart_abandoned' && !n.lu).length

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
                <div className="space-y-1">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><T>Notifications</T></h1>
                    {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                    {abandonedCount > 0 && (
                        <div className="flex items-center gap-2 mt-1">
                            <AlertTriangle size={14} className="text-panel-muted" />
                            <span className="text-xs text-panel-muted font-medium">{abandonedCount} {pluriel(abandonedCount, 'panier abandonné', 'paniers abandonnés')} à relancer</span>
                        </div>
                    )}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                    <div className="relative w-full sm:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-nexus-text-muted" size={14} />
                        <input aria-label="Rechercher une notification..."
                            type="text"
                            placeholder="Rechercher une notification..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full bg-nexus-deep border border-nexus-border-subtle rounded-xl py-2 pl-9 pr-4 text-xs text-panel-heading focus:outline-none focus:border-panel-accent transition-colors"
                        />
                    </div>
                    <div className="flex bg-panel-surface p-1 rounded-xl border border-nexus-border-subtle w-full sm:w-auto">
                        {(['all', 'unread', 'abandoned'] as const).map(f => (
                            <button
                                key={f}
                                onClick={() => setFilter(f)}
                                className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-medium   transition-colors ${
                                    filter === f 
                                        ? f === 'abandoned' ? 'bg-panel-action text-panel-on-action shadow-lg' : 'bg-panel-action text-panel-on-action ' 
                                        : 'text-nexus-text-muted hover:text-panel-heading'
                                }`}
                            >
                                {f === 'all' ? <T>Toutes</T> : f === 'unread' ? <T>Non lues</T> : <T>Abandons</T>}
                                {f === 'abandoned' && abandonedCount > 0 && (
                                    <span className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full bg-panel-active text-xs">{abandonedCount}</span>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Notifications List */}
            <div className="bg-nexus-deep border border-nexus-border-subtle rounded-3xl overflow-hidden  flex flex-col min-h-[500px]">
                <div className="flex-1 overflow-y-auto nexus-scrollbar">
                    {loading ? (
                        <div className="h-full flex flex-col items-center justify-center p-20">
                            <Loader2 className="animate-spin text-panel-accent mb-4" size={32} />
                            <p className="text-xs text-nexus-text-muted   font-medium"><T>Chargement des notifications</T>...</p>
                        </div>
                    ) : filteredNotifications.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center p-8 md:p-20">
                            <div className="w-16 h-16 rounded-full bg-panel-badge border border-panel-border flex items-center justify-center mb-4">
                                <Archive size={24} className="text-nexus-text-muted" />
                            </div>
                            <h3 className="text-panel-heading font-medium text-sm mb-1  "><T>Aucune alerte</T></h3>
                            <p className="text-xs text-nexus-text-muted"><T>Votre centre de notifications est vide</T></p>
                        </div>
                    ) : (
                        <div className="divide-y divide-nexus-border-subtle">
                            <AnimatePresence>
                                {filteredNotifications.map((notif) => {
                                    const badge = getBadge(notif.type)
                                    return (
                                        <motion.div
                                            key={`${notif.source}-${notif.id}`}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, x: -20 }}
                                            className={`group relative p-6 flex flex-col sm:flex-row gap-5 hover:bg-panel-hover transition-colors cursor-pointer ${
                                                !notif.lu 
                                                    ? notif.type === 'cart_abandoned' ? 'bg-panel-badge' : 'bg-panel-accent-soft' 
                                                    : ''
                                            }`}
                                            onClick={() => toggleReadStatus(notif)}
                                        >
                                            {!notif.lu && (
                                                <div className={`absolute left-0 top-0 bottom-0 w-1 ${
                                                    notif.type === 'cart_abandoned' ? 'bg-panel-action' : 'bg-panel-action'
                                                }`} />
                                            )}
                                            
                                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                                                !notif.lu 
                                                    ? notif.type === 'cart_abandoned' 
                                                        ? 'bg-panel-badge border border-panel-border' 
                                                        : 'bg-panel-accent-soft text-panel-accent border border-panel-border-strong' 
                                                    : 'bg-panel-badge text-nexus-text-muted border border-panel-border'
                                            }`}>
                                                {getIcon(notif.type)}
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium   border ${badge.classes}`}>
                                                        {badge.label}
                                                    </span>
                                                    <span className="text-xs flex items-center gap-1 text-nexus-text-muted">
                                                        <Clock size={10} />
                                                        {new Date(notif.created_at).toLocaleString('fr-FR')}
                                                    </span>
                                                    {!notif.lu && notif.type === 'cart_abandoned' && (
                                                        <span className="px-2 py-0.5 rounded-full bg-panel-action text-panel-on-action text-xs font-medium   ">
                                                            À relancer
                                                        </span>
                                                    )}
                                                </div>
                                                <h3 className={`text-sm font-medium truncate mb-1 ${!notif.lu ? 'text-panel-heading' : 'text-panel-muted'}`}>
                                                    {notif.source === 'messages' ? titreDemande(notif) : notif.title}
                                                </h3>
                                                <p className="text-xs text-nexus-text-muted line-clamp-2">
                                                    {notif.source === 'messages' ? resumeDemande(notif) : notif.message}
                                                </p>
                                                {notif.email && (
                                                    <div className="flex items-center gap-1 mt-2 text-xs text-panel-muted font-mono">
                                                        <Mail size={10} />
                                                        {notif.email}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-end sm:flex-col sm:justify-start gap-2">
                                                <button 
                                                    onClick={(e) => { e.stopPropagation(); toggleReadStatus(notif); }}
                                                    aria-label={notif.lu ? 'Marquer comme non lue' : 'Marquer comme lue'} title={notif.lu ? 'Marquer comme non lue' : 'Marquer comme lue'}
                                                    className="grid h-11 w-11 place-items-center rounded-xl bg-panel-badge hover:bg-panel-hover text-nexus-text-muted transition-colors md:h-9 md:w-9 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                                                >
                                                    <ShieldCheck size={16} className={notif.lu ? "text-panel-accent" : ""} />
                                                </button>
                                            </div>
                                        </motion.div>
                                    )
                                })}
                            </AnimatePresence>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
