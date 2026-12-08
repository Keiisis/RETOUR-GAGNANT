'use client'

// Inscriptions d'un événement : liste type des panneaux (maquette B validée par Kevin le 08/12).
// Vues avec compteurs, filtres combinables, recherche, tri par colonne, sélection et actions
// groupées, message de retour en bas à droite. Les entrées se valident avec le scanner de
// l'agent (même caméra, même anti-fraude) ou ligne par ligne.
import { useTranslation } from '@/lib/translation';
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import TicketScanner from '@/components/agent/TicketScanner'
import { toXOF } from '@/lib/currency-convert'
import { Bouton, EnTetePage, Pastille, Ref, Vues, classesSaisie } from '@/components/panel/ui'
import { ThTri, PiedTableau, classesTableau, usePagination, useTri } from '@/components/panel/Tableau'
import { annoncer } from '@/components/panel/Retours'
import { PCoche, PExport, PLoupe, PRetour } from '@/components/panel/pictos'
import { pluriel } from '@/lib/utils'

interface TicketData { id: string; ticket_code: string; is_used: boolean; used_at: string; ticket_type: string }
interface RegistrationData {
    id: string; full_name: string; email: string; phone: string; whatsapp: string; ticket_type: string
    payment_status: string; payment_method: string; amount_paid: number; currency: string; created_at: string
    event_tickets: TicketData[]
}
interface Evenement { title: string; start_date: string | null; location: string | null; max_capacity: number | null }

type Vue = 'tous' | 'attendus' | 'entres'
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
const libelleType = (t: string) => (t === 'vip' ? 'VIP' : t === 'standard' ? 'Standard' : t)

function exporterCsv(lignesInscrits: RegistrationData[], eventId: string) {
    // CSV (séparateur « ; », BOM UTF-8 : ouverture correcte dans Excel FR).
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lignes = [
        ['Nom', 'Email', 'Téléphone', 'WhatsApp', 'Billet', 'Paiement', 'Moyen', 'Montant', 'Devise', 'Inscrit le', 'Codes billets'],
        ...lignesInscrits.map(r => [r.full_name, r.email, r.phone, r.whatsapp, r.ticket_type, r.payment_status, r.payment_method,
            r.amount_paid, r.currency, new Date(r.created_at).toLocaleString('fr-FR'),
            (r.event_tickets || []).map(tk => tk.ticket_code).filter(Boolean).join(' ')]),
    ].map(l => l.map(cell).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['﻿' + lignes], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = `inscrits-${eventId}.csv`; a.click()
    URL.revokeObjectURL(url)
}

export default function EventRegistrationsPage() {
    const { t } = useTranslation();
    const params = useParams()
    const eventId = params?.id as string

    const [regs, setRegs] = useState<RegistrationData[]>([])
    const [evenement, setEvenement] = useState<Evenement | null>(null)
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [vue, setVue] = useState<Vue>('tous')
    const [type, setType] = useState('tous')
    const [paiement, setPaiement] = useState('tous')
    const [coches, setCoches] = useState<Set<string>>(new Set())
    const [enCours, setEnCours] = useState(false)
    // `?scan=1` : la caméra s'ouvre d'emblée (lien « Scanner » de la liste des événements).
    const parametres = useSearchParams()
    const [scannerOuvert, setScannerOuvert] = useState(parametres?.get('scan') === '1')

    const fetchRegs = useCallback(() => {
        fetch(`/api/events/${eventId}/register?admin=true`)
            .then(r => r.json())
            .then(d => setRegs(d.registrations || []))
            .catch(() => annoncer(t('Impossible de charger les inscriptions.'), { ton: 'erreur' }))
            .finally(() => setLoading(false))
    }, [eventId, t])

    useEffect(() => {
        if (!eventId) return
        fetchRegs()
        supabase.from('events').select('title, start_date, location, max_capacity').eq('id', eventId).maybeSingle()
            .then(({ data }) => setEvenement((data as Evenement) || null))
    }, [eventId, fetchRegs])

    /** Valide un billet ; renvoie vrai si l'entrée est enregistrée. */
    const validateTicket = async (code: string, silencieux = false): Promise<boolean> => {
        try {
            const res = await fetch(`/api/events/${eventId}/validate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ticket_code: code, validated_by: 'Admin' })
            })
            const data = await res.json()
            if (!data.valid) { if (!silencieux) annoncer(data.error || t('Billet refusé'), { ton: 'erreur', detail: code }); return false }
            return true
        } catch {
            if (!silencieux) annoncer(t('Erreur réseau lors de la validation'), { ton: 'erreur' })
            return false
        }
    }

    const validerUn = async (r: RegistrationData, code: string) => {
        if (await validateTicket(code)) {
            annoncer(t('Entrée validée'), { detail: `${r.full_name}, ${t('billet')} ${code}` })
            fetchRegs()
        }
    }

    const entre = (r: RegistrationData) => !!r.event_tickets?.[0]?.is_used
    const q = search.trim().toLowerCase()
    const filtres = regs
        .filter(r => type === 'tous' || r.ticket_type === type)
        .filter(r => paiement === 'tous' || (paiement === 'paye' ? r.payment_status === 'completed' : r.payment_status !== 'completed'))
        .filter(r => !q || r.full_name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q) || !!r.event_tickets?.[0]?.ticket_code.toLowerCase().includes(q))
    const vues = {
        tous: filtres,
        attendus: filtres.filter(r => r.event_tickets?.[0] && !entre(r)),
        entres: filtres.filter(entre),
    }
    const { triees, tri, trier } = useTri(vues[vue], {
        nom: r => r.full_name, telephone: r => r.phone, billet: r => r.event_tickets?.[0]?.ticket_code,
        type: r => r.ticket_type, paiement: r => r.payment_status, entree: r => r.event_tickets?.[0]?.used_at || '',
    }, { cle: 'nom', sens: 'asc' })
    const { visibles, page, pages, setPage } = usePagination(triees)

    const selection = regs.filter(r => coches.has(r.id))
    const tousCoches = visibles.length > 0 && visibles.every(r => coches.has(r.id))
    const basculer = (id: string) => setCoches(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })
    const basculerTout = () => setCoches(c => {
        const n = new Set(c)
        if (tousCoches) visibles.forEach(r => n.delete(r.id)); else visibles.forEach(r => n.add(r.id))
        return n
    })

    const validerSelection = async () => {
        const aValider = selection.filter(r => r.event_tickets?.[0] && !entre(r))
        if (!aValider.length) { annoncer(t('Les participants sélectionnés sont déjà entrés.'), { ton: 'info' }); return }
        setEnCours(true)
        let ok = 0
        for (const r of aValider) if (await validateTicket(r.event_tickets[0].ticket_code, true)) ok++
        setEnCours(false)
        setCoches(new Set())
        fetchRegs()
        annoncer(ok === aValider.length ? t(pluriel(ok, '{n} entrée validée', '{n} entrées validées'), { n: ok }) : t(pluriel(ok, '{ok} entrée validée sur {n}', '{ok} entrées validées sur {n}'), { ok, n: aValider.length }),
            { ton: ok === aValider.length ? 'ok' : 'erreur' })
    }

    const revenu = regs.filter(r => r.payment_status === 'completed').reduce((s, r) => s + toXOF(r.amount_paid || 0, r.currency || 'XOF'), 0)
    const date = evenement?.start_date ? new Date(evenement.start_date).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' }) : null
    const typesPresents = [...new Set(regs.map(r => r.ticket_type))]

    return (
        <div>
            <Link href="/admin/evenements" className="mb-3 inline-flex items-center gap-2 text-[13px] text-panel-muted transition-colors hover:text-panel-heading">
                <PRetour /> {t('Événements')}
            </Link>
            <EnTetePage
                titre={t('Inscriptions')}
                contexte={
                    <span className="flex flex-wrap gap-x-6 gap-y-1">
                        {evenement?.title ? <span>{evenement.title}</span> : null}
                        {date ? <span>{date}</span> : null}
                        {evenement?.location ? <span>{evenement.location}</span> : null}
                        <span>{evenement?.max_capacity ? t(pluriel(regs.length, '{n} inscrit sur {m} places', '{n} inscrits sur {m} places'), { n: regs.length, m: evenement.max_capacity }) : t(pluriel(regs.length, '{n} inscrit', '{n} inscrits'), { n: regs.length })}</span>
                        {revenu > 0 ? <span>{t('Encaissé : {m} FCFA', { m: new Intl.NumberFormat('fr-FR').format(revenu) })}</span> : null}
                    </span>
                }
                actions={<>
                    <Bouton onClick={() => exporterCsv(regs, eventId)} disabled={regs.length === 0}><PExport /> {t('Exporter')}</Bouton>
                    <Bouton variante="principal" onClick={() => setScannerOuvert(true)}>{t('Scanner les billets')}</Bouton>
                </>}
            />

            {/* Scanner plein écran : le MÊME que celui de l'agent à l'entrée. */}
            {scannerOuvert && (
                <TicketScanner
                    cible={{ type: 'evenement', id: eventId, titre: evenement?.title || t('Événement'), heure: '' }}
                    onClose={() => setScannerOuvert(false)}
                    onChange={fetchRegs}
                />
            )}

            <section aria-label={t('Liste des inscrits')} className="rounded-xl border border-panel-border bg-panel-surface">
                <div className="flex flex-wrap items-center gap-2 border-b border-panel-border px-4 py-3">
                    <Vues<Vue> libelle={t('Entrée')} valeur={vue} onChange={v => { setVue(v); setPage(1) }} vues={[
                        { valeur: 'tous', libelle: t('Tous'), nombre: vues.tous.length },
                        { valeur: 'attendus', libelle: t('À l’entrée'), nombre: vues.attendus.length },
                        { valeur: 'entres', libelle: t('Entrés'), nombre: vues.entres.length },
                    ]} />
                    <label className="flex h-7 items-center gap-2 rounded-md border border-dashed border-panel-border-strong pl-3 text-[13px] text-panel-muted">
                        {t('Type')}
                        <select value={type} onChange={e => { setType(e.target.value); setPage(1) }} className="h-6 border-0 bg-transparent py-0 pl-0 pr-7 text-[13px] font-medium text-panel-heading">
                            <option value="tous">{t('Tous')}</option>
                            {typesPresents.map(v => <option key={v} value={v}>{libelleType(v)}</option>)}
                        </select>
                    </label>
                    <label className="flex h-7 items-center gap-2 rounded-md border border-dashed border-panel-border-strong pl-3 text-[13px] text-panel-muted">
                        {t('Paiement')}
                        <select value={paiement} onChange={e => { setPaiement(e.target.value); setPage(1) }} className="h-6 border-0 bg-transparent py-0 pl-0 pr-7 text-[13px] font-medium text-panel-heading">
                            <option value="tous">{t('Tous')}</option>
                            <option value="paye">{t('Payé ou gratuit')}</option>
                            <option value="attente">{t('En attente')}</option>
                        </select>
                    </label>
                    <div className="relative ml-auto w-full sm:w-[280px]">
                        <PLoupe className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-panel-faint" />
                        <input type="search" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} aria-label={t('Rechercher un participant')}
                            placeholder={t('Nom, e-mail ou code billet')} className={`${classesSaisie} h-8 pl-9`} />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className={classesTableau.table}>
                        <thead>
                            <tr>
                                <th scope="col" className={`${classesTableau.th} w-11 pl-4`}>
                                    <label className="-m-3 inline-grid h-11 w-11 cursor-pointer place-items-center">
                                        <input type="checkbox" checked={tousCoches} onChange={basculerTout} aria-label={t('Tout sélectionner')}
                                            className="h-4 w-4 accent-[var(--panel-action)]" />
                                    </label>
                                </th>
                                <ThTri cle="nom" tri={tri} trier={trier}>{t('Participant')}</ThTri>
                                <ThTri cle="telephone" tri={tri} trier={trier}>{t('Téléphone')}</ThTri>
                                <ThTri cle="billet" tri={tri} trier={trier}>{t('Billet')}</ThTri>
                                <ThTri cle="type" tri={tri} trier={trier}>{t('Type')}</ThTri>
                                <ThTri cle="paiement" tri={tri} trier={trier}>{t('Paiement')}</ThTri>
                                <ThTri cle="entree" tri={tri} trier={trier} droite>{t('Entrée')}</ThTri>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr><td colSpan={7} className="px-4 py-10 text-center text-panel-muted" role="status">{t('Chargement…')}</td></tr>
                            ) : visibles.length === 0 ? (
                                <tr><td colSpan={7} className="px-4 py-10 text-center text-panel-muted">
                                    <p className="mb-1 font-medium text-panel-heading">{regs.length ? t('Aucun inscrit ne correspond') : t('Aucun inscrit pour le moment')}</p>
                                    {regs.length ? t('Modifiez la recherche ou les filtres.') : t('Les inscriptions du site arrivent ici, avec leur billet.')}
                                </td></tr>
                            ) : visibles.map(r => {
                                const ticket = r.event_tickets?.[0]
                                const paye = r.payment_status === 'completed'
                                return (
                                    <tr key={r.id} className={`${classesTableau.tr} ${coches.has(r.id) ? 'bg-panel-accent-soft' : ''}`}>
                                        <td className={`${classesTableau.td} w-11 pl-4`}>
                                            <label className="-m-3 inline-grid h-11 w-11 cursor-pointer place-items-center">
                                                <input type="checkbox" checked={coches.has(r.id)} onChange={() => basculer(r.id)} aria-label={t('Sélectionner {nom}', { nom: r.full_name })}
                                                    className="h-4 w-4 accent-[var(--panel-action)]" />
                                            </label>
                                        </td>
                                        <td className={classesTableau.td}>
                                            <span className="block font-medium text-panel-heading">{r.full_name}</span>
                                            <span className="block text-[13px] text-panel-faint">{r.email}</span>
                                        </td>
                                        <td className={`${classesTableau.td} whitespace-nowrap font-mono text-[13px] text-panel-muted`}>{r.phone || '—'}</td>
                                        <td className={classesTableau.td}>
                                            {ticket ? (
                                                <Pastille etat={ticket.is_used ? 'ok' : 'attente'} titre={ticket.is_used ? t('Entrée validée') : t('Billet pas encore scanné')}>
                                                    <Ref>{ticket.ticket_code}</Ref>
                                                </Pastille>
                                            ) : <span className="text-panel-faint">{t('Billet en cours de création')}</span>}
                                        </td>
                                        <td className={`${classesTableau.td} text-panel-muted`}>{libelleType(r.ticket_type)}</td>
                                        <td className={`${classesTableau.td} text-panel-muted`}>
                                            {paye ? (Number(r.amount_paid) > 0 ? <span className="font-mono tabular-nums">{new Intl.NumberFormat('fr-FR').format(r.amount_paid)} {r.currency}</span> : t('Gratuit')) : t('En attente')}
                                        </td>
                                        <td className={`${classesTableau.td} text-right`}>
                                            {ticket ? (ticket.is_used
                                                ? <span className="text-panel-muted">{t('Entrée à {h}', { h: heure(ticket.used_at) })}</span>
                                                : <Bouton taille="petit" onClick={() => validerUn(r, ticket.ticket_code)}>{t('Valider l’entrée')}</Bouton>
                                            ) : <span className="text-panel-faint">—</span>}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
                <PiedTableau page={page} pages={pages} setPage={setPage}
                    resume={t(pluriel(triees.length, '{n} inscrit, trié par {col}', '{n} inscrits, triés par {col}'), { n: triees.length, col: ({ nom: t('nom'), telephone: t('téléphone'), billet: t('billet'), type: t('type'), paiement: t('paiement'), entree: t('heure d’entrée') } as Record<string, string>)[tri?.cle ?? 'nom'] })} />
            </section>

            {selection.length > 0 && (
                <div role="region" aria-label={t('Actions sur la sélection')}
                    className="fixed bottom-6 left-4 z-30 flex items-center gap-3 rounded-xl border border-panel-border-strong bg-panel-surface py-2 pl-4 pr-2 shadow-[var(--panel-ombre)] md:left-[280px]">
                    <span className="text-sm text-panel-heading"><span className="font-mono">{selection.length}</span> {t(pluriel(selection.length, 'sélectionné', 'sélectionnés'))}</span>
                    <Bouton taille="petit" onClick={validerSelection} disabled={enCours}><PCoche /> {t('Valider l’entrée')}</Bouton>
                    <Bouton taille="petit" onClick={() => exporterCsv(selection, eventId)}>{t('Exporter')}</Bouton>
                    <Bouton taille="petit" variante="discret" onClick={() => setCoches(new Set())}>{t('Annuler')}</Bouton>
                </div>
            )}
        </div>
    )
}
