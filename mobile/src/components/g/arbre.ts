/* L'arbre de l'accueil : celui de l'emblème (racines, tronc, branches, feuilles en goutte), dessiné
   pour pousser. Chaque membre est une ligne centrale et une largeur ; `dessiner` en rend le contour
   à une croissance donnée, sur le fil d'affichage, et la pointe s'affine toujours.
   Repère : le pied de l'arbre est à l'origine, x vers la droite, y vers le bas (branches en y négatif),
   largeur de référence 384. */

type Point = readonly [x: number, y: number]
interface Trace { points: readonly Point[]; largeurs: readonly number[]; debut: number; duree: number }
/** Membre échantillonné : x, y, normale x, normale y, demi-largeur, dans l'ordre, `N + 1` fois. */
export interface Membre { m: number[]; debut: number; duree: number }

const N = 14

const spline = (a: number, b: number, c: number, d: number, t: number) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)

function echantillonner({ points, largeurs, debut, duree }: Trace): Membre {
    const fin = points.length - 1
    const lire = (u: number): [number, number, number] => {
        const i = Math.min(fin - 1, Math.floor(u * fin))
        const t = u * fin - i
        const p = (k: number) => points[Math.max(0, Math.min(fin, k))]
        const x = spline(p(i - 1)[0], p(i)[0], p(i + 1)[0], p(i + 2)[0], t)
        const y = spline(p(i - 1)[1], p(i)[1], p(i + 1)[1], p(i + 2)[1], t)
        return [x, y, largeurs[i] + (largeurs[i + 1] - largeurs[i]) * t]
    }
    const m: number[] = []
    for (let i = 0; i <= N; i++) {
        const u = i / N
        const [x, y, l] = lire(u)
        const [x0, y0] = lire(Math.max(0, u - 0.01))
        const [x1, y1] = lire(Math.min(1, u + 0.01))
        const n = Math.hypot(x1 - x0, y1 - y0) || 1
        m.push(x, y, -(y1 - y0) / n, (x1 - x0) / n, l / 2)
    }
    return { m, debut, duree }
}

/** Avancement d'un membre (0 à 1,25 : au-delà de 1, la pointe finit de prendre son épaisseur). */
export function pousse(membre: Membre, g: number) {
    'worklet'
    const t = Math.max(0, Math.min(1, (g - membre.debut) / membre.duree))
    return (1 - (1 - t) * (1 - t)) * 1.25
}

/** Contour SVG de tous les membres à la croissance `g` (0 à 1), pied posé en (ox, oy), échelle `k`. */
export function dessiner(membres: Membre[], g: number, ox: number, oy: number, k: number) {
    'worklet'
    let d = ''
    const r = (v: number) => Math.round(v * 10) / 10
    for (const membre of membres) {
        const a = pousse(membre, g)
        if (a <= 0.02) continue
        const m = membre.m
        const bout = Math.min(1, a) * N
        const gauche: number[] = []
        const droite: number[] = []
        let px = 0
        let py = 0
        for (let i = 0; i <= Math.ceil(bout); i++) {
            // Dernier point : entre deux échantillons, là où en est la pousse.
            const u = Math.min(i, bout)
            const j = Math.min(N - 1, Math.floor(u))
            const f = u - j
            const v = (c: number) => m[j * 5 + c] + (m[(j + 1) * 5 + c] - m[j * 5 + c]) * f
            const l = v(4) * Math.min(1, (a - u / N) / 0.25)
            px = v(0)
            py = v(1)
            gauche.push(r(ox + (px + v(2) * l) * k), r(oy + (py + v(3) * l) * k))
            droite.push(r(ox + (px - v(2) * l) * k), r(oy + (py - v(3) * l) * k))
        }
        const fin = gauche.length - 2
        d += `M${gauche[0]} ${gauche[1]}`
        for (let i = 2; i < fin; i += 2) d += `Q${gauche[i]} ${gauche[i + 1]} ${r((gauche[i] + gauche[i + 2]) / 2)} ${r((gauche[i + 1] + gauche[i + 3]) / 2)}`
        // Bout arrondi : la courbe passe un peu au-delà du dernier point.
        const bx = (gauche[fin] + droite[fin]) / 2
        const by = (gauche[fin + 1] + droite[fin + 1]) / 2
        const nx = gauche[fin + 1] - by
        const ny = bx - gauche[fin]
        d += `L${gauche[fin]} ${gauche[fin + 1]}Q${r(bx + nx * 1.6)} ${r(by + ny * 1.6)} ${droite[fin]} ${droite[fin + 1]}`
        for (let i = fin - 2; i > 0; i -= 2) d += `Q${droite[i]} ${droite[i + 1]} ${r((droite[i] + droite[i - 2]) / 2)} ${r((droite[i + 1] + droite[i - 1]) / 2)}`
        d += `L${droite[0]} ${droite[1]}Z`
    }
    return d || 'M0 0'
}

/** Sève : un trait par membre, qui remonte de la pointe (s = 0) au pied (s = 1). */
export function seve(membres: Membre[], s: number, trait: number, ox: number, oy: number, k: number) {
    'worklet'
    let d = ''
    const r = (v: number) => Math.round(v * 10) / 10
    for (let rang = 0; rang < membres.length; rang++) {
        const m = membres[rang].m
        const tete = 1 - Math.max(0, Math.min(1, (s - rang * 0.03) / 0.8)) * (1 + trait)
        const de = Math.max(0, tete) * N
        const a = Math.min(1, tete + trait) * N
        if (a - de < 0.05) continue
        const point = (u: number) => {
            const j = Math.min(N - 1, Math.floor(u))
            const v = (c: number) => m[j * 5 + c] + (m[(j + 1) * 5 + c] - m[j * 5 + c]) * (u - j)
            return `${r(ox + v(0) * k)} ${r(oy + v(1) * k)}`
        }
        d += `M${point(de)}`
        for (let i = Math.floor(de) + 1; i < a; i++) d += `L${point(i)}`
        d += `L${point(a)}`
    }
    return d || 'M0 0'
}

export const membre = (points: Point[], largeurs: number[], debut: number, duree: number): Membre => echantillonner({ points, largeurs, debut, duree })
const t = membre

export const RACINES: Membre[] = [
    t([[0, -4], [-62, 26], [-142, 30], [-236, 66]], [44, 26, 16, 6], 0, 0.7),
    t([[0, -4], [64, 28], [140, 42], [236, 58]], [44, 26, 16, 6], 0.04, 0.7),
    t([[-4, 0], [-52, 68], [-116, 112], [-172, 190]], [36, 22, 13, 4], 0.08, 0.72),
    t([[4, 0], [56, 74], [112, 126], [182, 168]], [36, 22, 13, 4], 0.05, 0.75),
    t([[-2, 2], [-28, 90], [-68, 168], [-92, 262]], [34, 22, 13, 4], 0.12, 0.78),
    t([[3, 2], [36, 96], [62, 178], [112, 250]], [34, 22, 13, 4], 0.1, 0.8),
    t([[0, 2], [5, 100], [-9, 196], [12, 300]], [36, 22, 12, 4], 0.14, 0.86),
    // Radicelles, nées sur les grandes.
    t([[-128, 28], [-160, 52], [-206, 100]], [11, 7, 3], 0.5, 0.45),
    t([[-86, 88], [-132, 92], [-198, 132]], [12, 7, 3], 0.5, 0.45),
    t([[-48, 130], [-80, 154], [-102, 194]], [11, 7, 3], 0.55, 0.45),
    t([[-7, 184], [-34, 226], [-38, 286]], [10, 6, 3], 0.62, 0.38),
    t([[1, 140], [30, 190], [38, 262]], [11, 7, 3], 0.55, 0.42),
    t([[50, 148], [98, 172], [146, 226]], [11, 7, 3], 0.52, 0.45),
    t([[84, 102], [132, 116], [204, 108]], [12, 7, 3], 0.48, 0.45),
    t([[124, 40], [160, 68], [208, 86]], [11, 7, 3], 0.5, 0.42),
]

/* Branches : le tronc est là dès la pousse, les charpentières partent en éventail, les rameaux ensuite. */
const CHARPENTE: [Point[], number[], number][] = [
    [[[0, -138], [-40, -184], [-94, -200], [-152, -188]], [24, 20, 13, 5], 0.16],
    [[[0, -138], [42, -188], [98, -206], [154, -192]], [24, 20, 13, 5], 0.14],
    [[[-2, -148], [-32, -214], [-80, -254], [-134, -268]], [26, 18, 11, 4], 0.22],
    [[[2, -148], [36, -218], [84, -260], [140, -272]], [26, 18, 11, 4], 0.2],
    [[[-1, -152], [-15, -230], [-42, -288], [-68, -334]], [26, 17, 10, 4], 0.28],
    [[[1, -152], [19, -236], [48, -294], [66, -338]], [26, 17, 10, 4], 0.26],
    [[[0, -152], [4, -240], [-5, -308], [2, -360]], [24, 15, 9, 4], 0.3],
    [[[-66, -196], [-100, -226], [-150, -232]], [12, 8, 3], 0.45],
    [[[74, -201], [112, -234], [158, -236]], [12, 8, 3], 0.43],
    [[[-60, -240], [-76, -282], [-108, -312]], [11, 7, 3], 0.5],
    [[[64, -246], [82, -288], [112, -318]], [11, 7, 3], 0.48],
]
export const BRANCHES: Membre[] = [
    t([[0, 6], [-4, -52], [3, -104], [0, -156]], [66, 38, 30, 34], -1, 0.5),
    ...CHARPENTE.map(([p, l, debut]) => t(p, l, debut, 0.5)),
]

export interface Feuille {
    /** Point d'attache et direction (radians, 0 = vers le haut). */
    x: number; y: number; angle: number
    taille: number
    /** Croissance de l'arbre à laquelle elle s'ouvre. */
    seuil: number
    fonce: boolean
    phase: number
}

/** Feuilles réparties le long de chaque branche, en alternance, plus une à la pointe. */
export const FEUILLES: Feuille[] = CHARPENTE.flatMap(([points, largeurs, debut], b) => {
    const { m } = echantillonner({ points, largeurs, debut, duree: 0.5 })
    const places = points.length > 3 ? [0.55, 0.7, 0.85, 1] : [0.7, 1]
    return places.map((s, i) => {
        const j = Math.round(s * N) * 5
        // Direction de la branche (perpendiculaire à sa normale), ouverte d'un côté puis de l'autre.
        const axe = Math.atan2(m[j + 3], m[j + 2])
        const cote = i % 2 ? 1 : -1
        return {
            x: m[j], y: m[j + 1],
            angle: axe + (s === 1 ? 0 : cote * 0.85),
            taille: 34 + ((b * 7 + i * 5) % 4) * 4,
            seuil: debut + 0.5 * (s * 0.62) + 0.1,
            fonce: (b + i) % 3 === 0,
            phase: b * 1.7 + i * 0.9,
        }
    })
})

/** Goutte à pointe de l'emblème, dans un carré de 100, attache en bas au centre. */
export const TRACE_FEUILLE = 'M50 2C73 25 86 47 82 68C78 88 64 98 50 98C36 98 22 88 18 68C14 47 27 25 50 2Z'
