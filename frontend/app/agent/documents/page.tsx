'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { useTranslation } from '@/lib/translation'
import RecapMyafroSection from '@/components/admin/RecapMyafroSection'
import MyafroRepriseSection from '@/components/admin/MyafroRepriseSection'
import { FolderOpen, Upload, MagnifyingGlass as Search, Trash as Trash2, Download, X, CircleNotch as Loader2, FileText, Image, File, Funnel as Filter } from '@phosphor-icons/react';
import { annoncer } from '@/components/panel/Retours'
import { pluriel, nombreFr } from '@/lib/utils'

interface Document {
    id: string
    agent_id: string
    filename: string
    original_name: string
    file_url: string
    category: string
    subcategory: string
    client_name: string
    notes: string
    file_size: number
    file_type: string
    created_at: string
}

const categories = [
    { id: 'passeports', label: 'Passeports & identités', color: 'bg-panel-badge text-panel-muted border-panel-border' },
    { id: 'actes', label: 'Actes notariés', color: 'bg-panel-badge text-panel-muted border-panel-border' },
    { id: 'certificats', label: 'Certificats', color: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' },
    { id: 'dossiers_clients', label: 'Dossiers clients', color: 'bg-panel-badge text-panel-muted border-panel-border-strong' },
    { id: 'photos', label: 'Photos', color: 'bg-panel-badge text-panel-muted border-panel-border' },
    { id: 'contrats', label: 'Contrats', color: 'bg-panel-badge text-panel-muted border-panel-border' },
    { id: 'factures', label: 'Factures & reçus', color: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' },
    { id: 'autres', label: 'Autres', color: 'bg-panel-badge text-panel-muted border-panel-border' },
]

const getFileIcon = (type: string) => {
    if (type?.includes('image')) return Image
    if (type?.includes('pdf')) return FileText
    return File
}

const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${nombreFr(bytes / 1024, 1)}\u202fKo`
    return `${nombreFr(bytes / (1024 * 1024), 1)}\u202fMo`
}

export default function AgentDocumentsPage() {
    const { t } = useTranslation()
    const [docs, setDocs] = useState<Document[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [filterCategory, setFilterCategory] = useState<string | null>(null)
    const [showUpload, setShowUpload] = useState(false)
    const [uploading, setUploading] = useState(false)
    const [erreur, setErreur] = useState<string | null>(null)

    // Upload form
    const [uploadFile, setUploadFile] = useState<globalThis.File | null>(null)
    const [uploadCategory, setUploadCategory] = useState('dossiers_clients')
    const [uploadSubcategory, setUploadSubcategory] = useState('')
    const [uploadClientName, setUploadClientName] = useState('')
    const [uploadNotes, setUploadNotes] = useState('')

    const fetchDocs = useCallback(async () => {
        const { data: { user } } = await supabase.auth.getUser()
        // Session absente : fin du chargement + message (spinner infini auparavant)
        if (!user) { setErreur('Session expirée : reconnectez-vous.'); setLoading(false); return }
        const { data, error } = await supabase
            .from('agent_documents')
            .select('*')
            .eq('agent_id', user.id)
            .order('created_at', { ascending: false })
        setErreur(error ? `Chargement impossible : ${error.message}` : null)
        setDocs((data || []) as Document[])
        setLoading(false)
    }, [])

    useEffect(() => { fetchDocs() }, [fetchDocs])

    const handleUpload = async () => {
        if (!uploadFile) return
        setUploading(true)
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { setUploading(false); annoncer('Session expirée : reconnectez-vous.'); return }

        // Clé de stockage ASCII : Supabase refuse les clés avec accents ou
        // caractères spéciaux (« Invalid key ») ; le nom d'origine reste
        // conservé dans original_name.
        const nomSur = uploadFile.name
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z0-9._-]+/g, '_')
            .replace(/_+/g, '_')
            .slice(-120) || 'fichier'
        const filename = `${user.id}/${Date.now()}_${nomSur}`

        // Try Supabase Storage upload
        let fileUrl = ''
        const { data: storageData, error: storageError } = await supabase.storage
            .from('agent-documents')
            .upload(filename, uploadFile)

        if (!storageError && storageData) {
            const { data: publicUrl } = supabase.storage
                .from('agent-documents')
                .getPublicUrl(filename)
            fileUrl = publicUrl.publicUrl
        } else {
            // Fichier non stocké : on arrête ici. Avant, une fiche pointant vers une
            // URL factice (storage.placeholder) était créée et affichée comme envoyée.
            setUploading(false)
            annoncer(`Envoi du fichier impossible : ${storageError?.message || 'stockage indisponible'}`)
            return
        }

        const { error: insertError } = await supabase.from('agent_documents').insert({
            agent_id: user.id,
            filename,
            original_name: uploadFile.name,
            file_url: fileUrl,
            category: uploadCategory,
            subcategory: uploadSubcategory,
            client_name: uploadClientName,
            notes: uploadNotes,
            file_size: uploadFile.size,
            file_type: uploadFile.type,
        })
        if (insertError) {
            setUploading(false)
            annoncer(`Enregistrement du document impossible : ${insertError.message}`)
            return
        }

        await fetchDocs()
        setShowUpload(false)
        setUploadFile(null)
        setUploadCategory('dossiers_clients')
        setUploadSubcategory('')
        setUploadClientName('')
        setUploadNotes('')
        setUploading(false)
    }

    /* Bucket `agent-documents` rendu PRIVÉ (pièces d'identité) : lien signé de
       5 minutes généré à la demande depuis le chemin du fichier. Repli sur
       l'ancienne URL publique tant que la migration n'est pas exécutée. */
    const telecharger = async (doc: Document) => {
        const fenetre = window.open('', '_blank')
        const { data, error } = doc.filename
            ? await supabase.storage.from('agent-documents').createSignedUrl(doc.filename, 300)
            : { data: null, error: null }
        const lien = data?.signedUrl || doc.file_url
        if (!lien) {
            fenetre?.close()
            annoncer(`Téléchargement impossible : ${error?.message || 'fichier introuvable'}`)
            return
        }
        if (fenetre) fenetre.location.href = lien
        else window.location.href = lien
    }

    const handleDelete = async (doc: Document) => {
        try {
            await supabase.storage.from('agent-documents').remove([doc.filename])
        } catch { /* ignore storage errors */ }
        const { error } = await supabase.from('agent_documents').delete().eq('id', doc.id)
        if (error) { annoncer(`Suppression impossible : ${error.message}`); return }
        setDocs(prev => prev.filter(d => d.id !== doc.id))
    }

    const filtered = docs.filter(d => {
        const matchSearch = d.original_name?.toLowerCase().includes(search.toLowerCase()) ||
            d.client_name?.toLowerCase().includes(search.toLowerCase()) ||
            d.notes?.toLowerCase().includes(search.toLowerCase())
        const matchCategory = !filterCategory || d.category === filterCategory
        return matchSearch && matchCategory
    })

    if (loading) {
        return <div className="flex items-center justify-center h-96"><div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" /></div>
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Documents</h1>
                    <p className="text-panel-muted text-sm mt-1">{docs.length} {pluriel(docs.length, 'fichier', 'fichiers')}</p>
                    {erreur && <p className="text-panel-retard text-sm font-semibold mt-1">{erreur}</p>}
                </div>
                <button onClick={() => setShowUpload(true)} className="flex items-center gap-2 bg-panel-accent-soft text-panel-accent border border-panel-border-strong px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-panel-hover transition-colors">
                    <Upload size={16} /> Nouveau Document
                </button>
            </div>

            {/* Category stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {categories.map(cat => (
                    <button key={cat.id} onClick={() => setFilterCategory(filterCategory === cat.id ? null : cat.id)} className={`border rounded-xl p-3 text-left transition-colors ${filterCategory === cat.id ? cat.color : 'bg-panel-surface border-panel-border hover:border-panel-border'}`}>
                        <p className="text-xl font-medium text-panel-heading">{docs.filter(d => d.category === cat.id).length}</p>
                        <p className="text-xs text-panel-muted font-medium  ">{t(cat.label)}</p>
                    </button>
                ))}
            </div>

            {/* Search + Filter */}
            <div className="flex items-center gap-3">
                <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                    <input aria-label="Rechercher un fichier, un client..." type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher un fichier, un client..." title="Rechercher" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm" />
                </div>
                {filterCategory && (
                    <button onClick={() => setFilterCategory(null)} className="flex items-center gap-1 text-xs text-panel-accent bg-panel-accent-soft px-3 py-2 rounded-xl font-medium hover:bg-panel-hover">
                        <Filter size={12} /> {t(categories.find(c => c.id === filterCategory)?.label || '')} <X size={10} />
                    </button>
                )}
            </div>

            {/* Files */}
            <div className="space-y-2">
                {filtered.length === 0 ? (
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-12 text-center text-panel-muted">
                        <FolderOpen size={40} className="mx-auto mb-3 text-panel-muted" />
                        <p className="text-sm font-semibold">Aucun document</p>
                        <p className="text-xs mt-1">Uploadez votre premier fichier</p>
                    </div>
                ) : filtered.map((doc, i) => {
                    const FileIcon = getFileIcon(doc.file_type)
                    const catConfig = categories.find(c => c.id === doc.category) || categories[categories.length - 1]
                    return (
                        <motion.div key={doc.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="bg-panel-surface border border-panel-border rounded-xl p-4 hover:border-panel-border-strong transition-colors group">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-4">
                                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${catConfig.color}`}>
                                        <FileIcon size={18} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-panel-heading">{doc.original_name}</p>
                                        <div className="flex items-center gap-2 mt-0.5 text-xs text-panel-muted">
                                            <span>{catConfig.label}</span>
                                            {doc.client_name && <span>• {doc.client_name}</span>}
                                            <span>• {formatSize(doc.file_size)}</span>
                                            <span>• {doc.created_at && !isNaN(new Date(doc.created_at).getTime()) ? new Date(doc.created_at).toLocaleDateString('fr-FR') : '-'}</span>
                                        </div>
                                        {doc.notes && <p className="text-xs text-panel-faint mt-0.5 line-clamp-1">{doc.notes}</p>}
                                    </div>
                                </div>
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    {(doc.filename || doc.file_url) && (
                                        <button onClick={() => telecharger(doc)} className="p-1.5 rounded-lg hover:bg-panel-hover text-panel-muted hover:text-panel-muted" title="Télécharger"><Download size={14} /></button>
                                    )}
                                    <button onClick={() => handleDelete(doc)} className="p-1.5 rounded-lg hover:bg-panel-hover text-panel-muted hover:text-panel-retard" title="Supprimer"><Trash2 size={14} /></button>
                                </div>
                            </div>
                        </motion.div>
                    )
                })}
            </div>

            {/* Upload Modal */}
            <AnimatePresence>
                {showUpload && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-50 p-4" onClick={() => setShowUpload(false)}>
                        <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} onClick={e => e.stopPropagation()} className="bg-panel-surface border border-panel-border rounded-xl p-6 w-full max-w-md">
                            <h3 className="text-lg font-medium text-panel-heading mb-4">Nouveau document</h3>
                            <div className="space-y-3">
                                {/* File drop zone */}
                                <label className="block border-2 border-dashed border-panel-border rounded-xl p-8 text-center cursor-pointer hover:border-panel-border-strong transition-colors">
                                    <input type="file" className="hidden" onChange={e => setUploadFile(e.target.files?.[0] || null)} accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.zip,.rar" />
                                    {uploadFile ? (
                                        <div>
                                            <FileText size={28} className="text-panel-accent mx-auto mb-2" />
                                            <p className="text-sm text-panel-heading font-medium">{uploadFile.name}</p>
                                            <p className="text-xs text-panel-muted">{formatSize(uploadFile.size)}</p>
                                        </div>
                                    ) : (
                                        <div>
                                            <Upload size={28} className="text-panel-faint mx-auto mb-2" />
                                            <p className="text-sm text-panel-muted">Glissez ou cliquez pour sélectionner</p>
                                            <p className="text-xs text-panel-faint mt-1">PDF, images, Word, Excel, ZIP, RAR</p>
                                        </div>
                                    )}
                                </label>

                                {/* Category */}
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1.5 block">Catégorie</label>
                                    <select aria-label="Catégorie" value={uploadCategory} onChange={e => setUploadCategory(e.target.value)} title="Catégorie" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent">
                                        {categories.map(c => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
                                    </select>
                                </div>

                                {/* Subcategory */}
                                <input aria-label="Sous-catégorie (optionnel)" type="text" value={uploadSubcategory} onChange={e => setUploadSubcategory(e.target.value)} placeholder="Sous-catégorie (optionnel)" title="Sous-catégorie" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />

                                {/* Client Name */}
                                <input aria-label="Nom du client associé (optionnel)" type="text" value={uploadClientName} onChange={e => setUploadClientName(e.target.value)} placeholder="Nom du client associé (optionnel)" title="Client" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />

                                {/* Notes */}
                                <textarea aria-label="Notes / Description du document" value={uploadNotes} onChange={e => setUploadNotes(e.target.value)} placeholder="Notes / Description du document" title="Notes" rows={3} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent resize-none" />

                                <div className="flex gap-3 pt-2">
                                    <button onClick={() => setShowUpload(false)} className="flex-1 py-2.5 rounded-xl border border-panel-border text-panel-muted text-sm font-medium">Annuler</button>
                                    <button onClick={handleUpload} disabled={uploading || !uploadFile} className="flex-1 py-2.5 rounded-xl bg-panel-accent-soft text-panel-accent border border-panel-border-strong text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50">
                                        {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Uploader
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Récaps MyAfroOrigins ─────────────────────────────────
                Ces demandes n'étaient visibles QUE dans l'espace admin. Les
                agents, à qui revient l'analyse, ne les voyaient nulle part :
                une prestation payée pouvait attendre sans que personne chargé
                de la traiter n'en sache rien.

                La route /api/admin/myafro-recap admet déjà le rôle « agent »
                en lecture et pour la livraison du récap ; seul l'effacement
                reste réservé à la direction. Le composant est donc monté tel
                quel, sans copie ni variante. */}
            {/* `scroll-mt` : sans marge de defilement, l'ancre colle le titre
               sous l'en-tete fixe du panel et on croit avoir rate la section. */}
            {/* Même onglet que /admin/documents, monté tel quel : invitation,
                lien (avec ou sans règlement préalable), suivi, récaps. Il
                manquait tout le haut de l'onglet côté agent. */}
            <div id="myafro" className="mt-10 scroll-mt-24 space-y-10">
                <MyafroRepriseSection />
                <RecapMyafroSection />
            </div>
        </div>
    )
}
