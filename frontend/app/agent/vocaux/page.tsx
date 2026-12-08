'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { Headphones, MagnifyingGlass as Search, Clock, CheckCircle as CheckCircle2, SpeakerHigh as Volume2, Envelope as Mail, User, WarningCircle as AlertCircle } from '@phosphor-icons/react';
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

interface VoiceMessage {
    id: string
    client_nom: string
    client_prenom: string
    client_email: string
    transcript: string
    duration_seconds: number
    source: string
    is_read: boolean
    created_at: string
}

export default function AgentVocauxPage() {
    const [vocaux, setVocaux] = useState<VoiceMessage[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<'all' | 'unread'>('all')
    const [erreur, setErreur] = useState<string | null>(null)
    const [marquage, setMarquage] = useState<string | null>(null)

    const fetchVocaux = async () => {
        const { data, error } = await supabase
            .from('voice_messages')
            .select('*')
            .order('created_at', { ascending: false })

        setErreur(error ? `Chargement impossible : ${error.message}` : null)
        setVocaux((data || []) as VoiceMessage[])
        setLoading(false)
    }

    useEffect(() => {
        fetchVocaux()

        // Abonnement Supabase Realtime (WebSocket)
        const channel = supabase
            .channel('realtime_voice')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'voice_messages' },
                (payload) => {
                    const newAudio = payload.new as VoiceMessage
                    setVocaux(prev => [newAudio, ...prev])
                }
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'voice_messages' },
                (payload) => {
                    const updatedAudio = payload.new as VoiceMessage
                    setVocaux(prev => prev.map(v => v.id === updatedAudio.id ? updatedAudio : v))
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [])

    // voice_messages ne stocke PAS l'audio (aucune colonne de fichier) : seule la
    // transcription existe. L'ancien bouton « lecture » simulait une écoute
    // (animation minutée sur la durée) sans rien jouer. Il est remplacé par une
    // action réelle : marquer la note comme traitée.
    const markAsRead = async (id: string) => {
        setMarquage(id)
        const { error } = await supabase.from('voice_messages').update({ is_read: true }).eq('id', id)
        setMarquage(null)
        if (error) { annoncer(`Mise à jour impossible : ${error.message}`); return }
        // Mise à jour locale : ne dépend plus uniquement du temps réel
        setVocaux(prev => prev.map(v => v.id === id ? { ...v, is_read: true } : v))
    }

    const filtered = vocaux.filter(v => {
        const matchSearch = v.client_nom?.toLowerCase().includes(search.toLowerCase()) ||
            v.transcript?.toLowerCase().includes(search.toLowerCase())

        if (filter === 'unread') return matchSearch && !v.is_read
        return matchSearch
    })

    const formatDuration = (seconds: number) => {
        const m = Math.floor(seconds / 60)
        const s = seconds % 60
        return `${m}:${s.toString().padStart(2, '0')}`
    }

    if (loading) {
        return <div className="flex items-center justify-center h-96"><div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" /></div>
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <Headphones size={16} className="text-panel-muted" />
                        <span className="text-xs font-medium text-panel-muted   flex items-center gap-2">
                            Voice-to-Support
                            <span className="relative flex h-2 w-2">
                                <span className=" absolute inline-flex h-full w-full rounded-full bg-panel-action opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-panel-attente"></span>
                            </span>
                        </span>
                    </div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Notes vocales</h1>
                    <p className="text-panel-muted text-sm mt-1">{vocaux.length} {pluriel(vocaux.length, 'note reçue', 'notes reçues')} • {vocaux.filter(v => !v.is_read).length} {pluriel(vocaux.filter(v => !v.is_read).length, 'non traitée', 'non traitées')}</p>
                    {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                        <input aria-label="Rechercher une transcription..." type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une transcription..." className="bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-border text-sm w-full sm:w-56" />
                    </div>
                    <div className="flex gap-1 bg-panel-badge rounded-xl p-1">
                        {[{ key: 'all', label: 'Toutes' }, { key: 'unread', label: 'Non traitées' }].map((f) => (
                            <button key={f.key} onClick={() => setFilter(f.key as typeof filter)} className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${filter === f.key ? 'bg-panel-badge text-panel-muted' : 'text-panel-muted hover:text-panel-heading'}`}>{f.label}</button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <AnimatePresence>
                    {filtered.length === 0 ? (
                        <div className="col-span-full bg-panel-surface border border-panel-border rounded-xl p-12 text-center text-panel-muted text-sm">
                            <Headphones className="mx-auto mb-3 text-panel-muted" size={40} />
                            Aucune note vocale dans cette catégorie
                        </div>
                    ) : (
                        filtered.map((v, i) => (
                            <motion.div
                                layout
                                initial={{ opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                transition={{ delay: i * 0.04 }}
                                key={v.id}
                                className={`bg-panel-surface border rounded-xl p-5 relative overflow-hidden transition-colors group hover:border-panel-border shadow-lg ${!v.is_read ? 'border-panel-border' : 'border-panel-border'}`}
                            >
                                {/* Indicateur nouveau */}
                                {!v.is_read && (
                                    <div className="absolute top-0 right-0">
                                        <div className="w-16 h-16 bg-panel-badge blur-xl absolute -top-8 -right-8  rounded-full" />
                                        <div className="bg-panel-action text-panel-on-action text-xs font-medium   px-3 py-1 rounded-bl-xl shadow-lg relative">
                                            Nouveau
                                        </div>
                                    </div>
                                )}

                                <div className="flex items-start gap-4">
                                    {/* Pastille : pas d'audio stocké, seulement la transcription */}
                                    <div className={`w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0 ${!v.is_read ? 'bg-panel-badge text-panel-muted' : 'bg-panel-badge text-panel-muted'}`}>
                                        <Volume2 size={22} className="ml-1" />
                                    </div>

                                    <div className="flex-1 mt-1">
                                        <h3 className="text-sm font-medium text-panel-heading flex items-center gap-2">
                                            {v.client_nom || 'Client anonyme'} {v.client_prenom}
                                            <span className="text-xs text-panel-faint font-normal">
                                                • {formatDuration(v.duration_seconds)}
                                            </span>
                                        </h3>

                                        <div className="flex flex-wrap gap-3 text-xs text-panel-muted mt-2">
                                            <span className="flex items-center gap-1 font-medium bg-panel-badge px-2 py-1 rounded-md">
                                                <Clock size={10} /> {v.created_at && !isNaN(new Date(v.created_at).getTime()) ? `${new Date(v.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (${new Date(v.created_at).toLocaleDateString('fr-FR')})` : '-'}
                                            </span>
                                            {v.client_email && (
                                                <span className="flex items-center gap-1 font-medium bg-panel-badge px-2 py-1 rounded-md">
                                                    <Mail size={10} /> {v.client_email}
                                                </span>
                                            )}
                                        </div>

                                        {/* Transcription Box */}
                                        <div className="mt-4 bg-panel-surface border border-panel-border p-4 rounded-xl relative">
                                            <div className="absolute -top-2.5 left-4 bg-panel-surface px-2 text-xs font-medium text-panel-muted   flex items-center gap-1">
                                                <User size={10} /> Transcription IA
                                            </div>
                                            <p className="text-[13px] leading-relaxed text-panel-text">
                                                « {v.transcript} »
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-4 pt-4 border-t border-panel-border flex items-center justify-between">
                                    <div className="flex items-center gap-1.5 text-xs font-medium text-panel-faint uppercase">
                                        <AlertCircle size={12} /> Source : {v.source === 'support_form' ? 'Assistance Support' : 'Consultant IA'}
                                    </div>
                                    {v.is_read ? (
                                        <div className="flex items-center gap-1 text-xs font-medium text-panel-accent">
                                            <CheckCircle2 size={12} /> Traité
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => markAsRead(v.id)}
                                            disabled={marquage === v.id}
                                            className="flex items-center gap-1 text-xs font-medium text-panel-muted bg-panel-badge border border-panel-border px-2.5 py-1 rounded-lg hover:bg-panel-hover disabled:opacity-50"
                                        >
                                            <CheckCircle2 size={12} /> {marquage === v.id ? 'Enregistrement…' : 'Marquer comme traité'}
                                        </button>
                                    )}
                                </div>
                            </motion.div>
                        ))
                    )}
                </AnimatePresence>
            </div>
        </div>
    )
}
