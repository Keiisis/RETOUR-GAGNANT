/* ═══════════════════════════════════════════════════════════
   Paiement en vérification — un débit ne se paie jamais deux fois.

   Le verrou est posé dès que le client lance le paiement dans le widget, puis complété par la transaction.
   Il est gardé dans MMKV, PAR COMPTE (`paiement-suivi:<compte>:<cible>`) : il survit à la fermeture de
   l'app et à la déconnexion, un autre compte ne le voit pas. Tant qu'il existe, la cible (billet,
   proposition, séjour, devis, service, panier) n'ouvre plus de paiement.

   UNE source : le serveur. `interroger` lui envoie la transaction quand elle est connue (il la vérifie et
   solde la cible), sinon lit GET /api/mobile/paiements/etat ; `decider` (lib/paiement-decision) dit s'il
   faut lever. Ni le widget, ni la file d'envois, ni le statut d'un écran ne lèvent un verrou.
   ═══════════════════════════════════════════════════════════ */
import { useCallback, useEffect, useState } from 'react'
import { authHeaders } from '../config/api'
import { fetchWithTimeout, phraseRefus } from './fetch'
import { DELAI_NOUVEL_ESSAI_MS, decider, lectureEnvoi, lectureEtat, type Decision, type Lecture } from './paiement-decision'
import { ecrireJson, lireJson, stockage, supprimer } from './stockage'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const PREFIXE = 'paiement-suivi:'

export interface PaiementSuivi {
    /** « billet:<événement> », « proposition:<id> », « devis:<id> », « sejour:<code> », « service:fa », « boutique »… */
    cible: string
    /** Commande ; inscription pour un billet ; document pour un devis ou une facture. */
    order_id: string
    /** Vide tant que le widget n'a rendu aucune transaction. */
    transaction_id: string
    service: string
    /** Heure de la tentative. */
    date: number
    /** a_regulariser : le serveur a reçu l'argent mais ne peut pas solder la cible, l'équipe s'en charge. */
    etat: 'verification' | 'a_regulariser'
    /** Boutique : pièces de CETTE commande, seules retirées du panier une fois payées. */
    pieces?: { id: string; quantite: number }[]
}
export type NouveauPaiement = Omit<PaiementSuivi, 'date' | 'etat'>

const cle = (compte: string, cible: string) => `${PREFIXE}${compte}:${cible}`

export function lirePaiementSuivi(compte: string | null | undefined, cible: string | null | undefined): PaiementSuivi | null {
    if (!compte || !cible) return null
    return lireJson<PaiementSuivi>(cle(compte, cible))
}

export function noterPaiementSuivi(compte: string | null | undefined, p: PaiementSuivi): void {
    if (!compte) return
    ecrireJson(cle(compte, p.cible), p)
}

export function leverPaiementSuivi(compte: string | null | undefined, cible: string): void {
    if (!compte) return
    supprimer(cle(compte, cible))
}

/** Tous les paiements en vérification du compte (cible commençant par `prefixe` si donné). */
export function paiementsSuivis(compte: string | null | undefined, prefixe = ''): PaiementSuivi[] {
    if (!compte) return []
    const debut = `${PREFIXE}${compte}:${prefixe}`
    return stockage.getAllKeys()
        .filter(k => k.startsWith(debut))
        .map(k => lireJson<PaiementSuivi>(k))
        .filter((p): p is PaiementSuivi => !!p)
}

/* ── Le serveur ───────────────────────────────────────────── */

export interface Issue {
    etat: Decision
    /** Action attendue du client (session à rouvrir), à passer à `t()`. */
    phrase?: string
}
interface Reponse { lecture: Lecture; phrase?: string }

const type = (cible: string) => (cible.startsWith('devis:') ? 'document' : cible.startsWith('billet:') ? 'billet' : cible.startsWith('proposition:') ? 'proposition' : 'commande')

async function appeler<L>(chemin: string, lire: (statut: number, corps: unknown) => L, init?: { method: string; body: string }): Promise<{ lecture: L | 'injoignable'; phrase?: string }> {
    try {
        const res = await fetchWithTimeout(`${API_BASE}${chemin}`, {
            ...init, headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, timeoutMs: init ? 25000 : 15000,
        })
        const corps: unknown = await res.json().catch(() => null)
        const phrase = res.status === 401 ? phraseRefus(401, (corps as { code?: unknown } | null)?.code) ?? undefined : undefined
        return { lecture: lire(res.status, corps), phrase }
    } catch (e) {
        if (__DEV__) console.warn('[paiement-suivi]', chemin, e)
        return { lecture: 'injoignable' }
    }
}

/** Remet la transaction au serveur, qui la vérifie et solde la cible (routes rejouables sans doublon). */
function envoyer(p: NouveauPaiement) {
    const genre = type(p.cible)
    const [chemin, method, corps] = genre === 'billet'
        ? ['/api/mobile/events', 'PATCH', { registration_id: p.order_id, transaction_id: p.transaction_id }] as const
        : genre === 'document'
            ? [`/api/mobile/invoices/${p.order_id}/payer`, 'POST', { transaction_id: p.transaction_id }] as const
            : ['/api/checkout/verify', 'POST', { order_id: p.order_id, transaction_id: p.transaction_id }] as const
    return appeler(chemin, lectureEnvoi, { method, body: JSON.stringify(corps) })
}

async function interroger(p: PaiementSuivi): Promise<Reponse> {
    if (p.transaction_id && p.etat !== 'a_regulariser') {
        const { lecture, phrase } = await envoyer(p)
        if (lecture) return { lecture, phrase }
    }
    /* La commande d'une proposition disparaît une fois soldée : c'est la proposition qu'on interroge. */
    const genre = type(p.cible)
    const id = genre === 'proposition' ? p.cible.slice('proposition:'.length) : p.order_id
    const tx = p.transaction_id ? `&tx=${encodeURIComponent(p.transaction_id)}` : ''
    return appeler(`/api/mobile/paiements/etat?type=${genre}&id=${encodeURIComponent(id)}${tx}`, lectureEtat)
}

/** Interroge le serveur et applique sa réponse au verrou. Ne lève jamais d'exception. */
async function trancher(compte: string | null | undefined, p: PaiementSuivi): Promise<Issue> {
    const { lecture, phrase } = await interroger(p)
    /* Le verrou a changé pendant l'appel (transaction arrivée, nouvelle tentative) : cette réponse ne le concerne plus. */
    const actuel = lirePaiementSuivi(compte, p.cible)
    if (actuel && (actuel.date !== p.date || actuel.transaction_id !== p.transaction_id)) return { etat: 'attente' }
    const etat = decider(p, Date.now() - p.date, lecture)
    if (etat === 'paye' || etat === 'nouvel_essai') leverPaiementSuivi(compte, p.cible)
    else if (actuel) noterPaiementSuivi(compte, { ...p, etat: etat === 'a_regulariser' ? etat : 'verification' })
    return { etat, phrase }
}

/** À appeler quand le widget rend une transaction : verrou d'abord (l'app peut être tuée), serveur ensuite. */
export function conclurePaiement(compte: string | null | undefined, p: NouveauPaiement): Promise<Issue> {
    const verrou: PaiementSuivi = { ...p, date: Date.now(), etat: 'verification' }
    noterPaiementSuivi(compte, verrou)
    return trancher(compte, verrou)
}

/** Relit le serveur pour une cible en vérification ; null s'il n'y a pas de verrou. */
export async function relirePaiementSuivi(compte: string | null | undefined, cible: string): Promise<Issue | null> {
    const p = lirePaiementSuivi(compte, cible)
    return p ? trancher(compte, p) : null
}

/** En arrière-plan (réseau revenu, app au premier plan) : le serveur reçoit les transactions en attente même
    si l'écran n'est jamais rouvert. Le verrou n'est pas touché : l'écran concerné lira la réponse. */
export function renvoyerTransactions(compte: string): void {
    for (const p of paiementsSuivis(compte)) {
        if (p.transaction_id && p.etat !== 'a_regulariser' && Date.now() - p.date > 60_000) void envoyer(p)
    }
}

/* ── Textes ───────────────────────────────────────────────── */

/** Sous le titre « Paiement interrompu » : on ne sait pas si le client a validé sur son téléphone. */
export const PHRASE_INTERROMPU_SUITE = 'Si vous avez validé sur votre téléphone, il apparaîtra sous quelques minutes. Sinon, vous pourrez payer de nouveau 30 minutes après cet essai.'

/** Refus de l'opérateur : nouvel essai possible. */
export const PHRASE_REFUS_OPERATEUR = 'L’opérateur a refusé ce paiement. Vous pouvez réessayer. Si votre compte a été débité, contactez l’agence avec la référence ci-dessous.'

/** Titre et phrase (à passer à `t()`) d'un verrou ; `contacter` : proposer d'écrire à l'équipe. */
export function textesPaiementSuivi(p: Pick<PaiementSuivi, 'etat' | 'transaction_id'> & { date?: number }): { titre: string; phrase: string; contacter: boolean } {
    if (p.etat === 'a_regulariser') return {
        titre: 'Paiement reçu',
        phrase: 'Votre paiement est reçu. L’équipe régularise votre dossier et vous contacte. Ne payez pas une seconde fois et conservez la référence.',
        contacter: true,
    }
    const ancien = !!p.date && Date.now() - p.date > DELAI_NOUVEL_ESSAI_MS
    if (p.transaction_id) return {
        titre: 'Paiement en cours de vérification',
        phrase: 'Votre paiement est en cours de confirmation. Vous n’avez rien à refaire : il apparaîtra ici dès qu’il sera confirmé. Conservez la référence.',
        contacter: ancien,
    }
    return ancien
        ? {
            titre: 'Paiement non confirmé pour le moment',
            phrase: 'Nous n’avons pas encore de réponse pour ce paiement. Actualisez dans quelques minutes, ou écrivez à l’équipe avec la référence ci-dessous.',
            contacter: true,
        }
        : { titre: 'Paiement interrompu', phrase: PHRASE_INTERROMPU_SUITE, contacter: false }
}

/** Issue à montrer (textes français à passer à `t()`, phrases en morceaux). */
export interface IssueAffichee {
    etat: 'succes' | 'attente' | 'echec'
    titre?: string
    phrases: string[]
}

export function issueAffichee(issue: Issue, transactionId: string): IssueAffichee {
    if (issue.etat === 'paye') return { etat: 'succes', phrases: [] }
    if (issue.etat === 'nouvel_essai') return { etat: 'echec', titre: 'Paiement non confirmé', phrases: [PHRASE_REFUS_OPERATEUR] }
    const { titre, phrase } = textesPaiementSuivi({ etat: issue.etat === 'a_regulariser' ? issue.etat : 'verification', transaction_id: transactionId })
    return { etat: 'attente', titre, phrases: issue.phrase ? [issue.phrase, phrase] : [phrase] }
}

/* ── Crochet d'écran ──────────────────────────────────────── */

/**
 * Verrou de la cible pour ce compte, relu au serveur à l'ouverture et à chaque `relire()`.
 * `confirme` : le paiement que la relecture vient de lever parce que le serveur l'a encaissé.
 * `conclure` : vérification après le widget ; `enCours` pendant ce temps, verrou déjà visible.
 */
export function usePaiementSuivi(compte: string | null | undefined, cible: string | null | undefined) {
    const [suivi, setSuivi] = useState<PaiementSuivi | null>(() => lirePaiementSuivi(compte, cible))
    const [confirme, setConfirme] = useState<PaiementSuivi | null>(null)
    const [enCours, setEnCours] = useState(false)
    /** Lecture locale seule, sans appel réseau. */
    const rafraichir = useCallback(() => setSuivi(lirePaiementSuivi(compte, cible)), [compte, cible])
    const relire = useCallback(async () => {
        const avant = lirePaiementSuivi(compte, cible)
        setSuivi(avant)
        if (!avant) return
        const issue = await trancher(compte, avant)
        if (issue.etat === 'paye') setConfirme(avant)
        setSuivi(lirePaiementSuivi(compte, cible))
    }, [compte, cible])
    useEffect(() => { void relire() }, [relire])
    const conclure = useCallback(async (p: Omit<NouveauPaiement, 'cible'>): Promise<Issue> => {
        if (!cible) return { etat: 'attente' }
        setEnCours(true)
        const attendue = conclurePaiement(compte, { ...p, cible })
        rafraichir()
        try { return await attendue } finally { setEnCours(false); rafraichir() }
    }, [compte, cible, rafraichir])
    return { suivi, relire, rafraichir, confirme: confirme?.cible === cible ? confirme : null, conclure, enCours }
}
