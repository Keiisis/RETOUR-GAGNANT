'use client'

import { useTranslation, T } from '@/lib/translation';
import { Suspense } from 'react'
import Link from 'next/link'
import { Authenticated, useLogout, useGetIdentity } from '@refinedev/core'
import { usePathname, useRouter } from 'next/navigation'
import { SquaresFour as LayoutDashboard, Gear as Settings, ChatText as MessageSquare, ShieldCheck, SignOut as LogOut, Bell, Globe, Sparkle as Sparkles, User, Question as HelpCircle, ShoppingBag, Receipt, UserGear as UserCog, Tag, Calculator, Envelope as Mail, FileText, Compass, Sidebar as PanelLeftClose, SidebarSimple as PanelLeft, ChartBar as BarChart3, FileText as FileSignature, FolderOpen, Palette, Calendar, Star, Translate as Languages, Crosshair as Radar, Cube as Box, Coins, Megaphone, Pulse as Activity, StackSimple as Layers, Bank as Landmark, Buildings as Building2, ShieldWarning as ShieldAlert, Key as KeyRound, GitFork, PaperPlaneTilt as Send, MagnifyingGlass as Search, Car, Archive, BookOpen, Handshake, Brain, ClipboardText } from '@phosphor-icons/react';
import { cn } from '@/lib/utils'
import { motion } from 'framer-motion'
import { useState, useEffect } from 'react'
import { RefineContext } from '@/components/admin/refine-context'
import { supabase } from '@/lib/supabase'
import { ThemeProvider } from '@/lib/theme/ThemeContext'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { BarreOngletsMobile, titrePage, type ElementNav, type SectionNav } from '@/components/panel/NavigationMobile'
import { CartesTableaux } from '@/components/panel/CartesTableaux'

/* Téléphone (04/12) : la feuille « Plus » range les 50 entrées du menu par
   métier, au lieu d'une liste de 50 lignes. L'ordre du menu est conservé dans
   chaque groupe ; une entrée sans groupe tombe dans « Autres ». */
const GROUPES_ADMIN: Record<string, string> = {
    '/admin': 'Pilotage', '/admin/recherche': 'Pilotage', '/admin/radar': 'Pilotage', '/admin/analytics': 'Pilotage',
    '/admin/analytics-live': 'Pilotage', '/admin/rapport-hebdo': 'Pilotage',
    '/admin/dossiers': 'Clients et dossiers', '/admin/leads-oracle': 'Clients et dossiers', '/admin/classement-client': 'Clients et dossiers',
    '/admin/nationalite': 'Clients et dossiers', '/admin/nationalite/faq': 'Clients et dossiers', '/admin/genealogie': 'Clients et dossiers',
    '/admin/documents#myafro': 'Clients et dossiers', '/admin/contrats': 'Clients et dossiers', '/admin/fiches-suivi': 'Clients et dossiers',
    '/admin/rendez-vous': 'Clients et dossiers', '/admin/disponibilites': 'Clients et dossiers',
    '/admin/evenements': 'Événements et séjours', '/admin/sejours': 'Événements et séjours', '/admin/demandes-sejour': 'Événements et séjours',
    '/admin/logements': 'Événements et séjours', '/admin/logements/prospects': 'Événements et séjours', '/admin/sponsors': 'Événements et séjours',
    '/admin/proposals': 'Événements et séjours',
    '/admin/comptabilite': 'Finances', '/admin/facturation': 'Finances', '/admin/liens-paiement': 'Finances', '/admin/orders': 'Finances',
    '/admin/coupons': 'Finances', '/admin/boutique': 'Finances', '/admin/inventory': 'Finances', '/admin/grille-tarifaire': 'Finances',
    '/admin/settings/currency': 'Finances',
    '/admin/messages': 'Communication', '/admin/notifications': 'Communication', '/admin/email-templates': 'Communication',
    '/admin/newsletter': 'Communication', '/admin/partenaires': 'Communication', '/admin/blog': 'Communication',
    '/admin/community-manager': 'Communication', '/admin/traductions': 'Communication',
    '/admin/frontend': 'Site et services', '/admin/pretres-fa': 'Site et services', '/admin/permis-types': 'Site et services',
    '/admin/auto-ecoles': 'Site et services',
    '/admin/users': 'Réglages et sécurité', '/admin/settings': 'Réglages et sécurité', '/admin/settings/erp': 'Réglages et sécurité',
    '/admin/settings/ai': 'Réglages et sécurité', '/admin/securite': 'Réglages et sécurité', '/admin/settings/2fa': 'Réglages et sécurité',
    '/admin/rgpd': 'Réglages et sécurité', '/admin/sauvegarde': 'Réglages et sécurité',
}
const ORDRE_GROUPES = ['Pilotage', 'Clients et dossiers', 'Événements et séjours', 'Finances', 'Communication', 'Site et services', 'Réglages et sécurité', 'Autres']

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
    const [scrolled, setScrolled] = useState(false)
    const [isSidebarOpen, setIsSidebarOpen] = useState(true)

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

    // Le contenu défile dans un conteneur interne (le body ne bouge pas) :
    // écouter `window` ne déclenchait jamais l'ombre du header.
    useEffect(() => {
        const el = document.getElementById('admin-content-scroll')
        if (!el) return
        const handleScroll = () => setScrolled(el.scrollTop > 20)
        el.addEventListener('scroll', handleScroll)
        return () => el.removeEventListener('scroll', handleScroll)
    }, [pathname])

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

    const menuItems = [
        { title: 'Dashboard', icon: LayoutDashboard, href: '/admin' },
        { title: 'Recherche', icon: Search, href: '/admin/recherche' },
        { title: 'Radar IA', icon: Radar, href: '/admin/radar' },
        { title: 'Smart Slides', icon: Sparkles, href: '/admin/proposals' },
        { title: 'Demandes de séjour', icon: Sparkles, href: '/admin/demandes-sejour' },
        { title: 'Événements', icon: Calendar, href: '/admin/evenements' },
        { title: t('Séjours événementiels'), icon: Building2, href: '/admin/sejours' },
        { title: 'Sponsors', icon: Star, href: '/admin/sponsors' },
        { title: 'Analytics', icon: BarChart3, href: '/admin/analytics' },
        { title: 'Visiteurs Live', icon: Activity, href: '/admin/analytics-live' },
        { title: 'Frontend', icon: Palette, href: '/admin/frontend' },
        { title: 'Grille Tarifaire', icon: Layers, href: '/admin/grille-tarifaire' },
        { title: 'Fiches de suivi', icon: ClipboardText, href: '/admin/fiches-suivi' },
        { title: 'Prêtres Fa', icon: Sparkles, href: '/admin/pretres-fa' },
        { title: 'Catégories permis', icon: Car, href: '/admin/permis-types' },
        { title: 'Auto-écoles', icon: Car, href: '/admin/auto-ecoles' },
        { title: 'Rendez-vous', icon: Calendar, href: '/admin/rendez-vous', badge: rdvEnAttente },
        { title: 'Disponibilités', icon: Calendar, href: '/admin/disponibilites' },
        { title: 'Dossiers', icon: FileText, href: '/admin/dossiers' },
        { title: 'Leads Oracle', icon: Compass, href: '/admin/leads-oracle' },
        { title: 'Classement Client', icon: BarChart3, href: '/admin/classement-client', badge: relancesDue },
        { title: 'Sauvegarde', icon: Archive, href: '/admin/sauvegarde' },
        { title: 'Dossiers MyAfroOrigins', icon: FolderOpen, href: '/admin/documents#myafro' },
        { title: 'Rapport Hebdo', icon: FileText, href: '/admin/rapport-hebdo' },
        { title: 'Contrats', icon: FileSignature, href: '/admin/contrats' },
        { title: 'Demandes Nat.', icon: Globe, href: '/admin/nationalite' },
        { title: 'Plan de composition de Famille', icon: GitFork, href: '/admin/genealogie' },
        { title: 'FAQ Nationalité', icon: HelpCircle, href: '/admin/nationalite/faq' },

        { title: 'Emails', icon: Mail, href: '/admin/email-templates' },
        { title: 'Newsletter', icon: Megaphone, href: '/admin/newsletter' },
        { title: 'Comptabilité', icon: Landmark, href: '/admin/comptabilite' },
        { title: 'Facturation (ERP)', icon: Calculator, href: '/admin/facturation' },
        { title: 'Liens de Paiement', icon: Send, href: '/admin/liens-paiement' },
        { title: 'Inventaire', icon: Box, href: '/admin/inventory' },
        { title: 'Boutique', icon: ShoppingBag, href: '/admin/boutique' },
        { title: 'Logements', icon: Building2, href: '/admin/logements' },
        { title: 'Prospects Logement', icon: Building2, href: '/admin/logements/prospects' },
        { title: 'Commandes', icon: Receipt, href: '/admin/orders' },
        { title: 'Coupons', icon: Tag, href: '/admin/coupons' },
        { title: 'Messages', icon: MessageSquare, href: '/admin/messages', badge: unreadMessages },
        { title: 'Notifications', icon: Bell, href: '/admin/notifications', badge: unreadNotifications },
        /* Candidatures + répertoire partenaires : l'agent a cette entrée (avec
           badge) depuis longtemps ; l'admin n'y accédait que via « Frontend ». */
        { title: 'Partenaires', icon: Handshake, href: '/admin/partenaires', badge: unreadPartenaires },
        /* Blog : même situation (entrée directe côté agent, cachée côté admin). */
        { title: 'Blog', icon: BookOpen, href: '/admin/blog' },
        { title: 'Community Mgr', icon: Megaphone, href: '/admin/community-manager' },
        { title: 'Traductions', icon: Languages, href: '/admin/traductions' },
        { title: 'Utilisateurs', icon: UserCog, href: '/admin/users' },
        { title: 'Réglages', icon: Settings, href: '/admin/settings' },
        { title: 'Devises (ERP)', icon: Coins, href: '/admin/settings/currency' },
        { title: 'Réglages ERP', icon: ShieldCheck, href: '/admin/settings/erp' },
        /* Fournisseur/modèle IA (table ai_config) : page finie mais sans
           aucun lien entrant — ni menu, ni hub Réglages. */
        { title: 'Config IA', icon: Brain, href: '/admin/settings/ai' },
        { title: 'Sécurité WAF', icon: ShieldAlert, href: '/admin/securite' },
        { title: '2FA : Auth Admin', icon: KeyRound, href: '/admin/settings/2fa' },
        { title: 'Centre RGPD', icon: ShieldCheck, href: '/admin/rgpd' },
    ]

    if (isLoginPage) {
        return <>{children}</>
    }

    // ─── Téléphone : 4 onglets + « Plus » groupé ───
    const ongletsMobiles: ElementNav[] = [
        { titre: t('Tableau'), href: '/admin', icone: LayoutDashboard },
        { titre: t('Dossiers'), href: '/admin/dossiers', icone: FileText },
        { titre: t('Séjours'), href: '/admin/sejours', icone: Building2 },
        { titre: t('Messages'), href: '/admin/messages', icone: MessageSquare, badge: unreadMessages },
    ]
    const sectionsMobiles: SectionNav[] = ORDRE_GROUPES.map(g => ({
        titre: t(g),
        elements: menuItems
            .filter(i => (GROUPES_ADMIN[i.href] ?? 'Autres') === g)
            .map(i => ({ titre: t(i.title), href: i.href, icone: i.icon, badge: i.badge })),
    })).filter(s => s.elements.length)
    const titreMobile = titrePage(pathname || '', sectionsMobiles, '/admin', t('Administration'))

    // ═══ Reusable Sidebar Content ═══
    const renderSidebarContent = (compact = false) => (
        <>
            {/* Header */}
            <div className={cn('relative', compact ? 'p-3 pb-4' : 'p-5 pb-6')}>
                <div className={cn('flex items-center', compact ? 'justify-center' : 'gap-3')}>
                    <div className="w-10 h-10 rounded-xl bg-benin-gradient p-0.5 flex-shrink-0 shadow-[0_0_20px_rgba(252,209,22,0.3)]">
                        <div className="w-full h-full bg-[#0a0f18] rounded-[10px] flex items-center justify-center">
                            <Globe size={20} className="text-[#FCD116]" />
                        </div>
                    </div>
                    {!compact && (
                        <motion.div
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            className="overflow-hidden whitespace-nowrap"
                        >
                            <p className="text-lg font-black font-heading tracking-tight text-white">Retour Gagnant</p>
                            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-[0.15em] mt-0.5"><T>Administration</T></p>
                        </motion.div>
                    )}
                </div>
            </div>

            {/* Navigation */}
            <nav className="flex-1 overflow-y-auto px-2.5 space-y-1 py-2 scrollbar-premium">
                {menuItems.map((item) => {
                    const isActive = pathname === item.href
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                                'group relative flex items-center gap-3 rounded-xl transition-all duration-200',
                                compact ? 'justify-center p-3' : 'px-3 py-2.5',
                                isActive
                                    ? 'bg-gradient-to-r from-[#FCD116]/15 to-transparent text-[#FCD116]'
                                    : 'text-gray-500 hover:bg-white/5 hover:text-white'
                            )}
                        >
                            {isActive && (
                                <motion.div
                                    layoutId="admin-sidebar-active"
                                    className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[#FCD116] shadow-[0_0_12px_rgba(252,209,22,0.6)]"
                                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                                />
                            )}
                            <item.icon
                                size={18}
                                className={cn(
                                    'flex-shrink-0 transition-all',
                                    isActive ? 'text-[#FCD116]' : 'group-hover:text-[#FCD116]/70'
                                )}
                            />
                            {!compact && (
                                <span className="text-[13px] font-semibold truncate flex-1">
                                    {item.title}
                                </span>
                            )}
                            
                            {/* BADGE */}
                            {item.badge !== undefined && item.badge > 0 && (
                                <span className={cn(
                                    "bg-[#E8112D] text-white text-[10px] font-bold rounded-full flex items-center justify-center",
                                    compact ? "absolute top-1 right-1 w-4 h-4 text-[8px]" : "w-5 h-5 ml-auto"
                                )}>
                                    {item.badge > 99 ? '99+' : item.badge}
                                </span>
                            )}
                        </Link>
                    )
                })}
            </nav>

            {/* Footer / User Profile */}
            <div className={cn('border-t border-white/5', compact ? 'p-2' : 'p-3')}>
                {!compact ? (
                    <div className="space-y-2">
                        <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.02] border border-white/5">
                            <div className="w-9 h-9 rounded-full bg-benin-gradient p-0.5 flex-shrink-0">
                                <div className="w-full h-full bg-[#0a0f18] rounded-full flex items-center justify-center">
                                    <User size={16} className="text-gray-400" />
                                </div>
                            </div>
                            <div className="flex-1 overflow-hidden">
                                <p className="text-xs font-bold text-white truncate">{user?.email?.split('@')[0] || 'Admin'}</p>
                                <p className="text-[10px] text-gray-400 truncate"><T>Administration</T></p>
                            </div>
                        </div>
                        <button
                            onClick={() => logout()}
                            className="flex items-center gap-2.5 w-full px-3 py-2 text-red-400/70 hover:text-red-400 hover:bg-red-500/8 rounded-lg transition-all group text-[11px] font-bold"
                        >
                            <LogOut size={14} className="group-hover:-translate-x-0.5 transition-transform" />
                            <span><T>DÉCONNEXION</T></span>
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-col items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-benin-gradient flex items-center justify-center text-white font-bold text-[10px]">
                            {user?.email?.charAt(0).toUpperCase() || 'A'}
                        </div>
                        <button onClick={() => logout()} title={t("Déconnexion")} className="p-2 text-red-400/70 hover:text-red-400 hover:bg-red-500/8 rounded-lg transition-all">
                            <LogOut size={16} />
                        </button>
                    </div>
                )}
            </div>
        </>
    )

    return (
        <Authenticated
            key="admin-auth"
            fallback={<LoginRedirect />}
        >
            <ThemeProvider panel="admin" defaultTheme="dark">
            {/* h-[100dvh] : 100vh dépasse la zone visible sur mobile (barre
                d'URL) et coupait le bas du panel. */}
            <div className="flex h-[100dvh] text-white font-sans overflow-hidden" style={{ background: 'var(--panel-bg)', color: 'var(--panel-text)' }}>
                {/* ═══════════ DESKTOP SIDEBAR ═══════════ */}
                <motion.aside
                    initial={false}
                    animate={{ width: isSidebarOpen ? 260 : 68 }}
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    className="hidden md:flex h-full border-r flex-col relative z-50 overflow-hidden shadow-[10px_0_30px_rgba(0,0,0,0.5)]"
                    style={{ background: 'var(--panel-surface)', borderColor: 'var(--panel-border)' }}
                >
                    <div className="absolute top-0 left-0 w-full h-[300px] bg-benin-gradient opacity-10 blur-[100px] pointer-events-none" />
                    {renderSidebarContent(!isSidebarOpen)}
                </motion.aside>

                {/* ═══════════ MAIN CONTENT ═══════════ */}
                <main className="flex-1 flex flex-col overflow-hidden relative">
                    {/* Background Pattern : halos décoratifs (quasi invisibles en
                        mode clair via .admin-bg-glow pour éviter toute sensation de voile) */}
                    <div className="admin-bg-glow absolute inset-0 z-0 pointer-events-none overflow-hidden">
                        <div className="absolute top-[20%] left-[30%] w-[800px] h-[800px] bg-[#008751]/5 rounded-full blur-[150px]" />
                        <div className="absolute bottom-[10%] right-[10%] w-[600px] h-[600px] bg-[#E8112D]/5 rounded-full blur-[120px]" />
                    </div>

                    {/* ═══ TOP NAVBAR ═══ */}
                    <header
                        className={cn(
                            'h-14 lg:h-16 flex items-center px-4 lg:px-6 justify-between transition-all relative z-40',
                            'backdrop-blur-xl border-b',
                            scrolled && 'shadow-[0_4px_30px_rgba(0,0,0,0.4)]'
                        )}
                        style={{
                            background: 'color-mix(in srgb, var(--panel-bg) 80%, transparent)',
                            borderColor: 'var(--panel-border)',
                        }}
                    >
                        {/* Téléphone : titre de la page ; le menu est dans l'onglet « Plus ». */}
                        <p className="md:hidden min-w-0 flex-1 truncate text-[17px] font-semibold" style={{ color: 'var(--panel-text-heading)' }}>
                            {titreMobile}
                        </p>
                        <Link href="/admin/notifications" aria-label={unreadNotifications ? t('Notifications : {n} non lues', { n: unreadNotifications }) : t('Notifications')}
                            className="md:hidden relative grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ color: 'var(--panel-text-heading)' }}>
                            <Bell size={22} />
                            {unreadNotifications > 0 && (
                                <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#B91C1C] px-1 text-[11px] font-bold leading-none text-[#fff]">
                                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                                </span>
                            )}
                        </Link>

                        <div className="hidden md:flex items-center gap-3">
                            {/* Desktop sidebar toggle */}
                            <button
                                onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                                className="hidden md:flex p-2 rounded-lg hover:bg-white/5 transition-colors text-gray-400"
                                title={isSidebarOpen ? 'Réduire' : 'Agrandir'}
                            >
                                {isSidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
                            </button>

                        </div>

                        <div className="hidden md:flex items-center gap-2">
                            <ThemeToggle />
                            <Link href="/admin/notifications" title="Notifications" aria-label="Notifications" className="p-2 rounded-lg hover:bg-white/5 text-gray-400 hover:text-white transition-all">
                                <Bell size={17} />
                            </Link>
                            {/* « Aide » retiré : aucune page d'aide admin n'existe (bouton sans effet). */}

                            {/* Assistant : ouvre l'assistant de rédaction du tableau de bord (ancre #assistant). */}
                            <Link href="/admin#assistant" className="flex items-center gap-1.5 bg-[#FCD116]/10 hover:bg-[#FCD116]/20 text-[#FCD116] border border-[#FCD116]/20 px-3 py-1.5 rounded-xl transition-all text-[10px] font-black tracking-widest">
                                <Sparkles size={14} />
                                <span className="hidden sm:inline"><T>Assistant</T></span>
                            </Link>

                            {/* Avatar */}
                            <div className="w-8 h-8 rounded-full bg-benin-gradient flex items-center justify-center text-white font-bold text-[11px] shadow-lg cursor-pointer">
                                {user?.email?.charAt(0).toUpperCase() || 'A'}
                            </div>
                        </div>
                    </header>

                    {/* ═══ CONTENT ═══ */}
                    <div id="admin-content-scroll" className="flex-1 overflow-y-auto relative z-10 scrollbar-premium">
                        <div className="p-4 lg:p-6 xl:p-8 max-w-[1600px] mx-auto pb-20">
                            {/* Transition de page : léger glissement SANS fondu
                                d'opacité : le fondu restait parfois bloqué à mi-
                                course et donnait un voile « flou » sur tout le panel. */}
                            <motion.div
                                key={pathname}
                                initial={{ y: 8 }}
                                animate={{ y: 0 }}
                                style={{ opacity: 1 }}
                                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                            >
                                {children}
                            </motion.div>
                        </div>
                    </div>
                    <CartesTableaux racine="admin-content-scroll" />

                    {/* ═══ TÉLÉPHONE : ONGLETS EN BAS ═══ */}
                    <BarreOngletsMobile
                        onglets={ongletsMobiles}
                        sections={sectionsMobiles}
                        racine="/admin"
                        entete={
                            <div className="flex items-center gap-3">
                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#008751] text-[16px] font-bold text-[#fff]">
                                    {user?.email?.charAt(0).toUpperCase() || 'A'}
                                </span>
                                <span className="min-w-0">
                                    <span className="block truncate text-[17px] font-semibold" style={{ color: 'var(--panel-text-heading)' }}>{user?.email?.split('@')[0] || t('Administration')}</span>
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
                                    className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4 text-[16px] font-semibold text-[#B91C1C] [[data-theme=dark]_&]:text-[#FCA5A5]">
                                    <LogOut size={22} /> {t('Se déconnecter')}
                                </button>
                            </div>
                        }
                    />
                </main>
            </div>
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
        <div className="min-h-screen bg-[#05080a] flex items-center justify-center">
            <div className="flex flex-col items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-benin-gradient p-0.5 shadow-[0_0_20px_rgba(252,209,22,0.3)]">
                    <div className="w-full h-full bg-[#05080a] rounded-[10px] flex items-center justify-center">
                        <ShieldCheck size={24} className="text-[#FCD116]" />
                    </div>
                </div>
                <p className="text-gray-500 text-sm font-bold uppercase tracking-widest animate-pulse">
                    Redirection...
                </p>
            </div>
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
