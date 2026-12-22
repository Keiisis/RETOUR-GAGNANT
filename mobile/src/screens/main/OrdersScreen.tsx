/* Mes commandes (carte-g n° 41, ge-commandes.html) : pile Recherche → Boutique. Liste native à
   contrôle segmenté (Toutes, En cours, Livrées : état d'affichage), une ligne par commande avec
   date, total et état en forme + mot. Tirer vers le bas rafraîchit. La commande porte son suivi :
   plus de recherche par code saisi à la main. Vide : « Vos commandes apparaîtront ici. » */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Statut } from '../../components/g/Badge'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace } from '../../config/theme'
import { type Commande, dateJour, estEnCours, estLivree, statutCommande, titreCommande } from '../../lib/commandes'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { formaterFcfa } from '../../lib/montant'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Orders'>
type Filtre = 'toutes' | 'encours' | 'livrees'

export default function OrdersScreen({ navigation }: { navigation: Nav }) {
    const { t } = useLang()
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'commandes')
    const [commandes, setCommandes] = useState<Commande[]>(() => etatMemorise<Commande[]>(cle, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)
    const [filtre, setFiltre] = useState<Filtre>('toutes')

    const charger = useCallback(async () => {
        if (!profile) { setChargement(false); return }
        const r = await avecMemoire<Commande[]>(cle, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/orders`, { timeoutMs: 10000, headers: { ...(await authHeaders()) } })
            /* Réponse en erreur : lever, sinon une liste vide écraserait la mémoire. */
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json().catch(() => ({}))
            return Array.isArray(data.orders) ? data.orders as Commande[] : []
        }, liste => setCommandes(liste))
        setErreur(!r.ok)
        setChargement(false)
        setRafraichit(false)
    }, [profile, cle])
    useEffect(() => { void charger() }, [charger])

    const visibles = useMemo(() => (
        filtre === 'encours' ? commandes.filter(estEnCours) : filtre === 'livrees' ? commandes.filter(estLivree) : commandes
    ), [commandes, filtre])

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Mes commandes')} onRetour={navigation.goBack} />
            {chargement ? (
                <View style={styles.marges}><SqueletteListe n={3} /></View>
            ) : erreur && commandes.length === 0 ? (
                <EtatErreur phrase={t('Vos commandes ne se chargent pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
            ) : commandes.length === 0 ? (
                <EtatVide picto="sac" titre={t('Aucune commande')} phrase={t('Vos commandes apparaîtront ici.')} action={t('Visiter la boutique')} onAction={() => navigation.navigate('Boutique')} />
            ) : (
                <ScrollView
                    contentContainerStyle={{ paddingBottom: espace.e8 }}
                    refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                >
                    <View style={styles.marges}>
                        <Segmente
                            libelle={t('Filtrer les commandes')}
                            segments={[{ cle: 'toutes', libelle: t('Toutes') }, { cle: 'encours', libelle: t('En cours') }, { cle: 'livrees', libelle: t('Livrées') }]}
                            valeur={filtre}
                            onChange={setFiltre}
                        />
                    </View>
                    {visibles.length === 0 ? (
                        <EtatVide picto="sac" titre={filtre === 'encours' ? t('Aucune commande en cours') : t('Aucune commande livrée')} />
                    ) : (
                        <Section>
                            <Groupe>
                                {visibles.map(c => {
                                    const s = statutCommande(c, t)
                                    const total = formaterFcfa(c.amount)
                                    return (
                                        <Ligne
                                            key={c.id}
                                            picto="sac"
                                            titre={titreCommande(c, t)}
                                            sous={[dateJour(c.created_at), total].filter(Boolean).join(' · ')}
                                            droite={<Statut etat={s.etat} libelle={s.libelle} />}
                                            accessibilityLabel={`${titreCommande(c, t)}, ${dateJour(c.created_at)}${total ? `, ${total}` : ''}, ${s.libelle}`}
                                            onPress={() => navigation.navigate('OrderDetail', { orderId: c.id })}
                                        />
                                    )
                                })}
                            </Groupe>
                        </Section>
                    )}
                </ScrollView>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e2 },
})
