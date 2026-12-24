import AbonnesNewsletter from '@/components/panel/AbonnesNewsletter'
import { EnTetePage } from '@/components/panel/ui'

export default function AgentNewsletterPage() {
    return (
        <div className="mx-auto max-w-5xl md:p-6">
            <EnTetePage titre="Newsletter" contexte="Ajoutez les personnes qui veulent recevoir nos nouvelles. L’administration envoie les campagnes." />
            <AbonnesNewsletter />
        </div>
    )
}
