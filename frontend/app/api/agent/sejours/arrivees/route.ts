// ══════════════════════════════════════════════════════════════
//  Accueil au logement : arrivées (agents et administrateurs, Kevin 04/12).
//
//  POST /api/agent/sejours/arrivees?evenement_id=…
//    { ticket_code }                         → lecture : la réservation et
//                                              le contrôle, rien d'écrit ;
//    { ticket_code, enregistrer: true,
//      personnes? }                          → l'arrivée est consignée.
//  Contrôles : signature HMAC du pass, réservation de cet événement et
//  payée, avec un logement, pendant le séjour (la veille : avertissement,
//  sans blocage). Date du Bénin, jamais celle du téléphone. Une arrivée par
//  réservation (unicité en base) : le premier scan gagne.
//
//  GET /api/agent/sejours/arrivees?evenement_id=… : arrivées consignées
//  (vue « Arrivées du jour » des panneaux Admin et Agent).
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { lirePass } from '@/lib/sejours-paiement'
import { nomsEquipe } from '@/lib/sejours-serveur'
import { LIBELLES_SENS, controlerArrivee, jourBenin, jourCourt, type SejourReservation } from '@/lib/sejours'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const refus = (error: string, status: number, extra: Record<string, unknown> = {}) =>
    NextResponse.json({ valid: false, error, ...extra }, { status })

type Resa = Pick<SejourReservation,
    'id' | 'evenement_id' | 'statut' | 'personnes' | 'nom' | 'prenom' | 'telephone' | 'logement_id' | 'unite_attribuee'
    | 'date_arrivee' | 'date_depart' | 'journees' | 'options' | 'code_qr'>

const heureBj = (iso: string) =>
    new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })

/** Ce que l'agent voit à l'accueil : jamais les montants. */
async function fiche(r: Resa) {
    const [lg, na, de] = await Promise.all([
        r.logement_id
            ? db.from('sejour_logements').select('site, type').eq('id', r.logement_id).maybeSingle()
            : Promise.resolve({ data: null }),
        db.from('sejour_navettes').select('id, circuit').eq('evenement_id', r.evenement_id),
        db.from('sejour_departs').select('id, heure, sens').eq('evenement_id', r.evenement_id),
    ])
    const circuits = new Map(((na.data ?? []) as { id: string; circuit: string }[]).map(n => [n.id, n.circuit]))
    const departs = new Map(((de.data ?? []) as { id: string; heure: string; sens: keyof typeof LIBELLES_SENS }[]).map(d => [d.id, d]))
    const trajets = (r.options ?? []).filter(l => l.navette_id).flatMap(l => {
        const circuit = circuits.get(String(l.navette_id)) ?? 'Navette'
        if (l.creneaux?.length) {
            return l.creneaux.map(c => {
                const d = departs.get(c.depart_id)
                return `${circuit} · ${jourCourt(c.jour)}${d ? ` ${d.heure} ${LIBELLES_SENS[d.sens].toLowerCase()}` : ''}`
            })
        }
        return l.jours?.length ? [`${circuit} · ${l.jours.map(jourCourt).join(', ')}`] : []
    })
    const logement = lg.data as { site: string; type: string } | null
    return {
        nom: `${r.prenom} ${r.nom}`.trim(),
        code: r.code_qr,
        statut: r.statut,
        personnes: r.personnes,
        telephone: r.telephone,
        logement: logement ? `${logement.site} · ${logement.type}` : '',
        unite: r.unite_attribuee || '',
        date_arrivee: r.date_arrivee,
        date_depart: r.date_depart,
        journees: r.journees ?? [],
        trajets,
    }
}

/** Arrivée déjà consignée : « le 2 janv. à 15:40 par X ». */
async function arriveeExistante(reservationId: string) {
    const { data } = await db.from('sejour_arrivees')
        .select('jour, personnes, agent, created_at').eq('reservation_id', reservationId).maybeSingle()
    if (!data) return null
    const a = data as { jour: string; personnes: number; agent: string; created_at: string }
    const par = (await nomsEquipe([a.agent])).get(a.agent) || 'un membre de l’équipe'
    return { le: a.created_at, par, personnes: a.personnes, texte: `Déjà arrivé le ${jourCourt(a.jour)} à ${heureBj(a.created_at)} par ${par}.` }
}

export async function POST(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const evenementId = request.nextUrl.searchParams.get('evenement_id') || ''
    if (!UUID.test(evenementId)) return refus('Événement manquant.', 400)

    const body: Record<string, unknown> = await request.json().catch(() => ({}))
    let pass: ReturnType<typeof lirePass>
    try {
        pass = lirePass(String(body.ticket_code ?? ''))
    } catch (e) {
        console.error('[sejours/arrivees]', e)
        return refus('Vérification des QR indisponible.', 503)
    }
    if (!pass) return refus('Code inconnu : QR illisible ou signature incorrecte.', 403)

    const { data, error } = await db.from('sejour_reservations')
        .select('id, evenement_id, statut, personnes, nom, prenom, telephone, logement_id, unite_attribuee, date_arrivee, date_depart, journees, options, code_qr')
        .eq('code_qr', pass.code).maybeSingle()
    if (error) return refus('Vérification momentanément indisponible.', 500)
    if (!data) return refus('Code inconnu : aucune réservation pour ce justificatif.', 404)
    const r = data as Resa
    const vue = await fiche(r)

    const deja = await arriveeExistante(r.id)
    if (deja) return refus(deja.texte, 409, { already_used: true, premier: { le: deja.le, par: deja.par }, fiche: vue })

    const controle = controlerArrivee(r, evenementId, jourBenin())
    if (!controle.ok) return refus(controle.erreur, controle.statut, { fiche: vue })

    if (body.enregistrer !== true) {
        return NextResponse.json({ valid: true, a_confirmer: true, fiche: vue, avertissement: controle.avertissement })
    }

    const demandees = Math.floor(Number(body.personnes))
    const personnes = demandees >= 1 && demandees <= r.personnes ? demandees : r.personnes
    const { error: errArrivee } = await db.from('sejour_arrivees').insert({
        evenement_id: evenementId,
        reservation_id: r.id,
        jour: jourBenin(),
        personnes,
        agent: g.userId ?? '',
    })
    if (errArrivee) {
        if (errArrivee.code === '23505') {
            const premier = await arriveeExistante(r.id)
            return refus(premier?.texte ?? 'Arrivée déjà enregistrée.', 409, {
                already_used: true, premier: premier ? { le: premier.le, par: premier.par } : null, fiche: vue,
            })
        }
        console.error('[sejours/arrivees]', errArrivee)
        return refus('Arrivée non enregistrée. Réessayez.', 500)
    }

    return NextResponse.json({
        valid: true,
        enregistree: true,
        fiche: vue,
        personnes,
        avertissement: controle.avertissement,
        message: `Arrivée enregistrée : ${vue.nom}, ${personnes} / ${r.personnes} ${r.personnes > 1 ? 'personnes' : 'personne'}.`,
    })
}

export async function GET(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const evenementId = request.nextUrl.searchParams.get('evenement_id') || ''
    if (!UUID.test(evenementId)) return NextResponse.json({ error: 'evenement_id invalide' }, { status: 400 })

    const { data, error } = await db.from('sejour_arrivees')
        .select('id, reservation_id, jour, personnes, agent, created_at')
        .eq('evenement_id', evenementId)
        .order('created_at', { ascending: false })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const lignes = (data ?? []) as { id: string; reservation_id: string; jour: string; personnes: number; agent: string; created_at: string }[]
    const noms = await nomsEquipe(lignes.map(l => l.agent))
    return NextResponse.json({
        arrivees: lignes.map(({ agent, ...l }) => ({ ...l, par: noms.get(agent) || '' })),
    }, { headers: { 'Cache-Control': 'no-store' } })
}
