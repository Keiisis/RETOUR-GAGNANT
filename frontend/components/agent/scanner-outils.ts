// ══════════════════════════════════════════════════════════════
//  Scanner terrain : logique pure (sans React, testée dans vitest).
//
//  Trois contrôles, une seule interface :
//   • « entree »  : billet d'événement   → /api/events/[id]/validate
//   • « montee »  : pass de navette      → /api/agent/sejours/valider
//   • « accueil » : arrivée au logement  → /api/agent/sejours/arrivees
//  La décision est toujours SERVEUR ; ici on ne fait que traduire la
//  réponse en verdict lisible à un mètre.
// ══════════════════════════════════════════════════════════════

export type ModeScan = 'entree' | 'montee' | 'accueil'

export type Cible =
    | { type: 'evenement'; id: string; titre: string; heure: string }
    | {
        type: 'navette'; evenement_id: string; evenement_titre: string
        navette_id: string; circuit: string; depart_id: string | null; heure: string; sens: string
    }
    | { type: 'accueil'; evenement_id: string; evenement_titre: string; heure: string }

export const modeDeCible = (c: Cible): ModeScan =>
    c.type === 'evenement' ? 'entree' : c.type === 'navette' ? 'montee' : 'accueil'

/** Même cible (pour retrouver la cible mémorisée parmi celles du jour). */
export function memeCible(a: Cible, b: Cible): boolean {
    if (a.type !== b.type) return false
    if (a.type === 'evenement' && b.type === 'evenement') return a.id === b.id
    if (a.type === 'navette' && b.type === 'navette') return a.navette_id === b.navette_id && a.depart_id === b.depart_id
    if (a.type === 'accueil' && b.type === 'accueil') return a.evenement_id === b.evenement_id
    return false
}

/**
 * Cible proposée par défaut : la première dont l'heure (heure du Bénin,
 * « HH:MM ») n'est pas passée, sinon la dernière de la journée. Comme
 * prochainDepart (lib/sejours) ; l'accueil logement n'est jamais choisi
 * d'office (il se choisit à la main ou depuis l'écran Séjours).
 */
export function cibleParDefaut(cibles: Cible[], maintenant: string): Cible | null {
    const datees = cibles.filter(c => c.type !== 'accueil').sort((a, b) => a.heure.localeCompare(b.heure))
    return datees.find(c => c.heure >= maintenant) ?? datees[datees.length - 1] ?? cibles[0] ?? null
}

/** URL de validation de la cible. */
export function urlValidation(c: Cible): string {
    if (c.type === 'evenement') return `/api/events/${encodeURIComponent(c.id)}/validate`
    if (c.type === 'navette') {
        const depart = c.depart_id ? `&depart_id=${encodeURIComponent(c.depart_id)}` : ''
        return `/api/agent/sejours/valider?evenement_id=${encodeURIComponent(c.evenement_id)}&navette_id=${encodeURIComponent(c.navette_id)}${depart}`
    }
    return `/api/agent/sejours/arrivees?evenement_id=${encodeURIComponent(c.evenement_id)}`
}

/** Extrait le code depuis un QR signé (JSON des billets) ou accepte un code brut. */
export function extraireCode(brut: string): string {
    const v = (brut || '').trim()
    if (!v) return ''
    if (v.startsWith('{')) {
        try {
            const o = JSON.parse(v) as { ticket_code?: string }
            if (o.ticket_code) return String(o.ticket_code).trim()
        } catch { /* pas du JSON : on prend tel quel */ }
    }
    return v.toUpperCase()
}

// ─── Verdict ──────────────────────────────────────────────────

/** Fiche d'une réservation à l'accueil (sans montant). */
export interface FicheAccueil {
    nom: string
    code: string
    statut: string
    personnes: number
    telephone: string
    logement: string
    unite: string
    date_arrivee: string | null
    date_depart: string | null
    journees: string[]
    trajets: string[]
}

export type EtatVerdict = 'ok' | 'deja' | 'refus' | 'confirmer' | 'reseau'

export interface Verdict {
    etat: EtatVerdict
    /** Mot énorme : VALIDE, DÉJÀ MONTÉ, REFUSÉ… */
    titre: string
    nom: string
    /** Passager 2 / 4, VIP, 3 personnes… */
    ligne: string
    /** Raison du refus, premier scan, message serveur. */
    detail: string
    avertissement: string
    code: string
    fiche: FicheAccueil | null
}

const TITRES: Record<ModeScan, { ok: string; deja: string }> = {
    entree: { ok: 'VALIDE', deja: 'DÉJÀ SCANNÉ' },
    montee: { ok: 'VALIDE', deja: 'DÉJÀ MONTÉ' },
    accueil: { ok: 'ARRIVÉE ENREGISTRÉE', deja: 'DÉJÀ ARRIVÉ' },
}

/** « le 4 déc. à 15:40 par Awa » : premier scan, heure du Bénin. */
export function premierScan(p: { le?: string | null; par?: string | null } | null | undefined): string {
    if (!p?.le) return ''
    const d = new Date(p.le)
    if (Number.isNaN(d.getTime())) return ''
    const jour = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Porto-Novo' })
    const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
    return `Premier scan le ${jour} à ${heure}${p.par ? ` par ${p.par}` : ''}.`
}

const personnes = (n: number) => `${n} ${n > 1 ? 'personnes' : 'personne'}`

type Corps = Record<string, unknown>
const texte = (v: unknown) => (typeof v === 'string' ? v : '')
const nombre = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Réponse HTTP de la route de validation → verdict affiché. */
export function lireReponse(mode: ModeScan, statut: number, corps: Corps, code: string, enregistrement = false): Verdict {
    const fiche = (corps.fiche && typeof corps.fiche === 'object' ? corps.fiche : null) as FicheAccueil | null
    const base: Verdict = {
        etat: 'refus', titre: 'REFUSÉ', nom: fiche?.nom ?? '', ligne: '', detail: '', avertissement: texte(corps.avertissement), code, fiche,
    }

    if (statut >= 200 && statut < 300 && corps.valid === true) {
        if (mode === 'accueil' && !enregistrement) {
            return { ...base, etat: 'confirmer', titre: 'À ACCUEILLIR', ligne: fiche ? personnes(fiche.personnes) : '' }
        }
        if (mode === 'montee') {
            return {
                ...base, etat: 'ok', titre: TITRES.montee.ok,
                nom: texte(corps.nom), ligne: `Passager ${nombre(corps.passager)} / ${nombre(corps.personnes)}`,
                detail: '',
            }
        }
        if (mode === 'accueil') {
            const n = nombre(corps.personnes)
            return { ...base, etat: 'ok', titre: TITRES.accueil.ok, ligne: fiche ? `${n} / ${personnes(fiche.personnes)}` : '' }
        }
        const ticket = (corps.ticket ?? {}) as Corps
        const inscrit = (Array.isArray(ticket.event_registrations) ? ticket.event_registrations[0] : ticket.event_registrations) as Corps | undefined
        const vip = texte(inscrit?.ticket_type ?? ticket.ticket_type) === 'vip'
        return { ...base, etat: 'ok', titre: TITRES.entree.ok, nom: texte(inscrit?.full_name), ligne: vip ? 'Billet VIP' : 'Billet standard' }
    }

    if (corps.already_used === true) {
        const premier = corps.premier as { le?: string; par?: string } | null | undefined
        return {
            ...base, etat: 'deja', titre: TITRES[mode].deja,
            nom: base.nom || texte(corps.nom),
            ligne: mode === 'montee' && corps.passager ? `Passager ${nombre(corps.passager)} / ${nombre(corps.personnes)}` : '',
            detail: premierScan(premier) || texte(corps.error),
        }
    }

    if (statut === 401) return { ...base, detail: 'Session expirée : reconnectez-vous.' }
    return { ...base, detail: texte(corps.error) || `Erreur ${statut}` }
}

/** Réseau coupé ou réponse trop lente : RIEN n'est validé (décision de Kevin). */
export function verdictReseau(code: string): Verdict {
    return {
        etat: 'reseau', titre: 'PAS DE RÉSEAU', nom: '', ligne: '',
        detail: 'Rien n’a été validé. Réessayez quand le réseau revient.', avertissement: '', code, fiche: null,
    }
}

// ─── Contacts ─────────────────────────────────────────────────

/** Lien d'appel : chiffres et « + » seulement. */
export const lienAppel = (tel: string) => `tel:${tel.replace(/[^\d+]/g, '')}`

/**
 * Lien WhatsApp (wa.me attend l'indicatif sans « + » ni « 00 »). Un numéro
 * local sans indicatif est supposé béninois (229).
 */
export function lienWhatsApp(tel: string): string | null {
    const brut = tel.trim()
    let chiffres = brut.replace(/\D/g, '')
    if (!chiffres) return null
    if (brut.startsWith('00')) chiffres = chiffres.slice(2)
    else if (!brut.startsWith('+') && chiffres.length <= 10) chiffres = `229${chiffres}`
    return chiffres.length >= 8 ? `https://wa.me/${chiffres}` : null
}

/** Recherche dans une liste terrain : nom ou code, sans accents ni casse. */
export function correspond(recherche: string, ...champs: (string | null | undefined)[]): boolean {
    const norme = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    const q = norme(recherche.trim())
    return !q || champs.some(c => !!c && norme(c).includes(q))
}

export const CLE_CIBLE = 'rgb-scanner-cible'
