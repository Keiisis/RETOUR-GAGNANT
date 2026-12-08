'use client'

import Link from 'next/link'
import type { Icon as LucideIcon } from '@phosphor-icons/react';

/* ═══════════════════════════════════════════════════════════
   États partagés des panels (vide / chargement).

   Deux défauts corrigés ici, une fois pour toutes :

   1) Le chargement affichait un rond qui tourne. Un cercle ne dit rien de
      ce qui arrive. Un squelette reprend la FORME du contenu attendu :
      l'utilisateur comprend la mise en page avant même la fin du chargement,
      et il n'y a pas de saut de layout à l'arrivée des données.

   2) L'état vide se limitait à une icône grise et deux lignes ternes, sans
      issue. Un écran vide est une invitation à agir : on nomme ce qui
      manque, on explique quand ça se remplira, et on propose l'action
      quand il y en a une.

   Tout passe par les variables --panel-* : un seul jeu de composants sert
   les thèmes clair et sombre des trois panels.
═══════════════════════════════════════════════════════════ */

export function EmptyState({
    icon: Icon,
    title,
    body,
    action,
    compact = false,
}: {
    icon: LucideIcon
    title: string
    body?: string
    action?: { label: string; href: string }
    compact?: boolean
}) {
    // Dessin des maquettes (phase 2 unslop, 08/12) : titre, une ligne, l'action en vert ; pas de tuile colorée.
    return (
        <div className={`text-center ${compact ? 'py-8 px-5' : 'py-12 px-6'}`}>
            <Icon size={20} className="mx-auto mb-3 text-panel-faint" />
            <p className="text-sm font-medium text-panel-heading">{title}</p>
            {body ? (
                <p className="mx-auto mt-1 text-sm text-panel-muted" style={{ maxWidth: '44ch' }}>
                    {body}
                </p>
            ) : null}
            {action ? (
                <Link
                    href={action.href}
                    className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-panel-action px-4 text-sm font-medium text-panel-on-action transition-colors hover:bg-panel-action-hover"
                >
                    {action.label}
                </Link>
            ) : null}
        </div>
    )
}

/** Une ligne de liste en attente. Reprend la forme d'une vraie ligne. */
export function RowSkeleton({ rows = 4 }: { rows?: number }) {
    return (
        <div role="status" aria-label="Chargement en cours" style={{ borderColor: 'var(--panel-divider)' }}>
            {Array.from({ length: rows }).map((_, i) => (
                <div
                    key={i}
                    className="flex items-center gap-4 px-5 py-4 border-b last:border-b-0"
                    style={{ borderColor: 'var(--panel-divider)' }}
                >
                    <Shimmer className="w-8 h-8 rounded-lg shrink-0" />
                    <div className="flex-1 min-w-0 space-y-2">
                        <Shimmer className="h-3 rounded" style={{ width: `${58 - i * 6}%` }} />
                        <Shimmer className="h-2.5 rounded" style={{ width: `${34 - i * 3}%` }} />
                    </div>
                    <Shimmer className="w-16 h-6 rounded-lg shrink-0" />
                </div>
            ))}
        </div>
    )
}

/** Cartes en attente (grilles de statistiques, tuiles de service). */
export function CardSkeleton({ count = 4, height = 116 }: { count?: number; height?: number }) {
    return (
        <>
            {Array.from({ length: count }).map((_, i) => (
                <Shimmer key={i} className="rounded-xl" style={{ height }} />
            ))}
        </>
    )
}

/** Bloc gris animé. L'animation est coupée si l'utilisateur réduit les animations. */
export function Shimmer({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
    return (
        <div
            className={`panel-shimmer ${className}`}
            style={{ background: 'var(--panel-badge-bg)', ...style }}
        />
    )
}
