// ══════════════════════════════════════════════════════════════
//  Après le widget : que dire au client ? Point d'entrée UNIQUE des pages.
//
//  Chaque page appelait sa route de confirmation à sa façon et prenait toute
//  réponse sans `success: true` pour un échec : commande annulée, « Paiement
//  échoué » affiché, alors que le client était débité. Ici, une seule lecture
//  du contrat de /api/checkout/verify (même contrat pour les devis, factures,
//  frais Logement et recherche ancestrale) :
//
//    confirme       payé et rattaché
//    refuse         refus de l'opérateur (PAIEMENT_REFUSE) : nouvel essai permis
//    a_regulariser  encaissé, mais rien à solder (montant, commande close,
//                   transaction déjà utilisée, séjour sans place, tarif
//                   indisponible) : ne pas repayer
//    attente        pas tranché après une minute d'essais : ne pas repayer
//
//  Une page n'annule JAMAIS une commande sur l'une de ces réponses.
//
//  Rechargement : un paiement lancé est gardé dans ce navigateur, par cible
//  (commande d'un produit, document, séjour…). useSuiviPaiement reprend la
//  vérification au chargement ; la page n'affiche pas son bouton tant que
//  `suivi` est rempli.
// ══════════════════════════════════════════════════════════════
import { useCallback, useEffect, useRef, useState } from 'react'

export type IssuePaiement = 'confirme' | 'attente' | 'refuse' | 'a_regulariser'

/** Écran sans bouton de paiement. `ref` : transaction, sinon commande ou dossier. */
export interface SuiviPaiement { issue: 'attente' | 'a_regulariser'; ref: string }

/** Textes communs, à passer par t() (la page garde son style). */
export const TEXTES_PAIEMENT = {
    attente: {
        titre: 'Paiement en cours de vérification',
        texte: 'Votre paiement n’est pas encore confirmé. Ne payez pas une seconde fois et gardez cette référence.',
    },
    a_regulariser: {
        titre: 'Paiement reçu',
        texte: 'L’équipe régularise votre paiement et vous contacte. Ne payez pas une seconde fois et gardez cette référence.',
    },
    refuse: 'Le paiement a été refusé par l’opérateur. Vous pouvez réessayer.',
} as const

type Corps = Record<string, unknown>
type Appel = (url: string, init: RequestInit) => Promise<Response>

const ENCAISSE_NON_RATTACHE = new Set(['MONTANT_INCORRECT', 'TRANSACTION_DEJA_UTILISEE', 'COMMANDE_NON_PAYABLE', 'COMMANDE_INTROUVABLE', 'TARIF_INDISPONIBLE'])

/** `null` : pas tranché (202, 429, 5xx), à redemander. */
function lire(statut: number, corps: Corps): IssuePaiement | null {
    if (corps.success === true) return corps.sejour === 'a_regulariser' ? 'a_regulariser' : 'confirme'
    if (corps.code === 'PAIEMENT_REFUSE') return 'refuse'
    if (ENCAISSE_NON_RATTACHE.has(String(corps.code))) return 'a_regulariser'
    // Autre 4xx (session expirée, requête incomplète…) : redemander n'y changerait rien, et rien ne dit que le client n'est pas débité.
    return statut >= 400 && statut < 500 && statut !== 408 && statut !== 429 ? 'attente' : null
}

const LIMITE_MS = 60_000
const PAUSES_MS = [0, 3_000, 7_000, 15_000, 30_000]

/**
 * Fait trancher le serveur : cinq essais au plus, une minute au plus.
 * `corps` rendu : la dernière réponse lue (acompte, solde…).
 */
export async function verifierPaiement(
    demande: Corps,
    url = '/api/checkout/verify',
    appeler: Appel = fetch,
): Promise<{ issue: IssuePaiement; corps: Corps }> {
    const fin = Date.now() + LIMITE_MS
    let corps: Corps = {}
    for (const pause of PAUSES_MS) {
        if (Date.now() + pause >= fin) break
        if (pause) await new Promise(r => setTimeout(r, pause))
        const coupure = new AbortController()
        const minuteur = setTimeout(() => coupure.abort(), fin - Date.now())
        try {
            const res = await appeler(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(demande),
                signal: coupure.signal,
            })
            corps = (await res.json()) ?? {}
            const issue = lire(res.status, corps)
            if (issue) return { issue, corps }
        } catch { /* réseau coupé, réponse illisible ou délai atteint : essai suivant */ } finally {
            clearTimeout(minuteur)
        }
    }
    return { issue: 'attente', corps }
}

/* ── Garde locale ─────────────────────────────────────────────── */

const PREFIXE = 'rgb-paiement:'
/** Oubliée ensuite : le webhook ou l'équipe ont traité le paiement. */
const GARDE_MS = 24 * 60 * 60_000
/** Délai du cron orders-abandon (un Mobile Money se décide en quelques minutes) : « pas tranché » ne bloque plus le bouton ensuite. */
const ATTENTE_MS = 90 * 60_000

interface Garde extends SuiviPaiement { demande: Corps; url: string; le: number }

function lireGarde(cible: string): Garde | null {
    try {
        const g = JSON.parse(localStorage.getItem(PREFIXE + cible) || 'null') as Garde | null
        return g && Date.now() - g.le < GARDE_MS ? g : null
    } catch { return null }
}

function ecrireGarde(cible: string | null, g: Garde | null) {
    if (!cible) return
    try {
        if (g) localStorage.setItem(PREFIXE + cible, JSON.stringify(g))
        else localStorage.removeItem(PREFIXE + cible)
    } catch { /* navigation privée, stockage plein : pas de reprise, le webhook reste */ }
}

/**
 * Vérification d'un paiement pour une page. `cible` : ce que l'on paie
 * (`document:<id>`, `service:fa`…), `null` tant qu'elle est inconnue ou déjà
 * réglée. `conclure` : appelé une fois le paiement confirmé ou refusé, que la
 * vérification vienne d'être lancée ou soit reprise au chargement.
 * `suivi` rempli : écran sans bouton de paiement.
 */
export function useSuiviPaiement(
    cible: string | null,
    conclure: (issue: 'confirme' | 'refuse', corps: Corps) => void,
    appeler?: Appel,
) {
    const [suivi, setSuivi] = useState<SuiviPaiement | null>(null)
    // Dernier rendu ; `cible` indéfinie une fois la page démontée.
    const courant = useRef<{ cible?: string | null; conclure: typeof conclure; appeler?: Appel }>({ cible, conclure, appeler })
    useEffect(() => {
        courant.current = { cible, conclure, appeler }
        return () => { courant.current = { conclure, appeler } }
    })

    const trancher = useCallback(async (g: Garde): Promise<IssuePaiement> => {
        ecrireGarde(cible, g)
        const { issue, corps } = await verifierPaiement(g.demande, g.url, courant.current.appeler)
        // Page quittée ou cible changée : la garde reste, la prochaine ouverture dira l'issue au client.
        if (courant.current.cible !== cible) return issue
        if (issue === 'confirme' || issue === 'refuse') {
            ecrireGarde(cible, null)
            setSuivi(null)
            courant.current.conclure(issue, corps)
        } else if (issue === 'attente' && Date.now() - g.le > ATTENTE_MS) {
            ecrireGarde(cible, null)
            setSuivi(null)
        } else {
            ecrireGarde(cible, { ...g, issue })
            setSuivi({ issue, ref: g.ref })
        }
        return issue
    }, [cible])

    useEffect(() => {
        const g = cible ? lireGarde(cible) : null
        void Promise.resolve().then(() => {
            if (courant.current.cible !== cible) return
            setSuivi(g && { issue: g.issue, ref: g.ref })
            // « a_regulariser » : tranché et tracé ; rappeler le serveur préviendrait l'équipe une seconde fois.
            if (g?.issue === 'attente') void trancher(g)
        })
    }, [cible, trancher])

    /** Fait trancher le serveur. `ref` : ce que le client garde sous les yeux. */
    const verifier = useCallback((demande: Corps, ref: string, url = '/api/checkout/verify') =>
        trancher({ demande, url, ref, issue: 'attente', le: Date.now() }), [trancher])

    /** Paiement lancé, fenêtre refermée sans transaction : écran d'attente tout de suite, vérification derrière. */
    const garder = useCallback((demande: Corps, ref: string, url?: string) => {
        setSuivi({ issue: 'attente', ref })
        void verifier(demande, ref, url)
    }, [verifier])

    return { suivi, verifier, garder }
}
