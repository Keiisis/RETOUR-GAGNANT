/* Aperçu web de développement : /apercu ouvre l'app réelle avec une session et des
   réponses API FACTICES (données de scenario-claire.md : Claire Eyo, nationalité,
   devis DEV-2026-0012). Sert uniquement aux captures de contrôle.
   Garde-fous : __DEV__ + web seulement (index.ts n'importe ce fichier que dans ce
   cas), aucun appel réseau ne part (fetch remplacé), aucun compte réel, aucune
   base réelle. Les montants ne servent qu'à l'aperçu : l'app lit toujours l'API. */

import { ecrire } from '../../lib/stockage'
import { garderPreuve2FA } from '../../lib/preuve-2fa'
import { leverPaiementSuivi, noterPaiementSuivi } from '../../lib/paiement-suivi'

const ID = '00000000-0000-4000-8000-00000000c1a1'
const jour = (j: string) => `${j}T09:00:00.000Z`

/* Session factice : lue par supabase-js depuis le stockage web (clé « sb-<hôte>-auth-token »). */
const SESSION = {
    access_token: 'apercu', refresh_token: 'apercu', token_type: 'bearer', expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    user: {
        id: ID, aud: 'authenticated', role: 'authenticated', email: 'claire.eyo@icloud.com',
        user_metadata: { prenom: 'Claire', nom: 'Eyo', phone: '+33 6 39 98 12 34' },
        app_metadata: {}, created_at: jour('2026-11-01'),
    },
}

const etat = { signe: false, paye: false, propositionPayee: false }
const SIGNATURE = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><path d="M10 70 C40 10 60 90 90 40 S140 20 170 60 220 80 290 30" fill="none" stroke="#0d1a12" stroke-width="3"/></svg>')}`

/* Pièces de nationalité : clés et libellés de la liste du site (frontend/lib/nationality-docs.ts, DOC_SLOTS_DEFAUT),
   sans `livret_mineur` (Claire n'a pas d'enfant mineur déclaré). [clé, libellé, obligatoire]. */
const SLOTS: [string, string, boolean][] = [
    ['identite', 'Pièce d’identité en cours de validité', true],
    ['naissance_demandeur', 'Votre extrait de naissance', true],
    ['afro_descendance', 'Preuve d’afro-descendance', true],
    ['profession', 'Preuve de profession', true],
    ['domicile', 'Justificatif de domicile', true],
    ['casier', 'Casier judiciaire (extrait récent)', true],
    ['naissance_pere', 'Extrait de naissance du père', true],
    ['naissance_mere', 'Extrait de naissance de la mère', true],
    ['livret_parents', 'Copie du livret de famille de vos parents', true],
    ['agp_paternel', 'Extrait de naissance : arrière-grand-père (côté paternel)', false],
    ['agm_paternelle', 'Extrait de naissance : arrière-grand-mère (côté paternel)', false],
    ['agp_maternel', 'Extrait de naissance : arrière-grand-père (côté maternel)', false],
    ['agm_maternelle', 'Extrait de naissance : arrière-grand-mère (côté maternel)', false],
    ['actes_ascendants', 'Autres actes des grands-parents et arrière-grands-parents', false],
    ['photo', 'Photo d’identité récente (moins de 6 mois)', false],
]
/* 9 pièces obligatoires, 8 déposées : l'extrait de naissance manque (scenario-claire.md). Fichiers nommés
   `<clé>_…` (comme les dépôts de l'app) ; `doc_key` + `libelle` comme la route.
   ?ancien=1 : serveur d'avant le 21/12 (ni `pieces_attendues` ni `doc_key`/`libelle`). */
const DEPOTS: [string, string, string, string, string][] = [
    ['identite', 'piece-identite.pdf', 'approved', '2026-12-02', 'application/pdf'],
    ['afro_descendance', 'arbre-genealogique.pdf', 'approved', '2026-12-02', 'application/pdf'],
    ['photo', 'photo.jpg', 'approved', '2026-12-02', 'image/jpeg'],
    ['domicile', 'justificatif.jpg', 'approved', '2026-12-03', 'image/jpeg'],
    ['profession', 'attestation.pdf', 'approved', '2026-12-03', 'application/pdf'],
    ['casier', 'extrait.pdf', 'pending', '2026-12-04', 'application/pdf'],
    ['naissance_pere', 'extrait.pdf', 'pending', '2026-12-04', 'application/pdf'],
    ['naissance_mere', 'extrait.pdf', 'pending', '2026-12-05', 'application/pdf'],
    ['livret_parents', 'livret.pdf', 'pending', '2026-12-05', 'application/pdf'],
]
const dossier = () => {
    const ancien = VARIANTE.has('ancien')
    const documents = DEPOTS.map(([cle, fichier, status, date, type], i) => ({
        id: `p${i + 1}`, file_name: `${cle}_${fichier}`, status, created_at: jour(date), file_type: type,
        ...(ancien ? {} : { doc_key: cle, libelle: SLOTS.find(s => s[0] === cle)?.[1] ?? fichier }),
    }))
    const fournies = new Set(DEPOTS.map(d => d[0]))
    return {
        id: 'dossier-1', status: 'traitement', progress: 60, service_type: 'Nationalité béninoise', created_at: jour('2026-12-01'),
        documents,
        ...(ancien ? {} : {
            pieces_attendues: SLOTS.map(([doc_key, libelle, obligatoire]) => ({ doc_key, libelle, obligatoire, fournie: fournies.has(doc_key) })),
        }),
    }
}

const devis = () => ({
    id: 'devis-1', type: 'devis', invoice_ref: 'DEV-2026-0012', customer_name: 'Claire Eyo', amount: 163989, currency: 'XOF',
    description: 'Recherche ancestrale', status: etat.paye ? 'paid' : 'pending',
    raw_status: etat.signe ? 'signe' : 'envoye', issued_at: jour('2026-12-14'), paid_at: null,
    signed_at: etat.signe ? jour('2026-12-18') : null, validite: '30 jours', sent_to_email: true, pdf_url: null, items: [],
})
/* Reçus : le scénario ne donne aucun montant, l'aperçu n'en invente pas (null = « Prix indisponible »). */
const recus = () => [
    { id: 'fac-28', type: 'facture', invoice_ref: 'FAC-2026-0028', customer_name: 'Claire Eyo', amount: null, currency: 'XOF', description: 'Commande Amazone', status: 'paid', raw_status: 'payee', issued_at: jour('2026-11-12'), paid_at: jour('2026-11-12'), sent_to_email: true, pdf_url: null, items: [] },
    { id: 'fac-19', type: 'facture', invoice_ref: 'FAC-2026-0019', customer_name: 'Claire Eyo', amount: null, currency: 'XOF', description: 'Billet Privilège, Gala de la Diaspora 2026', status: 'paid', raw_status: 'payee', issued_at: jour('2026-06-01'), paid_at: jour('2026-06-01'), sent_to_email: true, pdf_url: null, items: [] },
]

/* Catalogue de l'aperçu : titres et sous-titres des maquettes ; prix seulement là où le scénario
   en donne un (Fa : formules de gs-fa.html). Variante ?prix=0 : l'API des prix est en panne. */
const FA_FORMULES = [
    { label: 'Présentiel : accueil, rendez-vous avec le prêtre, hôtel, change', price: '360 776 FCFA' },
    { label: 'Visio : assistance et veille à distance de bout en bout', price: '511 646 FCFA' },
]
const SERVICES = [
    ['nationalite-vip', 'Nationalité béninoise', 'Gratuit, agence agréée'],
    ['logement', 'Acheter ou louer', 'Programme national de logements'],
    ['business', 'Création d’entreprise', 'Créez votre entreprise au Bénin, depuis la diaspora'],
    ['investissement', 'Investissement', 'Faites fructifier votre héritage'],
    ['construction', 'Suivi de chantier', 'Votre chantier, géré avec rigueur'],
    ['culture', 'Tourisme et culture', 'Reconnectez-vous avec vos racines'],
    ['recherche-ancestrale', 'Recherche ancestrale', 'Retrouvez la trace de ceux que l’histoire a effacés'],
    ['consultation-fa-racines', 'Consultation Fa et racines', 'La sagesse du Fa avec un Bokonon'],
    ['langues-racines', 'Langues et racines', 'Fon, yoruba, goun ou mina avec des locuteurs natifs'],
    ['permis-conduire', 'Permis de conduire', 'Conduisez au Bénin en toute légalité'],
    ['passeport', 'Passeport béninois', 'Inclus dans la demande de nationalité'],
    ['autres', 'Autres services', 'Transport, santé, scolarité et démarches du quotidien'],
].map(([slug, title, subtitle], i) => ({
    slug, title, subtitle, is_active: true, order_index: i,
    price_display: slug === 'consultation-fa-racines' ? 'À partir de 360 776 FCFA' : null,
    pricing_options: slug === 'consultation-fa-racines' ? FA_FORMULES : [],
    features: [], documents: [], description: null,
}))
const CATEGORIES_PERMIS: [string, number][] = [
    ['Cyclomoteur (A1)', 16], ['Moto (A2)', 18], ['Moto lourde / tricycle (A3)', 21], ['Voiture (B)', 18], ['Véhicule aménagé (F)', 18],
    ['Camion moyen (C1)', 21], ['Poids lourd (C)', 21], ['Transport en commun (D)', 21], ['Transport de personnes (Dr)', 21], ['Remorque / articulé (E)', 21],
]
const JOURS_RDV = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map(date => ({
    date, ferme: false,
    slots: ['09:00', '09:30', '10:00', '11:00', '14:00', '15:30'].map(heure => ({ heure, restant: 1 })),
}))

/* Boutique : 4 pièces de l'export réel de la table products du 01/12 (g-ecrans/donnees/produits-boutique-2026-12-01.json),
   titres tels que saisis en base (capitales comprises). Panier de Claire : Akuete + Bébé à 4 pattes. */
const IMG = 'https://ywvsfhqdtkgzavxsumnk.supabase.co/storage/v1/object/public/products/images/'
const piece = (id: string, title: string, description: string, price: number, images: string[], long_description: string) =>
    ({ id, title, description, long_description, price, sale_price: null, currency: 'XOF', images: images.map(i => IMG + i), category: 'Artisanat', stock: 1, is_active: true, is_featured: false })
const PRODUITS = [
    piece('a0ec7398', 'MASQUE COIFFURE AKUETE', 'Sculpture sur Bois de MELINA', 180000, ['1776867224419-abyj40-opt.webp', '1776867255582-z03zeo-opt.webp'],
        'Le masque coiffure Akuete, sur bois de Melina, représente la diversité des coiffures africaines et béninoises. Il renvoie à l’idée qu’une femme peut être belle avec une coupe de cheveux atypique et soignée.'),
    piece('8b91c774', 'Bébé à 4 pattes  Sculpture artisanale béninoise', 'Sculpture en bois peint, aux couleurs vives et motifs géométriques, représentant un enfant en posture symbolique.', 80000, ['1776872024594-6vbwgj-opt.webp'], ''),
    piece('f6203b0e', 'LE PNEU SACRÉ  Sculpture artisanale béninoise', 'Sculpture en bois peint, visage stylisé surmonté d’un cercle noir symbolique.', 80000, ['1776958326482-76hetd-opt.webp'], ''),
    piece('694ca204', 'GUELEDE TCHOUMEKA', 'Sculpture sur BOIS DE MELINA', 250000, ['1776865397452-zigzfi-opt.webp'],
        'L’Œuvre TCHOUMEKA est une sculpture sur bois de MELINA, symbolisant un cordonnier à l’œuvre et commémorant l’artiste dans ce qui le caractérise le plus : l’or qui sort de ses mains.'),
]
/* Commande Amazone (scenario-claire.md) : passée le 3 novembre, livrée le 12. Montant ILLUSTRATIF de l'aperçu
   (prix de la base 100 000 + livraison Europe 15 000 du barème du site) ; aucun code de suivi. */
const COMMANDE = {
    id: 'cmd-amazone', product_title: 'AMAZONE  Sculpture artisanale béninoise', cart_items: [{ title: 'AMAZONE  Sculpture artisanale béninoise', quantity: 1, unit_price: 100000 }],
    amount: 115000, currency: 'XOF', payment_status: 'completed', payment_method: 'kkiapay', transaction_id: 'apercu-tx', source: 'mobile',
    customer_name: 'Claire Eyo', customer_email: 'claire.eyo@icloud.com', customer_phone: '+33 6 39 98 12 34',
    shipping_address: null, shipping_city: 'Paris', shipping_postal: null, shipping_country: 'France', shipping_notes: null,
    tracking_code: null, tracking_carrier: null, tracking_url: null,
    shipping_status: 'delivered', shipped_at: jour('2026-11-06'), delivered_at: jour('2026-11-12'), created_at: jour('2026-11-03'),
}

/* Arbre affecté par l'équipe : personnes ILLUSTRATIVES de l'aperçu. ?arbre=grand (4 générations, fratrie), ?arbre=non (aucun). */
const pers = (id: string, relation_role: string, first_name: string, last_name: string, plus: object = {}) => ({ id, tree_id: 'arb', relation_role, first_name, last_name, is_self: relation_role === 'self', father_id: null, mother_id: null, birth_date: null, avatar_url: null, notes: null, ...plus })
const LIGNEE = [
    pers('p0', 'self', 'Claire', 'Eyo', { birth_date: '1988-04-12', birth_place: 'Paris' }),
    pers('p1', 'father', 'Martin', 'Eyo', { birth_date: '1958-09-03', birth_place: 'Fort-de-France' }),
    pers('p2', 'mother', 'Solange', 'Rosier', { birth_date: '1961-01-21' }),
    pers('p3', 'paternal_grandfather', 'Anselme', 'Eyo', { birth_date: '1931-06-01', death_date: '2004-11-18', notes: 'Acte de naissance retrouvé aux archives.' }),
    pers('p5', 'maternal_grandmother', 'Hortense', 'Bélizaire'),
]
const LIGNEE_GRANDE = [...LIGNEE,
    pers('p6', 'paternal_grandmother', 'Eulalie', 'Dossou'), pers('p7', 'paternal_ggf_1', 'Joseph', 'Eyo'), pers('p8', 'paternal_ggm_1', 'Marie-Noëlle', 'Saint-Prix'),
    pers('p9', 'trisaieul_paternal_ggf1_f', 'Kossi', 'Eyo'), pers('p10', 'brother', 'Thomas', 'Eyo'), pers('p11', 'child', 'Inès', 'Eyo'), pers('p12', 'child', 'Noé', 'Eyo'),
    pers('p13', 'husband', 'Paul', 'Martin'), pers('p14', 'paternal_uncle', 'Gérard', 'Eyo'), pers('p15', 'maternal_aunt', 'Lucette', 'Rosier'),
]

const TABLES: Record<string, unknown[]> = {
    trees: new URLSearchParams(window.location.search).get('arbre') === 'non' ? [] : [{ id: 'arb', name: 'Famille Eyo' }],
    persons: new URLSearchParams(window.location.search).get('arbre') === 'grand' ? LIGNEE_GRANDE : LIGNEE,
    services: SERVICES,
    client_profiles: [{ id: ID, prenom: 'Claire', nom: 'Eyo', email: 'claire.eyo@icloud.com', phone: '+33 6 39 98 12 34', ville: null, pays: 'France', avatar_url: null, avatar_type: null, avatar_preset: null, push_token: null }],
    dossier_tracking: [{ statut: 'traitement', progression: 60, service_type: 'Nationalité béninoise' }],
    messages: [{ id: 'fil-1', type: 'chat', created_at: jour('2026-12-10') }],
    chat_messages: [
        { id: 'c1', conversation_id: 'fil-1', role: 'agent', content: 'Votre dossier passe à l’étape Traitement.', created_at: jour('2026-12-10') },
        { id: 'c2', conversation_id: 'fil-1', role: 'agent', content: 'Pièce manquante : votre extrait de naissance.', created_at: jour('2026-12-13') },
        { id: 'c3', conversation_id: 'fil-1', role: 'agent', content: 'Nouveau devis à signer : DEV-2026-0012.', created_at: jour('2026-12-14') },
    ],
    notifications: [
        { id: 'n1', title: 'Nouveau devis à signer', body: 'DEV-2026-0012', message: null, type: 'devis', is_read: false, created_at: jour('2026-12-14') },
        { id: 'n2', title: 'Pièce manquante', body: 'Extrait de naissance', message: null, type: 'dossier', is_read: false, created_at: jour('2026-12-13') },
        { id: 'n3', title: 'Votre dossier passe à l’étape Traitement', body: '', message: null, type: 'dossier', is_read: true, created_at: jour('2026-12-10') },
        { id: 'n4', title: 'Demande de rendez-vous reçue', body: 'Visio, lundi 21 décembre à 10:00', message: null, type: 'rendez-vous', is_read: true, created_at: jour('2026-12-16') },
    ],
    rdv_requests: [{ id: 'rdv-1', date: '2026-12-21', heure: '10:00:00', type: 'visio', statut: 'en_attente' }],
}
/* Compteurs lus en HEAD (count=exact). */
const COMPTES: Record<string, number> = { notifications: 2, chat_messages: 1 }

const json = (corps: unknown, statut = 200, entetes: Record<string, string> = {}) =>
    new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json', ...entetes } })

/* Variantes d'état : ?vide=1 (aucune donnée), ?erreur=1 (serveur en panne), ?lent=1 (réponses retardées). */
const VARIANTE = new URLSearchParams(window.location.search)

async function repondre(url: URL, methode: string, entetes: Headers, corps: string): Promise<Response> {
    const chemin = url.pathname
    if (VARIANTE.has('lent')) await new Promise(r => setTimeout(r, 60000))
    const erreurServeur = VARIANTE.has('erreur') && (chemin.startsWith('/api/mobile/') || chemin.startsWith('/rest/v1/'))
    if (erreurServeur) return json({ error: 'panne simulée' }, 500)
    const vide = VARIANTE.has('vide')
    if (chemin.startsWith('/rest/v1/')) {
        const table = chemin.slice('/rest/v1/'.length)
        let lignes = vide && table !== 'client_profiles' ? [] : (TABLES[table] ?? [])
        /* ?rdvfutur=1 : le rendez-vous en attente est plus loin dans le temps (l'horloge réelle a pu dépasser 10:00). */
        if (table === 'rdv_requests' && VARIANTE.has('rdvfutur')) lignes = lignes.map(l => ({ ...(l as object), date: '2026-12-28' }))
        const n = methode === 'HEAD' ? (vide ? 0 : (COMPTES[table] ?? lignes.length)) : lignes.length
        const range = { 'content-range': n ? `0-${n - 1}/${n}` : '*/0' }
        if (methode === 'HEAD') return new Response(null, { status: 200, headers: range })
        if ((entetes.get('accept') || '').includes('vnd.pgrst.object')) return lignes[0] ? json(lignes[0], 200, range) : json({}, 406)
        return json(lignes, 200, range)
    }
    /* ?horsligne=1 : la connexion échoue comme sans réseau (fetch rejeté). */
    if (chemin.startsWith('/auth/v1/token') && VARIANTE.has('horsligne')) throw new TypeError('Failed to fetch')
    if (chemin.startsWith('/auth/v1/')) return json({}, 200)
    if (chemin === '/api/client/2fa/status') return json({ enabled: true })
    if (chemin === '/api/settings/payment') return json({ kkiapay_public_key: 'apercu', kkiapay_enabled: 'true', kkiapay_sandbox: 'true' })
    /* Services : prix lus à l'API ; ?prix=0 la met en panne (état « Prix indisponible »). */
    if (chemin.startsWith('/api/services/') && methode === 'GET') {
        if (VARIANTE.get('prix') === '0') return json({ error: 'panne simulée' }, 500)
        const s = SERVICES.find(x => x.slug === chemin.slice('/api/services/'.length))
        return s ? json({ service: s }) : json({ service: null }, 404)
    }
    /* ?gabarit=1 : contenu d'ILLUSTRATION des écrans rétablis (conseiller, prêtres, historique du colis, pièce envoyée). */
    if (chemin === '/api/fa-priests') return json({ priests: !VARIANTE.has('gabarit') ? [] : [
        { id: 'pf-1', nom: 'Exemple', prenom: 'Prêtre', titre: 'Bokonon', localisation: 'Ouidah', bio: 'Texte d’illustration : la présentation saisie par l’équipe dans l’espace Admin.', photo_url: null,
            prestations: [{ label: 'Consultation', description: 'Description saisie dans l’espace Admin' }], certifications: [{ label: 'Reconnaissance', issuer: 'Organisme', year: '2020' }], langues: ['Français', 'Fon'], experience_ans: 20, rating_avg: 0, rating_count: 0, reviews: [] },
        { id: 'pf-2', nom: 'Second', prenom: 'Prêtre', titre: 'Bokonon', localisation: 'Abomey', bio: null, photo_url: null, prestations: [], certifications: [], langues: [], experience_ans: null, rating_avg: 0, rating_count: 0, reviews: [] },
    ] })
    if (chemin === '/api/permis-types') return json({ types: CATEGORIES_PERMIS.map(([label, age], i) => ({ id: `pt-${i}`, category: label.slice(-3, -1), label, description: null, age_min: age, price_eur: null, duration: null })) })
    if (chemin === '/api/driving-schools') return json({ schools: [] })
    if (chemin === '/api/logements/dossier-fee' && VARIANTE.get('logement') === 'panne') return json({ error: 'panne simulée' }, 500)
    if (chemin === '/api/logements/dossier-fee') return json(VARIANTE.get('logement') === 'nonfixe' ? { amount: null, currency: 'EUR', defini: false } : { amount: 163989, currency: 'XOF', defini: true })
    if (chemin === '/api/logements') {
        return json({ logements: [
            { id: 'lg-f4', nom: 'F4', type: 'F4', ville: null, surface_m2: null, chambres: null, prix_comptant: null, devise: 'XOF', mensualite: null, duree_annees: null, programme: 'Programme 20 000 logements', description: null, atouts: null, images: null, plan_url: null, visite_url: null },
            { id: 'lg-villa', nom: 'Villa', type: 'Villa', ville: null, surface_m2: null, chambres: null, prix_comptant: null, devise: 'XOF', mensualite: null, duree_annees: null, programme: 'Résidences', description: null, atouts: null, images: null, plan_url: null, visite_url: null },
        ] })
    }
    if (chemin === '/api/availability') return json({ jours: JOURS_RDV })
    if (chemin === '/api/rendez-vous' && methode === 'POST') return json({ id: 'rdv-2' })
    /* Billets : le Gala 2026 est passé et scanné (scenario-claire.md) ; aucune réservation de séjour. */
    if (chemin === '/api/mobile/events/tickets') {
        return json({ tickets: vide ? [] : [{
            registration_id: 'reg-1', event_id: 'ev-gala', event_title: 'Gala de la Diaspora 2026', event_date: '2026-06-15T19:00:00.000Z',
            event_location: 'Cotonou', ticket_type: 'vip', payment_status: 'completed', ticket_code: 'RGB-GALA-1A2B3C4D', is_used: true, used_at: '2026-06-15T19:40:00.000Z',
        }, ...(VARIANTE.has('billet') ? [{
            /* ?billet=1 : billet à venir, QR signé FACTICE au format réel. */
            registration_id: 'reg-2', event_id: 'ev-concert', event_title: 'Concert (GABARIT)', event_date: '2027-06-15T19:00:00.000Z',
            event_location: 'Cotonou', ticket_type: 'standard', payment_status: 'completed', ticket_code: 'RGB-CONC-5E6F7A8B', is_used: false, used_at: null,
            qr_data: JSON.stringify({ ticket_code: 'RGB-CONC-5E6F7A8B', event_id: '0'.repeat(36), registration_id: '1'.repeat(36), hash: 'a'.repeat(64) }),
        }] : [])] })
    }
    /* Événements : le seul connu du scénario est le Gala 2026, passé ; rien à venir. */
    if (chemin === '/api/mobile/events' && methode === 'GET') {
        return json({ events: vide ? [] : [{
            id: 'ev-gala', title: 'Gala de la Diaspora 2026', start_date: '2026-06-15T19:00:00.000Z', location: 'Cotonou', price_standard: 0, price_vip: 0, currency: 'XOF',
            is_featured: false, status: 'published', category: 'Gala', my_registration: { id: 'reg-1', status: 'confirmed', ticket_type: 'vip' },
        }] })
    }
    /* ?sejour=1 : GABARIT d'un pass de séjour payé (le scénario de Claire n'en a aucun). Montant ILLUSTRATIF,
       code du QR factice ; seulement pour la capture du pass séjour. */
    /* ?sejourattente=1 : GABARIT d'une réservation de séjour à régler (montant ILLUSTRATIF, propre à l'aperçu). */
    if (chemin === '/api/mobile/sejours' && VARIANTE.has('sejourattente') && !url.searchParams.get('code')) {
        return json({ reservations: [{ code: 'SEJ-APERCU-0002', statut: 'en_attente_paiement', statut_libelle: 'En attente de paiement', expiree: false, paiement_possible: true,
            echeance: '2026-12-31T12:00:00.000Z', occasion: { slug: 'vodun-days-2027', titre: 'Vodun Days 2027', lieu: 'Ouidah' }, personnes: 2,
            logement: { type: 'Studio', site: 'Ouidah', unites: 1 }, date_arrivee: '2027-01-02', date_depart: '2027-01-09', nuits: 7, journees: [], options: [],
            montant_total: 175000, devise: 'XOF', cree_le: jour('2026-12-20') }] })
    }
    if (chemin === '/api/mobile/sejours' && VARIANTE.has('sejour')) {
        const resa = { code: 'SEJ-APERCU-0001', statut: 'payee', statut_libelle: 'Payée', expiree: false, paiement_possible: false, echeance: null,
            occasion: { slug: 'vodun-days-2027', titre: 'Vodun Days 2027', lieu: 'Ouidah' }, personnes: 1, logement: { type: 'Appartement T2', site: 'Ouidah', unites: 1 },
            date_arrivee: '2027-01-02', date_depart: '2027-01-09', nuits: 7, journees: [], options: [], montant_total: 100000, devise: 'XOF', cree_le: jour('2026-12-18') }
        if (url.searchParams.get('code')) {
            return json({ justificatif: { ...resa, nom: 'Eyo', prenom: 'Claire', unites: 1, unite_attribuee: 'T2-1',
                evenement: { titre: 'Vodun Days 2027', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09', telephone_permanence: '', conditions_annulation: '' },
                logement: { site: 'Ouidah', type: 'Appartement T2', temps_trajet: '' }, options: [], navettes: [],
                passes: [{ passager: 1, contenu: 'RGB-SEJOUR-APERCU-0001-P1', qr: '' }], lien: null } })
        }
        return json({ reservations: [resa] })
    }
    /* Réservation d'une occasion (g-sejour.html). Scénario de Claire au 16/12 : Vodun Days 2027 sans période ouverte.
       ?resa=1 : GABARIT après publication des périodes ; libellés génériques de la maquette, montants ILLUSTRATIFS de l'aperçu. */
    if (chemin === '/api/sejours') {
        return json({ occasions: [{ slug: 'vodun-days-2027', titre: 'Vodun Days 2027', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09', preresa_active: VARIANTE.has('resa'), paiement_actif: VARIANTE.has('resa') }] })
    }
    if (chemin === '/api/sejours/vodun-days-2027') {
        const nuits = ['2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']
        const places = (n: number) => Object.fromEntries(nuits.map(j => [j, n]))
        const ouvert = VARIANTE.has('resa')
        return json({
            evenement: { slug: 'vodun-days-2027', titre: 'Vodun Days 2027', lieu: 'Ouidah', date_debut: '2027-01-02', date_fin: '2027-01-09', preresa_active: ouvert, paiement_actif: ouvert,
                description: '', devise: 'XOF', nuits_a_la_carte: true, conditions_annulation: '', telephone_permanence: '' },
            logements: ouvert ? [
                { id: 'lg-2ch', site: 'Ouidah', type: 'Appartement 2 chambres', description: 'Meublé', capacite_personnes: 4, prix_nuit: 40000, equipements: [], photos: [], temps_trajet: '', chambres: 2, restant_par_nuit: places(2) },
                { id: 'lg-studio', site: 'Ouidah', type: 'Studio', description: 'Meublé', capacite_personnes: 2, prix_nuit: 25000, equipements: [], photos: [], temps_trajet: '', restant_par_nuit: places(3) },
            ] : [],
            forfaits: [],
            options: ouvert ? [{ id: 'opt-nav', type: 'navette_jour', libelle: 'Navette', description: '', prix: 5000, par_personne: true, inclut_navette: true, restant: null, tarif_navette: 'jour' }] : [],
            navettes: ouvert ? [{ id: 'nav-1', circuit: 'Cotonou, Ouidah', points_prise_en_charge: ['Cotonou'], horaires: ['08:00'], places_restantes_par_jour: places(20), capacite_par_jour: places(30) }] : [],
        })
    }
    if (chemin === '/api/mobile/sejours' && methode === 'POST') {
        const d = JSON.parse(corps || '{}') as { personnes?: number; logement_id?: string | null; date_arrivee?: string | null; date_depart?: string | null; options?: { jours?: string[] }[] }
        const prix = d.logement_id === 'lg-2ch' ? 40000 : d.logement_id === 'lg-studio' ? 25000 : 0
        const n = d.date_arrivee && d.date_depart ? Math.round((Date.parse(d.date_depart) - Date.parse(d.date_arrivee)) / 86400000) : 0
        if (d.logement_id && !n) return json({ error: 'Choisissez vos dates.' }, 400)
        const jours = d.options?.[0]?.jours?.length ?? 0
        if (!d.logement_id && !jours) return json({ error: 'Choisissez vos jours' }, 400)
        const montant = prix * n + (d.logement_id ? 0 : 5000 * jours * (d.personnes ?? 1))
        return json({ devis: { personnes: d.personnes ?? 1, logement_id: d.logement_id ?? null, unites: 1, forfait_id: null, date_arrivee: d.date_arrivee ?? null, date_depart: d.date_depart ?? null,
            nuits: n, prix_nuit: prix, montant_logement: prix * n, options: [], montant_total: montant, devise: 'XOF' } })
    }
    if (chemin === '/api/mobile/sejours') return json({ reservations: [] })
    if (chemin.startsWith('/api/tickets/')) return new Response(null, { status: 404 })
    /* Devis boutique : frais de livraison du barème du site (frontend/lib/boutique-tarifs.ts). */
    if (chemin === '/api/products') return json({ products: vide ? [] : VARIANTE.has('gabarit') ? PRODUITS.map(p => ({ ...p, stock: 3 })) : PRODUITS })
    if (chemin === '/api/mobile/orders' && methode === 'GET') {
        const oid = url.searchParams.get('order_id')
        const suivi = url.searchParams.get('tracking')
        const passages = VARIANTE.has('gabarit') ? [{ id: 2, status: 'in_transit', label: 'En transit', description: 'Remis au transporteur', location: 'Cotonou', created_at: jour('2026-12-16') }] : []
        if (suivi) return json(suivi === 'RGB123' ? { found: true, order: COMMANDE, events: passages } : { found: false })
        if (oid) return json({ order: VARIANTE.has('gabarit') ? { ...COMMANDE, customer_name: 'Claire Eyo', customer_phone: '+33 6 00 00 00 00', shipping_notes: 'Laisser à l’accueil.' } : COMMANDE, events: passages })
        /* Une commande antérieure livrée le 12 novembre 2026 ; code de suivi absent (scenario-claire.md). */
        return json({ orders: vide ? [] : [COMMANDE] })
    }
    /* ?docs=1 : GABARIT de Documents avec contenu (titres d'illustration, aucun fichier réel). */
    if (chemin === '/api/mobile/documents' && VARIANTE.has('docs')) {
        return json({ documents: [
            { id: 'doc-1', categorie: 'livrable', titre: 'Attestation de dépôt du dossier', detail: 'Nationalité béninoise', date: jour('2026-12-05'), lien: null, texte: 'Gabarit d’illustration : texte de l’attestation rédigée par l’agence.' },
            { id: 'doc-3', categorie: 'piece', titre: 'Acte de naissance', detail: 'Nationalité béninoise', date: jour('2026-12-03'), lien: 'about:blank', texte: null },
            { id: 'doc-2', categorie: 'recap', titre: 'Récapitulatif de la demande', detail: 'Nationalité béninoise', date: jour('2026-12-02'), lien: null, texte: 'Gabarit d’illustration : récapitulatif.' },
        ] })
    }
    if (chemin === '/api/mobile/documents') return json({ documents: [] })
    if (chemin === '/api/mobile/orders' && methode === 'POST') {
        const b = JSON.parse(corps || '{}') as { devis?: boolean; a_payer?: boolean; cart_items?: { unit_price: number; quantity: number }[]; shipping?: { zone?: string } }
        const FRAIS: Record<string, number> = { benin: 0, 'afrique-ouest': 5000, europe: 15000, international: 25000 }
        const sous = (b.cart_items ?? []).reduce((n, c) => n + c.unit_price * c.quantity, 0)
        const frais = FRAIS[b.shipping?.zone ?? ''] ?? 0
        if (b.devis) {
            return json({ sous_total_ht: sous, remise: 0, coupon_id: null, coupon_erreur: null, tva: 0, tva_label: '', zone: b.shipping?.zone, frais_livraison: frais, zones: FRAIS, total: sous + frais })
        }
        /* Commande à payer (21/12) : créée par le serveur avant le widget, montant serveur. */
        if (b.a_payer) return json({ order_id: 'cmd-boutique', amount_xof: sous + frais })
        return json({ ok: true, order_id: 'cmd-apercu' })
    }
    /* Paiement d'une proposition : POST /api/checkout rend `amount_xof` (montant serveur ; ici le TTC reçu, proposition en XOF).
       ?refus=401 | 403 | 503 | email : session refusée, proposition d'un autre compte, taux indisponible (commande supprimée),
       compte sans e-mail (COMPTE_SANS_EMAIL). */
    if (chemin === '/api/checkout' && methode === 'POST') {
        const refus = VARIANTE.get('refus')
        if (refus === '401') return json({ error: 'Non authentifié' }, 401)
        if (refus === '403') return json({ error: 'Proposition non autorisée.' }, 403)
        if (refus === '503') return json({ error: 'Taux de change indisponible. Réessayez dans un instant.' }, 503)
        if (refus === 'email') return json({ error: 'Votre compte n’a pas d’adresse e-mail. Ajoutez-en une à votre compte pour continuer.', code: 'COMPTE_SANS_EMAIL' }, 403)
        /* ?refus=dejapayee : la proposition (ou une de ses commandes) est déjà payée. */
        if (refus === 'dejapayee') return json({ error: 'Proposition déjà payée.', code: 'DEJA_PAYEE' }, 409)
        const b = JSON.parse(corps || '{}') as { amount?: number }
        return json({ order_id: 'cmd-proposition', amount_xof: Math.round(Number(b.amount) || 0) })
    }
    if (chemin === '/api/checkout/cancel') return json({ success: true })
    /* Réponse unique sur l'état d'un paiement : ?etat=paye | a_regulariser | attente (défaut) | refuse | impaye, ou 401 | 404 | 500. */
    if (chemin === '/api/mobile/paiements/etat') {
        const e = VARIANTE.get('etat') || 'attente'
        return /^\d+$/.test(e) ? json({ error: 'simulé' }, Number(e)) : json({ etat: e })
    }
    /* Commande Fa et réservation de séjour : montants ILLUSTRATIFS de l'aperçu. */
    if (chemin === '/api/services/fa-checkout' && methode === 'POST') return json({ success: true, order_id: 'cmd-fa', amount_xof: 360776 })
    if (chemin === '/api/sejours/vodun-days-2027/reservation' && methode === 'POST') return json({ code: (JSON.parse(corps || '{}') as { code?: string }).code ?? 'SEJ-APERCU-0003', order_id: 'cmd-sejour', amount: 175000, currency: 'XOF' })
    if (chemin === '/api/mobile/events' && methode === 'PATCH') return VARIANTE.get('verify') === 'ok' ? json({ ok: true }) : json({ success: false, pending: true }, 202)
    /* Inscription à un événement payant (GABARIT) : montant ILLUSTRATIF. ?complet=1 : plus de place. */
    if (chemin === '/api/mobile/events' && methode === 'POST') {
        return VARIANTE.has('complet') ? json({ error: 'Plus que 0 place(s) disponible(s) pour cette catégorie' }, 409)
            : json({ registration: { id: 'reg-2', payment_status: 'pending', ticket_type: 'standard' }, amount: 15000, currency: 'XOF' }, 201)
    }
    /* Contrat de verify : ?verify=ok | refuse | utilise | montant | nonpayable | introuvable | regul (séjour) | lent ; défaut = 202 « pas encore confirmé ». */
    if (chemin === '/api/checkout/verify' && methode === 'POST') {
        const v = VARIANTE.get('verify')
        if (v === 'ok') return json({ success: true })
        if (v === 'regul') return json({ success: true, sejour: 'a_regulariser' })
        if (v === 'introuvable') return json({ error: 'Commande introuvable', code: 'COMMANDE_INTROUVABLE' }, 404)
        if (v === 'lent') await new Promise(r => setTimeout(r, 20000))
        if (v === 'refuse') return json({ success: false, code: 'PAIEMENT_REFUSE', error: 'Paiement refusé par Kkiapay.' }, 400)
        if (v === 'utilise') return json({ success: false, code: 'TRANSACTION_DEJA_UTILISEE', error: 'Transaction déjà utilisée' }, 400)
        if (v === 'montant') return json({ success: false, code: 'MONTANT_INCORRECT', error: 'Montant Kkiapay insuffisant' }, 400)
        if (v === 'nonpayable') return json({ success: false, code: 'COMMANDE_NON_PAYABLE', error: 'Commande non payable' }, 409)
        return json({ success: false, pending: true }, 202)
    }
    /* Commande des frais de dossier Logement : order_id + amount_xof du serveur (montant ILLUSTRATIF de l'aperçu,
       le même que GET dossier-fee). ?logement=nonfixe : 409 FRAIS_NON_FIXES ; ?refus=email : compte sans e-mail. */
    if (chemin === '/api/logements/dossier-fee/checkout' && methode === 'POST') {
        if (VARIANTE.get('logement') === 'nonfixe') return json({ error: 'Les frais de dossier ne sont pas encore fixés.', code: 'FRAIS_NON_FIXES' }, 409)
        if (VARIANTE.get('refus') === 'email') return json({ error: 'Compte sans e-mail', code: 'COMPTE_SANS_EMAIL' }, 403)
        return json({ order_id: 'cmd-logement', amount_xof: 163989 })
    }
    /* Proposition de séjour de démonstration : montants illustratifs, propres à l'aperçu (le scénario n'en donne aucun). */
    /* ?propsigne=1 : devis de la proposition signé (bouton « Régler ») ; ?regle=1 : proposition payée. */
    if (chemin === '/api/ai/proposal-paid' && methode === 'POST') { etat.propositionPayee = true; return json({ success: true }) }
    if (chemin === '/api/mobile/proposals/prop-1') {
        return json({ proposal: { id: 'prop-1', secret_key: 'apercu', client_name: 'Claire Eyo', destination: 'Ouidah', start_date: '2027-01-02', end_date: '2027-01-09', currency: 'XOF',
            status: VARIANTE.has('regle') || etat.propositionPayee ? 'paid' : 'sent', signed_at: VARIANTE.has('propsigne') ? jour('2026-12-20') : null, nb_voyageurs: 1 },
            prestations: [{ id: 'pr-1', type: 'hotel', title: 'Hébergement', selling_price: 150000 }, { id: 'pr-2', type: 'transport', title: 'Navette aéroport', selling_price: 30000 }] })
    }
    if (chemin === '/api/mobile/proposals') return json({ proposals: vide ? [] : [{ id: 'prop-1', secret_key: 'apercu', destination: 'Ouidah', start_date: '2027-01-02', end_date: '2027-01-09', total_amount: 180000, currency: 'XOF', status: 'sent', etat: 'nouvelle', sent_at: null, signed_at: null, created_at: jour('2026-12-18') },
        /* Séjour sur mesure en préparation (scenario-claire : « Demandes envoyées »), brouillon de l'agence, sans montant. */
        { id: 'prop-2', secret_key: 'apercu-2', destination: null, start_date: null, end_date: null, total_amount: null, currency: 'XOF', status: 'draft', etat: 'nouvelle', sent_at: null, signed_at: null, created_at: jour('2026-12-14') }] })
    if (chemin === '/api/settings/currency') return json([{ code: 'XOF', is_base: true, exchange_rate_to_base: 1 }])
    if (chemin === '/api/mobile/recaps') return json({ recaps: [] })
    if (chemin === '/api/mobile/dossiers') return json({ dossiers: vide ? [] : [dossier()], advisor: VARIANTE.has('gabarit') ? { name: 'Prénom Nom' } : null })
    if (chemin === '/api/mobile/invoices') return json(vide ? { invoices: [], devis: [] } : { invoices: recus(), devis: [devis()] })
    if (chemin === '/api/mobile/signature') return json({ signature: { signature_data: SIGNATURE, auto_sign: 'ask' } })
    const m = chemin.match(/^\/api\/mobile\/invoices\/([^/]+)\/(payer|signer)$/)
    if (m) {
        if (m[2] === 'signer') { etat.signe = true; return json({ success: true }) }
        if (methode === 'POST') { etat.paye = true; return json({ success: true }) }
        return json({
            peut_signer: m[1] === 'devis-1' && !etat.signe,
            peut_payer: m[1] === 'devis-1' && etat.signe && !etat.paye,
            deja_paye_xof: 0, reste_xof: 163989, lien_public: VARIANTE.has('lienpublic') ? 'http://apercu.invalid/devis' : null,
        })
    }
    return json({}, 404)
}

export function installerApercu() {
    /* ?signe=1 : le devis DEV-2026-0012 est signé et pas encore payé (plan familial). */
    if (VARIANTE.has('signe')) etat.signe = true
    /* ?suivi=verif | regul | interrompu (+ ?vieux=1, ?etat=…) : paiement fait sur le téléphone, en attente du serveur, posé sur
       la proposition, le devis, les frais Logement, le Fa, le panier (commande serveur cmd-boutique) et le billet
       d'un concert à venir (GABARIT, inscription reg-2) ; références FACTICES, aucun débit réel. Sans ?suivi : levé. */
    const suivi = VARIANTE.get('suivi')
    for (const [cible, order] of [['proposition:prop-1', 'cmd-proposition'], ['devis:devis-1', 'devis-1'], ['service:logement', 'cmd-logement'], ['service:fa', 'cmd-fa'], ['boutique', 'cmd-boutique'], ['billet:ev-concert', 'reg-2']]) {
        if (!suivi) { leverPaiementSuivi(ID, cible); continue }
        noterPaiementSuivi(ID, {
            /* ?vieux=1 : posé il y a 31 min (au-delà du délai de nouvel essai). */
            cible, order_id: order, transaction_id: suivi === 'interrompu' ? '' : 'KKP-APERCU-000123', service: 'Aperçu', date: Date.now() - (VARIANTE.has('vieux') ? 31 * 60_000 : 0),
            etat: suivi === 'regul' ? 'a_regulariser' : 'verification',
        })
    }
    /* 2FA activée chez Claire (scénario) : preuve factice valide, aucun défi. ?defi=1 : pas de preuve, l'écran de code s'affiche. */
    if (!VARIANTE.has('defi')) void garderPreuve2FA(ID, `${Math.floor(Date.now() / 1000) + 86400}.apercu`)
    /* ?accueil=1 : premier lancement (scène d'ouverture). */
    ecrire('onboarding_complete_v2', VARIANTE.has('accueil') ? 'false' : 'true')
    ecrire('lang_chosen', 'true')
    ecrire('lang', 'fr')
    /* ?deconnecte=1 : aucune session (écrans de connexion, d'inscription, d'ouverture). */
    if (!VARIANTE.has('deconnecte')) window.localStorage.setItem('sb-apercu-auth-token', JSON.stringify(SESSION))
    const natif = window.fetch.bind(window)
    window.fetch = async (entree: RequestInfo | URL, init?: RequestInit) => {
        const requete = entree instanceof Request ? entree : null
        const url = new URL(typeof entree === 'string' ? entree : entree instanceof URL ? entree.href : entree.url, window.location.href)
        /* Seules les adresses factices sont simulées ; le reste (bundle local, polices) passe. */
        if (!url.hostname.endsWith('.invalid')) return natif(entree, init)
        const methode = (init?.method || requete?.method || 'GET').toUpperCase()
        const entetes = new Headers(init?.headers || requete?.headers)
        const corps = typeof init?.body === 'string' ? init.body : requete ? await requete.clone().text() : ''
        return repondre(url, methode, entetes, corps)
    }
}
