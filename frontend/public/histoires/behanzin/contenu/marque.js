/* Contenu de marque de l'écran de fin (crédit et logos). L'ouverture (passe 5, A+B) est dans index.html et js/ouverture.js.
   Logos = copies réduites (WebP) des fichiers officiels des sites (behanzin/logos/*.png), jamais redessinés,
   recadrés sur leur partie visible ; fichier: null → emplacement vide « logo à venir ».
   Noms de marque : espaces insécables (U+00A0), jamais coupés en fin de ligne.
   Après modification : recharger la page, rien à refabriquer. */
window.MARQUE = {
  fin: {
    texte: "Une histoire racontée par Retour Gagnant Bénin, avec Ouidah Heritage Tour",
    logos: [
      { id: "rgb", nom: "Retour Gagnant Bénin", fichier: "assets/logos/rgb.webp", l: 204, h: 192 },
      { id: "oht", nom: "Ouidah Heritage Tour", fichier: "assets/logos/oht-embleme.webp", l: 192, h: 192 },
    ],
  },
};
