/* Mise en scène (passe 3, texte v3) : un plan par moment du récit, une fenêtre par plan.
   a : fragment de la phrase où le plan commence (ou { carton: n }) ; mot : le plan démarre sur ce mot ; dt : décalage (s).
   mode : "plein" (plein écran), "cinema" (66 % du haut, la phrase sur la bande noire : archives claires),
          "fenetre" (une zone de l'image, posée nette dans la zone haute), "objet" (l'archive entière, posée),
          "portrait" (carré commun du ch. 11), "noir", "typo" (moment typographique sur noir).
          Un plein ou un cinéma dont la source ne couvre pas l'écran à 1,25 px/px devient une fenêtre (jamais de flou).
   region : [gauche, haut, droite, bas] en % de l'image = le cadre de départ de la fenêtre.
   cam : images-clés { x, y (% de l'image visé), z (zoom : dans la fenêtre ; pour un objet, l'objet entier grandit), at }.
         at = 0..1 dans la durée du plan, ou { a, mot, dt } calé sur la voix.
   arrivee : l'objet entre en glissant (cartes postales) ; rot : inclinaison (un seul objet incliné : le timbre).
   Écran large : une fenêtre ou un objet en hauteur se pose à gauche sur toute la hauteur, la phrase à droite
   (cote: false l'interdit, quand le plan change au milieu d'une phrase posée sous l'image).
   couleur : montée de la couleur (1930). large : sur un écran en hauteur, l'archive entière (jamais de gros plan).
   tf : coupe sur le temps fort de Pélagie le plus proche (ch. 11).
   bande (passe 4) : sur un écran plus large que haut, la région devient cette bande de l'archive (toute sa largeur) :
         la fenêtre remplit la zone haute à 1,25 px/px au plus et la caméra la parcourt (on entre dans l'archive, R11) ;
         sur un écran en hauteur, la région (ou l'archive entière) reste.
   vertical : réglages qui remplacent ceux du plan sur un écran en hauteur (téléphone). cote: true pose à gauche une
         archive presque carrée (sinon : seulement les archives en hauteur).
   zone "fin" : sur ordinateur, plein écran (boucle de fin, dernière phrase) ; sur téléphone, l'objet en haut.
   cle : photo du 12 décembre (portraits/correspondance.json) ; sans fichier, « repli » s'applique.
   Passé (1889-1928) : LUT 2 à 70 % (images.py). Présent (2026 : plaque, cathédrale, villa, fort et Djimè
   d'aujourd'hui, portraits) : couleurs réelles. Mouvement signature par chapitre : 1 objet posé + poussée lente ;
   2 panoramiques verticaux ; 3 typographie ; 4 travelling latéral puis recul ; 5 coupes de vignette en vignette ;
   6 le navire, la rade, la presse, le roi seul ; 7 les lieux de l'exil puis les cartes qui arrivent ; 8 la coupure
   puis le visage ; 9 Blida, la presse, la page ; 10 la couleur monte ; 11 coupes sur les temps forts, portraits. */
(() => {
  const POSE = [{ z: 0.97, at: 0 }, { z: 1, at: 1 }];            // objet posé : il s'avance à peine
  const FAUTEUIL = [{ x: 62, y: 52, z: 1.0, at: 0 }, { x: 65, y: 42, z: 1.25, at: 1 }];
  const OUANILO = [54, 1, 92, 60];                                 // la colonne photo de la coupure de presse
  const OUANILO_VISAGE = [56, 2, 86, 36];                          // le même, de la tête aux mains (net à 1,25 px/px)
  const OUANILO_LARGE = [33, 1, 100, 40];                          // écran large : la photo et son article, à 1,25 px/px

  window.SCENES = [
    // 1 Ouverture : la cathédrale d'aujourd'hui, la plaque posée, puis le roi
    { a: "dans la cathédrale Saint-Louis", dt: -0.8, mode: "plein", img: "cathedrale-auj", fondu: 1.4,
      cam: [{ x: 50, y: 62, z: 1.0, at: 0 }, { x: 50, y: 32, z: 1.06, at: 1 }] },
    { a: "dans la cathédrale Saint-Louis", mot: "plaque", dt: -0.3, mode: "plein", large: true, img: "plaque-gris", fondu: 0.9,
      cam: [{ x: 50, y: 55, z: 1.0, at: 0 }, { x: 47, y: 36, z: 1.1, at: 1 }] },
    { a: "Un roi d'Afrique, à sept mille", mode: "plein", img: "fauteuil", fondu: 1.2, cam: FAUTEUIL },
    // 2 Le roi : panoramiques verticaux
    { a: "Avant d'être roi", mode: "plein", img: "debout", fondu: 0.9,
      cam: [{ x: 50, y: 86, z: 1.3, at: 0 }, { x: 52, y: 26, z: 1.3, at: 1 }] },
    { a: "un envoyé français arrive à Abomey", mode: "fenetre", img: "audience", fondu: 0.8,
      cam: [{ x: 28, y: 52, z: 1.09, at: 0 }, { x: 76, y: 50, z: 1.09, at: 1 }], vertical: { region: [22, 0, 82, 100] } },
    { a: "son père meurt", dt: -0.45, mode: "noir", fondu: 0.4 },   // le noir est fait quand la phrase commence
    { a: "Kondo devient roi du Dahomey", mode: "typo", fondu: 0.6 },   // le nom, en grand, comme « Décembre 2026. »
    { a: "Son emblème est le requin", mode: "plein", img: "requin", fondu: 0.9,
      cam: [{ x: 50, y: 74, z: 1.1, at: 0 }, { x: 50, y: 20, z: 1.1, at: 1 }] },
    // 3 Le refus : sur le noir, les paroles du roi en typographie
    { a: { carton: 3 }, mode: "noir", fondu: 0.6 },
    // 4 La guerre : la une, travelling latéral sur les agojie, recul sur Simbodji
    { a: "La France envoie le colonel Dodds", dt: -0.4, mode: "fenetre", img: "dodds-objet", bande: [0, 4, 100, 33], fondu: 0.8,
      cam: [{ x: 50, y: 16, z: 1, at: 0 }, { x: 50, y: 34, z: 1, at: 1 }] },
    { a: "En face, l'armée du Dahomey", mode: "plein", img: "agojie", fondu: 0.8,
      cam: [{ x: 18, y: 55, z: 1.15, at: 0 }, { x: 82, y: 55, z: 1.15, at: 1 }] },
    { a: "Abomey va tomber", mode: "cinema", img: "simbodji", fondu: 1.0,
      cam: [{ x: 50, y: 58, z: 1.3, at: 0 }, { x: 50, y: 55, z: 1.0, at: 1 }] },
    { a: "Dodds le déclare", mode: "fenetre", img: "dodds-objet", region: [14, 10, 86, 62], bande: [0, 28, 100, 57], fondu: 0.9,
      cam: [{ x: 50, y: 36, z: 1.0, at: 0 }, { x: 50, y: 32, z: 1.15, at: 1 }] },
    // 5 La reddition : la page entière, puis coupes de vignette en vignette (cadre cinéma : gravures claires)
    { a: "Béhanzin refuse de se rendre", dt: -0.4, mode: "fenetre", img: "univers-objet", bande: [0, 0, 100, 31], fondu: 0.8,
      cam: [{ x: 50, y: 12, z: 1, at: 0 }, { x: 50, y: 40, z: 1, at: 1 }] },
    { a: "on le traque", mode: "cinema", img: "univers-v2", fondu: 0.25,
      cam: [{ x: 28, y: 50, z: 1.12, at: 0 }, { x: 70, y: 50, z: 1.12, at: 1 }] },
    { a: "à Goho, il se rend", mode: "cinema", img: "univers-v4", fondu: 0.25,
      cam: [{ x: 26, y: 48, z: 1.2, at: 0 }, { x: 40, y: 50, z: 1.2, at: 1 }] },
    { a: "Il demande une seule chose", mode: "cinema", img: "univers-v4", fondu: 0.25,
      cam: [{ x: 76, y: 46, z: 1.22, at: 0 }, { x: 70, y: 46, z: 1.1, at: 1 }] },
    // 6 L'arrivée : le navire, la rade de Fort-de-France, la presse, puis le roi seul
    { a: "on fait monter Béhanzin sur un navire", dt: -0.3, mode: "cinema", img: "univers-v3", fondu: 0.9,
      cam: [{ x: 18, y: 50, z: 1.15, at: 0 }, { x: 82, y: 50, z: 1.15, at: 1 }] },
    { a: "Avec lui partent", mode: "plein", img: "journal-1894", fondu: 1.0,
      cam: [{ x: 26, y: 50, z: 1.1, at: 0 }, { x: 72, y: 50, z: 1.1, at: 1 }] },
    { a: "un roi ne doit pas voir la mer", mode: "cinema", img: "fdf-1898", fondu: 1.2,
      cam: [{ x: 40, y: 78, z: 1.25, at: 0 }, { x: 55, y: 70, z: 1.1, at: 1 }] },
    { a: "les Martiniquais viennent nombreux", mode: "cinema", img: "fdf-1898", fondu: 0.6,
      cam: [{ x: 50, y: 50, z: 1.0, at: 0 }, { x: 62, y: 40, z: 1.2, at: { a: "les Martiniquais viennent nombreux", mot: "presse" } }] },
    { a: "les Martiniquais viennent nombreux", mot: "presse", dt: -0.2, mode: "plein", large: true, img: "journal-1894", fondu: 0.6,
      cam: [{ x: 60, y: 46, z: 1.0, at: 0 }, { x: 55, y: 40, z: 1.1, at: 1 }] },
    // « Regardez-le » sur la photo que la presse a prise cette année-là (Salles, fort Tartenson, 1894) : jusqu'au visage
    { a: "Regardez-le", mode: "plein", img: "debout", fondu: 0.9,
      cam: [{ x: 52, y: 70, z: 1.15, at: 0 }, { x: 55, y: 24, z: 1.3, at: 1 }] },
    // 7 L'exil : Tartenson, la villa, Adameyan, la cathédrale de 1897, Saint-Pierre, puis les cartes postales
    { a: "On l'enferme d'abord au fort Tartenson", mode: "plein", img: "tartenson", fondu: 0.9,
      cam: [{ x: 50, y: 50, z: 1.0, at: 0 }, { x: 62, y: 42, z: 1.22, at: 1 }] },
    { a: "On l'enferme d'abord au fort Tartenson", mot: "villa", dt: -0.2, mode: "objet", img: "villa-1902", cote: false,
      fondu: 0.8, cam: POSE },
    { a: "Adameyan, son premier ministre", mode: "fenetre", img: "adameyan", bande: [0, 10, 100, 44], fondu: 0.8,
      cam: [{ x: 50, y: 52, z: 1, at: 0 }, { x: 50, y: 23, z: 1, at: 1 }] },
    { a: "le président Carnot est assassiné", mode: "noir", fondu: 0.6 },   // la carte de Cunge ne disait rien de Carnot
    { a: "assiste à la messe pour Carnot", mode: "plein", img: "cathedrale-1897", fondu: 1.0,
      cam: [{ x: 50, y: 62, z: 1.05, at: 0 }, { x: 50, y: 52, z: 1.18, at: 1 }] },
    { a: "baptême des cloches", mode: "plein", img: "cathedrale-1897", fondu: 0.6,
      cam: [{ x: 50, y: 40, z: 1.18, at: 0 }, { x: 50, y: 22, z: 1.25, at: 1 }] },
    // écran large : à gauche, presque carrée (la phrase, longue, à droite) ; téléphone : le roi seul
    { a: "Tous les six mois, il écrit", mode: "fenetre", img: "carte-cunge", region: [33, 12, 62, 50], bande: [10, 10, 90, 62], cote: true, fondu: 0.9,
      cam: [{ x: 47, y: 36, z: 1.0, at: 0 }, { x: 47, y: 27, z: 1.12, at: 1 }] },
    { a: "Personne ne lui répond.", dt: -0.45, mode: "noir", fondu: 0.4 },
    { a: "son secrétaire meurt", mode: "objet", img: "villa-1902", cote: true, fondu: 0.9, cam: POSE },
    { a: "Un visiteur demande au roi", mode: "cinema", img: "fauteuil", region: [30, 10, 90, 90], fondu: 0.9,
      cam: [{ x: 66, y: 50, z: 1.0, at: 0 }, { x: 66, y: 42, z: 1.12, at: 1 }] },
    { a: "la montagne Pelée détruit Saint-Pierre", dt: -0.3, mode: "fenetre", img: "saintpierre-1902", bande: [0, 6, 100, 88], fondu: 0.6,
      cam: [{ x: 50, y: 44, z: 1, at: 0 }, { x: 50, y: 50, z: 1, at: 1 }] },
    { a: "Ses filles grandissent", mode: "fenetre", img: "carte-filles", bande: [0, 8, 100, 42], fondu: 0.6, arrivee: true,
      cam: [{ x: 50, y: 25, z: 1, at: 0 }, { x: 50, y: 31, z: 1, at: 1 }] },   // les trois visages, puis on descend
    { a: "cartes postales", mode: "objet", img: "carte-timbre", rot: 1.5, fondu: 0.6, arrivee: true, cam: [{ z: 1, at: 0 }, { z: 1.06, at: 1 }] },
    { a: "On les vend comme des souvenirs", mot: "souvenirs", dt: -0.3, mode: "fenetre", img: "carte-timbre",
      // coupe franche (0,15 s) : un fondu long superposait la carte et le timbre
      region: [81, 1, 97, 47], cote: false, fondu: 0.15, cam: [{ x: 89, y: 24, z: 1.0, at: 0 }, { x: 89, y: 22, z: 1.1, at: 1 }] },
    { a: "Il s'assoit souvent face à la mer", mode: "plein", img: "fauteuil", fondu: 1.4, cam: FAUTEUIL },
    // 8 Le fils : la coupure entière, puis la caméra remonte la photo jusqu'au visage
    { a: "Ouanilo, lui, étudie", dt: -0.4, mode: "fenetre", img: "ouanilo", bande: [0, 1, 100, 41], fondu: 0.8,
      cam: [{ x: 30, y: 12, z: 1, at: 0 }, { x: 30, y: 20, z: 1, at: 1 }] },
    { a: "Il apprend les lois", mode: "fenetre", img: "ouanilo", region: OUANILO, bande: OUANILO_LARGE, fondu: 0.8,
      cam: [{ x: 73, y: 44, z: 1.0, at: 0 }, { x: 72, y: 26, z: 1.15, at: 1 }] },
    { a: "Ouanilo. Retenez ce nom.", mode: "fenetre", img: "ouanilo", region: OUANILO_VISAGE, bande: OUANILO_LARGE, fondu: 0.6,
      cam: [{ x: 71, y: 16, z: 1.0, at: 0 }, { x: 71, y: 13, z: 1.06, at: 1 }] },
    // 9 La fin : la Martinique, Blida sous la pluie, la villa, la presse, L'Illustration, Saint-Eugène, la famille
    { a: "le roi a des défenseurs", dt: -0.4, mode: "plein", img: "fdf-1898", fondu: 0.8,   // la véranda ne disait rien des défenseurs
      cam: [{ x: 62, y: 48, z: 1.1, at: 0 }, { x: 40, y: 50, z: 1.15, at: 1 }] },
    { a: "la France le laisse enfin quitter", mode: "objet", img: "blida", fondu: 0.8, cam: POSE },
    { a: "une foule de curieux l'attend sous la pluie", mode: "fenetre", img: "blida-foule", bande: [0, 10, 100, 78], fondu: 0.8,
      cam: [{ x: 50, y: 38, z: 1, at: 0 }, { x: 50, y: 52, z: 1, at: 1 }],
      vertical: { region: [12, 0, 78, 100], cam: [{ x: 42, y: 50, z: 1, at: 0 }, { x: 56, y: 50, z: 1, at: 1 }] } },
    { a: "La Paisible", mode: "fenetre", img: "blida-famille", bande: [0, 8, 100, 82], fondu: 0.8,
      cam: [{ x: 50, y: 42, z: 1, at: 0 }, { x: 50, y: 48, z: 1, at: 1 }],
      vertical: { region: [12, 0, 88, 100], cam: [{ x: 50, y: 50, z: 1, at: 0 }] } },
    // la page entière, posée (source de 450 px : une fenêtre plus près rapetisse et coupe le titre)
    { a: "il tombe gravement malade", mode: "objet", img: "presse-1906", fondu: 0.6, cam: POSE },
    { a: "Béhanzin meurt dans une chambre d'hôtel", mode: "fenetre", img: "illustration-1906", bande: [0, 0, 100, 35], fondu: 0.8,
      cam: [{ x: 50, y: 10, z: 1, at: 0 }, { x: 50, y: 34, z: 1, at: 1 }] },
    { a: "On l'enterre au cimetière Saint-Eugène", mode: "plein", img: "alger-auj", fondu: 1.0,
      cam: [{ x: 40, y: 55, z: 1.1, at: 0 }, { x: 58, y: 52, z: 1.1, at: 1 }] },
    { a: "Devant le caveau", mode: "fenetre", img: "illustration-1906", region: [25, 34, 72, 82], bande: [0, 42, 100, 77], fondu: 0.9,
      cam: [{ x: 46, y: 58, z: 1.0, at: 0 }, { x: 38, y: 64, z: 1.15, at: 1 }] },
    // 10 Le retour : Ouanilo (raccord ch. 8), la plaque autochrome entière, puis la couleur monte en plan large
    { a: "Ouanilo, l'avocat, ne lâche pas", mode: "fenetre", img: "ouanilo", region: OUANILO_VISAGE, bande: OUANILO_LARGE, fondu: 1.0,
      cam: [{ x: 71, y: 13, z: 1.06, at: 0 }, { x: 71, y: 16, z: 1.0, at: 1 }] },
    { a: "un bateau ramène enfin le roi", mode: "plein", large: true, img: "tombe-plaque", fondu: 0.9,
      cam: [{ x: 50, y: 50, z: 1.0, at: 0 }, { x: 50, y: 50, z: 1.03, at: 1 }] },
    { a: "un bateau ramène enfin le roi", mot: "ramène", dt: -0.15, mode: "plein", large: true, img: "tombe", fondu: 0.7,
      couleur: { gris: "tombe-gris", a: "un bateau ramène enfin le roi", mot: "ramène", duree: 3.4 },
      cam: [{ x: 50, y: 50, z: 1.0, at: 0 }, { x: 50, y: 50, z: 1.06, at: 1 }] },
    { a: "Il repose à Djimè, près d'Abomey.", mode: "plein", large: true, img: "murailles", fondu: 1.0,
      cam: [{ x: 34, y: 55, z: 1.08, at: 0 }, { x: 52, y: 55, z: 1.12, at: 1 }] },
    { a: "Ouanilo meurt à Dakar", dt: -1.0, mode: "noir", fondu: 0.9 },
    // p74-p75 : le lit funéraire de Djimè reste à l'écran sous « Il repose auprès de son père » (passe 4 : le palais
    // privé de Béhanzin n'est pas établi comme le lieu où repose Ouanilo)
    { a: "Il avait ramené son père.", mode: "plein", large: true, img: "tombe", fondu: 1.6,
      cam: [{ x: 50, y: 50, z: 1.0, at: 0 }, { x: 50, y: 48, z: 1.05, at: 1 }] },
    // 11 Cent vingt ans : typographie, les lieux d'aujourd'hui, portraits ; coupes sur les temps forts de Pélagie
    { a: "Cent vingt ans après la mort du roi", mode: "typo", fondu: 0.4, tf: true },
    { a: "a suivi ses traces", mode: "plein", large: true, img: "journal-1894", fondu: 0.4, tf: true,
      cam: [{ x: 40, y: 50, z: 1.05, at: 0 }, { x: 60, y: 46, z: 1.1, at: 1 }] },
    { a: "a suivi ses traces", mot: "Martinique", mode: "fenetre", img: "villa-1902", region: [16, 16, 70, 88], cote: false, tf: true,
      fondu: 0.1, cam: [{ x: 42, y: 44, z: 1, at: 0 }] },
    // photos de l'événement (10/12, Kevin) : couleur naturelle, posées en fenêtre nette (sources de 960 px), sans légende
    // cote: false : la salle (photo en largeur) arrive au milieu de la phrase ; la phrase reste dessous, jamais sur elle
    { a: "Fort-de-France se souvient", cle: "terrasse", mode: "fenetre", bande: [0, 18, 100, 52], cote: false, fondu: 0.4, tf: true,
      cam: [{ x: 50, y: 30, z: 1, at: 0 }, { x: 50, y: 38, z: 1, at: 1 }],
      repli: { mode: "objet", img: "cathedrale-auj", cam: POSE } },
    // téléphone : la salle en fenêtre sur la foule (elle tenait dans 352 × 124 px)
    { a: "Fort-de-France se souvient", mot: "Cent", cle: "salle", mode: "objet", fondu: 0.1, tf: "temps", cam: POSE,
      vertical: { mode: "fenetre", region: [35, 20, 100, 100], cam: [{ x: 67, y: 60, z: 1, at: 0 }] },
      repli: { mode: "typo" } },
    { a: "au fort Tartenson, où il avait été enfermé", cle: "libation", mode: "fenetre", bande: [0, 12, 100, 46], tf: true, fondu: 0.1,
      cam: [{ x: 50, y: 26, z: 1, at: 0 }, { x: 50, y: 34, z: 1, at: 1 }],
      repli: { mode: "objet", img: "tartenson-auj", cam: POSE } },
    { a: "Son arrière-petit-fils est là", portrait: "carlos", tf: true, fondu: 0.1 },
    { a: "À ses côtés, Daniel Berté", portrait: "berte", tf: true, fondu: 0.1 },
    { a: "Puis un avocat martiniquais", portrait: "germany", tf: true, fondu: 0.1 },
    { a: "Un avocat avait ramené le roi", portrait: "ouanilo-avocat", tf: true, fondu: 0.1 },
    // raccord : la toque de Ouanilo devient celle de Germany, même place, même échelle
    { a: "Un avocat avait ramené le roi", mot: "autre", portrait: "germany", tf: "temps", fondu: 0.06 },
    { a: "C'est aussi le travail de Retour Gagnant Bénin", mode: "noir", tf: true, fondu: 0.3 },
    { a: "on marche de la villa des Bosquets", cle: "marche", tf: true, fondu: 0.1,
      repli: { mode: "objet", img: "villa-auj", cam: POSE,
               vertical: { mode: "fenetre", region: [15, 0, 85, 100], cam: [{ x: 50, y: 50, z: 1, at: 0 }] } } },
    { a: "on marche de la villa des Bosquets", mot: "cathédrale", mode: "plein", img: "cathedrale-auj", tf: "temps",
      fondu: 0.1, cam: [{ x: 50, y: 40, z: 1.05, at: 0 }, { x: 50, y: 28, z: 1.1, at: 1 }] },
    { a: "Monseigneur David Macaire", portrait: "macaire", tf: true, fondu: 0.1 },
    { a: "Monseigneur David Macaire", mot: "plaque", cle: "plaque-posee", tf: "temps", fondu: 0.1,
      repli: { mode: "plein", large: true, img: "plaque", cam: [{ x: 50, y: 55, z: 1.0, at: 0 }, { x: 47, y: 36, z: 1.1, at: 1 }] } },
    // p87 en sous-titre ordinaire, sous la photo de la terrasse (plus de titre de diapositive pour la marque)
    { a: "prépare maintenant la venue de la famille", cle: "terrasse-groupe", mode: "fenetre", bande: [0, 40, 100, 74], tf: true, fondu: 0.3,
      cam: [{ x: 50, y: 54, z: 1, at: 0 }, { x: 50, y: 60, z: 1, at: 1 }], repli: { mode: "noir" } },
    // la phrase OHT sur la plage de Ouidah (jbdodane, CC BY 2.0) : de la piste vers la mer
    { a: "il accueille au Bénin ceux qui font le chemin inverse", mode: "plein", img: "plage-ouidah", tf: true, fondu: 0.1,
      cam: [{ x: 62, y: 66, z: 1.08, at: 0 }, { x: 22, y: 62, z: 1.15, at: 1 }] },
    { a: "Béhanzin a mis trente-quatre ans", mode: "plein", img: "fauteuil", tf: true, fondu: 0.1,
      cam: [{ x: 65, y: 42, z: 1.25, at: 0 }, { x: 66, y: 42, z: 1.32, at: 1 }] },
    { a: "Le vôtre, vous pouvez le choisir", mode: "plein", img: "plage-ouidah", zone: "fin", tf: true, fondu: 0.3,
      cam: [{ x: 22, y: 62, z: 1.15, at: 0 }, { x: 18, y: 66, z: 1.2, at: 1 }] },
  ];

  // Écran de fin : la boucle repasse les objets du récit, une coupe sur les temps forts, et finit sur la plage de Ouidah.
  // Ordinateur : plein écran, seulement les images qui couvrent l'écran à 1,25 px/px (debout, journal, plaque autochrome,
  // plage, plaque) ; téléphone : toutes, posées en haut.
  // La boucle finit sur la plage : la plaque, chargée de texte, passait sous le titre de fin (planche 3).
  window.FIN_MONTAGE = ["debout", "carte-filles", "journal-1894", "ouanilo", "tombe-plaque", "portrait-terrasse-groupe", "plaque", "plage-ouidah"];
})();
