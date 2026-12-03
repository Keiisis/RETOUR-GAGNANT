'use client'

// ══════════════════════════════════════════════════════════════
//  Étape 2 : coordonnées. Validation à la sortie de chaque champ, erreur
//  reliée au champ (aria-describedby), résumé des erreurs mis en focus à
//  l'envoi, indicatif selon la langue, autocomplétion standard (attributs
//  name et autocomplete), conditions d'annulation visibles avant l'envoi.
// ══════════════════════════════════════════════════════════════

import { forwardRef, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from '@/lib/translation'
import ConsentCheckbox from '@/components/shared/ConsentCheckbox'
import { INDICATIFS, type ChampContact, type Contact } from './outils-sejours'
import { CHAMP, FOCUS } from './elements'

interface Props {
    contact: Contact
    onChange: (c: Contact) => void
    /** Erreurs à montrer (champs déjà quittés, ou tous après un envoi). */
    erreurs: Partial<Record<ChampContact, string>>
    onQuitter: (champ: ChampContact) => void
    resume: boolean
    consent: boolean
    onConsent: (v: boolean) => void
    conditions: string
    onSubmit: (e: FormEvent) => void
    children?: ReactNode
}

const ORDRE: ChampContact[] = ['prenom', 'nom', 'email', 'telephone', 'pays', 'message']

const Coordonnees = forwardRef<HTMLDivElement, Props>(function Coordonnees({ contact, onChange, erreurs, onQuitter, resume, consent, onConsent, conditions, onSubmit, children }, refResume) {
    const { t } = useTranslation()
    const maj = (k: ChampContact, v: string) => onChange({ ...contact, [k]: v })
    const liste = ORDRE.filter(k => erreurs[k])
    const LIBELLES: Record<ChampContact, string> = {
        prenom: t('Prénom'), nom: t('Nom'), email: t('E-mail'), indicatif: t('Indicatif'), telephone: t('Téléphone ou WhatsApp'), pays: t('Pays de résidence'), message: t('Un mot pour l’équipe'),
    }

    const aide = (k: ChampContact, texte?: string) => {
        const ids = [texte ? `aide-${k}` : '', erreurs[k] ? `erreur-${k}` : ''].filter(Boolean).join(' ')
        return {
            id: `champ-${k}`,
            name: k,
            'aria-invalid': erreurs[k] ? true : undefined,
            'aria-describedby': ids || undefined,
            onBlur: () => onQuitter(k),
        }
    }
    const erreur = (k: ChampContact) => erreurs[k] && <p id={`erreur-${k}`} className="text-[14px] font-medium text-red-700">{t(erreurs[k] as string)}</p>
    const etiquette = (k: ChampContact, requis = false) => (
        <label htmlFor={`champ-${k}`} className="text-[15px] font-medium text-rg-encre">
            {LIBELLES[k]} {requis ? <span className="font-normal text-rg-encre/65">({t('obligatoire')})</span> : <span className="font-normal text-rg-encre/65">({t('facultatif')})</span>}
        </label>
    )

    return (
        <form id="form-sejour" onSubmit={onSubmit} noValidate aria-describedby={liste.length && resume ? 'resume-erreurs' : undefined} className="grid gap-5 sm:grid-cols-2">
            {resume && liste.length > 0 && (
                <div ref={refResume} id="resume-erreurs" role="alert" tabIndex={-1} aria-labelledby="resume-erreurs-titre" className={`rounded-2xl border border-rg-rouge/40 bg-rg-rouge/[0.06] p-5 sm:col-span-2 ${FOCUS}`}>
                    <h3 id="resume-erreurs-titre" className="text-[16px] font-semibold text-rg-encre">
                        {liste.length === 1 ? t('Un champ à corriger') : t('{n} champs à corriger', { n: liste.length })}
                    </h3>
                    <ul className="mt-2 grid gap-1">
                        {liste.map(k => (
                            <li key={k}>
                                <a href={`#champ-${k}`} onClick={e => { e.preventDefault(); document.getElementById(`champ-${k}`)?.focus() }}
                                    className={`text-[15px] font-medium text-red-700 underline underline-offset-4 ${FOCUS}`}>{LIBELLES[k]} : {t(erreurs[k] as string)}</a>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="grid content-start gap-2">
                {etiquette('prenom')}
                <input {...aide('prenom')} className={CHAMP} autoComplete="given-name" maxLength={100} value={contact.prenom} onChange={e => maj('prenom', e.target.value)} />
                {erreur('prenom')}
            </div>
            <div className="grid content-start gap-2">
                {etiquette('nom', true)}
                <input {...aide('nom')} required className={CHAMP} autoComplete="family-name" maxLength={100} value={contact.nom} onChange={e => maj('nom', e.target.value)} />
                {erreur('nom')}
            </div>
            <div className="grid content-start gap-2">
                {etiquette('email', true)}
                <input {...aide('email', 'x')} required type="email" inputMode="email" className={CHAMP} autoComplete="email" maxLength={254} value={contact.email} onChange={e => maj('email', e.target.value)} />
                <p id="aide-email" className="text-[14px] text-rg-encre/65">{t('Votre justificatif et votre code y sont envoyés.')}</p>
                {erreur('email')}
            </div>
            <div className="grid content-start gap-2">
                {etiquette('telephone')}
                <div className="flex gap-2">
                    <label htmlFor="champ-indicatif" className="sr-only">{t('Indicatif du pays')}</label>
                    <select id="champ-indicatif" name="indicatif" autoComplete="tel-country-code" value={contact.indicatif} onChange={e => maj('indicatif', e.target.value)}
                        className={`${CHAMP.replace('w-full ', '')} w-28 shrink-0 cursor-pointer px-3`}>
                        {INDICATIFS.map(i => <option key={i.code + i.pays} value={i.code}>{i.code} {t(i.pays)}</option>)}
                    </select>
                    <input {...aide('telephone', 'x')} type="tel" inputMode="tel" className={`${CHAMP} min-w-0 flex-1`} autoComplete="tel-national" maxLength={30} value={contact.telephone} onChange={e => maj('telephone', e.target.value)} />
                </div>
                <p id="aide-telephone" className="text-[14px] text-rg-encre/65">{t('Pour vous joindre sur place. Un numéro commençant par + garde son indicatif.')}</p>
                {erreur('telephone')}
            </div>
            <div className="grid content-start gap-2 sm:col-span-2">
                {etiquette('pays')}
                <input {...aide('pays')} className={CHAMP} autoComplete="country-name" maxLength={80} value={contact.pays} onChange={e => maj('pays', e.target.value)} />
                {erreur('pays')}
            </div>
            <div className="grid content-start gap-2 sm:col-span-2">
                {etiquette('message')}
                <textarea {...aide('message')} rows={3} maxLength={2000} className={`${CHAMP} h-auto py-3`} value={contact.message} onChange={e => maj('message', e.target.value)} />
                {erreur('message')}
            </div>

            {children}

            {conditions && (
                <section aria-labelledby="titre-annulation" className="rounded-2xl bg-rg-encre/[0.04] p-5 sm:col-span-2">
                    <h3 id="titre-annulation" className="text-[16px] font-semibold text-rg-encre">{t('Conditions d’annulation')}</h3>
                    <p className="mt-2 whitespace-pre-line text-pretty text-[15px] leading-relaxed text-rg-ardoise">{conditions}</p>
                </section>
            )}
            <div className="sm:col-span-2">
                <ConsentCheckbox id="consent-sejour" purpose={t('pour traiter votre réservation et vous envoyer son justificatif')} checked={consent} onChange={onConsent} className="!text-[14px] !text-rg-ardoise" />
            </div>
        </form>
    )
})

export default Coordonnees
