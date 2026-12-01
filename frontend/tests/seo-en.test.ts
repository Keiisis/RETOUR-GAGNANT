import { describe, expect, it } from 'vitest'
import { PAGES_EN, cheminEn, cheminFr, langues, pageMeta } from '@/lib/seo'

describe('version anglaise : correspondance FR <-> EN', () => {
    it('chaque page FR a sa page EN et inversement', () => {
        for (const [fr, en] of Object.entries(PAGES_EN)) {
            expect(cheminEn(fr)).toBe(en)
            expect(cheminFr(en)).toBe(fr)
        }
        expect(cheminEn('/contact')).toBeNull()
        expect(cheminFr('/services/passeport')).toBeNull()
    })

    it('hreflang identiques des deux côtés, x-default = français', () => {
        const attendu = { fr: '/services/passeport', en: '/en/benin-passport', 'x-default': '/services/passeport' }
        expect(langues('/services/passeport')).toEqual(attendu)
        expect(langues('/en/benin-passport')).toEqual(attendu)
        expect(langues('/', 'https://x.bj')).toEqual({ fr: 'https://x.bj/', en: 'https://x.bj/en', 'x-default': 'https://x.bj/' })
        expect(langues('/contact')).toBeUndefined()
    })

    it('pageMeta : hreflang et locale sur les pages traduites, rien de changé ailleurs', () => {
        const en = pageMeta('Beninese Passport | Retour Gagnant', 'd', '/en/benin-passport')
        expect(en.alternates).toEqual({ canonical: '/en/benin-passport', languages: langues('/en/benin-passport') })
        expect(en.openGraph).toMatchObject({ locale: 'en_US' })

        const fr = pageMeta('Passeport | Retour Gagnant', 'd', '/services/passeport')
        expect(fr.alternates).toEqual({ canonical: '/services/passeport', languages: langues('/services/passeport') })
        expect(fr.openGraph).toMatchObject({ locale: 'fr_FR' })

        expect(pageMeta('Contact', 'd', '/contact').alternates).toEqual({ canonical: '/contact' })
    })
})
