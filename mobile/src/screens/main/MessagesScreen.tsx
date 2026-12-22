/* Messages (carte-g n° 12, g-messages.html) : la conversation avec l'Équipe RGB.
   Barre d'application : identité de l'équipe (« En ligne » de la maquette NON affiché : aucune
   donnée de présence de l'équipe n'existe, on n'invente pas), Ablawa (monogramme
   et nom écrit à côté), Rendez-vous, Appeler, avatar. Le dossier en cours est épinglé
   en tête (encre de la carte Maintenant, ligne d'avancement continue). Fil à bulles,
   jours en séparateurs, champ de message au pouce. Données et temps réel : inchangés
   (Supabase messages / chat_messages). Aucun message d'exemple. */

import React, { useEffect, useState, useRef, useCallback } from 'react'
import { toast } from '../../lib/feedback'
import {
    View, Text, FlatList, TextInput, StyleSheet, KeyboardAvoidingView, Pressable, Image, useWindowDimensions,
} from 'react-native'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ecrire } from '../../lib/stockage'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../config/supabase'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, polices, rayons, texte } from '../../config/theme'
import { localeActuelle, dateLongue } from '../../lib/dates'
import { useCompteurs } from '../../lib/compteurs'
import { cleDocuments, estADevisSigner, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { referenceAffichee } from '../../lib/reference'
import { ETAPES_MOBILE, MOT_ETAPE, statutAffiche } from '../../lib/statuts'
import { convertirEnXof } from '../../lib/tarif'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Avance } from '../../components/g/CarteMaintenant'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { FeuilleSignature } from '../../components/g/FeuilleSignature'
import { Groupe, Ligne } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'

interface ChatMessage {
    id: string
    conversation_id: string
    role: 'client' | 'agent'
    content: string
    created_at: string
}

/* Les 6 étapes du site (lib/statuts), Finalisation incluse. */
const ETAPES = ETAPES_MOBILE
const MOT = MOT_ETAPE

/** Message de l'équipe ou du client : bulle, heure. Jamais de coche « lu » inventée.
    `action` : le message parle d'un devis encore à signer → carte « Voir et signer ». */
function Bulle({ item, premierDuJour, jour, heure, t, action }: {
    item: ChatMessage; premierDuJour: boolean; jour: string; heure: string; t: (s: string) => string
    action?: { libelle: string; onPress: () => void; picto?: 'stylo' | 'trombone' }
}) {
    const moi = item.role === 'client'
    const envoi = item.id.startsWith('temp-')
    return (
        <>
            {premierDuJour ? <Text style={[texte.note, styles.jour]} accessibilityRole="header">{jour}</Text> : null}
            <View style={[styles.rang, moi ? styles.rangMoi : styles.rangEquipe]}>
                <View
                    style={[styles.bulle, moi ? styles.bulleMoi : styles.bulleEquipe]}
                    accessible={!action}
                    accessibilityLabel={`${moi ? t('Vous') : t('Équipe RGB')}, ${heure}. ${item.content}`}
                >
                    <Text style={[texte.corps, { color: moi ? couleurs.surEncre : couleurs.texte }]}>{item.content}</Text>
                    {action ? <Bouton libelle={action.libelle} picto={action.picto} variante="tonal" onPress={action.onPress} style={styles.carteAction} /> : null}
                    <Text style={[texte.legende, moi ? styles.heureMoi : styles.heureEquipe]}>{envoi ? t('Envoi en cours') : heure}</Text>
                </View>
            </View>
        </>
    )
}

export default function MessagesScreen() {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { profile } = useAuth()
    const { t } = useLang()
    // `conversationId` = fil dans lequel le client ÉCRIT.
    // `threadIds` = TOUS les fils qui le concernent (RDV, contact, nationalité,
    // chat…), car l'agent peut écrire dans n'importe lequel depuis sa console.
    const [conversationId, setConversationId] = useState<string | null>(null)
    const [threadIds, setThreadIds] = useState<string[]>([])
    /* Le fil deja lu est peint des la premiere image : on retrouve sa
       conversation la ou on l'avait laissee, meme avant que le reseau ne
       reponde, meme hors ligne. */
    const cleFil = cleDuClient(profile?.id, 'messagerie')
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => etatMemorise<ChatMessage[]>(cleFil, []))
    const [newMessage, setNewMessage] = useState('')
    const [sending, setSending] = useState(false)
    const [loading, setLoading] = useState(() => !aEnMemoire(cleFil))
    const [erreur, setErreur] = useState(false)
    const { dossier } = useCompteurs()
    const flatListRef = useRef<FlatList>(null)

    /* Un message de l'équipe qui cite la référence d'un devis encore à signer porte une carte
       « Voir et signer » : la liste des documents est celle de « Factures et devis ». */
    const cleDocs = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocs, []))
    const relireDocs = useCallback(async () => {
        if (!profile) return
        await avecMemoire<Invoice[]>(cleDocs, lireDocumentsServeur, liste => setDocs(liste), { fraicheurMs: 10_000 })
    }, [profile, cleDocs])
    const [signerDoc, setSignerDoc] = useState<Invoice | null>(null)
    const [menuOuvert, setMenuOuvert] = useState(false)
    useEffect(() => { void relireDocs() }, [relireDocs, chatMessages.length])
    const devisCite = (m: ChatMessage): Invoice | undefined =>
        m.role === 'agent' ? docs.find(d => estADevisSigner(d) && !!d.invoice_ref && m.content.includes(d.invoice_ref)) : undefined
    /* Carte « Ajouter une pièce » (g-messages) : un message de l'équipe qui demande une pièce,
       quand une démarche est en cours. L'API ne dit pas encore QUELLE pièce manque (besoin serveur) :
       la carte ouvre l'ajout de pièce du suivi, sans nommer la pièce. */
    const demandePiece = (m: ChatMessage) =>
        m.role === 'agent' && !!dossier
        && /(^|[^a-zàâäçéèêëîïôöùûüœ])(pi[eè]ces?|documents?|extraits?|actes?|justificatifs?|copies?)(?![a-zàâäçéèêëîïôöùûüœ])/i.test(m.content)
        && /(manqu|ajout|envoy|transmet|fourni|t[eé]l[eé]vers|joind)/i.test(m.content)
    /* Puce de dossier dans le champ : le message est rattaché au dossier en cours (mention en tête,
       lue par l'équipe) ; on la retire d'une touche. */
    const [puceRetiree, setPuceRetiree] = useState(false)
    const libellePuce = dossier ? `${t('Dossier')} ${dossier.service_type || t('en cours')}` : ''
    const avecPuce = !!dossier && !puceRetiree
    const { height: hauteurEcran } = useWindowDimensions()

    /* ── 1. Retrouver TOUS les fils du client ──────────────────────────
       L'agent répond depuis sa Console Live dans la conversation qu'il a sous
       les yeux : celle-ci peut être de type 'rdv', 'contact', 'nationality'…
       et son `client_id` est très souvent NULL (les demandes créées hors
       application ne portent que l'email). Ne chercher que `client_id = moi`
       ET `type = 'chat'` rendait donc INVISIBLE tout message écrit par un agent
       à un client qui ne lui avait pas parlé le premier : la notification
       arrivait, mais le message restait introuvable.

       On rassemble donc tous les fils rattachés au client, par identifiant OU
       par email, quel que soit leur type. */
    const findThreads = useCallback(async (): Promise<{ ids: string[]; writeId: string | null } | null> => {
        if (!profile) return { ids: [] as string[], writeId: null as string | null }

        const email = (profile.email || '').trim().toLowerCase()
        const filters = [`client_id.eq.${profile.id}`]
        // `ilike` : les emails saisis sur le site gardent leur casse
        // (« Kevin@… ») ; la règle RLS compare lower(email) — `eq` sur
        // l'email minuscule manquait ces fils.
        if (email) filters.push(`email.ilike.${email}`)

        const { data, error } = await supabase
            .from('messages')
            .select('id, type, created_at')
            .or(filters.join(','))
            .order('created_at', { ascending: false })
            .limit(50)

        if (error) {
            /* `null` = « inconnu », pas « aucun fil » : l'appelant garde la
               conversation affichée. Rendre [] vidait l'écran ET la mémoire,
               et le message suivant ouvrait une conversation EN DOUBLE. */
            if (__DEV__) console.warn('[Messages] Find threads error:', error.message)
            return null
        }

        const rows = data || []
        const ids = rows.map(r => r.id)
        // Fil d'écriture : le plus récent (l'agent y verra la réponse dans le
        // fil qu'il utilise). À défaut, un fil 'chat' sera créé à l'envoi.
        const writeId = rows[0]?.id ?? null

        setThreadIds(ids)
        setConversationId(writeId)
        return { ids, writeId }
    }, [profile])

    /* ── 2. Charger l'historique de TOUS les fils, fusionné ── */
    const fetchChatHistory = useCallback(async (ids: string[]) => {
        if (!ids.length) { setChatMessages([]); setLoading(false); return }

        /* L'historique deja lu se reaffiche immediatement : on retrouve sa
           conversation la ou on l'avait laissee, meme sans reseau. Le temps
           reel (plus bas) apporte ensuite les nouveaux messages. */
        await avecMemoire<ChatMessage[]>(
            cleFil,
            async () => {
                const { data, error } = await supabase
                    .from('chat_messages')
                    .select('id, conversation_id, role, content, created_at')
                    .in('conversation_id', ids)
                    .order('created_at', { ascending: true })
                    .limit(300)
                if (error) throw new Error(error.message)
                return (data || []) as ChatMessage[]
            },
            (liste) => { setChatMessages(liste); setLoading(false) },
            { fraicheurMs: 0 },
        )
        setLoading(false)
    }, [profile?.id])

    /* ── Init ── */
    useEffect(() => {
        const init = async () => {
            const fils = await findThreads()
            if (!fils) {
                setLoading(false)
                if (!aEnMemoire(cleFil)) setErreur(true)
                return
            }
            setErreur(false)
            await fetchChatHistory(fils.ids)
            if (profile?.id) {
                ecrire(`@rg_chat_last_seen_${profile.id}`, new Date().toISOString())
            }
        }
        init()
    }, [findThreads, fetchChatHistory, profile?.id])

    /* Reprise au retour sur l'écran : un agent a pu écrire entre-temps. */
    useEffect(() => {
        const unsub = navigation?.addListener?.('focus', async () => {
            const fils = await findThreads()
            if (fils) await fetchChatHistory(fils.ids)
        })
        return () => { if (typeof unsub === 'function') unsub() }
    }, [navigation, findThreads, fetchChatHistory])

    /* Marque la conversation comme lue : au montage, a chaque nouveau
       message affiche, et en quittant l'ecran. */
    const markSeen = useCallback(() => {
        if (!profile?.id) return
        ecrire(`@rg_chat_last_seen_${profile.id}`, new Date().toISOString())
    }, [profile?.id])

    useEffect(() => { markSeen() }, [markSeen, chatMessages.length])

    useEffect(() => {
        const unsub = navigation?.addListener?.('blur', markSeen)
        return () => { if (typeof unsub === 'function') unsub() }
    }, [navigation, markSeen])

    /* ── 3. Realtime ──────────────────────────────────────────────
       Écoute TOUS les fils du client : un filtre serveur ne peut porter que sur
       une seule valeur, donc on s'abonne à la table et on trie côté client sur
       l'ensemble des fils connus. Sinon un message écrit par l'agent dans un
       autre fil (RDV, contact…) n'arrivait jamais en direct. */
    useEffect(() => {
        if (!threadIds.length) return
        const known = new Set(threadIds)
        // Nom UNIQUE par abonnement (même raison que DossierScreen) : un nom
        // stable fait retomber sur un canal DÉJÀ souscrit au remontage, et .on()
        // y est alors refusé — l'écran plante au rendu.
        const channel = supabase
            .channel(`chat-threads-${threadIds[0]}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages',
            }, (payload) => {
                const msg = payload.new as ChatMessage
                if (!known.has(msg.conversation_id)) return
                setChatMessages(prev => {
                    if (prev.find(m => m.id === msg.id)) return prev
                    const tempIndex = prev.findIndex(
                        m => m.id.startsWith('temp-') && m.content === msg.content && m.role === msg.role
                    )
                    if (tempIndex >= 0) {
                        const updated = [...prev]
                        updated[tempIndex] = msg
                        return updated
                    }
                    return [...prev, msg]
                })
                setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100)
            })
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [threadIds])

    /* ── 4. Send message ── */
    const sendMessage = async () => {
        if (!newMessage.trim() || !profile || sending) return
        const saisi = newMessage.trim()
        const text = avecPuce ? `${libellePuce} : ${saisi}` : saisi
        setNewMessage('')
        setSending(true)

        let activeConvId = conversationId

        /* Pas de fil connu : peut-être parce que la recherche a échoué (réseau).
           On la refait AVANT d'ouvrir une conversation neuve, sinon chaque
           coupure créait un fil en double côté agent. */
        if (!activeConvId) {
            const fils = await findThreads()
            if (!fils) {
                setNewMessage(saisi)
                setSending(false)
                toast(t('Erreur'), t('Impossible d’envoyer le message. Vérifiez votre connexion.'))
                return
            }
            activeConvId = fils.writeId
        }

        if (!activeConvId) {
            const { data: convData, error: convErr } = await supabase
                .from('messages')
                .insert({
                    message: text,
                    client_id: profile.id,
                    sender_id: null,
                    recipient_id: null,
                    type: 'chat',
                    nom: profile.nom || '',
                    prenom: profile.prenom || '',
                    email: profile.email || '',
                    telephone: profile.phone || '',
                    sujet: `Chat : ${profile.prenom || ''} ${profile.nom || ''}`.trim(),
                    is_read: false,
                    lu: false,
                })
                .select('id')
                .single()

            if (convErr || !convData) {
                if (__DEV__) console.warn('[Messages] Create conversation error:', convErr?.message)
                setSending(false)
                toast(t('Erreur'), t('Impossible de démarrer la conversation.'))
                return
            }
            activeConvId = convData.id
            setConversationId(activeConvId)
            // Le nouveau fil doit rejoindre l'ensemble écouté en temps réel,
            // sinon la réponse de l'agent n'arriverait pas en direct.
            setThreadIds(prev => (prev.includes(activeConvId!) ? prev : [activeConvId!, ...prev]))
        }

        const tempId = `temp-${Date.now()}`
        const tempMsg: ChatMessage = {
            id: tempId,
            conversation_id: activeConvId!,
            role: 'client',
            content: text,
            created_at: new Date().toISOString(),
        }
        setChatMessages(prev => [...prev, tempMsg])
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50)

        const { data, error } = await supabase
            .from('chat_messages')
            .insert({ conversation_id: activeConvId, role: 'client', content: text })
            .select('id, conversation_id, role, content, created_at')
            .single()

        setSending(false)

        if (error) {
            if (__DEV__) console.warn('[Messages] Send error:', error.message, error.code)
            setChatMessages(prev => prev.filter(m => m.id !== tempId))
            toast(t('Erreur'), t('Impossible d’envoyer le message. Vérifiez votre connexion.'))
        } else if (data) {
            setChatMessages(prev => prev.map(m => m.id === tempId ? data as ChatMessage : m))
        }
    }

    /* ── Helpers ── */
    const fmtTime = (d: string) =>
        new Date(d).toLocaleTimeString(localeActuelle(), { hour: '2-digit', minute: '2-digit' })
    const fmtDate = (d: string) =>
        dateLongue(new Date(d), { weekday: 'long', day: 'numeric', month: 'long' })

    /* ── Rendu ── */
    const aDossier = !!dossier
    const statutDossier = dossier ? statutAffiche(dossier.status, dossier.progress) : null
    const etape = statutDossier ? Math.max(1, ETAPES.indexOf(statutDossier as typeof ETAPES[number]) + 1) : 0
    const suivante = dossier && etape < ETAPES.length ? MOT[ETAPES[etape]] : undefined
    const peutEnvoyer = !!newMessage.trim() && !sending
    const motEtape = MOT[statutDossier ?? 'soumis']
    const insets = useSafeAreaInsets()

    return (
        /* Android 15 (edge-to-edge) : la fenêtre ne se redimensionne plus pour le clavier ;
           c'est KeyboardAvoidingView qui remonte le champ, sur Android comme sur iOS. */
        <KeyboardAvoidingView style={styles.ecran} behavior="padding">
            {/* Une seule barre d'application : équipe, Ablawa, menu (Rendez-vous, Appeler), avatar. */}
            <View style={[styles.barre, { paddingTop: insets.top + espace.e3 }]}>
                <View style={styles.embleme}>
                    <Image source={require('../../../assets/images/logo-transparent.png')} style={styles.emblemeImg} accessibilityIgnoresInvertColors />
                </View>
                <View style={styles.qui}>
                    <Text style={[texte.corpsFort, styles.encre]} numberOfLines={1} accessibilityRole="header">{t('Équipe RGB')}</Text>
                </View>
                <ActionsRacine recherche={false}>
                    <Pressable
                        onPress={() => navigation.navigate('Ablawa')}
                        accessibilityRole="link"
                        accessibilityLabel={t('Ablawa, l’assistante')}
                        style={styles.ablawa}
                    >
                        <View style={styles.ablawaRond}><Text style={styles.ablawaA} allowFontScaling={false}>A</Text></View>
                        <Text style={[texte.etiquette, styles.encre]}>{t('Ablawa')}</Text>
                    </Pressable>
                    <BoutonRond picto="points-v" libelle={t('Plus d’actions')} onPress={() => setMenuOuvert(true)} />
                </ActionsRacine>
            </View>

            {aDossier ? (
                <Pressable
                    onPress={() => navigation.navigate('DossierDetail', dossier.id ? { dossierId: dossier.id } : undefined)}
                    accessibilityRole="link"
                    accessibilityLabel={`${t('Dossier épinglé')} : ${dossier.service_type || t('Démarche')}, ${t('étape')} ${etape} ${t('sur')} ${ETAPES.length}, ${t(motEtape)}${suivante ? `. ${t('Prochaine étape')} : ${t(suivante)}` : ''}. ${t('Ouvrir le suivi')}`}
                    style={styles.epingle}
                >
                    <View style={styles.epingleHaut}>
                        <Text style={[texte.corpsFort, styles.surEncre, styles.flex]} numberOfLines={1}>{dossier.service_type || t('Démarche')}</Text>
                        <Text style={[texte.note, styles.surEncre2]}>{t('Étape')} {etape} {t('sur')} {ETAPES.length}</Text>
                    </View>
                    <Avance part={Math.max(0, Math.min(100, dossier.progress)) / 100} surEncre />
                    <View style={styles.epingleBas}>
                        <Text style={[texte.note, styles.surEncre2, styles.flex]} numberOfLines={1}>
                            {t(motEtape)}{suivante ? `, ${t('prochaine étape')} : ` : ''}
                            {suivante ? <Text style={styles.surEncre}>{t(suivante)}</Text> : null}
                        </Text>
                        <Picto name="chevron-d" size={16} color={couleurs.surEncre2} />
                    </View>
                </Pressable>
            ) : null}

            <View style={styles.zone}>
                {loading ? (
                    <View style={styles.marges}><SqueletteListe n={3} /></View>
                ) : erreur && chatMessages.length === 0 ? (
                    <EtatErreur
                        titre={t('Messagerie indisponible')}
                        phrase={t('Vérifiez votre connexion puis réessayez.')}
                        horsLigne
                        onReessayer={() => { setErreur(false); setLoading(true); void findThreads().then(fils => (fils ? fetchChatHistory(fils.ids) : setLoading(false))) }}
                    />
                ) : chatMessages.length === 0 ? (
                    <View style={[styles.vide, { minHeight: hauteurEcran * 0.4 }]}>
                        <EtatVide
                            picto="bulle"
                            titre={t('Démarrez la conversation')}
                            phrase={t('Échangez directement avec notre équipe pour être accompagné dans votre projet de retour au Bénin.')}
                        />
                        <Groupe style={styles.suggestions}>
                            {[
                                t('Bonjour, je souhaite des informations sur la nationalité béninoise.'),
                                t('Comment fonctionne le service de recherche ancestrale ?'),
                                t('Quels documents faut-il pour initier un dossier ?'),
                            ].map(s => <Ligne key={s} titre={s} onPress={() => setNewMessage(s)} />)}
                        </Groupe>
                    </View>
                ) : (
                    <FlatList
                        ref={flatListRef}
                        data={chatMessages}
                        keyExtractor={i => i.id}
                        renderItem={({ item, index }) => {
                            const devis = devisCite(item)
                            const piece = !devis && demandePiece(item)
                            return (
                                <Bulle
                                    item={item}
                                    premierDuJour={index === 0 || fmtDate(chatMessages[index - 1].created_at) !== fmtDate(item.created_at)}
                                    jour={fmtDate(item.created_at)}
                                    heure={fmtTime(item.created_at)}
                                    t={t}
                                    action={devis ? { libelle: t('Voir et signer'), picto: 'stylo', onPress: () => setSignerDoc(devis) }
                                        /* Dossier épinglé transmis ; avec plusieurs dossiers, le suivi demande lequel. */
                                        : piece && dossier ? { libelle: t('Ajouter une pièce'), picto: 'trombone', onPress: () => navigation.navigate('DossierDetail', { ajouter: true, dossierId: dossier.id }) }
                                            : undefined}
                                />
                            )
                        }}
                        extraData={docs}
                        contentContainerStyle={styles.liste}
                        showsVerticalScrollIndicator={false}
                        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
                        onLayout={() => flatListRef.current?.scrollToEnd({ animated: false })}
                        accessibilityLabel={t('Conversation avec l’Équipe RGB')}
                        accessibilityLiveRegion="polite"
                    />
                )}
            </View>

            <View style={styles.compo}>
                <View style={styles.champ}>
                {avecPuce ? (
                    <View style={styles.puce}>
                        <Picto name="dossier" size={14} color={couleurs.texte2} />
                        <Text style={[texte.etiquette, styles.encre]} numberOfLines={1}>{libellePuce}</Text>
                        <Pressable
                            onPress={() => setPuceRetiree(true)}
                            accessibilityRole="button"
                            accessibilityLabel={`${t('Ne plus rattacher le message au')} ${libellePuce}`}
                            hitSlop={12}
                            style={styles.puceRetirer}
                        >
                            <Picto name="croix" size={14} color={couleurs.texte2} />
                        </Pressable>
                    </View>
                ) : null}
                <TextInput
                    style={[texte.corps, styles.saisie]}
                    placeholder={t('Votre message…')}
                    placeholderTextColor={couleurs.texte2}
                    value={newMessage}
                    onChangeText={setNewMessage}
                    multiline
                    maxLength={1000}
                    selectionColor={couleurs.action}
                    accessibilityLabel={t('Votre message…')}
                />
                </View>
                <Pressable
                    onPress={sendMessage}
                    disabled={!peutEnvoyer}
                    accessibilityRole="button"
                    accessibilityLabel={t('Envoyer le message')}
                    accessibilityState={{ disabled: !peutEnvoyer, busy: sending }}
                    style={[styles.envoyer, peutEnvoyer && styles.envoyerActif]}
                >
                    <Picto name="envoyer" size={20} color={peutEnvoyer ? couleurs.surAction : couleurs.inactifTexte} strokeWidth={1.8} />
                </Pressable>
            </View>

            {/* Menu de la barre : Rendez-vous et Appeler (feuille du bas, une seule fenêtre à la fois). */}
            <Feuille visible={menuOuvert} onFermer={() => setMenuOuvert(false)} crans={['moyen']}>
                <Groupe>
                    <Ligne titre={t('Rendez-vous')} picto="calendrier" onPress={() => { setMenuOuvert(false); navigation.navigate('Appointments') }} />
                    <Ligne titre={t('Appeler l’agence')} picto="telephone" onPress={() => { setMenuOuvert(false); navigation.navigate('Call') }} />
                </Groupe>
            </Feuille>

            {/* « Voir et signer » : la feuille unique Signer → Payer → Résultat. */}
            <FeuilleSignature
                visible={!!signerDoc}
                onFermer={() => setSignerDoc(null)}
                onSignee={(suite) => {
                    void relireDocs()
                    if (suite === 'fin') { setSignerDoc(null); toast(t('Devis signé'), t('Votre signature est enregistrée.')) }
                }}
                onPaye={() => void relireDocs()}
                objet={signerDoc ? `${t('Devis')} ${signerDoc.description || ''}`.trim() : ''}
                reference={signerDoc ? referenceAffichee(signerDoc.invoice_ref) : undefined}
                total={signerDoc ? (typeof signerDoc.amount === 'number' ? convertirEnXof(signerDoc.amount, signerDoc.currency) : null) : undefined}
                documentId={signerDoc?.id}
                paiement={signerDoc ? { type: 'devis' } : undefined}
            />
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    barre: { flexDirection: 'row', alignItems: 'center', gap: espace.e3, paddingLeft: espace.marge, paddingRight: espace.e2, paddingBottom: espace.e2 },
    carteAction: { marginTop: espace.e1 },
    embleme: { width: 40, height: 40, borderRadius: 20, backgroundColor: couleurs.emblemeFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    emblemeImg: { width: 32, height: 32 },
    qui: { flex: 1, minWidth: 0 },
    ablawa: { minWidth: 48, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.e2, paddingHorizontal: espace.e1 },
    ablawaRond: { width: 32, height: 32, borderRadius: 16, backgroundColor: couleurs.attente, alignItems: 'center', justifyContent: 'center' },
    ablawaA: { fontFamily: polices.fort, fontSize: 16, color: couleurs.surAttente },
    encre: { color: couleurs.texte },
    surEncre: { color: couleurs.surEncre },
    surEncre2: { color: couleurs.surEncre2 },
    flex: { flex: 1 },
    epingle: { marginHorizontal: espace.marge, marginTop: espace.e1, padding: espace.e4, gap: espace.e2, borderRadius: rayons.groupe, backgroundColor: couleurs.encre },
    epingleHaut: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: espace.e3 },
    epingleBas: { flexDirection: 'row', alignItems: 'center', gap: espace.e2 },
    zone: { flex: 1 },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e4 },
    vide: { justifyContent: 'center' },
    suggestions: { marginHorizontal: espace.marge },
    liste: { paddingHorizontal: espace.marge, paddingVertical: espace.e3, gap: espace.e2 },
    jour: { color: couleurs.texte2, textAlign: 'center', marginTop: espace.e3, marginBottom: espace.e1 },
    rang: { flexDirection: 'row' },
    rangMoi: { justifyContent: 'flex-end' },
    rangEquipe: { justifyContent: 'flex-start' },
    bulle: { maxWidth: '82%', paddingHorizontal: espace.e4, paddingVertical: espace.e3, borderRadius: 20, gap: espace.e1 },
    bulleMoi: { backgroundColor: couleurs.bulleMoi, borderBottomRightRadius: 6 },
    bulleEquipe: { backgroundColor: couleurs.bulleAgence, borderBottomLeftRadius: 6 },
    heureMoi: { color: couleurs.surEncre2, alignSelf: 'flex-end' },
    heureEquipe: { color: couleurs.texte2, alignSelf: 'flex-end' },
    compo: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e2, paddingHorizontal: espace.marge, paddingVertical: espace.e3, backgroundColor: couleurs.surface },
    champ: { flex: 1, minHeight: 48, borderRadius: 24, paddingHorizontal: espace.e4, paddingVertical: espace.e2, backgroundColor: couleurs.fond, justifyContent: 'center', gap: espace.e1 },
    saisie: { maxHeight: 120, paddingVertical: espace.e1, color: couleurs.texte },
    puce: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: espace.e1, maxWidth: '100%', minHeight: 32, paddingLeft: espace.e2, paddingRight: espace.e1, borderRadius: rayons.petit, borderWidth: 1, borderColor: couleurs.filet, backgroundColor: couleurs.surface },
    puceRetirer: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
    envoyer: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.inactif },
    envoyerActif: { backgroundColor: couleurs.action },
})
