'use client'

// ══════════════════════════════════════════════════════════════
//  Retours d'action des panneaux (phase 2 unslop, 08/12).
//
//  • annoncer(texte) : message discret en bas à droite, avec « Annuler »
//    quand l'action est réversible. Remplace les fenêtres d’alerte du navigateur.
//  • confirmer(question) : fenêtre de confirmation du site (dialog modal,
//    Échap = annuler). Remplace la confirmation du navigateur ; renvoie une promesse.
//
//  Fonctions de module (pas de contexte) : appelables depuis n'importe quel
//  gestionnaire d'un panneau. <Retours /> est monté par chaque coquille.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { PCroix } from './pictos'

type Ton = 'ok' | 'erreur' | 'info'
interface Message { id: number; texte: string; detail?: string; ton: Ton; annuler?: () => void }
interface Question { titre: string; texte?: string; bouton?: string; danger?: boolean }
interface Demande extends Required<Omit<Question, 'texte'>> { id: number; texte?: string; resoudre: (ok: boolean) => void }
interface Etat { messages: Message[]; demande: Demande | null }

let etat: Etat = { messages: [], demande: null }
let compteur = 0
const ecouteurs = new Set<() => void>()
const publier = (suite: Etat) => { etat = suite; ecouteurs.forEach(f => f()) }
const abonner = (f: () => void) => { ecouteurs.add(f); return () => { ecouteurs.delete(f) } }
const lire = () => etat
const VIDE: Etat = { messages: [], demande: null }

/** Le ton se lit dans le texte quand l'appelant ne le précise pas (anciennes alertes du navigateur). */
const TON_ERREUR = /erreur|échec|echec|impossible|invalide|refus|introuvable|non autoris|manquant|requis|obligatoire|veuillez|n['’]a pas pu|trop (grand|lourd|volumineux)/i
const ACTION_DANGER = /supprim|effac|retir|révoqu|revoqu|désactiv|desactiv|bloqu|annuler (la|le|ce|cette)|vider|réinitialis/i

export function fermerMessage(id: number) {
    if (!etat.messages.some(m => m.id === id)) return
    publier({ ...etat, messages: etat.messages.filter(m => m.id !== id) })
}

export function annoncer(texte: unknown, options: { ton?: Ton; detail?: string; annuler?: () => void; duree?: number } = {}) {
    const brut = String(texte ?? '').trim()
    // Les anciens messages commençaient souvent par un émoji ou un symbole : on les retire.
    const t = brut.replace(/^[\p{Extended_Pictographic}✅❌⚠️✓✗\s]+/u, '')
    const id = ++compteur
    const ton = options.ton ?? (TON_ERREUR.test(t) ? 'erreur' : 'ok')
    publier({ ...etat, messages: [...etat.messages.slice(-2), { id, texte: t, detail: options.detail, ton, annuler: options.annuler }] })
    const duree = options.duree ?? (ton === 'erreur' || options.annuler ? 8000 : 5000)
    setTimeout(() => fermerMessage(id), duree)
    return id
}

export function confirmer(question: string | Question): Promise<boolean> {
    const q: Question = typeof question === 'string' ? { titre: question } : question
    return new Promise(resoudre => {
        etat.demande?.resoudre(false)
        publier({
            ...etat,
            demande: {
                id: ++compteur,
                titre: q.titre.trim(),
                texte: q.texte,
                bouton: q.bouton ?? (ACTION_DANGER.test(q.titre) ? 'Confirmer la suppression' : 'Confirmer'),
                danger: q.danger ?? ACTION_DANGER.test(q.titre),
                resoudre,
            },
        })
    })
}

function repondre(ok: boolean) {
    const d = etat.demande
    if (!d) return
    publier({ ...etat, demande: null })
    d.resoudre(ok)
}

const POINT: Record<Ton, string> = {
    ok: 'bg-panel-ok',
    erreur: 'bg-panel-point-retard',
    info: 'shadow-[inset_0_0_0_1.5px_var(--panel-text-faint)]',
}

export function Retours() {
    const { messages, demande } = useSyncExternalStore(abonner, lire, () => VIDE)
    const refDialogue = useRef<HTMLDialogElement>(null)

    useEffect(() => {
        const d = refDialogue.current
        if (!d) return
        if (demande && !d.open) d.showModal()
        if (!demande && d.open) d.close()
    }, [demande])

    return (
        <>
            <div
                aria-live="polite"
                className="pointer-events-none fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[300] grid gap-2 md:inset-x-auto md:bottom-6 md:right-6 md:w-[400px]"
            >
                {messages.map(m => (
                    <div
                        key={m.id}
                        role={m.ton === 'erreur' ? 'alert' : 'status'}
                        className="pointer-events-auto flex items-start gap-3 rounded-xl border border-panel-border-strong bg-panel-surface py-3 pl-4 pr-3 text-sm text-panel-text shadow-[var(--panel-ombre)]"
                    >
                        <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${POINT[m.ton]}`} />
                        <span className="min-w-0 flex-1">
                            <span className="block whitespace-pre-line font-medium text-panel-heading">{m.texte}</span>
                            {m.detail && <span className="mt-0.5 block text-[13px] text-panel-muted">{m.detail}</span>}
                        </span>
                        {m.annuler ? (
                            <button
                                type="button"
                                onClick={() => { m.annuler?.(); fermerMessage(m.id) }}
                                className="h-7 shrink-0 rounded-md px-2 text-[13px] font-medium text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading"
                            >
                                Annuler
                            </button>
                        ) : (
                            <button
                                type="button"
                                aria-label="Fermer le message"
                                onClick={() => fermerMessage(m.id)}
                                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-panel-faint transition-colors hover:bg-panel-hover hover:text-panel-heading"
                            >
                                <PCroix />
                            </button>
                        )}
                    </div>
                ))}
            </div>

            <dialog
                ref={refDialogue}
                aria-labelledby="panel-confirmation-titre"
                onCancel={e => { e.preventDefault(); repondre(false) }}
                onClick={e => { if (e.target === e.currentTarget) repondre(false) }}
                className="m-auto w-[calc(100%-2rem)] max-w-[440px] rounded-xl border border-panel-border-strong bg-panel-surface p-0 text-panel-text shadow-[var(--panel-ombre)] backdrop:bg-[var(--panel-overlay)]"
            >
                {demande && (
                    <div className="p-5">
                        <h2 id="panel-confirmation-titre" className="whitespace-pre-line text-[15px] font-medium leading-5 text-panel-heading">{demande.titre}</h2>
                        {demande.texte && <p className="mt-2 text-sm text-panel-muted">{demande.texte}</p>}
                        <div className="mt-5 flex flex-wrap justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => repondre(false)}
                                className="h-9 rounded-lg border border-panel-border-strong bg-panel-surface px-4 text-sm font-medium text-panel-heading transition-colors hover:bg-panel-hover"
                            >
                                Annuler
                            </button>
                            <button
                                type="button"
                                autoFocus
                                onClick={() => repondre(true)}
                                className={`h-9 rounded-lg px-4 text-sm font-medium text-panel-on-action transition-colors ${demande.danger ? 'bg-[var(--panel-danger)] hover:opacity-90' : 'bg-panel-action hover:bg-panel-action-hover'}`}
                            >
                                {demande.bouton}
                            </button>
                        </div>
                    </div>
                )}
            </dialog>
        </>
    )
}
