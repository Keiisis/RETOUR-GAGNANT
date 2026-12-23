'use client'

// Devise d'affichage de la boutique : choix FCFA / euro mémorisé dans le
// navigateur (localStorage), partagé par le catalogue, la fiche et le panier.

import { useEffect } from 'react'
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { type CurrencyCode, refreshRates } from '@/lib/currency'
import { useTranslation } from '@/lib/translation'
import { optionsDevise, prixAffiche } from './prix'

interface EtatDevise {
    devise: CurrencyCode
    /** Incrémenté quand les taux de la base sont chargés : relance l'affichage. */
    taux: number
    choisir: (devise: CurrencyCode) => void
}

const useDeviseBoutique = create<EtatDevise>()(
    persist(
        set => ({ devise: 'XOF', taux: 0, choisir: devise => set({ devise }) }),
        {
            name: 'rgb-boutique-devise',
            storage: createJSONStorage(() => localStorage),
            partialize: s => ({ devise: s.devise }),
        },
    ),
)

// Un seul chargement des taux pour toute la page (et non un par carte).
let chargement: Promise<void> | null = null
function chargerTaux() {
    chargement ??= refreshRates().then(() => { useDeviseBoutique.setState(s => ({ taux: s.taux + 1 })) })
}

/** Devise active (validée pour la langue), options proposées et formateur de prix. */
export function usePrixBoutique() {
    const { lang } = useTranslation()
    const memorisee = useDeviseBoutique(s => s.devise)
    const choisir = useDeviseBoutique(s => s.choisir)
    useDeviseBoutique(s => s.taux)
    useEffect(() => { chargerTaux() }, [])

    const options = optionsDevise(lang)
    const devise = options.includes(memorisee) ? memorisee : options[0]
    return {
        devise,
        options,
        choisir,
        prix: (montant: number, deviseMontant?: string | null) => prixAffiche(montant, deviseMontant, devise, options),
    }
}

const LIBELLES: Record<CurrencyCode, string> = { XOF: 'FCFA', EUR: 'Euro', USD: 'Dollar', GBP: 'Livre', HTG: 'Gourde' }

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rg-vert'

/** Sélecteur de devise en boutons (état visible par aria-pressed). */
export function ChoixDevise({ className = '' }: { className?: string }) {
    const { t } = useTranslation()
    const { devise, options, choisir } = usePrixBoutique()
    if (options.length < 2) return null
    return (
        <div role="group" aria-label={t('Devise d’affichage des prix')} className={`inline-flex shrink-0 rounded-full border border-slate-200 bg-white p-1 ${className}`}>
            {options.map(o => (
                <button
                    key={o}
                    type="button"
                    aria-pressed={o === devise}
                    onClick={() => choisir(o)}
                    className={`min-h-11 min-w-16 rounded-full px-4 text-base font-medium ${FOCUS} ${o === devise ? 'bg-rg-encre text-white' : 'text-rg-ardoise hover:text-rg-encre'}`}
                >
                    {o === 'XOF' ? LIBELLES[o] : t(LIBELLES[o])}
                </button>
            ))}
        </div>
    )
}

const TAILLES = {
    carte: { principal: 'text-[17px] md:text-xl', autre: 'text-[15px] md:text-base' },
    fiche: { principal: 'font-display text-[28px] md:text-[34px] tracking-[-0.02em]', autre: 'text-base md:text-lg' },
    barre: { principal: 'text-lg', autre: 'text-[15px]' },
}

/** Prix d'une pièce : montant dans la devise choisie, puis « soit … » dans l'autre. */
export function PrixPiece({ montant, prixBarre, devise: deviseMontant, taille = 'carte', className = '' }: {
    montant: number
    /** Prix normal quand une promotion s'applique (affiché barré). */
    prixBarre?: number
    devise?: string | null
    taille?: keyof typeof TAILLES
    className?: string
}) {
    const { t } = useTranslation()
    const { prix } = usePrixBoutique()
    const { principal, autre } = prix(montant, deviseMontant)
    const tailles = TAILLES[taille]
    return (
        <p className={`flex flex-col gap-0.5 tabular-nums ${className}`}>
            <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={`font-semibold leading-tight text-rg-encre ${tailles.principal}`}>{principal}</span>
                {prixBarre !== undefined && (
                    <s className="text-[15px] text-slate-600">
                        <span className="sr-only">{t('Prix normal')} </span>{prix(prixBarre, deviseMontant).principal}
                    </s>
                )}
            </span>
            {autre && <span className={`leading-snug text-slate-600 ${tailles.autre}`}>{t('soit {montant}', { montant: autre })}</span>}
        </p>
    )
}
