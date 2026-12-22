/* Fichiers des polices chargées au lancement (noms = `polices` de theme.ts).
   Une graisse = un fichier, importé par son chemin : le paquet complet embarquerait
   les 36 fichiers Geist / Geist Mono (18 graisses et italiques chacun). */
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular'
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium'
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold'
import { GeistMono_400Regular } from '@expo-google-fonts/geist-mono/400Regular'

export const FICHIERS_POLICES = { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, GeistMono_400Regular }
