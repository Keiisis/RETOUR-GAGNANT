// ══════════════════════════════════════════════════════════════
//  Exports CSV des séjours événementiels (panneaux Admin ET Agent).
//
//   ?evenement_id=…&quoi=reservations
//   ?evenement_id=…&quoi=passagers[&navette_id=…][&jour=AAAA-MM-JJ][&depart_id=…]
//     → liste de montée par jour et par circuit, et par départ (heure,
//       sens) quand le circuit a des départs ; sans filtre, tous les
//       circuits, tous leurs jours et tous leurs départs.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { chargerOffreInterne } from '@/lib/sejours-serveur'
import {
    LIBELLES_SENS, LIBELLES_STATUT, aDesDeparts, departsCircuit, estDateIso, joursCircuit, joursDepart, listePassagers, versCsv,
} from '@/lib/sejours'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const fichier = (csv: string, nom: string) => new Response(csv, {
    headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nom.replace(/[^a-z0-9._-]/gi, '-')}"`,
        'Cache-Control': 'no-store',
    },
})

export async function GET(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const p = request.nextUrl.searchParams
    const evenementId = p.get('evenement_id') || ''
    if (!UUID.test(evenementId)) return NextResponse.json({ error: 'evenement_id invalide' }, { status: 400 })

    let offre: Awaited<ReturnType<typeof chargerOffreInterne>> = null
    try {
        offre = await chargerOffreInterne(evenementId)
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, { status: 500 })
    }
    if (!offre) return NextResponse.json({ error: 'Événement introuvable.' }, { status: 404 })
    const { catalogue: cat, reservations } = offre
    const logement = (id: string | null) => {
        const l = cat.logements.find(x => x.id === id)
        return l ? `${l.site} · ${l.type}` : 'Non logé'
    }

    if (p.get('quoi') === 'passagers') {
        const navetteId = p.get('navette_id')
        const jour = p.get('jour')
        const departId = p.get('depart_id')
        if (jour && !estDateIso(jour)) return NextResponse.json({ error: 'jour invalide' }, { status: 400 })
        const navettes = navetteId ? cat.navettes.filter(n => n.id === navetteId) : cat.navettes
        if (navetteId && !navettes.length) return NextResponse.json({ error: 'Circuit introuvable.' }, { status: 404 })
        if (departId && !(cat.departs ?? []).some(d => d.id === departId && navettes.some(n => n.id === d.navette_id))) {
            return NextResponse.json({ error: 'Départ introuvable.' }, { status: 404 })
        }

        const lignes: unknown[][] = []
        const ajouter = (j: string, circuit: string, heure: string, sens: string, rs: typeof reservations) => {
            for (const r of rs) {
                lignes.push([j, circuit, heure, sens, r.code_qr, r.nom, r.prenom, r.telephone, r.personnes,
                    logement(r.logement_id), r.unite_attribuee, LIBELLES_STATUT[r.statut]])
            }
        }
        for (const nav of navettes) {
            const departs = departsCircuit(cat.departs, nav.id).filter(d => !departId || d.id === departId)
            const jours = jour ? [jour] : joursCircuit(nav, cat.evenement, cat.departs)
            for (const j of jours) {
                if (!aDesDeparts(cat.departs, nav.id)) {
                    ajouter(j, nav.circuit, '', '', listePassagers(reservations, nav.id, j))
                    continue
                }
                for (const d of departs.filter(x => joursDepart(x, nav, cat.evenement).includes(j))) {
                    ajouter(j, nav.circuit, d.heure, LIBELLES_SENS[d.sens], listePassagers(reservations, nav.id, j, d.id))
                }
            }
        }
        const csv = versCsv(
            ['Jour', 'Circuit', 'Départ', 'Sens', 'Code', 'Nom', 'Prénom', 'Téléphone', 'Personnes', 'Logement', 'Unité attribuée', 'Statut'],
            lignes,
        )
        return fichier(csv, `passagers-${cat.evenement.slug}${jour ? `-${jour}` : ''}.csv`)
    }

    const csv = versCsv(
        ['Code', 'Statut', 'Créée le', 'Nom', 'Prénom', 'E-mail', 'Téléphone', 'Pays', 'Personnes', 'Logement',
            'Unités', 'Arrivée', 'Départ', 'Nuits', 'Options', 'Montant total', 'Devise', 'Unité attribuée', 'Notes', 'Message du client'],
        reservations.map(r => [
            r.code_qr, LIBELLES_STATUT[r.statut], r.created_at?.slice(0, 10), r.nom, r.prenom, r.email, r.telephone, r.pays,
            r.personnes, logement(r.logement_id), r.unites, r.date_arrivee, r.date_depart, r.nuits,
            (r.options || []).map(o => `${o.libelle} × ${o.quantite}`).join(', '),
            r.montant_total, r.devise, r.unite_attribuee, r.notes, r.message_client,
        ]),
    )
    return fichier(csv, `reservations-${cat.evenement.slug}.csv`)
}
