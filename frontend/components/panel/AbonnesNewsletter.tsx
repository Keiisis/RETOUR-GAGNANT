'use client'

// Abonnés de la newsletter : ajout à la main et liste, communs aux panneaux Admin et Agent.

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Bouton, Carte, Champ, Pastille, Vide, classesSaisie } from './ui'
import { PiedTableau, ThTri, classesTableau, usePagination, useTri } from './Tableau'
import { lireAdresses, MAX_ADRESSES, type AbonneNewsletter, type AjoutAbonnes } from '@/lib/newsletter'
import { cn, pluriel } from '@/lib/utils'

const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const origine = (s: string | null) => (!s || s === 'site' ? 'Site web' : s)

export default function AbonnesNewsletter({ onAjout }: { onAjout?: () => void }) {
    const [abonnes, setAbonnes] = useState<AbonneNewsletter[] | null>(null)
    const [illisible, setIllisible] = useState(false)
    const [recherche, setRecherche] = useState('')

    const charger = useCallback(() => fetch('/api/agent/newsletter', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then(j => { setAbonnes(j.abonnes); setIllisible(false) }, () => setIllisible(true)), [])
    useEffect(() => { void charger() }, [charger])

    const mot = recherche.trim().toLowerCase()
    const trouves = useMemo(() => (abonnes || []).filter(a => !mot || a.email.includes(mot) || origine(a.source).toLowerCase().includes(mot)), [abonnes, mot])
    const { triees, tri, trier } = useTri(trouves, {
        email: a => a.email,
        statut: a => (a.status === 'active' ? 'Actif' : 'Désabonné'),
        source: a => origine(a.source),
        date: a => new Date(a.subscribed_at),
    }, { cle: 'date', sens: 'desc' })
    const { visibles, page, pages, setPage } = usePagination(triees)
    const actifs = (abonnes || []).filter(a => a.status === 'active').length

    return (
        <div className="space-y-6">
            <Ajout onFait={() => { void charger(); onAjout?.() }} />
            <Carte titre="Abonnés" meta={abonnes ? `${actifs} ${pluriel(actifs, 'actif', 'actifs')} sur ${abonnes.length}` : null}>
                {illisible ? (
                    <Vide titre="La liste n’a pas pu être chargée" action={<Bouton onClick={() => void charger()}>Réessayer</Bouton>} />
                ) : !abonnes ? (
                    <p role="status" className="px-5 py-10 text-center text-sm text-panel-muted">Chargement des abonnés…</p>
                ) : !abonnes.length ? (
                    <Vide titre="Aucun abonné pour le moment">Ajoutez une adresse ci-dessus. Les inscriptions du site arrivent ici aussi.</Vide>
                ) : (
                    <>
                        <div className="px-5 py-4">
                            <input type="search" value={recherche} onChange={e => { setRecherche(e.target.value); setPage(1) }}
                                aria-label="Rechercher un abonné" placeholder="Rechercher une adresse" className={cn(classesSaisie, 'md:max-w-xs')} />
                        </div>
                        {!triees.length ? <Vide titre="Aucune adresse trouvée" /> : (
                            <div className="overflow-x-auto">
                                <table className={classesTableau.table}>
                                    <thead><tr>
                                        <ThTri cle="email" tri={tri} trier={trier} className="pl-5">E-mail</ThTri>
                                        <ThTri cle="statut" tri={tri} trier={trier}>État</ThTri>
                                        <ThTri cle="source" tri={tri} trier={trier}>Origine</ThTri>
                                        <ThTri cle="date" tri={tri} trier={trier} droite className="pr-5">Inscrit le</ThTri>
                                    </tr></thead>
                                    <tbody>
                                        {visibles.map(a => (
                                            <tr key={a.id} className={classesTableau.tr}>
                                                <td className={cn(classesTableau.td, 'break-all pl-5 font-medium text-panel-heading')}>{a.email}</td>
                                                <td className={classesTableau.td}>
                                                    <Pastille etat={a.status === 'active' ? 'ok' : 'neutre'}>{a.status === 'active' ? 'Actif' : 'Désabonné'}</Pastille>
                                                </td>
                                                <td className={cn(classesTableau.td, 'text-panel-muted')}>{origine(a.source)}</td>
                                                <td className={cn(classesTableau.td, 'whitespace-nowrap pr-5 text-right text-panel-muted')}>{date(a.subscribed_at)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <PiedTableau page={page} pages={pages} setPage={setPage} resume={`${triees.length} ${pluriel(triees.length, 'adresse', 'adresses')}`} />
                    </>
                )}
            </Carte>
        </div>
    )
}

function Ajout({ onFait }: { onFait: () => void }) {
    const id = useId()
    const [texte, setTexte] = useState('')
    const [accord, setAccord] = useState(false)
    const [envoi, setEnvoi] = useState(false)
    const [erreur, setErreur] = useState('')
    const [bilan, setBilan] = useState<AjoutAbonnes | null>(null)

    const { valides, invalides } = useMemo(() => lireAdresses(texte), [texte])
    const trop = valides.length > MAX_ADRESSES
    const alerte = trop
        ? `${MAX_ADRESSES} adresses au plus à la fois, vous en avez collé ${valides.length}.`
        : invalides.length && texte !== '' && /\s$|[,;]$/.test(texte) ? `À vérifier : ${invalides.slice(0, 5).join(', ')}${invalides.length > 5 ? '…' : ''}` : ''

    const ajouter = async (e: FormEvent) => {
        e.preventDefault()
        setEnvoi(true); setErreur(''); setBilan(null)
        try {
            const r = await fetch('/api/agent/newsletter', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adresses: texte, accord }),
            })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) { setErreur(j.error || 'Ajout impossible, réessayez.'); return }
            const b = j as AjoutAbonnes
            setBilan(b)
            // Les adresses mal écrites restent dans le champ, prêtes à corriger.
            setTexte(b.invalides.join('\n'))
            setAccord(false)
            onFait()
        } catch {
            setErreur('Pas de réponse du site. Vérifiez votre connexion, puis réessayez.')
        } finally { setEnvoi(false) }
    }

    const n = valides.length
    return (
        <Carte titre="Ajouter des abonnés">
            <form onSubmit={ajouter} className="grid gap-4 p-5">
                <Champ libelle="Adresses e-mail" htmlFor={`${id}-adresses`} erreur={alerte}
                    compteur={n ? `${n} ${pluriel(n, 'adresse', 'adresses')}` : null}
                    aide="Une ou plusieurs adresses, séparées par une virgule ou un retour à la ligne. Vous pouvez coller une colonne de tableur.">
                    <textarea id={`${id}-adresses`} value={texte} rows={4} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email"
                        onChange={e => { setTexte(e.target.value); setErreur(''); setBilan(null) }}
                        placeholder={'prenom.nom@exemple.com'}
                        className={cn(classesSaisie, 'h-auto min-h-[104px] resize-y py-2 leading-6')} />
                </Champ>
                <div>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-panel-text">
                        <input type="checkbox" checked={accord} onChange={e => setAccord(e.target.checked)} className="h-[18px] w-[18px] shrink-0 accent-[var(--panel-action)]" />
                        Ces personnes ont accepté de recevoir la newsletter
                    </label>
                    <div role="status" className="min-w-0 text-sm">
                        {erreur ? <p className="pt-2 text-panel-retard">{erreur}</p> : bilan ? <Bilan {...bilan} /> : null}
                    </div>
                </div>
                {/* Dernière rangée : collée en bas de l'écran sur téléphone (globals.css), donc le bouton seul. */}
                <div className="!bg-panel-surface">
                    <Bouton type="submit" variante="principal" disabled={envoi || !n || trop || !accord} className="max-md:w-full">
                        {envoi ? 'Ajout en cours…' : n > 1 ? `Ajouter ${n} abonnés` : 'Ajouter l’abonné'}
                    </Bouton>
                </div>
            </form>
        </Carte>
    )
}

function Bilan({ ajoutees, dejaInscrites, desabonnees, invalides }: AjoutAbonnes) {
    const noms = (l: string[]) => l.slice(0, 5).join(', ') + (l.length > 5 ? `, et ${l.length - 5} de plus` : '')
    return (
        <ul className="grid gap-1 break-words pt-2 text-panel-muted">
            <li className="font-medium text-panel-heading">
                {ajoutees.length ? `${ajoutees.length} ${pluriel(ajoutees.length, 'abonné ajouté', 'abonnés ajoutés')}` : 'Aucun nouvel abonné'}
            </li>
            {dejaInscrites.length ? <li>Déjà dans la liste : {noms(dejaInscrites)}</li> : null}
            {desabonnees.length ? <li>Désabonnées, non réinscrites : {noms(desabonnees)}. Ces personnes peuvent se réinscrire depuis le site.</li> : null}
            {invalides.length ? <li className="text-panel-retard">À corriger : {noms(invalides)}</li> : null}
        </ul>
    )
}
