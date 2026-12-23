import type { Metadata } from 'next'
import { T } from '@/lib/translation'

export const metadata: Metadata = {
    title: { absolute: 'Mentions Légales | Retour Gagnant Bénin' },
    alternates: { canonical: '/mentions-legales' },
    description: 'Mentions légales du site Retour Gagnant Bénin : informations sur l\'éditeur, l\'hébergeur et les conditions d\'utilisation.',
}

export default function MentionsLegalesPage() {
    return (
        <div className="bg-white font-geist text-rg-encre">
            <section className="border-b border-slate-100 py-14 md:py-20">
                <div className="mx-auto max-w-3xl px-5 md:px-8">
                    <h1 className="font-display text-4xl md:text-5xl font-semibold mb-4 tracking-[-0.02em] text-rg-encre"><T>Mentions légales</T></h1>
                    <p className="max-w-xl text-[17px] text-slate-600"><T>Informations légales relatives au site retourgagnantbenin.bj</T></p>
                </div>
            </section>

            <div className="mx-auto max-w-3xl px-5 py-12 md:px-8 md:py-16">
                <div className="space-y-10">

                    <section>
                        <h2 className="mb-4 font-display text-2xl font-semibold text-rg-encre"><T>1. Éditeur du site</T>
                        </h2>
                        <div className="text-slate-700 space-y-2">
                            <p><strong><T>Raison sociale :</T></strong> Retour Gagnant Bénin</p>
                            <p><strong><T>Siège social :</T></strong> Haie-Vive Cocotiers, Carré n°1158, Cotonou, République du Bénin</p>
                            <p><strong><T>Email :</T></strong> contact@retourgagnantbenin.bj</p>
                            <p><strong><T>Téléphone :</T></strong> +229 01 60 32 21 21 / +229 01 94 35 50 50</p>
                            <p><strong><T>Directeur de la publication :</T></strong> <T>La direction de Retour Gagnant Bénin</T></p>
                        </div>
                    </section>

                    <section>
                        <h2 className="mb-4 font-display text-2xl font-semibold text-rg-encre"><T>2. Hébergeur</T>
                        </h2>
                        <div className="text-slate-700 space-y-2">
                            <p><T>Le site est hébergé sur une infrastructure cloud sécurisée et certifiée. L&apos;identité et les coordonnées complètes de l&apos;hébergeur sont disponibles sur simple demande à</T> <a href="mailto:contact@retourgagnantbenin.bj" className="text-rg-vert-fonce underline underline-offset-2 hover:text-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert">contact@retourgagnantbenin.bj</a>.</p>
                        </div>
                    </section>

                    <section>
                        <h2 className="mb-4 font-display text-2xl font-semibold text-rg-encre"><T>3. Propriété intellectuelle</T>
                        </h2>
                        <p className="text-slate-700 leading-relaxed">
                            <T>L&apos;ensemble du contenu du site (textes, images, logos, graphismes, icônes, vidéos, sons, logiciels) est la propriété exclusive de Retour Gagnant Bénin ou de ses partenaires. Toute reproduction, représentation, modification, publication, adaptation de tout ou partie des éléments du site, quel que soit le moyen ou le procédé utilisé, est interdite sans autorisation écrite préalable.</T>
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-4 font-display text-2xl font-semibold text-rg-encre"><T>4. Limitation de responsabilité</T>
                        </h2>
                        <p className="text-slate-700 leading-relaxed">
                            <T>Retour Gagnant Bénin s&apos;efforce d&apos;assurer au mieux l&apos;exactitude et la mise à jour des informations diffusées sur ce site, dont il se réserve le droit de modifier le contenu à tout moment. Toutefois, Retour Gagnant Bénin ne peut garantir l&apos;exactitude, la précision ou l&apos;exhaustivité des informations mises à disposition sur ce site. En conséquence, l&apos;utilisateur reconnaît utiliser ces informations sous sa responsabilité exclusive.</T>
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-4 font-display text-2xl font-semibold text-rg-encre"><T>5. Liens hypertextes</T>
                        </h2>
                        <p className="text-slate-700 leading-relaxed">
                            <T>Le site peut contenir des liens hypertextes vers d&apos;autres sites présents sur le réseau Internet. Les liens vers ces autres ressources ne constituent pas une recommandation de Retour Gagnant Bénin. Retour Gagnant Bénin n&apos;est pas responsable du contenu des sites tiers.</T>
                        </p>
                    </section>

                    <section>
                        <h2 className="mb-4 font-display text-2xl font-semibold text-rg-encre"><T>6. Droit applicable</T>
                        </h2>
                        <p className="text-slate-700 leading-relaxed">
                            <T>Le présent site et ses mentions légales sont régis par le droit béninois. En cas de litige, et après tentative de recherche d&apos;une solution amiable, compétence est attribuée aux tribunaux compétents de Cotonou, République du Bénin.</T>
                        </p>
                    </section>

                    <div className="border-t border-slate-200 pt-6">
                        <p className="text-sm text-slate-600"><T>Dernière mise à jour : Juin 2026</T></p>
                    </div>
                </div>
            </div>
        </div>
    )
}
