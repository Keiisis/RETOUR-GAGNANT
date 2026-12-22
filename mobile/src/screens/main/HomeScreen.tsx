/* Aujourd'hui (carte-g n° 8, g-android-aujourdhui.html) : racine du premier onglet.
   Barre d'application (Recherche, Notifications avec pastille, avatar), grand titre
   et date, carte Maintenant à l'encre (la démarche en cours), « À faire de votre
   côté » (devis à signer, facture à régler), « À suivre » (prochain rendez-vous).
   Rien n'est inventé : chaque ligne vient de la base ou de l'API, et une section
   sans donnée n'est pas affichée. Compteurs : lib/compteurs (même source que la
   pastille de l'onglet Messages). */

import React, { useCallback, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { couleurs, espace, texte } from '../../config/theme'
import { useCompteurs } from '../../lib/compteurs'
import { cleDocuments, estADevisSigner, estATraiter, lireDocumentsServeur, type Invoice } from '../../lib/documents-liste'
import { FUSEAU_BENIN, dateLongue } from '../../lib/dates'
import { ETAPES_MOBILE, MOT_ETAPE, statutAffiche } from '../../lib/statuts'
import { avecMemoire, cleDuClient, etatMemorise } from '../../lib/memoire'
import type { RootStackParamList } from '../../navigation/AppNavigator'
import { allerOnglet } from '../../navigation/aller'
import { ActionsRacine } from '../../components/g/ActionsRacine'
import { Statut } from '../../components/g/Badge'
import { BoutonRond } from '../../components/g/Bouton'
import { CarteMaintenant } from '../../components/g/CarteMaintenant'
import { Entete } from '../../components/g/Entete'
import { EtatErreur, EtatVide, SqueletteMaintenant } from '../../components/g/Etats'
import { Groupe, Ligne, Section } from '../../components/g/Liste'

/* Étapes d'une démarche : les 6 du site (lib/statuts), Finalisation incluse. */
const ETAPES = ETAPES_MOBILE
const MOT = MOT_ETAPE

interface Rdv { id: string; quand: string; type: string; statut: string }
const TYPE_RDV: Record<string, string> = { visio: 'visio', telephone: 'téléphone', presentiel: 'présentiel' }

export default function HomeScreen() {
    const navigation = useNavigation<NavigationProp<RootStackParamList>>()
    const { profile } = useAuth()
    const { t } = useLang()
    const { dossier, notifs, erreur, pret, rafraichir } = useCompteurs()
    const [rafraichit, setRafraichit] = useState(false)

    const cleDocs = cleDocuments(profile?.id)
    const [docs, setDocs] = useState<Invoice[]>(() => etatMemorise<Invoice[]>(cleDocs, []))
    const cleRdv = cleDuClient(profile?.id, 'prochain-rdv')
    const [rdv, setRdv] = useState<Rdv | null>(() => etatMemorise<Rdv | null>(cleRdv, null))

    const charger = useCallback(async () => {
        if (!profile) return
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
    }, [profile, rafraichir, cleDocs, cleRdv])

    useFocusEffect(useCallback(() => { void charger() }, [charger]))

    const aFaire = useMemo(() => docs.filter(estATraiter), [docs])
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
        <View style={styles.ecran}>
            <ScrollView
                contentContainerStyle={{ paddingBottom: espace.e8 }}
                refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => { setRafraichit(true); void charger() }} tintColor={couleurs.action} colors={[couleurs.action]} />}
            >
                <Entete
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
                />

                {dossier ? (
                    <View style={styles.marges}>
                        <CarteMaintenant
                            demarche={dossier.service_type || t('Démarche')}
                            etape={etape}
                            etapes={ETAPES.length}
                            mot={t(MOT[statutDossier ?? 'soumis'])}
                            part={Math.max(0, Math.min(100, dossier.progress)) / 100}
                            prochaine={suivante ? t(suivante) : undefined}
                            onPress={() => navigation.navigate('DossierDetail')}
                        />
                    </View>
                ) : !pret ? (
                    <View style={styles.marges}><SqueletteMaintenant /></View>
                ) : erreur ? (
                    <EtatErreur onReessayer={() => void charger()} />
                ) : (
                    <EtatVide
                        picto="dossier"
                        titre={t('Aucune démarche en cours')}
                        phrase={t('Votre suivi apparaîtra ici dès que l’agence aura ouvert votre dossier.')}
                        action={t('Voir les services')}
                        onAction={() => allerOnglet(navigation, 'Services')}
                    />
                )}

                {aFaire.length ? (
                    <Section titre={t('À faire de votre côté')}>
                        <Groupe>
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

                {rdv ? (
                    <Section titre={t('À suivre')}>
                        <Groupe>
                            <Ligne
                                titre={t('Rendez-vous')}
                                sous={`${dateRdv}${heureRdv ? `, ${heureRdv}` : ''}, ${t(TYPE_RDV[rdv.type] ?? rdv.type)}`}
                                picto="calendrier"
                                droite={<Statut etat={enAttente ? 'attente' : 'fait'} libelle={enAttente ? t('En attente') : t('Confirmé')} />}
                                onPress={() => navigation.navigate('Appointments')}
                            />
                        </Groupe>
                    </Section>
                ) : null}
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge },
    action: { color: couleurs.actionTexte },
})
