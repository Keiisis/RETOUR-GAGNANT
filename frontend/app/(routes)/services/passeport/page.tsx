// Page rendue côté serveur : le texte de l'admin (page_sections) est dans le
// HTML dès le premier affichage. Mise à jour en moins d'une minute après une
// modification dans l'admin (lib/contenu-page.ts).
import ServiceLanding from '@/components/services/ServiceLanding'
import LienGuide from '@/components/nationalite/LienGuide'
import { DEFAULT_PASSEPORT } from '@/lib/content/passeport'
import { contenuService } from '@/lib/contenu-page'

export const revalidate = 60

export default async function PasseportPage() {
    return <ServiceLanding content={await contenuService('passeport', DEFAULT_PASSEPORT)} slotAfterFeatures={<LienGuide />} />
}
