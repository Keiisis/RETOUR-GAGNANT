'use client'

import { useState } from 'react'
import PartnerCard, { Partner } from './PartnerCard'
import PartnerProfileModal from './PartnerProfileModal'
import { Button } from '@/components/ui/button'
import { MagnifyingGlass as Search } from '@phosphor-icons/react';
import { Input } from '@/components/ui/input'
import { T, useTranslation } from '@/lib/translation'

const CATEGORIES = [
    'Tous', 'Immobilier', 'Agro-Business', 'Art & Culture', 'Services & Tech',
    'Mode & Beauté', 'Tourisme & Hôtellerie', 'Santé & Bien-être', 'Finance & Investissement',
]

// Partenaires reçus en props (rendu serveur, 03/12/2026) : plus de chargement au premier affichage.
// Base vide ou injoignable : la liste reste vide et l'écran le dit.
export default function PartnerDirectory({ partners }: { partners: Partner[] }) {
    const { t } = useTranslation()
    const [selectedCategory, setSelectedCategory] = useState('Tous')
    const [searchQuery, setSearchQuery] = useState('')
    const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null)

    // Filtres = catégories réellement présentes (ordre de CATEGORIES, puis les autres) :
    // « Commerce & Distribution », « Autre »… n'avaient aucun filtre.
    const presentes = Array.from(new Set(partners.map(p => p.category).filter(Boolean)))
    const categories = ['Tous',
        ...CATEGORIES.slice(1).filter(c => presentes.includes(c)),
        ...presentes.filter(c => !CATEGORIES.includes(c)).sort((x, y) => x.localeCompare(y, 'fr'))]

    const filteredPartners = partners.filter(partner => {
        const matchesCategory = selectedCategory === 'Tous' || partner.category === selectedCategory
        const matchesSearch =
            partner.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            partner.description.toLowerCase().includes(searchQuery.toLowerCase())
        return matchesCategory && matchesSearch
    })

    return (
        <>
            <section className="py-12 bg-[#FAF8F4] min-h-screen">
                <div className="container mx-auto px-4">
                    {/* Filters */}
                    <div className="flex flex-col md:flex-row gap-6 justify-between items-center mb-12">
                        <div className="flex gap-2 overflow-x-auto pb-2 w-full md:w-auto no-scrollbar">
                            {categories.map(cat => (
                                <Button
                                    key={cat}
                                    variant={selectedCategory === cat ? 'default' : 'outline'}
                                    onClick={() => setSelectedCategory(cat)}
                                    className={`rounded-full whitespace-nowrap text-sm ${selectedCategory === cat
                                        ? 'bg-[#008751] hover:bg-[#006e42] text-white border-none'
                                        : 'border-gray-200 text-gray-500 hover:border-[#008751] hover:text-[#008751]'
                                    }`}
                                >
                                    {t(cat)}
                                </Button>
                            ))}
                        </div>
                        <div className="relative w-full md:w-72 flex-shrink-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                            <Input
                                placeholder={t('Rechercher un partenaire...')}
                                className="pl-10 bg-white border-gray-200 rounded-full shadow-sm"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>
                    </div>

                    {/* Grid */}
                    {filteredPartners.length === 0 ? (
                        <div className="text-center py-20 opacity-50">
                            <p className="text-xl font-medium text-[#1a2332]"><T>Aucun partenaire trouvé.</T></p>
                            <Button
                                variant="link"
                                className="text-[#008751]"
                                onClick={() => { setSelectedCategory('Tous'); setSearchQuery('') }}
                            >
                                <T>Réinitialiser les filtres</T>
                            </Button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                            {filteredPartners.map(partner => (
                                <PartnerCard
                                    key={partner.id}
                                    partner={partner}
                                    onClick={() => setSelectedPartner(partner)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </section>

            {/* Profile Modal */}
            <PartnerProfileModal
                partner={selectedPartner}
                onClose={() => setSelectedPartner(null)}
            />
        </>
    )
}
