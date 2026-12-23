/* Notifications (ge-notifications.html) : interrupteur des notifications push, filtre Toutes / Non lues,
   liste groupée. Chaque notification mène à l'écran qu'elle annonce. Lecture, temps réel et jeton push :
   logique inchangée. Composants canon : Entete, Liste, Segmente, Etats. */
import React, { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import * as Notifications from 'expo-notifications'
import Constants from 'expo-constants'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { couleurs, espace, texte } from '../../config/theme'
import { dateLongue } from '../../lib/dates'
import { lireNotifications, enregistrerNotifications } from '../../lib/db/depots'
import { confirm, toast } from '../../lib/feedback'
import { aEnMemoire, cleDuClient, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { ecrire, supprimer } from '../../lib/stockage'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import type { MainTabParamList } from '../../navigation/MainTabNavigator'
import { CLE_PUSH_DESACTIVE } from '../../utils/pushToken'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Notifications'>

interface AppNotification {
    id: string; title: string; body: string
    type: 'dossier' | 'message' | 'payment' | 'appointment' | 'event' | 'system'
    is_read: boolean; created_at: string
}

/* Où mène chaque notification. Un type absent d'ici reste simplement lu.
   `onglet: true` : destination de la barre d'onglets, rejointe par allerOnglet. */
const DESTINATIONS: Record<string, { ecran: string; onglet?: boolean; params?: Record<string, string> }> = {
    proposition: { ecran: 'MesPropositions' },
    /* Seul émetteur de « devis » : la signature d'une proposition de séjour. */
    devis: { ecran: 'MesPropositions' },
    /* L'équipe vient d'affecter un arbre au client (/api/genealogie/affecter). */
    genealogie: { ecran: 'Genealogie' },
    dossier: { ecran: 'Dossier', onglet: true },
    service: { ecran: 'Dossier', onglet: true },
    event: { ecran: 'Tickets' },
    commande: { ecran: 'Orders' },
    order: { ecran: 'Orders' },
    facture: { ecran: 'Invoices' },
    rdv: { ecran: 'Appointments' },
    /* Types réellement écrits en base : /api/rdv/reply → 'rendez-vous', l'écran RDV → 'appointment'. */
    'rendez-vous': { ecran: 'Appointments' },
    appointment: { ecran: 'Appointments' },
    message: { ecran: 'Messages', onglet: true },
    /* Règlement : Factures et devis, segment « Réglées » (carte-g n° 44, Payments fusionné). */
    payment: { ecran: 'Invoices', params: { segment: 'reglees' } },
}

export default function NotificationsScreen({ navigation }: { navigation: Nav }) {
    const { profile, updateProfile } = useAuth()
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const cleAffichage = cleDuClient(profile?.id, 'notifications-affichage')
    const [notifications, setNotifications] = useState<AppNotification[]>(() => etatMemorise<AppNotification[]>(cleAffichage, []))
    const [loading, setLoading] = useState(() => !aEnMemoire(cleAffichage))
    const [refreshing, setRefreshing] = useState(false)
    const [pushEnabled, setPushEnabled] = useState(false)
    const [registeringPush, setRegisteringPush] = useState(false)
    const [filter, setFilter] = useState<'all' | 'unread'>('all')

    const fetchNotifications = useCallback(async () => {
        if (!profile) return
        /* Base locale d'abord : la cloche a toujours quelque chose à montrer. */
        try {
            const locales = await lireNotifications<AppNotification>(profile.id)
            if (locales.length > 0) { setNotifications(locales); setLoading(false) }
        } catch { /* confort seulement */ }
        try {
            const { data, error } = await supabase
                .from('notifications')
                .select('id, title, body, message, type, is_read, created_at')
                .eq('user_id', profile.id)
                .order('created_at', { ascending: false })
                .limit(50)
            /* Erreur (session expirée, réseau) : on GARDE ce qui est affiché. */
            if (error) throw error
            /* La table porte `body` ET `message` : le texte prend l'un ou l'autre, jamais null. */
            const liste = ((data || []) as Array<AppNotification & { message?: string | null }>).map(n => ({
                ...n, title: n.title || '', body: n.body || n.message || '',
            })) as AppNotification[]
            setNotifications(liste)
            ecrireMemoire(cleAffichage, liste)
            void enregistrerNotifications(profile.id, liste as unknown as Array<Record<string, unknown>>)
        } catch { /* on garde l'affichage */ } finally { setLoading(false) }
    }, [profile, cleAffichage])

    const checkPushStatus = useCallback(async () => {
        const { status } = await Notifications.getPermissionsAsync()
        setPushEnabled(status === 'granted' && !!profile?.push_token)
    }, [profile])

    useEffect(() => { void fetchNotifications(); void checkPushStatus() }, [fetchNotifications, checkPushStatus])

    /* Temps réel : nom de canal UNIQUE par abonnement (supabase.channel(nom) renvoie l'instance existante). */
    useEffect(() => {
        if (!profile?.id) return
        const channel = supabase
            .channel(`notifications-${profile.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, payload => {
                const n = payload.new as AppNotification
                setNotifications(prev => (prev.some(p => p.id === n.id) ? prev : [n, ...prev]))
            })
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [profile?.id])

    const handleTogglePush = async () => {
        if (!pushEnabled) {
            setRegisteringPush(true)
            try {
                const { status: existing } = await Notifications.getPermissionsAsync()
                let finalStatus = existing
                if (existing !== 'granted') finalStatus = (await Notifications.requestPermissionsAsync()).status
                if (finalStatus !== 'granted') {
                    toast(t('Permission refusée'), t('Activez les notifications dans les paramètres de votre appareil pour recevoir des alertes.'))
                    return
                }
                const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
                if (!projectId) {
                    if (__DEV__) console.warn('[Notifications] projectId EAS absent de app.json')
                    toast(t('Notifications indisponibles'), t('Les notifications ne peuvent pas être activées sur cette version de l’application.'))
                    return
                }
                const tokenData = await Notifications.getExpoPushTokenAsync({ projectId })
                const { error } = await updateProfile({ push_token: tokenData.data })
                if (error) throw error
                supprimer(CLE_PUSH_DESACTIVE)
                setPushEnabled(true)
                toast(t('Notifications activées'), t('Vous recevrez désormais des alertes pour vos dossiers et messages.'))
            } catch (e: unknown) {
                if (__DEV__) console.warn('[Notifications] activation', e)
                toast(t('Erreur'), t('Les notifications n’ont pas pu être activées. Vérifiez votre connexion, puis réessayez.'))
            } finally { setRegisteringPush(false) }
        } else {
            confirm({
                title: t('Désactiver les notifications'),
                message: t("Vous ne recevrez plus d’alertes push. Vous pourrez les réactiver à tout moment."),
                confirmLabel: t('Désactiver'),
                cancelLabel: t('Annuler'),
                destructive: true,
                onConfirm: async () => {
                    /* `undefined` devient `null` : le jeton est réellement effacé en base. */
                    const { error } = await updateProfile({ push_token: undefined })
                    if (error) {
                        if (__DEV__) console.warn('[Notifications] push', error.message)
                        toast(t('Réglage impossible'), t('Vérifiez votre connexion puis réessayez.'))
                        return
                    }
                    ecrire(CLE_PUSH_DESACTIVE, 'true')
                    setPushEnabled(false)
                },
            })
        }
    }

    const markAsRead = async (id: string) => {
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
        const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id)
        if (error) setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: false } : n))
    }

    const markAllRead = async () => {
        if (!profile) return
        const avant = notifications
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
        const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', profile.id).eq('is_read', false)
        if (error) { setNotifications(avant); toast(t('Erreur'), t('Impossible de marquer les notifications comme lues.')) }
    }

    const ouvrir = (n: AppNotification) => {
        void Haptics.selectionAsync()
        void markAsRead(n.id)
        /* Une notification qui annonce quelque chose doit y MENER. */
        const dest = DESTINATIONS[n.type]
        if (!dest) return
        if (dest.onglet) allerOnglet(navigation, dest.ecran as keyof MainTabParamList)
        else (navigation as unknown as { navigate: (r: string, p?: Record<string, string>) => void }).navigate(dest.ecran, dest.params)
    }

    const unreadCount = notifications.filter(n => !n.is_read).length
    const visibles = filter === 'unread' ? notifications.filter(n => !n.is_read) : notifications
    const quand = (iso: string) => {
        const d = new Date(iso)
        const diff = Math.floor((Date.now() - d.getTime()) / 1000)
        if (diff < 60) return t("À l’instant")
        if (diff < 3600) return `${Math.floor(diff / 60)} min`
        if (diff < 86400) return `${Math.floor(diff / 3600)} h`
        return dateLongue(d, { day: 'numeric', month: 'long' })
    }

    return (
        <View style={styles.ecran}>
            <Entete
                mode="poussee"
                titre={t('Notifications')}
                onRetour={navigation.goBack}
                actions={unreadCount > 0 ? <Bouton libelle={t('Tout lire')} variante="texte" onPress={() => void markAllRead()} /> : undefined}
            />
            <ScrollView
                contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}
                showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchNotifications(); setRefreshing(false) }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <Section>
                    <Groupe>
                        <Ligne
                            type="interrupteur"
                            titre={t('Recevoir les alertes')}
                            sous={t('Pour vos dossiers et vos messages')}
                            coche={pushEnabled}
                            desactive={registeringPush}
                            onPress={() => void handleTogglePush()}
                        />
                    </Groupe>
                </Section>

                <View style={styles.filtre}>
                    <Segmente
                        libelle={t('Filtre')}
                        segments={[{ cle: 'all', libelle: t('Toutes') }, { cle: 'unread', libelle: unreadCount > 0 ? `${t('Non lues')} (${unreadCount})` : t('Non lues') }]}
                        valeur={filter}
                        onChange={setFilter}
                    />
                </View>

                {loading ? (
                    <View style={styles.marges}><SqueletteListe n={4} /></View>
                ) : visibles.length === 0 ? (
                    <EtatVide
                        picto="cloche"
                        titre={filter === 'unread' ? t('Tout est lu') : t('Aucune notification')}
                        phrase={filter === 'unread' ? t('Vous n’avez aucune notification non lue.') : t('Les nouveautés de vos démarches, messages et rendez-vous apparaîtront ici.')}
                    />
                ) : (
                    <Section>
                        <Groupe>
                            {visibles.map(n => (
                                <Ligne
                                    key={n.id}
                                    titre={n.title}
                                    sous={n.body || undefined}
                                    droite={(
                                        <View style={styles.recue}>
                                            <Text style={[texte.note, styles.gris]}>{quand(n.created_at)}</Text>
                                            {!n.is_read ? <View style={styles.pastille} /> : null}
                                        </View>
                                    )}
                                    onPress={() => ouvrir(n)}
                                    accessibilityLabel={`${!n.is_read ? `${t('Non lue')}. ` : ''}${n.title}. ${n.body}. ${quand(n.created_at)}`}
                                />
                            ))}
                        </Groupe>
                    </Section>
                )}
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    filtre: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    recue: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: espace.e2, paddingTop: espace.e1 },
    gris: { color: couleurs.texte2 },
    pastille: { width: 10, height: 10, borderRadius: 5, backgroundColor: couleurs.erreur },
})
