/* ═══════════════════════════════════════════════════════════
   Dates et heures dans la langue de l'utilisateur.

   Le probleme corrige ici : 66 appels repartis sur 29 ecrans passaient
   `'fr-FR'` en dur a `toLocaleDateString` / `toLocaleString`. Le reste de
   l'interface se traduisait, mais la date restait « 21 aout 2026 » meme en
   anglais — un detail qui trahit tout de suite qu'une traduction est partielle.

   Pourquoi une lecture MMKV plutot qu'un hook : `useLang()` n'est utilisable que
   dans un composant, alors que ces appels vivent souvent dans des fonctions
   utilitaires ou des `map()`. MMKV etant SYNCHRONE, la langue se lit ici sans
   promesse ni contexte, et le remplacement se fait a l'identique — un jeton
   contre un autre — sans refondre 29 ecrans.

   Le re-rendu au changement de langue reste assure par `LangContext` : tout
   ecran qui affiche une date appelle aussi `t()`, et se redessine donc.
═══════════════════════════════════════════════════════════ */
import { lire } from './stockage'

/** MEME clé que `LangContext` (`STORAGE_KEY`). Les deux doivent rester alignées. */
const CLE_LANGUE = '@rg_mobile_lang'

/* Les deux créoles n'ont pas de format de date propre dans les moteurs
   d'internationalisation : ils empruntent celui du français, qui est la langue
   de référence de leurs locuteurs pour l'écrit administratif. */
const LOCALES: Record<string, string> = {
    fr: 'fr-FR',
    en: 'en-GB',
    es: 'es-ES',
    pt: 'pt-BR',
    cr: 'fr-FR',
    ht: 'fr-FR',
}

/**
 * La locale BCP-47 correspondant à la langue choisie dans l'application.
 * Sert d'argument à toutes les méthodes `toLocale*` : `localeActuelle()`
 * remplace exactement le `'fr-FR'` qui était écrit en dur.
 */
export function localeActuelle(): string {
    const code = lire(CLE_LANGUE)
    return (code && LOCALES[code]) || LOCALES.fr
}

/** Code de la langue choisie (fr, en, es, pt, cr, ht) : les PDF de devis/factures sont produits dans cette langue. */
export function langueActuelle(): string {
    const code = lire(CLE_LANGUE)
    return code && LOCALES[code] ? code : 'fr'
}

/** Date écrite dans la langue de l'application. En français, le premier du mois s'écrit
    « 1er décembre », jamais « 1 décembre » (mois en lettres seulement). Date illisible : ''. */
export function dateLongue(iso: string | number | Date, options: Intl.DateTimeFormatOptions): string {
    const d = iso instanceof Date ? iso : new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const locale = localeActuelle()
    const ordinal = locale.startsWith('fr') && (options.month === 'long' || options.month === 'short')
    return new Intl.DateTimeFormat(locale, options).formatToParts(d)
        .map(p => (ordinal && p.type === 'day' && p.value === '1' ? '1er' : p.value))
        .join('')
}

/* Événements et séjours ont lieu au Bénin : leurs dates et heures s'écrivent à l'heure de Cotonou,
   pas à celle du téléphone (un Gala à 19:00 UTC est à 20:00 à Cotonou, 21:00 à Paris en été). */
export const FUSEAU_BENIN = 'Africa/Porto-Novo'

export function dateBenin(iso: string | Date, options: Intl.DateTimeFormatOptions): string {
    return dateLongue(iso, { ...options, timeZone: FUSEAU_BENIN })
}

export function heureBenin(iso: string | Date): string {
    return dateBenin(iso, { hour: '2-digit', minute: '2-digit' })
}

/** Le téléphone n'est pas à l'heure du Bénin (UTC+1, sans heure d'été) : il faut le dire à côté de l'heure. */
export const horsFuseauBenin = (): boolean => new Date().getTimezoneOffset() !== -60
