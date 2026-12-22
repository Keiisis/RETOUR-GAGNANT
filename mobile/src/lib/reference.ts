/* Référence affichée (DEV-2026-0012, RG-CMD-…) : tirets insécables (U+2011) pour
   qu'elle ne se coupe jamais en « DEV- / 2026-0012 » en fin de ligne. À l'écran
   seulement : la valeur envoyée ou lue par TalkBack reste la référence d'origine. */
export const referenceAffichee = (ref: string): string => ref.replace(/-/g, '‑')
