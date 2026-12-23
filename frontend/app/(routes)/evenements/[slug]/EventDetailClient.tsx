'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { ensureKkiapaySDK, ensureFedaPaySDK } from '@/lib/ensurePaymentSDK'
import { useParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslation } from '@/lib/translation'
import { typoFr } from '@/lib/titres-services'
import { Coche, Fleche, Repere, Rotation } from '@/components/ui/pictos'
import CurrencySelector from '@/components/boutique/CurrencySelector'
import { type CurrencyCode, getCurrencyForLang, convertWithMargin, formatPrice as fmtCurrency } from '@/lib/currency'
import { toXOF } from '@/lib/currency-convert'
import { ttcFromHt, TVA_ENABLED } from '@/lib/tax'
import { ouvrirKkiapay } from '@/lib/kkiapay'
import { useSuiviPaiement, TEXTES_PAIEMENT } from '@/lib/verifier-paiement'
import AjouterAgenda from '@/components/evenements/AjouterAgenda'
import CarteEvenement from '@/components/evenements/CarteEvenement'
import { type Evenement, nomCategorie, dateLongue, heure, estPasse } from '@/components/evenements/evenement'

// Détail B (maquettes du 01/12/2026) : photo en bandeau, encadré d'achat collant
// sur ordinateur ; sur téléphone : titre, infos, puis encadré d'achat.
// La logique d'inscription et de paiement (Kkiapay, FedaPay) est inchangée.

type EventData = Evenement

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'
const CONTENANT = 'mx-auto w-full max-w-6xl px-5 md:px-8'
const BOUTON_PLEIN = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-rg-vert px-6 font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`
const BOUTON_TRAIT = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 font-semibold text-rg-encre transition-colors hover:border-rg-encre ${FOCUS}`
const CHAMP = 'h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base font-normal text-rg-encre placeholder:text-slate-500 focus-visible:border-rg-vert focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rg-vert'
const LIGNE = 'grid min-h-16 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-b border-slate-200 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto]'
// Choix (billet, moyen de paiement) : filet neutre, état sélectionné vert, sans couleur de marque.
const OPTION = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 transition-colors'
const OPTION_ACTIVE = 'border-rg-vert ring-1 ring-inset ring-rg-vert'
const OPTION_REPOS = 'border-slate-200 hover:border-slate-400'

// Les seuls moyens que launchPayment sait encaisser.
const PAYMENT_METHODS = [
    { id: 'kkiapay', label: 'Kkiapay', sub: 'Mobile Money : Bénin' },
    { id: 'fedapay', label: 'FedaPay', sub: 'Afrique de l\'Ouest' },
]

const CHAMPS = [
    { key: 'full_name', label: 'Nom complet', type: 'text', autoComplete: 'name', placeholder: '', required: true },
    { key: 'email', label: 'Email', type: 'email', autoComplete: 'email', placeholder: 'votre@email.com', required: true },
    { key: 'phone', label: 'Téléphone', type: 'tel', autoComplete: 'tel', placeholder: '+229 XX XX XX XX', required: true },
    { key: 'whatsapp', label: 'WhatsApp (optionnel)', type: 'tel', autoComplete: 'off', placeholder: '+229 XX XX XX XX', required: false },
] as const

const memeJour = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString()

export default function EventDetailPage() {
    const params = useParams()
    const slug = params?.slug as string

    const { t: traduire, lang } = useTranslation()
    const t = (x: string) => typoFr(traduire(x))

    const [event, setEvent] = useState<EventData | null>(null)
    const [loading, setLoading] = useState(true)
    const [termine, setTermine] = useState(false)
    const [ouvert, setOuvert] = useState(false)
    const [ticketType, setTicketType] = useState<'standard' | 'vip'>('standard')
    const [formStep, setFormStep] = useState(0)
    const [submitting, setSubmitting] = useState(false)
    const [success, setSuccess] = useState(false)
    const [error, setError] = useState('')
    const [galleryIdx, setGalleryIdx] = useState(0)
    const [lienCopie, setLienCopie] = useState(false)
    const [form, setForm] = useState({ full_name: '', email: '', phone: '', whatsapp: '', payment_method: '' })
    const premierChamp = useRef<HTMLInputElement>(null)
    // Autres événements à venir (contenu lié)
    const [others, setOthers] = useState<EventData[]>([])
    useEffect(() => {
        fetch('/api/events').then(r => r.json()).then(d => {
            const min = Date.now() - 864e5
            setOthers(((d.events || []) as EventData[])
                .filter(e => e.slug !== slug && new Date(e.start_date).getTime() >= min)
                .slice(0, 3))
        }).catch(() => { })
    }, [slug])
    const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(() => getCurrencyForLang(lang))
    useEffect(() => { setSelectedCurrency(getCurrencyForLang(lang)) }, [lang])

    // ── Paiement (étape 2) : l'inscription crée un order pending côté serveur,
    //    puis on encaisse ici. Le webhook Kkiapay (order_id) + /api/checkout/verify
    //    marquent l'inscription payée et génèrent le ticket envoyé par email.
    const [paymentSettings, setPaymentSettings] = useState<Record<string, string>>({})
    const [payProcessing, setPayProcessing] = useState(false)
    // Commande créée par le serveur : montant en XOF et moyen de paiement sont les siens.
    const commandeRef = useRef({ id: '', montant: 0, moyen: 'kkiapay' })

    useEffect(() => {
        fetch('/api/settings/payment').then(r => r.json()).then(d => setPaymentSettings(d)).catch(() => { })
    }, [])
    const moyens = PAYMENT_METHODS.filter(m => paymentSettings[`${m.id}_enabled`] === 'true')
    const moyen = moyens.find(m => m.id === form.payment_method)?.id ?? moyens[0]?.id ?? 'kkiapay'

    const { suivi, verifier, garder } = useSuiviPaiement(slug ? `evenement:${slug}` : null, issue => {
        // Reprise au chargement : l'encadré est encore sur le choix du billet.
        if (issue === 'confirme') { setOuvert(true); setSuccess(true) }
        else setError(TEXTES_PAIEMENT.refuse)
    })
    const verifyAndFinish = useCallback(async (oid: string, txId: string, method: string) => {
        await verifier({ order_id: oid, transaction_id: txId, payment_method: method }, txId || oid.slice(0, 8).toUpperCase())
        setPayProcessing(false)
    }, [verifier])

    const launchPayment = useCallback(async () => {
        const { id: oid, montant, moyen: moyenCommande } = commandeRef.current
        setError(''); setPayProcessing(true)
        const isSandbox = paymentSettings.kkiapay_sandbox === 'true'
        try {
            if (moyenCommande === 'fedapay') {
                await ensureFedaPaySDK()
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const FP = (window as any).FedaPay
                FP.init({
                    public_key: paymentSettings.fedapay_public_key,
                    environment: paymentSettings.fedapay_sandbox === 'true' ? 'sandbox' : 'live',
                    transaction: { amount: montant, description: `Ticket : ${event?.title || 'Événement'}`, currency: { iso: 'XOF' } },
                    customer: { email: form.email || undefined, lastname: form.full_name || 'Client' },
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    onComplete: (resp: any) => {
                        const tx = resp?.transaction
                        if (resp?.reason === 'checkout complete' || resp?.reason === 'APPROVED' || tx?.status === 'approved') {
                            verifyAndFinish(oid, String(tx?.id || resp?.id || ''), 'fedapay')
                        } else { setError('Paiement non finalisé.'); setPayProcessing(false) }
                    },
                }).open()
                return
            }
            // Kkiapay (défaut) : config minimale, listeners enregistrés UNE fois
            await ensureKkiapaySDK()
            // Un seul point d'entrée : succès, échec ET abandon sont traités.
            // Sans le troisième, refermer la fenêtre laissait l'écran figé sur
            // « paiement en cours » et la commande en attente.
            ouvrirKkiapay({
                amount: montant,
                position: 'center',
                key: isSandbox
                    ? (paymentSettings.kkiapay_sandbox_public_key || paymentSettings.kkiapay_public_key)
                    : paymentSettings.kkiapay_public_key,
                sandbox: isSandbox,
                email: form.email || undefined,
                phone: form.phone || undefined,
                name: form.full_name || undefined,
                data: JSON.stringify({ order_id: oid }),
            }, {
                onTransaction: (tx: string) => { verifyAndFinish(oid, tx, 'kkiapay') },
                onIncertain: () => { garder({ order_id: oid }, oid.slice(0, 8).toUpperCase()); setPayProcessing(false) },
                onEchec: () => {
                    setError('Le paiement a échoué ou a été refusé.'); setPayProcessing(false)
                },
                // Commande gardée : « Relancer le paiement » la réutilise. Le cron orders-abandon la ferme sinon.
                onAnnule: () => { setError('Paiement annulé. Rien n’a été débité.'); setPayProcessing(false) },
            })
        } catch {
            setError('Impossible d\'ouvrir le module de paiement. Réessayez.')
            setPayProcessing(false)
        }
    }, [paymentSettings, form, event, verifyAndFinish, garder])

    useEffect(() => {
        if (!slug) return
        fetch('/api/events?admin=false')
            .then(r => r.json())
            .then(d => {
                const found = (d.events || []).find((e: EventData) => e.slug === slug)
                setEvent(found || null)
                setTermine(found ? estPasse(found, Date.now()) : false)
            })
            .catch(() => { })
            .finally(() => setLoading(false))
    }, [slug])

    // Formulaire ouvert : le curseur va dans le premier champ.
    useEffect(() => {
        if (ouvert && formStep === 0 && !success) premierChamp.current?.focus()
    }, [ouvert, formStep, success])

    const openRegistration = useCallback(() => {
        setFormStep(0)
        setError('')
        setSuccess(false)
        setOuvert(true)
    }, [])

    const handleSubmit = async () => {
        if (!event) return
        if (!form.full_name || !form.email || !form.phone) {
            setError('Veuillez remplir tous les champs obligatoires')
            return
        }
        setSubmitting(true); setError('')
        try {
            const res = await fetch(`/api/events/${event.id}/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...form, payment_method: moyen, ticket_type: ticketType }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Erreur')
            if (data.requires_payment) {
                // Inscription enregistrée (order pending) → encaissement immédiat
                setFormStep(2)
                commandeRef.current = { id: String(data.order_id), montant: data.amount_xof, moyen: data.payment_method }
                launchPayment()
            } else {
                setSuccess(true)
            }
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erreur lors de l\'inscription')
        } finally {
            setSubmitting(false)
        }
    }

    const partager = async () => {
        if (!event) return
        // Partage natif (mobile) ; sinon copie du lien.
        const url = window.location.href
        try {
            if (navigator.share) { await navigator.share({ title: event.title, url }); return }
            await navigator.clipboard.writeText(url)
            setLienCopie(true)
            setTimeout(() => setLienCopie(false), 2000)
        } catch { /* partage annulé par l'utilisateur */ }
    }

    const voirPhoto = (idx: number) => {
        setGalleryIdx(idx)
        const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        window.scrollTo({ top: 0, behavior: reduit ? 'auto' : 'smooth' })
    }

    const images = [...(event?.event_images || [])].sort((a, b) => a.sort_order - b.sort_order)
    const allImages = event?.cover_image_url
        ? [{ url: event.cover_image_url, alt_text: event.title }, ...images.map(i => ({ url: i.url, alt_text: i.alt_text }))]
        : images.map(i => ({ url: i.url, alt_text: i.alt_text }))

    if (loading) return (
        <div className="flex min-h-[60vh] items-center justify-center bg-white text-rg-vert">
            <Rotation taille={28} />
            <span className="sr-only">{t('Chargement')}</span>
        </div>
    )

    if (!event) return (
        <div className={`${CONTENANT} flex min-h-[60vh] flex-col items-start justify-center gap-4 bg-white py-16 font-geist text-rg-encre`}>
            <h1 className="font-display text-4xl font-semibold tracking-[-0.02em]">{t('Événement introuvable')}</h1>
            <Link href="/evenements" className={`inline-flex min-h-11 items-center gap-2 rounded font-semibold text-rg-vert-fonce hover:underline ${FOCUS}`}>
                {t('Retour aux événements')} <Fleche />
            </Link>
        </div>
    )

    const price = ticketType === 'vip' ? event.price_vip : event.price_standard
    const isFree = price === 0
    // TVA « en sus » : le prix billet est HORS TAXE, dans la devise de l'événement ; on affiche le TTC encaissé en XOF.
    const ttcXof = (ht: number) => ttcFromHt(toXOF(ht, event.currency), 'XOF')
    const showPrice = (ht: number) => fmtCurrency(convertWithMargin(ttcXof(ht), selectedCurrency), selectedCurrency)
    const displayPrice = showPrice(price)

    const billets = [
        { type: 'standard' as const, nom: 'Standard', prix: event.price_standard },
        ...(event.price_vip > 0 ? [{ type: 'vip' as const, nom: 'VIP', prix: event.price_vip }] : []),
    ]
    const prixMin = event.price_standard
    const aPartirDe = event.price_vip > 0 && event.price_standard > 0
    const categorie = nomCategorie(event.category)
    const debut = new Date(event.start_date)
    const dateValide = !isNaN(debut.getTime())
    const jour = dateValide ? debut.toLocaleDateString('fr-FR', { day: 'numeric' }) : ''
    const mois = dateValide ? debut.toLocaleDateString('fr-FR', { month: 'short' }) : ''
    const plusieursJours = !!event.end_date && !memeJour(event.start_date, event.end_date)
    const dates = plusieursJours ? `${dateLongue(event.start_date)} – ${dateLongue(event.end_date)}` : dateLongue(event.start_date)
    const horaires = plusieursJours ? heure(event.start_date) : [heure(event.start_date), heure(event.end_date)].filter(Boolean).join(' – ')
    const description = event.description || event.short_description

    return (
        <div className="bg-white pb-20 font-geist text-rg-encre">
            {/* Bandeau photo */}
            {allImages.length > 0 && (
                <div className="mx-auto w-full max-w-6xl md:px-8 md:pt-2">
                    <div className="relative aspect-[4/3] overflow-hidden bg-rg-foret sm:aspect-[16/7] md:rounded-3xl lg:aspect-[21/8]">
                        <Image
                            src={allImages[galleryIdx]?.url || allImages[0].url}
                            alt={allImages[galleryIdx]?.alt_text || ''}
                            fill
                            sizes="(min-width: 1152px) 1088px, 100vw"
                            fetchPriority="high"
                            className="object-cover object-[50%_60%]"
                        />
                    </div>
                </div>
            )}

            <div className={`${CONTENANT} grid gap-y-10 pt-8 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] lg:gap-x-8 lg:pt-12`}>
                {/* 1. Titre */}
                <header className={`grid items-start gap-4 sm:gap-6 lg:col-span-7 lg:row-start-1 ${jour ? 'grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6rem_minmax(0,1fr)]' : ''}`}>
                    {jour && (
                        <div aria-hidden className="grid justify-items-center rounded-2xl border border-slate-200 py-3">
                            <span className="font-display text-4xl font-semibold leading-none sm:text-5xl">{jour}</span>
                            <span className="mt-1 text-[15px] text-rg-ardoise">{mois}</span>
                        </div>
                    )}
                    <div>
                        <h1 className="font-display text-[2.25rem] font-semibold leading-[1.04] tracking-[-0.02em] [text-wrap:balance] md:text-5xl">{t(event.title)}</h1>
                        {categorie && <p className="mt-3 text-[15px] font-semibold text-rg-vert-fonce">{t(categorie)}</p>}
                    </div>
                </header>

                {/* 2. Infos pratiques */}
                <ul className="border-t border-slate-200 lg:col-span-7 lg:row-start-2">
                    {dates && (
                        <li className={LIGNE}>
                            <span className="text-[15px] text-rg-ardoise">{t('Date')}</span>
                            <span className="font-semibold">{dates}</span>
                            <AjouterAgenda evt={event} className="col-start-2 justify-self-start sm:col-start-auto sm:justify-self-end" />
                        </li>
                    )}
                    {horaires && (
                        <li className={LIGNE}>
                            <span className="text-[15px] text-rg-ardoise">{t('Horaires')}</span>
                            <span className="font-semibold">{horaires}</span>
                        </li>
                    )}
                    {event.location && (
                        <li className={LIGNE}>
                            <span className="text-[15px] text-rg-ardoise">{t('Lieu')}</span>
                            <span className="font-semibold">{t(event.location)}</span>
                            {event.location_map_url && (
                                <a href={event.location_map_url} target="_blank" rel="noopener noreferrer" className={`col-start-2 inline-flex min-h-11 items-center gap-2 justify-self-start rounded text-[15px] font-semibold text-rg-vert-fonce hover:underline sm:col-start-auto sm:justify-self-end ${FOCUS}`}>
                                    <Repere /> {t('Voir sur la carte')}
                                </a>
                            )}
                        </li>
                    )}
                    {event.max_capacity > 0 && (
                        <li className={LIGNE}>
                            <span className="text-[15px] text-rg-ardoise">{t('Capacité')}</span>
                            <span className="font-semibold">{event.max_capacity} {t('places')}</span>
                        </li>
                    )}
                </ul>

                {/* 3. Encadré d'achat (collant sur ordinateur) */}
                <aside id="billets" aria-labelledby="billets-titre" className="scroll-mt-28 self-start rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-rg-encre/10 sm:p-8 md:max-w-xl lg:sticky lg:max-w-none lg:top-28 lg:col-span-4 lg:col-start-9 lg:row-span-3 lg:row-start-1">
                    <h2 id="billets-titre" className="sr-only">{t('Billets')}</h2>

                    {termine ? (
                        <div className="grid justify-items-start gap-4">
                            <p className="font-display text-2xl font-semibold leading-tight">{t('Cet événement a eu lieu.')}</p>
                            <Link href="/evenements" className={`inline-flex min-h-11 items-center gap-2 rounded font-semibold text-rg-vert-fonce hover:underline ${FOCUS}`}>
                                {t('Voir les prochains événements')} <Fleche />
                            </Link>
                        </div>
                    ) : !ouvert && !suivi ? (
                        /* Vue 1 : choix du billet */
                        <div className="grid gap-6">
                            <div className="flex items-start justify-between gap-4">
                                <p className="text-[15px] text-rg-ardoise">
                                    {aPartirDe ? t('À partir de') : t('Prix')}
                                    <span className="mt-1 block font-display text-[1.75rem] font-semibold leading-tight text-rg-encre">
                                        {prixMin > 0 ? showPrice(prixMin) : t('Gratuit')}
                                    </span>
                                </p>
                                {(event.price_standard > 0 || event.price_vip > 0) && (
                                    <CurrencySelector
                                        value={selectedCurrency}
                                        onChange={setSelectedCurrency}
                                        baseAmountXOF={ttcXof(event.price_standard || event.price_vip)}
                                        theme="light"
                                    />
                                )}
                            </div>

                            <fieldset>
                                <legend className="mb-2 text-[15px] font-semibold">{t('Votre billet')}</legend>
                                <div className="grid gap-2">
                                    {billets.map(b => (
                                        <label key={b.type} className={`${OPTION} ${ticketType === b.type ? OPTION_ACTIVE : OPTION_REPOS}`}>
                                            <input type="radio" name="billet" value={b.type} checked={ticketType === b.type} onChange={() => setTicketType(b.type)} className="h-5 w-5 shrink-0 accent-rg-vert" />
                                            <span className="flex-1 font-semibold">{t(b.nom)}</span>
                                            <span className="text-[15px]">{b.prix > 0 ? showPrice(b.prix) : t('Gratuit')}</span>
                                        </label>
                                    ))}
                                </div>
                            </fieldset>

                            <button type="button" onClick={openRegistration} className={`${BOUTON_PLEIN} w-full`}>
                                {t('Réserver')}
                            </button>

                            <ul className="grid gap-2 text-[15px] text-rg-ardoise">
                                <li className="flex gap-2"><Coche className="mt-0.5 shrink-0 text-rg-vert" /> {t('Ticket envoyé par email après inscription')}</li>
                                <li className="flex gap-2"><Coche className="mt-0.5 shrink-0 text-rg-vert" /> {t('Paiement 100% sécurisé')}</li>
                                {TVA_ENABLED && <li className="flex gap-2"><Coche className="mt-0.5 shrink-0 text-rg-vert" /> {t('Prix toutes taxes comprises')}</li>}
                            </ul>
                        </div>
                    ) : success ? (
                        /* Inscription confirmée */
                        <div role="status" className="grid justify-items-start gap-4">
                            <span className="grid h-12 w-12 place-items-center rounded-full bg-rg-vert text-white"><Coche taille={24} /></span>
                            <p className="font-display text-2xl font-semibold leading-tight">{t('Inscription confirmée !')}</p>
                            <p className="text-base text-rg-ardoise">
                                {form.email
                                    ? <>{t('Votre ticket vous sera envoyé par email à')}{' '}<strong className="font-semibold text-rg-encre">{form.email}</strong></>
                                    : t('Votre ticket vous est envoyé par email.')}
                            </p>
                            <button type="button" onClick={() => setOuvert(false)} className={BOUTON_TRAIT}>{t('Fermer')}</button>
                        </div>
                    ) : suivi ? (
                        /* Paiement lancé, pas (encore) rattaché : aucun bouton de paiement */
                        <div role="status" className="grid justify-items-start gap-4">
                            <p className="font-display text-2xl font-semibold leading-tight">{t(TEXTES_PAIEMENT[suivi.issue].titre)}</p>
                            <p className="text-base text-rg-ardoise">{t(TEXTES_PAIEMENT[suivi.issue].texte)}</p>
                            <p className="text-[15px] text-rg-ardoise">{t('Référence')} : <strong className="break-all font-semibold text-rg-encre">{suivi.ref}</strong></p>
                        </div>
                    ) : (
                        /* Vue 2 : informations, paiement, encaissement */
                        <div className="grid gap-5">
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-1 text-[15px]">
                                <span>{typoFr(`${t('Billet')} ${t(ticketType === 'vip' ? 'VIP' : 'Standard')} :`)} <strong className="font-semibold">{isFree ? t('Gratuit') : displayPrice}</strong></span>
                                {formStep < 2 && (
                                    <button type="button" onClick={() => setOuvert(false)} className={`min-h-11 rounded font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>
                                        {t('Modifier')}
                                    </button>
                                )}
                            </div>

                            {!isFree && formStep < 2 && (
                                <p className="text-[15px] text-rg-ardoise">{formStep + 1} / 2 · {formStep === 0 ? t('Informations') : t('Paiement')}</p>
                            )}

                            {formStep === 0 && (
                                <div className="grid gap-4">
                                    {CHAMPS.map((f, i) => (
                                        <label key={f.key} className="grid gap-1.5 text-[15px] font-medium">
                                            <span>{t(f.label)}{f.required && <span aria-hidden className="text-rg-rouge"> *</span>}</span>
                                            <input
                                                ref={i === 0 ? premierChamp : undefined}
                                                type={f.type}
                                                autoComplete={f.autoComplete}
                                                required={f.required}
                                                value={form[f.key]}
                                                onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                                                placeholder={f.placeholder ? t(f.placeholder) : undefined}
                                                className={CHAMP}
                                            />
                                        </label>
                                    ))}
                                </div>
                            )}

                            {formStep === 1 && !isFree && (
                                <div className="grid gap-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <p className="text-[15px] text-rg-ardoise">
                                            {t('Montant à payer')}
                                            <span className="mt-1 block font-display text-2xl font-semibold text-rg-encre">{displayPrice}</span>
                                        </p>
                                        <CurrencySelector
                                            value={selectedCurrency}
                                            onChange={setSelectedCurrency}
                                            baseAmountXOF={ttcXof(price)}
                                            theme="light"
                                        />
                                    </div>
                                    {selectedCurrency !== 'XOF' && <p className="text-[15px] text-rg-ardoise">{t('encaissé en XOF')}</p>}
                                    {moyens.length > 1 ? (
                                        <fieldset>
                                            <legend className="mb-2 text-[15px] font-semibold">{t('Moyen de paiement')}</legend>
                                            <div className="grid gap-2">
                                                {moyens.map(pm => (
                                                    <label key={pm.id} className={`${OPTION} ${moyen === pm.id ? OPTION_ACTIVE : OPTION_REPOS}`}>
                                                        <input type="radio" name="paiement" value={pm.id} checked={moyen === pm.id} onChange={() => setForm(f => ({ ...f, payment_method: pm.id }))} className="h-5 w-5 shrink-0 accent-rg-vert" />
                                                        <span className="grid">
                                                            <span className="font-semibold">{t(pm.label)}</span>
                                                            <span className="text-[15px] text-rg-ardoise">{t(pm.sub)}</span>
                                                        </span>
                                                    </label>
                                                ))}
                                            </div>
                                        </fieldset>
                                    ) : (
                                        <p className="text-[15px] text-rg-ardoise">{t('Moyen de paiement')} : <strong className="font-semibold text-rg-encre">{PAYMENT_METHODS.find(m => m.id === moyen)?.label}</strong></p>
                                    )}
                                </div>
                            )}

                            {/* Étape 3 : encaissement (fenêtre du fournisseur) */}
                            {formStep === 2 && (
                                <div className="grid justify-items-start gap-3 py-2">
                                    {payProcessing ? (
                                        <>
                                            <Rotation taille={28} className="text-rg-vert" />
                                            <p className="font-semibold">{t('Finalisez le paiement dans la fenêtre sécurisée…')}</p>
                                            <p className="text-[15px] text-rg-ardoise">{t('Votre ticket vous sera envoyé par email dès la confirmation du paiement.')}</p>
                                        </>
                                    ) : (
                                        <button type="button" onClick={launchPayment} className={`${BOUTON_PLEIN} w-full`}>
                                            {t('La fenêtre s\'est fermée ? Relancer le paiement')}
                                        </button>
                                    )}
                                </div>
                            )}

                            {error && (
                                <p role="alert" className="border-l-2 border-rg-rouge pl-3 text-[15px] text-rg-encre">{t(error)}</p>
                            )}

                            {formStep < 2 && (
                                <div className="flex gap-3">
                                    {formStep > 0 && (
                                        <button type="button" onClick={() => setFormStep(f => f - 1)} className={`${BOUTON_TRAIT} flex-1 px-4`}>
                                            {t('Retour')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (formStep === 0 && !isFree) {
                                                if (!form.full_name || !form.email || !form.phone) {
                                                    setError('Veuillez remplir tous les champs obligatoires')
                                                    return
                                                }
                                                setError('')
                                                setFormStep(1)
                                            } else handleSubmit()
                                        }}
                                        disabled={submitting}
                                        className={`${BOUTON_PLEIN} flex-1 px-4`}
                                    >
                                        {submitting ? t('Envoi...')
                                            : formStep === 0 && !isFree ? t('Continuer')
                                                : isFree ? t("Confirmer l'inscription")
                                                    : t('Procéder au paiement')}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </aside>

                {/* 4. Description, photos, partage */}
                <div className="grid content-start gap-12 lg:col-span-7 lg:row-start-3">
                    {description && (
                        <section aria-labelledby="apropos-titre">
                            <h2 id="apropos-titre" className="font-display text-3xl font-semibold tracking-[-0.02em]">{t('À propos')}</h2>
                            <p className="mt-4 max-w-[62ch] whitespace-pre-line text-lg leading-relaxed">{t(description)}</p>
                        </section>
                    )}

                    {allImages.length > 1 && (
                        <section aria-labelledby="photos-titre">
                            <h2 id="photos-titre" className="font-display text-3xl font-semibold tracking-[-0.02em]">{t('Galerie')}</h2>
                            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                                {allImages.map((img, idx) => (
                                    <button
                                        type="button"
                                        key={idx}
                                        onClick={() => voirPhoto(idx)}
                                        aria-label={`${t('Afficher la photo')} ${idx + 1}`}
                                        aria-pressed={idx === galleryIdx}
                                        className={`relative aspect-square overflow-hidden rounded-xl ${idx === galleryIdx ? 'ring-2 ring-rg-vert ring-offset-2' : ''} ${FOCUS}`}
                                    >
                                        <Image src={img.url} alt="" fill sizes="(min-width: 1024px) 160px, 30vw" className="object-cover" />
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}

                    <div>
                        <button type="button" onClick={partager} className={BOUTON_TRAIT}>
                            <span aria-live="polite">{lienCopie ? t('Lien copié') : t('Partager l’événement')}</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Autres événements à venir (contenu lié) */}
            {others.length > 0 && (
                <section aria-labelledby="autres-titre" className={`${CONTENANT} pt-16 lg:pt-24`}>
                    <h2 id="autres-titre" className="border-b border-slate-200 pb-4 font-display text-3xl font-semibold tracking-[-0.02em] md:text-4xl">{t('Autres événements à venir')}</h2>
                    <div className="grid gap-x-8 gap-y-12 pt-8 sm:grid-cols-2 lg:grid-cols-3">
                        {others.map(o => <CarteEvenement key={o.id} evt={o} />)}
                    </div>
                </section>
            )}
        </div>
    )
}
