/* Mentions légales (carte-g n° 60, ge-a-propos.html écran 2) : pile Compte. Contrôle segmenté
   pour les deux documents (Conditions, Confidentialité), date en tête, articles en liste
   dépliable groupée ; partage du texte dans la barre ; en bas « Une question sur vos
   données ? » → contact@retourgagnantbenin.bj. Paramètre `doc: 'privacy'` : ouvre la
   Confidentialité (lien du consentement du formulaire de nationalité). */
import React, { useState } from 'react'
import { Linking, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { BoutonRond } from '../../components/g/Bouton'
import { ListeDepliable } from '../../components/g/Depli'
import { Entete } from '../../components/g/Entete'
import { Groupe, Ligne, Section } from '../../components/g/Liste'
import { Segmente } from '../../components/g/Segmente'
import { useLang } from '../../contexts/LangContext'
import { couleurs, espace, texte } from '../../config/theme'

type Doc = 'cgu' | 'privacy'

/* Textes repris MOT POUR MOT du site (21/12/2026) ; seuls changent les apostrophes (courbes)
   et les listes (puces) :
   cgu = frontend/app/(routes)/conditions-generales/page.tsx l.15-103 ;
   privacy = frontend/app/(routes)/confidentialite/page.tsx l.15-121.
   Toute modification se fait d'abord sur le site, puis ici. */
const DOCUMENTS: Record<Doc, { titre: string; articles: { titre: string; texte: string }[] }> = {
    cgu: {
        titre: 'Conditions générales',
        articles: [
            { titre: 'Objet', texte: 'Les présentes conditions générales de vente (CGV) régissent les relations contractuelles entre Retour Gagnant Bénin et tout client (ci-après "le Client") ayant recours à ses services d’accompagnement administratif, immobilier, business, culturel et tout autre service proposé sur le site retourgagnantbenin.bj.' },
            { titre: 'Services proposés', texte: 'Retour Gagnant Bénin propose les services suivants :\n• Information sur le passeport béninois, inclus dans la demande de nationalité\n• Accompagnement Immobilier (achat, location, sécurisation foncière)\n• Création et immatriculation d’entreprise\n• Guide culturel et tourisme patrimonial\n• Suivi de chantier de construction\n• Conseil en investissement\n• Recherche ancestrale et généalogie\n• Accompagnement complet et gratuit à la nationalité béninoise\n• Vente de produits artisanaux (boutique en ligne)' },
            { titre: 'Tarifs et paiement', texte: 'Les tarifs sont indiqués en FCFA (XOF) ou en EUR selon le service. Ils sont susceptibles de modification sans préavis, les tarifs applicables étant ceux en vigueur au moment de la commande.\nLe paiement peut être effectué par :\n• Virement bancaire\n• Mobile Money (MTN, Moov)\n• Paiement en ligne sécurisé\nUn acompte de 50% peut être demandé à la commande pour certains services. Le solde est dû à la livraison ou à l’achèvement du service.' },
            { titre: 'Délais d’exécution', texte: 'Les délais d’exécution sont donnés à titre indicatif et varient selon la nature du service et les contraintes administratives locales. Retour Gagnant Bénin s’engage à informer le Client de tout retard significatif. Les délais liés aux administrations béninoises ne relèvent pas de la responsabilité de Retour Gagnant Bénin.' },
            { titre: 'Annulation et remboursement', texte: 'Le Client peut annuler sa commande dans les conditions suivantes :\n• Avant démarrage : remboursement intégral sous 14 jours\n• Après démarrage : les frais engagés sont non-remboursables. Le solde peut être remboursé au prorata des prestations non réalisées\n• Boutique : retour possible sous 14 jours après réception, frais de retour à la charge du Client' },
            { titre: 'Obligations du Client', texte: 'Le Client s’engage à fournir des informations exactes et complètes, à transmettre les documents nécessaires dans les délais convenus, et à coopérer de bonne foi avec l’équipe Retour Gagnant Bénin. Tout retard dans la fourniture des documents peut entraîner un retard dans l’exécution du service.' },
            { titre: 'Litiges', texte: 'En cas de litige, les parties s’engagent à rechercher une solution amiable avant toute action judiciaire. À défaut d’accord amiable, le litige sera soumis aux tribunaux compétents de Cotonou, République du Bénin.' },
        ],
    },
    privacy: {
        titre: 'Politique de confidentialité',
        articles: [
            { titre: 'Responsable du traitement', texte: 'Le responsable du traitement des données personnelles collectées sur le site retourgagnantbenin.bj est Retour Gagnant Bénin, dont le siège social est situé à Haie-Vive Cocotiers, Carré n°1158, Cotonou, République du Bénin.' },
            { titre: 'Données collectées', texte: 'Nous collectons les données suivantes :\n• Données d’identification : nom, prénom, adresse email, numéro de téléphone/WhatsApp\n• Données de navigation : pages visitées, durée des sessions, appareil utilisé\n• Données de formulaire : informations fournies via nos formulaires de contact, d’éligibilité et de rendez-vous\n• Données de dossier : documents et informations nécessaires au traitement de vos demandes de services' },
            { titre: 'Finalités du traitement', texte: 'Vos données sont utilisées pour :\n• Traiter vos demandes de services et vous accompagner dans vos démarches\n• Gérer les rendez-vous et le suivi de vos dossiers\n• Vous envoyer des communications relatives à nos services (avec votre consentement)\n• Améliorer notre site et personnaliser votre expérience\n• Assurer la sécurité du site et prévenir les fraudes' },
            { titre: 'Conservation des données', texte: 'Vos données personnelles sont conservées pendant la durée strictement nécessaire à la réalisation des finalités mentionnées ci-dessus. Les données liées aux dossiers clients sont conservées pendant 5 ans après la clôture du dossier. Les données de navigation sont conservées pendant 13 mois maximum.' },
            { titre: 'Partage des données', texte: 'Vos données ne sont jamais vendues. Elles peuvent être communiquées, uniquement dans la stricte mesure nécessaire à la fourniture de nos services et sous obligation contractuelle de confidentialité, aux catégories de destinataires suivantes :\n• nos sous-traitants techniques d’hébergement et d’infrastructure ;\n• nos prestataires de traitement et de stockage des données ;\n• les prestataires de paiement agréés, pour les seules transactions que vous initiez ;\n• le cas échéant, les autorités administratives ou judiciaires compétentes, sur réquisition légale.\nTous nos sous-traitants sont liés par un contrat conforme à la réglementation. Lorsque des données sont transférées hors de l’Union européenne, ces transferts sont encadrés par des garanties appropriées (clauses contractuelles types ou mécanisme équivalent). La liste détaillée et nominative de nos sous-traitants est tenue à jour dans notre registre interne et peut vous être communiquée sur demande à contact@retourgagnantbenin.bj.' },
            { titre: 'Cookies', texte: 'Notre site n’utilise actuellement que des cookies et stockages strictement nécessaires à son fonctionnement (session d’authentification, préférence de langue) ; ceux-ci ne requièrent pas de consentement. Aucun traceur publicitaire ni outil de mesure d’audience tiers (Google Analytics, pixels…) n’est chargé. Si un outil de mesure d’audience devait être ajouté à l’avenir, il ne serait activé qu’après votre acceptation via la bannière de consentement, que vous pouvez accepter ou refuser librement.' },
            { titre: 'Vos droits', texte: 'Conformément à la réglementation applicable, vous disposez des droits suivants :\n• Droit d’accès : obtenir une copie de vos données personnelles\n• Droit de rectification : corriger vos données inexactes\n• Droit de suppression : demander l’effacement de vos données\n• Droit d’opposition : vous opposer au traitement de vos données\n• Droit à la portabilité : recevoir vos données dans un format structuré\nVous pouvez exercer vous-même vos droits d’accès et de suppression, en toute autonomie, depuis notre espace sécurisé Mes données (une vérification par e-mail vous est demandée).\nVous pouvez aussi nous écrire à : contact@retourgagnantbenin.bj' },
            { titre: 'Sécurité', texte: 'Nous mettons en œuvre des mesures techniques et organisationnelles appropriées pour protéger vos données personnelles contre tout accès non autorisé, modification, divulgation ou destruction. Notre site est protégé par un pare-feu applicatif (WAF), un chiffrement SSL/TLS, et une authentification renforcée pour les accès administratifs.' },
        ],
    },
}

export default function LegalScreen() {
    const navigation = useNavigation()
    const route = useRoute()
    const { t } = useLang()
    const [doc, setDoc] = useState<Doc>(() => ((route.params as { doc?: Doc } | undefined)?.doc === 'privacy' ? 'privacy' : 'cgu'))
    const d = DOCUMENTS[doc]

    const partager = () => {
        const corps = d.articles.map(a => `${t(a.titre)}\n${t(a.texte)}`).join('\n\n')
        Share.share({ title: t(d.titre), message: `${t(d.titre)}\n\n${corps}` }).catch(() => {})
    }

    return (
        <View style={styles.ecran}>
            <Entete
                mode="poussee"
                titre={t('Mentions légales')}
                onRetour={navigation.goBack}
                actions={<BoutonRond picto="partager" libelle={t('Partager le texte')} onPress={partager} />}
            />
            <ScrollView contentContainerStyle={{ paddingBottom: espace.e10 }}>
                <View style={styles.marges}>
                    <Segmente
                        libelle={t('Document')}
                        segments={[{ cle: 'cgu', libelle: t('Conditions') }, { cle: 'privacy', libelle: t('Confidentialité') }]}
                        valeur={doc}
                        onChange={setDoc}
                    />
                </View>
                {/* Date du site (conditions-generales l.103, confidentialite l.121). */}
                <Section titre={t(d.titre)} pied={t('Dernière mise à jour : Juin 2026')}>
                    <ListeDepliable key={doc} elements={d.articles.map((a, i) => ({ id: `${doc}-${i}`, titre: t(a.titre), texte: t(a.texte) }))} ouvertInitial={`${doc}-0`} />
                </Section>
                <Section titre={t('Une question sur vos données ?')}>
                    <Groupe>
                        <Ligne titre="contact@retourgagnantbenin.bj" sous={t('Écrire à l’agence')} picto="document" onPress={() => { Linking.openURL('mailto:contact@retourgagnantbenin.bj').catch(() => {}) }} />
                    </Groupe>
                </Section>
                <Text style={[texte.note, styles.gris, styles.pied]}>{t('Retour Gagnant Bénin, Cotonou, Bénin')}</Text>
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
    ecran: { flex: 1, backgroundColor: couleurs.fond },
    marges: { marginHorizontal: espace.marge, marginTop: espace.e2 },
    gris: { color: couleurs.texte2 },
    pied: { textAlign: 'center', marginTop: espace.e6 },
})
