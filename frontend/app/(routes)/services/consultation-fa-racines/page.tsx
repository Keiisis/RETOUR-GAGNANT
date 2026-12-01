// Page rendue côté serveur : le texte de l'admin (page_sections) est dans le
// HTML dès le premier affichage. Mise à jour en moins d'une minute après une
// modification dans l'admin (lib/contenu-page.ts).
import ServiceLanding from '@/components/services/ServiceLanding'
import FaConsultationBooking from '@/components/services/FaConsultationBooking'
import FaPriestsDirectory from '@/components/services/FaPriestsDirectory'
import { DEFAULT_FA } from '@/lib/content/fa'
import { T } from '@/lib/translation'
import { contenuService } from '@/lib/contenu-page'
import { lireServices } from '@/lib/services-catalogue'

export const revalidate = 60

// Tarifs de repli (décision : 550 € présentiel / 780 € visio affichés directement).
const FALLBACK_FA_OPTIONS = [
    { label: 'Consultation en Présentiel : accueil, RDV avec le prêtre Fa, aide, hôtel, change', price: '550 €' },
    { label: 'Consultation en Visio : assistance et veille à distance de bout en bout', price: '780 €' },
]

export default async function ConsultationFaPage() {
    const [c, services] = await Promise.all([contenuService('consultation-fa-racines', DEFAULT_FA), lireServices()])
    // Tarifs saisis dans l'admin (services.pricing_options), sinon repli.
    const saisis = services.find(s => s.slug === 'consultation-fa-racines')?.pricing_options
    const options = Array.isArray(saisis) && saisis.length ? (saisis as typeof FALLBACK_FA_OPTIONS) : FALLBACK_FA_OPTIONS
    return (
        <ServiceLanding
            content={c}
            slotAfterFeatures={<div className="max-w-6xl mx-auto px-5 md:px-8 pt-2"><FaPriestsDirectory /></div>}
            slotBeforeFinal={
                <section id="reserver" className="max-w-6xl mx-auto px-5 md:px-8 py-8 scroll-mt-16">
                    <div className="mb-6">
                        <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Réserver votre consultation</T></h2>
                    </div>
                    <FaConsultationBooking options={options} />
                </section>
            }
        />
    )
}
