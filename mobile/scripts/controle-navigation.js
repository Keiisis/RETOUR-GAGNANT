#!/usr/bin/env node
/* Contrôle de navigation, lot 1 de la direction G.
   Prouve que les 60 écrans de la carte (rgb-app-direction/g/carte-g.md) restent
   ATTEIGNABLES depuis la nouvelle navigation, par analyse statique du code :
     1. routes déclarées : AppNavigator.tsx (Stack.Screen) et MainTabNavigator.tsx (Tab.Screen) ;
     2. arêtes : dans chaque fichier, navigate/push/replace/popTo('X'), { screen: 'X' },
        et les cibles écrites en données (dest:, ecran:, primaryScreen:, actionRoute:, route:),
        héritées par import (un écran hérite des arêtes des composants qu'il importe) ;
     3. racines : états de lancement d'AppNavigator (Splash, Onboarding, Login, TwoFactor, Main) ;
        Main ouvre les destinations de sa barre (arêtes de MainTabNavigator.tsx).
   Usage : node scripts/controle-navigation.js   (code de sortie 1 si un écran est orphelin) */

const fs = require('fs')
const path = require('path')

const RACINE = path.resolve(__dirname, '..')
const SRC = path.join(RACINE, 'src')
const lireF = p => fs.readFileSync(p, 'utf8')
const rel = p => path.relative(RACINE, p).split(path.sep).join('/')

/* Les 60 écrans de carte-g.md, dans l'ordre (n° → composant). */
const SOIXANTE = [
    'SplashScreen', 'OnboardingScreen', 'LoginScreen', 'RegisterScreen', 'ConfirmEmailScreen', 'ForgotPasswordScreen',
    'TwoFactorScreen', 'HomeScreen', 'DossierScreen', 'ServicesScreen', 'EventsScreen', 'MessagesScreen', 'ProfilScreen',
    'ServiceDetailsScreen', 'NationaliteVipScreen', 'NationaliteFormScreen', 'PasseportScreen', 'RecapMyafroScreen',
    'RecapMyafroDemandeScreen', 'RechercheAncestraleScreen', 'AncestralProposalScreen', 'GenealogieScreen', 'FaScreen',
    'LanguesScreen', 'PermisScreen', 'LogementScreen', 'BusinessScreen', 'InvestissementScreen', 'ConstructionScreen',
    'CultureScreen', 'AutresScreen', 'SejoursScreen', 'MesSejoursScreen', 'SejourRequestScreen', 'EventDetailScreen',
    'TicketsScreen', 'BoutiqueScreen', 'ProductDetailScreen', 'CheckoutScreen', 'OrderConfirmationScreen', 'OrdersScreen',
    'OrderDetailScreen', 'InvoicesScreen', 'PaymentsScreen', 'DevisPaiementScreen', 'SignatureDevisScreen', 'SignatureScreen',
    'MesPropositionsScreen', 'PropositionDetailScreen', 'ResultatPaiementScreen', 'DocumentsScreen', 'AblawaScreen',
    'CallScreen', 'AppointmentsScreen', 'NotificationsScreen', 'EditProfilScreen', 'SecurityScreen', 'FAQScreen',
    'AboutScreen', 'LegalScreen',
]

/* Fusions de carte-g.md réalisées dans le code (écran → route qui porte son contenu).
   n° 44 Payments : « Fusion dans Factures et devis, segment Réglées » (lot 4 finitions, route retirée).
   n° 33 MesSejours : « Mes passes, segment Séjours » ; liste, détail et règlement des réservations
   en attente portés par TicketsScreen (correction finale, route retirée). */
const FUSIONS = { PaymentsScreen: 'Invoices', MesSejoursScreen: 'Tickets' }

/* ── Fichiers et imports ── */
const fichiers = []
;(function parcourir(d) {
    for (const f of fs.readdirSync(d)) {
        const p = path.join(d, f)
        if (fs.statSync(p).isDirectory()) parcourir(p)
        else if (/\.(tsx?|js)$/.test(f)) fichiers.push(p)
    }
})(SRC)

function resoudre(depuis, spec) {
    if (!spec.startsWith('.')) return null
    const base = path.resolve(path.dirname(depuis), spec)
    for (const c of [base, base + '.tsx', base + '.ts', base + '.js', path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
    }
    return null
}

const imports = new Map()       // fichier → [fichiers importés]
const nomsImportes = new Map()  // fichier → { NomComposant: fichier }
for (const f of fichiers) {
    const s = lireF(f)
    const liste = []
    const noms = {}
    for (const m of s.matchAll(/import\s+(?:type\s+)?([\w{}\s,*]+?)\s+from\s+['"]([^'"]+)['"]/g)) {
        const cible = resoudre(f, m[2])
        if (!cible) continue
        if (!/^\s*type\s/.test(m[0].slice(6))) liste.push(cible)
        const defaut = m[1].trim().match(/^(\w+)/)
        if (defaut && !m[1].trim().startsWith('{')) noms[defaut[1]] = cible
        /* Imports nommés (`import { PileAujourdhui } from './PilesOnglets'`). */
        const nommes = m[1].match(/\{([^}]*)\}/)
        if (nommes) for (const n of nommes[1].split(',')) { const nom = n.trim().split(/\s+as\s+/).pop(); if (nom) noms[nom] = cible }
    }
    imports.set(f, liste)
    nomsImportes.set(f, noms)
}

/* ── Routes déclarées ── */
const NAV_APP = path.join(SRC, 'navigation', 'AppNavigator.tsx')
const NAV_TABS = path.join(SRC, 'navigation', 'MainTabNavigator.tsx')
const routes = new Map() // route → fichier du composant
function lireRoutes(nav, balise) {
    const s = lireF(nav)
    const noms = nomsImportes.get(nav)
    const re = new RegExp(`<${balise}\\s+name="(\\w+)"([\\s\\S]*?)(?:/>|</${balise}>)`, 'g')
    for (const m of s.matchAll(re)) {
        const comp = (m[2].match(/component=\{(\w+)\}/) || m[2].match(/<(\w+Screen)\b/) || [])[1]
        routes.set(m[1], comp && noms[comp] ? noms[comp] : null)
    }
}
lireRoutes(NAV_APP, 'Stack.Screen')
lireRoutes(NAV_TABS, 'Tab.Screen')
/* Lot 2 : une pile par onglet (PilesOnglets.tsx). Ses routes d'écran poussé comptent
   comme des routes ; « Racine » (premier écran de chaque pile) est déjà l'onglet. */
const NAV_PILES = path.join(SRC, 'navigation', 'PilesOnglets.tsx')
lireRoutes(NAV_PILES, 'Pile.Screen')
routes.delete('Racine')
routes.set('Main', NAV_TABS)
/* SplashScreen : rendu par AppNavigator au lancement (chargement, choix de langue). */
const fichierSplash = nomsImportes.get(NAV_APP).SplashScreen
routes.set('Splash', fichierSplash)

/* ── Arêtes par fichier (cibles = routes déclarées seulement) ── */
const estRoute = n => routes.has(n)
function ciblesPropres(f) {
    const s = lireF(f)
    const out = new Set()
    const motifs = [
        /\b(?:navigate|push|replace|popTo)\(\s*['"](\w+)['"]/g,
        /\bscreen:\s*['"](\w+)['"]/g,
        /\b(?:dest|ecran|primaryScreen|actionRoute|route)\s*:\s*['"](\w+)['"]/g,
    ]
    for (const re of motifs) for (const m of s.matchAll(re)) if (estRoute(m[1])) out.add(m[1])
    return out
}
const memo = new Map()
function cibles(f, pile = new Set()) {
    if (memo.has(f)) return memo.get(f)
    if (pile.has(f)) return new Set()
    pile.add(f)
    const out = new Set(ciblesPropres(f))
    for (const i of imports.get(f) || []) {
        if (i === NAV_APP || i === NAV_TABS) continue
        for (const c of cibles(i, pile)) out.add(c)
    }
    pile.delete(f)
    memo.set(f, out)
    return out
}

/* ── Parcours depuis les racines ── */
const RACINES = ['Splash', 'Onboarding', 'Login', 'TwoFactor', 'Main']
const parent = new Map(RACINES.filter(estRoute).map(r => [r, null]))
const file = [...parent.keys()]
while (file.length) {
    const r = file.shift()
    const f = routes.get(r)
    const suivants = new Set(f ? (r === 'Main' ? ciblesPropres(f) : cibles(f)) : [])
    if (r === 'Main') suivants.add('Home') // premier onglet affiché
    for (const n of suivants) if (!parent.has(n)) { parent.set(n, r); file.push(n) }
}
const chemin = r => { const c = []; for (let x = r; x != null; x = parent.get(x)) c.unshift(x); return c.join(' > ') }

/* ── Rapport ── */
const parFichier = new Map()
for (const [r, f] of routes) if (f) parFichier.set(f, [...(parFichier.get(f) || []), r])
let ok = 0
const lignes = []
SOIXANTE.forEach((comp, i) => {
    const f = fichiers.find(x => path.basename(x).replace(/\.tsx?$/, '') === comp)
    const rs = f ? (parFichier.get(f) || []) : []
    /* ProfilScreen est rendu DANS la route Compte (CompteScreen l'importe). */
    /* Fusion de la carte (« fusion » dans carte-g.md) : l'écran n'a plus de route, son contenu vit
       dans la route d'accueil, qui doit elle-même être atteinte. */
    const fusion = FUSIONS[comp]
    const porteurs = fusion ? (routes.has(fusion) ? [fusion] : [])
        : f ? [...routes].filter(([, g]) => g && (g === f || (imports.get(g) || []).includes(f))).map(([r]) => r) : []
    const atteint = porteurs.filter(r => parent.has(r))
    const bon = atteint.length > 0
    if (bon) ok++
    lignes.push(`${String(i + 1).padStart(2)} | ${comp.padEnd(26)} | ${(porteurs.join(', ') || '(aucune route)').padEnd(22)} | ${bon ? 'OUI' : 'NON'} | ${bon ? chemin(atteint[0]) : ''}`)
})
console.log(' n | écran                      | route(s)               | atteint | chemin')
console.log(lignes.join('\n'))
const orphelines = [...routes.keys()].filter(r => !parent.has(r))
console.log(`\nRoutes déclarées : ${routes.size} ; non atteintes : ${orphelines.length ? orphelines.join(', ') : 'aucune'}`)
console.log(`Écrans de la carte : ${SOIXANTE.length} ; atteignables : ${ok}/${SOIXANTE.length}`)
process.exit(ok === SOIXANTE.length ? 0 : 1)
