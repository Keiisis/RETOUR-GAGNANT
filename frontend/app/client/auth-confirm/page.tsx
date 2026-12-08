'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import { CheckCircle as CheckCircle2, CircleNotch as Loader2, Shield, ArrowRight, WarningCircle as AlertCircle } from '@phosphor-icons/react';

export default function AuthConfirmPage() {
    const [status, setStatus] = useState<'loading' | 'verified' | 'no_session' | 'error'>('loading')
    const [countdown, setCountdown] = useState(3)

    useEffect(() => {
        const check = async () => {
            try {
                // Petite attente pour laisser Supabase traiter les tokens depuis le hash URL
                await new Promise(r => setTimeout(r, 800))

                const { data: { session } } = await supabase.auth.getSession()

                if (session) {
                    setStatus('verified')
                    // Countdown avant redirection automatique
                    let count = 3
                    const timer = setInterval(() => {
                        count--
                        setCountdown(count)
                        if (count <= 0) {
                            clearInterval(timer)
                            window.location.href = '/client/dashboard'
                        }
                    }, 1000)
                    return () => clearInterval(timer)
                } else {
                    // Pas de session : email confirmé mais pas connecté automatiquement
                    setStatus('no_session')
                }
            } catch {
                setStatus('error')
            }
        }

        check()
    }, [])

    return (
        <div className="min-h-screen bg-nexus-deep flex items-center justify-center p-4 relative overflow-hidden">
            {/* Background */}
            <div className="absolute inset-0 pointer-events-none">
            </div>

            <motion.div
                initial={{ opacity: 0, y: 32, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="w-full max-w-[420px] relative z-10 text-center"
            >
                {/* Logo */}
                <motion.div
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
                    className="inline-flex items-center justify-center w-[72px] h-[72px] rounded-2xl bg-panel-action p-[2px] mb-5 "
                >
                    <div className="w-full h-full bg-nexus-deep rounded-[14px] flex items-center justify-center">
                        <Shield size={32} className="text-[var(--panel-accent)]" />
                    </div>
                </motion.div>

                <div className="bg-panel-surface border border-panel-border rounded-xl p-8 shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
                    {/* Loading */}
                    {status === 'loading' && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                            <Loader2 size={40} className="text-[var(--panel-accent)] animate-spin mx-auto" />
                            <p className="text-panel-heading font-medium text-lg">Vérification en cours...</p>
                            <p className="text-panel-muted text-sm">Votre compte est en train d’être confirmé.</p>
                        </motion.div>
                    )}

                    {/* Verified : session active */}
                    {status === 'verified' && (
                        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4">
                            <div className="w-16 h-16 rounded-full bg-panel-accent-soft border border-panel-border-strong flex items-center justify-center mx-auto">
                                <CheckCircle2 size={32} className="text-panel-accent" />
                            </div>
                            <div>
                                <h1 className="text-2xl font-medium text-panel-heading mb-2">Compte vérifié !</h1>
                                <p className="text-panel-muted text-sm">
                                    Votre adresse email a été confirmée avec succès.<br />
                                    Bienvenue dans votre espace client.
                                </p>
                            </div>
                            <div className="bg-panel-accent-soft border border-panel-border-strong rounded-xl px-4 py-3">
                                <p className="text-panel-accent text-sm font-medium">
                                    Redirection automatique dans <span className="text-panel-heading">{countdown}s</span>...
                                </p>
                            </div>
                            <Link href="/client/dashboard"
                                className="flex items-center justify-center gap-2 w-full bg-panel-action text-panel-on-action font-medium h-11 rounded-xl text-sm   transition-colors">
                                Accéder à mon espace maintenant
                                <ArrowRight size={15} />
                            </Link>
                        </motion.div>
                    )}

                    {/* Email confirmé mais pas de session */}
                    {status === 'no_session' && (
                        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4">
                            <div className="w-16 h-16 rounded-full bg-[var(--panel-accent-soft)] border border-[var(--panel-accent)]/30 flex items-center justify-center mx-auto">
                                <CheckCircle2 size={32} className="text-[var(--panel-accent)]" />
                            </div>
                            <div>
                                <h1 className="text-2xl font-medium text-panel-heading mb-2">Email confirmé !</h1>
                                <p className="text-panel-muted text-sm">
                                    Votre adresse email a été vérifiée avec succès.<br />
                                    Connectez-vous maintenant pour accéder à votre espace.
                                </p>
                            </div>
                            <Link href="/client/login"
                                className="flex items-center justify-center gap-2 w-full bg-panel-action text-panel-on-action font-medium h-11 rounded-xl text-sm   transition-colors">
                                Se connecter
                                <ArrowRight size={15} />
                            </Link>
                        </motion.div>
                    )}

                    {/* Erreur */}
                    {status === 'error' && (
                        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4">
                            <div className="w-16 h-16 rounded-full bg-panel-badge border border-panel-border flex items-center justify-center mx-auto">
                                <AlertCircle size={32} className="text-panel-retard" />
                            </div>
                            <div>
                                <h1 className="text-xl font-medium text-panel-heading mb-2">Lien expiré ou invalide</h1>
                                <p className="text-panel-muted text-sm">
                                    Ce lien de confirmation a peut-être expiré.<br />
                                    Connectez-vous pour en recevoir un nouveau.
                                </p>
                            </div>
                            <Link href="/client/login"
                                className="flex items-center justify-center gap-2 w-full bg-panel-action text-panel-on-action font-medium h-11 rounded-xl text-sm transition-colors">
                                Aller à la connexion
                                <ArrowRight size={15} />
                            </Link>
                        </motion.div>
                    )}
                </div>

                <p className="text-center mt-5 text-panel-faint text-xs">
                    © {new Date().getFullYear()} Retour Gagnant Bénin · Espace Client Sécurisé
                </p>
            </motion.div>
        </div>
    )
}
