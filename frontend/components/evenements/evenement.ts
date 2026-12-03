import { ttcFromHt } from '@/lib/tax'

// Données d'un événement telles que renvoyées par /api/events.
export interface Evenement {
    id: string
    title: string
    slug: string
    description: string
    short_description: string
    location: string
    location_map_url?: string
    start_date: string
    end_date: string
    price_standard: number
    price_vip: number
    currency: string
    max_capacity: number
    max_vip_seats?: number
    status: string
    cover_image_url: string
    category: string
    is_featured: boolean
    event_images: { id: string; url: string; alt_text: string; sort_order: number }[]
}

export const CATEGORIES_EVT = [
    { value: 'conference', label: 'Conférence' },
    { value: 'gala', label: 'Gala' },
    { value: 'workshop', label: 'Atelier' },
    { value: 'networking', label: 'Networking' },
    { value: 'cultural', label: 'Culturel' },
]

export const nomCategorie = (v?: string | null) => CATEGORIES_EVT.find(c => c.value === v)?.label ?? ''

const valide = (d?: string | null) => !!d && !isNaN(new Date(d).getTime())
// Heure du Bénin (lieu des événements) : la page est rendue côté serveur (03/12/2026),
// le fuseau doit être le même sur le serveur et dans le navigateur.
const TZ = 'Africa/Porto-Novo'

export const dateLongue = (d: string) => valide(d) ? new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }) : ''
export const dateCourte = (d: string) => valide(d) ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }) : ''
export const heure = (d?: string | null) => valide(d) ? new Date(d as string).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : ''

// TVA « en sus » : les prix billets sont HORS TAXE en base ; on affiche le TTC,
// cohérent avec le montant réellement payé. Un billet gratuit (0) reste à 0.
export const prixFcfa = (ht: number) => `${new Intl.NumberFormat('fr-FR').format(ttcFromHt(ht, 'XOF'))} FCFA`

/** Terminé : après sa fin, ou après le jour de son début s'il n'a pas d'heure de fin. */
export function estPasse(e: Pick<Evenement, 'start_date' | 'end_date'>, maintenant: number): boolean {
    if (valide(e.end_date)) return new Date(e.end_date).getTime() < maintenant
    if (!valide(e.start_date)) return false
    const fin = new Date(e.start_date)
    fin.setHours(23, 59, 59, 999)
    return fin.getTime() < maintenant
}
