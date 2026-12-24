'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { isLogementAgent } from '@/lib/logement-access'
import { AgentCallCenter } from '@/components/agent/AgentCallCenter'
import { SquaresFour as LayoutDashboard, FileText, ChatText as MessageSquare, Users as UsersIcon, Compass, CalendarDots as CalendarDays, FolderOpen, PaperPlaneTilt as Send, SignOut as LogOut, Bell, TrendUp as TrendingUp, BookOpen, UserGear as UserCog, Globe, Handshake, Crosshair as Radar, MonitorPlay, Bank as Landmark, Envelope as Mail, Buildings as Building2, ClipboardText, QrCode, Ticket, Bed, Megaphone } from '@phosphor-icons/react';
import { useTranslation } from '@/lib/translation'
import { agentHasComptaAccess } from '@/lib/constants/compta'
import { ThemeProvider } from '@/lib/theme/ThemeContext'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { visibleInterval } from '@/lib/visible-interval'
import { BarreOngletsMobile, titrePage, type ElementNav } from '@/components/panel/NavigationMobile'
import { CoquillePanneau, sectionsTelephone, type GroupeMenu } from '@/components/panel/Coquille'
import { PArgent, PCalendrier, PDossier, PMessage, POutils, PPersonne, PTableau } from '@/components/panel/pictos'
import { CartesTableaux } from '@/components/panel/CartesTableaux'
import { pluriel } from '@/lib/utils'

// ═══════════════════════════════════════════
// Types
// ═══════════════════════════════════════════

interface AgentProfile {
    id: string
    email: string
    full_name: string
    role: string
    avatar_url?: string
}

// ═══════════════════════════════════════════
// Inactivity auto-logout (30 min)
// ═══════════════════════════════════════════

const INACTIVITY_TIMEOUT = 30 * 60 * 1000

const useInactivityLogout = (onLogout: () => void) => {
    useEffect(() => {
        let timeout: ReturnType<typeof setTimeout>

        const resetTimer = () => {
            clearTimeout(timeout)
            timeout = setTimeout(onLogout, INACTIVITY_TIMEOUT)
        }

        // « rgb-activite » : émis par le scanner à chaque billet lu. Un agent
        // qui scanne une file sans toucher l'écran n'est pas inactif ; sans
        // cela, la session tombait au bout de 30 min en pleine entrée.
        const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'rgb-activite']
        events.forEach((e) => window.addEventListener(e, resetTimer))
        resetTimer()

        return () => {
            clearTimeout(timeout)
            events.forEach((e) => window.removeEventListener(e, resetTimer))
        }
    }, [onLogout])
}

// ═══════════════════════════════════════════
// Main Layout
// ═══════════════════════════════════════════

export default function AgentShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()

    const isLoginPage = pathname === '/agent/login'
    const { t } = useTranslation()
    const [agent, setAgent] = useState<AgentProfile | null>(null)
    const [loading, setLoading] = useState(!isLoginPage)

    // Unread Counters
    const [unreadMessages, setUnreadMessages] = useState(0)
    const [unreadNotifications, setUnreadNotifications] = useState(0)
    const [unreadVoices, setUnreadVoices] = useState(0)
    const [unreadPartenaires, setUnreadPartenaires] = useState(0)
    const [relancesDue, setRelancesDue] = useState(0)
    const [rdvEnAttente, setRdvEnAttente] = useState(0)

    // Sound notification refs
    const prevUnreadRef = useRef<number | null>(null)
    const notifAudioRef = useRef<HTMLAudioElement | null>(null)

    // ─── Initialize notification audio ───
    useEffect(() => {
        if (typeof window !== 'undefined') {
            notifAudioRef.current = new Audio('data:audio/wav;base64,UklGRigBAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQBAABkAHgAjACgALQAyADcAPAABAEYASwBQAFUAWgBfAGQAbABiAFgATABCAHgALgAkABoAEAAGADw/8j/oP+A/2D/QP8g/wD/4P7A/qD+gP5g/kD+IP4A/uD9wP2g/YD9YP1A/SD9IP0A/eD84Pzg/KD8YPwg/GD8oPyA/ID8oP2A/cD9IP5g/sD/AP8g/0D/YP+A/6D/wP/g/wAAAAIABAAGAAgACgAMAA4AEAASABQAFgAYABoAHAAeACAAIgAkACYAKAAaAAwA/v/w/+L/1P/G/7j/qv+c/47/gP9y/2T/Vv9I/zr/LP8e/xD/')
            notifAudioRef.current.volume = 0.4

            // Request browser notification permission
            if ('Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission()
            }
        }
    }, [])

    // ─── Play sound on new messages ───
    useEffect(() => {
        if (prevUnreadRef.current !== null && unreadMessages > prevUnreadRef.current) {
            // Play notification sound
            notifAudioRef.current?.play().catch(() => {})

            // Browser desktop notification
            if ('Notification' in window && Notification.permission === 'granted') {
                const notif = new Notification('Nouveau message : Retour Gagnant', {
                    body: `Vous avez ${unreadMessages} ${pluriel(unreadMessages, 'message', 'messages')} en attente.`,
                    icon: '/logo.jpg',
                    tag: 'rg-new-message',
                })
                setTimeout(() => notif.close(), 5000)
            }
        }
        prevUnreadRef.current = unreadMessages
    }, [unreadMessages])

    // ─── Auth check ───
    useEffect(() => {
        if (isLoginPage) return

        const checkAuth = async () => {
            // Utilise getSession() : lit les cookies locaux, rapide et fiable
            const { data: { session } } = await supabase.auth.getSession()

            if (!session || !session.user) {
                window.location.href = '/agent/login'
                return
            }

            const user = session.user

            const { data: profile, error: profileError } = await supabase
                .from('user_profiles')
                .select('id, role, full_name, avatar_url')
                .eq('id', user.id)
                .single()

            if (profileError || !profile) {
                // RLS bloque ou profil inexistant → fallback, le middleware a déjà validé
                setAgent({
                    id: user.id,
                    email: user.email || '',
                    full_name: 'Agent',
                    role: 'agent',
                })
                setLoading(false)
                return
            }

            // Seuls les agents purs peuvent accéder à l'espace agent
            // (admin/superadmin → /admin uniquement, conformément à l'isolation stricte des rôles)
            if (profile.role !== 'agent') {
                await supabase.auth.signOut()
                window.location.href = '/agent/login?error=unauthorized'
                return
            }

            setAgent({
                id: user.id,
                email: user.email || '',
                full_name: profile.full_name || 'Agent',
                role: profile.role,
                avatar_url: profile.avatar_url,
            })
            setLoading(false)

            // Mettre à jour last_seen_at (sans attendre)
            fetch('/api/admin/ping', { method: 'POST' }).catch(() => {})
        }

        checkAuth()

        // Écoute les changements de session (expiration, déconnexion depuis un autre onglet)
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') {
                if (event === 'SIGNED_OUT') {
                    window.location.href = '/agent/login'
                }
            }
        })

        return () => { subscription.unsubscribe() }
    }, [isLoginPage])


    // ─── Heartbeat: real-time presence tracking ───
    useEffect(() => {
        if (isLoginPage || !agent?.id) return

        const agentId = agent.id

        const sendHeartbeat = async () => {
            // 1) Essai via l'API (Service Role Key → bypass RLS garanti)
            const apiOk = await fetch('/api/agent/heartbeat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: agentId }),
            }).then(r => r.ok).catch(() => false)

            // 2) Fallback : client browser (si API indispo : dev local sans serveur)
            if (!apiOk) {
                const { error } = await supabase
                    .from('user_profiles')
                    .update({ last_seen_at: new Date().toISOString() })
                    .eq('id', agentId)
                if (error) {
                    console.warn('[Heartbeat] browser client également en échec:', error.message)
                }
            }
        }

        // Présence : seuil « en ligne » = vu il y a < 5 min. Un heartbeat toutes
        // les 120s reste dans la fenêtre, et on met en PAUSE quand l'onglet est en
        // arrière-plan (l'agent n'est pas actif) → économie majeure d'Edge Requests.
        // Retour au premier plan → rejoue immédiatement (statut « en ligne » restauré).
        return visibleInterval(sendHeartbeat, 120_000)
    }, [isLoginPage, agent?.id])

    // ─── Realtime Unread Counts ───
    useEffect(() => {
        if (isLoginPage) return

        // Initial fetch
        const fetchUnread = async () => {
            const [msgRes, notifRes, voiceRes, partRes] = await Promise.all([
                supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).neq('type', 'nationality'),
                supabase.from('messages').select('id', { count: 'exact', head: true }).eq('lu', false).eq('type', 'nationality'),
                supabase.from('voice_messages').select('id', { count: 'exact', head: true }).eq('is_read', false),
                supabase.from('partner_applications').select('id', { count: 'exact', head: true }).eq('is_read', false),
            ])
            setUnreadMessages(msgRes.count || 0)
            setUnreadNotifications(notifRes.count || 0)
            setUnreadVoices(voiceRes.count || 0)
            setUnreadPartenaires(partRes.count || 0)
        }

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

        /* RDV en attente de confirmation : l'admin a ce badge sur « Rendez-vous »,
           l'agent (qui les traite dans l'Agenda) n'en avait aucun. Même
           requête que le tableau de bord agent. */
        const fetchRdv = async () => {
            const { count } = await supabase
                .from('rdv_requests').select('id', { count: 'exact', head: true })
                .eq('statut', 'en_attente')
            setRdvEnAttente(count || 0)
        }

        fetchUnread()
        fetchRelances()
        fetchRdv()

        // Realtime Subscription
        const channel = supabase.channel('agent_layout_badges')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'rdv_requests' }, fetchRdv)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, fetchUnread)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'voice_messages' }, fetchUnread)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'partner_applications' }, fetchUnread)
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [isLoginPage])

    // ─── Logout ───
    const handleLogout = useCallback(async () => {
        // Clear last_seen_at on logout
        if (agent?.id) {
            await supabase
                .from('user_profiles')
                .update({ last_seen_at: null })
                .eq('id', agent.id)
        }
        await supabase.auth.signOut()
        window.location.href = '/agent/login'
    }, [agent])


    // ─── Inactivity auto-logout ───
    useInactivityLogout(handleLogout)

    // Login page: no shell
    if (isLoginPage) return <>{children}</>

    // Chargement : la coquille vide, sans écran décoré (l'authentification prend une fraction de seconde).
    if (loading) {
        return (
            <ThemeProvider panel="agent" defaultTheme="light">
                <div className="h-[100dvh]" style={{ background: 'var(--panel-bg)' }} role="status" aria-label={t('Chargement de l’espace agent')} />
            </ThemeProvider>
        )
    }

    /* Menu rangé par métier (phase 2 unslop, 08/12) : 31 entrées → 26. Les pages
       fusionnées (vocaux, liens de paiement, carte de visite, données personnelles)
       restent en onglets sous la barre du haut et à plat dans « Plus » (téléphone). */
    const groupes: GroupeMenu[] = [
        { titre: t('Pilotage'), icone: PTableau, liens: [
            { titre: t('Tableau de bord'), href: '/agent', icone: LayoutDashboard },
            { titre: t('Performances'), href: '/agent/performances', icone: TrendingUp },
            { titre: t('Rapport hebdo'), href: '/agent/rapport-hebdo', icone: FileText },
        ] },
        { titre: t('Clients et dossiers'), icone: PDossier, liens: [
            { titre: t('Dossiers'), href: '/agent/dossiers', icone: FileText },
            { titre: t('Nationalité'), href: '/agent/nationalite', icone: Globe },
            { titre: t('Clients'), href: '/agent/clients', icone: UsersIcon },
            { titre: t('Tests d’éligibilité'), href: '/agent/leads', icone: Compass },
            { titre: t('Relances clients'), href: '/agent/classement-client', icone: TrendingUp, badge: relancesDue },
            { titre: t('Fiches de suivi'), href: '/agent/fiches-suivi', icone: ClipboardText },
            { titre: t('Documents'), href: '/agent/documents', icone: FolderOpen, onglets: [
                { titre: t('Documents'), href: '/agent/documents' }, { titre: t('Dossiers MyAfroOrigins'), href: '/agent/documents#myafro' }] },
            { titre: t('Contrats'), href: '/agent/contrats', icone: FileText },
        ] },
        { titre: t('Événements et séjours'), icone: PCalendrier, liens: [
            { titre: t('Agenda'), href: '/agent/agenda', icone: CalendarDays, badge: rdvEnAttente },
            { titre: t('Événements'), href: '/agent/evenements', icone: Ticket },
            { titre: t('Séjours'), href: '/agent/sejours', icone: Bed },
            { titre: t('Demandes de séjour'), href: '/agent/demandes-sejour', icone: Compass },
            // Logement : réservé à l'agent nommément autorisé
            ...(isLogementAgent(agent?.id) ? [{ titre: t('Logements'), href: '/agent/logements', icone: Building2, onglets: [
                { titre: t('Logements'), href: '/agent/logements' }, { titre: t('Prospects'), href: '/agent/logements/prospects' }] }] : []),
            { titre: t('Propositions de voyage'), href: '/agent/presentations', icone: MonitorPlay },
        ] },
        { titre: t('Finances'), icone: PArgent, liens: [
            { titre: t('Devis et factures'), href: '/agent/devis', icone: Send, onglets: [
                { titre: t('Devis et factures'), href: '/agent/devis' }, { titre: t('Liens de paiement'), href: '/agent/liens-paiement' }] },
            { titre: t('Grille tarifaire'), href: '/agent/grille-tarifaire', icone: Landmark },
            // Comptabilité : visible uniquement pour Ornel (décision boss 2026-07-16)
            ...(agentHasComptaAccess(agent?.email) ? [{ titre: t('Comptabilité'), href: '/agent/comptabilite', icone: Landmark }] : []),
        ] },
        { titre: t('Communication'), icone: PMessage, liens: [
            { titre: t('Messages'), href: '/agent/messages', icone: MessageSquare, badge: unreadMessages + unreadVoices, onglets: [
                { titre: t('Messages'), href: '/agent/messages' }, { titre: t('Vocaux'), href: '/agent/vocaux' }] },
            { titre: t('Notifications'), href: '/agent/notifications', icone: Bell, badge: unreadNotifications },
            { titre: t('Rédiger un e-mail'), href: '/agent/rediger-mails', icone: Mail },
            { titre: t('Newsletter'), href: '/agent/newsletter', icone: Megaphone },
            { titre: t('Partenaires'), href: '/agent/partenaires', icone: Handshake, badge: unreadPartenaires },
            { titre: t('Blog'), href: '/agent/blog', icone: BookOpen },
        ] },
        { titre: t('Outils'), icone: POutils, liens: [
            { titre: t('Recherche de prestataires'), href: '/agent/radar', icone: Radar },
            { titre: t('Base de connaissance'), href: '/agent/wiki', icone: BookOpen },
        ] },
        { titre: t('Mon compte'), icone: PPersonne, liens: [
            { titre: t('Mon compte'), href: '/agent/profil', icone: UserCog, onglets: [
                { titre: t('Profil'), href: '/agent/profil' },
                { titre: t('Carte de visite'), href: '/agent/ma-carte-de-visite' },
                { titre: t('Données personnelles'), href: '/agent/rgpd' },
            ] },
        ] },
    ]

    // ─── Téléphone (< 768 px) : onglets en bas, le reste dans « Plus » ───
    // Les agents de terrain n'ont que leur téléphone : le Scanner est au centre.
    // « Billets » : « Événements » (69 px en Geist 12 px) ne laisse que 1,5 px de marge à 360 px (colonne de 72 px) ;
    // l'onglet mène aux inscrits et aux billets à scanner. Le menu et le titre de la page gardent « Événements ».
    const ongletsMobiles: ElementNav[] = [
        { titre: t('Billets'), href: '/agent/evenements', icone: Ticket },
        { titre: t('Séjours'), href: '/agent/sejours', icone: Bed },
        { titre: t('Scanner'), href: '/agent/scanner', icone: QrCode, principal: true },
        { titre: t('Messages'), href: '/agent/messages', icone: MessageSquare, badge: unreadMessages },
    ]
    const sectionsMobiles = sectionsTelephone(groupes, t('Espace agent'), LayoutDashboard)
    const titreMobile = pathname === '/agent/scanner'
        ? t('Scanner')
        : titrePage(pathname || '', sectionsMobiles, '/agent', t('Bureau agent'))

    return (
        <ThemeProvider panel="agent" defaultTheme="light">
        <AgentCallCenter />
        <CoquillePanneau
            espace={t('Espace agent')}
            racine="/agent"
            groupes={groupes}
            idDefilement="agent-content-scroll"
            utilisateur={{ nom: agent?.full_name || t('Agent'), detail: agent?.email }}
            onDeconnexion={handleLogout}
            notifications={{ href: '/agent/notifications', nonLues: unreadNotifications }}
            /* Zone de sécurité haute : l'appli installée (plein écran) passe sous la barre d'état. */
            classeEntete="h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)]"
            enteteMobile={
                <>
                    {/* Téléphone : titre de la page ; le menu est dans l'onglet « Plus ». */}
                    <p className="md:hidden min-w-0 flex-1 truncate text-[17px] font-semibold text-[color:var(--panel-text-heading)]">
                        {titreMobile}
                    </p>
                    {/* Téléphone : notifications, avec le vrai nombre non lu. */}
                    <Link href="/agent/notifications" aria-label={unreadNotifications ? t('Notifications : {n} non lues', { n: unreadNotifications }) : t('Notifications')}
                        className="md:hidden relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-[color:var(--panel-text-heading)]">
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
                    <CartesTableaux racine="agent-content-scroll" />

                    {/* ═══ TÉLÉPHONE : ONGLETS EN BAS (dans le flux : le contenu ne passe jamais dessous) ═══ */}
                    <BarreOngletsMobile
                        onglets={ongletsMobiles}
                        sections={sectionsMobiles}
                        racine="/agent"
                        entete={
                            <div className="flex items-center gap-3">
                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#008751] text-[16px] font-medium text-[#fff]">
                                    {agent?.full_name?.charAt(0).toUpperCase() || 'A'}
                                </span>
                                <span className="min-w-0">
                                    <span className="block truncate text-[17px] font-semibold text-[color:var(--panel-text-heading)]">{agent?.full_name || t('Agent')}</span>
                                    <span className="block text-[14px] text-[color:var(--panel-text-muted)]">{t('Agent terrain')}</span>
                                </span>
                            </div>
                        }
                        pied={
                            <div className="grid gap-2">
                                <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4">
                                    <span className="text-[16px] font-medium text-[color:var(--panel-text-heading)]">{t('Thème clair ou sombre')}</span>
                                    <ThemeToggle size={20} />
                                </div>
                                <button type="button" onClick={handleLogout}
                                    className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4 text-[16px] font-semibold text-panel-retard">
                                    <LogOut size={22} /> {t('Se déconnecter')}
                                </button>
                            </div>
                        }
                    />
                </>
            }
        >
            {/* /agent/blog ré-exporte l'écran de /admin/blog (fichier en attente, non modifié) : il garde,
                comme dans l'administration, les anciennes règles du thème clair ([data-heritage], globals.css). */}
            {/^\/agent\/blog(\/|$)/.test(pathname || '') ? <div data-heritage>{children}</div> : children}
        </CoquillePanneau>
        </ThemeProvider>
    )
}
