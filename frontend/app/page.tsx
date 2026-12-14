import SmoothScroll from "@/components/home/SmoothScroll";
import HeroSection from "@/components/home/HeroSection";
import ServicesPortes from "@/components/home/ServicesPortes";
import { lireServices } from "@/lib/services-catalogue";
import { lireReglages } from "@/lib/contenu-page";
import AboutUsSection from "@/components/home/AboutUsSection";
import ProcessSteps from "@/components/home/ProcessSteps";
import BehanzinApercu from "@/components/home/BehanzinApercu";
import HeritageCarousel from "@/components/home/HeritageCarousel";
import ImmersiveGallery from "@/components/home/ImmersiveGallery";
import TestimonialsCarousel from "@/components/home/TestimonialsCarousel";
import PartnersSection from "@/components/home/PartnersSection";
import FinalCta from "@/components/home/FinalCta";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Afro-descendants : nationalité béninoise | Retour Gagnant" },
  description:
    "Afro-descendants et diaspora : Retour Gagnant Bénin accompagne votre demande de nationalité béninoise, logement, entreprise et séjours au Bénin.",
  alternates: { canonical: "/" },
};

// Services et textes du hero rendus côté serveur (lisibles par Google, affichés
// dès le premier rendu) ; page régénérée au plus toutes les 60 s, pour qu'une
// modification faite dans l'admin soit vite en ligne.
export const revalidate = 60;

export default async function Home() {
  const [services, reglages] = await Promise.all([
    lireServices(),
    lireReglages(["frontend_hero_title", "frontend_hero_subtitle", "frontend_hero_video"]),
  ]);
  return (
    <div className="relative bg-white">
      <SmoothScroll />

      {/* Hero : vidéo plein écran, textes de l'admin */}
      <HeroSection
        titre={reglages.frontend_hero_title}
        sousTitre={reglages.frontend_hero_subtitle}
        video={reglages.frontend_hero_video}
      />

      {/* Services : les 13 visibles d'un coup, maquette E « Trois portes » (Kevin, 01/12/2026) */}
      <ServicesPortes services={services} />

      {/* Qui sommes-nous : éditorial image + prose */}
      <AboutUsSection />

      {/* Notre démarche : timeline verticale */}
      <ProcessSteps />

      {/* Béhanzin : photo de 1902 et lien vers le récit narré /histoires/behanzin */}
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
