'use client'

// ══════════════════════════════════════════════════════════════
//  Confirmation : code copiable, « Ajouter à mon agenda » (.ics fait dans
//  le navigateur), partage WhatsApp, message prérempli vers l'équipe, et
//  ce qui se passe ensuite. Rien n'est envoyé d'ici.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { Bulle, Calendrier, Coche, Copier, Telephone } from '@/components/ui/pictos'
import { BOUTON_2, EASE, FOCUS, useDates } from './elements'
import { decalerJour, fichierIcs, libelleJours, lienWhatsApp, majuscule, type Offre } from './outils-sejours'

export interface Recu {
    code: string
    paye: boolean
    /** Dates du séjour, ou jours de navette (premier et dernier). */
    debut: string
    fin: string
    /** Sans nuit (navette seule, journées) : les jours réservés, qui ne se suivent pas forcément. */
    jours?: string[]
    nuits: number
    logement: string
    /** Lignes du récapitulatif : « Navette », « Trajet » ou « Option » (titre passé à t()), puis le détail. */
    lignes: { titre: string; texte: string }[]
    total: string
    voyageurs: number
    /** Un événement d'agenda par trajet de navette, à son heure. */
    trajets?: { jour: string; heure: string; titre: string }[]
    /** Location à la journée : un événement par journée, à ses heures. */
    journees?: { jour: string; heures: string; titre: string }[]
}

export default function Confirmation({ recu, ev, urlPage, onNouvelle }: { recu: Recu; ev: Offre['evenement']; urlPage: string; onNouvelle: () => void }) {
    const { t } = useTranslation()
    const d = useDates()
    const reduit = useReducedMotion()
    const [copie, setCopie] = useState(false)
    const titre = useRef<HTMLHeadingElement>(null)

    useEffect(() => { titre.current?.focus() }, [])

    const copier = async () => {
        try {
            await navigator.clipboard.writeText(recu.code)
            setCopie(true)
            setTimeout(() => setCopie(false), 2500)
        } catch { /* le code reste sélectionnable */ }
    }

    const agenda = () => {
        const description = [
            t('Code de réservation : {code}', { code: recu.code }),
            recu.logement,
            ...recu.lignes.map(l => l.texte),
            ev.telephone_permanence ? t('Permanence : {tel}', { tel: ev.telephone_permanence }) : '',
        ].filter(Boolean).join('\n')
        // Trajets ou journées à heure précise : un événement chacun, sans bloc « journée entière » en plus (sauf les nuits).
        const detaille = !!(recu.trajets?.length || recu.journees?.length)
        const ics = fichierIcs({
            code: recu.code,
            titre: `${ev.titre} (${recu.code})`,
            lieu: ev.lieu,
            debut: recu.nuits > 0 || !detaille ? recu.debut : '',
            // Le jour de départ est exclu : un séjour finit le jour du départ, une navette le lendemain du dernier jour.
            fin: recu.nuits > 0 ? recu.fin : decalerJour(recu.fin, 1),
            description,
            url: urlPage,
            trajets: recu.trajets,
            journees: recu.journees,
        })
        const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `sejour-${recu.code}.ics`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    // Jours sans nuit : « Jeu. 7 et sam. 9 janv. », jamais « du … au … » qui ferait croire à des jours qui se suivent.
    const periode = recu.nuits === 0 && recu.jours?.length
        ? majuscule(libelleJours(recu.jours, d, t, !!recu.journees?.length))
        : recu.debut && recu.fin ? t('Du {du} au {au}', { du: d.long(recu.debut), au: d.long(recu.fin) }) : ''
    const partage = t('Je pars pour {titre} avec Retour Gagnant Bénin. Réserve ton appartement ou ta navette ici : {url}', { titre: ev.titre, url: urlPage })
    const equipe = t('Bonjour, je vous écris au sujet de ma réservation {code} ({titre}).', { code: recu.code, titre: ev.titre })
    const suite = recu.paye
        ? [t('Votre justificatif arrive par e-mail. Il sert aussi de pass navette : un code par voyageur.'), t('Présentez-le à la montée dans la navette.'), t('Une question ? Écrivez à l’équipe en donnant votre code.')]
        : [t('L’équipe reçoit votre demande et vous contacte pour la confirmer.'), t('Rien n’est à payer pour le moment.'), t('Gardez votre code : il permet de retrouver votre réservation sur cette page.')]

    return (
        <motion.section className="mx-auto max-w-2xl px-5 py-16 md:py-20" aria-labelledby="titre-confirmation"
            initial={reduit ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }}>
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rg-vert text-white"><Coche taille={26} /></div>
            <h2 id="titre-confirmation" ref={titre} tabIndex={-1} className="mt-6 text-balance text-[36px] font-semibold leading-tight tracking-[-0.02em] text-rg-encre focus:outline-none md:text-[44px]">
                {recu.paye ? t('C’est réservé') : t('Demande bien reçue')}
            </h2>
            <p className="mt-3 text-pretty text-[17px] leading-relaxed text-rg-ardoise">
                {recu.paye ? t('Votre paiement est confirmé.') : t('Votre pré-réservation est enregistrée.')} {periode}
            </p>

            <div className="mt-8 rounded-2xl border border-rg-encre/10 p-5">
                <p className="text-[15px] text-rg-ardoise">{t('Votre code de réservation')}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                    <span className="select-all font-geistmono text-[24px] font-semibold tracking-wide text-rg-encre">{recu.code}</span>
                    <button type="button" onClick={copier} className={BOUTON_2}>
                        {copie ? <Coche taille={16} /> : <Copier taille={16} />}{copie ? t('Copié') : t('Copier le code')}
                    </button>
                </div>
                <p className="sr-only" role="status" aria-live="polite">{copie ? t('Code copié') : ''}</p>
                <dl className="mt-5 grid gap-3 border-t border-rg-encre/10 pt-5 text-[16px]">
                    <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Occasion')}</dt><dd className="text-right font-semibold text-rg-encre">{ev.titre}</dd></div>
                    {recu.logement && <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Appartement')}</dt><dd className="text-right text-rg-encre">{recu.logement}</dd></div>}
                    {recu.lignes.map(l => <div key={`${l.titre}-${l.texte}`} className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t(l.titre)}</dt><dd className="text-right text-rg-encre">{l.texte}</dd></div>)}
                    <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Voyageurs')}</dt><dd className="tabular-nums text-rg-encre">{recu.voyageurs}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Total')}</dt><dd className="font-semibold tabular-nums text-rg-encre">{recu.total}</dd></div>
                </dl>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
                {recu.debut && <button type="button" onClick={agenda} className={BOUTON_2}><Calendrier taille={16} />{t('Ajouter à mon agenda')}</button>}
                <a href={lienWhatsApp('', partage)} target="_blank" rel="noopener noreferrer" className={BOUTON_2}><Bulle taille={16} />{t('Partager sur WhatsApp')}</a>
                {ev.telephone_permanence && (
                    <a href={lienWhatsApp(ev.telephone_permanence, equipe)} target="_blank" rel="noopener noreferrer" className={BOUTON_2}><Telephone taille={16} />{t('Écrire à l’équipe')}</a>
                )}
            </div>

            <section className="mt-10" aria-labelledby="titre-suite">
                <h3 id="titre-suite" className="text-[18px] font-semibold text-rg-encre">{t('Et maintenant')}</h3>
                <ol className="mt-4 grid gap-3">
                    {suite.map((s, i) => (
                        <li key={s} className="flex gap-3 text-[16px] leading-relaxed text-rg-ardoise">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-rg-encre/20 text-[13px] font-semibold tabular-nums text-rg-encre">{i + 1}</span>
                            <span className="pt-0.5">{s}</span>
                        </li>
                    ))}
                </ol>
            </section>

            <button type="button" onClick={onNouvelle} className={`mt-10 min-h-11 text-[15px] font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>{t('Faire une autre réservation')}</button>
        </motion.section>
    )
}
