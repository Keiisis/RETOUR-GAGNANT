'use client'

// ══════════════════════════════════════════════════════════════
//  « Retrouver ma réservation » : code + e-mail → statut, dates,
//  logement, options, montant et échéance (GET /api/sejours/reservation).
//  Une réservation en attente de paiement peut être payée d'ici :
//  POST /api/sejours/[slug]/reservation { code, payment_method }.
// ══════════════════════════════════════════════════════════════

import { useState, type FormEvent } from 'react'
import { useTranslation } from '@/lib/translation'
import { formatMontant } from '@/lib/currency-format'
import { Loupe, Rotation } from '@/components/ui/pictos'
import { BOUTON, CHAMP, FOCUS, useDates } from './elements'
import { usePaiementSejour, type Methode } from './paiement-sejour'

interface Trouvee {
    code: string; statut: string; statut_libelle: string; expiree: boolean; paiement_possible: boolean; echeance: string | null
    occasion: { slug: string; titre: string; lieu: string } | null
    personnes: number; logement: { type: string; site: string; unites: number } | null
    date_arrivee: string | null; date_depart: string | null; nuits: number
    options: { libelle: string; quantite: number; jours: string[]; total: number; circuit: string | null }[]
    montant_total: number; devise: string
}

export default function Retrouver() {
    const { t } = useTranslation()
    const d = useDates()
    const [code, setCode] = useState('')
    const [email, setEmail] = useState('')
    const [etat, setEtat] = useState<'repos' | 'recherche' | 'erreur'>('repos')
    const [erreur, setErreur] = useState('')
    const [resa, setResa] = useState<Trouvee | null>(null)
    const paiement = usePaiementSejour(resa?.occasion?.slug ?? '')
    const [methode, setMethode] = useState<Methode | ''>('')

    const chercher = async (e?: FormEvent) => {
        e?.preventDefault()
        if (!code.trim() || !email.trim()) { setEtat('erreur'); setErreur(t('Saisissez le code reçu (SEJ-…) et votre adresse e-mail.')); return }
        setEtat('recherche'); setErreur(''); paiement.reinitialiser()
        try {
            const r = await fetch(`/api/sejours/reservation?code=${encodeURIComponent(code.trim())}&email=${encodeURIComponent(email.trim())}`)
            const j = await r.json()
            if (!r.ok) { setResa(null); setEtat('erreur'); setErreur(j.error || t('Réservation introuvable. Vérifiez le code et l’adresse e-mail.')); return }
            setResa(j); setEtat('repos')
        } catch {
            setEtat('erreur'); setErreur(t('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
        }
    }

    const payer = async () => {
        if (!resa?.occasion || !methode) return
        paiement.reinitialiser()
        try {
            const r = await fetch(`/api/sejours/${resa.occasion.slug}/reservation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: resa.code, payment_method: methode }) })
            const j = await r.json()
            if (!r.ok) { setErreur(j.error || t('Paiement impossible pour le moment.')); if (r.status === 410) chercher(); return }
            await paiement.payer({ order_id: String(j.order_id), amount: Number(j.amount), currency: j.currency, code: resa.code }, methode, { nom: '', email: email.trim() }, () => chercher())
        } catch {
            setErreur(t('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
        }
    }

    const m = (n: number) => formatMontant(n, resa?.devise)
    const heure = (iso: string) => new Date(iso).toLocaleString(d.locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

    return (
        <section id="retrouver" aria-labelledby="titre-retrouver" className="scroll-mt-28 border-t border-rg-encre/10 bg-white">
            <div className="mx-auto grid max-w-6xl gap-8 px-5 py-14 md:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <div>
                    <h2 id="titre-retrouver" className="text-balance text-[28px] font-semibold tracking-[-0.01em] text-rg-encre">{t('Retrouver ma réservation')}</h2>
                    <p className="mt-2 max-w-md text-pretty text-[16px] leading-relaxed text-rg-ardoise">{t('Le code figure dans votre e-mail de confirmation. Il faut aussi l’adresse e-mail utilisée pour réserver.')}</p>
                    <form onSubmit={chercher} className="mt-6 grid gap-4" noValidate>
                        <div className="grid gap-2">
                            <label htmlFor="retrouver-code" className="text-[15px] font-medium text-rg-encre">{t('Code de réservation')}</label>
                            <input id="retrouver-code" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="SEJ-…" value={code} onChange={e => setCode(e.target.value)}
                                aria-invalid={etat === 'erreur' || undefined} aria-describedby={erreur ? 'retrouver-erreur' : undefined} className={`${CHAMP} font-geistmono uppercase tracking-wide`} />
                        </div>
                        <div className="grid gap-2">
                            <label htmlFor="retrouver-email" className="text-[15px] font-medium text-rg-encre">{t('E-mail')}</label>
                            <input id="retrouver-email" name="email" type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
                                aria-invalid={etat === 'erreur' || undefined} aria-describedby={erreur ? 'retrouver-erreur' : undefined} className={CHAMP} />
                        </div>
                        {erreur && <p id="retrouver-erreur" role="alert" className="text-[15px] font-medium text-red-700">{erreur}</p>}
                        <button type="submit" disabled={etat === 'recherche'} className={`${BOUTON} justify-self-start`}>
                            {etat === 'recherche' ? <Rotation /> : <Loupe taille={16} />}{t('Retrouver')}
                        </button>
                    </form>
                </div>

                <div aria-live="polite">
                    {resa && (
                        <div className="rounded-2xl border border-rg-encre/10 p-6">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <p className="font-geistmono text-[15px] text-rg-encre/65">{resa.code}</p>
                                    <h3 className="mt-1 text-[22px] font-semibold text-rg-encre">{resa.occasion?.titre}</h3>
                                </div>
                                <span className={`rounded-lg px-3 py-1.5 text-[14px] font-semibold ${resa.statut === 'payee' ? 'bg-rg-vert/10 text-rg-vert-fonce' : resa.statut === 'annulee' || resa.expiree ? 'bg-rg-rouge/10 text-red-700' : 'bg-rg-encre/[0.06] text-rg-encre'}`}>
                                    {resa.expiree ? t('Délai de paiement dépassé') : t(resa.statut_libelle)}
                                </span>
                            </div>
                            <dl className="mt-5 grid gap-3 border-t border-rg-encre/10 pt-5 text-[16px]">
                                {resa.date_arrivee && resa.date_depart && (
                                    <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Dates')}</dt><dd className="text-right text-rg-encre">{t('Du {du} au {au}', { du: d.court(resa.date_arrivee), au: d.court(resa.date_depart) })}</dd></div>
                                )}
                                {resa.logement && (
                                    <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Appartement')}</dt><dd className="text-right text-rg-encre">{resa.logement.type}, {resa.logement.site}{resa.logement.unites > 1 ? ` (× ${resa.logement.unites})` : ''}</dd></div>
                                )}
                                {resa.options.map(o => (
                                    <div key={o.libelle} className="flex justify-between gap-4">
                                        <dt className="text-rg-ardoise">{o.libelle}{o.circuit ? `, ${o.circuit}` : ''}</dt>
                                        <dd className="text-right tabular-nums text-rg-encre">{m(o.total)}</dd>
                                    </div>
                                ))}
                                <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Voyageurs')}</dt><dd className="tabular-nums text-rg-encre">{resa.personnes}</dd></div>
                                <div className="flex justify-between gap-4"><dt className="font-semibold text-rg-encre">{t('Total')}</dt><dd className="font-semibold tabular-nums text-rg-encre">{m(resa.montant_total)}</dd></div>
                            </dl>
                            {resa.echeance && !resa.expiree && (
                                <p className="mt-4 text-[15px] text-rg-ardoise">{t('À payer avant le {date}. Passé ce délai, les places sont libérées.', { date: heure(resa.echeance) })}</p>
                            )}

                            {resa.paiement_possible && paiement.etat !== 'paye' && paiement.etat !== 'suivi' && (
                                <fieldset className="mt-6">
                                    <legend className="text-[16px] font-semibold text-rg-encre">{t('Payer maintenant')}</legend>
                                    {paiement.methodes.length === 0
                                        ? <p className="mt-2 text-[15px] text-rg-ardoise">{t('Aucun moyen de paiement en ligne n’est ouvert. Contactez l’équipe.')}</p>
                                        : (
                                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                                {paiement.methodes.map(x => (
                                                    <label key={x} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 transition-colors ${methode === x ? 'border-rg-encre' : 'border-rg-encre/20 hover:border-rg-encre/50'}`}>
                                                        <input type="radio" name="retrouver-methode" checked={methode === x} onChange={() => setMethode(x)} className="h-5 w-5 accent-rg-vert" />
                                                        <span className="text-[15px] font-semibold text-rg-encre">{x === 'kkiapay' ? t('Mobile Money ou carte (Kkiapay)') : t('Mobile Money ou carte (FedaPay)')}</span>
                                                    </label>
                                                ))}
                                            </div>
                                        )}
                                    {paiement.methodes.length > 0 && (
                                        <button type="button" onClick={payer} disabled={!methode || paiement.occupe} className={`${BOUTON} mt-4`}>
                                            {paiement.occupe ? <><Rotation />{paiement.etat === 'verification' ? t('Vérification du paiement…') : t('Paiement en cours…')}</> : t('Payer {montant}', { montant: m(resa.montant_total) })}
                                        </button>
                                    )}
                                    <p className="mt-2 text-[14px] text-rg-encre/65">{t('Le paiement se fait en {devise}.', { devise: resa.devise === 'XOF' ? 'FCFA' : resa.devise })}</p>
                                </fieldset>
                            )}
                            {paiement.message && (
                                <p role="alert" className={`mt-4 rounded-xl px-4 py-3 text-[15px] ${paiement.etat === 'suivi' ? 'bg-rg-vert/10 text-rg-vert-fonce' : 'bg-rg-rouge/10 text-red-700'}`}>{paiement.message}</p>
                            )}
                            {paiement.etat === 'paye' && <p role="status" className="mt-4 rounded-xl bg-rg-vert/10 px-4 py-3 text-[15px] font-semibold text-rg-vert-fonce">{t('Paiement confirmé. Votre justificatif arrive par e-mail.')}</p>}
                            <a href="#reservation" className={`mt-6 inline-flex min-h-11 items-center text-[15px] font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>{t('Faire une nouvelle réservation')}</a>
                        </div>
                    )}
                </div>
            </div>
        </section>
    )
}
