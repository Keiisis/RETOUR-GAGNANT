"use client";

import { useRef, useState, useEffect } from "react";
import { motion, useScroll, useSpring, useTransform, useMotionValue, useReducedMotion, type MotionValue } from "framer-motion";
import Step3DIcon, { type StepKind } from "@/components/home/Step3DIcon";
import { supabase } from "@/lib/supabase";
import { useTranslation, T } from "@/lib/translation";

const KINDS: StepKind[] = ["contact", "plan", "build", "install"];

interface Step {
    id: number;
    title: string;
    description: string;
    icon_type: string;
    order: number;
}

const fallbackSteps: Step[] = [
    { id: 1, title: "Prise de contact", description: "Appel gratuit de 15 minutes pour comprendre votre projet.", icon_type: "cowrie", order: 1 },
    { id: 2, title: "Planification", description: "Nous fixons avec vous les étapes et les documents à réunir.", icon_type: "recade", order: 2 },
    { id: 3, title: "Mise en œuvre", description: "Lancement des procédures administratives et logistiques.", icon_type: "drum", order: 3 },
    { id: 4, title: "Installation", description: "Accueil à Cotonou et remise de vos documents.", icon_type: "tata", order: 4 },
];

const SPAN = 0.82;

function StepNode({ step, i, count, progress, reduce }: { step: Step; i: number; count: number; progress: MotionValue<number>; reduce: boolean }) {
    const { t } = useTranslation();
    const seg = SPAN / count;
    const s = i * seg;
    const opacity = useTransform(progress, [s, s + 0.12], [0, 1]);
    const y = useTransform(progress, [s, s + 0.18], [26, 0]);
    const scale = useTransform(progress, [s, s + 0.2], [0.7, 1]);
    const flip = useTransform(progress, [s, s + 0.24], [-95, 0]); // atterrissage 3D de l'icône
    const badge = useTransform(progress, [s + 0.05, s + 0.2], [0, 1]);
    const ring = useTransform(progress, [s, s + 0.08, s + 0.28], [0, 0.6, 0]);

    // Parallaxe à la souris (desktop) : lissée par ressort.
    const mx = useMotionValue(0);
    const my = useMotionValue(0);
    const rotY = useSpring(mx, { stiffness: 150, damping: 14, mass: 0.3 });
    const rotX = useSpring(my, { stiffness: 150, damping: 14, mass: 0.3 });
    const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
        if (reduce) return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set(((e.clientX - r.left) / r.width - 0.5) * 16);
        my.set(-((e.clientY - r.top) / r.height - 0.5) * 16);
    };
    const onLeave = () => { mx.set(0); my.set(0); };

    return (
        <motion.div
            onMouseMove={onMove}
            onMouseLeave={onLeave}
            style={{ opacity, y, rotateX: rotX, rotateY: rotY, transformPerspective: 900 }}
            className="relative flex flex-col items-center text-center [transform-style:preserve-3d] motion-reduce:!opacity-100 motion-reduce:![transform:none]"
        >
            <div className="relative" style={{ perspective: 700 }}>
                <motion.div
                    style={{ scale, rotateY: flip }}
                    className="motion-reduce:![transform:none] relative z-10 flex h-[92px] w-[92px] items-center justify-center rounded-full border border-slate-200 bg-white shadow-md"
                >
                    <Step3DIcon kind={KINDS[i] ?? "build"} />
                    <motion.span style={{ opacity: ring }} className="pointer-events-none absolute inset-[-7px] rounded-full ring-2 ring-rg-vert motion-reduce:hidden" />
                    <motion.span
                        style={{ scale: badge }}
                        className="motion-reduce:![transform:none] absolute -right-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-rg-vert font-geistmono text-xs font-semibold text-white shadow"
                    >
                        {i + 1}
                    </motion.span>
                </motion.div>
            </div>
            <h3 className="mt-6 font-fraunces text-xl font-semibold text-rg-encre">{t(step.title)}</h3>
            <p className="mt-2 max-w-[26ch] font-geist text-[14px] leading-relaxed text-rg-ardoise">{t(step.description)}</p>
        </motion.div>
    );
}

export default function ProcessSteps() {
    const reduce = useReducedMotion() ?? false;
    const [steps, setSteps] = useState<Step[]>(fallbackSteps);
    const ref = useRef<HTMLDivElement>(null);

    const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.5"] });
    const progress = useSpring(scrollYProgress, { stiffness: 70, damping: 20, mass: 0.45, restDelta: 0.0005 });
    const lineWidth = useTransform(progress, [0, SPAN], ["0%", "100%"]);
    const dotOpacity = useTransform(progress, [0, 0.04, SPAN - 0.02, SPAN], [0, 1, 1, 0]);

    useEffect(() => {
        const fetchSteps = async () => {
            try {
                const { data, error } = await supabase
                    .from("process_steps")
                    .select("*")
                    .eq("is_active", true)
                    .order("order", { ascending: true });
                if (!error && data && data.length > 0) {
                    setSteps(
                        data.map((item: Record<string, unknown>) => ({
                            id: Number(item.id),
                            title: String(item.title),
                            description: String(item.description),
                            icon_type: String(item.icon_type) || "cowrie",
                            order: Number(item.order),
                        })),
                    );
                }
            } catch {
                // fallback conservé
            }
        };
        fetchSteps();
    }, []);

    return (
        <section className="relative overflow-hidden bg-white py-20 md:py-28">
            <div ref={ref} className="relative mx-auto max-w-[1400px] px-5 md:px-8">
                <div className="mb-16 max-w-2xl">
                    <h2 className="font-fraunces text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-rg-encre md:text-5xl">
                        <T>Comment se déroule votre accompagnement</T>
                    </h2>
                    <p className="mt-4 font-geist text-lg leading-relaxed text-rg-ardoise">
                        <T>Du premier appel à la remise de vos documents, vous savez où en est votre dossier.</T>
                    </p>
                </div>

                <div className="relative">
                    {/* ligne de progression : base grise, remplissage vert, point qui file.
                        Mouvement réduit : géré en CSS (motion-reduce:), même HTML côté
                        serveur et navigateur, donc pas d'erreur d'hydratation. */}
                    <div className="absolute left-[12%] right-[12%] top-[46px] hidden h-[2px] rounded-full bg-slate-200 md:block">
                        <motion.span
                            style={{ width: lineWidth }}
                            className="absolute left-0 top-0 h-full rounded-full bg-rg-vert motion-reduce:!w-full"
                        />
                        <motion.span
                            style={{ left: lineWidth, opacity: dotOpacity }}
                            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rg-or motion-reduce:hidden"
                        />
                    </div>
                    <div className="grid grid-cols-1 gap-x-8 gap-y-14 sm:grid-cols-2 md:grid-cols-4" style={{ perspective: 1200 }}>
                        {steps.map((step, i) => (
                            <StepNode key={step.id} step={step} i={i} count={steps.length} progress={progress} reduce={reduce} />
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
