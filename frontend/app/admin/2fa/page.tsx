'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Shield, CircleNotch as Loader2, Key as KeyRound } from '@phosphor-icons/react';

export default function Admin2FAPage() {
    const router = useRouter()
    const searchParams = useSearchParams()
    // Validation stricte du paramètre next : prévient l'open redirect post-2FA
    const rawNext = searchParams.get('next') || ''
    const next = /^\/admin\/[a-zA-Z0-9/_-]*$/.test(rawNext) ? rawNext : '/admin'  // /admin/dashboard n'existe pas (404)

    const [code, setCode] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        inputRef.current?.focus()
    }, [])

    async function handleVerify(e: React.FormEvent) {
        e.preventDefault()
        if (code.length !== 6) return

        setLoading(true)
        setError('')

        try {
            const res = await fetch('/api/admin/2fa/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code, action: 'login' }),
            })
            const data = await res.json()

            if (!res.ok) {
                setError(data.error || 'Code incorrect')
                setCode('')
                inputRef.current?.focus()
            } else {
                router.push(next)
            }
        } catch {
            setError('Erreur réseau')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-panel-surface flex items-center justify-center p-4">
            <div className="bg-panel-surface border border-panel-border rounded-xl p-8 w-full max-w-sm shadow-2xl">
                <div className="flex flex-col items-center mb-6">
                    <div className="w-16 h-16 rounded-full bg-panel-badge border border-panel-border-strong flex items-center justify-center mb-4">
                        <Shield className="w-8 h-8 text-panel-muted" />
                    </div>
                    <h1 className="text-xl font-medium text-panel-heading">Vérification 2FA</h1>
                    <p className="text-panel-muted text-sm text-center mt-1">
                        Entrez le code à 6 chiffres de votre application d&apos;authentification
                    </p>
                </div>

                <form onSubmit={handleVerify} className="space-y-4">
                    <div>
                        <label className="text-panel-text text-sm font-medium block mb-2">
                            <KeyRound className="w-4 h-4 inline mr-1" />
                            Code TOTP
                        </label>
                        <input aria-label="Code TOTP"
                            ref={inputRef}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            value={code}
                            onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="123456"
                            className="w-full bg-panel-alt border border-panel-border rounded-lg px-4 py-3 text-panel-heading text-center text-2xl  font-mono focus:outline-none focus:border-panel-accent transition-colors"
                            autoComplete="one-time-code"
                        />
                    </div>

                    {error && (
                        <p className="text-panel-retard text-sm text-center bg-panel-badge border border-panel-border rounded-lg px-3 py-2">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={loading || code.length !== 6}
                        className="w-full bg-panel-action hover:bg-panel-action-hover disabled:opacity-50 disabled:cursor-not-allowed text-panel-on-action font-semibold py-3 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                        {loading ? (
                            <><Loader2 className="w-5 h-5 animate-spin" /> Vérification...</>
                        ) : (
                            <><Shield className="w-5 h-5" /> Vérifier</>
                        )}
                    </button>
                </form>

                <p className="text-panel-muted text-xs text-center mt-4">
                    Utilisez Google Authenticator, Authy ou toute app compatible TOTP
                </p>
            </div>
        </div>
    )
}
