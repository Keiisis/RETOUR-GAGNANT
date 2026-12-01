import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { T } from "@/lib/translation";

/**
 * Aperçu du récit de Béhanzin sur l'accueil (30/11/2026) : une image fixe,
 * deux phrases et le lien vers /patrimoine/behanzin, où se trouve la scène 3D.
 * Un écran au plus, rien à charger hors de l'image (21 Ko).
 */
export default function BehanzinApercu() {
    return (
        <section className="bg-white py-20 md:py-28">
            <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 md:grid-cols-[1.1fr_1fr] md:gap-16 md:px-8">
                <Image
                    src="/images/behanzin-amazones.webp"
                    alt="Le roi Béhanzin entouré de deux Amazones du Dahomey"
                    width={647}
                    height={403}
                    unoptimized
                    className="mx-auto w-full max-w-[560px]"
                />
                <div>
                    <h2 className="font-fraunces text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-[#0d1a12] md:text-5xl">
                        <T>Le Roi Béhanzin</T> <span className="text-[#008751]"><T>marche encore.</T></span>
                    </h2>
                    <p className="mt-6 max-w-xl font-geist text-lg leading-relaxed text-[#3f4b45]">
                        <T>Roi du Dahomey de 1889 à 1894, il défia l&apos;empire le plus puissant de son temps, puis mourut en exil, le regard tourné vers le Bénin.</T>{" "}
                        <T>Comme lui, des millions d&apos;enfants d&apos;Afrique furent séparés de leur terre sans jamais cesser de lui appartenir.</T>
                    </p>
                    <Link
                        href="/patrimoine/behanzin"
                        className="group mt-8 inline-flex min-h-12 items-center gap-2 font-geist text-base font-semibold text-[#0d1a12] underline decoration-[#FCD116] decoration-2 underline-offset-[6px] transition-colors hover:text-[#008751]"
                    >
                        <T>Lire l&apos;histoire du roi</T>
                        <ArrowRight size={16} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
                    </Link>
                </div>
            </div>
        </section>
    );
}
