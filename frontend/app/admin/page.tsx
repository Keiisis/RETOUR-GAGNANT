'use client';

// Tableau de bord de l'administration : « Aujourd'hui » (maquette A validée par Kevin le 08/12).
// Ce qui attend une action d'abord, chaque ligne avec son action ; ce qui est à jour à droite.
// Toutes les valeurs viennent de la base (aucun chiffre ni score inventé) :
// messages, rendez-vous, nationalité, commandes, dossiers, stock de la boutique et,
// pour les séjours en cours, arrivées du jour et réservations à payer.
import { useTranslation } from '@/lib/translation';
import Link from 'next/link'
import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { AIAssistant } from '@/components/admin/ai-assistant';
import { DOSSIER_STATUTS_ACTIFS } from '@/lib/constants/statuts';
import { arriveesDuJour, estExpiree, jourArrivee, jourBenin, type ArriveeConsignee, type SejourReservation } from '@/lib/sejours';
import { Carte, Chiffre, EnTetePage, LienBouton, Point, Ref, type Etat } from '@/components/panel/ui';
import { PCalendrier, PPlus } from '@/components/panel/pictos';
import { pluriel } from '@/lib/utils'

interface RecentMessage { id: string; nom: string; prenom: string; sujet: string; created_at: string }
interface Sejour { id: string; titre: string; date_debut: string; date_fin: string }
interface Tache { cle: string; etat: Etat; titre: string; detail?: string; ref?: string; action: string; href: string }

/** Seuil d'alerte de la page Stock pour les pièces de la boutique (admin/inventory). */
const SEUIL_STOCK = 3

async function lireJson(url: string) {
    const r = await fetch(url, { cache: 'no-store' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json()
}

export default function AdminDashboard() {
    const { t } = useTranslation();
    const [compte, setCompte] = useState({ messages: 0, nationalite: 0, rdv: 0, commandes: 0, dossiers: 0, sansAgent: 0 });
    const [stockFaible, setStockFaible] = useState<string[]>([]);
    const [sejour, setSejour] = useState<{ titres: string[]; attendus: number; arrives: number; noms: string[]; aPayer: number; total: number; impayesDuJour: SejourReservation[] } | null>(null);
    const [recentMessages, setRecentMessages] = useState<RecentMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [erreur, setErreur] = useState('');

    useEffect(() => {
        const charger = async () => {
            try {
                const [msgNonLus, natNonLues, rdv, enAttente, messages, dossiers, sansAgent, produits] = await Promise.all([
                    supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).neq('type', 'nationality'),
                    supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).eq('type', 'nationality'),
                    supabase.from('rdv_requests').select('id', { count: 'exact', head: true }).eq('statut', 'en_attente'),
                    supabase.from('orders').select('id', { count: 'exact', head: true }).eq('payment_status', 'pending'),
                    supabase.from('messages').select('id, nom, prenom, sujet, created_at').neq('type', 'nationality').order('created_at', { ascending: false }).limit(5),
                    supabase.from('dossier_tracking').select('id', { count: 'exact', head: true }).in('statut', DOSSIER_STATUTS_ACTIFS),
                    supabase.from('dossier_tracking').select('id', { count: 'exact', head: true }).in('statut', DOSSIER_STATUTS_ACTIFS).is('agent_assigne', null),
                    supabase.from('products').select('title, stock').eq('is_active', true),
                ]);
                setCompte({
                    messages: msgNonLus.count || 0, nationalite: natNonLues.count || 0, rdv: rdv.count || 0,
                    commandes: enAttente.count || 0, dossiers: dossiers.count || 0, sansAgent: sansAgent.count || 0,
                });
                setRecentMessages((messages.data as RecentMessage[]) || []);
                setStockFaible(((produits.data || []) as { title: string; stock: number | null }[])
                    .filter(p => (Number(p.stock) || 0) <= SEUIL_STOCK).map(p => p.title));
                if ([msgNonLus, natNonLues, rdv, enAttente, messages, dossiers, sansAgent, produits].some(r => r.error)) {
                    setErreur(t('Certaines données n’ont pas pu être chargées.'));
                }

                // Séjours en cours aujourd'hui (heure du Bénin) : arrivées et réservations à payer.
                const jour = jourBenin();
                const liste = ((await lireJson('/api/agent/sejours')).evenements || []) as Sejour[];
                const enCours = liste.filter(e => e.date_debut <= jour && jour <= e.date_fin).slice(0, 3);
                if (enCours.length) {
                    let attendus = 0, arrives = 0, aPayer = 0, total = 0;
                    const noms: string[] = [], impayesDuJour: SejourReservation[] = [];
                    for (const ev of enCours) {
                        const [offre, arr] = await Promise.all([
                            lireJson(`/api/agent/sejours?evenement_id=${encodeURIComponent(ev.id)}`),
                            lireJson(`/api/agent/sejours/arrivees?evenement_id=${encodeURIComponent(ev.id)}`),
                        ]);
                        const resas = ((offre.offre?.reservations || []) as SejourReservation[]).filter(r => !estExpiree(r) && r.statut !== 'annulee');
                        const duJour = arriveesDuJour(resas, (arr.arrivees || []) as ArriveeConsignee[], jour);
                        attendus += duJour.attendus; arrives += duJour.arrives;
                        noms.push(...duJour.lignes.filter(l => !l.arrivee).map(l => `${l.reservation.prenom} ${l.reservation.nom}`));
                        const impayees = resas.filter(r => r.statut === 'attente_paiement');
                        aPayer += impayees.length; total += resas.length;
                        impayesDuJour.push(...impayees.filter(r => jourArrivee(r) === jour));
                    }
                    setSejour({ titres: enCours.map(e => e.titre), attendus, arrives, noms, aPayer, total, impayesDuJour });
                }
            } catch {
                setErreur(t('Certaines données n’ont pas pu être chargées.'));
            } finally {
                setLoading(false);
            }
        };
        charger();
    }, [t]);

    const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Porto-Novo' });
    const nf = (n: number) => new Intl.NumberFormat('fr-FR').format(n);

    // File « À traiter », par ordre de priorité : retards d'abord, puis ce qui attend.
    const taches: Tache[] = [];
    for (const r of sejour?.impayesDuJour ?? []) {
        taches.push({ cle: `impaye-${r.id}`, etat: 'retard', titre: t('{nom} arrive aujourd’hui, réservation non payée', { nom: `${r.prenom} ${r.nom}` }), detail: t(pluriel(r.personnes, '{n} personne', '{n} personnes'), { n: r.personnes }), ref: r.code_qr, action: t('Relancer'), href: '/admin/sejours' });
    }
    if (sejour && sejour.attendus - sejour.arrives > 0) {
        taches.push({ cle: 'arrivees', etat: 'attente', titre: t(pluriel(sejour.attendus - sejour.arrives, '{n} arrivée attendue aujourd’hui', '{n} arrivées attendues aujourd’hui'), { n: sejour.attendus - sejour.arrives }), detail: sejour.noms.slice(0, 4).join(', ') + (sejour.noms.length > 4 ? t(pluriel(sejour.noms.length - 4, ' et {n} autre', ' et {n} autres'), { n: sejour.noms.length - 4 }) : ''), action: t('Ouvrir les arrivées'), href: '/admin/sejours' });
    }
    const compteurs = [
        { cle: 'messages', n: compte.messages, titre: t(pluriel(compte.messages, '{n} message non lu', '{n} messages non lus'), { n: compte.messages }), action: t('Lire'), href: '/admin/messages', zero: t('Messages non lus') },
        { cle: 'rdv', n: compte.rdv, titre: t('{n} rendez-vous à confirmer', { n: compte.rdv }), action: t('Confirmer'), href: '/admin/rendez-vous', zero: t('Rendez-vous à confirmer') },
        { cle: 'nationalite', n: compte.nationalite, titre: t(pluriel(compte.nationalite, '{n} demande de nationalité non lue', '{n} demandes de nationalité non lues'), { n: compte.nationalite }), action: t('Ouvrir'), href: '/admin/nationalite', zero: t('Demandes de nationalité non lues') },
        { cle: 'sans-agent', n: compte.sansAgent, titre: t(pluriel(compte.sansAgent, '{n} dossier en cours sans agent', '{n} dossiers en cours sans agent'), { n: compte.sansAgent }), action: t('Attribuer'), href: '/admin/dossiers', zero: t('Dossiers sans agent') },
        { cle: 'commandes', n: compte.commandes, titre: t(pluriel(compte.commandes, '{n} commande en attente de paiement', '{n} commandes en attente de paiement'), { n: compte.commandes }), action: t('Voir'), href: '/admin/orders', zero: t('Commandes en attente de paiement') },
        { cle: 'stock', n: stockFaible.length, titre: t(pluriel(stockFaible.length, '{n} pièce de la boutique à {s} exemplaires ou moins', '{n} pièces de la boutique à {s} exemplaires ou moins'), { n: stockFaible.length, s: SEUIL_STOCK }), detail: stockFaible.slice(0, 3).join(', ') + (stockFaible.length > 3 ? t(pluriel(stockFaible.length - 3, ' et {n} autre', ' et {n} autres'), { n: stockFaible.length - 3 }) : ''), action: t('Voir le stock'), href: '/admin/inventory', zero: t('Pièces en stock faible') },
    ];
    for (const c of compteurs) if (c.n > 0) taches.push({ cle: c.cle, etat: 'attente', titre: c.titre, detail: 'detail' in c ? c.detail : undefined, action: c.action, href: c.href });
    const aJour = compteurs.filter(c => c.n === 0);

    return (
        <div>
            <EnTetePage
                titre={t('Aujourd’hui')}
                contexte={<span className="first-letter:uppercase inline-block">{t('{date}, heure du Bénin', { date })}</span>}
                actions={<>
                    <LienBouton href="/admin/rendez-vous"><PCalendrier /> {t('Agenda')}</LienBouton>
                    <LienBouton href="/admin/dossiers" variante="principal"><PPlus /> {t('Nouveau dossier')}</LienBouton>
                </>}
            />

            {erreur && <p role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-panel-border bg-panel-surface px-4 py-3 text-sm text-panel-text"><Point etat="retard" /> {erreur}</p>}

            <section aria-label={t('Chiffres du jour')} className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Chiffre href="/admin/dossiers" libelle={t('Dossiers en cours')} valeur={loading ? '…' : nf(compte.dossiers)}
                    contexte={compte.sansAgent ? t('dont {n} sans agent', { n: compte.sansAgent }) : t('tous ont un agent')} />
                <Chiffre href="/admin/sejours" libelle={t('Arrivées du jour')}
                    valeur={loading ? '…' : sejour ? <>{sejour.arrives}<span className="text-base font-normal text-panel-faint"> / {sejour.attendus}</span></> : '0'}
                    contexte={sejour ? sejour.titres.join(', ') : t('aucun séjour en cours')} />
                <Chiffre href="/admin/sejours" libelle={t('Réservations à payer')}
                    valeur={loading ? '…' : sejour ? <>{sejour.aPayer}<span className="text-base font-normal text-panel-faint"> / {sejour.total}</span></> : '0'}
                    contexte={sejour ? t(pluriel(sejour.impayesDuJour.length, 'dont {n} arrivée aujourd’hui', 'dont {n} arrivées aujourd’hui'), { n: sejour.impayesDuJour.length }) : t('aucun séjour en cours')} />
                <Chiffre href="/admin/inventory" libelle={t('Stock faible')} valeur={loading ? '…' : stockFaible.length} unite={t('pièces')}
                    contexte={t('seuil d’alerte : {s} exemplaires', { s: SEUIL_STOCK })} />
            </section>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
                <div className="grid grid-cols-1 gap-4">
                    <Carte titre={t('À traiter')} meta={loading ? '' : taches.length ? t(pluriel(taches.length, '{n} point', '{n} points, par ordre de priorité'), { n: taches.length }) : t('rien en attente')}>
                        {loading ? (
                            <p className="px-5 py-8 text-sm text-panel-muted" role="status">{t('Chargement…')}</p>
                        ) : taches.length ? (
                            <ul>
                                {taches.map(tache => (
                                    <li key={tache.cle} className="grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-3 border-t border-panel-border px-5 py-3 first:border-t-0 sm:grid-cols-[16px_minmax(0,1fr)_auto_auto]">
                                        <Point etat={tache.etat} />
                                        <span className="min-w-0">
                                            <span className="block font-medium text-panel-heading">{tache.titre}</span>
                                            {tache.detail ? <span className="mt-0.5 block truncate text-[13px] text-panel-faint">{tache.detail}</span> : null}
                                        </span>
                                        <span className="hidden sm:block">{tache.ref ? <Ref className="text-panel-muted">{tache.ref}</Ref> : null}</span>
                                        <LienBouton href={tache.href} taille="petit">{tache.action}</LienBouton>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="px-5 py-8 text-sm text-panel-muted">{t('Rien n’attend une action pour le moment.')}</p>
                        )}
                    </Carte>

                    <Carte titre={t('Derniers messages')} meta={<Link href="/admin/messages" className="inline-flex min-h-11 items-center hover:text-panel-heading md:min-h-0">{t('Tous les messages')}</Link>}>
                        {loading ? (
                            <p className="px-5 py-8 text-sm text-panel-muted" role="status">{t('Chargement…')}</p>
                        ) : recentMessages.length ? (
                            <ul>
                                {recentMessages.map(msg => (
                                    <li key={msg.id} className="border-t border-panel-border first:border-t-0">
                                        <Link href={`/admin/messages/show/${msg.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-panel-hover">
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium text-panel-heading">{[msg.prenom, msg.nom].filter(Boolean).join(' ') || t('Sans nom')}</span>
                                                <span className="block truncate text-[13px] text-panel-faint">{msg.sujet || t('Demande de renseignement')}</span>
                                            </span>
                                            <span className="shrink-0 font-mono text-xs text-panel-faint">
                                                {msg.created_at && !isNaN(new Date(msg.created_at).getTime()) ? new Date(msg.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''}
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <div className="px-5 py-10 text-center text-sm text-panel-muted">
                                <p className="mb-1 font-medium text-panel-heading">{t('Aucun message')}</p>
                                {t('Les messages du formulaire de contact et du chat arrivent ici.')}
                            </div>
                        )}
                    </Carte>
                </div>

                <div className="grid grid-cols-1 gap-4">
                    {!loading && aJour.length > 0 && (
                        <Carte titre={<span className="inline-flex items-center gap-2"><Point etat="ok" /> {t('À jour')}</span>} meta={t('rien en attente')}>
                            <ul>
                                {aJour.map(c => (
                                    <li key={c.cle} className="border-t border-panel-border first:border-t-0">
                                        <Link href={c.href} className="flex h-11 items-center md:h-10 justify-between px-5 text-sm text-panel-muted transition-colors hover:bg-panel-hover hover:text-panel-heading">
                                            <span>{c.zero}</span><span className="font-mono text-panel-faint">0</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </Carte>
                    )}
                    <div id="assistant" className="scroll-mt-24"><AIAssistant /></div>
                </div>
            </div>
        </div>
    );
}
