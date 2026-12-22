/* Racine de l'onglet Démarches (notes-g § 13.1, g-android-demarches-liste.html) :
   TOUJOURS la liste des démarches, qu'il y en ait une ou plusieurs.
   En tête, la démarche en cours en tuile photo (grand chiffre d'étape, ligne
   d'avancement) ; puis « Autres démarches » (état écrit) ; puis « Demandes
   envoyées ». Le suivi d'une démarche (DossierScreen) est POUSSÉ.
   Données : base locale d'abord, puis /api/mobile/dossiers (même source et même
   mémoire que DossierScreen) ; une réponse en erreur ne remplace jamais la liste. */

import React, { useCallback, useState } from 'react'
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, type NavigationProp, useNavigation } from '@react-navigation/native'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, polices, rayons, texte } from '../../config/theme'
import { fetchWithTimeout } from '../../lib/fetch'
import { lireDossiers, enregistrerDossiers } from '../../lib/db/depots'
import { aEnMemoire, avecMemoire, cleDuClient, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { dateLongue } from '../../lib/dates'
import { referenceAffichee } from '../../lib/reference'
import { cleDocuments, estADevisSigner, estDevisRA, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { ETAPES_MOBILE, MOT_ETAPE, statutAffiche, type DossierMobileStatut } from '../../lib/statuts'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Entete } from '../../components/g/Entete'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Avance } from '../../components/g/CarteMaintenant'
import { allerOnglet } from '../../navigation/aller'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

interface Dossier { id: string; status: string; progress?: number; service_type: string; created_at: string }

/* Étapes affichées au client : les 6 du site (lib/statuts), Finalisation incluse. */
const ETAPES = ETAPES_MOBILE
const MOT = MOT_ETAPE
const ETAT: Record<DossierMobileStatut, EtatStatut> = {
    soumis: 'attente', verifie: 'attente', traitement: 'attente', validation: 'attente', finalisation: 'attente', termine: 'fait', annule: 'erreur',
}

/** /api/mobile/recaps : seules les demandes que l'API renvoie s'affichent. */
interface Recap { id: string; reference: string; created_at: string }
/** /api/mobile/proposals (même mémoire que Mes propositions) : seuls les champs lus ici. */
interface Proposition { id: string; destination: string | null; status: string | null; sent_at: string | null; signed_at: string | null; created_at: string }
/** Séjour sur mesure « en préparation » : proposition encore en brouillon chez l'agence (ni envoyée ni signée). */
const enPreparation = (p: Proposition) => !p.signed_at && p.status === 'draft'

export default function DemarchesScreen() {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { profile } = useAuth()
    const { t } = useLang()
    const cle = cleDuClient(profile?.id, 'dossiers-affichage')
    const [dossiers, setDossiers] = useState<Dossier[]>(() => etatMemorise<Dossier[]>(cle, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState<'reseau' | 'serveur' | null>(null)
    const [rafraichit, setRafraichit] = useState(false)

    const charger = useCallback(async () => {
        /* Le profil arrive APRÈS la fin du chargement de la session : tant qu'il manque,
           le squelette reste, jamais l'état vide. */
        if (!profile) return
        try {
            const locaux = await lireDossiers<Dossier>(profile.id)
            if (locaux.length) { setDossiers(locaux); setChargement(false) }
        } catch { /* la base locale n'est qu'un confort */ }
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/dossiers`, { timeoutMs: 10000, headers: { ...(await authHeaders()) } })
            let json: { dossiers?: Dossier[] } = {}
            try { json = JSON.parse(await res.text()) } catch { /* corps illisible */ }
            if (!res.ok || !Array.isArray(json.dossiers)) { setErreur('serveur'); return }
            setErreur(null)
            setDossiers(json.dossiers)
            ecrireMemoire(cle, json.dossiers)
            void enregistrerDossiers(profile.id, json.dossiers as unknown as Array<Record<string, unknown>>)
        } catch {
            setErreur('reseau')
        } finally {
            setChargement(false)
            setRafraichit(false)
        }
    }, [profile, cle])

    /* Demandes envoyées : ce que /api/mobile/recaps renvoie (même mémoire que l'écran Récap). */
    const cleRecaps = cleDuClient(profile?.id, 'recaps')
    const [recaps, setRecaps] = useState<Recap[]>(() => etatMemorise<Recap[]>(cleRecaps, []))
    const chargerRecaps = useCallback(async () => {
        if (!profile) return
        await avecMemoire<Recap[]>(
            cleRecaps,
            async () => {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/recaps`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
                const json = await res.json().catch(() => ({}))
                if (!res.ok || !Array.isArray(json.recaps)) throw new Error(`recaps HTTP ${res.status}`)
                return json.recaps
            },
            liste => setRecaps(liste),
        )
    }, [profile, cleRecaps])

    /* Séjours sur mesure en préparation (g-android-demarches-liste : « Demandes envoyées »). */
    const clePropositions = cleDuClient(profile?.id, 'propositions')
    const [propositions, setPropositions] = useState<Proposition[]>(() => etatMemorise<Proposition[]>(clePropositions, []))
    const chargerPropositions = useCallback(async () => {
        if (!profile) return
        await avecMemoire<Proposition[]>(
            clePropositions,
            async () => {
                const res = await fetchWithTimeout(`${API_BASE}/api/mobile/proposals`, { headers: { ...(await authHeaders()) }, timeoutMs: 15000 })
                if (!res.ok) throw new Error(`proposals HTTP ${res.status}`)
                const json = await res.json().catch(() => ({}))
                return Array.isArray(json.proposals) ? json.proposals : []
            },
            liste => setPropositions(liste),
        )
    }, [profile, clePropositions])
    const preparations = propositions.filter(enPreparation)

    /* Devis de recherche ancestrale à signer (même route et même mémoire que Factures et devis) :
       il s'affiche parmi les démarches, comme la maquette. */
    const cleDocs = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocs, []))
    const chargerDocs = useCallback(async () => {
        if (!profile) return
        await avecMemoire<Invoice[]>(cleDocs, lireDocumentsServeur, liste => setDocs(liste), { fraicheurMs: 0 })
    }, [profile, cleDocs])
    const devisRA = docs.find(d => estDevisRA(d) && estADevisSigner(d)) ?? null

    const toutRelire = useCallback(() => { void charger(); void chargerRecaps(); void chargerPropositions(); void chargerDocs() }, [charger, chargerRecaps, chargerPropositions, chargerDocs])
    useFocusEffect(toutRelire)

    const actifs = dossiers.filter(d => !['termine', 'annule'].includes(statutAffiche(d.status, d.progress)))
    const enCours = actifs[0]
    const autres = dossiers.filter(d => d.id !== enCours?.id)
    const ligneDevisRA = devisRA ? (
        <Ligne
            key="devis-ra"
            titre={t('Recherche ancestrale')}
            picto="arbre"
            droite={<Statut etat="attente" libelle={t('Devis à signer')} />}
            onPress={() => navigation.navigate('Invoices', { ouvrir: devisRA.id })}
        />
    ) : null
    const ouvrir = (d: Dossier) => navigation.navigate('DossierDetail', { dossierId: d.id })

    return (
        <View style={styles.ecran}>
            <ScrollView
                contentContainerStyle={{ paddingBottom: espace.e8 }}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); toutRelire() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <Entete titre={t('Démarches')} actions={<ActionsRacine />} />

                {(chargement || !profile) && !dossiers.length ? (
                    <View style={styles.marges}><SqueletteListe n={3} /></View>
                ) : erreur && !dossiers.length ? (
                    <EtatErreur horsLigne={erreur === 'reseau'} onReessayer={() => { setChargement(true); void charger() }} />
                ) : !dossiers.length && ligneDevisRA ? (
                    <Section titre={t('Vos démarches')}><Groupe>{ligneDevisRA}</Groupe></Section>
                ) : !dossiers.length ? (
                    <EtatVide
                        picto="dossier"
                        titre={t('Aucune démarche pour le moment')}
                        phrase={t('Une démarche apparaît ici dès que vous avez choisi un service et envoyé votre demande.')}
                        action={t('Voir les services')}
                        onAction={() => allerOnglet(navigation, 'Services')}
                    />
                ) : (
                    <>
                        {enCours ? <TuileEnCours dossier={enCours} onPress={() => ouvrir(enCours)} /> : null}
                        {autres.length || ligneDevisRA ? (
                            <Section titre={enCours ? t('Autres démarches') : t('Vos démarches')}>
                                <Groupe>
                                    {ligneDevisRA}
                                    {autres.map(d => {
                                        const s = statutAffiche(d.status, d.progress)
                                        return (
                                            <Ligne
                                                key={d.id}
                                                titre={d.service_type || t('Démarche')}
                                                picto="dossier"
                                                droite={<Statut etat={ETAT[s]} libelle={t(MOT[s])} />}
                                                onPress={() => ouvrir(d)}
                                            />
                                        )
                                    })}
                                </Groupe>
                            </Section>
                        ) : null}
                        {erreur ? (
                            <Text style={[texte.note, styles.horsLigne]}>
                                {erreur === 'reseau' ? t('Hors ligne : démarches de votre dernière connexion.') : t('Actualisation impossible pour le moment. Tirez pour réessayer.')}
                            </Text>
                        ) : null}
                    </>
                )}

                {recaps.length || preparations.length ? (
                    <Section titre={t('Demandes envoyées')}>
                        <Groupe>
                            {preparations.map(p => (
                                <Ligne
                                    key={p.id}
                                    titre={p.destination ? `${t('Séjour sur mesure')}, ${p.destination}` : t('Séjour sur mesure')}
                                    sous={t('L’agence prépare votre proposition')}
                                    picto="valise"
                                    droite={<Statut etat="attente" libelle={t('En préparation')} />}
                                />
                            ))}
                            {recaps.map(r => (
                                <Ligne
                                    key={r.id}
                                    titre={t('Récap MyAfroOrigins')}
                                    sous={`${referenceAffichee(r.reference)}, ${dateLongue(new Date(r.created_at), { day: 'numeric', month: 'long', year: 'numeric' })}`}
                                    picto="document"
                                    onPress={() => navigation.navigate('RecapMyafro')}
                                />
                            ))}
                        </Groupe>
                    </Section>
                ) : null}
            </ScrollView>
        </View>
    )
}

function TuileEnCours({ dossier, onPress }: { dossier: Dossier; onPress: () => void }) {
    const { t } = useLang()
    const s = statutAffiche(dossier.status, dossier.progress)
    const etape = Math.max(1, ETAPES.indexOf(s as typeof ETAPES[number]) + 1)
    const part = typeof dossier.progress === 'number' ? dossier.progress / 100 : etape / ETAPES.length
    const nom = dossier.service_type || t('Démarche')
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="link"
            accessibilityLabel={`${t('Démarche en cours')} : ${nom}, ${t('étape')} ${etape} ${t('sur')} ${ETAPES.length}, ${t(MOT[s])}`}
            style={({ pressed }) => [styles.tuile, pressed && { opacity: 0.92 }]}
        >
            <Image source={require('../../../assets/images/dossier-hero.webp')} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
            <View style={[StyleSheet.absoluteFill, styles.voile]} />
            <View style={styles.tuileBas}>
                <View style={styles.tuileLigne}>
                    <Text style={styles.chiffre} allowFontScaling={false}>{etape}</Text>
                    <View style={styles.tuileTextes}>
                        <Text style={[texte.corpsFort, styles.blanc]} numberOfLines={2}>{nom}</Text>
                        <Text style={[texte.sous, styles.blanc]}>{t('Étape')} {etape} {t('sur')} {ETAPES.length}</Text>
                        <Text style={[texte.titreFort, styles.blanc]}>{t(MOT[s])}</Text>
                    </View>
                </View>
                <Avance part={part} surEncre />
            </View>
        </Pressable>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge },
    tuile: { marginHorizontal: espace.marge, height: 232, borderRadius: rayons.carte, overflow: 'hidden', backgroundColor: couleurs.encre2, justifyContent: 'flex-end' },
    voile: { backgroundColor: 'rgba(0,0,0,0.56)' },
    tuileBas: { padding: espace.e4, gap: espace.e3 },
    tuileLigne: { flexDirection: 'row', alignItems: 'flex-end', gap: espace.e3 },
    chiffre: { fontFamily: polices.fort, fontSize: 112, lineHeight: 112, letterSpacing: -4, color: couleurs.surEncre, fontVariant: ['tabular-nums'] },
    tuileTextes: { flex: 1, paddingBottom: espace.e2 },
    blanc: { color: couleurs.surEncre },
    horsLigne: { color: couleurs.texte2, marginHorizontal: espace.marge + 4, marginTop: espace.e3 },
})
