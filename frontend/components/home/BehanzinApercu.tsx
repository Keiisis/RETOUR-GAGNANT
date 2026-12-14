"use client";

import Image from "next/image";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { T, useTranslation } from "@/lib/translation";

/**
 * Carte du récit de Béhanzin (14/12/2026), sur l'accueil et sur /histoires :
 * la photo Underwood de 1902 (domaine public, Library of Congress), le titre
 * et le lien vers le récit narré. La mascotte 3D est retirée de l'accueil.
 *
 * Lien <a> simple, pas <Link> : /histoires/behanzin est une page HTML
 * statique (public/histoires/behanzin), hors du routeur de l'application.
 */
export default function BehanzinApercu() {
    const { t } = useTranslation();
    return (
        <section className="bg-white py-20 md:py-28">
            <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 md:grid-cols-[1.1fr_1fr] md:gap-16 md:px-8">
                <Image
                    src="/images/histoires/behanzin-underwood-1902.webp"
                    alt={t("Béhanzin entre deux de ses épouses, sur une véranda de Fort-de-France, en 1902")}
                    width={800}
                    height={783}
                    unoptimized
                    className="mx-auto w-full max-w-[520px]"
                />
                <div>
                    <h2 className="font-fraunces text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-[#0d1a12] md:text-5xl">
                        <T>Béhanzin a mis trente-quatre ans à rentrer.</T>
                    </h2>
                    <a
                        href="/histoires/behanzin"
                        className="group mt-8 inline-flex min-h-12 items-center gap-2 font-geist text-base font-semibold text-[#0d1a12] underline decoration-[#FCD116] decoration-2 underline-offset-[6px] transition-colors hover:text-[#008751]"
                    >
                        <T>Écouter son histoire · 8 min 34</T>
                        <ArrowRight size={16} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
                    </a>
                </div>
            </div>
        </section>
    );
}
