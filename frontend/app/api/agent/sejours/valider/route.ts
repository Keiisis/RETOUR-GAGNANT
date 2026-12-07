// ══════════════════════════════════════════════════════════════
//  Scan à la montée dans la navette (agents et administrateurs).
//
//  POST /api/agent/sejours/valider?evenement_id=…&navette_id=…[&depart_id=…]
//  { ticket_code }  (contenu du QR, ou saisi à la main)
//
//  Contrôles, dans l'ordre : signature HMAC du pass, réservation de cet
//  événement et payée, rang du passager, pass valable sur ce circuit
//  AUJOURD'HUI (date du Bénin, jamais celle du téléphone) et, si le
//  circuit a des départs, sur CE départ (depart_id obligatoire : l'écran
//  propose le prochain départ du jour). La montée est enregistrée par un
//  INSERT protégé par un index d'unicité (réservation, passager, circuit,
//  jour, départ) : le premier scan gagne, y compris entre deux agents
//  simultanés.
//
//  Réponse au format attendu par components/agent/TicketScanner. Montée en
//  double : 409 avec l'heure du premier scan et l'agent (`premier`).
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/api-guard'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { controlerMontee, lirePass } from '@/lib/sejours-paiement'
import { nomsEquipe } from '@/lib/sejours-serveur'
import { jourBenin, type SejourDepart, type SejourReservation } from '@/lib/sejours'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const refus = (error: string, status: number, extra: Record<string, unknown> = {}) =>
    NextResponse.json({ valid: false, error, ...extra }, { status })

export async function POST(request: NextRequest) {
    const g = await requireStaff(request, 'agent')
    if (!g.ok) return g.response!

    const evenementId = request.nextUrl.searchParams.get('evenement_id') || ''
    const navetteId = request.nextUrl.searchParams.get('navette_id') || ''
    const departId = request.nextUrl.searchParams.get('depart_id') || ''
    if (!UUID.test(evenementId) || !UUID.test(navetteId)) return refus('Circuit ou événement manquant.', 400)
    if (departId && !UUID.test(departId)) return refus('Départ invalide.', 400)

    const body: Record<string, unknown> = await request.json().catch(() => ({}))
    let pass: ReturnType<typeof lirePass>
    try {
        pass = lirePass(String(body.ticket_code ?? ''))
    } catch (e) {
        console.error('[sejours/valider]', e)
        return refus('Vérification des QR indisponible.', 503)
    }
    if (!pass) return refus('QR invalide : signature incorrecte.', 403)

    const { data, error } = await db.from('sejour_reservations')
        .select('id, evenement_id, statut, personnes, options, nom, prenom, telephone')
        .eq('code_qr', pass.code).maybeSingle()
    if (error) return refus('Vérification momentanément indisponible.', 500)
    if (!data) return refus('Justificatif introuvable.', 404)
    const r = data as Pick<SejourReservation, 'id' | 'evenement_id' | 'statut' | 'personnes' | 'options' | 'nom' | 'prenom' | 'telephone'>

    // Départs du circuit : s'il en a, la montée se contrôle et se compte par départ.
    const { data: deps, error: errDeps } = await db.from('sejour_departs')
        .select('id, navette_id, sens, heure, actif').eq('navette_id', navetteId)
    if (errDeps) return refus('Vérification momentanément indisponible.', 500)
    const departs = (deps ?? []) as Pick<SejourDepart, 'id' | 'navette_id' | 'sens' | 'heure' | 'actif'>[]
    const depart = departId ? departs.find(d => d.id === departId) : null
    if (departId && !depart) return refus('Départ inconnu sur ce circuit.', 400)
    if (!depart && departs.some(d => d.actif)) return refus('Choisissez le départ avant de scanner.', 400)

    const jour = jourBenin()
    const verdict = controlerMontee(r, pass.passager, evenementId, navetteId, jour, depart, departs)
    if (!verdict.ok) return refus(verdict.erreur, verdict.statut)

    const { error: errMontee } = await db.from('sejour_montees').insert({
        evenement_id: evenementId,
        reservation_id: r.id,
        navette_id: navetteId,
        ...(depart ? { depart_id: depart.id } : {}),
        jour,
        passager: pass.passager,
        agent: g.userId ?? '',
    })
    const nom = `${r.prenom} ${r.nom}`.trim()
    if (errMontee) {
        if (errMontee.code === '23505') {
            // Le premier scan : son heure et l'agent, pour trancher sur place.
            let q = db.from('sejour_montees').select('agent, created_at')
                .eq('reservation_id', r.id).eq('passager', pass.passager).eq('navette_id', navetteId).eq('jour', jour)
            if (depart) q = q.eq('depart_id', depart.id)
            const { data: prem } = await q.limit(1).maybeSingle()
            const p = prem as { agent: string; created_at: string } | null
            const par = p ? (await nomsEquipe([p.agent])).get(p.agent) || '' : ''
            const quand = p
                ? ` à ${new Date(p.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })}${par ? ` par ${par}` : ''}`
                : ''
            return refus(depart
                ? `Passager ${pass.passager} déjà monté aujourd’hui au départ de ${depart.heure}${quand}.`
                : `Passager ${pass.passager} déjà monté aujourd’hui sur ce circuit${quand}.`, 409, {
                already_used: true,
                premier: p ? { le: p.created_at, par } : null,
                nom, passager: pass.passager, personnes: r.personnes,
            })
        }
        console.error('[sejours/valider]', errMontee)
        return refus('Montée non enregistrée. Réessayez.', 500)
    }

    return NextResponse.json({
        valid: true,
        nom, passager: pass.passager, personnes: r.personnes,
        invite: { full_name: `${nom} · ${pass.passager} / ${r.personnes}`, phone: r.telephone },
        message: `Montée enregistrée : ${nom}, passager ${pass.passager} / ${r.personnes}.`,
    })
}
