/* Racine de l'onglet Séjours : la réservation en grande carte photo, puis le séjour sur mesure et Mes billets
   (les réservations y vivent, segment Séjours), puis les événements, « À venir » et « Passés ».
   Une section sans événement ne s'affiche pas. */
import React, { useCallback, useEffect, useState } from 'react'
import { Image, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Appui } from '../../components/g/Appui'
import { Statut } from '../../components/g/Badge'
import { EcranRacine } from '../../components/g/EcranRacine'
import { SqueletteListe } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { dateBenin, localeActuelle } from '../../lib/dates'
import { enregistrerEvenements, lireEvenements } from '../../lib/db/depots'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, cleDuClient, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { ttcFromHt } from '../../lib/tax'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

export interface AppEvent {
    id: string
    title: string
    short_description?: string
    description?: string
    start_date: string
    end_date?: string
    location: string
    address?: string
    price_standard: number
    price_vip?: number
    currency: string
    max_capacity?: number
    is_featured: boolean
    cover_image?: string
    status: string
    category?: string
    my_registration?: { id: string; status: string; ticket_type: string } | null
}

interface Props { navigation: { navigate: (r: string, p?: object) => void } }

type Inscriptions = Record<string, NonNullable<AppEvent['my_registration']>>

/* L'agenda est PUBLIC (mémoire et base partagées par tous les comptes du téléphone) ; l'inscription est
   PERSONNELLE : elle est retirée avant écriture et gardée sous la clé du compte (cleDuClient). Sans cela,
   le compte suivant voyait « Inscrit » sur les billets du précédent. */
const sansInscription = (liste: AppEvent[]) => liste.map(e => ({ ...e, my_registration: null }))
const avecInscriptions = (liste: AppEvent[], ins: Inscriptions) => liste.map(e => ({ ...e, my_registration: ins[e.id] ?? null }))

const dateCourte = (iso: string) =>
    dateBenin(iso, { day: 'numeric', month: 'long', year: 'numeric' })

export default function EventsScreen({ navigation }: Props) {
    const { profile } = useAuth()
    const { t } = useLang()
    const cleInscriptions = cleDuClient(profile?.id, 'evenements-inscriptions')
    const [events, setEvents] = useState<AppEvent[]>(() => avecInscriptions(
        etatMemorise<AppEvent[]>('evenements-affichage', []),
        profile?.id ? etatMemorise<Inscriptions>(cleInscriptions, {}) : {},
    ))
    const [chargement, setChargement] = useState(() => !aEnMemoire('evenements-affichage'))
    const [rafraichit, setRafraichit] = useState(false)

    const charger = useCallback(async () => {
        /* Base locale d'abord : l'agenda s'affiche sans attendre le réseau. */
        try {
            const locaux = await lireEvenements<AppEvent>()
            const ins = profile?.id ? etatMemorise<Inscriptions>(cleInscriptions, {}) : {}
            if (locaux.length > 0) { setEvents(avecInscriptions(locaux, ins)); setChargement(false) }
        } catch { /* confort seulement */ }
        try {
            /* Le serveur lit l'identité du JETON (anti-IDOR) : sans en-tête, `my_registration` revient nul. */
            const r = await fetchWithTimeout(`${API_BASE}/api/mobile/events`, {
                timeoutMs: 10000,
                headers: profile?.id ? { ...(await authHeaders()) } : undefined,
            })
            /* Réponse en erreur : on garde l'agenda local au lieu de le vider. */
            if (!r.ok) throw new Error(`HTTP ${r.status}`)
            const json = JSON.parse(await r.text()) as { events?: AppEvent[] }
            if (!Array.isArray(json.events)) throw new Error('Réponse sans événements')
            setEvents(profile?.id ? json.events : sansInscription(json.events))
            const publics = sansInscription(json.events)
            ecrireMemoire('evenements-affichage', publics)
            void enregistrerEvenements(publics as unknown as Array<Record<string, unknown>>)
            if (profile?.id) {
                const ins: Inscriptions = {}
                for (const e of json.events) if (e.my_registration) ins[e.id] = e.my_registration
                ecrireMemoire(cleInscriptions, ins)
            }
        } catch (err) {
            if (__DEV__) console.warn('[Events] fetch error:', err)
        } finally {
            setChargement(false)
            setRafraichit(false)
        }
    }, [profile?.id, cleInscriptions])
    useEffect(() => { void charger() }, [charger])

    const maintenant = Date.now()
    const aVenir = events.filter(e => new Date(e.start_date).getTime() >= maintenant)
    const passes = events.filter(e => new Date(e.start_date).getTime() < maintenant)

    const ligne = (e: AppEvent) => {
        const prix = e.price_standard === 0 ? t('Gratuit') : `${ttcFromHt(e.price_standard).toLocaleString(localeActuelle())} ${e.currency}`
        return (
            <Ligne
                key={e.id}
                titre={e.title}
                sous={[dateCourte(e.start_date), e.location].filter(Boolean).join(', ')}
                valeur={e.my_registration?.status === 'confirmed' ? undefined : prix}
                droite={e.my_registration?.status === 'confirmed' ? <Statut etat="fait" libelle={t('Inscrit')} /> : undefined}
                onPress={() => navigation.navigate('EventDetail', { event: e })}
                accessibilityLabel={`${e.title}, ${dateCourte(e.start_date)}`}
            />
        )
    }

    return (
            <EcranRacine
                titre={t('Séjours')}
                actions={<ActionsRacine />}
                basPage={espace.e10}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <Appui
                    onPress={() => navigation.navigate('Sejours')}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('Réserver un séjour')}. ${t('Séjours et navettes')}`}
                    style={styles.carte}
                >
                    <Image source={require('../../../assets/images/sejour-zangbeto.jpg')} style={styles.photo} resizeMode="cover" accessible={false} />
                    <View style={styles.carteTexte}>
                        <Text style={[texte.titreFort, styles.surNuit]}>{t('Réserver un séjour')}</Text>
                        <Text style={[texte.sous, styles.pale]}>{t('Séjours et navettes')}</Text>
                    </View>
                </Appui>
                <Section>
                    <Groupe>
                        <Ligne titre={t('Séjour sur mesure')} sous={t('Recevoir une proposition')} picto="stylo" onPress={() => navigation.navigate('SejourRequest')} />
                        <Ligne titre={t('Mes billets')} sous={t('Événements, séjours et navettes')} picto="qr" onPress={() => navigation.navigate('Tickets')} />
                    </Groupe>
                </Section>

                {chargement ? (
                    <View style={styles.marges}><SqueletteListe n={3} /></View>
                ) : (
                    <>
                        {aVenir.length > 0 ? (
                            <Section titre={t('À venir')}>
                                <Groupe>{aVenir.map(ligne)}</Groupe>
                            </Section>
                        ) : null}
                        {passes.length > 0 ? (
                            <Section titre={t('Passés')}>
                                <Groupe>{passes.map(ligne)}</Groupe>
                            </Section>
                        ) : null}
                    </>
                )}
            </EcranRacine>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e5 },
    carte: { marginHorizontal: espace.marge, borderRadius: rayons.carte, overflow: 'hidden', backgroundColor: couleurs.emblemeFond },
    photo: { width: '100%', height: 184 },
    carteTexte: { paddingHorizontal: espace.e5, paddingVertical: espace.e4, gap: espace.e1 },
    surNuit: { color: couleurs.surEncre },
    pale: { color: couleurs.surEncre2 },
})
