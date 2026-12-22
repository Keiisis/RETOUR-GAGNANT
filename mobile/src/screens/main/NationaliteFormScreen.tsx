/* Demande de nationalité en six parties (g-android-formulaire.html, g-nationalite-*.html).
   Composants canon seulement : Entete plein écran, Champ / ChampChoix, Liste (lignes radio
   et interrupteur), Feuille pour les choix, Statut, Bouton. Aucune question n'a de réponse
   présélectionnée ; le brouillon est gardé à chaque saisie. Envoi, dépôt des pièces, file
   d'attente hors ligne et brouillon : logique inchangée. */
import React, { useState, useEffect, useRef } from 'react'
import { toast, confirm, choose } from '../../lib/feedback'
import { View, Text, ScrollView, StyleSheet, KeyboardAvoidingView, Pressable, Modal, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system/legacy'
import { decode } from 'base64-arraybuffer'
import { useAuth } from '../../contexts/AuthContext'
import { usePreventRemove } from '@react-navigation/native'
import { useLang } from '../../contexts/LangContext'
import { supabase } from '../../config/supabase'
import { cleDuClient, ecrireMemoire, lireMemoire, oublierMemoire } from '../../lib/memoire'
import { CODE_COMPTE_SANS_EMAIL, TITRE_COMPTE_SANS_EMAIL, fetchWithTimeout, phraseRefus } from '../../lib/fetch'
import { authHeaders } from '../../config/api'
import { couleurs, espace, rayons, texte } from '../../config/theme'
import { envoyerOuMettreEnFile } from '../../lib/file-envois'
import { allerOnglet } from '../../navigation/aller'
import { Avance } from '../../components/g/CarteMaintenant'
import { Statut } from '../../components/g/Badge'
import { Bouton, BoutonRond } from '../../components/g/Bouton'
import { Champ, ChampChoix } from '../../components/g/Champ'
import { ChampListe, type OptionsListe } from '../../components/g/ChampListe'
import { Entete } from '../../components/g/Entete'
import { Feuille } from '../../components/g/Feuille'
import { dateLongue, localeActuelle } from '../../lib/dates'
import { dateAEnvoyer, lireDate, versIso } from '../../lib/date-formulaire'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Picto } from '../../components/g/Picto'

type Options = OptionsListe

/* Question oui / non : aucune réponse choisie d'office. */
function QuestionOuiNon({ libelle, valeur, onChoisir }: { libelle: string; valeur: boolean | null; onChoisir: (v: boolean) => void }) {
    const { t } = useLang()
    return (
        <View style={styles.question}>
            <Text style={[texte.corpsFort, styles.encre]}>{libelle}</Text>
            <Groupe role="radiogroup" libelle={libelle}>
                <Ligne type="radio" titre={t('Oui')} coche={valeur === true} onPress={() => onChoisir(true)} />
                <Ligne type="radio" titre={t('Non')} coche={valeur === false} onPress={() => onChoisir(false)} />
            </Groupe>
        </View>
    )
}

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://www.retourgagnantbenin.bj'


// Document slots
/* Aligné EXACTEMENT sur le formulaire web (source de vérité,
   app/(routes)/nationalite/formulaire) : mêmes clés, libellés et obligations,
   pour que l'agent/admin reçoive les mêmes pièces quelle que soit la plateforme.
   Ajouts par rapport à l'ancienne liste mobile : « Votre extrait de naissance »
   (naissance_demandeur), livret_mineur (conditionnel : si enfants), actes_ascendants. */
const DEFAULT_DOC_SLOTS: Array<{ key: string; label: string; required: boolean; multi: boolean; ancestral?: boolean; conditional?: string }> = [
    { key: 'identite', label: "Pièce d’identité en cours de validité", required: true, multi: false },
    { key: 'naissance_demandeur', label: "Votre extrait de naissance", required: true, multi: false },
    { key: 'afro_descendance', label: "Preuve d’afro-descendance (ADN, acte notarié, archives, arbre généalogique…)", required: true, multi: true },
    { key: 'profession', label: "Preuve de profession", required: true, multi: false },
    { key: 'domicile', label: "Justificatif de domicile", required: true, multi: false },
    { key: 'casier', label: "Casier judiciaire (extrait récent)", required: true, multi: false },
    { key: 'naissance_pere', label: "Extrait de naissance du père", required: true, multi: false },
    { key: 'naissance_mere', label: "Extrait de naissance de la mère", required: true, multi: false },
    { key: 'livret_parents', label: "Copie du livret de famille de vos parents", required: true, multi: false },
    { key: 'agp_paternel', label: "Extrait de naissance : arrière-grand-père (paternel)", required: false, multi: false, ancestral: true },
    { key: 'agm_paternelle', label: "Extrait de naissance : arrière-grand-mère (paternel)", required: false, multi: false, ancestral: true },
    { key: 'agp_maternel', label: "Extrait de naissance : arrière-grand-père (maternel)", required: false, multi: false, ancestral: true },
    { key: 'agm_maternelle', label: "Extrait de naissance : arrière-grand-mère (maternel)", required: false, multi: false, ancestral: true },
    { key: 'livret_mineur', label: "Copie de votre livret de famille (si enfant mineur)", required: false, multi: false, conditional: 'has_children' },
    { key: 'actes_ascendants', label: "Autres actes des grands-parents et arrière-grands-parents", required: false, multi: true },
    { key: 'photo', label: "Photo d’identité récente (moins de 6 mois)", required: false, multi: false },
]

/* Pièce jointe : même forme quelle que soit la source (appareil photo, photos, fichier),
   celle que lit deposerPiece (uri, type, taille) ; `name` donne l'extension. */
type Fichier = { uri: string; name: string; mimeType?: string | null; size?: number | null }
type Piece = { key: string; file: Fichier; name: string }

/* Pièces : PDF ou image seulement (le pied de la partie 5 l'annonce). */
const TYPES_PIECES = ['application/pdf', 'image/*']

/* Dates : saisies au sélecteur système, gardées et envoyées en AAAA-MM-JJ (format du site) ; affichage
   local inchangé (dateLongue). Ancien brouillon en JJ/MM/AAAA relu : lib/date-formulaire. */

/** Date au sélecteur système, comme Mon séjour : Android = dialogue M3 ; iOS = roues (spinner) en
    feuille, validées par « OK » (une date de naissance se choisit mal mois par mois au calendrier, et le
    calendrier fermé au premier changement choisissait la mauvaise date) ; aperçu web = sélecteur du
    navigateur. Annuler ne choisit rien. */
function ChampDate({ libelle, valeur, maximum, onChange }: { libelle: string; valeur: string; maximum?: Date; onChange: (v: string) => void }) {
    const { t } = useLang()
    const [feuille, setFeuille] = useState(false)
    const champWeb = useRef<{ showPicker?: () => void; click: () => void } | null>(null)
    const date = lireDate(valeur)
    const depart = date ?? maximum ?? new Date()
    const [brouillon, setBrouillon] = useState<Date>(depart)
    const ouvrir = () => {
        if (Platform.OS === 'android') {
            DateTimePickerAndroid.open({ value: depart, maximumDate: maximum, mode: 'date', onChange: (e, d) => { if (e.type === 'set' && d) onChange(versIso(d)) } })
        } else if (Platform.OS === 'ios') { setBrouillon(depart); setFeuille(true) }
        else if (champWeb.current?.showPicker) champWeb.current.showPicker()
        else champWeb.current?.click()
    }
    /* Ancien brouillon saisi au clavier et incomplet : affiché tel quel, à corriger au sélecteur. */
    const lisible = date ? dateLongue(date, { day: 'numeric', month: 'long', year: 'numeric' }) : (valeur || null)
    return (
        <View>
            <ChampChoix libelle={libelle} valeur={lisible} onPress={ouvrir} />
            {Platform.OS === 'web' ? React.createElement('input', {
                ref: champWeb, type: 'date', max: maximum ? versIso(maximum) : undefined, value: date ? versIso(date) : '', tabIndex: -1, 'aria-hidden': true,
                onChange: (e: { target: { value: string } }) => {
                    if (lireDate(e.target.value)) onChange(e.target.value)
                },
                style: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, opacity: 0, border: 0, padding: 0 },
            }) : null}
            {Platform.OS === 'ios' ? (
                <Feuille
                    visible={feuille}
                    onFermer={() => setFeuille(false)}
                    titre={libelle}
                    crans={['moyen']}
                    pied={<Bouton libelle={t('OK')} onPress={() => { onChange(versIso(brouillon)); setFeuille(false) }} plein />}
                >
                    <DateTimePicker value={brouillon} maximumDate={maximum} mode="date" display="spinner" locale={localeActuelle()}
                        textColor={couleurs.texte} onChange={(_e, d) => { if (d) setBrouillon(d) }} />
                </Feuille>
            ) : null}
        </View>
    )
}

/* ── Dépôt d'une pièce dans `nationality_documents` ──
   Même voie que le site (frontend/lib/nationality-upload.ts) :
   1) jusqu'à 4,4 Mo, par le serveur (service role) ;
   2) au-delà, ou si le serveur refuse, par une URL signée par le serveur
      (/api/nationality/upload-url) puis transfert direct vers Storage.
   Plus de dépôt anonyme direct : le bucket le refusait, et la pièce partait
   « upload échoué » sans que le client le sache.
   Renvoie le chemin Storage, ou le motif de l'échec. */
const SERVEUR_MAX = 4_400_000

async function deposerPiece(
    doc: { key: string; name: string; file: { uri: string; mimeType?: string | null; size?: number | null } },
    flux: string,
): Promise<{ path: string } | { motif: string }> {
    const ext = doc.name.split('.').pop() || 'bin'
    const type = doc.file.mimeType || 'application/octet-stream'
    let motif = ''

    if (!doc.file.size || doc.file.size <= SERVEUR_MAX) {
        try {
            const fd = new FormData()
            // React Native : fichier référencé par son uri. Le typage DOM ne
            // connaît que Blob ; React Native lit ce descripteur { uri, name, type }.
            fd.append('file', { uri: doc.file.uri, name: doc.name, type } as unknown as Blob)
            fd.append('key', doc.key)
            fd.append('ext', ext)
            /* `x-rgb-flow` : le débit de dépôt se compte PAR DOSSIER et
               non par adresse IP. Sans cet en-tête, le serveur retombait
               sur l'IP — et deux clients derrière la même adresse
               d'opérateur, ou un seul qui reprend son dépôt, épuisaient
               le même quota. Le dossier fait une clé naturelle. */
            const r = await fetch(`${API_BASE}/api/nationality/upload-file`, {
                method: 'POST',
                headers: { 'x-rgb-flow': flux, ...(await authHeaders()) },
                body: fd,
            })
            const j = await r.json().catch(() => ({}))
            if (r.ok && j.path) return { path: String(j.path) }
            motif = j?.error || `serveur ${r.status}`
        } catch (e) {
            motif = e instanceof Error ? e.message : 'réseau serveur'
        }
    }

    try {
        const r = await fetchWithTimeout(`${API_BASE}/api/nationality/upload-url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-rgb-flow': flux, ...(await authHeaders()) },
            body: JSON.stringify({ files: [{ key: doc.key, ext }] }),
            timeoutMs: 20000,
        })
        const j = await r.json().catch(() => ({}))
        const sig = Array.isArray(j.uploads) ? j.uploads[0] : null
        if (!r.ok || !sig?.path || !sig?.token) {
            return { motif: j?.error || motif || `préparation du dépôt refusée (${r.status})` }
        }
        const base64 = await FileSystem.readAsStringAsync(doc.file.uri, { encoding: FileSystem.EncodingType.Base64 })
        const { error } = await supabase.storage
            .from('nationality_documents')
            .uploadToSignedUrl(String(sig.path), String(sig.token), decode(base64), { contentType: type })
        return error ? { motif: error.message } : { path: String(sig.path) }
    } catch (e) {
        return { motif: e instanceof Error ? e.message : (motif || 'réseau') }
    }
}

const TITRES_PARTIES = ['Loi', 'Racines', 'Identité', 'Lien', 'Preuves', 'Sceau']


const PAYS = ['Bénin', 'France', 'États-Unis', 'Brésil', 'Haïti', 'Canada', 'Royaume-Uni',
    'Jamaïque', 'Trinidad et Tobago', 'Colombie', 'Cuba', 'Guadeloupe', 'Martinique',
    'Guyane française', 'Suriname', 'Barbade', 'Bahamas', 'République Dominicaine',
    'Porto Rico', 'Antigua-et-Barbuda', 'Allemagne', 'Belgique', 'Suisse', 'Pays-Bas',
    'Italie', 'Espagne', 'Portugal', 'Ghana', 'Togo', 'Nigeria', 'Sénégal', 'Côte d’Ivoire',
    'Cameroun', 'Congo', 'Gabon', 'Mali', 'Burkina Faso', 'Guinée', 'Niger', 'Tchad', 'Autre']

const PROFESSIONS = ['Salarié(e)', 'Entrepreneur/Commerçant', 'Profession libérale',
    'Étudiant(e)', 'Fonctionnaire', 'Retraité(e)', 'Artisan', 'Agriculteur', 'Artiste',
    'Ingénieur', 'Médecin', 'Avocat', 'Enseignant', 'Sans emploi', 'Autre']

const GENRES = ['Masculin', 'Féminin', 'Non-binaire', 'Préfère ne pas préciser']

const LIENS = ['Père', 'Mère', 'Grand-père paternel', 'Grand-mère paternelle',
    'Grand-père maternel', 'Grand-mère maternelle', 'Arrière-grand-père',
    'Arrière-grand-mère', 'Autre']

/* Ces deux listes stockent un CODE en base, pas le libellé affiché : c'est
   ce que fait le site, et le panel agent filtre sur ce code. */
const SITUATIONS: Array<{ code: string; label: string }> = [
    { code: 'celibataire', label: 'Célibataire' },
    { code: 'marie', label: 'Marié(e)' },
    { code: 'divorce', label: 'Divorcé(e)' },
    { code: 'veuf', label: 'Veuf/Veuve' },
    { code: 'union_libre', label: 'Union libre' },
]

const TYPES_DOCUMENT: Array<{ code: string; label: string }> = [
    { code: 'passeport', label: 'Passeport' },
    { code: 'cni', label: 'CNI' },
    { code: 'carte_electeur', label: "Carte d’électeur" },
    { code: 'autre', label: 'Autre' },
]

export default function NationaliteFormScreen({ navigation }: any) {
    const insets = useSafeAreaInsets()
    const { profile } = useAuth()
    const { t } = useLang()

    /* Brouillon local (MMKV, propre au compte, effacé à la déconnexion) : fermer le formulaire
       ou quitter l'application ne perd rien. Les fichiers joints n'y sont pas gardés. */
    const cleBrouillon = cleDuClient(profile?.id, 'nationalite-brouillon')
    const [brouillon] = useState(() => lireMemoire<{ etape: number; loi: boolean; form: Record<string, unknown> }>(cleBrouillon))
    const [aBrouillon, setABrouillon] = useState(!!brouillon)
    const [currentStep, setCurrentStep] = useState(() => (brouillon && brouillon.etape >= 0 && brouillon.etape < 6 ? brouillon.etape : 0))
    // Remonte le contenu en haut à CHAQUE changement de chapitre : sans ça, la
    // position de défilement du chapitre précédent était conservée et l'écran
    // s'ouvrait au milieu (voire en bas) du nouveau formulaire.
    const scrollRef = useRef<ScrollView>(null)
    const [loading, setLoading] = useState(false)
    const [savedRef, setSavedRef] = useState<string | null>(null)

    const [lawAccepted, setLawAccepted] = useState(() => !!brouillon?.loi)
    /* La demande de nationalité est gratuite. Le forfait de la recherche ancestrale, proposé
       après l'envoi, n'est plus lu ici : AncestralProposalScreen le lit à sa source unique
       (useServiceBase('recherche-ancestrale')). Aucun montant dans le code. */

    /* ── Form data ── */
    const [formData, setFormData] = useState(() => {
      const base = {
        knows_about_law: false,
        is_afro_descendant: null as boolean | null,
        afro_descendant_description: '',
        ancestor1_nom: '', ancestor1_prenom: '', ancestor1_date_naissance: '',
        ancestor1_lien_parente: '', ancestor1_vivant: null as boolean | null, ancestor1_nationalite: '',
        ancestor1_pays_residence: '', ancestor1_autres_infos: '',
        ancestor2_nom: '', ancestor2_prenom: '', ancestor2_date_naissance: '',
        ancestor2_lien_parente: '', ancestor2_vivant: null as boolean | null, ancestor2_nationalite: '',
        ancestor2_pays_residence: '', ancestor2_autres_infos: '',
        nom: profile?.nom || '',
        prenom: profile?.prenom || '',
        genre: '',
        date_naissance: '',
        pays_naissance: '',
        ville_naissance: '',
        nationalite: '',
        pays_residence: profile?.pays || '',
        adresse_residence: '',
        telephone: profile?.phone || '',
        email: profile?.email || '',
        profession: '',
        demande_depuis_benin: false,
        situation_matrimoniale: '',
        /* Rien de prérempli : vide tant que la personne n'a rien saisi (0 enfant se saisit). */
        nombre_enfants: '',
        type_document_identite: '',
        numero_document: '',
        date_expiration_document: '',
        pays_delivrance: '',
        lieu_delivrance: '',
        autorite_delivrance: '',
        pere_nom: '', pere_prenom: '', pere_date_naissance: '',
        mere_nom: '', mere_prenom: '', mere_date_naissance: '',
        motivation_lettre: '',
        consentement_rgpd: false,
      }
      return { ...base, ...(brouillon?.form as Partial<typeof base> | undefined) }
    })

    /* Le brouillon suit chaque saisie ; l'envoi réussi (étape 6) l'efface. */
    useEffect(() => {
        if (currentStep >= 6) { oublierMemoire(cleBrouillon); return }
        if (currentStep === 0 && !lawAccepted && !aBrouillon) return
        ecrireMemoire(cleBrouillon, { etape: currentStep, loi: lawAccepted, form: formData })
        setABrouillon(true)
    }, [formData, currentStep, lawAccepted, cleBrouillon, aBrouillon])

    const [rawDocs, setRawDocs] = useState<Piece[]>([])

    const updateField = (field: keyof typeof formData, value: any) =>
        setFormData(prev => ({ ...prev, [field]: value }))

    /* Range les fichiers choisis : `remplace` = index de la pièce à remplacer ; sinon ajout
       (pièce multiple) ou remplacement de la pièce unique de cette case. */
    const ranger = (slotKey: string, multi: boolean, fichiers: Fichier[], remplace?: number) => {
        if (fichiers.length === 0) return
        const nouvelles = fichiers.map(f => ({ key: slotKey, file: f, name: f.name }))
        setRawDocs(prev => {
            if (remplace !== undefined) return prev.map((d, i) => (i === remplace ? nouvelles[0] : d))
            return [...(multi ? prev : prev.filter(d => d.key !== slotKey)), ...nouvelles]
        })
    }

    const depuisImages = async (camera: boolean, slotKey: string, multi: boolean, remplace?: number) => {
        const { status } = camera
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (status !== 'granted') {
            toast(t('Permission requise'), camera
                ? t('L’accès à l’appareil photo est refusé. Autorisez-le dans les réglages du téléphone.')
                : t('L’accès à vos photos est refusé. Autorisez-le dans les réglages du téléphone.'))
            return
        }
        const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: multi && remplace === undefined && !camera }
        const r = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options)
        if (r.canceled) return
        ranger(slotKey, multi, r.assets.map((a, i) => {
            const ext = (a.mimeType?.split('/')[1] || 'jpg').replace('jpeg', 'jpg')
            return { uri: a.uri, name: a.fileName || `photo-${Date.now()}-${i}.${ext}`, mimeType: a.mimeType ?? `image/${ext === 'jpg' ? 'jpeg' : ext}`, size: a.fileSize ?? null }
        }), remplace)
    }

    const depuisFichiers = async (slotKey: string, multi: boolean, remplace?: number) => {
        const r = await DocumentPicker.getDocumentAsync({ type: TYPES_PIECES, copyToCacheDirectory: true, multiple: multi && remplace === undefined })
        if (r.canceled) return
        ranger(slotKey, multi, r.assets.map(a => ({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? null, size: a.size ?? null })), remplace)
    }

    /* « Ajouter » ou « Remplacer » : Appareil photo, Photos ou Fichier (feuille du canon). */
    const handleFilePick = (slotKey: string, multi: boolean, remplace?: number) => {
        const essayer = (f: () => Promise<void>) => async () => {
            try { await f() } catch (e) {
                if (__DEV__) console.warn('[Nationalité] sélection', e)
                toast(t('Erreur'), t('Impossible de sélectionner le fichier.'))
            }
        }
        const libelle = t(DEFAULT_DOC_SLOTS.find(s => s.key === slotKey)?.label || slotKey)
        choose({
            title: remplace !== undefined ? t('Remplacer la pièce') : t('Ajouter une pièce'),
            message: libelle,
            cancelLabel: t('Annuler'),
            options: [
                { label: t('Appareil photo'), onPress: essayer(() => depuisImages(true, slotKey, multi, remplace)) },
                { label: t('Photos'), onPress: essayer(() => depuisImages(false, slotKey, multi, remplace)) },
                { label: t('Fichier'), onPress: essayer(() => depuisFichiers(slotKey, multi, remplace)) },
            ],
        })
    }

    const removeFile = (index: number) => setRawDocs(prev => prev.filter((_, i) => i !== index))

    /* Raison écrite sous le bouton tant qu'une information obligatoire manque
       (notes-g § 13.2). Les pièces justificatives ne bloquent PAS : le serveur
       enregistre un dépôt incomplet et l'équipe réclame la pièce dans Messages
       (règle de Kevin, 18/12/2026 ; POST /api/nationality n'exige que nom,
       prénom et e-mail). */
    const raisonStep = (): string | null => {
        switch (currentStep) {
            case 0:
                return lawAccepted ? null : t("Acceptez la loi n° 2024-31 pour poursuivre.")
            case 1:
                if (!formData.afro_descendant_description.trim() || !formData.ancestor1_nom.trim() || !formData.ancestor1_lien_parente.trim()) {
                    return t('Décrivez votre ascendance et renseignez votre ancêtre pour poursuivre.')
                }
                /* Aucune réponse présupposée : « vivant(e) ? » se choisit. Le second ancêtre est facultatif, mais s'il est nommé la question se pose aussi. */
                if (formData.ancestor1_vivant === null) return t('Indiquez si votre premier ancêtre est toujours vivant(e) pour poursuivre.')
                if (formData.ancestor2_nom.trim() && formData.ancestor2_vivant === null) return t('Indiquez si votre second ancêtre est toujours vivant(e) pour poursuivre.')
                return null
            case 2:
                return !formData.nom.trim() || !formData.prenom.trim() || !formData.email.trim() ||
                    !formData.genre || !lireDate(formData.date_naissance) || !formData.pays_residence.trim() ||
                    !formData.nationalite.trim()
                    ? t('Renseignez vos informations personnelles pour poursuivre.') : null
            case 3:
                return !formData.type_document_identite.trim() || !formData.consentement_rgpd
                    ? t('Choisissez un type de document et acceptez le consentement pour poursuivre.') : null
            default:
                return null
        }
    }
    const raison = raisonStep()

    /* Pièces obligatoires non jointes : annoncées, jamais bloquantes. */
    const piecesManquantes = DEFAULT_DOC_SLOTS.filter(s => s.required && !rawDocs.some(d => d.key === s.key))
    const [dialoguePieces, setDialoguePieces] = useState(false)

    /* Au moment d'envoyer (partie 6), pas avant : « Envoyer sans N pièces ? » si des pièces manquent. */
    const nextStep = () => {
        if (raisonStep()) return
        if (currentStep === 5) {
            if (piecesManquantes.length > 0) setDialoguePieces(true)
            else void envoyerDossier()
        } else setCurrentStep(prev => prev + 1)
    }
    const prevStep = () => setCurrentStep(prev => Math.max(0, prev - 1))

    /* Retour système (bouton, geste) : partie précédente ; sur la partie 1 (et sur la
       confirmation finale) il ferme, le brouillon étant déjà gardé. La croix de la barre
       ferme toujours : elle rejoue l'action interceptée. */
    const fermetureVolontaire = useRef(false)
    usePreventRemove(currentStep > 0 && currentStep < 6, ({ data }) => {
        if (fermetureVolontaire.current) {
            fermetureVolontaire.current = false
            navigation.dispatch(data.action)
            return
        }
        prevStep()
    })
    const fermer = () => { fermetureVolontaire.current = true; navigation.goBack() }

    /* Nouveau chapitre → on repart du haut du formulaire. */
    useEffect(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false })
    }, [currentStep])

    /* Pièces déjà déposées (clé + fichier → ligne du dossier) : un nouvel
       envoi ne redépose que celles qui avaient échoué. */
    const piecesDeposeesRef = useRef(new Map<string, string>())

    /* Ouverture différée de la proposition de recherche ancestrale : annulée si l'écran se ferme avant. */
    const minuterieProposition = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => () => { if (minuterieProposition.current) clearTimeout(minuterieProposition.current) }, [])

    /* ── Envoi du dossier (demande gratuite, aucun paiement) ── */
    const envoyerDossier = async (malgreEchecs = false) => {
        setLoading(true)

        /* Déclarés HORS du `try` : en cas d'échec, le bloc de rattrapage doit
           pouvoir remettre en file le dossier ET les chemins des pièces déjà
           déposées. Enfermés dans le `try`, ils seraient hors de portée. */
        const uploadedUrls: string[] = []
        let cleanedForm: Record<string, unknown> = { ...formData }

        try {
            const folder = `nat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
            const echecs: { key: string; name: string; motif: string }[] = []
            for (const doc of rawDocs) {
                const idPiece = `${doc.key}|${doc.file.uri}`
                const deja = piecesDeposeesRef.current.get(idPiece)
                if (deja) { uploadedUrls.push(deja); continue }

                const depot = await deposerPiece(doc, folder)
                if ('path' in depot) {
                    /* Format du site « clé:Libellé: chemin » : le serveur y lit la clé (pièces attendues du suivi). */
                    const libelle = DEFAULT_DOC_SLOTS.find(s => s.key === doc.key)?.label || doc.key
                    const ligne = `${doc.key}:${libelle}: ${depot.path}`
                    piecesDeposeesRef.current.set(idPiece, ligne)
                    uploadedUrls.push(ligne)
                } else {
                    if (__DEV__) console.warn('[Nationalité] Upload échoué', doc.key, depot.motif)
                    echecs.push({ key: doc.key, name: doc.name, motif: depot.motif })
                }
            }

            /* Une pièce non envoyée n'est plus passée sous silence : le client
               voit lesquelles, puis réessaie ou envoie sans elles (elles lui
               sont alors redemandées par e-mail). */
            if (echecs.length > 0 && !malgreEchecs) {
                confirm({
                    title: t('Pièces non envoyées'),
                    message: t('Ces pièces n’ont pas pu être envoyées : {liste}. Vérifiez votre connexion puis appuyez de nouveau sur « Envoyer ma demande », ou envoyez votre dossier sans elles : nous vous les redemanderons par e-mail.', { liste: echecs.map(e => e.name).join(', ') }),
                    confirmLabel: t('Envoyer sans ces pièces'),
                    cancelLabel: t('Annuler'),
                    onConfirm: () => envoyerDossier(true),
                })
                return
            }
            for (const e of echecs) {
                uploadedUrls.push(`${e.key}: ${e.name} (upload échoué : ${(e.motif || 'inconnu').slice(0, 100)})`)
            }

            cleanedForm = { ...formData }
            const dateFields = [
                'date_naissance', 'ancestor1_date_naissance', 'ancestor2_date_naissance',
                'pere_date_naissance', 'mere_date_naissance', 'date_expiration_document',
            ]
            /* AAAA-MM-JJ pour le site, y compris les dates d'un ancien brouillon (JJ/MM/AAAA) ; vide → null. */
            dateFields.forEach(key => { cleanedForm[key] = dateAEnvoyer(cleanedForm[key]) })

            /* Jeton joint quand la personne est connectée (aucun en-tête sinon : la route accepte l'anonyme). */
            const res = await fetchWithTimeout(`${API_BASE}/api/nationality`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                timeoutMs: 30000,
                body: JSON.stringify({
                    ...cleanedForm,
                    documents: uploadedUrls,
                    documents_uploaded: uploadedUrls,
                    last_step_completed: 6,
                    source: 'mobile',
                }),
            })

            const result = await res.json().catch(() => ({}))
            /* 401, 403 (compte sans e-mail), 429 : refus que le rejeu ne lèverait pas. Rien n'est mis en file ;
               le formulaire et les pièces déjà déposées restent, un nouvel envoi les reprend. */
            const refus = res.ok ? null : phraseRefus(res.status, result.code)
            if (refus) {
                toast(t(result.code === CODE_COMPTE_SANS_EMAIL ? TITRE_COMPTE_SANS_EMAIL : 'Envoi impossible'), t(refus))
                return
            }
            /* Refus sur le fond (400, 409, 422…) : le rejeu ne le lèverait pas. Rien en file, aucune promesse
               « rien à refaire » : le client corrige et renvoie (saisie et pièces gardées). */
            if (!res.ok && res.status >= 400 && res.status < 500 && res.status !== 408) {
                if (__DEV__) console.warn('[Nationalité] envoi refusé', res.status, result.error)
                toast(t('Envoi refusé'), t('Votre dossier n’a pas été accepté tel quel. Vérifiez les informations et les pièces, puis renvoyez-le. Votre saisie est conservée.'))
                return
            }
            if (!res.ok || !result.success) throw new Error(result.error || `Erreur serveur (${res.status})`)

            setSavedRef(result.reference || null)
            setCurrentStep(6)

            /* Proposition Recherche Ancestrale : UNIQUEMENT après l'enregistrement
               réussi du dossier de nationalité, dès qu'il
               manque AU MOINS UNE pièce ancestrale (grands-parents /
               arrière-grands-parents). Le client accepte (et paie le forfait) ou
               décline depuis AncestralProposalScreen — écran distinct de
               RechercheAncestraleScreen (voie manuelle depuis Services), mais
               relié : même forfait configurable, même service de dossier. */
            const ancestralSlots = DEFAULT_DOC_SLOTS.filter(s => s.ancestral)
            const uploadedKeys = new Set(rawDocs
                .filter(d => piecesDeposeesRef.current.has(`${d.key}|${d.file.uri}`))
                .map(d => d.key))
            const missingAncestral = ancestralSlots.filter(s => !uploadedKeys.has(s.key))
            // Il suffit qu'UNE seule pièce ancestrale manque pour proposer la recherche.
            if (result.reference && missingAncestral.length > 0) {
                minuterieProposition.current = setTimeout(() => {
                    navigation.navigate('AncestralProposal', {
                        ref: result.reference,
                        missing: missingAncestral.slice(0, 6).map(s => s.label),
                    })
                }, 400)
            }
        } catch (e: any) {
            if (__DEV__) console.error('[Nationalité] Submit failed:', e)

            /* LE CAS LE PLUS COÛTEUX DE L'APPLICATION.

               Les pièces sont déjà déposées dans le stockage à cet instant :
               si la fiche ne part pas, leurs chemins ne sont enregistrés nulle
               part et les fichiers deviennent introuvables.

               Le dossier complet — champs ET chemins des pièces — est donc
               conservé sur le téléphone et rejoué jusqu'à ce que le serveur
               l'accepte. */
            const envoi = await envoyerOuMettreEnFile({
                chemin: '/api/nationality',
                service: 'Reconnaissance de nationalité',
                corps: {
                    ...cleanedForm,
                    documents: uploadedUrls,
                    documents_uploaded: uploadedUrls,
                    last_step_completed: 6,
                    source: 'mobile',
                },
            })

            if (envoi.transmis) {
                toast(t('Dossier envoyé'), t('Votre dossier est bien parti. Son suivi apparaît dans Démarches.'), 'success')
            } else if (envoi.refus) {
                /* Refus définitif ou session expirée : le rejeu ne suffira pas, le client doit agir. */
                toast(t('Envoi refusé'), envoi.session
                    ? `${t(envoi.refus)} ${t('Le dossier repartira après votre reconnexion.')}`
                    : t('Votre dossier n’a pas été accepté tel quel. Vérifiez les informations et les pièces, puis renvoyez-le. Votre saisie est conservée.'))
            } else {
                toast(
                    t('Dossier en cours d’envoi'),
                    t('La connexion étant instable, l’envoi de votre dossier se terminera automatiquement dès le retour du réseau. Vous n’avez rien à refaire.'),
                )
            }
        } finally {
            setLoading(false)
        }
    }

    /* ═══════════════════════════════════════════════════════
       RENDU DES PARTIES (composants canon)
    ═══════════════════════════════════════════════════════ */
    /* Connecté : la partie 3 montre le compte en ligne (Modifier → Profil). Le serveur prend l'e-mail du
       compte, il n'est donc jamais un champ libre ; seuls nom, prénom ou téléphone absents du compte se saisissent. */
    const compteConnu = !!profile?.email
    const nomConnu = !!(profile?.nom && profile?.prenom)
    useEffect(() => {
        if (!compteConnu || !profile) return
        setFormData(prev => ({ ...prev, nom: profile.nom || prev.nom, prenom: profile.prenom || prev.prenom, email: profile.email || prev.email, telephone: profile.phone || prev.telephone }))
    }, [compteConnu, profile])
    const lire = (cle: string) => String((formData as Record<string, unknown>)[cle] ?? '')
    const ecrire = (cle: string, valeur: unknown) => setFormData(prev => ({ ...prev, [cle]: valeur }))
    /* Dates passées (naissances) : rien après aujourd'hui. L'expiration d'une pièce, elle, est libre. */
    const champ = (cle: string, libelle: string, extra: { obligatoire?: boolean; multiligne?: boolean; date?: 'passee' | 'libre'; clavier?: 'email-address' | 'phone-pad' | 'number-pad'; indice?: string } = {}) => extra.date ? (
        <ChampDate
            key={cle}
            libelle={extra.obligatoire ? `${libelle} (${t('obligatoire')})` : libelle}
            valeur={lire(cle)}
            maximum={extra.date === 'passee' ? new Date() : undefined}
            onChange={v => ecrire(cle, v)}
        />
    ) : (
        <Champ
            key={cle}
            libelle={extra.obligatoire ? `${libelle} (${t('obligatoire')})` : libelle}
            value={lire(cle)}
            onChangeText={v => ecrire(cle, v)}
            placeholder={extra.indice}
            keyboardType={extra.clavier}
            autoCapitalize={extra.clavier === 'email-address' ? 'none' : undefined}
            multiline={extra.multiligne}
            textAlignVertical={extra.multiligne ? 'top' : undefined}
        />
    )
    const liste = (cle: string, libelle: string, options: Options, obligatoire = false) => (
        <ChampListe key={cle} libelle={obligatoire ? `${libelle} (${t('obligatoire')})` : libelle} valeur={lire(cle)} options={options} onChoisir={v => ecrire(cle, v)} />
    )

    const blocAncetre = (n: 1 | 2) => (
        <Section key={n} titre={n === 1 ? t('Premier ancêtre') : t('Second ancêtre (facultatif)')}>
            <View style={styles.champs}>
                {champ(`ancestor${n}_nom`, t('Nom'), { obligatoire: n === 1 })}
                {champ(`ancestor${n}_prenom`, t('Prénom'))}
                {champ(`ancestor${n}_date_naissance`, t('Date de naissance'), { date: 'passee' })}
                {liste(`ancestor${n}_lien_parente`, t('Lien de parenté'), LIENS, n === 1)}
                {champ(`ancestor${n}_nationalite`, t('Nationalité'))}
                {champ(`ancestor${n}_pays_residence`, t('Pays de résidence'))}
                {champ(`ancestor${n}_autres_infos`, t('Autres informations'), { multiligne: true })}
                <QuestionOuiNon
                    libelle={n === 1 ? `${t('Toujours vivant(e) ?')} (${t('obligatoire')})` : t('Toujours vivant(e) ?')}
                    valeur={n === 1 ? formData.ancestor1_vivant : formData.ancestor2_vivant}
                    onChoisir={v => ecrire(`ancestor${n}_vivant`, v)}
                />
            </View>
        </Section>
    )

    const etapes: Record<number, () => React.ReactNode> = {
        0: () => (
            <>
                <Section titre={t('Loi n° 2024-31')}>
                    <Text style={[texte.corps, styles.gris]}>{t('Portant reconnaissance de la nationalité béninoise aux afro-descendants.')}</Text>
                    <View style={styles.citation}>
                        <Picto name="document" size={20} color={couleurs.texte2} />
                        <Text style={[texte.corps, styles.encre, styles.flex]}>
                            {/* Phrase du site (FAQ), pas une citation : aucun texte de loi n'est cité sans sa source. */}
                            {t('La loi n° 2024-31 reconnaît la nationalité béninoise aux Afro-descendants de 18 ans ou plus.')}
                        </Text>
                    </View>
                </Section>
                <Section>
                    <Groupe>
                        <Ligne
                            type="interrupteur"
                            titre={t("Je reconnais avoir lu et compris l’esprit de cette loi.")}
                            coche={lawAccepted}
                            onPress={() => { const v = !lawAccepted; setLawAccepted(v); updateField('knows_about_law', v) }}
                        />
                    </Groupe>
                </Section>
            </>
        ),
        1: () => (
            <>
                <Section titre={t('Vos racines')}>
                    <View style={styles.champs}>
                        {champ('afro_descendant_description', t('Comment êtes-vous afro-descendant(e) ?'), { obligatoire: true, multiligne: true, indice: t('Décrivez votre histoire familiale…') })}
                    </View>
                </Section>
                {blocAncetre(1)}
                {blocAncetre(2)}
            </>
        ),
        2: () => (
            <>
                <Section titre={t('Vous')}>
                    <View style={styles.champs}>
                        {compteConnu ? (
                            /* Ligne de compte (scénario) : ce que le compte connaît n'est jamais redemandé. */
                            <Groupe>
                                <Ligne
                                    titre={(nomConnu && `${formData.prenom} ${formData.nom}`.trim()) || String(profile?.email)}
                                    sous={[nomConnu ? profile?.email : null, profile?.phone].filter(Boolean).join(' · ') || undefined}
                                    droite={<Bouton libelle={t('Modifier')} variante="texte" onPress={() => navigation.navigate('EditProfil')} />}
                                    type="valeur"
                                />
                            </Groupe>
                        ) : null}
                        {!nomConnu ? champ('nom', t('Nom'), { obligatoire: true }) : null}
                        {!nomConnu ? champ('prenom', t('Prénom'), { obligatoire: true }) : null}
                        {!compteConnu ? champ('email', t('E-mail'), { obligatoire: true, clavier: 'email-address' }) : null}
                        {!profile?.phone ? champ('telephone', t('Téléphone'), { clavier: 'phone-pad' }) : null}
                        {liste('genre', t('Genre'), GENRES, true)}
                        {champ('date_naissance', t('Date de naissance'), { obligatoire: true, date: 'passee' })}
                    </View>
                </Section>
                <Section titre={t('Naissance et résidence')}>
                    <View style={styles.champs}>
                        {liste('pays_naissance', t('Pays de naissance'), PAYS)}
                        {champ('ville_naissance', t('Ville de naissance'))}
                        {liste('nationalite', t('Nationalité actuelle'), PAYS, true)}
                        {liste('pays_residence', t('Pays de résidence'), PAYS, true)}
                        {champ('adresse_residence', t('Adresse de résidence'), { multiligne: true })}
                    </View>
                </Section>
                <Section titre={t('Situation')}>
                    <View style={styles.champs}>
                        {liste('profession', t('Profession'), PROFESSIONS)}
                        {liste('situation_matrimoniale', t('Situation matrimoniale'), SITUATIONS)}
                        {champ('nombre_enfants', t("Nombre d’enfants"), { clavier: 'number-pad' })}
                    </View>
                    <Groupe style={styles.dessus}>
                        <Ligne
                            type="interrupteur"
                            titre={t('Demande depuis le Bénin ?')}
                            coche={formData.demande_depuis_benin}
                            onPress={() => updateField('demande_depuis_benin', !formData.demande_depuis_benin)}
                        />
                    </Groupe>
                </Section>
            </>
        ),
        3: () => (
            <>
                <Section titre={t("Pièce d’identité")}>
                    <View style={styles.champs}>
                        {liste('type_document_identite', t('Type de document'), TYPES_DOCUMENT, true)}
                        {champ('numero_document', t('Numéro du document'))}
                        {champ('date_expiration_document', t("Date d’expiration"), { date: 'libre' })}
                        {liste('pays_delivrance', t('Pays de délivrance'), PAYS)}
                        {champ('lieu_delivrance', t('Lieu de délivrance'))}
                        {champ('autorite_delivrance', t('Autorité de délivrance'))}
                    </View>
                </Section>
                {(['pere', 'mere'] as const).map(p => (
                    <Section key={p} titre={p === 'pere' ? t('Votre père') : t('Votre mère')}>
                        <View style={styles.champs}>
                            {champ(`${p}_nom`, t('Nom'))}
                            {champ(`${p}_prenom`, t('Prénom'))}
                            {champ(`${p}_date_naissance`, t('Date de naissance'), { date: 'passee' })}
                        </View>
                    </Section>
                ))}
                <Section titre={t('Votre motivation')}>
                    <View style={styles.champs}>
                        {champ('motivation_lettre', t('Lettre de motivation'), { multiligne: true, indice: t('Exprimez votre volonté de retrouver vos racines…') })}
                    </View>
                    <Groupe style={styles.dessus}>
                        <Ligne
                            type="interrupteur"
                            titre={t('J’accepte que l’agence utilise mes données pour traiter ma demande.')}
                            coche={formData.consentement_rgpd}
                            onPress={() => updateField('consentement_rgpd', !formData.consentement_rgpd)}
                        />
                        {/* Politique de l'app (Mentions légales, segment Confidentialité) : texte repris du site /confidentialite. */}
                        <Ligne titre={t('Lire la politique de confidentialité')} picto="document" onPress={() => navigation.navigate('Legal', { doc: 'privacy' })} />
                    </Groupe>
                </Section>
            </>
        ),
        4: () => {
            const visibles = DEFAULT_DOC_SLOTS.filter(s => !s.conditional || (s.conditional === 'has_children' && Number(formData.nombre_enfants) > 0))
            const groupes = [
                { titre: `${t('Pièces obligatoires')} : ${visibles.filter(s => s.required && rawDocs.some(d => d.key === s.key)).length} ${t('sur')} ${visibles.filter(s => s.required).length} ${t('jointes')}`, pied: t('PDF ou image. Vous pouvez envoyer sans une pièce : l’équipe vous la réclamera dans Messages.'), slots: visibles.filter(s => s.required) },
                { titre: t('Pièces facultatives'), pied: undefined, slots: visibles.filter(s => !s.required && !s.ancestral) },
                { titre: t('Documents ancestraux (facultatif)'), pied: t('Ces actes concernent vos grands-parents et arrière-grands-parents. Sans eux, notre équipe peut les retrouver par la recherche ancestrale.'), slots: visibles.filter(s => s.ancestral) },
            ]
            return (
                <>
                    {groupes.filter(g => g.slots.length > 0).map(g => (
                        <Section key={g.titre} titre={g.titre} pied={g.pied}>
                            <Groupe>
                                {g.slots.flatMap(slot => {
                                    const fichiers = rawDocs.filter(d => d.key === slot.key)
                                    const jointe = fichiers.length > 0
                                    const lignes = [
                                        <Ligne
                                            key={slot.key}
                                            titre={t(slot.label)}
                                            sous={slot.multi && jointe ? t('Vous pouvez en ajouter d’autres') : undefined}
                                            droite={jointe
                                                ? <Statut etat="fait" libelle={t('Jointe')} />
                                                : <Bouton libelle={t('Ajouter')} variante="tonal" onPress={() => handleFilePick(slot.key, slot.multi)} accessibilityLabel={`${t('Ajouter')} : ${t(slot.label)}`} />}
                                            onPress={() => handleFilePick(slot.key, slot.multi, jointe && !slot.multi ? rawDocs.indexOf(fichiers[0]) : undefined)}
                                            accessibilityLabel={`${t(slot.label)}, ${jointe ? t('Jointe') : t('À ajouter')}`}
                                        />,
                                    ]
                                    if (jointe) {
                                        for (const f of fichiers) {
                                            const index = rawDocs.indexOf(f)
                                            lignes.push(
                                                <Ligne
                                                    key={`${slot.key}-${index}`}
                                                    type="valeur"
                                                    picto="document"
                                                    titre={f.name}
                                                    droite={(
                                                        <View style={styles.actionsPiece}>
                                                            <Bouton libelle={t('Remplacer')} variante="texte" onPress={() => handleFilePick(slot.key, slot.multi, index)} accessibilityLabel={`${t('Remplacer')} ${f.name}`} />
                                                            <BoutonRond picto="croix" libelle={`${t('Retirer')} ${f.name}`} onPress={() => removeFile(index)} />
                                                        </View>
                                                    )}
                                                />,
                                            )
                                        }
                                    }
                                    return lignes
                                })}
                            </Groupe>
                        </Section>
                    ))}
                </>
            )
        },
        5: () => {
            const ligne = (libelle: string, valeur: string) => <Ligne key={libelle} type="valeur" titre={libelle} valeur={valeur || '—'} />
            return (
                <>
                    <Section titre={t('Le demandeur')}>
                        <Groupe>
                            {[ligne(t('Nom complet'), `${formData.prenom} ${formData.nom}`.trim()), ligne(t('E-mail'), formData.email), ligne(t('Nationalité'), formData.nationalite), ligne(t('Pays'), formData.pays_residence)]}
                        </Groupe>
                    </Section>
                    <Section titre={t('Les racines')}>
                        <Groupe>
                            {[
                                ligne(t('Premier ancêtre'), `${formData.ancestor1_prenom} ${formData.ancestor1_nom}`.trim()),
                                ligne(t('Lien'), formData.ancestor1_lien_parente),
                                ...(formData.ancestor2_nom ? [ligne(t('Second ancêtre'), `${formData.ancestor2_prenom} ${formData.ancestor2_nom}`.trim())] : []),
                            ]}
                        </Groupe>
                    </Section>
                    <Section titre={t('Les preuves')}>
                        <Groupe>{[ligne(t('Documents'), rawDocs.length === 0 ? t('Aucune pièce jointe') : rawDocs.length === 1 ? t('1 pièce jointe') : t('{n} pièces jointes', { n: rawDocs.length }))]}</Groupe>
                    </Section>
                    <Section
                        titre={t('Demande gratuite')}
                        pied={t('Retour Gagnant Bénin, agence agréée, traite votre demande de nationalité sans aucun frais. Votre dossier part directement à notre équipe.')}
                    >
                        <View />
                    </Section>
                </>
            )
        },
        6: () => (
            <View style={styles.succes}>
                <View style={styles.rondSucces}><Picto name="coche" size={32} color={couleurs.surAction} strokeWidth={2.2} /></View>
                <Text style={[texte.titreFort, styles.centre, styles.encre]}>{t('Dossier déposé')}</Text>
                <Text style={[texte.corps, styles.centre, styles.gris]}>
                    {t('Votre demande de nationalité béninoise a été transmise à notre équipe juridique. Un conseiller dédié va prendre en charge votre dossier.')}
                </Text>
                <Section style={styles.pleine}>
                    <Groupe>
                        <Ligne type="valeur" titre={t('Référence dossier')} valeur={savedRef || t('En cours…')} mono />
                        {/* Délai repris mot pour mot du site (frontend/lib/content/nationaliteVip.ts l.139). */}
                        <Ligne type="valeur" titre={t('Ensuite')} sous={t('Notre équipe vous recontactera sous 48h.')} />
                    </Groupe>
                </Section>
                <Bouton libelle={t('Suivre mon dossier')} plein onPress={() => allerOnglet(navigation, 'Dossier')} />
                <Bouton libelle={t("Retour à l’accueil")} variante="texte" onPress={() => allerOnglet(navigation, 'Home')} />
            </View>
        ),
    }

    const libelleAvancer = currentStep === 5 ? t('Envoyer ma demande') : t('Suivant')
    return (
        <KeyboardAvoidingView style={styles.container} behavior="padding">
            {/* Barre plein écran M3 : croix (ferme, le brouillon est gardé) + titre court. */}
            <Entete
                mode="plein"
                titre={t('Nationalité')}
                onRetour={fermer}
                actions={aBrouillon && currentStep < 6
                    ? <Text style={[texte.note, styles.gris]}>{t('Brouillon enregistré')}</Text>
                    : undefined}
            />

            {currentStep < 6 && (
                <View style={styles.entete}>
                    <Text style={[texte.sous, styles.gris]}>{`${t('Partie')} ${currentStep + 1} ${t('sur')} 6`}</Text>
                    <Avance part={(currentStep + 1) / 6} libelle={`${t('Partie')} ${currentStep + 1} ${t('sur')} 6`} />
                    <Text style={[texte.titreFort, styles.encre, styles.titrePartie]} accessibilityRole="header">{t(TITRES_PARTIES[currentStep])}</Text>
                </View>
            )}

            <ScrollView
                ref={scrollRef}
                contentContainerStyle={{ paddingTop: espace.e2, paddingBottom: espace.e6 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                {etapes[currentStep]?.()}
            </ScrollView>

            {currentStep < 6 && (
                <View style={[styles.pied, { paddingBottom: Math.max(insets.bottom, espace.e3) + espace.e2 }]}>
                    {/* Partie 6 : « Envoyer ma demande » en pleine largeur (jamais sur deux lignes), « Précédent » en bouton texte dessous. */}
                    <View style={currentStep === 5 ? styles.colonne : styles.rangee}>
                        {currentStep > 0 && currentStep < 5 ? (
                            <Bouton libelle={t('Précédent')} variante="tonal" onPress={prevStep} style={styles.flex} />
                        ) : null}
                        <Bouton
                            libelle={libelleAvancer}
                            onPress={nextStep}
                            desactive={!!raison}
                            accessibilityLabel={raison ? `${libelleAvancer}. ${raison}` : undefined}
                            chargement={loading}
                            style={currentStep === 5 ? undefined : styles.flex}
                            plein={currentStep === 5}
                        />
                        {currentStep === 5 ? <Bouton libelle={t('Précédent')} variante="texte" onPress={prevStep} /> : null}
                    </View>
                    {raison ? (
                        <Text style={[texte.note, styles.note]}>{raison}</Text>
                    ) : currentStep === 4 && piecesManquantes.length > 0 ? (
                        <Text style={[texte.note, styles.note]}>
                            {t(piecesManquantes.length > 1 ? '{n} pièces manquent : l’équipe vous les réclamera dans Messages.' : '1 pièce manque : l’équipe vous la réclamera dans Messages.', { n: String(piecesManquantes.length) })}
                        </Text>
                    ) : null}
                </View>
            )}

            <DialoguePieces
                visible={dialoguePieces}
                pieces={piecesManquantes.map(p => t(p.label))}
                onFermer={() => setDialoguePieces(false)}
                onAjouter={() => { setDialoguePieces(false); setCurrentStep(4) }}
                onEnvoyer={() => { setDialoguePieces(false); void envoyerDossier() }}
            />
        </KeyboardAvoidingView>
    )
}

/* Dialogue M3 « Envoyer sans N pièces ? » : au moment d'envoyer (partie 6), pas avant. */
function DialoguePieces({ visible, pieces, onFermer, onAjouter, onEnvoyer }: {
    visible: boolean
    pieces: string[]
    onFermer: () => void
    onAjouter: () => void
    onEnvoyer: () => void
}) {
    const { t } = useLang()
    const n = pieces.length
    const montrees = pieces.slice(0, 4)
    const autres = n - montrees.length
    const titre = n === 1 ? t('Envoyer sans 1 pièce ?') : t('Envoyer sans {n} pièces ?', { n: String(n) })
    return (
        <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onFermer}>
            <View style={dialogue.voile}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onFermer} accessible={false} importantForAccessibility="no" />
                <View style={dialogue.carte} accessibilityViewIsModal>
                    <Text style={[texte.titre, dialogue.encre]} accessibilityRole="header">{titre}</Text>
                    <View style={dialogue.liste}>
                        <Text style={[texte.sous, dialogue.gris]}>{t('Il manque :')}</Text>
                        {montrees.map(p => (
                            <View key={p} style={dialogue.puce}>
                                <Text style={[texte.sous, dialogue.gris]}>{'•'}</Text>
                                <Text style={[texte.sous, dialogue.encre, dialogue.flex]}>{p}</Text>
                            </View>
                        ))}
                        {autres > 0 ? (
                            <View style={dialogue.puce}>
                                <Text style={[texte.sous, dialogue.gris]}>{'•'}</Text>
                                <Text style={[texte.sous, dialogue.encre, dialogue.flex]}>
                                    {autres === 1 ? t('et 1 autre') : t('et {n} autres', { n: String(autres) })}
                                </Text>
                            </View>
                        ) : null}
                    </View>
                    <Text style={[texte.sous, dialogue.gris]}>
                        {t('Votre demande peut partir ainsi : l’équipe vous les réclamera dans Messages.')}
                    </Text>
                    <View style={dialogue.actions}>
                        <Bouton libelle={t('Envoyer quand même')} variante="texte" onPress={onEnvoyer} />
                        <Bouton libelle={t('Ajouter les pièces')} onPress={onAjouter} />
                    </View>
                </View>
            </View>
        </Modal>
    )
}

const dialogue = StyleSheet.create({
    voile: { flex: 1, backgroundColor: couleurs.voile, justifyContent: 'center', paddingHorizontal: espace.e6 },
    carte: { backgroundColor: couleurs.surface, borderRadius: rayons.feuille, padding: espace.e6, gap: espace.e4 },
    liste: { gap: espace.e2 },
    puce: { flexDirection: 'row', gap: espace.e2 },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: espace.e2, marginTop: espace.e2 },
})

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: couleurs.fond },
    entete: { paddingHorizontal: espace.marge, gap: espace.e2, paddingBottom: espace.e1 },
    titrePartie: { marginTop: espace.e1 },
    champs: { gap: espace.e4, paddingTop: espace.e2 },
    question: { gap: espace.e2 },
    dessus: { marginTop: espace.e4 },
    citation: { flexDirection: 'row', gap: espace.e3, backgroundColor: couleurs.surface, borderRadius: rayons.groupe, padding: espace.e4, marginTop: espace.e4 },
    succes: { paddingHorizontal: espace.marge, paddingTop: espace.e8, alignItems: 'stretch', gap: espace.e4 },
    rondSucces: { alignSelf: 'center', width: 64, height: 64, borderRadius: 32, backgroundColor: couleurs.action, alignItems: 'center', justifyContent: 'center' },
    pleine: { marginHorizontal: 0 },
    centre: { textAlign: 'center' },
    pied: { paddingHorizontal: espace.marge, paddingTop: espace.e3, backgroundColor: couleurs.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: couleurs.filet },
    rangee: { flexDirection: 'row', gap: espace.e3 },
    actionsPiece: { flexDirection: 'row', alignItems: 'center', gap: espace.e1 },
    colonne: { gap: espace.e1 },
    note: { color: couleurs.texte2, textAlign: 'center', marginTop: espace.e2 },
    flex: { flex: 1 },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
})
