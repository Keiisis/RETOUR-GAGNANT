import React, {
    createContext, useContext, useState, useEffect, useCallback, useMemo, useRef,
} from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { lire, ecrire, supprimer } from '../lib/stockage'
import { ajouterTraductions, lireTraductions, oublierTraductions } from '../lib/db/depots'

// ─── Supported languages (same as website) ───────────────────────────────────

export type LangCode = 'fr' | 'en' | 'es' | 'pt' | 'cr' | 'ht'

export interface LangConfig {
    code: LangCode
    label: string
    nativeLabel: string
}

export const SUPPORTED_LANGUAGES: LangConfig[] = [
    { code: 'fr', label: 'Français',         nativeLabel: 'Français' },
    { code: 'en', label: 'Anglais',           nativeLabel: 'English' },
    { code: 'es', label: 'Espagnol',          nativeLabel: 'Español' },
    { code: 'pt', label: 'Portugais',         nativeLabel: 'Português' },
    { code: 'cr', label: 'Créole',            nativeLabel: 'Kréyòl' },
    { code: 'ht', label: 'Créole haïtien',    nativeLabel: 'Kreyòl Ayisyen' },
]

const DEFAULT_LANG: LangCode = 'fr'
const STORAGE_KEY = '@rg_mobile_lang'
const CACHE_KEY_PREFIX = '@rg_trans_cache_'
// ── CACHE_VERSION ─────────────────────────────────────────────────────────────
// Bump this number to force ALL phones to discard their local translation cache.
// v2: Purged corrupted Creole cache (English translations stored as Creole)
/* 3 (2026-08-20) : purge des traductions ou la MARQUE avait ete traduite
   (« Retour Gagnant Benin » -> « Winning Return Benin »). Les telephones
   gardaient ces textes en cache ; sans ce bump, la correction serveur ne les
   aurait jamais atteints. */
const CACHE_VERSION = 3
const CACHE_VERSION_KEY = '@rg_trans_cache_version'

// ─── Translation API URL ──────────────────────────────────────────────────────
const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

// ─── Context type ─────────────────────────────────────────────────────────────

type Vars = Record<string, string | number>

interface LangContextType {
    lang: LangCode
    langConfig: LangConfig
    setLang: (lang: LangCode) => void
    t: (text: string, vars?: Vars) => string
    isTranslating: boolean
    preloadTexts: (texts: string[]) => void
    retryFailed: () => void
    clearCache: (target?: LangCode) => Promise<void>
}

/* Lot 4 (21/12/2026) : des libellés sont passés en casse normale (« Mes Commandes » → « Mes commandes »,
   « PAIEMENT RÉUSSI » → « Paiement réussi »), apostrophe courbe comprise. La clé change, pas le sens :
   tant que le serveur n'a pas traduit la nouvelle clé, on reprend la traduction déjà connue de
   l'ancienne (même texte à la casse, aux apostrophes et aux espaces près), dans chaque langue. */
const normaliserCle = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr')

// Replace `{key}` placeholders in a string with values from `vars`.
// Translation cache stays template-based : interpolation happens after lookup.
const interpolate = (text: string, vars?: Vars): string => {
    if (!vars) return text
    return text.replace(/\{(\w+)\}/g, (match, key) =>
        Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match
    )
}

/* Espace insécable avant ? ! : ; » et après «, entre un nombre et son unité, après n° : rien ne passe seul à la ligne suivante. */
const composer = (text: string, vars?: Vars) =>
    interpolate(text, vars).replace(/ ([?!:;»])/g, '\u00A0$1').replace(/« /g, '«\u00A0')
        .replace(/(\d) (?=(?:ans?|mois|jours?|FCFA|€)(?![a-zà-ÿ]))/gi, '$1\u00A0').replace(/n° /g, 'n°\u00A0')

// ─── Context ──────────────────────────────────────────────────────────────────

const LangContext = createContext<LangContextType>({
    lang: DEFAULT_LANG,
    langConfig: SUPPORTED_LANGUAGES[0],
    setLang: () => {},
    t: (text, vars) => composer(text, vars),
    isTranslating: false,
    preloadTexts: () => {},
    retryFailed: () => {},
    clearCache: async () => {},
})

export const useLang = () => useContext(LangContext)

// ─── Provider ─────────────────────────────────────────────────────────────────

/* Lecture SYNCHRONE du cache disque (MMKV) : l'ancien chargement asynchrone
   affichait d'abord le francais, puis les traductions arrivaient -- un clignotement
   a chaque lancement. Ici le premier rendu porte deja les textes traduits. */
/* ── Le miroir MMKV, écrit AU PLUS UNE FOIS PAR SECONDE ────────
   MMKV garde une copie du cache de la langue courante, dans un seul objet
   JSON. C'est ce que `lireCacheDisque` relit SYNCHRONEMENT au lancement : sans
   cette copie, le premier rendu se ferait en français le temps qu'une lecture
   SQLite revienne, et l'éclair de français réapparaîtrait.

   Mais réécrire ce bloc à chaque lot reçu coûte de plus en plus cher à mesure
   que le cache grossit. La vérité durable étant désormais en base, ce miroir
   peut attendre : on le regroupe. Un lot arrivé pendant l'attente est inclus
   dans l'écriture suivante — rien ne se perd, et en cas de fermeture brutale
   SQLite a déjà tout. */
let minuterieMiroir: ReturnType<typeof setTimeout> | null = null

function planifierMiroirMmkv(code: LangCode, carte: Map<string, string>): void {
    if (minuterieMiroir) clearTimeout(minuterieMiroir)
    minuterieMiroir = setTimeout(() => {
        minuterieMiroir = null
        try {
            const obj: Record<string, string> = {}
            carte.forEach((v, k) => { obj[k] = v })
            ecrire(`${CACHE_KEY_PREFIX}${code}`, JSON.stringify(obj))
            ecrire(`${CACHE_VERSION_KEY}_${code}`, String(CACHE_VERSION))
        } catch { /* la base garde la vérité : rien de perdu */ }
    }, 1000)
}

function lireCacheDisque(code: LangCode): Map<string, string> {
    if (code === DEFAULT_LANG) return new Map()
    const version = lire(`${CACHE_VERSION_KEY}_${code}`)
    if (version !== String(CACHE_VERSION)) {
        /* Cache d'une version anterieure : il est purge, jamais servi.
           LA BASE AUSSI, imperativement. `CACHE_VERSION` sert a rattraper des
           traductions FAUSSES (v3 : la marque « Retour Gagnant Benin » traduite
           en « Winning Return »). Ne purger que MMKV laisserait ces textes en
           base, et la fusion de demarrage les reinstallerait — la correction
           serveur n'atteindrait jamais le telephone, ce que ce compteur existe
           precisement pour garantir. */
        supprimer(`${CACHE_KEY_PREFIX}${code}`)
        void oublierTraductions(code)
        ecrire(`${CACHE_VERSION_KEY}_${code}`, String(CACHE_VERSION))
        return new Map()
    }
    const brut = lire(`${CACHE_KEY_PREFIX}${code}`)
    if (!brut) return new Map()
    try {
        return new Map<string, string>(Object.entries(JSON.parse(brut)))
    } catch {
        supprimer(`${CACHE_KEY_PREFIX}${code}`)
        return new Map()
    }
}

function lireLangueChoisie(): LangCode {
    const stocke = lire(STORAGE_KEY)
    return stocke && SUPPORTED_LANGUAGES.find(l => l.code === stocke)
        ? (stocke as LangCode)
        : DEFAULT_LANG
}

export function LangProvider({ children }: { children: React.ReactNode }) {
    const [lang, setLangState] = useState<LangCode>(lireLangueChoisie)
    const [cache, setCache] = useState<Map<string, string>>(() => lireCacheDisque(lireLangueChoisie()))
    const [isTranslating, setIsTranslating] = useState(false)

    // Refs to avoid stale closures in flushBatch
    const cacheRef = useRef(cache)
    const langRef = useRef(lang)

    // Keep refs in sync with state
    useEffect(() => { cacheRef.current = cache }, [cache])
    useEffect(() => { langRef.current = lang }, [lang])

    // Batch queue for translations
    const pendingTexts = useRef<Set<string>>(new Set())
    const batchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const isFlushing = useRef(false)

    // ── ANTI-LOOP: Track permanently failed texts ──
    // Texts that failed after max retries are stored here so t() never re-queues them.
    // Cleared when language changes OR when retryFailed() is called (e.g. on foreground).
    const failedForever = useRef<Set<string>>(new Set())

    /* Index des traductions connues par clé normalisée : reprise des anciennes clés (voir normaliserCle). */
    const parCleNormalisee = useMemo(() => {
        const m = new Map<string, string>()
        cache.forEach((v, k) => { const n = normaliserCle(k); if (!m.has(n)) m.set(n, v) })
        return m
    }, [cache])

    // ── Cache du disque quand la langue change ──
    //    Lecture synchrone : le rendu suivant porte deja les traductions.
    const premierRendu = useRef(true)
    useEffect(() => {
        failedForever.current.clear()
        // Au montage, l'etat initial a deja ete lu : ne pas le relire.
        if (premierRendu.current) { premierRendu.current = false } else {
            setCache(lireCacheDisque(lang))
        }

        /* Puis la MÉMOIRE LONGUE, en arrière-plan.
           MMKV ne garde qu'une copie de la langue courante, et elle peut être
           partielle (purge de version, réinstallation, miroir différé jamais
           écrit). La base, elle, a tout et pour toutes les langues : on la
           fusionne dès qu'elle répond. Les valeurs déjà en mémoire gagnent —
           elles sont au moins aussi fraîches. */
        let vivant = true
        lireTraductions(lang).then(depuisBase => {
            if (!vivant || depuisBase.size === 0) return
            setCache(prev => {
                let ajouts = 0
                const next = new Map(prev)
                depuisBase.forEach((cible, source) => {
                    if (!next.has(source)) { next.set(source, cible); ajouts++ }
                })
                if (ajouts === 0) return prev
                if (__DEV__) console.log(`[lang] ${ajouts} traduction(s) reprises de la base`)
                planifierMiroirMmkv(lang, next)
                return next
            })
        })
        return () => { vivant = false }
    }, [lang])

    // ── Persist language choice ──
    const setLang = useCallback((newLang: LangCode) => {
        setLangState(newLang)
        ecrire(STORAGE_KEY, newLang)
        // Clear pending texts + failed set when language changes
        pendingTexts.current.clear()
        failedForever.current.clear()
        if (batchTimer.current) {
            clearTimeout(batchTimer.current)
            batchTimer.current = null
        }
    }, [])

    // ── Batch API call for translations ──
    const retryCount = useRef(0)
    const MAX_RETRIES = 3 // Trois tentatives : un ecran a moitie traduit est pire qu'un ecran lent

    const flushBatch = useCallback(async () => {
        const currentLang = langRef.current
        if (currentLang === DEFAULT_LANG || pendingTexts.current.size === 0) return
        if (isFlushing.current) return // Prevent concurrent flushes

        const texts = Array.from(pendingTexts.current)
        pendingTexts.current.clear()

        // Filter already cached or permanently failed : using ref for latest cache
        const currentCache = cacheRef.current
        const toTranslate = texts.filter(t =>
            !currentCache.has(t) && !failedForever.current.has(t)
        )
        if (toTranslate.length === 0) return

        const CHUNK_SIZE = 24 // Assez gros pour couvrir un ecran en un ou deux appels
        const FETCH_TIMEOUT = 20000 // Lots plus gros -> on laisse un peu plus de temps
        isFlushing.current = true
        setIsTranslating(true)

        const failedTexts: string[] = []

        if (__DEV__) console.log(`[LangContext] Translating ${toTranslate.length} texts in ${Math.ceil(toTranslate.length / CHUNK_SIZE)} chunks (lang=${currentLang}, retry=${retryCount.current})`)

        try {
            for (let i = 0; i < toTranslate.length; i += CHUNK_SIZE) {
                const chunk = toTranslate.slice(i, i + CHUNK_SIZE)
                const chunkNum = Math.floor(i / CHUNK_SIZE) + 1

                try {
                    const controller = new AbortController()
                    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT)

                    const res = await fetch(`${API_BASE}/api/translate`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ texts: chunk, lang: currentLang }),
                        signal: controller.signal,
                    })

                    clearTimeout(timeoutId)

                    if (!res.ok) {
                        if (__DEV__) console.warn(`[LangContext] Chunk ${chunkNum} HTTP ${res.status}`)
                        failedTexts.push(...chunk)
                        continue
                    }

                    const responseText = await res.text()
                    let data: { translations?: Record<string, string> } = {}
                    try { data = JSON.parse(responseText) } catch {
                        if (__DEV__) console.warn(`[LangContext] Chunk ${chunkNum}: invalid JSON`)
                        failedTexts.push(...chunk)
                        continue
                    }

                    const translationsMap = data.translations || {}
                    const translatedCount = Object.keys(translationsMap).length

                    if (translatedCount > 0) {
                        // Find which texts were NOT translated
                        const untranslated = chunk.filter(t => !translationsMap[t])
                        if (untranslated.length > 0) failedTexts.push(...untranslated)

                        /* SQLite : on n'écrit QUE les nouvelles lignes.
                           Le bloc précédent re-sérialisait tout le cache à
                           chaque lot — plus l'utilisateur traduisait, plus
                           chaque phrase coûtait cher à enregistrer. */
                        void ajouterTraductions(currentLang, translationsMap)

                        setCache(prev => {
                            const next = new Map(prev)
                            for (const [key, value] of Object.entries(translationsMap)) {
                                next.set(key, value)
                            }
                            // MMKV : réécriture DIFFÉRÉE (voir `planifierMiroirMmkv`).
                            planifierMiroirMmkv(currentLang, next)
                            return next
                        })
                    } else {
                        failedTexts.push(...chunk)
                    }

                    // Small delay between chunks to avoid rate limiting
                    if (i + CHUNK_SIZE < toTranslate.length) {
                        await new Promise(r => setTimeout(r, 150))
                    }
                } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : ''
                    if (msg.includes('aborted')) {
                        if (__DEV__) console.warn(`[LangContext] Chunk ${chunkNum} timed out`)
                    } else {
                        if (__DEV__) console.warn(`[LangContext] Chunk ${chunkNum} failed: ${msg}`)
                    }
                    failedTexts.push(...chunk)
                }
            }
        } finally {
            isFlushing.current = false
            setIsTranslating(false)
        }

        // ── Handle failed texts ──
        if (failedTexts.length > 0) {
            const uncached = failedTexts.filter(t => !cacheRef.current.has(t))

            if (retryCount.current < MAX_RETRIES && uncached.length > 0) {
                // Retry once after a delay
                retryCount.current++
                if (__DEV__) console.log(`[LangContext] Retry ${retryCount.current}/${MAX_RETRIES}: ${uncached.length} texts in 3s...`)
                for (const t of uncached) pendingTexts.current.add(t)
                setTimeout(flushBatch, 3000)
            } else {
                // MAX RETRIES REACHED : mark texts as permanently failed
                // This STOPS the infinite loop: t() will not re-queue these texts
                // until retryFailed() is called (e.g. when app returns from background)
                if (__DEV__) console.log(`[LangContext] Giving up on ${uncached.length} texts after ${retryCount.current} retries (will retry on app foreground)`)
                for (const t of uncached) {
                    failedForever.current.add(t)
                }
                retryCount.current = 0
            }
            return
        }

        // Success : reset retry counter
        retryCount.current = 0

        // Check if more texts were queued while we were flushing
        if (pendingTexts.current.size > 0) {
            setTimeout(flushBatch, 200)
        }
    }, []) // No dependencies : uses refs for latest state

    // ── t() function : queues text for translation, with optional `{key}` interpolation ──
    const t = useCallback((text: string, vars?: Vars): string => {
        if (!text) return text
        if (lang === DEFAULT_LANG) return composer(text, vars)

        // Return cached translation immediately
        if (cache.has(text)) return composer(cache.get(text)!, vars)

        // If text permanently failed, return original (don't re-queue!)
        if (failedForever.current.has(text)) return composer(parCleNormalisee.get(normaliserCle(text)) ?? text, vars)

        // Queue for batch translation
        if (!pendingTexts.current.has(text)) {
            pendingTexts.current.add(text)

            // Debounce: flush 200ms after last call
            if (batchTimer.current) clearTimeout(batchTimer.current)
            batchTimer.current = setTimeout(() => {
                batchTimer.current = null
                flushBatch()
            }, 200)
        }

        // Ancienne clé déjà traduite (casse ou apostrophe différente) : reprise en attendant la nouvelle.
        return composer(parCleNormalisee.get(normaliserCle(text)) ?? text, vars)
    }, [lang, cache, flushBatch, parCleNormalisee])

    // ── preloadTexts() : immediately queue critical texts for translation ──
    const preloadTexts = useCallback((texts: string[]) => {
        if (lang === DEFAULT_LANG) return
        const currentCache = cacheRef.current
        let hasNew = false
        for (const text of texts) {
            if (text && !currentCache.has(text) && !pendingTexts.current.has(text) && !failedForever.current.has(text)) {
                pendingTexts.current.add(text)
                hasNew = true
            }
        }
        if (hasNew) {
            // Flush immediately (no debounce)
            if (batchTimer.current) clearTimeout(batchTimer.current)
            batchTimer.current = null
            flushBatch()
        }
    }, [lang, flushBatch])

    // ── retryFailed() : reset failedForever and re-queue those texts ──
    // Called on app foreground (network may have recovered) or manually for debug.
    const retryFailed = useCallback(() => {
        if (langRef.current === DEFAULT_LANG) return
        if (failedForever.current.size === 0) return

        const failed = Array.from(failedForever.current)
        failedForever.current.clear()
        retryCount.current = 0

        if (__DEV__) console.log(`[LangContext] retryFailed: re-queueing ${failed.length} texts`)
        for (const text of failed) {
            if (!cacheRef.current.has(text)) {
                pendingTexts.current.add(text)
            }
        }

        if (pendingTexts.current.size > 0) {
            if (batchTimer.current) clearTimeout(batchTimer.current)
            batchTimer.current = null
            flushBatch()
        }
    }, [flushBatch])


    /* Relance automatique des textes abandonnes. Sans cela, une coupure
       reseau d'une seconde laissait un ecran mi-francais mi-anglais jusqu'au
       prochain retour en avant-plan de l'application. */
    useEffect(() => {
        if (lang === DEFAULT_LANG) return
        const id = setInterval(() => { retryFailed() }, 45000)
        return () => clearInterval(id)
    }, [lang, retryFailed])

    // ── clearCache(lang?) : wipe AsyncStorage cache for a language (or all) ──
    const clearCache = useCallback(async (target?: LangCode) => {
        const targets = target ? [target] : SUPPORTED_LANGUAGES.map(l => l.code).filter(c => c !== 'fr')
        for (const code of targets) {
            supprimer(`${CACHE_KEY_PREFIX}${code}`)
            supprimer(`${CACHE_VERSION_KEY}_${code}`)
            // La base est la memoire longue : une purge qui l'oublierait
            // ne purgerait rien du tout.
            await oublierTraductions(code)
        }
        // If we just wiped the active language, clear in-memory cache too
        if (!target || target === langRef.current) {
            failedForever.current.clear()
            setCache(new Map())
        }
        if (__DEV__) console.log(`[LangContext] Cleared cache for: ${targets.join(', ')}`)
    }, [])

    // ── AppState listener: retry failed texts when app returns to foreground ──
    // Network may have recovered while the app was backgrounded.
    useEffect(() => {
        const handleAppStateChange = (next: AppStateStatus) => {
            if (next === 'active' && failedForever.current.size > 0) {
                retryFailed()
            }
        }
        const sub = AppState.addEventListener('change', handleAppStateChange)
        return () => sub.remove()
    }, [retryFailed])

    const langConfig = SUPPORTED_LANGUAGES.find(l => l.code === lang) || SUPPORTED_LANGUAGES[0]

    return (
        <LangContext.Provider value={{ lang, langConfig, setLang, t, isTranslating, preloadTexts, retryFailed, clearCache }}>
            {children}
        </LangContext.Provider>
    )
}
