/* Arbre généalogique (plan de composition de famille) : l'arbre que l'équipe construit et affecte au
   client, en LECTURE (trees.user_id = utilisateur connecté, RLS). Vue Arbre (components/g/ArbreFamille)
   ou Liste. Sans arbre affecté : vous au pied, les places à retrouver, et où en est la demande. */

import React, { useCallback, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as FileSystem from 'expo-file-system/legacy'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { ArbreFamille, Portrait } from '../../components/g/ArbreFamille'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { authHeaders } from '../../config/api'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { TITRES_NIVEAU, compterRetrouvees, lienDe, nomDe, placer, useArbreFamille, type Personne } from '../../lib/arbre-famille'
import { useCompteurs } from '../../lib/compteurs'
import { dateLongue } from '../../lib/dates'
import { cleDocuments, estADevisSigner, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { toast } from '../../lib/feedback'
import { avecMemoire, etatMemorise } from '../../lib/memoire'
import { allerOnglet } from '../../navigation/aller'
import type { RootStackParamList } from '../../navigation/AppNavigator'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* expo-sharing est un module NATIF : chargé paresseusement, son absence est tolérée. */
function chargerPartage(): { isAvailableAsync: () => Promise<boolean>; shareAsync: (u: string, o?: object) => Promise<void> } | null {
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require('expo-sharing')
    } catch {
        return null
    }
}

const jourDe = (d: string) => dateLongue(`${d.slice(0, 10)}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' }) || d

export default function GenealogieScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList> }) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const { profile } = useAuth()
    const { arbre, personnes, chargement, erreur, charger } = useArbreFamille(0)
    const { dossier } = useCompteurs()
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocuments(profile?.id), []))
    const [vue, setVue] = useState<'arbre' | 'liste'>('arbre')
    const [choisie, setChoisie] = useState<Personne | null>(null)
    const [telechargement, setTelechargement] = useState(false)

    useFocusEffect(useCallback(() => {
        void charger()
        void avecMemoire<Invoice[]>(cleDocuments(profile?.id), lireDocumentsServeur, l => setDocs(l), { fraicheurMs: 60_000 })
    }, [charger, profile?.id]))

    /* Vous figurez toujours au pied de l'arbre, même avant que l'équipe l'ouvre. */
    const gens = useMemo<Personne[]>(() => (personnes.some(p => p.is_self || p.relation_role === 'self') ? personnes
        : [...personnes, { id: 'vous', is_self: true, relation_role: 'self', first_name: profile?.prenom, last_name: profile?.nom }]), [personnes, profile?.prenom, profile?.nom])
    const plan = useMemo(() => placer(gens, 1), [gens])
    const retrouvees = compterRetrouvees(gens)

    /* Où en est la demande, tant qu'aucun arbre n'est affecté. */
    const devis = docs.find(d => d.type === 'devis' && /ancestr/i.test(`${d.description ?? ''} ${d.invoice_ref}`)) ?? null
    const enCours = devis?.status === 'paid' || /ancestr|g[ée]n[ée]alog/i.test(dossier?.service_type ?? '')
    const suite = arbre ? null
        : enCours ? { titre: t('Votre arbre est en préparation'), phrase: t('Notre équipe retrouve votre lignée. Chaque personne identifiée apparaîtra ici.') }
            : devis ? {
                titre: estADevisSigner(devis) ? t('Votre devis vous attend') : t('Votre devis est à régler'),
                phrase: t('La recherche commence dès que le devis est réglé.'),
                bouton: t('Voir mon devis'), aller: () => navigation.navigate('Invoices', { ouvrir: devis.id }),
            } : {
                titre: t('Votre lignée commence par vous'),
                phrase: t('Nos chercheurs remontent les archives pour retrouver ceux qui vous précèdent.'),
                bouton: t('Découvrir la recherche ancestrale'), aller: () => navigation.navigate('RechercheAncestrale'),
            }

    const telecharger = useCallback(async () => {
        if (!arbre || telechargement) return
        setTelechargement(true)
        try {
            const res = await fetch(`${API_BASE}/api/genealogie/dossier-pdf`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify({ tree_id: arbre.id, dossier_type: 'both' }),
            })
            if (!res.ok) {
                /* Détail technique au journal seulement ; à l'écran, une phrase française fixe. */
                if (__DEV__) console.warn('[Genealogie] PDF refusé', res.status)
                toast(t('Téléchargement impossible'), t('Le document n’a pas pu être préparé. Réessayez dans quelques minutes.'))
                return
            }
            const octets = new Uint8Array(await res.arrayBuffer())
            let binaire = ''
            for (let i = 0; i < octets.length; i++) binaire += String.fromCharCode(octets[i])
            const encoder = (globalThis as { btoa?: (s: string) => string }).btoa
            if (!encoder) throw new Error(t('Encodage indisponible sur cet appareil'))
            const chemin = `${FileSystem.cacheDirectory}Plan-de-composition-familiale.pdf`
            await FileSystem.writeAsStringAsync(chemin, encoder(binaire), { encoding: FileSystem.EncodingType.Base64 })
            const partage = chargerPartage()
            if (partage && await partage.isAvailableAsync().catch(() => false)) {
                await partage.shareAsync(chemin, { mimeType: 'application/pdf', dialogTitle: t('Plan de composition familiale') })
            } else {
                toast(t('Document enregistré'), t('Votre plan a été enregistré sur le téléphone.'))
            }
        } catch (e) {
            if (__DEV__) console.warn('[Genealogie] téléchargement', e)
            toast(t('Téléchargement impossible'), t('Vérifiez votre connexion puis réessayez.'))
        } finally {
            setTelechargement(false)
        }
    }, [arbre, telechargement, t])

    const personne = (p: Personne) => (
        <Ligne key={p.id} titre={nomDe(p) || t('Sans nom')} sous={p.is_self ? t('Vous') : t(lienDe(p.relation_role))} droite={<Portrait personne={p} photo={p.is_self ? profile?.avatar_url : null} taille={40} />} onPress={() => setChoisie(p)} />
    )
    const section = (titre: string, contenu: React.ReactNode[]) => (contenu.length ? <Section key={titre} titre={titre}><Groupe>{contenu}</Groupe></Section> : null)
    const ordre = plan.noeuds.slice().sort((a, b) => a.x - b.x)

    return (
        <View style={styles.ecran}>
            <Entete
                titre={t('Arbre généalogique')}
                mode="poussee"
                onRetour={() => navigation.goBack()}
                actions={arbre && retrouvees ? <BoutonRond picto="telecharger" libelle={t('Télécharger le plan en PDF')} onPress={() => void telecharger()} /> : null}
            />
            {chargement ? <View style={styles.segments}><SqueletteListe n={4} /></View> : erreur && !personnes.length ? (
                <EtatErreur phrase={t('L’arbre ne se charge pas pour le moment. Vérifiez votre connexion, puis réessayez.')} onReessayer={() => void charger()} />
            ) : (
                <>
                    {retrouvees ? (
                        <View style={styles.segments}>
                            <Segmente<'arbre' | 'liste'>
                                libelle={t('Affichage')}
                                valeur={vue}
                                onChange={setVue}
                                segments={[{ cle: 'arbre', libelle: t('Arbre') }, { cle: 'liste', libelle: t('Liste') }]}
                            />
                            <Text style={[texte.sous, styles.gris]}>
                                {retrouvees > 1 ? t('{n} personnes retrouvées', { n: retrouvees }) : t('1 personne retrouvée')}
                                {plan.autres.length && vue === 'arbre' ? `, ${t('{n} en liste seulement', { n: plan.autres.length })}` : ''}
                            </Text>
                        </View>
                    ) : null}

                    {vue === 'arbre' ? <ArbreFamille personnes={gens} photoVous={profile?.avatar_url} bas={suite ? rayons.feuille : insets.bottom} onPersonne={setChoisie} /> : (
                        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + espace.e8 }}>
                            {TITRES_NIVEAU.map((titre, n) => section(t(titre), ordre.filter(x => (n === 4 ? x.niveau >= 4 : x.niveau === n) && (n > 0 || x === plan.vous)).map(x => (
                                x.personne ? personne(x.personne) : <Ligne key={x.cle} type="valeur" titre={t(x.lien)} valeur={t('À retrouver')} />
                            ))))}
                            {section(t('Autour de vous'), ordre.filter(x => x.niveau < 1 && x !== plan.vous && x.personne).map(x => personne(x.personne as Personne)))}
                            {section(t('Autres membres de la famille'), plan.autres.map(personne))}
                            <Section>
                                <Groupe>
                                    <Ligne titre={t('Compléter avec mon conseiller')} sous={t('Un nom, une date, une photo à ajouter')} picto="bulle" onPress={() => allerOnglet(navigation, 'Messages')} />
                                </Groupe>
                            </Section>
                        </ScrollView>
                    )}

                    {suite ? (
                        <View style={[styles.suite, { paddingBottom: insets.bottom + espace.e5 }]}>
                            <Text style={[texte.titreSection, styles.encre]}>{suite.titre}</Text>
                            <Text style={[texte.sous, styles.gris]}>{suite.phrase}</Text>
                            {suite.bouton ? <Bouton libelle={suite.bouton} onPress={suite.aller} plein style={styles.suiteBouton} /> : null}
                        </View>
                    ) : null}
                </>
            )}

            <Feuille visible={!!choisie} onFermer={() => setChoisie(null)} crans={['moyen']}>
                {choisie ? (
                    <>
                        <View style={styles.fiche}>
                            <Portrait personne={choisie} photo={choisie.is_self ? profile?.avatar_url : null} taille={88} />
                            <Text style={[texte.titreFort, styles.encre, styles.centre]} accessibilityRole="header">{nomDe(choisie)}</Text>
                            <Text style={[texte.sous, styles.gris]}>{choisie.is_self ? t('Vous') : t(lienDe(choisie.relation_role))}</Text>
                        </View>
                        <Section>
                            <Groupe>
                                <Ligne type="valeur" titre={t('Naissance')} sous={choisie.birth_place || undefined} valeur={choisie.birth_date ? jourDe(choisie.birth_date) : t('Date à retrouver')} />
                                {choisie.death_date || choisie.death_place ? <Ligne type="valeur" titre={t('Décès')} sous={choisie.death_place || undefined} valeur={choisie.death_date ? jourDe(choisie.death_date) : t('Date à retrouver')} /> : null}
                            </Groupe>
                        </Section>
                        {choisie.notes ? <Text style={[texte.corps, styles.encre, styles.notes]}>{choisie.notes}</Text> : null}
                        <Section>
                            <Groupe>
                                <Ligne titre={t('Compléter avec mon conseiller')} sous={t('Un nom, une date, une photo à ajouter')} picto="bulle" onPress={() => { setChoisie(null); allerOnglet(navigation, 'Messages') }} />
                            </Groupe>
                        </Section>
                    </>
                ) : null}
            </Feuille>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    centre: { textAlign: 'center' },
    segments: { marginHorizontal: espace.marge, marginTop: espace.e2, marginBottom: espace.e3, gap: espace.e2 },
    /* Posée sur la terre de l'arbre, comme une feuille du bas. */
    suite: { marginTop: -rayons.feuille, padding: espace.e5, borderTopLeftRadius: rayons.feuille, borderTopRightRadius: rayons.feuille, backgroundColor: couleurs.surface, gap: espace.e1 },
    suiteBouton: { marginTop: espace.e3 },
    fiche: { alignItems: 'center', gap: espace.e2, paddingHorizontal: espace.gouttiere },
    notes: { marginTop: espace.e4 },
})
