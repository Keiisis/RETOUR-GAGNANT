'use client'

// Frais de livraison par zone, lus dans le barème serveur (lib/boutique-tarifs),
// affichés dans la devise choisie. Toujours visibles : jamais dans un volet fermé.

import { useTranslation } from '@/lib/translation'
import { usePrixBoutique } from './Devise'
import { fraisParZone } from './vitrine'

/** Lignes « zone : frais » pour une liste de définitions (<dl>). */
export function LignesLivraison({ classeLigne, classeTerme, classeValeur }: {
    classeLigne: string
    classeTerme: string
    classeValeur: string
}) {
    const { t } = useTranslation()
    const { prix } = usePrixBoutique()
    return (
        <>
            {fraisParZone().map(z => (
                <div key={z.zone} className={classeLigne}>
                    <dt className={classeTerme}>{t(z.libelle)}</dt>
                    <dd className={`tabular-nums ${classeValeur}`}>{z.frais === 0 ? t('Gratuite') : prix(z.frais, 'XOF').principal}</dd>
                </div>
            ))}
        </>
    )
}
