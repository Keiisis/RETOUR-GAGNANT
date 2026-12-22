/* Autres Services - contenu (contact-first, sans paiement). Gabarit partagé
   (détail des services en cartes). Texte lu sur /api/service-landing/autres ;
   repli = texte de la page web (frontend/lib/content/autres.ts, DEFAULT_AUTRES).
   Retirés car absents du site : « partenaire certifié », « véhicule premium »,
   « écoles d'élite », « meilleures cliniques », « tarifs négociés », délai
   « sous 24 à 48 h ». Les titres des cartes sont des libellés de l'app. */
import React from 'react'
import ServiceRdvLanding, { type RdvLandingContent } from '../../components/ServiceRdvLanding'

const CONTENT: RdvLandingContent = {
    serviceLabel: 'Autres Services',
    shareMessage: 'Transport, santé, scolarité, démarches : le quotidien facilité au Bénin avec Retour Gagnant : https://www.retourgagnantbenin.bj/services/autres',
    badge: 'Services du quotidien',
    title: 'Transport, santé, scolarité : le quotidien facilité au Bénin',
    subtitle: "Des solutions complémentaires pour faciliter chaque aspect de votre installation : de l’aéroport à l’école de vos enfants, en passant par l’accès aux soins et les démarches administratives courantes.",
    chips: [
        { label: 'Transport & aéroport' },
        { label: 'Santé & cliniques' },
        { label: 'Scolarité' },
        { label: 'Démarches administratives' },
    ],
    trust: ['Partenaires de confiance', 'Sur mesure', 'Disponibles'],
    piliers: [
        { title: 'Arrivée sereine', desc: 'Transfert aéroport & véhicule' },
        { title: 'Accès aux soins', desc: 'Médecins & cliniques partenaires' },
        { title: 'Scolarité', desc: 'Inscription & suivi pédagogique' },
        { title: 'Démarches', desc: 'Administratif du quotidien' },
    ],
    missionEyebrow: 'Notre métier',
    missionTitle: 'Notre accompagnement',
    missionText: "Au-delà des grandes démarches, l’installation au Bénin se joue aussi dans le quotidien. Nous vous proposons des solutions complémentaires pour faciliter chaque aspect de votre vie sur place : sereinement, dès l’arrivée.",
    etapesEyebrow: 'Comment ça marche',
    etapes: [
        { num: '01', title: 'Votre besoin', desc: 'Vous nous indiquez ce dont vous avez besoin (transport, santé, école, démarche).' },
        { num: '02', title: 'Mise en relation', desc: 'Nous mobilisons nos partenaires de confiance et organisons la prestation.' },
        { num: '03', title: 'Suivi', desc: 'Nous restons disponibles pour ajuster et vous accompagner dans la durée.' },
    ],
    contrastEyebrow: 'La différence',
    contrastPre: "S’installer au Bénin,",
    contrastAccent: "c’est mille petits détails à régler.",
    contrastSub: 'Transport, soins, école, papiers : seul et à distance, chaque détail devient un obstacle. Nous vous simplifions le quotidien.',
    soloTitle: 'En solo',
    solo: [
        'Trouver des prestataires fiables à distance',
        "Organiser l’arrivée et les déplacements",
        'Accéder à des soins de confiance',
        "S’y retrouver dans les démarches locales",
    ],
    avecTitle: 'Avec Retour Gagnant',
    avec: [
        'Transfert aéroport et véhicule avec chauffeur',
        'Médecins et cliniques partenaires',
        'Inscription scolaire et suivi pédagogique',
        'Accompagnement des démarches administratives',
    ],
    prestaEyebrow: 'Ce que nous proposons',
    prestaTitle: 'Nos services',
    presta: [],
    prestaCards: [
        { title: 'Transport & Véhicules', desc: 'Transfert aéroport et location de véhicule avec chauffeur' },
        { title: 'Santé & Bien-être', desc: 'Mise en relation avec médecins et cliniques partenaires' },
        { title: 'Inscription Scolaire', desc: 'Inscription scolaire et suivi pédagogique' },
        { title: 'Démarches Locales', desc: 'Accompagnement démarches administratives locales' },
    ],
    prestaNote: '* Besoin particulier ? Contactez-nous : nous étudions chaque demande.',
    reassurance: [
        { title: 'Partenaires de confiance', desc: 'Un réseau local sélectionné.' },
        { title: 'Sur mesure', desc: 'Nous étudions chaque demande.' },
        { title: 'Disponibles', desc: 'Un suivi dans la durée.' },
    ],
    faits: [
        { titre: 'Services', valeur: 'Transport, santé, scolarité, démarches locales' },
        { titre: 'Besoin non listé', valeur: 'Étudié sur demande' },
    ],
    faqEyebrow: 'Questions fréquentes',
    faq: [
        { q: "Proposez-vous le transfert depuis l’aéroport ?", r: 'Oui, transfert aéroport et location de véhicule avec chauffeur font partie de nos services.' },
        { q: "Pouvez-vous m’aider pour la scolarité de mes enfants ?", r: "Oui : inscription scolaire et suivi pédagogique auprès d’établissements adaptés." },
        { q: "Et pour un besoin qui n’est pas listé ?", r: 'Contactez-nous : nous étudions chaque demande particulière et mobilisons le bon partenaire.' },
    ],
    finalTitle: 'Votre quotidien au Bénin, simplifié.',
    finalText: "De l’aéroport à l’école, en passant par les soins et les papiers : dites-nous ce dont vous avez besoin.",
    finalNote: 'Réponse rapide · partenaires de confiance.',
    primaryCtaLabel: 'Nous contacter',
    primaryContact: true,
    stickyLabel: 'Un besoin ?',
    stickyValue: 'Réponse rapide',
    stickyBtnLabel: 'Nous contacter',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function AutresScreen({ navigation }: { navigation: any }) {
    return <ServiceRdvLanding navigation={navigation} content={CONTENT} slug="autres" couverture={{ motif: 'arrivees' }} />
}
