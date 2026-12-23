'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/translation'

// Catégorie libre d'une pièce de la boutique (Kevin, 01/12/2026) : on peut
// saisir n'importe quelle catégorie (« Bois de Melina », « Bois peint »…).
// Les suggestions reprennent les catégories de base et celles déjà utilisées,
// pour éviter deux orthographes du même filtre sur la boutique.
const DE_BASE = ['Mode', 'Artisanat', 'Alimentaire', 'Culturel', 'Accessoires', 'Autre']

export function CategorieBoutique({ valeur, onChange, className }: {
    valeur: string
    onChange: (v: string) => void
    className?: string
}) {
    const { t } = useTranslation()
    const [suggestions, setSuggestions] = useState<string[]>(DE_BASE)

    useEffect(() => {
        fetch('/api/products')
            .then(r => r.json())
            .then((d: { products?: { category?: string }[] }) => {
                const utilisees = (d.products ?? []).map(p => p.category?.trim()).filter((c): c is string => !!c && c !== 'general')
                setSuggestions([...new Set([...utilisees, ...DE_BASE])])
            })
            .catch(() => { /* suggestions de base seulement */ })
    }, [])

    return (
        <>
            <input
                type="text"
                list="categories-boutique"
                value={valeur}
                onChange={e => onChange(e.target.value)}
                title={t('Catégorie')}
                aria-label={t('Catégorie')}
                placeholder={t('Ex. : Bois de Melina')}
                className={className}
            />
            <datalist id="categories-boutique">
                {suggestions.map(c => <option key={c} value={c} />)}
            </datalist>
        </>
    )
}
