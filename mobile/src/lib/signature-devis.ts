/* Signature d'un devis : logique extraite de SignatureDevisScreen (sans changement
   de règle) pour servir la feuille unique Signer → Payer.

   Trois cas, tranchés par ce que le client a DÉJÀ décidé dans « Ma signature » :
     · auto_sign = 'auto'  → on signe sans rien demander (réglage choisi une fois) ;
     · auto_sign = 'ask'   → sa signature enregistrée est proposée, il peut en tracer une autre ;
     · auto_sign = 'never' → tracé exigé à chaque fois ;
     · aucune signature    → tracé, avec la possibilité de la mémoriser (case décochée d'office).
   La décision reste SERVEUR : /api/mobile/invoices/[id]/signer (devis du site) ou
   /api/mobile/proposals/[id]/sign (proposition de séjour). */

import { useCallback, useEffect, useRef, useState } from 'react'
import { authHeaders } from '../config/api'
import { useAuth } from '../contexts/AuthContext'
import { useLang } from '../contexts/LangContext'
import { toast } from './feedback'
import { fetchWithTimeout, phraseRefus } from './fetch'
import { cleDuClient, ecrireMemoire, lireMemoire, oublierMemoire } from './memoire'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export type AutoSign = 'ask' | 'auto' | 'never'

export interface CibleSignature {
    /** Devis du site (documents_financiers). */
    documentId?: string
    /** Proposition de séjour. */
    proposalId?: string
    /** Prestations retenues : elles partent avec la signature. */
    selection?: string[]
}

export function useSignatureDevis(cible: CibleSignature, actif: boolean) {
    const { t } = useLang()
    const { profile } = useAuth()
    /* Même clé que l'écran « Ma signature », PROPRE AU CLIENT (téléphone partagé). */
    const cleParaphe = cleDuClient(profile?.id, 'signature')

    const [chargement, setChargement] = useState(() => !lireMemoire(cleParaphe))
    const [envoi, setEnvoi] = useState(false)
    const [signee, setSignee] = useState(false)
    const [automatique, setAutomatique] = useState(false)
    const [signatureEnregistree, setSignatureEnregistree] = useState<string | null>(null)
    const [autoSign, setAutoSign] = useState<AutoSign>('ask')
    const [modeTrace, setModeTrace] = useState(false)
    /* Rien de présélectionné : la signature n'est mémorisée que si la personne le demande. */
    const [memoriser, setMemoriser] = useState(false)

    const signer = useCallback(async (trace?: string) => {
        setEnvoi(true)
        try {
            const url = cible.documentId
                ? `${API_BASE}/api/mobile/invoices/${cible.documentId}/signer`
                : `${API_BASE}/api/mobile/proposals/${cible.proposalId}/sign`
            const res = await fetchWithTimeout(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 20000,
                body: JSON.stringify({
                    signature_data: trace || undefined,
                    memoriser: trace ? memoriser : undefined,
                    auto_sign: trace && memoriser ? autoSign : undefined,
                    selection: cible.selection,
                }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.success) {
                if (__DEV__) console.warn('[Signature] devis', res.status, json?.error)
                /* 403 de phraseRefus = phrase de paiement : ici, c'est le devis qui n'est pas au compte. */
                const p = res.status === 403 && !json?.code
                    ? 'Ce devis ne correspond pas à votre compte.'
                    : phraseRefus(res.status, json?.code)
                toast(t('Signature impossible'), t(p ?? 'Réessayez dans un instant.'))
                return
            }
            if (!json.deja_signee) setAutomatique(!!json.automatique)
            setSignee(true)
        } catch (e) {
            if (__DEV__) console.warn('[Signature] devis', e)
            toast(t('Signature impossible'), t('Vérifiez votre connexion, puis réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }, [cible.documentId, cible.proposalId, cible.selection, memoriser, autoSign, t])

    /* Référence stable : l'effet de lecture ne doit tourner qu'une fois, sinon le mode
       « auto » signerait une seconde fois. */
    const signerRef = useRef(signer)
    useEffect(() => { signerRef.current = signer }, [signer])

    useEffect(() => {
        if (!actif) return
        setSignee(false)
        setModeTrace(false)
        setMemoriser(false)
        let vivant = true
        ;(async () => {
            try {
                const memorise = lireMemoire<{ signature_data?: string; auto_sign?: string }>(cleParaphe)
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/signature`, {
                    headers: { ...(await authHeaders()) },
                    timeoutMs: 15000,
                }).catch(() => null)
                const json = res ? await res.json().catch(() => ({})) : {}
                /* Réponse du serveur = vérité, y compris « aucune signature » ; mémoire hors ligne seulement. */
                const sig = res?.ok ? (json?.signature ?? null) : memorise
                if (sig) ecrireMemoire(cleParaphe, sig)
                else if (res?.ok) oublierMemoire(cleParaphe)
                if (!vivant) return
                const data = sig?.signature_data || null
                const mode: AutoSign = (sig?.auto_sign as AutoSign) || 'ask'
                setSignatureEnregistree(data)
                setAutoSign(mode)
                if (data && mode === 'auto') {
                    setChargement(false)
                    await signerRef.current()
                    return
                }
                if (!data) setModeTrace(true)
            } catch {
                if (vivant) setModeTrace(true)
            } finally {
                if (vivant) setChargement(false)
            }
        })()
        return () => { vivant = false }
    }, [actif, cleParaphe])

    return {
        chargement, envoi, signee, automatique, signatureEnregistree,
        modeTrace, setModeTrace, memoriser, setMemoriser, signer,
    }
}
