import { describe, it, expect } from 'vitest'
import { basculer, piecesPretes } from '@/components/nationalite/pieces'

const ids = ['identite', 'domicile', 'profession', 'afro', 'casier']

describe('pièces prêtes mémorisées', () => {
    it('démarre à zéro sans mémoire', () => {
        expect(piecesPretes(null, ids)).toEqual([])
    })

    it('ignore une mémoire illisible ou d’un autre format', () => {
        expect(piecesPretes('pas du json', ids)).toEqual([])
        expect(piecesPretes('{"identite":true}', ids)).toEqual([])
    })

    it('ne garde que les pièces encore dans la liste, dans son ordre', () => {
        expect(piecesPretes('["casier","ancienne-piece","identite"]', ids)).toEqual(['identite', 'casier'])
    })
})

describe('cocher une pièce', () => {
    it('coche puis décoche', () => {
        const a = basculer([], 'afro', ids)
        expect(a).toEqual(['afro'])
        const b = basculer(a, 'identite', ids)
        expect(b).toEqual(['identite', 'afro'])
        expect(basculer(b, 'afro', ids)).toEqual(['identite'])
    })
})
