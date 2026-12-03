import type { Metadata } from 'next'
import { Suspense } from 'react'
import ReservationSejours from '@/components/sejours/ReservationSejours'
import { SITE, breadcrumbLd } from '@/lib/seo'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { chargerOffreVente } from '@/lib/sejours-serveur'
import { disponibilites } from '@/lib/sejours'

export const metadata: Metadata = {
    title: 'Séjours & navettes : appartement et navette au Bénin | Retour Gagnant Bénin',
    description: 'Réservez en ligne un appartement meublé et une navette pour les grands rendez-vous du Bénin. Prix et places mis à jour en direct.',
    alternates: { canonical: 'https://www.retourgagnantbenin.bj/services/sejours' },
}

// Données structurées relues toutes les 60 s (prix et places saisis dans l'admin).
export const revalidate = 60

const CHEMIN = '/services/sejours'
const DISPONIBLE = 'https://schema.org/InStock'
const COMPLET = 'https://schema.org/SoldOut'

/**
 * Service + offres (schema.org) construits avec les vraies données de vente :
 * appartements (prix par nuit), options et navettes de chaque occasion
 * ouverte. Aucune offre en ligne : aucune donnée structurée.
 */
async function donneesStructurees(): Promise<object[] | null> {
    try {
        const aujourdhui = new Date().toISOString().slice(0, 10)
        const { data, error } = await db.from('sejour_evenements').select('slug')
            .eq('publie', true).gte('date_fin', aujourdhui).order('date_debut')
        if (error || !data?.length) return null
        const offres: object[] = []
        for (const { slug } of data as { slug: string }[]) {
            const o = await chargerOffreVente(slug)
            if (!o || !o.evenement.publie) continue
            const ev = o.evenement
            const dispo = disponibilites(o.catalogue, o.reservations)
            const commun = { category: ev.titre, priceCurrency: ev.devise, availabilityStarts: ev.date_debut, availabilityEnds: ev.date_fin, areaServed: ev.lieu }
            for (const l of o.catalogue.logements) {
                if (!(l.prix_nuit > 0)) continue
                const libre = Object.values(dispo.logements[l.id] ?? {}).some(n => n > 0)
                offres.push({
                    '@type': 'Offer', ...commun, name: `${l.type}, ${l.site}`,
                    price: l.prix_nuit,
                    priceSpecification: { '@type': 'UnitPriceSpecification', price: l.prix_nuit, priceCurrency: ev.devise, unitText: 'nuit' },
                    availability: libre ? DISPONIBLE : COMPLET,
                    url: `${SITE.base}${CHEMIN}?occasion=${ev.slug}&logement=${encodeURIComponent(l.id)}`,
                })
            }
            for (const x of o.catalogue.options) {
                if (!(x.prix >= 0)) continue
                const reste = dispo.options[x.id]
                offres.push({
                    '@type': 'Offer', ...commun, name: x.libelle,
                    price: x.prix,
                    priceSpecification: { '@type': 'UnitPriceSpecification', price: x.prix, priceCurrency: ev.devise, unitText: x.type === 'navette_jour' ? 'personne et jour' : x.par_personne ? 'personne' : 'réservation' },
                    availability: reste === null || reste === undefined || reste > 0 ? DISPONIBLE : COMPLET,
                    url: `${SITE.base}${CHEMIN}?occasion=${ev.slug}`,
                })
            }
        }
        if (!offres.length) return null
        return [
            {
                '@context': 'https://schema.org',
                '@type': 'Service',
                name: 'Séjours & navettes',
                serviceType: 'Location d’appartements meublés et navettes',
                description: metadata.description,
                provider: { '@type': 'Organization', name: SITE.name, url: SITE.base },
                areaServed: { '@type': 'Country', name: 'Bénin' },
                url: SITE.base + CHEMIN,
                offers: offres,
            },
            breadcrumbLd([['Accueil', '/'], ['Services', '/services'], ['Séjours & navettes', CHEMIN]]),
        ]
    } catch (e) {
        console.error('[sejours/page] données structurées :', e)
        return null
    }
}

/** En-tête rendu côté serveur, affiché pendant le chargement de la réservation. */
function EnTeteServeur() {
    return (
        <section className="border-b border-rg-encre/10 bg-white">
            <div className="mx-auto max-w-6xl px-5 pb-8 pt-10 md:px-8 md:pt-14">
                <h1 className="max-w-3xl text-balance text-[38px] font-semibold leading-[1.05] tracking-[-0.03em] text-rg-encre md:text-[54px]">
                    Votre appartement et votre navette, réservés en ligne
                </h1>
                <p className="mt-4 max-w-2xl text-pretty text-[17px] leading-relaxed text-rg-ardoise md:text-[18px]">
                    Appartements meublés et navettes vers les grands rendez-vous du Bénin. Le prix et les places se mettent à jour à chaque choix.
                </p>
                <noscript>
                    <p className="mt-6 text-[17px] text-rg-encre">La réservation en ligne demande JavaScript. Vous pouvez aussi réserver avec notre équipe depuis la page <a className="font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert active:opacity-80" href="/contact">Contact</a>.</p>
                </noscript>
            </div>
        </section>
    )
}

export default async function SejoursPage() {
    const ld = await donneesStructurees()
    return (
        <main className="min-h-screen bg-white font-geist text-rg-encre">
            {/* Garde contre le défilement horizontal (feuille, tiroir, barre basse), limitée à cette page :
                `clip` ne crée pas de conteneur de défilement, le récapitulatif collant reste collant. */}
            <style>{`/* Hallmark · v2.0.0 · shape: app screen · genre: modern-minimal · theme: custom (RGB, by request) · posture: restrained · nav: en-tête du site, inchangé · footer: pied du site, inchangé · hero: titre et choix de l’occasion · signature: places restantes en Geist Mono */
/* critique: page de réservation ; le calendrier porte l’accent, le reste reste calme */
html,body{overflow-x:clip}`}</style>
            {ld && (
                <script
                    type="application/ld+json"
                    // Texte saisi dans l'admin : « < » échappé pour ne jamais fermer la balise.
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }}
                />
            )}
            <Suspense fallback={<EnTeteServeur />}>
                <ReservationSejours />
            </Suspense>
        </main>
    )
}
