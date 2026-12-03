'use client'

// Affichage et impression du justificatif de séjour. Données préparées
// côté serveur (page.tsx) ; tout le texte passe par <T> ou t().

import Image from 'next/image'
import { useTranslation, T } from '@/lib/translation'
import type { Justificatif } from '@/lib/sejours-paiement'

export type JustificatifAffiche =
    Omit<Justificatif, 'id' | 'email' | 'telephone' | 'statut' | 'passes'>
    & { passes: { passager: number; contenu: string; qr: string }[] }

const VERT = '#008751'

export default function JustificatifSejour({ justificatif: j }: { justificatif: JustificatifAffiche | null }) {
    const { t, lang } = useTranslation()

    const date = (iso: string | null) => {
        if (!iso) return ''
        const d = new Date(`${iso}T00:00:00Z`)
        const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
        try {
            return d.toLocaleDateString(lang || 'fr', options)
        } catch {
            return d.toLocaleDateString('fr-FR', options)
        }
    }
    const montant = (n: number, devise: string) =>
        `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n)} ${devise === 'XOF' ? 'FCFA' : devise}`

    if (!j) {
        return (
            <div className="mx-auto max-w-xl px-5 py-24 text-center">
                <h1 className="text-2xl font-bold text-slate-900"><T>Justificatif de séjour</T></h1>
                <p className="mt-4 text-slate-600"><T>Ce justificatif sera disponible après la confirmation du paiement.</T></p>
            </div>
        )
    }

    const lignes: [string, string][] = [
        [t('Au nom de'), `${j.prenom} ${j.nom}`.trim()],
        [t('Personnes'), String(j.personnes)],
        [t('Logement'), j.logement ? `${j.logement.site} · ${j.logement.type}` : t('Non logé')],
    ]
    if (j.journees?.length) {
        lignes.push([t('Journées'), j.journees.map(date).join(', ')])
        lignes.push([t('Durée'), [t('{n} journée(s)', { n: j.journees.length }), j.logement?.heures_journee, t('{u} logement(s)', { u: j.unites })].filter(Boolean).join(' · ')])
    } else if (j.date_arrivee) {
        lignes.push([t('Dates'), `${date(j.date_arrivee)} → ${date(j.date_depart)}`])
        lignes.push([t('Durée'), `${t('{n} nuit(s)', { n: j.nuits })} · ${t('{u} logement(s)', { u: j.unites })}`])
    }
    if (j.logement?.temps_trajet) lignes.push([t('Trajet'), j.logement.temps_trajet])
    if (j.unite_attribuee) lignes.push([t('Logement attribué'), j.unite_attribuee])
    lignes.push([t('Montant payé'), montant(j.montant_total, j.devise)])

    return (
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
            <style>{`@media print {
                body * { visibility: hidden !important; }
                #justificatif-sejour, #justificatif-sejour * { visibility: visible !important; }
                #justificatif-sejour { position: absolute; left: 0; top: 0; width: 100%; }
                .justificatif-ecran { display: none !important; }
                .justificatif-pass { break-inside: avoid; }
            }`}</style>

            <div className="justificatif-ecran mb-4 flex justify-end">
                <button type="button" onClick={() => window.print()}
                    className="rounded-full px-5 py-2.5 text-sm font-bold text-white" style={{ background: VERT }}>
                    <T>Imprimer</T>
                </button>
            </div>

            <article id="justificatif-sejour" className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-10">
                <header className="border-b border-slate-200 pb-5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: VERT }}>Retour Gagnant Bénin · <T>Justificatif de séjour</T></p>
                    <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{j.evenement.titre}</h1>
                    <p className="mt-1 text-sm text-slate-600">
                        {[j.evenement.lieu, j.evenement.date_debut && `${date(j.evenement.date_debut)} → ${date(j.evenement.date_fin)}`].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-3 font-mono text-sm"><T>Code de réservation</T> : <strong>{j.code}</strong></p>
                </header>

                <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
                    {lignes.map(([k, v]) => (
                        <div key={k}>
                            <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{k}</dt>
                            <dd className="mt-0.5 text-[15px] font-semibold">{v}</dd>
                        </div>
                    ))}
                </dl>

                {!!j.options.length && (
                    <section className="mt-6">
                        <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500"><T>Options</T></h2>
                        <ul className="mt-2 space-y-1 text-[15px]">
                            {j.options.map((o, i) => (
                                <li key={i}>
                                    <strong>{o.libelle}</strong> × {o.quantite}
                                    <span className="text-slate-500"> · {t(o.type_libelle)}{o.circuit ? ` · ${o.circuit}` : ''}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {!!j.navettes.length && (
                    <section className="mt-6">
                        <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500"><T>Navette</T></h2>
                        {j.navettes.map(n => (
                            <div key={n.circuit} className="mt-2 text-[15px]">
                                <p className="font-semibold">{n.circuit}</p>
                                {n.trajets?.length ? (
                                    <ul className="text-slate-600">
                                        {[...new Set(n.trajets.map(x => x.jour))].map(jour => (
                                            <li key={jour}>
                                                {date(jour)} : {n.trajets.filter(x => x.jour === jour)
                                                    .map(x => `${x.sens === 'aller' ? t('aller') : t('retour')} ${x.heure}${x.point_depart ? ` (${x.point_depart})` : ''}`).join(', ')}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <>
                                        <p className="text-slate-600"><T>Jours</T> : {n.jours.map(date).join(', ')}</p>
                                        {!!n.horaires.length && <p className="text-slate-600"><T>Horaires</T> : {n.horaires.join(' · ')}</p>}
                                    </>
                                )}
                                {!!n.points_prise_en_charge.length && <p className="text-slate-600"><T>Points de prise en charge</T> : {n.points_prise_en_charge.join(' · ')}</p>}
                            </div>
                        ))}
                    </section>
                )}

                <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {j.passes.map(p => (
                        <figure key={p.passager} className="justificatif-pass flex flex-col items-center rounded-xl border border-slate-200 p-4">
                            {/* QR en data URI généré côté serveur : aucune optimisation d'image à faire. */}
                            <Image src={p.qr} alt={t('Code QR')} width={180} height={180} unoptimized className="h-44 w-44" />
                            <figcaption className="mt-2 text-center">
                                <span className="block text-sm font-bold" style={{ color: VERT }}>
                                    {j.passes.length > 1 ? t('Passager {n} / {total}', { n: p.passager, total: j.passes.length }) : t('Justificatif')}
                                </span>
                                <span className="mt-1 block font-mono text-xs text-slate-700">{p.contenu}</span>
                            </figcaption>
                        </figure>
                    ))}
                </section>

                <footer className="mt-8 space-y-2 border-t border-slate-200 pt-5 text-sm text-slate-600">
                    <p><T>Chaque QR est personnel : il est lu une seule fois par jour et par circuit, à la montée dans la navette.</T></p>
                    {j.evenement.telephone_permanence && <p><T>Permanence</T> : {j.evenement.telephone_permanence}</p>}
                    {j.evenement.conditions_annulation && (
                        <p className="whitespace-pre-line"><strong><T>Conditions d’annulation</T></strong> : {j.evenement.conditions_annulation}</p>
                    )}
                </footer>
            </article>
        </div>
    )
}
