// ══════════════════════════════════════════════════════════════
// Guide « Nationalité béninoise des Afro-descendants » (FR et EN).
// Texte par défaut ci-dessous, surchargé depuis la base :
//   page_sections(page='guide-afro-descendants' | 'guide-afro-descendants-en',
//                 section_key='page_content').content (JSONB)
// Pas encore d'écran d'admin dédié (03/12/2026) : la ligne se modifie dans
// la table page_sections. Les frais (100 $) sont une valeur de `faits`,
// donc du texte modifiable, pas un montant figé dans le code.
//
// Seules sources (brief du 03/12/2026) : myafroorigins.bj, gouv.bj (articles
// 3470 et 3517), loi n° 2024-31 (citizenshiprightsafrica.org). Rien d'autre.
// ══════════════════════════════════════════════════════════════

export interface GuideSection { id: string; titre: string; texte: string; points: string[]; numerote?: boolean }
export interface GuideAfroContent {
    titre: string
    chapo: string
    publie: string // AAAA-MM-JJ
    maj: string // AAAA-MM-JJ, affichée et reprise dans le JSON-LD (dateModified)
    libelle_maj: string
    photo_alt: string
    sommaire: string
    faits: { libelle: string; valeur: string }[]
    sections: GuideSection[]
    rgb_titre: string
    rgb_texte: string
    rgb_points: string[]
    cta_formulaire: string
    cta_rdv: string
    lien_passeport: string
    faq_titre: string
    faq: { q: string; r: string }[]
    sources_titre: string
    sources: { libelle: string; url: string }[]
}

export const SOURCES_GUIDE = {
    plateforme: 'https://www.myafroorigins.bj',
    loi: 'https://citizenshiprightsafrica.org/benin-loi-no-2024-31-relative-a-la-reconnaissance-de-la-nationalite-beninoise-aux-afro-descendants-en-republique-du-benin/',
    ceremonieMars: 'https://www.gouv.bj/article/3470/retour-racines-benin-offre-officiellement-nationalite-nouveaux-afro-descendants/',
    ceremonieMai: 'https://www.gouv.bj/article/3517/retour-sources-reconnaissance-afro-descendants-obtiennent-citoyennete-nationale/',
}

export const DEFAULT_GUIDE_AFRO_FR: GuideAfroContent = {
    titre: 'Nationalité béninoise des Afro-descendants : le guide complet',
    chapo: "Depuis la loi n° 2024-31 du 2 septembre 2024, le Bénin reconnaît la nationalité béninoise aux Afro-descendants de 18 ans ou plus dont un ascendant d'Afrique subsaharienne a été déporté pendant la traite transatlantique. La demande se fait uniquement en ligne, sur la plateforme officielle My Afro Origins (myafroorigins.bj). Ce guide reprend les conditions, les pièces, les étapes, les frais, le délai et ce qui suit le certificat d'éligibilité.",
    publie: '2026-12-03',
    maj: '2026-12-03',
    libelle_maj: 'Mis à jour le',
    photo_alt: "Page d'un registre d'état civil : d'anciens esclaves, inscrits au registre matricule, y reçoivent nom et prénoms",
    sommaire: 'Dans ce guide',
    faits: [
        { libelle: 'Cadre légal', valeur: 'Loi n° 2024-31, modifiée par la loi n° 2025-11' },
        { libelle: 'Où déposer', valeur: 'myafroorigins.bj, en ligne uniquement' },
        { libelle: 'Frais de la plateforme officielle', valeur: '100 $' },
        { libelle: 'Délai', valeur: '3 mois après le dossier complet' },
        { libelle: 'Accompagnement Retour Gagnant', valeur: 'gratuit' },
    ],
    sections: [
        {
            id: 'qui-peut-demander',
            titre: 'Qui peut demander la nationalité béninoise',
            texte: "La loi n° 2024-31, modifiée et complétée par la loi n° 2025-11 du 1er juillet 2025, ouvre la nationalité béninoise « par reconnaissance », que l'on appelle aussi citoyenneté béninoise, à deux profils. Son décret d'application a été adopté le 20 novembre 2024.",
            points: [
                "Toute personne de 18 ans ou plus ayant un ascendant d'Afrique subsaharienne déporté pendant la traite transatlantique, lien établi par des preuves généalogiques.",
                'Toute personne en filiation directe avec une personne reconnue afro-descendante.',
            ],
        },
        {
            id: 'qui-est-exclu',
            titre: 'Qui est exclu',
            texte: 'Deux cas sont écartés par la loi, même avec une ascendance africaine :',
            points: [
                "les ressortissants d'un État d'Afrique subsaharienne ;",
                'les personnes dont les ascendants ont migré vers les territoires de la traite après 1944.',
            ],
        },
        {
            id: 'pieces',
            titre: 'Les pièces du dossier',
            texte: 'Le dossier déposé sur My Afro Origins réunit les pièces suivantes. Les certificats et attestations doivent dater de moins de 3 mois.',
            points: [
                "Pièce d'identité valide ou acte de naissance",
                'Justificatif de domicile',
                'Justificatif de profession',
                "Preuve d'afro-descendance (détail ci-dessous)",
                'Casier judiciaire de moins de 3 mois',
                'Traduction en français de tout document rédigé dans une autre langue',
            ],
        },
        {
            id: 'preuve',
            titre: "Ce qui prouve l'afro-descendance",
            texte: "La preuve d'afrodescendance relie votre lignée à un ascendant déporté. Elle repose sur des documents :",
            points: [
                "actes d'état civil ;",
                'actes de naissance de vos ascendants ;',
                "archives ou registres d'esclaves ;",
                'arbre généalogique notarié ;',
                'tests génétiques, en appui seulement : un test ne suffit jamais seul.',
            ],
        },
        {
            id: 'etapes',
            titre: 'Les étapes sur myafroorigins.bj',
            texte: 'Lancée le 4 juillet 2025, My Afro Origins est le portail unique de la demande. Le parcours officiel compte trois étapes :',
            points: [
                'Inscription et dépôt : vous vous inscrivez sur la plateforme et y déposez le dossier complet.',
                'Traitement : le dossier est examiné.',
                'Décision : la réponse est rendue sur votre demande.',
            ],
            numerote: true,
        },
        {
            id: 'frais-delais',
            titre: 'Frais et délais',
            texte: "La plateforme officielle affiche des frais de 100 $, payés en ligne. Le délai annoncé est de 3 mois à compter de la notification de réception du dossier complet : il vaut mieux tout réunir avant le dépôt. L'accompagnement de Retour Gagnant Bénin est gratuit.",
            points: [],
        },
        {
            id: 'apres-certificat',
            titre: 'Après le certificat : les 3 ans',
            texte: "Depuis l'étranger, le demandeur retenu reçoit un certificat d'éligibilité valable 3 ans. Le certificat devient caduc si, pendant ces 3 ans, ces trois démarches ne sont pas faites :",
            points: [
                'séjourner au Bénin ;',
                'se présenter au service de la nationalité du ministère de la Justice ;',
                "s'inscrire au Registre national des personnes physiques (RNPP).",
            ],
            numerote: true,
        },
        {
            id: 'reperes',
            titre: 'Repères',
            texte: "Une Agence pour l'assistance au retour des Afro-descendants a été créée en Conseil des ministres le 28 janvier 2026 : elle oriente et accompagne, elle ne décide pas des demandes. Le 21 mars 2026, au complexe judiciaire de Cotonou, neuf Afro-descendants ont reçu leur attestation de nationalité ; le 22 mai 2026, vingt-deux autres l'ont reçue (sources : gouv.bj).",
            points: [],
        },
    ],
    rgb_titre: 'Ce que Retour Gagnant Bénin fait pour vous',
    rgb_texte: "Nous accompagnons la diaspora afro-descendante dans cette demande ; la décision revient à l'État béninois.",
    rgb_points: [
        'Nous vérifions avec vous que votre profil entre dans la loi 2024-31.',
        "Nous vous aidons à réunir les pièces, preuves d'afro-descendance comprises.",
        "Un conseiller suit votre dossier jusqu'à la décision.",
    ],
    cta_formulaire: 'Commencer ma demande',
    cta_rdv: 'Réserver l’appel gratuit de 15 min',
    lien_passeport: 'Et le passeport béninois ?',
    faq_titre: 'Questions fréquentes',
    faq: [
        { q: "Qu'est-ce que la loi 2024-31 ?", r: "La loi n° 2024-31 du 2 septembre 2024 reconnaît la nationalité béninoise aux Afro-descendants. Elle a été modifiée et complétée par la loi n° 2025-11 du 1er juillet 2025 ; son décret d'application a été adopté le 20 novembre 2024." },
        { q: 'Faut-il vivre au Bénin pour faire la demande ?', r: "Non. La demande se fait en ligne sur myafroorigins.bj, depuis l'étranger. Après le certificat d'éligibilité, il faut en revanche séjourner au Bénin dans les 3 ans." },
        { q: 'Combien coûte la demande ?', r: "La plateforme officielle affiche des frais de 100 $. L'accompagnement de Retour Gagnant Bénin est gratuit." },
        { q: 'Quel est le délai ?', r: '3 mois à compter de la notification de réception du dossier complet.' },
        { q: "Un test ADN suffit-il à prouver l'afro-descendance ?", r: "Non. Un test génétique peut appuyer le dossier, jamais le remplacer : il faut des documents (actes d'état civil, actes de naissance des ascendants, archives, arbre généalogique notarié)." },
        { q: 'Qui ne peut pas demander ?', r: "Les ressortissants d'un État d'Afrique subsaharienne, et les personnes dont les ascendants ont migré vers les territoires de la traite après 1944." },
        { q: "Que se passe-t-il après le certificat d'éligibilité ?", r: "Il est valable 3 ans. Pendant ce délai, il faut séjourner au Bénin, se présenter au service de la nationalité du ministère de la Justice et s'inscrire au RNPP ; sinon il devient caduc." },
        { q: 'Retour Gagnant Bénin décide-t-il de ma demande ?', r: "Non. Nous préparons et suivons le dossier avec vous ; la décision revient à l'État béninois. L'Agence pour l'assistance au retour des Afro-descendants oriente et accompagne, sans décider non plus." },
    ],
    sources_titre: 'Sources officielles',
    sources: [
        { libelle: 'My Afro Origins, plateforme officielle de la demande', url: SOURCES_GUIDE.plateforme },
        { libelle: 'Loi n° 2024-31 du 2 septembre 2024 (texte)', url: SOURCES_GUIDE.loi },
        { libelle: 'gouv.bj : cérémonie du 21 mars 2026', url: SOURCES_GUIDE.ceremonieMars },
        { libelle: 'gouv.bj : cérémonie du 22 mai 2026', url: SOURCES_GUIDE.ceremonieMai },
    ],
}

export const DEFAULT_GUIDE_AFRO_EN: GuideAfroContent = {
    titre: 'Benin citizenship for Afro-descendants: the complete guide',
    chapo: 'Since Law 2024-31 of 2 September 2024, Benin recognises Beninese nationality for Afro-descendants aged 18 or over who have an ancestor from sub-Saharan Africa deported during the transatlantic slave trade. You apply online only, on the official My Afro Origins platform (myafroorigins.bj). This guide covers who qualifies, the documents, the steps, the fee, the timeline and what follows the eligibility certificate.',
    publie: '2026-12-03',
    maj: '2026-12-03',
    libelle_maj: 'Updated',
    photo_alt: 'Page of a civil register in which formerly enslaved people, listed in the slave register, receive their names',
    sommaire: 'In this guide',
    faits: [
        { libelle: 'Legal basis', valeur: 'Law 2024-31, amended by Law 2025-11' },
        { libelle: 'Where to apply', valeur: 'myafroorigins.bj, online only' },
        { libelle: 'Official platform fee', valeur: '$100' },
        { libelle: 'Timeline', valeur: '3 months after a complete file' },
        { libelle: 'Retour Gagnant support', valeur: 'free' },
    ],
    sections: [
        {
            id: 'who-can-apply',
            titre: 'Who can apply for Benin citizenship',
            texte: 'Law 2024-31, amended and supplemented by Law 2025-11 of 1 July 2025, opens Beninese nationality "by recognition", a form of citizenship by descent, to two profiles. Its implementing decree was adopted on 20 November 2024.',
            points: [
                'Anyone aged 18 or over with an ancestor from sub-Saharan Africa deported during the transatlantic slave trade, shown by genealogical evidence.',
                'Anyone in direct descent from a person recognised as an Afro-descendant.',
            ],
        },
        {
            id: 'who-is-excluded',
            titre: 'Who is excluded',
            texte: 'The law rules out two cases, even with African ancestry:',
            points: [
                'nationals of a sub-Saharan African state;',
                'people whose ancestors migrated to the slave-trade territories after 1944.',
            ],
        },
        {
            id: 'documents',
            titre: 'The documents',
            texte: 'The file you submit on My Afro Origins includes the following. Certificates and attestations must be less than 3 months old.',
            points: [
                'Valid ID or birth certificate',
                'Proof of address',
                'Proof of occupation',
                'Proof of Afro-descent (details below)',
                'Criminal record certificate less than 3 months old',
                'French translation of any document written in another language',
            ],
        },
        {
            id: 'proof',
            titre: 'What proves Afro-descent',
            texte: 'Proof of Afro-descent links your family line to a deported ancestor. It rests on documents:',
            points: [
                'civil status records;',
                "your ancestors' birth certificates;",
                'archives or slave registers;',
                'a family tree certified by a notary;',
                'DNA tests, as support only: a test is never enough on its own.',
            ],
        },
        {
            id: 'steps',
            titre: 'The steps on myafroorigins.bj',
            texte: 'Launched on 4 July 2025, My Afro Origins is the single portal for the application. The official process has three steps:',
            points: [
                'Registration and submission: you register on the platform and upload your complete file.',
                'Processing: the file is reviewed.',
                'Decision: your application is decided.',
            ],
            numerote: true,
        },
        {
            id: 'fee-timeline',
            titre: 'Fee and timeline',
            texte: 'The official platform shows a fee of $100, paid online. The stated timeline is 3 months from the notice that your complete file has been received, so gather everything before you submit. Retour Gagnant Bénin support is free.',
            points: [],
        },
        {
            id: 'after-certificate',
            titre: 'After the certificate: the 3 years',
            texte: 'From abroad, a successful applicant receives an eligibility certificate valid for 3 years. The certificate lapses unless, within those 3 years, you:',
            points: [
                'stay in Benin;',
                'report to the nationality department of the Ministry of Justice;',
                'register with the National Register of Natural Persons (RNPP).',
            ],
            numerote: true,
        },
        {
            id: 'milestones',
            titre: 'Milestones',
            texte: 'An Agency for Assistance with the Return of Afro-descendants was created by the Council of Ministers on 28 January 2026: it guides and supports applicants, it does not decide applications. On 21 March 2026, at the Cotonou judicial complex, nine Afro-descendants received their nationality certificate; on 22 May 2026, twenty-two more received theirs (sources: gouv.bj).',
            points: [],
        },
    ],
    rgb_titre: 'What Retour Gagnant Bénin does for you',
    rgb_texte: 'We support the African diaspora through this application; the decision belongs to the State of Benin.',
    rgb_points: [
        'We check with you that your profile fits Law 2024-31.',
        'We help you gather the documents, including proof of Afro-descent.',
        'An adviser follows your file until the decision.',
    ],
    cta_formulaire: 'Start my application',
    cta_rdv: 'Book the free 15-minute call',
    lien_passeport: 'What about the Beninese passport?',
    faq_titre: 'Frequently asked questions',
    faq: [
        { q: 'What is Law 2024-31?', r: 'Law 2024-31 of 2 September 2024 recognises Beninese nationality for Afro-descendants. It was amended and supplemented by Law 2025-11 of 1 July 2025; its implementing decree was adopted on 20 November 2024.' },
        { q: 'Do I need to live in Benin to apply?', r: 'No. You apply online on myafroorigins.bj, from abroad. After the eligibility certificate, however, you must stay in Benin within 3 years.' },
        { q: 'How much does it cost?', r: 'The official platform shows a fee of $100. Retour Gagnant Bénin support is free.' },
        { q: 'How long does it take?', r: '3 months from the notice that your complete file has been received.' },
        { q: 'Is a DNA test enough to prove Afro-descent?', r: "No. A DNA test can support the file but never replace documents (civil status records, ancestors' birth certificates, archives, a notarised family tree)." },
        { q: 'Who cannot apply?', r: 'Nationals of a sub-Saharan African state, and people whose ancestors migrated to the slave-trade territories after 1944.' },
        { q: 'What happens after the eligibility certificate?', r: 'It is valid for 3 years. Within that time you must stay in Benin, report to the nationality department of the Ministry of Justice and register with the RNPP; otherwise it lapses.' },
        { q: 'Does Retour Gagnant Bénin decide my application?', r: 'No. We prepare and follow the file with you; the decision belongs to the State of Benin. The Agency for Assistance with the Return of Afro-descendants guides and supports, and does not decide either.' },
    ],
    sources_titre: 'Official sources',
    sources: [
        { libelle: 'My Afro Origins, the official application platform', url: SOURCES_GUIDE.plateforme },
        { libelle: 'Law 2024-31 of 2 September 2024 (text, in French)', url: SOURCES_GUIDE.loi },
        { libelle: 'gouv.bj: ceremony of 21 March 2026 (in French)', url: SOURCES_GUIDE.ceremonieMars },
        { libelle: 'gouv.bj: ceremony of 22 May 2026 (in French)', url: SOURCES_GUIDE.ceremonieMai },
    ],
}

/** Texte par défaut complété par celui de la base ; un tableau vide en base garde le défaut. */
export function fusionGuide(defaut: GuideAfroContent, base: Partial<GuideAfroContent> | null): GuideAfroContent {
    if (!base) return defaut
    const c = { ...defaut, ...base } as GuideAfroContent
    for (const k of ['faits', 'sections', 'rgb_points', 'faq', 'sources'] as const) {
        if (!Array.isArray(c[k]) || c[k].length === 0) (c as unknown as Record<string, unknown>)[k] = defaut[k]
    }
    return c
}
