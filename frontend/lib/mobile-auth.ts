import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { verifier2FA, COOKIE_2FA } from '@/lib/totp-cookie'

// ══════════════════════════════════════════════════════════════
// Auth API mobile : dérive l'identité du client depuis le JETON
// (Authorization: Bearer <access_token>), jamais depuis un client_id
// fourni dans la requête. Corrige l'IDOR sur /api/mobile/*.
//
// Double authentification (audit app 15/12/2026, I5) : le jeton Supabase
// ne prouve que le mot de passe. Si le compte a activé la 2FA, la requête
// doit aussi porter la preuve signée remise par /api/client/2fa/verify :
// en-tête X-RGB-2FA (app) ou cookie httpOnly du site, même jeton, même clé.
// ══════════════════════════════════════════════════════════════

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

/** En-tête où l'app envoie sa preuve 2FA. */
export const ENTETE_2FA = 'x-rgb-2fa'
/** Code stable du 401 « second facteur manquant » : l'app y reconnaît qu'il faut repasser le défi. */
export const CODE_2FA_REQUISE = '2FA_REQUISE'

// Requêtes refusées faute de second facteur : refusMobile() y lit le motif.
const refusees2FA = new WeakSet<Request>()

function preuve2FA(request: Request): string | undefined {
    const entete = request.headers.get(ENTETE_2FA)
    if (entete) return entete
    const prefixe = `${COOKIE_2FA.client}=`
    const cookie = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(prefixe))
    return cookie ? decodeURIComponent(cookie.slice(prefixe.length)) : undefined
}

/**
 * Vrai si le compte n'a pas activé la 2FA, ou si la requête porte une preuve
 * signée par le serveur, à son nom et non expirée. Base injoignable : refus.
 */
export async function deuxiemeFacteurValide(request: Request, userId: string): Promise<boolean> {
    if (await verifier2FA('client', userId, preuve2FA(request))) return true
    const cleService = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!supabaseUrl || !cleService) return false
    try {
        const { data, error } = await createClient(supabaseUrl, cleService)
            .from('totp_secrets').select('enabled').eq('user_id', userId).maybeSingle()
        if (error) return false
        if (data?.enabled) { refusees2FA.add(request); return false }
        return true
    } catch {
        return false
    }
}

/** Vrai si cette requête a été refusée parce que le second facteur manque. */
export function exige2FA(request: Request): boolean {
    return refusees2FA.has(request)
}

/** Compte du jeton : identifiant et e-mail du COMPTE D'AUTHENTIFICATION (minuscules, '' si absent). */
export interface CompteMobile {
    id: string
    email: string
}

/**
 * Compte authentifié via le Bearer token (2FA comprise), ou null.
 *
 * L'e-mail vient de Supabase Auth, jamais de `client_profiles.email` : le
 * client réécrit lui-même cette colonne (règle client_profiles_proprietaire,
 * sans restriction de colonne). Rattacher des données à l'e-mail du profil
 * servait les factures, billets et dossiers de quiconque y inscrivait
 * l'adresse d'un autre client.
 */
export async function getMobileUser(request: Request): Promise<CompteMobile | null> {
    const authz = request.headers.get('authorization') || ''
    const token = authz.startsWith('Bearer ') ? authz.slice(7).trim() : ''
    if (!token || !supabaseUrl || !supabaseAnonKey) return null
    let compte: CompteMobile
    try {
        const supa = createClient(supabaseUrl, supabaseAnonKey)
        const { data, error } = await supa.auth.getUser(token)
        if (error || !data?.user) return null
        compte = { id: data.user.id, email: String(data.user.email || '').trim().toLowerCase() }
    } catch {
        return null
    }
    return (await deuxiemeFacteurValide(request, compte.id)) ? compte : null
}

/** Retourne l'id du client authentifié via le Bearer token (2FA comprise), ou null. */
export async function getMobileUserId(request: Request): Promise<string | null> {
    return (await getMobileUser(request))?.id ?? null
}

/**
 * Preuve FACULTATIVE, pour les routes que le formulaire web public appelle
 * aussi sans compte :
 *  - aucune en-tête Authorization → `null` (parcours anonyme inchangé) ;
 *  - en-tête présente mais jeton ou 2FA refusés → `'invalide'` (401 par refusMobile) ;
 *  - sinon le compte du jeton : l'enregistrement s'y rattache, jamais à un
 *    client_id ou un e-mail lu dans le corps.
 */
export async function preuveFacultative(request: Request): Promise<CompteMobile | null | 'invalide'> {
    if (!(request.headers.get('authorization') || '').trim()) return null
    return (await getMobileUser(request)) ?? 'invalide'
}

/** Code stable du 403 « compte sans e-mail » (connexion par téléphone ou anonyme). */
export const CODE_COMPTE_SANS_EMAIL = 'COMPTE_SANS_EMAIL'

/**
 * 403 pour un jeton valide dont le compte n'a pas d'e-mail. Les routes qui
 * rattachent un dossier par e-mail ne retombent JAMAIS sur l'e-mail du corps :
 * le dossier porterait le compte de l'appelant et l'adresse d'un tiers.
 */
export function refusCompteSansEmail(extra: Record<string, unknown> = {}): NextResponse {
    return NextResponse.json({
        ...extra,
        error: 'Votre compte n’a pas d’adresse e-mail. Ajoutez-en une à votre compte pour continuer.',
        code: CODE_COMPTE_SANS_EMAIL,
    }, { status: 403 })
}

/** 401 à renvoyer quand l'identité manque ; `code: '2FA_REQUISE'` si seul le second facteur fait défaut. */
export function refusMobile(request: Request, extra: Record<string, unknown> = {}): NextResponse {
    if (exige2FA(request)) {
        return NextResponse.json({ ...extra, error: 'Validation 2FA requise', code: CODE_2FA_REQUISE }, { status: 401 })
    }
    return NextResponse.json({ ...extra, error: 'Non authentifié' }, { status: 401 })
}
