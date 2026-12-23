/* Rendez-vous (ge-rendez-vous.html) : liste À venir / Passés, demande par la feuille canon (FeuilleRdvService).
   Un rendez-vous EN ATTENTE propose « Ajouter au calendrier » (fichier .ics partagé au système),
   « Modifier » (annule puis rouvre le sélecteur) et « Annuler ce rendez-vous » en texte rouge discret.
   Annulation par le SERVEUR (PATCH /api/rdv/[id]) ; création par POST /api/rendez-vous (FeuilleRdvService). */
import React, { useCallback, useEffect, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { Bouton } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { FeuilleRdvService } from '../../components/g/FeuilleRdvService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { authHeaders } from '../../config/api'
import { couleurs, espace, texte } from '../../config/theme'
import { localeActuelle, dateLongue } from '../../lib/dates'
import { confirm, toast } from '../../lib/feedback'
import { fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { type RdvStatut } from '../../lib/statuts'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* Correspondances rdv_requests (partagé avec le site) et affichage mobile. */
const RDV_TYPE_TO_APPT: Record<string, 'video' | 'phone' | 'in_person'> = { visio: 'video', telephone: 'phone', presentiel: 'in_person' }
const RDV_STATUT_TO_APPT: Record<string, 'confirmed' | 'pending' | 'cancelled' | 'completed'> = {
    en_attente: 'pending', confirme: 'confirmed', confirmed: 'confirmed', annule: 'cancelled', cancelled: 'cancelled', termine: 'completed', completed: 'completed',
}
const TYPES = { video: 'Visioconférence', phone: 'Appel téléphonique', in_person: 'En présentiel' } as const
const STATUTS: Record<Appointment['status'], { etat: EtatStatut; libelle: string }> = {
    confirmed: { etat: 'fait', libelle: 'Confirmé' },
    pending: { etat: 'attente', libelle: 'En attente de confirmation' },
    cancelled: { etat: 'erreur', libelle: 'Annulé' },
    completed: { etat: 'avenir', libelle: 'Terminé' },
}

type Nav = NativeStackNavigationProp<RootStackParamList, 'Appointments'>

interface Appointment {
    id: string
    scheduled_at: string | null
    type: 'video' | 'phone' | 'in_person'
    status: 'confirmed' | 'pending' | 'cancelled' | 'completed'
    notes?: string
}

const ics = (a: Appointment, titre: string) => {
    const d = new Date(a.scheduled_at as string)
    const p = (n: number) => String(n).padStart(2, '0')
    const stamp = (x: Date) => `${x.getFullYear()}${p(x.getMonth() + 1)}${p(x.getDate())}T${p(x.getHours())}${p(x.getMinutes())}00`
    const fin = new Date(d.getTime() + 30 * 60000)
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Retour Gagnant Benin//FR', 'BEGIN:VEVENT', `UID:rdv-${a.id}@retourgagnantbenin.bj`,
        `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(d)}`, `DTEND:${stamp(fin)}`, `SUMMARY:${titre}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
}

export default function AppointmentsScreen({ navigation, route }: { navigation: Nav; route?: { params?: { openRequest?: boolean; serviceLabel?: string } } }) {
    /* Arrivée depuis une fiche service : on ouvre la demande, le service en contexte (lecture seule). */
    const openRequest = route?.params?.openRequest
    const serviceLabel = route?.params?.serviceLabel
    const { profile } = useAuth()
    const { t } = useLang()
    const insets = useSafeAreaInsets()

    const cle = cleDuClient(profile?.id, 'rendez-vous')
    const [appointments, setAppointments] = useState<Appointment[]>(() => etatMemorise<Appointment[]>(cle, []))
    const [loading, setLoading] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [refreshing, setRefreshing] = useState(false)
    const [feuille, setFeuille] = useState(false)
    const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
    /* « Modifier » : l'ancien rendez-vous n'est annulé qu'APRÈS l'enregistrement du nouveau créneau. */
    const [remplace, setRemplace] = useState<string | null>(null)
    useEffect(() => { if (openRequest) setFeuille(true) }, [openRequest])

    const fetchAppointments = useCallback(async (options?: { ignorerCache?: boolean }) => {
        if (!profile) { setLoading(false); return }
        const r = await avecMemoire<Appointment[]>(cle, async () => {
            /* Source unifiée avec le site : rdv_requests. E-mail en minuscules (la règle RLS compare lower(client_email)). */
            const email = String(profile.email || '').trim().toLowerCase()
            const criteres = [`client_id.eq.${profile.id}`]
            if (email) criteres.push(`client_email.ilike.${email}`)
            const { data, error } = await supabase.from('rdv_requests')
                .select('id, date, heure, type, motif, notes, statut, created_at')
                .or(criteres.join(',')).order('created_at', { ascending: false }).limit(30)
            /* Erreur : on lève pour garder la liste affichée au lieu de l'écraser par une liste vide. */
            if (error) throw new Error(error.message)
            return (data || []).map((row: Record<string, unknown>) => {
                const date = row.date as string | null
                /* `heure` est une colonne `time` rendue en « HH:MM:SS ». */
                const brute = String(row.heure || '')
                const heure = /^\d{2}:\d{2}/.test(brute) ? brute.slice(0, 5) : '09:00'
                const rawNotes = String(row.notes || '')
                const msg = rawNotes.includes('Message:') ? rawNotes.split('Message:')[1].trim() : rawNotes
                return {
                    id: String(row.id),
                    scheduled_at: date ? `${date}T${heure}:00` : null,
                    type: RDV_TYPE_TO_APPT[String(row.type)] || 'phone',
                    status: RDV_STATUT_TO_APPT[String(row.statut)] || 'pending',
                    notes: msg || String(row.motif || ''),
                } satisfies Appointment
            })
        }, liste => setAppointments(liste), { ignorerCache: options?.ignorerCache })
        setErreur(!r.ok && !aEnMemoire(cle))
        setLoading(false)
    }, [profile, cle])
    useEffect(() => { void fetchAppointments() }, [fetchAppointments])

    const maintenant = new Date()
    const upcoming = appointments.filter(a => (!a.scheduled_at || new Date(a.scheduled_at) >= maintenant) && a.status !== 'cancelled' && a.status !== 'completed')
    const past = appointments.filter(a => (a.scheduled_at && new Date(a.scheduled_at) < maintenant) || a.status === 'cancelled' || a.status === 'completed')
    const affiches = tab === 'upcoming' ? upcoming : past

    /* Annulation par le SERVEUR : il vérifie que le RDV est à ce client et encore à venir. */
    const annulerRdv = async (id: string): Promise<boolean> => {
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/rdv/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify({ statut: 'annule' satisfies RdvStatut }),
                timeoutMs: 15000,
            })
            const reponse = await res.json().catch(() => ({})) as { error?: string; code?: string }
            if (!res.ok) {
                if (__DEV__) console.warn('[RDV] annulation', res.status, reponse.error)
                /* 403 de phraseRefus = phrase de paiement : sans objet pour un rendez-vous. */
                toast(t('Erreur'), t(phraseRefus(res.status === 403 ? 0 : res.status, reponse.code) ?? 'L’annulation a échoué. Réessayez.'))
                return false
            }
        } catch (e) {
            if (__DEV__) console.warn('[RDV] annulation', e)
            toast(t('Erreur'), t('L’annulation a échoué. Réessayez.'))
            return false
        }
        setAppointments(prev => prev.map(a => a.id === id ? { ...a, status: 'cancelled' } : a))
        return true
    }

    const demanderAnnulation = (a: Appointment) => {
        confirm({
            title: a.scheduled_at ? t('Annuler le rendez-vous du {quand} ?', { quand: quand(a.scheduled_at) }) : t('Annuler ce rendez-vous ?'),
            message: t('Le créneau sera libéré. Vous pourrez en demander un autre.'),
            confirmLabel: t('Annuler le rendez-vous'),
            cancelLabel: t('Garder'),
            destructive: true,
            onConfirm: async () => { if (await annulerRdv(a.id)) toast(t('Rendez-vous annulé'), undefined, 'success') },
        })
    }
    const modifier = (id: string) => { setRemplace(id); setFeuille(true) }

    const ajouterAuCalendrier = async (a: Appointment) => {
        if (!a.scheduled_at) return
        try {
            const fichier = `${FileSystem.cacheDirectory}rendez-vous-${a.id}.ics`
            await FileSystem.writeAsStringAsync(fichier, ics(a, `${t('Rendez-vous')} Retour Gagnant Bénin`))
            if (!(await Sharing.isAvailableAsync())) { toast(t('Partage indisponible'), t('Votre téléphone ne propose pas de partage de fichier.')); return }
            await Sharing.shareAsync(fichier, { mimeType: 'text/calendar', dialogTitle: t('Ajouter au calendrier'), UTI: 'public.calendar-event' })
        } catch { toast(t('Erreur'), t('Impossible de préparer l’événement. Réessayez.')) }
    }

    const quand = (iso: string | null) => {
        if (!iso) return t('Date à confirmer')
        const d = new Date(iso)
        return `${dateLongue(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${d.toLocaleTimeString(localeActuelle(), { hour: '2-digit', minute: '2-digit' })}`
    }

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Rendez-vous')} onRetour={navigation.goBack} actions={<Bouton libelle={t('Demander')} variante="texte" onPress={() => setFeuille(true)} />} />
            {loading ? (
                <View style={styles.marges}><SqueletteListe n={3} /></View>
            ) : erreur ? (
                <EtatErreur phrase={t('Vos rendez-vous ne se chargent pas pour le moment.')} onReessayer={() => { setLoading(true); void fetchAppointments({ ignorerCache: true }) }} />
            ) : (
                <ScrollView
                    contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchAppointments({ ignorerCache: true }); setRefreshing(false) }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                >
                    <View style={styles.marges}>
                        <Segmente libelle={t('Période')} segments={[{ cle: 'upcoming', libelle: t('À venir') }, { cle: 'past', libelle: t('Passés') }]} valeur={tab} onChange={setTab} />
                    </View>
                    {affiches.length === 0 ? (
                        <EtatVide
                            picto="calendrier"
                            titre={tab === 'upcoming' ? t('Aucun rendez-vous à venir') : t('Aucun rendez-vous passé')}
                            phrase={tab === 'upcoming' ? t('Un conseiller confirme votre rendez-vous sous 24 h.') : undefined}
                            action={tab === 'upcoming' ? t('Demander un rendez-vous') : undefined}
                            onAction={tab === 'upcoming' ? () => setFeuille(true) : undefined}
                        />
                    ) : affiches.map(a => {
                        const s = STATUTS[a.status]
                        const modifiable = tab === 'upcoming' && (a.status === 'pending' || a.status === 'confirmed')
                        return (
                            <Section key={a.id}>
                                <Groupe>
                                    {[
                                        <Ligne
                                            key="rdv"
                                            type="valeur"
                                            titre={quand(a.scheduled_at)}
                                            sous={[t(TYPES[a.type]), a.notes].filter(Boolean).join(', ')}
                                        />,
                                        <Ligne key="statut" type="valeur" titre={t('Statut')} droite={<Statut etat={s.etat} libelle={t(s.libelle)} />} />,
                                        ...(modifiable ? [
                                            <Ligne key="cal" titre={t('Ajouter au calendrier')} picto="calendrier" onPress={() => void ajouterAuCalendrier(a)} />,
                                            <Ligne key="mod" titre={t('Modifier')} picto="stylo" onPress={() => modifier(a.id)} />,
                                        ] : []),
                                    ]}
                                </Groupe>
                                {modifiable ? (
                                    <Pressable onPress={() => demanderAnnulation(a)} accessibilityRole="button" style={styles.annuler}>
                                        <Text style={[texte.bouton, styles.rouge]}>{t('Annuler ce rendez-vous')}</Text>
                                    </Pressable>
                                ) : null}
                            </Section>
                        )
                    })}
                    {tab === 'upcoming' && affiches.length > 0 ? (
                        <Text style={[texte.note, styles.pied]}>{t('Un conseiller confirme votre rendez-vous sous 24 h.')}</Text>
                    ) : null}
                </ScrollView>
            )}

            <FeuilleRdvService
                visible={feuille}
                onFermer={() => { setFeuille(false); setRemplace(null); void fetchAppointments({ ignorerCache: true }) }}
                onEnvoye={remplace ? async () => { await annulerRdv(remplace) } : undefined}
                service={serviceLabel || 'Consultation'}
                contexte={serviceLabel}
                ouvrirDossier={!!serviceLabel}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e2 },
    annuler: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: espace.e1 },
    rouge: { color: couleurs.erreurTexte },
    pied: { color: couleurs.texte2, marginHorizontal: espace.marge, marginTop: espace.e5 },
})
