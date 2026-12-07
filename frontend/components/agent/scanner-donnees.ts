// ══════════════════════════════════════════════════════════════
//  Scanner terrain : lectures (routes API existantes, aucune nouvelle).
//
//  • cibles du jour : événements (/api/events?admin=true) et séjours
//    (/api/agent/sejours) dont les dates couvrent aujourd'hui, heure du
//    Bénin ;
//  • données d'une cible : la liste des personnes et le compteur
//    « 32 / 54 montés » (inscrits + billets, passagers + montées,
//    attendus + arrivées).
// ══════════════════════════════════════════════════════════════
import {
    arriveesDuJour, decalerDate, departsCircuit, estActive, joursCircuit, joursDepart, listePassagers, LIBELLES_SENS, LIBELLES_STATUT,
    periodeLocation, placesPayees, jourBenin,
    type ArriveeConsignee, type CatalogueInterne, type SejourEvenement, type SejourReservation,
} from '@/lib/sejours'
import type { Cible } from './scanner-outils'

export interface OffreSejour { catalogue: CatalogueInterne; reservations: SejourReservation[] }

export type EtatPersonne = 'fait' | 'partiel' | 'attendu' | 'bloque'

export interface PersonneListe {
    id: string
    nom: string
    code: string
    telephone: string
    etat: EtatPersonne
    /** « 2 / 3 à bord », « Arrivé à 15:40 · Awa », « Paiement en attente »… */
    detail: string
    /** VIP, logement et unité… */
    sous: string
}

export interface DonneesCible {
    personnes: PersonneListe[]
    faits: number
    total: number
    /** « entrés », « montés », « arrivés » */
    unite: string
}

async function lire<T>(url: string): Promise<T> {
    const r = await fetch(url, { cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error((j as { error?: string }).error || `HTTP ${r.status}`)
    return j as T
}

const heureBj = (iso: string) =>
    new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })

export const chargerOffre = async (evenementId: string): Promise<OffreSejour> =>
    (await lire<{ offre: OffreSejour }>(`/api/agent/sejours?evenement_id=${encodeURIComponent(evenementId)}`)).offre

/** Cibles d'un séjour pour ce jour : départs (ou circuits sans départ) qui roulent, puis l'accueil logement. */
export function ciblesSejour(offre: OffreSejour, jour: string): Cible[] {
    const ev = offre.catalogue.evenement
    const titre = ev.titre || ev.slug
    const cibles: Cible[] = []
    for (const n of offre.catalogue.navettes.filter(x => x.actif)) {
        if (!joursCircuit(n, ev, offre.catalogue.departs).includes(jour)) continue
        const departs = departsCircuit(offre.catalogue.departs, n.id).filter(d => joursDepart(d, n, ev).includes(jour))
        if (!departs.length) {
            cibles.push({ type: 'navette', evenement_id: ev.id, evenement_titre: titre, navette_id: n.id, circuit: n.circuit, depart_id: null, heure: '', sens: '' })
        }
        for (const d of departs) {
            cibles.push({
                type: 'navette', evenement_id: ev.id, evenement_titre: titre, navette_id: n.id, circuit: n.circuit,
                depart_id: d.id, heure: d.heure, sens: LIBELLES_SENS[d.sens],
            })
        }
    }
    cibles.push({ type: 'accueil', evenement_id: ev.id, evenement_titre: titre, heure: '' })
    return cibles
}

/** Le séjour concerne-t-il ce jour (la veille comprise, pour les arrivées en avance) ? */
function sejourDuJour(ev: SejourEvenement, jour: string): boolean {
    const p = periodeLocation(ev)
    const debut = [ev.date_debut, p.debut].sort()[0]
    const fin = [ev.date_fin, p.fin].sort().slice(-1)[0]
    return !!debut && !!fin && decalerDate(debut, -1) <= jour && jour <= fin
}

/**
 * Cibles du jour. `filtre` : écran Séjours (séjours seulement) ou scanner
 * général. `offres` : offres déjà chargées par l'écran appelant.
 */
export async function chargerCibles(
    jour: string,
    filtre: 'tout' | 'sejours',
    offres: Map<string, OffreSejour> = new Map(),
): Promise<{ cibles: Cible[]; offres: Map<string, OffreSejour> }> {
    const [evts, sejours] = await Promise.all([
        filtre === 'tout'
            ? lire<{ events: { id: string; title: string; start_date: string; end_date?: string | null; status: string }[] }>('/api/events?admin=true')
            : Promise.resolve({ events: [] }),
        lire<{ evenements: SejourEvenement[] }>('/api/agent/sejours'),
    ])

    const cibles: Cible[] = evts.events
        .filter(e => e.status !== 'cancelled' && e.start_date)
        .filter(e => jourBenin(new Date(e.start_date)) <= jour && jour <= jourBenin(new Date(e.end_date || e.start_date)))
        .map(e => ({ type: 'evenement' as const, id: e.id, titre: e.title, heure: heureBj(e.start_date) }))

    const duJour = (sejours.evenements ?? []).filter(ev => sejourDuJour(ev, jour))
    const charges = await Promise.all(duJour.map(async ev => offres.get(ev.id) ?? await chargerOffre(ev.id)))
    const toutes = new Map(offres)
    for (const o of charges) {
        toutes.set(o.catalogue.evenement.id, o)
        cibles.push(...ciblesSejour(o, jour))
    }
    return { cibles, offres: toutes }
}

const nomResa = (r: Pick<SejourReservation, 'prenom' | 'nom'>) => `${r.prenom} ${r.nom}`.trim()

/** Liste et compteur de la cible. */
export async function chargerDonnees(c: Cible, jour: string, offreConnue?: OffreSejour): Promise<{ donnees: DonneesCible; offre?: OffreSejour }> {
    if (c.type === 'evenement') {
        type Billet = { id: string; ticket_code: string; is_used: boolean; used_at: string | null; ticket_type: string }
        type Inscrit = {
            id: string; full_name: string; phone: string; whatsapp?: string | null; ticket_type: string; payment_status: string
            event_tickets?: Billet[]
        }
        const { registrations } = await lire<{ registrations: Inscrit[] }>(`/api/events/${encodeURIComponent(c.id)}/register?admin=true`)
        const personnes: PersonneListe[] = registrations.flatMap((r): PersonneListe[] => {
            const billets = r.event_tickets ?? []
            if (!billets.length) {
                return [{
                    id: r.id, nom: r.full_name, code: '', telephone: r.whatsapp || r.phone || '', etat: 'bloque' as const,
                    detail: r.payment_status === 'completed' ? 'Sans billet' : 'Paiement en attente', sous: r.ticket_type === 'vip' ? 'VIP' : '',
                }]
            }
            return billets.map(b => ({
                id: b.id, nom: r.full_name, code: b.ticket_code, telephone: r.whatsapp || r.phone || '',
                etat: b.is_used ? 'fait' as const : 'attendu' as const,
                detail: b.is_used && b.used_at ? `Entré à ${heureBj(b.used_at)}` : 'Pas encore entré',
                sous: (b.ticket_type || r.ticket_type) === 'vip' ? 'VIP' : '',
            }))
        })
        const billets = personnes.filter(p => p.code)
        return { donnees: { personnes, faits: billets.filter(p => p.etat === 'fait').length, total: billets.length, unite: 'entrés' } }
    }

    const offre = offreConnue ?? await chargerOffre(c.evenement_id)
    const { reservations, catalogue } = offre

    if (c.type === 'navette') {
        const { montees } = await lire<{ montees: { reservation_id: string; navette_id: string; depart_id?: string | null; jour: string }[] }>(
            `/api/agent/sejours/montees?evenement_id=${encodeURIComponent(c.evenement_id)}`)
        const duDepart = montees.filter(m => m.navette_id === c.navette_id && m.jour === jour && (!c.depart_id || m.depart_id === c.depart_id))
        const passagers = listePassagers(reservations, c.navette_id, jour, c.depart_id)
        const personnes: PersonneListe[] = passagers.map(r => {
            const abord = duDepart.filter(m => m.reservation_id === r.id).length
            const payee = r.statut === 'payee'
            return {
                id: r.id, nom: nomResa(r), code: r.code_qr, telephone: r.telephone,
                etat: !payee ? 'bloque' : abord >= r.personnes ? 'fait' : abord > 0 ? 'partiel' : 'attendu',
                detail: payee ? `${abord} / ${r.personnes} à bord` : LIBELLES_STATUT[r.statut],
                sous: '',
            }
        })
        return {
            offre,
            donnees: { personnes, faits: duDepart.length, total: placesPayees(reservations, c.navette_id, jour, c.depart_id), unite: 'montés' },
        }
    }

    const { arrivees } = await lire<{ arrivees: ArriveeConsignee[] }>(`/api/agent/sejours/arrivees?evenement_id=${encodeURIComponent(c.evenement_id)}`)
    const jourJ = arriveesDuJour(reservations.filter(estActive), arrivees, jour)
    const logement = (id: string | null) => {
        const l = catalogue.logements.find(x => x.id === id)
        return l ? `${l.site} · ${l.type}` : ''
    }
    const personnes: PersonneListe[] = jourJ.lignes.map(({ reservation: r, arrivee }) => ({
        id: r.id, nom: nomResa(r), code: r.code_qr, telephone: r.telephone,
        etat: arrivee ? 'fait' : 'attendu',
        detail: arrivee
            ? `Arrivé à ${heureBj(arrivee.created_at)}${arrivee.par ? ` · ${arrivee.par}` : ''} · ${arrivee.personnes} / ${r.personnes}`
            : `${r.personnes} ${r.personnes > 1 ? 'personnes attendues' : 'personne attendue'}`,
        sous: [logement(r.logement_id), r.unite_attribuee].filter(Boolean).join(' · '),
    }))
    return { offre, donnees: { personnes, faits: jourJ.arrives, total: jourJ.attendus, unite: 'arrivés' } }
}
