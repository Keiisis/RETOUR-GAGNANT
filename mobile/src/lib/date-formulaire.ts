/* Dates du formulaire nationalité : gardées et envoyées en AAAA-MM-JJ, le format des colonnes date du
   site (frontend/app/api/nationality). Un brouillon MMKV d'avant le 21/12 garde ses dates en JJ/MM/AAAA :
   elles sont relues, puis converties à l'envoi. Module sans dépendance (vérifiable sous Node). */
const deux = (n: number) => String(n).padStart(2, '0')

export const versIso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`

/** AAAA-MM-JJ ou ancien JJ/MM/AAAA → date locale à midi ; null si vide, incomplet ou impossible (31/02). */
export function lireDate(v: unknown): Date | null {
    const s = String(v ?? '').trim()
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
    const ancien = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)
    const [a, m, j] = iso ? [iso[1], iso[2], iso[3]] : ancien ? [ancien[3], ancien[2], ancien[1]] : []
    if (!a) return null
    const d = new Date(Number(a), Number(m) - 1, Number(j), 12)
    return d.getDate() === Number(j) && d.getMonth() === Number(m) - 1 ? d : null
}

/** Valeur envoyée au site : AAAA-MM-JJ, ou null (vide ou illisible). */
export const dateAEnvoyer = (v: unknown): string | null => { const d = lireDate(v); return d ? versIso(d) : null }
