import { describe, it, expect } from 'vitest'
import { titreService, sousTitreService, typoFr } from '@/lib/titres-services'

// Titres tels qu'enregistrés dans l'admin (table services) au 01/12/2026.
describe('titres de services en casse de phrase', () => {
    it.each([
        ['Nationalité Béninoise', 'Nationalité béninoise'],
        ['Passeport & Documents', 'Passeport et documents'],
        ['Acheter ou Louer', 'Acheter ou louer'],
        ["Création d'Entreprise", 'Création d’entreprise'],
        ['Guide Culturel', 'Guide culturel'],
        ['Recherche Ancestrale', 'Recherche ancestrale'],
        ['Consultation Fa & Racines', 'Consultation Fa et racines'],
        ['Langues & Racines', 'Langues et racines'],
        ['Permis de Conduire Béninois', 'Permis de conduire béninois'],
        ['Récap de dossier MyAfroOrigins', 'Récap de dossier MyAfroOrigins'],
        ['Autres Services', 'Autres services'],
        ['Construction', 'Construction'],
        ['Investissement au Bénin', 'Investissement au Bénin'],
    ])('%s → %s', (avant, apres) => {
        expect(titreService(avant)).toBe(apres)
    })

    it('sous-titres : apostrophe typographique, pas de tiret long ni de point final', () => {
        expect(sousTitreService("Votre dossier n'avance plus ? Faites-le analyser.")).toBe('Votre dossier n’avance plus\u202f? Faites-le analyser')
        expect(sousTitreService('Conduisez au Bénin en toute légalité — un permis officiel')).toBe('Conduisez au Bénin en toute légalité, un permis officiel')
        expect(sousTitreService(null)).toBe('')
    })

    // Sous-titres tels qu'enregistrés dans l'admin au 01/12/2026.
    it.each([
        ['Vérifiez, informez-vous et Sécurisez vos transactions foncières et immobilières', 'Vérifiez, informez-vous et sécurisez vos transactions foncières et immobilières'],
        ['Lancez votre business. Études de marché, créations de sociétés et implantation, Recherche de Partenaires', 'Lancez votre business. Études de marché, créations de sociétés et implantation, recherche de partenaires'],
        ['Reconnectez-vous avec vos racines. La richesse des Cauris', 'Reconnectez-vous avec vos racines. La richesse des cauris'],
        ['Rencontrez un Bokonon, la sagesse du Fa dans un cadre organisé', 'Rencontrez un Bokonon, la sagesse du Fa dans un cadre organisé'],
        ["Votre dossier n'avance plus ? Faites-le analyser", 'Votre dossier n’avance plus\u202f? Faites-le analyser'],
        ['Documents officiels pour la diaspora au Bénin, dossier MyAfroOrigins', 'Documents officiels pour la diaspora au Bénin, dossier MyAfroOrigins'],
    ])('sous-titre : %s', (avant, apres) => {
        expect(sousTitreService(avant)).toBe(apres)
    })

    it('typographie française : insécable avant : ; ? ! et dans les guillemets', () => {
        expect(typoFr('Passeport béninois : inclus')).toBe('Passeport béninois\u00a0: inclus')
        expect(typoFr('Pourquoi ? Parce que ! Ainsi ; « oui »')).toBe('Pourquoi\u202f? Parce que\u202f! Ainsi\u202f; «\u202foui\u202f»')
        expect(typoFr('https://exemple.bj')).toBe('https://exemple.bj')
    })
})
