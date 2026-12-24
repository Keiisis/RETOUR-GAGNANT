// ══════════════════════════════════════════════════════════════
//  Messages vocaux : règles communes au navigateur et au serveur (aucun
//  accès réseau ici). Contrat : migration 20261224, section 3.
//  Fichier rangé dans « <conversation>/<nom>.(m4a|webm|ogg) », texte du
//  message toujours rempli : « Message vocal (0:12) ».
// ══════════════════════════════════════════════════════════════

export const BUCKET_VOCAUX = 'messages-vocaux'
export const DUREE_MIN_MS = 1_000
export const DUREE_MAX_ENREGISTREMENT_MS = 180_000
const DUREE_MAX_MS = 600_000
const ONDE_MAX = 64
const BARRES = 48

/** Colonnes d'un vocal ; absentes tant que la migration n'est pas passée. */
export interface ChampsVocal {
    audio_path?: string | null
    audio_duree_ms?: number | null
    audio_onde?: number[] | null
}

/** Un vocal ne part jamais à la traduction ni aux suggestions IA : son texte n'est qu'un libellé. */
export const estVocal = (m: ChampsVocal): boolean => !!m.audio_path

/** « 0:12 » : secondes entières écoulées. */
export function dureeCourte(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const libelleVocal = (ms: number): string => `Message vocal (${dureeCourte(ms)})`

/** Même règle que la contrainte de la base : le fichier est dans le dossier de cette conversation. */
export function cheminVocalValide(chemin: unknown, conversation: string): chemin is string {
    const [dossier, nom, ...reste] = typeof chemin === 'string' ? chemin.split('/') : []
    return !!nom && !reste.length && dossier === conversation.toLowerCase() && /^[A-Za-z0-9_-]{1,80}\.(m4a|webm|ogg)$/.test(nom)
}

/** Vocal reçu par une route : colonnes à enregistrer, ou null s'il est invalide. Le texte est recalculé ici. */
export function lireVocal(corps: { audio_path?: unknown; audio_duree_ms?: unknown; audio_onde?: unknown }, conversation: string) {
    const { audio_path, audio_duree_ms: duree } = corps
    const onde = corps.audio_onde ?? []
    if (!cheminVocalValide(audio_path, conversation)) return null
    if (typeof duree !== 'number' || !Number.isInteger(duree) || duree < 1 || duree > DUREE_MAX_MS) return null
    if (!Array.isArray(onde) || onde.length > ONDE_MAX || !onde.every(n => Number.isInteger(n) && n >= 0 && n <= 100)) return null
    return { content: libelleVocal(duree), audio_path, audio_duree_ms: duree, audio_onde: onde as number[] }
}

/** Ramène les niveaux mesurés à un nombre fixe de barres, 0 à 100 (le plus fort de chaque tranche). */
export function reduireOnde(niveaux: number[], barres = BARRES): number[] {
    return Array.from({ length: barres }, (_, i) => {
        const debut = Math.floor(i * niveaux.length / barres)
        const fin = Math.max(debut + 1, Math.floor((i + 1) * niveaux.length / barres))
        return Math.round(Math.min(100, Math.max(0, ...niveaux.slice(debut, fin).filter(Number.isFinite))))
    })
}

/** AAC d'abord : lu partout, iPhone compris. `contentType` sans « codecs » : le stockage compare le type exact. */
const FORMATS = [
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', contentType: 'audio/mp4', extension: 'm4a' },
    { mimeType: 'audio/webm;codecs=opus', contentType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/ogg', contentType: 'audio/ogg', extension: 'ogg' },
]
export const choisirFormat = (supporte: (mimeType: string) => boolean) => FORMATS.find(f => supporte(f.mimeType)) ?? null

/** Fichier déjà déposé par un envoi précédent : pour un réessai, c'est un succès. */
export const dejaDepose = (erreur: { statusCode?: string | number; message?: string }): boolean =>
    String(erreur.statusCode) === '409' || /already exists/i.test(erreur.message ?? '')
