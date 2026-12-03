// Partenaires lus CÔTÉ SERVEUR (03/12/2026) : la liste est dans le HTML.
import Partenaires from './Partenaires'
import type { Partner } from '@/components/partners/PartnerCard'
import { lireLignes } from '@/lib/contenu-page'

export const revalidate = 60

/** Lignes de la table partners -> fiches affichées (même correspondance qu'avant dans PartnerDirectory). */
function versPartenaires(data: Record<string, unknown>[]): Partner[] {
    return data.map((p) => ({
        id: String(p.id),
        name: String(p.name || ''),
        description: String(p.description || ''),
        logo: p.logo ? String(p.logo) : '',
        coverImage: p.cover_image ? String(p.cover_image) : '',
        category: String(p.category || ''),
        location: String(p.location || ''),
        isPremium: Boolean(p.is_premium),
        email:    p.email        ? String(p.email)        : undefined,
        phone:    p.phone        ? String(p.phone)        : undefined,
        whatsapp: p.whatsapp     ? String(p.whatsapp)     : undefined,
        website:  p.website      ? String(p.website)      : undefined,
        facebook: p.facebook_url ? String(p.facebook_url) : undefined,
        instagram:p.instagram_url? String(p.instagram_url): undefined,
        linkedin: p.linkedin_url ? String(p.linkedin_url) : undefined,
        products: Array.isArray(p.products) ? p.products : [],
    }))
}

export default async function PartnersPage() {
    const lignes = await lireLignes<Record<string, unknown>>('partners', '*', { egal: ['is_active', true], tri: ['sort_order', true] })
    return <Partenaires partners={versPartenaires(lignes)} />
}
