/* Suivi d'une commande (carte-g n° 42, ge-commandes.html écran 2) : phrase d'état, référence,
   jalons verticaux (Commandée, En préparation, Expédiée, Livrée), passages notés par l'équipe
   (« Historique du colis »), récapitulatif libellé / valeur, destinataire et adresse,
   aide en ligne simple. Le code de suivi n'apparaît que si le transporteur en a fourni un
   (copiable, « Suivre en ligne ») : rien d'inventé. */
import React, { useEffect, useState } from 'react'
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import { Statut } from '../../components/g/Badge'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, SqueletteListe } from '../../components/g/Etats'
import { type Jalon, Jalons } from '../../components/g/Jalons'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, texte } from '../../config/theme'
import { nomPiece } from '../../lib/boutique'
import { type Commande, dateJour, PAIEMENT_CLOS, statutCommande } from '../../lib/commandes'
import { toast } from '../../lib/feedback'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { formaterFcfa } from '../../lib/montant'
import { referenceAffichee } from '../../lib/reference'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Nav = NativeStackNavigationProp<RootStackParamList, 'OrderDetail'>
type Route = RouteProp<RootStackParamList, 'OrderDetail'>
interface Evenement { id: number; status: string; label: string; description: string | null; location: string | null; created_at: string }
interface Suivi { order: Commande | null; events: Evenement[] }

/* Étape de suivi : en attente et en préparation = « En préparation » en cours ; en transit = expédiée. */
const NIVEAU: Record<string, number> = { pending: 1, preparing: 1, shipped: 2, in_transit: 2, delivered: 3 }

export default function OrderDetailScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const { orderId, trackingCode } = route.params
    const { t } = useLang()
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, `commande:${orderId}`)
    const [suivi, setSuivi] = useState<Suivi | null>(() => etatMemorise<Suivi | null>(cle, null))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [essai, setEssai] = useState(0)

    useEffect(() => {
        /* Code de suivi : route publique `?tracking=` ; sinon `?order_id=` réservé au propriétaire (anti-IDOR côté serveur). */
        const parCode = async (): Promise<Suivi | null> => {
            if (!trackingCode) return null
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/orders?tracking=${encodeURIComponent(trackingCode)}`, { timeoutMs: 10000 })
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json().catch(() => ({}))
            return data.found && data.order ? { order: data.order, events: data.events || [] } : null
        }
        let vivant = true
        ;(async () => {
            const r = await avecMemoire<Suivi>(cle, async () => {
                if (!profile?.id) return parCode()
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/orders?order_id=${encodeURIComponent(orderId)}`, { timeoutMs: 10000, headers: { ...(await authHeaders()) } })
                const data = await res.json().catch(() => ({}))
                if (data.order) return { order: data.order, events: data.events || [] }
                return parCode()
            }, v => { if (vivant) setSuivi(v) })
            if (!vivant) return
            setErreur(!r.ok)
            setChargement(false)
        })()
        return () => { vivant = false }
    }, [orderId, trackingCode, profile?.id, cle, essai])

    const c = suivi?.order ?? null
    const entete = <Entete mode="poussee" titre={t('Commande')} onRetour={navigation.goBack} />

    if (chargement) return <View style={styles.ecran}>{entete}<View style={styles.marges}><SqueletteListe n={4} /></View></View>
    if (!c) {
        return (
            <View style={styles.ecran}>
                {entete}
                <EtatErreur
                    titre={erreur ? undefined : t('Commande introuvable')}
                    phrase={erreur ? t('Cette commande ne se charge pas pour le moment.') : t('Elle n’est plus disponible sur ce compte.')}
                    onReessayer={() => { setChargement(true); setEssai(n => n + 1) }}
                />
            </View>
        )
    }

    const statut = statutCommande(c, t)
    const clos = !!PAIEMENT_CLOS[c.payment_status]
    const niveau = NIVEAU[c.shipping_status || 'pending'] ?? 1
    const evt = (st: string) => suivi?.events.find(e => e.status === st)?.created_at ?? null
    const etat = (i: number): Jalon['etat'] => (i < niveau || (i === niveau && niveau === 3) ? 'fait' : i === niveau ? 'encours' : 'avenir')
    const jalons: Jalon[] = [
        { titre: t('Commandée'), detail: dateJour(c.created_at), etat: etat(0) },
        { titre: t('En préparation'), detail: dateJour(evt('preparing')), etat: etat(1) },
        { titre: t('Expédiée'), detail: dateJour(c.shipped_at ?? evt('shipped')), etat: etat(2) },
        { titre: t('Livrée'), detail: dateJour(c.delivered_at ?? evt('delivered')), etat: etat(3) },
    ]
    const phrase = clos ? statut.libelle
        : c.shipping_status === 'delivered' ? t('Votre colis a été livré')
            : c.shipping_status === 'shipped' || c.shipping_status === 'in_transit' ? t('Votre colis est en route')
                : t('Votre commande est en préparation')
    const items = c.cart_items ?? []
    /* Frais de livraison = total payé moins les pièces (seulement quand tous les prix unitaires sont connus). */
    const prixPieces = items.every(i => (i.unit_price ?? i.price) != null) ? items.reduce((n, i) => n + (i.unit_price ?? i.price ?? 0) * i.quantity, 0) : null
    const livraison = c.amount != null && prixPieces != null ? c.amount - prixPieces : 0
    /* Passages saisis par l'équipe : seulement ceux qui disent plus que le jalon (texte ou lieu). */
    const passages = (suivi?.events ?? []).filter(e => e.description || e.location)
    const adresse = [c.shipping_address, [c.shipping_postal, c.shipping_city].filter(Boolean).join(' '), c.shipping_country].filter(Boolean).join(', ')

    const copier = async () => {
        if (!c.tracking_code) return
        await Clipboard.setStringAsync(c.tracking_code)
        toast(t('Copié'), t('Le code de suivi a été copié.'))
    }

    return (
        <View style={styles.ecran}>
            {entete}
            <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 }}>
                <View style={styles.tete} accessible accessibilityLabel={`${phrase}. ${statut.libelle}. ${t('Référence')} ${c.id}`}>
                    <Text style={[texte.titreFort, styles.encre]}>{phrase}</Text>
                    <Statut etat={statut.etat} libelle={statut.libelle} />
                    <Text style={[texte.mono, styles.gris]} selectable>{referenceAffichee(c.transaction_id || c.id)}</Text>
                </View>

                {!clos ? <View style={styles.marges}><Jalons jalons={jalons} /></View> : null}

                {c.tracking_code ? (
                    <Section titre={t('Suivi du transporteur')}>
                        <Groupe>
                            <Ligne titre={c.tracking_code} sous={c.tracking_carrier ? `${c.tracking_carrier}, ${t('toucher pour copier')}` : t('Toucher pour copier')} picto="document" onPress={() => void copier()} accessibilityLabel={`${t('Code de suivi')} ${c.tracking_code}, ${t('copier')}`} />
                            {c.tracking_url ? <Ligne titre={t('Suivre en ligne')} picto="sortie" onPress={() => { Linking.openURL(String(c.tracking_url)).catch(() => {}) }} /> : null}
                        </Groupe>
                    </Section>
                ) : null}

                {passages.length ? (
                    <Section titre={t('Historique du colis')}>
                        <Groupe>
                            {passages.map(e => (
                                <Ligne
                                    key={e.id}
                                    type="valeur"
                                    titre={t(e.description || e.label)}
                                    sous={[e.location, dateJour(e.created_at)].filter(Boolean).join(', ')}
                                />
                            ))}
                        </Groupe>
                    </Section>
                ) : null}

                <Section titre={t('Récapitulatif')}>
                    <Groupe>
                        {items.map((it, i) => {
                            const pu = it.unit_price ?? it.price
                            return <Ligne key={`${it.title}-${i}`} type="valeur" titre={nomPiece({ title: it.title })} sous={it.quantity > 1 ? `${t('Quantité')} ${it.quantity}` : undefined} valeur={pu != null ? formaterFcfa(pu * it.quantity) ?? undefined : undefined} />
                        })}
                        {livraison > 0 ? <Ligne type="valeur" titre={t('Livraison')} valeur={formaterFcfa(livraison) ?? undefined} /> : null}
                        <Ligne type="valeur" titre={t('Total payé')} valeur={formaterFcfa(c.amount) ?? t('Prix indisponible')} />
                    </Groupe>
                </Section>

                {adresse || c.customer_name ? (
                    <Section titre={t('Livraison')} pied={c.shipping_notes || undefined}>
                        <Groupe>
                            {c.customer_name ? <Ligne type="valeur" titre={c.customer_name} sous={c.customer_phone || undefined} picto="personne" /> : null}
                            {adresse ? <Ligne type="valeur" titre={adresse} picto="repere" /> : null}
                        </Groupe>
                    </Section>
                ) : null}

                <Section titre={t('Une question sur votre commande ?')}>
                    <Groupe>
                        <Ligne titre={t('Écrire à l’équipe')} picto="bulle" onPress={() => allerOnglet(navigation, 'Messages')} />
                    </Groupe>
                </Section>
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    tete: { paddingHorizontal: espace.marge + 4, paddingTop: espace.e2, gap: espace.e2 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
