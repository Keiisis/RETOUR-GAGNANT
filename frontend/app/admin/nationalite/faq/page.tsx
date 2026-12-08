'use client'

import { useTranslation, T } from '@/lib/translation';
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { Plus, Trash as Trash2, FloppyDisk as Save, CaretUp as ChevronUp, CaretDown as ChevronDown, PencilLine as Edit3 } from '@phosphor-icons/react';
import { annoncer, confirmer } from '@/components/panel/Retours'

interface FAQ { id: string; question_fr: string; answer_fr: string; sort_order: number; is_active: boolean }

export default function AdminFaqPage() {
    const { t } = useTranslation();
    const [faqs, setFaqs] = useState<FAQ[]>([])
    const [editing, setEditing] = useState<string | null>(null)
    const [adding, setAdding] = useState(false)
    const [newQ, setNewQ] = useState('')
    const [newA, setNewA] = useState('')
    const [editQ, setEditQ] = useState('')
    const [editA, setEditA] = useState('')
    const [saving, setSaving] = useState(false)

    const load = async () => {
        const { data, error } = await supabase.from('nationality_faq').select('*').order('sort_order')
        if (error) annoncer(`FAQ non chargée : ${error.message}`)
        setFaqs((data || []) as FAQ[])
    }

    useEffect(() => { load() }, [])

    const add = async () => {
        if (!newQ.trim() || !newA.trim()) return
        setSaving(true)
        const { error } = await supabase.from('nationality_faq').insert({ question_fr: newQ, answer_fr: newA, sort_order: faqs.length + 1, is_active: true })
        setSaving(false)
        // Saisie conservée si l'écriture a échoué.
        if (error) { annoncer(`Ajout impossible : ${error.message}`); return }
        setNewQ(''); setNewA(''); setAdding(false); load()
    }

    const update = async (id: string) => {
        if (!editQ.trim() || !editA.trim()) return
        setSaving(true)
        const { error } = await supabase.from('nationality_faq').update({ question_fr: editQ, answer_fr: editA }).eq('id', id)
        setSaving(false)
        if (error) { annoncer(`Modification impossible : ${error.message}`); return }
        setEditing(null); load()
    }

    const remove = async (id: string) => {
        if (!await confirmer('Supprimer cette question ?')) return
        // .select('id') : sous RLS un refus touche 0 ligne sans lever d'erreur.
        const { data, error } = await supabase.from('nationality_faq').delete().eq('id', id).select('id')
        if (error || !data?.length) annoncer(`Suppression impossible : ${error?.message || 'aucune ligne supprimée (droits insuffisants ?)'}`)
        load()
    }

    const toggle = async (id: string, active: boolean) => {
        const { data, error } = await supabase.from('nationality_faq').update({ is_active: !active }).eq('id', id).select('id')
        if (error || !data?.length) annoncer(`Visibilité non modifiée : ${error?.message || 'aucune ligne mise à jour (droits insuffisants ?)'}`)
        load()
    }

    /* Échange puis renumérotation 1..n. Avant : échange des deux sort_order ;
       à valeurs égales (doublons) rien ne bougeait, et les erreurs étaient ignorées. */
    const deplacer = async (idx: number, cible: number) => {
        if (cible < 0 || cible >= faqs.length) return
        const ordre = [...faqs]
        ;[ordre[idx], ordre[cible]] = [ordre[cible], ordre[idx]]
        const res = await Promise.all(ordre
            .map((f, i) => ({ f, rang: i + 1 }))
            .filter(({ f, rang }) => f.sort_order !== rang)
            .map(({ f, rang }) => supabase.from('nationality_faq').update({ sort_order: rang }).eq('id', f.id)))
        const ko = res.find(r => r.error)
        if (ko?.error) annoncer(`Ordre non enregistré : ${ko.error.message}`)
        load()
    }
    const moveUp = (idx: number) => deplacer(idx, idx - 1)
    const moveDown = (idx: number) => deplacer(idx, idx + 1)

    return (
        <div className="min-h-screen bg-panel-surface py-8 px-4">
            <div className="max-w-4xl mx-auto">
                <div className="mb-6">
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading flex items-center gap-2"> <T>Gestion FAQ</T></h1>
                    <p className="text-xs text-panel-muted mt-1">{faqs.length} questions : Ajoutez, modifiez, réordonnez ou supprimez</p>
                </div>

                <div className="space-y-2">
                    {faqs.map((faq, idx) => (
                        <div key={faq.id} className={`bg-panel-badge border rounded-xl overflow-hidden transition-colors ${faq.is_active ? 'border-panel-border' : 'border-panel-border opacity-60'}`}>
                            {editing === faq.id ? (
                                <div className="p-5 space-y-3">
                                    <input value={editQ} onChange={e => setEditQ(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none" placeholder={t("Question")} />
                                    <textarea value={editA} onChange={e => setEditA(e.target.value)} rows={6} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none resize-none" placeholder={t("Réponse")} />
                                    <div className="flex gap-2">
                                        <button onClick={() => update(faq.id)} disabled={saving} className="bg-panel-action text-panel-on-action font-medium text-xs px-4 py-2 rounded-lg flex items-center gap-1"><Save size={12} /> <T>Sauvegarder</T></button>
                                        <button onClick={() => setEditing(null)} className="bg-panel-badge text-panel-muted text-xs px-4 py-2 rounded-lg"><T>Annuler</T></button>
                                    </div>
                                </div>
                            ) : (
                                <div className="p-5 flex items-start gap-3">
                                    <div className="flex flex-col gap-0.5 shrink-0">
                                        <button aria-label="Monter" onClick={() => moveUp(idx)} className="p-1 rounded hover:bg-panel-hover text-panel-faint hover:text-panel-heading"><ChevronUp size={14} /></button>
                                        <span className="text-xs font-medium text-panel-faint text-center">{idx + 1}</span>
                                        <button aria-label="Descendre" onClick={() => moveDown(idx)} className="p-1 rounded hover:bg-panel-hover text-panel-faint hover:text-panel-heading"><ChevronDown size={14} /></button>
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-panel-heading mb-1 truncate">{faq.question_fr}</p>
                                        <p className="text-xs text-panel-muted line-clamp-2">{faq.answer_fr}</p>
                                    </div>
                                    <div className="flex gap-1.5 shrink-0">
                                        <button aria-label="Modifier la question" onClick={() => { setEditing(faq.id); setEditQ(faq.question_fr); setEditA(faq.answer_fr) }} className="p-1.5 rounded-lg bg-panel-badge text-panel-muted hover:text-panel-heading hover:bg-panel-hover"><Edit3 size={14} /></button>
                                        <button onClick={() => toggle(faq.id, faq.is_active)} aria-label={faq.is_active ? 'Question publiée : la masquer' : 'Question masquée : la publier'} className={`p-1.5 rounded-lg text-xs font-medium ${faq.is_active ? 'bg-panel-accent-soft text-panel-accent' : 'bg-panel-badge text-panel-retard'}`}>{faq.is_active ? 'ON' : 'OFF'}</button>
                                        <button aria-label="Supprimer" onClick={() => remove(faq.id)} className="p-1.5 rounded-lg bg-panel-badge text-panel-retard hover:bg-panel-hover"><Trash2 size={14} /></button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                {adding ? (
                    <div className="mt-4 bg-panel-surface border border-panel-border-strong rounded-xl p-5 space-y-3">
                        <input value={newQ} onChange={e => setNewQ(e.target.value)} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none" placeholder={t("Nouvelle question")} />
                        <textarea value={newA} onChange={e => setNewA(e.target.value)} rows={5} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none resize-none" placeholder={t("Réponse détaillée...")} />
                        <div className="flex gap-2">
                            <button onClick={add} disabled={saving} className="bg-panel-action text-panel-on-action font-medium text-xs px-4 py-2 rounded-lg flex items-center gap-1"><Save size={12} /> <T>Ajouter</T></button>
                            <button onClick={() => setAdding(false)} className="bg-panel-badge text-panel-muted text-xs px-4 py-2 rounded-lg"><T>Annuler</T></button>
                        </div>
                    </div>
                ) : (
                    <button onClick={() => setAdding(true)} className="mt-4 bg-panel-surface hover:bg-panel-hover text-panel-heading font-medium text-xs px-4 py-3 rounded-xl transition-colors flex items-center gap-2 w-full justify-center border border-dashed border-panel-border"><Plus size={14} /> <T>Ajouter une question</T></button>
                )}
            </div>
        </div>
    )
}
