'use client'

// Accueil de l'espace client (phase 2 unslop, 08/12) : l'état du dossier en titre, ses
// 6 étapes, puis ce qui attend une action du client (devis à signer, factures à payer).
// Pas de salutation avec l'identifiant, pas de tuile vide, pas d'actions rapides (le menu
// les porte déjà). Données : dossier, documents et commandes du client seulement.
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { DOSSIER_PARCOURS, statutDossier, statutDocFin, DOC_FIN_LIBELLE_CLIENT, normaliserStatutDossier, type DocFinStatut } from '@/lib/constants/statuts'
import { Carte, Chiffre, EnTetePage, LienBouton, Pastille, Point, Ref } from '@/components/panel/ui'

interface RecentDoc { id: string; type: string; numero: string; total: number; status: string; currency: string; created_at: string }
interface DossierActif { id: string; num_dossier: string | null; service_type: string | null; statut: string }
interface Commande { id: string; product_title: string; amount: number; currency: string; created_at: string }

const fmtN = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n))
const dateCourte = (s: string | null | undefined) => {
    if (!s) return '—'
    const d = new Date(s)
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function ClientDashboardPage() {
    const [dossier, setDossier] = useState<DossierActif | null>(null)
    const [devis, setDevis] = useState(0)
    const [factures, setFactures] = useState(0)
    const [reponses, setReponses] = useState(0)
    const [totalRegle, setTotalRegle] = useState(0)
    const [recentDocs, setRecentDocs] = useState<RecentDoc[]>([])
    const [commandes, setCommandes] = useState<Commande[]>([])
    const [ids, setIds] = useState<{ uid: string; email: string } | null>(null)
    const [loading, setLoading] = useState(true)

    const charger = useCallback(async (uid: string, email: string) => {
        const filtre = `client_id.eq.${uid},client_email.eq.${email}`
        const [{ count: nDevis }, { count: nFactures }, { data: dossiers }, { data: payes }, { data: docs }, { data: achats }, { data: msgIds }] = await Promise.all([
            supabase.from('documents_financiers').select('id', { count: 'exact', head: true }).or(filtre).eq('type', 'devis').in('status', ['envoye', 'brouillon']),
            supabase.from('documents_financiers').select('id', { count: 'exact', head: true }).or(filtre).eq('type', 'facture').eq('status', 'envoye'),
            supabase.from('dossier_tracking').select('id, num_dossier, service_type, statut').or(filtre).neq('statut', 'termine').neq('statut', 'annule').order('created_at', { ascending: false }).limit(1),
            supabase.from('documents_financiers').select('total').or(filtre).eq('status', 'paye'),
            supabase.from('documents_financiers').select('id, type, numero, total, status, currency, created_at').or(filtre).order('created_at', { ascending: false }).limit(5),
            // Achats boutique du client (espace client unifié).
            supabase.from('orders').select('id, product_title, amount, currency, created_at').eq('customer_email', email).eq('payment_status', 'completed').order('created_at', { ascending: false }),
            supabase.from('messages').select('id').or(`client_id.eq.${uid},email.eq.${email}`),
        ])
        // Réponses de l'agent = messages du chat (role agent) dans les conversations du client.
        let nReponses = 0
        const conv = (msgIds || []).map(m => m.id)
        if (conv.length) {
            const { count } = await supabase.from('chat_messages').select('id', { count: 'exact', head: true }).in('conversation_id', conv).eq('role', 'agent')
            nReponses = count || 0
        }
        const totalDocs = (payes || []).reduce((s: number, d: { total: number }) => s + (Number(d.total) || 0), 0)
        const totalBoutique = (achats || []).reduce((s: number, o: { amount: number }) => s + (Number(o.amount) || 0), 0)
        setDevis(nDevis || 0)
        setFactures(nFactures || 0)
        setDossier((dossiers?.[0] as DossierActif) || null)
        setTotalRegle(totalDocs + totalBoutique)
        setRecentDocs((docs as RecentDoc[]) || [])
        setCommandes((achats as Commande[]) || [])
        setReponses(nReponses)
        setLoading(false)
    }, [])

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (!session?.user) return
            const v = { uid: session.user.id, email: session.user.email || '' }
            setIds(v)
            charger(v.uid, v.email)
        })
    }, [charger])

    // Temps réel : les chiffres se mettent à jour dès qu'un devis ou une facture change.
    useEffect(() => {
        if (!ids) return
        const channel = supabase
            .channel(`client-dashboard-${ids.uid}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'documents_financiers', filter: `client_id=eq.${ids.uid}` }, () => charger(ids.uid, ids.email))
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [ids, charger])

    const etape = dossier ? normaliserStatutDossier(dossier.statut) : null
    const indexEtape = etape ? DOSSIER_PARCOURS.indexOf(etape as typeof DOSSIER_PARCOURS[number]) : -1
    const actions = [
        devis > 0 && { cle: 'devis', titre: `${devis} devis à signer`, action: 'Signer', href: '/client/documents' },
        factures > 0 && { cle: 'factures', titre: `${factures} facture${factures > 1 ? 's' : ''} à payer`, action: 'Payer', href: '/client/factures' },
    ].filter(Boolean) as { cle: string; titre: string; action: string; href: string }[]

    if (loading) {
        return <div className="grid gap-4" role="status" aria-label="Chargement de votre espace">
            <div className="nexus-skeleton h-8 w-72 rounded" /><div className="nexus-skeleton h-28 rounded-xl" /><div className="nexus-skeleton h-40 rounded-xl" />
        </div>
    }

    return (
        <div className="grid grid-cols-1 gap-6">
            <EnTetePage className="mb-0"
                titre={dossier ? `Votre dossier est à l’étape « ${statutDossier(dossier.statut).label} »` : 'Mon espace'}
                contexte={dossier ? <span className="flex flex-wrap items-center gap-x-4 gap-y-1"><Ref className="text-panel-muted">{dossier.num_dossier || dossier.id.slice(0, 8)}</Ref>{dossier.service_type ? <span>{dossier.service_type}</span> : null}</span> : 'Aucun dossier en cours pour le moment.'}
                actions={<LienBouton href="/client/messages" variante="principal">Écrire à mon agent</LienBouton>}
            />

            {dossier && indexEtape >= 0 && (
                <Carte titre="Avancement du dossier" meta={<Link href="/client/dossier" className="inline-flex min-h-11 items-center hover:text-panel-heading md:min-h-0">Voir le suivi</Link>}>
                    <ol className="grid grid-cols-3 gap-x-2 gap-y-4 px-5 py-4 sm:grid-cols-6">
                        {DOSSIER_PARCOURS.map((s, i) => (
                            <li key={s} aria-current={i === indexEtape ? 'step' : undefined}>
                                <span className={`block h-1 rounded-full ${i <= indexEtape ? 'bg-panel-ok' : 'bg-panel-border-strong'}`} />
                                <span className={`mt-2 block text-[13px] ${i === indexEtape ? 'font-medium text-panel-heading' : i < indexEtape ? 'text-panel-muted' : 'text-panel-faint'}`}>{statutDossier(s).label}</span>
                            </li>
                        ))}
                    </ol>
                </Carte>
            )}

            <Carte titre="À faire de votre côté" meta={actions.length ? `${actions.length} point${actions.length > 1 ? 's' : ''}` : 'rien en attente'}>
                {actions.length ? (
                    <ul>
                        {actions.map(a => (
                            <li key={a.cle} className="flex items-center gap-3 border-t border-panel-border px-5 py-3 first:border-t-0">
                                <Point etat="attente" />
                                <span className="min-w-0 flex-1 font-medium text-panel-heading">{a.titre}</span>
                                <LienBouton href={a.href} taille="petit">{a.action}</LienBouton>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="flex items-center gap-2 px-5 py-4 text-sm text-panel-muted"><Point etat="ok" /> Rien n’attend une action de votre part.</p>
                )}
            </Carte>

            <section aria-label="Mes chiffres" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Chiffre href="/client/messages" libelle="Réponses de votre agent" valeur={reponses} />
                <Chiffre libelle="Total réglé" valeur={fmtN(totalRegle)} unite="FCFA" contexte="devis, factures et achats payés" />
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Carte titre="Documents récents" meta={<Link href="/client/documents" className="inline-flex min-h-11 items-center hover:text-panel-heading md:min-h-0">Tous les documents</Link>}>
                    {recentDocs.length === 0 ? (
                        <div className="px-5 py-10 text-center text-sm text-panel-muted">
                            <p className="mb-1 font-medium text-panel-heading">Aucun document pour le moment</p>
                            Vos devis et factures apparaîtront ici.
                        </div>
                    ) : (
                        <ul>
                            {recentDocs.map(doc => {
                                const s = statutDocFin(doc.status)
                                return (
                                    <li key={doc.id} className="border-t border-panel-border first:border-t-0">
                                        <Link href={`/client/documents/${doc.id}`} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-panel-hover">
                                            <span className="min-w-0 flex-1">
                                                <Ref>{doc.numero}</Ref>
                                                <span className="block text-[13px] text-panel-faint">{doc.type === 'devis' ? 'Devis' : 'Facture'}, {dateCourte(doc.created_at)}</span>
                                            </span>
                                            <span className="text-right">
                                                <span className="block font-mono text-sm tabular-nums text-panel-heading">{fmtN(doc.total)} {doc.currency === 'XOF' || !doc.currency ? 'FCFA' : doc.currency}</span>
                                                <Pastille etat={s.etat}>{DOC_FIN_LIBELLE_CLIENT[doc.status as DocFinStatut] || s.label}</Pastille>
                                            </span>
                                        </Link>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </Carte>

                <Carte titre="Mes achats boutique" meta={commandes.length ? `${commandes.length} commande${commandes.length > 1 ? 's' : ''}` : undefined}>
                    {commandes.length === 0 ? (
                        <p className="px-5 py-8 text-center text-sm text-panel-muted">Aucun achat pour le moment.</p>
                    ) : (
                        <ul>
                            {commandes.slice(0, 5).map(c => (
                                <li key={c.id} className="flex items-center justify-between gap-3 border-t border-panel-border px-5 py-3 first:border-t-0">
                                    <span className="min-w-0">
                                        <span className="block truncate text-panel-heading">{c.product_title || 'Commande'}</span>
                                        <span className="block font-mono text-xs text-panel-faint">{dateCourte(c.created_at)} · {c.id.slice(0, 8).toUpperCase()}</span>
                                    </span>
                                    <span className="shrink-0 text-right">
                                        <span className="block font-mono text-sm tabular-nums text-panel-heading">{fmtN(Number(c.amount) || 0)} {c.currency === 'XOF' ? 'FCFA' : c.currency}</span>
                                        <Pastille etat="ok">Payée</Pastille>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Carte>
            </div>
        </div>
    )
}
