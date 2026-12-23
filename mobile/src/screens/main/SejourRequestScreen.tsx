/* Préparer mon séjour, Tourisme et culture (g-services\gs-sejour.html).
   Formulaire en 4 parties, plein écran, « Fermer » : 1. Quand venir ; 2. Où aller (le
   rang de chaque lieu = l'ordre du parcours) ; 3. Ce que je veux vivre ; 4. Rendez-vous
   (sélecteur canon). Une seule soumission : POST /api/mobile/tourisme/sejour crée le
   rendez-vous ET le parcours, et prévient l'équipe. Rien de choisi au départ ; le
   bouton d'avancée est inactif tant qu'un obligatoire manque, la raison écrite. */

import React, { useEffect, useMemo, useRef, useState } from 'react'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { usePreventRemove } from '@react-navigation/native'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Avance } from '../../components/g/CarteMaintenant'
import { Champ, ChampChoix } from '../../components/g/Champ'
import { Entete } from '../../components/g/Entete'
import { useJoursLibres } from '../../components/g/FeuilleRdvService'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'
import { EtatVide } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { SelecteurRdv, type DemandeRdv } from '../../components/g/SelecteurRdv'
import { cibles, couleurs, espace, texte } from '../../config/theme'
import { authHeaders } from '../../config/api'
import { useLang } from '../../contexts/LangContext'
import { useAuth } from '../../contexts/AuthContext'
import { confirm, toast } from '../../lib/feedback'
import { fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { dateLongue } from '../../lib/dates'
import { cleDuClient, ecrireMemoire, lireMemoire, oublierMemoire } from '../../lib/memoire'
import { allerOnglet } from '../../navigation/aller'

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'

/* Les lieux que l'agence dessert réellement : la liste guide, elle n'enferme pas. */
const LIEUX = ['Ouidah', 'Abomey', 'Ganvié', 'Cotonou', 'Grand-Popo', 'Natitingou', 'Tanguiéta', 'Porto-Novo', 'Possotomè', 'Dassa']
const ACTIVITES = [
    'Route des esclaves', 'Palais royaux d’Abomey', 'Cérémonie Vaudou', 'Village lacustre', 'Cascades de Tanongou',
    'Parc de la Pendjari', 'Ateliers d’artisanat', 'Rencontre de dignitaires', 'Recherche de mes racines', 'Cuisine béninoise', 'Plages et détente',
]
const PARTIES = ['Quand souhaitez-vous venir ?', 'Où voulez-vous aller ?', 'Que voulez-vous vivre ?', 'Rendez-vous']
const SUIVANTES = ['Où aller', 'Ce que je veux vivre', 'Rendez-vous']

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Date au sélecteur système, jamais au clavier : Android = dialogue M3 ; iOS = calendrier en feuille
    validé par « OK » ; aperçu web = sélecteur du navigateur. Minimum : aujourd'hui (ou l'arrivée pour le départ). */
function ChampDate({ libelle, valeur, minimum, onChange }: { libelle: string; valeur: string; minimum?: string; onChange: (v: string) => void }) {
    const { t } = useLang()
    const [feuille, setFeuille] = useState(false)
    const champWeb = useRef<{ showPicker?: () => void; click: () => void } | null>(null)
    const min = minimum ? new Date(`${minimum}T12:00:00`) : new Date()
    const valeurDate = valeur ? new Date(`${valeur}T12:00:00`) : min
    const [brouillon, setBrouillon] = useState<Date>(valeurDate)
    const ouvrir = () => {
        if (Platform.OS === 'android') {
            /* « Annuler » renvoie aussi une date (la valeur d'ouverture) : seul « OK » (`set`) choisit. */
            DateTimePickerAndroid.open({ value: valeurDate, minimumDate: min, mode: 'date', onChange: (e, d) => { if (e.type === 'set' && d) onChange(iso(d)) } })
        } else if (Platform.OS === 'ios') { setBrouillon(valeurDate); setFeuille(true) }
        else if (champWeb.current?.showPicker) champWeb.current.showPicker()
        else champWeb.current?.click()
    }
    const lisible = valeur ? dateLongue(new Date(`${valeur}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : null
    return (
        <View>
            <ChampChoix libelle={libelle} valeur={lisible} onPress={ouvrir} />
            {Platform.OS === 'web' ? React.createElement('input', {
                ref: champWeb, type: 'date', min: iso(min), value: valeur, tabIndex: -1, 'aria-hidden': true,
                onChange: (e: { target: { value: string } }) => { if (e.target.value) onChange(e.target.value) },
                style: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, opacity: 0, border: 0, padding: 0 },
            }) : null}
            {Platform.OS === 'ios' ? (
                /* Calendrier validé par « OK » : changer de mois ne choisit rien, la feuille ne se ferme pas. */
                <Feuille
                    visible={feuille}
                    onFermer={() => setFeuille(false)}
                    titre={libelle}
                    crans={['large']}
                    pied={<Bouton libelle={t('OK')} onPress={() => { onChange(iso(brouillon)); setFeuille(false) }} plein />}
                >
                    <DateTimePicker value={brouillon} minimumDate={min} mode="date" display="inline" accentColor={couleurs.action}
                        onChange={(_e, d) => { if (d) setBrouillon(d) }} />
                </Feuille>
            ) : null}
        </View>
    )
}

/** Ligne à case à cocher M3 : choix multiples (lieux, activités). `rang` = ordre du parcours. */
function LigneCase({ titre, coche, rang, onPress }: { titre: string; coche: boolean; rang?: number; onPress: () => void }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: coche }}
            android_ripple={{ color: couleurs.presse }}
            style={styles.ligneCase}
        >
            <View style={[styles.case, coche && styles.caseCochee]} importantForAccessibility="no-hide-descendants">
                {coche ? <Picto name="coche" size={16} color={couleurs.surAction} strokeWidth={2.6} /> : null}
            </View>
            <Text style={[texte.corpsFort, styles.encre, styles.caseTitre]}>{titre}</Text>
            {coche && rang ? <Text style={[texte.corps, styles.gris]}>{rang}</Text> : null}
        </Pressable>
    )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function SejourRequestScreen({ navigation }: { navigation: any }) {
    const { t } = useLang()
    const insets = useSafeAreaInsets()
    const { profile } = useAuth()
    /* Brouillon local (MMKV, propre au compte) : le retour système ne perd plus la saisie. */
    const cleBrouillon = cleDuClient(profile?.id, 'sejour-demande-brouillon')
    const [b] = useState(() => lireMemoire<{
        partie: number; arrivee: string; depart: string; voyageurs: number; budget: string
        lieux: string[]; activites: string[]; recit: string
    }>(cleBrouillon))
    const [partie, setPartie] = useState(() => (b && b.partie >= 0 && b.partie < 4 ? b.partie : 0))
    const [arrivee, setArrivee] = useState(b?.arrivee ?? '')
    const [depart, setDepart] = useState(b?.depart ?? '')
    const [voyageurs, setVoyageurs] = useState(b?.voyageurs ?? 1)
    const [budget, setBudget] = useState(b?.budget ?? '')
    const [lieux, setLieux] = useState<string[]>(b?.lieux ?? [])
    const [autreLieu, setAutreLieu] = useState('')
    const [activites, setActivites] = useState<string[]>(b?.activites ?? [])
    const [recit, setRecit] = useState(b?.recit ?? '')
    const [rdv, setRdv] = useState(false)
    const [envoi, setEnvoi] = useState(false)
    const [termine, setTermine] = useState(false)
    const jours = useJoursLibres(rdv)

    const saisie = !!(arrivee || depart || budget.trim() || lieux.length || activites.length || recit.trim() || voyageurs !== 1)
    useEffect(() => {
        if (termine || !saisie) { oublierMemoire(cleBrouillon); return }
        ecrireMemoire(cleBrouillon, { partie, arrivee, depart, voyageurs, budget, lieux, activites, recit })
    }, [termine, saisie, cleBrouillon, partie, arrivee, depart, voyageurs, budget, lieux, activites, recit])

    /* Retour système : partie précédente ; sur la partie 1, quitter avec une saisie demande
       confirmation (le brouillon reste gardé). */
    const quitterVoulu = useRef(false)
    usePreventRemove(!termine && (partie > 0 || saisie), ({ data }) => {
        if (quitterVoulu.current) { quitterVoulu.current = false; navigation.dispatch(data.action); return }
        if (partie > 0) { setPartie(p => p - 1); return }
        confirm({
            title: t('Quitter sans envoyer ?'),
            message: t('Votre saisie reste gardée sur ce téléphone.'),
            confirmLabel: t('Quitter'),
            cancelLabel: t('Continuer'),
            onConfirm: () => { quitterVoulu.current = true; navigation.dispatch(data.action) },
        })
    })

    const duree = useMemo(() => {
        if (!arrivee || !depart) return null
        const j = Math.round((new Date(depart).getTime() - new Date(arrivee).getTime()) / 86400000)
        return j > 0 ? j : null
    }, [arrivee, depart])

    const bascule = (liste: string[], set: (v: string[]) => void, v: string) => set(liste.includes(v) ? liste.filter(x => x !== v) : [...liste, v])
    const ajouterLieu = () => { const v = autreLieu.trim(); if (v && !lieux.includes(v)) setLieux(l => [...l, v]); setAutreLieu('') }

    const manque = partie === 0 ? (!arrivee || !depart ? t('Choisissez vos dates d’arrivée et de départ.') : !duree ? t('Le départ doit suivre l’arrivée.') : null)
        : partie === 1 ? (lieux.length ? null : t('Choisissez au moins un lieu, ou ajoutez le vôtre.'))
            : partie === 2 ? (activites.length || recit.trim() ? null : t('Choisissez une activité, ou décrivez votre projet en quelques mots.'))
                : null

    const envoyer = async (d: DemandeRdv) => {
        setEnvoi(true)
        try {
            const res = await fetchWithTimeout(`${API_BASE}/api/mobile/tourisme/sejour`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 25000,
                body: JSON.stringify({
                    rdv: { date: d.date, heure: d.heure, type: d.mode },
                    itineraire: {
                        villes: lieux, activites, recit: recit.trim(),
                        date_debut: arrivee, date_fin: depart, duree_jours: duree,
                        voyageurs, budget: Number(budget) || null, devise: 'EUR',
                    },
                }),
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok || !json.success) {
                if (__DEV__) console.warn('[SejourRequest] envoi refusé', res.status, json.error)
                throw new Error(t(phraseRefus(res.status === 403 ? 0 : res.status, json.code) ?? (res.status >= 500 ? 'Le service ne répond pas pour le moment. Réessayez dans quelques minutes.' : 'La demande n’a pas pu être envoyée. Vérifiez vos choix, puis réessayez.')))
            }
            setRdv(false)
            setTermine(true)
        } catch (e) {
            toast(t('Envoi impossible'), e instanceof Error && !/network|fetch|abort|timeout|failed/i.test(e.message) ? e.message : t('Vérifiez votre connexion puis réessayez.'))
        } finally { setEnvoi(false) }
    }

    if (termine) {
        return (
            <View style={[styles.ecran, styles.fin]}>
                <EtatVide
                    picto="coche"
                    titre={t('Votre projet est parti')}
                    phrase={t('Un conseiller étudie votre parcours et vous enverra une proposition illustrée directement dans l’application. Vous pourrez la consulter, la signer et la régler ici même.')}
                    action={t('Voir mes propositions')}
                    onAction={() => navigation.navigate('MesPropositions')}
                />
                <Bouton libelle={t('OK')} variante="texte" onPress={() => allerOnglet(navigation, 'Home')} />
            </View>
        )
    }

    return (
        <View style={styles.ecran}>
            <Entete titre={t('Mon séjour')} mode="plein" onRetour={() => (partie > 0 ? setPartie(p => p - 1) : navigation.goBack())} />
            <View style={styles.avance}>
                <Text style={[texte.note, styles.gris]}>
                    {`${t('Partie')} ${partie + 1} ${t('sur')} 4${partie < 3 ? `, ${t('suivante')} : ${t(SUIVANTES[partie])}` : ''}`}
                </Text>
                <Avance part={(partie + 1) / 4} />
                <Text style={[texte.titreFort, styles.encre]} accessibilityRole="header">{t(PARTIES[partie])}</Text>
            </View>

            <KeyboardAvoidingView style={styles.flex} behavior="padding">
                <ScrollView contentContainerStyle={{ paddingBottom: 160 + insets.bottom }} keyboardShouldPersistTaps="handled">
                    {partie === 0 ? (
                        <View style={styles.champs}>
                            <Text style={[texte.sous, styles.gris, { paddingHorizontal: espace.e1 }]}>{t('Ces repères nous servent à bâtir un programme réaliste. Rien n’est figé : tout se précise à l’entretien.')}</Text>
                            <ChampDate libelle={t('Arrivée')} valeur={arrivee} onChange={setArrivee} />
                            <ChampDate libelle={t('Départ')} valeur={depart} minimum={arrivee || undefined} onChange={setDepart} />
                            {duree ? <Text style={[texte.note, styles.gris]}>{`${t('Soit')} ${duree} ${t('jours sur place')}`}</Text> : null}
                            <Groupe>
                                <Ligne
                                    type="valeur"
                                    titre={t('Voyageurs')}
                                    droite={(
                                        <View style={styles.pas}>
                                            <BoutonRond picto="moins" libelle={t('Un voyageur de moins')} onPress={() => setVoyageurs(v => Math.max(1, v - 1))} />
                                            <Text style={[texte.corpsFort, styles.encre, styles.nombre]}>{voyageurs}</Text>
                                            <BoutonRond picto="plus" libelle={t('Un voyageur de plus')} onPress={() => setVoyageurs(v => v + 1)} />
                                        </View>
                                    )}
                                />
                            </Groupe>
                            {/* Aucune devise lue sur cet écran : libellé neutre. Le serveur garde `devise` (EUR envoyé, défaut de la route). */}
                            <Champ libelle={t('Budget indicatif, facultatif')} value={budget} onChangeText={setBudget} keyboardType="numeric" />
                        </View>
                    ) : partie === 1 ? (
                        <>
                            <Section titre={t('Votre parcours')} pied={lieux.length ? undefined : t('Aucun lieu choisi')}>
                                <Groupe>
                                    {LIEUX.map(l => (
                                        <LigneCase key={l} titre={l} rang={lieux.indexOf(l) + 1} coche={lieux.includes(l)} onPress={() => bascule(lieux, setLieux, l)} />
                                    ))}
                                    {lieux.filter(l => !LIEUX.includes(l)).map(l => (
                                        <LigneCase key={l} titre={l} rang={lieux.indexOf(l) + 1} coche onPress={() => bascule(lieux, setLieux, l)} />
                                    ))}
                                </Groupe>
                            </Section>
                            <View style={[styles.champs, { marginTop: espace.e4 }]}>
                                <Champ libelle={t('Un autre lieu ?')} value={autreLieu} onChangeText={setAutreLieu} onSubmitEditing={ajouterLieu} returnKeyType="done" />
                                {autreLieu.trim() ? <Bouton libelle={t('Ajouter ce lieu')} variante="tonal" onPress={ajouterLieu} /> : null}
                            </View>
                        </>
                    ) : partie === 2 ? (
                        <>
                            <Section titre={t('Activités')}>
                                <Groupe>
                                    {ACTIVITES.map(a => <LigneCase key={a} titre={t(a)} coche={activites.includes(a)} onPress={() => bascule(activites, setActivites, a)} />)}
                                </Groupe>
                            </Section>
                            <View style={[styles.champs, { marginTop: espace.e4 }]}>
                                <Champ libelle={t('Votre projet en quelques mots')} value={recit} onChangeText={setRecit} multiline />
                            </View>
                        </>
                    ) : (
                        <View style={styles.champs}>
                            <Text style={[texte.sous, styles.gris, { paddingHorizontal: espace.e1 }]}>{t('Un conseiller étudie votre parcours lors d’un rendez-vous. Choisissez un jour, une heure et la façon d’échanger.')}</Text>
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>

            <View style={[styles.pied, { paddingBottom: insets.bottom + espace.e3 }]}>
                {partie < 3 ? (
                    <Bouton libelle={t('Continuer')} desactive={!!manque} raison={manque ?? undefined} onPress={() => setPartie(p => p + 1)} plein />
                ) : (
                    <Bouton libelle={t('Choisir un rendez-vous')} onPress={() => setRdv(true)} plein />
                )}
            </View>

            <SelecteurRdv
                visible={rdv}
                onFermer={() => setRdv(false)}
                jours={jours}
                motifs={[{ cle: 'sejour', libelle: 'Préparer mon séjour' }]}
                contexte={t('Tourisme et culture : préparer mon séjour')}
                onEnvoyer={(d) => void envoyer(d)}
                envoi={envoi}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    flex: { flex: 1 },
    fin: { justifyContent: 'center', paddingBottom: espace.e8 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    avance: { paddingHorizontal: espace.gouttiere, gap: espace.e2, paddingBottom: espace.e2 },
    champs: { paddingHorizontal: espace.marge, gap: espace.e4, paddingTop: espace.e2 },
    ligneCase: { minHeight: cibles.ligne, flexDirection: 'row', alignItems: 'center', gap: espace.e4, paddingHorizontal: espace.e4 },
    case: { width: 20, height: 20, borderRadius: 2, borderWidth: 2, borderColor: couleurs.texte2, alignItems: 'center', justifyContent: 'center' },
    caseCochee: { backgroundColor: couleurs.action, borderColor: couleurs.action },
    caseTitre: { flex: 1 },
    pas: { flexDirection: 'row', alignItems: 'center', gap: espace.e1 },
    nombre: { minWidth: 24, textAlign: 'center' },
    pied: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: couleurs.surface, paddingHorizontal: espace.marge, paddingTop: espace.e3, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: couleurs.filet },
})
