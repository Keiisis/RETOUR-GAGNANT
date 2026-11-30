"use client";

import { Button } from "@/components/ui/button";
import Image from "next/image";
import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import { useTranslation, T } from "@/lib/translation";
import { supabase } from "@/lib/supabase";

/**
 * Hero : vidéo plein écran (direction d'origine conservée). Seule la
 * typographie évolue : titre en Fraunces, corps en Geist. Titre/sous-titre/
 * vidéo restent éditables via `settings` (Supabase).
 *
 * Audit du 28/11/2026 :
 * - une action principale (appel gratuit) et une secondaire (nationalité),
 *   les autres services sont présentés juste en dessous ;
 * - voile sombre au lieu du dégradé vert, pour lire le titre et le menu ;
 * - image fixe tirée de la vidéo d'abord, vidéo (1,5 Mo) chargée seulement
 *   après la page, et jamais en mode économie de données, sur une connexion
 *   lente ou avec « réduire les animations ».
 */
export default function HeroSection() {
    const { t, lang } = useTranslation();
    const [isVideoLoaded, setIsVideoLoaded] = useState(false);
    const [lancerVideo, setLancerVideo] = useState(false);
    const [content, setContent] = useState({
        title: "VOTRE RETOUR GAGNANT",
        subtitle: "Nous accompagnons la diaspora afro-descendante dans ses démarches au Bénin : nationalité béninoise, logement, création d'entreprise, suivi de chantier et séjours.",
        video: "/videos/hero.mp4",
    });
    const videoRef = useRef<HTMLVideoElement>(null);

    // Vidéo par défaut : 540 px (1,5 Mo) sur téléphone, 720 px (2,8 Mo) sur
    // grand écran ; une vidéo choisie dans l'admin sert partout.
    const [grandEcran, setGrandEcran] = useState(false);
    const sourceVideo = content.video === "/videos/hero.mp4" && grandEcran ? "/videos/hero-720.mp4" : content.video;

    useEffect(() => {
        const reseau = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
        if (reseau?.saveData || /(^|-)(2g|3g)$/.test(reseau?.effectiveType ?? "")) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const lancer = () => {
            setGrandEcran(window.matchMedia("(min-width: 1024px)").matches);
            setLancerVideo(true);
        };
        if (document.readyState === "complete") {
            const id = setTimeout(lancer, 0);
            return () => clearTimeout(id);
        }
        window.addEventListener("load", lancer, { once: true });
        return () => window.removeEventListener("load", lancer);
    }, []);

    const SLOGAN_VALS: Record<string, string> = {
        en: "YOUR WINNING RETURN",
        es: "SU REGRESO GANADOR",
        pt: "SEU RETORNO VENCEDOR",
        cr: "RETOU GAYAN ZÒT",
        ht: "RETOU GAYAN OU",
        fr: "VOTRE RETOUR GAGNANT",
    };

    useEffect(() => {
        const fetchHeroContent = async () => {
            try {
                const { data, error } = await supabase
                    .from("settings")
                    .select("key, value")
                    .or("key.eq.frontend_hero_title,key.eq.frontend_hero_subtitle,key.eq.frontend_hero_video");
                if (data && !error) {
                    setContent((prev) => {
                        const next = { ...prev };
                        data.forEach((item) => {
                            if (item.key === "frontend_hero_title") next.title = item.value;
                            if (item.key === "frontend_hero_subtitle") next.subtitle = item.value;
                            if (item.key === "frontend_hero_video") next.video = item.value;
                        });
                        return next;
                    });
                }
            } catch (err) {
                console.error("Error fetching hero content:", err);
            }
        };
        fetchHeroContent();
        // Lecture unique : plus de canal temps réel ouvert par visiteur (30/11/2026).
    }, []);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        const handleReady = () => setIsVideoLoaded(true);
        video.addEventListener("loadeddata", handleReady);
        video.addEventListener("canplay", handleReady);
        video.addEventListener("playing", handleReady);
        if (video.readyState >= 2) handleReady();
        return () => {
            video.removeEventListener("loadeddata", handleReady);
            video.removeEventListener("canplay", handleReady);
            video.removeEventListener("playing", handleReady);
        };
    }, [sourceVideo, lancerVideo]);

    const renderTitle = (title: string) => {
        let translated = t(title);
        const isMainSlogan = title.toUpperCase().includes("VOTRE RETOUR GAGNANT");
        if (isMainSlogan) {
            translated = SLOGAN_VALS[lang] || translated;
            const words = translated.split(" ");
            return (
                <>
                    {words.map((word, i) => {
                        let className = "text-white/90";
                        // Couleurs du drapeau éclaircies juste assez pour se lire sur le voile sombre.
                        if (i === 0) className = "text-[#19b26f]";
                        else if (i === 1) className = "text-[#FCD116]";
                        else if (i === 2) className = "text-[#ff4a5f]";
                        return (
                            <span key={i} className={className}>
                                {word}
                                {i < words.length - 1 ? " " : ""}
                            </span>
                        );
                    })}
                </>
            );
        }
        return <>{translated}</>;
    };

    return (
        <section className="relative -mt-20 flex min-h-[100dvh] items-center justify-center overflow-hidden bg-[#0a1628]">
            {/* Image fixe tirée de la vidéo : premier affichage (LCP), 41 Ko */}
            <Image src="/images/hero-poster.webp" alt="" aria-hidden fill priority unoptimized sizes="100vw" className="z-0 object-cover" />

            {/* Vidéo, montée après le chargement de la page */}
            {lancerVideo && (
                <div key={sourceVideo} className={`absolute inset-0 z-[1] transition-opacity duration-1000 ease-out ${isVideoLoaded ? "opacity-100" : "opacity-0"}`}>
                    <video ref={videoRef} autoPlay loop muted playsInline preload="auto" poster="/images/hero-poster.webp" className="h-full w-full object-cover">
                        <source src={sourceVideo} type="video/mp4" />
                    </video>
                </div>
            )}

            {/* Voile sombre : titre, sous-titre et menu lisibles sur toute image */}
            <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-b from-black/60 via-black/45 to-black/75" />

            {/* Contenu */}
            <div className="container relative z-10 px-5 text-center">
                {/* Le slogan reste le plus grand ; le H1 (lu par Google) est la phrase
                    qui dit ce que fait l'agence (audit SEO du 30/11/2026). */}
                <p className="animate-in fade-in mb-6 font-fraunces text-5xl font-semibold leading-[1.02] tracking-[-0.02em] duration-700 sm:text-6xl md:mb-8 md:text-7xl lg:text-8xl">
                    {renderTitle(content.title)}
                </p>

                <h1 className="animate-in fade-in mx-auto mb-10 max-w-2xl font-geist text-lg font-medium leading-relaxed text-white duration-700 md:text-xl">
                    {t(content.subtitle)}
                </h1>

                <div className="animate-in fade-in slide-in-from-bottom-4 mx-auto flex w-full max-w-md flex-col items-stretch justify-center gap-3 duration-700 sm:max-w-none sm:flex-row sm:items-center">
                    <Button asChild size="lg" className="h-14 w-full rounded-full bg-[#008751] px-8 font-geist text-base font-semibold text-white shadow-[0_8px_28px_rgba(0,0,0,0.35)] transition-colors duration-200 hover:bg-[#006e42] sm:w-auto md:h-16 md:text-lg">
                        <Link href="/rendez-vous"><T>Réserver mon appel gratuit</T></Link>
                    </Button>
                    <Button asChild size="lg" className="h-14 w-full rounded-full border border-white/70 bg-black/20 px-8 font-geist text-base font-semibold text-white backdrop-blur-sm transition-colors duration-200 hover:bg-white hover:text-[#0d1a12] sm:w-auto md:h-16 md:text-lg">
                        <Link href="/nationalite"><T>Vérifier mon éligibilité à la nationalité</T></Link>
                    </Button>
                </div>

                <p className="mt-6 font-geist text-[15px] font-medium text-white/90">
                    <T>Demande de nationalité gratuite · Premier appel de 15 minutes offert</T>
                </p>
            </div>
        </section>
    );
}
