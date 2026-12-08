import type { Metadata, Viewport } from 'next'
import AgentShell from './AgentShell'

// Espace agent : coquille cliente dans AgentShell.tsx. Ce fichier serveur
// porte ce qu'un composant client ne peut pas exporter (04/12) :
//  • son propre manifeste : « Ajouter à l'écran d'accueil » depuis l'espace
//    agent ouvre l'espace agent, pas l'accueil du site ;
//  • viewport-fit=cover : les zones de sécurité (encoche, barre d'accueil)
//    deviennent mesurables par env(safe-area-inset-*), utilisées par les
//    onglets du bas et le scanner.
export const metadata: Metadata = {
    manifest: '/manifest-agent.json',
    appleWebApp: { capable: true, title: 'RGB agent', statusBarStyle: 'black-translucent' },
}

export const viewport: Viewport = {
    themeColor: '#0F1A30',
    viewportFit: 'cover',
}

export default function AgentLayout({ children }: { children: React.ReactNode }) {
    return <AgentShell>{children}</AgentShell>
}
