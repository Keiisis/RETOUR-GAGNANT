'use client'

// Page Newsletter, la même dans les panneaux Admin et Agent : écrire aux abonnés, tenir la liste, revoir les envois.

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import AbonnesNewsletter from './AbonnesNewsletter'
import { Bouton, Carte, Champ, Chiffre, EnTetePage, Pastille, Vide, classesSaisie, type Etat } from './ui'
import { classesTableau } from './Tableau'
import { confirmer } from './Retours'
import { cn, pluriel } from '@/lib/utils'

interface Campagne {
    id: string
    subject: string
    status: string
    recipient_count: number
    sent_count: number
    failed_count: number
    sent_by_nom: string | null
    created_at: string
}
interface Suivi { activeSubscribers: number; totalSubscribers: number; totalCampaigns: number; campaigns: Campagne[] }

const API = '/api/agent/newsletter/campagnes'
const ETATS: Record<string, [Etat, string]> = { sent: ['ok', 'Envoyée'], partial: ['attente', 'Envoyée en partie'], failed: ['retard', 'Non envoyée'] }
const date = (d: string) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function Newsletter() {
    const [suivi, setSuivi] = useState<Suivi | null>(null)
    const [illisible, setIllisible] = useState(false)
    const charger = useCallback(() => fetch(API, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((s: Suivi) => { setSuivi(s); setIllisible(false) }, () => setIllisible(true)), [])
    useEffect(() => { void charger() }, [charger])

    const nombre = (n?: number) => n ?? (illisible ? '-' : '…')
    return (
        <div className="mx-auto max-w-5xl space-y-6 md:p-6">
            <EnTetePage titre="Newsletter" contexte="Écrivez aux abonnés et tenez leur liste à jour." />
            <div className="grid grid-cols-3 gap-3 md:gap-4">
                <Chiffre className="max-md:px-3" libelle="Actifs" valeur={nombre(suivi?.activeSubscribers)} />
                <Chiffre className="max-md:px-3" libelle="Inscrits" valeur={nombre(suivi?.totalSubscribers)} />
                <Chiffre className="max-md:px-3" libelle="Campagnes" valeur={nombre(suivi?.totalCampaigns)} />
            </div>
            <Composer actifs={suivi?.activeSubscribers ?? 0} onEnvoi={() => void charger()} />
            <AbonnesNewsletter onAjout={() => void charger()} />
            <Carte titre="Campagnes envoyées">
                {illisible ? (
                    <Vide titre="L’historique n’a pas pu être chargé" action={<Bouton onClick={() => void charger()}>Réessayer</Bouton>} />
                ) : !suivi ? (
                    <p role="status" className="px-5 py-10 text-center text-sm text-panel-muted">Chargement des campagnes…</p>
                ) : !suivi.campaigns.length ? (
                    <Vide titre="Aucune campagne envoyée pour le moment" />
                ) : (
                    <div className="overflow-x-auto">
                        <table className={classesTableau.table}>
                            <thead><tr>
                                <th className={cn(classesTableau.th, 'pl-5')}>Sujet</th>
                                <th className={classesTableau.th}>État</th>
                                <th className={cn(classesTableau.th, 'text-right')}>Reçus</th>
                                <th className={classesTableau.th}>Par</th>
                                <th className={cn(classesTableau.th, 'pr-5 text-right')}>Date</th>
                            </tr></thead>
                            <tbody>
                                {suivi.campaigns.map(c => {
                                    const [etat, libelle] = ETATS[c.status] || ['neutre', c.status]
                                    return (
                                        <tr key={c.id} className={classesTableau.tr}>
                                            <td className={cn(classesTableau.td, 'break-words pl-5 font-medium text-panel-heading')}>{c.subject}</td>
                                            <td className={classesTableau.td}><Pastille etat={etat}>{libelle}</Pastille></td>
                                            <td className={cn(classesTableau.td, 'text-right tabular-nums')}>{c.sent_count} sur {c.recipient_count}</td>
                                            <td className={cn(classesTableau.td, 'text-panel-muted')}>{c.sent_by_nom || '-'}</td>
                                            <td className={cn(classesTableau.td, 'whitespace-nowrap pr-5 text-right text-panel-muted')}>{date(c.created_at)}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Carte>
        </div>
    )
}

function Composer({ actifs, onEnvoi }: { actifs: number; onEnvoi: () => void }) {
    const id = useId()
    const [sujet, setSujet] = useState('')
    const [contenu, setContenu] = useState('')
    const [envoi, setEnvoi] = useState(false)
    const [bilan, setBilan] = useState<{ ok: boolean; texte: string } | null>(null)
    const cible = `${actifs} ${pluriel(actifs, 'abonné', 'abonnés')}`

    const envoyer = async (e: FormEvent) => {
        e.preventDefault()
        if (!await confirmer({ titre: `Envoyer cette newsletter à ${cible} ?`, texte: `« ${sujet.trim()} » part tout de suite. Un e-mail envoyé ne se reprend pas.`, bouton: 'Envoyer' })) return
        setEnvoi(true); setBilan(null)
        try {
            const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: sujet.trim(), html: contenu.trim() }) })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) { setBilan({ ok: false, texte: j.error || 'Envoi impossible. Regardez les campagnes envoyées avant de recommencer.' }); return }
            setBilan({ ok: !j.failed && !j.avertissement, texte: [`Envoyée à ${j.sent} ${pluriel(j.sent, 'abonné', 'abonnés')} sur ${j.recipients}.`, j.avertissement].filter(Boolean).join(' ') })
            // Rien n'est parti : le texte reste dans le formulaire.
            if (j.sent) { setSujet(''); setContenu('') }
        } catch {
            setBilan({ ok: false, texte: 'Pas de réponse du site : une partie des e-mails est peut-être partie. Regardez les campagnes envoyées avant de recommencer.' })
        } finally { setEnvoi(false); onEnvoi() }
    }

    return (
        <Carte titre="Écrire aux abonnés">
            <form onSubmit={envoyer} className="grid gap-4 p-5">
                <Champ libelle="Sujet" htmlFor={`${id}-sujet`}>
                    <input id={`${id}-sujet`} value={sujet} onChange={e => { setSujet(e.target.value); setBilan(null) }} className={classesSaisie} />
                </Champ>
                <Champ libelle="Message" htmlFor={`${id}-contenu`} aide="Une ligne vide sépare deux paragraphes. Le HTML est accepté. Le logo et le lien de désinscription s’ajoutent tout seuls.">
                    <textarea id={`${id}-contenu`} value={contenu} rows={10} onChange={e => { setContenu(e.target.value); setBilan(null) }}
                        className={cn(classesSaisie, 'h-auto min-h-[180px] resize-y py-2 leading-6')} />
                </Champ>
                <div role="status" className="text-sm empty:hidden">
                    {bilan ? <p className={bilan.ok ? 'font-medium text-panel-heading' : 'text-panel-retard'}>{bilan.texte}</p> : null}
                </div>
                {/* Dernière rangée : collée en bas de l'écran sur téléphone (globals.css), donc le bouton seul. */}
                <div className="!bg-panel-surface">
                    <Bouton type="submit" variante="principal" disabled={envoi || !actifs || !sujet.trim() || !contenu.trim()} className="max-md:w-full">
                        {envoi ? 'Envoi en cours…' : `Envoyer à ${cible}`}
                    </Bouton>
                </div>
            </form>
        </Carte>
    )
}
