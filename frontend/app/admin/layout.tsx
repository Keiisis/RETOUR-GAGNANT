'use client'

import { useTranslation } from '@/lib/translation';
import { Suspense } from 'react'
import Link from 'next/link'
import { Authenticated, useLogout, useGetIdentity } from '@refinedev/core'
import { usePathname, useRouter } from 'next/navigation'
import { SquaresFour as LayoutDashboard, Gear as Settings, ChatText as MessageSquare, SignOut as LogOut, Bell, Globe, User, ShoppingBag, Receipt, UserGear as UserCog, Tag, Calculator, Envelope as Mail, FileText, Compass, ChartBar as BarChart3, FileText as FileSignature, FolderOpen, Palette, Calendar, Star, Translate as Languages, Crosshair as Radar, Cube as Box, Megaphone, StackSimple as Layers, Bank as Landmark, Buildings as Building2, GitFork, PaperPlaneTilt as Send, Car, BookOpen, Handshake, ClipboardText } from '@phosphor-icons/react';
import { useState, useEffect } from 'react'
import { RefineContext } from '@/components/admin/refine-context'
import { supabase } from '@/lib/supabase'
import { ThemeProvider } from '@/lib/theme/ThemeContext'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { BarreOngletsMobile, titrePage, type ElementNav } from '@/components/panel/NavigationMobile'
import { CoquillePanneau, sectionsTelephone, type GroupeMenu } from '@/components/panel/Coquille'
import { PArgent, PCalendrier, PDossier, PMessage, PReglage, PSite, PTableau } from '@/components/panel/pictos'
import { CartesTableaux } from '@/components/panel/CartesTableaux'

function AdminLayoutContent({
    children,
}: {
    children: React.ReactNode
}) {
    const pathname = usePathname()
    const router = useRouter()
    const { mutate: logout } = useLogout()
    const { data: user } = useGetIdentity<{ email?: string }>()
    const { t } = useTranslation()

    const isLoginPage = pathname === '/admin/login'

    // ─── Vérification rôle côté client (défense en profondeur) ──────
    // Le middleware bloque déjà les non-admins, mais on revérifie ici
    // pour éviter toute fuite si le middleware est contourné.
    useEffect(() => {
        if (isLoginPage) return
        const checkRole = async () => {
            const { data: { user: authUser } } = await supabase.auth.getUser()
            if (!authUser) { router.push('/admin/login'); return }

            const { data: profile } = await supabase
                .from('user_profiles')
                .select('role')
                .eq('id', authUser.id)
                .maybeSingle()

            const ADMIN_ROLES = ['admin', 'super_admin', 'superadmin']
            if (!profile || !ADMIN_ROLES.includes(profile.role)) {
                await supabase.auth.signOut()
                router.push('/admin/login?error=unauthorized')
                return
            }

            // Mettre à jour last_seen_at (sans attendre)
            fetch('/api/admin/ping', { method: 'POST' }).catch(() => {})
        }
        checkRole()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoginPage])

    // Unread Counters
    const [unreadMessages, setUnreadMessages] = useState(0)
    const [unreadNotifications, setUnreadNotifications] = useState(0)
    const [relancesDue, setRelancesDue] = useState(0)
    const [rdvEnAttente, setRdvEnAttente] = useState(0)
    const [unreadPartenaires, setUnreadPartenaires] = useState(0)

    useEffect(() => {
        if (isLoginPage) return

        // Initial fetch
        const fetchUnread = async () => {
            const [msgRes, notifRes, partRes] = await Promise.all([
                supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).neq('type', 'nationality'),
                supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).eq('type', 'nationality'),
                // Candidatures partenaires non lues : même compteur que le panel agent
                supabase.from('partner_applications').select('id', { count: 'exact', head: true }).eq('is_read', false),
            ])
            setUnreadMessages(msgRes.count || 0)
            setUnreadNotifications(notifRes.count || 0)
            setUnreadPartenaires(partRes.count || 0)
        }

        // RDV en attente de traitement (badge sur « Rendez-vous »)
        const fetchRdv = async () => {
            const { count } = await supabase
                .from('rdv_requests').select('id', { count: 'exact', head: true })
                .eq('statut', 'en_attente')
            setRdvEnAttente(count || 0)
        }

        // Relances Classement Client à faire (badge)
        const fetchRelances = async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession()
                const res = await fetch('/api/agent/classement/count', {
                    headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
                    cache: 'no-store',
                })
                if (res.ok) { const j = await res.json(); setRelancesDue(j.due || 0) }
            } catch { /* silencieux */ }
        }

        fetchUnread()
        fetchRelances()
        fetchRdv()

        // Realtime Subscription
        const channel = supabase.channel('admin_layout_badges')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, fetchUnread)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'rdv_requests' }, fetchRdv)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'partner_applications' }, fetchUnread)
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [isLoginPage])

    /* Menu rangé par métier (phase 2 unslop, 08/12) : 53 entrées à plat → 40 en
       7 groupes. Les pages fusionnées restent accessibles en onglets sous la
       barre du haut (ordinateur) et à plat dans « Plus » (téléphone). Noms en
       français, casse de phrase, sans jargon. */
    const groupes: GroupeMenu[] = [
        { titre: 'Pilotage', icone: PTableau, liens: [
            { titre: 'Tableau de bord', href: '/admin', icone: LayoutDashboard },
            { titre: 'Audience', href: '/admin/analytics', icone: BarChart3, onglets: [
                { titre: 'Vue d’ensemble', href: '/admin/analytics' }, { titre: 'En direct', href: '/admin/analytics-live' }] },
            { titre: 'Rapport hebdo', href: '/admin/rapport-hebdo', icone: FileText },
            { titre: 'Recherche de prestataires', href: '/admin/radar', icone: Radar },
        ] },
        { titre: 'Clients et dossiers', icone: PDossier, liens: [
            { titre: 'Dossiers', href: '/admin/dossiers', icone: FileText },
            { titre: 'Nationalité', href: '/admin/nationalite', icone: Globe, onglets: [
                { titre: 'Demandes', href: '/admin/nationalite' }, { titre: 'Questions fréquentes', href: '/admin/nationalite/faq' }] },
            { titre: 'Plan de famille', href: '/admin/genealogie', icone: GitFork },
            { titre: 'Tests d’éligibilité', href: '/admin/leads-oracle', icone: Compass },
            { titre: 'Relances clients', href: '/admin/classement-client', icone: BarChart3, badge: relancesDue },
            { titre: 'Rendez-vous', href: '/admin/rendez-vous', icone: Calendar, badge: rdvEnAttente, onglets: [
                { titre: 'Rendez-vous', href: '/admin/rendez-vous' }, { titre: 'Disponibilités', href: '/admin/disponibilites' }] },
            { titre: 'Contrats', href: '/admin/contrats', icone: FileSignature },
            { titre: 'Fiches de suivi', href: '/admin/fiches-suivi', icone: ClipboardText },
            { titre: 'Dossiers MyAfroOrigins', href: '/admin/documents#myafro', icone: FolderOpen },
        ] },
        { titre: 'Événements et séjours', icone: PCalendrier, liens: [
            { titre: 'Événements', href: '/admin/evenements', icone: Calendar },
            { titre: 'Séjours', href: '/admin/sejours', icone: Building2 },
            { titre: 'Demandes de séjour', href: '/admin/demandes-sejour', icone: Compass },
            { titre: 'Logements', href: '/admin/logements', icone: Building2, onglets: [
                { titre: 'Logements', href: '/admin/logements' }, { titre: 'Prospects', href: '/admin/logements/prospects' }] },
            { titre: 'Sponsors', href: '/admin/sponsors', icone: Star },
            { titre: 'Propositions de voyage', href: '/admin/proposals', icone: Layers },
        ] },
        { titre: 'Finances', icone: PArgent, liens: [
            { titre: 'Comptabilité', href: '/admin/comptabilite', icone: Landmark },
            { titre: 'Factures et devis', href: '/admin/facturation', icone: Calculator },
            { titre: 'Liens de paiement', href: '/admin/liens-paiement', icone: Send },
            { titre: 'Commandes', href: '/admin/orders', icone: Receipt },
            { titre: 'Boutique et stock', href: '/admin/boutique', icone: ShoppingBag, onglets: [
                { titre: 'Boutique', href: '/admin/boutique' }, { titre: 'Stock', href: '/admin/inventory' }] },
            { titre: 'Coupons', href: '/admin/coupons', icone: Tag },
            { titre: 'Grille tarifaire', href: '/admin/grille-tarifaire', icone: Layers },
        ] },
        { titre: 'Communication', icone: PMessage, liens: [
            { titre: 'Messages', href: '/admin/messages', icone: MessageSquare, badge: unreadMessages },
            { titre: 'Notifications', href: '/admin/notifications', icone: Bell, badge: unreadNotifications },
            { titre: 'Modèles d’e-mails', href: '/admin/email-templates', icone: Mail },
            { titre: 'Newsletter', href: '/admin/newsletter', icone: Megaphone },
            { titre: 'Partenaires', href: '/admin/partenaires', icone: Handshake, badge: unreadPartenaires },
            { titre: 'Blog', href: '/admin/blog', icone: BookOpen },
            { titre: 'Réseaux sociaux', href: '/admin/community-manager', icone: Megaphone },
            { titre: 'Traductions', href: '/admin/traductions', icone: Languages },
        ] },
        { titre: 'Site', icone: PSite, liens: [
            { titre: 'Contenu du site', href: '/admin/frontend', icone: Palette },
            { titre: 'Services', href: '/admin/services', icone: Box },
            { titre: 'Prêtres Fa', href: '/admin/pretres-fa', icone: User },
            { titre: 'Permis de conduire', href: '/admin/permis-types', icone: Car, onglets: [
                { titre: 'Catégories', href: '/admin/permis-types' }, { titre: 'Auto-écoles', href: '/admin/auto-ecoles' }] },
        ] },
        { titre: 'Réglages', icone: PReglage, liens: [
            { titre: 'Utilisateurs', href: '/admin/users', icone: UserCog },
            { titre: 'Réglages', href: '/admin/settings', icone: Settings, onglets: [
                { titre: 'Général', href: '/admin/settings' },
                { titre: 'Devises', href: '/admin/settings/currency' },
                { titre: 'Comptabilité et factures', href: '/admin/settings/erp' },
                { titre: 'Assistant IA', href: '/admin/settings/ai' },
                { titre: 'Sécurité du site', href: '/admin/securite' },
                { titre: 'Double authentification', href: '/admin/settings/2fa' },
                { titre: 'Données personnelles', href: '/admin/rgpd' },
                { titre: 'Sauvegarde', href: '/admin/sauvegarde' },
            ] },
        ] },
    ]

    if (isLoginPage) {
        return <>{children}</>
    }

    // ─── Téléphone : 4 onglets + « Plus » groupé (toutes les pages, onglets compris) ───
    const ongletsMobiles: ElementNav[] = [
        { titre: t('Tableau'), href: '/admin', icone: LayoutDashboard },
        { titre: t('Dossiers'), href: '/admin/dossiers', icone: FileText },
        { titre: t('Séjours'), href: '/admin/sejours', icone: Building2 },
        { titre: t('Messages'), href: '/admin/messages', icone: MessageSquare, badge: unreadMessages },
    ]
    const sectionsMobiles = sectionsTelephone(groupes, t('Administration'), LayoutDashboard)
    const titreMobile = titrePage(pathname || '', sectionsMobiles, '/admin', t('Administration'))
    const nomCompte = user?.email?.split('@')[0] || t('Administration')
    const heritage = /^\/admin\/(boutique|blog)(\/|$)/.test(pathname || '')

    return (
        <Authenticated
            key="admin-auth"
            fallback={<LoginRedirect />}
        >
            <ThemeProvider panel="admin" defaultTheme="light">
                <CoquillePanneau
                    espace="Administration"
                    racine="/admin"
                    groupes={groupes}
                    idDefilement="admin-content-scroll"
                    utilisateur={{ nom: nomCompte, detail: user?.email }}
                    onDeconnexion={() => logout()}
                    notifications={{ href: '/admin/notifications', nonLues: unreadNotifications }}
                    recherche
                    enteteMobile={
                        <>
                            {/* Téléphone : titre de la page ; le menu est dans l'onglet « Plus ». */}
                            <p className="md:hidden min-w-0 flex-1 truncate text-[17px] font-semibold" style={{ color: 'var(--panel-text-heading)' }}>
                                {titreMobile}
                            </p>
                            <Link href="/admin/notifications" aria-label={unreadNotifications ? t('Notifications : {n} non lues', { n: unreadNotifications }) : t('Notifications')}
                                className="md:hidden relative grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ color: 'var(--panel-text-heading)' }}>
                                <Bell size={22} />
                                {unreadNotifications > 0 && (
                                    <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#B91C1C] px-1 text-xs font-medium leading-none text-[#fff]">
                                        {unreadNotifications > 99 ? '99+' : unreadNotifications}
                                    </span>
                                )}
                            </Link>
                        </>
                    }
                    apres={
                        <>
                            <CartesTableaux racine="admin-content-scroll" />
                            {/* ═══ TÉLÉPHONE : ONGLETS EN BAS ═══ */}
                            <BarreOngletsMobile
                                onglets={ongletsMobiles}
                                sections={sectionsMobiles}
                                racine="/admin"
                                entete={
                                    <div className="flex items-center gap-3">
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#008751] text-[16px] font-medium text-[#fff]">
                                            {user?.email?.charAt(0).toUpperCase() || 'A'}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block truncate text-[17px] font-semibold" style={{ color: 'var(--panel-text-heading)' }}>{nomCompte}</span>
                                            <span className="block text-[14px]" style={{ color: 'var(--panel-text-muted)' }}>{t('Administration')}</span>
                                        </span>
                                    </div>
                                }
                                pied={
                                    <div className="grid gap-2">
                                        <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4">
                                            <span className="text-[16px] font-medium" style={{ color: 'var(--panel-text-heading)' }}>{t('Thème clair ou sombre')}</span>
                                            <ThemeToggle size={20} />
                                        </div>
                                        <button type="button" onClick={() => logout()}
                                            className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4 text-[16px] font-semibold text-panel-retard">
                                            <LogOut size={22} /> {t('Se déconnecter')}
                                        </button>
                                    </div>
                                }
                            />
                        </>
                    }
                >
                    {/* Boutique et blog : pages d'un autre chantier, en attente, gardées telles quelles avec
                        les anciennes règles du thème clair (globals.css, [data-heritage]). */}
                    {heritage ? <div data-heritage>{children}</div> : children}
                </CoquillePanneau>
            </ThemeProvider>
        </Authenticated>
    )
}

function LoginRedirect() {
    const router = useRouter()

    useEffect(() => {
        router.replace('/admin/login')
    }, [router])

    return (
        <div className="grid min-h-screen place-items-center bg-[#141415]">
            <p className="text-sm text-[#a1a1a6]" role="status">Redirection vers la connexion</p>
        </div>
    )
}

export default function AdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <Suspense fallback={null}>
            <RefineContext>
                <AdminLayoutContent>{children}</AdminLayoutContent>
            </RefineContext>
        </Suspense>
    )
}
