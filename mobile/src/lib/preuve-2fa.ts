import * as SecureStore from 'expo-secure-store'

/* ═══════════════════════════════════════════════════════════
   Preuve de double authentification (audit app 15/12/2026, I5)
   ───────────────────────────────────────────────────────────
   Après un code 2FA valide, le serveur remet un jeton signé
   « échéance.signature », lié au compte (même jeton que le cookie
   du site). L'app le garde dans le trousseau (expo-secure-store,
   jamais MMKV) et l'envoie en en-tête X-RGB-2FA à chaque appel API
   (config/api.ts). C'est le serveur qui décide : sans preuve valide,
   un compte 2FA reçoit 401 { code: '2FA_REQUISE' }.
═══════════════════════════════════════════════════════════ */

export const ENTETE_2FA = 'X-RGB-2FA'
export const CODE_2FA_REQUISE = '2FA_REQUISE'
const CLE = 'rgb_2fa_preuve'

export type Preuve2FA = { uid: string; jeton: string }

let enMemoire: Preuve2FA | null | undefined

export async function lirePreuve2FA(): Promise<Preuve2FA | null> {
    if (enMemoire !== undefined) return enMemoire
    try {
        const [uid, jeton] = String((await SecureStore.getItemAsync(CLE)) || '').split(' ')
        enMemoire = uid && jeton ? { uid, jeton } : null
    } catch {
        enMemoire = null
    }
    return enMemoire
}

export async function garderPreuve2FA(uid: string, jeton: string): Promise<void> {
    enMemoire = { uid, jeton }
    try { await SecureStore.setItemAsync(CLE, `${uid} ${jeton}`) } catch { /* reste en mémoire */ }
}

export async function oublierPreuve2FA(): Promise<void> {
    enMemoire = null
    try { await SecureStore.deleteItemAsync(CLE) } catch { /* rien à effacer */ }
}

/** Preuve à ce compte et pas encore échue (l'échéance est lisible dans le jeton ; seul le serveur vérifie la signature). */
export function preuveValidePour(preuve: Preuve2FA | null, uid: string, maintenant = Date.now()): boolean {
    if (!preuve || preuve.uid !== uid) return false
    const echeance = Number(preuve.jeton.split('.')[0])
    return Number.isFinite(echeance) && echeance * 1000 > maintenant + 60_000
}

// Le serveur a répondu 2FA_REQUISE : AuthContext rouvre le défi.
const ecouteurs = new Set<() => void>()
export function surDefi2FA(f: () => void): () => void {
    ecouteurs.add(f)
    return () => { ecouteurs.delete(f) }
}
export function signalerDefi2FA(): void {
    ecouteurs.forEach(f => f())
}
