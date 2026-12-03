import { describe, it, expect } from 'vitest'
import { avecVerrou, BAIL_MS, VerrouOccupe, type StockageVerrou } from '@/lib/sejours-verrou'

/**
 * Stockage en mémoire qui reproduit l'UPDATE conditionnel de Postgres :
 * la prise est atomique (une seule ligne, comparée puis modifiée d'un coup).
 */
function stockageMemoire() {
    const lignes = new Map<string, { jusqu: string; jeton: string | null }>()
    const s: StockageVerrou = {
        async prendre(id, jeton, jusqu, maintenant) {
            await Promise.resolve()
            const l = lignes.get(id) ?? { jusqu: '1970-01-01T00:00:00.000Z', jeton: null }
            if (l.jusqu < maintenant) { lignes.set(id, { jusqu, jeton }); return true }
            lignes.set(id, l)
            return false
        },
        async rendre(id, jeton) {
            const l = lignes.get(id)
            if (l && l.jeton === jeton) lignes.set(id, { jusqu: '1970-01-01T00:00:00.000Z', jeton: null })
        },
    }
    return { s, lignes }
}

describe('verrou de réservation par événement', () => {
    it('deux demandes simultanées sur la dernière place : une seule passe', async () => {
        const { s } = stockageMemoire()
        let places = 1
        const vendues: number[] = []
        const reserver = (n: number) => avecVerrou(s, 'evt', async () => {
            const restantes = places                       // lecture
            await new Promise(r => setTimeout(r, 20))      // délai réseau entre contrôle et insertion
            if (restantes < 1) return 'complet'
            places = restantes - 1                         // insertion
            vendues.push(n)
            return 'ok'
        })
        const res = await Promise.all([reserver(1), reserver(2), reserver(3)])
        expect(res.filter(r => r === 'ok')).toHaveLength(1)
        expect(res.filter(r => r === 'complet')).toHaveLength(2)
        expect(vendues).toHaveLength(1)
        expect(places).toBe(0)
    })

    it('sans verrou, le même scénario survend (contrôle du test)', async () => {
        let places = 1
        const reserver = async () => {
            const restantes = places
            await new Promise(r => setTimeout(r, 20))
            if (restantes < 1) return 'complet'
            places = restantes - 1
            return 'ok'
        }
        const res = await Promise.all([reserver(), reserver()])
        expect(res.filter(r => r === 'ok')).toHaveLength(2)
    })

    it('le verrou est rendu même si la fonction échoue', async () => {
        const { s, lignes } = stockageMemoire()
        await expect(avecVerrou(s, 'evt', async () => { throw new Error('boum') })).rejects.toThrow('boum')
        expect(lignes.get('evt')?.jeton).toBeNull()
        await expect(avecVerrou(s, 'evt', async () => 'suivant')).resolves.toBe('suivant')
    })

    it('verrou tenu trop longtemps : VerrouOccupe après l’attente maximale', async () => {
        const { s } = stockageMemoire()
        const t = Date.now()
        await s.prendre('evt', 'autre', new Date(t + BAIL_MS).toISOString(), new Date(t).toISOString())
        await expect(avecVerrou(s, 'evt', async () => 'x', { attenteMaxMs: 150 })).rejects.toBeInstanceOf(VerrouOccupe)
    })

    it('un verrou expiré (bail dépassé) est repris', async () => {
        const { s } = stockageMemoire()
        const t = Date.now()
        await s.prendre('evt', 'plante', new Date(t - 1).toISOString(), new Date(t - BAIL_MS).toISOString())
        await expect(avecVerrou(s, 'evt', async () => 'repris')).resolves.toBe('repris')
    })

    it('les événements différents ne se bloquent pas', async () => {
        const { s } = stockageMemoire()
        const ordre: string[] = []
        await Promise.all([
            avecVerrou(s, 'a', async () => { await new Promise(r => setTimeout(r, 30)); ordre.push('a') }),
            avecVerrou(s, 'b', async () => { ordre.push('b') }),
        ])
        expect(ordre).toEqual(['b', 'a'])
    })
})
