'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { BookOpen, MagnifyingGlass as Search, CaretRight as ChevronRight, FileText, Globe, Buildings as Building2, Bank as Landmark, Users, Scales as Scale, Money as Banknote, Plus, X, Trash as Trash2, PencilLine as Edit3, FloppyDisk as Save, CircleNotch as Loader2, Sparkle as Sparkles } from '@phosphor-icons/react';
import type { Icon as LucideIcon } from '@phosphor-icons/react';
import { annoncer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

interface WikiArticle {
    id: string
    category: string
    title: string
    content: string
    tags: string[]
}

const categoryIcons: Record<string, { icon: LucideIcon; color: string }> = {
    'Nationalité': { icon: Globe, color: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' },
    'Immobilier': { icon: Building2, color: 'bg-panel-badge text-panel-muted border-panel-border' },
    'Business': { icon: Scale, color: 'bg-panel-badge text-panel-muted border-panel-border' },
    'Juridique': { icon: Landmark, color: 'bg-panel-badge text-panel-muted border-panel-border-strong' },
    'Démarches Admin': { icon: Landmark, color: 'bg-panel-badge text-panel-retard border-panel-border' },
    'Contacts Utiles': { icon: Users, color: 'bg-panel-accent-soft text-panel-accent border-panel-border-strong' },
    'Finance': { icon: Banknote, color: 'bg-panel-badge text-panel-muted border-panel-border' },
}

const defaultCategoryConfig = { icon: FileText, color: 'bg-panel-badge text-panel-muted border-panel-border' }

const availableCategories = ['Nationalité', 'Immobilier', 'Business', 'Juridique', 'Démarches Admin', 'Contacts Utiles', 'Finance']

export default function AgentWikiPage() {
    const [articles, setArticles] = useState<WikiArticle[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
    const [selectedArticle, setSelectedArticle] = useState<WikiArticle | null>(null)
    const [aiResponse, setAiResponse] = useState<string | null>(null)
    const [aiLoading, setAiLoading] = useState(false)

    // Form state
    const [showForm, setShowForm] = useState(false)
    const [editingArticle, setEditingArticle] = useState<WikiArticle | null>(null)
    const [formCategory, setFormCategory] = useState('Nationalité')
    const [formTitle, setFormTitle] = useState('')
    const [formContent, setFormContent] = useState('')
    const [formTags, setFormTags] = useState('')
    const [saving, setSaving] = useState(false)

    const fetchArticles = async () => {
        const { data, error } = await supabase
            .from('wiki_articles')
            .select('*')
            .order('category', { ascending: true })
        if (error) annoncer(`Base de connaissances non chargée : ${error.message}`)
        setArticles((data || []) as WikiArticle[])
        setLoading(false)
    }

    useEffect(() => { fetchArticles() }, [])

    const categories = [...new Set(articles.map(a => a.category))]

    const filtered = articles.filter(a => {
        const matchSearch = a.title.toLowerCase().includes(search.toLowerCase()) ||
            a.content.toLowerCase().includes(search.toLowerCase()) ||
            a.tags?.some(t => t.toLowerCase().includes(search.toLowerCase()))
        const matchCategory = !selectedCategory || a.category === selectedCategory
        return matchSearch && matchCategory
    })

    const openCreateForm = () => {
        setEditingArticle(null)
        setFormCategory('Nationalité')
        setFormTitle('')
        setFormContent('')
        setFormTags('')
        setShowForm(true)
    }

    const openEditForm = (article: WikiArticle) => {
        setEditingArticle(article)
        setFormCategory(article.category)
        setFormTitle(article.title)
        setFormContent(article.content)
        setFormTags(article.tags?.join(', ') || '')
        setSelectedArticle(null)
        setShowForm(true)
    }

    const handleSaveArticle = async () => {
        if (!formTitle.trim() || !formContent.trim()) return
        setSaving(true)

        const tagsArray = formTags.split(',').map(t => t.trim()).filter(Boolean)
        const articleData = {
            category: formCategory,
            title: formTitle,
            content: formContent,
            tags: tagsArray,
        }

        const { error } = editingArticle
            ? await supabase.from('wiki_articles').update({ ...articleData, updated_at: new Date().toISOString() }).eq('id', editingArticle.id)
            : await supabase.from('wiki_articles').insert(articleData)
        // Formulaire conservé si l'article n'a pas été enregistré.
        if (error) { setSaving(false); annoncer(`Enregistrement impossible : ${error.message}`); return }

        await fetchArticles()
        setShowForm(false)
        setSaving(false)
    }

    const handleDeleteArticle = async (id: string) => {
        const { error } = await supabase.from('wiki_articles').delete().eq('id', id)
        if (error) { annoncer(`Suppression impossible : ${error.message}`); return }
        setArticles(prev => prev.filter(a => a.id !== id))
        setSelectedArticle(null)
    }

    const askAI = async () => {
        if (!search.trim() || aiLoading) return
        setAiLoading(true)
        setAiResponse(null)
        try {
            const res = await fetch('/api/wiki/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: search,
                    context: articles.map(a => ({ title: a.title, content: a.content }))
                })
            })
            const data = await res.json().catch(() => ({}))
            // Réponse d'erreur (429, 500…) : `answer` absent → encadré vide auparavant.
            if (!res.ok || !data.answer) {
                setAiResponse(`L'IA n'a pas pu répondre : ${data.error || `erreur ${res.status}`}`)
            } else {
                setAiResponse(data.answer)
            }
        } catch (error) {
            console.error(error)
            setAiResponse("L'IA n'a pas pu répondre à cette requête.")
        } finally {
            setAiLoading(false)
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="w-8 h-8 border-2 border-panel-border-strong border-t-emerald-500 rounded-full animate-spin" />
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Base de connaissance</h1>
                    <p className="text-panel-muted text-sm mt-1">{articles.length} {pluriel(articles.length, 'article', 'articles')}</p>
                </div>
                <button
                    onClick={openCreateForm}
                    className="flex items-center gap-2 bg-panel-accent-soft text-panel-accent border border-panel-border-strong px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-panel-hover transition-colors"
                >
                    <Plus size={16} /> Nouvel Article
                </button>
            </div>

            <div className="flex gap-2">
                <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-panel-muted" />
                    <input aria-label="Rechercher un article, un sujet..."
                        type="text"
                        value={search}
                        onChange={e => { setSearch(e.target.value); setAiResponse(null) }}
                        onKeyDown={e => e.key === 'Enter' && askAI()}
                        placeholder="Rechercher un article, un sujet..."
                        title="Rechercher"
                        className="w-full bg-panel-surface border border-panel-border rounded-xl py-3 pl-10 pr-4 text-panel-heading placeholder:text-panel-faint focus:outline-none focus:border-panel-accent text-sm"
                    />
                </div>
                <button
                    onClick={askAI}
                    disabled={!search.trim() || aiLoading}
                    aria-label="Demander à l’IA"
                    className="flex shrink-0 items-center justify-center gap-2    text-panel-heading border border-panel-border-strong px-6 py-3 rounded-xl text-sm font-medium   disabled:opacity-50 transition-colors font-mono  "
                >
                    {aiLoading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                    <span className="hidden sm:inline">Demander à l’IA</span>
                </button>
            </div>

            {/* AI Response Block */}
            <AnimatePresence>
                {aiResponse && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="   border border-panel-border-strong rounded-xl p-5 relative">
                            <button aria-label="Fermer" onClick={() => setAiResponse(null)} className="absolute top-4 right-4 text-panel-muted hover:text-panel-heading transition-colors"><X size={14} /></button>
                            <div className="flex items-center gap-2 mb-3">
                                <Sparkles size={16} className="text-panel-heading" />
                                <span className="text-xs font-medium text-panel-accent  ">Assistant IA Retour Gagnant</span>
                            </div>
                            <div className="text-sm text-panel-text leading-relaxed whitespace-pre-wrap pr-6">
                                {aiResponse}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Category Tabs */}
            <div className="flex gap-2 flex-wrap">
                <button onClick={() => setSelectedCategory(null)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${!selectedCategory ? 'bg-panel-accent-soft text-panel-accent border border-panel-border-strong' : 'bg-panel-badge text-panel-muted border border-panel-border hover:text-panel-heading'}`}>
                    Tout ({articles.length})
                </button>
                {categories.map(cat => {
                    const config = categoryIcons[cat] || defaultCategoryConfig
                    const Icon = config.icon
                    const count = articles.filter(a => a.category === cat).length
                    return (
                        <button key={cat} onClick={() => setSelectedCategory(cat === selectedCategory ? null : cat)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${cat === selectedCategory ? `${config.color} border` : 'bg-panel-badge text-panel-muted border border-panel-border hover:text-panel-heading'}`}>
                            <Icon size={12} /> {cat} ({count})
                        </button>
                    )
                })}
            </div>

            {/* Articles */}
            <div className="space-y-3">
                {filtered.length === 0 ? (
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-12 text-center text-panel-muted">
                        <BookOpen size={40} className="mx-auto mb-3 text-panel-muted" />
                        <p className="text-sm font-semibold">Aucun article trouvé</p>
                        <p className="text-xs mt-2">Créez votre premier article avec le bouton ci-dessus</p>
                    </div>
                ) : (
                    filtered.map((article, i) => {
                        const config = categoryIcons[article.category] || defaultCategoryConfig
                        const Icon = config.icon
                        return (
                            <motion.div key={article.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} onClick={() => setSelectedArticle(article)} className="bg-panel-surface border border-panel-border rounded-xl p-5 hover:border-panel-border-strong transition-colors cursor-pointer group">
                                <div className="flex items-start gap-4">
                                    <div className={`p-2.5 rounded-xl border ${config.color} flex-shrink-0`}><Icon size={18} /></div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-panel-heading group-hover:text-panel-accent transition-colors">{article.title}</p>
                                        <p className="text-xs text-panel-muted mt-1 line-clamp-2">{article.content.substring(0, 150)}...</p>
                                        <div className="flex flex-wrap gap-1 mt-2">
                                            {article.tags?.map(tag => (<span key={tag} className="text-xs bg-panel-badge px-2 py-0.5 rounded-full text-panel-muted">{tag}</span>))}
                                        </div>
                                    </div>
                                    <ChevronRight size={16} className="text-panel-faint group-hover:text-panel-accent transition-colors flex-shrink-0 mt-1" />
                                </div>
                            </motion.div>
                        )
                    })
                )}
            </div>

            {/* Article Detail Modal */}
            <AnimatePresence>
                {selectedArticle && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-50 p-4" onClick={() => setSelectedArticle(null)}>
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} onClick={e => e.stopPropagation()} className="bg-panel-surface border border-panel-border rounded-xl p-6 w-full max-w-2xl max-h-[80vh] overflow-y-auto">
                            <div className="flex items-start justify-between mb-4">
                                <div className="flex items-center gap-3">
                                    {(() => { const config = categoryIcons[selectedArticle.category] || defaultCategoryConfig; const CatIcon = config.icon; return (<div className={`p-2 rounded-xl border ${config.color}`}><CatIcon size={16} /></div>) })()}
                                    <div>
                                        <p className="text-xs font-medium text-panel-accent  ">{selectedArticle.category}</p>
                                        <h3 className="text-lg font-medium text-panel-heading">{selectedArticle.title}</h3>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button onClick={() => openEditForm(selectedArticle)} className="text-panel-muted hover:text-panel-muted transition-colors" title="Modifier"><Edit3 size={16} /></button>
                                    <button onClick={() => handleDeleteArticle(selectedArticle.id)} className="text-panel-muted hover:text-panel-retard transition-colors" title="Supprimer"><Trash2 size={16} /></button>
                                    <button onClick={() => setSelectedArticle(null)} className="text-panel-muted hover:text-panel-heading transition-colors" title="Fermer"><X size={16} /></button>
                                </div>
                            </div>
                            <div className="prose prose-invert prose-sm max-w-none">
                                {selectedArticle.content.split('\n').map((paragraph, i) => (
                                    <p key={i} className="text-sm text-panel-text leading-relaxed mb-2">{paragraph}</p>
                                ))}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-4 pt-4 border-t border-panel-border">
                                {selectedArticle.tags?.map(tag => (<span key={tag} className="text-xs bg-panel-badge px-2 py-0.5 rounded-full text-panel-muted">{tag}</span>))}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Create/Edit Article Modal */}
            <AnimatePresence>
                {showForm && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[var(--panel-overlay)] flex items-center justify-center z-50 p-4" onClick={() => setShowForm(false)}>
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} onClick={e => e.stopPropagation()} className="bg-panel-surface border border-panel-border rounded-xl p-6 w-full max-w-lg max-h-[85vh] overflow-y-auto">
                            <h3 className="text-lg font-medium text-panel-heading mb-4">{editingArticle ? 'Modifier l\'article' : 'Nouvel article'}</h3>
                            <div className="space-y-4">
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1.5 block">Catégorie</label>
                                    <select aria-label="Catégorie" value={formCategory} onChange={e => setFormCategory(e.target.value)} title="Catégorie" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm focus:outline-none focus:border-panel-accent">
                                        {availableCategories.map(c => (<option key={c} value={c}>{c}</option>))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1.5 block">Titre</label>
                                    <input aria-label="Titre" type="text" value={formTitle} onChange={e => setFormTitle(e.target.value)} placeholder="Titre de l'article" title="Titre" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />
                                </div>
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1.5 block">Contenu</label>
                                    <textarea aria-label="Contenu" value={formContent} onChange={e => setFormContent(e.target.value)} placeholder="Contenu de l'article..." title="Contenu" rows={10} className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent resize-none" />
                                </div>
                                <div>
                                    <label className="text-xs font-medium   text-panel-muted mb-1.5 block">Tags (séparés par des virgules)</label>
                                    <input aria-label="Tags (séparés par des virgules)" type="text" value={formTags} onChange={e => setFormTags(e.target.value)} placeholder="nationalité, documents, procédure" title="Tags" className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-4 text-panel-heading text-sm placeholder:text-panel-faint focus:outline-none focus:border-panel-accent" />
                                </div>
                                <div className="flex gap-3 pt-2">
                                    <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 rounded-xl border border-panel-border text-panel-muted text-sm font-medium hover:bg-panel-hover transition-colors">Annuler</button>
                                    <button onClick={handleSaveArticle} disabled={saving || !formTitle.trim() || !formContent.trim()} className="flex-1 py-2.5 rounded-xl bg-panel-accent-soft text-panel-accent border border-panel-border-strong text-sm font-medium hover:bg-panel-hover transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} {editingArticle ? 'Mettre à jour' : 'Publier'}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
