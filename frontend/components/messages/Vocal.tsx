'use client'

// ══════════════════════════════════════════════════════════════
//  Messages vocaux : écoute et enregistrement, partagés par les panneaux
//  admin et agent, l'espace client et la bulle de chat du site.
//  Le fichier est privé : dépôt et lien d'écoute passent par la session
//  connectée (règles du stockage), jamais par une clé de service.
//  Règles communes au serveur : lib/messages-vocaux.ts.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { CircleNotch as Loader2, Microphone as Mic, PaperPlaneTilt as Send, Pause, Play, Trash as Trash2 } from '@phosphor-icons/react'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useTranslation } from '@/lib/translation'
import { annoncer } from '@/components/panel/Retours'
import { Bouton, classesBouton } from '@/components/panel/ui'
import {
    BUCKET_VOCAUX, DUREE_MAX_ENREGISTREMENT_MS, DUREE_MIN_MS,
    choisirFormat, dejaDepose, dureeCourte, libelleVocal, reduireOnde, type ChampsVocal,
} from '@/lib/messages-vocaux'

export interface MessageVocal extends ChampsVocal {
    id: string
    conversation_id: string
    role: 'agent' | 'client'
    content: string
    created_at: string
}

const tourne = 'animate-spin motion-reduce:animate-none'

/** Onde en barres : pâle, puis pleine jusqu'à `part` (0 à 1). Couleur du texte autour. */
function Onde({ niveaux, part, fluide = false }: { niveaux: number[]; part: number; fluide?: boolean }) {
    const trace = niveaux.map((n, i) => {
        const demi = Math.max(5, n * 0.46)
        return `M${i + 0.5} ${50 - demi}V${50 + demi}`
    }).join('')
    const barres = (
        <svg viewBox={`0 0 ${niveaux.length} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
            <path d={trace} vectorEffect="non-scaling-stroke" />
        </svg>
    )
    return (
        <span aria-hidden className="relative block h-7 w-full">
            <span className="absolute inset-0 opacity-40">{barres}</span>
            <span className={cn('absolute inset-0', fluide && 'motion-safe:transition-[clip-path] motion-safe:duration-300 motion-safe:ease-linear')} style={{ clipPath: `inset(0 ${100 - part * 100}% 0 0)` }}>{barres}</span>
        </span>
    )
}

// ─── Écoute ───────────────────────────────────────────────────

/** Un seul vocal à la fois dans la page. */
let enLecture: HTMLAudioElement | null = null
function prendreLaParole(a: HTMLAudioElement | null) {
    if (enLecture !== a) enLecture?.pause()
    enLecture = a
}

const VITESSES = [1, 1.5, 2]
const LIEN_S = 3600
const TYPES: Record<string, string> = { m4a: 'audio/mp4', webm: 'audio/webm;codecs=opus', ogg: 'audio/ogg;codecs=opus' }

/** Chrome et Firefox enregistrent sans écrire la durée : tant que le lecteur n'a pas vu la fin, il refuse d'avancer. */
async function allerA(a: HTMLAudioElement, secondes: number) {
    if (Number.isFinite(a.duration)) { a.currentTime = secondes; return }
    const jouait = !a.paused
    a.pause()
    await new Promise<void>((ok, ko) => {
        a.addEventListener('seeked', () => ok(), { once: true })
        a.addEventListener('error', () => ko(new Error('lecture')), { once: true })
        a.currentTime = 1e7
    })
    a.currentTime = secondes
    if (jouait) await a.play()
}

export function LecteurVocal({ message }: { message: ChampsVocal }) {
    const { t } = useTranslation()
    const audio = useRef<HTMLAudioElement>(null)
    const finDuLien = useRef(0)
    const [joue, setJoue] = useState(false)
    const [charge, setCharge] = useState(false)
    const [position, setPosition] = useState(0)
    const [glisse, setGlisse] = useState<number | null>(null)
    const [vitesse, setVitesse] = useState(1)
    const [erreur, setErreur] = useState('')

    const chemin = message.audio_path ?? ''
    const duree = (message.audio_duree_ms ?? 0) / 1000
    const vu = glisse ?? position
    const temps = (s: number) => dureeCourte(s * 1000)

    const echec = (raison = '') => {
        finDuLien.current = 0 // le prochain appui redemande un lien
        const lisible = !!audio.current?.canPlayType(TYPES[chemin.split('.').pop() ?? ''] ?? '')
        setErreur(!lisible ? t('Ce navigateur ne lit pas ce format. Ouvrez la conversation dans Chrome ou Edge.')
            : /not found/i.test(raison) ? t('Ce vocal est introuvable.')
                : t('Lecture impossible. Vérifiez votre connexion, puis réessayez.'))
    }

    const lire = async () => {
        const a = audio.current
        if (!a) return
        if (!a.paused) { a.pause(); return } // même pendant le chargement
        if (charge) return
        setErreur('')
        setCharge(true)
        prendreLaParole(a)
        try {
            if (Date.now() > finDuLien.current) {
                // Dans le geste même : sans ce chargement à vide, Safari refuse une lecture lancée après l'attente du lien.
                a.removeAttribute('src')
                a.load()
                const { data, error } = await supabase.storage.from(BUCKET_VOCAUX).createSignedUrl(chemin, LIEN_S)
                if (error) { echec(error.message); return }
                a.src = data.signedUrl
                a.defaultPlaybackRate = a.playbackRate = vitesse
                finDuLien.current = Date.now() + (LIEN_S - 60) * 1000
            }
            if (enLecture !== a) return // un autre vocal a été lancé pendant l'attente
            const saut = Math.abs(a.currentTime - position) > 0.1
            a.muted = saut
            await a.play()
            if (saut) await allerA(a, position)
        } catch (e) {
            if (!(e instanceof DOMException && e.name === 'AbortError')) echec()
        } finally {
            a.muted = false
            setCharge(false)
        }
    }

    const deplacer = async (secondes: number) => {
        const a = audio.current
        const s = Math.max(0, Math.min(secondes, duree - 0.2))
        setPosition(s)
        if (!a?.readyState || charge) return // pas encore chargé : la lecture partira de là
        setCharge(true)
        try { await allerA(a, s) } catch { echec() } finally { setCharge(false) }
    }

    const auClavier = (e: KeyboardEvent) => {
        const pas = Math.max(1, duree / 20)
        const cible = { ArrowRight: position + pas, ArrowUp: position + pas, ArrowLeft: position - pas, ArrowDown: position - pas, Home: 0, End: duree }[e.key]
        if (cible === undefined) return
        e.preventDefault()
        void deplacer(cible)
    }
    const sousLeDoigt = (e: PointerEvent<HTMLElement>) => {
        const { left, width } = e.currentTarget.getBoundingClientRect()
        return Math.max(0, Math.min(1, (e.clientX - left) / width)) * duree
    }

    const changerVitesse = () => {
        const v = VITESSES[(VITESSES.indexOf(vitesse) + 1) % VITESSES.length]
        setVitesse(v)
        if (audio.current) audio.current.defaultPlaybackRate = audio.current.playbackRate = v
    }
    const vitesseLue = `${String(vitesse).replace('.', ',')}×`

    return (
        <div className="w-64 max-w-full">
            <audio
                ref={audio}
                preload="none"
                onPlay={() => setJoue(true)}
                onPause={() => setJoue(false)}
                onTimeUpdate={e => { if (joue && !charge) setPosition(Math.min(duree, e.currentTarget.currentTime)) }}
                onEnded={e => { if (charge) return; setPosition(0); e.currentTarget.currentTime = 0 }}
                onError={() => { if (!charge) { setJoue(false); echec() } }}
            />
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => void lire()}
                    aria-busy={charge}
                    aria-label={joue ? t('Mettre en pause') : `${t('Écouter le message vocal')}, ${temps(duree)}`}
                    className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full before:absolute before:inset-0 before:rounded-full before:bg-current before:opacity-15 before:transition-opacity hover:before:opacity-25"
                >
                    {charge ? <Loader2 size={18} className={tourne} /> : joue ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
                </button>
                <div
                    role="slider"
                    tabIndex={0}
                    aria-label={t('Position dans le message vocal')}
                    aria-valuemin={0}
                    aria-valuemax={Math.floor(duree)}
                    aria-valuenow={Math.floor(vu)}
                    aria-valuetext={`${temps(vu)} / ${temps(duree)}`}
                    onKeyDown={auClavier}
                    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setGlisse(sousLeDoigt(e)) }}
                    onPointerMove={e => { if (glisse !== null) setGlisse(sousLeDoigt(e)) }}
                    onPointerUp={e => { if (glisse !== null) { setGlisse(null); void deplacer(sousLeDoigt(e)) } }}
                    onPointerCancel={() => setGlisse(null)}
                    className="flex h-11 min-w-0 flex-1 cursor-pointer touch-pan-y select-none items-center rounded"
                >
                    <Onde niveaux={reduireOnde(message.audio_onde ?? [])} part={duree ? vu / duree : 0} fluide={joue && glisse === null} />
                </div>
            </div>
            <div className="flex items-center justify-between pl-[52px] text-xs">
                <span className="tabular-nums">{temps(duree - vu)}</span>
                {/* 44 px à toucher, 24 px de haut dans la bulle. */}
                <button type="button" onClick={changerVitesse} aria-label={`${t('Vitesse de lecture')} : ${vitesseLue}`} className="-my-2.5 -mr-2 h-11 w-11 shrink-0 rounded pr-2 text-right font-medium tabular-nums">
                    {vitesseLue}
                </button>
            </div>
            {erreur && <p role="alert" className="mt-1 text-xs">{erreur}</p>}
        </div>
    )
}

/** Bulle de chat du site : le fichier est privé, seul un client connecté peut l'écouter. Un visiteur garde le texte. */
export function VocalVisiteur({ message }: { message: MessageVocal }) {
    const { t } = useTranslation()
    const [connecte, setConnecte] = useState(false)
    useEffect(() => {
        void supabase.auth.getSession().then(({ data }) => setConnecte(!!data.session))
    }, [])
    if (connecte) return <LecteurVocal message={message} />
    return (
        <>
            {message.content}
            <a href="/client/messages" className="mt-1 flex min-h-11 items-center underline underline-offset-2">{t('Connectez-vous à votre espace client pour l’écouter')}</a>
        </>
    )
}

// ─── Enregistrement ───────────────────────────────────────────

interface Enregistre { blob: Blob; chemin: string; duree: number; onde: number[]; depose?: boolean }

/** Dépose le fichier puis écrit le message. Rejouable : même chemin, jamais deux messages pour un vocal. */
async function envoyerVocal(conversation: string, role: 'agent' | 'client', v: Enregistre): Promise<MessageVocal> {
    if (!v.depose) {
        const { error } = await supabase.storage.from(BUCKET_VOCAUX).upload(v.chemin, v.blob, { contentType: v.blob.type })
        if (error && !dejaDepose(error)) throw error
        v.depose = true
    } else {
        // Le message a pu être écrit sans que la réponse nous parvienne.
        const { data } = await supabase.from('chat_messages').select('*').eq('conversation_id', conversation).eq('audio_path', v.chemin).limit(1)
        if (data?.length) return data[0] as MessageVocal
    }
    const colonnes = { audio_path: v.chemin, audio_duree_ms: v.duree, audio_onde: v.onde }
    if (role === 'client') {
        const { data, error } = await supabase.from('chat_messages')
            .insert({ conversation_id: conversation, role, content: libelleVocal(v.duree), ...colonnes }).select().single()
        if (error) throw error
        return data as MessageVocal
    }
    const res = await fetch('/api/support/agent_reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: conversation, ...colonnes }),
    })
    const recu = await res.json().catch(() => ({}))
    if (!res.ok || !recu.message) throw new Error(recu.error || `HTTP ${res.status}`)
    return recu.message as MessageVocal
}

const PAS_MS = 60
const PAS_PX = 4

/**
 * Zone de saisie avec vocal. `children` reçoit le bouton micro à placer près d'« Envoyer » ;
 * pendant l'enregistrement, la barre du vocal remplace toute la zone.
 * À monter avec `key={conversation}` : changer de fil arrête l'enregistrement.
 */
export function Enregistreur({ conversation, role, onEnvoye, classeMicro, children }: {
    conversation: string
    role: 'agent' | 'client'
    onEnvoye: (message: MessageVocal) => void
    classeMicro?: string
    children: (micro: ReactNode) => ReactNode
}) {
    const { t } = useTranslation()
    const [etape, setEtape] = useState<'repos' | 'demande' | 'enregistre' | 'pret' | 'envoi'>('repos')
    const [vocal, setVocal] = useState<Enregistre | null>(null)
    const [erreur, setErreur] = useState('')
    const prise = useRef<{ niveaux: number[]; debut: number; mesure: number; finir: (suite: 'garder' | 'envoyer' | 'jeter') => void } | null>(null)
    const monte = useRef(true)
    const toile = useRef<HTMLCanvasElement>(null)
    const chrono = useRef<HTMLSpanElement>(null)
    const boutonMicro = useRef<HTMLButtonElement>(null)
    const boutonEnvoi = useRef<HTMLButtonElement>(null)
    const rendreFocus = useRef(false)

    useEffect(() => {
        monte.current = true
        return () => { monte.current = false; prise.current?.finir('jeter') }
    }, [])

    // Le bouton touché disparaît : le clavier retrouve « Envoyer », puis le micro.
    useEffect(() => {
        if (etape === 'enregistre') boutonEnvoi.current?.focus({ preventScroll: true })
        else if (etape === 'repos' && rendreFocus.current) boutonMicro.current?.focus({ preventScroll: true })
        rendreFocus.current = etape !== 'repos' && etape !== 'demande'
    }, [etape])

    // Onde en direct et chronomètre, dessinés hors de React.
    useEffect(() => {
        const c = toile.current, g = c?.getContext('2d')
        if (etape !== 'enregistre' || !c || !g) return
        const calme = matchMedia('(prefers-reduced-motion: reduce)').matches
        const encre = getComputedStyle(c).color
        let image = 0, derniere = 0
        const dessiner = (maintenant: number) => {
            image = requestAnimationFrame(dessiner)
            const p = prise.current
            if (!p || (calme && maintenant - derniere < 250)) return
            derniere = maintenant
            const l = c.clientWidth, h = c.clientHeight, d = devicePixelRatio || 1
            if (c.width !== Math.round(l * d)) { c.width = Math.round(l * d); c.height = Math.round(h * d) }
            g.setTransform(d, 0, 0, d, 0, 0)
            g.clearRect(0, 0, l, h)
            g.strokeStyle = encre
            g.lineWidth = 2
            g.lineCap = 'round'
            g.beginPath()
            let x = l - 1 - (calme ? 0 : Math.min(1, Math.max(0, maintenant - p.mesure) / PAS_MS) * PAS_PX)
            for (let i = p.niveaux.length - 1; i >= 0 && x > 0; i--, x -= PAS_PX) {
                const demi = Math.max(1, p.niveaux[i] / 100 * (h / 2 - 1))
                g.moveTo(x, h / 2 - demi)
                g.lineTo(x, h / 2 + demi)
            }
            g.stroke()
            if (chrono.current) chrono.current.textContent = dureeCourte(maintenant - p.debut)
        }
        image = requestAnimationFrame(dessiner)
        return () => cancelAnimationFrame(image)
    }, [etape])

    /** Sous le micro, et non en avis flottant : il recouvrirait le bouton à retoucher. */
    const dire = (texte: string) => {
        setEtape('repos')
        setErreur(texte)
        setTimeout(() => setErreur(e => e === texte ? '' : e), 8000)
    }

    const envoyer = async (v: Enregistre) => {
        setErreur('')
        setEtape('envoi')
        try {
            const message = await envoyerVocal(conversation, role, v)
            setVocal(null)
            setEtape('repos')
            onEnvoye(message)
        } catch (e) {
            const raison = e instanceof Error && !/fetch|network|load failed/i.test(e.message) ? e.message : t('connexion interrompue')
            if (!monte.current) { annoncer(`${t('Vocal non envoyé')} : ${raison}`, { ton: 'erreur' }); return }
            setErreur(`${t('Vocal non envoyé')} : ${raison}. ${t('Il est gardé ici.')}`)
            setEtape('pret')
        }
    }

    const demarrer = async () => {
        const format = typeof MediaRecorder === 'undefined' ? null : choisirFormat(type => MediaRecorder.isTypeSupported(type))
        if (!format || !navigator.mediaDevices) {
            dire(t('Ce navigateur ne permet pas d’enregistrer un vocal. Mettez-le à jour ou utilisez Chrome.'))
            return
        }
        prendreLaParole(null)
        setErreur('')
        setEtape('demande')
        let flux: MediaStream | undefined, contexte: AudioContext | undefined
        const relacher = () => {
            prise.current = null
            flux?.getTracks().forEach(p => p.stop())
            if (contexte && contexte.state !== 'closed') void contexte.close()
        }
        try {
            flux = await navigator.mediaDevices.getUserMedia({ audio: true })
            if (!monte.current) { relacher(); return }

            contexte = new AudioContext()
            void contexte.resume()
            const analyseur = contexte.createAnalyser()
            analyseur.fftSize = 1024
            contexte.createMediaStreamSource(flux).connect(analyseur)

            const enregistreur = new MediaRecorder(flux, { mimeType: format.mimeType, audioBitsPerSecond: 64_000 })
            const morceaux: Blob[] = []
            const tampon = new Uint8Array(analyseur.fftSize)
            let suite: 'garder' | 'envoyer' | 'jeter' = 'garder'
            const p = {
                niveaux: [] as number[], debut: performance.now(), mesure: performance.now(),
                finir: (s: typeof suite) => { if (enregistreur.state !== 'inactive') { suite = s; enregistreur.stop() } },
            }
            enregistreur.ondataavailable = e => { if (e.data.size) morceaux.push(e.data) }
            // Appelé aussi quand le micro est débranché ou repris par un appel : ce qui est dit est gardé.
            enregistreur.onstop = () => {
                const duree = Math.min(DUREE_MAX_ENREGISTREMENT_MS, Math.round(performance.now() - p.debut))
                clearInterval(echantillon)
                clearTimeout(limite)
                relacher()
                if (suite === 'jeter') { if (monte.current) setEtape('repos'); return }
                if (duree < DUREE_MIN_MS || !morceaux.length) {
                    dire(t('Vocal trop court (moins d’une seconde) : rien n’a été envoyé.'))
                    return
                }
                const v: Enregistre = {
                    blob: new Blob(morceaux, { type: format.contentType }),
                    chemin: `${conversation}/${crypto.randomUUID()}.${format.extension}`,
                    duree, onde: reduireOnde(p.niveaux),
                }
                setVocal(v)
                if (suite === 'envoyer') void envoyer(v)
                else setEtape('pret')
            }
            enregistreur.start()
            p.debut = performance.now()
            prise.current = p
            const echantillon = setInterval(() => {
                analyseur.getByteTimeDomainData(tampon)
                const carres = tampon.reduce((somme, v) => somme + ((v - 128) / 128) ** 2, 0)
                p.niveaux.push(Math.min(100, Math.round(Math.sqrt(Math.sqrt(carres / tampon.length)) * 140)))
                p.mesure = performance.now()
            }, PAS_MS)
            const limite = setTimeout(() => p.finir('garder'), DUREE_MAX_ENREGISTREMENT_MS)
            setEtape('enregistre')
        } catch (e) {
            relacher()
            if (!monte.current) return
            const nom = e instanceof DOMException ? e.name : ''
            dire(nom === 'NotAllowedError' || nom === 'SecurityError' ? t('Micro refusé. Autorisez-le dans les réglages du navigateur, puis réessayez.')
                : nom === 'NotFoundError' ? t('Aucun micro trouvé sur cet appareil.')
                    : nom === 'NotReadableError' ? t('Le micro est déjà utilisé par une autre application.')
                        : t('Enregistrement impossible. Réessayez.'))
        }
    }

    const carre = 'h-11 w-11 px-0'
    if (etape === 'repos' || etape === 'demande') {
        return <>{children(
            <button
                ref={boutonMicro}
                type="button"
                onClick={() => void demarrer()}
                disabled={etape === 'demande'}
                aria-label={t('Enregistrer un message vocal')}
                title={t('Enregistrer un message vocal')}
                className={cn(classesBouton('second'), carre, classeMicro)}
            >
                {etape === 'demande' ? <Loader2 size={18} className={tourne} /> : <Mic size={18} />}
            </button>,
        )}{erreur && <p role="alert" className="w-full pt-2 text-[13px] text-panel-retard">{erreur}</p>}</>
    }

    const enCours = etape === 'enregistre'
    return (
        <div className="w-full min-w-0 flex-1 space-y-2" role="group" aria-label={t('Message vocal')}>
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    disabled={etape === 'envoi'}
                    onClick={() => { if (enCours) prise.current?.finir('jeter'); else { setVocal(null); setErreur(''); setEtape('repos') } }}
                    aria-label={t('Supprimer le vocal')}
                    title={t('Supprimer le vocal')}
                    className={cn(classesBouton('second'), carre)}
                >
                    <Trash2 size={18} />
                </button>
                <div className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-lg border border-panel-border-strong bg-panel-bg px-3 text-panel-accent">
                    {enCours && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-panel-point-retard motion-safe:animate-pulse" />}
                    <span className="relative h-7 min-w-0 flex-1">
                        {enCours ? <canvas ref={toile} aria-hidden className="absolute inset-0 h-full w-full" /> : vocal && <Onde niveaux={vocal.onde} part={1} />}
                    </span>
                    <span ref={chrono} className="shrink-0 text-sm tabular-nums text-panel-heading">{enCours ? '0:00' : dureeCourte(vocal?.duree ?? 0)}</span>
                </div>
                {!erreur && (
                    <button
                        ref={boutonEnvoi}
                        type="button"
                        disabled={etape === 'envoi'}
                        onClick={() => { if (enCours) prise.current?.finir('envoyer'); else if (vocal) void envoyer(vocal) }}
                        aria-label={t('Envoyer le vocal')}
                        title={t('Envoyer le vocal')}
                        className={cn(classesBouton('principal'), carre)}
                    >
                        {etape === 'envoi' ? <Loader2 size={18} className={tourne} /> : <Send size={18} />}
                    </button>
                )}
            </div>
            {enCours && <span role="status" className="sr-only">{t('Enregistrement en cours')}</span>}
            {etape === 'pret' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p role="alert" className={cn('min-w-0 flex-1 basis-40 break-words text-[13px]', erreur ? 'text-panel-retard' : 'text-panel-muted')}>
                        {erreur || (vocal && vocal.duree >= DUREE_MAX_ENREGISTREMENT_MS ? t('3 minutes, la durée maximale. Le vocal est prêt à envoyer.') : t('Le micro s’est arrêté. Le vocal est prêt à envoyer.'))}
                    </p>
                    {erreur && vocal && <Bouton variante="principal" className="h-11" onClick={() => void envoyer(vocal)}>{t('Réessayer')}</Bouton>}
                </div>
            )}
        </div>
    )
}
