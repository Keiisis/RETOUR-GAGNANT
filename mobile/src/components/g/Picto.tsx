/* Pictos au trait maison, portés de la maquette G (`rgb-app-direction/g/g.js`) :
   grille 20, trait 1,75, bouts et angles arrondis, couleur du texte.
   Tracés repris tels quels. Trois ajouts, signalés :
     · cercle      = cercle de « info » / « aide » (même tracé, sans signe) ;
     · oeil-barre  = « oeil » + la barre de « micro-coupe » (masquer un mot de passe) ;
     · etoile      = dessiné dans la même grille pour les notes (aucun équivalent dans g.js).
   Interdits : toute bibliothèque d’icônes tierce, emoji. */

import React from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { couleurs } from '../../config/theme'

const CERCLE = 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z'
const OEIL = 'M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5zM12.3 10a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0z'

export const TRACES = {
    maison: 'M3.5 9.2 10 3.8l6.5 5.4v6.8a.8.8 0 0 1-.8.8h-3.7v-4.6H8v4.6H4.3a.8.8 0 0 1-.8-.8z',
    dossier: 'M3 6.2a1.7 1.7 0 0 1 1.7-1.7h3.1l1.8 1.8h5.7A1.7 1.7 0 0 1 17 8v6.8a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 14.8z',
    valise: 'M3.5 7h13v9h-13zM7.5 7V4.5h5V7M7.5 7v9M12.5 7v9',
    bulle: 'M5.5 4h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9.5L6 16v-3h-.5A1.5 1.5 0 0 1 4 11.5v-6A1.5 1.5 0 0 1 5.5 4z',
    loupe: 'M13.5 8.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0zM12.2 12.2L16 16',
    cloche: 'M5 13.75V8.75a5 5 0 0 1 10 0v5l1.25 1.875H3.75zM8.125 17.5h3.75',
    'chevron-g': 'M12.5 4.5 7 10l5.5 5.5',
    'chevron-d': 'M7.5 4.5 13 10l-5.5 5.5',
    'chevron-b': 'M5 8l5 5 5-5',
    'chevron-h': 'M5 12l5-5 5 5',
    fleche: 'M4 10h12M11 5l5 5-5 5',
    'retour-and': 'M16 10H4M9 5l-5 5 5 5',
    partager: 'M10 2.8v9.4M6.6 6.2 10 2.8l3.4 3.4M7 9H5.5a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1H13',
    croix: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
    coche: 'M4.5 10.5l3.5 3.5 7.5-8',
    plus: 'M10 4.5v11M4.5 10h11',
    moins: 'M4.5 10h11',
    points: 'M5 10h.01M10 10h.01M15 10h.01',
    telephone: 'M5.2 3.5h2.3l1.2 3.2-1.6 1.1a8 8 0 0 0 4.1 4.1l1.1-1.6 3.2 1.2v2.3a1.5 1.5 0 0 1-1.6 1.5C8.6 14.9 5.1 11.4 3.7 5.1a1.5 1.5 0 0 1 1.5-1.6z',
    portable: 'M6.5 2.5h7a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9 15h2',
    carte: 'M3 5.5h14a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V6a.5.5 0 0 1 .5-.5zM2.5 8.5h15M5.5 12h3',
    recu: 'M5 2.8h10v14.4l-2-1.3-1.5 1.3-1.5-1.3-1.5 1.3L7 15.9l-2 1.3zM7.5 7h5M7.5 10h5',
    document: 'M5.5 3h6l3 3v11h-9zM11.5 3v3h3M8 10h4.5M8 13h4.5',
    stylo: 'M13.2 3.8l3 3-8.7 8.7-3.6.6.6-3.6zM11.4 5.6l3 3M3.5 17.5h13',
    trombone: 'M14.5 9l-5.3 5.3a3 3 0 0 1-4.2-4.2l6-6a2 2 0 0 1 2.8 2.8l-6 6a1 1 0 0 1-1.4-1.4L11.5 6.5',
    envoyer: 'M10 16V4.5M5 9.5l5-5 5 5',
    micro: 'M10 3a2.5 2.5 0 0 0-2.5 2.5v4a2.5 2.5 0 0 0 5 0v-4A2.5 2.5 0 0 0 10 3zM5 9.5a5 5 0 0 0 10 0M10 14.5V17',
    'micro-coupe': 'M10 3a2.5 2.5 0 0 0-2.5 2.5v4a2.5 2.5 0 0 0 5 0v-4A2.5 2.5 0 0 0 10 3zM5 9.5a5 5 0 0 0 10 0M10 14.5V17M3.5 3.5l13 13',
    'haut-parleur': 'M3.5 8h2.8L10 5v10l-3.7-3H3.5zM13 7.5a3.5 3.5 0 0 1 0 5M15.2 5.3a6.6 6.6 0 0 1 0 9.4',
    raccrocher: 'M2.8 11.6c4-3.6 10.4-3.6 14.4 0l-1.6 2.3-3-1v-1.9a8.5 8.5 0 0 0-5.2 0v1.9l-3 1z',
    camera: 'M3 7a1.5 1.5 0 0 1 1.5-1.5h2L8 4h4l1.5 1.5h2A1.5 1.5 0 0 1 17 7v7.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5zM12.8 10.5a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0z',
    image: 'M3.5 4h13v12h-13zM3.5 13l4-4 3.5 3.5 2-2 3.5 3.5M13 7.5h.01',
    scanner: 'M3.5 7V4.5a1 1 0 0 1 1-1H7M13 3.5h2.5a1 1 0 0 1 1 1V7M16.5 13v2.5a1 1 0 0 1-1 1H13M7 16.5H4.5a1 1 0 0 1-1-1V13M3.5 10h13',
    telecharger: 'M10 3v9M6.5 8.5 10 12l3.5-3.5M4 16h12',
    sortie: 'M11.5 4H16v4.5M16 4l-7 7M14 11.5V16H4V6h4.5',
    qr: 'M3.5 3.5h5v5h-5zM11.5 3.5h5v5h-5zM3.5 11.5h5v5h-5zM11.5 11.5h2v2h-2zM14.5 14.5h2v2h-2z',
    ticket: 'M3.5 6.5h13v2a1.5 1.5 0 0 0 0 3v2h-13v-2a1.5 1.5 0 0 0 0-3zM12 6.5v7',
    personne: 'M13 6.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM4 17a6 6 0 0 1 12 0',
    personnes: 'M10 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM2.5 16a5 5 0 0 1 10 0M13 4.3a2.5 2.5 0 0 1 0 4.4M14.5 11.5a5 5 0 0 1 3 4.5',
    bus: 'M4.5 3.5h11a1 1 0 0 1 1 1V14h-13V4.5a1 1 0 0 1 1-1zM3.5 9h13M6 14v2M14 14v2M6.5 11.5h.01M13.5 11.5h.01',
    lit: 'M2.5 5v11M2.5 12.5h15V16M17.5 12.5V10a2 2 0 0 0-2-2H9v4.5M7.4 10a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0z',
    calendrier: 'M4 5.5h12V16H4zM4 8.5h12M7 3.5v3M13 3.5v3',
    horloge: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM10 6.5V10l2.5 1.5',
    repere: 'M10 17s-5-4.8-5-8.5a5 5 0 0 1 10 0C15 12.2 10 17 10 17zM11.7 8.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0z',
    sac: 'M4.5 7h11l-.8 9.2a1 1 0 0 1-1 .8H6.3a1 1 0 0 1-1-.8zM7.5 7V5.5a2.5 2.5 0 0 1 5 0V7',
    cadenas: 'M5.5 9h9v7.5h-9zM7.5 9V6.5a2.5 2.5 0 0 1 5 0V9M10 12v2',
    cle: 'M9.5 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM8.6 10.9L16 3.5M13.5 6l2 2M11.6 7.9l1.5 1.5',
    oeil: OEIL,
    aide: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM8.2 8.2a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3M10 13.6h.01',
    info: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM10 9v4.5M10 6.5h.01',
    globe: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM3.5 10h13M10 3.5c1.8 1.8 2.7 4 2.7 6.5s-.9 4.7-2.7 6.5c-1.8-1.8-2.7-4-2.7-6.5S8.2 5.3 10 3.5z',
    arbre: 'M10 17v-6M10 11L6.5 8M10 11l3.5-3M6.5 8a2 2 0 1 1 0-.1M13.5 8a2 2 0 1 1 0-.1M10 5a2 2 0 1 1 0-.1',
    reglages: 'M3.5 6h8M14.5 6h2M3.5 14h2M8.5 14h8M13 4.2v3.6M7 12.2v3.6',
    rafraichir: 'M15.5 7.5A6 6 0 1 0 16 11M15.8 3.8v3.9h-3.9',
    'hors-ligne': 'M3 8a10 10 0 0 1 4.2-2.6M10.6 5.1A10 10 0 0 1 17 8M5.5 10.8a6.5 6.5 0 0 1 2.4-1.5M8 13.6a3 3 0 0 1 4 0M10 16.2h.01M3.5 3.5l13 13',
    wifi: 'M3 8a10 10 0 0 1 14 0M5.5 10.8a6.5 6.5 0 0 1 9 0M8 13.6a3 3 0 0 1 4 0M10 16.2h.01',
    effacer: 'M4 6h12M8 6V4.5h4V6M6 6l.8 10h6.4L14 6',
    deconnexion: 'M8 4H4.5v12H8M12.5 6.5 16 10l-3.5 3.5M16 10H8',
    epingle: 'M7.5 3.5h5l-.8 4.5 2.8 2.5v1.5h-9V10.5L8.3 8zM10 12v4.5',
    'effacer-touche': 'M7.2 4.5h9.3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H7.2L2.5 10zM9.8 7.8l4.4 4.4M14.2 7.8l-4.4 4.4',
    'points-v': 'M10 5h.01M10 10h.01M10 15h.01',
    /* Ajouts signalés en tête de fichier. */
    cercle: CERCLE,
    'oeil-barre': OEIL + 'M3.5 3.5l13 13',
    etoile: 'M10 3.2l2 4.3 4.6.6-3.4 3.2.9 4.6L10 13.6l-4.1 2.3.9-4.6-3.4-3.2 4.6-.6z',
} as const

export type NomPicto = keyof typeof TRACES
export const NOMS_PICTOS = Object.keys(TRACES) as NomPicto[]

/* Les points se lisent mieux avec un trait plus épais (g.js, ROND). */
const TRAIT_ROND: Partial<Record<NomPicto, number>> = { points: 2.6, 'points-v': 2.6 }

export interface PictoProps {
    name: NomPicto
    /** Côté en dp (20 par défaut, comme la maquette). */
    size?: number
    color?: string
    /** Plein : onglet actif, étoile cochée. */
    filled?: boolean
    /** Épaisseur dans la grille 20 (1,75 par défaut). */
    strokeWidth?: number
    style?: StyleProp<ViewStyle>
    /** Seulement si le picto porte seul un sens ; sinon il est masqué aux lecteurs d'écran. */
    accessibilityLabel?: string
}

export function Picto({ name, size = 20, color = couleurs.texte, filled = false, strokeWidth, style, accessibilityLabel }: PictoProps) {
    const trait = TRAIT_ROND[name] ?? strokeWidth ?? 1.75
    return (
        /* L'accessibilité est portée par la vue (le SVG ne la transmet pas sur le web). */
        <View
            style={[{ width: size, height: size }, style]}
            accessible={!!accessibilityLabel}
            accessibilityLabel={accessibilityLabel}
            accessibilityRole={accessibilityLabel ? 'image' : undefined}
            importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
            accessibilityElementsHidden={!accessibilityLabel}
        >
            <Svg width={size} height={size} viewBox="0 0 20 20">
                <Path
                    d={TRACES[name]}
                    fill={filled ? color : 'none'}
                    stroke={color}
                    strokeWidth={trait}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </Svg>
        </View>
    )
}

export default Picto
