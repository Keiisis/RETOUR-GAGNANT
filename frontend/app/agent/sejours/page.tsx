import SejoursManager from '@/components/sejours/SejoursManager'

// Même saisie de l'offre que l'admin (prix, coûts, capacités, horaires :
// décision de Kevin), réservations et attribution ; tableau de bord simplifié.
export default function AgentSejoursPage() {
    return <SejoursManager mode="agent" />
}
