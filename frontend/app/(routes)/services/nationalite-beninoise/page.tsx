// Page rendue côté serveur : le texte de l'admin (page_sections, page
// « nationalite-vip ») est dans le HTML dès le premier affichage. Mise à jour
// en moins d'une minute après une modification dans l'admin (lib/contenu-page.ts).
import NationaliteBeninoise from './NationaliteBeninoise'
import { DEFAULT_NATIONALITE_VIP, type NationaliteVipContent } from '@/lib/content/nationaliteVip'
import { lireContenuPage } from '@/lib/contenu-page'

export const revalidate = 60

export default async function NationaliteVipPage() {
    const admin = await lireContenuPage<NationaliteVipContent>('nationalite-vip')
    return <NationaliteBeninoise contenu={{ ...DEFAULT_NATIONALITE_VIP, ...(admin ?? {}) }} />
}
