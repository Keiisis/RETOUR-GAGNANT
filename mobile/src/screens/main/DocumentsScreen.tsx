/* Documents : ce que l'agence vous envoie (attestations, récapitulatifs, contrats signés) et les pièces
   que vous lui avez envoyées. Les factures, devis à signer et reçus vivent dans Compte, Factures et devis. Une seule route serveur (/api/mobile/documents) décide de ce qui
   appartient au client ; l'écran l'affiche, ouvre le fichier ou l'écran qui sait le traiter. */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { authHeaders } from '../../config/api'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { dateLongue } from '../../lib/dates'
import { toast } from '../../lib/feedback'
import { fetchWithTimeout } from '../../lib/fetch'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

type Nav = NativeStackNavigationProp<RootStackParamList, 'Documents'>
type Categorie = 'livrable' | 'facture' | 'devis' | 'proposition' | 'recap' | 'piece'
type Filtre = 'tout' | 'attestations' | 'recaps' | 'contrats' | 'pieces'

interface Doc {
    id: string; categorie: Categorie; titre: string; detail: string; date: string
    /** Lien signé, court : présent quand un fichier est téléchargeable. */
    lien?: string | null
    /** Analyse rédigée par l'agence, à lire dans l'application. */
    texte?: string | null
    cible?: string | null
    cibleId?: string | null
}

/* Un devis ne devient un « contrat signé » qu'une fois signé (le détail serveur dit « signée » / « accepted »). */
const estSigne = (d: Doc) => d.categorie === 'devis' && /sign|accept/i.test(d.detail)
const genre = (d: Doc): Exclude<Filtre, 'tout'> | null =>
    d.categorie === 'livrable' ? 'attestations' : d.categorie === 'recap' ? 'recaps' : d.categorie === 'piece' ? 'pieces' : estSigne(d) ? 'contrats' : null

const LIBELLE_STATUT: Record<string, string> = {
    envoye: 'En attente', accepte: 'Signé', paye: 'Payé', accepted: 'Acceptée', paid: 'Réglée',
}

function dateCourte(iso: string): string {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? '' : dateLongue(d, { day: 'numeric', month: 'long', year: 'numeric' })
}

export default function DocumentsScreen({ navigation }: { navigation: Nav }) {
    const insets = useSafeAreaInsets()
    const { profile } = useAuth()
    const { t } = useLang()

    const cle = cleDuClient(profile?.id, 'mes-documents')
    const [docs, setDocs] = useState<Doc[]>(() => etatMemorise<Doc[]>(cle, []))
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)
    const [rafraichit, setRafraichit] = useState(false)
    const [filtre, setFiltre] = useState<Filtre>('tout')
    const [lecture, setLecture] = useState<Doc | null>(null)

    const rassembler = useCallback(async (): Promise<Doc[]> => {
        const res = await fetchWithTimeout(`${API_BASE}/api/mobile/documents`, { headers: { ...(await authHeaders()) }, timeoutMs: 20000 })
        /* Réponse en erreur : lever, sinon une liste VIDE écraserait la mémoire. */
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = await res.json().catch(() => ({}))
        return Array.isArray(json.documents) ? json.documents as Doc[] : []
    }, [])

    const charger = useCallback(async () => {
        const r = await avecMemoire<Doc[]>(cle, rassembler, liste => setDocs(liste))
        setErreur(!r.ok && !aEnMemoire(cle))
        setChargement(false)
        setRafraichit(false)
    }, [cle, rassembler])
    useEffect(() => { if (profile) void charger(); else setChargement(false) }, [profile, charger])

    const gardes = useMemo(() => docs.filter(d => genre(d) !== null), [docs])
    const visibles = useMemo(() => filtre === 'tout' ? gardes : gardes.filter(d => genre(d) === filtre), [gardes, filtre])

    /* La donnée décide : un fichier existe → on l'ouvre ; sinon on renvoie vers l'écran qui sait le traiter. */
    const ouvrir = (d: Doc) => {
        if (d.lien) {
            Linking.openURL(d.lien).catch(() => toast(t('Ouverture impossible'), t('Réessayez dans un instant.')))
            return
        }
        if (d.texte) { setLecture(d); return }
        if (d.cible === 'PropositionDetail' && d.cibleId) { navigation.navigate('PropositionDetail', { proposalId: d.cibleId }); return }
        if (d.cible === 'Invoices') { navigation.navigate('Invoices'); return }
        if (d.cible === 'RecapMyafroDemande') { navigation.navigate('RecapMyafroDemande'); return }
        allerOnglet(navigation, 'Dossier')
    }

    const detail = (d: Doc) => String(d.detail || '').split(' · ').map(x => (LIBELLE_STATUT[x] ? t(LIBELLE_STATUT[x]) : x.replace(/ XOF$/, ' FCFA'))).filter(Boolean).join(', ')
    const titreGenre = (d: Doc) => t(d.categorie === 'recap' ? 'Récapitulatif' : genre(d) === 'attestations' ? 'Attestation' : genre(d) === 'pieces' ? 'Pièce envoyée' : 'Contrat signé')

    return (
        <View style={styles.ecran}>
            <Entete mode="poussee" titre={t('Documents')} onRetour={navigation.goBack} />
            {chargement ? (
                <View style={styles.marges}><SqueletteListe n={4} /></View>
            ) : erreur ? (
                <EtatErreur phrase={t('Vos documents ne se chargent pas pour le moment.')} onReessayer={() => { setChargement(true); void charger() }} />
            ) : (
                <ScrollView
                    contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}
                    refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                >
                    {/* Puces de filtre M3 (état d'affichage) : une seule active, défilement horizontal. */}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.puces} accessibilityRole="tablist">
                        {([['tout', 'Tout'], ['attestations', 'Attestations'], ['recaps', 'Récapitulatifs'], ['contrats', 'Contrats signés'], ['pieces', 'Pièces envoyées']] as const).map(([cle, lib]) => {
                            const actif = filtre === cle
                            return (
                                <Pressable
                                    key={cle}
                                    onPress={() => setFiltre(cle)}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: actif }}
                                    android_ripple={{ color: couleurs.presse }}
                                    style={[styles.puce, actif && styles.puceActive]}
                                >
                                    {actif ? <Picto name="coche" size={16} color={couleurs.indicateurEncre} strokeWidth={2.2} /> : null}
                                    <Text style={[texte.bouton, { color: actif ? couleurs.indicateurEncre : couleurs.texte }]}>{t(lib)}</Text>
                                </Pressable>
                            )
                        })}
                    </ScrollView>
                    {visibles.length === 0 ? (
                        <EtatVide
                            picto="document"
                            titre={t('Aucun document pour le moment')}
                            phrase={filtre === 'pieces'
                                ? t('Les pièces que vous joignez à un dossier apparaîtront ici.')
                                : t('Vos attestations, récapitulatifs et contrats signés apparaîtront ici dès que l’agence les aura envoyés.')}
                        />
                    ) : (
                        <Section>
                            <Groupe>
                                {visibles.map(d => (
                                    <Ligne
                                        key={`${d.categorie}-${d.id}`}
                                        titre={d.titre}
                                        sous={[titreGenre(d), dateCourte(d.date), detail(d)].filter(Boolean).join(', ')}
                                        picto="document"
                                        onPress={() => ouvrir(d)}
                                    />
                                ))}
                            </Groupe>
                        </Section>
                    )}
                </ScrollView>
            )}

            <Feuille visible={!!lecture} onFermer={() => setLecture(null)} titre={lecture?.titre} crans={['large']}>
                <Text style={[texte.corps, styles.texte]}>{lecture?.texte}</Text>
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e2 },
    puces: { gap: espace.e2, paddingHorizontal: espace.marge, paddingTop: espace.e2 },
    puce: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: espace.e1, paddingHorizontal: espace.e4, borderRadius: rayons.petit, borderWidth: 1, borderColor: couleurs.contour },
    puceActive: { backgroundColor: couleurs.indicateur, borderColor: couleurs.indicateur },
    texte: { color: couleurs.texte },
})
