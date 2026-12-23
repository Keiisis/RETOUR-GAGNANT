'use client';

// Page /contact (choix de Kevin du 01/12/2026) : haut de la maquette C (photo du
// bureau, titre, lignes à chevron faciles au pouce) puis formulaire et encart
// « Préférez-vous en parler ? » de la maquette A. Chaque numéro : Appeler (tel:)
// et WhatsApp (wa.me, lien déjà connu). Plus de carte Google intégrée.
// Envoi inchangé : POST /api/contact avec les mêmes champs.

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { COMPANY_INFO } from '@/lib/constants/company-info';
import { useTranslation } from '@/lib/translation';
import { sousTitreService, titreService, typoFr } from '@/lib/titres-services';
import ConsentCheckbox from '@/components/shared/ConsentCheckbox';
import { RDV_SERVICES } from '@/lib/constants/rdv-services';
import { trackEvent } from '@/lib/analytics';
import { Bulle, Chevron, Coche, Fleche, Horloge, Mail, Repere, Rotation, Telephone } from '@/components/ui/pictos';
import { dateCotonou, prochainsCreneaux, type Jour } from '@/components/rendez-vous/agenda';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert';
const CADRE = 'mx-auto w-full max-w-[1440px] px-5 md:px-10 xl:px-16';
const CHAMP = `h-[52px] w-full rounded-xl border border-slate-300 bg-white px-4 text-[17px] text-rg-encre transition-colors placeholder:text-slate-500 hover:border-rg-ardoise focus-visible:border-rg-vert ${FOCUS}`;
const LIBELLE = 'text-base font-semibold';
const LIEN = `inline-flex min-h-11 items-center gap-2 font-semibold text-rg-vert-fonce underline decoration-1 underline-offset-[0.2em] hover:text-rg-foret ${FOCUS}`;
const ACTION = `inline-flex h-12 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-base font-semibold transition-colors hover:border-rg-vert active:border-rg-vert-fonce sm:h-11 ${FOCUS}`;
const LIGNE = `group grid min-h-[76px] grid-cols-[24px_minmax(0,1fr)_20px] items-center gap-4 py-3 ${FOCUS}`;
const ITINERAIRE = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${COMPANY_INFO.address}, Cotonou, Bénin`)}`;
const LOCALES: Record<string, string> = { en: 'en-GB', es: 'es-ES', pt: 'pt-BR' };

// Numéros et liens WhatsApp : ceux déjà connus du site (lib/constants/company-info).
const NUMEROS = [
    { libelle: 'Numéro principal', affichage: COMPANY_INFO.phoneDisplay, tel: COMPANY_INFO.phoneDial, whatsapp: COMPANY_INFO.whatsappLink },
    { libelle: 'Second numéro', affichage: COMPANY_INFO.phone2Display, tel: COMPANY_INFO.phone2Dial, whatsapp: COMPANY_INFO.whatsapp2Link },
];

const VIDE = { nom: '', prenom: '', email: '', sujet: '', message: '' };

export default function ContactPage() {
    const { t: traduire, lang } = useTranslation();
    const t = (x: string, vars?: Record<string, string | number>) => typoFr(traduire(x, vars));
    const reduire = useReducedMotion() ?? false;
    const [form, setForm] = useState(VIDE);
    const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
    const [creneaux, setCreneaux] = useState<{ date: string; heure: string }[]>([]);

    // Prochains créneaux libres pour l'encart « Préférez-vous en parler ? »
    useEffect(() => {
        let annule = false;
        fetch(`/api/availability?from=${dateCotonou(new Date())}&days=7`)
            .then(r => (r.ok ? r.json() : { jours: [] }))
            .then(d => { if (!annule) setCreneaux(prochainsCreneaux((d.jours || []) as Jour[], 4)); })
            .catch(() => { /* encart sans créneaux : le lien vers /rendez-vous reste */ });
        return () => { annule = true; };
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setStatus('loading');

        try {
            const res = await fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form),
            });

            if (res.ok) {
                setStatus('success');
                trackEvent('contact_submit');
                setForm(VIDE);
            } else {
                setStatus('error');
            }
        } catch {
            setStatus('error');
        }
    };

    const locale = LOCALES[lang] ?? 'fr-FR';
    const jourCourt = (iso: string) =>
        new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00Z`));
    const sujet = (label: string) => (lang === 'fr' ? titreService(label) : t(label));
    const horaires = COMPANY_INFO.hours.split('\n').map(l => (lang === 'fr' ? sousTitreService(l) : t(l)));

    return (
        <div className="bg-white font-geist text-rg-encre">
            {/* ═══ HAUT : photo du bureau + canaux ═══ */}
            <section className={`${CADRE} grid items-center gap-8 pb-16 sm:pt-10 lg:grid-cols-2 lg:gap-16 lg:pb-24 lg:pt-16`} aria-labelledby="t-contact">
                <figure className="relative -mx-5 aspect-[4/3] overflow-hidden sm:mx-0 sm:rounded-3xl">
                    <motion.div className="absolute inset-0" initial={reduire ? false : { scale: 1.06 }} animate={{ scale: 1 }} transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}>
                        <Image
                            src="/images/portfolio-rgb.webp"
                            alt={t('Le bâtiment de Retour Gagnant Bénin, ses arches blanches et l’emblème de l’agence sur le mur')}
                            fill
                            priority
                            sizes="(min-width: 1440px) 656px, (min-width: 1024px) 45vw, 100vw"
                            className="object-cover object-[50%_60%]"
                        />
                    </motion.div>
                </figure>

                <div>
                    <h1 id="t-contact" className="max-w-[14ch] font-display text-4xl font-semibold leading-[1.04] tracking-[-0.02em] [text-wrap:balance] md:text-5xl xl:text-[52px]">
                        {t('Joindre l’équipe, à Cotonou ou à distance')}
                    </h1>
                    <a href="#message" className={`${LIEN} mt-3`}>
                        {t('Écrire un message')} <Fleche className="rotate-90" />
                    </a>

                    <ul className="mt-4 border-t border-slate-200">
                        {NUMEROS.map(n => (
                            <li key={n.tel} className="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-x-4 gap-y-3 border-b border-slate-200 py-4 sm:grid-cols-[24px_minmax(0,1fr)_auto]">
                                <Telephone className="text-rg-vert-fonce" />
                                <span>
                                    <span className="block text-base text-rg-ardoise">{t(n.libelle)}</span>
                                    <span className="block text-[17px] font-semibold tabular-nums sm:text-xl">{n.affichage}</span>
                                </span>
                                <span className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-1 sm:flex">
                                    <a href={`tel:${n.tel}`} className={ACTION} aria-label={t('Appeler le {n}', { n: n.affichage })}>
                                        <Telephone className="shrink-0 text-rg-vert-fonce" /> {t('Appeler')}
                                    </a>
                                    {n.whatsapp && (
                                        <a href={n.whatsapp} target="_blank" rel="noopener noreferrer" className={ACTION} aria-label={t('Écrire sur WhatsApp au {n}', { n: n.affichage })}>
                                            <Bulle className="shrink-0 text-rg-vert-fonce" /> WhatsApp
                                        </a>
                                    )}
                                </span>
                            </li>
                        ))}
                        <li className="border-b border-slate-200">
                            <a href={`mailto:${COMPANY_INFO.email}`} className={LIGNE}>
                                <Mail className="text-rg-vert-fonce" />
                                <span>
                                    <span className="block text-base text-rg-ardoise">{t('E-mail, réponse sous 24 h')}</span>
                                    <span className="block text-[17px] font-semibold [overflow-wrap:anywhere] sm:text-xl">{COMPANY_INFO.email}</span>
                                </span>
                                <Chevron className="-rotate-90 text-rg-ardoise transition-transform motion-safe:group-hover:translate-x-1" />
                            </a>
                        </li>
                        <li className="border-b border-slate-200">
                            <a href={ITINERAIRE} target="_blank" rel="noopener noreferrer" className={LIGNE}>
                                <Repere className="text-rg-vert-fonce" />
                                <span>
                                    <span className="block text-base text-rg-ardoise">{t('Itinéraire jusqu’au bureau')}</span>
                                    <span className="block text-[17px] font-semibold sm:text-xl">{COMPANY_INFO.address}</span>
                                </span>
                                <Chevron className="-rotate-90 text-rg-ardoise transition-transform motion-safe:group-hover:translate-x-1" />
                            </a>
                        </li>
                    </ul>
                    <p className="mt-4 flex items-start gap-3 text-base text-rg-ardoise">
                        <Horloge className="mt-0.5 shrink-0" />
                        <span>{horaires.map(l => <span key={l} className="block">{l}</span>)}</span>
                    </p>
                </div>
            </section>

            {/* ═══ FORMULAIRE + ENCART RENDEZ-VOUS ═══ */}
            <section id="message" className={`${CADRE} grid scroll-mt-24 gap-12 border-t border-slate-200 pb-20 pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16 lg:pb-36 lg:pt-24`} aria-labelledby="t-msg">
                <div>
                    <h2 id="t-msg" className="font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] lg:text-[44px]">{t('Écrivez-nous')}</h2>
                    <p className="mt-3 text-[17px] text-rg-ardoise">{t('Une question ? Un projet ? Notre équipe est à votre écoute : réponse sous 24 h.')}</p>

                    {status === 'success' ? (
                        <motion.div initial={reduire ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-8 border-t border-slate-200 pt-8" role="status">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rg-vert text-white" aria-hidden><Coche taille={24} /></span>
                            <h3 className="mt-5 font-display text-[28px] font-semibold leading-tight">{t('Message envoyé !')}</h3>
                            <p className="mt-2 text-lg text-rg-ardoise">{t('Nous vous répondrons sous 24h.')}</p>
                            <button type="button" onClick={() => setStatus('idle')} className={`mt-6 inline-flex h-[52px] items-center rounded-full border border-slate-300 px-6 text-[17px] font-semibold transition-colors hover:border-rg-vert ${FOCUS}`}>
                                {t('Envoyer un autre message')}
                            </button>
                        </motion.div>
                    ) : (
                        <form onSubmit={handleSubmit} className="mt-8">
                            <div className="grid gap-5 sm:grid-cols-2">
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="c-nom" className={LIBELLE}>{t('Nom')}</label>
                                    <input id="c-nom" type="text" required autoComplete="family-name" value={form.nom} onChange={e => setForm(p => ({ ...p, nom: e.target.value }))} className={CHAMP} placeholder={t('Votre nom')} />
                                </div>
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="c-prenom" className={LIBELLE}>{t('Prénom')} <span className="font-normal text-rg-ardoise">{t('(facultatif)')}</span></label>
                                    <input id="c-prenom" type="text" autoComplete="given-name" value={form.prenom} onChange={e => setForm(p => ({ ...p, prenom: e.target.value }))} className={CHAMP} placeholder={t('Votre prénom')} />
                                </div>
                                <div className="flex flex-col gap-2 sm:col-span-2">
                                    <label htmlFor="c-email" className={LIBELLE}>{t('E-mail')}</label>
                                    <input id="c-email" type="email" required autoComplete="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} className={CHAMP} placeholder={t('email@exemple.com')} />
                                </div>
                                <div className="flex flex-col gap-2 sm:col-span-2">
                                    <label htmlFor="c-sujet" className={LIBELLE}>{t('Sujet')} <span className="font-normal text-rg-ardoise">{t('(facultatif)')}</span></label>
                                    <select id="c-sujet" value={form.sujet} onChange={e => setForm(p => ({ ...p, sujet: e.target.value }))} className={CHAMP}>
                                        <option value="">{t('Choisissez un sujet')}</option>
                                        {RDV_SERVICES.map(s => (
                                            <option key={s.slug} value={s.label}>{sujet(s.label)}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex flex-col gap-2 sm:col-span-2">
                                    <label htmlFor="c-message" className={LIBELLE}>{t('Message')}</label>
                                    <textarea id="c-message" required rows={6} value={form.message} onChange={e => setForm(p => ({ ...p, message: e.target.value }))} className={`${CHAMP} h-auto min-h-[180px] resize-y py-3 leading-normal`} placeholder={t('Votre message...')} />
                                </div>
                            </div>

                            <div className="mt-8 flex flex-col items-start gap-5">
                                <ConsentCheckbox id="contact-consent" purpose={t('afin de répondre à votre demande de contact')} className="!text-base !text-rg-ardoise" />
                                {status === 'error' && (
                                    <p className="text-base font-semibold text-rg-rouge" role="alert">{t('Une erreur est survenue. Réessayez.')}</p>
                                )}
                                <button
                                    type="submit"
                                    disabled={status === 'loading'}
                                    className={`inline-flex h-[52px] w-full items-center justify-center gap-3 rounded-full bg-rg-vert px-6 text-[17px] font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret disabled:cursor-wait sm:w-auto ${FOCUS}`}
                                >
                                    {status === 'loading'
                                        ? <><Rotation /> {t('Envoi en cours...')}</>
                                        : <>{t('Envoyer le message')} <Fleche /></>}
                                </button>
                            </div>
                        </form>
                    )}
                </div>

                <aside aria-labelledby="t-appel">
                    <div className="rounded-3xl border border-slate-200 p-6 sm:p-8 lg:sticky lg:top-28">
                        <h2 id="t-appel" className="font-display text-[26px] font-semibold leading-tight">{t('Préférez-vous en parler ?')}</h2>
                        <p className="mt-2 text-base text-rg-ardoise">
                            {t('Premier appel de 15 minutes offert.')}{creneaux.length > 0 && ` ${t('Prochains créneaux libres :')}`}
                        </p>
                        {creneaux.length > 0 && (
                            <>
                                <ul className="mt-4 grid grid-cols-2 gap-2">
                                    {creneaux.map(c => (
                                        <li key={`${c.date}-${c.heure}`}>
                                            <Link
                                                href={`/rendez-vous?jour=${c.date}&heure=${c.heure}`}
                                                className={`flex min-h-16 flex-col justify-center rounded-xl border border-slate-300 px-4 py-2 transition-colors hover:border-rg-vert ${FOCUS}`}
                                            >
                                                <span className="text-base text-rg-ardoise">{jourCourt(c.date)}</span>
                                                <span className="text-lg font-semibold tabular-nums">{c.heure}</span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                                <p className="mt-3 text-base text-rg-ardoise">{t('Heures de Cotonou (UTC+1)')}</p>
                            </>
                        )}
                        <Link href="/rendez-vous" className={`${LIEN} mt-2`}>
                            {creneaux.length > 0 ? t('Voir tous les créneaux') : t('Réserver un appel')} <Fleche />
                        </Link>
                    </div>
                </aside>
            </section>
        </div>
    );
}
