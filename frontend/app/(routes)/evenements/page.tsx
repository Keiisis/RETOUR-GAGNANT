// Événements lus CÔTÉ SERVEUR (03/12/2026) : présents dans le HTML, plus
// d'indicateur de chargement. Même requête que GET /api/events (publiés seulement).
import Evenements from './Evenements'
import { supabaseServeur } from '@/lib/supabase-serveur'
import { estPasse, type Evenement } from '@/components/evenements/evenement'

export const revalidate = 60

async function lireEvenements() {
    let tous: Evenement[] = []
    try {
        const { data } = await supabaseServeur
            .from('events')
            .select('*, event_images(id, url, alt_text, sort_order)')
            .eq('status', 'published')
            .order('start_date', { ascending: true })
        tous = (data ?? []) as Evenement[]
    } catch {
        // Base injoignable : état vide.
    }
    const maintenant = Date.now()
    return {
        aVenir: tous.filter(e => !estPasse(e, maintenant)),
        // Requête triée par date croissante : le plus récent d'abord ici.
        passes: tous.filter(e => estPasse(e, maintenant)).reverse(),
    }
}

export default async function EvenementsPage() {
    const { aVenir, passes } = await lireEvenements()
    return <Evenements aVenir={aVenir} passes={passes} />
}
