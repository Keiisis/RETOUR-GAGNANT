// Formats et poids acceptés par /api/upload/event (images d'événement,
// photos des logements de séjour). Source unique : la route les applique,
// le panneau Séjours les rappelle à l'écran et les vérifie avant l'envoi.
export const TYPES_IMAGE_EVENEMENT: readonly string[] = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']
export const TAILLE_MAX_IMAGE_EVENEMENT_MO = 8
