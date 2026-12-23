/* Mes billets : billets d'événement et passes de séjour (g-pass.html, ge-evenements.html).
   · L'écran s'ouvre sur le segment qui a du contenu ; Billets / Séjours restent des filtres d'affichage.
   · Le pass s'ouvre en plein écran (composant canon Pass). Billet : QR SIGNÉ par le serveur
     (`qr_data`), gardé avec la liste et tracé ici sans réseau ; à défaut, image du serveur. Séjour : QR du voyageur lu dans le
     justificatif. Un billet déjà scanné devient « Passé · scanné », sans action verte.
   · Partager = le fichier du billet (image) préparé par le serveur ; hors ligne, la liste et les
     billets déjà vus restent lisibles (mémoire). Reprise d'un paiement abandonné : fiche de l'événement. */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Modal, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { Statut } from '../../components/g/Badge'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Pass } from '../../components/g/Pass'
import { Segmente } from '../../components/g/Segmente'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, texte } from '../../config/theme'
import { LIBELLE_BILLET } from '../../lib/billets'
import { lireEvenements } from '../../lib/db/depots'
import { dateBenin, heureBenin } from '../../lib/dates'
import { choose, toast } from '../../lib/feedback'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { conclurePaiement, issueAffichee, lirePaiementSuivi, paiementsSuivis, relirePaiementSuivi } from '../../lib/paiement-suivi'
import { BlocPaiementSuivi } from '../../components/g/BlocPaiementSuivi'
import {
    envoyerReservation, jourCourt, lireJustificatif, lireMesReservations, montant,
    type Commande, type Justificatif, type ReservationClient,
} from '../../lib/sejours'
import KkiapayModal from '../../components/KkiapayModal'
import { Bouton } from '../../components/g/Bouton'
import { usePaymentSettings } from '../../contexts/PaymentSettingsContext'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { allerOnglet } from '../../navigation/aller'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

interface TicketItem {
    registration_id: string; event_id: string; event_title: string; event_date: string | null
    event_location: string | null; ticket_type: string; payment_status: string
    ticket_code: string | null; qr_data?: string | null; is_used: boolean; used_at: string | null
}
type Segment = 'billets' | 'sejours'
type Props = NativeStackScreenProps<RootStackParamList, 'Tickets'>

const dateLongue = (iso: string | null) => {
    if (!iso) return ''
    return dateBenin(iso, { day: 'numeric', month: 'long', year: 'numeric' })
}

export default function TicketsScreen({ navigation, route }: Props) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { profile } = useAuth()

    const cleBillets = cleDuClient(profile?.id, 'billets')
    const cleSejours = cleDuClient(profile?.id, 'sejours')
    const [tickets, setTickets] = useState<TicketItem[]>(() => etatMemorise<TicketItem[]>(cleBillets, []))
    const [sejours, setSejours] = useState<ReservationClient[]>(() => etatMemorise<ReservationClient[]>(cleSejours, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cleBillets) && !aEnMemoire(cleSejours))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)
    /* `segment` : ouverture sur Séjours depuis la fin d'une réservation de séjour. */
    const [choix, setChoix] = useState<Segment | null>(route?.params?.segment ?? null)
    const [billet, setBillet] = useState<TicketItem | null>(null)
    const [justificatif, setJustificatif] = useState<Justificatif | null>(null)
    const [voyageur, setVoyageur] = useState<number | null>(null)
    const [occupe, setOccupe] = useState('')
    /* Paiements en vérification (lib/paiement-suivi, MMKV par compte) : relus au serveur à chaque chargement. */
    const [, setVersionSuivi] = useState(0)
    const suiviSejour = (code: string) => lirePaiementSuivi(profile?.id, `sejour:${code}`)
    const suiviBillet = (eventId: string) => lirePaiementSuivi(profile?.id, `billet:${eventId}`)

    const charger = useCallback(async () => {
        /* Billets déjà émis : affichés tout de suite, même hors ligne (c'est le moment où l'on en a besoin). */
        const [b, s] = await Promise.allSettled([
            avecMemoire<TicketItem[]>(cleBillets, async () => {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/events/tickets`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
                /* 401 / 500 : lever. Une liste vide effacerait les billets gardés en mémoire. */
                if (!res.ok) throw new Error(`HTTP ${res.status}`)
                const json = await res.json().catch(() => ({}))
                return Array.isArray(json.tickets) ? json.tickets : []
            }, v => setTickets(v)),
            avecMemoire<ReservationClient[]>(cleSejours, lireMesReservations, v => setSejours(v), { fraicheurMs: 0 }),
        ])
        setErreur(b.status === 'rejected' && s.status === 'rejected' && !aEnMemoire(cleBillets) && !aEnMemoire(cleSejours))
        setChargement(false)
        setRafraichit(false)
        const suivis = paiementsSuivis(profile?.id).filter(p => /^(sejour|billet):/.test(p.cible))
        const issues = await Promise.all(suivis.map(p => relirePaiementSuivi(profile?.id, p.cible)))
        setVersionSuivi(n => n + 1)
        /* Encaissé depuis : les listes lues au-dessus datent d'avant, la feuille ouverte aussi. */
        if (issues.some(i => i?.etat === 'paye')) { setDetail(null); void charger() }
    }, [cleBillets, cleSejours, profile?.id])

    /* Un seul appel à l'ouverture (le focus initial compte), puis un à chaque retour sur l'écran. */
    useFocusEffect(useCallback(() => { if (profile) void charger(); else setChargement(false) }, [profile, charger]))

    /* Ouverture directe d'un billet (`route.params.ouvrir`). */
    const codeAOuvrir = route?.params?.ouvrir
    const dejaOuvert = useRef(false)
    useEffect(() => {
        if (!codeAOuvrir || dejaOuvert.current) return
        const trouve = tickets.find(x => x.ticket_code === codeAOuvrir)
        if (trouve) { dejaOuvert.current = true; setBillet(trouve) }
    }, [codeAOuvrir, tickets])

    /* Segment Séjours = toutes les réservations du compte (ancien écran MesSejours, carte G n° 33, fusionné ici) :
       payée = pass ; en attente de règlement = « À régler » (montant du serveur), réglée dans la feuille ci-dessous. */
    const segment: Segment = choix ?? (tickets.length > 0 || sejours.length === 0 ? 'billets' : 'sejours')
    const { kkiapayEnabled } = usePaymentSettings()
    const [detail, setDetail] = useState<ReservationClient | null>(null)
    const [commande, setCommande] = useState<Commande | null>(null)
    const [payer, setPayer] = useState(false)
    const [message, setMessage] = useState('')
    const aRegler = (r: ReservationClient) => r.statut !== 'payee' && r.paiement_possible && !r.expiree
    const datesSejour = (r: ReservationClient) => r.date_arrivee && r.date_depart
        ? `${jourCourt(r.date_arrivee)} – ${jourCourt(r.date_depart)}`
        : r.journees.length ? r.journees.map(jourCourt).join(', ') : r.code
    const statutSejour = (r: ReservationClient): { etat: 'fait' | 'attente' | 'erreur'; libelle: string } =>
        r.statut === 'payee' ? { etat: 'fait', libelle: t('Payé') }
            : suiviSejour(r.code) ? { etat: 'attente', libelle: suiviSejour(r.code)?.etat === 'a_regulariser' ? t('Paiement reçu') : t('En vérification') }
            : aRegler(r) ? { etat: 'attente', libelle: t('À régler') }
                : r.statut === 'annulee' || r.expiree ? { etat: 'erreur', libelle: r.expiree ? t('Délai dépassé') : t(r.statut_libelle) }
                    : { etat: 'attente', libelle: t(r.statut_libelle) }

    /* Règlement d'une réservation en attente : la commande est relue par le serveur (relance par code),
       montant et devise du serveur ; hors FCFA, pas de paiement dans l'app. */
    const reglerReservation = async (r: ReservationClient) => {
        if (!r.occasion || occupe || suiviSejour(r.code)) return
        setOccupe(r.code); setMessage('')
        try {
            const res = await envoyerReservation(r.occasion.slug, true, { code: r.code })
            if (!res.ok) { setMessage(t(res.erreur)); if (res.statut === 410) void charger(); return }
            const c = res.valeur.commande
            if (!c || c.currency !== 'XOF') { setMessage(t('Aucun moyen de paiement en ligne n’est ouvert. Contactez l’équipe.')); return }
            setDetail(null)
            setCommande(c)
            setPayer(true)
        } catch {
            setMessage(t('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
        } finally { setOccupe('') }
    }
    /* Après le succès du widget : jamais d'annulation ; verify, puis « en vérification » tant que le serveur n'a pas tranché. */
    const confirmerReglement = async (transactionId: string) => {
        if (!commande) return
        setOccupe(commande.code)
        const issue = await conclurePaiement(profile?.id, {
            cible: `sejour:${commande.code}`, order_id: commande.order_id, transaction_id: transactionId, service: `${t('Séjour')} (${commande.code})`,
        })
        setOccupe('')
        setVersionSuivi(n => n + 1)
        setMessage(issue.etat === 'paye'
            ? t('Paiement confirmé. Votre justificatif arrive par e-mail.')
            : issueAffichee(issue, transactionId).phrases.map(x => t(x)).join(' '))
        void charger()
    }
    const echeance = (iso: string) => dateBenin(iso, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

    /* Partager = un FICHIER produit par le serveur (image pour un message, PDF pour imprimer), pas un lien. */
    const choisirFormat = (ti: TicketItem) => choose({
        title: t('Partager le billet'),
        cancelLabel: t('Annuler'),
        options: [
            { label: t('Image, à envoyer par message'), onPress: () => partager(ti, 'image') },
            { label: t('PDF, à imprimer'), onPress: () => partager(ti, 'pdf') },
        ],
    })
    const partager = async (ti: TicketItem, format: 'image' | 'pdf') => {
        if (!ti.ticket_code || occupe) return
        setOccupe(ti.ticket_code)
        try {
            const cible = `${FileSystem.cacheDirectory}billet-${ti.ticket_code}.${format === 'pdf' ? 'pdf' : 'png'}`
            const { status } = await FileSystem.downloadAsync(`${API_BASE}/api/tickets/${encodeURIComponent(ti.ticket_code)}?format=${format}`, cible, { headers: { ...(await authHeaders()) } })
            if (status !== 200) throw new Error(`HTTP ${status}`)
            if (!(await Sharing.isAvailableAsync())) { toast(t('Partage indisponible'), t('Votre téléphone ne propose pas de partage de fichier.')); return }
            await Sharing.shareAsync(cible, { mimeType: format === 'pdf' ? 'application/pdf' : 'image/png', dialogTitle: t('Mon billet'), UTI: format === 'pdf' ? 'com.adobe.pdf' : 'public.png' })
        } catch {
            toast(t('Fichier non créé'), t('Votre code reste valable. Réessayez dans un instant.'))
        } finally { setOccupe('') }
    }

    /* Paiement abandonné : on ramène sur la fiche de l'événement, où le paiement repart. */
    const reprendrePaiement = async (item: TicketItem) => {
        try {
            const locaux = await lireEvenements<Record<string, unknown>>()
            const trouve = locaux.find(e => String(e.id) === item.event_id)
            if (trouve) { navigation.navigate('EventDetail', { event: trouve }); return }
            const r = await fetchWithTimeout(`${API_BASE}/api/mobile/events`, { timeoutMs: 9000, headers: { ...(await authHeaders()) } })
            const d = await r.json().catch(() => ({}))
            const dist = (d?.events || []).find((e: Record<string, unknown>) => String(e.id) === item.event_id)
            if (dist) navigation.navigate('EventDetail', { event: dist })
            else toast(t('Événement indisponible'), t('Il n’est plus proposé à l’inscription.'))
        } catch { toast(t('Connexion interrompue'), t('Réessayez dans un instant.')) }
    }

    const ouvrirSejour = async (r: ReservationClient) => {
        if (occupe) return
        setOccupe(r.code)
        const res = await avecMemoire<Justificatif>(cleDuClient(profile?.id, `sejour-${r.code}`), () => lireJustificatif(r.code), v => { setJustificatif(v); setVoyageur(v.passes.length > 1 ? null : 0) }, { fraicheurMs: 0 })
        setOccupe('')
        if (!res.ok) toast(t('Justificatifs indisponibles.'), t('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
    }

    const fermerSejour = () => { setJustificatif(null); setVoyageur(null) }
    /* Un pass est une fenêtre plein écran (Modal) : si un autre écran passe devant (notification, lien),
       il se retire, sinon il resterait posé au-dessus de l'écran suivant. */
    useEffect(() => navigation.addListener('blur', () => { setBillet(null); setJustificatif(null); setVoyageur(null); setDetail(null) }), [navigation])
    const porteur = `${profile?.prenom ?? ''} ${profile?.nom ?? ''}`.trim()
    const suiviDetail = detail ? suiviSejour(detail.code) : null

    const ligneBillet = (ti: TicketItem) => {
        const emis = !!ti.ticket_code
        const rembourse = ti.payment_status === 'refunded' && !emis
        const attente = ti.payment_status !== 'completed' && !emis && !rembourse
        /* Payé, confirmation en cours : la fiche de l'événement montre la référence, sans reprise de paiement. */
        const enVerification = attente && !!suiviBillet(ti.event_id)
        const statut = ti.is_used ? { etat: 'avenir' as const, libelle: t('Passé') }
            : emis ? { etat: 'fait' as const, libelle: t('Valide') }
            : rembourse ? { etat: 'erreur' as const, libelle: t('Remboursé') }
            : enVerification ? { etat: 'attente' as const, libelle: t('En vérification') }
            : { etat: 'attente' as const, libelle: t('Paiement en attente') }
        return (
            <Ligne
                key={ti.registration_id}
                titre={ti.event_title}
                sous={[dateLongue(ti.event_date), t(ti.ticket_type === 'vip' ? LIBELLE_BILLET.vip.long : LIBELLE_BILLET.standard.long)].filter(Boolean).join(', ')}
                droite={<Statut etat={statut.etat} libelle={statut.libelle} />}
                onPress={emis ? () => setBillet(ti) : attente ? () => void reprendrePaiement(ti) : undefined}
                type={emis || attente ? 'lien' : 'valeur'}
                accessibilityLabel={`${ti.event_title}, ${statut.libelle}`}
            />
        )
    }

    const passeBillet = (() => {
        if (!billet) return null
        const d = billet.event_date ? new Date(billet.event_date) : null
        const date = d && !isNaN(d.getTime())
            ? { jour: dateBenin(d, { day: 'numeric' }), mois: dateBenin(d, { month: 'long' }), heure: heureBenin(d) }
            : undefined
        return (
            <Pass
                type="billet"
                titre={billet.event_title}
                lieu={billet.event_location || ''}
                date={date}
                champs={[
                    { libelle: t('Billet'), valeur: t(billet.ticket_type === 'vip' ? LIBELLE_BILLET.vip.long : LIBELLE_BILLET.standard.long) },
                    ...(porteur ? [{ libelle: t('Porteur'), valeur: porteur }] : []),
                ]}
                code={billet.ticket_code ?? undefined}
                qr={billet.qr_data ?? undefined}
                qrUri={billet.ticket_code && !billet.qr_data ? `${API_BASE}/api/tickets/${encodeURIComponent(billet.ticket_code)}?format=png` : undefined}
                etat={billet.is_used ? 'passe' : 'valide'}
                aide={t('Présentez ce code à l’entrée. Il ne sert qu’une fois.')}
                onFermer={() => setBillet(null)}
                onPartager={billet.is_used ? undefined : () => choisirFormat(billet)}
            />
        )
    })()

    const passeSejour = (() => {
        const j = justificatif
        if (!j || voyageur === null) return null
        const p = j.passes[voyageur]
        return (
            <Pass
                type="sejour"
                titre={j.evenement.titre}
                lieu={j.evenement.lieu}
                voyageur={{ rang: voyageur + 1, total: Math.max(1, j.passes.length) }}
                champs={[
                    ...(j.date_arrivee ? [{ libelle: t('Arrivée'), valeur: jourCourt(j.date_arrivee) }] : []),
                    ...(j.date_depart ? [{ libelle: t('Départ'), valeur: jourCourt(j.date_depart) }] : []),
                    ...(j.logement ? [{ libelle: t('Appartement'), valeur: j.logement.type }] : []),
                ]}
                code={p?.contenu}
                aide={j.code}
                etat={p ? 'valide' : 'attente'}
                onFermer={fermerSejour}
            />
        )
    })()

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Mes billets')} onRetour={navigation.goBack} />
            {chargement ? (
                <View style={styles.marges}><SqueletteListe n={3} /></View>
            ) : erreur ? (
                <EtatErreur phrase={t('Vos billets ne se chargent pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
            ) : (
                <ScrollView
                    contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}
                    refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                >
                    <View style={styles.marges}>
                        <Segmente
                            libelle={t('Type de pass')}
                            segments={[{ cle: 'billets', libelle: t('Billets') }, { cle: 'sejours', libelle: t('Séjours') }]}
                            valeur={segment}
                            onChange={setChoix}
                        />
                    </View>
                    {segment === 'billets' ? (
                        tickets.length === 0 ? (
                            <EtatVide picto="ticket" titre={t('Aucun billet pour le moment')} phrase={t('Vos billets apparaissent ici dès qu’une place est réservée.')} action={t('Voir les événements')} onAction={() => allerOnglet(navigation, 'Events')} />
                        ) : (
                            <Section>
                                <Groupe>{tickets.map(ligneBillet)}</Groupe>
                            </Section>
                        )
                    ) : sejours.length === 0 ? (
                        <EtatVide picto="valise" titre={t('Pas encore de pass')} phrase={t('Votre pass apparaîtra ici après la réservation.')} action={t('Voir les séjours')} onAction={() => allerOnglet(navigation, 'Events')} />
                    ) : (
                        <>
                            {message ? <Text style={[texte.sous, styles.message]} accessibilityRole="alert">{message}</Text> : null}
                            <Section>
                                <Groupe>
                                    {sejours.map(r => {
                                        const s = statutSejour(r)
                                        const titre = r.occasion?.titre ?? t('Séjour')
                                        const sous = aRegler(r) ? `${datesSejour(r)}, ${montant(r.montant_total, r.devise)}` : datesSejour(r)
                                        return (
                                            <Ligne
                                                key={r.code}
                                                titre={titre}
                                                sous={sous}
                                                droite={<Statut etat={s.etat} libelle={s.libelle} />}
                                                onPress={() => (r.statut === 'payee' ? void ouvrirSejour(r) : setDetail(r))}
                                                desactive={occupe === r.code}
                                                accessibilityLabel={`${titre}, ${sous}, ${s.libelle}`}
                                            />
                                        )
                                    })}
                                </Groupe>
                            </Section>
                        </>
                    )}
                </ScrollView>
            )}

            <Modal visible={!!billet} animationType="slide" onRequestClose={() => setBillet(null)}>{passeBillet}</Modal>

            {/* Plusieurs voyageurs : on choisit d'abord le pass à présenter. */}
            <Feuille visible={!!justificatif && voyageur === null} onFermer={fermerSejour} titre={t('Quel voyageur ?')} crans={['moyen']}>
                <Groupe>
                    {(justificatif?.passes ?? []).map((p, i) => (
                        <Ligne key={p.passager} titre={`${t('Voyageur')} ${i + 1} ${t('sur')} ${justificatif?.passes.length}`} onPress={() => setVoyageur(i)} />
                    ))}
                </Groupe>
            </Feuille>
            <Modal visible={!!justificatif && voyageur !== null} animationType="slide" onRequestClose={fermerSejour}>{passeSejour}</Modal>

            {/* Réservation de séjour pas encore réglée : détail et règlement, dans une feuille (ex-MesSejours). */}
            <Feuille visible={!!detail && !payer} onFermer={() => setDetail(null)} titre={detail?.occasion?.titre ?? t('Séjour')} sousTitre={detail?.code} crans={['moyen']}>
                {detail ? (
                    <>
                        <Groupe>
                            {[
                                ...(detail.date_arrivee && detail.date_depart ? [<Ligne key="d" type="valeur" titre={t('Dates')} valeur={datesSejour(detail)} />] : []),
                                ...(detail.logement ? [<Ligne key="l" type="valeur" titre={t('Appartement')} valeur={`${detail.logement.type}, ${detail.logement.site}`} />] : []),
                                ...detail.options.map(o => <Ligne key={`${o.libelle}-${o.circuit ?? ''}`} type="valeur" titre={o.libelle} valeur={montant(o.total, detail.devise)} />),
                                <Ligne key="v" type="valeur" titre={t('Voyageurs')} valeur={String(detail.personnes)} />,
                                <Ligne key="t" type="valeur" titre={t('Total')} valeur={montant(detail.montant_total, detail.devise)} />,
                            ]}
                        </Groupe>
                        {detail.echeance && !detail.expiree && !suiviDetail ? (
                            <Text style={[texte.note, styles.aide]}>{t('À payer avant le {date}. Passé ce délai, les places sont libérées.', { date: echeance(detail.echeance) })}</Text>
                        ) : null}
                        {suiviDetail ? (
                            <View style={styles.action}>
                                <BlocPaiementSuivi suivi={suiviDetail} onActualiser={charger} />
                            </View>
                        ) : aRegler(detail) ? (
                            kkiapayEnabled && detail.devise === 'XOF' ? (
                                <View style={styles.action}>
                                    <Bouton libelle={t('Régler {montant}', { montant: montant(detail.montant_total, detail.devise) })} plein chargement={occupe === detail.code} onPress={() => void reglerReservation(detail)} />
                                </View>
                            ) : (
                                <Text style={[texte.note, styles.aide]}>{t('Aucun moyen de paiement en ligne n’est ouvert. Contactez l’équipe.')}</Text>
                            )
                        ) : null}
                    </>
                ) : null}
            </Feuille>

            {commande ? (
                <KkiapayModal
                    visible={payer}
                    amount={String(Math.round(commande.amount))}
                    serviceName={`${t('Séjour')} (${commande.code})`}
                    reference={commande.code}
                    orderId={commande.order_id}
                    cible={`sejour:${commande.code}`}
                    onClose={() => setPayer(false)}
                    onTransaction={confirmerReglement}
                    onCancel={(initie) => { if (initie) setVersionSuivi(n => n + 1) }}
                />
            ) : null}
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e2 },
    message: { color: couleurs.actionTexte, marginHorizontal: espace.marge, marginTop: espace.e3 },
    aide: { color: couleurs.texte2, marginTop: espace.e3 },
    action: { marginTop: espace.e4 },
})
