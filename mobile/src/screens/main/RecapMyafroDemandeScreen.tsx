/* Récap de dossier MyAfroOrigins : la demande et son suivi (g-services\gs-recap-demande.html).
   Service GRATUIT depuis l'agrément (décision du 18/11/2026) : le client décrit sa
   situation, consent au traitement de ses données, et la demande part sans paiement.
   · Formulaire en 2 parties, plein écran, « Fermer » : 1. Votre situation (le récit
     d'abord, seul) ; 2. Votre dossier (référence et ancienneté facultatives, compte,
     protection des données, consentement en interrupteur éteint).
   · Suivi : « Mes demandes », pièces à joindre (10 Mo maximum), fiche livrée.
   Le CONSENTEMENT (loi n° 2017-20) et le RÉCIT restent exigés, comme sur le site. */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { usePreventRemove } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as DocumentPicker from 'expo-document-picker'
import * as Haptics from 'expo-haptics'
import { Bouton } from '../../components/g/Bouton'
import { Avance } from '../../components/g/CarteMaintenant'
import { Champ } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { LigneCompte } from '../../components/g/FicheService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { couleurs, espace, texte } from '../../config/theme'
import { authHeaders } from '../../config/api'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { confirm, toast } from '../../lib/feedback'
import { CODE_COMPTE_SANS_EMAIL, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { dateLongue } from '../../lib/dates'
import { avecMemoire, aEnMemoire, cleDuClient, ecrireMemoire, etatMemorise, lireMemoire, oublierMemoire } from '../../lib/memoire'
import { supabase } from '../../config/supabase'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'
const TAILLE_MAX = 10 * 1024 * 1024
const MINI_SITUATION = 40

interface Piece { id: string; file_name: string; file_size: number | null; created_at: string }
interface Recap {
    id: string; reference: string; email: string; statut: string; situation: string
    recap_ia: string | null; created_at: string; pieces: Piece[]
}

const ETATS: Record<string, { label: string; etat: EtatStatut }> = {
    nouveau: { label: 'Reçue', etat: 'attente' },
    en_analyse: { label: 'En analyse', etat: 'attente' },
    recap_livre: { label: 'Récap livré', etat: 'fait' },
    clos: { label: 'Clos', etat: 'fait' },
}

const PROTECTION = [
    'Responsable : Agence Retour Gagnant Bénin.',
    'Finalité : analyser votre dossier et vous remettre votre fiche.',
    'Destinataires : nos analystes uniquement. Aucune revente.',
    'Conservation : 5 ans, puis effacement.',
    'Vos droits : accès, rectification, effacement, opposition, par e-mail.',
    'Conforme à la loi n° 2017-20 (Code du numérique, Bénin, APDP).',
]

const poids = (o: number | null) => {
    const n = Number(o) || 0
    return n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.round(n / 1024)} Ko`
}

type Vue = 'service' | 'formulaire'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function RecapMyafroDemandeScreen({ navigation }: { navigation: any }) {
    const insets = useSafeAreaInsets()
    const { t } = useLang()
    const { profile } = useAuth()

    const cleRecaps = cleDuClient(profile?.id, 'recaps')
    const [recaps, setRecaps] = useState<Recap[]>(() => etatMemorise<Recap[]>(cleRecaps, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cleRecaps))
    const [rafraichit, setRafraichit] = useState(false)
    const [vue, setVue] = useState<Vue>(() => (etatMemorise<Recap[]>(cleRecaps, []).length ? 'service' : 'formulaire'))
    const [partie, setPartie] = useState<1 | 2>(1)
    const [ouverte, setOuverte] = useState<Recap | null>(null)
    const [depot, setDepot] = useState<string | null>(null)
    const [delai, setDelai] = useState<string | null>(null)

    /* Brouillon local (MMKV, propre au compte) : le retour système ne perd plus la saisie. */
    const cleBrouillon = cleDuClient(profile?.id, 'recap-brouillon')
    const [brouillon] = useState(() => lireMemoire<{ situation: string; reference: string; depuis: string }>(cleBrouillon))
    const [situation, setSituation] = useState(brouillon?.situation ?? '')
    const [reference, setReference] = useState(brouillon?.reference ?? '')
    const [depuis, setDepuis] = useState(brouillon?.depuis ?? '')
    const saisie = !!(situation.trim() || reference.trim() || depuis.trim())
    useEffect(() => {
        if (saisie) ecrireMemoire(cleBrouillon, { situation, reference, depuis })
        else oublierMemoire(cleBrouillon)
    }, [situation, reference, depuis, saisie, cleBrouillon])
    const [telephone, setTelephone] = useState('')
    const [protectionOuverte, setProtectionOuverte] = useState(false)
    const [consentement, setConsentement] = useState(false)
    const [envoi, setEnvoi] = useState(false)

    const charger = useCallback(async () => {
        await avecMemoire<Recap[]>(
            cleRecaps,
            async () => {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/recaps`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
                const json = await res.json().catch(() => ({}))
                if (!res.ok || !Array.isArray(json.recaps)) throw new Error(`recaps HTTP ${res.status}`)
                return json.recaps
            },
            (liste) => { setRecaps(liste); setChargement(false) },
        )
        setChargement(false); setRafraichit(false)
    }, [cleRecaps])

    useEffect(() => { if (profile) void charger(); else setChargement(false) }, [profile, charger])

    /* Délai de remise annoncé, réglé depuis l'admin ; absent = rien d'annoncé. */
    useEffect(() => {
        void avecMemoire<{ delai?: string }>(
            'recap-myafro-delai',
            async () => {
                const { data, error } = await supabase.from('page_sections').select('content')
                    .eq('page', 'recap-myafroorigins').eq('section_key', 'form_settings').maybeSingle()
                if (error) throw new Error(error.message)
                const c = (data?.content || {}) as Record<string, unknown>
                return { delai: c.delai ? String(c.delai) : undefined }
            },
            (v) => { if (v.delai) setDelai(v.delai) },
        )
    }, [])

    useEffect(() => { if (profile?.phone) setTelephone(profile.phone) }, [profile])

    const recitOk = situation.trim().length >= MINI_SITUATION
    const manque2 = telephone.trim().length < 6 ? t('Indiquez votre téléphone') : !consentement ? t('Votre consentement est nécessaire pour poursuivre.') : null

    const ouvrirFormulaire = () => { setPartie(1); setConsentement(false); setProtectionOuverte(false); setVue('formulaire') }

    /* Retour système dans le formulaire : partie 2 → partie 1 ; partie 1 → suivi (s'il existe des
       demandes) ; quitter l'écran avec une saisie demande confirmation (le brouillon reste gardé). */
    const quitterVoulu = useRef(false)
    const parCroix = useRef(false)
    usePreventRemove(vue === 'formulaire' && (partie === 2 || saisie || recaps.length > 0), ({ data }) => {
        if (quitterVoulu.current) { quitterVoulu.current = false; navigation.dispatch(data.action); return }
        const croix = parCroix.current
        parCroix.current = false
        if (!croix && partie === 2) { setPartie(1); return }
        if (recaps.length > 0) { setVue('service'); return }
        confirm({
            title: t('Quitter sans envoyer ?'),
            message: t('Votre saisie reste gardée sur ce téléphone.'),
            confirmLabel: t('Quitter'),
            cancelLabel: t('Continuer'),
            onConfirm: () => { quitterVoulu.current = true; navigation.dispatch(data.action) },
        })
    })

    const toastRefus = (refus: string, code: unknown) => toast(t(code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Envoi impossible'), t(refus))

    /* Aucun argent n'est engagé : en cas d'échec, la demande reste à l'écran. */
    const envoyer = async () => {
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/services/recap-myafroorigins`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 40000,
                body: JSON.stringify({
                    prenom: profile?.prenom || '', nom: profile?.nom || '', email: profile?.email || '',
                    telephone: telephone.trim(),
                    myafro_reference: reference.trim(), depuis_quand: depuis.trim(),
                    situation: situation.trim(),
                    consentement,
                    payment_method: 'gratuit', payment_status: 'gratuit', amount: 0, source: 'mobile',
                }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.success) {
                if (__DEV__) console.warn('[Recap] envoi refusé', res.status, json.error)
                /* 401, 403 (compte sans e-mail), 429 : phrase de l'app ; la saisie reste (brouillon). */
                const refus = phraseRefus(res.status, json.code)
                if (refus) { toastRefus(refus, json.code); return }
                throw new Error(t(res.status >= 500 ? 'Le service ne répond pas pour le moment. Réessayez dans quelques minutes.' : 'L’envoi a été refusé. Vérifiez les informations, puis réessayez.'))
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
            setVue('service')
            setSituation(''); setReference(''); setDepuis(''); setConsentement(false)
            oublierMemoire(cleBrouillon)
            void charger()
            toast(t('Demande envoyée'), delai ? t('Un analyste reprend votre situation. Vous recevez votre fiche sous {d}.', { d: delai }) : t('Un analyste reprend votre situation.'), 'success')
        } catch (e) {
            toast(t('Envoi impossible'), e instanceof Error && !/network|fetch|abort|timeout|failed/i.test(e.message) ? e.message : t('Vérifiez votre connexion puis réessayez.'))
        } finally { setEnvoi(false) }
    }

    const deposer = async (recap: Recap) => {
        try {
            const choix = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true })
            if (choix.canceled || !choix.assets?.length) return
            const f = choix.assets[0]
            if ((f.size || 0) > TAILLE_MAX) { toast(t('Fichier trop volumineux'), t('10 Mo maximum par pièce.')); return }
            setDepot(recap.id)
            const fd = new FormData()
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            fd.append('file', { uri: f.uri, name: f.name, type: f.mimeType || 'application/octet-stream' } as any)
            fd.append('reference', recap.reference)
            fd.append('email', recap.email)
            fd.append('source', 'mobile')
            const res = await fetchWithTimeout(`${API_BASE}/api/services/recap-myafroorigins/documents`, { method: 'POST', body: fd, headers: { ...(await authHeaders()) }, timeoutMs: 60000 })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.success) {
                if (__DEV__) console.warn('[Recap] dépôt refusé', res.status, json.error)
                const refus = phraseRefus(res.status, json.code)
                if (refus) { toastRefus(refus, json.code); return }
                throw new Error(t(res.status >= 500 ? 'Le service ne répond pas pour le moment. Réessayez dans quelques minutes.' : 'L’envoi a été refusé. Vérifiez les informations, puis réessayez.'))
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
            toast(t('Pièce envoyée'), t('Elle est jointe à votre demande.'), 'success')
            void charger()
        } catch (e) {
            toast(t('Dépôt impossible'), e instanceof Error && !/network|fetch|abort|timeout|failed/i.test(e.message) ? e.message : t('Vérifiez votre connexion puis réessayez.'))
        } finally { setDepot(null) }
    }

    /* ══ FORMULAIRE : 2 parties, plein écran ══ */
    if (vue === 'formulaire') {
        return (
            <View style={styles.ecran}>
                <Entete titre={t('Récap')} mode="plein" onRetour={() => { if (recaps.length) { setVue('service'); return } parCroix.current = true; navigation.goBack() }} />
                <View style={styles.avance}>
                    <Text style={[texte.note, styles.gris]}>
                        {partie === 1 ? t('Partie 1 sur 2, suivante : Votre dossier') : t('Partie 2 sur 2')}
                    </Text>
                    <Avance part={partie / 2} />
                    <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">{partie === 1 ? t('Votre situation') : t('Votre dossier')}</Text>
                </View>
                <KeyboardAvoidingView style={styles.flex} behavior="padding">
                    <ScrollView contentContainerStyle={{ paddingBottom: 140 + insets.bottom }} keyboardShouldPersistTaps="handled">
                        {partie === 1 ? (
                            <View style={styles.champs}>
                                <Text style={[texte.sous, styles.gris]}>{t('Plus votre récit est précis, plus l’analyse est utile. Prenez le temps : c’est la matière de votre fiche.')}</Text>
                                <Champ
                                    libelle={t('Votre situation (obligatoire)')}
                                    value={situation}
                                    onChangeText={setSituation}
                                    multiline
                                    maxLength={4000}
                                    aide={recitOk ? t('Merci, c’est suffisamment précis.') : undefined}
                                />
                            </View>
                        ) : (
                            <>
                                <View style={styles.champs}>
                                    <Champ libelle={t('Référence MyAfroOrigins (facultatif)')} value={reference} onChangeText={setReference} autoCapitalize="characters" />
                                    <Champ libelle={t('Sans nouvelle depuis (facultatif)')} value={depuis} onChangeText={setDepuis} />
                                </View>
                                <Section titre={t('Votre compte')}>
                                    <LigneCompte onModifier={() => navigation.navigate('EditProfil')} />
                                    {!profile?.phone ? (
                                        <View style={{ marginTop: espace.e3 }}>
                                            <Champ libelle={t('Téléphone ou WhatsApp (obligatoire)')} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" autoComplete="tel" />
                                        </View>
                                    ) : null}
                                </Section>
                                <Section>
                                    <Groupe>
                                        <Ligne titre={t('Protection de vos données')} onPress={() => setProtectionOuverte(o => !o)} />
                                        {protectionOuverte ? (
                                            <View style={styles.protection}>
                                                {PROTECTION.map(l => <Text key={l} style={[texte.sous, styles.gris]}>{t(l)}</Text>)}
                                            </View>
                                        ) : null}
                                    </Groupe>
                                </Section>
                                <Section>
                                    <Groupe>
                                        <Ligne type="interrupteur" titre={t('Je consens au traitement de ces informations pour l’analyse de mon dossier')} coche={consentement} onPress={() => setConsentement(c => !c)} />
                                    </Groupe>
                                </Section>
                            </>
                        )}
                    </ScrollView>
                </KeyboardAvoidingView>
                <View style={[styles.pied, { paddingBottom: insets.bottom + espace.e3 }]}>
                    {partie === 1 ? (
                        <Bouton libelle={t('Continuer')} desactive={!recitOk} raison={`${t('Décrivez votre situation : 40 caractères minimum.')} ${situation.trim().length}/${MINI_SITUATION}`} onPress={() => setPartie(2)} plein />
                    ) : (
                        <>
                            <Bouton libelle={t('Envoyer ma demande')} desactive={!!manque2} raison={manque2 ?? undefined} chargement={envoi} onPress={() => void envoyer()} plein />
                            <Bouton libelle={t('Retour')} variante="texte" onPress={() => setPartie(1)} />
                        </>
                    )}
                </View>
            </View>
        )
    }

    /* ══ SUIVI : mes demandes ══ */
    return (
        <View style={styles.ecran}>
            <Entete titre={t('Récap MyAfroOrigins')} mode="poussee" onRetour={() => navigation.goBack()} />
            <ScrollView
                contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                {chargement && !recaps.length ? (
                    <View style={styles.marges}><SqueletteListe n={2} /></View>
                ) : !recaps.length ? (
                    <EtatVide picto="dossier" titre={t('Aucune demande pour l’instant')} phrase={t('Une fois envoyée, votre demande apparaît ici et vous pouvez y joindre vos pièces.')} />
                ) : (
                    <Section titre={t('Mes demandes')}>
                        <Groupe>
                            {recaps.map(r => {
                                const e = ETATS[r.statut] || ETATS.nouveau
                                return (
                                    <Ligne
                                        key={r.id}
                                        titre={r.reference}
                                        sous={dateLongue(new Date(r.created_at), { day: 'numeric', month: 'long', year: 'numeric' })}
                                        droite={<Statut etat={e.etat} libelle={t(e.label)} />}
                                        onPress={() => setOuverte(r)}
                                    />
                                )
                            })}
                        </Groupe>
                    </Section>
                )}
            </ScrollView>
            <View style={[styles.pied, { paddingBottom: insets.bottom + espace.e3 }]}>
                <Bouton libelle={t('Nouvelle demande')} onPress={ouvrirFormulaire} plein />
            </View>

            <Feuille
                visible={!!ouverte}
                onFermer={() => setOuverte(null)}
                titre={ouverte?.reference}
                crans={['large']}
                pied={ouverte ? <Bouton libelle={t('Ajouter une pièce')} variante="tonal" chargement={depot === ouverte.id} onPress={() => void deposer(ouverte)} plein /> : undefined}
            >
                {ouverte ? (
                    <View>
                        <Section titre={t('Votre situation')}><Text style={[texte.sous, styles.gris, { paddingHorizontal: espace.e1 }]}>{ouverte.situation}</Text></Section>
                        <Section titre={t('Pièces jointes')} pied={t('10 Mo maximum par pièce.')}>
                            <Groupe>
                                {ouverte.pieces?.length
                                    ? ouverte.pieces.map(p => <Ligne key={p.id} type="valeur" titre={p.file_name} valeur={poids(p.file_size)} picto="document" />)
                                    : <Ligne type="valeur" titre={t('Aucune pièce jointe')} />}
                            </Groupe>
                        </Section>
                        {ouverte.statut === 'recap_livre' && ouverte.recap_ia ? (
                            <Section titre={t('Votre fiche')}><Text style={[texte.sous, styles.encre, { paddingHorizontal: espace.e1 }]}>{ouverte.recap_ia}</Text></Section>
                        ) : null}
                    </View>
                ) : null}
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    marges: { marginHorizontal: espace.marge },
    avance: { paddingHorizontal: espace.gouttiere, gap: espace.e2, paddingBottom: espace.e2 },
    champs: { paddingHorizontal: espace.marge, gap: espace.e4, paddingTop: espace.e2 },
    protection: { paddingHorizontal: espace.e4, paddingBottom: espace.e4, gap: espace.e2 },
    pied: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: couleurs.surface, paddingHorizontal: espace.marge, paddingTop: espace.e3, gap: espace.e1, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet },
})
