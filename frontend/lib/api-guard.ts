// ══════════════════════════════════════════════════════════════
//  GARDE D'API UNIFIÉE
//
//  Toute route qui utilise SUPABASE_SERVICE_ROLE_KEY contourne la RLS :
//  la base ne la protège plus, seule la route le fait. Ce module donne
//  les deux seules gardes légitimes :
//
//   • requireStaff() : la route pilote l'argent ou les données internes
//                       → session admin/agent obligatoire
//   • guardPublic() : la route est publique PAR CONCEPTION (formulaire,
//                       avis, traduction) → pas d'identité, mais un débit
//                       plafonné + analyse de corps, pour que « public »
//                       ne veuille pas dire « illimité ».
//
//  Règle : une route service-role sans l'une des deux est un défaut.
//  Le test tests/api-guards.test.ts le vérifie à chaque commit.
// ══════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from 'next/server'
import { verifyApiAuth } from '@/lib/api-auth'
import {
    rateLimit,
    getClientIp,
    rateLimitHeaders,
    type RateLimitConfig,
} from '@/lib/rate-limit'
import { scanRequestBody } from '@/lib/waf'
import { isLogementAgent } from '@/lib/logement-access'
import { isNationaliteAgent } from '@/lib/nationalite-access'

// ─── Profils de débit pour les routes publiques ───────────────
// Calibrés sur l'usage humain réel, pas sur une valeur ronde :
// un visiteur qui dépasse ces seuils n'est pas un visiteur.

/** Formulaire public écrivant en base (RDV, devis, lead, avis). */
export const PUBLIC_FORM_LIMIT: RateLimitConfig = {
    limit: 5,
    window: 10 * 60_000,
    blockDuration: 30 * 60_000,
    blockMultiplier: 3,
    maxBlockDuration: 24 * 60 * 60_000,
}

/** Route consommant un modèle IA payant (Groq, Gemini) : coût par appel. */
export const AI_LIMIT: RateLimitConfig = {
    limit: 20,
    window: 5 * 60_000,
    blockDuration: 15 * 60_000,
    blockMultiplier: 2,
    maxBlockDuration: 2 * 60 * 60_000,
}

/** Traduction : appelée en rafale au chargement d'une page, donc large. */
export const TRANSLATE_LIMIT: RateLimitConfig = {
    limit: 60,
    window: 60_000,
    blockDuration: 5 * 60_000,
    blockMultiplier: 2,
    maxBlockDuration: 30 * 60_000,
}

/** Compteur/télémétrie (vues d'article, tracking) : volumineux mais trivial. */
export const TELEMETRY_LIMIT: RateLimitConfig = {
    limit: 120,
    window: 60_000,
    blockDuration: 5 * 60_000,
    blockMultiplier: 2,
    maxBlockDuration: 30 * 60_000,
}

/**
 * Dépôt de fichiers par un client.
 *
 * Le dossier nationalité demande 11 pièces justificatives : une limite de
 * formulaire classique bloquerait un client légitime au milieu de son
 * envoi. On plafonne haut, mais on plafonne.
 */
/**
 * Dépôt de pièces justificatives.
 *
 * 40 par quart d'heure était calibré sur UN dossier déposé UNE fois. La
 * réalité : le formulaire de nationalité réclame 17 pièces sur le web et
 * jusqu'à 25 emplacements en mobile, dont plusieurs acceptent plusieurs
 * fichiers. Un client qui reprend son dépôt après un paiement refusé —
 * exactement ce que fait quelqu'un dont la carte étrangère passe mal —
 * franchissait le plafond et se voyait refuser ses propres pièces.
 *
 * 120 couvre trois dépôts complets. Le garde-fou reste réel : au-delà, le
 * blocage tient un quart d'heure et double à chaque récidive, plafonné à
 * deux heures. Et le compteur suit le DOSSIER (en-tête `x-rgb-flow`), pas
 * l'adresse : deux personnes derrière la même IP d'opérateur ne se
 * pénalisent plus l'une l'autre. L'IP garde un plafond large en plus
 * (PLAFOND_IP_FLUX), l'en-tête étant choisi par le client.
 */
export const UPLOAD_LIMIT: RateLimitConfig = {
    limit: 120,
    window: 15 * 60_000,
    blockDuration: 15 * 60_000,
    blockMultiplier: 2,
    maxBlockDuration: 2 * 60 * 60_000,
}

/** Messagerie support en direct : un échange normal est bavard. */
export const CHAT_LIMIT: RateLimitConfig = {
    limit: 30,
    window: 5 * 60_000,
    blockDuration: 10 * 60_000,
    blockMultiplier: 2,
    maxBlockDuration: 60 * 60_000,
}

/**
 * Anti-abus d'INSCRIPTION, par IP.
 *
 * `EMAIL_LIMIT` (3 par quart d'heure) reste le bon quota pour une ADRESSE,
 * mais appliqué à une IP il devient un piège : les opérateurs mobiles
 * africains placent des milliers d'abonnés derrière une seule adresse
 * publique (CGNAT), et le Wi-Fi d'un cybercafé ou d'une famille fait pareil.
 * Le 4e inscrit d'un même opérateur était donc bloqué UNE HEURE, et chaque
 * nouvel essai triplait la peine — jusqu'à 24 h. Un jour de lancement, cela
 * ferme la porte à des quartiers entiers.
 *
 * Ce plafond-ci ne vise que la ferme à comptes : assez haut pour qu'aucun
 * groupe humain ne l'atteigne, assez bas pour qu'un script se fasse cueillir.
 */
export const INSCRIPTION_IP_LIMIT: RateLimitConfig = {
    limit: 40,
    window: 15 * 60_000,
    blockDuration: 15 * 60_000,
    blockMultiplier: 2,
    maxBlockDuration: 2 * 60 * 60_000,
}

/** Envoi d'e-mail déclenché par un anonyme : protège le quota SMTP.
 *  À passer avec un IDENTIFIANT (l'adresse email), jamais par IP seule. */
export const EMAIL_LIMIT: RateLimitConfig = {
    limit: 3,
    window: 15 * 60_000,
    blockDuration: 60 * 60_000,
    blockMultiplier: 3,
    maxBlockDuration: 24 * 60 * 60_000,
}

// ─── Garde publique ───────────────────────────────────────────

/** Plafond par IP d'un flux `x-rgb-flow` : N fois la limite du flux (IP partagées, CGNAT). */
const PLAFOND_IP_FLUX = 5

/**
 * Plafonne le débit d'une route publique.
 *
 * Retourne une réponse 429 prête à renvoyer, ou `null` si la requête passe.
 * La clé combine le nom de la route et l'IP : saturer le formulaire de RDV
 * ne doit pas bloquer la newsletter pour le même visiteur.
 *
 *   const trop = guardPublic(request, 'rendez-vous', PUBLIC_FORM_LIMIT)
 *   if (trop) return trop
 */
export function guardPublic(
    request: Request,
    route: string,
    config: RateLimitConfig = PUBLIC_FORM_LIMIT,
    identifier?: string,
): NextResponse | null {
    // Clé de débit : un identifiant de flux (dossier/e-mail/jeton) quand la route
    // en fournit un, sinon l'IP. Indispensable pour les flux publics multi-pièces
    // (dépôt nationalité) : sur IP PARTAGÉE (mobile CGNAT, VPN, réseau d'entreprise),
    // plusieurs clients derrière la même IP épuisaient le quota et se bloquaient
    // mutuellement. Clé par dossier → chacun a son propre compteur, jamais bloqué
    // « par IP ». La détection d'attaque reste assurée par le WAF (middleware).
    const key = identifier && identifier.trim() ? identifier.trim().slice(0, 80) : getClientIp(request)
    let result = rateLimit(`${route}:${key}`, config)
    /* L'en-tête `x-rgb-flow` est choisi par le client : en changer à chaque
       requête remettait le compteur à zéro. Quand la clé est ce flux, l'IP
       est aussi plafonnée (×PLAFOND_IP_FLUX, marge pour les IP partagées) :
       le flux complète l'IP, il ne la remplace jamais. */
    if (result.allowed && key === flowKey(request)) {
        result = rateLimit(`${route}:ip:${getClientIp(request)}`, { ...config, limit: config.limit * PLAFOND_IP_FLUX })
    }
    if (result.allowed) return null

    return NextResponse.json(
        {
            error: 'Trop de requêtes. Réessayez dans quelques minutes.',
            retryAfter: result.retryAfter,
        },
        { status: 429, headers: rateLimitHeaders(result) },
    )
}

/**
 * Garde publique complète : débit + analyse structurelle du corps.
 *
 * Renvoie `{ rejection }` non nul dès qu'un des deux refuse, et `body`
 * déjà parsé : la route NE DOIT PAS refaire `request.json()`, le flux
 * ayant été consommé.
 */
/**
 * Identifiant de flux transmis par le client sur les parcours publics
 * multi-requêtes (formulaire + dépôt de pièces nationalité) via l'en-tête
 * `x-rgb-flow`. Permet de plafonner le débit PAR DOSSIER plutôt que par IP,
 * pour ne jamais bloquer un client légitime derrière une IP partagée
 * (mobile CGNAT / VPN). Retourne `undefined` si absent → repli sur l'IP.
 */
export function flowKey(request: Request): string | undefined {
    const v = request.headers.get('x-rgb-flow')?.trim()
    return v && v.length >= 6 ? v.slice(0, 80) : undefined
}

export async function guardPublicBody(
    request: Request,
    route: string,
    config: RateLimitConfig = PUBLIC_FORM_LIMIT,
    identifier?: string,
): Promise<{ body: unknown; rejection: NextResponse | null }> {
    const trop = guardPublic(request, route, config, identifier)
    if (trop) return { body: undefined, rejection: trop }

    const { body, rejection } = await scanRequestBody(request)
    return { body, rejection }
}

// ─── Garde interne ────────────────────────────────────────────

export interface StaffGuard {
    ok: boolean
    userId?: string
    role?: string
    /** Réponse 401/403 à renvoyer telle quelle si `ok` est faux. */
    response?: NextResponse
    /** true si le rôle fait partie des rôles administrateurs. */
    isAdmin: boolean
}

const ADMIN_ROLES = ['admin', 'super_admin', 'superadmin']

/**
 * Exige une session interne.
 *
 * `'agent'` accepte les agents ET les admins (un admin peut tout ce que
 * peut un agent) ; `'admin'` n'accepte que les rôles administrateurs.
 * `isAdmin` est renvoyé pour le cloisonnement : un agent ne voit que ses
 * propres écritures, un admin voit toutes celles de l'équipe.
 *
 *   const g = await requireStaff(request, 'agent')
 *   if (!g.ok) return g.response!
 *   if (!g.isAdmin) query = query.eq('agent_id', g.userId)
 */
export async function requireStaff(
    // `Request` et non `NextRequest` : beaucoup de routes du projet sont
    // typées avec le Request standard. verifyApiAuth ne lit que les cookies,
    // présents dans les deux, et fait déjà le cast en interne.
    request: Request,
    role: 'admin' | 'agent' = 'admin',
): Promise<StaffGuard> {
    const auth = await verifyApiAuth(request as NextRequest, role)
    if (!auth.authenticated) {
        return { ok: false, response: auth.error, isAdmin: false }
    }
    return {
        ok: true,
        userId: auth.userId,
        role: auth.role,
        isAdmin: !!auth.role && ADMIN_ROLES.includes(auth.role),
    }
}

/**
 * Garde de la gestion Logement : accepte les administrateurs OU l'agent
 * nommément autorisé (voir lib/logement-access). Tout autre agent est refusé.
 */
export async function requireLogementManager(request: Request): Promise<StaffGuard> {
    const g = await requireStaff(request, 'agent') // admins + agents authentifiés
    if (!g.ok) return g
    if (g.isAdmin || isLogementAgent(g.userId)) return g
    return {
        ok: false,
        isAdmin: false,
        response: NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 }),
    }
}

/**
 * Garde des opérations admin de l'onglet Nationalité : accepte les
 * administrateurs OU l'agent nommément autorisé (voir lib/nationalite-access).
 */
export async function requireNationaliteManager(request: Request): Promise<StaffGuard> {
    const g = await requireStaff(request, 'agent') // admins + agents authentifiés
    if (!g.ok) return g
    if (g.isAdmin || isNationaliteAgent(g.userId)) return g
    return {
        ok: false,
        isAdmin: false,
        response: NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 }),
    }
}

// ─── Garde des tâches planifiées ──────────────────────────────

/**
 * Exige le secret de cron.
 *
 * Vercel Cron envoie `Authorization: Bearer $CRON_SECRET`. On accepte aussi
 * `x-cron-secret` pour un déclenchement manuel. Si `CRON_SECRET` n'est pas
 * défini en production, on REFUSE : une variable oubliée ne doit pas ouvrir
 * la route à tout Internet.
 */
/** Égalité de chaînes en temps constant (durée fonction de la seule longueur du secret `attendu`). Sans node:crypto : utilisable partout. */
export function egalTempsConstant(recu: string, attendu: string): boolean {
    let diff = recu.length ^ attendu.length
    for (let i = 0; i < attendu.length; i++) {
        diff |= (recu.charCodeAt(i) || 0) ^ attendu.charCodeAt(i)
    }
    return diff === 0
}

export function requireCron(request: Request): NextResponse | null {
    const secret = process.env.CRON_SECRET || ''

    if (!secret) {
        if (process.env.NODE_ENV === 'production') {
            // 503 et non 401 : ce n'est pas un appel illégitime, c'est une
            // variable d'environnement manquante. Un cron muet renvoyait le
            // même 401 qu'une attaque : impossible à diagnostiquer dans les
            // logs Vercel. Le message dit quoi faire.
            console.error(
                '[cron] CRON_SECRET absent : tâche planifiée non exécutée. ' +
                'Définissez la variable dans Vercel › Settings › Environment Variables.',
            )
            return NextResponse.json(
                {
                    error: 'CRON_SECRET non configuré : exécution refusée.',
                    remede: 'Ajoutez CRON_SECRET aux variables d’environnement du projet.',
                },
                { status: 503 },
            )
        }
        return null // développement local : on laisse passer
    }

    const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
    const header = request.headers.get('x-cron-secret') || ''
    // Comparaison en temps constant : `===` s'arrête au premier caractère
    // différent, ce qui laisse deviner le secret caractère par caractère.
    // Les deux en-têtes sont toujours comparés (pas de court-circuit).
    const okBearer = egalTempsConstant(bearer, secret)
    const okHeader = egalTempsConstant(header, secret)
    if (okBearer || okHeader) return null

    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
}
