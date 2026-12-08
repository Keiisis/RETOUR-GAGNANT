// ══════════════════════════════════════════════════════════════
//  Composants partagés des panneaux (phase 2 unslop, 08/12).
//  Même dessin que les maquettes A, B, C validées par Kevin : un seul
//  vert d'action, gris neutres, pastille d'état aux couleurs du drapeau
//  devant les références en Geist Mono, graisses 400 et 500.
//  Couleurs : jetons --panel-* (classes Tailwind « panel-* »), sombre et clair.
// ══════════════════════════════════════════════════════════════

import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

// ─── Boutons ──────────────────────────────────────────────────
export type VarianteBouton = 'principal' | 'second' | 'discret' | 'danger'

export function classesBouton(variante: VarianteBouton = 'second', taille: 'normal' | 'petit' = 'normal') {
    return cn(
        'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50',
        taille === 'petit' ? 'h-7 px-3 text-[13px]' : 'h-9 px-4 text-sm',
        variante === 'principal' && 'bg-panel-action text-panel-on-action shadow-[var(--panel-haut-bouton)] hover:bg-panel-action-hover',
        variante === 'second' && 'border border-panel-border-strong bg-panel-surface text-panel-heading hover:bg-panel-hover',
        variante === 'discret' && 'px-3 text-panel-muted hover:bg-panel-hover hover:text-panel-heading',
        variante === 'danger' && 'bg-[var(--panel-danger)] text-panel-on-action hover:opacity-90',
    )
}

export function Bouton({ variante = 'second', taille = 'normal', className, type = 'button', ...p }:
    ComponentProps<'button'> & { variante?: VarianteBouton; taille?: 'normal' | 'petit' }) {
    return <button type={type} className={cn(classesBouton(variante, taille), className)} {...p} />
}

export function LienBouton({ variante = 'second', taille = 'normal', className, ...p }:
    ComponentProps<typeof Link> & { variante?: VarianteBouton; taille?: 'normal' | 'petit' }) {
    return <Link className={cn(classesBouton(variante, taille), className)} {...p} />
}

// ─── En-tête de page ──────────────────────────────────────────
/** Titre en casse de phrase (28 px, 500) + une ligne de contexte ; une seule action verte. */
export function EnTetePage({ titre, contexte, actions, className }: {
    titre: ReactNode
    contexte?: ReactNode
    actions?: ReactNode
    className?: string
}) {
    return (
        <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3', className)}>
            <div className="min-w-0">
                <h1 className="text-balance text-[28px] font-medium leading-[34px] tracking-[-0.01em] text-panel-heading">{titre}</h1>
                {contexte ? <div className="mt-1 text-sm text-panel-muted">{contexte}</div> : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
    )
}

// ─── Cartes et chiffres ───────────────────────────────────────
export function Carte({ titre, meta, children, className, id, ...p }: Omit<ComponentProps<'section'>, 'title'> & {
    titre?: ReactNode
    meta?: ReactNode
}) {
    return (
        <section id={id} className={cn('rounded-xl border border-panel-border bg-panel-surface', className)} {...p}>
            {titre ? (
                <div className="flex items-center justify-between gap-3 border-b border-panel-border px-5 py-4">
                    <h2 className="text-[15px] font-medium leading-5 text-panel-heading">{titre}</h2>
                    {meta ? <div className="text-[13px] text-panel-faint">{meta}</div> : null}
                </div>
            ) : null}
            {children}
        </section>
    )
}

/** Chiffre clé : libellé, valeur en mono, contexte (« par rapport à … » quand il y a une variation). */
export function Chiffre({ libelle, valeur, unite, contexte, href, className }: {
    libelle: ReactNode
    valeur: ReactNode
    unite?: ReactNode
    contexte?: ReactNode
    href?: string
    className?: string
}) {
    const corps = (
        <>
            <div className="text-[13px] text-panel-muted">{libelle}</div>
            <div className="mt-2 font-mono text-[28px] font-medium leading-[34px] tabular-nums text-panel-heading">
                {valeur}
                {unite ? <span className="ml-1 font-sans text-base font-normal text-panel-faint">{unite}</span> : null}
            </div>
            {contexte ? <div className="mt-1 text-xs text-panel-faint">{contexte}</div> : null}
        </>
    )
    const c = cn('block rounded-xl border border-panel-border bg-panel-surface px-5 py-4', href && 'transition-colors hover:border-panel-border-strong', className)
    return href ? <Link href={href} className={c}>{corps}</Link> : <div className={c}>{corps}</div>
}

// ─── Signature : pastille d'état + référence en mono ──────────
export type Etat = 'ok' | 'attente' | 'retard' | 'neutre'

const POINT: Record<Etat, string> = {
    ok: 'bg-panel-ok',
    attente: 'bg-panel-attente shadow-[var(--panel-anneau-attente)]',
    retard: 'bg-panel-point-retard',
    neutre: 'shadow-[inset_0_0_0_1.5px_var(--panel-text-faint)]',
}
const ETAT_TITRE: Record<Etat, string> = { ok: 'Fait ou payé', attente: 'En attente', retard: 'En retard ou refusé', neutre: 'Sans suite' }

export function Point({ etat, titre, className }: { etat: Etat; titre?: string; className?: string }) {
    return <span aria-hidden title={titre ?? ETAT_TITRE[etat]} className={cn('inline-block h-2 w-2 shrink-0 rounded-full', POINT[etat], className)} />
}

/** Pastille aux couleurs du drapeau devant un libellé ou une référence. */
export function Pastille({ etat, children, titre, className }: { etat: Etat; children: ReactNode; titre?: string; className?: string }) {
    return (
        <span className={cn('inline-flex items-center gap-2 whitespace-nowrap text-panel-muted', className)}>
            <Point etat={etat} titre={titre} />
            {children}
        </span>
    )
}

export function Ref({ children, className }: { children: ReactNode; className?: string }) {
    return <span className={cn('font-mono text-[13px] tracking-normal text-panel-heading', className)}>{children}</span>
}

// ─── Vues avec compteurs (onglets de filtre) ──────────────────
export function Vues<V extends string>({ vues, valeur, onChange, libelle }: {
    vues: { valeur: V; libelle: ReactNode; nombre?: number }[]
    valeur: V
    onChange: (v: V) => void
    libelle: string
}) {
    return (
        <div role="group" aria-label={libelle} className="flex flex-wrap gap-0.5 rounded-lg bg-panel-alt p-0.5">
            {vues.map(v => {
                const actif = v.valeur === valeur
                return (
                    <button key={v.valeur} type="button" aria-pressed={actif} onClick={() => onChange(v.valeur)}
                        className={cn('inline-flex h-7 items-center gap-2 rounded-md px-3 text-sm transition-colors',
                            actif ? 'bg-panel-surface text-panel-heading ring-1 ring-panel-border-strong' : 'text-panel-muted hover:text-panel-heading')}>
                        {v.libelle}
                        {v.nombre !== undefined ? <span className="font-mono text-xs tabular-nums text-panel-faint">{v.nombre}</span> : null}
                    </button>
                )
            })}
        </div>
    )
}

// ─── Champs ───────────────────────────────────────────────────
export const classesSaisie = 'h-9 w-full rounded-lg border border-panel-border-strong bg-panel-bg px-3 text-sm text-panel-heading placeholder:text-panel-faint transition-[border-color,box-shadow] focus:border-panel-accent focus:outline-none focus:ring-[3px] focus:ring-panel-accent-soft disabled:cursor-not-allowed disabled:opacity-50'

export function Champ({ libelle, htmlFor, aide, erreur, compteur, children, className }: {
    libelle: ReactNode
    htmlFor?: string
    aide?: ReactNode
    erreur?: ReactNode
    compteur?: ReactNode
    children: ReactNode
    className?: string
}) {
    return (
        <div className={cn('grid gap-2', className)}>
            <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={htmlFor} className="text-[13px] font-medium text-panel-heading">{libelle}</label>
                {compteur ? <span className="font-mono text-xs text-panel-faint">{compteur}</span> : null}
            </div>
            {children}
            {erreur ? <span className="text-xs text-panel-retard">{erreur}</span> : aide ? <span className="text-xs text-panel-faint">{aide}</span> : null}
        </div>
    )
}

// ─── État vide (dessin des maquettes) ─────────────────────────
export function Vide({ titre, children, action }: { titre: ReactNode; children?: ReactNode; action?: ReactNode }) {
    return (
        <div className="px-5 py-10 text-center text-sm text-panel-muted">
            <p className="mb-1 font-medium text-panel-heading">{titre}</p>
            {children}
            {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
        </div>
    )
}
