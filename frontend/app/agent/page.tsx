'use client'

// Tableau de bord de l'agent (phase 2 unslop, 08/12) : « Aujourd'hui » et la date, comme
// l'administration. Ce qui attend une action d'abord (chiffres gris, sans lueur ni courbe),
// puis les dossiers et messages récents. Téléphone : le terrain d'abord (scanner, séjours).
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { QrCode, Bed } from '@phosphor-icons/react';
import { useTranslation } from '@/lib/translation'
import { AnyRecord } from '@/types'
import { DOSSIER_STATUTS_CLOS, statutDossier } from '@/lib/constants/statuts'
import { Carte, Chiffre, EnTetePage, Pastille, Point, Ref } from '@/components/panel/ui'
import { pluriel } from '@/lib/utils'

interface DashboardStats {
    totalDossiers: number
    dossiersEnCours: number
    dossiersTermines: number
    newMessages: number
    newVocaux: number
    leadsNonContactes: number
    nationalityApps: number
    rdvEnAttente: number
}

const SQUELETTE = <div aria-hidden className="h-[106px] rounded-xl border border-panel-border bg-panel-surface p-5"><div className="nexus-skeleton h-3 w-24 rounded" /><div className="nexus-skeleton mt-4 h-7 w-12 rounded" /></div>

export default function AgentDashboard() {
    const { t, lang } = useTranslation()
    const [stats, setStats] = useState<DashboardStats>({
        totalDossiers: 0, dossiersEnCours: 0, dossiersTermines: 0, newMessages: 0, newVocaux: 0,
        leadsNonContactes: 0, nationalityApps: 0, rdvEnAttente: 0,
    })
    const [recentDossiers, setRecentDossiers] = useState<AnyRecord[]>([])
    const [recentMessages, setRecentMessages] = useState<AnyRecord[]>([])
    const [loading, setLoading] = useState(true)
    const [erreur, setErreur] = useState<string | null>(null)

    useEffect(() => {
        const fetchAll = async () => {
            try {
                // Comptes exacts côté base (head + count) : un select('*') plafonne
                // à 1000 lignes et faussait les totaux au-delà.
                const tete = { count: 'exact' as const, head: true }
                const [
                    totalDossiersRes, termineRes, actifsRes, recentDossiersRes, msgCountRes, voixCountRes,
                    // « Contacté » = is_contacted (drapeau posé par la page des tests d'éligibilité).
                    leadsNonContactesRes, msgsRes, nationalityCountRes, rdvRes,
                ] = await Promise.all([
                    supabase.from('dossier_tracking').select('id', tete),
                    supabase.from('dossier_tracking').select('id', tete).eq('statut', 'termine'),
                    // En cours = ni terminé ni annulé
                    supabase.from('dossier_tracking').select('id', tete).or(`statut.is.null,statut.not.in.(${DOSSIER_STATUTS_CLOS.join(',')})`),
                    supabase.from('dossier_tracking').select('id, num_dossier, client_nom, client_prenom, nom, prenom, statut').order('created_at', { ascending: false }).limit(5),
                    // Même périmètre que /agent/messages (qui exclut les messages « nationality »).
                    supabase.from('messages').select('id', tete).eq('lu', false).neq('type', 'nationality'),
                    supabase.from('voice_messages').select('id', tete).eq('is_read', false),
                    supabase.from('eligibility_results').select('id', tete).or('is_contacted.is.null,is_contacted.eq.false'),
                    supabase.from('messages').select('*').neq('type', 'nationality').order('created_at', { ascending: false }).limit(5),
                    supabase.from('nationality_applications').select('id', tete),
                    supabase.from('rdv_requests').select('id', tete).eq('statut', 'en_attente'),
                ])
                const echec = [totalDossiersRes, termineRes, actifsRes, recentDossiersRes, msgCountRes, voixCountRes, leadsNonContactesRes, msgsRes, nationalityCountRes, rdvRes].find(r => r.error)
                if (echec?.error) setErreur(echec.error.message)
                setStats({
                    totalDossiers: totalDossiersRes.count || 0,
                    dossiersEnCours: actifsRes.count || 0,
                    dossiersTermines: termineRes.count || 0,
                    newMessages: msgCountRes.count || 0,
                    newVocaux: voixCountRes.count || 0,
                    leadsNonContactes: leadsNonContactesRes.count || 0,
                    nationalityApps: nationalityCountRes.count || 0,
                    rdvEnAttente: rdvRes.count || 0,
                })
                setRecentDossiers((recentDossiersRes.data as AnyRecord[]) || [])
                setRecentMessages((msgsRes.data as AnyRecord[]) || [])
            } catch (err) {
                setErreur(err instanceof Error ? err.message : t('Chargement impossible'))
            } finally {
                setLoading(false)
            }
        }
        fetchAll()
    }, [t])

    const locale = lang === 'en' ? 'en-US' : 'fr-FR'
    const date = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Porto-Novo' })

    return (
        <div className="grid grid-cols-1 gap-6">
            <EnTetePage className="mb-0" titre={t('Aujourd’hui')} contexte={<span className="inline-block first-letter:uppercase">{t('{date}, heure du Bénin', { date })}</span>} />

            {/* Téléphone : le terrain d'abord (scanner, séjours du jour). */}
            <div className="md:hidden grid grid-cols-2 gap-3">
                <Link href="/agent/scanner" className="flex min-h-[88px] flex-col justify-between rounded-2xl bg-panel-action p-4 text-panel-on-action">
                    <QrCode size={26} weight="bold" aria-hidden />
                    <span className="text-[16px] font-semibold">{t('Ouvrir le scanner')}</span>
                </Link>
                <Link href="/agent/sejours" className="flex min-h-[88px] flex-col justify-between rounded-xl border border-panel-border bg-panel-surface p-4">
                    <Bed size={26} className="text-panel-accent" aria-hidden />
                    <span className="text-[16px] font-semibold text-panel-heading">{t('Séjours du jour')}</span>
                </Link>
            </div>

            {erreur && (
                <p role="alert" className="flex items-center gap-2 rounded-xl border border-panel-border bg-panel-surface px-4 py-3 text-sm text-panel-text">
                    <Point etat="retard" /> {t('Certaines données n’ont pas pu être chargées')} : {erreur}
                </p>
            )}

            <section aria-label={t('Chiffres du jour')} className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {loading ? <>{SQUELETTE}{SQUELETTE}{SQUELETTE}{SQUELETTE}{SQUELETTE}{SQUELETTE}</> : <>
                    <Chiffre href="/agent/messages" libelle={t('Messages non lus')} valeur={stats.newMessages}
                        contexte={stats.newVocaux ? t(pluriel(stats.newVocaux, 'et {n} vocal non écouté', 'et {n} vocaux non écoutés'), { n: stats.newVocaux }) : t('aucun vocal en attente')} />
                    <Chiffre href="/agent/agenda" libelle={t('Rendez-vous à confirmer')} valeur={stats.rdvEnAttente} contexte={t('dans l’agenda')} />
                    <Chiffre href="/agent/leads" libelle={t('Tests d’éligibilité à rappeler')} valeur={stats.leadsNonContactes} contexte={t(pluriel(stats.leadsNonContactes, 'personne pas encore contactée', 'personnes pas encore contactées'))} />
                    <Chiffre href="/agent/dossiers" libelle={t('Dossiers en cours')} valeur={stats.dossiersEnCours}
                        contexte={t(pluriel(stats.dossiersTermines, '{n} terminé sur {m}', '{n} terminés sur {m}'), { n: stats.dossiersTermines, m: stats.totalDossiers })} />
                    <Chiffre href="/agent/nationalite" libelle={t('Demandes de nationalité')} valeur={stats.nationalityApps} contexte={t('toutes les demandes')} />
                    <Chiffre href="/agent/performances" libelle={t('Dossiers terminés')} valeur={stats.dossiersTermines} contexte={t('le détail est dans Performances')} />
                </>}
            </section>

            <div className="grid gap-4 xl:grid-cols-2">
                <Carte titre={t('Dossiers récents')} meta={<Link href="/agent/dossiers" className="inline-flex min-h-11 items-center hover:text-panel-heading md:min-h-0">{t('Tous les dossiers')}</Link>}>
                    {recentDossiers.length === 0 ? (
                        <p className="px-5 py-10 text-center text-sm text-panel-muted">{loading ? t('Chargement…') : t('Aucun dossier pour le moment')}</p>
                    ) : (
                        <ul>
                            {recentDossiers.map((d) => {
                                const s = statutDossier(d.statut as string)
                                return (
                                    <li key={d.id as string} className="flex items-center justify-between gap-3 border-t border-panel-border px-5 py-3 first:border-t-0">
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium text-panel-heading">{`${(d.client_prenom || d.prenom || '') as string} ${(d.client_nom || d.nom || '') as string}`.trim() || t('Client sans nom')}</span>
                                            <Ref className="text-panel-muted">{d.num_dossier as string}</Ref>
                                        </span>
                                        <Pastille etat={s.etat}>{t(s.label)}</Pastille>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </Carte>

                <Carte titre={t('Messages récents')} meta={<Link href="/agent/messages" className="inline-flex min-h-11 items-center hover:text-panel-heading md:min-h-0">{t('Tous les messages')}</Link>}>
                    {recentMessages.length === 0 ? (
                        <p className="px-5 py-10 text-center text-sm text-panel-muted">{loading ? t('Chargement…') : t('Aucun message')}</p>
                    ) : (
                        <ul>
                            {recentMessages.map((m) => (
                                <li key={m.id as string} className="flex items-center justify-between gap-3 border-t border-panel-border px-5 py-3 first:border-t-0">
                                    <span className="min-w-0">
                                        <span className={`block truncate ${(m.lu as boolean) ? 'text-panel-muted' : 'font-medium text-panel-heading'}`}>{`${(m.prenom || '') as string} ${(m.nom || '') as string}`.trim() || t('Sans nom')}</span>
                                        <span className="block truncate text-[13px] text-panel-faint">{(m.sujet as string) || t('Sans objet')}</span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-2 font-mono text-xs text-panel-faint">
                                        {!(m.lu as boolean) && <Point etat="attente" titre={t('Non lu')} />}
                                        {m.created_at && !isNaN(new Date(m.created_at as string).getTime()) ? new Date(m.created_at as string).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '—'}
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
