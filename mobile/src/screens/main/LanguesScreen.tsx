/* Langues & Racines - contenu (RDV, sans paiement) + bloc « Choisir mon format ».
   Gabarit partagé ServiceRdvLanding. Texte lu sur /api/service-landing/langues-racines ;
   repli = texte de la page web (frontend/lib/content/langues.ts, DEFAULT_LANGUES). */
import React from 'react'
import ServiceRdvLanding, { type RdvLandingContent } from '../../components/ServiceRdvLanding'

const CONTENT: RdvLandingContent = {
    serviceLabel: 'Langues & Racines',
    shareMessage: 'Apprenez la langue de vos ancêtres (fon, yoruba, goun, mina) avec Retour Gagnant : https://www.retourgagnantbenin.bj/services/langues-racines',
    badge: 'Langues & Racines',
    title: 'Apprendre la langue de vos ancêtres',
    /* Langues et formats sont écrits dans « faits » juste au-dessus : le paragraphe ne les répète pas. */
    subtitle: 'Avec un locuteur natif, du niveau débutant à avancé, selon votre lignée.',
    chips: [
        { label: 'Locuteurs natifs' },
        { label: 'Fon · Yoruba · Goun · Mina' },
        { label: 'Présentiel ou visio' },
        { label: 'Parcours personnalisé' },
    ],
    trust: ['Premier RDV gratuit', 'Locuteurs natifs', 'Sur mesure'],
    piliers: [
        { title: 'Locuteurs natifs', desc: 'Enseignants qualifiés' },
        { title: 'Votre langue', desc: "Selon votre lignée d’origine" },
        { title: 'À votre rythme', desc: 'Débutant à avancé' },
        { title: 'Présentiel ou visio', desc: "Au Bénin ou depuis l’étranger" },
    ],
    missionEyebrow: 'Notre métier',
    missionTitle: 'Notre accompagnement',
    missionText: "On ne revient jamais tout à fait chez soi tant qu’on n’en parle pas la langue. Nos parcours sont animés par des locuteurs natifs et pensés pour la diaspora : vocabulaire du quotidien, usages culturels, salutations et codes sociaux.",
    etapesEyebrow: 'Comment ça se passe',
    etapes: [
        { num: '01', title: 'Premier rendez-vous', desc: 'Nous définissons ensemble votre langue, votre niveau et vos objectifs.' },
        { num: '02', title: 'Parcours personnalisé', desc: 'Un programme adapté à votre rythme, animé par un locuteur natif.' },
        { num: '03', title: 'Immersion culturelle', desc: 'Proverbes, salutations et codes sociaux.' },
    ],
    contrastEyebrow: 'La différence',
    contrastPre: "Apprendre sa langue d’origine,",
    contrastAccent: "ça ne s’apprend pas dans une appli.",
    contrastSub: 'Le fon, le yoruba ou le goun ne se résument pas à du vocabulaire : ils portent une culture. Sans locuteur natif ni immersion, on passe à côté de l’essentiel.',
    soloTitle: 'En solo',
    solo: [
        'Ressources rares et souvent inexactes',
        'Aucune immersion culturelle réelle',
        'Prononciation et codes sociaux mal transmis',
        'Motivation difficile à tenir seul',
    ],
    avecTitle: 'Avec Retour Gagnant',
    // Texte de frontend/lib/content/langues.ts ; « locuteurs natifs certifiés » n'existait pas sur le site.
    avec: [
        'Cours animés par des locuteurs natifs qualifiés',
        "Langue choisie selon votre lignée et région d’origine",
        'Immersion culturelle : proverbes, salutations, codes',
        'Programme personnalisé, en présentiel ou en visio',
    ],
    formatSelector: {
        eyebrow: 'Composez votre parcours',
        title: 'Choisir mon format',
        formatLabel: 'Format d’apprentissage',
        formats: [
            { label: 'En présentiel' },
            { label: 'Visioconférence' },
        ],
        languesLabel: 'Langue souhaitée',
        langues: ['Fon', 'Yoruba', 'Goun', 'Mina'],
        niveauLabel: 'Niveau actuel',
        niveaux: ['Débutant', 'Intermédiaire', 'Avancé'],
        note: 'Premier rendez-vous gratuit pour définir votre programme sur mesure.',
    },
    stickyScrollToSelector: true,
    prestaEyebrow: 'Ce que nous proposons',
    prestaTitle: 'Nos parcours',
    /* Langues et formats sont déjà dans « faits » : « Nos parcours » ne les répète pas (critique finale, I17). */
    presta: [
        'Cours animés par des locuteurs natifs qualifiés',
        'Parcours débutant à avancé, adapté à votre rythme',
        'Immersion culturelle : proverbes, salutations, codes sociaux',
        "Programme personnalisé défini ensemble lors d’un premier rendez-vous",
    ],
    prestaNote: '* Premier rendez-vous gratuit pour définir votre programme.',
    reassurance: [
        { title: 'Premier RDV gratuit', desc: 'Pour définir votre parcours.' },
        { title: 'Locuteurs natifs', desc: 'Une transmission authentique.' },
        { title: 'Deux formats', desc: 'Présentiel au Bénin ou visio.' },
    ],
    faits: [
        { titre: 'Premier rendez-vous', valeur: 'Gratuit' },
        { titre: 'Langues', valeur: 'Fon, yoruba, goun, mina' },
        { titre: 'Formats', valeur: 'Présentiel au Bénin ou visioconférence' },
    ],
    faqEyebrow: 'Foire aux questions',
    faq: [
        { q: 'Quelles langues puis-je apprendre ?', r: "Le fon, le yoruba, le goun ou le mina, selon votre lignée et votre région d’origine. Nous vous orientons lors du premier rendez-vous." },
        { q: 'Faut-il déjà connaître des bases ?', r: "Non. Nos parcours vont du niveau débutant à avancé et s’adaptent à votre rythme." },
        { q: 'Les cours sont-ils en présentiel ou à distance ?', r: "Les deux : en présentiel au Bénin ou en visioconférence depuis l’étranger." },
    ],
    finalTitle: 'Renouez le fil, un mot à la fois.',
    finalText: 'Choisissez votre format et commencez avec un locuteur natif, au rythme qui vous convient.',
    finalNote: 'Premier rendez-vous gratuit · présentiel ou visio.',
    primaryCtaLabel: 'Prendre rendez-vous',
    stickyLabel: 'Premier RDV',
    stickyValue: 'Gratuit',
    stickyBtnLabel: 'Choisir mon format',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function LanguesScreen({ navigation }: { navigation: any }) {
    return <ServiceRdvLanding navigation={navigation} content={CONTENT} slug="langues-racines" couverture={{ motif: 'paroles' }} />
}
