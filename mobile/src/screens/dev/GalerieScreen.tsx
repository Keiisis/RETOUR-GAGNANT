/* Galerie des composants canoniques G : DÉVELOPPEMENT SEULEMENT (__DEV__).
   Route cachée « Galerie » (appui long sur la loupe d'une racine,
   retourgagnant://galerie) ; sur le web de développement : /galerie.
   Données de galerie : jamais affichées en production. Le montant reprend
   celui de la maquette G (g-android-paiement.html) pour comparer le rendu. */

import React, { useMemo, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { couleurs, espace, palette, rayons, texte } from '../../config/theme'
import { NOMS_PICTOS, Picto } from '../../components/g/Picto'
import { Avatar, Bouton, BoutonRond } from '../../components/g/Bouton'
import { Pastille, PastilleCompte, Statut } from '../../components/g/Badge'
import { Entete } from '../../components/g/Entete'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { ChoixSegmente, Segmente } from '../../components/g/Segmente'
import { Champ, ChampChoix } from '../../components/g/Champ'
import { CarteMaintenant } from '../../components/g/CarteMaintenant'
import { EtatErreur, EtatVide, SqueletteListe } from '../../components/g/Etats'
import { Feuille } from '../../components/g/Feuille'
import { FeuillePaiement } from '../../components/g/FeuillePaiement'
import { EcranResultat, type EtatResultat } from '../../components/g/Resultat'
import { SelecteurRdv, type JourRdv } from '../../components/g/SelecteurRdv'
import { Pass } from '../../components/g/Pass'
import { formaterFcfa } from '../../lib/montant'

const MONTANT_GALERIE = 163989
const RESUME = [
    { libelle: 'Objet', valeur: 'Recherche ancestrale' },
    { libelle: 'Montant', valeur: formaterFcfa(MONTANT_GALERIE) ?? '' },
    { libelle: 'Moyen', valeur: 'Carte bancaire' },
    { libelle: 'Facture', valeur: 'FAC-2026-0035', mono: true },
]

/* Plages de l'agenda du site : 09h-13h, 14h-17h, pas de 30 min, jours ouvrés. */
function joursGalerie(): JourRdv[] {
    const heures = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30']
    const jours: JourRdv[] = []
    const d = new Date()
    while (jours.length < 6) {
        d.setDate(d.getDate() + 1)
        if (d.getDay() === 0 || d.getDay() === 6) continue
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        jours.push({ date: iso, creneaux: heures })
    }
    return jours
}

type Ouvert = null | 'feuille' | 'paiement' | 'rdv' | 'pass-sejour' | 'pass-billet' | `resultat-${EtatResultat}`

export default function GalerieScreen() {
    const insets = useSafeAreaInsets()
    const [ouvert, setOuvert] = useState<Ouvert>(null)
    const [interrupteur, setInterrupteur] = useState(false)
    const [radio, setRadio] = useState<string | null>(null)
    const [filtre, setFiltre] = useState<'regler' | 'devis' | 'reglees'>('regler')
    const [mode, setMode] = useState<'visio' | 'presentiel' | 'telephone' | null>(null)
    const [paye, setPaye] = useState(false)
    const jours = useMemo(joursGalerie, [])
    const fermer = () => { setOuvert(null); setPaye(false) }

    return (
        <View style={styles.ecran}>
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + espace.e10 }}>
                <Entete
                    titre="Galerie G"
                    sousTitre="Composants canoniques, rendu Android M3"
                    actions={<><BoutonRond picto="loupe" libelle="Rechercher" /><BoutonRond picto="cloche" libelle="Notifications" pastille={2} /><Avatar initiales="CE" /></>}
                />

                <Section titre="Couleurs">
                    <View style={styles.nuancier}>
                        {[
                            ['Action', palette.vert], ['Texte vert', palette.vertTexte], ['Encre', palette.encre],
                            ['Texte', palette.texte], ['Jaune (touche)', palette.jaune], ['Rouge', palette.rouge],
                            ['Indicateur', palette.andIndicateur], ['Fond', palette.andFond],
                        ].map(([nom, c]) => (
                            <View key={nom} style={styles.nuance}>
                                <View style={[styles.pastilleCouleur, { backgroundColor: c }]} />
                                <Text style={[texte.note, styles.gris]}>{nom}</Text>
                                <Text style={[texte.mono, styles.encre, { fontSize: 11 }]}>{c}</Text>
                            </View>
                        ))}
                    </View>
                </Section>

                <Section titre="Typographie (Geist, échelle M3)">
                    <View style={styles.carte}>
                        <Text style={[texte.grandTitre, styles.encre]}>Grand titre 32</Text>
                        <Text style={[texte.titre, styles.encre]}>Titre 22</Text>
                        <Text style={[texte.titreSection, styles.encre]}>Titre de section 16</Text>
                        <Text style={[texte.corps, styles.encre]}>Corps 16 : votre dossier avance.</Text>
                        <Text style={[texte.sous, styles.gris]}>Sous-texte 14</Text>
                        <Text style={[texte.note, styles.gris]}>Note 12</Text>
                        <Text style={[texte.mono, styles.encre]}>DEV-2026-0012</Text>
                        <Text style={[texte.montant, styles.encre]}>163 989</Text>
                    </View>
                </Section>

                <Section titre={`Pictos maison (${NOMS_PICTOS.length})`}>
                    <View style={[styles.carte, styles.grille]}>
                        {NOMS_PICTOS.map(n => (
                            <View key={n} style={styles.picto}>
                                <Picto name={n} size={24} />
                                <Text style={[texte.legende, styles.gris]} numberOfLines={1}>{n}</Text>
                            </View>
                        ))}
                    </View>
                </Section>

                <Section titre="Boutons">
                    <View style={[styles.carte, { gap: espace.e3 }]}>
                        <Bouton libelle="Signer" onPress={() => {}} />
                        <Bouton libelle={`Payer ${formaterFcfa(MONTANT_GALERIE)}`} desactive raison="Choisissez un moyen de paiement pour continuer." plein />
                        <Bouton libelle="Ajouter" variante="tonal" onPress={() => {}} />
                        <Bouton libelle="Choisir un autre moyen" variante="neutre" onPress={() => {}} />
                        <Bouton libelle="Fermer" variante="texte" onPress={() => {}} />
                    </View>
                </Section>

                <Section titre="Badges">
                    <View style={[styles.carte, { gap: espace.e3 }]}>
                        <View style={styles.rangee}><Pastille valeur={2} /><PastilleCompte valeur={2} /><Pastille valeur={120} /></View>
                        <Statut etat="fait" libelle="Fait" />
                        <Statut etat="attente" libelle="En attente" />
                        <Statut etat="erreur" libelle="Refusé" />
                        <Statut etat="avenir" libelle="À venir" />
                    </View>
                </Section>

                <Section titre="Liste groupée et lignes" pied="La ligne entière est la cible ; rien n'est activé ni coché d'office.">
                    <Groupe>
                        <Ligne titre="Factures et devis" picto="recu" onPress={() => {}} />
                        <Ligne titre="Référence" valeur="DEV-2026-0012" mono type="valeur" />
                        <Ligne titre="Suivre dans les notifications" sous="Une alerte à chaque étape" type="interrupteur" coche={interrupteur} onPress={() => setInterrupteur(v => !v)} />
                        <Ligne titre="Mobile Money" sous="MTN MoMo, Moov Money" type="radio" coche={radio === 'mm'} onPress={() => setRadio('mm')} />
                        <Ligne titre="Carte bancaire" sous="Visa, Mastercard" type="radio" coche={radio === 'cb'} onPress={() => setRadio('cb')} />
                        <Ligne titre="Recherche ancestrale" picto="arbre" droite={<Statut etat="attente" libelle="Devis à signer" />} onPress={() => {}} />
                    </Groupe>
                </Section>

                <Section titre="Contrôle segmenté (navigation interne)">
                    <Segmente
                        segments={[{ cle: 'regler', libelle: 'À régler' }, { cle: 'devis', libelle: 'Devis' }, { cle: 'reglees', libelle: 'Réglées' }]}
                        valeur={filtre}
                        onChange={setFiltre}
                    />
                    <View style={{ height: espace.e4 }} />
                    <ChoixSegmente
                        segments={[{ cle: 'visio', libelle: 'Visio' }, { cle: 'presentiel', libelle: 'Présentiel' }, { cle: 'telephone', libelle: 'Téléphone' }]}
                        valeur={mode}
                        onChange={setMode}
                    />
                </Section>

                <Section titre="Champs">
                    <View style={[styles.carte, { gap: espace.e5, paddingTop: espace.e5 }]}>
                        <Champ libelle="Téléphone ou WhatsApp (obligatoire)" defaultValue="+33 6 39 98 12 34" keyboardType="phone-pad" />
                        <Champ libelle="E-mail" erreur="Adresse e-mail incomplète." defaultValue="claire.eyo@" />
                        <ChampChoix libelle="Motif (obligatoire)" valeur={null} onPress={() => {}} />
                    </View>
                </Section>

                <Section titre="Carte Maintenant">
                    <CarteMaintenant demarche="Nationalité béninoise" etape={3} etapes={6} mot="Traitement" phrase="L’administration étudie votre dossier" prenom="Claire" prochaine="Validation" onPress={() => {}} />
                </Section>

                <Section titre="États">
                    <View style={[styles.carte, { padding: 0 }]}>
                        <EtatVide titre="Aucune démarche pour le moment" phrase="Une démarche apparaît ici dès que vous avez envoyé une demande." action="Voir les services" onAction={() => {}} />
                    </View>
                    <View style={{ height: espace.e3 }} />
                    <SqueletteListe n={2} />
                    <View style={{ height: espace.e3 }} />
                    <View style={[styles.carte, { padding: 0 }]}>
                        <EtatErreur horsLigne onReessayer={() => {}} />
                    </View>
                </Section>

                <Section titre="Feuilles, paiement, résultat, rendez-vous, pass">
                    <Groupe>
                        <Ligne titre="Feuille du bas (2 crans)" picto="chevron-h" onPress={() => setOuvert('feuille')} />
                        <Ligne titre="Feuille de paiement" picto="carte" onPress={() => setOuvert('paiement')} />
                        <Ligne titre="Résultat : en vérification (plein écran)" picto="horloge" onPress={() => setOuvert('resultat-attente')} />
                        <Ligne titre="Résultat : échec (plein écran)" picto="croix" onPress={() => setOuvert('resultat-echec')} />
                        <Ligne titre="Sélecteur de rendez-vous" picto="calendrier" onPress={() => setOuvert('rdv')} />
                        <Ligne titre="Pass de séjour" picto="lit" onPress={() => setOuvert('pass-sejour')} />
                        <Ligne titre="Pass billet" picto="ticket" onPress={() => setOuvert('pass-billet')} />
                    </Groupe>
                </Section>
            </ScrollView>

            <Feuille visible={ouvert === 'feuille'} onFermer={fermer} titre="Feuille du bas" sousTitre="Faites glisser la poignée : moyen, puis large"
                pied={<Bouton libelle="Continuer" onPress={fermer} plein />}>
                <Text style={[texte.corps, styles.encre]}>Contenu de la feuille. Voile, rayon 28, poignée 48 dp, sans « Annuler » sur Android.</Text>
            </Feuille>

            <FeuillePaiement
                visible={ouvert === 'paiement'}
                onFermer={fermer}
                objet="Recherche ancestrale"
                reference="DEV-2026-0012"
                total={MONTANT_GALERIE}
                conversion="soit 250,00 €, débité en francs CFA (XOF)"
                onPayer={() => setPaye(true)}
                resultat={paye ? { etat: 'succes', resume: RESUME, note: 'Votre facture part par e-mail.' } : undefined}
            />

            <Modal visible={ouvert === 'resultat-attente' || ouvert === 'resultat-echec'} animationType="slide" onRequestClose={fermer}>
                <EcranResultat
                    etat={ouvert === 'resultat-echec' ? 'echec' : 'attente'}
                    resume={RESUME.slice(0, 3)}
                    onFermer={fermer}
                    onReessayer={fermer}
                    onAutreMoyen={fermer}
                />
            </Modal>

            <SelecteurRdv
                visible={ouvert === 'rdv'}
                onFermer={fermer}
                jours={jours}
                contexte="Création d’entreprise"
                telephoneInitial="+33 6 39 98 12 34"
                motifs={[{ cle: 'entreprise', libelle: 'Création d’entreprise' }, { cle: 'nationalite', libelle: 'Nationalité béninoise' }, { cle: 'autre', libelle: 'Autre demande' }]}
                onEnvoyer={fermer}
            />

            <Modal visible={ouvert === 'pass-sejour' || ouvert === 'pass-billet'} animationType="slide" onRequestClose={fermer} statusBarTranslucent>
                {ouvert === 'pass-billet' ? (
                    <Pass
                        type="billet"
                        titre="Gala de la Diaspora"
                        lieu="Cotonou"
                        photo={require('../../../assets/images/famille-racines.webp')}
                        date={{ jour: '15', mois: 'juin', heure: '19:00' }}
                        champs={[{ libelle: 'Billet', valeur: 'Billet Privilège' }, { libelle: 'Porteur', valeur: 'Claire Eyo' }]}
                        code="RGB-GALA-3F9A1C07"
                        aide="Présentez ce code à l’entrée."
                        onFermer={fermer}
                        onPartager={() => {}}
                    />
                ) : (
                    <Pass
                        type="sejour"
                        titre="Vodun Days 2027"
                        lieu="Ouidah"
                        photo={require('../../../assets/images/dossier-hero.webp')}
                        voyageur={{ rang: 1, total: 2 }}
                        champs={[{ libelle: 'Arrivée', valeur: '2 janv.' }, { libelle: 'Départ', valeur: '9 janv.' }, { libelle: 'Appartement', valeur: 'Appartement 2 chambres' }]}
                        code="SEJ-4B1F09C2D7E3"
                        aide="Présentez ce code à l’accueil et dans la navette."
                        onFermer={fermer}
                    />
                )}
            </Modal>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    encre: { color: couleurs.texte },
    gris: { color: couleurs.texte2 },
    carte: { backgroundColor: couleurs.surface, borderRadius: rayons.groupe, padding: espace.e4, gap: espace.e2 },
    nuancier: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.e3 },
    nuance: { width: 84, gap: 2 },
    pastilleCouleur: { height: 40, borderRadius: rayons.petit, borderWidth: 1, borderColor: couleurs.filet },
    grille: { flexDirection: 'row', flexWrap: 'wrap', gap: 0 },
    picto: { width: '20%', alignItems: 'center', gap: 4, paddingVertical: espace.e2 },
    rangee: { flexDirection: 'row', gap: espace.e3, alignItems: 'center' },
})
