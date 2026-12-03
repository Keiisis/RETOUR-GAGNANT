/**
 * Service « Récap de dossier MyAfroOrigins ».
 *
 * Même gabarit que les autres services (logement, business, permis…) :
 * `ServiceLanding` porte le hero, les piliers, le déroulé et la FAQ, et le
 * contenu reste surchargeable depuis l'admin via
 * page_sections(page='recap-myafroorigins', section_key='page_content').
 *
 * La page avait d'abord été écrite sur mesure : elle rendait bien, mais elle
 * sortait du gabarit — pas d'icône du service, pas d'édition en admin. Le
 * formulaire de dépôt s'insère donc dans le gabarit via `slotBeforeFinal`,
 * comme la réservation du permis.
 */
import ServiceLanding from '@/components/services/ServiceLanding'
import LienGuide from '@/components/nationalite/LienGuide'
import RecapMyafroForm from '@/components/services/RecapMyafroForm'
import { DEFAULT_RECAP_MYAFRO } from '@/lib/content/recapMyafro'
import { contenuService } from '@/lib/contenu-page'

// Page rendue côté serveur : le texte de l'admin (page_sections) est dans le
// HTML dès le premier affichage. Mise à jour en moins d'une minute après une
// modification dans l'admin (lib/contenu-page.ts).
export const revalidate = 60

export default async function RecapMyafroOriginsPage() {
    const c = await contenuService('recap-myafroorigins', DEFAULT_RECAP_MYAFRO)
    return <ServiceLanding content={c} slotAfterFeatures={<LienGuide />} slotBeforeFinal={<RecapMyafroForm />} />
}
