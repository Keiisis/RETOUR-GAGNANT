import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';

// Développement, web seulement : /galerie ouvre la galerie des composants G sans
// charger l'app (connexion, base locale, modules natifs). Chargement paresseux :
// le module non choisi n'est jamais exécuté.
const chemin = (globalThis as { location?: { pathname?: string } }).location?.pathname ?? '';
const galerieWeb = __DEV__ && Platform.OS === 'web' && chemin.startsWith('/galerie');
// Développement, web seulement : /apercu ouvre l'app réelle avec une session et des
// réponses API factices (src/screens/dev/apercu-mock.ts), pour les captures de contrôle.
const apercuWeb = __DEV__ && Platform.OS === 'web' && chemin.startsWith('/apercu');

if (apercuWeb) {
    (require('./src/screens/dev/apercu-mock') as typeof import('./src/screens/dev/apercu-mock')).installerApercu();
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(galerieWeb
    ? (require('./src/screens/dev/GalerieRacine') as typeof import('./src/screens/dev/GalerieRacine')).default
    : (require('./App') as typeof import('./App')).default);

if (apercuWeb) {
    // Pilotage des captures : window.__nav.navigate('Écran').
    (globalThis as { __nav?: unknown }).__nav = (require('./App') as typeof import('./App')).navigationRef;
}
