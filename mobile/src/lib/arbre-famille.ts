/* Plan familial : lecture de l'arbre du client (affecté par l'équipe : trees.user_id) et sa mise en
   place à l'écran. Liens repris du site (frontend/lib/genealogy) : father_id / mother_id d'abord,
   sinon le rôle. Lecture seule : l'équipe construit l'arbre, le client le consulte. */

import { useCallback, useState } from 'react'
import { supabase } from '../config/supabase'
import { useAuth } from '../contexts/AuthContext'
import { aEnMemoire, avecMemoire, cleDuClient, etatMemorise } from './memoire'

export interface Personne {
    id: string
    first_name?: string | null
    last_name?: string | null
    relation_role?: string | null
    is_self?: boolean | null
    father_id?: string | null
    mother_id?: string | null
    birth_date?: string | null
    birth_place?: string | null
    death_date?: string | null
    death_place?: string | null
    notes?: string | null
    avatar_url?: string | null
}
export interface Arbre { id: string; name?: string | null }
interface Lecture { tree: Arbre | null; persons: Personne[] }

export function useArbreFamille(fraicheurMs = 60_000) {
    const { profile } = useAuth()
    const cle = cleDuClient(profile?.id, 'genealogie')
    const [lu, setLu] = useState<Lecture>(() => etatMemorise<Lecture | null>(cle, null) ?? { tree: null, persons: [] })
    const [chargement, setChargement] = useState(() => !aEnMemoire(cle))
    const [erreur, setErreur] = useState(false)

    const charger = useCallback(async () => {
        const id = profile?.id
        if (!id) { setChargement(false); return }
        const r = await avecMemoire<Lecture>(cle, async () => {
            /* Le plus récent : un client peut avoir deux arbres. Toute erreur lève : la mémoire garde l'arbre affiché. */
            const { data: arbres, error: e1 } = await supabase.from('trees').select('id, name').eq('user_id', id)
                .order('updated_at', { ascending: false }).limit(1)
            if (e1) throw new Error(e1.message)
            const a = arbres?.[0] as Arbre | undefined
            if (!a) return { tree: null, persons: [] }
            const { data: gens, error: e2 } = await supabase.from('persons').select('*').eq('tree_id', a.id)
            if (e2) throw new Error(e2.message)
            return { tree: a, persons: (gens ?? []) as Personne[] }
        }, v => setLu(v), { fraicheurMs })
        setErreur(!r.ok)
        setChargement(false)
    }, [cle, profile?.id, fraicheurMs])

    return { arbre: lu.tree, personnes: lu.persons, chargement, erreur, charger }
}

/* ── Liens de parenté ── */

const ROLES: Record<string, string> = {
    self: 'Vous', father: 'Père', mother: 'Mère',
    paternal_grandfather: 'Grand-père paternel', paternal_grandmother: 'Grand-mère paternelle',
    maternal_grandfather: 'Grand-père maternel', maternal_grandmother: 'Grand-mère maternelle',
    brother: 'Frère', sister: 'Sœur', sibling: 'Frère ou sœur',
    paternal_uncle: 'Oncle paternel', paternal_aunt: 'Tante paternelle',
    maternal_uncle: 'Oncle maternel', maternal_aunt: 'Tante maternelle',
    husband: 'Époux', wife: 'Épouse', fiance: 'Fiancé', fiancee: 'Fiancée',
    child: 'Enfant', ancestor: 'Ancêtre',
}
export function lienDe(role?: string | null): string {
    if (!role) return 'Membre de la famille'
    if (ROLES[role]) return ROLES[role]
    if (role.startsWith('sibling_of_')) return role.includes('grand') ? 'Fratrie d’un grand-parent' : 'Fratrie d’un arrière-grand-parent'
    if (role.startsWith('trisaieul')) return role.endsWith('_f') ? 'Arrière-arrière-grand-père' : 'Arrière-arrière-grand-mère'
    if (role.includes('_ggf_')) return 'Arrière-grand-père'
    if (role.includes('_ggm_')) return 'Arrière-grand-mère'
    return 'Membre de la famille'
}

/** Rôles du père et de la mère d'un rôle donné. */
export function rolesParents(role: string): [string, string] | null {
    if (role === 'self') return ['father', 'mother']
    if (role === 'father') return ['paternal_grandfather', 'paternal_grandmother']
    if (role === 'mother') return ['maternal_grandfather', 'maternal_grandmother']
    const gp = /^(paternal|maternal)_grand(father|mother)$/.exec(role)
    if (gp) { const n = gp[2] === 'father' ? 1 : 2; return [`${gp[1]}_ggf_${n}`, `${gp[1]}_ggm_${n}`] }
    const agp = /^(paternal|maternal)_(gg[fm])_([12])$/.exec(role)
    if (agp) { const r = `trisaieul_${agp[1]}_${agp[2]}${agp[3]}`; return [`${r}_f`, `${r}_m`] }
    return null
}

/** `titres[niveau]` : 0 = vous, 1 = parents… */
export const TITRES_NIVEAU = ['Vous', 'Vos parents', 'Vos grands-parents', 'Vos arrière-grands-parents', 'Générations plus anciennes']

/* ── Mise en place ── */

export interface Noeud {
    cle: string
    /** null : place connue, personne pas encore retrouvée. */
    personne: Personne | null
    lien: string
    /** 0 = vous, positif = ascendants, -1 = enfants. */
    niveau: number
    /** Centre de la colonne, en largeurs de colonne converties. */
    x: number
}
/** Racine : d'un enfant à l'un de ses parents. */
export interface Racine { cle: string; de: Noeud; vers: Noeud; niveau: number; connue: boolean }
/** `niveaux` : générations d'ascendants placées ; `autres` : personnes sans place dans l'arbre (liste seulement). */
export interface Plan { noeuds: Noeud[]; racines: Racine[]; largeur: number; vous: Noeud; niveaux: number; autres: Personne[] }

const estVous = (p: Personne) => !!p.is_self || p.relation_role === 'self'
const FRATRIE = ['brother', 'sister', 'sibling']
const CONJOINTS = ['husband', 'wife', 'fiance', 'fiancee']

/** Place chacun dans l'arbre ; `colonne` = largeur d'une personne. */
export function placer(personnes: Personne[], colonne: number): Plan {
    const parId = new Map(personnes.map(p => [p.id, p]))
    const parRole = new Map<string, Personne>()
    for (const p of personnes) if (p.relation_role && !parRole.has(p.relation_role)) parRole.set(p.relation_role, p)
    const vus = new Set<string>()
    const noeuds: Noeud[] = []
    const racines: Racine[] = []
    let colonneLibre = 0

    /* Ascendants : chaque personne au milieu de ses deux parents. Parents et grands-parents ont toujours
       leur place, même vide ; au-delà, seulement les couples dont l'un des deux est retrouvé. */
    const monter = (personne: Personne | null, role: string | null, cle: string, niveau: number): Noeud => {
        if (personne) vus.add(personne.id)
        const roles = role ? rolesParents(role) : null
        const trouver = (id: string | null | undefined, r: string | undefined) => {
            const p = (id ? parId.get(id) : undefined) ?? (r ? parRole.get(r) : undefined)
            return p && !vus.has(p.id) ? p : null
        }
        const pere = trouver(personne?.father_id, roles?.[0])
        const mere = trouver(personne?.mother_id, roles?.[1])
        const n: Noeud = { cle, personne, lien: lienDe(role ?? personne?.relation_role), niveau, x: 0 }
        if (pere || mere || niveau < 2) {
            const p = monter(pere, roles?.[0] ?? pere?.relation_role ?? null, `${cle}p`, niveau + 1)
            const m = monter(mere, roles?.[1] ?? mere?.relation_role ?? null, `${cle}m`, niveau + 1)
            n.x = (p.x + m.x) / 2
            for (const parent of [p, m]) racines.push({ cle: `${cle}>${parent.cle}`, de: n, vers: parent, niveau, connue: !!parent.personne })
        } else {
            n.x = (colonneLibre + 0.5) * colonne
            colonneLibre += 1
        }
        noeuds.push(n)
        return n
    }
    const vous = monter(personnes.find(estVous) ?? null, 'self', 'v', 0)

    /* Autour de vous : fratrie à gauche, conjoint à droite, enfants au-dessus, de part et d'autre de l'arbre. */
    const reste = () => personnes.filter(p => !vus.has(p.id))
    const memesParents = (p: Personne) => {
        const moi = vous.personne
        return !!moi && ((!!p.father_id && p.father_id === moi.father_id) || (!!p.mother_id && p.mother_id === moi.mother_id))
    }
    const parAge = (a: Personne, b: Personne) => (a.birth_date || '9').localeCompare(b.birth_date || '9')
    const poser = (p: Personne, niveau: number, x: number): Noeud => {
        vus.add(p.id)
        const n: Noeud = { cle: p.id, personne: p, lien: lienDe(p.relation_role), niveau, x }
        noeuds.push(n)
        return n
    }
    const parents = noeuds.filter(n => n.niveau === 1).sort((a, b) => a.x - b.x)
    reste().filter(p => FRATRIE.includes(p.relation_role ?? '') || memesParents(p)).sort(parAge).forEach((p, i) => {
        const n = poser(p, 0, vous.x - (i + 1) * colonne)
        /* Demi-frère, demi-sœur : la racine va au seul parent commun ; sinon elle rejoint la vôtre. */
        const moi = vous.personne
        const seul = moi && p.father_id && p.mother_id && (p.father_id === moi.father_id) !== (p.mother_id === moi.mother_id)
            ? parents[p.father_id === moi.father_id ? 0 : 1] : null
        racines.push({ cle: `${n.cle}>v`, de: n, vers: seul ?? vous, niveau: 0, connue: true })
    })
    reste().filter(p => CONJOINTS.includes(p.relation_role ?? '')).forEach((p, i) => poser(p, 0, vous.x + (i + 1) * colonne))
    const idVous = vous.personne?.id
    const enfants = reste().filter(p => p.relation_role === 'child' || (!!idVous && (p.father_id === idVous || p.mother_id === idVous))).sort(parAge)
    const aGauche = Math.floor(enfants.length / 2)
    enfants.forEach((p, i) => {
        const n = poser(p, -1, vous.x + (i < aGauche ? i - aGauche : i - aGauche + 1) * colonne + (i < aGauche ? -0.35 : 0.35) * colonne)
        racines.push({ cle: `${n.cle}>v`, de: n, vers: vous, niveau: -1, connue: true })
    })

    const haut = Math.max(...noeuds.map(n => n.niveau))
    const gauche = Math.min(...noeuds.map(n => n.x)) - colonne / 2
    for (const n of noeuds) n.x -= gauche
    return {
        noeuds, racines, vous, niveaux: haut,
        largeur: Math.max(...noeuds.map(n => n.x)) + colonne / 2,
        autres: reste(),
    }
}

/** Personnes retrouvées, vous non compris. */
export const compterRetrouvees = (personnes: Personne[]) => personnes.filter(p => !estVous(p) && (p.first_name || p.last_name)).length
export const nomDe = (p: Personne) => `${p.first_name || ''} ${p.last_name || ''}`.trim()
