/* Racine de l'onglet Démarches : TOUS les dossiers du client, puis de quoi en lancer un.
   En tête, la démarche en cours en tuile photo (grand chiffre d'étape, ligne d'avancement) ;
   « Autres démarches » (état écrit) ; « Demandes envoyées » ; enfin le catalogue des services
   (Catalogue.tsx), donc jamais d'écran vide. Le suivi d'une démarche (DossierScreen) est POUSSÉ.
   Données : base locale d'abord, puis /api/mobile/dossiers (même source et même
   mémoire que DossierScreen) ; une réponse en erreur ne remplace jamais la liste. */

import React, { useCallback, useState } from 'react'
import { RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, type NavigationProp, useNavigation } from '@react-navigation/native'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, palette, polices, rayons, texte } from '../../config/theme'
import { fetchWithTimeout } from '../../lib/fetch'
import { lireDossiers, enregistrerDossiers } from '../../lib/db/depots'
import { aEnMemoire, avecMemoire, cleDuClient, ecrireMemoire, etatMemorise } from '../../lib/memoire'
import { dateLongue } from '../../lib/dates'
import { enPreparation, estEnvoyee, statutProposition, usePropositions } from '../../lib/propositions'
import { referenceAffichee } from '../../lib/reference'
import { cleDocuments, estADevisSigner, estDevisRA, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { ETAPES_MOBILE, MOT_ETAPE, statutAffiche, type DossierMobileStatut } from '../../lib/statuts'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Appui } from '../../components/g/Appui'
import { Familles, useCatalogue } from '../../components/g/Catalogue'
import { EcranRacine } from '../../components/g/EcranRacine'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Statut, type EtatStatut } from '../../components/g/Badge'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Avance } from '../../components/g/CarteMaintenant'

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

export default function DemarchesScreen() {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { profile } = useAuth()
    const { t } = useLang()
    const cle = cleDuClient(profile?.id, 'dossiers-affichage')
    const [dossiers, setDossiers] = useState<Dossier[]>(() => etatMemorise<Dossier[]>(cle, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState<'reseau' | 'serveur' | null>(null)
    const [rafraichit, setRafraichit] = useState(false)
    const catalogue = useCatalogue()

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

    /* Séjours sur mesure : en préparation chez l'agence, puis proposition reçue (lisible, à signer, réglée). */
    const { propositions, charger: chargerPropositions } = usePropositions()
    const preparations = propositions.filter(enPreparation)
    const recues = propositions.filter(estEnvoyee)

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
            <EcranRacine
                titre={t('Démarches')}
                actions={<ActionsRacine />}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); toutRelire(); void catalogue.relire() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                {(chargement || !profile) && !dossiers.length ? (
                    <View style={styles.marges}><SqueletteListe n={3} /></View>
                ) : erreur && !dossiers.length ? (
                    <EtatErreur horsLigne={erreur === 'reseau'} onReessayer={() => { setChargement(true); void charger() }} />
                ) : !dossiers.length && ligneDevisRA ? (
                    <Section titre={t('Vos démarches')}><Groupe>{ligneDevisRA}</Groupe></Section>
                ) : !dossiers.length ? null : (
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

                {recaps.length || preparations.length || recues.length ? (
                    <Section titre={t('Demandes envoyées')}>
                        <Groupe>
                            {recues.map(p => {
                                const e = statutProposition(p)
                                return (
                                    <Ligne
                                        key={p.id}
                                        titre={p.destination ? `${t('Séjour sur mesure')}, ${p.destination}` : t('Séjour sur mesure')}
                                        sous={t('Votre proposition est arrivée')}
                                        picto="valise"
                                        droite={<Statut etat={e.etat} libelle={t(e.libelle)} />}
                                        onPress={() => navigation.navigate('PropositionDetail', { proposalId: p.id })}
                                    />
                                )
                            })}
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

                {catalogue.services.length ? (
                    <>
                        <View style={styles.lancer}>
                            <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">
                                {dossiers.length ? t('Lancer une autre démarche') : t('Lancer une démarche')}
                            </Text>
                            <Text style={[texte.sous, styles.gris]}>{t('Choisissez ce que vous voulez obtenir. Son suivi s’affichera en haut de cet écran.')}</Text>
                        </View>
                        <Familles services={catalogue.services} />
                    </>
                ) : catalogue.chargement ? (
                    <View style={[styles.marges, styles.attend]}><SqueletteListe n={4} /></View>
                ) : catalogue.erreur && !erreur ? (
                    <EtatErreur onReessayer={() => void catalogue.relire()} />
                ) : !dossiers.length && !erreur ? (
                    <EtatVide picto="dossier" titre={t('Aucune démarche pour le moment')} phrase={t('Écrivez à votre conseiller : il ouvre votre dossier avec vous.')} />
                ) : null}
            </EcranRacine>
    )
}

function TuileEnCours({ dossier, onPress }: { dossier: Dossier; onPress: () => void }) {
    const { t } = useLang()
    const s = statutAffiche(dossier.status, dossier.progress)
    const etape = Math.max(1, ETAPES.indexOf(s as typeof ETAPES[number]) + 1)
    const nom = dossier.service_type || t('Démarche')
    return (
        <Appui
            onPress={onPress}
            accessibilityRole="link"
            accessibilityLabel={`${t('Démarche en cours')} : ${nom}, ${t('étape')} ${etape} ${t('sur')} ${ETAPES.length}, ${t(MOT[s])}`}
            style={styles.tuile}
        >
            <View style={styles.tuileBas}>
                <View style={styles.tuileLigne}>
                    <Text style={styles.chiffre} allowFontScaling={false}>{etape}</Text>
                    <View style={styles.tuileTextes}>
                        <Text style={[texte.titreFort, styles.blanc]} numberOfLines={2}>{nom}</Text>
                        <Text style={[texte.sous, styles.pale]}>{t('Étape')} {etape} {t('sur')} {ETAPES.length}, {t(MOT[s])}</Text>
                    </View>
                </View>
                <Avance part={etape / ETAPES.length} surEncre />
            </View>
        </Appui>
    )
}

const styles = StyleSheet.create({
    marges: { marginHorizontal: espace.marge },
    lancer: { marginHorizontal: espace.gouttiere, marginTop: espace.e6, gap: espace.e1 },
    attend: { marginTop: espace.e5 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    tuile: { marginHorizontal: espace.marge, borderRadius: rayons.carte, overflow: 'hidden', backgroundColor: couleurs.emblemeFond },
    tuileBas: { padding: espace.e5, gap: espace.e4 },
    tuileLigne: { flexDirection: 'row', alignItems: 'center', gap: espace.e4 },
    chiffre: { fontFamily: polices.fort, fontSize: 88, lineHeight: 88, letterSpacing: -3, color: palette.jaune, fontVariant: ['tabular-nums'] },
    tuileTextes: { flex: 1, gap: espace.e1 },
    blanc: { color: couleurs.surEncre },
    pale: { color: couleurs.surEncre2 },
    horsLigne: { color: couleurs.texte2, marginHorizontal: espace.marge + 4, marginTop: espace.e3 },
})
