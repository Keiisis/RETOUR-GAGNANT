// ══════════════════════════════════════════════════════════════
//  Justificatif de séjour, page imprimable (lien envoyé par e-mail et
//  visible dans l'espace client).
//
//  Accès : code de la réservation + jeton signé `t` (lib/sejours-paiement).
//  Le code seul, imprimé sous chaque QR, n'ouvre pas la page. Les données
//  sont lues ici, côté serveur ; le composant client ne fait qu'afficher et
//  traduire.
// ══════════════════════════════════════════════════════════════
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { supabaseServeur as db } from '@/lib/supabase-serveur'
import { chargerJustificatif, jetonValide } from '@/lib/sejours-paiement'
import { qrDataUri } from '@/lib/event-tickets'
import JustificatifSejour from './JustificatifSejour'

export const metadata: Metadata = {
    title: 'Justificatif de séjour',
    robots: { index: false, follow: false },
}

export default async function Page({
    params,
    searchParams,
}: {
    params: Promise<{ code: string }>
    searchParams: Promise<{ t?: string | string[] }>
}) {
    const code = decodeURIComponent((await params).code || '').trim().toUpperCase()
    const { t } = await searchParams
    if (!/^SEJ-[0-9A-F]{12}$/.test(code) || typeof t !== 'string' || !jetonValide(code, t)) notFound()

    const j = await chargerJustificatif(db, { code })
    if (!j) notFound()
    if (j.statut !== 'payee') return <JustificatifSejour justificatif={null} />

    // Rien d'inutile vers le navigateur : ni identifiant interne, ni e-mail, ni téléphone.
    const qrs = await Promise.all(j.passes.map(p => qrDataUri(p.contenu, 360)))
    return (
        <JustificatifSejour justificatif={{
            code: j.code,
            nom: j.nom,
            prenom: j.prenom,
            personnes: j.personnes,
            unites: j.unites,
            date_arrivee: j.date_arrivee,
            date_depart: j.date_depart,
            nuits: j.nuits,
            journees: j.journees,
            unite_attribuee: j.unite_attribuee,
            montant_total: j.montant_total,
            devise: j.devise,
            evenement: j.evenement,
            logement: j.logement,
            options: j.options,
            navettes: j.navettes,
            passes: j.passes.map((p, i) => ({ ...p, qr: qrs[i] })),
        }} />
    )
}
