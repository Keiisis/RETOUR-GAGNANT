// Logique pure de l'agenda de rendez-vous (page /rendez-vous, encart de /contact).
// Les heures des créneaux sont celles de Cotonou (UTC+1, sans heure d'été).

import { RDV_SERVICES, serviceSlugToLabel } from '@/lib/constants/rdv-services'

export interface Creneau { heure: string; restant: number }
export interface Jour { date: string; ferme: boolean; motif?: string; slots: Creneau[] }

/** Valeurs envoyées à l'API (inchangées) ; seuls les libellés affichés sont nouveaux. */
export const MODES = [
    { id: 'Appel WhatsApp', libelle: 'Appel WhatsApp' },
    { id: 'Appel Téléphonique', libelle: 'Appel téléphonique' },
    { id: 'Visio (Google Meet)', libelle: 'Visio (Google Meet)' },
    { id: 'Présentiel (Cotonou)', libelle: 'Au bureau, à Cotonou' },
] as const

export const MODE_BUREAU = 'Présentiel (Cotonou)'

/** Plages larges historiques, utilisées quand les créneaux ne se chargent pas. */
export const PLAGES = ['Matin (09h-13h)', 'Après-midi (14h-17h)'] as const

/** Le téléphone est obligatoire pour un appel (WhatsApp ou téléphone). */
export function telephoneObligatoire(mode: string): boolean {
    return mode === 'Appel WhatsApp' || mode === 'Appel Téléphonique'
}

/** Date du jour à Cotonou, « YYYY-MM-DD ». */
export function dateCotonou(maintenant: Date): string {
    return new Date(maintenant.getTime() + 3_600_000).toISOString().slice(0, 10)
}

/** « YYYY-MM-DD » + n jours, sans dérive de fuseau. */
export function ajouterJours(dateISO: string, n: number): string {
    const [y, m, d] = dateISO.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** Jours ouverts sans créneaux précis (repli quand l'API ne répond pas). */
export function joursSansCreneaux(from: string, n: number): Jour[] {
    return Array.from({ length: n }, (_, i) => ({ date: ajouterJours(from, i), ferme: false, slots: [] }))
}

/** Créneaux du matin (avant 13 h) et de l'après-midi. */
export function periodes(slots: Creneau[]): { matin: Creneau[]; apresMidi: Creneau[] } {
    return {
        matin: slots.filter(s => s.heure < '13:00'),
        apresMidi: slots.filter(s => s.heure >= '13:00'),
    }
}

/** Les n premiers créneaux libres, dans l'ordre des jours. */
export function prochainsCreneaux(jours: Jour[], n: number): { date: string; heure: string }[] {
    return jours.flatMap(j => (j.ferme ? [] : j.slots.map(s => ({ date: j.date, heure: s.heure })))).slice(0, n)
}

/**
 * Heure locale du visiteur pour un créneau donné à Cotonou.
 * null si c'est la même heure le même jour, ou si le fuseau est inconnu.
 * decalage : -1 la veille, 1 le lendemain.
 */
export function heureChezVous(dateISO: string, heure: string, timeZone: string): { heure: string; decalage: -1 | 0 | 1 } | null {
    const [y, m, d] = dateISO.split('-').map(Number)
    const [H, M] = heure.split(':').map(Number)
    const instant = new Date(Date.UTC(y, m - 1, d, H - 1, M))
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).formatToParts(instant)
        const part = (type: string) => parts.find(p => p.type === type)?.value ?? ''
        const local = `${part('hour')}:${part('minute')}`
        const jourLocal = `${part('year')}-${part('month')}-${part('day')}`
        if (local === heure && jourLocal === dateISO) return null
        return { heure: local, decalage: jourLocal < dateISO ? -1 : jourLocal > dateISO ? 1 : 0 }
    } catch {
        return null
    }
}

/**
 * Sujet repris de l'URL (?sujet= ou ?service=) : slug exact, alias connu,
 * ou slug court (« nationalite » → « nationalite-beninoise »).
 */
export function sujetDepuisParam(param: string | null | undefined): string | null {
    if (!param) return null
    const cle = param.toLowerCase().trim()
    return serviceSlugToLabel(cle) ?? RDV_SERVICES.find(s => s.slug.startsWith(`${cle}-`))?.label ?? null
}
