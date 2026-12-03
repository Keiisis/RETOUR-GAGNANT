import { describe, expect, it } from 'vitest'
import { PAGES_EN, articleLd, langues, ldJson } from '@/lib/seo'
import { DEFAULT_GUIDE_AFRO_EN, DEFAULT_GUIDE_AFRO_FR, fusionGuide } from '@/lib/content/guideAfro'
import { NATIONALITE_DESCRIPTION, NATIONALITE_TITRE } from '@/app/(routes)/nationalite/meta'

describe('guide des Afro-descendants', () => {
    it('FR et EN se répondent (hreflang)', () => {
        expect(PAGES_EN['/nationalite/afro-descendants']).toBe('/en/benin-citizenship-afro-descendants')
        expect(langues('/en/benin-citizenship-afro-descendants')).toEqual({
            fr: '/nationalite/afro-descendants', en: '/en/benin-citizenship-afro-descendants', 'x-default': '/nationalite/afro-descendants',
        })
    })

    it('les deux versions ont le même plan', () => {
        expect(DEFAULT_GUIDE_AFRO_EN.sections.map(s => s.points.length)).toEqual(DEFAULT_GUIDE_AFRO_FR.sections.map(s => s.points.length))
        expect(DEFAULT_GUIDE_AFRO_EN.faq).toHaveLength(DEFAULT_GUIDE_AFRO_FR.faq.length)
        expect(DEFAULT_GUIDE_AFRO_EN.sources.map(s => s.url)).toEqual(DEFAULT_GUIDE_AFRO_FR.sources.map(s => s.url))
    })

    it('le texte de la base remplace le défaut, une liste vide en base ne vide pas la page', () => {
        const c = fusionGuide(DEFAULT_GUIDE_AFRO_FR, { titre: 'Titre admin', faq: [], faits: [{ libelle: 'Frais de la plateforme officielle', valeur: '120 $' }] })
        expect(c.titre).toBe('Titre admin')
        expect(c.faq).toEqual(DEFAULT_GUIDE_AFRO_FR.faq)
        expect(c.faits).toEqual([{ libelle: 'Frais de la plateforme officielle', valeur: '120 $' }])
        expect(fusionGuide(DEFAULT_GUIDE_AFRO_FR, null)).toBe(DEFAULT_GUIDE_AFRO_FR)
    })

    it('Article : dates et éditeur relié à l’Organization du site', () => {
        const a = articleLd({ titre: 't', description: 'd', path: '/nationalite/afro-descendants', publie: '2026-12-03', modifie: '2026-12-04', langue: 'fr' })
        expect(a).toMatchObject({ '@type': 'Article', datePublished: '2026-12-03', dateModified: '2026-12-04', mainEntityOfPage: 'https://www.retourgagnantbenin.bj/nationalite/afro-descendants' })
        expect(a.publisher['@id']).toBe('https://www.retourgagnantbenin.bj/#organization')
    })
})

describe('JSON-LD', () => {
    it('un texte saisi ne peut pas fermer la balise <script>', () => {
        const sortie = ldJson([{ name: '</script><script>alert(1)</script>' }])
        expect(sortie).not.toContain('<')
        expect(JSON.parse(sortie).name).toBe('</script><script>alert(1)</script>')
    })
})

describe('métadonnées de /nationalite', () => {
    it('titre ≤ 60 et description ≤ 155 caractères, avec les mots recherchés', () => {
        expect(NATIONALITE_TITRE.length).toBeLessThanOrEqual(60)
        expect(NATIONALITE_DESCRIPTION.length).toBeLessThanOrEqual(155)
        for (const s of [NATIONALITE_TITRE, NATIONALITE_DESCRIPTION]) {
            expect(s).toMatch(/Afro-descendants/)
            expect(s).toMatch(/nationalité béninoise/)
        }
    })
})
