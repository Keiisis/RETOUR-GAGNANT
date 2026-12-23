/* ═══════════════════════════════════════════════════════════
   Séjours & navettes (carte-g n° 32, gabarit G10, g-sejour.html) : réservation
   d'un appartement et/ou d'une navette pour une occasion (Vodun Days…).
   · Couverture : vraie photo (Zangbeto) sous voile uni, période en grands
     chiffres, titre et lieu ; retour et partage en ronds sur la photo.
   · Choix au pouce : « Vos dates » (feuille), voyageurs, « Votre formule »
     (radios, rien de coché d'office), puis options et navette en listes.
   · Barre d'action collée en bas : total du devis serveur + bouton.
   · Occasion sans période ouverte : « Les réservations ouvriront bientôt ».
   Logique inchangée (portage de /services/sejours, ReservationSejours.tsx) :
   prix TOUJOURS celui du serveur (POST /api/mobile/sejours, calculerDevis),
   réservation par la route du site, paiement par la feuille Kkiapay commune.

   À ne pas confondre avec SejourRequestScreen (« Séjour sur mesure »).
═══════════════════════════════════════════════════════════ */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Linking, Share, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { usePreventRemove } from '@react-navigation/native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { confirm } from '../../lib/feedback'
import { cleDuClient, ecrireMemoire, lireMemoire, oublierMemoire } from '../../lib/memoire'
import { PHRASE_INTERROMPU_SUITE, PHRASE_REFUS_OPERATEUR, conclurePaiement, issueAffichee } from '../../lib/paiement-suivi'
import { BarreCouverture, FondCouverture, TexteCouverture, useCouverture } from '../../components/g/Couverture'
import { Statut } from '../../components/g/Badge'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Champ } from '../../components/g/Champ'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { LigneCompte } from '../../components/g/FicheService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'
import KkiapayModal from '../../components/KkiapayModal'
import { couleurs, espace, polices, texte } from '../../config/theme'
import { useLang } from '../../contexts/LangContext'
import { useAuth } from '../../contexts/AuthContext'
import { usePaymentSettings } from '../../contexts/PaymentSettingsContext'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { dateLongue, localeActuelle } from '../../lib/dates'
import {
    VOYAGEURS_MAX, aUnChoix, datesDe, decalerJour, demandeDe, demanderDevis, donneAccesNavette, envoyerReservation,
    etatPlaces, jourCourt, jourDeparts, jourLong, joursHoraires, journeePossible, lirePublic, majuscule, montant,
    nuitsEntre, optionNavetteJour, optionsSejour, periodeOffre, selectionDepart,
    type Commande, type DepartOffre, type Devis, type LogementOffre, type NavetteOffre, type Occasion,
    type Offre, type Selection, type SensDepart,
} from '../../lib/sejours'

const PHOTO = require('../../../assets/images/sejour-zangbeto.jpg')
const HAUTEUR_COUVERTURE = 304
const URL_SEJOURS = 'https://www.retourgagnantbenin.bj/services/sejours'
/** « 2027-01-02 » lu à midi local : le jour affiché ne glisse jamais d'un fuseau. */
const jourDe = (iso: string) => new Date(`${iso}T12:00:00`)

type Props = NativeStackScreenProps<RootStackParamList, 'Sejours'>
type EtatDevis = { etat: 'vide' | 'calcul' } | { etat: 'ok'; valeur: Devis } | { etat: 'erreur'; erreur: string }
interface Contact { prenom: string; nom: string; email: string; telephone: string; pays: string; message: string }

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RE_TEL = /^\+?[\d\s().-]{6,30}$/
const SENS: SensDepart[] = ['aller', 'retour']
const LIBELLE_SENS: Record<SensDepart, string> = { aller: 'Aller', retour: 'Retour' }

/** Erreurs des coordonnées : règles et textes du site (erreursContact) et du serveur (validerContact). */
function erreursContact(c: Contact): string[] {
    const e: string[] = []
    if (!c.nom.trim()) e.push('Indiquez votre nom.')
    const email = c.email.trim()
    if (!email) e.push('Indiquez votre adresse e-mail : le justificatif y est envoyé.')
    else if (email.length > 254 || !RE_EMAIL.test(email)) e.push('Adresse e-mail incomplète. Exemple : nom@exemple.com')
    if (c.telephone.trim() && !RE_TEL.test(c.telephone.trim())) e.push('Numéro invalide : chiffres, espaces et + seulement.')
    return e
}

const aLaJourneeLogement = (l: LogementOffre) => !!l.journee_possible && Number(l.prix_journee) > 0

/** Brouillon repris seulement pour la même occasion, et si son appartement, son forfait et sa navette existent encore. */
function brouillonPour(cle: string, o: Offre, sl: string): Selection | null {
    const b = lireMemoire<{ slug: string; s: Selection }>(cle)
    if (!b || b.slug !== sl || !b.s) return null
    const ok = (id: string, liste: Array<{ id: string }>) => !id || liste.some(x => x.id === id)
    return ok(b.s.logement, o.logements) && ok(b.s.forfait, o.forfaits) && ok(b.s.circuit, o.navettes) ? b.s : null
}

export default function SejoursScreen({ navigation, route }: Props) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { profile } = useAuth()
    const { kkiapayEnabled, loaded: reglagesLus } = usePaymentSettings()
    const accord = (n: number, un: string, plusieurs: string, p: Record<string, string | number> = {}) =>
        t(n === 1 ? un : plusieurs, { ...p, n })

    const [occasions, setOccasions] = useState<Occasion[] | null>(null)
    const [essai, setEssai] = useState(0)
    const [slug, setSlug] = useState('')
    const [offre, setOffre] = useState<Offre | null>(null)
    const [etat, setEtat] = useState<'chargement' | 'pret' | 'erreur'>('chargement')
    const [s, setS] = useState<Selection | null>(null)
    const [devis, setDevis] = useState<EtatDevis>({ etat: 'vide' })
    const [etape, setEtape] = useState<'choix' | 'coordonnees' | 'fin'>('choix')
    const [contact, setContact] = useState<Contact>({ prenom: '', nom: '', email: '', telephone: '', pays: '', message: '' })
    const [consent, setConsent] = useState(false)
    const [envoi, setEnvoi] = useState(false)
    const [erreur, setErreur] = useState('')
    const [commande, setCommande] = useState<Commande | null>(null)
    const [payer, setPayer] = useState(false)
    const [verification, setVerification] = useState(false)
    /* `recu` : paiement fait, pas encore confirmé ; `regul` : encaissé mais place non confirmée, l'équipe contacte
       le client. Titre et phrase de lib/paiement-suivi, référence de transaction. */
    const [fin, setFin] = useState<{ code: string; issue: 'paye' | 'pre' | 'recu' | 'regul'; titre?: string; phrase?: string; tx?: string } | null>(null)
    const defilement = useRef<Animated.ScrollView>(null)
    const couv = useCouverture(HAUTEUR_COUVERTURE + insets.top)
    const numeroDevis = useRef(0)

    /* Brouillon local (MMKV, propre au compte) : le choix en cours survit au retour système. */
    const cleBrouillon = cleDuClient(profile?.id, 'sejours-brouillon')

    // Coordonnées préremplies depuis le profil (sans écraser une saisie).
    useEffect(() => {
        if (!profile) return
        setContact(c => ({
            ...c,
            prenom: c.prenom || profile.prenom || '',
            nom: c.nom || profile.nom || '',
            email: c.email || profile.email || '',
            telephone: c.telephone || profile.phone || '',
            pays: c.pays || profile.pays || '',
        }))
    }, [profile])

    // ── Occasions ouvertes ──
    const voulue = route.params?.occasion
    useEffect(() => {
        let vivant = true
        lirePublic<{ occasions?: Occasion[] }>('/api/sejours').then(j => {
            if (!vivant) return
            const liste = j.occasions ?? []
            setOccasions(liste)
            setSlug(liste.find(o => o.slug === voulue)?.slug ?? liste[0]?.slug ?? '')
            if (!liste.length) setEtat('pret')
        }).catch(() => { if (vivant) setEtat('erreur') })
        return () => { vivant = false }
    }, [voulue, essai])

    // ── Offre d'une occasion (garder : places rechargées, choix conservé) ──
    const chargerOffre = useCallback(async (sl: string, garder: boolean) => {
        if (!garder) setEtat('chargement')
        try {
            const o = await lirePublic<Offre>(`/api/sejours/${sl}`)
            setOffre(o)
            setS(prev => (garder && prev ? prev : brouillonPour(cleBrouillon, o, sl) ?? selectionDepart(o)))
            setEtat('pret')
        } catch {
            if (!garder) setEtat('erreur')
        }
    }, [cleBrouillon])
    useEffect(() => { if (slug) chargerOffre(slug, false) }, [slug, chargerOffre])

    // ── Valeurs dérivées ──
    const ev = offre?.evenement
    const ouvert = !!ev && (ev.preresa_active || ev.paiement_actif)
    const payant = !!ev?.paiement_actif
    // Kkiapay encaisse en FCFA : une occasion dans une autre devise ne se paie pas dans l'app.
    const paiementApp = kkiapayEnabled && ev?.devise === 'XOF'
    const sansPaiement = payant && reglagesLus && !paiementApp
    const navJour = offre ? optionNavetteJour(offre) : undefined
    const extras = offre ? optionsSejour(offre) : []
    const navChoisie = offre?.navettes.find(n => n.id === s?.circuit)
    const aLaJournee = s?.formule === 'journee'
    const dates = s && offre ? datesDe(s, offre) : { a: '', b: '' }
    const nuitsChoisies = aLaJournee ? (s?.journees ?? []) : nuitsEntre(dates.a, dates.b)
    const attenteDepart = !!s && s.mode === 'logement' && !aLaJournee && !s.forfait && !!s.du && !s.au
    const horaires = s && offre ? joursHoraires(s, offre) : []
    const demande = s && offre && aUnChoix(s) && !attenteDepart ? demandeDe(s, offre) : null
    const cleDemande = demande ? JSON.stringify(demande) : ''

    // ── Prix : demandé au serveur à chaque choix (petite pause pour ne pas appeler à chaque appui) ──
    useEffect(() => {
        const n = ++numeroDevis.current
        if (!slug || !cleDemande) { setDevis({ etat: 'vide' }); return }
        setDevis({ etat: 'calcul' })
        const minuterie = setTimeout(() => {
            demanderDevis(slug, JSON.parse(cleDemande) as object).then(r => {
                if (n !== numeroDevis.current) return
                setDevis(r.ok ? { etat: 'ok', valeur: r.valeur } : { etat: 'erreur', erreur: r.erreur })
            }).catch(() => {
                if (n === numeroDevis.current) setDevis({ etat: 'erreur', erreur: 'Connexion impossible. Vérifiez votre réseau puis réessayez.' })
            })
        }, 400)
        return () => clearTimeout(minuterie)
    }, [slug, cleDemande])

    const maj = (p: Partial<Selection>) => {
        if (!s || !offre) return
        let r: Selection = { ...s, ...p }
        if (p.circuit !== undefined && p.circuit !== s.circuit) r = { ...r, jours: [], creneaux: [] }
        // Horaires gardés seulement sur les jours où il faut encore en choisir.
        const jours = new Set(joursHoraires(r, offre))
        r = { ...r, creneaux: r.creneaux.filter(c => jours.has(c.jour)) }
        setS(r)
        setErreur('')
        // Choix modifié : la réservation en attente ne correspond plus, on n'en relancera pas le paiement.
        setCommande(null)
    }

    const choixEnCours = !!s && aUnChoix(s) && etape !== 'fin'
    useEffect(() => {
        if (!slug || !s) return
        if (etape === 'fin' || !aUnChoix(s)) { oublierMemoire(cleBrouillon); return }
        ecrireMemoire(cleBrouillon, { slug, s })
    }, [slug, s, etape, cleBrouillon])

    /* Retour système : l'étape coordonnées revient au choix ; quitter avec un choix en cours demande
       confirmation (le brouillon reste gardé). */
    const quitterVoulu = useRef(false)
    usePreventRemove(etape === 'coordonnees' || choixEnCours, ({ data }) => {
        if (quitterVoulu.current) { quitterVoulu.current = false; navigation.dispatch(data.action); return }
        if (etape === 'coordonnees') { setEtape('choix'); return }
        confirm({
            title: t('Quitter sans envoyer ?'),
            message: t('Votre choix reste gardé sur ce téléphone.'),
            confirmLabel: t('Quitter'),
            cancelLabel: t('Continuer'),
            onConfirm: () => { quitterVoulu.current = true; navigation.dispatch(data.action) },
        })
    })

    // Message d'erreur affiché en tête : on y remonte.
    useEffect(() => { if (erreur) defilement.current?.scrollTo({ y: 0, animated: true }) }, [erreur])

    const devisOk = devis.etat === 'ok' ? devis.valeur : null
    const sansHoraire = horaires.find(j => !s?.creneaux.some(c => c.jour === j))
    const indice = !s ? '' : attenteDepart ? t('Choisissez votre date de départ.')
        : devis.etat === 'erreur'
            ? (sansHoraire && devis.erreur.startsWith('Choisissez un horaire de navette pour le ')
                ? t('Choisissez un horaire de navette pour le {date}.', { date: jourLong(sansHoraire) })
                : t(devis.erreur))
            : devis.etat === 'vide'
                ? (s.mode === 'navette'
                    ? (s.jours.length && navChoisie?.departs?.length ? t('Choisissez vos horaires') : t('Choisissez vos jours'))
                    : t('Choisissez une formule'))
                : ''

    // ── Réservation puis paiement ──
    const reserver = async () => {
        if (!offre || !s || !devisOk || envoi || !slug) return
        const erreurs = erreursContact({ ...contact, email: profile?.email || contact.email })
        if (erreurs.length) { setErreur(erreurs.map(x => t(x)).join(' ')); return }
        if (!consent) return
        if (payant && !paiementApp) return
        setEnvoi(true); setErreur('')
        try {
            // Réservation déjà créée (paiement annulé ou échoué) : relance par code, pas de doublon.
            const relance = payant && !!commande
            const corps = relance && commande
                ? { code: commande.code }
                : {
                    ...demandeDe(s, offre), prenom: contact.prenom.trim(), nom: contact.nom.trim(), email: (profile?.email || contact.email).trim(),
                    telephone: contact.telephone.trim(), pays: contact.pays.trim(), message: contact.message.trim(),
                }
            const r = await envoyerReservation(slug, payant, corps)
            if (!r.ok) {
                setErreur(t(r.erreur))
                if (relance && (r.statut === 409 || r.statut === 410)) setCommande(null)
                // Places prises entre-temps : places rechargées, retour au choix (comme le site).
                else if (r.statut === 409) { await chargerOffre(slug, true); setEtape('choix') }
                return
            }
            if (payant && r.valeur.commande) {
                if (r.valeur.commande.currency !== 'XOF') { setErreur(t('Aucun moyen de paiement en ligne n’est ouvert pour le moment. Contactez l’équipe pour réserver.')); return }
                setCommande(r.valeur.commande)
                setPayer(true)
            } else {
                setFin({ code: r.valeur.code, issue: 'pre' })
                setEtape('fin')
            }
        } catch {
            setErreur(t('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
        } finally {
            setEnvoi(false)
        }
    }

    /* Après le succès du widget : jamais d'annulation. Verify (verrou « en vérification » sur ce code de
       réservation, lu aussi par Mes billets) ; refus de l'opérateur = nouvel essai possible sur la même commande. */
    const confirmer = async (transactionId: string) => {
        if (!commande) return
        setVerification(true)
        const issue = await conclurePaiement(profile?.id, {
            cible: `sejour:${commande.code}`, order_id: commande.order_id, transaction_id: transactionId,
            service: `${ev?.titre ?? t('Séjours & navettes')} (${commande.code})`,
        })
        setVerification(false)
        if (issue.etat === 'nouvel_essai') { setErreur(t(PHRASE_REFUS_OPERATEUR)); return }
        if (issue.etat === 'paye') setFin({ code: commande.code, issue: 'paye', tx: transactionId })
        else {
            const a = issueAffichee(issue, transactionId)
            setFin({ code: commande.code, issue: issue.etat === 'a_regulariser' ? 'regul' : 'recu', titre: a.titre, phrase: a.phrases.map(x => t(x)).join(' '), tx: transactionId })
        }
        setEtape('fin')
        defilement.current?.scrollTo({ y: 0, animated: false })
    }

    const nouvelle = () => {
        if (!offre || !slug) return
        setFin(null); setCommande(null); setConsent(false); setErreur(''); setEtape('choix')
        setS(selectionDepart(offre))
        chargerOffre(slug, true)
    }

    const choisirOccasion = (sl: string) => {
        if (sl === slug) return
        setEtape('choix'); setErreur(''); setCommande(null); setS(null); setDevis({ etat: 'vide' })
        setSlug(sl)
    }

    // ══ Rendus (gabarit G10) ═════════════════════════════════

    const [feuilleDates, setFeuilleDates] = useState(false)
    const occasion: Occasion | null = ev ?? occasions?.find(o => o.slug === slug) ?? null
    const pret = etat === 'pret' && !!offre && !!ev && !!s
    const barre = pret && ouvert && etape !== 'fin' && !!s

    const partager = () => {
        if (!occasion) return
        const quand = t('du {du} au {au}', { du: jourLong(occasion.date_debut), au: jourLong(occasion.date_fin) })
        Share.share({ message: `${occasion.titre}, ${occasion.lieu}, ${quand} : ${URL_SEJOURS}` }).catch(() => {})
    }

    /* Couverture (signature E) : la période de l'occasion en grands chiffres sur la photo. */
    const couverture = (() => {
        const deb = occasion ? jourDe(occasion.date_debut) : null
        const fin = occasion ? jourDe(occasion.date_fin) : null
        const memeMois = !!deb && !!fin && deb.getMonth() === fin.getMonth() && deb.getFullYear() === fin.getFullYear()
        const mois = !deb || !fin ? '' : memeMois
            ? dateLongue(fin, { month: 'long' })
            : `${dateLongue(deb, { month: 'short' })} – ${dateLongue(fin, { month: 'short' })}`
        return (
            <View style={[styles.couverture, { height: HAUTEUR_COUVERTURE + insets.top }]}>
                <FondCouverture couv={couv}>
                    <Image source={PHOTO} style={styles.photo} resizeMode="cover" accessible={false} />
                    <View style={styles.voile} />
                </FondCouverture>
                {occasion && deb && fin ? (
                    <TexteCouverture couv={couv}><View style={styles.couvTexte}>
                        <View
                            style={styles.periode}
                            accessible
                            accessibilityLabel={t('Du {du} au {au}', { du: dateLongue(deb, { day: 'numeric', month: 'long' }), au: dateLongue(fin, { day: 'numeric', month: 'long', year: 'numeric' }) })}
                        >
                            <Text style={styles.chiffre}>{deb.getDate()}</Text>
                            <Picto name="fleche" size={24} color={couleurs.surEncre} />
                            <Text style={styles.chiffre}>{fin.getDate()}</Text>
                            <View style={styles.moisCol}>
                                <Text style={[texte.corpsFort, styles.blanc]}>{mois}</Text>
                                <Text style={[texte.sous, styles.blanc2]}>{fin.getFullYear()}</Text>
                            </View>
                        </View>
                        <Text textBreakStrategy="balanced" style={[texte.grandTitre, styles.blanc]} accessibilityRole="header">{occasion.titre}</Text>
                        <Text style={[texte.sous, styles.blanc2]}>{occasion.lieu}</Text>
                    </View></TexteCouverture>
                ) : null}
            </View>
        )
    })()

    const ronds = (
        <BarreCouverture
            couv={couv}
            titre={occasion?.titre ?? t('Séjours')}
            onRetour={() => navigation.goBack()}
            droite={surPhoto => (occasion ? <BoutonRond picto="partager" libelle={t('Partager l’occasion')} onPress={partager} surPhoto={surPhoto} /> : null)}
        />
    )

    if (occasions && !occasions.length && etat !== 'erreur') {
        return (
            <View style={styles.ecran}>
                {couverture}
                <EtatVide
                    picto="calendrier"
                    titre={t('Aucune période ouverte pour le moment')}
                    phrase={t('Les prochaines dates seront annoncées ici. Une question ? Notre équipe vous répond.')}
                    action={t('Parler à un conseiller')}
                    onAction={() => navigation.navigate('Appointments', { openRequest: true, serviceLabel: 'Séjours & navettes' })}
                />
                {ronds}
            </View>
        )
    }

    return (
        <View style={styles.ecran}>
            <Animated.ScrollView
                ref={defilement}
                onScroll={couv.onScroll}
                scrollEventThrottle={16}
                contentContainerStyle={{ paddingBottom: (barre ? 168 : espace.e8) + insets.bottom }}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
            >
                {couverture}

                {etat === 'erreur' ? (
                    <EtatErreur
                        titre={t('Impossible de charger les places')}
                        phrase={t('La connexion a échoué. Vos choix ne sont pas perdus.')}
                        onReessayer={() => { if (slug) chargerOffre(slug, false); else { setEtat('chargement'); setEssai(x => x + 1) } }}
                    />
                ) : !pret ? (
                    <View style={styles.marges}><SqueletteListe n={3} /></View>
                ) : etape === 'fin' && fin ? vueFin() : !ouvert ? (
                    /* État réel tant que l'agence n'a rien publié (g-sejour.html, écran 2). */
                    <EtatVide
                        picto="calendrier"
                        titre={t('Les réservations ouvriront bientôt')}
                        phrase={t('Appartements et navettes pour cette occasion seront proposés ici dès que l’agence les aura publiés.')}
                        action={t('Parler à un conseiller')}
                        onAction={() => navigation.navigate('Appointments', { openRequest: true, serviceLabel: 'Séjours & navettes' })}
                    />
                ) : (
                    <>
                        {(occasions?.length ?? 0) > 1 ? (
                            <Section titre={t('Occasion')}>
                                <Groupe role="radiogroup" libelle={t('Occasion')}>
                                    {occasions?.map(o => (
                                        <Ligne key={o.slug} type="radio" coche={o.slug === slug} titre={o.titre}
                                            sous={`${o.lieu}, ${t('du {du} au {au}', { du: jourCourt(o.date_debut), au: jourCourt(o.date_fin) })}`}
                                            onPress={() => choisirOccasion(o.slug)} />
                                    ))}
                                </Groupe>
                            </Section>
                        ) : null}
                        {erreur ? <Text style={[texte.sous, styles.alerte]} accessibilityRole="alert">{erreur}</Text> : null}
                        {etape === 'choix' ? vueChoix() : vueCoordonnees()}
                    </>
                )}
            </Animated.ScrollView>

            {ronds}

            {barre && s ? (
                <View style={[styles.pied, { paddingBottom: insets.bottom + espace.e3 }]}>
                    <View style={styles.resume} accessibilityLiveRegion="polite">
                        <Text style={[texte.corpsFort, styles.encre]}>{t('Total')}</Text>
                        {devisOk
                            ? <Text style={[texte.corpsFort, styles.encre]}>{montant(devisOk.montant_total, devisOk.devise)}</Text>
                            : <Text style={[texte.sous, styles.gris, styles.indice]} numberOfLines={2}>{devis.etat === 'calcul' ? t('Calcul du total…') : (indice || t('à calculer'))}</Text>}
                    </View>
                    {bouton()}
                </View>
            ) : null}

            {/* Vos dates : feuille au cran moyen, calendrier limité à la période de l'occasion. */}
            <Feuille
                visible={feuilleDates && pret}
                onFermer={() => setFeuilleDates(false)}
                titre={t('Vos dates')}
                crans={['moyen', 'large']}
                pied={<Bouton libelle={t('Valider')} plein onPress={() => setFeuilleDates(false)} desactive={!nuitsChoisies.length} raison={nuitsChoisies.length ? undefined : t('Choisissez vos dates.')} />}
            >
                {vueDates()}
            </Feuille>

            {commande && (
                <KkiapayModal
                    visible={payer}
                    amount={String(Math.round(commande.amount))}
                    serviceName={`${ev?.titre ?? t('Séjours & navettes')} (${commande.code})`}
                    orderId={commande.order_id}
                    cible={`sejour:${commande.code}`}
                    onClose={() => setPayer(false)}
                    onTransaction={confirmer}
                    onCancel={(initie) => {
                        /* Paiement lancé puis fenêtre fermée : il peut encore aboutir ; la réservation se suit dans Mes billets. */
                        if (initie) { setFin({ code: commande.code, issue: 'recu', titre: 'Paiement interrompu', phrase: t(PHRASE_INTERROMPU_SUITE) }); setEtape('fin') }
                    }}
                />
            )}
        </View>
    )

    // ── Bouton de la barre d'action ──
    function bouton() {
        if (etape === 'choix') {
            return <Bouton libelle={t('Continuer')} plein desactive={!devisOk} onPress={() => { setEtape('coordonnees'); defilement.current?.scrollTo({ y: HAUTEUR_COUVERTURE, animated: false }) }} />
        }
        const libelle = verification ? t('Vérification du paiement…')
            : !payant ? t('Pré-réserver')
                : commande ? t('Payer {montant}', { montant: montant(commande.amount, commande.currency) })
                    : t('Continuer vers le paiement')
        const raison = !consent ? t('Acceptez le traitement de vos données pour continuer.') : sansPaiement ? t('Paiement en ligne indisponible') : undefined
        return <Bouton libelle={libelle} plein chargement={envoi || verification} desactive={!devisOk || !consent || sansPaiement || (payant && !reglagesLus)} raison={raison} onPress={reserver} />
    }

    /** Résumé de « Vos dates » (ligne de la liste). */
    function resumeDates(): string {
        if (!offre || !s) return ''
        if (nuitsChoisies.length) {
            return aLaJournee
                ? accord(nuitsChoisies.length, '1 journée', '{n} journées')
                : `${majuscule(jourCourt(dates.a))} → ${jourCourt(dates.b)}, ${accord(nuitsChoisies.length, '1 nuit', '{n} nuits')}`
        }
        const p = periodeOffre(offre)
        return t('Entre le {du} et le {au}', { du: jourLong(p.debut), au: jourLong(p.fin) })
    }

    // ── Étape 1 : dates, voyageurs, formule ──
    function vueChoix() {
        if (!offre || !ev || !s) return null
        const aLogement = offre.logements.length > 0
        return (
            <>
                <Section>
                    <Groupe>
                        {aLogement && s.mode === 'logement' ? (
                            <Ligne
                                titre={aLaJournee ? t('Vos journées') : t('Vos dates')}
                                sous={resumeDates()}
                                picto="calendrier"
                                valeur={nuitsChoisies.length ? t('Modifier') : t('Choisir')}
                                onPress={() => setFeuilleDates(true)}
                                accessibilityLabel={`${t('Vos dates')}, ${resumeDates().replace(' → ', ` ${t('au')} `)}`}
                            />
                        ) : null}
                        <Ligne
                            type="valeur"
                            titre={t('Voyageurs')}
                            picto="personnes"
                            droite={(
                                <View style={styles.pas}>
                                    <BoutonRond picto="moins" libelle={t('Retirer un voyageur')} onPress={() => { if (s.voyageurs > 1) maj({ voyageurs: s.voyageurs - 1 }) }} />
                                    <Text style={[texte.corpsFort, styles.encre, styles.nombre]} accessibilityLiveRegion="polite" accessibilityLabel={accord(s.voyageurs, '1 voyageur', '{n} voyageurs')}>{s.voyageurs}</Text>
                                    <BoutonRond picto="plus" libelle={t('Ajouter un voyageur')} onPress={() => { if (s.voyageurs < VOYAGEURS_MAX) maj({ voyageurs: s.voyageurs + 1 }) }} />
                                </View>
                            )}
                        />
                    </Groupe>
                </Section>

                <Section titre={t('Votre formule')} pied={t('Le prix et les places se mettent à jour à chaque choix.')}>
                    <Groupe role="radiogroup" libelle={t('Votre formule')}>
                        {offre.logements.map(l => ligneLogement(l))}
                        {navJour ? (
                            <Ligne type="radio" coche={s.mode === 'navette'} titre={t('Navette seule')} sous={t('Sans logement')} onPress={() => maj({ mode: 'navette' })} />
                        ) : null}
                    </Groupe>
                </Section>
                {!aLogement && !navJour ? <Text style={[texte.sous, styles.gris, styles.texteMarge]}>{t('Les appartements de cette occasion seront bientôt en ligne.')}</Text> : null}

                {s.mode === 'navette' ? vueNavette() : vueOptions()}
                {recap()}
            </>
        )
    }

    /** Une formule « appartement » : radio, caractéristiques et places sur les dates choisies (le serveur recontrôle). */
    function ligneLogement(l: LogementOffre) {
        if (!s || !ev) return null
        const voyageurs = s.voyageurs
        const unites = Math.max(1, Math.ceil(voyageurs / Math.max(1, l.capacite_personnes)))
        const restant = nuitsChoisies.length ? Math.min(...nuitsChoisies.map(n => l.restant_par_nuit?.[n] ?? 0)) : 0
        const sansJournee = aLaJournee && !aLaJourneeLogement(l)
        const tropCourt = !aLaJournee && nuitsChoisies.length > 0 && nuitsChoisies.length < (Number(l.nuits_min) || 0)
        const dispo = !sansJournee && !tropCourt && restant >= unites
        const choisi = s.mode === 'logement' && s.logement === l.id
        const statut = !nuitsChoisies.length ? ''
            : sansJournee ? t('Pas à la journée')
                : tropCourt ? t('Séjour de {n} nuits minimum', { n: Number(l.nuits_min) })
                    : restant === 0 ? t('Complet sur ces dates')
                        : !dispo ? t('Pas assez de place pour votre groupe')
                            : accord(restant, '1 restant', '{n} restants')
        const prix = aLaJournee
            ? (aLaJourneeLogement(l) ? `${montant(Number(l.prix_journee) || 0, ev.devise)} / ${t('journée')}` : '')
            : `${montant(l.prix_nuit, ev.devise)} / ${t('nuit')}`
        const sous = [
            l.description || l.site,
            accord(l.capacite_personnes, 'jusqu’à 1 personne', 'jusqu’à {n} personnes'),
            prix,
            unites > 1 ? t('{n} appartements pour votre groupe', { n: unites }) : '',
            statut,
        ].filter(Boolean).join(', ')
        const ferme = nuitsChoisies.length > 0 && !dispo && !choisi
        return (
            <Ligne key={l.id} type="radio" coche={choisi} titre={l.type} sous={sous} desactive={ferme}
                onPress={() => maj({ mode: 'logement', logement: choisi ? '' : l.id })} />
        )
    }

    // ── Feuille des dates : durée, forfaits, arrivée puis départ ──
    function vueDates() {
        if (!offre || !ev || !s) return null
        const periode = periodeOffre(offre)
        const choisi = offre.logements.find(l => l.id === s.logement && (!aLaJournee || aLaJourneeLogement(l)))
        const lgCal = choisi ? [choisi] : aLaJournee ? offre.logements.filter(aLaJourneeLogement) : offre.logements
        const restantNuit = (n: string) => lgCal.reduce((x, l) => x + (l.restant_par_nuit?.[n] ?? 0), 0)
        const nuitsPeriode = nuitsEntre(periode.debut, periode.fin)
        const nuitsMin = choisi ? Math.max(1, Number(choisi.nuits_min) || 1)
            : offre.logements.length ? Math.min(...offre.logements.map(l => Math.max(1, Number(l.nuits_min) || 1))) : 1
        const departs: string[] = []
        if (!aLaJournee && !s.forfait && s.du) {
            for (let j = s.du; j < periode.fin && restantNuit(j) > 0; j = decalerJour(j, 1)) {
                const d = decalerJour(j, 1)
                if (nuitsEntre(s.du, d).length >= nuitsMin) departs.push(d)
            }
        }
        const jourLigne = (j: string, coche: boolean, onPress: () => void, plein = restantNuit(j) <= 0) => (
            <Ligne key={j} type="radio" coche={coche} titre={majuscule(jourLong(j))} sous={plein && !coche ? t('Complet') : undefined}
                desactive={plein && !coche} onPress={onPress} />
        )
        return (
            <>
                {journeePossible(offre) ? (
                    <Section titre={t('Durée de location')}>
                        <Groupe role="radiogroup" libelle={t('Durée de location')}>
                            <Ligne type="radio" coche={s.formule === 'nuit'} titre={t('À la nuit')} onPress={() => maj({ formule: 'nuit' })} />
                            <Ligne type="radio" coche={s.formule === 'journee'} titre={t('À la journée')} onPress={() => maj({ formule: 'journee' })} />
                        </Groupe>
                    </Section>
                ) : null}

                {!aLaJournee && offre.forfaits.length > 0 ? (
                    <Section titre={t('Forfaits')}>
                        <Groupe role="radiogroup" libelle={t('Forfaits')}>
                            {offre.forfaits.map(f => (
                                <Ligne key={f.id} type="radio" coche={s.forfait === f.id} titre={f.libelle} sous={accord(f.nuits, '1 nuit', '{n} nuits')} onPress={() => maj({ forfait: f.id })} />
                            ))}
                            {ev.nuits_a_la_carte ? <Ligne type="radio" coche={!s.forfait && !!s.du} titre={t('Mes dates')} onPress={() => maj({ forfait: '', du: '', au: '' })} /> : null}
                        </Groupe>
                    </Section>
                ) : null}

                {aLaJournee ? (
                    <Section titre={t('Vos journées')} pied={t('Sans nuit sur place : choisissez une ou plusieurs dates. Les heures de chaque appartement sont indiquées sur sa carte.')}>
                        <Groupe>
                            {nuitsPeriode.map(j => {
                                const coche = s.journees.includes(j)
                                const plein = restantNuit(j) <= 0
                                return (
                                    <Ligne key={j} type="interrupteur" coche={coche} titre={majuscule(jourLong(j))} sous={plein && !coche ? t('Complet') : undefined}
                                        desactive={plein && !coche}
                                        onPress={() => maj({ journees: coche ? s.journees.filter(x => x !== j) : [...s.journees, j].sort() })} />
                                )
                            })}
                        </Groupe>
                    </Section>
                ) : null}

                {!aLaJournee && !s.forfait && ev.nuits_a_la_carte ? (
                    <>
                        <Section titre={t('Arrivée')}>
                            <Groupe role="radiogroup" libelle={t('Arrivée')}>
                                {nuitsPeriode.map(j => jourLigne(j, s.du === j, () => maj({ du: j, au: '' })))}
                            </Groupe>
                        </Section>
                        {s.du ? (
                            <Section
                                titre={t('Départ')}
                                pied={nuitsMin > 1 ? t('Séjour de {n} nuits minimum', { n: nuitsMin }) : undefined}
                            >
                                {departs.length ? (
                                    <Groupe role="radiogroup" libelle={t('Départ')}>
                                        {departs.map(j => jourLigne(j, s.au === j, () => maj({ au: j }), false))}
                                    </Groupe>
                                ) : <Text style={[texte.sous, styles.gris, styles.texteMarge]}>{t('Aucun départ possible depuis cette arrivée : choisissez une autre date.')}</Text>}
                            </Section>
                        ) : null}
                    </>
                ) : null}
            </>
        )
    }

    // ── Options du séjour (appartement choisi) ──
    function vueOptions() {
        if (!offre || !ev || !s || !extras.length) return null
        return (
            <>
                <Section titre={t('Complétez votre séjour')}>
                    <Groupe>
                        {extras.map(o => {
                            const plein = o.restant !== null && o.restant < (o.par_personne ? s.voyageurs : 1)
                            const coche = s.options.includes(o.id)
                            return (
                                <Ligne
                                    key={o.id}
                                    type="interrupteur"
                                    coche={coche}
                                    titre={o.libelle}
                                    sous={[o.description, `${montant(o.prix, ev.devise)} ${o.par_personne ? t('par personne') : t('par réservation')}`, plein ? t('Complet') : ''].filter(Boolean).join(', ')}
                                    desactive={plein && !coche}
                                    onPress={() => {
                                        const options = coche ? s.options.filter(x => x !== o.id) : [...s.options, o.id]
                                        const circuit = !coche && donneAccesNavette(o) && !s.circuit ? offre.navettes[0]?.id ?? '' : s.circuit
                                        maj({ options, circuit })
                                    }}
                                />
                            )
                        })}
                    </Groupe>
                </Section>
                {extras.some(o => s.options.includes(o.id) && donneAccesNavette(o)) ? (
                    <>
                        {offre.navettes.length > 1 ? vueCircuits() : null}
                        {navChoisie && horaires.length > 0 ? vueHoraires(navChoisie) : null}
                        {vueBus(navChoisie)}
                    </>
                ) : null}
            </>
        )
    }

    function vueCircuits() {
        if (!offre || !s) return null
        return (
            <Section titre={t('Circuit de navette')}>
                <Groupe role="radiogroup" libelle={t('Circuit de navette')}>
                    {offre.navettes.map(n => (
                        <Ligne key={n.id} type="radio" coche={s.circuit === n.id} titre={n.circuit}
                            sous={[n.points_prise_en_charge?.join(', '), n.departs?.length ? '' : n.horaires?.join(', ')].filter(Boolean).join(', ') || undefined}
                            onPress={() => maj({ circuit: n.id })} />
                    ))}
                </Groupe>
            </Section>
        )
    }

    // ── Navette seule ──
    function vueNavette() {
        if (!offre || !ev || !s) return null
        const nav = navChoisie
        const ouverts = (n: NavetteOffre) => (n.departs ?? []).some(d => Object.values(d.capacite_par_jour ?? {}).some(c => c > 0))
        const tarif = navJour
            ? `${montant(navJour.prix, ev.devise)} ${navJour.tarif_navette === 'trajet'
                ? (navJour.par_personne ? t('par personne et par trajet') : t('par trajet'))
                : (navJour.par_personne ? t('par personne et par jour') : t('par jour'))}`
            : undefined
        return (
            <>
                {vueCircuits()}
                {nav && nav.departs?.length && !ouverts(nav) ? (
                    <Text style={[texte.sous, styles.gris, styles.texteMarge]}>{t('Aucun départ ouvert à la réservation pour le moment sur ce circuit.')}</Text>
                ) : nav ? (
                    <Section titre={t('Vos jours')} pied={tarif}>
                        <Groupe>
                            {Object.entries(nav.places_restantes_par_jour ?? {}).map(([j, reste]) => {
                                const actif = s.jours.includes(j)
                                const capacite = nav.capacite_par_jour?.[j]
                                const parDeparts = nav.departs?.length ? jourDeparts(nav, j, s.voyageurs) : null
                                const e = parDeparts ? (parDeparts.etat === 'complet' ? 'complet' : 'libre') : etatPlaces(reste, capacite)
                                const pasAssez = parDeparts ? parDeparts.etat === 'pas_assez' : reste < s.voyageurs
                                const compte = parDeparts
                                    ? (parDeparts.horaires ? accord(parDeparts.horaires, '1 horaire', '{n} horaires') : '')
                                    : accord(reste, '1 place libre', '{n} places libres')
                                const statut = e === 'complet' ? t('Complet') : pasAssez ? t('Pas assez pour {n}', { n: s.voyageurs }) : e === 'presque' ? t('Presque complet') : ''
                                const ferme = (e === 'complet' || pasAssez) && !actif
                                return (
                                    <Ligne key={j} type="interrupteur" coche={actif} titre={majuscule(jourLong(j))} sous={statut || compte || undefined} desactive={ferme}
                                        onPress={() => maj({ jours: actif ? s.jours.filter(x => x !== j) : [...s.jours, j].sort() })} />
                                )
                            })}
                        </Groupe>
                    </Section>
                ) : null}
                {nav && nav.departs?.length && s.jours.length > 0 ? vueHoraires(nav) : null}
                {vueBus(nav)}
            </>
        )
    }

    // ── Horaires : au plus un aller et un retour par jour ──
    function vueHoraires(nav: NavetteOffre) {
        if (!s) return null
        const deps = nav.departs ?? []
        const sensDe = (id: string) => deps.find(x => x.id === id)?.sens
        const basculer = (jour: string, dep: DepartOffre) => {
            const deja = s.creneaux.some(c => c.jour === jour && c.depart_id === dep.id)
            const autres = s.creneaux.filter(c => !(c.jour === jour && sensDe(c.depart_id) === dep.sens))
            maj({ creneaux: deja ? autres : [...autres, { jour, depart_id: dep.id }] })
        }
        return horaires.map(jour => (
            <Section key={jour} titre={majuscule(jourLong(jour))} pied={t('Au moins un trajet par jour : un aller, un retour, ou les deux.')}>
                <Groupe>
                    {SENS.flatMap(sens => deps.filter(x => x.sens === sens && x.places_restantes_par_jour?.[jour] !== undefined).map(dep => {
                        const actif = s.creneaux.some(c => c.jour === jour && c.depart_id === dep.id)
                        const reste = dep.places_restantes_par_jour[jour] ?? 0
                        const e = etatPlaces(reste, dep.capacite_par_jour?.[jour])
                        const pasAssez = reste < s.voyageurs
                        const statut = e === 'complet' ? t('Complet') : pasAssez ? t('Pas assez pour {n}', { n: s.voyageurs }) : e === 'presque' ? t('Presque complet') : accord(reste, '1 place', '{n} places')
                        return (
                            <Ligne key={dep.id} type="radio" coche={actif} titre={`${t(LIBELLE_SENS[sens])}, ${dep.heure}`} sous={statut}
                                desactive={(e === 'complet' || pasAssez) && !actif} onPress={() => basculer(jour, dep)} />
                        )
                    }))}
                </Groupe>
            </Section>
        ))
    }

    // ── Bus du circuit : ceux des horaires choisis, sinon tous ──
    function vueBus(nav: NavetteOffre | undefined) {
        if (!nav || !s) return null
        const ids = new Set(s.creneaux.map(c => nav.departs?.find(d => d.id === c.depart_id)?.vehicule_id).filter(Boolean))
        const bus = (nav.bus ?? []).filter(b => !nav.departs?.length || ids.has(b.id))
        if (!bus.length) return null
        return (
            <Section titre={bus.length > 1 ? t('Vos bus') : t('Votre bus')}>
                <Groupe>
                    {bus.map(b => (
                        <Ligne key={b.id} type="valeur" titre={b.nom} valeur={accord(b.places, '1 place', '{n} places')}
                            sous={[b.description, b.equipements.length ? `${t('Équipements du bus')} : ${b.equipements.join(', ')}` : ''].filter(Boolean).join('. ') || undefined} />
                    ))}
                </Groupe>
            </Section>
        )
    }

    // ── Récapitulatif : chiffres du devis serveur ──
    function recap() {
        if (!s || !ev || !offre) return null
        const lg = offre.logements.find(l => l.id === s.logement)
        const d: Devis | null = devisOk
        return (
            <Section titre={t('Récapitulatif')} pied={!payant && ouvert ? t('Aucun paiement à cette étape') : undefined}>
                <Groupe>
                    <Ligne type="valeur" titre={t('Voyageurs')} valeur={String(s.voyageurs)} />
                    {s.mode === 'logement' ? <Ligne type="valeur" titre={t('Appartement')} valeur={lg ? `${lg.type}, ${lg.site}` : t('À choisir')} /> : null}
                    {d && d.montant_logement > 0 ? (
                        <Ligne type="valeur"
                            titre={`${d.journees?.length ? accord(d.journees.length, '1 journée', '{n} journées') : accord(d.nuits, '1 nuit', '{n} nuits')} × ${accord(d.unites, '1 appartement', '{n} appartements')}`}
                            valeur={montant(d.montant_logement, d.devise)} />
                    ) : null}
                    {d?.tarif_logement && d.tarif_logement.economie > 0 ? (
                        <Ligne type="valeur"
                            titre={d.tarif_logement.mois > 0 ? t('Tarif mois appliqué') : t('Tarif semaine appliqué')}
                            valeur={`− ${montant(d.tarif_logement.economie * d.unites, d.devise)}`} />
                    ) : null}
                    {d?.options.map(o => (
                        <Ligne key={o.option_id} type="valeur"
                            titre={`${o.libelle}${o.type === 'navette_jour' && o.jours.length
                                ? (offre.options.find(x => x.id === o.option_id)?.tarif_navette === 'trajet'
                                    ? ` × ${accord((o.creneaux ?? []).length, '1 trajet', '{n} trajets')}`
                                    : ` × ${accord(o.jours.length, '1 jour', '{n} jours')}`)
                                : ''}`}
                            valeur={montant(o.total, d.devise)} />
                    ))}
                    <Ligne type="valeur" titre={t('Total')} valeur={d ? montant(d.montant_total, d.devise) : t('à calculer')} />
                </Groupe>
            </Section>
        )
    }

    // ── Étape 2 : coordonnées (ce que le compte connaît n'est pas redemandé) ──
    function vueCoordonnees() {
        if (!ev) return null
        /* Connecté : l'e-mail du compte fait foi côté serveur, jamais un champ libre. */
        const compteConnu = !!profile?.email
        const nomConnu = !!(profile?.prenom || profile?.nom)
        const champ = (cle: keyof Contact, libelle: string, options: Partial<React.ComponentProps<typeof Champ>> = {}) => (
            <Champ libelle={libelle} value={contact[cle]} onChangeText={v => setContact(c => ({ ...c, [cle]: v }))} {...options} />
        )
        return (
            <>
                <Section>
                    <Groupe>
                        <Ligne titre={t('Modifier mon choix')} picto="retour-and" onPress={() => setEtape('choix')} />
                    </Groupe>
                </Section>
                <Section titre={t('Vos coordonnées')} pied={t('Votre justificatif et votre code y sont envoyés.')}>
                    {compteConnu ? <LigneCompte onModifier={() => navigation.navigate('EditProfil')} /> : null}
                    {!compteConnu || !nomConnu ? (
                        <View style={styles.champs}>
                            {champ('prenom', t('Prénom (facultatif)'), { autoComplete: 'given-name', maxLength: 100 })}
                            {champ('nom', t('Nom'), { autoComplete: 'family-name', maxLength: 100 })}
                            {!compteConnu ? champ('email', t('E-mail'), { autoComplete: 'email', keyboardType: 'email-address', autoCapitalize: 'none', maxLength: 254 }) : null}
                        </View>
                    ) : null}
                </Section>
                <View style={[styles.champs, styles.marges]}>
                    {!profile?.phone ? champ('telephone', t('Téléphone ou WhatsApp (facultatif)'), { autoComplete: 'tel', keyboardType: 'phone-pad', maxLength: 30, aide: t('Pour vous joindre sur place. Un numéro commençant par + garde son indicatif.') }) : null}
                    {champ('pays', t('Pays de résidence (facultatif)'), { autoComplete: 'country', maxLength: 80 })}
                    {champ('message', t('Un mot pour l’équipe (facultatif)'), { multiline: true, maxLength: 2000 })}
                </View>

                {ev.conditions_annulation ? (
                    <Section titre={t('Conditions d’annulation')}>
                        <Text style={[texte.sous, styles.gris, styles.texteMarge]}>{ev.conditions_annulation}</Text>
                    </Section>
                ) : null}

                <Section pied={t('Vous pouvez exercer vos droits (accès, rectification, suppression) à tout moment.')}>
                    <Groupe>
                        <Ligne
                            type="interrupteur"
                            coche={consent}
                            titre={t('J’accepte que l’agence utilise mes données pour traiter ma réservation')}
                            onPress={() => setConsent(v => !v)}
                        />
                        <Ligne titre={t('Politique de confidentialité')} onPress={() => navigation.navigate('Legal')} />
                    </Groupe>
                </Section>

                {sansPaiement ? <Text style={[texte.sous, styles.gris, styles.texteMarge]}>{t('Aucun moyen de paiement en ligne n’est ouvert pour le moment. Contactez l’équipe pour réserver.')}</Text> : null}
                {commande?.expire_le ? (
                    <Text style={[texte.sous, styles.gris, styles.texteMarge]}>{t('Réservation {code} gardée jusqu’à {heure}.', {
                        code: commande.code,
                        heure: new Date(commande.expire_le).toLocaleTimeString(localeActuelle(), { hour: '2-digit', minute: '2-digit' }),
                    })}</Text>
                ) : null}
                {recap()}
            </>
        )
    }

    // ── Fin : code de réservation et suite ──
    function vueFin() {
        if (!fin || !ev) return null
        const d = devisOk
        const lg = offre?.logements.find(l => l.id === d?.logement_id)
        const suite = fin.issue === 'pre'
            ? [t('L’équipe reçoit votre demande et vous contacte pour la confirmer.'), t('Rien n’est à payer pour le moment.'), t('Gardez votre code : il permet de retrouver votre réservation sur cette page.')]
            /* Paiement non confirmé (interrompu, en vérification) : aucun justificatif annoncé tant que le serveur n'a pas encaissé. */
            : fin.issue === 'regul'
                ? [t('L’équipe vérifie les places de votre réservation et vous contacte.'), t('Suivez votre réservation dans Mes billets.'), t('Une question ? Écrivez à l’équipe en donnant votre code.')]
            : fin.issue === 'recu'
                ? [t('Le justificatif part par e-mail seulement quand le paiement est confirmé.'), t('Suivez votre réservation dans Mes billets.'), t('Une question ? Écrivez à l’équipe en donnant votre code.')]
                : [t('Votre justificatif arrive par e-mail. Il sert aussi de pass navette : un code par voyageur.'), t('Présentez-le à la montée dans la navette.'), t('Une question ? Écrivez à l’équipe en donnant votre code.')]
        const tel = ev.telephone_permanence.replace(/\D/g, '').replace(/^00/, '')
        return (
            <>
                <View style={styles.finTete}>
                    <Statut etat={fin.issue === 'recu' || fin.issue === 'regul' ? 'attente' : 'fait'} libelle={fin.issue === 'paye' ? t('Réservé') : fin.issue === 'pre' ? t('Demande reçue') : fin.issue === 'regul' ? t('Réservation à confirmer') : t('En vérification')} />
                    <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">
                        {fin.issue === 'paye' ? t('C’est réservé') : fin.issue === 'pre' ? t('Demande bien reçue') : fin.titre ? t(fin.titre) : t('Paiement en cours de vérification')}
                    </Text>
                    <Text style={[texte.corps, styles.gris]}>
                        {fin.issue === 'paye' ? t('Votre paiement est confirmé.')
                            : fin.issue === 'pre' ? t('Votre pré-réservation est enregistrée.')
                                : fin.phrase}
                    </Text>
                </View>
                <Section>
                    <Groupe>
                        <Ligne type="valeur" titre={t('Votre code de réservation')} droite={<Text style={[texte.mono, styles.encre]} selectable>{fin.code}</Text>} />
                        {fin.tx && (fin.issue === 'recu' || fin.issue === 'regul') ? <Ligne type="valeur" titre={t('Référence du paiement')} droite={<Text style={[texte.mono, styles.encre]} selectable>{fin.tx}</Text>} /> : null}
                        <Ligne type="valeur" titre={t('Occasion')} valeur={ev.titre} />
                        {lg && d ? <Ligne type="valeur" titre={t('Appartement')} valeur={`${lg.type}, ${lg.site}${d.unites > 1 ? ` (× ${d.unites})` : ''}`} /> : null}
                        {d?.options.map(o => <Ligne key={o.option_id} type="valeur" titre={o.navette_id ? t('Navette') : t('Option')} valeur={o.libelle} />)}
                        {d ? <Ligne type="valeur" titre={t('Voyageurs')} valeur={String(d.personnes)} /> : null}
                        {d ? <Ligne type="valeur" titre={t('Total')} valeur={montant(d.montant_total, d.devise)} /> : null}
                    </Groupe>
                </Section>
                <Section titre={t('Et maintenant')}>
                    <Groupe>
                        {suite.map(x => <Ligne key={x} type="valeur" titre={x} />)}
                    </Groupe>
                </Section>
                <View style={[styles.marges, styles.finActions]}>
                    <Bouton libelle={t('Mes billets')} plein onPress={() => navigation.navigate('Tickets', { segment: 'sejours' })} />
                    {tel ? (
                        <Bouton variante="tonal" plein libelle={t('Écrire à l’équipe')}
                            onPress={() => Linking.openURL(`https://wa.me/${tel}?text=${encodeURIComponent(t('Bonjour, je vous écris au sujet de ma réservation {code} ({titre}).', { code: fin.code, titre: ev.titre }))}`)} />
                    ) : null}
                    <Bouton variante="texte" plein libelle={t('Faire une autre réservation')} onPress={nouvelle} />
                </View>
            </>
        )
    }
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    couverture: { backgroundColor: couleurs.encre, justifyContent: 'flex-end', overflow: 'hidden' },
    photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
    /* Voile UNI (aucun dégradé) : texte blanc lisible quelle que soit la photo. */
    voile: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11,12,12,0.55)' },
    couvTexte: { paddingHorizontal: espace.gouttiere, paddingBottom: espace.e6, gap: espace.e1 },
    periode: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e2 },
    chiffre: { fontFamily: polices.fort, fontSize: 104, lineHeight: 104, letterSpacing: -4, color: couleurs.surEncre, fontVariant: ['tabular-nums'] },
    moisCol: { paddingBottom: espace.e3, marginLeft: espace.e1 },
    blanc: { color: couleurs.surEncre },
    blanc2: { color: couleurs.surEncre2 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    texteMarge: { marginHorizontal: espace.marge + espace.e1, marginTop: espace.e3 },
    alerte: { color: couleurs.erreurTexte, marginHorizontal: espace.marge + espace.e1, marginTop: espace.e4 },
    pas: { flexDirection: 'row', alignItems: 'center', gap: espace.e1 },
    nombre: { minWidth: 24, textAlign: 'center' },
    champs: { gap: espace.e4 },
    pied: {
        position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: couleurs.surface,
        paddingHorizontal: espace.marge, paddingTop: espace.e3, gap: espace.e2,
        borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet,
    },
    resume: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espace.e3, paddingHorizontal: espace.e1 },
    indice: { flexShrink: 1, textAlign: 'right' },
    finTete: { paddingHorizontal: espace.gouttiere, paddingTop: espace.e6, gap: espace.e2, alignItems: 'flex-start' },
    finActions: { gap: espace.e2 },
})
