/* Pictos RGB, deuxième dessin (22/12/2026, demande de Kevin : plus beaux, plus vivants).
   Une règle : le trait est à l'encre, UN détail porte la couleur, et c'est ce détail qui bouge
   quand on touche (la porte s'ouvre, le battant sonne, les points de la bulle rebondissent).
   Grille 24, trait 1,8, bouts et angles arrondis, rayon d'angle 2,5.
   · `Picto`     : fixe, un seul SVG.
   · `PictoVif`  : le même, une couche par partie ; `joue` (un compteur) relance le geste.
   Interdits : toute bibliothèque d'icônes tierce, emoji. */

import React, { useEffect } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { couleurs } from '../../config/theme'
import { DUREES, mouvementGeste, type Geste } from './gestes'

interface Partie {
    d: string
    /** Forme pleine (sinon trait). */
    plein?: boolean
    trait?: number
    geste?: Geste
    delai?: number
    /** Point fixe du geste, en % de la grille (« 50% 50% » par défaut). */
    origine?: string
}

interface Dessin {
    /** Trait à l'encre. */
    corps: string
    /** Détail(s) en couleur. */
    vif?: Partie[]
    /** Geste de l'icône entière. */
    geste?: Geste
    origine?: string
    trait?: number
    /** Le corps est une forme fermée : elle se remplit quand l'icône est active. */
    ferme?: boolean
}

const CERCLE = 'M20.2 12a8.2 8.2 0 1 1-16.4 0 8.2 8.2 0 0 1 16.4 0z'
const OEIL = 'M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z'
const PRUNELLE = 'M14.8 12a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0z'
const MICRO = 'M12 3.5a3 3 0 0 0-3 3V11a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3z'
const PIED_MICRO = 'M5.5 11.2a6.5 6.5 0 0 0 13 0M12 17.7v2.8'
const FEUILLE_PAPIER = 'M13 3.2H8a2.5 2.5 0 0 0-2.5 2.5v12.6A2.5 2.5 0 0 0 8 20.8h8a2.5 2.5 0 0 0 2.5-2.5V8.7zM13 3.2v4a1.5 1.5 0 0 0 1.5 1.5h4'
const CARTE = 'M5.5 5.5h13A2.5 2.5 0 0 1 21 8v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16V8a2.5 2.5 0 0 1 2.5-2.5z'
const point = (x: number, y: number, r: number) => `M${x + r} ${y}a${r} ${r} 0 1 1-${2 * r} 0 ${r} ${r} 0 0 1 ${2 * r} 0z`

const DESSINS = {
    maison: {
        corps: 'M4 10.9a2 2 0 0 1 .7-1.5l6-5.1a2 2 0 0 1 2.6 0l6 5.1a2 2 0 0 1 .7 1.5V18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18z', ferme: true,
        vif: [{ d: 'M9.7 20.5v-5.3a1.2 1.2 0 0 1 1.2-1.2h2.2a1.2 1.2 0 0 1 1.2 1.2v5.3z', plein: true, geste: 'porte', origine: '40.4% 50%' }],
    },
    dossier: {
        corps: 'M3.5 7A2.5 2.5 0 0 1 6 4.5h3.1a2 2 0 0 1 1.5.7l1.2 1.3H18A2.5 2.5 0 0 1 20.5 9v8.5A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5z', ferme: true,
        vif: [{ d: 'M8.8 13.3l2.3 2.3 4.2-4.5', trait: 2.1, geste: 'bond', origine: '50% 56%' }],
    },
    valise: {
        corps: 'M6 8h12a2.5 2.5 0 0 1 2.5 2.5V17a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17v-6.5A2.5 2.5 0 0 1 6 8zM8 8.2v11M16 8.2v11', ferme: true,
        vif: [{ d: 'M9.2 8V6A1.8 1.8 0 0 1 11 4.2h2A1.8 1.8 0 0 1 14.8 6v2', trait: 2.1, geste: 'leve' }],
    },
    bulle: {
        corps: 'M7 4.5h10A3.5 3.5 0 0 1 20.5 8v5a3.5 3.5 0 0 1-3.5 3.5h-4.7l-3.5 3a.5.5 0 0 1-.8-.4v-2.6H7A3.5 3.5 0 0 1 3.5 13V8A3.5 3.5 0 0 1 7 4.5z', ferme: true,
        vif: [
            { d: point(8.2, 10.5, 1.2), plein: true, geste: 'saut' },
            { d: point(12, 10.5, 1.2), plein: true, geste: 'saut', delai: 90 },
            { d: point(15.8, 10.5, 1.2), plein: true, geste: 'saut', delai: 180 },
        ],
    },
    loupe: { corps: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z', geste: 'cherche', vif: [{ d: 'M15.3 15.3 20 20', trait: 2.3 }] },
    cloche: {
        corps: 'M6 10.3a6 6 0 0 1 12 0v3.4l1.6 2.3a.9.9 0 0 1-.7 1.4H5.1a.9.9 0 0 1-.7-1.4L6 13.7z', geste: 'sonne', origine: '50% 16%', ferme: true,
        vif: [{ d: 'M9.7 20.1a2.6 2.6 0 0 0 4.6 0', trait: 2.1, geste: 'battant' }],
    },
    'chevron-g': { corps: 'M14.7 5.5 8.5 12l6.2 6.5', geste: 'gauche' },
    'chevron-d': { corps: 'M9.3 5.5 15.5 12l-6.2 6.5', geste: 'droite' },
    'chevron-b': { corps: 'M5.5 9.3 12 15.5l6.5-6.2', geste: 'bas' },
    'chevron-h': { corps: 'M5.5 14.7 12 8.5l6.5 6.2', geste: 'haut' },
    fleche: { corps: 'M4.5 12h15M13.5 6l6 6-6 6', geste: 'droite' },
    'retour-and': { corps: 'M19.5 12h-15M10.5 6l-6 6 6 6', geste: 'gauche' },
    partager: {
        corps: 'M8 10.5H7a2.5 2.5 0 0 0-2.5 2.5v5A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-5a2.5 2.5 0 0 0-2.5-2.5h-1',
        vif: [{ d: 'M12 14.7V3.8M8.3 7.4 12 3.6l3.7 3.8', trait: 2, geste: 'haut' }],
    },
    croix: { corps: 'M6.5 6.5l11 11M17.5 6.5l-11 11', geste: 'quart' },
    coche: { corps: 'M5 12.7l4.4 4.3L19 7.3', geste: 'bond' },
    plus: { corps: 'M12 5.5v13M5.5 12h13', geste: 'quart' },
    moins: { corps: 'M5.5 12h13' },
    points: { corps: 'M5.5 12h.01M12 12h.01M18.5 12h.01', trait: 3, geste: 'saut' },
    'points-v': { corps: 'M12 5.5h.01M12 12h.01M12 18.5h.01', trait: 3, geste: 'saut' },
    telephone: {
        corps: 'M6.7 3.8h1.7a1.6 1.6 0 0 1 1.5 1.1l.8 2.4a1.6 1.6 0 0 1-.4 1.7l-1 .9a11.5 11.5 0 0 0 4.8 4.8l.9-1a1.6 1.6 0 0 1 1.7-.4l2.4.8a1.6 1.6 0 0 1 1.1 1.5v1.7a2.3 2.3 0 0 1-2.5 2.3C10.6 19.1 4.9 13.4 4.4 6.3a2.3 2.3 0 0 1 2.3-2.5z', geste: 'vibre',
        vif: [
            { d: 'M14.5 7.7a2.6 2.6 0 0 1 1.8 1.8', trait: 2, geste: 'onde' },
            { d: 'M15.3 4a6 6 0 0 1 4.7 4.7', trait: 2, geste: 'onde', delai: 110 },
        ],
    },
    portable: { corps: 'M9 3h6a2.5 2.5 0 0 1 2.5 2.5v13A2.5 2.5 0 0 1 15 21H9a2.5 2.5 0 0 1-2.5-2.5v-13A2.5 2.5 0 0 1 9 3z', geste: 'vibre', vif: [{ d: 'M10.7 17.8h2.6', trait: 2.1 }] },
    carte: { corps: `${CARTE}M3 10h18`, vif: [{ d: 'M6.8 14.5h4', trait: 2.1, geste: 'ecrit', origine: '28% 50%' }] },
    recu: {
        corps: 'M18 5.2v15.3l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5V5.2A2 2 0 0 1 8 3.2h8a2 2 0 0 1 2 2zM9.5 8h5', 
        vif: [{ d: 'M9.5 12.2h5', trait: 2, geste: 'ecrit', origine: '40% 50%' }],
    },
    document: {
        corps: FEUILLE_PAPIER,
        vif: [
            { d: 'M9 12.7h6', trait: 2, geste: 'ecrit', origine: '37% 50%' },
            { d: 'M9 16.3h3.5', trait: 2, geste: 'ecrit', origine: '37% 50%', delai: 120 },
        ],
    },
    stylo: {
        corps: 'M15.3 4.5a1.8 1.8 0 0 1 2.5 0l1.7 1.7a1.8 1.8 0 0 1 0 2.5L9 19.2l-4.9.7.7-4.9zM13 6.8l4.2 4.2', geste: 'griffonne',
        vif: [{ d: 'M13.5 20h6.5', trait: 2.1, geste: 'ecrit', origine: '56% 50%' }],
    },
    trombone: { corps: 'M19.2 11.2l-7.5 7.5a4.4 4.4 0 0 1-6.2-6.2l7.7-7.7a2.9 2.9 0 0 1 4.1 4.1l-7.6 7.6a1.45 1.45 0 0 1-2.05-2.05l6.9-6.9', geste: 'balance' },
    envoyer: { corps: 'M12 19.5v-15M6 10.5l6-6 6 6', geste: 'haut' },
    courriel: { corps: CARTE, ferme: true, vif: [{ d: 'M3.9 7.4l6.6 4.9a2.5 2.5 0 0 0 3 0l6.6-4.9', trait: 2, geste: 'rabat', origine: '50% 30%' }] },
    micro: { corps: MICRO, vif: [{ d: PIED_MICRO, trait: 2, geste: 'bat' }] },
    'micro-coupe': { corps: `${MICRO}${PIED_MICRO}`, vif: [{ d: 'M4 4l16 16', trait: 2.1 }] },
    'haut-parleur': {
        corps: 'M4.7 9.3h2.2l3.9-3.4a.7.7 0 0 1 1.2.5v11.2a.7.7 0 0 1-1.2.5l-3.9-3.4H4.7a1.2 1.2 0 0 1-1.2-1.2v-3a1.2 1.2 0 0 1 1.2-1.2z',
        vif: [
            { d: 'M15.2 9.3a4 4 0 0 1 0 5.4', trait: 2, geste: 'onde' },
            { d: 'M17.9 6.6a8 8 0 0 1 0 10.8', trait: 2, geste: 'onde', delai: 110 },
        ],
    },
    raccrocher: { corps: 'M3.6 13.5c4.6-4.2 12.2-4.2 16.8 0 .5.5.6 1.2.2 1.8l-1 1.5a1.4 1.4 0 0 1-1.6.5l-2.3-.8a1.4 1.4 0 0 1-.9-1.3v-1.6a10.5 10.5 0 0 0-5.6 0v1.6a1.4 1.4 0 0 1-.9 1.3l-2.3.8a1.4 1.4 0 0 1-1.6-.5l-1-1.5a1.4 1.4 0 0 1 .2-1.8z', geste: 'vibre' },
    camera: {
        corps: 'M6 7.5h1.2a1.5 1.5 0 0 0 1.3-.7l.7-1.1a1.5 1.5 0 0 1 1.3-.7h3a1.5 1.5 0 0 1 1.3.7l.7 1.1a1.5 1.5 0 0 0 1.3.7H18a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17v-7A2.5 2.5 0 0 1 6 7.5z',
        vif: [{ d: point(12, 13.3, 3.1), trait: 2.1, geste: 'bond', origine: '50% 55%' }],
    },
    image: {
        corps: 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4zM4.2 16.6l3.7-3.7a1.7 1.7 0 0 1 2.4 0l7 7',
        vif: [{ d: point(15.3, 8.7, 1.7), plein: true, geste: 'monte' }],
    },
    scanner: {
        corps: 'M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16',
        vif: [{ d: 'M5.5 12h13', trait: 2.1, geste: 'balaie' }],
    },
    telecharger: {
        corps: 'M4.5 15.5V18A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-2.5',
        vif: [{ d: 'M12 3.8v10.9M7.8 10.7 12 14.9l4.2-4.2', trait: 2, geste: 'bas' }],
    },
    sortie: {
        corps: 'M12.5 5H7.5A2.5 2.5 0 0 0 5 7.5v9A2.5 2.5 0 0 0 7.5 19h9a2.5 2.5 0 0 0 2.5-2.5v-5',
        vif: [{ d: 'M15.5 4.5h4V8.5M19.2 4.8l-7 7', trait: 2, geste: 'diagonale' }],
    },
    qr: {
        corps: 'M5.5 4h3A1.5 1.5 0 0 1 10 5.5v3A1.5 1.5 0 0 1 8.5 10h-3A1.5 1.5 0 0 1 4 8.5v-3A1.5 1.5 0 0 1 5.5 4zM15.5 4h3A1.5 1.5 0 0 1 20 5.5v3a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 14 8.5v-3A1.5 1.5 0 0 1 15.5 4zM5.5 14h3a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3A1.5 1.5 0 0 1 5.5 14z',
        vif: [
            { d: 'M13.6 13.6h2.9v2.9h-2.9z', plein: true, geste: 'bond', origine: '63% 63%' },
            { d: 'M17.5 17.5h2.9v2.9h-2.9z', plein: true, geste: 'bond', origine: '79% 79%', delai: 90 },
        ],
    },
    ticket: {
        corps: 'M5.5 6h13A1.5 1.5 0 0 1 20 7.5v2.2a2.4 2.4 0 0 0 0 4.6v2.2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5v-2.2a2.4 2.4 0 0 0 0-4.6V7.5A1.5 1.5 0 0 1 5.5 6z', geste: 'balance', ferme: true,
        vif: [{ d: 'M14.3 9.3v.01M14.3 12v.01M14.3 14.7v.01', trait: 2.3 }],
    },
    personne: { corps: point(12, 7.8, 3.8), vif: [{ d: 'M4.8 20.2a7.2 7.2 0 0 1 14.4 0', trait: 2, geste: 'leve' }] },
    personnes: {
        corps: `${point(9, 8, 3.3)}M2.8 19.7a6.2 6.2 0 0 1 12.4 0`,
        vif: [{ d: 'M15.7 4.9a3.3 3.3 0 0 1 0 6.2M18 14.3a6.2 6.2 0 0 1 3.2 5.4', trait: 2, geste: 'arrive' }],
    },
    bus: {
        corps: 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5V16a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16V6.5A2.5 2.5 0 0 1 6.5 4zM4 11.2h16M7.3 17.5v2.3M16.7 17.5v2.3', geste: 'roule',
        vif: [{ d: 'M7.7 14.4h.01M16.3 14.4h.01', trait: 2.7, geste: 'bat' }],
    },
    lit: {
        corps: 'M3 6v13M3 15.5h18M21 19v-6.2a2.8 2.8 0 0 0-2.8-2.8H11.5v5.5',
        vif: [{ d: point(7.2, 11.8, 1.9), plein: true, geste: 'monte' }],
    },
    calendrier: {
        corps: 'M6.5 5.5h11A2.5 2.5 0 0 1 20 8v9.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5V8a2.5 2.5 0 0 1 2.5-2.5zM4.2 10h15.6M8.3 3.5v3.7M15.7 3.5v3.7',
        vif: [{ d: 'M13.7 12.7h1.9a.8.8 0 0 1 .8.8v1.9a.8.8 0 0 1-.8.8h-1.9a.8.8 0 0 1-.8-.8v-1.9a.8.8 0 0 1 .8-.8z', plein: true, geste: 'bond', origine: '61% 60%' }],
    },
    horloge: { corps: CERCLE, vif: [{ d: 'M12 7.3V12l3.2 1.9', trait: 2.1, geste: 'tour' }] },
    repere: {
        corps: 'M12 21c-.4 0-6.7-5.4-6.7-10.7a6.7 6.7 0 0 1 13.4 0C18.7 15.6 12.4 21 12 21z', geste: 'tombe', ferme: true,
        vif: [{ d: point(12, 10.3, 2.4), plein: true }],
    },
    sac: {
        corps: 'M6.3 8h11.4a1.6 1.6 0 0 1 1.6 1.5l.6 8.6a2.2 2.2 0 0 1-2.2 2.4H6.3a2.2 2.2 0 0 1-2.2-2.4l.6-8.6A1.6 1.6 0 0 1 6.3 8z', ferme: true,
        vif: [{ d: 'M8.5 11V7a3.5 3.5 0 0 1 7 0v4', trait: 2, geste: 'leve' }],
    },
    cadenas: {
        corps: 'M7.5 10.5h9A2.5 2.5 0 0 1 19 13v5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18v-5a2.5 2.5 0 0 1 2.5-2.5zM12 14.5v2', ferme: true,
        vif: [{ d: 'M8 10.5V7.5a4 4 0 0 1 8 0v3', trait: 2, geste: 'leve' }],
    },
    cle: { corps: 'M12.2 15.6a4.1 4.1 0 1 1-8.2 0 4.1 4.1 0 0 1 8.2 0zM11 12.7 19.7 4', geste: 'balance', vif: [{ d: 'M16.2 7.5l2.7 2.7M13.4 10.3l1.9 1.9', trait: 2 }] },
    oeil: { corps: OEIL, geste: 'cligne', vif: [{ d: PRUNELLE, plein: true }] },
    'oeil-barre': { corps: `${OEIL}${PRUNELLE}`, vif: [{ d: 'M4.5 4.5l15 15', trait: 2.1 }] },
    aide: { corps: CERCLE, vif: [{ d: 'M9.7 9.7a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1.1.9-1.1 1.7M12 16.3h.01', trait: 2, geste: 'balance' }] },
    info: { corps: CERCLE, vif: [{ d: 'M12 11.2v4.9M12 8h.01', trait: 2.1, geste: 'saut' }] },
    globe: { corps: `${CERCLE}M3.8 12h16.4`, vif: [{ d: 'M12 3.8c2.2 2.3 3.3 5 3.3 8.2s-1.1 5.9-3.3 8.2c-2.2-2.3-3.3-5-3.3-8.2s1.1-5.9 3.3-8.2z', geste: 'pivote' }] },
    arbre: {
        corps: 'M18.6 9.6a6.6 6.6 0 1 1-13.2 0 6.6 6.6 0 0 1 13.2 0z', ferme: true,
        vif: [{ d: 'M12 20.7V9.3M12 13.9l2.9-2.7M12 12.1 9.7 10M8.8 20.7h6.4', trait: 2, geste: 'pousse', origine: '50% 87%' }],
    },
    reglages: {
        corps: 'M4 7.5h8.7M18.3 7.5H20M4 16.5h1.7M11.3 16.5H20',
        vif: [
            { d: point(15.5, 7.5, 2.5), trait: 2, geste: 'glisse' },
            { d: point(8.5, 16.5, 2.5), trait: 2, geste: 'arrive' },
        ],
    },
    rafraichir: { corps: 'M19.3 9.2A7.7 7.7 0 1 0 19.7 13.3M19.7 4.6v4.7H15', geste: 'tour' },
    wifi: {
        corps: 'M3.5 9.5a12.5 12.5 0 0 1 17 0M6.7 13a8 8 0 0 1 10.6 0',
        vif: [{ d: 'M9.9 16.3a3.4 3.4 0 0 1 4.2 0M12 19.3h.01', trait: 2, geste: 'bat' }],
    },
    'hors-ligne': { corps: 'M3.5 9.5a12.5 12.5 0 0 1 4.6-2.8M12 6.2a12.5 12.5 0 0 1 8.5 3.3M6.7 13a8 8 0 0 1 3.1-1.7M9.9 16.3a3.4 3.4 0 0 1 4.2 0M12 19.3h.01', vif: [{ d: 'M4.5 4.5l15 15', trait: 2.1 }] },
    effacer: {
        corps: 'M6.3 7.7l.8 10.6a2.2 2.2 0 0 0 2.2 2h5.4a2.2 2.2 0 0 0 2.2-2l.8-10.6M10.3 11.5v5M13.7 11.5v5',
        vif: [{ d: 'M4.5 7.5h15M9.3 7.5V5.7a1.5 1.5 0 0 1 1.5-1.5h2.4a1.5 1.5 0 0 1 1.5 1.5v1.8', trait: 2, geste: 'couvercle', origine: '19% 31%' }],
    },
    deconnexion: {
        corps: 'M10.5 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h3.5',
        vif: [{ d: 'M10 12h9.7M15.6 7.8l4.2 4.2-4.2 4.2', trait: 2, geste: 'droite' }],
    },
    epingle: { corps: 'M9 4h6l-.8 5.2 3.3 3V14h-11v-1.8l3.3-3z', geste: 'tombe', vif: [{ d: 'M12 14v6.3', trait: 2 }] },
    'effacer-touche': {
        corps: 'M9 5.5h9.5A2.5 2.5 0 0 1 21 8v8a2.5 2.5 0 0 1-2.5 2.5H9a2.5 2.5 0 0 1-1.9-.9L3.3 12.9a1.4 1.4 0 0 1 0-1.8l3.8-4.7A2.5 2.5 0 0 1 9 5.5z',
        vif: [{ d: 'M11.3 9.5l5 5M16.3 9.5l-5 5', trait: 2, geste: 'bond', origine: '57% 50%' }],
    },
    cercle: { corps: CERCLE },
    etoile: { corps: 'M11.3 4.3a.8.8 0 0 1 1.4 0l2.1 4.2 4.7.7a.8.8 0 0 1 .4 1.4l-3.4 3.3.8 4.7a.8.8 0 0 1-1.2.8L12 17.2l-4.1 2.2a.8.8 0 0 1-1.2-.8l.8-4.7-3.4-3.3a.8.8 0 0 1 .4-1.4l4.7-.7z', geste: 'bond', ferme: true },
} satisfies Record<string, Dessin>

export type NomPicto = keyof typeof DESSINS
export const NOMS_PICTOS = Object.keys(DESSINS) as NomPicto[]
const dessin = (n: NomPicto): Dessin => DESSINS[n]

export interface PictoProps {
    name: NomPicto
    /** Côté en dp (20 par défaut). */
    size?: number
    color?: string
    /** Couleur du détail. Par défaut : vert d'action sous un trait à l'encre ; sinon la couleur du trait
        (blanc sur bouton vert, rouge sur une action destructive…) pour ne jamais créer d'écart. */
    detail?: string
    /** Forme pleine de la couleur du trait (étoile cochée). */
    filled?: boolean
    /** Fond posé dans le corps fermé de l'icône (onglet actif). */
    fond?: string
    /** Épaisseur dans la grille 24 (1,8 par défaut). */
    strokeWidth?: number
    style?: StyleProp<ViewStyle>
    /** Seulement si le picto porte seul un sens ; sinon il est masqué aux lecteurs d'écran. */
    accessibilityLabel?: string
}

const ENCRES: string[] = [couleurs.texte, couleurs.texte2, couleurs.barreNavTexte]

function traits({ name, color = couleurs.texte, detail, filled, fond, strokeWidth }: PictoProps) {
    const dess = dessin(name)
    return {
        dess,
        encre: { stroke: color, strokeWidth: dess.trait ?? strokeWidth ?? 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: filled ? color : fond && dess.ferme ? fond : 'none' } as const,
        vive: (p: Partie) => {
            const c = detail ?? (ENCRES.includes(color) ? couleurs.action : color)
            return p.plein
                ? { fill: c } as const
                : { fill: 'none', stroke: c, strokeWidth: (p.trait ?? 1.8) * ((strokeWidth ?? 1.8) / 1.8), strokeLinecap: 'round', strokeLinejoin: 'round' } as const
        },
    }
}

/* L'accessibilité est portée par la vue (le SVG ne la transmet pas sur le web). */
const acces = (libelle?: string) => ({
    accessible: !!libelle,
    accessibilityLabel: libelle,
    accessibilityRole: libelle ? 'image' as const : undefined,
    importantForAccessibility: libelle ? 'yes' as const : 'no-hide-descendants' as const,
    accessibilityElementsHidden: !libelle,
})

export function Picto(props: PictoProps) {
    const { size = 20, style, accessibilityLabel } = props
    const { dess, encre, vive } = traits(props)
    return (
        <View style={[{ width: size, height: size }, style]} {...acces(accessibilityLabel)}>
            <Svg width={size} height={size} viewBox="0 0 24 24">
                <Path d={dess.corps} {...encre} />
                {dess.vif?.map(p => <Path key={p.d} d={p.d} {...vive(p)} />)}
            </Svg>
        </View>
    )
}

/** Une couche qui rejoue son geste chaque fois que `joue` change (0 : jamais joué). */
function Couche({ geste, delai = 0, origine, joue, size, children }: {
    geste?: Geste; delai?: number; origine?: string; joue: number; size: number; children: React.ReactNode
}) {
    const reduit = useReducedMotion()
    const t = useSharedValue(1)
    useEffect(() => {
        if (!joue || !geste || reduit) return
        t.set(0)
        t.set(withDelay(delai, withTiming(1, { duration: DUREES[geste] ?? 480, easing: Easing.linear })))
    }, [joue, geste, delai, reduit, t])
    const style = useAnimatedStyle(() => mouvementGeste(geste, t.get(), size / 24))
    return <Animated.View style={[StyleSheet.absoluteFill, origine ? { transformOrigin: origine } : null, style]}>{children}</Animated.View>
}

export function PictoVif({ joue, ...props }: PictoProps & { joue: number }) {
    const { size = 20, style, accessibilityLabel } = props
    const { dess, encre, vive } = traits(props)
    return (
        <View style={[{ width: size, height: size }, style]} {...acces(accessibilityLabel)}>
            <Couche geste={dess.geste} origine={dess.origine} joue={joue} size={size}>
                <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={dess.corps} {...encre} /></Svg>
                {dess.vif?.map(p => (
                    <Couche key={p.d} geste={p.geste} delai={p.delai} origine={p.origine} joue={joue} size={size}>
                        <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={p.d} {...vive(p)} /></Svg>
                    </Couche>
                ))}
            </Couche>
        </View>
    )
}

export default Picto
