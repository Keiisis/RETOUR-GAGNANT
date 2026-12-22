/* Suivi d'une démarche (carte-g n° 9, g-android-demarches.html) : poussé depuis la
   liste Démarches, l'épingle de Messages ou la carte Maintenant.
   Couverture : vraie photo, très grand chiffre d'étape, nom de la démarche, mot
   d'étape. Dessous : ligne d'avancement continue (valeur serveur), phrase, les
   étapes écrites (coche, point, anneau + mot), « Ce que vous envoyez » (pièces),
   note de l'équipe. Données, temps réel et envoi de pièces : inchangés. */

import React, { useState, useCallback, useRef, useEffect } from 'react'
import { toast } from '../../lib/feedback'
import { View, Text, ScrollView, StyleSheet, Image, RefreshControl, Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system/legacy'
import { decode } from 'base64-arraybuffer'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { authHeaders } from '../../config/api'
import { fetchWithTimeout } from '../../lib/fetch'
import { useFocusEffect } from '@react-navigation/native'
import { lireDossiers, enregistrerDossiers } from '../../lib/db/depots'
import { aEnMemoire, cleDuClient, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { couleurs, espace, polices, rayons, texte } from '../../config/theme'
import { thankYouMessage } from '../../lib/serviceCompletion'
import { localeActuelle, dateLongue } from '../../lib/dates'
import { ETAPES_MOBILE, MOT_ETAPE, statutAffiche } from '../../lib/statuts'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { allerOnglet } from '../../navigation/aller'
import { BarreClaire } from '../../components/g/BarreClaire'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Avance } from '../../components/g/CarteMaintenant'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const ALLOWED_TYPES = [
    'application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]
const MAX_SIZE_MB = 10

/* `doc_key` / `libelle` / `pieces_attendues` : renvoyés par /api/mobile/dossiers depuis le 21/12 ;
   absents d'un ancien serveur (repli : liste simple, titre = format du fichier). */
interface DossierDoc {
    id: string; file_name: string; status: string; created_at: string
    file_url?: string; file_type?: string
    doc_key?: string | null; libelle?: string
}
interface PieceAttendue { doc_key: string; libelle: string; obligatoire: boolean; fournie: boolean }
interface Dossier {
    id: string; status: string; progress: number; service_type: string
    notes?: string; created_at: string; documents: DossierDoc[]
    pieces_attendues?: PieceAttendue[]
}

/* Les six étapes du site (lib/statuts, DOSSIER_PARCOURS), Finalisation incluse. */
const STEPS = ETAPES_MOBILE.map(key => ({ key, label: MOT_ETAPE[key] }))
const STATUS_ORDER = ['soumis', 'en_attente', 'verifie', 'en_cours', 'traitement', 'validation', 'finalisation', 'termine']
const PHRASE: Record<string, string> = {
    soumis: 'Votre dossier a bien été reçu. Un agent va le prendre en charge.',
    verifie: 'Vérification de vos pièces justificatives en cours.',
    traitement: 'Traitement du dossier par l’administration compétente.',
    validation: 'Dernière validation avant délivrance de votre document.',
    finalisation: 'Votre dossier est en cours de finalisation.',
    termine: 'Votre dossier est finalisé. Vous pouvez récupérer vos documents.',
    annule: 'Ce dossier a été annulé. Contactez votre conseiller pour en savoir plus.',
}

const STATUS_LABEL: Record<string, string> = {
    soumis: 'Dossier soumis', en_attente: 'En attente de documents',
    verifie: 'En cours de vérification', en_cours: 'En cours de traitement',
    traitement: 'En traitement', validation: 'En validation', finalisation: 'En finalisation',
    termine: 'Terminé', annule: 'Annulé',
}

export default function DossierScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'DossierDetail'>) {
    /* Poussé depuis la liste Démarches : la démarche touchée s'affiche d'abord. */
    const cible: string | undefined = route.params?.dossierId
    const { profile } = useAuth()
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    /* SQLite garde les dossiers pour les trier et les filtrer, mais sa lecture
       est ASYNCHRONE : l'onglet commencait donc quand meme par un rond qui
       tourne. La memoire rapide, elle, repond avant la premiere image. */
    const cleAffichage = cleDuClient(profile?.id, 'dossiers-affichage')
    const [dossiers, setDossiers] = useState<Dossier[]>(() => etatMemorise<Dossier[]>(cleAffichage, []))
    const [selected, setSelected] = useState<Dossier | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const [loading, setLoading] = useState(() => !aEnMemoire(cleAffichage))
    const [uploading, setUploading] = useState(false)
    /* `ajouter` : ouvert depuis la carte « Ajouter une pièce » de Messages, la feuille d'ajout s'ouvre d'office. */
    const [showUploadModal, setShowUploadModal] = useState(() => !!route.params?.ajouter)
    const [uploadTargetDossier, setUploadTargetDossier] = useState<Dossier | null>(null)
    /* Ajout demandé par l'équipe (Messages) alors que le client a plusieurs dossiers : lequel ? */
    const choisirDossier = !!route.params?.ajouter && dossiers.length > 1 && !uploadTargetDossier
    /* Pièce visée par l'ajout : clé (`<clé>_<nom>` en nom de fichier, lu par le serveur), null = autre pièce,
       undefined = pas encore choisie (la feuille demande laquelle s'il en manque). */
    const [cleAjout, setCleAjout] = useState<string | null | undefined>(undefined)
    const cibleAjout = uploadTargetDossier || selected
    const manquantesCible = (cibleAjout?.pieces_attendues ?? []).filter(p => !p.fournie)
        .sort((a, b) => Number(b.obligatoire) - Number(a.obligatoire))
    const choisirPiece = !choisirDossier && cleAjout === undefined && manquantesCible.length > 0
    const pieceChoisie = cleAjout ? cibleAjout?.pieces_attendues?.find(p => p.doc_key === cleAjout) : undefined
    const ouvrirAjout = (cle?: string) => { setUploadTargetDossier(null); setCleAjout(cle); setShowUploadModal(true) }
    const [erreurChargement, setErreurChargement] = useState<string | null>(null)

    /* ═══ DATA : Fetch + Realtime (LOGIQUE INCHANGÉE) ═══ */
    const fetchDossiers = useCallback(async () => {
        /* Profil pas encore chargé : le squelette reste (jamais l'état vide). */
        if (!profile) return

        /* D'abord la base locale : la liste s'affiche tout de suite, meme sans
           reseau, meme au premier dixieme de seconde. Le reseau vient ensuite
           corriger ce qui a change. */
        try {
            const locaux = await lireDossiers<Dossier>(profile.id)
            if (locaux.length > 0) {
                setDossiers(locaux)
                setSelected(prev => prev ? (locaux.find(d => d.id === prev.id) || prev) : (locaux.find(d => d.id === cible) ?? locaux[0]))
                setLoading(false)
            }
        } catch { /* la base locale n'est qu'un confort : jamais bloquante */ }

        try {
            const res = await fetchWithTimeout(
                `${API_BASE}/api/mobile/dossiers`,
                { timeoutMs: 10000, headers: { ...(await authHeaders()) } },
            )
            let json: { dossiers?: Dossier[]; error?: string } = {}
            try { json = JSON.parse(await res.text()) } catch { /* ignore */ }
            /* Réponse en erreur (401 jeton expiré, 500, page WAF…) : on NE
               remplace PAS la liste. Avant, `json.dossiers` absent devenait []
               et écrasait l'écran, la mémoire ET la base locale : le client
               lisait « Aucun dossier » alors qu'il en avait. */
            if (!res.ok || !Array.isArray(json.dossiers)) {
                setErreurChargement(res.status === 401
                    ? t('Session expirée. Reconnectez-vous pour actualiser vos dossiers.')
                    : t('Actualisation impossible pour le moment. Tirez pour réessayer.'))
                return
            }
            setErreurChargement(null)
            // Pièces toujours présentes en tableau (lecture de `.length` au rendu).
            const list = json.dossiers.map(d => ({ ...d, documents: Array.isArray(d.documents) ? d.documents : [] }))
            setDossiers(list)
            ecrireMemoire(cleAffichage, list)
            // Miroir local : c'est cette liste qui s'affichera au prochain lancement.
            void enregistrerDossiers(profile.id, list as unknown as Array<Record<string, unknown>>)
            // Forme fonctionnelle : `selected` lu ici était figé à sa valeur du
            // premier rendu (dépendances [profile]) — le dossier affiché ne se
            // mettait pas à jour après un envoi de pièce.
            setSelected(prev => {
                if (!prev) return list.find(d => d.id === cible) ?? list[0] ?? null
                return list.find(d => d.id === prev.id) ?? list[0] ?? null
            })
        } catch {
            setErreurChargement(t('Réseau indisponible. Les dossiers affichés sont ceux de votre dernière connexion.'))
        } finally { setLoading(false) }
    }, [profile, t, cible])


    /* La callback est lue via une ref : sans cela, `fetchDossiers` (recréé à
       chaque changement de `profile`) figurait dans les dépendances et faisait
       défaire/refaire l'abonnement à tout bout de champ. */
    const fetchRef = useRef(fetchDossiers)
    useEffect(() => { fetchRef.current = fetchDossiers }, [fetchDossiers])

    /* Temps reel PENDANT que l'ecran est affiche, pas tant qu'il est monte.
       Dans un navigateur a onglets, tous les onglets visites restent montes :
       un client pose sur l'accueil gardait ouverts les canaux « dossiers » et
       « notifications ». Multiplie par le nombre de connectes simultanes,
       c'est le quota de connexions temps reel de Supabase qui se remplit sans
       que personne ne regarde l'ecran correspondant.
       Au retour sur l'onglet, on relit d'abord (la base locale repond tout de
       suite) puis on se rabranche. */
    useFocusEffect(useCallback(() => {
        if (!profile?.id) return

        fetchRef.current()

        // Nom de canal UNIQUE par abonnement. supabase.channel(nom) renvoie
        // l'instance EXISTANTE quand le nom est deja pris : avec un nom fixe,
        // un simple re-rendu rappelait .on() sur un canal DEJA souscrit, ce que
        // le client refuse (« cannot add postgres_changes callbacks after
        // subscribe() ») et l'ecran plantait au rendu.
        const topic = `dossiers-${profile.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const channel = supabase
            .channel(topic)
            .on('postgres_changes', {
                event: '*', schema: 'public', table: 'dossier_tracking',
                filter: `client_id=eq.${profile.id}`,
            }, () => { fetchRef.current() })
            .subscribe()

        return () => { supabase.removeChannel(channel) }
    }, [profile?.id]))

    const onRefresh = async () => {
        setRefreshing(true); await fetchDossiers(); setRefreshing(false)
    }

    const progressFromStatus = (status: string) => {
        const idx = STATUS_ORDER.indexOf(status)
        if (idx < 0) return 0
        return Math.round((idx / (STATUS_ORDER.length - 1)) * 100)
    }

    /* ═══ UPLOAD ═══ */
    const uploadFile = async (uri: string, fileName: string, mimeType: string) => {
        const target = uploadTargetDossier || selected
        if (!target || !profile) {
            toast(t('Erreur'), t('Veuillez d’abord sélectionner un dossier.')); return
        }
        setUploading(true); setShowUploadModal(false)
        try {
            const base64 = await FileSystem.readAsStringAsync(uri, {
                encoding: FileSystem.EncodingType.Base64,
            })
            const arrayBuffer = decode(base64)
            /* Pièce nommée : fichier `<clé>_<nom>`, le serveur en déduit la clé. Aucun champ `doc_key`
               envoyé : sans la colonne en base (migration non passée), l'insertion échouerait. */
            const safeName = (cleAjout ? `${cleAjout}_` : '') + fileName.replace(/[^a-zA-Z0-9._\-\u00C0-\u017E]/g, '_')
            const filePath = `${profile.id}/${target.id}/${Date.now()}_${safeName}`
            const { error: uploadError } = await supabase.storage
                .from('dossier-documents')
                .upload(filePath, arrayBuffer, { contentType: mimeType, upsert: false })
            if (uploadError) throw uploadError
            const { data: signedData } = await supabase.storage
                .from('dossier-documents')
                .createSignedUrl(filePath, 60 * 60)
            const secureUrl = signedData?.signedUrl || filePath
            // RLS dossier_documents : INSERT autorisé si client_id = auth.uid().
            const { error: dbErr } = await supabase.from('dossier_documents').insert({
                dossier_id: target.id, client_id: profile.id,
                file_name: safeName, file_url: secureUrl, file_type: mimeType, status: 'pending',
            })
            if (dbErr) {
                /* Repli sur la table historique — mais son échec n'était pas
                   lu : le fichier partait dans le stockage sans aucune fiche,
                   invisible pour l'agent, et l'écran affichait « Document
                   envoyé ». Échec des deux = échec déclaré. */
                const { error: errRepli } = await supabase.from('documents').insert({
                    dossier_id: target.id, client_id: profile.id,
                    file_name: safeName, file_url: secureUrl, file_type: mimeType, status: 'pending',
                })
                if (errRepli) {
                    await supabase.storage.from('dossier-documents').remove([filePath]).catch(() => undefined)
                    throw new Error(dbErr.message || errRepli.message)
                }
            }
            // Délai retiré : le site n'en annonce aucun pour la vérification.
            toast(t('Document envoyé'), t('Notre équipe le vérifiera.'))
            await fetchDossiers()
        } catch (e: unknown) {
            if (__DEV__) console.warn('[Dossier] envoi de pièce', e)
            toast(t('Erreur'), t('Le document n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.'))
        } finally { setUploading(false) }
    }

    const handlePickDocument = async () => {
        setShowUploadModal(false)
        const result = await DocumentPicker.getDocumentAsync({
            type: ALLOWED_TYPES, copyToCacheDirectory: true,
        })
        if (result.canceled || !result.assets?.[0]) return
        const asset = result.assets[0]
        if (asset.size && asset.size > MAX_SIZE_MB * 1024 * 1024) {
            toast(t('Fichier trop volumineux'), t('Maximum {size} Mo.').replace('{size}', MAX_SIZE_MB.toString())); return
        }
        await uploadFile(asset.uri, asset.name, asset.mimeType || 'application/octet-stream')
    }

    const handlePickImage = async () => {
        setShowUploadModal(false)
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (status !== 'granted') {
            toast(t('Permission refusée'), t('Accès à la galerie requis.')); return
        }
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'], quality: 0.85,
        })
        if (result.canceled || !result.assets[0]) return
        const asset = result.assets[0]
        await uploadFile(asset.uri, `photo_${Date.now()}.jpg`, asset.mimeType || 'image/jpeg')
    }

    const handleScanDocument = async () => {
        setShowUploadModal(false)
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
            toast(t('Permission refusée'), t('Accès caméra requis.')); return
        }
        const result = await ImagePicker.launchCameraAsync({
            allowsEditing: false, quality: 0.85,
        })
        if (result.canceled || !result.assets[0]) return
        await uploadFile(result.assets[0].uri, `scan_${Date.now()}.jpg`, 'image/jpeg')
    }

    /* ═══════════════════════════════════════════════════════════
       RENDU
    ═══════════════════════════════════════════════════════════ */
    const dossier = selected
    /* Statut affiché : la progression écrite par le site distingue Finalisation de Validation. */
    const statut = dossier ? statutAffiche(dossier.status, dossier.progress) : 'soumis'
    const progress = dossier ? (dossier.progress > 0 ? dossier.progress : progressFromStatus(statut)) : 0
    const stepIdx = dossier ? STEPS.findIndex(s => s.key === statut) : -1
    const termine = statut === 'termine'
    const numero = stepIdx >= 0 ? stepIdx + 1 : 0
    const mot = dossier ? t((STEPS[stepIdx]?.label) || STATUS_LABEL[dossier.status] || dossier.status) : ''
    const docs = dossier?.documents || []
    const etatDoc = (s: string): { etat: EtatStatut; libelle: string } =>
        s === 'approved' ? { etat: 'fait', libelle: t('Validé') }
            : s === 'rejected' ? { etat: 'erreur', libelle: t('Refusé') }
                : { etat: 'attente', libelle: t('En attente') }
    const dateCourte = (iso: string) => new Date(iso).toLocaleDateString(localeActuelle(), { day: 'numeric', month: 'short', year: 'numeric' })
    /* Titre d'une pièce : son nom métier quand le serveur l'a reconnue (`doc_key`), sinon le type du
       fichier (son format), jamais son nom brut. */
    const typePiece = (d: DossierDoc) => {
        if (d.doc_key && d.libelle) return d.libelle
        const m = String(d.file_type || '').toLowerCase()
        if (m.includes('pdf')) return t('Document PDF')
        if (m.includes('image')) return t('Photo')
        if (m.includes('word')) return t('Document Word')
        return t('Pièce')
    }
    /* Pièces attendues (dossiers de nationalité) : obligatoires manquantes en tête, facultatives après les reçues. */
    const attendues = dossier?.pieces_attendues ?? []
    const aAjouter = attendues.filter(p => !p.fournie && p.obligatoire)
    const facultatives = attendues.filter(p => !p.fournie && !p.obligatoire)
    const obligatoires = attendues.filter(p => p.obligatoire)
    const obligatoiresRecues = obligatoires.filter(p => p.fournie).length
    /* Reçues par le formulaire (aucune ligne de fichier dans le suivi) : listées par leur nom. */
    const clesDeposees = new Set(docs.map(d => d.doc_key).filter(Boolean))
    const recuesParFormulaire = attendues.filter(p => p.fournie && !clesDeposees.has(p.doc_key))

    return (
        <View style={styles.ecran}>
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: espace.e8 }}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                {(loading || !profile) && !dossier ? (
                    <>
                        <View style={{ height: insets.top + 64 }} />
                        <View style={styles.marges}><SqueletteListe n={4} /></View>
                    </>
                ) : !dossier ? (
                    <>
                        <View style={{ height: insets.top + 64 }} />
                        {erreurChargement ? (
                            <EtatErreur horsLigne={false} phrase={erreurChargement} onReessayer={() => { setLoading(true); void fetchDossiers() }} />
                        ) : (
                            <EtatVide
                                picto="dossier"
                                titre={t('Aucune démarche en cours')}
                                phrase={t('Votre suivi apparaîtra ici dès que l’agence aura ouvert votre dossier.')}
                                action={t('Voir les services')}
                                onAction={() => allerOnglet(navigation, 'Services')}
                            />
                        )}
                    </>
                ) : (
                    <>
                        {/* Couverture : vraie photo, voile pour le texte blanc, très grand chiffre d'étape. */}
                        <View style={[styles.couverture, { paddingTop: insets.top }]}>
                            <Image source={require('../../../assets/images/dossier-hero.webp')} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />
                            <View style={[StyleSheet.absoluteFill, styles.voile]} />
                            <View
                                style={styles.recit}
                                accessible
                                accessibilityLabel={`${dossier.service_type}, ${t('étape')} ${numero} ${t('sur')} ${STEPS.length}, ${mot}`}
                            >
                                {numero > 0 ? <Text style={styles.chiffre} allowFontScaling={false}>{numero}</Text> : null}
                                <View style={styles.recitCol}>
                                    <Text style={[texte.corpsFort, styles.blanc]} numberOfLines={2}>{dossier.service_type}</Text>
                                    {numero > 0 ? <Text style={[texte.sous, styles.blanc]}>{t('Étape')} {numero} {t('sur')} {STEPS.length}</Text> : null}
                                    <Text style={[texte.titreFort, styles.blanc]}>{mot}</Text>
                                </View>
                            </View>
                            <View style={[styles.retour, { top: insets.top + espace.e1 }]}>
                                <BarreClaire />
                                <BoutonRond picto="retour-and" libelle={t('Revenir aux démarches')} surPhoto onPress={() => navigation.goBack()} />
                            </View>
                        </View>

                        <View style={styles.contenu}>
                            <Avance part={Math.max(0, Math.min(100, progress)) / 100} libelle={`${t('Avancement du dossier')} ${progress} %`} />
                            <Text style={[texte.corps, styles.phrase]}>{t(PHRASE[dossier.status] || STATUS_LABEL[dossier.status] || dossier.status)}</Text>
                            {erreurChargement ? <Text style={[texte.note, styles.alerte]}>{erreurChargement}</Text> : null}

                            {aAjouter.length > 0 ? (
                                <Section
                                    titre={t('À ajouter')}
                                    pied={obligatoires.length > 0
                                        ? t(obligatoiresRecues > 1 ? '{n} pièces obligatoires reçues sur {total}' : '{n} pièce obligatoire reçue sur {total}', { n: String(obligatoiresRecues), total: String(obligatoires.length) })
                                        : undefined}
                                    style={styles.sectionPleine}
                                >
                                    <Groupe>
                                        {aAjouter.map(p => (
                                            <Ligne
                                                key={p.doc_key}
                                                type="valeur"
                                                titre={t(p.libelle)}
                                                sous={t('Obligatoire')}
                                                droite={<Bouton libelle={t('Ajouter')} variante="tonal" desactive={uploading}
                                                    accessibilityLabel={`${t('Ajouter')} : ${t(p.libelle)}`} onPress={() => ouvrirAjout(p.doc_key)} />}
                                                accessibilityLabel={`${t(p.libelle)}, ${t('Obligatoire')}`}
                                            />
                                        ))}
                                    </Groupe>
                                </Section>
                            ) : null}

                            <Section titre={t('Les étapes du dossier')} style={styles.sectionPleine}>
                                <Groupe>
                                    {STEPS.map((step, i) => {
                                        const fait = stepIdx > i || (termine && i === stepIdx)
                                        const courante = stepIdx === i && !termine
                                        return (
                                            <Ligne
                                                key={step.key}
                                                type="valeur"
                                                titre={t(step.label)}
                                                droite={<Statut etat={fait ? 'fait' : courante ? 'attente' : 'avenir'} libelle={fait ? t('Fait') : courante ? t('En cours') : t('À venir')} />}
                                                accessibilityLabel={`${t(step.label)}, ${fait ? t('Fait') : courante ? t('En cours') : t('À venir')}`}
                                            />
                                        )
                                    })}
                                </Groupe>
                            </Section>

                            {termine ? <Text style={[texte.corps, styles.phrase]}>{t(thankYouMessage(dossier.service_type))}</Text> : null}

                            <Section titre={t('Ce que vous envoyez')} pied={t('PDF, Word ou image, 10 Mo au maximum.')} style={styles.sectionPleine}>
                                <Groupe>
                                    {docs.map(d => {
                                        const e = etatDoc(d.status)
                                        return (
                                            <Ligne
                                                key={d.id}
                                                type="valeur"
                                                titre={typePiece(d)}
                                                sous={dateCourte(d.created_at)}
                                                picto={d.file_type?.includes('image') ? 'image' : 'document'}
                                                droite={<Statut etat={e.etat} libelle={e.libelle} />}
                                                accessibilityLabel={`${typePiece(d)}, ${dateCourte(d.created_at)}, ${e.libelle}`}
                                            />
                                        )
                                    })}
                                    {recuesParFormulaire.map(p => (
                                        <Ligne
                                            key={`f-${p.doc_key}`}
                                            type="valeur"
                                            titre={t(p.libelle)}
                                            sous={t('Jointe au formulaire')}
                                            picto="document"
                                            droite={<Statut etat="attente" libelle={t('Reçue')} />}
                                            accessibilityLabel={`${t(p.libelle)}, ${t('Jointe au formulaire')}, ${t('Reçue')}`}
                                        />
                                    ))}
                                    <Ligne
                                        titre={uploading ? t('Envoi sécurisé en cours…') : attendues.length > 0 ? t('Ajouter une autre pièce') : t('Ajouter une pièce')}
                                        picto="trombone"
                                        desactive={uploading}
                                        onPress={() => ouvrirAjout()}
                                    />
                                </Groupe>
                            </Section>

                            {facultatives.length > 0 ? (
                                <Section titre={t('Pièces facultatives')} style={styles.sectionPleine}>
                                    <Groupe>
                                        {facultatives.map(p => (
                                            <Ligne
                                                key={p.doc_key}
                                                type="valeur"
                                                titre={t(p.libelle)}
                                                droite={<Bouton libelle={t('Ajouter')} variante="texte" desactive={uploading}
                                                    accessibilityLabel={`${t('Ajouter')} : ${t(p.libelle)}`} onPress={() => ouvrirAjout(p.doc_key)} />}
                                                accessibilityLabel={`${t(p.libelle)}, ${t('Facultative')}`}
                                            />
                                        ))}
                                    </Groupe>
                                </Section>
                            ) : null}

                            {dossier.notes ? (
                                <Section titre={t('Note de l’équipe')} style={styles.sectionPleine}>
                                    <View style={styles.note}><Text style={[texte.corps, styles.encre]}>{dossier.notes}</Text></View>
                                </Section>
                            ) : null}

                            {/ancestr/i.test(dossier.service_type) ? (
                                <Section style={styles.sectionPleine}>
                                    <Groupe>
                                        <Ligne titre={t('Plan familial')} sous={t('Votre arbre généalogique')} picto="personnes" onPress={() => navigation.navigate('Genealogie')} />
                                    </Groupe>
                                </Section>
                            ) : null}

                            <Text style={[texte.note, styles.ouvert]}>
                                {t('Ouvert le')} {dateLongue(new Date(dossier.created_at), { day: 'numeric', month: 'long', year: 'numeric' })}
                            </Text>
                        </View>
                    </>
                )}
            </ScrollView>

            {/* Ajouter une pièce : feuille du bas (jamais une fenêtre au milieu). */}
            <Feuille
                visible={showUploadModal}
                onFermer={() => setShowUploadModal(false)}
                titre={choisirDossier ? t('Pour quel dossier ?') : choisirPiece ? t('Quelle pièce ?') : pieceChoisie ? t(pieceChoisie.libelle) : t('Ajouter une pièce')}
                crans={['moyen']}
            >
                {choisirPiece ? (
                    /* Ajout sans pièce désignée (Messages, « Ajouter une autre pièce ») alors qu'il en manque : laquelle ? */
                    <Groupe role="radiogroup" libelle={t('Quelle pièce ?')}>
                        {manquantesCible.map(p => (
                            <Ligne key={p.doc_key} type="radio" coche={false} titre={t(p.libelle)}
                                sous={p.obligatoire ? t('Obligatoire') : t('Facultative')}
                                onPress={() => setCleAjout(p.doc_key)} />
                        ))}
                        <Ligne type="radio" coche={false} titre={t('Une autre pièce')} onPress={() => setCleAjout(null)} />
                    </Groupe>
                ) : choisirDossier ? (
                    /* Ouvert depuis Messages avec plusieurs dossiers : la demande de l'équipe ne dit pas
                       lequel, on le demande (rien de choisi d'office). */
                    <Groupe role="radiogroup" libelle={t('Pour quel dossier ?')}>
                        {dossiers.map(d => (
                            <Ligne key={d.id} type="radio" coche={false} titre={d.service_type || t('Démarche')}
                                sous={`${t('Ouvert le')} ${dateLongue(new Date(d.created_at), { day: 'numeric', month: 'long', year: 'numeric' })}`}
                                onPress={() => { setUploadTargetDossier(d); setSelected(d) }} />
                        ))}
                    </Groupe>
                ) : (
                    <Groupe>
                        <Ligne titre={t('Choisir un document')} sous={t('PDF, Word ou image')} picto="document" onPress={handlePickDocument} />
                        <Ligne titre={t('Choisir une photo')} sous={t('Depuis la galerie')} picto="image" onPress={handlePickImage} />
                        <Ligne titre={t('Scanner un document')} sous={t('Avec l’appareil photo')} picto="scanner" onPress={handleScanDocument} />
                    </Groupe>
                )}
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge },
    couverture: { height: 344, backgroundColor: couleurs.encre2, justifyContent: 'flex-end' },
    /* Noir 0,56 : texte blanc à 4,95:1 au pire cas (photo blanche), comme la tuile de Démarches. */
    voile: { backgroundColor: 'rgba(0,0,0,0.56)' },
    retour: { position: 'absolute', left: espace.e2 },
    recit: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e3, paddingHorizontal: espace.marge, paddingBottom: espace.e8 },
    recitCol: { flex: 1, paddingBottom: espace.e2 },
    chiffre: { fontFamily: polices.fort, fontSize: 168, lineHeight: 168, letterSpacing: -6, color: couleurs.surEncre, fontVariant: ['tabular-nums'] },
    blanc: { color: couleurs.surEncre },
    contenu: { marginTop: -espace.e6, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille, backgroundColor: couleurs.fond, paddingTop: espace.e6, paddingHorizontal: espace.marge },
    phrase: { color: couleurs.texte2, marginTop: espace.e3, marginHorizontal: espace.e1 },
    alerte: { color: couleurs.erreurTexte, marginTop: espace.e2, marginHorizontal: espace.e1 },
    sectionPleine: { marginHorizontal: 0 },
    encre: { color: couleurs.texte },
    note: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, padding: espace.e4 },
    ouvert: { color: couleurs.texte2, marginTop: espace.e5, textAlign: 'center' },
})
