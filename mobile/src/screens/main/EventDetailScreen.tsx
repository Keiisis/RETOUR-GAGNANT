/* Fiche d'un événement (ge-evenement.html) : titre, informations en liste, description, choix du billet
   (rien de choisi d'office quand deux formules existent), action collée en bas. Le paiement passe par la
   feuille de paiement du canon (KkiapayModal). Inscription, paiement, confirmation et file de reprise
   hors ligne : logique inchangée. */
import React, { useEffect, useState } from 'react'
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toast } from '../../lib/feedback'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { fetchWithTimeout } from '../../lib/fetch'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { ttcFromHt } from '../../lib/tax'
import type { AppEvent } from './EventsScreen'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { dateBenin, heureBenin, horsFuseauBenin, localeActuelle } from '../../lib/dates'
import { issueAffichee, usePaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'
import { LIBELLE_BILLET } from '../../lib/billets'
import { authHeaders } from '../../config/api'
import { formaterFcfa } from '../../lib/montant'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

function formatDateLong(iso: string) {
    return dateBenin(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}
function formatTime(iso: string) {
    return heureBenin(iso)
}

type Props = NativeStackScreenProps<RootStackParamList, 'EventDetail'>

export default function EventDetailScreen({ route, navigation }: Props) {
    const insets = useSafeAreaInsets()
    const event = route.params.event as unknown as AppEvent
    const { profile } = useAuth()
    const { t } = useLang()

    const [loading, setLoading] = useState(false)
    const [choix, setChoix] = useState<'standard' | 'vip' | null>(null)
    const [registration, setRegistration] = useState(event.my_registration || null)
    const [showKkiapay, setShowKkiapay] = useState(false)
    /* Montant à encaisser = TOUJOURS celui du serveur (XOF TTC, converti depuis la devise de l'événement).
       Aucun calcul local : 50 € calculés sur le téléphone devenaient 50 FCFA. */
    const [pendingRegistration, setPendingRegistration] = useState<{ id: string; amount: number; ticket: 'standard' | 'vip' } | null>(null)
    /* Billet payé en attente de confirmation : aucune reprise de paiement (B2). */
    const cible = `billet:${event.id}`
    const { suivi, relire, rafraichir, confirme, conclure, enCours } = usePaiementSuivi(profile?.id, cible)
    /* Encaissé d'après le serveur à la relecture : la place est acquise. */
    useEffect(() => {
        if (confirme) setRegistration(r => ({ id: confirme.order_id, status: 'confirmed', ticket_type: r?.ticket_type ?? 'standard' }))
    }, [confirme])
    /* La barre du bas grandit avec le bloc « en vérification » : le contenu garde sa hauteur mesurée. */
    const [hauteurBarre, setHauteurBarre] = useState(140)

    /* Une seule formule : il n'y a rien à choisir. Deux formules : rien de coché d'office. */
    const ticket: 'standard' | 'vip' = choix ?? 'standard'
    const hasVip = (event.price_vip ?? 0) > 0
    /* Une inscription EXISTE des qu'on a ouvert le paiement — meme si on l'a
       ensuite ferme sans payer : elle reste alors `pending_payment`. L'ecran ne
       regardait que sa presence, et annoncait donc « Vous etes inscrit —
       confirmation envoyee par email » a quelqu'un qui n'avait rien regle et ne
       recevrait rien. Le serveur distingue deja les deux etats : on s'en sert. */
    /* Egalite STRICTE : en l'absence de statut, on ne suppose pas que c'est
       paye. Se tromper dans ce sens laisse un bouton « reprendre le paiement »
       inutile ; se tromper dans l'autre annonce un billet qui n'existe pas. */
    const registrationConfirmee = registration?.status === 'confirmed'

    /* Ce qu'on dit à quelqu'un dont la place est acquise.
       Le message suit l'ÉCHÉANCE, parce que c'est ce qui change son besoin :
       loin, il veut noter la date ; la veille, il veut l'heure et le lieu ; le
       jour même, il veut son QR sous la main ; après, on le remercie. Un texte
       unique aurait sonné faux dans trois cas sur quatre. */
    const accueil = (() => {
        const debut = new Date(event.start_date)
        /* Écart en JOURS DE CALENDRIER, pas en tranches de 24 h : à 23 h la
           veille, « demain » reste demain, alors qu'un calcul en heures aurait
           dit « aujourd'hui ». */
        const auJour = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
        const jours = Math.round((auJour(debut) - auJour(new Date())) / 86400000)
        const heure = heureBenin(debut)
        const lieu = String(event.location || '')
        const jour = dateBenin(debut, { weekday: 'long', day: 'numeric', month: 'long' })

        if (jours < 0) {
            return {
                titre: t('Merci de votre venue'),
                texte: t('Nous espérons que ce moment vous a plu. À très bientôt pour le prochain rendez-vous.'),
            }
        }
        if (jours === 0) {
            return {
                titre: t('C’est aujourd’hui !'),
                texte: `${t('Rendez-vous à')} ${heure}${lieu ? `, ${lieu}` : ''}. ${t('Gardez votre billet à portée de main : il sera scanné à l’entrée.')}`,
            }
        }
        if (jours === 1) {
            return {
                titre: t('C’est demain'),
                texte: `${t('On vous attend à')} ${heure}${lieu ? `, ${lieu}` : ''}. ${t('Pensez à télécharger votre billet ce soir : il fonctionne sans réseau.')}`,
            }
        }
        if (jours <= 7) {
            return {
                titre: t('Votre place est réservée'),
                texte: `${t('Plus que')} ${jours} ${t('jours')} : ${jour} ${t('à')} ${heure}${lieu ? `, ${lieu}` : ''}. ${t('Nous avons hâte de vous y retrouver.')}`,
            }
        }
        return {
            titre: t('Nous avons hâte de vous accueillir'),
            texte: `${t('Notez la date')} : ${jour} ${t('à')} ${heure}${lieu ? `, ${lieu}` : ''}. ${t('Votre billet vous attend dans l’application, et vous l’avez aussi reçu par e-mail.')}`,
        }
    })()
    const paiementAFinaliser = !!registration && !registrationConfirmee
    const isRegistered = registrationConfirmee

    // Prix billet HORS TAXE, en devise de l'événement : sert à l'AFFICHAGE seulement (TTC par lib/tax).
    const selectedPrice = ticket === 'vip' ? (event.price_vip || 0) : event.price_standard
    const isFreeTicket = selectedPrice === 0

    const handleRegister = async () => {
        if (!profile) {
            toast(t('Non connecté'), t('Veuillez vous connecter pour vous inscrire.'))
            return
        }
        if (suivi) return
        setLoading(true)
        try {
            /* Jeton OBLIGATOIRE : la route POST répond 401 sans lui
               (getMobileUserId). Sans cet en-tête, aucune inscription ne
               pouvait aboutir depuis l'application. */
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/events`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 15000,
                body: JSON.stringify({
                    event_id: event.id,
                    client_id: profile.id,
                    ticket_type: ticket,
                    quantity: 1,
                }),
            })
            const text = await res.text()
            let json: Record<string, unknown> = {}
            try { json = JSON.parse(text) } catch {
                if (__DEV__) console.warn('[EventDetail] réponse illisible', res.status)
                throw new Error(t('Le service ne répond pas pour le moment. Réessayez dans quelques minutes.'))
            }

            if (!res.ok) {
                if (__DEV__) console.warn('[EventDetail] inscription refusée', res.status, json.error)
                /* 409 : plus de place dans cette catégorie (une place par inscription : le serveur dit toujours « 0 »). */
                if (res.status === 409) throw new Error(t('Il ne reste plus de place pour ce billet.'))
                throw new Error(res.status >= 500
                    ? t('Le service ne répond pas pour le moment. Réessayez dans quelques minutes.')
                    : t('L’inscription n’a pas pu être enregistrée. Réessayez dans quelques minutes.'))
            }

            /* Montant à payer : celui du serveur, sinon on n'ouvre pas le paiement. */
            const montantServeur = Number(json.amount)
            const montantConnu = Number.isFinite(montantServeur) && montantServeur > 0
            const ouvrirPaiement = (id: string, billet: 'standard' | 'vip') => {
                if (!montantConnu) {
                    toast(t('Montant indisponible'), t('Le montant de votre billet n’a pas pu être confirmé. Réessayez dans quelques minutes.'), 'warning')
                    return
                }
                setPendingRegistration({ id, amount: Math.round(montantServeur), ticket: billet })
                setShowKkiapay(true)
            }

            /* L'etat vient du PAIEMENT, jamais d'une supposition.
               Ce code forcait `status: 'confirmed'` des que le serveur repondait
               « exists » — donc une place JAMAIS REGLEE s'affichait « Vous etes
               inscrit — billet envoye par email ». Le serveur renvoie pourtant
               `payment_status` : on le lit. */
            const brut = (json.registration || {}) as {
                id?: string; status?: string; ticket_type?: string; payment_status?: string
            }
            const regle = brut.payment_status
                ? brut.payment_status === 'completed'
                : brut.status === 'confirmed'
            const reg = brut.id
                ? {
                    id: brut.id,
                    status: regle ? 'confirmed' : 'pending_payment',
                    ticket_type: brut.ticket_type || ticket,
                }
                : null

            setRegistration(reg)

            if (json.exists) {
                /* Deja inscrit ET deja paye : rien a faire, on le dit.
                   Deja inscrit mais NON paye : c'est une place abandonnee en
                   cours de reglement. On repartait ici avec un simple
                   avertissement, sans aucun moyen de payer — la personne etait
                   bloquee pour de bon. On rouvre le paiement sur l'inscription
                   EXISTANTE (le serveur la confirmera par PATCH). */
                if (regle) {
                    toast(t('Déjà inscrit'), t('Vous êtes déjà inscrit à cet événement.'), 'warning')
                    return
                }
                if (reg?.id && !isFreeTicket) {
                    /* Le serveur renvoie le montant de la formule DEJA inscrite,
                       pas celle sélectionnée à l'écran. Montant absent : pas de paiement. */
                    ouvrirPaiement(reg.id, reg.ticket_type === 'vip' ? 'vip' : 'standard')
                    return
                }
                toast(t('Paiement à finaliser'), t('Votre place vous attend : reprenez le règlement.'), 'warning')
                return
            }

            if (isFreeTicket) {
                toast(
                    t('Inscription confirmée'),
                    t('Votre place est réservée pour « {eventTitle} ».\n\nUn e-mail de confirmation vous sera envoyé.').replace('{eventTitle}', event.title),
                    'success',
                )
                return
            }

            if (reg?.id) ouvrirPaiement(reg.id, ticket)
        } catch (e: unknown) {
            /* Jamais de message réseau brut (anglais) à l'écran. */
            const msg = e instanceof Error && !/network|fetch|abort|timeout|failed/i.test(e.message) ? e.message : t('Vérifiez votre connexion puis réessayez.')
            toast(t('Inscription impossible'), msg)
        } finally {
            setLoading(false)
        }
    }

    /* Le widget a rendu une transaction : verrou sur CE billet, puis le serveur la vérifie et émet le billet. */
    const surTransaction = async (txId: string) => {
        setShowKkiapay(false)
        const reg = pendingRegistration
        if (!reg) return
        setPendingRegistration(null)
        const issue = await conclure({ order_id: reg.id, transaction_id: txId, service: `${t('Billet')} : ${event.title}` })
        if (issue.etat === 'paye') {
            setRegistration({ id: reg.id, status: 'confirmed', ticket_type: reg.ticket })
            toast(
                t('Paiement confirmé'),
                t('Votre place pour « {eventTitle} » est réservée. Un e-mail de confirmation vous sera envoyé.').replace('{eventTitle}', event.title),
                'success',
            )
            return
        }
        /* En attente ou à régulariser : le bloc de la barre le dit déjà. */
        if (issue.etat === 'nouvel_essai' || issue.phrase) {
            const vu = issueAffichee(issue, txId)
            toast(t(vu.titre ?? 'Paiement non confirmé'), `${vu.phrases.map(x => t(x)).join(' ')} ${t('Référence')} : ${txId || reg.id}`, 'warning')
        }
    }

    const formuleChoisie = !hasVip || choix !== null
    const passe = new Date(event.start_date).getTime() < Date.now()
    /* Prix AFFICHÉ dans une seule devise, celle de l'événement (TTC), partout sur la fiche. Le montant
       encaissé est celui du serveur, en FCFA, montré dans la feuille de paiement. */
    const devise = String(event.currency || 'XOF').toUpperCase()
    const prixFormule = (p: number) => (p === 0 ? t('Gratuit')
        : devise === 'XOF' ? (formaterFcfa(ttcFromHt(p)) ?? '')
        : `${ttcFromHt(p).toLocaleString(localeActuelle())} ${devise === 'EUR' ? '€' : devise}`)
    const libelleAction = isRegistered ? t('Voir mon billet')
        : paiementAFinaliser ? t('Reprendre le paiement')
        : isFreeTicket ? t('Réserver ma place, gratuit')
        : `${t('Réserver ma place')}, ${prixFormule(selectedPrice)}`
    const surAction = () => {
        if (isRegistered) { navigation.navigate('Tickets'); return }
        /* Reprise comprise : le serveur renvoie l'inscription existante ET son montant (POST, `exists`). */
        void handleRegister()
    }
    const bas = { paddingBottom: Math.max(insets.bottom, espace.e3) + espace.e2 }

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Événement')} onRetour={navigation.goBack} />
            <ScrollView contentContainerStyle={{ paddingBottom: hauteurBarre + espace.e4 }} showsVerticalScrollIndicator={false}>
                {event.cover_image ? <Image source={{ uri: event.cover_image }} style={styles.couverture} accessibilityIgnoresInvertColors /> : null}
                <View style={styles.tete}>
                    <Text style={[texte.titre, styles.encre]} accessibilityRole="header">{event.title}</Text>
                    {event.short_description ? <Text style={[texte.corps, styles.gris]}>{event.short_description}</Text> : null}
                </View>

                {registration && !suivi ? (
                    <Section titre={isRegistered ? accueil.titre : t('Paiement à finaliser')}>
                        <Text style={[texte.corps, styles.gris]}>{isRegistered ? accueil.texte : t('Votre place vous attend : reprenez le règlement pour recevoir votre billet.')}</Text>
                    </Section>
                ) : null}

                <Section titre={t('Informations')}>
                    <Groupe>
                        <Ligne type="valeur" titre={t('Date')} valeur={formatDateLong(event.start_date)} />
                        <Ligne
                            type="valeur"
                            titre={t('Heure')}
                            valeur={`${formatTime(event.start_date)}${event.end_date ? ` → ${formatTime(event.end_date)}` : ''}${horsFuseauBenin() ? `, ${t('heure de Cotonou')}` : ''}`}
                            /* La flèche n'est pas lue : « de 18:00 à 22:00 ». */
                            accessibilityLabel={`${t('Heure')} : ${event.end_date ? `${t('de')} ${formatTime(event.start_date)} ${t('à')} ${formatTime(event.end_date)}` : formatTime(event.start_date)}${horsFuseauBenin() ? `, ${t('heure de Cotonou')}` : ''}`}
                        />
                        <Ligne type="valeur" titre={t('Lieu')} valeur={event.address || event.location || '-'} />
                        {event.max_capacity ? <Ligne type="valeur" titre={t('Capacité')} valeur={`${event.max_capacity} ${t('places')}`} /> : null}
                    </Groupe>
                </Section>

                {event.description ? (
                    <Section titre={t('À propos')}>
                        <Text style={[texte.corps, styles.encre]}>{event.description}</Text>
                    </Section>
                ) : null}

                {!registration && !passe && hasVip ? (
                    <Section titre={t('Votre billet')}>
                        <Groupe role="radiogroup" libelle={t('Votre billet')}>
                            <Ligne type="radio" titre={t(LIBELLE_BILLET.standard.long)} valeur={prixFormule(event.price_standard)} coche={choix === 'standard'} onPress={() => setChoix('standard')} />
                            <Ligne type="radio" titre={t(LIBELLE_BILLET.vip.long)} valeur={prixFormule(event.price_vip ?? 0)} coche={choix === 'vip'} onPress={() => setChoix('vip')} />
                        </Groupe>
                    </Section>
                ) : null}
            </ScrollView>

            {/* `key` : sans elle, React recycle une vue de l'écran de chargement et `onLayout` n'est pas rappelé. */}
            <View key="barre" onLayout={e => setHauteurBarre(e.nativeEvent.layout.height)} style={[styles.barre, bas]}>
                {suivi && !isRegistered ? (
                    <BlocPaiementSuivi suivi={suivi} onActualiser={relire} enCours={enCours} />
                ) : passe && !registration ? (
                    <Text style={[texte.sous, styles.gris, styles.centre]}>{t('Cet événement est passé.')}</Text>
                ) : (
                    <Bouton
                        libelle={libelleAction}
                        plein
                        chargement={loading}
                        desactive={!registration && !formuleChoisie}
                        raison={!registration && !formuleChoisie ? t('Choisissez un billet pour continuer.') : undefined}
                        onPress={surAction}
                    />
                )}
            </View>

            <KkiapayModal
                visible={showKkiapay && !!pendingRegistration}
                amount={String(pendingRegistration?.amount ?? 0)}
                serviceName={`${event.title} : ${t(LIBELLE_BILLET[pendingRegistration?.ticket ?? ticket].court)}`}
                onClose={() => setShowKkiapay(false)}
                onTransaction={surTransaction}
                data={JSON.stringify({ registration_id: pendingRegistration?.id, type: 'billet' })}
                cible={cible}
                referenceSuivi={pendingRegistration?.id}
                onCancel={(initie) => {
                    if (!initie) return
                    setPendingRegistration(null)
                    rafraichir()
                }}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    couverture: { height: 200, marginHorizontal: espace.marge, borderRadius: rayons.tuile, backgroundColor: couleurs.surfaceVariante },
    tete: { paddingHorizontal: espace.marge, paddingTop: espace.e4, gap: espace.e2 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    centre: { textAlign: 'center' },
    barre: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: espace.marge, paddingTop: espace.e3, backgroundColor: couleurs.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: couleurs.filet },
})
