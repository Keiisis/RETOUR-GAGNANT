'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { SquaresFour as LayoutDashboard, FileText, FolderOpen, ChatText as MessageSquare, CalendarDots as CalendarDays, UserCircle, SignOut as LogOut, Bell, Briefcase, GitFork } from '@phosphor-icons/react';
import { ThemeProvider } from '@/lib/theme/ThemeContext'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { BarreOngletsMobile, titrePage, type ElementNav } from '@/components/panel/NavigationMobile'
import { CoquillePanneau, sectionsTelephone, type GroupeMenu } from '@/components/panel/Coquille'
import { CartesTableaux } from '@/components/panel/CartesTableaux'

interface ClientProfile {
    id: string
    email: string
    nom: string | null
    prenom: string | null
    avatar_url: string | null
}

export default function ClientLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const isAuthPage = pathname === '/client/login' || pathname === '/client/register' || pathname === '/client/reset-password' || pathname === '/client/auth-confirm'

    const [client, setClient] = useState<ClientProfile | null>(null)
    const [loading, setLoading] = useState(!isAuthPage)
    const [unreadMessages, setUnreadMessages] = useState(0)
    const [unreadNotifs, setUnreadNotifs] = useState(0)

    useEffect(() => {
        if (isAuthPage) return

        const checkAuth = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.user) { window.location.href = '/client/login'; return }

            const { data: profile } = await supabase
                .from('client_profiles')
                .select('id, email, nom, prenom, avatar_url')
                .eq('id', session.user.id)
                .single()

            if (!profile) { window.location.href = '/client/login?error=no-profile'; return }

            setClient({ ...profile, email: session.user.email || profile.email || '' })
            setLoading(false)
        }

        checkAuth()

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT') window.location.href = '/client/login'
        })
        return () => { subscription.unsubscribe() }
    }, [isAuthPage])

    // Fetch unread messages count + realtime subscription
    useEffect(() => {
        if (isAuthPage || !client) return

        const fetchUnread = async () => {
            const { count } = await supabase
                .from('messages')
                .select('id', { count: 'exact', head: true })
                .or(`client_id.eq.${client.id},email.eq.${client.email}`)
                .eq('lu', false)
            setUnreadMessages(count || 0)
        }

        fetchUnread()

        // Realtime: re-fetch unread count on any message change
        const channel = supabase
            .channel(`client-messages-${client.id}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'messages', filter: `client_id=eq.${client.id}` },
                () => fetchUnread()
            )
            .subscribe()

        return () => { supabase.removeChannel(channel) }
    }, [client, isAuthPage])

    // Notifications non lues + realtime
    useEffect(() => {
        if (isAuthPage || !client) return
        const fetchNotifs = async () => {
            const { count } = await supabase
                .from('notifications')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', client.id)
                .eq('is_read', false)
            setUnreadNotifs(count || 0)
        }
        fetchNotifs()
        const channel = supabase
            .channel(`client-notifs-${client.id}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${client.id}` }, () => fetchNotifs())
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [client, isAuthPage])

    const handleLogout = useCallback(async () => {
        await supabase.auth.signOut()
        window.location.href = '/client/login'
    }, [])

    // Pages de connexion : mêmes jetons que l'espace (sans eux, les couleurs des panneaux ne sont pas définies).
    if (isAuthPage) return <ThemeProvider panel="client" defaultTheme="light">{children}</ThemeProvider>

    // Chargement : la coquille vide, sans écran décoré.
    if (loading) {
        return (
            <ThemeProvider panel="client" defaultTheme="light">
                <div className="h-[100dvh]" style={{ background: 'var(--panel-bg)' }} role="status" aria-label="Chargement de votre espace" />
            </ThemeProvider>
        )
    }

    const displayName = [client?.prenom, client?.nom].filter(Boolean).join(' ') || client?.email || 'Client'
    /* Menu (phase 2 unslop, 08/12) : 13 entrées → 9. Documents, factures et
       téléchargements d'un côté ; profil, sécurité et signature de l'autre,
       en onglets. */
    const groupes: GroupeMenu[] = [{ liens: [
        { titre: 'Accueil', href: '/client/dashboard', icone: LayoutDashboard },
        { titre: 'Mon dossier', href: '/client/dossier', icone: FolderOpen },
        { titre: 'Plan de famille', href: '/client/genealogie', icone: GitFork },
        { titre: 'Mes services', href: '/client/services', icone: Briefcase },
        { titre: 'Documents', href: '/client/documents', icone: FileText, onglets: [
            { titre: 'Mes documents', href: '/client/documents' },
            { titre: 'Factures et commandes', href: '/client/factures' },
            { titre: 'Téléchargements', href: '/client/telechargements' },
        ] },
        { titre: 'Messages', href: '/client/messages', icone: MessageSquare, badge: unreadMessages },
        { titre: 'Notifications', href: '/client/notifications', icone: Bell, badge: unreadNotifs },
        { titre: 'Rendez-vous', href: '/client/rendez-vous', icone: CalendarDays },
        { titre: 'Mon compte', href: '/client/profil', icone: UserCircle, onglets: [
            { titre: 'Profil', href: '/client/profil' },
            { titre: 'Sécurité', href: '/client/securite' },
            { titre: 'Signature', href: '/client/signature' },
        ] },
    ] }]
    // Téléphone : 4 onglets + « Plus » (le reste de l'espace).
    const ongletsMobiles: ElementNav[] = [
        { titre: 'Accueil', href: '/client/dashboard', icone: LayoutDashboard },
        { titre: 'Dossier', href: '/client/dossier', icone: FolderOpen },
        { titre: 'Documents', href: '/client/documents', icone: FileText },
        { titre: 'Messages', href: '/client/messages', icone: MessageSquare, badge: unreadMessages },
    ]
    const sectionsMobiles = sectionsTelephone(groupes, 'Mon espace', LayoutDashboard)
    const titreMobile = titrePage(pathname, sectionsMobiles, '/client/dashboard', 'Mon espace')
    const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)

    return (
        <ThemeProvider panel="client" defaultTheme="light">
        <CoquillePanneau
            espace="Mon espace"
            racine="/client/dashboard"
            groupes={groupes}
            idDefilement="client-content-scroll"
            utilisateur={{ nom: displayName, detail: client?.email }}
            onDeconnexion={handleLogout}
            notifications={{ href: '/client/notifications', nonLues: unreadNotifs }}
            enteteMobile={
                <>
                    {/* Téléphone : titre de la page ; le menu est dans l'onglet « Plus ». */}
                    <p className="md:hidden min-w-0 flex-1 truncate text-[17px] font-semibold" style={{ color: 'var(--panel-text-heading)' }}>{titreMobile}</p>
                    <Link href="/client/notifications" aria-label={unreadNotifs ? `Notifications : ${unreadNotifs} non lues` : 'Notifications'}
                        className="md:hidden relative grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ color: 'var(--panel-text-heading)' }}>
                        <Bell size={22} />
                        {unreadNotifs > 0 && (
                            <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#B91C1C] px-1 text-xs font-medium leading-none text-[#fff]">
                                {unreadNotifs > 99 ? '99+' : unreadNotifs}
                            </span>
                        )}
                    </Link>
                </>
            }
            apres={
                <>
                    <CartesTableaux racine="client-content-scroll" />

                    {/* Téléphone : onglets en bas (dans le flux : le contenu ne passe jamais dessous) */}
                    <BarreOngletsMobile
                        onglets={ongletsMobiles}
                        sections={sectionsMobiles}
                        racine="/client/dashboard"
                        entete={
                            <div className="flex items-center gap-3">
                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#008751] text-[16px] font-medium text-[#fff]">{initials}</span>
                                <span className="min-w-0">
                                    <span className="block truncate text-[17px] font-semibold" style={{ color: 'var(--panel-text-heading)' }}>{displayName}</span>
                                    <span className="block truncate text-[14px]" style={{ color: 'var(--panel-text-muted)' }}>{client?.email}</span>
                                </span>
                            </div>
                        }
                        pied={
                            <div className="grid gap-2">
                                <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4">
                                    <span className="text-[16px] font-medium" style={{ color: 'var(--panel-text-heading)' }}>Thème clair ou sombre</span>
                                    <ThemeToggle size={20} />
                                </div>
                                <button type="button" onClick={handleLogout}
                                    className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-[var(--panel-badge-bg)] px-4 text-[16px] font-semibold text-panel-retard">
                                    <LogOut size={22} /> Se déconnecter
                                </button>
                            </div>
                        }
                    />
                </>
            }
        >
            {children}
        </CoquillePanneau>
        </ThemeProvider>
    )
}
