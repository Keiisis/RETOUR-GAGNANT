"use client";

// Assistant de rédaction du tableau de bord admin (/api/ai/admin-help).
// Passe unslop-ui du 04/12 : plus de persona ni de jargon (« KAGE COGNITIVE »,
// « Neural Node », « RETURN to execute », « COG: ») ; un champ, un bouton, la réponse.
import { useTranslation, T } from '@/lib/translation';
import { useId, useState } from "react";
import { PaperPlaneTilt as Send, CircleNotch as Loader2, Sparkle as Sparkles } from '@phosphor-icons/react';
import { motion, AnimatePresence } from "framer-motion";

export const AIAssistant = () => {
    const { t } = useTranslation();
    const id = useId();
    const [prompt, setPrompt] = useState("");
    const [response, setResponse] = useState("");
    const [erreur, setErreur] = useState("");
    const [loading, setLoading] = useState(false);

    const handleAskAI = async () => {
        if (!prompt.trim() || loading) return;
        setLoading(true);
        setErreur("");
        try {
            const res = await fetch("/api/ai/admin-help", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ prompt }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.text) throw new Error(data.error || `HTTP ${res.status}`);
            setResponse(data.text);
        } catch {
            setResponse("");
            setErreur(t("Réponse indisponible. Vérifiez la connexion, puis réessayez."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="rounded-3xl border border-white/[0.08] bg-white/[0.03] p-5 md:p-7" aria-labelledby={`${id}-titre`}>
            <h2 id={`${id}-titre`} className="flex items-center gap-2 text-lg font-semibold text-white">
                <Sparkles size={20} className="text-[#FCD116]" aria-hidden /> <T>Assistant de rédaction</T>
            </h2>
            <p className="mt-1 text-[15px] text-gray-300">
                <T>Posez une question ou demandez un brouillon : e-mail, message à un client, texte du site.</T>
            </p>
            <form className="mt-4 flex gap-2" onSubmit={e => { e.preventDefault(); handleAskAI(); }}>
                <label htmlFor={`${id}-champ`} className="sr-only"><T>Votre demande</T></label>
                <input
                    id={`${id}-champ`}
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder={t("Ex. : rédige une relance pour un dossier incomplet")}
                    className="min-h-12 flex-1 rounded-2xl border border-white/[0.12] bg-white/[0.04] px-4 text-base text-white placeholder:text-gray-400 focus:border-[#FCD116]/50 focus:outline-none md:text-sm"
                />
                <button
                    type="submit"
                    disabled={loading || !prompt.trim()}
                    aria-label={t("Envoyer la demande")}
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#FCD116] text-black transition-colors hover:bg-[#ffe066] disabled:opacity-50"
                >
                    {loading ? <Loader2 size={22} className="animate-spin" /> : <Send size={22} />}
                </button>
            </form>
            {erreur && <p role="alert" className="mt-3 text-[15px] font-medium text-red-300">{erreur}</p>}
            <AnimatePresence>
                {response && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                        <p className="mt-4 whitespace-pre-line rounded-2xl border border-[#FCD116]/20 bg-[#FCD116]/[0.06] p-4 text-[15px] leading-relaxed text-gray-200" aria-live="polite">
                            {response}
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    );
};
