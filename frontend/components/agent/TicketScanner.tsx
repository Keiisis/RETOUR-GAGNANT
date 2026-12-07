'use client'

/**
 * Scanner terrain : UN SEUL écran plein format pour les billets d'événement,
 * les montées dans la navette et l'accueil au logement (04/12).
 *
 * Pensé pour un agent debout, téléphone dans une main, en plein soleil, avec
 * une file devant lui :
 *  - caméra plein écran, grand cadre de visée, torche quand le téléphone l'a ;
 *  - cible mémorisée (événement, circuit et départ, accueil), proposée par
 *    défaut : le prochain départ ou l'événement du jour, heure du Bénin ;
 *  - verdict en aplat de couleur, lisible à un mètre : VALIDE (vert), DÉJÀ
 *    SCANNÉ (orange, avec l'heure et l'agent du premier scan), REFUSÉ (rouge,
 *    avec la raison) ; vibration et bip ; retour au scan après 2 s ou au
 *    toucher ;
 *  - saisie du code en secours, liste des personnes avec recherche, appel et
 *    WhatsApp, compteur « 32 / 54 montés » ;
 *  - SANS RÉSEAU, RIEN N'EST VALIDÉ (décision de Kevin) : écran bloquant et
 *    « Réessayer ». Aucune file d'attente hors ligne.
 *
 * La décision reste serveur ; ce composant n'affiche que la réponse
 * (components/agent/scanner-outils.ts). Rendu dans un portail, hors du
 * thème du panneau : l'écran caméra reste sombre en thème clair.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
    ArrowClockwise, Bed, Bus, CaretDown, CheckCircle, CircleNotch, Keyboard, Lightning, ListBullets, MagnifyingGlass, Minus, Phone,
    Plus, QrCode, Ticket, WarningCircle, WhatsappLogo, WifiSlash, X, XCircle,
} from '@phosphor-icons/react'
import { useTranslation } from '@/lib/translation'
import { heureBenin, jourBenin, jourCourt, LIBELLES_STATUT, type StatutReservation } from '@/lib/sejours'
import {
    CLE_CIBLE, cibleParDefaut, correspond, extraireCode, lienAppel, lienWhatsApp, lireReponse, memeCible, modeDeCible, urlValidation,
    verdictReseau, type Cible, type ModeScan, type Verdict,
} from './scanner-outils'
import { chargerCibles, chargerDonnees, type DonneesCible, type OffreSejour, type PersonneListe } from './scanner-donnees'

const ZONE = 'rgb-scanner-zone'
const DUREE_VERDICT = 2000
/** Un même code relu dans ce délai après son verdict est ignoré (le QR reste devant l'objectif). */
const ANTI_REPETITION = 4000
const DELAI_RESEAU = 10_000

const COULEURS: Record<Verdict['etat'], string> = {
    ok: '#006B3C',       // vert Bénin assombri : blanc 6,4:1
    deja: '#B45309',     // orange : blanc 5,0:1
    refus: '#B91C1C',    // rouge : blanc 6,5:1
    reseau: '#1F2328',
    confirmer: '#111315',
}

/**
 * Caméra plein écran SANS déformer l'image lue : html5-qrcode lit la vidéo
 * dans les proportions de son élément (videoWidth / clientWidth). Étirer la
 * vidéo en CSS (object-cover sur toute la hauteur) faussait ce rapport et le
 * QR n'était plus reconnu. On garde la taille de l'élément et on l'agrandit
 * par transform, qui ne change pas clientWidth / clientHeight.
 */
function couvrirEcran() {
    const zone = document.getElementById(ZONE)
    const video = zone?.querySelector('video')
    if (!zone || !video || !video.clientWidth || !video.clientHeight) return
    const k = Math.max(zone.clientWidth / video.clientWidth, zone.clientHeight / video.clientHeight)
    video.style.transform = `scale(${k})`
    video.style.transformOrigin = 'center center'
}

/** Bip court : aigu accepté, grave refusé. Aucun fichier à charger. */
function bip(ok: boolean) {
    try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        if (!Ctx) return
        const ctx = new Ctx()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.connect(gain); gain.connect(ctx.destination)
        osc.frequency.value = ok ? 880 : 220
        gain.gain.setValueAtTime(0.06, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (ok ? 0.18 : 0.42))
        osc.start()
        osc.stop(ctx.currentTime + (ok ? 0.2 : 0.45))
        setTimeout(() => ctx.close().catch(() => { }), 700)
    } catch { /* le son est un bonus */ }
}

const VIBRATIONS: Record<Verdict['etat'], number | number[]> = {
    ok: 70, deja: [90, 70, 90], refus: [220, 90, 220], reseau: [220, 90, 220], confirmer: 40,
}

interface Lecteur {
    start: (camera: string | MediaTrackConstraints, config: Record<string, unknown>, ok: (t: string) => void, ko: () => void) => Promise<unknown>
    stop: () => Promise<void>
    clear: () => void
    getRunningTrackCameraCapabilities: () => { torchFeature: () => { isSupported: () => boolean; apply: (v: boolean) => Promise<void> } }
}

export interface ScannerProps {
    /** Cible imposée (écran Séjours, liste des inscrits) ; sinon celle du jour. */
    cible?: Cible | null
    /** Offre déjà chargée par l'écran Séjours (évite une relecture). */
    offre?: OffreSejour | null
    /** Écran Séjours : seulement les cibles des séjours. */
    limiter?: 'sejours'
    onClose: () => void
    /** Après une validation : l'écran appelant recharge ses données. */
    onChange?: () => void
}

export default function TicketScanner({ cible: cibleImposee = null, offre: offreConnue = null, limiter, onClose, onChange }: ScannerProps) {
    const { t } = useTranslation()
    const reduit = useReducedMotion()
    const [monte, setMonte] = useState(false)

    // ─── Cible ───
    const [cible, setCible] = useState<Cible | null>(cibleImposee)
    const [cibles, setCibles] = useState<Cible[] | null>(null)
    const [offres, setOffres] = useState<Map<string, OffreSejour>>(() =>
        new Map(offreConnue ? [[offreConnue.catalogue.evenement.id, offreConnue]] : []))
    const [erreurCibles, setErreurCibles] = useState('')
    const mode: ModeScan | null = cible ? modeDeCible(cible) : null
    const jour = jourBenin()

    // ─── Liste et compteur ───
    const [donnees, setDonnees] = useState<DonneesCible | null>(null)
    const [erreurDonnees, setErreurDonnees] = useState('')
    const [versionDonnees, setVersionDonnees] = useState(0)

    // ─── Écran ───
    const [vue, setVue] = useState<'scan' | 'liste'>('scan')
    const [feuille, setFeuille] = useState<null | 'cible' | 'saisie'>(null)
    const [verdict, setVerdict] = useState<Verdict | null>(null)
    const [dureeMs, setDureeMs] = useState<number | null>(null)
    const [enCours, setEnCours] = useState(false)
    const [enLigne, setEnLigne] = useState(true)
    const [camEtat, setCamEtat] = useState<'attente' | 'ok' | 'refus' | 'absente' | 'insecure'>('attente')
    const [essaiCamera, setEssaiCamera] = useState(0)
    const [torche, setTorche] = useState({ dispo: false, active: false })
    const [recherche, setRecherche] = useState('')
    const [codeManuel, setCodeManuel] = useState('')
    const [arrives, setArrives] = useState(1)

    const lecteurRef = useRef<Lecteur | null>(null)
    const verrouRef = useRef(false)
    const dernierRef = useRef({ code: '', t: 0 })
    const demandeRef = useRef<{ code: string; enregistrer: boolean; personnes?: number } | null>(null)
    const etatRef = useRef({ vue, feuille, verdict: null as Verdict | null, cible: null as Cible | null })
    etatRef.current = { vue, feuille, verdict, cible }
    const retourRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const fermerRef = useRef<HTMLButtonElement>(null)

    useEffect(() => { setMonte(true) }, [])

    // Les offres déjà lues servent aux lectures suivantes sans les relancer.
    const offresRef = useRef(offres)
    offresRef.current = offres

    // Cible du jour : la mémorisée si elle vaut encore aujourd'hui, sinon la prochaine.
    const chargerLesCibles = useCallback(async () => {
        setErreurCibles('')
        try {
            const r = await chargerCibles(jour, limiter === 'sejours' ? 'sejours' : 'tout', offresRef.current)
            setCibles(r.cibles)
            setOffres(r.offres)
            return r.cibles
        } catch (e) {
            setErreurCibles(e instanceof Error ? e.message : String(e))
            setCibles([])
            return []
        }
    }, [jour, limiter])

    const imposee = !!cibleImposee
    useEffect(() => {
        if (imposee) return
        let annule = false
        ;(async () => {
            const liste = await chargerLesCibles()
            if (annule) return
            let memorisee: Cible | null = null
            try { memorisee = JSON.parse(localStorage.getItem(CLE_CIBLE) || 'null') } catch { /* rien de mémorisé */ }
            const retrouvee = memorisee ? liste.find(c => memeCible(c, memorisee as Cible)) : undefined
            setCible(retrouvee ?? cibleParDefaut(liste, heureBenin()))
        })()
        return () => { annule = true }
    }, [imposee, chargerLesCibles])

    const choisir = (c: Cible) => {
        setCible(c)
        setFeuille(null)
        setVerdict(null)
        setVue('scan')
        try { localStorage.setItem(CLE_CIBLE, JSON.stringify(c)) } catch { /* stockage indisponible */ }
    }

    // Liste et compteur de la cible.
    useEffect(() => {
        if (!cible) return
        let annule = false
        ;(async () => {
            try {
                // L'offre déjà lue suffit : un scan ne change que les montées et les arrivées, relues ici.
                const offre = cible.type === 'evenement' ? undefined : offresRef.current.get(cible.evenement_id)
                const r = await chargerDonnees(cible, jour, offre)
                if (annule) return
                setDonnees(r.donnees)
                setErreurDonnees('')
                if (r.offre) {
                    const o = r.offre
                    setOffres(m => new Map(m).set(o.catalogue.evenement.id, o))
                }
            } catch (e) {
                if (!annule) setErreurDonnees(e instanceof Error ? e.message : String(e))
            }
        })()
        return () => { annule = true }
    }, [cible, jour, versionDonnees])

    // Réseau.
    useEffect(() => {
        const maj = () => setEnLigne(navigator.onLine)
        maj()
        window.addEventListener('online', maj)
        window.addEventListener('offline', maj)
        return () => { window.removeEventListener('online', maj); window.removeEventListener('offline', maj) }
    }, [])

    // ─── Verdict ───
    const fermerVerdict = useCallback(() => {
        if (retourRef.current) clearTimeout(retourRef.current)
        retourRef.current = null
        dernierRef.current = { ...dernierRef.current, t: Date.now() }
        setVerdict(null)
    }, [])

    const afficher = useCallback((v: Verdict, debut: number) => {
        setDureeMs(Math.round(performance.now() - debut))
        setVerdict(v)
        dernierRef.current = { code: v.code, t: Date.now() }
        if (v.etat !== 'confirmer') bip(v.etat === 'ok')
        try { navigator.vibrate?.(VIBRATIONS[v.etat]) } catch { /* vibration absente */ }
        if (retourRef.current) clearTimeout(retourRef.current)
        if (v.etat === 'ok' || v.etat === 'deja' || v.etat === 'refus') {
            retourRef.current = setTimeout(() => fermerVerdict(), DUREE_VERDICT)
        }
    }, [fermerVerdict])

    const valider = useCallback(async (brut: string, enregistrer = false, personnes?: number) => {
        const c = etatRef.current.cible
        const code = extraireCode(brut)
        if (!code || !c || verrouRef.current) return
        verrouRef.current = true
        setEnCours(true)
        demandeRef.current = { code, enregistrer, personnes }
        const debut = performance.now()
        // Un scan est une activité : la déconnexion après 30 min d'inactivité ne doit pas tomber en pleine file.
        window.dispatchEvent(new Event('rgb-activite'))
        const m = modeDeCible(c)
        try {
            if (!navigator.onLine) { afficher(verdictReseau(code), debut); return }
            const controle = new AbortController()
            const minuteur = setTimeout(() => controle.abort(), DELAI_RESEAU)
            let res: Response
            try {
                res = await fetch(urlValidation(c), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ticket_code: code, ...(m === 'accueil' && enregistrer ? { enregistrer: true, personnes } : {}) }),
                    signal: controle.signal,
                    cache: 'no-store',
                })
            } finally {
                clearTimeout(minuteur)
            }
            const corps = await res.json().catch(() => ({}))
            const v = lireReponse(m, res.status, corps, code, enregistrer)
            if (v.etat === 'confirmer') setArrives(v.fiche?.personnes ?? 1)
            afficher(v, debut)
            if (v.etat === 'ok') {
                setVersionDonnees(x => x + 1)
                onChange?.()
            }
        } catch {
            // Réseau coupé, délai dépassé : RIEN n'est validé.
            afficher(verdictReseau(code), debut)
        } finally {
            verrouRef.current = false
            setEnCours(false)
        }
    }, [afficher, onChange])

    const reessayer = () => {
        const d = demandeRef.current
        fermerVerdict()
        if (d) valider(d.code, d.enregistrer, d.personnes)
    }

    // Lecture caméra : ignorée pendant un verdict, une feuille ou la liste.
    const surLecture = useCallback((txt: string) => {
        const e = etatRef.current
        if (e.vue !== 'scan' || e.feuille || e.verdict || verrouRef.current) return
        const code = extraireCode(txt)
        if (!code) return
        if (code === dernierRef.current.code && Date.now() - dernierRef.current.t < ANTI_REPETITION) return
        valider(code)
    }, [valider])
    const surLectureRef = useRef(surLecture)
    surLectureRef.current = surLecture

    // ─── Caméra ───
    useEffect(() => {
        if (!monte) return
        if (!window.isSecureContext) { setCamEtat('insecure'); return }
        let annule = false
        setCamEtat('attente')
        ;(async () => {
            try {
                const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode')
                if (annule) return
                const lecteur = new Html5Qrcode(ZONE, {
                    verbose: false,
                    formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
                    // Détecteur natif (Chrome Android) : plus rapide et plus sûr en plein soleil.
                    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
                }) as unknown as Lecteur
                lecteurRef.current = lecteur
                const config = { fps: 12 }
                const lu = (txt: string) => surLectureRef.current(txt)
                try {
                    // Caméra arrière : celle qu'on pointe.
                    await lecteur.start({ facingMode: 'environment' }, config, lu, () => { })
                } catch (e) {
                    if (/permission|denied|notallowed/i.test(e instanceof Error ? `${e.name} ${e.message}` : String(e))) throw e
                    const cameras = await Html5Qrcode.getCameras().catch(() => [])
                    if (!cameras.length) { if (!annule) setCamEtat('absente'); return }
                    await lecteur.start(cameras[cameras.length - 1].id, config, lu, () => { })
                }
                if (annule) { lecteur.stop().then(() => lecteur.clear()).catch(() => { }); return }
                couvrirEcran()
                document.querySelector(`#${ZONE} video`)?.addEventListener('resize', couvrirEcran)
                setCamEtat('ok')
                try {
                    const torcheCam = lecteur.getRunningTrackCameraCapabilities().torchFeature()
                    setTorche({ dispo: torcheCam.isSupported(), active: false })
                } catch { /* pas de torche */ }
            } catch (e) {
                if (annule) return
                const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e)
                setCamEtat(/permission|denied|notallowed/i.test(msg) ? 'refus' : 'absente')
            }
        })()
        return () => {
            annule = true
            const l = lecteurRef.current
            lecteurRef.current = null
            // Libérer la caméra : sinon la LED reste allumée et la ressource verrouillée.
            if (l) l.stop().then(() => l.clear()).catch(() => { try { l.clear() } catch { /* déjà libérée */ } })
        }
    }, [monte, essaiCamera])

    useEffect(() => {
        window.addEventListener('resize', couvrirEcran)
        return () => window.removeEventListener('resize', couvrirEcran)
    }, [])

    const basculerTorche = async () => {
        const l = lecteurRef.current
        if (!l) return
        try {
            await l.getRunningTrackCameraCapabilities().torchFeature().apply(!torche.active)
            setTorche(x => ({ ...x, active: !x.active }))
        } catch { setTorche({ dispo: false, active: false }) }
    }

    // Échap : feuille, puis verdict, puis le scanner.
    useEffect(() => {
        const touche = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return
            const s = etatRef.current
            if (s.feuille) setFeuille(null)
            else if (s.verdict) fermerVerdict()
            else onClose()
        }
        window.addEventListener('keydown', touche)
        return () => window.removeEventListener('keydown', touche)
    }, [fermerVerdict, onClose])

    // Focus : à l'ouverture sur « Fermer », rendu à l'élément d'origine à la fermeture.
    // Le reste de la page devient inerte : Tab ne sort pas du scanner (fenêtre modale).
    useEffect(() => {
        if (!monte) return
        const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const racine = document.querySelector('[data-scanner]')
        const inertes = [...document.body.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== racine && !e.inert)
        for (const e of inertes) e.inert = true
        fermerRef.current?.focus()
        return () => {
            for (const e of inertes) e.inert = false
            avant?.focus()
        }
    }, [monte])

    useEffect(() => () => { if (retourRef.current) clearTimeout(retourRef.current) }, [])

    // ─── Libellés ───
    const cibleTitre = !cible ? '' : cible.type === 'evenement' ? cible.titre : cible.type === 'navette' ? cible.circuit : cible.evenement_titre
    const cibleSous = !cible ? '' : cible.type === 'evenement'
        ? (cible.heure ? t('Entrée · {h}', { h: cible.heure }) : t('Entrée'))
        : cible.type === 'navette'
            ? (cible.depart_id ? `${cible.heure} · ${t(cible.sens)}` : t('Toute la journée'))
            : t('Accueil au logement')
    const evenementSejour = cible && cible.type !== 'evenement' ? cible.evenement_id : null
    const ciblesSejourCourant = useMemo(
        () => (cibles ?? []).filter(c => c.type === 'navette' && c.evenement_id === evenementSejour),
        [cibles, evenementSejour])

    const changerMode = async (m: 'montee' | 'accueil') => {
        if (!cible || cible.type === 'evenement' || mode === m) return
        if (m === 'accueil') { choisir({ type: 'accueil', evenement_id: cible.evenement_id, evenement_titre: cible.evenement_titre, heure: '' }); return }
        const liste = cibles ?? await chargerLesCibles()
        const navettes = liste.filter(c => c.type === 'navette' && c.evenement_id === cible.evenement_id)
        const choix = cibleParDefaut(navettes, heureBenin())
        if (choix) choisir(choix)
        else setFeuille('cible')
    }

    const personnesFiltrees = (donnees?.personnes ?? []).filter(p => correspond(recherche, p.nom, p.code))

    if (!monte) return null

    const cadre = (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
            <div className="relative aspect-square w-[min(72vw,22rem)]">
                {(['left-0 top-0 border-l-4 border-t-4 rounded-tl-3xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-3xl',
                    'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-3xl', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-3xl'] as const).map(c => (
                    <span key={c} className={`absolute h-14 w-14 border-white ${c}`} />
                ))}
            </div>
        </div>
    )

    const ecran = (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Scanner')}
            data-scanner
            data-mode={mode ?? ''}
            className="fixed inset-0 z-[300] flex flex-col overflow-hidden bg-[#0B0D0E] text-white font-sans"
            style={{ colorScheme: 'dark' }}
        >
            {/* Caméra plein écran, sous tout le reste */}
            <div className="absolute inset-0">
                {/* La vidéo garde ses proportions (la lecture du QR en dépend) ; elle est
                    agrandie par transform pour couvrir l'écran (couvrirEcran). */}
                <div id={ZONE} className="flex h-full w-full items-center justify-center overflow-hidden [&_img]:hidden" />
                {camEtat === 'ok' && vue === 'scan' && cadre}
                {/* Voile haut et bas : texte lisible sur n'importe quelle image */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/80 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/85 to-transparent" />
            </div>

            {/* ── En-tête : fermer, cible, torche ── */}
            <div className="relative z-10 flex items-center gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
                <button ref={fermerRef} type="button" onClick={onClose} aria-label={t('Fermer le scanner')}
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm active:scale-95">
                    <X size={22} weight="bold" />
                </button>
                <button type="button" onClick={() => { setFeuille('cible'); if (!cibles) chargerLesCibles() }}
                    data-cible-bouton
                    aria-label={t('Changer ce que je contrôle : {c}', { c: `${cibleTitre} ${cibleSous}`.trim() || t('aucune cible') })}
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-full bg-black/55 py-1.5 pl-4 pr-3 text-left backdrop-blur-sm active:scale-[0.98]">
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold leading-tight">{cible ? cibleTitre : (cibles ? t('Choisir quoi contrôler') : t('Chargement…'))}</span>
                        {cible && <span className="block truncate text-[13px] leading-tight text-white/80">{cibleSous}</span>}
                    </span>
                    <CaretDown size={18} className="shrink-0 text-white/80" aria-hidden />
                </button>
                {torche.dispo && (
                    <button type="button" onClick={basculerTorche} aria-pressed={torche.active} aria-label={t('Torche')}
                        className={`grid h-12 w-12 shrink-0 place-items-center rounded-full backdrop-blur-sm active:scale-95 ${torche.active ? 'bg-[#FCD116] text-black' : 'bg-black/55 text-white'}`}>
                        <Lightning size={22} weight={torche.active ? 'fill' : 'regular'} />
                    </button>
                )}
            </div>

            {/* ── Compteur et réseau ── */}
            <div className="relative z-10 mt-3 flex flex-col items-center gap-2 px-4">
                {donnees && donnees.total > 0 && (
                    <p data-compteur className="rounded-full bg-black/55 px-4 py-1.5 text-[15px] font-semibold tabular-nums backdrop-blur-sm">
                        <span className="text-[#6EE7B7]">{donnees.faits}</span> / {donnees.total} {t(donnees.unite)}
                    </p>
                )}
                {!enLigne && (
                    <p role="status" className="flex items-center gap-2 rounded-full bg-[#B91C1C] px-4 py-1.5 text-[15px] font-semibold">
                        <WifiSlash size={18} aria-hidden /> {t('Hors réseau : aucun scan ne peut être validé')}
                    </p>
                )}
            </div>

            {/* ── Zone centrale : caméra ou liste ── */}
            <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                {vue === 'scan' ? (
                    <div className="flex flex-1 items-center justify-center px-6">
                        {camEtat === 'attente' && (
                            <p className="flex items-center gap-3 rounded-2xl bg-black/60 px-5 py-4 text-[16px]"><CircleNotch size={22} className="animate-spin" aria-hidden /> {t('Ouverture de la caméra…')}</p>
                        )}
                        {(camEtat === 'refus' || camEtat === 'absente' || camEtat === 'insecure') && (
                            <div className="w-full max-w-sm space-y-4 rounded-3xl bg-[#17191B] p-6 text-[15px] leading-relaxed">
                                <p className="flex items-start gap-3 text-[18px] font-semibold">
                                    <WarningCircle size={26} weight="fill" className="mt-0.5 shrink-0 text-[#FBBF24]" aria-hidden />
                                    {camEtat === 'refus' ? t('La caméra est bloquée')
                                        : camEtat === 'insecure' ? t('La caméra demande une connexion sécurisée')
                                            : t('Aucune caméra disponible')}
                                </p>
                                {camEtat === 'refus' && (
                                    <ul className="space-y-3 text-white/90">
                                        <li><strong className="text-white">{t('Android (Chrome)')}</strong> : {t('touchez le cadenas à gauche de l’adresse, puis Autorisations › Caméra › Autoriser.')}</li>
                                        <li><strong className="text-white">{t('iPhone (Safari)')}</strong> : {t('touchez « aA » dans la barre d’adresse, puis Réglages du site web › Caméra › Autoriser.')}</li>
                                    </ul>
                                )}
                                {camEtat === 'insecure' && <p className="text-white/90">{t('Ouvrez l’espace agent par https://www.retourgagnantbenin.bj.')}</p>}
                                <div className="flex flex-col gap-2 pt-1">
                                    {camEtat !== 'insecure' && (
                                        <button type="button" onClick={() => setEssaiCamera(x => x + 1)}
                                            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white text-[16px] font-semibold text-[#111315]">
                                            <ArrowClockwise size={18} aria-hidden /> {t('Réessayer la caméra')}
                                        </button>
                                    )}
                                    <button type="button" onClick={() => setFeuille('saisie')}
                                        className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/15 text-[16px] font-semibold">
                                        <Keyboard size={18} aria-hidden /> {t('Saisir le code')}
                                    </button>
                                </div>
                            </div>
                        )}
                        {camEtat === 'ok' && !cible && cibles && (
                            <p className="rounded-2xl bg-black/60 px-5 py-4 text-center text-[16px]">{t('Rien à contrôler aujourd’hui. Touchez le haut de l’écran pour choisir.')}</p>
                        )}
                    </div>
                ) : (
                    <ListeTerrain
                        personnes={personnesFiltrees}
                        total={donnees?.personnes.length ?? 0}
                        charge={!!donnees}
                        erreur={erreurDonnees}
                        recherche={recherche}
                        setRecherche={setRecherche}
                        mode={mode}
                    />
                )}
            </div>

            {/* ── Bas : mode séjours, saisie, scanner / liste ── */}
            <div className="relative z-10 space-y-3 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
                {cible && cible.type !== 'evenement' && (
                    <div role="group" aria-label={t('Contrôle')} className="mx-auto grid max-w-md grid-cols-2 gap-1 rounded-2xl bg-black/60 p-1 backdrop-blur-sm">
                        {([['montee', t('Montée navette'), Bus], ['accueil', t('Accueil logement'), Bed]] as const).map(([m, libelle, Icone]) => {
                            const indispo = m === 'montee' && cibles !== null && !ciblesSejourCourant.length
                            return (
                                <button key={m} type="button" aria-pressed={mode === m} disabled={indispo}
                                    onClick={() => changerMode(m)} data-mode-bouton={m}
                                    className={`flex h-12 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-colors disabled:opacity-40 ${mode === m ? 'bg-white text-[#111315]' : 'text-white'}`}>
                                    <Icone size={18} aria-hidden /> {libelle}
                                </button>
                            )
                        })}
                    </div>
                )}
                <div className="mx-auto flex max-w-md items-center gap-2">
                    <button type="button" onClick={() => setFeuille('saisie')} disabled={!cible}
                        className="flex h-14 items-center gap-2 rounded-2xl bg-black/60 px-4 text-[15px] font-semibold backdrop-blur-sm disabled:opacity-40">
                        <Keyboard size={20} aria-hidden /> {t('Saisir')}
                    </button>
                    <div role="group" aria-label={t('Affichage')} className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-black/60 p-1 backdrop-blur-sm">
                        {([['scan', t('Scanner'), QrCode], ['liste', t('Liste'), ListBullets]] as const).map(([v, libelle, Icone]) => (
                            <button key={v} type="button" aria-pressed={vue === v} onClick={() => setVue(v)} data-vue-bouton={v}
                                className={`flex h-12 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold ${vue === v ? 'bg-[#008751] text-white' : 'text-white'}`}>
                                <Icone size={18} aria-hidden /> {libelle}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {enCours && !verdict && (
                <div className="absolute inset-0 z-20 grid place-items-center bg-black/40" role="status" aria-label={t('Vérification')}>
                    <CircleNotch size={48} className="animate-spin text-white" />
                </div>
            )}

            {/* ── Verdict plein écran ── */}
            <AnimatePresence>
                {verdict && verdict.etat !== 'confirmer' && (
                    <motion.div
                        key={`${verdict.code}-${verdict.etat}`}
                        role="alert"
                        data-verdict={verdict.etat}
                        data-duree-ms={dureeMs ?? ''}
                        initial={reduit ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
                        onClick={verdict.etat === 'reseau' ? undefined : fermerVerdict}
                        className="absolute inset-0 z-30 flex flex-col items-center justify-center px-6 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-center"
                        style={{ background: COULEURS[verdict.etat] }}
                    >
                        {verdict.etat === 'ok' ? <CheckCircle size={104} weight="fill" aria-hidden />
                            : verdict.etat === 'deja' ? <WarningCircle size={104} weight="fill" aria-hidden />
                                : verdict.etat === 'reseau' ? <WifiSlash size={96} weight="bold" aria-hidden className="text-[#FBBF24]" />
                                    : <XCircle size={104} weight="fill" aria-hidden />}
                        <p className="mt-5 text-[44px] font-black leading-none tracking-tight sm:text-[56px]">{t(verdict.titre)}</p>
                        {verdict.nom && <p className="mt-5 max-w-[22ch] text-[28px] font-semibold leading-tight text-balance">{verdict.nom}</p>}
                        {verdict.ligne && <p className="mt-2 text-[22px] font-semibold tabular-nums text-white/95">{verdict.ligne}</p>}
                        {verdict.fiche && verdict.etat === 'ok' && (verdict.fiche.logement || verdict.fiche.unite) && (
                            <p className="mt-2 text-[18px] text-white/95">{[verdict.fiche.logement, verdict.fiche.unite && t('Unité {u}', { u: verdict.fiche.unite })].filter(Boolean).join(' · ')}</p>
                        )}
                        {verdict.detail && <p className="mt-4 max-w-[30ch] text-[18px] leading-snug text-white/95 text-pretty">{verdict.detail}</p>}
                        {verdict.avertissement && <p className="mt-4 rounded-2xl bg-black/25 px-4 py-2 text-[16px] font-semibold">{verdict.avertissement}</p>}
                        <p className="mt-5 font-mono text-[15px] text-white/85">{verdict.code}</p>

                        {verdict.etat === 'reseau' ? (
                            <div className="mt-8 flex w-full max-w-sm flex-col gap-3">
                                <button type="button" onClick={reessayer}
                                    className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-[17px] font-semibold text-[#111315]">
                                    <ArrowClockwise size={20} aria-hidden /> {t('Réessayer')}
                                </button>
                                <button type="button" onClick={fermerVerdict} className="h-12 rounded-2xl bg-white/15 text-[16px] font-semibold">{t('Annuler')}</button>
                            </div>
                        ) : (
                            <div className="absolute inset-x-6 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-3">
                                <p className="text-[16px] text-white/90">{t('Touchez l’écran pour scanner le suivant')}</p>
                                <span className="block h-1.5 overflow-hidden rounded-full bg-white/25 motion-reduce:hidden" aria-hidden>
                                    <span className="block h-full origin-left rounded-full bg-white" style={{ animation: `rgb-decompte ${DUREE_VERDICT}ms linear forwards` }} />
                                </span>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Accueil : la réservation avant « Valider l'arrivée » ── */}
            {verdict?.etat === 'confirmer' && verdict.fiche && (
                <FeuilleBas titre={verdict.fiche.nom} onFermer={fermerVerdict} attribut="accueil" pied={
                    // Toujours visible au pouce, même quand la fiche est longue (trajets).
                    <>
                        {verdict.fiche.personnes > 1 && (
                            <div className="mb-3 flex items-center justify-between gap-3">
                                <p id="arrives-libelle" className="text-[16px] font-semibold">{t('Personnes arrivées')}</p>
                                <div className="flex items-center gap-2" role="group" aria-labelledby="arrives-libelle">
                                    <button type="button" onClick={() => setArrives(n => Math.max(1, n - 1))} aria-label={t('Une de moins')}
                                        className="grid h-12 w-12 place-items-center rounded-2xl bg-white/15 active:scale-95"><Minus size={20} /></button>
                                    <output className="w-14 text-center text-[24px] font-semibold tabular-nums" aria-live="polite">{arrives}</output>
                                    <button type="button" onClick={() => setArrives(n => Math.min(verdict.fiche?.personnes ?? 1, n + 1))} aria-label={t('Une de plus')}
                                        className="grid h-12 w-12 place-items-center rounded-2xl bg-white/15 active:scale-95"><Plus size={20} /></button>
                                </div>
                            </div>
                        )}
                        <div className="grid grid-cols-[1fr_auto] gap-2">
                            <button type="button" data-valider-arrivee disabled={enCours}
                                onClick={() => { const code = verdict.code; setVerdict(null); valider(code, true, arrives) }}
                                className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#008751] text-[17px] font-semibold text-white disabled:opacity-60">
                                <CheckCircle size={22} weight="fill" aria-hidden /> {t('Valider l’arrivée')}
                            </button>
                            <button type="button" onClick={fermerVerdict} className="h-14 rounded-2xl bg-white/10 px-5 text-[16px] font-semibold">{t('Annuler')}</button>
                        </div>
                    </>
                }>
                    {verdict.avertissement && (
                        <p className="mb-3 flex items-start gap-2 rounded-2xl bg-[#B45309] px-4 py-3 text-[16px] font-semibold">
                            <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden /> {verdict.avertissement}
                        </p>
                    )}
                    <FicheResa fiche={verdict.fiche} />
                </FeuilleBas>
            )}

            {/* ── Saisie du code ── */}
            {feuille === 'saisie' && (
                <FeuilleBas titre={t('Saisir le code')} onFermer={() => setFeuille(null)} attribut="saisie">
                    <form onSubmit={e => { e.preventDefault(); const c = codeManuel; setCodeManuel(''); setFeuille(null); valider(c) }}>
                        <label htmlFor="rgb-code-manuel" className="block text-[15px] text-white/85">
                            {mode === 'entree' ? t('Code imprimé sous le QR du billet') : t('Code imprimé sous le QR du justificatif')}
                        </label>
                        <input
                            id="rgb-code-manuel"
                            value={codeManuel}
                            onChange={e => setCodeManuel(e.target.value.toUpperCase())}
                            placeholder={mode === 'entree' ? 'RGB-XXXX-XXXXXXXX' : 'SEJ-XXXXXXXXXXXX-1-XXXXXXXXXXXXXXXX'}
                            autoFocus
                            autoCapitalize="characters"
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            enterKeyHint="go"
                            inputMode="text"
                            className="mt-2 w-full rounded-2xl border-2 border-white/25 bg-black px-4 py-4 font-mono text-[20px] tracking-wide text-white outline-none placeholder:text-white/40 focus:border-[#34D399]"
                        />
                        <button type="submit" disabled={!codeManuel.trim() || enCours}
                            className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#008751] text-[17px] font-semibold text-white disabled:opacity-50">
                            <CheckCircle size={22} weight="fill" aria-hidden /> {t('Vérifier ce code')}
                        </button>
                    </form>
                </FeuilleBas>
            )}

            {/* ── Choix de la cible ── */}
            {feuille === 'cible' && (
                <FeuilleBas titre={t('Que contrôlez-vous ?')} onFermer={() => setFeuille(null)} attribut="cibles">
                    <ChoixCible cibles={cibles} erreur={erreurCibles} courante={cible} onChoisir={choisir} onRecharger={chargerLesCibles} jour={jour} />
                </FeuilleBas>
            )}
        </div>
    )

    return createPortal(ecran, document.body)
}

// ─── Feuille basse (sur l'écran sombre du scanner) ────────────

function FeuilleBas({ titre, onFermer, attribut, pied, children }: {
    titre: string; onFermer: () => void; attribut: string
    /** Actions collées au bas de la feuille, visibles sans défiler. */
    pied?: React.ReactNode
    children: React.ReactNode
}) {
    const { t } = useTranslation()
    const boite = useRef<HTMLDivElement>(null)
    useEffect(() => {
        const premier = boite.current?.querySelector<HTMLElement>('[data-valider-arrivee]') ?? boite.current?.querySelector<HTMLElement>('input, button:not([data-fermer])')
        ;(premier ?? boite.current)?.focus()
    }, [])
    return (
        <div className="absolute inset-0 z-40 flex flex-col justify-end bg-black/60" onClick={onFermer} data-feuille={attribut}>
            <div ref={boite} role="dialog" aria-modal="true" aria-label={titre} tabIndex={-1} onClick={e => e.stopPropagation()}
                className={`max-h-[88dvh] overflow-y-auto rounded-t-[28px] bg-[#17191B] px-5 pt-3 outline-none ${pied ? '' : 'pb-[calc(1.25rem+env(safe-area-inset-bottom))]'}`}>
                <span className="mx-auto mb-3 block h-1.5 w-12 rounded-full bg-white/25" aria-hidden />
                <div className="mb-4 flex items-start justify-between gap-3">
                    <h2 className="text-[22px] font-semibold leading-tight text-balance">{titre}</h2>
                    <button type="button" data-fermer onClick={onFermer} aria-label={t('Fermer')}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10"><X size={20} /></button>
                </div>
                {children}
                {pied && (
                    <div className="sticky bottom-0 -mx-5 mt-4 border-t border-white/10 bg-[#17191B] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
                        {pied}
                    </div>
                )}
            </div>
        </div>
    )
}

function Ligne({ libelle, children }: { libelle: string; children: React.ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-4 border-b border-white/10 py-3 last:border-0">
            <dt className="shrink-0 text-[15px] text-white/75">{libelle}</dt>
            <dd className="text-right text-[16px] font-semibold">{children}</dd>
        </div>
    )
}

function FicheResa({ fiche }: { fiche: NonNullable<Verdict['fiche']> }) {
    const { t } = useTranslation()
    const payee = fiche.statut === 'payee'
    const sejour = fiche.journees.length
        ? fiche.journees.map(jourCourt).join(', ')
        : fiche.date_arrivee && fiche.date_depart ? `${jourCourt(fiche.date_arrivee)} → ${jourCourt(fiche.date_depart)}` : '-'
    return (
        <dl>
            <Ligne libelle={t('Statut')}>
                <span className={`rounded-full px-3 py-1 text-[15px] ${payee ? 'bg-[#006B3C]' : 'bg-[#B91C1C]'}`}>{t(LIBELLES_STATUT[fiche.statut as StatutReservation] ?? fiche.statut)}</span>
            </Ligne>
            <Ligne libelle={t('Logement')}>{fiche.logement || '-'}</Ligne>
            <Ligne libelle={t('Unité')}>{fiche.unite || t('Non attribuée')}</Ligne>
            <Ligne libelle={fiche.journees.length ? t('Journées') : t('Séjour')}>{sejour}</Ligne>
            <Ligne libelle={t('Personnes')}>{fiche.personnes}</Ligne>
            {!!fiche.trajets.length && (
                <Ligne libelle={t('Trajets')}><span className="block space-y-1">{fiche.trajets.map(x => <span key={x} className="block">{x}</span>)}</span></Ligne>
            )}
            <Ligne libelle={t('Code')}><span className="font-mono text-[15px]">{fiche.code}</span></Ligne>
        </dl>
    )
}

// ─── Liste terrain ────────────────────────────────────────────

const PASTILLES: Record<PersonneListe['etat'], string> = {
    fait: 'bg-[#006B3C] text-white',
    partiel: 'bg-[#B45309] text-white',
    attendu: 'bg-white/15 text-white',
    bloque: 'bg-[#B91C1C] text-white',
}

function ListeTerrain({ personnes, total, charge, erreur, recherche, setRecherche, mode }: {
    personnes: PersonneListe[]; total: number; charge: boolean; erreur: string
    recherche: string; setRecherche: (s: string) => void; mode: ModeScan | null
}) {
    const { t } = useTranslation()
    return (
        <div className="mt-3 flex min-h-0 flex-1 flex-col bg-[#0B0D0E]" data-liste>
            <div className="px-4">
                <label className="relative block">
                    <span className="sr-only">{t('Rechercher par nom ou code')}</span>
                    <MagnifyingGlass size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/60" aria-hidden />
                    <input
                        type="search"
                        value={recherche}
                        onChange={e => setRecherche(e.target.value)}
                        placeholder={t('Nom ou code')}
                        enterKeyHint="search"
                        autoComplete="off"
                        className="h-12 w-full rounded-2xl border border-white/15 bg-[#17191B] pl-12 pr-4 text-[16px] text-white outline-none placeholder:text-white/50 focus:border-[#34D399]"
                    />
                </label>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
                {erreur && <p role="alert" className="rounded-2xl bg-[#B91C1C] px-4 py-3 text-[15px]">{erreur}</p>}
                {!charge && !erreur && <p className="flex items-center gap-2 py-8 text-[16px] text-white/80"><CircleNotch size={20} className="animate-spin" aria-hidden /> {t('Chargement…')}</p>}
                {charge && !personnes.length && (
                    <p className="py-8 text-center text-[16px] text-white/80">
                        {total ? t('Personne ne correspond à « {q} ».', { q: recherche }) : mode === 'accueil' ? t('Aucune arrivée attendue aujourd’hui.') : t('Personne sur cette liste.')}
                    </p>
                )}
                <ul className="space-y-2">
                    {personnes.map(p => {
                        const wa = p.telephone ? lienWhatsApp(p.telephone) : null
                        return (
                            <li key={p.id} data-personne className="rounded-2xl bg-[#17191B] p-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="truncate text-[17px] font-semibold">{p.nom}</p>
                                        {p.code && <p className="mt-0.5 truncate font-mono text-[15px] text-white/75">{p.code}</p>}
                                        {p.sous && <p className="mt-0.5 text-[15px] text-white/80">{p.sous}</p>}
                                    </div>
                                    <span className={`shrink-0 rounded-full px-3 py-1 text-[14px] font-semibold ${PASTILLES[p.etat]}`}>{p.detail}</span>
                                </div>
                                {p.telephone && (
                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                        <a href={lienAppel(p.telephone)} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-[15px] font-semibold">
                                            <Phone size={18} aria-hidden /> {t('Appeler')}
                                        </a>
                                        {wa ? (
                                            <a href={wa} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-[15px] font-semibold">
                                                <WhatsappLogo size={18} aria-hidden /> WhatsApp
                                            </a>
                                        ) : <span />}
                                    </div>
                                )}
                            </li>
                        )
                    })}
                </ul>
            </div>
        </div>
    )
}

// ─── Choix de la cible ────────────────────────────────────────

function ChoixCible({ cibles, erreur, courante, onChoisir, onRecharger, jour }: {
    cibles: Cible[] | null; erreur: string; courante: Cible | null; onChoisir: (c: Cible) => void; onRecharger: () => void; jour: string
}) {
    const { t } = useTranslation()
    if (!cibles) return <p className="flex items-center gap-2 py-6 text-[16px] text-white/85"><CircleNotch size={20} className="animate-spin" aria-hidden /> {t('Chargement…')}</p>
    const actif = (c: Cible) => !!courante && memeCible(c, courante)
    const bouton = (c: Cible, libelle: React.ReactNode, cle: string) => (
        <button key={cle} type="button" onClick={() => onChoisir(c)} aria-pressed={actif(c)}
            className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-[16px] font-semibold ${actif(c) ? 'bg-[#008751] text-white' : 'bg-white/10 text-white'}`}>
            {libelle}
            {actif(c) && <CheckCircle size={20} weight="fill" aria-hidden />}
        </button>
    )
    const evenements = cibles.filter(c => c.type === 'evenement')
    const sejours = [...new Set(cibles.filter(c => c.type !== 'evenement').map(c => (c as { evenement_id: string }).evenement_id))]
    return (
        <div className="space-y-6 text-white" data-choix-cible>
            <p className="text-[15px] text-white/80">{t('Aujourd’hui, {j}', { j: jourCourt(jour) })}</p>
            {erreur && (
                <p role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-[#B91C1C] px-4 py-3 text-[15px]">
                    {erreur} <button type="button" onClick={onRecharger} className="h-10 rounded-xl bg-white/20 px-3 font-semibold">{t('Réessayer')}</button>
                </p>
            )}
            {!cibles.length && !erreur && <p className="text-[16px] text-white/85">{t('Aucun événement, départ ni arrivée aujourd’hui.')}</p>}
            {!!evenements.length && (
                <section className="space-y-2">
                    <h3 className="flex items-center gap-2 text-[16px] font-semibold text-white/85"><Ticket size={18} aria-hidden /> {t('Événements du jour')}</h3>
                    {evenements.map(c => c.type === 'evenement' && bouton(c, <span>{c.titre} <span className="font-normal text-white/80">· {c.heure}</span></span>, c.id))}
                </section>
            )}
            {sejours.map(evId => {
                const duSejour = cibles.filter(c => c.type !== 'evenement' && c.evenement_id === evId)
                const titre = (duSejour[0] as { evenement_titre: string }).evenement_titre
                const circuits = [...new Set(duSejour.filter(c => c.type === 'navette').map(c => (c as { navette_id: string }).navette_id))]
                const accueil = duSejour.find(c => c.type === 'accueil')
                return (
                    <section key={evId} className="space-y-3">
                        <h3 className="text-[18px] font-semibold">{titre}</h3>
                        {circuits.map(nid => {
                            const departs = duSejour.filter(c => c.type === 'navette' && c.navette_id === nid)
                            const circuit = (departs[0] as { circuit: string }).circuit
                            return (
                                <div key={nid} className="space-y-2">
                                    <p className="flex items-center gap-2 text-[15px] text-white/85"><Bus size={18} aria-hidden /> {t('Montée navette')} · {circuit}</p>
                                    <div className="grid grid-cols-2 gap-2">
                                        {departs.map(c => c.type === 'navette' && bouton(c, <span className="tabular-nums">{c.depart_id ? `${c.heure} · ${t(c.sens)}` : t('Toute la journée')}</span>, `${nid}-${c.depart_id}`))}
                                    </div>
                                </div>
                            )
                        })}
                        {accueil && bouton(accueil, <span className="flex items-center gap-2"><Bed size={18} aria-hidden /> {t('Accueil logement')}</span>, `${evId}-accueil`)}
                    </section>
                )
            })}
        </div>
    )
}
