import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import SmoothScroll from "@/components/home/SmoothScroll";
import HeroSection from "@/components/home/HeroSection";
import ServicesGrid from "@/components/home/ServicesGrid";
import { lireServices } from "@/lib/services-catalogue";
import AboutUsSection from "@/components/home/AboutUsSection";
import ProcessSteps from "@/components/home/ProcessSteps";
import BehanzinApercu from "@/components/home/BehanzinApercu";
import HeritageCarousel from "@/components/home/HeritageCarousel";
import ImmersiveGallery from "@/components/home/ImmersiveGallery";
import TestimonialsCarousel from "@/components/home/TestimonialsCarousel";
import PartnersSection from "@/components/home/PartnersSection";
import FinalCta from "@/components/home/FinalCta";
import type { Metadata } from "next";
import { T } from "@/lib/translation";

export const metadata: Metadata = {
  description:
    "Nationalité béninoise, logement, création d'entreprise, investissement : Retour Gagnant Bénin accompagne la diaspora dans son retour au Bénin.",
  alternates: { canonical: "/" },
};

// Services rendus côté serveur (lisibles par Google), régénérés au plus une fois par heure.
export const revalidate = 3600;

export default async function Home() {
  const services = await lireServices();
  return (
    <div className="relative bg-white">
      <SmoothScroll />

      {/* Hero : asymétrique éditorial */}
      <HeroSection />

      {/* Services : bento asymétrique */}
      <section className="bg-white py-20 md:py-28">
        <div className="mx-auto max-w-[1400px] px-5 md:px-8">
          <div className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h2 className="font-fraunces text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-[#0d1a12] md:text-5xl">
                <T>Nos services au Bénin :</T> <span className="text-[#008751]"><T>nationalité, logement, entreprise</T></span>
              </h2>
              <p className="mt-4 max-w-xl font-geist text-lg leading-relaxed text-[#4a5751]">
                <T>Une seule équipe suit votre dossier, que vous demandiez la nationalité, achetiez un terrain ou créiez votre société.</T>
              </p>
            </div>
            <Link href="/services" className="group inline-flex min-h-11 shrink-0 items-center gap-2 font-geist text-base font-semibold text-[#0d1a12] underline decoration-[#FCD116] decoration-2 underline-offset-[6px] transition-colors hover:text-[#008751]">
              <T>Voir tous les services</T>
              <ArrowRight size={15} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <ServicesGrid featuredSlug="nationalite-vip" limit={6} initial={services} />
        </div>
      </section>

      {/* Qui sommes-nous : éditorial image + prose */}
      <AboutUsSection />

      {/* Notre démarche : timeline verticale */}
      <ProcessSteps />

      {/* L'Héritage : aperçu ; récit 3D complet sur /patrimoine/behanzin */}
      <BehanzinApercu />

      {/* Patrimoine : galerie défilante */}
      <HeritageCarousel />

      {/* Immersion visuelle : bloc noir cinématique (galerie photos) */}
      <ImmersiveGallery />

      {/* Témoignages : défilement de citations */}
      <TestimonialsCarousel />

      {/* Partenaires : logo wall */}
      <PartnersSection />

      {/* CTA final : RDV + newsletter */}
      <FinalCta />
    </div>
  );
}
