/* ═══════════════════════════════════════════════════════════
   RETOUR GAGNANT BÉNIN : jetons de la direction G (16-17/12/2026)

   Source : maquettes validées `rgb-app-direction/g/` (g.css, notes-g.md,
   sections « Canon » et « Gabarits »). Android d'abord (Material 3) ; la
   branche iOS est prévue dans `parOS` mais pas encore relue sur appareil.

   Règles :
     · vert #008751 = la seule couleur d'action (bouton, onglet actif,
       interrupteur, ligne d'avancement) ; texte vert sur gris = #00703F ;
     · jaune #FCD116 = étape en cours, « en attente », voyageur sur photo,
       JAMAIS en texte sur blanc ;
     · rouge #E8112D = pastille, erreur, « Raccrocher » (texte rouge #C40E25) ;
     · Geist (400, 500, 600) + Geist Mono (références) ; aucun sur-titre en
       capitales espacées, aucun halo vert, aucun ressort qui rebondit,
       aucun dégradé.

   L’ancienne section « COMPATIBILITÉ » (colors, fonts, screenColors…) est
   retirée le 21/12 : plus aucun écran ne l’importait.
═══════════════════════════════════════════════════════════ */

import { Platform, type TextStyle } from 'react-native'

/** Android (et le web de développement) d'abord ; iOS prévu. */
export const estIOS = Platform.OS === 'ios'
export function parOS<T>(android: T, ios: T): T {
    return estIOS ? ios : android
}

/* ─────────────────────────── PALETTE G (g.css :root) ─────────────────────────── */

export const palette = {
    vert: '#008751',
    vertTexte: '#00703F',
    vertSurEncre: '#3DBE7F',
    vertDoux: 'rgba(0,135,81,0.10)',
    jaune: '#FCD116',
    rouge: '#E8112D',
    rougeTexte: '#C40E25',
    encreSurJaune: '#111111',

    blanc: '#FFFFFF',
    noir: '#000000',

    texte: '#0D1A12',
    texte2: '#5B6166',
    texte3: '#6B7075',
    fondIos: '#F2F2F7',
    filetIos: 'rgba(60,60,67,0.18)',
    /* Contour des contrôles iOS (champs, radios, segments, créneaux) : 3,44:1 sur blanc, 3,08:1 sur
       fondIos (seuil 3:1). L'ancien rgba(60,60,67,0.29) valait 1,71:1. */
    filetFortIos: '#8A8A8E',
    remplissage: 'rgba(120,120,128,0.12)',
    /* Appui sur une ligne : l'encre du texte très diluée. L'ancien gris violacé (120,120,128) tachait
       les fonds blancs et vert pâle (Kevin, 22/12). */
    remplissagePresse: 'rgba(13,26,18,0.08)',
    squelette: 'rgba(120,120,128,0.14)',
    voileFeuilleIos: 'rgba(23,23,23,0.32)',
    poigneeIos: '#C7C7CC',

    encre: '#0B0C0C',
    encre2: '#1B1E1D',
    encre3: '#2A2E2C',
    surEncre: '#FFFFFF',
    surEncre2: '#B4BBB8',
    surEncre3: '#8B9390',
    filetEncre: 'rgba(255,255,255,0.12)',

    bulleAgence: '#EFEFF1',
    bulleMoi: '#1A2332',
    emblemeFond: '#0F1D3A',
    avatarFond: '#DFE7E2',
    chevron: '#8E9399',

    /* Material 3 (g.css, variables --and-*) */
    andFond: '#F7F8F7',
    andEncre: '#1D1F1E',
    andTexte2: '#50575A',
    andFilet: '#E6E8E7',
    andTonal: '#D6ECE0',
    andNav: '#EEF1EF',
    andNavTexte: '#3F4547',
    andIndicateur: '#C9E8D6',
    andIndicateurEncre: '#00512F',
    andVoile: 'rgba(0,0,0,0.32)',
    andInactif: 'rgba(29,31,30,0.12)',
} as const

/** Rôles de couleur, résolus pour la plateforme courante. */
export const couleurs = {
    fond: parOS(palette.andFond, palette.fondIos),
    surface: palette.blanc,
    /** Bloc posé dans une feuille blanche (montant, résumé). */
    surfaceVariante: parOS(palette.andFond, palette.fondIos),

    texte: palette.texte,
    texte2: parOS(palette.andTexte2, palette.texte2),
    texte3: palette.texte3,

    action: palette.vert,
    actionTexte: palette.vertTexte,
    surAction: palette.blanc,
    actionTonal: parOS(palette.andTonal, palette.vertDoux),
    indicateur: palette.andIndicateur,
    indicateurEncre: palette.andIndicateurEncre,

    filet: parOS(palette.andFilet, palette.filetIos),
    /** Trait des champs, radios, segments (M3 « outline »). */
    contour: parOS(palette.andTexte2, palette.filetFortIos),
    inactif: parOS(palette.andInactif, palette.remplissage),
    inactifTexte: parOS(palette.andTexte2, palette.texte3),
    presse: palette.remplissagePresse,
    voile: parOS(palette.andVoile, palette.voileFeuilleIos),
    squelette: palette.squelette,
    poignee: parOS(palette.andTexte2, palette.poigneeIos),

    erreur: palette.rouge,
    erreurTexte: palette.rougeTexte,
    attente: palette.jaune,
    surAttente: palette.encreSurJaune,

    encre: palette.encre,
    encre2: palette.encre2,
    encre3: palette.encre3,
    surEncre: palette.surEncre,
    surEncre2: palette.surEncre2,
    surEncre3: palette.surEncre3,
    filetEncre: palette.filetEncre,
    vertSurEncre: palette.vertSurEncre,

    barreNav: parOS(palette.andNav, 'rgba(255,255,255,0.80)'),
    barreNavTexte: palette.andNavTexte,
    emblemeFond: palette.emblemeFond,
    avatarFond: palette.avatarFond,
    chevron: palette.chevron,
    bulleAgence: palette.bulleAgence,
    bulleMoi: palette.bulleMoi,
} as const

/* ─────────────────────────── TYPOGRAPHIE ─────────────────────────── */

/** Familles chargées dans App.tsx (un fichier par graisse). */
export const polices = {
    normal: 'Geist_400Regular',
    moyen: 'Geist_500Medium',
    fort: 'Geist_600SemiBold',
    mono: 'GeistMono_400Regular',
} as const

type Style = Pick<TextStyle, 'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing' | 'fontVariant'>
const s = (fontFamily: string, fontSize: number, lineHeight: number, letterSpacing = 0): Style =>
    ({ fontFamily, fontSize, lineHeight, letterSpacing })

/** Échelle Material 3 (sp), Typography.md de material-components-android. */
export const echelleM3 = {
    displayLarge: s(polices.normal, 57, 64, -0.25),
    displayMedium: s(polices.normal, 45, 52),
    displaySmall: s(polices.normal, 36, 44),
    headlineLarge: s(polices.normal, 32, 40),
    headlineMedium: s(polices.normal, 28, 36),
    headlineSmall: s(polices.normal, 24, 32),
    titleLarge: s(polices.normal, 22, 28),
    titleMedium: s(polices.moyen, 16, 24, 0.15),
    titleSmall: s(polices.moyen, 14, 20, 0.1),
    bodyLarge: s(polices.normal, 16, 24, 0.5),
    bodyMedium: s(polices.normal, 14, 20, 0.25),
    bodySmall: s(polices.normal, 12, 16, 0.4),
    labelLarge: s(polices.moyen, 14, 20, 0.1),
    labelMedium: s(polices.moyen, 12, 16, 0.5),
    labelSmall: s(polices.moyen, 11, 16, 0.5),
} as const

/** Échelle iOS « Large » (pt), HIG Typography. Prévue, non relue sur appareil. */
export const echelleIOS = {
    largeTitle: s(polices.fort, 34, 41),
    title1: s(polices.normal, 28, 34),
    title2: s(polices.normal, 22, 28),
    title3: s(polices.normal, 20, 25),
    headline: s(polices.fort, 17, 22),
    body: s(polices.normal, 17, 22),
    callout: s(polices.normal, 16, 21),
    subhead: s(polices.normal, 15, 20),
    footnote: s(polices.normal, 13, 18),
    caption1: s(polices.normal, 12, 16),
    caption2: s(polices.normal, 11, 13),
} as const

const chiffres: TextStyle['fontVariant'] = ['tabular-nums']

/** Photo qui remplit son cadre. Bords seuls (absoluteFill) = sur téléphone, une image locale garde
    sa taille d’origine et n’en montre que le coin haut gauche ; l’aperçu navigateur ne le montre pas. */
export const remplir = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const

/** Rôles de texte : un écran demande un rôle, jamais une taille.
    Interlettrage M3 réglé pour Roboto (0,25 à 0,5) : trop lâche avec notre police, vu sur Galaxy A56. */
export const texte = {
    /** Grand titre de racine d'onglet (and-titre 32/40 600 ; iOS Large Title). */
    grandTitre: parOS<Style>({ ...echelleM3.headlineLarge, fontFamily: polices.fort, letterSpacing: -0.5 }, echelleIOS.largeTitle),
    /** Titre d'écran poussé ou de feuille (M3 Title Large ; iOS titre en ligne). */
    titre: parOS<Style>(echelleM3.titleLarge, echelleIOS.headline),
    /** Titre de section de liste. */
    titreSection: parOS<Style>({ ...echelleM3.titleMedium, fontFamily: polices.fort, letterSpacing: 0 }, { ...echelleIOS.title3, fontFamily: polices.fort }),
    /** Titre de résultat, d'état vide. */
    titreFort: parOS<Style>({ ...echelleM3.titleLarge, fontFamily: polices.fort }, { ...echelleIOS.title2, fontFamily: polices.fort }),
    corps: parOS<Style>({ ...echelleM3.bodyLarge, letterSpacing: 0.1 }, echelleIOS.body),
    /** Titre de ligne, intitulé fort. */
    corpsFort: parOS<Style>(echelleM3.titleMedium, echelleIOS.headline),
    sous: parOS<Style>({ ...echelleM3.bodyMedium, letterSpacing: 0.1 }, echelleIOS.subhead),
    note: parOS<Style>({ ...echelleM3.bodySmall, letterSpacing: 0.2 }, echelleIOS.footnote),
    legende: parOS<Style>(echelleM3.labelSmall, echelleIOS.caption1),
    bouton: parOS<Style>({ ...echelleM3.labelLarge, fontFamily: polices.fort }, echelleIOS.headline),
    onglet: parOS<Style>({ ...echelleM3.labelMedium, letterSpacing: 0.2 }, { ...echelleIOS.caption2, fontFamily: polices.moyen }),
    etiquette: parOS<Style>({ ...echelleM3.labelMedium, letterSpacing: 0.2 }, echelleIOS.caption1),
    /** Montant à régler (and-montant__chiffre 32/40 600, chiffres tabulaires). */
    montant: parOS<Style>({ ...echelleM3.headlineLarge, fontFamily: polices.fort, letterSpacing: -0.3, fontVariant: chiffres },
        { ...echelleIOS.largeTitle, fontVariant: chiffres }),
    /** Références (DEV-2026-0012, RGB-XXXX-…). */
    mono: parOS<Style>(s(polices.mono, 14, 20), s(polices.mono, 15, 20)),
    /** Très grand chiffre d'étape sur photo (signature E). */
    chiffreRecit: parOS<Style>(s(polices.fort, 168, 168, -6), s(polices.fort, 184, 184, -6)),
    chiffreJour: parOS<Style>({ ...echelleM3.titleLarge, fontVariant: chiffres }, { ...echelleIOS.title2, fontVariant: chiffres }),
} as const

/* ─────────────────────────── FORMES, ESPACES, CIBLES ─────────────────────────── */

export const rayons = {
    feuille: parOS(28, 34),
    carte: parOS(28, 24),
    groupe: parOS(24, 22),
    tuile: 16,
    champ: parOS(4, 12),
    petit: 10,
    bouton: parOS(24, 26),
    pilule: 999,
} as const

/** Grille de 4. */
export const espace = {
    e1: 4, e2: 8, e3: 12, e4: 16, e5: 20, e6: 24, e7: 28, e8: 32, e10: 40,
    marge: 16, gouttiere: 20,
} as const

/** Cibles tactiles : 48 dp Android, 44 pt iOS. */
export const cibles = {
    min: parOS(48, 44),
    /** Ligne de liste simple / à deux lignes / ligne-interrupteur. */
    ligne: parOS(56, 52),
    ligneDouble: parOS(72, 60),
    ligneInterrupteur: parOS(72, 52),
} as const

/** Ombres neutres (noir), jamais de halo coloré. Android : élévation. */
export const ombres = {
    aucune: { shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
    /** Objet à l'encre (carte Maintenant) : --ombre-objet. */
    objet: { shadowColor: palette.noir, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.22, shadowRadius: 20, elevation: 6 },
    /** Feuille iOS : --ombre-feuille. Android M3 : pas d'ombre (voile). */
    feuille: parOS(
        { shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
        { shadowColor: palette.noir, shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.18, shadowRadius: 30, elevation: 0 },
    ),
    /** Verre posé sur photo (--ombre-verre). */
    verre: { shadowColor: palette.noir, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 30, elevation: 3 },
} as const

/* ─────────────────────────── MOUVEMENT ───────────────────────────
   Ressorts M3 Expressive convertis pour withSpring (masse 1 obligatoire,
   amortissement = ratio × 2 × √raideur). Transform et opacity seulement,
   une fois, jamais en boucle. « Réduire les animations » : Reanimated 4
   applique ReduceMotion.System à chaque animation (rien à ajouter). */
export const mouvement = {
    ressorts: {
        petit: { stiffness: 1400, damping: 67, mass: 1 },
        partie: { stiffness: 700, damping: 48, mass: 1 },
        plein: { stiffness: 300, damping: 31, mass: 1 },
        opaciteRapide: { stiffness: 3800, damping: 123, mass: 1 },
        opacite: { stiffness: 1600, damping: 80, mass: 1 },
        opaciteLente: { stiffness: 800, damping: 57, mass: 1 },
    },
    durees: { sortie: 150, court: 200, feuille: 400, signature: 600 },
    /** Courbe « emphasized » M3 : cubic-bezier(0.2, 0, 0, 1). */
    courbe: [0.2, 0, 0, 1] as const,
} as const
