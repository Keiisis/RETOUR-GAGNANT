/* Aujourd'hui, racine du premier onglet : ce qui attend le client MAINTENANT (Démarches garde tous
   ses dossiers et le catalogue pour en lancer un). Carte Maintenant (l'arbre qui grandit avec la
   démarche en cours), « À faire de votre côté » (pièce obligatoire à ajouter, message à lire, proposition de séjour, devis à signer,
   facture à régler), « À suivre » (prochain rendez-vous, arbre généalogique affecté). Sans démarche :
   la pousse et trois premiers pas. En bas, le conseiller (écrire ou appeler en un geste) et la boutique.
   Rien n'est inventé : chaque ligne vient de la base ou de l'API, et une section
   sans donnée n'est pas affichée. Compteurs : lib/compteurs (même source que la
   pastille de l'onglet Messages). */

import React, { useCallback, useMemo, useState } from 'react'
import { RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { compterRetrouvees, useArbreFamille } from '../../lib/arbre-famille'
import { useProduits } from '../../lib/boutique'
import { useCompteurs } from '../../lib/compteurs'
import { useConseiller } from '../../lib/conseiller'
import { cleDocuments, estADevisSigner, estATraiter, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { FUSEAU_BENIN, dateLongue } from '../../lib/dates'
import { useDossiersServeur } from '../../lib/dossier-nationalite'
import { ETAPES_MOBILE, MOT_ETAPE, phraseEtape, statutAffiche } from '../../lib/statuts'
import { avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import { attendReponse, usePropositions } from '../../lib/propositions'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { allerOnglet } from '../../navigation/aller'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Statut } from '../../components/g/Badge'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { CarteMaintenant, CartePousse } from '../../components/g/CarteMaintenant'
import { EcranRacine } from '../../components/g/EcranRacine'
import { EtatErreur, SqueletteMaintenant } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { VitrineBoutique } from '../../components/g/VitrineBoutique'

/* Étapes d'une démarche : les 6 du site (lib/statuts), Finalisation incluse. */
const ETAPES = ETAPES_MOBILE
const MOT = MOT_ETAPE

interface Rdv { id: string; quand: string; type: string; statut: string }
const TYPE_RDV: Record<string, string> = { visio: 'visio', telephone: 'téléphone', presentiel: 'présentiel' }

export default function HomeScreen() {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { profile } = useAuth()
    const { t } = useLang()
    const { dossier, notifs, messages, erreur, pret, rafraichir } = useCompteurs()
    const [rafraichit, setRafraichit] = useState(false)

    const cleDocs = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocs, []))
    const cleRdv = cleDuClient(profile?.id, 'prochain-rdv')
    const [rdv, setRdv] = useState<Rdv | null>(() => etatMemorise<Rdv | null>(cleRdv, null))

    const { propositions, charger: lirePropositions } = usePropositions(60_000)
    const { arbre, personnes, charger: lireArbre } = useArbreFamille()
    const { nom: conseiller, charger: lireConseiller } = useConseiller()
    const { produits, charger: lireProduits } = useProduits(60 * 60_000)

    const charger = useCallback(async () => {
        if (!profile) return
        void lirePropositions()
        void lireArbre()
        void lireConseiller()
        void lireProduits()
        await rafraichir()
        await avecMemoire<Invoice[]>(cleDocs, lireDocumentsServeur, liste => setDocs(liste), { fraicheurMs: 10_000 })
        await avecMemoire<Rdv | null>(
            cleRdv,
            async () => {
                const email = String(profile.email || '').trim().toLowerCase()
                const criteres = [`client_id.eq.${profile.id}`]
                if (email) criteres.push(`client_email.ilike.${email}`)
                const aujourdhui = new Date().toISOString().slice(0, 10)
                const { data, error } = await supabase
                    .from('rdv_requests')
                    .select('id, date, heure, type, statut')
                    .or(criteres.join(','))
                    .gte('date', aujourdhui)
                    .neq('statut', 'annule')
                    .order('date', { ascending: true })
                    .limit(1)
                if (error) throw new Error(error.message)
                const r = data?.[0] as { id: string; date: string | null; heure: string | null; type: string; statut: string } | undefined
                if (!r || !r.date) return null
                const heure = /^\d{2}:\d{2}/.test(String(r.heure || '')) ? String(r.heure).slice(0, 5) : ''
                return { id: String(r.id), quand: `${r.date}T${heure || '00:00'}:00`, type: r.type, statut: r.statut }
            },
            v => setRdv(v),
            { fraicheurMs: 10_000 },
        )
        setRafraichit(false)
    }, [profile, rafraichir, cleDocs, cleRdv, lirePropositions, lireArbre, lireConseiller, lireProduits])

    useFocusEffect(useCallback(() => { void charger() }, [charger]))

    const aFaire = useMemo(() => docs.filter(estATraiter), [docs])
    const aRepondre = propositions.filter(attendReponse)
    /* Un dossier avance quand ses pièces obligatoires sont là : c'est la première chose à faire. */
    const incomplets = useDossiersServeur()
        .filter(d => !['termine', 'annule'].includes(statutAffiche(d.status, d.progress)))
        .map(d => ({ id: d.id, pieces: (d.pieces_attendues ?? []).filter(p => p.obligatoire && !p.fournie).map(p => t(p.libelle)) }))
        .filter(d => d.pieces.length > 0)
    const retrouvees = compterRetrouvees(personnes)
    const statutDossier = dossier ? statutAffiche(dossier.status, dossier.progress) : null
    const etape = statutDossier ? Math.max(1, ETAPES.indexOf(statutDossier as typeof ETAPES[number]) + 1) : 0
    const suivante = dossier && etape > 0 && etape < ETAPES.length ? MOT[ETAPES[etape]] : undefined

    const aujourdhui = dateLongue(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })
    /* `quand` = date et heure saisies à l'heure de Cotonou, sans fuseau : comparées au jour de Cotonou.
       L'heure reste lue telle quelle (heureBenin la décalerait, la chaîne n'ayant pas de fuseau). */
    const jourBenin = new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU_BENIN }).format(new Date())
    const dateRdv = !rdv ? ''
        : rdv.quand.slice(0, 10) === jourBenin ? t('Aujourd’hui')
            : dateLongue(`${rdv.quand.slice(0, 10)}T12:00:00`, { weekday: 'short', day: 'numeric', month: 'short' })
    const heureRdv = rdv && /T\d{2}:\d{2}/.test(rdv.quand) && !rdv.quand.includes('T00:00') ? rdv.quand.slice(11, 16) : ''
    const enAttente = rdv ? !['confirme', 'confirmed'].includes(rdv.statut) : false

    return (
            <EcranRacine
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
                    titre={t('Aujourd’hui')}
                    sousTitre={aujourdhui.charAt(0).toUpperCase() + aujourdhui.slice(1)}
                    actions={(
                        <ActionsRacine>
                            <BoutonRond
                                picto="cloche"
                                libelle={t('Notifications')}
                                pastille={notifs}
                                onPress={() => navigation.navigate('Notifications')}
                            />
                        </ActionsRacine>
                    )}
            >

                {dossier ? (
                    <View style={styles.marges}>
                        <CarteMaintenant
                            demarche={dossier.service_type || t('Démarche')}
                            etape={etape}
                            etapes={ETAPES.length}
                            mot={t(MOT[statutDossier ?? 'soumis'])}
                            phrase={t(phraseEtape(statutDossier ?? 'soumis', dossier.service_type))}
                            prenom={profile?.prenom}
                            prochaine={suivante ? t(suivante) : undefined}
                            onPress={() => navigation.navigate('DossierDetail')}
                        />
                    </View>
                ) : !pret ? (
                    <View style={styles.marges}><SqueletteMaintenant /></View>
                ) : erreur ? (
                    <EtatErreur onReessayer={() => void charger()} />
                ) : (
                    <View style={styles.marges}>
                        <CartePousse titre={t('Votre retour commence ici')} phrase={t('Lancez votre première démarche. Cet arbre grandira à chaque étape franchie.')}>
                            <Bouton libelle={t('Choisir une démarche')} plein onPress={() => allerOnglet(navigation, 'Dossier')} />
                        </CartePousse>
                    </View>
                )}

                {incomplets.length || aFaire.length || aRepondre.length || messages ? (
                    <Section titre={t('À faire de votre côté')}>
                        <Groupe>
                            {incomplets.map(({ id, pieces }) => (
                                <Ligne
                                    key={id}
                                    titre={pieces.length > 1 ? t('Ajouter {n} pièces à votre dossier', { n: pieces.length }) : pieces[0]}
                                    sous={pieces.length > 1 ? pieces.join(', ') : t('Il manque cette pièce à votre dossier')}
                                    droite={<Text style={[texte.bouton, styles.action]}>{t('Ajouter')}</Text>}
                                    onPress={() => navigation.navigate('DossierDetail', { dossierId: id })}
                                />
                            ))}
                            {messages ? (
                                <Ligne
                                    titre={messages > 1 ? `${t('Lire vos messages')} (${messages})` : t('Lire votre message')}
                                    sous={t('L’agence vous a écrit')}
                                    droite={<Text style={[texte.bouton, styles.action]}>{t('Lire')}</Text>}
                                    onPress={() => allerOnglet(navigation, 'Messages')}
                                />
                            ) : null}
                            {aRepondre.map(p => (
                                <Ligne
                                    key={p.id}
                                    titre={t('Répondre à la proposition de séjour')}
                                    sous={p.destination || t('L’agence a chiffré votre voyage')}
                                    droite={<Text style={[texte.bouton, styles.action]}>{t('Voir')}</Text>}
                                    onPress={() => navigation.navigate('PropositionDetail', { proposalId: p.id })}
                                />
                            ))}
                            {aFaire.map(d => (
                                <Ligne
                                    key={d.id}
                                    titre={estADevisSigner(d) ? t('Signer le devis') : d.type === 'devis' ? t('Régler le devis') : t('Régler la facture')}
                                    sous={d.description || d.invoice_ref}
                                    droite={<Text style={[texte.bouton, styles.action]}>{estADevisSigner(d) ? t('Signer') : t('Régler')}</Text>}
                                    accessibilityLabel={`${estADevisSigner(d) ? t('Signer le devis') : t('Régler')} ${d.description || d.invoice_ref}`}
                                    onPress={() => navigation.navigate('Invoices', { ouvrir: d.id })}
                                />
                            ))}
                        </Groupe>
                    </Section>
                ) : null}

                {rdv || arbre ? (
                    <Section titre={t('À suivre')}>
                        <Groupe>
                            {rdv ? <Ligne
                                titre={t('Rendez-vous')}
                                sous={`${dateRdv}${heureRdv ? `, ${heureRdv}` : ''}, ${t(TYPE_RDV[rdv.type] ?? rdv.type)}`}
                                picto="calendrier"
                                droite={<Statut etat={enAttente ? 'attente' : 'fait'} libelle={enAttente ? t('En attente') : t('Confirmé')} />}
                                onPress={() => navigation.navigate('Appointments')}
                            /> : null}
                            {arbre ? <Ligne
                                titre={t('Arbre généalogique')}
                                sous={retrouvees > 1 ? t('{n} personnes retrouvées', { n: String(retrouvees) })
                                    : retrouvees === 1 ? t('1 personne retrouvée') : t('En préparation par l’équipe')}
                                picto="arbre"
                                onPress={() => navigation.navigate('Genealogie')}
                            /> : null}
                        </Groupe>
                    </Section>
                ) : null}

                {pret && !erreur && !dossier ? (
                    <Section titre={t('Pour commencer')}>
                        <Groupe>
                            <Ligne
                                titre={t('Demander la nationalité béninoise')}
                                sous={t('Un conseiller prépare le dossier avec vous')}
                                picto="document"
                                onPress={() => navigation.navigate('NationaliteVip')}
                            />
                            <Ligne
                                titre={t('Préparer un séjour')}
                                sous={t('Dites-nous vos dates et vos envies')}
                                picto="valise"
                                onPress={() => navigation.navigate('SejourRequest')}
                            />
                            <Ligne
                                titre={t('Parler à un conseiller')}
                                sous={t('Posez vos questions avant de vous lancer')}
                                picto="bulle"
                                onPress={() => allerOnglet(navigation, 'Messages')}
                            />
                        </Groupe>
                    </Section>
                ) : null}

                <Section titre={t('Votre conseiller')}>
                    <View style={styles.conseiller}>
                        <View style={styles.flex}>
                            <Text style={[texte.corpsFort, styles.encre]} numberOfLines={1}>{conseiller || t('Équipe RGB')}</Text>
                            <Text style={[texte.sous, styles.gris]}>{t('Par message ou de vive voix')}</Text>
                        </View>
                        <BoutonRond picto="bulle" libelle={t('Écrire à votre conseiller')} onPress={() => allerOnglet(navigation, 'Messages')} />
                        <BoutonRond picto="telephone" libelle={t('Appeler votre conseiller')} onPress={() => navigation.navigate('Call', dossier?.service_type ? { sujet: dossier.service_type } : undefined)} />
                    </View>
                </Section>

                <VitrineBoutique produits={produits} />
            </EcranRacine>
    )
}

const styles = StyleSheet.create({
    marges: { marginHorizontal: espace.marge },
    action: { color: couleurs.actionTexte },
    conseiller: {
        flexDirection: 'row', alignItems: 'center', gap: espace.e1,
        minHeight: 72, paddingLeft: espace.e4, paddingRight: espace.e2, borderRadius: rayons.carte, backgroundColor: couleurs.surface,
    },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
