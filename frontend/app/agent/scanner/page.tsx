'use client'

// Onglet central « Scanner » de l'espace agent (téléphone) : le scanner
// plein écran, réglé sur la cible mémorisée ou sur celle du jour (prochain
// départ, événement du jour). Fermer ramène à la page d'avant.
import { useRouter } from 'next/navigation'
import TicketScanner from '@/components/agent/TicketScanner'

export default function PageScanner() {
    const router = useRouter()
    const fermer = () => {
        if (window.history.length > 1) router.back()
        else router.push('/agent')
    }
    return <TicketScanner onClose={fermer} />
}
