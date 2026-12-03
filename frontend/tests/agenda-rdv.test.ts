import { describe, it, expect } from 'vitest'
import {
    ajouterJours, dateCotonou, heureChezVous, joursSansCreneaux, periodes,
    prochainsCreneaux, sujetDepuisParam, telephoneObligatoire,
} from '@/components/rendez-vous/agenda'

describe('date et heure de Cotonou (UTC+1)', () => {
    it('date du jour à Cotonou', () => {
        expect(dateCotonou(new Date('2026-12-01T22:59:00Z'))).toBe('2026-12-01')
        expect(dateCotonou(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02')
    })

    it('ajoute des jours sans dérive, fin de mois et d’année comprises', () => {
        expect(ajouterJours('2026-12-01', 7)).toBe('2026-12-08')
        expect(ajouterJours('2026-12-28', 7)).toBe('2027-01-04')
        expect(ajouterJours('2027-02-27', 2)).toBe('2027-03-01')
    })

    it('repli : jours ouverts sans créneaux', () => {
        const j = joursSansCreneaux('2026-12-30', 3)
        expect(j.map(x => x.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
        expect(j.every(x => !x.ferme && x.slots.length === 0)).toBe(true)
    })
})

describe('heure chez le visiteur', () => {
    it('même heure (Paris en hiver, Cotonou) : rien à afficher', () => {
        expect(heureChezVous('2026-12-02', '10:00', 'Europe/Paris')).toBeNull()
        expect(heureChezVous('2026-12-02', '10:00', 'Africa/Porto-Novo')).toBeNull()
    })

    it('Paris en été : une heure de plus', () => {
        expect(heureChezVous('2026-07-02', '10:00', 'Europe/Paris')).toEqual({ heure: '11:00', decalage: 0 })
    })

    it('New York : six heures de moins, la veille si besoin', () => {
        expect(heureChezVous('2026-12-02', '10:00', 'America/New_York')).toEqual({ heure: '04:00', decalage: 0 })
        expect(heureChezVous('2026-12-02', '01:00', 'America/New_York')).toEqual({ heure: '19:00', decalage: -1 })
    })

    it('Tokyo : le lendemain', () => {
        expect(heureChezVous('2026-12-02', '23:30', 'Asia/Tokyo')).toEqual({ heure: '07:30', decalage: 1 })
    })

    it('fuseau inconnu : rien à afficher', () => {
        expect(heureChezVous('2026-12-02', '10:00', 'Pas/UnFuseau')).toBeNull()
    })
})

describe('créneaux', () => {
    const jours = [
        { date: '2026-12-01', ferme: false, slots: [{ heure: '15:30', restant: 1 }, { heure: '16:00', restant: 1 }] },
        { date: '2026-12-02', ferme: true, motif: 'Fermé', slots: [] },
        { date: '2026-12-03', ferme: false, slots: [{ heure: '09:00', restant: 2 }, { heure: '12:30', restant: 1 }, { heure: '13:00', restant: 1 }] },
    ]

    it('matin avant 13 h, après-midi à partir de 13 h', () => {
        const p = periodes(jours[2].slots)
        expect(p.matin.map(s => s.heure)).toEqual(['09:00', '12:30'])
        expect(p.apresMidi.map(s => s.heure)).toEqual(['13:00'])
    })

    it('prochains créneaux libres, jours fermés sautés', () => {
        expect(prochainsCreneaux(jours, 3)).toEqual([
            { date: '2026-12-01', heure: '15:30' },
            { date: '2026-12-01', heure: '16:00' },
            { date: '2026-12-03', heure: '09:00' },
        ])
        expect(prochainsCreneaux([], 4)).toEqual([])
    })
})

describe('formulaire', () => {
    it('téléphone obligatoire pour un appel seulement', () => {
        expect(telephoneObligatoire('Appel WhatsApp')).toBe(true)
        expect(telephoneObligatoire('Appel Téléphonique')).toBe(true)
        expect(telephoneObligatoire('Visio (Google Meet)')).toBe(false)
        expect(telephoneObligatoire('Présentiel (Cotonou)')).toBe(false)
    })

    it('sujet repris de l’URL', () => {
        expect(sujetDepuisParam('nationalite')).toBe('Nationalité béninoise')
        expect(sujetDepuisParam('nationalite-beninoise')).toBe('Nationalité béninoise')
        expect(sujetDepuisParam('nationalite-vip')).toBe('Nationalité béninoise')
        expect(sujetDepuisParam('Logement')).toBe('Acheter ou Louer un Bien')
        expect(sujetDepuisParam('inconnu')).toBeNull()
        expect(sujetDepuisParam(null)).toBeNull()
        expect(sujetDepuisParam('')).toBeNull()
    })
})
