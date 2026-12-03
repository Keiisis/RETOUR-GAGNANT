"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Fleche } from "@/components/ui/pictos";
import { T, useTranslation } from "@/lib/translation";
import { lienService } from "@/lib/constants/service-urls";
import { titreService, sousTitreService } from "@/lib/titres-services";
import { FALLBACK_SERVICES, IMG_BY_SLUG } from "@/components/home/ServicesGrid";

/**
 * Section « Nos services » de l'accueil : maquette E « Trois portes »,
 * choisie par Kevin le 01/12/2026. Les 13 services sont visibles d'un coup
 * (les visiteurs ne cliquaient pas sur chaque service), rangés en trois
 * familles posées sur de vraies photos du Bénin.
 *
 * Données : services lus côté serveur (lib/services-catalogue.ts) et passés
 * en props, donc présents dans le HTML (lisibles par Google). Un service
 * ajouté dans l'admin et absent des familles ci-dessous rejoint la dernière.
 *
 * Mouvement signature : à l'entrée dans l'écran, chaque porte se lève (le
 * voile sombre remonte, la photo se pose), puis ses services montent un à
 * un. Rien de tout cela avec « réduire les animations ».
 */

type Ligne = Record<string, unknown>;

const FAMILLES = [
    {
        nom: "Nationalité et papiers",
        photo: "/images/services/portes-nationalite.webp",
        position: "center 22%",
        slugs: ["nationalite-vip", "passeport", "recap-myafroorigins", "permis-conduire"],
    },
    {
        nom: "Racines et culture",
        photo: "/images/services/portes-racines.webp",
        position: "58% 40%",
        slugs: ["recherche-ancestrale", "consultation-fa-racines", "langues-racines", "culture"],
    },
    {
        nom: "S’installer et investir",
        photo: "/images/services/portes-installer.webp",
        position: "center 45%",
        slugs: ["logement", "sejours", "construction", "business", "investissement", "autres"],
    },
] as const;

interface Service {
    slug: string;
    titre: string;
    sousTitre: string;
    icone: string;
    gratuit: boolean;
}

function versService(l: Ligne): Service {
    const slug = String(l.slug ?? "");
    return {
        slug,
        titre: String(l.title ?? ""),
        sousTitre: String(l.subtitle ?? l.description ?? ""),
        icone: String(l.image_url || IMG_BY_SLUG[slug] || ""),
        gratuit: String(l.price_display ?? "").trim().toLowerCase() === "gratuit",
    };
}

function repartir(lignes: Ligne[]) {
    const services = lignes.length
        ? lignes.map(versService)
        : FALLBACK_SERVICES.map((s) => ({ slug: s.slug, titre: s.title, sousTitre: s.description, icone: s.imageUrl, gratuit: false }));
    const connus = new Set<string>(FAMILLES.flatMap((f) => [...f.slugs]));
    return FAMILLES.map((f, i) => ({
        ...f,
        services: [
            ...f.slugs.map((sl) => services.find((s) => s.slug === sl)).filter((s): s is Service => Boolean(s)),
            // Services ajoutés en admin, hors familles : dans la dernière porte.
            ...(i === FAMILLES.length - 1 ? services.filter((s) => !connus.has(s.slug)) : []),
        ],
    })).filter((f) => f.services.length > 0);
}

const EASE = [0.16, 1, 0.3, 1] as const;

// Icônes des services : versions WebP de 96 px (public/assets/icones/mini,
// 40 Ko pour les 13, contre 1,9 Mo en PNG d'origine), servies telles quelles.
// Une icône déposée plus tard dans l'admin, sans version légère, garde
// l'optimisation d'image de Next.
const ICONES_LEGERES = new Set([
    "Autres Services", "Recherche Ancestrale", "icone_Acheter_ou_louer", "icone_Construction",
    "icone_Consultation_Fa_Racines", "icone_Creation_d_Entreprise", "icone_Guide_culturel",
    "icone_Investissement", "icone_Langues_Racines", "icone_Nationalite_Beninoise",
    "icone_Passeport_Documents", "icone_recap-myafroorigins", "permis-conduire",
    "icone_Sejours_Navettes",
]);
function iconeLegere(src: string): string | null {
    const nom = src.match(/^\/assets\/icones\/(.+)\.png$/i)?.[1];
    return nom && ICONES_LEGERES.has(nom) ? encodeURI(`/assets/icones/mini/${nom}.webp`) : null;
}

/**
 * Photo d'une porte : se pose (1,18 → 1,08) à l'entrée, puis glisse
 * doucement au défilement. L'échelle 1,08 laisse 4 % de marge de chaque
 * côté, le décalage de ±3 % ne découvre donc jamais le bord.
 */
function PhotoPorte({ photo, position, delai, reduit }: { photo: string; position: string; delai: number; reduit: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
    const y = useTransform(scrollYProgress, [0, 1], reduit ? ["0%", "0%"] : ["-3%", "3%"]);
    return (
        <div ref={ref} aria-hidden className="absolute inset-x-0 top-0 -z-20 h-60 overflow-hidden lg:inset-y-0 lg:h-auto">
            <motion.div
                initial={reduit ? false : { scale: 1.18 }}
                whileInView={{ scale: 1.08 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ duration: 1.8, ease: EASE, delay: delai }}
                style={{ y, scale: reduit ? 1.08 : undefined }}
                className="absolute inset-0"
            >
                <Image
                    src={photo}
                    alt=""
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 33vw, 100vw"
                    style={{ objectPosition: position }}
                    className="object-cover"
                />
            </motion.div>
        </div>
    );
}

export default function ServicesPortes({ services }: { services: Ligne[] }) {
    const { t, lang } = useTranslation();
    // Casse de phrase et typographie françaises : en français seulement.
    const titre = (x: string) => (lang === "fr" ? titreService(x) : t(x));
    const sousTitre = (x: string) => (lang === "fr" ? sousTitreService(x) : t(x));
    const reduit = useReducedMotion() ?? false;
    const familles = repartir(services);

    return (
        <section aria-labelledby="services-titre" className="bg-white py-20 md:py-28">
            <div className="mx-auto max-w-[1400px] px-5 md:px-8">
                <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
                    <div className="max-w-2xl">
                        <h2 id="services-titre" className="font-fraunces text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-rg-encre [text-wrap:balance] md:text-5xl">
                            <T>Nos services au Bénin</T>
                        </h2>
                        <p className="mt-4 max-w-xl font-geist text-lg leading-relaxed text-rg-ardoise">
                            <T>Une seule équipe suit votre dossier, que vous demandiez la nationalité, achetiez un logement ou créiez votre société.</T>
                        </p>
                    </div>
                    <Button asChild className="h-12 shrink-0 self-start whitespace-nowrap rounded-full bg-rg-vert px-6 font-geist text-base font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret md:self-auto">
                        <Link href="/rendez-vous">
                            <T>Réserver mon appel gratuit</T>
                            <Fleche />
                        </Link>
                    </Button>
                </div>

                <div className="mt-12 grid gap-4 lg:grid-cols-3">
                    {familles.map((f, i) => {
                        const gratuits = f.services.filter((s) => s.gratuit).length;
                        return (
                            <motion.article
                                key={f.nom}
                                aria-labelledby={`porte-${i}`}
                                initial={reduit ? false : { opacity: 0, y: 56 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true, margin: "-80px" }}
                                transition={{ duration: 0.9, ease: EASE, delay: i * 0.12 }}
                                className="group/porte relative isolate flex flex-col justify-between overflow-hidden rounded-3xl bg-rg-foret text-white lg:min-h-[760px]"
                            >
                                {/* Photo : bandeau de 240 px sur téléphone, toute la porte sur grand écran */}
                                <PhotoPorte photo={f.photo} position={f.position} delai={i * 0.12} reduit={reduit} />
                                {/* Lever de rideau : le voile sombre remonte et découvre la photo */}
                                <motion.div
                                    aria-hidden
                                    initial={reduit ? false : { scaleY: 1 }}
                                    whileInView={{ scaleY: 0 }}
                                    viewport={{ once: true, margin: "-80px" }}
                                    transition={{ duration: 1.1, ease: EASE, delay: 0.15 + i * 0.12 }}
                                    className="absolute inset-0 -z-10 origin-top bg-rg-foret"
                                    style={reduit ? { transform: "scaleY(0)" } : undefined}
                                />
                                {/* Voile de lecture : texte toujours lisible sur la photo */}
                                <div
                                    aria-hidden
                                    className="absolute inset-0 -z-10 bg-gradient-to-b from-rg-foret/0 from-[96px] to-rg-foret to-[240px] lg:from-[16%] lg:to-rg-foret/[0.92] lg:to-[46%]"
                                />

                                <div className="px-5 pt-44 lg:px-7 lg:pt-7">
                                    <h3 id={`porte-${i}`} className="font-fraunces text-[28px] font-semibold leading-[1.05] [text-shadow:0_2px_16px_theme(colors.rg.encre/50%)] lg:text-4xl">
                                        <T>{f.nom}</T>
                                    </h3>
                                    <p className="mt-2 font-geist text-sm font-medium text-white/85 [text-shadow:0_1px_8px_theme(colors.rg.encre/60%)]">
                                        {f.services.length} {t("services")}
                                        {gratuits > 0 && <>, {t("dont")} {gratuits} {gratuits > 1 ? t("gratuits") : t("gratuit")}</>}
                                    </p>
                                </div>

                                <ul className="px-2 pb-2 pt-4 lg:px-4 lg:pb-4">
                                    {f.services.map((s, j) => (
                                        <motion.li
                                            key={s.slug}
                                            initial={reduit ? false : { opacity: 0, y: 24 }}
                                            whileInView={{ opacity: 1, y: 0 }}
                                            viewport={{ once: true, margin: "-40px" }}
                                            transition={{ duration: 0.7, ease: EASE, delay: 0.45 + i * 0.12 + j * 0.07 }}
                                            className="[&+&]:border-t [&+&]:border-white/15"
                                        >
                                            <Link
                                                href={lienService(s.slug)}
                                                className="group/ligne grid min-h-16 grid-cols-[44px_minmax(0,1fr)_auto_20px] items-center gap-3 rounded-2xl px-3 py-3 transition-colors duration-200 hover:bg-white/10 active:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-or"
                                            >
                                                {s.icone ? (
                                                    <Image src={iconeLegere(s.icone) ?? s.icone} unoptimized={Boolean(iconeLegere(s.icone))} alt="" width={44} height={44} sizes="44px" className="h-11 w-11 object-contain" />
                                                ) : <span aria-hidden />}
                                                <span className="min-w-0">
                                                    <span className="block font-geist text-[17px] font-semibold leading-snug">{titre(s.titre)}</span>
                                                    {s.sousTitre && (
                                                        <span className="mt-1 block font-geist text-sm leading-snug text-white/75">{sousTitre(s.sousTitre)}</span>
                                                    )}
                                                </span>
                                                {s.gratuit ? (
                                                    <span className="inline-flex h-6 items-center rounded-xl bg-rg-or px-3 font-geist text-[13px] font-semibold text-rg-encre">
                                                        <T>Gratuit</T>
                                                    </span>
                                                ) : <span aria-hidden />}
                                                <Fleche className="text-white/60 transition-transform duration-200 group-hover/ligne:translate-x-1 group-hover/ligne:text-rg-or motion-reduce:transition-none motion-reduce:group-hover/ligne:translate-x-0" />
                                            </Link>
                                        </motion.li>
                                    ))}
                                </ul>
                            </motion.article>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
