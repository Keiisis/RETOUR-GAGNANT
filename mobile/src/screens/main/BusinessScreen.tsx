/* Création d'Entreprise - contenu (RDV/devis, sans paiement). Gabarit partagé
   ServiceRdvLanding. Texte lu sur /api/service-landing/business ; repli =
   texte de la page web recopié (frontend/lib/content/business.ts,
   DEFAULT_BUSINESS). Retirés car absents du site : capital minimum, délai
   d'immatriculation, « cabinet agréé », noms de banques, délai de réponse. */
import React from 'react'
import ServiceRdvLanding, { type RdvLandingContent } from '../../components/ServiceRdvLanding'

const CONTENT: RdvLandingContent = {
    serviceLabel: "Création d’Entreprise",
    shareMessage: "Créez votre entreprise au Bénin depuis la diaspora avec Retour Gagnant : https://www.retourgagnantbenin.bj/services/business",
    badge: "Création & implantation d’entreprise",
    title: 'Créez votre entreprise au Bénin, depuis la diaspora',
    subtitle: "De la création juridique de votre structure à l’ouverture de votre compte bancaire, en passant par les formalités fiscales : nous vous accompagnons à chaque étape.",
    chips: [
        { label: 'Création clé en main' },
        { label: 'RCCM & fiscalité' },
        { label: 'Compte bancaire pro' },
        { label: 'Réseau local' },
    ],
    trust: ['Premier échange gratuit', 'Interlocuteur unique', 'Transparence'],
    piliers: [
        { title: 'Création clé en main', desc: 'SARL / SA / SASU, sans déplacement' },
        { title: 'Formalités officielles', desc: 'RCCM, fiscalité, domiciliation' },
        { title: 'Compte bancaire pro', desc: 'Ouverture accompagnée' },
        { title: 'Réseau local', desc: 'Talents & partenaires de confiance' },
    ],
    missionEyebrow: 'Notre métier',
    missionTitle: 'Notre accompagnement',
    missionText: "Nous facilitons l’implantation économique des entrepreneurs de la diaspora au Bénin. De la création juridique de votre structure à l’ouverture de votre compte bancaire, en passant par les démarches fiscales, notre équipe vous accompagne à chaque étape : sur place, pour vous.",
    etapesEyebrow: 'Comment nous procédons',
    etapes: [
        { num: '01', title: 'Structuration juridique', desc: 'Choix de la forme (SARL, SA, SASU), statuts et immatriculation RCCM.' },
        { num: '02', title: 'Formalités & compte pro', desc: 'Démarches fiscales, domiciliation à Cotonou et ouverture de compte bancaire professionnel.' },
        { num: '03', title: 'Lancement & réseau', desc: 'Recrutement de talents locaux et mise en relation avec les acteurs économiques.' },
    ],
    contrastEyebrow: 'La différence',
    contrastPre: 'Entreprendre à distance,',
    contrastAccent: "sans partenaire local fiable, c’est risqué.",
    contrastSub: "Formalités opaques, interlocuteurs multiples, comptes bloqués : monter une structure depuis l’étranger multiplie les pièges. Nous agissons comme votre représentant sur place.",
    soloTitle: 'En solo, à distance',
    solo: [
        'Formalités RCCM et fiscales complexes à distance',
        'Ouverture de compte bancaire difficile sans présence',
        'Pas de relais de confiance sur le terrain',
        "Risque d’erreurs juridiques coûteuses",
    ],
    avecTitle: 'Avec Retour Gagnant',
    avec: [
        'Création clé en main, statuts et RCCM gérés pour vous',
        'Domiciliation et ouverture de compte accompagnées',
        'Un interlocuteur unique sur place, transparent',
        'Accès à un réseau de talents et de partenaires locaux',
    ],
    prestaEyebrow: 'Ce que nous prenons en charge',
    prestaTitle: 'Nos prestations',
    presta: [
        'Création SARL / SA / SASU clé en main',
        'Immatriculation RCCM et formalités fiscales',
        'Ouverture de compte bancaire professionnel',
        'Domiciliation commerciale à Cotonou',
        'Cabinet de recrutement : sélection de talents locaux',
        'Mise en relation avec les acteurs économiques locaux',
    ],
    prestaNote: '* Prestations modulables selon votre projet. Un premier échange permet de définir le périmètre exact.',
    reassurance: [
        { title: 'Sans engagement', desc: 'Le premier échange est gratuit.' },
        { title: 'Un interlocuteur unique', desc: 'Votre représentant dédié sur place.' },
        { title: 'Transparence', desc: 'Devis clair, aucune mauvaise surprise.' },
    ],
    faits: [
        { titre: 'Premier échange', valeur: 'Gratuit' },
        { titre: 'Formes juridiques', valeur: 'SARL, SA, SASU' },
        { titre: 'Présence au Bénin', valeur: 'Non obligatoire' },
    ],
    faqEyebrow: 'Questions fréquentes',
    faq: [
        { q: 'Dois-je être présent au Bénin pour créer ma société ?', r: 'Non. Nous réalisons les formalités pour vous et vous indiquons uniquement les étapes qui requièrent votre signature ou votre présence.' },
        { q: 'Quelle forme juridique choisir ?', r: "Cela dépend de votre activité, du nombre d’associés et de vos objectifs. Nous vous conseillons la structure la plus adaptée lors du premier échange." },
        { q: 'Pouvez-vous ouvrir le compte bancaire professionnel ?', r: "Oui, nous accompagnons l’ouverture du compte pro et la constitution du dossier bancaire." },
        { q: 'Aidez-vous au recrutement local ?', r: 'Oui. Notre agence sélectionne des talents locaux et vous met en relation avec des partenaires de confiance.' },
    ],
    finalTitle: 'Votre entreprise au Bénin, montée sur des bases solides.',
    finalText: 'Structuration juridique, formalités, compte bancaire et réseau local : nous gérons tout sur place pour que votre projet démarre sans faux pas.',
    finalNote: 'Premier échange gratuit · devis clair · sans engagement.',
    primaryCtaLabel: 'Prendre rendez-vous',
    stickyLabel: 'Conseil & Devis',
    stickyValue: 'Premier échange gratuit · devis clair · sans engagement.',
    stickyBtnLabel: 'Prendre RDV',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function BusinessScreen({ navigation }: { navigation: any }) {
    return <ServiceRdvLanding navigation={navigation} content={CONTENT} slug="business" couverture={{ motif: 'statuts' }} />
}
