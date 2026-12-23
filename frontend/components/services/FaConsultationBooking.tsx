'use client'

// ══════════════════════════════════════════════════════════════
// Consultation Fa & Racines : réservation avec paiement réel.
// Prix FIXÉS CÔTÉ SERVEUR (/api/services/fa-checkout), pilotés depuis les
// tarifs admin du service. Pipeline : order → widget (order_id) → verify →
// webhook (filet) → facture + reçu automatiques.
// La clause de mise en relation est bloquante et horodatée.
// ══════════════════════════════════════════════════════════════

import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Coche, Rotation } from '@/components/ui/pictos'
import { useTranslation, T } from '@/lib/translation'
import { convertCurrency } from '@/lib/currency'
import { ensureKkiapaySDK, ensureFedaPaySDK } from '@/lib/ensurePaymentSDK'
import { ouvrirKkiapay } from '@/lib/kkiapay'
import { useSuiviPaiement, TEXTES_PAIEMENT } from '@/lib/verifier-paiement'

type Mode = 'presentiel' | 'visio'

// AUCUN tarif codé en dur : les prix viennent uniquement des options
// tarifaires du service (admin). Ici, seul le contenu éditorial.
const MODES: Array<{
    id: Mode
    title: string
    tagline: string
    includes: string[]
}> = [
    {
        id: 'presentiel',
        title: 'En Présentiel',
        tagline: 'Vous venez au Bénin, nous organisons tout sur place.',
        includes: [
            'Accueil à votre arrivée',
            'Prise de rendez-vous avec le Prêtre Fa',
            'Aide et accompagnement sur place',
            "Réservation d'hôtel",
            'Change de monnaie sur place',
        ],
    },
    {
        id: 'visio',
        title: 'En Visio',
        tagline: 'La consultation se tient à distance, nous veillons à tout.',
        includes: [
            'Organisation complète de la séance à distance',
            'Liaison directe avec le Bokonon',
            'Assistance dédiée pendant la consultation',
            'Veille technique pour le bon déroulé de bout en bout',
        ],
    },
]

const fmtXOF = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/ /g, '.')} FCFA`

/** Extrait un montant EUR d'un libellé tarifaire (« 350 € », « 1 200 € »). */
const parseEur = (s: string): number | null => {
    const clean = String(s || '').replace(/[^\d,.]/g, '')
    const m = clean.match(/(\d+(?:[.,]\d+)?)/)
    if (!m) return null
    const n = Number(m[1].replace(',', '.'))
    return isFinite(n) && n > 0 ? n : null
}

/** Tarif d'un mode depuis les options tarifaires de l'admin (match sur libellé). */
const priceFromOptions = (
    options: Array<{ label: string; price: string }> | undefined,
    needle: string,
): number | null => {
    if (!Array.isArray(options)) return null
    const opt = options.find(o => (o.label || '').toLowerCase().includes(needle))
    return opt ? parseEur(opt.price) : null
}

export default function FaConsultationBooking({ options }: { options?: Array<{ label: string; price: string }> }) {
    const { t } = useTranslation()
    const [mode, setMode] = useState<Mode>('presentiel')
    const [clauseAccepted, setClauseAccepted] = useState(false)
    const [form, setForm] = useState({ name: '', email: '', phone: '' })
    const [settings, setSettings] = useState<Record<string, string>>({})
    const [step, setStep] = useState<'form' | 'paying' | 'success'>('form')
    const [error, setError] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [priests, setPriests] = useState<Array<{ id: string; nom: string; prenom: string; titre: string | null; localisation: string | null; photo_url: string | null; rating_avg: number; rating_count: number }>>([])
    const [priestId, setPriestId] = useState('')
    // ── CRENEAU DE LA SEANCE ──────────────────────────────────────
    // La consultation etait payee sans qu'aucune date n'entre dans le
    // systeme. Le client choisit desormais son creneau, verifie en
    // temps reel et transforme en rendez-vous des le paiement confirme.
    const [rdvDate, setRdvDate] = useState('')
    const [rdvHeure, setRdvHeure] = useState('')
    const [faSlots, setFaSlots] = useState<Array<{ heure: string; restant: number }>>([])
    const [faSlotsLoading, setFaSlotsLoading] = useState(false)
    const [faFerme, setFaFerme] = useState<string | null>(null)
    const orderIdRef = useRef('')
    const kkiapayBound = useRef(false)
    // Montant XOF calculé par le SERVEUR (taux réels) : c'est lui qui est
    // injecté dans Kkiapay/FedaPay, jamais un recalcul client divergent.
    const serverAmountRef = useRef(0)

    useEffect(() => {
        fetch('/api/settings/payment').then(r => r.json()).then(d => setSettings(d)).catch(() => { })
    }, [])

    useEffect(() => {
        if (!rdvDate) { setFaSlots([]); setFaFerme(null); return }
        let annule = false
        setFaSlotsLoading(true)
        fetch(`/api/availability?from=${rdvDate}&days=1&service=fa`)
            .then(r => r.json())
            .then(d => {
                if (annule) return
                const jour = (d.jours || [])[0]
                setFaSlots(jour?.slots || [])
                setFaFerme(jour?.ferme ? (jour.motif || 'Ferme ce jour-la') : null)
            })
            .catch(() => { if (!annule) { setFaSlots([]); setFaFerme(null) } })
            .finally(() => { if (!annule) setFaSlotsLoading(false) })
        return () => { annule = true }
    }, [rdvDate])

    // Prêtres disponibles (annuaire public). Le choix est FACULTATIF :
    // sans sélection, l'équipe attribue le Bokonon le plus adapté.
    useEffect(() => {
        fetch('/api/fa-priests')
            .then(r => r.json())
            .then(d => setPriests(d.priests || []))
            .catch(() => { })
    }, [])

    // Tarifs pilotés EXCLUSIVEMENT depuis l'admin (pricing_options du service)-// même source que le calculateur et que le serveur. Aucun repli codé en dur :
    // sans tarif configuré, la réservation est bloquée (jamais de prix obsolète).
    const modes = MODES.map(m => ({
        ...m,
        priceEUR: priceFromOptions(options, m.id === 'presentiel' ? 'présentiel' : 'visio')
            ?? priceFromOptions(options, m.id === 'presentiel' ? 'presentiel' : 'visio'),
    }))
    const selected = modes.find(m => m.id === mode)!
    const priceReady = typeof selected.priceEUR === 'number' && selected.priceEUR > 0
    // Estimation d'affichage ; le montant RÉELLEMENT débité est celui renvoyé
    // par le serveur (serverAmountRef) : source unique, zéro divergence.
    const amountXOF = priceReady ? Math.round(convertCurrency(selected.priceEUR as number, 'EUR', 'XOF')) : 0

    const { suivi, verifier, garder } = useSuiviPaiement('service:fa', issue => {
        if (issue === 'confirme') setStep('success')
        else setError(t(TEXTES_PAIEMENT.refuse))
    })
    const verifyAndFinish = useCallback(async (oid: string, txId: string, method: string) => {
        await verifier({ order_id: oid, transaction_id: txId, payment_method: method }, txId || oid.slice(0, 8).toUpperCase())
        setSubmitting(false)
    }, [verifier])

    const launchKkiapay = useCallback(async (oid: string) => {
        await ensureKkiapaySDK()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window as any
        const isSandbox = settings.kkiapay_sandbox === 'true'
        // Un seul point d'entrée : succès, échec ET abandon sont traités.
        // Sans le troisième, refermer la fenêtre laissait l'écran figé sur
        // « paiement en cours » et la commande en attente.
        ouvrirKkiapay({
            amount: serverAmountRef.current || amountXOF,
            position: 'center',
            key: isSandbox
                ? (settings.kkiapay_sandbox_public_key || settings.kkiapay_public_key)
                : settings.kkiapay_public_key,
            sandbox: isSandbox,
            email: form.email || undefined,
            phone: form.phone || undefined,
            name: form.name || undefined,
            data: JSON.stringify({ order_id: oid }),
        }, {
            onTransaction: (tx: string) => { verifyAndFinish(oid, tx, 'kkiapay') },
            onIncertain: () => { garder({ order_id: oid }, oid.slice(0, 8).toUpperCase()); setSubmitting(false) },
            onEchec: () => {
                setError(t('Le paiement a échoué ou a été refusé.'))
                setSubmitting(false)
            },
            // Commande gardée : « Relancer le paiement » la réutilise. Le cron orders-abandon la ferme sinon.
            onAnnule: () => { setError(t('Paiement annulé. Rien n’a été débité.')); setSubmitting(false) },
        })
    }, [settings, form, amountXOF, verifyAndFinish, garder, t])

    const launchFedapay = useCallback(async (oid: string) => {
        await ensureFedaPaySDK()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const FP = (window as any).FedaPay
        FP.init({
            public_key: settings.fedapay_public_key,
            environment: settings.fedapay_sandbox === 'true' ? 'sandbox' : 'live',
            transaction: { amount: serverAmountRef.current || amountXOF, description: `Consultation Fa & Racines (${selected.title})`, currency: { iso: 'XOF' } },
            customer: { email: form.email || undefined, lastname: form.name || 'Client' },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            onComplete: (resp: any) => {
                const tx = resp?.transaction
                if (resp?.reason === 'checkout complete' || resp?.reason === 'APPROVED' || tx?.status === 'approved') {
                    verifyAndFinish(orderIdRef.current, String(tx?.id || resp?.id || ''), 'fedapay')
                } else { setError(t('Paiement non finalisé.')); setSubmitting(false) }
            },
        }).open()
    }, [settings, form, amountXOF, selected.title, verifyAndFinish, t])

    const startPayment = async (method: 'kkiapay' | 'fedapay') => {
        setError('')
        if (!form.name.trim() || !form.phone.trim()) { setError(t('Veuillez renseigner votre nom et votre téléphone.')); return }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError(t('Veuillez renseigner un email valide.')); return }
        if (!clauseAccepted) { setError(t('Veuillez lire et accepter la clause de mise en relation.')); return }
        setSubmitting(true)
        try {
            const res = await fetch('/api/services/fa-checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode,
                    customer_name: form.name.trim(),
                    customer_email: form.email.trim(),
                    customer_phone: form.phone.trim(),
                    payment_method: method,
                    priest_id: priestId || undefined,
                    rdv_date: rdvDate || undefined,
                    rdv_heure: rdvHeure || undefined,
                    clause_accepted: true,
                }),
            })
            const data = await res.json()
            if (!res.ok || !data.success) throw new Error(data.error || t('Erreur lors de la réservation.'))
            orderIdRef.current = String(data.order_id)
            serverAmountRef.current = Number(data.amount_xof) || 0
            setStep('paying')
            if (method === 'fedapay') await launchFedapay(orderIdRef.current)
            else await launchKkiapay(orderIdRef.current)
        } catch (e) {
            setError(e instanceof Error ? e.message : t('Erreur réseau. Réessayez.'))
            setSubmitting(false)
        }
    }

    const providers = ([
        { id: 'kkiapay' as const, label: 'Kkiapay (Mobile Money / Carte)', ready: settings.kkiapay_enabled === 'true' && !!settings.kkiapay_public_key },
        { id: 'fedapay' as const, label: 'FedaPay (Mobile Money / Carte)', ready: settings.fedapay_enabled === 'true' && !!settings.fedapay_public_key },
    ]).filter(p => p.ready)

    const IC = 'w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-gray-900 text-sm focus:outline-none focus:border-rg-fa/60 focus:ring-2 focus:ring-rg-fa/10 placeholder:text-gray-500 transition-colors'

    // Paiement lancé, pas (encore) rattaché : aucun bouton de paiement.
    if (suivi) return (
        <div role="status" className="bg-white rounded-3xl border border-amber-200 shadow-lg p-8 text-center">
            <h3 className="text-xl font-semibold text-rg-encre mb-2">{t(TEXTES_PAIEMENT[suivi.issue].titre)}</h3>
            <p className="text-sm text-gray-500 max-w-md mx-auto leading-relaxed">{t(TEXTES_PAIEMENT[suivi.issue].texte)}</p>
            <p className="mt-3 text-sm text-gray-500"><T>Référence :</T> <strong className="break-all text-rg-encre">{suivi.ref}</strong></p>
        </div>
    )

    if (step === 'success') return (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl border border-emerald-100 shadow-lg p-8 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <Coche taille={30} className="text-emerald-600" />
            </div>
            <h3 className="text-xl font-semibold text-rg-encre mb-2"><T>Consultation réservée</T></h3>
            <p className="text-sm text-gray-500 max-w-md mx-auto leading-relaxed">
                <T>Votre paiement est confirmé et votre reçu vous a été envoyé par email. Notre équipe vous contacte sous 24 h pour convenir de la date avec le Bokonon et vous transmettre l&apos;accord de mise en relation à signer.</T>
            </p>
        </motion.div>
    )

    return (
        <div className="space-y-6">
            {/* ── Choix de la formule ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {modes.map(m => {
                    const active = mode === m.id
                    return (
                        <button key={m.id} type="button" onClick={() => setMode(m.id)}
                            title={m.title}
                            className={`text-left rounded-3xl border-2 p-6 transition-colors ${active
                                ? 'border-rg-fa bg-rg-fa/[0.04]'
                                : 'border-gray-100 bg-white hover:border-gray-200'}`}>
                            <div className="flex items-center justify-end min-h-6 mb-3">
                                {active && <span className="text-xs font-semibold text-rg-fa-fonce bg-rg-fa/10 px-3 py-1 rounded-full"><T>Sélectionné</T></span>}
                            </div>
                            <p className="font-semibold text-rg-encre">{t(m.title)}</p>
                            <p className="text-2xl font-semibold text-rg-fa-fonce mt-1">
                                {m.priceEUR ? (
                                    <>{m.priceEUR} €
                                        <span className="text-xs font-bold text-gray-500 ml-2">≈ {fmtXOF(convertCurrency(m.priceEUR, 'EUR', 'XOF'))}</span>
                                    </>
                                ) : (
                                    <span className="text-base text-gray-500 font-bold"><T>Tarif à confirmer</T></span>
                                )}
                            </p>
                            <p className="text-xs text-gray-500 mt-2 mb-4">{t(m.tagline)}</p>
                            <ul className="space-y-1.5">
                                {m.includes.map(item => (
                                    <li key={item} className="flex items-start gap-2 text-[13px] text-gray-600">
                                        <Coche taille={14} className={`mt-0.5 shrink-0 ${active ? 'text-rg-fa-fonce' : 'text-gray-300'}`} />
                                        {t(item)}
                                    </li>
                                ))}
                            </ul>
                        </button>
                    )
                })}
            </div>

            {/* ── Clause de mise en relation ── */}
            <div className="rounded-3xl border border-amber-200/70 bg-amber-50/60 p-6">
                <div className="flex items-start gap-3 mb-3">
                    <div>
                        <p className="font-semibold text-rg-encre text-sm"><T>Clause de mise en relation</T></p>
                        <p className="text-xs text-amber-800 font-bold"><T>À lire attentivement avant de réserver</T></p>
                    </div>
                </div>
                <div className="text-[13px] text-gray-700 leading-relaxed space-y-2">
                    <p>
                        <T>Retour Gagnant Bénin intervient exclusivement comme intermédiaire de mise en relation entre vous et le Bokonon (prêtre Fa). Le contenu, le déroulement et les suites de la consultation relèvent de la seule relation entre le client et le prêtre Fa : ils n&apos;engagent en aucun cas la responsabilité de Retour Gagnant Bénin.</T>
                    </p>
                    <p>
                        <T>Dès l&apos;enclenchement de la procédure, un accord de mise en relation est signé entre les parties, formalisant ce cadre.</T>
                    </p>
                </div>
                <label className="flex items-start gap-3 mt-4 cursor-pointer select-none">
                    <input type="checkbox" checked={clauseAccepted} onChange={e => setClauseAccepted(e.target.checked)}
                        className="mt-0.5 w-5 h-5 accent-rg-fa" />
                    <span className="text-[13px] font-bold text-gray-800">
                        <T>J&apos;ai lu et j&apos;accepte la clause de mise en relation ci-dessus.</T>
                    </span>
                </label>
            </div>

            {/* ── Coordonnées + paiement ── */}
            {/* ── Choix du prêtre (facultatif) ── */}
            {priests.length > 0 && (
                <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 mb-4">
                    <p className="font-semibold text-rg-encre text-sm mb-1"><T>Choisir votre Prêtre Fa</T></p>
                    <p className="text-xs text-gray-500 mb-4">
                        <T>Facultatif : sans choix, notre équipe vous attribue le Bokonon le plus adapté à votre lignée.</T>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button type="button" onClick={() => setPriestId('')}
                            className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors ${priestId === ''
                                ? 'border-rg-fa bg-rg-fa/5'
                                : 'border-gray-200 hover:border-gray-300'}`}>
                            <div className="min-w-0">
                                <p className="text-[13px] font-bold text-rg-encre"><T>Laisser RGB choisir</T></p>
                                <p className="text-xs text-gray-500"><T>Attribution par notre équipe</T></p>
                            </div>
                        </button>
                        {priests.map(pr => {
                            const on = priestId === pr.id
                            return (
                                <button key={pr.id} type="button" onClick={() => setPriestId(pr.id)}
                                    className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors ${on
                                        ? 'border-rg-fa bg-rg-fa/5'
                                        : 'border-gray-200 hover:border-gray-300'}`}>
                                    {pr.photo_url && (
                                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-rg-fa/10 flex items-center justify-center shrink-0">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={pr.photo_url} alt={`${pr.prenom} ${pr.nom}`} className="w-full h-full object-cover" />
                                        </div>
                                    )}
                                    <div className="min-w-0">
                                        <p className="text-[13px] font-bold text-rg-encre truncate">{pr.prenom} {pr.nom}</p>
                                        <p className="text-xs text-gray-500 truncate">
                                            {pr.titre || 'Bokonon'}
                                            {pr.rating_count > 0 && <> · {pr.rating_avg.toFixed(1)}/5</>}
                                        </p>
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* ── Creneau de la seance ── */}
            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 mb-4">
                <p className="font-semibold text-rg-encre text-sm mb-1"><T>Choisir la date de votre seance</T></p>
                <p className="text-xs text-gray-500 mb-4">
                    <T>Le creneau est reserve des la confirmation du paiement. Laissez vide si vous preferez que notre equipe vous rappelle.</T>
                </p>
                <input
                    type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    value={rdvDate}
                    onChange={e => { setRdvDate(e.target.value); setRdvHeure('') }}
                    title={t('Date de la seance')}
                    aria-label={t('Date de la seance')}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2.5 px-3.5 text-sm text-gray-900 focus:outline-none focus:border-rg-fa/60 mb-3"
                />
                {!rdvDate ? null : faSlotsLoading ? (
                    <p className="text-xs text-gray-500 flex items-center gap-2">
                        <Rotation taille={12} /> <T>Recherche des creneaux…</T>
                    </p>
                ) : faSlots.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                        {faSlots.map(sl => (
                            <button key={sl.heure} type="button" onClick={() => setRdvHeure(sl.heure)}
                                className={`py-2 px-3.5 rounded-xl text-sm border transition-colors ${rdvHeure === sl.heure
                                    ? 'border-rg-fa bg-rg-fa/5 text-rg-fa-fonce font-bold'
                                    : 'border-gray-200 text-gray-600 hover:border-rg-fa/50'}`}>
                                {sl.heure}
                            </button>
                        ))}
                    </div>
                ) : faFerme ? (
                    <p className="text-xs text-amber-600 font-medium">{t(faFerme)} : <T>choisissez une autre date.</T></p>
                ) : (
                    <p className="text-xs text-gray-500"><T>Aucun creneau publie : notre equipe vous contactera pour convenir de la date.</T></p>
                )}
            </div>

            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
                <div className="flex items-center gap-3">
                    <div>
                        <p className="font-semibold text-rg-encre text-sm"><T>Réserver ma consultation</T></p>
                        <p className="text-xs text-gray-500">{t(selected.title)}{priceReady ? <> · {selected.priceEUR} € <span className="text-gray-500">(≈ {fmtXOF(amountXOF)})</span></> : null}</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder={t('Nom complet')} className={IC} />
                    <input value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder={t('Email')} type="email" className={IC} />
                    <input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder={t('Téléphone (WhatsApp)')} className={IC} />
                </div>

                {step === 'paying' && submitting === false && (
                    <button type="button" onClick={() => (settings.fedapay_enabled === 'true' ? launchFedapay(orderIdRef.current) : launchKkiapay(orderIdRef.current))}
                        className="w-full py-3 rounded-xl border border-gray-200 text-xs font-bold text-gray-500 hover:text-rg-fa-fonce hover:border-rg-fa/40 transition-colors">
                        <T>La fenêtre s&apos;est fermée ? Relancer le paiement</T>
                    </button>
                )}

                {submitting ? (
                    <div className="flex flex-col items-center py-4">
                        <Rotation taille={26} className="text-rg-fa-fonce" />
                        <p className="text-xs text-gray-500 mt-2"><T>Finalisez le paiement dans la fenêtre sécurisée…</T></p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {providers.length === 0 ? (
                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center">
                                <p className="text-xs text-amber-800"><T>Aucune passerelle de paiement active. Contactez-nous pour finaliser votre réservation.</T></p>
                            </div>
                        ) : providers.map(p => (
                            <button key={p.id} type="button" onClick={() => startPayment(p.id)} disabled={!clauseAccepted || !priceReady}
                                title={t(p.label)}
                                className={`w-full flex items-center justify-between gap-3 p-4 rounded-2xl border transition-colors text-left ${clauseAccepted && priceReady
                                    ? 'bg-rg-fa border-rg-fa text-white hover:bg-rg-fa-fonce'
                                    : 'bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed'}`}>
                                <span className="flex items-center gap-3 text-sm font-semibold">
                                    {t('Payer')}{priceReady ? ` ${selected.priceEUR} €` : ''} : {p.id === 'kkiapay' ? 'Kkiapay' : 'FedaPay'}
                                </span>
                                <span className="text-xs font-bold opacity-70">{t('Mobile Money / Carte')}</span>
                            </button>
                        ))}
                    </div>
                )}

                <AnimatePresence>
                    {error && (
                        <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                            className="text-xs text-red-700 flex items-center gap-2 bg-red-50 border border-red-100 rounded-xl p-3">
                            {error}
                        </motion.p>
                    )}
                </AnimatePresence>

                <p className="text-xs text-gray-500 text-center">
                    <T>Paiement 100 % sécurisé. Encaissement en FCFA au taux fixe BCEAO. Reçu envoyé par email dès confirmation.</T>
                </p>
            </div>
        </div>
    )
}
