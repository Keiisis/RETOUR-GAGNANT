// Page rendue côté serveur : le texte de l'admin (page_sections) est dans le
// HTML dès le premier affichage. Mise à jour en moins d'une minute après une
// modification dans l'admin (lib/contenu-page.ts).
import ServiceLanding from '@/components/services/ServiceLanding'
import PermisBooking from '@/components/services/PermisBooking'
import { DEFAULT_PERMIS } from '@/lib/content/permis'
import { T } from '@/lib/translation'
import { contenuService } from '@/lib/contenu-page'

export const revalidate = 60

export default async function PermisConduirePage() {
    return (
        <ServiceLanding
            content={await contenuService('permis-conduire', DEFAULT_PERMIS)}
            slotBeforeFinal={
                <section id="reserver" className="max-w-6xl mx-auto px-5 md:px-8 py-8 scroll-mt-16">
                    <div className="mb-6">
                        <h2 className="font-display text-3xl md:text-4xl font-semibold"><T>Choisir ma catégorie et lancer mon permis</T></h2>
                        <p className="mt-2 text-slate-600"><T>Sélectionnez votre catégorie de permis : le tarif s&apos;affiche, puis réglez en ligne. Notre équipe prend le relais sous 24 h.</T></p>
                    </div>
                    <PermisBooking />
                </section>
            }
        />
    )
}
