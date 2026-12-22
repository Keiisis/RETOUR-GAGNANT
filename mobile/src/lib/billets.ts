/* Libellés des billets d'événement : SEUL endroit où ils sont écrits.
   Décision de Kevin (15/12/2026) : le billet supérieur s'appelle
   « Billet Privilège » (court : « Privilège »). Le mot « VIP » n'est plus
   affiché. La valeur technique côté serveur ne change pas : ticket_type = 'vip'.
   Toujours passer ces libellés par t() à l'affichage. */
export const LIBELLE_BILLET = {
    standard: { long: 'Billet Standard', court: 'Standard' },
    vip: { long: 'Billet Privilège', court: 'Privilège' },
} as const
