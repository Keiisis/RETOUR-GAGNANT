'use client'

// ══════════════════════════════════════════════════════════════
//  Service « Séjours & navettes » (Kevin, 02/12/2026) : le client réserve
//  un appartement et/ou une navette pour une occasion, rien d'autre.
//
//  v2 : calendrier de disponibilité, lien partageable (tout l'état dans
//  l'adresse), sélection gardée dans le navigateur, tri et filtres,
//  meilleur choix pour le groupe, fiche en panneau latéral, suggestion de
//  navette, devise d'affichage, étapes 1-2-3, places rechargées toutes les
//  60 s, confirmation (.ics, WhatsApp), « Retrouver ma réservation ».
//
//  Le prix affiché est calculé avec le MÊME code que le serveur
//  (lib/sejours : calculerDevis) ; le serveur le recalcule quand même à
//  l'envoi et ignore tout montant venu du navigateur.
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useTranslation } from '@/lib/translation'
import { LIBELLES_SENS, donneAccesNavette, nuitsEntre, type LigneOption } from '@/lib/sejours'
import { Bulle, Bus, Coche, Copier, Croix, Fleche, Horloge, Lit, Partager, Personnes, Repere, Rotation, Telephone } from '@/components/ui/pictos'
import {
    aUnChoix, accord, appartementsNecessaires, besoinNavette, cartesLogement, datesDe, decalerJour, demandeDe, departsOuverts, detailTarif, devisDe,
    ecrireSelection, erreursContact, etatJourNavette, indicatifParLangue, jourDeparts, joursHoraires, journeePossible, libelleJours, lienWhatsApp, lireSelection, majuscule,
    normaliser, nuitsCalendrier, nuitsMinimum, numeroComplet, optionNavetteJour, optionsSejour, periodeOffre, plageLibre, recommandation,
    resumeDeparts, selectionDepart, stockCalendrier, trier,
    type CarteLogement, type ChampContact, type Contact, type NavetteOffre, type Occasion, type Offre, type Retrait, type Selection, type Tri,
} from './outils-sejours'
import ChoixDeparts, { FichesBus, busAMontrer } from './ChoixDeparts'
import { BOUTON, BOUTON_2, ChoixDevise, Compteur, EASE, Etapes, FOCUS, MontantAnime, useDates, useMontants, type Etape } from './elements'
import Calendrier from './Calendrier'
import FicheLogement, { useCaracteristiques, useEstMobile } from './FicheLogement'
import Coordonnees from './Coordonnees'
import Confirmation, { type Recu } from './Confirmation'
import Retrouver from './Retrouver'
import { usePaiementSejour, type Commande, type Methode } from './paiement-sejour'

const CLE_PANIER = 'rgb-sejours-panier'
interface Panier { occasion: string; query: string; le: string }

const lirePanier = (): Panier | null => {
    try { return JSON.parse(localStorage.getItem(CLE_PANIER) || 'null') } catch { return null }
}

const CHAMPS: ChampContact[] = ['prenom', 'nom', 'email', 'telephone', 'pays', 'message']

export default function ReservationSejours() {
    const { t, lang } = useTranslation()
    const params = useSearchParams()
    const d = useDates()
    const reduit = useReducedMotion()
    const mobile = useEstMobile()
    const caracteristiques = useCaracteristiques()

    // L'adresse est lue une seule fois : ensuite, c'est la page qui l'écrit.
    const [depart] = useState(() => ({ occasion: params.get('occasion') ?? '', sel: lireSelection(new URLSearchParams(params.toString())) }))
    const urlAppliquee = useRef(false)

    const [occasions, setOccasions] = useState<Occasion[] | null>(null)
    const [essai, setEssai] = useState(0)
    const [slug, setSlug] = useState('')
    const paiement = usePaiementSejour(slug)
    const [offre, setOffre] = useState<Offre | null>(null)
    const [etat, setEtat] = useState<'chargement' | 'pret' | 'erreur'>('chargement')
    const [s, setS] = useState<Selection | null>(null)
    const sRef = useRef<Selection | null>(null)
    const [avis, setAvis] = useState('')
    const [reprise, setReprise] = useState<Panier | null>(null)

    const [etape, setEtape] = useState<Etape>('choix')
    const [contact, setContact] = useState<Contact>(() => ({ prenom: '', nom: '', email: '', indicatif: indicatifParLangue(lang), telephone: '', pays: '', message: '' }))
    const [quittes, setQuittes] = useState<ChampContact[]>([])
    const [resume, setResume] = useState(false)
    const [tentative, setTentative] = useState(0)
    const [consent, setConsent] = useState(false)
    const [methode, setMethode] = useState<Methode | ''>('')
    const [envoi, setEnvoi] = useState(false)
    const [erreur, setErreur] = useState('')
    const [commande, setCommande] = useState<(Commande & { expire_le?: string | null }) | null>(null)
    const [recu, setRecu] = useState<Recu | null>(null)

    const [fiche, setFiche] = useState('')
    const [tri, setTri] = useState<Tri>('prix')
    const [filtreSite, setFiltreSite] = useState('')
    const [filtreCapacite, setFiltreCapacite] = useState(0)
    // Équipements : plusieurs choix, tous doivent être présents (critique du 03/12).
    const [filtreEquipements, setFiltreEquipements] = useState<string[]>([])
    const [partage, setPartage] = useState(false)
    const [lienCopie, setLienCopie] = useState(false)
    // Calendrier ouvert à la demande (« Modifier », « Mes dates ») ; replié en barre résumé une fois les dates choisies.
    const [calOuvert, setCalOuvert] = useState(false)

    const refResume = useRef<HTMLDivElement>(null)
    const refTitreEtape = useRef<HTMLHeadingElement>(null)
    const refModule = useRef<HTMLDivElement>(null)
    const refCalendrier = useRef<HTMLDivElement>(null)
    const refModifierDates = useRef<HTMLButtonElement>(null)
    const refBarre = useRef<HTMLDivElement>(null)
    const refFiltres = useRef<HTMLDialogElement>(null)
    const [moduleVu, setModuleVu] = useState(true)

    useEffect(() => { sRef.current = s })

    // ── Places en direct : messages quand un choix est retiré ──
    const message = useCallback((r: Retrait[]) => r.map(x =>
        x.quoi === 'logement' ? t('« {nom} » n’est plus disponible pour votre groupe sur ces dates : retiré de votre sélection.', { nom: x.libelle })
            : x.quoi === 'option' ? t('« {nom} » est complet : retiré de votre sélection.', { nom: x.libelle })
                : x.quoi === 'jour' ? t('La navette du {date} n’a plus assez de places : jour retiré.', { date: d.long(x.libelle) })
                    : x.quoi === 'horaire' ? t('Le départ de {heure} du {date} n’a plus assez de places : horaire retiré.', { heure: x.libelle, date: d.long(x.jour ?? '') })
                        : t('Le forfait choisi n’est plus proposé.'),
    ).join(' '), [t, d])
    const messageRef = useRef(message)
    useEffect(() => { messageRef.current = message })

    // ── Occasions ouvertes ──
    useEffect(() => {
        let vivant = true
        fetch('/api/sejours').then(r => { if (!r.ok) throw new Error(); return r.json() }).then((j: { occasions?: Occasion[] }) => {
            if (!vivant) return
            const liste = j.occasions ?? []
            setOccasions(liste)
            setSlug(liste.find(o => o.slug === depart.occasion)?.slug ?? liste[0]?.slug ?? '')
            if (!liste.length) setEtat('pret')
        }).catch(() => { if (vivant) setEtat('erreur') })
        return () => { vivant = false }
    }, [depart, essai])

    // ── Offre d'une occasion (premier chargement, ou silencieux : places en direct) ──
    const chargerOffre = useCallback(async (sl: string, silencieux: boolean) => {
        if (!silencieux) setEtat('chargement')
        try {
            const r = await fetch(`/api/sejours/${sl}`, { cache: 'no-store' })
            if (!r.ok) throw new Error()
            const o = await r.json() as Offre
            let base: Selection
            if (silencieux && sRef.current) base = sRef.current
            else {
                base = selectionDepart(o)
                const occasionDeLAdresse = !depart.occasion || depart.occasion === sl
                if (!urlAppliquee.current && occasionDeLAdresse) base = { ...base, ...depart.sel }
                urlAppliquee.current = true
                const panier = lirePanier()
                setReprise(!aUnChoix(base) && panier?.occasion === sl && aUnChoix({ options: [], jours: [], logement: '', ...lireSelection(new URLSearchParams(panier.query)) }) ? panier : null)
            }
            const { selection, retraits } = normaliser(base, o)
            setOffre(o)
            setS(selection)
            if (retraits.length) {
                setAvis(messageRef.current(retraits))
                if (silencieux) setEtape('choix')
            }
            setEtat('pret')
        } catch {
            if (!silencieux) setEtat('erreur')
        }
    }, [depart])

    useEffect(() => {
        if (!slug) return
        let vivant = true
        Promise.resolve().then(() => { if (vivant) chargerOffre(slug, false) })
        return () => { vivant = false }
    }, [slug, chargerOffre])

    // Toutes les 60 s quand l'onglet est visible.
    useEffect(() => {
        if (!slug || etat !== 'pret' || recu) return
        const id = setInterval(() => { if (document.visibilityState === 'visible') chargerOffre(slug, true) }, 60_000)
        return () => clearInterval(id)
    }, [slug, etat, recu, chargerOffre])

    // ── L'état de la recherche vit dans l'adresse ; la sélection est gardée dans le navigateur ──
    useEffect(() => {
        if (!s || !slug || recu) return
        const q = ecrireSelection(slug, s)
        window.history.replaceState(null, '', `${window.location.pathname}?${q}`)
        if (aUnChoix(s)) {
            try { localStorage.setItem(CLE_PANIER, JSON.stringify({ occasion: slug, query: q, le: new Date().toISOString() } satisfies Panier)) } catch { /* navigation privée */ }
        }
    }, [s, slug, recu])

    // Focus : titre de l'étape quand elle change ; résumé des erreurs après un envoi refusé.
    const etapePrecedente = useRef<Etape>('choix')
    useEffect(() => {
        if (etapePrecedente.current !== etape) {
            const h = refTitreEtape.current
            setTimeout(() => h?.focus({ preventScroll: true }), 320)
            refModule.current?.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'start' })
        }
        etapePrecedente.current = etape
    }, [etape, reduit])
    useEffect(() => { if (tentative) refResume.current?.focus() }, [tentative])

    // Barre basse (téléphone) : elle ne couvre pas la recherche tant qu'il n'y a rien à valider.
    useEffect(() => {
        const el = refModule.current
        if (!el) return
        const o = new IntersectionObserver(([e]) => setModuleVu(e.isIntersecting))
        o.observe(el)
        return () => o.disconnect()
    }, [etat, recu])

    // ── Calculs en direct ──
    const ev = offre?.evenement
    const mt = useMontants(ev?.devise ?? 'XOF')
    const devis = useMemo(() => (s && offre ? devisDe(s, offre) : null), [s, offre])
    const cartes = useMemo(() => (s && offre ? cartesLogement(offre, s) : []), [s, offre])
    const reco = useMemo(() => recommandation(cartes), [cartes])
    const aLaJournee = s?.formule === 'journee'
    // Logement choisi : le calendrier ne montre que lui (son prix, ses unités restantes).
    const logementCal = s?.logement ?? ''
    const nuitsCal = useMemo(() => (offre ? nuitsCalendrier(offre, aLaJournee, logementCal) : {}), [offre, aLaJournee, logementCal])
    const stockCal = offre ? stockCalendrier(offre, aLaJournee, logementCal) : 0
    const unLogementCal = !!offre?.logements.some(l => l.id === logementCal && (!aLaJournee || (l.journee_possible && Number(l.prix_journee) > 0)))
    const dates = s && offre ? datesDe(s, offre) : { a: '', b: '' }
    // À la journée, les journées choisies tiennent la place des nuits (mêmes cases, mêmes places).
    const nuits = aLaJournee ? (s?.journees ?? []) : nuitsEntre(dates.a, dates.b)
    const datesChoisies = nuits.length > 0
    const calendrierVisible = calOuvert || !datesChoisies
    const sites = useMemo(() => [...new Set((offre?.logements ?? []).map(l => l.site))], [offre])
    const capacites = useMemo(() => [...new Set((offre?.logements ?? []).map(l => l.capacite_personnes))].sort((a, b) => a - b), [offre])
    const equipements = useMemo(() => [...new Set((offre?.logements ?? []).flatMap(l => l.equipements ?? []))].sort((a, b) => a.localeCompare(b, 'fr')), [offre])
    const affichees = trier(cartes.filter(c => (!filtreSite || c.site === filtreSite) && c.capacite_personnes >= filtreCapacite
        && filtreEquipements.every(e => (c.equipements ?? []).includes(e))), tri)
    // À la journée : les logements qui ne s'y louent pas sont regroupés, repliés, sous la liste.
    const sansJournee = aLaJournee ? affichees.filter(c => c.sansJournee) : []
    const listees = aLaJournee ? affichees.filter(c => !c.sansJournee) : affichees
    const navChoisie = offre?.navettes.find(n => n.id === s?.circuit)
    const joursAHoraire = s && offre ? joursHoraires(s, offre) : []
    const navJour = offre ? optionNavetteJour(offre) : undefined
    const extras = offre ? optionsSejour(offre) : []
    const ouvert = !!ev && (ev.preresa_active || ev.paiement_actif)
    const payant = !!ev?.paiement_actif
    const total = devis?.ok ? devis.valeur.montant_total : 0
    // Horaire manquant : dit ici avec la date dans la langue du visiteur (le message du moteur porte une date ISO).
    const sansHoraire = joursAHoraire.find(j => !s?.creneaux.some(c => c.jour === j))
    const indice = s?.mode === 'logement' && !aLaJournee && !s.forfait && s.du && !s.au ? t('Choisissez votre date de départ.')
        : !devis || devis.ok ? ''
            : sansHoraire && /^Choisissez un horaire de navette pour le /.test(devis.erreur) ? t('Choisissez un horaire de navette pour le {date}.', { date: d.long(sansHoraire) })
                : t(devis.erreur)
    const choisie = cartes.find(c => c.id === s?.logement)
    const toutComplet = !!offre && offre.logements.length > 0 && Object.values(nuitsCal).every(n => n.restant === 0)
    const aucunDispo = nuits.length > 0 && cartes.length > 0 && cartes.every(c => !c.dispo)
    const passNavette = extras.find(o => donneAccesNavette(o) && o.type !== 'navette_jour')
    const suggererNavette = !!choisie && besoinNavette(choisie.temps_trajet) && !!passNavette && !s?.options.includes(passNavette.id)
    const erreursVisibles = useMemo(() => {
        const e = erreursContact(contact)
        return Object.fromEntries(Object.entries(e).filter(([k]) => resume || quittes.includes(k as ChampContact))) as Partial<Record<ChampContact, string>>
    }, [contact, quittes, resume])

    // ── Barre basse (téléphone) : collée en bas ; tant qu'elle est visible, la bulle de l'assistant et le
    // bouton son remontent au-dessus d'elle (globals.css, [data-barre-reservation]), et les champs gardent
    // une marge basse pour ne jamais passer dessous. ──
    const barreVisible = etat === 'pret' && !!s && !recu && (etape !== 'choix' || !!devis?.ok || !moduleVu)
    useEffect(() => {
        const el = refBarre.current
        const html = document.documentElement
        if (!el || !barreVisible) return
        const mesurer = () => html.style.setProperty('--barre-reservation-h', `${el.offsetHeight}px`)
        mesurer()
        html.setAttribute('data-barre-reservation', '')
        const ro = new ResizeObserver(mesurer)
        ro.observe(el)
        return () => { ro.disconnect(); html.removeAttribute('data-barre-reservation') }
    }, [barreVisible])

    // ── Calendrier replié : le focus suit (barre résumé ↔ case du calendrier) ──
    const calendrierAvant = useRef(calendrierVisible)
    useEffect(() => {
        if (calendrierAvant.current === calendrierVisible) return
        calendrierAvant.current = calendrierVisible
        const focus = document.activeElement
        if (calendrierVisible) {
            if (calOuvert) refCalendrier.current?.querySelector<HTMLElement>('[data-jour][tabindex="0"]')?.focus()
        } else if (!focus || focus === document.body) refModifierDates.current?.focus()
    }, [calendrierVisible, calOuvert])

    // ── Actions ──
    const maj = (p: Partial<Selection>) => {
        if (!offre || !s) return
        const { selection, retraits } = normaliser({ ...s, ...p }, offre)
        setS(selection)
        setAvis(retraits.length ? message(retraits) : '')
        setErreur('')
    }

    const choisirOccasion = (sl: string) => {
        if (sl === slug) return
        setEtape('choix'); setErreur(''); setAvis(''); setCommande(null); setFiche('')
        setSlug(sl)
    }

    const choisirLogement = (id: string) => maj({ logement: s?.logement === id ? '' : id })
    const effacerFiltres = () => { setFiltreSite(''); setFiltreCapacite(0); setFiltreEquipements([]) }
    // Feuille des filtres : Tab tourne dans la feuille (sans ça, le navigateur sort vers sa barre d'adresse).
    const garderFocus = (e: ReactKeyboardEvent<HTMLDialogElement>) => {
        if (e.key !== 'Tab') return
        const f = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),select,input,a[href]')].filter(x => x.offsetParent !== null)
        if (!f.length) return
        const [premier, dernier] = [f[0], f[f.length - 1]]
        if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus() }
        else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus() }
    }

    const basculerOption = (id: string, coche: boolean) => {
        if (!s || !offre) return
        const opt = extras.find(o => o.id === id)
        const options = coche ? [...new Set([...s.options, id])] : s.options.filter(x => x !== id)
        const circuit = coche && opt && donneAccesNavette(opt) && !s.circuit ? offre.navettes[0]?.id ?? '' : s.circuit
        maj({ options, circuit })
    }

    const reprendre = () => {
        if (!reprise || !offre) return
        const { selection, retraits } = normaliser({ ...selectionDepart(offre), ...lireSelection(new URLSearchParams(reprise.query)) }, offre)
        setS(selection)
        setAvis(retraits.length ? message(retraits) : t('Votre sélection est reprise.'))
        setReprise(null)
    }

    const continuer = () => { if (devis?.ok) setEtape('coordonnees') }

    const terminer = (code: string, paye: boolean) => {
        if (!s || !offre || !devis?.ok) return
        const v = devis.valeur
        const lg = offre.logements.find(l => l.id === v.logement_id)
        const nav = (id: string | null) => offre.navettes.find(n => n.id === id)?.circuit
        const jours = v.options.flatMap(o => o.jours).sort()
        const trajets = v.options.flatMap(o => trajetsDe(o)).sort((a, b) => a.jour.localeCompare(b.jour) || a.heure.localeCompare(b.heure))
        setRecu({
            code, paye,
            debut: v.date_arrivee ?? jours[0] ?? '',
            fin: v.journees?.length ? v.journees[v.journees.length - 1] : v.date_depart ?? jours[jours.length - 1] ?? '',
            jours: v.journees?.length ? v.journees : jours,
            nuits: v.nuits,
            logement: lg ? [`${lg.type}, ${lg.site}${v.unites > 1 ? ` (× ${v.unites})` : ''}`,
                v.journees?.length ? t('à la journée : {jours}', { jours: [v.journees.map(d.court).join(', '), lg.heures_journee].filter(Boolean).join(', ') }) : ''].filter(Boolean).join(', ') : '',
            // « Navette » ou « Trajet » plutôt que « Inclus » : c'est ce que le client achète.
            lignes: [
                ...v.options.map(o => ({
                    titre: o.navette_id ? 'Navette' : 'Option',
                    texte: [o.libelle, nav(o.navette_id), o.type === 'navette_jour' ? accord(t, o.jours.length, '1 jour', '{n} jours') : ''].filter(Boolean).join(', '),
                })),
                ...lignesHoraires(trajets).map(texte => ({ titre: 'Trajet', texte })),
            ],
            total: mt.reel(v.montant_total),
            voyageurs: v.personnes,
            trajets: trajets.map(x => ({ jour: x.jour, heure: x.heure, titre: `${ev?.titre ?? ''} · ${t('Navette')} ${t(LIBELLES_SENS[x.sens]).toLowerCase()} ${x.heure}` })),
            journees: lg && v.journees?.length ? v.journees.map(j => ({ jour: j, heures: lg.heures_journee ?? '', titre: `${ev?.titre ?? ''} · ${lg.type}` })) : [],
        })
        try { localStorage.removeItem(CLE_PANIER) } catch { /* rien */ }
        setEnvoi(false)
        window.scrollTo({ top: 0, behavior: reduit ? 'auto' : 'smooth' })
    }

    const client = () => ({ nom: `${contact.prenom} ${contact.nom}`.trim(), email: contact.email.trim(), telephone: numeroComplet(contact.indicatif, contact.telephone) })

    const reserver = async () => {
        if (!devis?.ok || envoi || !offre || !s) return
        if (payant && !methode) { setErreur(t('Choisissez un moyen de paiement.')); return }
        setErreur(''); setEnvoi(true)
        try {
            // Réservation déjà créée (paiement échoué ou annulé) : relance par code, pas de doublon.
            if (payant && commande) {
                const r = await fetch(`/api/sejours/${slug}/reservation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: commande.code, payment_method: methode }) })
                const j = await r.json()
                if (!r.ok) {
                    setErreur(j.error || t('Paiement impossible pour le moment.'))
                    if (r.status === 410) setCommande(null)
                    setEnvoi(false); return
                }
                const c = { order_id: String(j.order_id), amount: Number(j.amount), currency: j.currency, code: commande.code, expire_le: j.expire_le }
                setCommande(c); setEnvoi(false)
                await paiement.payer(c, methode as Methode, client(), () => terminer(c.code, true))
                return
            }
            const corps = {
                ...demandeDe(s, offre), prenom: contact.prenom.trim(), nom: contact.nom.trim(), email: contact.email.trim(),
                telephone: numeroComplet(contact.indicatif, contact.telephone), pays: contact.pays.trim(), message: contact.message.trim(),
                payment_method: payant ? methode : undefined,
            }
            const r = await fetch(`/api/sejours/${slug}/${payant ? 'reservation' : 'pre-reservation'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
            const j = await r.json()
            if (!r.ok) {
                setErreur(r.status === 429 ? t('Trop d’essais en peu de temps. Réessayez dans quelques minutes.') : j.error || t('Envoi impossible. Réessayez.'))
                setEnvoi(false)
                if (r.status === 409) { await chargerOffre(slug, true); setEtape('choix') }
                return
            }
            if (payant && j.order_id) {
                const c = { order_id: String(j.order_id), amount: Number(j.amount), currency: j.currency, code: String(j.code), expire_le: j.expire_le }
                setCommande(c); setEnvoi(false)
                await paiement.payer(c, methode as Methode, client(), () => terminer(c.code, true))
            } else terminer(String(j.code), false)
        } catch {
            setErreur(t('Connexion impossible. Vérifiez votre réseau puis réessayez.')); setEnvoi(false)
        }
    }

    const soumettre = (e: FormEvent) => {
        e.preventDefault()
        const erreurs = erreursContact(contact)
        if (Object.keys(erreurs).length) {
            setResume(true); setQuittes(CHAMPS); setTentative(n => n + 1)
            return
        }
        if (!consent) return
        if (payant) setEtape('paiement')
        else reserver()
    }

    const nouvelle = () => {
        if (!offre) return
        setRecu(null); setCommande(null); setEtape('choix'); setConsent(false); setResume(false); setQuittes([]); paiement.reinitialiser()
        setS(normaliser(selectionDepart(offre), offre).selection)
        chargerOffre(slug, true)
    }

    const partager = async () => {
        const url = window.location.href
        if (mobile && typeof navigator.share === 'function') {
            try { await navigator.share({ title: ev?.titre, text: t('Ma sélection pour {titre}', { titre: ev?.titre ?? '' }), url }); return } catch { /* annulé : menu */ }
        }
        setPartage(p => !p)
    }
    const copierLien = async () => {
        try { await navigator.clipboard.writeText(window.location.href); setLienCopie(true); setTimeout(() => setLienCopie(false), 2500) } catch { /* rien */ }
    }

    // ══ Rendus ════════════════════════════════════════════════

    const enTete = (
        <section className="border-b border-rg-encre/10 bg-white">
            <div className="mx-auto grid max-w-6xl gap-8 px-5 pb-8 pt-10 md:px-8 md:pt-14 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end">
                <div>
                    <h1 className="max-w-3xl text-balance text-[38px] font-semibold leading-[1.05] tracking-[-0.03em] text-rg-encre md:text-[54px]">
                        {t('Votre appartement et votre navette, réservés en ligne')}
                    </h1>
                    <p className="mt-4 max-w-2xl text-pretty text-[17px] leading-relaxed text-rg-ardoise md:text-[18px]">
                        {t('Appartements meublés et navettes vers les grands rendez-vous du Bénin. Le prix et les places se mettent à jour à chaque choix.')}
                    </p>
                </div>
                <div className="grid gap-3">
                    {occasions && occasions.length > 0 && (
                        <div role="radiogroup" aria-label={t('Occasion')} className="grid gap-2">
                            {occasions.map(o => {
                                const active = o.slug === slug
                                return (
                                    <button key={o.slug} type="button" role="radio" aria-checked={active} onClick={() => choisirOccasion(o.slug)}
                                        className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-[border-color,background-color] duration-150 ${active ? 'border-rg-encre bg-rg-encre/[0.03]' : 'border-rg-encre/15 hover:border-rg-encre/50'} ${FOCUS}`}>
                                        <span className="min-w-0">
                                            <span className="block text-[16px] font-semibold text-rg-encre">{o.titre}</span>
                                            <span className="block text-[14px] text-rg-ardoise">{o.lieu}, {t('du {du} au {au}', { du: d.jourMois(o.date_debut), au: d.jourMois(o.date_fin) })}</span>
                                        </span>
                                        {occasions.length > 1 && <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${active ? 'border-rg-vert bg-rg-vert text-white' : 'border-rg-encre/30'}`}>{active && <Coche taille={12} />}</span>}
                                    </button>
                                )
                            })}
                        </div>
                    )}
                    <a href="#retrouver" className={`inline-flex min-h-11 items-center gap-2 justify-self-start rounded-lg text-[15px] font-semibold text-rg-vert-fonce underline-offset-4 hover:underline ${FOCUS}`}>
                        {t('Retrouver ma réservation')}
                    </a>
                </div>
            </div>
        </section>
    )

    if (occasions && !occasions.length && etat !== 'erreur') {
        return (
            <div id="reservation">
                {enTete}
                <section className="mx-auto max-w-3xl px-5 py-20 text-center">
                    <h2 className="text-balance text-[30px] font-semibold tracking-tight text-rg-encre">{t('Aucune période ouverte pour le moment')}</h2>
                    <p className="mx-auto mt-3 max-w-xl text-pretty text-[17px] text-rg-ardoise">{t('Les prochaines dates seront annoncées ici. Une question ? Notre équipe vous répond.')}</p>
                    <a href="/rendez-vous" className={`${BOUTON} mt-8`}>{t('Parler à un conseiller')}</a>
                </section>
                <Retrouver />
            </div>
        )
    }

    if (etat === 'erreur') {
        return (
            <div id="reservation">
                {enTete}
                <section className="mx-auto max-w-3xl px-5 py-20 text-center" role="alert">
                    <h2 className="text-[26px] font-semibold text-rg-encre">{t('Impossible de charger les places')}</h2>
                    <p className="mx-auto mt-3 max-w-xl text-[17px] text-rg-ardoise">{t('La connexion a échoué. Vos choix ne sont pas perdus.')}</p>
                    <button type="button" onClick={() => (slug ? chargerOffre(slug, false) : (setEtat('chargement'), setEssai(n => n + 1)))} className={`${BOUTON} mt-8`}>{t('Réessayer')}</button>
                </section>
            </div>
        )
    }

    if (recu && ev) {
        return (
            <div id="reservation">
                <Confirmation recu={recu} ev={ev} urlPage={`${window.location.origin}${window.location.pathname}?occasion=${slug}`} onNouvelle={nouvelle} />
                <Retrouver />
            </div>
        )
    }

    const pret = etat === 'pret' && !!offre && !!ev && !!s
    const parPersonne = s && total > 0 && s.voyageurs > 1 ? total / s.voyageurs : 0

    return (
        <div id="reservation" className="pb-[var(--barre-reservation-h,0px)] lg:pb-0">
            {enTete}

            {/* ── Barre de recherche : que réservez-vous, pour combien ── */}
            <div ref={refModule} data-module-reservation className="scroll-mt-24 border-b border-rg-encre/10 bg-white">
                <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-5 md:px-8 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex rounded-xl border border-rg-encre/15 p-1 sm:self-start" role="tablist" aria-label={t('Que réservez-vous ?')}>
                        {([['logement', t('Appartement'), Lit], ['navette', t('Navette seule'), Bus]] as const).map(([m, lib, P]) => (
                            <button key={m} type="button" role="tab" aria-selected={s?.mode === m} disabled={!pret || (m === 'logement' ? !offre?.logements.length : !navJour)}
                                onClick={() => { maj({ mode: m }); setEtape('choix') }}
                                className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none ${s?.mode === m ? 'bg-rg-encre text-white' : 'text-rg-ardoise hover:text-rg-encre'} ${FOCUS}`}>
                                <P taille={16} />{lib}
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                        <div className="flex items-center gap-3">
                            <Personnes className="text-rg-ardoise" />
                            <span className="text-[15px] text-rg-ardoise">{t('Voyageurs')}</span>
                            <Compteur valeur={s?.voyageurs ?? 2} onChange={v => maj({ voyageurs: v })} libelle={t('Voyageurs')} />
                        </div>
                        {pret && s && offre && s.mode === 'logement' && offre.logements.length > 0 && (
                            <p className="text-[15px] text-rg-encre">
                                {appartementsNecessaires(offre, s.voyageurs) <= 1 ? t('1 appartement suffit') : t('{n} appartements nécessaires', { n: appartementsNecessaires(offre, s.voyageurs) })}
                            </p>
                        )}
                    </div>
                </div>
                <div className="mx-auto max-w-6xl px-5 pb-4 md:px-8">
                    <Etapes etape={etape} payant={payant} onAller={e => setEtape(e)} />
                </div>
            </div>

            <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-8 md:px-8 lg:grid-cols-[minmax(0,1fr)_360px]">
                <div className="min-w-0">
                    {!pret && <Squelette libelle={t('Chargement des places')} />}

                    {pret && s && (
                        <>
                            {!ouvert && (
                                <p className="mb-6 rounded-2xl bg-rg-encre/[0.04] px-5 py-4 text-[16px] text-rg-encre">{t('Les réservations ouvrent bientôt. Vous pouvez déjà préparer votre sélection et la partager.')}</p>
                            )}
                            {/* Paiement repris au chargement : dit avant l'étape de paiement, qui n'a alors plus de bouton. */}
                            {etape !== 'paiement' && (paiement.etat === 'suivi' || paiement.etat === 'paye') && (
                                <p role="status" className="mb-6 rounded-2xl bg-rg-vert/10 px-5 py-4 text-[16px] text-rg-vert-fonce">
                                    {paiement.etat === 'paye' ? t('Paiement confirmé. Votre justificatif arrive par e-mail.') : paiement.message}
                                </p>
                            )}
                            {reprise && etape === 'choix' && (
                                <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rg-encre/15 px-5 py-4">
                                    <p className="text-[16px] text-rg-encre">{t('Vous aviez commencé une sélection le {date}.', { date: d.long(reprise.le.slice(0, 10)) })}</p>
                                    <div className="flex gap-2">
                                        <button type="button" onClick={reprendre} className={BOUTON_2}>{t('Reprendre ma sélection')}</button>
                                        <button type="button" onClick={() => { setReprise(null); try { localStorage.removeItem(CLE_PANIER) } catch { /* rien */ } }} className={`min-h-11 rounded-full px-4 text-[15px] font-medium text-rg-ardoise hover:text-rg-encre ${FOCUS}`}>{t('Ignorer')}</button>
                                    </div>
                                </div>
                            )}
                            {erreur && <p role="alert" className="mb-6 rounded-xl bg-rg-rouge/10 px-4 py-3 text-[15px] text-red-700 lg:hidden">{erreur}</p>}
                            <p role="status" aria-live="polite" className={avis ? 'mb-6 rounded-2xl border border-rg-rouge/30 bg-rg-rouge/[0.05] px-5 py-4 text-[16px] text-rg-encre' : 'sr-only'}>{avis}</p>

                            <AnimatePresence mode="wait" initial={false}>
                                <motion.div key={etape} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE } }} exit={{ opacity: 0, y: -6, transition: { duration: 0.14 } }}>
                                    {etape === 'choix' && s.mode === 'logement' && vueLogement()}
                                    {etape === 'choix' && s.mode === 'navette' && vueNavette()}
                                    {etape === 'coordonnees' && vueCoordonnees()}
                                    {etape === 'paiement' && vuePaiement()}
                                </motion.div>
                            </AnimatePresence>
                        </>
                    )}
                </div>

                {/* ── Récapitulatif (collant sur ordinateur) ── */}
                <aside className="hidden lg:block" aria-label={t('Récapitulatif')}>
                    <div className="sticky top-28 rounded-2xl border border-rg-encre/10 bg-white p-6 shadow-[0_12px_32px] shadow-rg-encre/[0.07]">
                        {recap()}
                    </div>
                </aside>
            </div>

            <Retrouver />

            {/* ── Barre basse sur téléphone : collée en bas, sur toute la largeur ; la bulle de l'assistant et
                le bouton son remontent au-dessus d'elle tant qu'elle est visible (globals.css). ── */}
            {pret && s && (
                <div ref={refBarre} inert={!barreVisible} className={`fixed inset-x-0 bottom-0 z-30 border-t border-rg-encre/10 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px] shadow-rg-encre/10 transition-[transform,opacity] duration-300 motion-reduce:transition-none ${barreVisible ? '' : 'pointer-events-none translate-y-4 opacity-0'} lg:hidden`}>
                    <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
                        <div role="status" aria-live="polite" aria-atomic="true" className="min-w-0">
                            <span className="sr-only">{devis?.ok ? `${t('Total')} : ${mt.m(total)}` : indice}</span>
                            {devis?.ok
                                ? <MontantAnime valeur={total} format={mt.m} className="block text-[18px] font-semibold text-rg-encre" />
                                : <span aria-hidden className="block text-[15px] font-semibold text-rg-encre">{s.mode === 'navette'
                                    ? (s.jours.length && navChoisie?.departs?.length ? t('Choisissez vos horaires') : t('Choisissez vos jours'))
                                    : t('Choisissez un appartement')}</span>}
                            <span aria-hidden className="block truncate text-[13px] text-rg-ardoise">{parPersonne ? t('soit {m} par personne', { m: mt.m(parPersonne) }) : accord(t, s.voyageurs, '1 voyageur', '{n} voyageurs')}</span>
                        </div>
                        <div className="shrink-0">{bouton()}</div>
                    </div>
                </div>
            )}

            <AnimatePresence>
                {pret && s && fiche && (() => {
                    const c = cartes.find(x => x.id === fiche)
                    if (!c) return null
                    return (
                        <FicheLogement key={c.id} carte={c} nuits={nuits} voyageurs={s.voyageurs} choisi={s.logement === c.id} peutChoisir={c.dispo}
                            recommande={reco?.id === c.id} m={mt.m} journee={aLaJournee}
                            onChoisir={() => { if (s.logement !== c.id) maj({ logement: c.id }); setFiche('') }}
                            onFermer={() => setFiche('')} />
                    )
                })()}
            </AnimatePresence>
        </div>
    )

    // ── Étape 1, appartement ──
    function vueLogement() {
        if (!offre || !ev || !s) return null
        const forfaitBouton = (actif: boolean) => `flex min-h-11 items-center gap-2 rounded-xl border px-4 text-[15px] transition-colors duration-150 ${actif ? 'border-rg-encre bg-rg-encre text-white' : 'border-rg-encre/15 text-rg-encre hover:border-rg-encre/50'} ${FOCUS}`
        const periodeLoc = periodeOffre(offre)
        const nuitsMin = nuitsMinimum(offre, s.logement)
        // Raccourcis « 1 semaine » / « 2 semaines » depuis l'arrivée choisie, seulement s'ils sont possibles.
        const raccourcis = !aLaJournee && ev.nuits_a_la_carte && !s.forfait && s.du && !s.au
            ? [7, 14].map(n => ({ n, au: decalerJour(s.du, n) })).filter(x => x.au <= periodeLoc.fin && x.n >= nuitsMin && plageLibre(nuitsCal, s.du, x.au))
            : []
        const filtrer = offre.logements.length >= 3
        const nbAffiches = listees.length + sansJournee.length
        const nbFiltres = (filtreSite ? 1 : 0) + (filtreCapacite ? 1 : 0) + filtreEquipements.length
        // Tri, site, capacité : en ligne sur ordinateur, l'un sous l'autre dans la feuille du téléphone.
        const selecteurs = (
            <div className={mobile ? 'grid gap-4' : 'flex flex-wrap items-end gap-3'}>
                <Choix id="tri" libelle={t('Trier par')} valeur={tri} onChange={v => setTri(v as Tri)}
                    options={[['prix', t('Prix total')], ['trajet', t('Temps de trajet')], ['places', t('Places restantes')]]} />
                {sites.length > 1 && <Choix id="filtre-site" libelle={t('Site')} valeur={filtreSite} onChange={setFiltreSite}
                    options={[['', t('Tous les sites')], ...sites.map(x => [x, x] as [string, string])]} />}
                {capacites.length > 1 && <Choix id="filtre-capacite" libelle={t('Capacité')} valeur={String(filtreCapacite)} onChange={v => setFiltreCapacite(Number(v))}
                    options={[['0', t('Toutes')], ...capacites.map(c => [String(c), accord(t, c, '1 personne ou plus', '{n} personnes ou plus')] as [string, string])]} />}
            </div>
        )
        const puces = (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby="titre-filtre-equipements">
                <span id="titre-filtre-equipements" className={mobile ? 'basis-full text-[13px] font-medium text-rg-ardoise' : 'mr-1 text-[14px] font-medium text-rg-ardoise'}>{t('Équipements')}</span>
                {equipements.map(e => {
                    const coche = filtreEquipements.includes(e)
                    return (
                        <button key={e} type="button" aria-pressed={coche} data-equipement={e}
                            onClick={() => setFiltreEquipements(f => (coche ? f.filter(x => x !== e) : [...f, e]))}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 ${coche ? 'border-rg-encre bg-rg-encre text-white' : 'border-rg-encre/20 bg-white text-rg-encre hover:border-rg-encre/60'} ${FOCUS}`}>
                            {coche && <Coche taille={14} />}{e}
                        </button>
                    )
                })}
                <p className="ml-1 text-[14px] tabular-nums text-rg-ardoise" role="status" aria-live="polite" data-resultats>
                    {accord(t, nbAffiches, '1 appartement', '{n} appartements')}
                </p>
            </div>
        )
        // Barre résumé du calendrier replié : « Sam. 2 janv. → sam. 9 janv. · 7 nuits · 2 voyageurs ».
        const resumeDates = aLaJournee
            ? [majuscule(libelleJours(s.journees, d, t, true)), ...(s.journees.length > 2 ? [] : [accord(t, s.journees.length, '1 journée', '{n} journées')])]
            : [`${majuscule(d.court(dates.a))} → ${d.court(dates.b)}`, accord(t, nuits.length, '1 nuit', '{n} nuits')]
        return (
            <>
                <section aria-labelledby="titre-dates">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <h2 id="titre-dates" ref={refTitreEtape} tabIndex={-1} className="text-[24px] font-semibold tracking-[-0.01em] text-rg-encre focus:outline-none">{aLaJournee ? t('Vos journées') : t('Vos dates')}</h2>
                        <p className="flex items-center gap-2 text-[15px] text-rg-ardoise"><Repere taille={16} />{ev.lieu}</p>
                    </div>
                    {/* En-tête du bloc : nuit ou journée, forfaits, sur une ligne quand la place le permet. */}
                    {(journeePossible(offre) || (!aLaJournee && (offre.forfaits.length > 0 || ev.nuits_a_la_carte))) && (
                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
                            {journeePossible(offre) && (
                                <div role="radiogroup" aria-label={t('Durée de location')} className="inline-flex rounded-xl border border-rg-encre/15 p-1">
                                    {([['nuit', t('À la nuit')], ['journee', t('À la journée')]] as const).map(([f, lib]) => {
                                        const actif = (s.formule ?? 'nuit') === f
                                        return (
                                            <button key={f} type="button" role="radio" aria-checked={actif} onClick={() => { setCalOuvert(false); maj({ formule: f }) }}
                                                className={`flex min-h-11 items-center gap-2 rounded-lg px-4 text-[15px] font-semibold transition-colors duration-150 ${actif ? 'bg-rg-encre text-white' : 'text-rg-ardoise hover:text-rg-encre'} ${FOCUS}`}>
                                                {actif && <Coche taille={14} />}{lib}
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                            {!aLaJournee && (offre.forfaits.length > 0 || ev.nuits_a_la_carte) && (
                                <div className="flex flex-wrap gap-2" role="group" aria-label={t('Forfaits')}>
                                    {offre.forfaits.map(f => (
                                        <button key={f.id} type="button" aria-pressed={s.forfait === f.id} onClick={() => { setCalOuvert(false); maj({ forfait: f.id }) }} className={forfaitBouton(s.forfait === f.id)}>
                                            <span className="font-semibold">{f.libelle}</span>
                                            <span className={s.forfait === f.id ? 'text-white/80' : 'text-rg-ardoise'}>{accord(t, f.nuits, '1 nuit', '{n} nuits')}</span>
                                        </button>
                                    ))}
                                    {ev.nuits_a_la_carte && (
                                        <button type="button" aria-pressed={!s.forfait} onClick={() => { setCalOuvert(true); maj({ forfait: '', du: dates.a, au: dates.b }) }} className={forfaitBouton(!s.forfait)}>
                                            <span className="font-semibold">{t('Mes dates')}</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                    {aLaJournee && calendrierVisible && (
                        <p className="mt-3 max-w-prose text-pretty text-[15px] text-rg-ardoise">{t('Sans nuit sur place : choisissez une ou plusieurs dates. Les heures de chaque appartement sont indiquées sur sa carte.')}</p>
                    )}
                    {calendrierVisible ? (
                        <div ref={refCalendrier} className="mt-6">
                            <Calendrier
                                key={aLaJournee ? 'jours' : 'plage'}
                                debut={periodeLoc.debut} fin={periodeLoc.fin} nuits={nuitsCal} du={dates.a} au={dates.b}
                                modifiable={aLaJournee || ev.nuits_a_la_carte}
                                onChoisir={(du, au) => { if (au) setCalOuvert(false); maj({ forfait: '', du, au }) }}
                                prixCourt={mt.court} prixLong={mt.m} deviseCourte={mt.devise === 'XOF' ? 'FCFA' : mt.devise}
                                mode={aLaJournee ? 'jours' : 'plage'} jours={s.journees}
                                onBasculerJour={j => { setCalOuvert(true); maj({ journees: s.journees.includes(j) ? s.journees.filter(x => x !== j) : [...s.journees, j] }) }}
                                nuitsMin={nuitsMin} unLogement={unLogementCal} stock={stockCal}
                            />
                            {raccourcis.length > 0 && (
                                <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={t('Durée depuis votre arrivée')}>
                                    <span className="text-[15px] text-rg-ardoise">{t('Depuis le {date} :', { date: d.long(s.du) })}</span>
                                    {raccourcis.map(x => (
                                        <button key={x.n} type="button" aria-pressed={s.au === x.au} onClick={() => { setCalOuvert(false); maj({ forfait: '', au: x.au }) }} className={forfaitBouton(s.au === x.au)}>
                                            {s.au === x.au && <Coche taille={14} />}{x.n === 7 ? t('1 semaine') : t('2 semaines')}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {datesChoisies && (
                                <div className="mt-4 flex flex-wrap gap-3">
                                    {aLaJournee
                                        ? <button type="button" onClick={() => setCalOuvert(false)} className={BOUTON_2}>{accord(t, s.journees.length, 'Valider 1 journée', 'Valider {n} journées')}</button>
                                        : <button type="button" onClick={() => setCalOuvert(false)} className={BOUTON_2}>{t('Garder ces dates')}</button>}
                                </div>
                            )}
                        </div>
                    ) : (
                        // « Modifier » reste à droite du résumé, même quand le résumé passe sur deux lignes (téléphone).
                        <div className="mt-5 flex items-center justify-between gap-x-4 rounded-2xl border border-rg-encre/15 bg-white py-3 pl-5 pr-3">
                            <p id="resume-dates" className="min-w-0 flex-1 text-[16px] text-rg-encre">
                                <span className="font-semibold">{resumeDates[0]}</span>
                                {resumeDates.slice(1).map(x => <span key={x} className="text-rg-ardoise"> · {x}</span>)}
                                <span className="text-rg-ardoise"> · {accord(t, s.voyageurs, '1 voyageur', '{n} voyageurs')}</span>
                            </p>
                            <button ref={refModifierDates} type="button" onClick={() => setCalOuvert(true)} aria-expanded={false} aria-describedby="resume-dates"
                                aria-label={aLaJournee ? t('Modifier les journées') : t('Modifier les dates')}
                                className={`min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold text-rg-vert-fonce underline-offset-4 hover:underline ${FOCUS}`}>
                                {t('Modifier')}
                            </button>
                        </div>
                    )}
                </section>

                <section aria-labelledby="titre-appartements" className="mt-8">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <h2 id="titre-appartements" className="text-[24px] font-semibold tracking-[-0.01em] text-rg-encre">{t('Appartements')}</h2>
                            {/* Dates choisies : déjà dites dans la barre résumé juste au-dessus. */}
                            {calendrierVisible && (
                                <p className="mt-1 text-[15px] text-rg-ardoise">
                                    {nuits.length
                                        ? `${aLaJournee ? accord(t, nuits.length, '1 journée', '{n} journées') : accord(t, nuits.length, '1 nuit', '{n} nuits')}, ${accord(t, s.voyageurs, '1 voyageur', '{n} voyageurs')}`
                                        : aLaJournee ? t('Choisissez vos journées dans le calendrier') : t('Choisissez votre départ dans le calendrier')}
                                </p>
                            )}
                        </div>
                        {filtrer && !mobile && selecteurs}
                        {/* Téléphone et tablette : les filtres attendent derrière un bouton, la grille vient tout de suite. */}
                        {filtrer && mobile && (
                            <button type="button" aria-haspopup="dialog" onClick={() => refFiltres.current?.showModal()} className={BOUTON_2} data-ouvrir-filtres>
                                {t('Filtres')}{nbFiltres > 0 && <span className="tabular-nums"> ({nbFiltres})</span>}
                            </button>
                        )}
                    </div>
                    {filtrer && !mobile && equipements.length > 0 && <div className="mt-4">{puces}</div>}
                    {filtrer && mobile && (
                        <dialog ref={refFiltres} aria-labelledby="titre-filtres" data-filtres
                            onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}
                            onKeyDown={garderFocus}
                            className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white p-0 text-rg-encre shadow-[0_-12px_40px] shadow-rg-encre/20 backdrop:bg-rg-encre/45 open:animate-in open:slide-in-from-bottom open:duration-300 motion-reduce:open:animate-none">
                            <div className="flex items-center justify-between gap-3 border-b border-rg-encre/10 px-5 py-3">
                                <h2 id="titre-filtres" className="text-[20px] font-semibold text-rg-encre">{t('Filtres')}</h2>
                                <button type="button" onClick={() => refFiltres.current?.close()} aria-label={t('Fermer')}
                                    className={`flex h-11 w-11 items-center justify-center rounded-full text-rg-encre hover:bg-rg-encre/[0.06] ${FOCUS}`}><Croix taille={18} /></button>
                            </div>
                            <div className="grid gap-6 px-5 py-5">
                                {selecteurs}
                                {equipements.length > 0 && puces}
                            </div>
                            <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-rg-encre/10 bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                                {nbFiltres > 0
                                    ? <button type="button" onClick={effacerFiltres} className={`min-h-11 rounded-full px-2 text-[15px] font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>{t('Tout effacer')}</button>
                                    : <span />}
                                <button type="button" disabled={!nbAffiches} onClick={() => refFiltres.current?.close()} className={BOUTON}>
                                    {nbAffiches ? accord(t, nbAffiches, 'Voir 1 appartement', 'Voir {n} appartements') : t('Aucun appartement')}
                                </button>
                            </div>
                        </dialog>
                    )}

                    {offre.logements.length === 0 && <p className="mt-6 text-[16px] text-rg-ardoise">{t('Les appartements de cette occasion seront bientôt en ligne.')}</p>}

                    {(toutComplet || aucunDispo) && (
                        <div className="mt-6 rounded-2xl border border-rg-encre/15 p-5">
                            <p className="text-[17px] font-semibold text-rg-encre">{toutComplet ? t('Tous les appartements sont complets.') : t('Aucun appartement libre pour votre groupe sur ces dates.')}</p>
                            <p className="mt-1 text-[15px] text-rg-ardoise">{toutComplet ? t('La navette reste ouverte, avec ou sans logement.') : t('Changez de dates ou de nombre de voyageurs, ou réservez seulement la navette.')}</p>
                            <div className="mt-4 flex flex-wrap gap-3">
                                {navJour && <button type="button" onClick={() => maj({ mode: 'navette' })} className={BOUTON_2}><Bus taille={16} />{t('Réserver une navette seule')}</button>}
                                {ev.telephone_permanence && <a href={lienWhatsApp(ev.telephone_permanence, t('Bonjour, je cherche un logement pour {titre}.', { titre: ev.titre }))} target="_blank" rel="noopener noreferrer" className={BOUTON_2}><Bulle taille={16} />{t('Écrire à l’équipe')}</a>}
                            </div>
                        </div>
                    )}

                    {affichees.length === 0 && cartes.length > 0 && (
                        <p className="mt-6 text-[16px] text-rg-ardoise">{t('Aucun appartement ne correspond à ces filtres.')} <button type="button" onClick={effacerFiltres} className={`font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>{t('Tout afficher')}</button></p>
                    )}

                    <ul className="mt-6 grid gap-5 sm:grid-cols-2" data-grille-appartements>
                        {listees.map(carteLogement)}
                    </ul>

                    {sansJournee.length > 0 && (
                        <details className="mt-6 rounded-2xl border border-rg-encre/10">
                            <summary className={`flex min-h-12 cursor-pointer items-center px-5 text-[15px] font-semibold text-rg-encre ${FOCUS}`}>
                                {t('Non disponibles à la journée ({n})', { n: sansJournee.length })}
                            </summary>
                            <ul className="grid gap-5 px-5 pb-5 sm:grid-cols-2">
                                {sansJournee.map(carteLogement)}
                            </ul>
                        </details>
                    )}

                    {suggererNavette && passNavette && choisie && (
                        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-rg-vert/[0.07] p-5">
                            <div className="flex min-w-0 gap-3">
                                <Bus className="mt-0.5 shrink-0 text-rg-vert-fonce" />
                                <div className="min-w-0">
                                    <p className="text-[16px] font-semibold text-rg-encre">
                                        {passNavette.par_personne ? t('Ajoutez le pass navette : {prix} par personne', { prix: mt.m(passNavette.prix) }) : t('Ajoutez le pass navette : {prix} par réservation', { prix: mt.m(passNavette.prix) })}
                                    </p>
                                    <p className="mt-0.5 text-[15px] text-rg-ardoise">{t('Votre appartement n’est pas sur place ({trajet}).', { trajet: choisie.temps_trajet })} {passNavette.description}</p>
                                </div>
                            </div>
                            <button type="button" onClick={() => basculerOption(passNavette.id, true)} className={BOUTON_2}>{t('Ajouter')}</button>
                        </div>
                    )}
                </section>

                {extras.length > 0 && (
                    <section aria-labelledby="titre-extras" className="mt-12">
                        <h2 id="titre-extras" className="text-[24px] font-semibold tracking-[-0.01em] text-rg-encre">{t('Complétez votre séjour')}</h2>
                        <ul className="mt-5 divide-y divide-rg-encre/10 rounded-2xl border border-rg-encre/10 bg-white">
                            {extras.map(o => {
                                const plein = o.restant !== null && o.restant < (o.par_personne ? s.voyageurs : 1)
                                return (
                                    <li key={o.id}>
                                        <label className={`flex items-start gap-4 p-5 ${plein ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                                            <input type="checkbox" name="options" value={o.id} disabled={plein} checked={s.options.includes(o.id)} onChange={e => basculerOption(o.id, e.target.checked)} className="mt-1 h-5 w-5 accent-rg-vert" />
                                            <span className="min-w-0 flex-1">
                                                <span className={`block text-[16px] font-semibold ${plein ? 'text-rg-encre/65' : 'text-rg-encre'}`}>{o.libelle}</span>
                                                {o.description && <span className="mt-0.5 block text-pretty text-[15px] text-rg-ardoise">{o.description}</span>}
                                                {plein && <span className="mt-1 block text-[14px] font-semibold text-red-700">{t('Complet')}</span>}
                                            </span>
                                            <span className="shrink-0 text-right text-[15px] tabular-nums text-rg-encre">{mt.m(o.prix)}<span className="block text-[13px] text-rg-encre/65">{o.par_personne ? t('par personne') : t('par réservation')}</span></span>
                                        </label>
                                    </li>
                                )
                            })}
                        </ul>
                        {extras.some(o => s.options.includes(o.id) && donneAccesNavette(o)) && offre.navettes.length > 1 && (
                            <fieldset className="mt-6">
                                <legend className="text-[16px] font-semibold text-rg-encre">{t('Circuit de navette')}</legend>
                                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                    {offre.navettes.map(n => (
                                        <label key={n.id} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 transition-colors ${s.circuit === n.id ? 'border-rg-encre' : 'border-rg-encre/15 hover:border-rg-encre/50'}`}>
                                            <input type="radio" name="circuit-extra" checked={s.circuit === n.id} onChange={() => maj({ circuit: n.id })} className="h-5 w-5 accent-rg-vert" />
                                            <span className="text-[15px] font-semibold text-rg-encre">{n.circuit}</span>
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                        )}
                        {navChoisie && joursAHoraire.length > 0 && (
                            <ChoixDeparts navette={navChoisie} jours={joursAHoraire} creneaux={s.creneaux} voyageurs={s.voyageurs} onChange={c => maj({ creneaux: c })} />
                        )}
                        {extras.some(o => s.options.includes(o.id) && donneAccesNavette(o)) && <FichesBus bus={busAMontrer(navChoisie, s.creneaux)} />}
                    </section>
                )}
            </>
        )
    }

    // ── Étape 1, navette seule ──
    function vueNavette() {
        if (!offre || !ev || !s) return null
        const nav = offre.navettes.find(n => n.id === s.circuit)
        return (
            <>
                <h2 ref={refTitreEtape} tabIndex={-1} className="text-[24px] font-semibold tracking-[-0.01em] text-rg-encre focus:outline-none">{t('Navette')}</h2>
                {navJour && (
                    <p className="mt-2 text-[16px] text-rg-ardoise">
                        {mt.m(navJour.prix)} {navJour.tarif_navette === 'trajet'
                            ? (navJour.par_personne ? t('par personne et par trajet') : t('par trajet'))
                            : (navJour.par_personne ? t('par personne et par jour') : t('par jour'))}
                    </p>
                )}
                <fieldset className="mt-6">
                    <legend className="sr-only">{t('Circuit de navette')}</legend>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {offre.navettes.map(n => {
                            const actif = s.circuit === n.id
                            return (
                                <label key={n.id} className={`flex cursor-pointer flex-col rounded-2xl border bg-white p-5 transition-colors ${actif ? 'border-rg-encre shadow-[0_0_0_1px] shadow-rg-encre' : 'border-rg-encre/15 hover:border-rg-encre/50'}`}>
                                    <span className="flex items-start justify-between gap-3">
                                        <span className="text-[17px] font-semibold text-rg-encre">{n.circuit}</span>
                                        <input type="radio" name="circuit" checked={actif} onChange={() => maj({ circuit: n.id, jours: [] })} className="mt-1 h-5 w-5 accent-rg-vert" />
                                    </span>
                                    {n.points_prise_en_charge?.length > 0 && <span className="mt-2 flex gap-1.5 text-[14px] text-rg-ardoise"><Repere taille={16} className="mt-0.5 shrink-0" />{n.points_prise_en_charge.join(', ')}</span>}
                                    {horairesCircuit(n) && <span className="mt-1 flex gap-1.5 text-[14px] tabular-nums text-rg-ardoise"><Horloge taille={16} className="mt-0.5 shrink-0" />{horairesCircuit(n)}</span>}
                                </label>
                            )
                        })}
                    </div>
                </fieldset>
                {nav && nav.departs?.length && !departsOuverts(nav) ? (
                    <p className="mt-8 rounded-2xl border border-rg-encre/15 px-5 py-4 text-[16px] text-rg-encre">
                        {t('Aucun départ ouvert à la réservation pour le moment sur ce circuit.')}
                        {ev.telephone_permanence && <> <a href={lienWhatsApp(ev.telephone_permanence, t('Bonjour, je cherche une navette pour {titre}.', { titre: ev.titre }))} target="_blank" rel="noopener noreferrer" className={`font-semibold text-rg-vert-fonce underline underline-offset-4 ${FOCUS}`}>{t('Écrire à l’équipe')}</a></>}
                    </p>
                ) : nav && (
                    <fieldset className="mt-8">
                        <legend className="text-[16px] font-semibold text-rg-encre">{t('Vos jours')}</legend>
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {Object.entries(nav.places_restantes_par_jour ?? {}).map(([j, reste]) => {
                                const actif = s.jours.includes(j)
                                const capacite = nav.capacite_par_jour?.[j]
                                // Circuit à départs : le jour se lit sur ses départs (jamais le chiffre du circuit).
                                const parDeparts = nav.departs?.length ? jourDeparts(nav, j, s.voyageurs) : null
                                const e = parDeparts ? (parDeparts.etat === 'complet' ? 'complet' : 'libre') : etatJourNavette(reste, capacite)
                                const pasAssez = parDeparts ? parDeparts.etat === 'pas_assez' : reste < s.voyageurs
                                const departsDuJour = parDeparts?.horaires ?? 0
                                // À 0 horaire, le statut suffit : « Complet » (on lisait « 0 horaires possibles, Complet »).
                                const places = parDeparts
                                    ? (departsDuJour ? accord(t, departsDuJour, '1 horaire possible', '{n} horaires possibles') : '')
                                    : capacite ? t('{n} places sur {total}', { n: reste, total: capacite }) : accord(t, reste, '1 place', '{n} places')
                                // Circuit à départs : « 4 horaires », « 1 horaire » ; à 0, le statut dit « Complet » (ou « Pas assez pour 5 »).
                                const compte = parDeparts
                                    ? departsDuJour ? accord(t, departsDuJour, '1 horaire', '{n} horaires') : ''
                                    : capacite ? `${reste}/${capacite}` : String(reste)
                                const statut = e === 'complet' ? t('Complet') : pasAssez ? t('Pas assez pour {n}', { n: s.voyageurs }) : e === 'presque' ? t('Presque complet') : ''
                                return (
                                    <button key={j} type="button" data-jour-navette={j} disabled={(e === 'complet' || pasAssez) && !actif} aria-pressed={actif}
                                        aria-label={[d.long(j), places, statut].filter(Boolean).join(', ')}
                                        onClick={() => maj({ jours: actif ? s.jours.filter(x => x !== j) : [...s.jours, j].sort() })}
                                        className={`flex min-h-[84px] flex-col items-start justify-between rounded-xl border px-3 py-2.5 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed motion-reduce:active:scale-100 ${actif ? 'border-rg-encre bg-rg-encre text-white' : e === 'complet' || pasAssez ? 'border-rg-encre/10 bg-rg-encre/[0.03] text-rg-encre/55' : 'border-rg-encre/15 bg-white text-rg-encre hover:border-rg-encre/50'} ${FOCUS}`}>
                                        <span className="text-[15px] font-semibold">{majuscule(d.court(j))}</span>
                                        <span className="mt-1 flex w-full items-end justify-between gap-2">
                                            <span className={`text-[13px] font-semibold ${actif ? 'text-white' : e === 'complet' || pasAssez ? 'text-red-700' : e === 'presque' ? 'text-rg-encre' : 'text-transparent'}`}>{statut || ' '}</span>
                                            <span className={`text-[13px] tabular-nums ${actif ? 'text-white/85' : 'text-rg-encre/65'}`}>{compte}</span>
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                        <p className="mt-3 text-[14px] text-rg-encre/65">
                            {nav.departs?.length
                                ? t('En bas à droite : horaires où votre groupe a encore la place ce jour-là.')
                                : t('En bas à droite : places libres sur les places du jour (tous les bus du circuit).')}
                        </p>
                    </fieldset>
                )}
                {nav && nav.departs?.length && s.jours.length > 0 ? (
                    <ChoixDeparts navette={nav} jours={s.jours} creneaux={s.creneaux} voyageurs={s.voyageurs} onChange={c => maj({ creneaux: c })} />
                ) : null}
                {nav && <FichesBus bus={busAMontrer(nav, s.creneaux)} />}
            </>
        )
    }

    // ── Étape 2, coordonnées ──
    function vueCoordonnees() {
        if (!ev) return null
        return (
            <div>
                <button type="button" onClick={() => setEtape('choix')} className={`mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg text-[15px] font-semibold text-rg-ardoise hover:text-rg-encre ${FOCUS}`}>
                    <Fleche taille={16} className="rotate-180" />{t('Modifier mon choix')}
                </button>
                <h2 ref={refTitreEtape} tabIndex={-1} className="text-[24px] font-semibold tracking-[-0.01em] text-rg-encre focus:outline-none">{t('Vos coordonnées')}</h2>
                <details className="mt-4 rounded-2xl border border-rg-encre/10 lg:hidden">
                    <summary className={`flex min-h-12 cursor-pointer items-center justify-between px-5 text-[15px] font-semibold text-rg-encre ${FOCUS}`}>{t('Détail du prix')}</summary>
                    <div className="px-5 pb-5">{recap(true)}</div>
                </details>
                <div className="mt-6">
                    <Coordonnees ref={refResume} contact={contact} onChange={setContact} erreurs={erreursVisibles}
                        onQuitter={k => setQuittes(q => (q.includes(k) ? q : [...q, k]))} resume={resume}
                        consent={consent} onConsent={setConsent} conditions={ev.conditions_annulation} onSubmit={soumettre} />
                </div>
            </div>
        )
    }

    // ── Étape 3, paiement ──
    function vuePaiement() {
        if (!ev || !devis?.ok) return null
        return (
            <div>
                <button type="button" onClick={() => setEtape('coordonnees')} className={`mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg text-[15px] font-semibold text-rg-ardoise hover:text-rg-encre ${FOCUS}`}>
                    <Fleche taille={16} className="rotate-180" />{t('Modifier mes coordonnées')}
                </button>
                <h2 ref={refTitreEtape} tabIndex={-1} className="text-[24px] font-semibold tracking-[-0.01em] text-rg-encre focus:outline-none">{t('Paiement')}</h2>
                <p className="mt-2 text-[16px] text-rg-ardoise">{t('Vous payez {montant}.', { montant: mt.reel(total) })} {mt.indicatif ? t('Les montants en {devise} sont indicatifs.', { devise: mt.devise }) : ''}</p>
                {paiement.etat === 'suivi' ? null : paiement.methodes.length === 0 ? (
                    <p className="mt-6 rounded-2xl bg-rg-encre/[0.04] px-5 py-4 text-[16px] text-rg-encre">{t('Aucun moyen de paiement en ligne n’est ouvert pour le moment. Contactez l’équipe pour réserver.')}</p>
                ) : (
                    <fieldset className="mt-6">
                        <legend className="text-[16px] font-semibold text-rg-encre">{t('Moyen de paiement')}</legend>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {paiement.methodes.map(x => (
                                <label key={x} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 transition-colors ${methode === x ? 'border-rg-encre' : 'border-rg-encre/20 hover:border-rg-encre/50'}`}>
                                    <input type="radio" name="methode" checked={methode === x} onChange={() => setMethode(x)} className="h-5 w-5 accent-rg-vert" />
                                    <span className="text-[15px] font-semibold text-rg-encre">{x === 'kkiapay' ? t('Mobile Money ou carte (Kkiapay)') : t('Mobile Money ou carte (FedaPay)')}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                )}
                {commande?.expire_le && (
                    <p className="mt-4 text-[15px] text-rg-ardoise">{t('Réservation {code} gardée jusqu’à {heure}.', { code: commande.code, heure: new Date(commande.expire_le).toLocaleTimeString(d.locale, { hour: '2-digit', minute: '2-digit' }) })}</p>
                )}
                {(paiement.etat === 'en_cours' || paiement.etat === 'verification') && (
                    <p role="status" className="mt-4 flex items-center gap-2 text-[15px] font-medium text-rg-encre"><Rotation />{paiement.etat === 'verification' ? t('Vérification du paiement…') : t('Paiement en cours dans la fenêtre sécurisée…')}</p>
                )}
                {paiement.message && (
                    <p role="alert" className={`mt-4 rounded-xl px-4 py-3 text-[15px] ${paiement.etat === 'suivi' ? 'bg-rg-vert/10 text-rg-vert-fonce' : 'bg-rg-rouge/10 text-red-700'}`}>{paiement.message}</p>
                )}
            </div>
        )
    }

    // ── Bouton d'action du moment ──
    function bouton() {
        if (!ouvert) return <span className="text-[14px] font-semibold text-rg-ardoise">{t('Réservations bientôt ouvertes')}</span>
        if (etape === 'choix') {
            return <button type="button" disabled={!devis?.ok} onClick={continuer} className={BOUTON}>{t('Continuer')}<span aria-hidden className="-mr-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/15"><Fleche taille={16} /></span></button>
        }
        if (etape === 'coordonnees') {
            return (
                <button type="submit" form="form-sejour" disabled={!devis?.ok || envoi || !consent} className={BOUTON}>
                    {envoi ? <><Rotation />{t('Envoi…')}</> : payant ? t('Continuer vers le paiement') : t('Pré-réserver')}
                </button>
            )
        }
        if (paiement.etat === 'suivi') return null
        return (
            <button type="button" onClick={reserver} disabled={!devis?.ok || envoi || paiement.occupe || !methode} className={BOUTON}>
                {envoi || paiement.occupe ? <><Rotation />{t('Paiement en cours…')}</> : t('Payer {montant}', { montant: mt.reel(total) })}
            </button>
        )
    }

    // ── Récapitulatif ──
    function recap(compact = false) {
        if (!pret || !ev || !s || !offre) return <div className="h-48 animate-pulse rounded-xl bg-rg-encre/[0.05] motion-reduce:animate-none" />
        const lg = offre.logements.find(l => l.id === s.logement)
        // En-tête : les jours réellement choisis (navette seule, journées), sinon le séjour, sinon l'occasion.
        const periode = s.mode === 'navette' && s.jours.length
            ? majuscule(libelleJours(s.jours, d, t))
            : s.mode === 'logement' && aLaJournee && s.journees.length
                ? majuscule(libelleJours(s.journees, d, t, true))
                : s.mode === 'logement' && nuits.length ? t('Du {du} au {au}', { du: d.court(dates.a), au: d.court(dates.b) }) : t('Du {du} au {au}', { du: d.court(ev.date_debut), au: d.court(ev.date_fin) })
        const appartements = (n: number) => accord(t, n, '1 appartement', '{n} appartements')
        return (
            <>
                {!compact && <p className="text-[14px] text-rg-ardoise">{ev.titre}</p>}
                {!compact && <p className="mt-1 text-[17px] font-semibold text-rg-encre">{periode}</p>}
                <dl className={`grid gap-3 text-[15px] ${compact ? '' : 'mt-5 border-t border-rg-encre/10 pt-5'}`}>
                    <div className="flex justify-between gap-4"><dt className="text-rg-ardoise">{t('Voyageurs')}</dt><dd className="tabular-nums text-rg-encre">{s.voyageurs}</dd></div>
                    {s.mode === 'logement' && (
                        <div className="flex justify-between gap-4">
                            <dt className="text-rg-ardoise">{t('Appartement')}</dt>
                            <dd className="text-right text-rg-encre">{lg ? `${lg.type}, ${lg.site}` : <span className="text-rg-encre/65">{t('À choisir')}</span>}</dd>
                        </div>
                    )}
                    {/* Détails (heures, tarif dégressif) : des <dd> de plus dans le même groupe, pleine largeur. */}
                    {devis?.ok && devis.valeur.montant_logement > 0 && (
                        <div className="flex flex-wrap justify-between gap-x-4">
                            <dt className="text-rg-ardoise">
                                {devis.valeur.journees?.length
                                    ? `${accord(t, devis.valeur.journees.length, '1 journée', '{n} journées')} × ${appartements(devis.valeur.unites)}`
                                    : `${accord(t, devis.valeur.nuits, '1 nuit', '{n} nuits')} × ${appartements(devis.valeur.unites)}`}
                            </dt>
                            <dd className="tabular-nums text-rg-encre">{mt.m(devis.valeur.montant_logement)}</dd>
                            {devis.valeur.journees?.length && lg?.heures_journee ? <dd className="mt-0.5 basis-full text-[14px] text-rg-encre/65">{lg.heures_journee}</dd> : null}
                            {devis.valeur.tarif_logement && devis.valeur.tarif_logement.economie > 0 && (
                                <dd className="mt-1 basis-full text-pretty text-[14px] text-rg-vert-fonce">
                                    {devis.valeur.tarif_logement.mois > 0
                                        ? t('Tarif mois appliqué : vous économisez {e}', { e: mt.m(devis.valeur.tarif_logement.economie * devis.valeur.unites) })
                                        : t('Tarif semaine appliqué : vous économisez {e}', { e: mt.m(devis.valeur.tarif_logement.economie * devis.valeur.unites) })}
                                    <span className="block text-rg-encre/65">{detailTarif(devis.valeur.tarif_logement, t)}</span>
                                </dd>
                            )}
                        </div>
                    )}
                    {devis?.ok && devis.valeur.options.map(o => (
                        <div key={o.option_id} className="flex flex-wrap justify-between gap-x-4">
                            <dt className="text-rg-ardoise">{o.libelle}{o.type === 'navette_jour' && o.jours.length
                                ? offre.options.find(x => x.id === o.option_id)?.tarif_navette === 'trajet'
                                    ? ` × ${accord(t, (o.creneaux ?? []).length, '1 trajet', '{n} trajets')}` : ` × ${accord(t, o.jours.length, '1 jour', '{n} jours')}`
                                : ''}</dt>
                            <dd className="tabular-nums text-rg-encre">{mt.m(o.total)}</dd>
                            {lignesHoraires(trajetsDe(o)).map(l => <dd key={l} className="mt-0.5 basis-full text-[14px] tabular-nums text-rg-encre/65">{l}</dd>)}
                        </div>
                    ))}
                </dl>
                <div className="mt-5 border-t border-rg-encre/10 pt-5" role={compact ? undefined : 'status'} aria-live={compact ? undefined : 'polite'} aria-atomic="true">
                    <div className="flex items-baseline justify-between gap-3">
                        <span className="text-[16px] font-semibold text-rg-encre">{t('Total')}</span>
                        {devis?.ok
                            ? <MontantAnime valeur={total} format={mt.m} className="text-[26px] font-semibold tracking-[-0.01em] text-rg-encre" />
                            : <span className="text-[15px] text-rg-encre/65">{t('à calculer')}</span>}
                    </div>
                    {devis?.ok && <span className="sr-only">{t('Total')} : {mt.m(total)}</span>}
                    {parPersonne > 0 && <p className="mt-1 text-right text-[14px] tabular-nums text-rg-ardoise">{t('soit {m} par personne', { m: mt.m(parPersonne) })}</p>}
                    {mt.indicatif && devis?.ok && <p className="mt-2 text-[14px] text-rg-ardoise">{t('Montant indicatif. Vous payez {montant}.', { montant: mt.reel(total) })}</p>}
                </div>
                {!compact && <div className="mt-4"><ChoixDevise montants={mt} /></div>}
                {indice && !compact && <p className="mt-3 text-[14px] text-rg-ardoise">{indice}</p>}
                {erreur && !compact && <p role="alert" className="mt-3 rounded-xl bg-rg-rouge/10 px-3 py-2 text-[14px] text-red-700">{erreur}</p>}
                {!compact && <div className="mt-6 [&>*]:w-full">{bouton()}</div>}
                {!compact && !payant && ouvert && <p className="mt-3 text-center text-[13px] text-rg-encre/65">{t('Aucun paiement à cette étape')}</p>}
                {!compact && etape === 'choix' && (
                    <div className="relative mt-5 border-t border-rg-encre/10 pt-5">
                        <button type="button" onClick={partager} aria-expanded={partage} className={`${BOUTON_2} w-full`}><Partager taille={16} />{t('Partager avec mon groupe')}</button>
                        {partage && (
                            <div className="mt-3 grid gap-2">
                                <a href={lienWhatsApp('', `${t('Ma sélection pour {titre}', { titre: ev.titre })} : ${typeof window === 'undefined' ? '' : window.location.href}`)} target="_blank" rel="noopener noreferrer" className={BOUTON_2}><Bulle taille={16} />WhatsApp</a>
                                <button type="button" onClick={copierLien} className={BOUTON_2}>{lienCopie ? <Coche taille={16} /> : <Copier taille={16} />}{lienCopie ? t('Lien copié') : t('Copier le lien')}</button>
                                <p className="sr-only" role="status" aria-live="polite">{lienCopie ? t('Lien copié') : ''}</p>
                            </div>
                        )}
                    </div>
                )}
                {!compact && ev.telephone_permanence && (
                    <p className="mt-5 flex items-center gap-2 text-[14px] text-rg-ardoise"><Telephone taille={16} />{t('Permanence')} <a className={`font-semibold text-rg-encre underline-offset-4 hover:underline ${FOCUS}`} href={`tel:${ev.telephone_permanence.replace(/\s/g, '')}`}>{ev.telephone_permanence}</a></p>
                )}
            </>
        )
    }

    /** Horaires d'un circuit : à départs, « 5 départs par jour · 06:30 – 20:00 » (calculé) ; sinon le texte saisi. */
    function horairesCircuit(n: NavetteOffre) {
        const r = resumeDeparts(n)
        if (!r) return n.horaires?.length ? n.horaires.join(', ') : ''
        const nombre = r.min === r.max
            ? accord(t, r.max, '1 départ par jour', '{n} départs par jour')
            : t('{min} à {max} départs par jour', { min: r.min, max: r.max })
        return `${nombre} · ${r.premiere === r.derniere ? r.premiere : `${r.premiere} – ${r.derniere}`}`
    }

    // ── Carte d'un appartement (liste, et groupe « Non disponibles à la journée ») ──
    function carteLogement(l: CarteLogement) {
        if (!s) return null
        const estChoisi = s.logement === l.id
        const estReco = reco?.id === l.id
        const carac = caracteristiques(l)
        // Prix fixe à la semaine : « 240 000 FCFA la semaine », sans « à partir de ».
        const semaine = Number(l.prix_semaine) > 0 ? Number(l.prix_semaine) : 0
        return (
            <li key={l.id} className="min-w-0">
                <motion.article
                    animate={estChoisi && !reduit ? { scale: [0.97, 1] } : { scale: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 15 }}
                    className={`flex h-full flex-col overflow-hidden rounded-2xl border bg-white transition-[border-color,box-shadow] duration-200 ${estChoisi ? 'border-rg-encre shadow-[0_0_0_1px] shadow-rg-encre' : 'border-rg-encre/10 hover:shadow-[0_12px_32px] hover:shadow-rg-encre/[0.08]'}`}>
                    <button type="button" disabled={!l.dispo} aria-pressed={estChoisi} onClick={() => choisirLogement(l.id)}
                        className={`group flex flex-1 flex-col text-left disabled:cursor-not-allowed ${FOCUS} focus-visible:-outline-offset-4`}>
                        <span className="relative block aspect-[4/3] overflow-hidden bg-rg-encre/[0.04]">
                            {l.photos?.[0]
                                ? <Image src={l.photos[0]} alt="" fill unoptimized sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" className={`object-cover outline outline-1 -outline-offset-1 outline-rg-encre/10 ${l.dispo ? '' : 'opacity-50 grayscale'}`} />
                                : <span className="flex h-full flex-col items-center justify-center gap-2 text-rg-ardoise"><Lit taille={24} /><span className="text-[14px]">{t('Photos à venir')}</span></span>}
                            {estChoisi && <span className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-rg-encre text-white"><Coche taille={18} /></span>}
                        </span>
                        <span className="flex flex-1 flex-col p-5">
                            {estReco && (
                                <span className="mb-3 block">
                                    <span className="flex items-center gap-2 text-[14px] font-semibold text-rg-vert-fonce"><Coche taille={14} />{t('Le meilleur choix pour votre groupe')}</span>
                                    <span className="mt-0.5 block text-[14px] text-rg-ardoise">{raison(l.unites, s.voyageurs, nuits.length)}</span>
                                </span>
                            )}
                            <span className="block text-balance text-[18px] font-semibold leading-snug text-rg-encre">{l.type}</span>
                            <span className="mt-1 flex items-center gap-1.5 text-[15px] text-rg-ardoise"><Repere taille={14} className="shrink-0" />{l.site}</span>
                            {l.temps_trajet && <span className="mt-0.5 flex items-center gap-1.5 text-[15px] text-rg-ardoise"><Horloge taille={14} className="shrink-0" />{l.temps_trajet}</span>}
                            <span className="mt-2 block text-[14px] text-rg-encre/65">
                                {[accord(t, l.capacite_personnes, 'Jusqu’à 1 personne', 'Jusqu’à {n} personnes'), ...carac.map(c => c.texte)].join(', ')}
                            </span>
                            {l.unites > 1 && <span className="mt-1 block text-[14px] font-medium text-rg-encre">{t('{n} appartements pour votre groupe', { n: l.unites })}</span>}
                            {aLaJournee && l.journee_possible && l.heures_journee && <span className="mt-0.5 flex items-center gap-1.5 text-[15px] text-rg-ardoise"><Horloge taille={14} className="shrink-0" />{t('Journée : {h}', { h: l.heures_journee })}</span>}
                            <span className="mt-auto block pt-4">
                                <span className="flex items-baseline justify-between gap-3 border-t border-rg-encre/10 pt-4">
                                    {aLaJournee ? (
                                        <span className="text-[15px] text-rg-ardoise">{l.sansJournee ? t('Pas à la journée') : <><span className="font-semibold tabular-nums text-rg-encre">{mt.m(Number(l.prix_journee) || 0)}</span> / {t('journée')}</>}</span>
                                    ) : (
                                        <span className="text-[15px] text-rg-ardoise">
                                            <span className="font-semibold tabular-nums text-rg-encre">{mt.m(l.prix_nuit)}</span> / {t('nuit')}
                                            {semaine > 0 && <span className="block text-[14px] tabular-nums">{t('{p} la semaine', { p: mt.m(semaine) })}</span>}
                                        </span>
                                    )}
                                    {nuits.length > 0 && l.dispo && <span className="shrink-0 whitespace-nowrap text-[16px] font-semibold tabular-nums text-rg-encre">{mt.m(l.total)}</span>}
                                </span>
                                <span className="mt-1 flex items-baseline justify-between gap-3">
                                    <span className="text-[14px] tabular-nums text-rg-encre/65">
                                        {!nuits.length || l.sansJournee ? '' : !l.dispo
                                            ? <span className="font-semibold text-red-700">{l.tropCourt ? t('Séjour de {n} nuits minimum', { n: Number(l.nuits_min) }) : l.restant === 0 ? t('Complet sur ces dates') : t('Pas assez de place pour votre groupe')}</span>
                                            : l.tarif && l.tarif.economie > 0
                                                ? <span className="text-rg-vert-fonce">{detailTarif(l.tarif, t)} · {t('vous économisez {e}', { e: mt.m(l.tarif.economie * l.unites) })}</span>
                                                : s.voyageurs > 1 ? t('soit {m} par personne', { m: mt.m(l.total / s.voyageurs) }) : ''}
                                    </span>
                                    {nuits.length > 0 && !l.sansJournee && <span className="shrink-0 text-[13px] tabular-nums text-rg-encre/65">{accord(t, l.restant, '1 restant', '{n} restants')}</span>}
                                </span>
                            </span>
                        </span>
                    </button>
                    <button type="button" onClick={() => setFiche(l.id)} aria-label={t('Voir le détail : {type}, {site}', { type: l.type, site: l.site })}
                        className={`flex min-h-12 items-center justify-between border-t border-rg-encre/10 px-5 text-[15px] font-semibold text-rg-vert-fonce transition-colors hover:bg-rg-encre/[0.03] ${FOCUS} focus-visible:-outline-offset-4`}>
                        {t('Voir le détail')}<Fleche taille={16} />
                    </button>
                </motion.article>
            </li>
        )
    }

    /** Trajets d'une ligne d'option : heure et sens de chaque horaire choisi. */
    function trajetsDe(o: LigneOption) {
        const deps = offre?.navettes.find(n => n.id === o.navette_id)?.departs ?? []
        return (o.creneaux ?? []).flatMap(c => {
            const dep = deps.find(x => x.id === c.depart_id)
            return dep ? [{ jour: c.jour, heure: dep.heure, sens: dep.sens }] : []
        })
    }

    /** « Jeu. 8 janv. : aller 07:00, retour 17:00 », une ligne par jour. */
    function lignesHoraires(trajets: { jour: string; heure: string; sens: 'aller' | 'retour' }[]) {
        return [...new Set(trajets.map(x => x.jour))].map(jour => `${majuscule(d.court(jour))} : ${trajets.filter(x => x.jour === jour)
            .map(x => `${t(LIBELLES_SENS[x.sens]).toLowerCase()} ${x.heure}`).join(', ')}`)
    }

    function raison(unites: number, voyageurs: number, n: number) {
        const pour = unites > 1 ? t('{u} appartements pour {v} voyageurs', { u: unites, v: voyageurs }) : accord(t, voyageurs, '1 appartement pour 1 voyageur', '1 appartement pour {n} voyageurs')
        if (!n) return t('{pour}, le total le plus bas.', { pour })
        return aLaJournee
            ? accord(t, n, '{pour}, le total le plus bas sur votre journée.', '{pour}, le total le plus bas sur vos {n} journées.', { pour })
            : accord(t, n, '{pour}, le total le plus bas sur votre nuit.', '{pour}, le total le plus bas sur vos {n} nuits.', { pour })
    }
}

function Choix({ id, libelle, valeur, onChange, options }: { id: string; libelle: string; valeur: string; onChange: (v: string) => void; options: [string, string][] }) {
    return (
        <div className="grid gap-1">
            <label htmlFor={id} className="text-[13px] font-medium text-rg-ardoise">{libelle}</label>
            <select id={id} name={id} value={valeur} onChange={e => onChange(e.target.value)}
                className={`h-11 cursor-pointer rounded-xl border border-rg-encre/40 bg-white px-3 text-[15px] text-rg-encre hover:border-rg-encre/70 hover:bg-white ${FOCUS}`}>
                {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
        </div>
    )
}

function Squelette({ libelle }: { libelle: string }) {
    return (
        <div aria-busy="true" aria-live="polite">
            <span className="sr-only">{libelle}</span>
            <div className="h-7 w-40 animate-pulse rounded-lg bg-rg-encre/[0.06] motion-reduce:animate-none" />
            <div className="mt-6 grid grid-cols-7 gap-2">
                {Array.from({ length: 14 }, (_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-rg-encre/[0.05] motion-reduce:animate-none" />)}
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2">
                {[0, 1].map(i => (
                    <div key={i} className="overflow-hidden rounded-2xl border border-rg-encre/10">
                        <div className="aspect-[4/3] animate-pulse bg-rg-encre/[0.05] motion-reduce:animate-none" />
                        <div className="grid gap-2 p-5"><div className="h-5 w-2/3 rounded bg-rg-encre/[0.06]" /><div className="h-4 w-1/2 rounded bg-rg-encre/[0.05]" /></div>
                    </div>
                ))}
            </div>
        </div>
    )
}
