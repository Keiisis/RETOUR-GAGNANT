"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import { ArrowRight } from "@phosphor-icons/react";
import { T } from "@/lib/translation";

// Canvas 3D chargé côté client uniquement, monté à la volée (IO) → 0 coût 1er paint.
const BehanzinWalk = dynamic(() => import("./BehanzinWalk"), { ssr: false });

/**
 * L'Héritage : « Le Roi Béhanzin marche encore ».
 * Parti pris ANTI-AI-SLOP : fond BLANC, traitement éditorial façon exposition
 * de musée (aucun dégradé/halo/glow). La mémorabilité vient de la typographie
 * (Fraunces géant en filigrane), d'une chronologie RÉELLE en cartel, et d'un
 * cercle « Porte du Retour » tracé plat (pas de lueur). Le roi marche sur une
 * scène blanche, ancré par une ombre portée réelle.
 *
 * - h-[600vh] + intérieur sticky : 6 écrans de scroll pilotent caméra + récit
 *   (chaque paragraphe reste lisible environ un écran).
 * - Layout responsive : desktop = texte à gauche / roi à droite ; mobile = texte
 *   en haut / roi en bas (plus aucun chevauchement).
 * - prefers-reduced-motion : pose figée, texte affiché d'emblée.
 * - Page dédiée /patrimoine/behanzin depuis le 30/11/2026 (l'accueil n'en
 *   garde qu'un aperçu léger, BehanzinApercu) ; image fixe tant que la 3D
 *   charge, plus de cercle vide.
 */
export default function BehanzinHeritage({ titre: Titre = "h2" }: { titre?: "h1" | "h2" }) {
    const sectionRef = useRef<HTMLElement>(null);
    const progressRef = useRef(0);
    const [mounted, setMounted] = useState(false);
    const [pret, setPret] = useState(false);
    const reduce = useReducedMotion() ?? false;

    const { scrollYProgress } = useScroll({
        target: sectionRef,
        offset: ["start start", "end end"],
    });

    useEffect(() => {
        const unsub = scrollYProgress.on("change", (v) => {
            progressRef.current = v;
        });
        return () => unsub();
    }, [scrollYProgress]);

    useEffect(() => {
        const el = sectionRef.current;
        if (!el) return;
        const io = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    setMounted(true);
                    io.disconnect();
                }
            },
            { rootMargin: "600px 0px" }
        );
        io.observe(el);
        return () => io.disconnect();
    }, []);

    // ── Récit en « beats » cinématiques (fondu enchaîné) ──────────
    // Chaque beat apparaît, se tient, puis s'efface AVANT que le suivant
    // monte : un seul visible à la fois, comme un générique sur le roi qui
    // marche. Les plages ne se recouvrent pas (audit du 28/11/2026 : deux
    // paragraphes se superposaient pendant la transition). Le bloc final
    // (ligne de clôture + cartel + CTA) reste affiché jusqu'au bout.
    const b1o = useTransform(scrollYProgress, [0.04, 0.06, 0.16, 0.18], [0, 1, 1, 0]);
    const b1y = useTransform(scrollYProgress, [0.04, 0.06], [20, 0]);
    const b2o = useTransform(scrollYProgress, [0.19, 0.21, 0.31, 0.33], [0, 1, 1, 0]);
    const b2y = useTransform(scrollYProgress, [0.19, 0.21], [20, 0]);
    const b3o = useTransform(scrollYProgress, [0.34, 0.36, 0.46, 0.48], [0, 1, 1, 0]);
    const b3y = useTransform(scrollYProgress, [0.34, 0.36], [20, 0]);
    const b4o = useTransform(scrollYProgress, [0.49, 0.51, 0.61, 0.63], [0, 1, 1, 0]);
    const b4y = useTransform(scrollYProgress, [0.49, 0.51], [20, 0]);
    const b5o = useTransform(scrollYProgress, [0.64, 0.66, 0.76, 0.78], [0, 1, 1, 0]);
    const b5y = useTransform(scrollYProgress, [0.64, 0.66], [20, 0]);
    const beats = [
        { o: b1o, y: b1y }, { o: b2o, y: b2y }, { o: b3o, y: b3y },
        { o: b4o, y: b4y }, { o: b5o, y: b5y },
    ];
    const finalO = useTransform(scrollYProgress, [0.80, 0.88], [0, 1]);
    const finalY = useTransform(scrollYProgress, [0.80, 0.88], [20, 0]);
    // Filigrane « DAHOMEY » qui dérive lentement (parallaxe discrète).
    const wordX = useTransform(scrollYProgress, [0, 1], [0, -60]);

    const st = (mv: unknown, fb = 1) => (reduce ? fb : (mv as never));

    // Texte du récit : expressif, incarné, factuel (Abomey, emblème du requin,
    // Amazones du Dahomey, exil Martinique puis Algérie, mort en 1906).
    const RECIT = [
        "À Abomey, il y a plus d'un siècle, un roi refusa de courber l'échine. Sous son emblème : le requin qui trouble les eaux : Béhanzin défia l'empire le plus puissant de son temps.",
        "À ses côtés, les Amazones du Dahomey combattirent jusqu'au dernier souffle. Pas pour un trône : pour une terre, une langue, une dignité que nul ne devait leur arracher.",
        "On finit par l'emmener loin des siens. Déporté au-delà des mers : la Martinique, puis l'Algérie : il s'éteignit en exil, le regard tourné vers le Bénin. Son corps partit. Jamais son âme.",
        "Comme lui, des millions d'enfants d'Afrique furent séparés de leur terre. Comme lui, ils n'ont jamais cessé de lui appartenir. Ce fil que l'exil n'a pas rompu, c'est le vôtre.",
        "Le jour où vous poserez le pied sur cette terre rouge, où l'on prononcera votre nom dans la langue de vos aïeux, vous le sentirez au fond de la poitrine : vous n'êtes pas un visiteur. Vous rentrez chez vous.",
    ];

    if (reduce) {
        return (
            <section ref={sectionRef} className="bg-white py-24">
                <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-6 lg:grid-cols-2 lg:px-12">
                    <div className="max-w-xl">
                        <Titre className="font-fraunces text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.02em] text-[#0d1a12] sm:text-5xl lg:text-6xl">
                            <T>Le Roi Béhanzin</T> <span className="text-[#008751]"><T>marche encore.</T></span>
                        </Titre>
                        <div className="mt-7 space-y-4 font-geist text-lg leading-relaxed text-[#4a5751]">
                            {RECIT.map((txt, i) => (
                                <p key={i} className={i === 4 ? 'font-medium text-[#0d1a12]' : ''}><T>{txt}</T></p>
                            ))}
                            <p className="pt-2 font-fraunces text-xl leading-snug text-[#008751]">
                                <T>Béhanzin marche encore : dans chacun de ses enfants qui revient.</T>{" "}
                                <span className="font-medium text-[#0d1a12]"><T>Et vous êtes des leurs.</T></span>
                            </p>
                            <ChronoCta />
                        </div>
                    </div>
                    <Image src="/images/behanzin-amazones.webp" alt="Le roi Béhanzin entouré de deux Amazones du Dahomey" width={647} height={403} unoptimized className="mx-auto w-full max-w-[560px]" />
                </div>
            </section>
        );
    }

    return (
        <section ref={sectionRef} className="relative h-[600vh] bg-white">
            <div className="sticky top-0 h-screen overflow-hidden">
                {/* Filigrane typographique : DAHOMEY, le royaume ancestral (bleed). */}
                <motion.span
                    aria-hidden
                    style={{ x: st(wordX, 0) }}
                    className="pointer-events-none absolute right-[-4vw] top-1/2 -translate-y-1/2 select-none font-fraunces text-[26vw] font-semibold leading-none tracking-[-0.03em] text-[#0d1a12] opacity-[0.035] md:text-[18vw]"
                >
                    DAHOMEY
                </motion.span>

                {/* Roi 3D : zone dédiée : desktop à droite, mobile en bas. */}
                <div className="absolute inset-x-0 bottom-0 h-[58%] lg:inset-y-0 lg:left-auto lg:right-0 lg:h-full lg:w-[60%]">
                    {/* Cercle « Porte du Retour » : tracé PLAT (aucune lueur). */}
                    <div
                        aria-hidden
                        className="absolute left-1/2 top-1/2 aspect-square h-[80%] max-h-[62vh] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#9A7B2E]/35 lg:h-[86%]"
                    />
                    <div
                        aria-hidden
                        className="absolute left-1/2 top-1/2 aspect-square h-[68%] max-h-[52vh] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#9A7B2E]/15 lg:h-[72%]"
                    />
                    {/* Image fixe tant que les modèles 3D chargent. */}
                    <Image
                        src="/images/behanzin-amazones.webp"
                        alt=""
                        aria-hidden
                        width={647}
                        height={403}
                        unoptimized
                        className={`absolute left-1/2 top-1/2 w-[86%] max-w-[640px] -translate-x-1/2 -translate-y-[46%] transition-opacity duration-700 ${pret ? "opacity-0" : "opacity-100"}`}
                    />
                    {/* Canevas invisible tant que les modèles ne sont pas tous chargés. */}
                    <div className={`absolute inset-0 transition-opacity duration-700 ${pret ? "opacity-100" : "opacity-0"}`}>
                        {mounted && <BehanzinWalk progressRef={progressRef} onReady={() => setPret(true)} className="!h-full !w-full" />}
                    </div>
                </div>

                {/* Colonne éditoriale : desktop à gauche, mobile en haut. */}
                <div className="absolute inset-x-0 top-0 px-6 pt-[calc(env(safe-area-inset-top)+5.5rem)] md:px-12 lg:inset-y-0 lg:right-auto lg:left-0 lg:flex lg:w-[52%] lg:items-center lg:px-20 lg:pt-0">
                    <div className="max-w-xl">
                        <Titre className="font-fraunces text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.02em] text-[#0d1a12] sm:text-5xl lg:text-6xl">
                            <T>Le Roi Béhanzin</T>{" "}
                            <span className="text-[#008751]">
                                <T>marche encore.</T>
                            </span>
                        </Titre>

                        {/* ── Récit ──────────────────────────────────────────
                            Mouvement : beats en fondu enchaîné (un à la fois).
                            Reduced-motion : pile statique, tout lisible d'emblée. */}
                            <div className="relative mt-7 min-h-[48vh] md:min-h-[19rem]">
                                {beats.map((b, i) => (
                                    <motion.p
                                        key={i}
                                        style={{ opacity: b.o, y: b.y }}
                                        className={`absolute inset-x-0 top-0 font-geist text-[1.08rem] leading-relaxed md:text-xl ${i === 4 ? 'font-medium text-[#0d1a12]' : 'text-[#4a5751]'}`}
                                    >
                                        <T>{RECIT[i]}</T>
                                    </motion.p>
                                ))}
                                {/* Clôture persistante : ligne finale + cartel + CTA */}
                                <motion.div style={{ opacity: finalO, y: finalY }} className="absolute inset-x-0 top-0">
                                    <p className="font-fraunces text-2xl italic leading-snug text-[#008751] md:text-[1.9rem]">
                                        <T>Béhanzin marche encore : dans chacun de ses enfants qui revient.</T>{" "}
                                        <span className="not-italic font-medium text-[#0d1a12]"><T>Et vous êtes des leurs.</T></span>
                                    </p>
                                    <ChronoCta />
                                </motion.div>
                            </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

/** Cartel chronologique RÉEL + appel à l'action patrimoine. */
function ChronoCta() {
    return (
        <>
            <dl className="mt-7 grid grid-cols-3 gap-x-6 gap-y-3 border-t border-[#E7E2D6] pt-5 font-geist">
                {[
                    ["Titre", "Roi du Dahomey"],
                    ["Règne", "1889 – 1894"],
                    ["Exil", "1894 – 1906"],
                ].map(([k, v]) => (
                    <div key={k}>
                        <dt className="text-sm font-semibold text-[#7A6122]">
                            <T>{k}</T>
                        </dt>
                        <dd className="mt-1 text-[14px] font-medium text-[#0d1a12]"><T>{v}</T></dd>
                    </div>
                ))}
            </dl>
            <Link
                href="/patrimoine"
                className="group mt-7 inline-flex min-h-11 items-center gap-2 font-geist text-base font-semibold text-[#0d1a12] underline decoration-[#FCD116] decoration-2 underline-offset-[6px] transition-colors hover:text-[#008751]"
            >
                <T>Découvrir notre patrimoine</T>
                <ArrowRight size={15} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
            </Link>
        </>
    );
}
