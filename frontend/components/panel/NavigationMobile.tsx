'use client'

// ══════════════════════════════════════════════════════════════
//  Navigation des panneaux sur téléphone (< 768 px), partagée par les
//  espaces Agent, Admin et Client (04/12).
//
//  • Barre d'onglets en bas, dans le flux de la coquille (jamais par-dessus
//    le contenu), qui respecte la zone de sécurité de l'écran ;
//  • un onglet principal mis en avant (le Scanner de l'agent) ;
//  • « Plus » ouvre une feuille basse avec le reste du menu, groupé.
//  Couleurs : variables du panneau (--panel-*), donc thème sombre et clair.
//  Sur ordinateur : rien (md:hidden).
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { DotsThreeOutline, X } from '@phosphor-icons/react'
import { useTranslation } from '@/lib/translation'

export interface ElementNav {
    titre: string
    href: string
    icone: ComponentType<{ size?: number; weight?: 'regular' | 'fill' | 'bold'; className?: string }>
    badge?: number
    /** Onglet mis en avant (pastille ronde au centre). */
    principal?: boolean
}

export interface SectionNav { titre: string; elements: ElementNav[] }

/** Lien actif : la page elle-même ou une de ses sous-pages (sauf l'accueil du panneau). */
export function estActif(pathname: string, href: string, racine: string): boolean {
    const chemin = href.split('#')[0]
    if (chemin === racine) return pathname === racine
    return pathname === chemin || pathname.startsWith(`${chemin}/`)
}

const badgeTexte = (n: number) => (n > 99 ? '99+' : String(n))

export function BarreOngletsMobile({ onglets, sections, racine, entete, pied }: {
    /** Dans l'ordre d'affichage ; « Plus » est ajouté à la fin. */
    onglets: ElementNav[]
    /** Contenu de la feuille « Plus ». */
    sections: SectionNav[]
    /** Accueil du panneau (/agent, /admin, /client/dashboard) : actif seulement sur lui-même. */
    racine: string
    /** Haut de la feuille (profil). */
    entete?: ReactNode
    /** Bas de la feuille (thème, déconnexion). */
    pied?: ReactNode
}) {
    const { t } = useTranslation()
    const pathname = usePathname() || ''
    const [ouvert, setOuvert] = useState(false)
    const refFeuille = useRef<HTMLDialogElement>(null)

    // Changement de page : la feuille se referme (ajustement pendant le rendu, sans effet).
    const [cheminVu, setCheminVu] = useState(pathname)
    if (cheminVu !== pathname) { setCheminVu(pathname); setOuvert(false) }

    useEffect(() => {
        const d = refFeuille.current
        if (!d) return
        if (ouvert && !d.open) d.showModal()
        if (!ouvert && d.open) d.close()
    }, [ouvert])

    const surOnglet = onglets.some(o => estActif(pathname, o.href, racine))
    const badgesPlus = sections.flatMap(s => s.elements)
        .filter(e => !onglets.some(o => o.href === e.href))
        .reduce((s, e) => s + (e.badge ?? 0), 0)

    return (
        <>
            <nav
                aria-label={t('Navigation principale')}
                data-barre-onglets
                className="md:hidden shrink-0 relative z-40 border-t border-[color:var(--panel-border)] bg-[var(--panel-surface)] pb-[env(safe-area-inset-bottom)]"
            >
                <ul className="grid h-16" style={{ gridTemplateColumns: `repeat(${onglets.length + 1}, minmax(0, 1fr))` }}>
                    {onglets.map(o => {
                        const actif = estActif(pathname, o.href, racine)
                        const Icone = o.icone
                        if (o.principal) {
                            return (
                                <li key={o.href} className="flex justify-center">
                                    <Link href={o.href} aria-current={actif ? 'page' : undefined} data-onglet={o.href}
                                        className="flex min-w-[64px] flex-col items-center justify-end gap-0.5 pb-1.5 text-[11.5px] font-semibold tracking-[-0.01em] text-[color:var(--panel-accent)]">
                                        <span className="-mt-7 grid h-[60px] w-[60px] place-items-center rounded-full bg-[#008751] text-[#fff] shadow-[0_8px_20px_-6px_rgba(0,135,81,0.7)] ring-4 ring-[color:var(--panel-bg)] active:scale-95 transition-transform">
                                            <Icone size={28} weight="bold" />
                                        </span>
                                        {o.titre}
                                    </Link>
                                </li>
                            )
                        }
                        return (
                            <li key={o.href}>
                                <Link href={o.href} aria-current={actif ? 'page' : undefined} data-onglet={o.href}
                                    className={`relative flex h-full flex-col items-center justify-center gap-1 text-[11.5px] font-semibold tracking-[-0.01em] ${actif ? 'text-[color:var(--panel-accent)]' : 'text-[color:var(--panel-text-muted)]'}`}>
                                    <span className="relative">
                                        <Icone size={24} weight={actif ? 'fill' : 'regular'} />
                                        {!!o.badge && (
                                            <span className="absolute -right-2.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#B91C1C] px-1 text-[11px] font-bold leading-none text-[#fff]">
                                                {badgeTexte(o.badge)}
                                            </span>
                                        )}
                                    </span>
                                    <span className="max-w-full truncate px-0.5">{o.titre}</span>
                                </Link>
                            </li>
                        )
                    })}
                    <li>
                        <button type="button" onClick={() => setOuvert(true)} aria-haspopup="dialog" aria-expanded={ouvert} data-onglet="plus"
                            className={`relative flex h-full w-full flex-col items-center justify-center gap-1 text-[11.5px] font-semibold tracking-[-0.01em] ${!surOnglet ? 'text-[color:var(--panel-accent)]' : 'text-[color:var(--panel-text-muted)]'}`}>
                            <span className="relative">
                                <DotsThreeOutline size={24} weight={!surOnglet ? 'fill' : 'regular'} />
                                {badgesPlus > 0 && (
                                    <span className="absolute -right-2.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#B91C1C] px-1 text-[11px] font-bold leading-none text-[#fff]">
                                        {badgeTexte(badgesPlus)}
                                    </span>
                                )}
                            </span>
                            {t('Plus')}
                        </button>
                    </li>
                </ul>
            </nav>

            <dialog
                ref={refFeuille}
                aria-label={t('Menu')}
                data-feuille-plus
                onClose={() => setOuvert(false)}
                onClick={e => { if (e.target === e.currentTarget) setOuvert(false) }}
                className="md:hidden fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[color:var(--panel-border)] bg-[var(--panel-surface)] p-0 text-[color:var(--panel-text)] backdrop:bg-black/55 open:animate-in open:slide-in-from-bottom open:duration-300 motion-reduce:open:animate-none"
            >
                <div className="px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
                    <span className="mx-auto mb-3 block h-1.5 w-12 rounded-full bg-[var(--panel-border-strong)]" aria-hidden />
                    <div className="mb-2 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">{entete}</div>
                        <button type="button" onClick={() => setOuvert(false)} aria-label={t('Fermer le menu')}
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--panel-surface-active)] text-[color:var(--panel-text-heading)]">
                            <X size={20} />
                        </button>
                    </div>
                    {sections.map(s => (
                        <section key={s.titre} className="mt-4">
                            <h2 className="px-2 pb-1.5 text-[14px] font-semibold text-[color:var(--panel-text-muted)]">{s.titre}</h2>
                            <ul className="overflow-hidden rounded-2xl bg-[var(--panel-badge-bg)]">
                                {s.elements.map(e => {
                                    const actif = estActif(pathname, e.href, racine)
                                    const Icone = e.icone
                                    return (
                                        <li key={e.href} className="border-b border-[color:var(--panel-divider)] last:border-0">
                                            <Link href={e.href} aria-current={actif ? 'page' : undefined} onClick={() => setOuvert(false)}
                                                className={`flex min-h-[52px] items-center gap-3 px-4 text-[16px] font-medium ${actif ? 'text-[color:var(--panel-accent)]' : 'text-[color:var(--panel-text-heading)]'}`}>
                                                <Icone size={22} weight={actif ? 'fill' : 'regular'} className="shrink-0" />
                                                <span className="min-w-0 flex-1 truncate">{e.titre}</span>
                                                {!!e.badge && (
                                                    <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#B91C1C] px-2 text-[13px] font-bold text-[#fff]">{badgeTexte(e.badge)}</span>
                                                )}
                                            </Link>
                                        </li>
                                    )
                                })}
                            </ul>
                        </section>
                    ))}
                    {pied && <div className="mt-5">{pied}</div>}
                </div>
            </dialog>
        </>
    )
}

/** Titre de page pour l'en-tête mobile : le lien le plus précis qui couvre l'adresse. */
export function titrePage(pathname: string, sections: SectionNav[], racine: string, defaut: string): string {
    const liens = sections.flatMap(s => s.elements)
        .filter(e => estActif(pathname, e.href, racine))
        .sort((a, b) => b.href.length - a.href.length)
    return liens[0]?.titre ?? defaut
}
