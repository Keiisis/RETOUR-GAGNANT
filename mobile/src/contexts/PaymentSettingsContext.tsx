import React, { createContext, useContext, useEffect, useState } from 'react'
import { fetchWithTimeout } from '../lib/fetch'

/* ══════════════════════════════════════════════════════════════════════════
   PaymentSettingsContext : preloads Kkiapay public key + sandbox flag at app
   start so the payment modal opens instantly (no round-trip when the user
   taps "Pay").

   Source : GET /api/settings/payment, celle du site. L'application lisait la
   table `settings` sans `kkiapay_enabled` : un Kkiapay coupé par l'admin
   s'ouvrait quand même. Règle du web : actif seulement si
   `kkiapay_enabled === 'true'` ET clé publique présente. Lecture impossible
   = paiement fermé (rien n'est supposé actif).
   ══════════════════════════════════════════════════════════════════════════ */

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

interface PaymentSettings {
    kkiapayPublicKey: string | null
    kkiapaySandbox: boolean
    /** Kkiapay ouvert par l'admin (settings.kkiapay_enabled). */
    kkiapayEnabled: boolean
    loaded: boolean
    /** Relit les réglages et rend ce qui vient d'être lu (état React pas encore à jour). */
    refresh: () => Promise<LectureReglages>
}

export interface LectureReglages { cle: string | null; sandbox: boolean; actif: boolean }

const PaymentSettingsContext = createContext<PaymentSettings>({
    kkiapayPublicKey: null,
    kkiapaySandbox: false,
    kkiapayEnabled: false,
    loaded: false,
    refresh: async () => ({ cle: null, sandbox: false, actif: false }),
})

export const usePaymentSettings = () => useContext(PaymentSettingsContext)

export function PaymentSettingsProvider({ children }: { children: React.ReactNode }) {
    const [kkiapayPublicKey, setKey] = useState<string | null>(null)
    const [kkiapaySandbox, setSandbox] = useState(false)
    const [kkiapayEnabled, setEnabled] = useState(false)
    const [loaded, setLoaded] = useState(false)

    const fetchSettings = async (): Promise<LectureReglages> => {
        let lu: LectureReglages = { cle: null, sandbox: false, actif: false }
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/settings/payment`, { timeoutMs: 12000 })
            const data = (res.ok ? await res.json().catch(() => ({})) : {}) as Record<string, unknown>
            lu = {
                cle: data.kkiapay_public_key ? String(data.kkiapay_public_key) : null,
                sandbox: data.kkiapay_sandbox === 'true',
                actif: data.kkiapay_enabled === 'true',
            }
        } catch { /* lecture impossible : paiement fermé */ }
        setKey(lu.cle)
        setSandbox(lu.sandbox)
        setEnabled(lu.actif)
        setLoaded(true)
        return lu
    }

    useEffect(() => { fetchSettings() }, [])

    return (
        <PaymentSettingsContext.Provider value={{ kkiapayPublicKey, kkiapaySandbox, kkiapayEnabled, loaded, refresh: fetchSettings }}>
            {children}
        </PaymentSettingsContext.Provider>
    )
}
