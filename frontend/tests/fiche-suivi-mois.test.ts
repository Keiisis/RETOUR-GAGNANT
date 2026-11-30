import { describe, it, expect } from 'vitest'
import { bornesMois, decalerMois, estMois, libelleMois, moisDe, moisEnCours, refusChangementMois, refusCreation } from '@/lib/fiche-suivi'

// Fiches de suivi rangées par mois (30/11/2026) : seul le mois en cours,
// heure de Cotonou (UTC+1), reçoit de nouvelles fiches.
describe('fiches de suivi par mois', () => {
    it('le mois change à minuit heure de Cotonou, pas à minuit UTC', () => {
        expect(moisEnCours(new Date('2026-11-30T22:59:00Z'))).toBe('2026-11')
        expect(moisEnCours(new Date('2026-11-30T23:00:00Z'))).toBe('2026-12')
    })

    it('mois voisins, y compris d’une année à l’autre', () => {
        expect(decalerMois('2026-12', 1)).toBe('2027-01')
        expect(decalerMois('2027-01', -1)).toBe('2026-12')
        expect(decalerMois('2026-11', -1)).toBe('2026-10')
    })

    it('bornes du mois : premier et dernier jour inclus', () => {
        expect(bornesMois('2026-11')).toEqual({ debut: '2026-11-01', fin: '2026-11-30' })
        expect(bornesMois('2026-12')).toEqual({ debut: '2026-12-01', fin: '2026-12-31' })
        expect(bornesMois('2028-02').fin).toBe('2028-02-29')
        expect(bornesMois('2027-02').fin).toBe('2027-02-28')
    })

    it('paramètre mois : AAAA-MM seulement', () => {
        expect(estMois('2026-11')).toBe(true)
        expect(['2026-13', '2026-1', '2026-11-01', "2026-11' or 1=1", null, 202611].some(estMois)).toBe(false)
        expect(moisDe('2026-11-23')).toBe('2026-11')
    })

    it('libellé du mois', () => {
        expect(libelleMois('2026-11')).toBe('novembre 2026')
        expect(libelleMois('2026-12', 'en')).toBe('December 2026')
    })

    it('création acceptée dans le mois en cours seulement', () => {
        const decembre = new Date('2026-12-02T10:00:00Z')
        expect(refusCreation('2026-12-01', decembre)).toBeNull()
        expect(refusCreation('2026-12-31', decembre)).toBeNull()
        expect(refusCreation('2026-11-30', decembre)).toContain('décembre 2026')
        expect(refusCreation('2027-01-05', decembre)).not.toBeNull()
    })

    it('message quand une date sort du mois de la fiche', () => {
        expect(refusChangementMois('2026-11')).toBe('La date de cette fiche reste en novembre 2026 : une fiche ne change pas de mois.')
    })
})
