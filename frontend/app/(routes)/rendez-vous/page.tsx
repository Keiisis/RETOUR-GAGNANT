'use client';

// Page /rendez-vous : maquette A « L'agenda », retenue par Kevin le 01/12/2026.
// Jours puis créneaux en boutons (créneaux réels de /api/availability), aucun
// créneau choisi au chargement, téléphone obligatoire pour un appel, adresse et
// photo du bureau seulement pour le mode « Au bureau », heure du visiteur.
// Envoi inchangé : POST /api/rendez-vous avec les mêmes champs.

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { COMPANY_INFO } from '@/lib/constants/company-info';
import { useTranslation } from '@/lib/translation';
import { sousTitreService, titreService, typoFr } from '@/lib/titres-services';
import ConsentCheckbox from '@/components/shared/ConsentCheckbox';
import { RDV_SERVICES, DEFAULT_RDV_SERVICE } from '@/lib/constants/rdv-services';
import { trackEvent } from '@/lib/analytics';
import { Bulle, Calendrier, Coche, Fleche, Horloge, Repere, Rotation, Telephone, Visio } from '@/components/ui/pictos';
import {
    ajouterJours, dateCotonou, heureChezVous, joursSansCreneaux, MODE_BUREAU, MODES, periodes, PLAGES,
    sujetDepuisParam, telephoneObligatoire, type Jour,
} from '@/components/rendez-vous/agenda';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert';
const CADRE = 'mx-auto w-full max-w-[1440px] px-5 md:px-10 xl:px-16';
const CHAMP = `h-[52px] w-full rounded-xl border border-slate-300 bg-white px-4 text-[17px] text-rg-encre transition-colors placeholder:text-slate-500 hover:border-rg-ardoise focus-visible:border-rg-vert ${FOCUS}`;
const LIBELLE = 'text-base font-semibold';
const LIEN = `inline-flex min-h-11 items-center gap-2 font-semibold text-rg-vert-fonce underline decoration-1 underline-offset-[0.2em] hover:text-rg-foret ${FOCUS}`;
const ICONES = { 'Appel WhatsApp': Bulle, 'Appel Téléphonique': Telephone, 'Visio (Google Meet)': Visio, 'Présentiel (Cotonou)': Repere } as const;
const ITINERAIRE = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${COMPANY_INFO.address}, Cotonou, Bénin`)}`;
const LOCALES: Record<string, string> = { en: 'en-GB', es: 'es-ES', pt: 'pt-BR' };

/** Une semaine de créneaux libres ; erreur si l'API ne répond pas. */
async function chargerSemaine(from: string): Promise<Jour[]> {
    const r = await fetch(`/api/availability?from=${from}&days=7`);
    if (!r.ok) throw new Error('indisponible');
    const d = await r.json();
    const jours = (d.jours || []) as Jour[];
    if (!jours.length) throw new Error('vide');
    return jours;
}

function RendezVousContent() {
    const { t: traduire, lang } = useTranslation();
    const t = (x: string, vars?: Record<string, string | number>) => typoFr(traduire(x, vars));
    const reduire = useReducedMotion() ?? false;
    const searchParams = useSearchParams();
    // Sujet repris de l'URL : ?sujet= (nouveaux liens) ou ?service= (pages service)
    const preselectedService = sujetDepuisParam(searchParams.get('sujet')) ?? sujetDepuisParam(searchParams.get('service'));
    // Créneau choisi sur /contact (encart « Préférez-vous en parler ? »)
    const jourUrl = searchParams.get('jour');
    const heureUrl = searchParams.get('heure');

    const [form, setForm] = useState({
        nom: '', prenom: '', email: '', telephone: '', service: preselectedService || DEFAULT_RDV_SERVICE, message: '',
        date: '', timeSlot: '', heure: '', contactMethod: 'Appel WhatsApp',
    });
    const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');

    // -- CRÉNEAUX RÉELS (une semaine à la fois) --
    const [jours, setJours] = useState<Jour[]>([]);
    // « repli » : créneaux indisponibles, on propose les plages Matin / Après-midi
    const [etat, setEtat] = useState<'chargement' | 'pret' | 'repli'>('chargement');
    const [suiteEnCours, setSuiteEnCours] = useState(false);
    const [aMontrer, setAMontrer] = useState<string | null>(null);
    const rangee = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let annule = false;
        const from = dateCotonou(new Date());
        const repli = () => {
            setJours(joursSansCreneaux(from, 7));
            setEtat('repli');
            setForm(p => ({ ...p, date: from }));
        };
        chargerSemaine(from)
            .then(j => {
                if (annule) return;
                if (j.every(x => x.motif === 'Horaires non configurés')) return repli();
                setJours(j);
                setEtat('pret');
                const cible = j.find(x => x.date === jourUrl && x.slots.some(s => s.heure === heureUrl));
                if (cible && heureUrl) setForm(p => ({ ...p, date: cible.date, heure: heureUrl, timeSlot: heureUrl }));
                else {
                    // Premier jour ouvert affiché ; aucune heure choisie d'avance.
                    const premier = j.find(x => !x.ferme);
                    if (premier) setForm(p => ({ ...p, date: premier.date }));
                }
            })
            .catch(() => { if (!annule) repli(); });
        return () => { annule = true; };
    }, [jourUrl, heureUrl]);

    // Après « semaine suivante », amener le premier nouveau jour à l'écran
    useEffect(() => {
        if (!aMontrer) return;
        rangee.current?.querySelector<HTMLElement>(`[data-date="${aMontrer}"]`)
            ?.scrollIntoView({ behavior: reduire ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
    }, [aMontrer, reduire]);

    const semaineSuivante = async () => {
        const dernier = jours[jours.length - 1];
        if (!dernier) return;
        const from = ajouterJours(dernier.date, 1);
        if (etat === 'repli') {
            setJours(p => [...p, ...joursSansCreneaux(from, 7)]);
            setAMontrer(from);
            return;
        }
        setSuiteEnCours(true);
        try {
            const j = await chargerSemaine(from);
            setJours(p => [...p, ...j]);
            setAMontrer(from);
        } catch {
            // Le bouton reste disponible pour réessayer.
        } finally {
            setSuiteEnCours(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setStatus('loading');

        try {
            const res = await fetch('/api/rendez-vous', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form),
            });
            if (res.ok) {
                setStatus('success');
                trackEvent('rdv_submit', { service: form.service, contactMethod: form.contactMethod });
            } else {
                setStatus('error');
            }
        } catch {
            setStatus('error');
        }
    };

    // -- Affichage --
    const locale = LOCALES[lang] ?? 'fr-FR';
    const date = (iso: string, o: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...o }).format(new Date(`${iso}T00:00:00Z`));
    const sujet = (label: string) => (lang === 'fr' ? titreService(label) : t(label));
    const mode = MODES.find(m => m.id === form.contactMethod) ?? MODES[0];
    const bureau = form.contactMethod === MODE_BUREAU;
    const telObligatoire = telephoneObligatoire(form.contactMethod);
    const jourChoisi = jours.find(j => j.date === form.date);
    const { matin, apresMidi } = periodes(jourChoisi?.slots ?? []);
    const creneauChoisi = Boolean(form.date && (form.heure || form.timeSlot));
    const heureAffichee = form.heure || (form.timeSlot ? t(form.timeSlot) : '');
    // Heure chez le visiteur : calculée seulement une fois l'heure choisie (côté navigateur)
    const chez = form.heure ? heureChezVous(form.date, form.heure, Intl.DateTimeFormat().resolvedOptions().timeZone) : null;
    const chezTexte = chez
        ? t(chez.decalage === -1 ? 'soit {h} chez vous, la veille' : chez.decalage === 1 ? 'soit {h} chez vous, le lendemain' : 'soit {h} chez vous', { h: chez.heure })
        : '';
    const resume = creneauChoisi
        ? `${date(form.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${heureAffichee}, ${t(mode.libelle).charAt(0).toLowerCase()}${t(mode.libelle).slice(1)}`
        : '';
    const choisirHeure = (h: string) => setForm(p => ({ ...p, heure: h, timeSlot: h }));
    const choisirJour = (d: string) => setForm(p => ({ ...p, date: d, heure: '', timeSlot: '' }));
    // Signature de la page : la valeur du récapitulatif change en glissant.
    const apparition = {
        initial: reduire ? false : { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, transition: { duration: 0.12 } },
        transition: { duration: 0.36, ease: [0.16, 1, 0.3, 1] as const },
    };

    const direct = (
        <p className="text-base text-rg-ardoise">
            {t('Une réponse tout de suite ?')}<br />
            <a href={COMPANY_INFO.whatsappLink} target="_blank" rel="noopener noreferrer" className={`${LIEN} text-[17px]`}>
                <Bulle className="shrink-0" /> WhatsApp {COMPANY_INFO.phoneDisplay}
            </a>
        </p>
    );

    const heureBouton = (h: string) => (
        <button
            key={h}
            type="button"
            aria-pressed={form.heure === h}
            onClick={() => choisirHeure(h)}
            className={`h-[52px] rounded-xl border text-[17px] font-semibold tabular-nums transition-colors ${FOCUS} ${form.heure === h ? 'border-rg-vert bg-rg-vert text-white' : 'border-slate-300 bg-white hover:border-rg-ardoise'}`}
        >
            {h}
        </button>
    );

    const titrePartie = (n: number, id: string, texte: string) => (
        <h2 id={id} className="flex items-center gap-3 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-[1.5px] border-slate-300 font-geist text-base font-semibold tracking-normal tabular-nums" aria-hidden>{n}</span>
            {texte}
        </h2>
    );

    return (
        <div className="bg-white font-geist text-rg-encre">
            <EnTete />

            {status === 'success' ? (
                <div className={`${CADRE} pb-20 lg:pb-36`}>
                    <motion.div initial={reduire ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl border-t border-slate-200 pt-10" role="status">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rg-vert text-white" aria-hidden><Coche taille={24} /></span>
                        <h2 className="mt-6 font-display text-[32px] font-semibold leading-tight">{t('Demande envoyée !')}</h2>
                        <p className="mt-3 text-lg text-rg-ardoise">{t('Un conseiller vous contactera sous 24h.')}</p>
                        {resume && <p className="mt-2 text-lg font-semibold">{resume}</p>}
                    </motion.div>
                </div>
            ) : (
                <div className={`${CADRE} grid pb-20 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:gap-16 lg:pb-36`}>
                    <form onSubmit={handleSubmit}>
                        {/* 1. Jour et heure */}
                        <section className="border-t border-slate-200 pb-10 pt-6" aria-labelledby="p1">
                            {titrePartie(1, 'p1', t('Choisissez un jour et une heure'))}

                            {etat === 'chargement' ? (
                                <p className="mt-6 flex items-center gap-3 text-base text-rg-ardoise" role="status">
                                    <Rotation className="text-rg-vert" /> {t('Recherche des créneaux…')}
                                </p>
                            ) : (
                                <>
                                    <div
                                        ref={rangee}
                                        role="group"
                                        aria-label={t('Jour du rendez-vous')}
                                        className="-mx-5 mt-6 flex snap-x snap-mandatory scroll-px-5 gap-2 overflow-x-auto px-5 pb-3 pt-1 md:mx-0 md:grid md:grid-cols-7 md:overflow-visible md:px-0"
                                    >
                                        {jours.map(j => {
                                            const choisi = j.date === form.date;
                                            return (
                                                <button
                                                    key={j.date}
                                                    data-date={j.date}
                                                    type="button"
                                                    disabled={j.ferme}
                                                    aria-pressed={choisi}
                                                    aria-label={`${date(j.date, { weekday: 'long', day: 'numeric', month: 'long' })}${j.ferme ? `, ${t('fermé')}` : ''}`}
                                                    onClick={() => choisirJour(j.date)}
                                                    className={`flex h-[88px] w-[76px] shrink-0 snap-start flex-col items-center justify-center rounded-2xl border transition-colors md:w-auto ${FOCUS} ${choisi
                                                        ? 'border-rg-vert bg-rg-vert text-white'
                                                        : j.ferme
                                                            ? 'cursor-not-allowed border-dashed border-slate-300 bg-white text-slate-500'
                                                            : 'border-slate-300 bg-white hover:border-rg-ardoise'}`}
                                                >
                                                    <span className={`text-base leading-tight ${choisi ? 'text-white' : 'text-rg-ardoise'}`}>{date(j.date, { weekday: 'short' })}</span>
                                                    <span className="font-display text-[28px] font-semibold leading-[1.1] tabular-nums">{date(j.date, { day: 'numeric' })}</span>
                                                    <span className={`text-base leading-tight ${choisi ? 'text-white' : 'text-rg-ardoise'}`}>{j.ferme ? t('fermé') : date(j.date, { month: 'short' })}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <button type="button" onClick={semaineSuivante} disabled={suiteEnCours} className={`${LIEN} mt-1 disabled:cursor-wait`}>
                                        {suiteEnCours && <Rotation />} {t('Afficher la semaine suivante')}
                                    </button>

                                    {etat === 'repli' ? (
                                        <div className="mt-5">
                                            <p className="text-base text-rg-ardoise">{t('Choisissez un moment de la journée.')}</p>
                                            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={t('Moment de la journée')}>
                                                {PLAGES.map(plage => (
                                                    <button
                                                        key={plage}
                                                        type="button"
                                                        aria-pressed={form.timeSlot === plage}
                                                        onClick={() => setForm(p => ({ ...p, timeSlot: plage, heure: '' }))}
                                                        className={`h-[52px] rounded-xl border px-3 text-base font-semibold transition-colors ${FOCUS} ${form.timeSlot === plage ? 'border-rg-vert bg-rg-vert text-white' : 'border-slate-300 bg-white hover:border-rg-ardoise'}`}
                                                    >
                                                        {t(plage)}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    ) : jourChoisi ? (
                                        <div className="mt-5">
                                            {matin.length > 0 && (
                                                <>
                                                    <h3 className="text-base font-semibold text-rg-ardoise">{t('Matin')}</h3>
                                                    <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label={t('Heures du matin')}>{matin.map(s => heureBouton(s.heure))}</div>
                                                </>
                                            )}
                                            {apresMidi.length > 0 && (
                                                <>
                                                    <h3 className={`text-base font-semibold text-rg-ardoise ${matin.length ? 'mt-5' : ''}`}>{t('Après-midi')}</h3>
                                                    <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label={t('Heures de l’après-midi')}>{apresMidi.map(s => heureBouton(s.heure))}</div>
                                                </>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="mt-5 text-base text-rg-ardoise">{t('Aucun créneau libre ces jours-ci : affichez la semaine suivante.')}</p>
                                    )}

                                    <p className="mt-4 flex items-start gap-2 text-base text-rg-ardoise">
                                        <Horloge className="mt-0.5 shrink-0" />
                                        <span>{t('Heures de Cotonou (UTC+1)')}{chezTexte && `, ${chezTexte}`}</span>
                                    </p>
                                </>
                            )}
                        </section>

                        {/* 2. Façon d'échanger */}
                        <section className="border-t border-slate-200 py-10" aria-labelledby="p2">
                            {titrePartie(2, 'p2', t('Comment souhaitez-vous échanger ?'))}
                            <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-labelledby="p2">
                                {MODES.map(m => {
                                    const Icone = ICONES[m.id];
                                    return (
                                        <label
                                            key={m.id}
                                            className="flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border border-slate-300 bg-white px-5 font-semibold transition-colors hover:border-rg-ardoise has-[:checked]:border-rg-vert has-[:checked]:bg-rg-vert/[0.06] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rg-vert"
                                        >
                                            <input
                                                type="radio"
                                                name="mode"
                                                value={m.id}
                                                checked={form.contactMethod === m.id}
                                                onChange={() => setForm(p => ({ ...p, contactMethod: m.id }))}
                                                className="h-[22px] w-[22px] shrink-0 cursor-pointer appearance-none rounded-full border-[1.75px] border-slate-300 transition-[border-width,border-color] checked:border-[7px] checked:border-rg-vert focus-visible:outline-none"
                                            />
                                            <span>{t(m.libelle)}</span>
                                            <Icone className="ml-auto shrink-0 text-rg-ardoise" />
                                        </label>
                                    );
                                })}
                            </div>

                            <AnimatePresence initial={false}>
                                {bureau && (
                                    <motion.div
                                        key="bureau"
                                        initial={reduire ? false : { opacity: 0, y: 12 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
                                        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                                        className="mt-5 grid overflow-hidden rounded-2xl border border-slate-200 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
                                    >
                                        <div className="relative aspect-[4/3]">
                                            <Image
                                                src="/images/portfolio-rgb.webp"
                                                alt={t('Le bâtiment de Retour Gagnant Bénin, ses arches blanches et l’emblème de l’agence sur le mur')}
                                                fill
                                                sizes="(min-width: 1024px) 300px, (min-width: 640px) 40vw, 100vw"
                                                className="object-cover object-[50%_60%]"
                                            />
                                        </div>
                                        <div className="flex flex-col justify-center gap-1 p-5">
                                            <p className="flex items-start gap-3">
                                                <Repere className="mt-1 shrink-0 text-rg-vert-fonce" />
                                                <span>
                                                    <strong className="block font-semibold">{COMPANY_INFO.address}</strong>
                                                    <span className="text-base text-rg-ardoise">{t('Cotonou, Bénin')}</span>
                                                </span>
                                            </p>
                                            <a href={ITINERAIRE} target="_blank" rel="noopener noreferrer" className={`${LIEN} ml-8 self-start`}>{t('Itinéraire')}</a>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </section>

                        {/* 3. Coordonnées */}
                        <section className="border-t border-slate-200 pt-10" aria-labelledby="p3">
                            {titrePartie(3, 'p3', t('Vos coordonnées'))}
                            <div className="mt-6 grid gap-5 sm:grid-cols-2">
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="rdv-nom" className={LIBELLE}>{t('Nom')}</label>
                                    <input id="rdv-nom" type="text" required autoComplete="family-name" value={form.nom} onChange={e => setForm(p => ({ ...p, nom: e.target.value }))} className={CHAMP} placeholder={t('Votre nom')} />
                                </div>
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="rdv-prenom" className={LIBELLE}>{t('Prénom')} <span className="font-normal text-rg-ardoise">{t('(facultatif)')}</span></label>
                                    <input id="rdv-prenom" type="text" autoComplete="given-name" value={form.prenom} onChange={e => setForm(p => ({ ...p, prenom: e.target.value }))} className={CHAMP} placeholder={t('Votre prénom')} />
                                </div>
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="rdv-email" className={LIBELLE}>{t('E-mail')}</label>
                                    <input id="rdv-email" type="email" required autoComplete="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} className={CHAMP} placeholder={t('email@exemple.com')} />
                                </div>
                                <div className="flex flex-col gap-2">
                                    <label htmlFor="rdv-tel" className={LIBELLE}>
                                        {t('Téléphone ou WhatsApp')}{' '}
                                        {!telObligatoire && <span className="font-normal text-rg-ardoise">{t('(facultatif)')}</span>}
                                    </label>
                                    <input id="rdv-tel" type="tel" required={telObligatoire} autoComplete="tel" value={form.telephone} onChange={e => setForm(p => ({ ...p, telephone: e.target.value }))} className={CHAMP} placeholder="+33 6 00 00 00 00" aria-describedby={telObligatoire ? 'rdv-tel-aide' : undefined} />
                                    {telObligatoire && <p id="rdv-tel-aide" className="text-base text-rg-ardoise">{t('Le conseiller vous appelle à ce numéro.')}</p>}
                                </div>
                                <div className="flex flex-col gap-2 sm:col-span-2">
                                    <label htmlFor="rdv-sujet" className={LIBELLE}>{t('Sujet de l’appel')}</label>
                                    <select id="rdv-sujet" value={form.service} onChange={e => setForm(p => ({ ...p, service: e.target.value }))} className={CHAMP}>
                                        {RDV_SERVICES.map(s => (
                                            <option key={s.slug} value={s.label}>{sujet(s.label)}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex flex-col gap-2 sm:col-span-2">
                                    <label htmlFor="rdv-message" className={LIBELLE}>{t('Votre projet en quelques mots')} <span className="font-normal text-rg-ardoise">{t('(facultatif)')}</span></label>
                                    <textarea id="rdv-message" rows={5} value={form.message} onChange={e => setForm(p => ({ ...p, message: e.target.value }))} className={`${CHAMP} h-auto min-h-[136px] resize-y py-3 leading-normal`} placeholder={t('Détaillez votre projet...')} />
                                </div>
                            </div>

                            <div className="mt-10 flex flex-col items-start gap-5">
                                {resume && (
                                    <p className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 p-4 font-semibold lg:hidden">
                                        <Calendrier className="shrink-0 text-rg-vert-fonce" /> {resume}
                                    </p>
                                )}
                                <ConsentCheckbox id="rdv-consent" purpose={t('afin de planifier mon rendez-vous et de me recontacter')} className="!text-base !text-rg-ardoise" />
                                {status === 'error' && (
                                    <p className="text-base font-semibold text-rg-rouge" role="alert">{t('Erreur. Réessayez ou contactez-nous par WhatsApp.')}</p>
                                )}
                                <button
                                    type="submit"
                                    disabled={!creneauChoisi || status === 'loading'}
                                    className={`inline-flex h-[52px] w-full items-center justify-center gap-3 rounded-full border border-transparent bg-rg-vert px-6 text-[17px] font-semibold text-white transition-colors hover:bg-rg-vert-fonce active:bg-rg-foret disabled:cursor-not-allowed disabled:border-dashed disabled:border-slate-300 disabled:bg-white disabled:text-rg-ardoise sm:w-auto ${FOCUS}`}
                                >
                                    {!creneauChoisi
                                        ? t('Choisissez un créneau')
                                        : status === 'loading'
                                            ? <><Rotation /> {t('Envoi…')}</>
                                            : <>{t(bureau ? 'Réserver mon rendez-vous' : 'Réserver mon appel gratuit')} <Fleche /></>}
                                </button>
                                <div className="w-full border-t border-slate-200 pt-5 lg:hidden">{direct}</div>
                            </div>
                        </section>
                    </form>

                    {/* Récapitulatif, à droite sur ordinateur */}
                    <aside className="hidden lg:block" aria-labelledby="r-titre">
                        <div className="sticky top-28 mt-6 rounded-3xl border border-slate-200 p-8">
                            <h2 id="r-titre" className="font-display text-[26px] font-semibold leading-tight">{t(bureau ? 'Votre rendez-vous' : 'Votre appel')}</h2>
                            <dl className="mt-4">
                                {!bureau && (
                                    <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-t border-slate-200 py-3">
                                        <dt className="text-base text-rg-ardoise">{t('Durée')}</dt><dd className="font-semibold">{t('15 minutes')}</dd>
                                    </div>
                                )}
                                <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-t border-slate-200 py-3">
                                    <dt className="text-base text-rg-ardoise">{t('Coût')}</dt><dd className="font-semibold">{t('Offert')}</dd>
                                </div>
                                <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-t border-slate-200 py-3">
                                    <dt className="text-base text-rg-ardoise">{t('Jour')}</dt>
                                    <dd className="font-semibold">
                                        <AnimatePresence mode="wait" initial={false}>
                                            <motion.span key={form.date || 'vide'} {...apparition} className="block">
                                                {form.date ? date(form.date, { weekday: 'long', day: 'numeric', month: 'long' }) : <span className="font-normal text-rg-ardoise">{t('À choisir')}</span>}
                                            </motion.span>
                                        </AnimatePresence>
                                    </dd>
                                </div>
                                <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-t border-slate-200 py-3">
                                    <dt className="text-base text-rg-ardoise">{t('Heure')}</dt>
                                    <dd className="font-semibold">
                                        <AnimatePresence mode="wait" initial={false}>
                                            <motion.span key={heureAffichee || 'vide'} {...apparition} className="block">
                                                {heureAffichee || <span className="font-normal text-rg-ardoise">{t('À choisir')}</span>}
                                                {form.heure && <span className="block text-base font-normal text-rg-ardoise">{t('heure de Cotonou')}{chezTexte && `, ${chezTexte}`}</span>}
                                            </motion.span>
                                        </AnimatePresence>
                                    </dd>
                                </div>
                                <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-t border-slate-200 py-3">
                                    <dt className="text-base text-rg-ardoise">{t('Échange')}</dt>
                                    <dd className="font-semibold">{t(mode.libelle)}</dd>
                                </div>
                            </dl>
                            <p className="mt-4 text-base text-rg-ardoise">{t('Un conseiller confirme sous 24 h.')}</p>
                            <ul className="mt-1 text-base text-rg-ardoise">
                                {COMPANY_INFO.hours.split('\n').map(l => <li key={l}>{lang === 'fr' ? sousTitreService(l) : t(l)}</li>)}
                            </ul>
                            <div className="mt-5 border-t border-slate-200 pt-5">{direct}</div>
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
}

// Titre et chapeau : aussi rendus pendant l'attente des paramètres d'URL, donc
// présents dans le HTML servi (avant, le repli était vide : page sans H1).
function EnTete() {
    const { t: traduire } = useTranslation();
    const t = (x: string) => typoFr(traduire(x));
    return (
        <div className={`${CADRE} pb-6 pt-10 lg:pb-10 lg:pt-16`}>
            <h1 className="max-w-[18ch] font-display text-4xl font-semibold leading-[1.04] tracking-[-0.02em] [text-wrap:balance] md:text-5xl xl:text-[56px]">
                {t('Réservez votre appel gratuit de 15 minutes')}
            </h1>
            <p className="mt-4 max-w-[40rem] text-[17px] leading-relaxed text-rg-ardoise md:text-[19px]">
                {t('Choisissez un créneau et la façon d’échanger. Un conseiller confirme votre rendez-vous sous 24 h, sans engagement.')}
            </p>
        </div>
    );
}

export default function RendezVousPage() {
    return (
        <Suspense fallback={<div className="bg-white font-geist text-rg-encre"><EnTete /></div>}>
            <RendezVousContent />
        </Suspense>
    );
}
