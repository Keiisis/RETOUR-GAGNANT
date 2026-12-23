/* Gestes des pictos : t va de 0 à 1 (temps linéaire), k convertit une unité de la grille 24 en dp.
   Chaque geste part de la position de repos et y revient exactement : aucune valeur à remettre. */

export type Geste =
    | 'porte' | 'bond' | 'leve' | 'saut' | 'cherche' | 'sonne' | 'battant' | 'gauche' | 'droite' | 'haut' | 'bas'
    | 'diagonale' | 'quart' | 'vibre' | 'onde' | 'ecrit' | 'griffonne' | 'balance' | 'rabat' | 'bat' | 'monte'
    | 'balaie' | 'arrive' | 'roule' | 'tour' | 'tombe' | 'cligne' | 'pivote' | 'glisse' | 'couvercle' | 'pousse'

export const DUREES: Partial<Record<Geste, number>> = {
    porte: 620, sonne: 720, battant: 720, cherche: 560, tour: 620, pivote: 700, balaie: 680, tombe: 520,
    gauche: 320, droite: 360, haut: 360, bas: 360, diagonale: 360, quart: 340, pousse: 560, saut: 380, ecrit: 420, cligne: 260, balance: 560, vibre: 420,
}

const TOUR = Math.PI * 2

/** Aller-retour doux : 0 → 1 → 0. */
function arche(t: number) { 'worklet'; return Math.sin(Math.PI * t) }
/** Départ vif, arrivée lente. */
function sortie(t: number) { 'worklet'; return 1 - Math.pow(1 - t, 3) }
/** Oscillation qui s'éteint. */
function amorti(t: number, tours: number) { 'worklet'; return Math.sin(TOUR * tours * t) * Math.pow(1 - t, 1.5) }

/** Une flèche part dans sa direction, disparaît, puis revient de l'autre côté. */
function vol(t: number, dx: number, dy: number, k: number) {
    'worklet'
    const parti = t < 0.45
    const d = parti ? sortie(t / 0.45) * 7 : -7 * (1 - sortie((t - 0.45) / 0.55))
    const o = parti ? 1 - t / 0.45 : Math.min(1, (t - 0.45) / 0.3)
    return { opacity: o, transform: [{ translateX: dx * d * k }, { translateY: dy * d * k }] }
}

export function mouvementGeste(g: Geste | undefined, t: number, k: number) {
    'worklet'
    if (!g || t >= 1) return { opacity: 1, transform: [] }
    switch (g) {
        case 'porte': return { opacity: 1, transform: [{ scaleX: 1 - 0.72 * Math.min(1, arche(t) * 1.25) }] }
        case 'bond': return { opacity: 1, transform: [{ scale: t < 0.3 ? 1 - 0.45 * sortie(t / 0.3) : 0.55 + 0.45 * sortie((t - 0.3) / 0.7) + 0.24 * arche((t - 0.3) / 0.7) }] }
        case 'leve': return { opacity: 1, transform: [{ translateY: -2.4 * arche(t) * k }] }
        case 'saut': return { opacity: 1, transform: [{ translateY: -3 * arche(t) * k }] }
        case 'cherche': return { opacity: 1, transform: [{ translateX: 2.6 * Math.sin(TOUR * t) * k }, { translateY: 2.6 * (Math.cos(TOUR * t) - 1) * k }] }
        case 'sonne': return { opacity: 1, transform: [{ rotate: `${18 * amorti(t, 2.5)}deg` }] }
        case 'battant': return { opacity: 1, transform: [{ translateX: -2.6 * amorti(t, 2.5) * k }] }
        case 'gauche': return vol(t, -1, 0, k)
        case 'droite': return vol(t, 1, 0, k)
        case 'haut': return vol(t, 0, -1, k)
        case 'bas': return vol(t, 0, 1, k)
        case 'diagonale': return vol(t, 0.75, -0.75, k)
        case 'quart': return { opacity: 1, transform: [{ rotate: `${90 * sortie(t)}deg` }] }
        case 'vibre': return { opacity: 1, transform: [{ rotate: `${11 * amorti(t, 4)}deg` }] }
        case 'onde': return { opacity: Math.min(1, t * 1.6), transform: [{ scale: 0.82 + 0.18 * sortie(t) }] }
        case 'ecrit': return { opacity: 1, transform: [{ scaleX: Math.max(0.02, sortie(t)) }] }
        case 'griffonne': return { opacity: 1, transform: [{ translateX: 2.2 * arche(t) * k }, { rotate: `${5 * amorti(t, 3)}deg` }] }
        case 'balance': return { opacity: 1, transform: [{ rotate: `${13 * amorti(t, 1.5)}deg` }] }
        case 'rabat': return { opacity: 1, transform: [{ scaleY: 1 - 1.7 * Math.min(1, arche(t) * 1.15) }] }
        case 'bat': return { opacity: 1 - 0.55 * arche(t), transform: [{ scale: 1 + 0.1 * arche(t) }] }
        case 'monte': return { opacity: Math.min(1, t * 2), transform: [{ translateY: 4 * (1 - sortie(t)) * k }] }
        case 'balaie': return { opacity: 1, transform: [{ translateY: -5 * Math.sin(TOUR * t) * k }] }
        case 'arrive': return { opacity: 1, transform: [{ translateX: 2.4 * arche(t) * k }] }
        case 'glisse': return { opacity: 1, transform: [{ translateX: -4 * arche(t) * k }] }
        case 'roule': return { opacity: 1, transform: [{ translateX: 2.6 * Math.sin(TOUR * t) * (1 - t) * k }, { translateY: -0.7 * Math.abs(Math.sin(TOUR * 2 * t)) * k }] }
        case 'tour': return { opacity: 1, transform: [{ rotate: `${360 * sortie(t)}deg` }] }
        case 'tombe': return { opacity: 1, transform: [{ translateY: (t < 0.35 ? -4 * sortie(t / 0.35) : -4 * Math.abs(Math.cos(((t - 0.35) / 0.65) * Math.PI * 1.5)) * (1 - (t - 0.35) / 0.65)) * k }] }
        case 'cligne': return { opacity: 1, transform: [{ scaleY: 1 - 0.9 * arche(t) }] }
        case 'pivote': return { opacity: 1, transform: [{ scaleX: Math.max(0.06, Math.abs(Math.cos(TOUR * t))) }] }
        case 'pousse': return { opacity: 1, transform: [{ scaleY: Math.max(0.04, sortie(t)) }] }
        case 'couvercle': return { opacity: 1, transform: [{ translateY: -1.6 * arche(t) * k }, { rotate: `${-16 * arche(t)}deg` }] }
    }
}
