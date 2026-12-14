import type { NextConfig } from 'next'
import withPWAInit from '@ducanh2912/next-pwa'

const withPWA = withPWAInit({
  dest: 'public',
  // Quota Edge Vercel : caching de navigation désactivé (incident 75% du quota)
  cacheOnFrontEndNav: false,
  aggressiveFrontEndNavCaching: false,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === 'development',
  // Précache limité au code public (audit du 30/11/2026) : avant, chaque
  // nouveau visiteur téléchargeait en arrière-plan tout public/ (environ 970
  // fichiers, 61 Mo : modèles 3D, vidéos, images, tableur) et les morceaux
  // JS de l'admin et des agents. Ces fichiers restent mis en cache à la visite.
  publicExcludes: [
    '!noprecache/**/*',
    '!assets/**/*',
    '!images/**/*',
    '!models/**/*',
    '!videos/**/*',
    '!audio/**/*',
    '!vendor/**/*',
    // Récits narrés (19 Mo pour Béhanzin : images, bande-son) : chargés à l'écoute seulement.
    '!histoires/**/*',
    '!logo_backup.jpg',
    '!email_confirm_template.html',
  ],
  workboxOptions: {
    disableDevLogs: true,
    // Valeurs par défaut de next-pwa (remplacées dès qu'on fournit la liste)
    // + espaces admin, agent, client et portail.
    exclude: [
      /\/_next\/static\/.*(?<!\.p)\.woff2/,
      /\.map$/,
      /^manifest.*\.js$/,
      /static\/chunks\/app\/(admin|agent|client|portail)\//,
    ],
  },
})

const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=()',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      // scripts des SDK de paiement. 'unsafe-eval' RETIRÉ (vecteur XSS eval).
      // 'wasm-unsafe-eval' autorise WebAssembly sans rouvrir eval() JS.
      // NB : 'unsafe-inline' reste tant que les nonces ne sont pas en place —
      // leur passage nécessite de retravailler le cache PWA (next-pwa) et un
      // test en préproduction, sous peine de pages blanches (nonce périmé en cache).
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" +
        " https://cdn.kkiapay.me https://sandbox.kkiapay.me" +
        " https://cdn.fedapay.com https://checkout.fedapay.com" +
        " https://js.stripe.com" +
        " https://www.paypal.com https://www.paypalobjects.com" +
        " https://www.googletagmanager.com https://www.google-analytics.com",
      // Durcissement (gains sans risque de casse) :
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://*.supabase.co https://images.unsplash.com https://*.kkiapay.me https://*.fedapay.com https://www.paypalobjects.com https://*.paypal.com https://*.basemaps.cartocdn.com https://*.openstreetmap.org https://unpkg.com https://www.google-analytics.com https://www.googletagmanager.com",
      // connexions API paiement — CRITIQUE : kkiapay init via XHR avant d'exposer openKkiapayWidget
      // blob: requis pour les textures embarquées du modèle 3D (GLTFLoader/ImageBitmap
      // fetch les images du GLB via des URL blob: same-origin) — sinon textures bloquées
      // par la CSP → bâtiment blanc sans couleur.
      "connect-src 'self' blob:" +
        " https://*.supabase.co wss://*.supabase.co" +
        " https://api.groq.com" +
        " https://api.stripe.com https://m.stripe.com https://m.stripe.network" +
        " https://*.kkiapay.me wss://*.kkiapay.me" +
        " https://api.fedapay.com https://sandbox-api.fedapay.com https://checkout.fedapay.com" +
        " https://api-m.paypal.com https://api-m.sandbox.paypal.com" +
        " https://*.basemaps.cartocdn.com https://*.openstreetmap.org https://tiles.openfreemap.org" +
        " https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com",
      // iframes widgets de paiement + aperçu PDF local (blob same-origin, ex :
      // prévisualisation de la fiche d'analyse avant envoi)
      "frame-src 'self' blob:" +
        " https://js.stripe.com https://hooks.stripe.com" +
        " https://www.paypal.com https://www.sandbox.paypal.com" +
        " https://*.kkiapay.me" +
        " https://checkout.fedapay.com" +
        // Récits narrés (/histoires/behanzin) : hébergés chez Cloudflare, affichés en plein cadre.
        " https://retourgagnantbenin.kevinrtgagnant.workers.dev",
      "worker-src 'self' blob:",
      "media-src 'self' data: blob: https://*.supabase.co",
    ].join('; '),
  },
]

const nextConfig: NextConfig = {
  /* Les polices du BILLET doivent voyager avec la fonction.
     Le billet en image est rendu par `next/og`, qui exige qu'on lui FOURNISSE
     les polices : une fonction serverless n'en a aucune d'installée (premier
     essai : chaque lettre sortait en carré vide). Ces deux fichiers sont lus
     avec `fs` au moment du rendu ; sans cette déclaration, le traçage de Next
     ne les embarquerait pas et la lecture échouerait en production.
     Ils ne sont PAS dans `public/` : ce dossier part sur le CDN et n'est pas
     garanti présent dans le système de fichiers de la fonction. */
  outputFileTracingIncludes: {
    // La route qui sert l'image et le PDF…
    '/api/tickets/[code]': ['./assets/fonts/**'],
    // …et TOUTES celles qui envoient le billet par email, qui le rendent aussi.
    '/api/mobile/events': ['./assets/fonts/**'],
    '/api/events/[id]/register': ['./assets/fonts/**'],
    '/api/checkout/verify': ['./assets/fonts/**'],
  },
  headers: async () => [
    {
      source: '/(.*)',
      headers: securityHeaders,
    },
    /* Caméra autorisée (même origine) dans les espaces de l'équipe seulement :
       le scanner des billets et des justificatifs (04/12). `camera=()` partout
       faisait refuser la caméra par le navigateur avant même la demande
       d'autorisation. Le site public garde `camera=()`. */
    ...['/agent', '/agent/:chemin*', '/admin', '/admin/:chemin*'].map(source => ({
      source,
      headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' }],
    })),
    /* Document A4 du contrat, affiché DANS la page /contrat/[token] (iframe).
       `frame-ancestors 'none'` + `X-Frame-Options: DENY` le rendaient vide pour
       le client (audit 29/09/2026). Cadrage autorisé par le site lui-même
       seulement ; la règle placée après remplace les mêmes clés. */
    {
      source: '/api/contracts/print',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        {
          key: 'Content-Security-Policy',
          value: String(securityHeaders.find(h => h.key === 'Content-Security-Policy')?.value)
            .replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
        },
      ],
    },
  ],
  // « VIP » retiré côté nationalité (30/09/2026) : l'ancienne adresse, déjà
  // partagée et indexée, redirige de façon permanente vers la nouvelle.
  redirects: async () => [
    { source: '/services/nationalite-vip', destination: '/services/nationalite-beninoise', permanent: true },
    // Le récit 3D est remplacé par le récit narré (14/12/2026) ; l'ancienne page reste dans le code.
    { source: '/patrimoine/behanzin', destination: '/histoires/behanzin', permanent: true },
  ],
  // Récit narré : cadre plein écran (public/histoires/behanzin/index.html, quelques Ko) servi
  // à l'adresse sans barre finale ; sa balise <base> garde les chemins relatifs.
  rewrites: async () => [
    { source: '/histoires/behanzin', destination: '/histoires/behanzin/index.html' },
  ],
  images: {
    // Images Supabase optimisées gardées 31 jours par Vercel (défaut : 4 h) :
    // chaque re-optimisation re-téléchargeait l'original sur le quota d'egress.
    // Les fichiers déposés portent un nom unique : pas de version périmée.
    minimumCacheTTL: 2678400,
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'www.retourgagnantbenin.bj' },
    ],
  },
  // ── Vérifications SORTIES du build de déploiement ──────────────────────
  //  Les déploiements du 2026-08-17 ont été tués par le plafond de 45 min :
  //  webpack finissait en 89 s (« Compiled successfully »), puis le build
  //  restait bloqué sur « Running TypeScript … » jusqu'à expiration. Mesuré en
  //  local : tsc --noEmit = 43 s, eslint = 86 s. Ce n'est donc pas le travail
  //  lui-même qui dure 45 min, mais son coût MÉMOIRE sur la machine Vercel
  //  (2 cœurs / 8 Go) : le ramasse-miettes s'emballe et la tâche n'avance plus.
  //  L'app avait déjà frôlé l'OOM (voir webpackMemoryOptimizations plus bas).
  //
  //  Le heap Node est relevé dans `buildCommand` (vercel.json), et non plus
  //  seulement dans `build.env`, champ historique qui n'était manifestement pas
  //  appliqué. ⚠️ vercel.json est validé contre un schéma STRICT : toute clé
  //  inconnue — y compris une pseudo-clé de commentaire « // » — fait échouer le
  //  déploiement AVANT le build. Les explications vivent donc ici, pas là-bas.
  //
  //  Cette étape est REDONDANTE au déploiement : `npx tsc --noEmit` est lancé
  //  avant chaque commit. On la retire du build pour qu'il tienne dans le
  //  plafond, et surtout sous la mémoire disponible.
  //
  //  ⚠️ CONTREPARTIE ASSUMÉE : plus rien n'arrête un type invalide au
  //  déploiement. La vérification locale AVANT COMMIT devient obligatoire —
  //  ce n'est plus un filet, c'est la seule barrière.
  //
  //  (ESLint, lui, n'a pas à être désactivé : Next 16 ne l'exécute plus pendant
  //  `next build` — la clé `eslint` n'existe même plus dans NextConfig. Il reste
  //  lancé à la main, où il signale 280 erreurs préexistantes.)
  typescript: { ignoreBuildErrors: true },

  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
    // Vercel build (2 cœurs / 8 Go) tombait en OOM (SIGKILL) depuis que
    // l'app a grossi. Ce flag officiel Next.js libère le graphe de modules
    // au fil de la compilation → pic mémoire fortement réduit.
    webpackMemoryOptimizations: true,
  },
  // Compilation webpack (imposée par next-pwa). On bride la mémoire au lieu
  // de passer aux Elastic Build Machines payantes :
  webpack: (config, { dev }) => {
    if (!dev) {
      // webpack parallélise jusqu'à 100 modules → pic RAM. Sur 2 cœurs c'est
      // inutile : on limite pour lisser la mémoire (build un peu plus long).
      config.parallelism = 1
      // Pas de source maps serveur en prod (grosses allocations, inutiles).
      config.devtool = false
      // Le cache webpack garde tout le graphe de modules en mémoire puis le
      // sérialise. Sur un conteneur de 8 Go partagé avec Node, sharp et le
      // service worker, c'est le poste qui a fait déborder le build
      // (SIGKILL / OOM du 2026-08-19). Un build Vercel repart de zéro à
      // chaque fois : ce cache ne servait à rien ici.
      config.cache = false
    }
    return config
  },
  turbopack: {},
}

export default withPWA(nextConfig)
