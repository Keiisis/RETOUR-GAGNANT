/* Mes propositions : propositions de séjour reçues dans l'application. Le serveur rattache la
   proposition au client (identifiant, ou e-mail du profil en repli) ; la lecture, le choix des
   prestations, la signature et le règlement se font dans PropositionDetail. Composants canon. */
import React, { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace } from '../../config/theme'
import { localeActuelle, dateLongue } from '../../lib/dates'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { formaterFcfa } from '../../lib/montant'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Etat = 'nouvelle' | 'vue' | 'signee' | 'payee'

interface Proposition {
    id: string; secret_key: string; destination: string | null; start_date: string | null; end_date: string | null
    total_amount: number | null; currency: string | null; status: string | null; etat: Etat
    sent_at: string | null; signed_at: string | null; created_at: string
}

const ETATS: Record<Etat, { etat: EtatStatut; libelle: string }> = {
    nouvelle: { etat: 'attente', libelle: 'Nouvelle' },
    vue: { etat: 'avenir', libelle: 'Consultée' },
    signee: { etat: 'fait', libelle: 'Signée' },
    payee: { etat: 'fait', libelle: 'Réglée' },
}

const dateFr = (iso: string | null) => {
    if (!iso) return ''
    try { return dateLongue(new Date(iso), { day: 'numeric', month: 'long', year: 'numeric' }) } catch { return '' }
}

const montant = (v: number | null, devise: string | null) => {
    if (!v || v <= 0) return null
    if (!devise || devise === 'XOF') return formaterFcfa(Math.round(v))
    return `${new Intl.NumberFormat(localeActuelle()).format(Math.round(v))} ${devise}`
}

export default function MesPropositionsScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList, 'MesPropositions'> }) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { profile } = useAuth()

    const cle = cleDuClient(profile?.id, 'propositions')
    const [items, setItems] = useState<Proposition[]>(() => etatMemorise<Proposition[]>(cle, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)

    const charger = useCallback(async () => {
        const r = await avecMemoire<Proposition[]>(cle, async () => {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/proposals`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
            /* 401 / 500 : lever, sinon une liste VIDE remplacerait la mémoire. */
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const json = await res.json().catch(() => ({}))
            return Array.isArray(json.proposals) ? json.proposals : []
        }, liste => setItems(liste))
        setErreur(!r.ok && !aEnMemoire(cle))
        setChargement(false)
        setRafraichit(false)
    }, [cle])

    /* Une proposition peut arriver, être signée ou réglée pendant que l'écran vit : on relit à chaque
       focus. Un seul appel à l'ouverture (le focus initial compte). */
    useFocusEffect(useCallback(() => { if (profile) void charger(); else setChargement(false) }, [profile, charger]))

    /* Un brouillon de l'agence n'est pas encore une proposition : il s'affiche « En préparation » dans Démarches. */
    const visibles = items.filter(p => p.status !== 'draft')
    const periode = (p: Proposition) => (p.start_date && p.end_date
        ? t('du {du} au {au}', { du: dateFr(p.start_date), au: dateFr(p.end_date) })
        : dateFr(p.start_date))

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Mes propositions')} onRetour={navigation.goBack} />
            {chargement ? (
                <View style={styles.marges}><SqueletteListe n={3} /></View>
            ) : erreur ? (
                <EtatErreur phrase={t('Vos propositions ne se chargent pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
            ) : (
                <ScrollView
                    contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}
                    refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                >
                    {visibles.length === 0 ? (
                        <EtatVide picto="valise" titre={t('Aucune proposition pour le moment')} phrase={t('Votre proposition de voyage apparaîtra ici dès que l’équipe l’aura préparée.')} />
                    ) : (
                        <Section>
                            <Groupe>
                                {visibles.map(p => {
                                    /* La route ne dit « payee » que si la proposition est AUSSI signée : un séjour réglé par lien sans signature resterait « Nouvelle ». */
                                    const e = ETATS[p.status === 'paid' ? 'payee' : p.etat] ?? ETATS.nouvelle
                                    const prix = montant(p.total_amount, p.currency)
                                    return (
                                        <Ligne
                                            key={p.id}
                                            titre={p.destination || t('Proposition de séjour')}
                                            sous={[periode(p), prix].filter(Boolean).join(', ')}
                                            droite={<Statut etat={e.etat} libelle={t(e.libelle)} />}
                                            onPress={() => navigation.navigate('PropositionDetail', { proposalId: p.id })}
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
    marges: { marginHorizontal: espace.marge },
})
