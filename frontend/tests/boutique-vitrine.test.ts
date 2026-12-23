import { describe, it, expect, vi } from 'vitest'

// lib/currency importe le client Supabase du navigateur : remplacé ici, aucun appel réseau.
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { convertCurrency, convertWithMargin, formatPrice } from '@/lib/currency'
import { montantStripe } from '@/lib/stripe-montant'
import { optionsDevise, montantAffiche, prixAffiche } from '@/components/boutique/prix'
import {
    casseDePhrase, nomPiece, descriptionPiece, compterCategories, filtrerPieces,
    fraisParZone, moyensPaiement, listeOu, prixUnitaire,
} from '@/components/boutique/vitrine'

describe('nom et description des pièces', () => {
    it('garde le nom, retire l’accroche, casse de phrase', () => {
        expect(nomPiece('LE PNEU SACRÉ  Sculpture artisanale béninoise')).toBe('Le pneu sacré')
        expect(nomPiece('VULCANISATEUR Sculpture artisanale béninoise')).toBe('Vulcanisateur')
        expect(nomPiece('Bébé à 4 pattes  Sculpture artisanale béninoise')).toBe('Bébé à 4 pattes')
        expect(nomPiece('MASQUE COIFFURE AKUETE')).toBe('Masque coiffure akuete')
        expect(nomPiece('KATAKLE')).toBe('Katakle')
    })
    it('laisse intacte une casse déjà correcte', () => {
        expect(nomPiece('Masque coiffure Akuete')).toBe('Masque coiffure Akuete')
        expect(nomPiece('Roi Efe')).toBe('Roi Efe')
    })
    it('description : seuls les mots en capitales passent en minuscules', () => {
        expect(descriptionPiece('Sculpture sur BOIS DE MELINA')).toBe('Sculpture sur bois de melina')
        expect(descriptionPiece('Sculpture en bois peint, visage stylisé.')).toBe('Sculpture en bois peint, visage stylisé.')
        expect(casseDePhrase('')).toBe('')
    })
})

describe('filtres du catalogue', () => {
    const p = (title: string, price: number, category = 'Artisanat', extra = {}) =>
        ({ title, description: '', price, category, is_active: true, ...extra })
    const pieces = [
        p('Amazone', 100000),
        p('Roi Efe', 80000, 'Culturel'),
        p('Guelede Tchoumeka', 250000, 'Culturel', { sale_price: 60000 }),
        p('Inactive', 1, 'Artisanat', { is_active: false }),
    ]
    it('compte les catégories des pièces actives', () => {
        expect(compterCategories(pieces)).toEqual([
            { categorie: 'Artisanat', nombre: 1 },
            { categorie: 'Culturel', nombre: 2 },
        ])
    })
    it('recherche sans accents, catégorie, tri par prix payé', () => {
        expect(filtrerPieces(pieces, { categorie: null, recherche: 'guélédé', tri: 'recent' }).map(x => x.title)).toEqual(['Guelede Tchoumeka'])
        expect(filtrerPieces(pieces, { categorie: 'Culturel', recherche: '', tri: 'recent' })).toHaveLength(2)
        expect(filtrerPieces(pieces, { categorie: null, recherche: '', tri: 'prix-croissant' }).map(prixUnitaire)).toEqual([60000, 80000, 100000])
        expect(filtrerPieces(pieces, { categorie: null, recherche: '', tri: 'prix-decroissant' }).map(prixUnitaire)).toEqual([100000, 80000, 60000])
    })
})

describe('prix affichés', () => {
    it('le français propose FCFA puis euro ; l’anglais FCFA puis dollar', () => {
        expect(optionsDevise('fr')).toEqual(['XOF', 'EUR'])
        expect(optionsDevise('en')).toEqual(['XOF', 'USD'])
    })
    // Choix de Kevin du 01/12/2026 (« ne rien changer ») : l'affichage reste la
    // conversion au taux, comme le récapitulatif du paiement ; la marge n'est
    // appliquée qu'au moment du paiement.
    it('« soit X € » = conversion au taux, comme le récapitulatif du paiement', () => {
        const auTaux = formatPrice(convertCurrency(80000, 'XOF', 'EUR'), 'EUR')
        expect(montantAffiche(80000, 'XOF', 'EUR')).toBe(auTaux)
        expect(prixAffiche(80000, 'XOF', 'XOF', ['XOF', 'EUR'])).toEqual({
            principal: formatPrice(80000, 'XOF'),
            autre: auTaux,
        })
        expect(prixAffiche(80000, 'XOF', 'EUR', ['XOF', 'EUR']).autre).toBe(formatPrice(80000, 'XOF'))
    })
    it('paiement carte inchangé : marge comprise', () => {
        expect(convertWithMargin(80000, 'EUR')).toBe(129.28)
        // Stripe recalcule côté serveur : même somme, en centimes.
        expect(montantStripe(80000, 'XOF', 'EUR').mineur).toBe(12928)
    })
    it('pas de « soit » quand une seule devise', () => {
        expect(prixAffiche(80000, 'XOF', 'XOF', ['XOF']).autre).toBeNull()
    })
})

describe('livraison et paiement', () => {
    it('frais lus dans le barème serveur, sans la zone digitale', () => {
        expect(fraisParZone().map(z => [z.zone, z.frais])).toEqual([
            ['benin', 0], ['afrique-ouest', 5000], ['europe', 15000], ['international', 25000],
        ])
    })
    it('moyens ouverts seulement si actifs ET clé présente', () => {
        expect(moyensPaiement({})).toEqual([])
        expect(moyensPaiement({ kkiapay_enabled: 'true' })).toEqual([])
        expect(moyensPaiement({ kkiapay_enabled: 'true', kkiapay_public_key: 'pk', paypal_enabled: 'true', paypal_client_id: 'id' }))
            .toEqual(['Mobile Money', 'carte bancaire', 'PayPal'])
        expect(moyensPaiement({ stripe_enabled: 'true', stripe_public_key: 'pk' })).toEqual(['carte bancaire'])
        expect(listeOu(['Mobile Money', 'carte bancaire', 'PayPal'])).toBe('Mobile Money, carte bancaire ou PayPal')
    })
})
