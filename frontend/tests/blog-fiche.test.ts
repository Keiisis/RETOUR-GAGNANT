import { describe, it, expect } from 'vitest'
import { extraireFiche, MODELE_FICHE } from '@/lib/blog-fiche'

describe('extraireFiche (fiche du retour, blog)', () => {
    it('extrait la fiche et la retire du corps', () => {
        const contenu = 'Intro.\n\n:::fiche\nDate : 22 mai 2026\nLieu : Ouidah\n:::\n\n## Suite\nTexte.'
        const { fiche, corps } = extraireFiche(contenu)
        expect(fiche).toEqual([
            { cle: 'Date', valeur: '22 mai 2026' },
            { cle: 'Lieu', valeur: 'Ouidah' },
        ])
        expect(corps).toBe('Intro.\n\n\n## Suite\nTexte.')
        expect(corps).not.toContain(':::')
    })

    it('sans bloc : pas de fiche, corps inchangé', () => {
        const contenu = 'Un article sans fiche.\n\n## Titre\nTexte : avec deux-points.'
        expect(extraireFiche(contenu)).toEqual({ fiche: null, corps: contenu })
    })

    it('bloc mal fermé : pas de fiche, corps inchangé', () => {
        const contenu = ':::fiche\nDate : 22 mai 2026\n\n## Suite\nTexte.'
        expect(extraireFiche(contenu)).toEqual({ fiche: null, corps: contenu })
    })

    it('clés accentuées, valeur avec deux-points, fins de ligne Windows', () => {
        const contenu = ':::fiche\r\nNom reçu : Kodjovi\r\nAccompagné par : Retour Gagnant Bénin\r\nDémarche : Nationalité béninoise\r\nHeure : 10:30\r\n:::\r\nCorps.'
        const { fiche, corps } = extraireFiche(contenu)
        expect(fiche).toEqual([
            { cle: 'Nom reçu', valeur: 'Kodjovi' },
            { cle: 'Accompagné par', valeur: 'Retour Gagnant Bénin' },
            { cle: 'Démarche', valeur: 'Nationalité béninoise' },
            { cle: 'Heure', valeur: '10:30' },
        ])
        expect(corps).toBe('Corps.')
    })

    it('champs vides masqués ; modèle vierge = pas de fiche mais bloc retiré', () => {
        expect(extraireFiche(':::fiche\nDate : 22 mai 2026\nLieu : \nsans deux-points\n:::').fiche)
            .toEqual([{ cle: 'Date', valeur: '22 mai 2026' }])
        const vierge = extraireFiche('Texte.' + MODELE_FICHE)
        expect(vierge.fiche).toBeNull()
        expect(vierge.corps).not.toContain(':::')
    })
})
