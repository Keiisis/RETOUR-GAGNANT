'use client'

import { useEffect, useState, useCallback } from 'react'
import { motion, Reorder } from 'framer-motion'
import { House as Home, Plus, CircleNotch as Loader2, FloppyDisk as Save, Trash as Trash2, X, DotsSixVertical as GripVertical, Eye, EyeSlash as EyeOff, CloudArrowUp as UploadCloud, Image as ImageIcon, MapPin, Check, Buildings as Building2, Megaphone } from '@phosphor-icons/react';
import { annoncer, confirmer } from '@/components/panel/Retours'

interface Logement {
    id: string
    programme: string
    nom: string
    type: string
    ville: string
    site: string
    surface_m2: number
    chambres: number
    prix_comptant: number
    devise: string
    mensualite: number
    duree_annees: number
    formules: string[]
    description: string
    atouts: string[]
    images: string[]
    plan_url: string | null
    visite_url: string | null
    lat: number | null
    lng: number | null
    disponibilite: string
    ordre: number
    is_active: boolean
}

type Stat = { value: string; suffix: string; label: string }
type Temoignage = { nom: string; ville: string; texte: string }
type Faq = { q: string; r: string }
interface Content { stats: Stat[]; temoignages: Temoignage[]; faq: Faq[]; rarete_active: boolean; rarete_texte: string }
const emptyContent: Content = { stats: [], temoignages: [], faq: [], rarete_active: false, rarete_texte: '' }

const PROGRAMMES = [{ v: '20000', l: 'Programme 20 000 logements' }, { v: 'residences', l: 'Résidences (palétuviers…)' }]
const TYPES = ['F3', 'F4', 'Villa sociale', 'Villa', 'Appartement', 'Studio', 'Duplex']
const DISPOS = [{ v: 'disponible', l: 'Disponible' }, { v: 'bientot', l: 'Bientôt' }, { v: 'epuise', l: 'Épuisé' }]
const FORMULES = [{ v: 'location-accession', l: 'Location-accession' }, { v: 'comptant', l: 'Comptant / crédit' }]

const blank = (): Partial<Logement> => ({
    programme: '20000', nom: '', type: 'F4', ville: '', site: '', surface_m2: 0, chambres: 0,
    prix_comptant: 0, devise: 'XOF', mensualite: 0, duree_annees: 25,
    formules: ['location-accession', 'comptant'], description: '', atouts: [], images: [],
    plan_url: '', visite_url: '', lat: null, lng: null, disponibilite: 'disponible', is_active: true,
})

const fmt = (n: number, d = 'XOF') => `${Math.round(n).toLocaleString('fr-FR')} ${d === 'XOF' ? 'FCFA' : d}`

export default function AdminLogementsPage() {
    const [items, setItems] = useState<Logement[]>([])
    const [loading, setLoading] = useState(true)
    const [editing, setEditing] = useState<Partial<Logement> | null>(null)
    const [saving, setSaving] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [uploading, setUploading] = useState(false)
    const [content, setContent] = useState<Content>(emptyContent)
    const [contentOpen, setContentOpen] = useState(false)
    const [savingContent, setSavingContent] = useState(false)

    /* ── Frais de constitution de dossier ──────────────────────────────
       C'est LA rémunération de RGB sur le logement : nous ne vendons pas le
       bien (les prix ci-dessous sont ceux de SIMAU, affichés à titre
       d'information), nous constituons le dossier du client et le transmettons.
       Stocké dans page_sections (page='logement', section_key='form_settings'),
       même convention que le formulaire de nationalité : aucun prix codé en dur,
       le site ET l'application lisent cette valeur. */
    const [feeAmount, setFeeAmount] = useState<number>(0) // 0 : aucun tarif enregistré, champ vide
    const [feeCurrency, setFeeCurrency] = useState('EUR')
    const [savingFee, setSavingFee] = useState(false)
    const [feeSaved, setFeeSaved] = useState(false)

    useEffect(() => {
        fetch('/api/logements/dossier-fee')
            .then(r => r.json())
            .then(j => {
                if (typeof j?.amount === 'number' && j.amount > 0) setFeeAmount(j.amount)
                if (j?.currency) setFeeCurrency(String(j.currency))
            })
            .catch(() => undefined)
    }, [])

    const saveFee = async () => {
        setSavingFee(true); setFeeSaved(false)
        try {
            const res = await fetch('/api/logements/dossier-fee', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount: feeAmount, currency: feeCurrency }),
            })
            if (!res.ok) throw new Error('Échec')
            setFeeSaved(true)
            setTimeout(() => setFeeSaved(false), 2500)
        } catch {
            annoncer("Impossible d'enregistrer les frais de dossier.")
        } finally {
            setSavingFee(false)
        }
    }
    useEffect(() => { fetch('/api/logements/content').then(r => r.json()).then(j => setContent({ ...emptyContent, ...(j.content || {}) })).catch(() => { }) }, [])
    const setC = (patch: Partial<Content>) => setContent(c => ({ ...c, ...patch }))
    const saveContent = async () => {
        setSavingContent(true)
        try {
            const res = await fetch('/api/logements/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(content) })
            if (!res.ok) throw new Error('Échec de l\'enregistrement.')
            setContentOpen(false)
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setSavingContent(false) }
    }

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/admin/logements')
            const j = await res.json().catch(() => ({}))
            setItems(res.ok ? (j.logements || []) : [])
        } finally { setLoading(false) }
    }, [])
    useEffect(() => { load() }, [load])

    const persistOrder = async (ordered: Logement[]) => {
        setItems(ordered)
        try {
            const res = await fetch('/api/admin/logements', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reorder: ordered.map((x, i) => ({ id: x.id, ordre: i })) }),
            })
            if (!res.ok) {
                const j = await res.json().catch(() => ({}))
                throw new Error(j.error || 'Nouvel ordre non enregistré.')
            }
        } catch (e) {
            // Ordre refusé : on revient à l'ordre réellement enregistré.
            annoncer(e instanceof Error ? e.message : 'Nouvel ordre non enregistré.')
            await load()
        }
    }

    const save = async () => {
        if (!editing) return
        if (!editing.nom?.trim() || !editing.ville?.trim()) { annoncer('Nom et ville requis.'); return }
        setSaving(true)
        try {
            const isNew = !editing.id
            const res = await fetch('/api/admin/logements', {
                method: isNew ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(editing),
            })
            const j = await res.json().catch(() => ({}))
            if (!res.ok || !j.success) throw new Error(j.error || 'Échec.')
            setEditing(null)
            await load()
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setSaving(false) }
    }

    const remove = async (l: Logement) => {
        if (!await confirmer(`Supprimer « ${l.nom} » ?`)) return
        setBusyId(l.id)
        try {
            const res = await fetch(`/api/admin/logements?id=${l.id}`, { method: 'DELETE' })
            if (res.ok) setItems(prev => prev.filter(x => x.id !== l.id))
        } finally { setBusyId(null) }
    }

    const toggleActive = async (l: Logement) => {
        setBusyId(l.id)
        try {
            const res = await fetch('/api/admin/logements', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: l.id, is_active: !l.is_active }),
            })
            if (res.ok) setItems(prev => prev.map(x => x.id === l.id ? { ...x, is_active: !x.is_active } : x))
        } finally { setBusyId(null) }
    }

    const uploadImage = async (file: File) => {
        setUploading(true)
        try {
            const fd = new FormData(); fd.append('file', file)
            const res = await fetch('/api/upload/logement', { method: 'POST', body: fd })
            const j = await res.json().catch(() => ({}))
            if (!res.ok || !j.url) throw new Error(j.error || 'Upload impossible.')
            setEditing(e => e ? { ...e, images: [...(e.images || []), j.url] } : e)
        } catch (e) { annoncer(e instanceof Error ? e.message : 'Erreur.') } finally { setUploading(false) }
    }

    const set = (patch: Partial<Logement>) => setEditing(e => e ? { ...e, ...patch } : e)

    return (
        <div className="max-w-6xl mx-auto">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 mb-8">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-panel-accent-soft flex items-center justify-center text-panel-accent"><Home size={20} /></div>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Catalogue logements</h1>
                        <p className="text-sm text-[var(--panel-text-muted)]">Programme national · Résidences : 100 % éditable</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => setContentOpen(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--panel-surface-alt)] hover:bg-[var(--panel-surface-hover)] text-[var(--panel-text)] font-medium transition-colors"><Megaphone size={16} /> Contenu marketing</button>
                    <button onClick={() => setEditing(blank())} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium transition-colors "><Plus size={17} /> Nouveau logement</button>
                </div>
            </div>

            {/* ── Frais de constitution de dossier : la rémunération de RGB ── */}
            <div className="mb-8 rounded-xl border border-panel-border-strong bg-panel-accent-soft p-5">
                <div className="flex flex-wrap items-end gap-4">
                    <div>
                        <h2 className="text-sm font-medium text-[var(--panel-text-heading)]  ">Frais de constitution de dossier</h2>
                        <p className="text-xs text-[var(--panel-text)] mt-1 max-w-xl">
                            Ce que le client paie à Retour Gagnant pour que nous montions son dossier et le
                            transmettions à SIMAU. RGB ne vend pas le bien : les prix des logements ci-dessous
                            sont ceux du partenaire, affichés à titre d&apos;information. Ce montant s&apos;applique
                            immédiatement au site et à l&apos;application mobile.
                        </p>
                    </div>
                    <div className="flex items-end gap-2 ml-auto">
                        <label className="block">
                            <span className="block text-xs font-medium   text-[var(--panel-text-muted)] mb-1">Montant</span>
                            <input
                                type="number" min={0} step="1"
                                value={feeAmount || ''}
                                placeholder="Non saisi"
                                onChange={e => setFeeAmount(parseFloat(e.target.value) || 0)}
                                className="w-28 rounded-xl border border-[var(--panel-border)] bg-[var(--panel-surface)] px-3 py-2 font-medium text-[var(--panel-text-heading)] outline-none focus:border-panel-accent"
                            />
                        </label>
                        <label className="block">
                            <span className="block text-xs font-medium   text-[var(--panel-text-muted)] mb-1">Devise</span>
                            <select
                                value={feeCurrency}
                                onChange={e => setFeeCurrency(e.target.value)}
                                className="rounded-xl border border-[var(--panel-border)] bg-[var(--panel-surface)] px-3 py-2 font-medium text-[var(--panel-text-heading)] outline-none focus:border-panel-accent"
                            >
                                <option value="EUR">EUR (€)</option>
                                <option value="XOF">XOF (FCFA)</option>
                                <option value="USD">USD ($)</option>
                                <option value="GBP">GBP (£)</option>
                            </select>
                        </label>
                        <button
                            onClick={saveFee}
                            disabled={savingFee}
                            className="inline-flex items-center gap-2 rounded-xl bg-panel-action px-5 py-2.5 font-medium text-panel-on-action transition-colors hover:bg-panel-action-hover disabled:opacity-60"
                        >
                            {savingFee ? <Loader2 size={16} className="animate-spin" /> : feeSaved ? <Check size={16} /> : <Save size={16} />}
                            {savingFee ? 'Enregistrement…' : feeSaved ? 'Enregistré !' : 'Enregistrer'}
                        </button>
                    </div>
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-panel-accent" /></div>
            ) : items.length === 0 ? (
                <div className="text-center py-24 text-[var(--panel-text-muted)]">
                    <Building2 size={40} className="mx-auto mb-3 opacity-40" />
                    <p className="font-semibold text-[var(--panel-text-muted)]">Aucun logement. Ajoutez-en un pour démarrer le catalogue.</p>
                </div>
            ) : (
                <Reorder.Group axis="y" values={items} onReorder={persistOrder} className="space-y-3">
                    {items.map(l => (
                        <Reorder.Item key={l.id} value={l} className="list-none">
                            <div className="flex items-center gap-3 bg-[var(--panel-surface)] border border-[var(--panel-border)] rounded-xl p-3 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.3)]">
                                <GripVertical className="w-4 h-4 text-[var(--panel-text-faint)] cursor-grab shrink-0" />
                                <div className="w-16 h-16 rounded-xl bg-[var(--panel-surface-alt)] overflow-hidden shrink-0 flex items-center justify-center">
                                    {l.images?.[0]
                                        // eslint-disable-next-line @next/next/no-img-element
                                        ? <img src={l.images[0]} alt="" className="w-full h-full object-cover" />
                                        : <ImageIcon size={20} className="text-[var(--panel-text-faint)]" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-medium text-[var(--panel-text-heading)] truncate">{l.nom || '(sans nom)'}</p>
                                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--panel-surface-alt)] text-[var(--panel-text)]">{l.type}</span>
                                        {!l.is_active && <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-panel-badge text-panel-muted">Masqué</span>}
                                    </div>
                                    <p className="text-xs text-[var(--panel-text-muted)] flex items-center gap-1 mt-0.5"><MapPin size={12} /> {[l.ville, l.site].filter(Boolean).join(' · ') || '-'} · {l.surface_m2} m²</p>
                                    <p className="text-xs text-panel-accent font-medium mt-0.5">{fmt(l.prix_comptant, l.devise)}{l.mensualite ? ` · ${fmt(l.mensualite, l.devise)}/mois` : ''}</p>
                                </div>
                                <button onClick={() => toggleActive(l)} disabled={busyId === l.id} title={l.is_active ? 'Masquer' : 'Afficher'} className="p-2 rounded-lg text-[var(--panel-text-muted)] hover:bg-[var(--panel-surface-hover)]">{l.is_active ? <Eye size={16} /> : <EyeOff size={16} />}</button>
                                <button onClick={() => setEditing(l)} className="px-3 py-1.5 rounded-lg bg-[var(--panel-surface-alt)] hover:bg-[var(--panel-surface-hover)] text-[var(--panel-text)] text-sm font-medium">Éditer</button>
                                <button onClick={() => remove(l)} disabled={busyId === l.id} title="Supprimer" className="p-2 rounded-lg text-panel-retard hover:bg-panel-hover">{busyId === l.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}</button>
                            </div>
                        </Reorder.Item>
                    ))}
                </Reorder.Group>
            )}

            {/* Éditeur */}
            {editing && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => !saving && setEditing(null)}>
                    <motion.div initial={{ scale: 0.97, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                        className="w-full max-w-3xl max-h-[93vh] overflow-hidden flex flex-col bg-[var(--panel-surface)] rounded-3xl border border-[var(--panel-border)] shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="h-1 flex"><span className="flex-[46] bg-panel-action" /><span className="flex-[27] bg-panel-action" /><span className="flex-[27] bg-[var(--panel-danger)]" /></div>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--panel-border)]">
                            <h3 className="text-lg font-medium text-[var(--panel-text-heading)]">{editing.id ? 'Modifier le logement' : 'Nouveau logement'}</h3>
                            <button aria-label="Fermer" onClick={() => !saving && setEditing(null)} className="p-2 rounded-xl hover:bg-[var(--panel-surface-hover)] text-[var(--panel-text-muted)]"><X size={18} /></button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <Field label="Programme"><select value={editing.programme} onChange={e => set({ programme: e.target.value })} className={inp}>{PROGRAMMES.map(p => <option key={p.v} value={p.v}>{p.l}</option>)}</select></Field>
                                <Field label="Type"><select value={editing.type} onChange={e => set({ type: e.target.value })} className={inp}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></Field>
                            </div>
                            <Field label="Nom du logement"><input aria-label="Ex : Appartement B : Ouèdo" value={editing.nom} onChange={e => set({ nom: e.target.value })} className={inp} placeholder="Ex : Appartement B : Ouèdo" /></Field>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <Field label="Ville"><input aria-label="Ouèdo, Cotonou…" value={editing.ville} onChange={e => set({ ville: e.target.value })} className={inp} placeholder="Ouèdo, Cotonou…" /></Field>
                                <Field label="Site / quartier"><input value={editing.site} onChange={e => set({ site: e.target.value })} className={inp} /></Field>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                                <Field label="Surface (m²)"><input type="number" value={editing.surface_m2} onChange={e => set({ surface_m2: parseFloat(e.target.value) || 0 })} className={inp} /></Field>
                                <Field label="Chambres"><input type="number" value={editing.chambres} onChange={e => set({ chambres: parseInt(e.target.value) || 0 })} className={inp} /></Field>
                                <Field label="Durée (ans)"><input type="number" value={editing.duree_annees} onChange={e => set({ duree_annees: parseInt(e.target.value) || 0 })} className={inp} /></Field>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                                <Field label="Prix comptant"><input type="number" value={editing.prix_comptant} onChange={e => set({ prix_comptant: parseFloat(e.target.value) || 0 })} className={inp} /></Field>
                                <Field label="Devise"><select value={editing.devise} onChange={e => set({ devise: e.target.value })} className={inp}><option>XOF</option><option>EUR</option><option>USD</option></select></Field>
                                <Field label="Mensualité (loc-accession)"><input type="number" value={editing.mensualite} onChange={e => set({ mensualite: parseFloat(e.target.value) || 0 })} className={inp} /></Field>
                            </div>
                            <Field label="Formules proposées">
                                <div className="flex gap-2 flex-wrap">
                                    {FORMULES.map(f => {
                                        const on = (editing.formules || []).includes(f.v)
                                        return <button key={f.v} type="button" onClick={() => set({ formules: on ? (editing.formules || []).filter(x => x !== f.v) : [...(editing.formules || []), f.v] })}
                                            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${on ? 'bg-panel-action text-panel-on-action border-panel-accent' : 'bg-[var(--panel-surface)] text-[var(--panel-text)] border-[var(--panel-border)] hover:border-[var(--panel-border-strong)]'}`}>{on && <Check size={13} className="inline mr-1" />}{f.l}</button>
                                    })}
                                </div>
                            </Field>
                            <Field label="Description"><textarea rows={3} value={editing.description} onChange={e => set({ description: e.target.value })} className={inp + ' resize-none'} /></Field>
                            <Field label="Atouts (séparés par des virgules)"><input aria-label="Piscine, Sécurité 24/7, Proche école…" value={(editing.atouts || []).join(', ')} onChange={e => set({ atouts: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} className={inp} placeholder="Piscine, Sécurité 24/7, Proche école…" /></Field>

                            {/* Images */}
                            <Field label={`Photos (${(editing.images || []).length})`}>
                                <div className="flex gap-2 flex-wrap">
                                    {(editing.images || []).map((url, i) => (
                                        <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-[var(--panel-border)] group">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={url} alt="" className="w-full h-full object-cover" />
                                            <button aria-label="Supprimer" onClick={() => set({ images: (editing.images || []).filter((_, k) => k !== i) })} className="absolute top-0.5 right-0.5 p-1 rounded-md bg-[var(--panel-danger)] text-panel-on-action opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 size={11} /></button>
                                        </div>
                                    ))}
                                    <label className={`w-20 h-20 rounded-lg border-2 border-dashed border-[var(--panel-border)] flex flex-col items-center justify-center gap-1 text-[var(--panel-text-muted)] hover:border-panel-accent hover:text-panel-accent transition-colors ${uploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
                                        {uploading ? <Loader2 size={18} className="animate-spin" /> : <UploadCloud size={18} />}
                                        <span className="text-xs font-medium">Ajouter</span>
                                        <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.currentTarget.value = '' }} />
                                    </label>
                                </div>
                            </Field>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <Field label="URL du plan (optionnel)"><input aria-label="https://…" value={editing.plan_url || ''} onChange={e => set({ plan_url: e.target.value })} className={inp} placeholder="https://…" /></Field>
                                <Field label="Visite virtuelle / vidéo (URL)"><input aria-label="https://…" value={editing.visite_url || ''} onChange={e => set({ visite_url: e.target.value })} className={inp} placeholder="https://…" /></Field>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                                <Field label="Latitude"><input type="number" step="any" value={editing.lat ?? ''} onChange={e => set({ lat: e.target.value === '' ? null : parseFloat(e.target.value) })} className={inp} /></Field>
                                <Field label="Longitude"><input type="number" step="any" value={editing.lng ?? ''} onChange={e => set({ lng: e.target.value === '' ? null : parseFloat(e.target.value) })} className={inp} /></Field>
                                <Field label="Disponibilité"><select value={editing.disponibilite} onChange={e => set({ disponibilite: e.target.value })} className={inp}>{DISPOS.map(d => <option key={d.v} value={d.v}>{d.l}</option>)}</select></Field>
                            </div>
                            <label className="flex items-center gap-2 text-sm font-semibold text-[var(--panel-text)] cursor-pointer">
                                <input type="checkbox" checked={!!editing.is_active} onChange={e => set({ is_active: e.target.checked })} className="w-4 h-4 accent-[#008751]" /> Visible sur le site public
                            </label>
                        </div>

                        <div className="px-6 py-4 border-t border-[var(--panel-border)] flex justify-end gap-3">
                            <button onClick={() => setEditing(null)} disabled={saving} className="px-4 py-2.5 rounded-xl border border-[var(--panel-border)] text-[var(--panel-text)] text-sm font-medium hover:bg-[var(--panel-surface-hover)]">Annuler</button>
                            <button onClick={save} disabled={saving} className="px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-60">
                                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Enregistrer
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}

            {/* ═══ CONTENU MARKETING (preuve / témoignages / FAQ / rareté) ═══ */}
            {contentOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--panel-overlay)] " onClick={() => !savingContent && setContentOpen(false)}>
                    <motion.div initial={{ scale: 0.97, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full max-w-3xl max-h-[93vh] overflow-hidden flex flex-col bg-[var(--panel-surface)] rounded-3xl border border-[var(--panel-border)] shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="h-1 flex"><span className="flex-[46] bg-panel-action" /><span className="flex-[27] bg-panel-action" /><span className="flex-[27] bg-[var(--panel-danger)]" /></div>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--panel-border)]">
                            <h3 className="text-lg font-medium text-[var(--panel-text-heading)] flex items-center gap-2"><Megaphone size={18} className="text-panel-accent" /> Contenu marketing de la page</h3>
                            <button aria-label="Fermer" onClick={() => !savingContent && setContentOpen(false)} className="p-2 rounded-xl hover:bg-[var(--panel-surface-hover)] text-[var(--panel-text-muted)]"><X size={18} /></button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 space-y-6">
                            {/* Rareté */}
                            <div>
                                <label className="flex items-center gap-2 text-sm font-medium text-[var(--panel-text-heading)] mb-2"><input type="checkbox" checked={content.rarete_active} onChange={e => setC({ rarete_active: e.target.checked })} className="w-4 h-4 accent-[#008751]" /> Bandeau de rareté / urgence</label>
                                <input aria-label="Ex : Commercialisation en cours : les meilleurs lots partent vite." value={content.rarete_texte} onChange={e => setC({ rarete_texte: e.target.value })} className={inp} placeholder="Ex : Commercialisation en cours : les meilleurs lots partent vite." />
                            </div>
                            {/* Stats de preuve */}
                            <ListEditor<Stat>
                                title="Chiffres de preuve (RGB)" items={content.stats}
                                onChange={v => setC({ stats: v })} empty={{ value: '', suffix: '', label: '' }}
                                render={(it, up) => (
                                    <div className="grid grid-cols-12 gap-2">
                                        <input aria-label="Valeur" value={it.value} onChange={e => up({ value: e.target.value })} placeholder="Valeur" className={inp + ' col-span-3'} />
                                        <input aria-label="Suffixe (%, +…)" value={it.suffix} onChange={e => up({ suffix: e.target.value })} placeholder="Suffixe (%, +…)" className={inp + ' col-span-3'} />
                                        <input aria-label="Libellé (ex : dossiers montés)" value={it.label} onChange={e => up({ label: e.target.value })} placeholder="Libellé (ex : dossiers montés)" className={inp + ' col-span-6'} />
                                    </div>
                                )}
                            />
                            {/* Témoignages */}
                            <ListEditor<Temoignage>
                                title="Témoignages" items={content.temoignages}
                                onChange={v => setC({ temoignages: v })} empty={{ nom: '', ville: '', texte: '' }}
                                render={(it, up) => (
                                    <div className="space-y-2">
                                        <div className="grid grid-cols-2 gap-2">
                                            <input aria-label="Prénom / initiale" value={it.nom} onChange={e => up({ nom: e.target.value })} placeholder="Prénom / initiale" className={inp} />
                                            <input aria-label="Ville / pays" value={it.ville} onChange={e => up({ ville: e.target.value })} placeholder="Ville / pays" className={inp} />
                                        </div>
                                        <textarea aria-label="Verbatim du client" rows={2} value={it.texte} onChange={e => up({ texte: e.target.value })} placeholder="Verbatim du client" className={inp + ' resize-none'} />
                                    </div>
                                )}
                            />
                            {/* FAQ */}
                            <ListEditor<Faq>
                                title="FAQ (objections)" items={content.faq}
                                onChange={v => setC({ faq: v })} empty={{ q: '', r: '' }}
                                render={(it, up) => (
                                    <div className="space-y-2">
                                        <input aria-label="Question" value={it.q} onChange={e => up({ q: e.target.value })} placeholder="Question" className={inp + ' font-semibold'} />
                                        <textarea aria-label="Réponse" rows={2} value={it.r} onChange={e => up({ r: e.target.value })} placeholder="Réponse" className={inp + ' resize-none'} />
                                    </div>
                                )}
                            />
                        </div>
                        <div className="px-6 py-4 border-t border-[var(--panel-border)] flex justify-end gap-3">
                            <button onClick={() => setContentOpen(false)} disabled={savingContent} className="px-4 py-2.5 rounded-xl border border-[var(--panel-border)] text-[var(--panel-text)] text-sm font-medium hover:bg-[var(--panel-surface-hover)]">Annuler</button>
                            <button onClick={saveContent} disabled={savingContent} className="px-5 py-2.5 rounded-xl bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm font-medium flex items-center gap-2 disabled:opacity-60">{savingContent ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Enregistrer</button>
                        </div>
                    </motion.div>
                </div>
            )}
        </div>
    )
}

// Éditeur de liste générique (ajout / suppression de lignes).
function ListEditor<T>({ title, items, onChange, empty, render }: {
    title: string; items: T[]; onChange: (v: T[]) => void; empty: T; render: (it: T, up: (patch: Partial<T>) => void) => React.ReactNode
}) {
    return (
        <div>
            <p className="text-xs font-medium text-[var(--panel-text-muted)]   mb-2">{title}</p>
            <div className="space-y-2">
                {items.map((it, i) => (
                    <div key={i} className="flex gap-2 items-start bg-[var(--panel-surface-alt)] border border-[var(--panel-border)] rounded-xl p-3">
                        <div className="flex-1">{render(it, patch => onChange(items.map((x, k) => k === i ? { ...x, ...patch } : x)))}</div>
                        <button onClick={() => onChange(items.filter((_, k) => k !== i))} title="Retirer" className="p-1.5 rounded-lg text-panel-retard hover:bg-panel-hover"><Trash2 size={15} /></button>
                    </div>
                ))}
            </div>
            <button onClick={() => onChange([...items, { ...empty }])} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-panel-accent hover:text-panel-accent"><Plus size={14} /> Ajouter</button>
        </div>
    )
}

const inp = 'w-full bg-[var(--panel-surface-alt)] border border-[var(--panel-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--panel-text-heading)] focus:outline-none focus:border-panel-accent focus:ring-2 focus:ring-panel-accent-soft'
function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return <div><label className="block text-xs font-medium text-[var(--panel-text-muted)]   mb-1.5">{label}</label>{children}</div>
}
