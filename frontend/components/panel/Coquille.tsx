'use client'

// ══════════════════════════════════════════════════════════════
//  Coquille commune des panneaux Admin, Agent et Client (phase 2 unslop, 08/12).
//
//  Ordinateur (≥ 768 px) : barre latérale avec le menu rangé par métier
//  (groupes repliables, seul celui de la page ouvert), barre du haut avec
//  fil d'Ariane, recherche (admin) et cloche branchée sur le vrai compteur,
//  onglets des pages fusionnées sous la barre.
//  Téléphone : rien ne change ; chaque panneau passe son en-tête mobile, ses
//  onglets du bas et ses cartes de tableaux (NavigationMobile, CartesTableaux).
//  Seuls le menu et les droits changent d'un panneau à l'autre.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { useTheme } from '@/lib/theme/ThemeContext'
import { estActif, type SectionNav, type ElementNav } from './NavigationMobile'
import { PChevron, PCloche, PLoupe, PLune, PSoleil, PSortie } from './pictos'
import { Retours } from './Retours'

export interface Onglet { titre: string; href: string }
export interface LienMenu {
    titre: string
    href: string
    badge?: number
    /** Pages fusionnées sous cette entrée : affichées en onglets sous la barre du haut. */
    onglets?: Onglet[]
    /** Icône du menu « Plus » sur téléphone. */
    icone?: ElementNav['icone']
}
export interface GroupeMenu {
    /** Sans titre : liste simple, toujours ouverte (espace client). */
    titre?: string
    icone?: ComponentType<{ className?: string }>
    liens: LienMenu[]
}

const sansAncre = (h: string) => h.split('#')[0]
/** L'entrée couvre-t-elle l'adresse (elle-même, une de ses sous-pages ou un de ses onglets) ? */
export function entreeActive(pathname: string, l: LienMenu, racine: string) {
    return estActif(pathname, l.href, racine) || (l.onglets ?? []).some(o => !o.href.includes('#') && estActif(pathname, o.href, racine))
}

/** Menu « Plus » du téléphone : chaque groupe, avec ses onglets à plat (aucune page perdue). */
export function sectionsTelephone(groupes: GroupeMenu[], titreSansGroupe: string, iconeParDefaut: ElementNav['icone']): SectionNav[] {
    return groupes.map(g => ({
        titre: g.titre ?? titreSansGroupe,
        elements: g.liens.flatMap(l => [
            { titre: l.titre, href: l.href, icone: l.icone ?? iconeParDefaut, badge: l.badge },
            ...(l.onglets ?? []).filter(o => o.href !== l.href).map(o => ({ titre: o.titre, href: o.href, icone: l.icone ?? iconeParDefaut })),
        ]),
    }))
}

function BoutonTheme() {
    const { theme, toggle } = useTheme()
    const sombre = theme === 'dark'
    return (
        <button type="button" onClick={toggle} title={sombre ? 'Passer en thème clair' : 'Passer en thème sombre'}
            aria-label={sombre ? 'Passer en thème clair' : 'Passer en thème sombre'}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">
            {sombre ? <PSoleil /> : <PLune />}
        </button>
    )
}

function Recherche() {
    const router = useRouter()
    const ref = useRef<HTMLInputElement>(null)
    useEffect(() => {
        const surTouche = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus() }
        }
        window.addEventListener('keydown', surTouche)
        return () => window.removeEventListener('keydown', surTouche)
    }, [])
    return (
        <form role="search" className="relative hidden w-[320px] lg:block"
            onSubmit={e => {
                e.preventDefault()
                const q = ref.current?.value.trim() ?? ''
                if (q.length >= 2) router.push(`/admin/recherche?q=${encodeURIComponent(q)}`)
            }}>
            <PLoupe className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" />
            <input ref={ref} type="search" name="q" aria-label="Rechercher un client, un dossier, une facture ou un message"
                placeholder="Rechercher" autoComplete="off"
                className="h-8 w-full rounded-lg border border-panel-border-strong bg-panel-surface pl-9 pr-16 text-sm text-panel-heading placeholder:text-panel-faint focus:border-panel-accent focus:outline-none focus:ring-[3px] focus:ring-panel-accent-soft" />
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-panel-border-strong px-1 font-mono text-xs leading-4 text-panel-faint">Ctrl K</kbd>
        </form>
    )
}

export function CoquillePanneau({
    espace, racine, groupes, idDefilement, utilisateur, onDeconnexion, notifications, recherche = false,
    enteteMobile, classeEntete, apres, children,
}: {
    /** « Administration », « Espace agent », « Mon espace ». */
    espace: string
    racine: string
    groupes: GroupeMenu[]
    idDefilement: string
    utilisateur: { nom: string; detail?: string }
    onDeconnexion: () => void
    notifications?: { href: string; nonLues: number }
    recherche?: boolean
    /** Éléments de l'en-tête visibles sur téléphone seulement (md:hidden). */
    enteteMobile?: ReactNode
    classeEntete?: string
    /** Après la zone de contenu : cartes de tableaux, onglets du bas (téléphone). */
    apres?: ReactNode
    children: ReactNode
}) {
    const pathname = usePathname() || ''
    const liens = groupes.flatMap(g => g.liens)
    // Entrée de la page : la plus précise qui couvre l'adresse.
    const active = liens.filter(l => entreeActive(pathname, l, racine)).sort((a, b) => b.href.length - a.href.length)[0]
    const groupeActif = groupes.find(g => active && g.liens.includes(active))?.titre

    // Seul le groupe de la page est ouvert ; changer de page rouvre le bon groupe (ajusté pendant le rendu).
    const [ouverts, setOuverts] = useState<Set<string>>(() => new Set(groupeActif ? [groupeActif] : []))
    const [groupeVu, setGroupeVu] = useState(groupeActif)
    if (groupeVu !== groupeActif) {
        setGroupeVu(groupeActif)
        if (groupeActif && !ouverts.has(groupeActif)) setOuverts(new Set([...ouverts, groupeActif]))
    }
    const basculer = (t: string) => setOuverts(o => { const n = new Set(o); if (n.has(t)) n.delete(t); else n.add(t); return n })

    const initiales = utilisateur.nom.split(/[\s.@_-]+/).filter(Boolean).map(m => m[0]).join('').slice(0, 2).toUpperCase() || '·'
    const ongletsVisibles = active?.onglets && active.onglets.length > 1 ? active.onglets : null
    const nonLues = notifications?.nonLues ?? 0
    const ongletCourant = active?.onglets?.find(o => !o.href.includes('#') && o.href !== active.href && pathname === o.href)

    return (
        <div className="flex h-[100dvh] overflow-hidden" style={{ background: 'var(--panel-bg)', color: 'var(--panel-text)' }}>
            {/* ═══ Barre latérale (ordinateur) ═══ */}
            <aside aria-label={`Menu : ${espace}`} className="hidden h-full w-[248px] shrink-0 flex-col border-r border-panel-border bg-panel-nav md:flex">
                <Link href={racine} className="flex items-center gap-2 px-4 pb-3 pt-4">
                    <Image src="/images/logo-rgb-96.png" alt="" width={28} height={28} unoptimized className="h-7 w-7 rounded-full" />
                    <span className="min-w-0">
                        <span className="block text-[15px] font-medium leading-[18px] text-panel-heading">Retour Gagnant</span>
                        <span className="block text-xs leading-4 text-panel-faint">{espace}</span>
                    </span>
                </Link>

                <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-2 pb-4 pt-1">
                    {groupes.map((g, i) => {
                        const ouvert = !g.titre || ouverts.has(g.titre)
                        const aTraiter = g.liens.reduce((s, l) => s + (l.badge ?? 0), 0)
                        const Icone = g.icone
                        return (
                            <div key={g.titre ?? i} className={i === 0 ? 'mt-1' : 'mt-4'}>
                                {g.titre ? (
                                    <button type="button" aria-expanded={ouvert} onClick={() => basculer(g.titre!)}
                                        className="flex h-7 w-full items-center justify-between gap-2 rounded-md px-2 text-xs text-panel-faint transition-colors hover:text-panel-heading">
                                        <span className="flex items-center gap-2">{Icone ? <Icone className="text-panel-faint" /> : null}{g.titre}</span>
                                        <span className="flex items-center gap-1.5">
                                            {!ouvert ? <span className="font-mono text-xs tabular-nums" aria-label={aTraiter ? `${aTraiter} à traiter` : undefined}>{aTraiter || g.liens.length}</span> : null}
                                            <PChevron taille={12} className={cn('transition-transform duration-150', !ouvert && '-rotate-90')} />
                                        </span>
                                    </button>
                                ) : null}
                                {ouvert ? g.liens.map(l => {
                                    const estLaPage = l === active
                                    return (
                                        <Link key={l.href} href={l.href} aria-current={estLaPage ? 'page' : undefined}
                                            className={cn('mt-0.5 flex h-[34px] items-center gap-2 rounded-lg pr-2 text-sm transition-colors',
                                                g.titre ? 'pl-8' : 'pl-3',
                                                estLaPage ? 'bg-panel-alt text-panel-heading shadow-[var(--panel-haut-bouton)]' : 'text-panel-muted hover:bg-panel-hover hover:text-panel-heading')}>
                                            <span className="min-w-0 flex-1 truncate">{l.titre}</span>
                                            {l.badge ? <span className="font-mono text-xs tabular-nums text-panel-muted" aria-label={`${l.badge} à traiter`}>{l.badge > 99 ? '99+' : l.badge}</span> : null}
                                        </Link>
                                    )
                                }) : null}
                            </div>
                        )
                    })}
                </nav>

                <div className="flex items-center gap-2 border-t border-panel-border p-3">
                    <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-panel-border-strong bg-panel-alt text-xs font-medium text-panel-heading">{initiales}</span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-panel-heading">{utilisateur.nom}</span>
                        {utilisateur.detail ? <span className="block truncate text-xs leading-4 text-panel-faint">{utilisateur.detail}</span> : null}
                    </span>
                    <BoutonTheme />
                    <button type="button" onClick={onDeconnexion} title="Se déconnecter" aria-label="Se déconnecter"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">
                        <PSortie />
                    </button>
                </div>
            </aside>

            {/* ═══ Zone principale ═══ */}
            <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
                <header className={cn('relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-panel-border bg-panel-bg px-4 md:px-8', classeEntete)}>
                    {enteteMobile}
                    <nav aria-label="Fil d’Ariane" className="hidden min-w-0 items-center gap-2 text-[13px] text-panel-faint md:flex">
                        {!active ? <span className="truncate text-panel-muted">{espace}</span>
                            : pathname === sansAncre(active.href) ? <span className="truncate text-panel-muted">{active.titre}</span>
                                : <>
                                    <Link href={sansAncre(active.href)} className="truncate transition-colors hover:text-panel-heading">{active.titre}</Link>
                                    {ongletCourant ? <><span aria-hidden>/</span><span className="truncate text-panel-muted">{ongletCourant.titre}</span></> : null}
                                </>}
                    </nav>
                    <div className="ml-auto hidden items-center gap-2 md:flex">
                        {recherche ? <Recherche /> : null}
                        {notifications ? (
                            <Link href={notifications.href} title={nonLues ? `Notifications : ${nonLues} non lues` : 'Notifications'}
                                aria-label={nonLues ? `Notifications : ${nonLues} non lues` : 'Notifications'}
                                className="relative grid h-8 w-8 place-items-center rounded-lg text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">
                                <PCloche />
                                {nonLues > 0 ? (
                                    <span aria-hidden className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-panel-heading px-1 font-mono text-xs leading-4 text-panel-bg">
                                        {nonLues > 99 ? '99+' : nonLues}
                                    </span>
                                ) : null}
                            </Link>
                        ) : null}
                    </div>
                </header>

                {ongletsVisibles ? (
                    <nav aria-label={`Sections : ${active!.titre}`} className="hidden h-11 shrink-0 items-end gap-1 border-b border-panel-border px-8 md:flex">
                        {ongletsVisibles.map(o => {
                            const courant = !o.href.includes('#') && pathname === o.href
                            return (
                                <Link key={o.href} href={o.href} aria-current={courant ? 'page' : undefined}
                                    className={cn('-mb-px flex h-10 items-center border-b-2 px-3 text-sm transition-colors',
                                        courant ? 'border-panel-accent text-panel-heading' : 'border-transparent text-panel-muted hover:text-panel-heading')}>
                                    {o.titre}
                                </Link>
                            )
                        })}
                    </nav>
                ) : null}

                <div id={idDefilement} className="relative flex-1 overflow-y-auto">
                    <div className="mx-auto w-full max-w-[1440px] p-4 pb-20 md:p-6 lg:p-8">
                        {children}
                    </div>
                </div>
                {apres}
            </main>
            <Retours />
        </div>
    )
}
