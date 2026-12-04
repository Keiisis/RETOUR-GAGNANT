'use client'

// ══════════════════════════════════════════════════════════════
//  Séjours & navettes : petites pièces partagées (compteur, montant qui
//  compte, devise d'affichage, étapes, pictos d'équipement, dates).
//
//  Règles d'écran (passe Unslop UI du 02/12/2026) : une rampe de neutres
//  (encre #0d1a12), trois rôles de texte (encre, ardoise, encre 65 %),
//  un seul accent (vert du drapeau) pour l'action et la sélection ;
//  rayons : boutons d'action en pilule, contrôles 8-12 px, cartes 16 px.
//  Mouvement : transform et opacity seulement, une courbe.
// ══════════════════════════════════════════════════════════════

import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentType } from 'react'
import { animate, useReducedMotion } from 'framer-motion'
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { useTranslation } from '@/lib/translation'
import { asCurrency, convertCurrency, formatPrice, refreshRates, type CurrencyCode } from '@/lib/currency'
import {
    Accessible, Bain, Balcon, Bouclier, Canape, Coche, Eclair, Ecran, Flocon, Goutte, LaveLinge, Linge, Lit, Marmite, Moins, Plus, Point, Prise,
    Siege, Valise, Voiture, Wifi,
} from '@/components/ui/pictos'

export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
export const EASE = [0.22, 1, 0.36, 1] as const
// hover:bg-white : la règle de base « select:hover » (globals.css, fond sombre du site) l'emportait sur bg-white.
export const CHAMP = 'h-12 w-full rounded-xl border border-rg-encre/40 bg-white px-4 text-[16px] text-rg-encre placeholder:text-rg-encre/65 transition-colors hover:border-rg-encre/70 hover:bg-white focus:border-rg-vert focus:outline-none focus:ring-2 focus:ring-rg-vert/25 aria-[invalid=true]:border-rg-rouge'
/** Bouton d'action principal : pilule verte, lisible désactivé. */
export const BOUTON = `inline-flex h-12 items-center justify-center gap-2 rounded-full bg-rg-vert px-6 text-[16px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-rg-vert-fonce active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-rg-encre/[0.07] disabled:text-rg-encre/60 disabled:active:scale-100 motion-reduce:active:scale-100 ${FOCUS}`
/** Bouton secondaire : contour encre. */
export const BOUTON_2 = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-rg-encre/25 bg-white px-5 text-[15px] font-semibold text-rg-encre transition-[background-color,border-color,transform] duration-150 hover:border-rg-encre/60 active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`

// ─── Langue : dates ───────────────────────────────────────────

const LOCALES: Record<string, string> = { fr: 'fr-FR', en: 'en-US', es: 'es-ES', pt: 'pt-BR', cr: 'fr-FR', ht: 'fr-FR' }

/** Formats de date dans la langue du visiteur (dates ISO lues en UTC). */
export function useDates() {
    const { lang } = useTranslation()
    return useMemo(() => formatsDates(LOCALES[lang] ?? 'fr-FR'), [lang])
}

function formatsDates(locale: string) {
    const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { ...o, timeZone: 'UTC' })
    return {
        locale,
        court: (iso: string) => f(iso, { weekday: 'short', day: 'numeric', month: 'short' }),
        /** « jeu. 7 » (sans le mois), « 7 janv. » (sans le jour de la semaine), « 7 » : pour « jeu. 7 et ven. 8 janv. ». */
        jourCourt: (iso: string) => f(iso, { weekday: 'short', day: 'numeric' }),
        jourMoisCourt: (iso: string) => f(iso, { day: 'numeric', month: 'short' }),
        numero: (iso: string) => f(iso, { day: 'numeric' }),
        long: (iso: string) => f(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        jourMois: (iso: string) => f(iso, { day: 'numeric', month: 'long' }),
        mois: (cle: string) => f(`${cle}-01`, { month: 'long', year: 'numeric' }),
        joursSemaine: () => ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']
            .map(d => ({ court: f(d, { weekday: 'narrow' }), long: f(d, { weekday: 'long' }) })),
    }
}

// ─── Devise d'affichage (indicative ; on paie dans la devise de l'offre) ──

interface EtatDevise { devise: CurrencyCode | ''; taux: number; choisir: (d: CurrencyCode) => void }
const useDeviseSejour = create<EtatDevise>()(persist(
    set => ({ devise: '', taux: 0, choisir: devise => set({ devise }) }),
    { name: 'rgb-sejours-devise', storage: createJSONStorage(() => localStorage), partialize: s => ({ devise: s.devise }) },
))
let tauxCharges: Promise<void> | null = null

/** Montants dans la devise choisie par le visiteur, convertis depuis la devise de l'offre. */
export function useMontants(deviseOffre: string) {
    const base = asCurrency(deviseOffre)
    const options = [...new Set<CurrencyCode>([base, 'XOF', 'EUR', 'USD'])]
    const memorisee = useDeviseSejour(s => s.devise)
    const choisir = useDeviseSejour(s => s.choisir)
    useDeviseSejour(s => s.taux)
    useEffect(() => {
        tauxCharges ??= refreshRates().then(() => { useDeviseSejour.setState(s => ({ taux: s.taux + 1 })) })
    }, [])
    const devise = memorisee && options.includes(memorisee) ? memorisee : base
    const convertir = (n: number) => (devise === base ? n : convertCurrency(n, base, devise))
    return {
        base,
        devise,
        options,
        choisir,
        indicatif: devise !== base,
        /** Montant dans la devise d'affichage. */
        m: (n: number) => formatPrice(convertir(n), devise),
        /** Montant dans la devise de paiement (celle de l'offre). */
        reel: (n: number) => formatPrice(n, base),
        /** Montant court pour une case de calendrier (« 15 k »). */
        court: (n: number) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(convertir(n)),
        convertir,
    }
}

const NOMS_DEVISE: Record<CurrencyCode, string> = { XOF: 'FCFA', EUR: '€', USD: '$', GBP: '£', HTG: 'HTG' }

/** Bascule FCFA / € / $ (boutons à état, hors de tout fieldset). */
export function ChoixDevise({ montants }: { montants: ReturnType<typeof useMontants> }) {
    const { t } = useTranslation()
    return (
        <div role="group" aria-label={t('Devise d’affichage des prix')} className="inline-flex rounded-xl border border-rg-encre/15 bg-white p-1">
            {montants.options.map(o => (
                <button key={o} type="button" aria-pressed={o === montants.devise} onClick={() => montants.choisir(o)}
                    className={`min-h-11 min-w-12 rounded-lg px-3 text-[15px] font-medium transition-colors duration-150 ${FOCUS} ${o === montants.devise ? 'bg-rg-encre text-white' : 'text-rg-ardoise hover:text-rg-encre'}`}>
                    {NOMS_DEVISE[o]}
                </button>
            ))}
        </div>
    )
}

// ─── Montant qui compte jusqu'à sa nouvelle valeur ────────────

/**
 * Le chiffre visible défile jusqu'à la nouvelle valeur (transform-free :
 * seul le texte change, chiffres tabulaires). React n'écrit jamais dans
 * ce nœud : l'effet le remplit, ce qui évite tout conflit de rendu.
 * À coupler avec la valeur finale en texte lisible par les lecteurs d'écran.
 */
export function MontantAnime({ valeur, format, className = '' }: { valeur: number; format: (n: number) => string; className?: string }) {
    const ref = useRef<HTMLSpanElement>(null)
    const precedent = useRef<number | null>(null)
    const fmt = useRef(format)
    const reduit = useReducedMotion()
    // Texte final : relance l'effet si la devise change sans que la valeur change.
    const texte = format(valeur)
    useLayoutEffect(() => { fmt.current = format })
    useLayoutEffect(() => {
        const el = ref.current
        if (!el) return
        const depart = precedent.current
        precedent.current = valeur
        if (depart === null || reduit || depart === valeur) {
            el.textContent = texte
            return
        }
        const c = animate(depart, valeur, {
            duration: 0.5, ease: EASE,
            onUpdate: v => { el.textContent = fmt.current(Math.round(v)) },
            onComplete: () => { el.textContent = fmt.current(valeur) },
        })
        return () => { c.stop(); el.textContent = fmt.current(valeur) }
    }, [valeur, texte, reduit])
    return <span ref={ref} aria-hidden className={`tabular-nums ${className}`} />
}

// ─── Compteur de voyageurs ────────────────────────────────────

export function Compteur({ valeur, min = 1, max = 20, onChange, libelle }: { valeur: number; min?: number; max?: number; onChange: (n: number) => void; libelle: string }) {
    const bouton = `flex h-11 w-11 items-center justify-center rounded-full border border-rg-encre/25 text-rg-encre transition-[border-color,transform] duration-150 hover:border-rg-encre active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 motion-reduce:active:scale-100 ${FOCUS}`
    return (
        <div className="flex items-center gap-1" role="group" aria-label={libelle}>
            <button type="button" onClick={() => onChange(Math.max(min, valeur - 1))} disabled={valeur <= min} aria-label={`${libelle} : moins`} className={bouton}><Moins taille={16} /></button>
            <span className="w-10 text-center text-[17px] font-semibold tabular-nums text-rg-encre" aria-live="polite">{valeur}</span>
            <button type="button" onClick={() => onChange(Math.min(max, valeur + 1))} disabled={valeur >= max} aria-label={`${libelle} : plus`} className={bouton}><Plus taille={16} /></button>
        </div>
    )
}

// ─── Étapes du parcours ───────────────────────────────────────

export type Etape = 'choix' | 'coordonnees' | 'paiement'

export function Etapes({ etape, payant, onAller }: { etape: Etape; payant: boolean; onAller: (e: Etape) => void }) {
    const { t } = useTranslation()
    const liste: [Etape, string][] = [['choix', t('Choix')], ['coordonnees', t('Coordonnées')], ['paiement', payant ? t('Paiement') : t('Pré-réservation')]]
    const rang = liste.findIndex(([e]) => e === etape)
    return (
        <nav aria-label={t('Étapes de la réservation')}>
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {liste.map(([e, lib], i) => {
                    const faite = i < rang
                    const courante = i === rang
                    const contenu = (
                        <>
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums transition-colors duration-300 ${courante ? 'bg-rg-encre text-white' : faite ? 'bg-rg-vert text-white' : 'border border-rg-encre/25 text-rg-encre/65'}`}>
                                {faite ? <Coche taille={14} /> : i + 1}
                            </span>
                            {/* Téléphone : seul le nom de l'étape en cours s'affiche (les trois tiennent sur une ligne) ; les autres restent lus. */}
                            <span className={courante ? 'font-semibold text-rg-encre' : 'sr-only text-rg-ardoise sm:not-sr-only'}>{lib}</span>
                        </>
                    )
                    return (
                        <li key={e} className="flex items-center gap-2" aria-current={courante ? 'step' : undefined}>
                            {faite
                                ? <button type="button" onClick={() => onAller(e)} className={`flex min-h-11 min-w-11 items-center gap-2 rounded-lg pr-2 text-[15px] underline-offset-4 hover:underline ${FOCUS}`}>{contenu}<span className="sr-only"> ({t('modifier')})</span></button>
                                : <span className="flex min-h-11 items-center gap-2 text-[15px]">{contenu}</span>}
                            {i < liste.length - 1 && <span aria-hidden className="h-px w-6 bg-rg-encre/20 sm:w-10" />}
                        </li>
                    )
                })}
            </ol>
        </nav>
    )
}

// ─── Équipements : picto au trait selon le libellé saisi ──────
// Les libellés sont libres (saisis dans l'admin, sans limite) : un libellé
// connu reçoit son picto, tout autre un point neutre. L'ordre compte
// (« Eau chaude » avant « Eau à bord », « Lave-linge » avant « Linge »).

const PICTOS: [RegExp, ComponentType<{ taille?: number; className?: string }>][] = [
    [/wi-?fi|internet/i, Wifi],
    [/clim/i, Flocon],
    [/cuisin|frigo|réfrig/i, Marmite],
    [/parking|garage|voiture/i, Voiture],
    [/t[ée]l[ée]|tv|canal/i, Ecran],
    [/usb|prise/i, Prise],
    [/groupe|[ée]lectr|courant|solaire/i, Eclair],
    [/s[ée]curit|gardien|vigile/i, Bouclier],
    [/salle de bain|douche|eau chaude/i, Bain],
    [/eau|boisson/i, Goutte],
    [/lave-?linge|machine à laver|laverie/i, LaveLinge],
    [/linge|draps|serviette/i, Linge],
    [/meubl|canap|salon/i, Canape],
    [/balcon|terrasse/i, Balcon],
    [/soute|bagage|valise/i, Valise],
    [/si[èe]ge|inclin/i, Siege],
    [/pmr|fauteuil|accessib|handicap|mobilité/i, Accessible],
    [/\blit\b|lits|chambre/i, Lit],
]
export const pictoEquipement = (nom: string) => PICTOS.find(([re]) => re.test(nom))?.[1] ?? Point
