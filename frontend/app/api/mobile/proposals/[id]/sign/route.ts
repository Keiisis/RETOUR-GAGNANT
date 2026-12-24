// ══════════════════════════════════════════════════════════════
//  POST /api/mobile/proposals/[id]/sign — signer un devis depuis l'app.
//
//  Deux chemins, décidés par le SERVEUR :
//   · signature déjà enregistrée avec `auto_sign = 'auto'` → on l'applique
//     sans rien demander (c'est le sens du réglage : le client a déjà tranché) ;
//   · sinon → on exige un tracé transmis dans la requête.
//
//  Le client ne peut signer QUE la proposition qui lui est adressée : le
//  contrôle se fait sur client_id, ou sur l'email du COMPTE d'authentification
//  du jeton (pas celui du profil, que le client réécrit lui-même).
//  Sans cela, il suffirait de connaître un identifiant pour signer à la place
//  d'un autre.
//
//  Idempotent : une proposition déjà signée n'est pas re-signée.
// ══════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getMobileUser, refusMobile } from '@/lib/mobile-auth'
import { guardPublic, PUBLIC_FORM_LIMIT } from '@/lib/api-guard'

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const trop = guardPublic(req, 'mobile/proposals/sign', PUBLIC_FORM_LIMIT)
    if (trop) return trop

    const compte = await getMobileUser(req)
    if (!compte) return refusMobile(req)
    const { id: clientId, email } = compte

    const { id } = await params
    const body = await req.json().catch(() => ({}))

    // Profil : le nom du signataire seulement. L'e-mail vient du compte.
    const { data: cp } = await supabase
        .from('client_profiles').select('nom, prenom').eq('id', clientId).maybeSingle()

    const { data: prop, error } = await supabase
        .from('ai_client_proposals')
        .select('id, client_id, client_email, sent_to_mobile, signed_at, status, secret_key')
        .eq('id', id)
        .maybeSingle()

    if (error || !prop) return NextResponse.json({ error: 'Proposition introuvable.' }, { status: 404 })

    // Appartenance : identifiant OU email du compte.
    const mienne = prop.client_id === clientId
        || (prop.sent_to_mobile && String(prop.client_email || '').trim().toLowerCase() === email && !!email)
    if (!mienne) return NextResponse.json({ error: 'Proposition non autorisée.' }, { status: 403 })

    if (prop.signed_at) {
        return NextResponse.json({ success: true, deja_signee: true, signed_at: prop.signed_at })
    }

    // Signature enregistrée du client.
    const { data: sig } = await supabase
        .from('client_signatures')
        .select('signature_data, auto_sign')
        .eq('client_id', clientId)
        .maybeSingle()

    const traceFournie = String(body.signature_data || '').trim()
    // Même contrôle que /api/mobile/signature : une image, de taille bornée.
    if (traceFournie && (!traceFournie.startsWith('data:image/') || traceFournie.length > 700_000)) {
        return NextResponse.json({ error: 'Format de signature invalide.' }, { status: 400 })
    }
    // Valeurs autorisées : 'ask' | 'auto' | 'never' (cf. /api/mobile/signature).
    // 'never' interdit la signature automatique, même si un tracé est mémorisé.
    const automatique = !traceFournie && sig?.auto_sign === 'auto' && !!sig?.signature_data
    const trace = traceFournie || (automatique ? String(sig!.signature_data) : '')

    if (!trace) {
        return NextResponse.json(
            { error: 'Signature requise.', signature_enregistree: !!sig?.signature_data, auto_sign: sig?.auto_sign || 'ask' },
            { status: 400 },
        )
    }

    const nom = `${cp?.prenom || ''} ${cp?.nom || ''}`.trim() || String(body.signed_name || '').trim() || null
    const nowIso = new Date().toISOString()

    const signature = { signed_at: nowIso, signature_data: trace, signed_name: nom, updated_at: nowIso }
    /* Le devis passe « accepté » : le paiement devient l'étape suivante. Jamais
       une proposition PAYÉE : l'écriture du statut est conditionnelle, sinon un
       paiement soldé par le serveur entre la lecture et l'écriture repassait la
       proposition « à régler » et rouvrait un second paiement. Garde
       anti-concurrence : deux signatures simultanées ne peuvent pas toutes deux
       aboutir (signed_at nul). */
    const signer = (avecStatut: boolean) => {
        const q = supabase
            .from('ai_client_proposals')
            .update(avecStatut ? { ...signature, status: 'accepted' } : signature)
            .eq('id', id)
            .is('signed_at', null)
        return (avecStatut ? q.or('status.is.null,status.neq.paid') : q).select('id')
    }
    const payeeALaLecture = prop.status === 'paid'
    let { data: signee, error: majErr } = await signer(!payeeALaLecture)
    // Payée entre-temps : signature posée seule, le statut « paid » reste.
    if (!majErr && !payeeALaLecture && (!signee || signee.length === 0)) {
        ({ data: signee, error: majErr } = await signer(false))
    }

    if (majErr) return NextResponse.json({ error: majErr.message }, { status: 500 })
    // Perdu la course : une autre signature est passée entre-temps.
    if (!signee || signee.length === 0) {
        return NextResponse.json({ success: true, deja_signee: true })
    }

    // Prestations retenues par le client. L'écran de lecture laisse décocher ce
    // dont il ne veut pas : sans cette trace, le conseiller signerait un devis
    // dont il ignore le contenu réel. On écrit dans `metadata` (jsonb déjà
    // présent), en fusionnant pour ne rien écraser.
    if (Array.isArray(body.selection)) {
        const retenues = new Set(body.selection.map((v: unknown) => String(v)))
        const { data: items } = await supabase
            .from('ai_proposal_items').select('id, metadata').eq('proposal_id', id)
        for (const it of items || []) {
            const meta = (it.metadata && typeof it.metadata === 'object') ? it.metadata : {}
            await supabase.from('ai_proposal_items').update({
                metadata: { ...meta, client_retenu: retenues.has(String(it.id)), client_choix_le: nowIso },
            }).eq('id', it.id).then(() => undefined, () => undefined)
        }
    }

    // Mémorise la signature si le client l'a demandé pendant le tracé.
    if (traceFournie && body.memoriser === true) {
        await supabase.from('client_signatures').upsert({
            client_id: clientId,
            signature_data: traceFournie,
            // Liste fermée (cf. /api/mobile/signature) : une valeur libre
            // passait telle quelle en base.
            auto_sign: ['ask', 'auto', 'never'].includes(String(body.auto_sign)) ? String(body.auto_sign) : 'ask',
            updated_at: nowIso,
        }, { onConflict: 'client_id' }).then(() => undefined, () => undefined)
    }

    await supabase.from('notifications').insert({
        user_id: clientId,
        title: 'Devis signé',
        body: 'Votre devis est signé. Vous pouvez maintenant procéder au règlement depuis l’application.',
        type: 'devis',
        data: { proposal_id: id },
        is_read: false,
        created_at: nowIso,
    }).then(() => undefined, () => undefined)

    return NextResponse.json({
        success: true,
        automatique,
        signed_at: nowIso,
        secret_key: prop.secret_key,
    })
}
