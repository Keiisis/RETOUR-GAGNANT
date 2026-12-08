'use client'

// ══════════════════════════════════════════════════════════════
//  Tableaux des panneaux (phase 2 unslop, 08/12) : tri par colonne
//  (aria-sort), pagination au-delà de 50 lignes, dessin de la maquette B
//  (lignes de 52 px, en-têtes en casse de phrase, chiffres en mono).
//  Sur téléphone, CartesTableaux transforme toujours le tableau en cartes.
// ══════════════════════════════════════════════════════════════

import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PChevron, PTri } from './pictos'

export type Sens = 'asc' | 'desc'
export interface Tri { cle: string; sens: Sens }
type Valeur = string | number | boolean | null | undefined | Date

const comparer = (a: Valeur, b: Valeur): number => {
    if (a == null || a === '') return b == null || b === '' ? 0 : 1
    if (b == null || b === '') return -1
    if (a instanceof Date || b instanceof Date) return +new Date(a as Date) - +new Date(b as Date)
    if (typeof a === 'number' && typeof b === 'number') return a - b
    return String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' })
}

/** Tri d'une liste par une des clés données. Les valeurs vides vont toujours à la fin. */
export function useTri<T>(lignes: T[], cles: Record<string, (l: T) => Valeur>, initial: Tri | null = null) {
    const [tri, setTri] = useState<Tri | null>(initial)
    const lire = tri ? cles[tri.cle] : undefined
    const triees = lire
        ? [...lignes].sort((a, b) => {
            const va = lire(a), vb = lire(b)
            const vide = (v: Valeur) => v == null || v === ''
            if (vide(va) || vide(vb)) return comparer(va, vb)
            return tri!.sens === 'asc' ? comparer(va, vb) : -comparer(va, vb)
        })
        : lignes
    const trier = (cle: string) => setTri(t => (t?.cle === cle ? { cle, sens: t.sens === 'asc' ? 'desc' : 'asc' } : { cle, sens: 'asc' }))
    return { triees, tri, trier }
}

/** En-tête de colonne triable. */
export function ThTri({ cle, tri, trier, children, className, droite = false }: {
    cle: string
    tri: Tri | null
    trier: (cle: string) => void
    children: ReactNode
    className?: string
    droite?: boolean
}) {
    const actif = tri?.cle === cle
    return (
        <th
            scope="col"
            aria-sort={actif ? (tri!.sens === 'asc' ? 'ascending' : 'descending') : 'none'}
            className={cn(classesTableau.th, droite && 'text-right', className)}
        >
            <button type="button" onClick={() => trier(cle)}
                className={cn('inline-flex items-center gap-1 rounded transition-colors hover:text-panel-heading', actif && 'text-panel-heading')}>
                {children}
                {actif ? <PTri taille={12} className={tri!.sens === 'desc' ? '' : 'rotate-180'} /> : null}
            </button>
        </th>
    )
}

export const classesTableau = {
    table: 'w-full border-collapse text-sm',
    th: 'h-9 whitespace-nowrap border-b border-panel-border px-3 text-left text-[13px] font-normal text-panel-faint',
    td: 'h-[52px] border-b border-panel-border px-3 align-middle',
    tr: 'transition-colors hover:bg-panel-hover',
    nombre: 'text-right font-mono tabular-nums',
}

/** Découpe une liste en pages (50 lignes par défaut). */
export function usePagination<T>(lignes: T[], parPage = 50) {
    const [page, setPage] = useState(1)
    const pages = Math.max(1, Math.ceil(lignes.length / parPage))
    const courante = Math.min(page, pages)
    return {
        visibles: lignes.slice((courante - 1) * parPage, courante * parPage),
        page: courante,
        pages,
        setPage,
    }
}

/** Pied de tableau : nombre de lignes, page courante, précédente / suivante. */
export function PiedTableau({ resume, page, pages, setPage }: {
    resume: ReactNode
    page: number
    pages: number
    setPage: (p: number) => void
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] text-panel-faint">
            <span>{resume}</span>
            <span className="flex items-center gap-2">
                <span>Page {page} sur {pages}</span>
                {pages > 1 ? (
                    <>
                        <button type="button" aria-label="Page précédente" disabled={page <= 1} onClick={() => setPage(page - 1)}
                            className="grid h-7 w-7 place-items-center rounded-md text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading disabled:opacity-40">
                            <PChevron className="rotate-90" />
                        </button>
                        <button type="button" aria-label="Page suivante" disabled={page >= pages} onClick={() => setPage(page + 1)}
                            className="grid h-7 w-7 place-items-center rounded-md text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading disabled:opacity-40">
                            <PChevron className="-rotate-90" />
                        </button>
                    </>
                ) : null}
            </span>
        </div>
    )
}
