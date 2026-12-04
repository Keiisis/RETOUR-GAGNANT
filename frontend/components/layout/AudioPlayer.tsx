'use client';

import { useRef, useState } from 'react';
import { useTranslation } from '@/lib/translation';
import { SpeakerSlash } from '@phosphor-icons/react';
import { motion } from 'framer-motion';

/**
 * Ambiance sonore : lecture uniquement par le bouton (30/11/2026, audit).
 * Avant, le son démarrait seul au premier défilement, clic ou touche ; le
 * fichier (437 Ko) n'est désormais chargé qu'à la première lecture.
 */
export default function AudioPlayer() {
    const { t } = useTranslation();
    const src = '/audio/benin-ambiance.mp3';
    const audioRef = useRef<HTMLAudioElement>(null);
    const [isMuted, setIsMuted] = useState(true);

    const GENTLE_VOLUME = 0.12;

    const toggleMute = () => {
        const audio = audioRef.current;
        if (!audio) return;

        if (isMuted) {
            audio.muted = false;
            audio.volume = GENTLE_VOLUME;
            if (audio.paused) {
                audio.play().catch(() => { });
            }
            setIsMuted(false);
        } else {
            audio.muted = true;
            setIsMuted(true);
        }
    };

    return (
        <>
            <audio ref={audioRef} src={src} loop preload="none" />

            {/* En bas à gauche (place libérée par WhatsApp, passé dans la bulle de chat) :
                plus de chevauchement avec les titres en haut des pages. */}
            <motion.button
                onClick={toggleMute}
                data-flottant-bas="son"
                className="fixed bottom-6 left-6 z-40 w-11 h-11 rounded-full bg-[#0f141e]/80 backdrop-blur-md text-white flex items-center justify-center shadow-lg active:scale-95 transition-colors border border-white/10"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1 }}
                aria-label={isMuted ? t("Activer l'ambiance sonore") : t("Couper le son")}
                aria-pressed={!isMuted}
            >
                {isMuted ? (
                    <SpeakerSlash size={18} className="text-white/80" />
                ) : (
                    <div className="flex gap-0.5 items-end h-4">
                        {[1, 2, 3].map((i) => (
                            <motion.div
                                key={i}
                                className="w-[3px] h-4 origin-bottom bg-[#FCD116] rounded-full"
                                animate={{ scaleY: [0.2, 1, 0.2] }}
                                transition={{
                                    repeat: Infinity,
                                    duration: 0.8,
                                    delay: i * 0.15,
                                    ease: "easeInOut"
                                }}
                            />
                        ))}
                    </div>
                )}
            </motion.button>
        </>
    );
}
