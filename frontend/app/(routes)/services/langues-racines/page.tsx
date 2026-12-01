// Page rendue côté serveur : le texte de l'admin (page_sections) est dans le
// HTML dès le premier affichage. Mise à jour en moins d'une minute après une
// modification dans l'admin (lib/contenu-page.ts).
import ServiceLanding from '@/components/services/ServiceLanding'
import LanguesRacinesChoice from '@/components/services/LanguesRacinesChoice'
import { DEFAULT_LANGUES } from '@/lib/content/langues'
import { T } from '@/lib/translation'
import { contenuService } from '@/lib/contenu-page'

export const revalidate = 60

export default async function LanguesRacinesPage() {
    return (
        <ServiceLanding
            content={await contenuService('langues-racines', DEFAULT_LANGUES)}
            slotBeforeFinal={
                <section id="choisir" className="max-w-6xl mx-auto px-5 md:px-8 py-8 scroll-mt-16">
                    <div className="mb-6">
                        <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Choisissez votre format d&apos;apprentissage</T></h2>
                    </div>
                    <LanguesRacinesChoice />
                </section>
            }
        />
    )
}
