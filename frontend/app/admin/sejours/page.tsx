import SejoursManager from '@/components/sejours/SejoursManager'

// Séjours événementiels (Vodun Days 2027…) : offre, réservations, attribution,
// passagers et tableau de bord complet (chiffre d'affaires, coûts, marge).
export default function AdminSejoursPage() {
    return <SejoursManager mode="admin" />
}
