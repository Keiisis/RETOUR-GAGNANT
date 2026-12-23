'use client'

import { Fragment, useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import Image from 'next/image'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { extraireFiche } from '@/lib/blog-fiche'
import { Fleche, Rotation } from '@/components/ui/pictos'
import FicheRetour from '@/components/blog/FicheRetour'
import PartageArticle from '@/components/blog/PartageArticle'
import CarteArticle, { dateArticle, GRILLE_SOMMAIRE, CELLULE_SOMMAIRE } from '@/components/blog/CarteArticle'
import { BarreLecture, SommaireArticle, type TitreArticle } from '@/components/blog/Lecture'
import { nomRubrique, serviceLie, type ServiceLie } from '@/components/blog/rubriques'

interface BlogPost {
    id: string
    title: string
    slug: string
    excerpt: string
    content: string
    cover_image: string
    category: string
    author: string
    views: number
    created_at: string
    tags: string[]
}

// Article C « Le fil » (maquettes du 01/12/2026) : bande forêt avec la photo,
// fiche du retour facultative (bloc :::fiche), sommaire collant et barre de
// lecture sur ordinateur, partage en fin d'article.

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const CONTENANT = 'mx-auto w-full max-w-6xl px-5 md:px-8'

// Mise en forme du corps (pas de plugin typography) : 18 px, citations au filet vert.
const CORPS = [
    'text-lg leading-[1.75] text-rg-encre',
    '[&>*+*]:mt-5 [&_p:empty]:hidden',
    '[&_h2]:mt-14 [&_h2]:scroll-mt-28 [&_h2]:font-display [&_h2]:text-[1.75rem] [&_h2]:font-semibold [&_h2]:leading-[1.12] [&_h2]:tracking-[-0.02em] [&_h2]:[text-wrap:balance] md:[&_h2]:text-[2.125rem]',
    '[&_h3]:mt-10 [&_h3]:font-display [&_h3]:text-[1.375rem] [&_h3]:font-semibold [&_h3]:leading-snug',
    '[&_h2+*]:mt-3 [&_h3+*]:mt-3 [&_strong]:font-semibold',
    '[&_a]:text-rg-vert-fonce [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-rg-encre',
    '[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li+li]:mt-2 [&_li]:marker:text-rg-vert',
    '[&_blockquote]:my-10 [&_blockquote]:border-l [&_blockquote]:border-rg-vert [&_blockquote]:pl-6 [&_blockquote]:font-display [&_blockquote]:text-[1.375rem] [&_blockquote]:font-medium [&_blockquote]:leading-snug [&_blockquote]:text-rg-encre md:[&_blockquote]:text-[1.625rem]',
    '[&_img]:h-auto [&_img]:w-full [&_img]:rounded-2xl [&_video]:w-full [&_video]:rounded-2xl',
    '[&_hr]:my-12 [&_hr]:border-slate-200',
    '[&_code]:rounded [&_code]:border [&_code]:border-slate-200 [&_code]:px-1.5 [&_code]:text-[0.95em]',
].join(' ')
const PREMIERE_SECTION = '[&>h2:first-child]:mt-0 [&>p:first-child]:text-[1.25rem] [&>p:first-child]:leading-relaxed'

const ancre = (texte: string) =>
    texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section'

// Markdown vers HTML. Un seul H1 par page (le titre de l'article) : les titres
// « # » et « ## » du contenu deviennent des h2 ancrés, qui forment le sommaire.
function renderMarkdown(text: string): { html: string; titres: TitreArticle[] } {
    const titres: TitreArticle[] = []
    if (!text) return { html: '', titres }

    let html = text

    // Restore HTML video tags before escaping
    const videoPlaceholders: string[] = []
    html = html.replace(/<video[^>]*>.*?<\/video>/gi, (match) => {
        videoPlaceholders.push(match)
        return `__VIDEO_${videoPlaceholders.length - 1}__`
    })

    // Escape HTML
    html = html
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

    // Restore video placeholders
    videoPlaceholders.forEach((v, i) => {
        html = html.replace(`__VIDEO_${i}__`, v)
    })

    // Headers : h3, puis « ## » et « # » en h2 avec ancre unique
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>')
    html = html.replace(/^#{1,2} (.+)$/gm, (_, brut: string) => {
        const texte = brut.replace(/[*`]/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()
        const base = ancre(texte)
        let id = base
        for (let n = 2; titres.some(x => x.id === id); n++) id = `${base}-${n}`
        titres.push({ id, texte })
        return `<h2 id="${id}">${brut}</h2>`
    })

    // Horizontal rule
    html = html.replace(/^---$/gm, '<hr />')

    // Bold & Italic (order matters)
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>')

    // Code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>')

    // Blockquotes (lignes « > » consécutives : une seule citation)
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>')
    html = html.replace(/<\/blockquote>\n<blockquote>/g, '<br />')

    // Images
    html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" loading="lazy" />')

    // Links
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')

    // Ordered lists
    html = html.replace(/^(\d+)\. (.+)$/gm, '<li value="$1">$2</li>')

    // Unordered lists
    html = html.replace(/^- (.+)$/gm, '<li>$1</li>')

    // Wrap consecutive <li> in <ul>
    html = html.replace(/(<li[^>]*>.*?<\/li>\n?)+/g, (match) => {
        const isOrdered = match.includes('value=')
        return isOrdered ? `<ol>${match}</ol>` : `<ul>${match}</ul>`
    })

    // Paragraphs - wrap remaining text lines
    html = html.replace(/\n\n/g, '</p><p>')
    html = '<p>' + html + '</p>'
    html = html.replace(/<p><\/p>/g, '')
    html = html.replace(/<p>(<h[123][^>]*>)/g, '$1')
    html = html.replace(/(<\/h[123]>)<\/p>/g, '$1')
    html = html.replace(/<p>(<hr \/>)<\/p>/g, '$1')
    html = html.replace(/<p>(<ul>)/g, '$1')
    html = html.replace(/(<\/ul>)<\/p>/g, '$1')
    html = html.replace(/<p>(<ol>)/g, '$1')
    html = html.replace(/(<\/ol>)<\/p>/g, '$1')
    html = html.replace(/<p>(<blockquote>)/g, '$1')
    html = html.replace(/(<\/blockquote>)<\/p>/g, '$1')

    return { html, titres }
}

/** Corps découpé avant chaque h2 : la fiche (téléphone) et l'encart s'insèrent entre deux sections. */
const decouper = (html: string) => html.split(/(?=<h2[\s>])/).filter(s => s.trim())

function EncartService({ service, t }: { service: ServiceLie; t: (x: string) => string }) {
    return (
        <aside aria-label={t('Le service lié à cet article')} className="my-12 grid gap-5 rounded-3xl border border-slate-200 p-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="flex items-start gap-4">
                <Image src={service.icone} alt="" width={48} height={48} sizes="48px" className="h-12 w-12 shrink-0" />
                <div>
                    <p className="font-display text-xl font-semibold leading-tight">{t(service.nom)}</p>
                    <p className="mt-1 text-[15px] leading-snug text-rg-ardoise">
                        {service.gratuit
                            ? t('Notre accompagnement est gratuit : Retour Gagnant Bénin ne reçoit aucune somme pour ce service.')
                            : t('Le service lié à cet article')}
                    </p>
                    {service.guide && (
                        <Link href={service.guide} className={`mt-1 inline-flex min-h-11 items-center font-semibold text-rg-vert-fonce underline decoration-1 underline-offset-[0.2em] hover:text-rg-foret ${FOCUS}`}>
                            {t('Lire le guide de la nationalité béninoise des Afro-descendants')}
                        </Link>
                    )}
                </div>
            </div>
            <Link href={service.href} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 font-semibold text-rg-encre transition-colors hover:border-rg-encre ${FOCUS}`}>
                {t('Voir le service')} <Fleche />
            </Link>
        </aside>
    )
}

export default function BlogPostClient({ slug }: { slug: string }) {
    const { t: traduire } = useTranslation()
    const t = (x: string, vars?: Record<string, string | number>) => typoFr(traduire(x, vars))
    const [post, setPost] = useState<BlogPost | null>(null)
    const [relatedPosts, setRelatedPosts] = useState<BlogPost[]>([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        if (!slug) return
        const fetchPost = async () => {
            const { data } = await supabase
                .from('blog_posts')
                .select('*')
                .eq('slug', slug)
                .eq('is_published', true)
                .single()

            if (data) {
                setPost(data as BlogPost)
                // Increment views using our server-side API route
                try {
                    const res = await fetch('/api/blog/views', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({ id: data.id }),
                    })
                    const viewsData = await res.json()
                    if (viewsData.success) {
                        setPost(prev => prev ? { ...prev, views: viewsData.views } : null)
                    }
                } catch (err) {
                    console.error('Failed to increment views:', err)
                }

                // Fetch related posts by category
                try {
                    const { data: related } = await supabase
                        .from('blog_posts')
                        .select('id, title, slug, excerpt, cover_image, category, created_at')
                        .eq('is_published', true)
                        .eq('category', data.category)
                        .neq('id', data.id)
                        .order('created_at', { ascending: false })
                        .limit(3)
                    if (related) setRelatedPosts(related as BlogPost[])
                } catch {
                    // silently fail
                }
            }
            setLoading(false)
        }
        fetchPost()
    }, [slug])

    if (loading) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center bg-white text-rg-vert">
                <Rotation taille={28} />
                <span className="sr-only">{t('Chargement')}</span>
            </div>
        )
    }

    if (!post) {
        return (
            <div className={`${CONTENANT} flex min-h-[60vh] flex-col items-start justify-center gap-4 bg-white py-16 font-geist text-rg-encre`}>
                <h1 className="font-display text-4xl font-semibold tracking-[-0.02em]">{t('Article introuvable')}</h1>
                <Link href="/blog" className={`inline-flex min-h-11 items-center gap-2 rounded font-semibold text-rg-vert-fonce hover:underline ${FOCUS}`}>
                    {t('Retour au blog')} <Fleche />
                </Link>
            </div>
        )
    }

    const { fiche, corps } = extraireFiche(post.content || '')
    const { html, titres } = renderMarkdown(corps)
    const sections = decouper(html)
    if (sections.length === 0) sections.push('')
    const indexEncart = Math.min(1, sections.length - 1)
    const service = serviceLie(post)
    const postTags = Array.isArray(post.tags) ? post.tags.filter(Boolean) : []
    const readingTime = Math.max(1, Math.ceil(corps.split(/\s+/).length / 200))
    const rubrique = nomRubrique(post.category)
    const date = dateArticle(post.created_at)
    const aCote = !!fiche || titres.length >= 2
    const url = `https://www.retourgagnantbenin.bj/blog/${post.slug || slug}`

    return (
        <div className="bg-white font-geist text-rg-encre">
            <BarreLecture cibleId="corps-article" />
            <article>
                {/* Ouverture : bande forêt, titre, chapô, infos, photo */}
                <header className="bg-rg-foret text-white">
                    <div className={`${CONTENANT} grid items-center gap-8 pb-12 pt-8 md:grid-cols-12 md:pt-12 lg:pb-28 lg:pt-14`}>
                        <div className="grid content-start gap-6 md:col-span-7 lg:col-span-6">
                            <h1 className="max-w-[20ch] font-display text-[2.125rem] font-semibold leading-[1.06] tracking-[-0.02em] [text-wrap:balance] md:text-[2.5rem] lg:text-[3.25rem]">
                                {typoFr(post.title)}
                            </h1>
                            {post.excerpt && <p className="max-w-[52ch] text-lg leading-relaxed text-white/85">{typoFr(post.excerpt)}</p>}
                            <p className="flex flex-wrap gap-x-6 gap-y-1 text-[15px] text-white/80">
                                {rubrique && <span className="font-semibold text-rg-or">{t(rubrique)}</span>}
                                <span>{t('Par')} {post.author || 'Retour Gagnant'}</span>
                                {date && <time dateTime={post.created_at}>{date}</time>}
                                <span>{t('{n} min de lecture', { n: readingTime })}</span>
                                {post.views > 0 && <span>{post.views} {t('vues')}</span>}
                            </p>
                        </div>
                        {post.cover_image && (
                            <figure className="relative -mx-5 aspect-[4/3] overflow-hidden md:col-span-5 md:mx-0 md:aspect-[3/4] md:rounded-3xl lg:col-span-6 lg:aspect-[4/3]">
                                <Image src={post.cover_image} alt="" fill sizes="(min-width: 1024px) 540px, (min-width: 768px) 40vw, 100vw" fetchPriority="high" className="object-cover" />
                            </figure>
                        )}
                    </div>
                </header>

                <div className={`${CONTENANT} grid gap-x-8 pb-16 pt-10 lg:grid-cols-12 lg:pt-14`}>
                    {aCote && (
                        <aside className="hidden lg:col-span-4 lg:flex lg:flex-col lg:gap-10">
                            {fiche && <FicheRetour lignes={fiche} className="relative z-10 -mt-40" />}
                            {titres.length >= 2 && (
                                <div className="sticky top-28">
                                    <SommaireArticle titres={titres} cibleId="corps-article" />
                                </div>
                            )}
                        </aside>
                    )}

                    <div className={aCote ? 'lg:col-span-7 lg:col-start-6' : 'lg:col-span-8 lg:col-start-3'}>
                        <div id="corps-article" className="max-w-[68ch]">
                            {sections.map((section, i) => (
                                <Fragment key={i}>
                                    <div className={`${CORPS} ${i === 0 ? PREMIERE_SECTION : ''}`} dangerouslySetInnerHTML={{ __html: section }} />
                                    {/* Téléphone et tablette : la fiche suit la 1re section */}
                                    {i === 0 && fiche && <FicheRetour lignes={fiche} className="my-10 lg:hidden" />}
                                    {i === indexEncart && service && <EncartService service={service} t={t} />}
                                </Fragment>
                            ))}
                        </div>

                        {postTags.length > 0 && (
                            <div className="mt-14 max-w-[68ch] border-t border-slate-200 pt-6">
                                <h2 className="text-[15px] font-semibold">{t('Sujets')}</h2>
                                <ul className="mt-3 flex flex-wrap gap-2">
                                    {postTags.map(tag => (
                                        <li key={tag}>
                                            <Link href={`/blog?q=${encodeURIComponent(tag)}`} className={`inline-flex min-h-11 items-center rounded-full border border-slate-200 px-4 text-[15px] text-rg-ardoise transition-colors hover:border-rg-encre hover:text-rg-encre ${FOCUS}`}>
                                                {tag}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="mt-12 max-w-[68ch] border-t border-slate-200 pt-8">
                            <h2 className="font-display text-2xl font-semibold tracking-[-0.02em]">{t('Partager cet article')}</h2>
                            <div className="mt-4">
                                <PartageArticle url={url} titre={post.title} />
                            </div>
                        </div>

                        <div className="mt-12 grid gap-5 rounded-3xl bg-rg-foret p-6 text-white sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                            <div>
                                <h2 className="font-display text-2xl font-semibold leading-tight tracking-[-0.02em] md:text-3xl">{t("Prêt à passer à l'action ?")}</h2>
                                <p className="mt-2 text-base text-white/80">{t('Notre équipe vous accompagne dans chaque étape de votre projet.')}</p>
                            </div>
                            <div className="flex flex-wrap gap-3">
                                <Link href="/rendez-vous" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                    {t('Prendre rendez-vous')} <Fleche />
                                </Link>
                                <Link href="/contact" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 font-semibold text-white transition-colors hover:border-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or">
                                    {t('Nous contacter')}
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>

                {relatedPosts.length > 0 && (
                    <section aria-labelledby="similaires-titre" className={`${CONTENANT} pb-20`}>
                        <h2 id="similaires-titre" className="pb-4 font-display lg:border-b lg:border-slate-200 text-3xl font-semibold tracking-[-0.02em]">{t('Articles similaires')}</h2>
                        <div className={GRILLE_SOMMAIRE}>
                            {relatedPosts.map(rp => (
                                <div key={rp.id} className={CELLULE_SOMMAIRE}>
                                    <CarteArticle article={rp} />
                                </div>
                            ))}
                        </div>
                    </section>
                )}
            </article>
        </div>
    )
}
