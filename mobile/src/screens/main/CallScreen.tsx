/* Appel avec un conseiller (carte-g n° 53, g-appel.html) : plein écran à l'encre, gabarit G8.
   Emblème réel, état écrit (« Appel sortant », « En communication »), durée en chiffres
   tabulaires. Le dossier et le devis restent « sur la table » pendant l'appel : on en parle en
   les voyant, le devis s'ouvre sans raccrocher. Trois commandes de 72 dp dans la zone du pouce,
   état écrit sous chacune (« Micro coupé », « Haut-parleur activé ») ; rouge seulement pour
   « Raccrocher » (convention système des appels).
   Moteur inchangé : ligne `calls` en base, voix en pair-à-pair (lib/call-engine), micro demandé
   AVANT de faire sonner les agents ; build sans WebRTC : bascule sur l'appel téléphonique. */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { RouteProp } from '@react-navigation/native'
import { Bouton } from '../../components/g/Bouton'
import { Picto, type NomPicto } from '../../components/g/Picto'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { basculerHautParleur, demanderMicro, formatDuree, isCallSupported, MobileCallEngine } from '../../lib/call-engine'
import { useCompteurs } from '../../lib/compteurs'
import { cleDocuments, estADevisSigner, type Invoice } from '../../lib/documents-liste'
import { toast } from '../../lib/feedback'
import { etatMemorise } from '../../lib/memoire'
import { ETAPES_MOBILE, MOT_ETAPE, statutDossierMobile } from '../../lib/statuts'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const AGENCE_TEL = '+2290160322121'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Call'>
type Route = RouteProp<RootStackParamList, 'Call'>
type Etat = 'connexion' | 'sonne' | 'actif' | 'termine'
type Canal = ReturnType<typeof supabase.channel>

/* Tous les rejets ne sont pas des Error : react-native-webrtc rejette avec un objet simple. */
function detailErreur(e: unknown): string {
    if (typeof e === 'string' && e) return e
    if (e && typeof e === 'object') {
        const o = e as { message?: unknown; name?: unknown; code?: unknown }
        if (typeof o.message === 'string' && o.message) return o.message
        if (typeof o.name === 'string' && o.name) return o.name
        if (typeof o.code === 'string' && o.code) return o.code
    }
    return 'cause inconnue'
}

export default function CallScreen({ navigation, route }: { navigation: Nav; route: Route }) {
    const insets = useSafeAreaInsets()
    const { profile } = useAuth()
    const { t } = useLang()
    const sujet = route.params?.sujet
    const { dossier, rafraichir } = useCompteurs()
    const [devis] = useState<Invoice | null>(() => etatMemorise<Invoice[]>(cleDocuments(profile?.id), []).find(estADevisSigner) ?? null)

    const [etat, setEtat] = useState<Etat>('connexion')
    const [muet, setMuet] = useState(false)
    const [hautParleur, setHautParleur] = useState(false)
    const [secondes, setSecondes] = useState(0)
    const [agentNom, setAgentNom] = useState<string | null>(null)
    const [message, setMessage] = useState<string | null>(null)
    /* Refus définitif du micro (Android ne redemande plus) : seuls les réglages système aident. */
    const [microBloque, setMicroBloque] = useState(false)
    const moteur = useRef<MobileCallEngine | null>(null)
    const idAppel = useRef<string | null>(null)
    const canal = useRef<Canal | null>(null)

    useEffect(() => { void rafraichir() }, [rafraichir])
    useEffect(() => {
        if (etat !== 'actif') return
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        const id = setInterval(() => setSecondes(s => s + 1), 1000)
        return () => clearInterval(id)
    }, [etat])

    const fermer = useCallback(() => {
        moteur.current?.hangup(); moteur.current = null
        if (canal.current) { void supabase.removeChannel(canal.current); canal.current = null }
    }, [])

    const clore = (id: string) => supabase.from('calls')
        .update({ statut: 'ended', termine_par: 'client', ended_at: new Date().toISOString() })
        .eq('id', id).in('statut', ['ringing', 'active'])

    const raccrocher = useCallback(async (silencieux = false) => {
        const id = idAppel.current
        idAppel.current = null
        fermer()
        setEtat('termine')
        if (id) await clore(id)
        if (!silencieux) navigation.goBack()
    }, [fermer, navigation])

    useEffect(() => {
        let vivant = true
        const lancer = async () => {
            if (!profile?.id) {
                toast(t('Non connecté'), t('Connectez-vous pour appeler un conseiller.'))
                navigation.goBack()
                return
            }
            let disponible = false
            try { disponible = isCallSupported() } catch { disponible = false }
            if (!disponible) {
                toast(t('Appel téléphonique'), t('L’appel dans l’application n’est pas disponible sur cette version. Nous ouvrons votre téléphone.'))
                Linking.openURL(`tel:${AGENCE_TEL}`).catch(() => {})
                navigation.goBack()
                return
            }
            const micro = await demanderMicro({
                titre: t('Autoriser le micro'),
                message: t('RGB a besoin de votre micro pour vous mettre en relation avec un conseiller.'),
                bouton: t('Autoriser'),
                refus: t('Refuser'),
            })
            if (!vivant) return
            if (micro !== 'accorde') {
                setMicroBloque(micro === 'bloque')
                setMessage(micro === 'bloque' ? t('Le micro est bloqué pour RGB. Ouvrez les réglages du téléphone pour l’autoriser.') : t('Autorisez le micro pour appeler.'))
                setEtat('termine')
                return
            }
            let etape: 'ligne' | 'audio' = 'ligne'
            try {
                const nom = `${profile.prenom || ''} ${profile.nom || ''}`.trim() || (profile.email || '')
                const { data: appel, error } = await supabase.from('calls')
                    .insert({ client_id: profile.id, client_nom: nom, client_email: profile.email || '', sujet: sujet || null, statut: 'ringing' })
                    .select().single()
                if (error) throw new Error(error.message)
                if (!vivant) return
                idAppel.current = appel.id
                setEtat('sonne')
                /* Nom unique par abonnement : un nom stable retombe sur un canal déjà souscrit au remontage. */
                canal.current = supabase
                    .channel(`client-appel-${appel.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
                    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${appel.id}` }, (p) => {
                        const ligne = p.new as { statut?: string; agent_nom?: string | null }
                        if (ligne.statut === 'active') { setAgentNom(ligne.agent_nom ?? null); setEtat('actif') }
                        else if (ligne.statut === 'declined') { setMessage(t('Aucun conseiller disponible pour le moment.')); void raccrocher(true) }
                        else if (ligne.statut === 'missed') { setMessage(t('Personne n’a décroché.')); void raccrocher(true) }
                        else if (ligne.statut === 'ended') void raccrocher(true)
                    })
                    .subscribe()
                const m = new MobileCallEngine({ supabase, callId: appel.id, onEnded: (raison) => { setMessage(raison); void raccrocher(true) } })
                moteur.current = m
                etape = 'audio'
                await m.start()
            } catch (e) {
                const cause = detailErreur(e)
                if (__DEV__) console.error(`[appel] échec à l'étape « ${etape} » :`, cause)
                setMessage(/permission|denied|autoris/i.test(cause)
                    ? t('Autorisez le micro pour appeler.')
                    : `${etape === 'ligne' ? t('La ligne n’a pas pu être ouverte.') : t('Le micro ou la connexion audio a échoué.')}\n${cause}`)
                setEtat('termine')
            }
        }
        void lancer()
        return () => {
            vivant = false
            const id = idAppel.current
            idAppel.current = null
            fermer()
            /* Quitter sans raccrocher (retour, application fermée) : l'appel est clos aussi côté serveur. */
            if (id) void clore(id)
        }
    }, [profile?.id]) // l'appel ne se relance qu'avec un autre compte

    const basculerMicro = () => { const s = !muet; setMuet(s); moteur.current?.setMuted(s) }
    const basculerSortie = () => { const s = !hautParleur; setHautParleur(s); basculerHautParleur(s) }

    const titre = etat === 'actif' ? (agentNom || t('Conseiller RGB'))
        : etat === 'sonne' ? t('Nous cherchons un conseiller…')
            : etat === 'connexion' ? t('Connexion…') : t('Appel terminé')
    const statutDossier = dossier ? statutDossierMobile(dossier.status) : null
    const rang = statutDossier && statutDossier !== 'annule' ? ETAPES_MOBILE.indexOf(statutDossier) + 1 : 0

    return (
        <View style={[styles.ecran, { paddingTop: insets.top + espace.e6, paddingBottom: insets.bottom + espace.e6 }]}>
            <StatusBar style="light" />
            <View style={styles.haut} accessible accessibilityLabel={`${etat === 'actif' ? t('En communication') : t('Appel sortant')}, ${titre}${etat === 'actif' ? `, ${secondes} ${t('secondes')}` : ''}`}>
                <View style={styles.embleme}>
                    <Image source={require('../../../assets/images/logo-transparent.png')} style={styles.emblemeImg} accessibilityIgnoresInvertColors />
                </View>
                <Text style={[texte.sous, styles.surEncre2]}>{etat === 'actif' ? t('En communication') : t('Appel sortant')}</Text>
                <Text style={[texte.titreFort, styles.surEncre, styles.centre]} numberOfLines={2}>{titre}</Text>
                {etat === 'actif' ? <Text style={[texte.chiffreJour, styles.surEncre]}>{formatDuree(secondes)}</Text> : null}
                {message ? <Text style={[texte.sous, styles.surEncre2, styles.centre]} accessibilityLiveRegion="polite">{message}</Text> : null}
            </View>

            {dossier || devis ? (
                <View style={styles.table}>
                    <Text style={[texte.note, styles.surEncre3]}>{t('Visible pendant l’appel')}</Text>
                    {dossier ? (
                        <View style={styles.ligneTable} accessible>
                            <Picto name="dossier" size={22} color={couleurs.surEncre2} />
                            <View style={styles.flex}>
                                <Text style={[texte.corpsFort, styles.surEncre]} numberOfLines={1}>{dossier.service_type || t('Démarche')}</Text>
                                {rang > 0 && statutDossier ? <Text style={[texte.sous, styles.surEncre2]}>{t('Étape')} {rang} {t('sur')} {ETAPES_MOBILE.length}, {t(MOT_ETAPE[statutDossier])}</Text> : null}
                            </View>
                        </View>
                    ) : null}
                    {devis ? (
                        <View style={styles.ligneTable}>
                            <Picto name="recu" size={22} color={couleurs.surEncre2} />
                            <View style={styles.flex}>
                                <Text style={[texte.corpsFort, styles.surEncre]} numberOfLines={1}>{devis.description || t('Devis')}</Text>
                                <Text style={[texte.sous, styles.surEncre2]}>{t('Devis à signer')}</Text>
                            </View>
                            <Bouton libelle={t('Voir')} variante="tonal" onPress={() => navigation.navigate('Invoices', { ouvrir: devis.id })} accessibilityLabel={`${t('Voir le devis')} ${devis.description ?? ''}`} />
                        </View>
                    ) : null}
                </View>
            ) : <View style={styles.flex} />}

            {etat === 'termine' ? (
                <View style={styles.fin}>
                    {microBloque ? <Bouton libelle={t('Ouvrir les réglages du téléphone')} variante="tonal" onPress={() => { void Linking.openSettings().catch(() => {}) }} plein /> : null}
                    <Bouton libelle={t('Appeler l’agence par téléphone')} variante="tonal" picto="telephone" onPress={() => { Linking.openURL(`tel:${AGENCE_TEL}`).catch(() => {}) }} plein />
                    <Bouton libelle={t('Fermer')} variante="texte-encre" onPress={navigation.goBack} />
                </View>
            ) : (
                <View style={styles.commandes}>
                    <Commande
                        picto={muet ? 'micro-coupe' : 'micro'}
                        etatTexte={muet ? t('Micro coupé') : t('Micro')}
                        libelle={muet ? `${t('Micro coupé')}. ${t('Réactiver le micro')}` : t('Couper le micro')}
                        actif={muet}
                        desactive={etat !== 'actif'}
                        onPress={basculerMicro}
                    />
                    <Commande picto="raccrocher" etatTexte={t('Raccrocher')} libelle={t('Raccrocher')} rouge onPress={() => void raccrocher()} />
                    <Commande
                        picto="haut-parleur"
                        etatTexte={hautParleur ? t('Haut-parleur activé') : t('Haut-parleur désactivé')}
                        libelle={hautParleur ? t('Revenir à l’écouteur') : t('Activer le haut-parleur')}
                        actif={hautParleur}
                        desactive={etat !== 'actif'}
                        onPress={basculerSortie}
                    />
                </View>
            )}
        </View>
    )
}

function Commande({ picto, etatTexte, libelle, actif = false, rouge = false, desactive = false, onPress }: {
    picto: NomPicto; etatTexte: string; libelle: string; actif?: boolean; rouge?: boolean; desactive?: boolean; onPress: () => void
}) {
    const fond = rouge ? couleurs.erreur : actif ? couleurs.surEncre : 'rgba(255,255,255,0.14)'
    const encre = rouge ? couleurs.surEncre : actif ? couleurs.encre : couleurs.surEncre
    return (
        <View style={[styles.commande, desactive && styles.inactive]}>
            <Pressable
                onPress={desactive ? undefined : onPress}
                accessibilityRole="button"
                accessibilityLabel={libelle}
                accessibilityState={{ selected: actif, disabled: desactive }}
                android_ripple={{ color: 'rgba(255,255,255,0.2)', borderless: true, radius: 36 }}
                style={[styles.rond72, { backgroundColor: fond }]}
            >
                <Picto name={picto} size={28} color={encre} strokeWidth={1.8} />
            </Pressable>
            <Text style={[texte.note, styles.surEncre2, styles.centre]} importantForAccessibility="no">{etatTexte}</Text>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.encre, paddingHorizontal: espace.marge, gap: espace.e6 },
    flex: { flex: 1 },
    centre: { textAlign: 'center' },
    surEncre: { color: couleurs.surEncre },
    surEncre2: { color: couleurs.surEncre2 },
    surEncre3: { color: couleurs.surEncre3 },
    haut: { alignItems: 'center', gap: espace.e2, paddingTop: espace.e6 },
    embleme: { width: 96, height: 96, borderRadius: 48, backgroundColor: couleurs.emblemeFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: espace.e3 },
    emblemeImg: { width: 76, height: 76 },
    table: { flex: 1, justifyContent: 'flex-end', gap: espace.e2 },
    ligneTable: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e3, minHeight: 72,
        paddingHorizontal: espace.e4, paddingVertical: espace.e3, borderRadius: rayons.tuile, backgroundColor: couleurs.encre2,
    },
    commandes: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start' },
    commande: { width: 104, alignItems: 'center', gap: espace.e2 },
    inactive: { opacity: 0.4 },
    rond72: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
    fin: { gap: espace.e2 },
})
