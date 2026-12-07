'use client';

// Tableau de bord de l'administration.
// Passe unslop-ui du 04/12 (critiques des 03 et 04/12) : plus de jargon ni de
// chiffres inventés (« Node Status : OPTIMAL », « Node Health » à 99 %,
// « Traffic Source FR, BJ, US », sur-titres en capitales espacées). Ce qui reste
// vient de la base : ce qui attend une action, la boutique, les derniers messages.
import { useTranslation, T } from '@/lib/translation';
import Link from 'next/link'
import { ChatText as MessageSquare, MapTrifold as Map, ShieldCheck, TrendUp as TrendingUp, CircleNotch as Loader2, Clock, Receipt, Package, Image as ImageIcon, Handshake, CalendarCheck, Globe, CaretRight } from '@phosphor-icons/react';
import { AIAssistant } from "@/components/admin/ai-assistant";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { toXOF, loadExchangeRates } from "@/lib/currency-convert";

interface TopProduct {
    product_title: string;
    amount: number;
    quantity: number;
}

interface RecentMessage {
    id: string;
    nom: string;
    prenom: string;
    sujet: string;
    type: string;
    created_at: string;
}

const xof = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`

export default function AdminDashboard() {
    const { t } = useTranslation();
    const [aTraiter, setATraiter] = useState({ messages: 0, commandes: 0, rdv: 0, nationalite: 0 });
    const [commerceStats, setCommerceStats] = useState({ totalRevenue: 0, ordersCount: 0, productsCount: 0 });
    const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
    const [recentMessages, setRecentMessages] = useState<RecentMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [erreur, setErreur] = useState('');

    useEffect(() => {
        const fetchDashboardData = async () => {
            try {
                const [msgNonLus, natNonLues, rdv, enAttente, messages, ventes, produits] = await Promise.all([
                    supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).neq('type', 'nationality'),
                    supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).eq('type', 'nationality'),
                    supabase.from('rdv_requests').select('id', { count: 'exact', head: true }).eq('statut', 'en_attente'),
                    supabase.from('orders').select('id', { count: 'exact', head: true }).eq('payment_status', 'pending'),
                    supabase.from('messages').select('id, nom, prenom, sujet, type, created_at').neq('type', 'nationality').order('created_at', { ascending: false }).limit(5),
                    supabase.from('orders').select('product_title, amount, currency, quantity').eq('payment_status', 'completed'),
                    supabase.from('products').select('id', { count: 'exact', head: true }).eq('is_active', true),
                ]);

                setATraiter({
                    messages: msgNonLus.count || 0,
                    nationalite: natNonLues.count || 0,
                    rdv: rdv.count || 0,
                    commandes: enAttente.count || 0,
                });
                setRecentMessages((messages.data as RecentMessage[]) || []);

                // Montants ramenés en XOF : additionner des euros et des francs CFA n'a pas de sens.
                await loadExchangeRates().catch(() => undefined);
                const payees = ventes.data || [];
                setCommerceStats({
                    totalRevenue: payees.reduce((s: number, o) => s + toXOF(o.amount || 0, o.currency), 0),
                    ordersCount: payees.length,
                    productsCount: produits.count || 0,
                });

                // Meilleures ventes, agrégées par produit.
                const parProduit = new globalThis.Map<string, TopProduct>();
                for (const v of payees) {
                    const cle = String(v.product_title || 'Produit');
                    const e = parProduit.get(cle) || { product_title: cle, amount: 0, quantity: 0 };
                    e.amount += toXOF(v.amount || 0, v.currency);
                    e.quantity += Number(v.quantity) || 1;
                    parProduit.set(cle, e);
                }
                setTopProducts([...parProduit.values()].sort((a, b) => b.quantity - a.quantity || b.amount - a.amount).slice(0, 5));
                if ([msgNonLus, natNonLues, rdv, enAttente, messages, ventes, produits].some(r => r.error)) {
                    setErreur(t('Certaines données n’ont pas pu être chargées.'));
                }
            } catch {
                setErreur(t('Certaines données n’ont pas pu être chargées.'));
            } finally {
                setLoading(false);
            }
        };
        fetchDashboardData();
    }, [t]);

    const jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Porto-Novo' });
    const aFaire = [
        { libelle: t('Messages non lus'), valeur: aTraiter.messages, href: '/admin/messages', icone: MessageSquare, couleur: '#E8112D' },
        { libelle: t('Commandes en attente de paiement'), valeur: aTraiter.commandes, href: '/admin/orders', icone: Clock, couleur: '#FCD116' },
        { libelle: t('Rendez-vous à confirmer'), valeur: aTraiter.rdv, href: '/admin/rendez-vous', icone: CalendarCheck, couleur: '#008751' },
        { libelle: t('Demandes de nationalité non lues'), valeur: aTraiter.nationalite, href: '/admin/nationalite', icone: Globe, couleur: '#60a5fa' },
    ];

    return (
        <div className="space-y-8 md:space-y-10">
            <header>
                <h1 className="text-3xl md:text-4xl font-semibold text-white tracking-tight"><T>Tableau de bord</T></h1>
                <p className="mt-1 text-[15px] text-gray-300 first-letter:uppercase">{jour}</p>
            </header>

            {erreur && <p role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-[15px] text-red-300">{erreur}</p>}

            {/* Ce qui attend une action */}
            <section aria-labelledby="a-traiter">
                <h2 id="a-traiter" className="text-lg font-semibold text-white"><T>À traiter</T></h2>
                <ul className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {aFaire.map(a => {
                        const Icone = a.icone;
                        return (
                            <li key={a.href}>
                                <Link href={a.href} className="flex h-full min-h-[112px] flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 transition-colors hover:border-white/20">
                                    <span className="flex items-center justify-between">
                                        <Icone size={22} style={{ color: a.couleur }} aria-hidden />
                                        <CaretRight size={16} className="text-gray-400" aria-hidden />
                                    </span>
                                    <span>
                                        <span className="block text-3xl font-semibold tabular-nums text-white">{loading ? '…' : a.valeur}</span>
                                        <span className="mt-1 block text-[14px] leading-snug text-gray-300">{a.libelle}</span>
                                    </span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </section>

            <div id="assistant" className="scroll-mt-24"><AIAssistant /></div>

            {/* Boutique */}
            <section aria-labelledby="boutique">
                <h2 id="boutique" className="text-lg font-semibold text-white"><T>Boutique</T></h2>
                <ul className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                        { libelle: t('Revenu encaissé'), valeur: xof(commerceStats.totalRevenue), icone: TrendingUp },
                        { libelle: t('Commandes payées'), valeur: commerceStats.ordersCount, icone: Receipt },
                        { libelle: t('Produits en vente'), valeur: commerceStats.productsCount, icone: Package },
                    ].map(m => {
                        const Icone = m.icone;
                        return (
                            <li key={m.libelle} className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                                <Icone size={22} className="shrink-0 text-[#008751]" aria-hidden />
                                <div className="min-w-0">
                                    <p className="text-[14px] text-gray-300">{m.libelle}</p>
                                    <p className="text-xl font-semibold tabular-nums text-white">{loading ? '…' : m.valeur}</p>
                                </div>
                            </li>
                        );
                    })}
                </ul>
                {topProducts.length > 0 && (
                    <div className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                        <h3 className="border-b border-white/[0.06] px-4 py-3 text-[15px] font-semibold text-white"><T>Meilleures ventes</T></h3>
                        <ol className="divide-y divide-white/5">
                            {topProducts.map((p, i) => (
                                <li key={p.product_title} className="flex items-center justify-between gap-3 px-4 py-3">
                                    <span className="flex min-w-0 items-center gap-3">
                                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#008751]/15 text-[14px] font-semibold text-[#34d399]">{i + 1}</span>
                                        <span className="truncate text-[15px] text-white">{p.product_title}</span>
                                    </span>
                                    <span className="shrink-0 text-right">
                                        <span className="block text-[15px] font-semibold tabular-nums text-white">{xof(p.amount)}</span>
                                        <span className="block text-[13px] text-gray-300">× {p.quantity}</span>
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
            </section>

            {/* Derniers messages */}
            <section aria-labelledby="messages-recents" className="rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
                    <h2 id="messages-recents" className="text-lg font-semibold text-white"><T>Derniers messages</T></h2>
                    <Link href="/admin/messages" className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-[#FCD116]">
                        <T>Tout voir</T> <CaretRight size={14} aria-hidden />
                    </Link>
                </div>
                {loading ? (
                    <div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#FCD116]" size={28} /></div>
                ) : recentMessages.length ? (
                    <ul className="divide-y divide-white/5">
                        {recentMessages.map(msg => (
                            <li key={msg.id}>
                                <Link href={`/admin/messages/show/${msg.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
                                    <MessageSquare size={20} className="shrink-0 text-gray-300" aria-hidden />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[15px] font-semibold text-white">{[msg.prenom, msg.nom].filter(Boolean).join(' ') || t('Sans nom')}</span>
                                        <span className="block truncate text-[14px] text-gray-300">{msg.sujet || t('Demande de renseignement')}</span>
                                    </span>
                                    <span className="shrink-0 text-[13px] text-gray-300">
                                        {msg.created_at && !isNaN(new Date(msg.created_at).getTime()) ? new Date(msg.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="px-4 py-10 text-center text-[15px] text-gray-300"><T>Aucun message récent.</T></p>
                )}
            </section>

            {/* Accès rapides */}
            <nav aria-label={t('Accès rapides')} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                    { icone: Map, libelle: t('Patrimoine'), href: '/admin/patrimoine' },
                    { icone: ImageIcon, libelle: t('Galerie'), href: '/admin/gallery' },
                    { icone: Handshake, libelle: t('Partenaires'), href: '/admin/partenaires' },
                    { icone: ShieldCheck, libelle: t('Sécurité'), href: '/admin/securite' },
                ].map(q => {
                    const Icone = q.icone;
                    return (
                        <Link key={q.href} href={q.href} className="flex min-h-[72px] items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-[15px] font-semibold text-gray-200 transition-colors hover:border-white/20">
                            <Icone size={22} className="shrink-0 text-[#FCD116]" aria-hidden /> {q.libelle}
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
}
