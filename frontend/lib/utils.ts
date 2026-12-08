import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Accord au nombre, règle française (0 et 1 au singulier) : pluriel(2, 'dossier', 'dossiers') → 'dossiers'. */
export function pluriel(n: number, un: string, plusieurs: string): string {
  return Math.abs(n) >= 2 ? plusieurs : un
}

/** Nombre à la française (virgule décimale, espaces de milliers) : nombreFr(45.5, 1) → '45,5'. */
export function nombreFr(n: number, decimales = 0): string {
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(n)
}

/** Pourcentage à la française, signe − typographique, espace fine insécable : pourcent(-45.5, 1, true) → '−45,5 %'. */
export function pourcent(n: number, decimales = 0, signe = false): string {
  const s = n < 0 ? '−' : signe && n > 0 ? '+' : ''
  return `${s}${nombreFr(Math.abs(n), decimales)}\u202f%`
}
