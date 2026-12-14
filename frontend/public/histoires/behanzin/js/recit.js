/* Moteur du récit. Tout est fonction du temps t :
   - avec le son, t = audio.currentTime (lissé entre deux mises à jour), lu à chaque requestAnimationFrame ;
   - sans le son, t avance au rythme de lecture (performance.now()) et un toucher passe à la phrase suivante ;
   - ?t=123.4 fige l'écran à cet instant (captures), ?mode=lecture, ?mesure=1 (journal de synchro).
   Aucune minuterie : pause, reprise et saut de chapitre restent synchrones par construction.

   Primitive d'image (passe 2) : la fenêtre. Chaque plan montre son image dans une fenêtre fixe : l'écran entier
   (plein), les 66 % du haut (cinéma) ou une zone posée dans le haut de l'écran (fenêtre, objet, portrait).
   La caméra bouge l'image DANS la fenêtre et l'image la couvre toujours : aucun bord vide n'est possible.
   Grossissement plafonné à CAP = 1,25 px écran (CSS) par px source : une source trop petite pour couvrir l'écran
   reste une fenêtre nette au lieu d'être agrandie. Transform et opacity seulement. */
(() => {
  "use strict";
  document.documentElement.classList.add("js");   // les états cachés au repos ne valent que si le script tourne
  const $ = (s, r = document) => r.querySelector(s);
  const TLA = window.TIMELINE;                          // timeline de la bande son
  const IMG = window.IMAGES;                            // id → [largeur, hauteur, luminance]
  const PORTRAITS = window.PORTRAITS || {};
  const Q = new URLSearchParams(location.search);
  const REDUIT = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MESURE = Q.has("mesure");
  const CAP = 1.25;
  const audio = $(".bande");
  const corps = document.body;
  const racine = document.documentElement;
  const sceneEl = $(".scene");
  const sous = $(".soustitre");
  const carton = $(".carton");
  const fin = $(".fin");
  const prog = $(".progression span");
  window.__pret = false;
  window.__journal = [];
  for (const pt of Object.values(PORTRAITS)) if (pt.img) IMG[pt.img] = [pt.l, pt.h, pt.lum];

  /* ---------- outils ---------- */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const doux = (p) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(p, 0, 1));
  const sortie = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  const fmt = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  // mots dits par la voix du roi à l'intérieur d'une phrase de narration (p8) : police de la voix du roi
  for (const p of TLA.phrases) {
    const roi = (p.morceaux || []).filter((m) => m.roi);
    if (roi.length && !p.lettre) p.motsRoi = new Set(p.mots.map((m, k) => (roi.some((r) => m[1] >= r.debut - 0.05 && m[1] <= r.fin) ? k : -1)).filter((k) => k >= 0));
  }

  /* ---------- timeline de lecture (sans le son) : même forme, rythme de lecture ---------- */
  const MONTAGE_PAS = 3.83;   // sans musique : une coupe toutes les 3,83 s (deux temps forts de Pélagie)
  function timelineLecture() {
    const ph = [], ch = [];
    let t = 1.2;
    for (const c of TLA.chapitres) {
      const carton0 = t;
      t += 1.8;
      ch.push({ ...c, carton: [carton0, t], debut: carton0 });
      for (const i of c.phrases) {
        const p = TLA.phrases[i - 1];
        const n = p.mots.length;
        const duree = Math.max(2.6, 0.34 * n + 1.0) * (p.lettre ? 1.35 : 1);
        const mots = p.mots.map((m, k) => [m[0], t + (k / n) * duree * 0.8, t + ((k + 1) / n) * duree * 0.8]);
        ph.push({ ...p, debut: t, fin: t + duree, mots, morceaux: [] });
        t += duree + (p.silence_apres >= 1.4 ? 1.2 : 0.35);
      }
      ch[ch.length - 1].fin = t;
    }
    const fe = t + 0.6;
    return { ...TLA, phrases: ph, chapitres: ch, fin_ecran: fe, duree: fe + MONTAGE_PAS * (window.FIN_MONTAGE || []).length + 2,
             battements: null, temps_forts: null };
  }

  /* ---------- état ---------- */
  let TL = TLA;
  let mode = "son";             // "son" | "lecture" | "fixe"
  let plans = [];
  let W = innerWidth, H = innerHeight, Z = null;
  let tLecture = 0, tRef = 0, enPause = false;
  let derCt = -1, derPerf = 0;
  let phraseActive = -1, motsAllumes = -1, chapActif = -1, secondeAff = -1, finAffichee = false;

  /* ---------- repères : fragment du texte → temps ---------- */
  function phrasePar(fragment) {
    const t = TL.phrases.filter((p) => p.texte.includes(fragment));
    if (t.length !== 1) throw new Error(`repère « ${fragment} » trouvé ${t.length} fois`);
    return t[0];
  }
  function tempsDe(rep) {
    if (rep.carton) return TL.chapitres[rep.carton - 1].carton[0];
    const p = phrasePar(rep.a);
    let t = p.debut;
    if (rep.mot) {
      const m = p.mots.find((m) => m[0].replace(/[«»,.;:!?]/g, "").trim() === rep.mot);
      if (!m) throw new Error(`mot « ${rep.mot} » absent de « ${rep.a} »`);
      t = m[1];
    }
    return t + (rep.dt || 0);
  }
  // ch. 11 : la coupe tombe sur le temps fort de Pélagie le plus proche (±1 s), ou sur le battement le plus proche
  function surTemps(t, quoi) {
    const forts = TL.temps_forts, bat = TL.battements;
    if (!forts || !bat) return t;
    // seulement en avance (≤ 0,1 s après le repère) : la coupe tombe avant la phrase, jamais au milieu de ses premiers mots ;
    // et jamais avant la fin de la phrase précédente : l'image suivante n'entre pas sous une phrase encore à l'écran
    let plancher = 0;
    for (const ph of TL.phrases) if (ph.fin <= t && ph.fin > plancher) plancher = ph.fin;
    const proche = (l, d) => { let r = null; for (const x of l) if (x - t <= 0.1 && t - x <= d && x >= plancher + 0.05 && (r === null || Math.abs(x - t) < Math.abs(r - t))) r = x; return r; };
    const f = quoi === "temps" ? null : proche(forts, 1.0);
    return f ?? proche(bat, 0.3) ?? t;
  }

  /* ---------- géométrie : zones de l'écran ---------- */
  function zones() {
    const paysage = H < 520 && W > H;   // téléphone couché : objets à gauche, phrase à droite
    let objet, fin, cinema, bandeY = null;
    if (paysage) {
      objet = { x: 16, y: 16, w: Math.round(W * 0.56) - 16, h: H - 16 - 100 };   // 12 px au-dessus du lecteur
      fin = objet;
      cinema = { x: 0, y: 0, w: Math.round(W * 0.58), h: H - 100 };   // au-dessus du lecteur
    } else {
      const m = W < 600 ? 16 : Math.round(W * 0.06);
      // téléphone : sous l'image, la place de 6 lignes de phrase et du lecteur (barre d'accueil iPhone comprise)
      const haut = Math.round(H * 0.06), bas = Math.round(W < 600 ? Math.min(H * 0.66, H - 300) : H * 0.66);
      objet = { x: m, y: haut, w: W - 2 * m, h: bas - haut };
      const mf = W < 600 ? 24 : m;   // même marge que le titre de fin : l objet et le titre partagent leur bord gauche
      fin = { x: mf, y: haut, w: W - 2 * mf, h: Math.round(H * 0.5) - haut, gauche: true };
      cinema = { x: 0, y: 0, w: W, h: bas };
      bandeY = bas + (W < 600 ? 16 : 24);
    }
    // écran large : les archives en hauteur se posent à gauche, sur toute la hauteur libre (le lecteur est en bas) ;
    // la dernière phrase et la boucle de fin prennent l'écran entier (passe 4 : plus de vignette et de moitié droite vide)
    const large = !paysage && W >= 900 && W > H * 1.2;
    if (large) fin = { x: 0, y: 0, w: W, h: H, plein: true };
    const cote = large ? { x: Math.round(W * 0.06), y: Math.round(H * 0.06), w: Math.round(W * 0.48), h: H - Math.round(H * 0.06) - 112 } : null;
    // portraits : un seul carré pour tous, borné par la plus petite source (jamais plus de 1,25 px/px)
    const cotes = Object.values(PORTRAITS).filter((p) => p.img && p.portrait).map((p) => Math.min(p.l, p.h));
    const portrait = Math.floor(Math.min(objet.w, objet.h, CAP * Math.min(...cotes, 1e9)));
    return { paysage, objet, fin, cinema, bandeY, portrait, cote };
  }
  function appliquerZones() {
    Z = zones();
    racine.style.setProperty("--bande-y", Z.bandeY === null ? "auto" : Z.bandeY + "px");
    racine.style.setProperty("--fin-y", Math.round(Z.fin.y + Z.fin.h + (W < 600 ? 20 : 32)) + "px");
    corps.dataset.paysage = Z.paysage ? "1" : "0";
  }

  /* ---------- plans ---------- */
  function construirePlans() {
    sceneEl.textContent = "";
    file.length = 0;   // les plans sont refaits (redimensionnement) : l'ancienne file ne vaut plus
    appliquerZones();
    const defs = window.SCENES.map((s) => {
      let t0 = tempsDe(typeof s.a === "string" ? { a: s.a, mot: s.mot, dt: s.dt } : { ...s.a, dt: s.dt });
      if (s.tf) t0 = surTemps(t0, s.tf);
      return { ...s, t0 };
    });
    // écran de fin : la boucle des objets, une coupe tous les deux temps forts
    const forts = (TL.temps_forts || []).filter((x) => x >= TL.fin_ecran + 0.5 && x <= TL.duree - 1);
    const couvre = (img) => !Z.fin.plein || Math.max(W / IMG[img][0], H / IMG[img][1]) <= CAP + 1e-6;
    const MONT = (window.FIN_MONTAGE || []).filter(couvre);
    MONT.forEach((img, k) => {   // coupes réparties sur les temps forts (jamais deux images au même instant)
      const t0 = forts.length >= MONT.length ? forts[Math.floor(k * forts.length / MONT.length)] : TL.fin_ecran + MONTAGE_PAS * k;
      defs.push({ a: "fin", img, mode: "objet", zone: "fin", t0, fondu: 0.06, cam: [{ z: 1, at: 0 }], montage: true });
    });
    defs.sort((a, b) => a.t0 - b.t0);
    defs.forEach((d, k) => {
      const suiv = defs[k + 1];
      d.tFin = suiv ? suiv.t0 : TL.duree;                       // fin du plan proprement dit
      d.t1 = suiv ? suiv.t0 + Math.max(suiv.fondu || 0.8, REDUIT ? 0.6 : 0) : TL.duree + 30; // visible sous le fondu du suivant
    });
    let liste = defs;
    if (REDUIT) liste = defs.flatMap(decouperReduit);
    plans = liste.map(resoudre).map(creerPlan);
  }
  // mouvement réduit : chaque image-clé devient un plan fixe, enchaîné en fondu
  function decouperReduit(d) {
    d = { ...d, fondu: Math.max(d.fondu || 0.8, 0.6), arrivee: false };
    if (!d.cam || d.cam.length < 2) return [d];
    const cles = resoudreCles(d);
    const out = [];
    cles.forEach((c, k) => {
      if (k && Math.abs(c.t - cles[k - 1].t) < 0.05) return;
      out.push({ ...d, t0: k ? c.t : d.t0, fondu: k ? 0.7 : d.fondu, cam: [{ ...c, at: 0 }] });
    });
    out.forEach((p, k) => { p.tFin = k + 1 < out.length ? out[k + 1].t0 : d.tFin; p.t1 = k + 1 < out.length ? out[k + 1].t0 + 0.7 : d.t1; });
    return out;
  }
  function resoudreCles(d) {
    const duree = d.tFin - d.t0;
    return (d.cam || [{ at: 0 }]).map((c) => {
      let t;
      if (typeof c.at === "number") t = d.t0 + c.at * duree;
      else if (c.at) t = tempsDe(c.at);
      else t = d.t0;
      return { ...c, t };
    });
  }
  // un plan décrit → un plan posé à la taille de l'écran : fenêtre, échelle de base, zoom maximal
  function resoudre(d) {
    let p = { ...d };
    if (p.cle) { const pt = PORTRAITS[p.cle]; p = pt && pt.img ? { ...p, img: pt.img, mode: p.mode || "plein" } : { ...p, ...p.repli }; }
    if (p.vertical && W < H) p = { ...p, ...p.vertical };
    if (p.portrait) {
      const pt = PORTRAITS[p.portrait];
      if (pt && pt.img) { p.img = pt.img; p.mode = "portrait"; } else p.mode = "typo";   // jamais d'image inventée
    }
    p.mode = p.mode || "plein";
    if (p.zone === "fin" && p.mode !== "noir" && p.mode !== "typo") p.mode = Z.fin.plein ? "plein" : "objet";
    if (p.large && W < H) p.mode = "objet";   // écran en hauteur : l archive entière plutôt qu un gros plan
    if (p.mode === "noir" || p.mode === "typo") { p.noir = true; return p; }
    const [iw, ih] = IMG[p.img];
    p.iw = iw; p.ih = ih;
    const [l, t, r, b] = (W > H && p.bande) || p.region || [0, 0, 100, 100];   // bande : écran large seulement
    const reg = { x: iw * l / 100, y: ih * t / 100, w: iw * (r - l) / 100, h: ih * (b - t) / 100 };
    p.reg = reg;
    p.voulu = p.mode;
    if (p.mode === "plein" || p.mode === "cinema") {
      const win = p.mode === "plein" ? { x: 0, y: 0, w: W, h: H } : Z.cinema;   // (zone de fin sur ordinateur = écran entier)
      const S0 = Math.max(win.w / reg.w, win.h / reg.h);
      if (S0 <= CAP + 1e-6) { p.win = win; p.S0 = S0; }
      else p.mode = "fenetre";   // la source ne couvre pas cet écran à 1,25 px/px : fenêtre nette plutôt que flou
    }
    if (!p.win) {
      let zone = p.zone === "fin" ? Z.fin : Z.objet;
      if (Z.cote && p.cote !== false && p.mode !== "portrait" && p.zone !== "fin" && (p.cote === true || reg.w / reg.h < 0.85)) { zone = Z.cote; p.cote = true; }
      else p.cote = false;
      const S0 = p.mode === "portrait" ? Z.portrait / reg.w : Math.min(zone.w / reg.w, zone.h / reg.h, CAP);
      const w = Math.round(reg.w * S0), h = Math.round(reg.h * S0);
      p.win = { x: Math.round(zone.gauche ? zone.x : zone.x + (zone.w - w) / 2), y: Math.round(zone.y + (zone.h - h) / 2), w, h };
      p.S0 = Math.max(w / reg.w, h / reg.h);   // arrondi au pixel : l'image couvre toujours la fenêtre
    }
    p.zmax = CAP / p.S0;
    return p;
  }
  function creerPlan(d) {
    const el = document.createElement("div");
    el.className = `plan ${d.mode}${d.zone === "fin" ? " zfin" : ""}`;   // zfin : voile plus haut sous le titre de fin
    el.hidden = true;
    const p = { ...d, el, cles: d.noir ? [] : resoudreCles(d), charge: false, calques: [] };
    if (!d.noir) {
      const fen = document.createElement("div");
      fen.className = "fen";
      Object.assign(fen.style, { width: d.win.w + "px", height: d.win.h + "px" });
      const cadre = document.createElement("div");
      cadre.className = "cadre";
      Object.assign(cadre.style, { width: d.iw + "px", height: d.ih + "px" });
      const ajoute = (id) => { const i = new Image(); i.alt = ""; i.decoding = "async"; i.dataset.src = `assets/img/${id}.webp`; cadre.appendChild(i); p.calques.push(i); return i; };
      if (d.couleur) { ajoute(d.couleur.gris); p.coul = ajoute(d.img); p.coul.style.opacity = 0; p.tCouleur = tempsDe({ a: d.couleur.a, mot: d.couleur.mot }); }
      else ajoute(d.img);
      fen.appendChild(cadre);
      el.appendChild(fen);
      if (d.mode === "plein") { const v = document.createElement("div"); v.className = "voile"; el.appendChild(v); }
      p.fen = fen; p.cadre = cadre;
    }
    sceneEl.appendChild(el);
    return p;
  }
  // Mémoire et décodage (passe 3) : une fenêtre glissante dans le temps au lieu de chapitres entiers.
  // Mesure du 11/12 (synchro complète) : charger tout le chapitre suivant d'un coup (5-6 grandes images décodées en
  // même temps, au milieu d'une phrase) laissait la page 0,4 à 1 s sans image à l'entrée du plan suivant (mots
  // allumés jusqu'à 557 ms en retard, sans tâche longue : le fil principal attendait le décodage et la peinture).
  // Désormais une image se charge et se décode AVANCE s avant l'entrée de son plan, UNE à la fois (file d'attente),
  // et se libère GARDE s après la sortie du plan. Un plan visible sans image (après un saut) se charge tout de suite.
  // 3 s : sur une machine à court de mémoire (11/12 : 200-900 Mo libres, compression mémoire active), une image décodée
  // 8 s avant était compressée ou mise sur disque par Windows avant d être affichée : à son entrée, la page attendait
  // (0,1 à 0,9 s sans image, Chrome inactif). Décodée 3 s avant, elle reste fraîche et moins d images restent en mémoire.
  const AVANCE = 3, GARDE = 1;
  const file = [];
  let decodeEnCours = false;
  function gererMemoire(t) {
    for (const p of plans) {
      if (p.noir) continue;
      const utile = t >= p.t0 - AVANCE && t < p.t1 + GARDE;
      if (utile && !p.charge && !p.enFile) { p.enFile = true; file.push(p); }
      else if (!utile && (p.charge || p.enFile)) liberer(p);
    }
    suivreFile();
  }
  function suivreFile() {
    if (decodeEnCours || !file.length) return;
    file.sort((a, b) => a.t0 - b.t0);
    const p = file.shift();
    p.enFile = false;
    decodeEnCours = true;
    charger(p).then(() => { decodeEnCours = false; });
  }
  function liberer(p) {
    if (p.enFile) { file.splice(file.indexOf(p), 1); p.enFile = false; }
    if (p.charge) { p.calques.forEach((i) => i.removeAttribute("src")); p.charge = false; p.chaud = false; }
  }
  function charger(p) {
    if (p.noir) return Promise.resolve();
    if (p.charge) return p.promesse;
    if (p.enFile) { file.splice(file.indexOf(p), 1); p.enFile = false; }
    p.charge = true;
    p.promesse = Promise.all(p.calques.map((i) => { i.src = i.dataset.src; return i.decode().catch(() => {}); }));
    return p.promesse;
  }

  /* ---------- caméra ---------- */
  function cle(p, t) {
    const k = p.cles;
    const lire = (c) => ({ x: c.x, y: c.y, z: c.z ?? 1 });
    if (k.length === 1 || t <= k[0].t) return lire(k[0]);
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = lire(k[i - 1]), b = lire(k[i]);
        const e = doux((t - k[i - 1].t) / Math.max(0.001, k[i].t - k[i - 1].t));
        const m = (u, v) => (u === undefined || v === undefined ? u ?? v : u + (v - u) * e);
        return { x: m(a.x, b.x), y: m(a.y, b.y), z: Math.exp(Math.log(a.z) + (Math.log(b.z) - Math.log(a.z)) * e) };
      }
    }
    return lire(k[k.length - 1]);
  }
  // géométrie d'un plan à l'instant t (sert au dessin et au test des bords)
  function geometriePlan(p, t) {
    const c = cle(p, t);
    const w = p.win;
    let S, tx, ty, f = 1;
    if (p.mode === "objet") {                           // l'objet entier, posé ; z le fait à peine grandir
      f = clamp(c.z, 0.85, Math.min(1.06, p.zmax));
      S = p.S0;
      tx = -p.reg.x * S; ty = -p.reg.y * S;
    } else {                                            // la caméra bouge l'image dans la fenêtre, toujours couverte
      S = p.S0 * clamp(c.z, 1, p.zmax);
      const fx = (c.x ?? (100 * (p.reg.x + p.reg.w / 2) / p.iw)) / 100 * p.iw;
      const fy = (c.y ?? (100 * (p.reg.y + p.reg.h / 2) / p.ih)) / 100 * p.ih;
      tx = clamp(w.w / 2 - fx * S, w.w - p.iw * S, 0);
      ty = clamp(w.h / 2 - fy * S, w.h - p.ih * S, 0);
    }
    let dy = 0;
    if (p.arrivee) dy = (1 - sortie((t - p.t0) / 0.9)) * Math.round(H * 0.06);
    return { S, tx, ty, f, dy, rot: p.rot || 0 };
  }
  function dessinerPlan(p, t) {
    if (p.noir) return;
    const g = geometriePlan(p, t), w = p.win;
    const cx = w.x + w.w / 2, cy = w.y + w.h / 2 + g.dy;
    p.fen.style.transform = g.f === 1 && !g.rot
      ? `translate3d(${w.x}px,${w.y + g.dy}px,0)`
      : `translate3d(${cx}px,${cy}px,0) rotate(${g.rot}deg) scale(${g.f}) translate3d(${-w.w / 2}px,${-w.h / 2}px,0)`;
    p.cadre.style.transform = `translate3d(${g.tx}px,${g.ty}px,0) scale(${g.S})`;
    if (p.coul) p.coul.style.opacity = clamp((t - p.tCouleur) / p.couleur.duree, 0, 1);   // un fondu : gardé en mouvement réduit
  }

  /* ---------- texte ---------- */
  function classePhrase(p) {
    if (p.lettre) return "lettre";
    const pl = planA(p.debut + 0.2);
    if (!pl || pl.mode === "noir") return "centre";
    if (pl.mode === "typo") return "typo";
    if (pl.zone === "fin" && !Z.paysage) return "finale";   // dernière phrase : à la place exacte du titre de fin, même corps
    if (pl.mode === "plein") return "";
    if (pl.cote) return "cote";
    return "dessous";                                    // sous l'objet, la fenêtre ou le cadre cinéma, sur le noir
  }
  const INSECABLES = ["Retour Gagnant Bénin", "Ouidah Heritage Tour"].map((n) => n.split(" "));
  function construirePhrase(i) {
    const p = TL.phrases[i];
    const nu = (w) => w.replace(/[«»,.;:!?]/g, "");
    const lies = new Set();   // indices des mots suivis d'une espace insécable
    for (const n of INSECABLES) for (let k = 0; k + n.length <= p.mots.length; k++)
      if (n.every((w, j) => nu(p.mots[k + j][0]) === w)) for (let j = 0; j < n.length - 1; j++) lies.add(k + j);
    sous.textContent = "";
    sous.className = `soustitre ${classePhrase(p)}`.trim();
    p.mots.forEach((m, k) => {
      const s = document.createElement("span");
      s.className = "m";
      if (p.motsRoi && p.motsRoi.has(k)) s.classList.add("roi");
      s.textContent = m[0];
      sous.appendChild(s);
      // typographie française : espace fine insécable avant : ; ? ! » et après «
      const suiv = p.mots[k + 1];
      if (suiv) sous.appendChild(document.createTextNode(/^[:;?!»]/.test(suiv[0]) || /«$/.test(m[0]) ? " " : lies.has(k) ? "\u00A0" : " "));
    });
    if (mode === "lecture" && !p.lettre) sous.querySelectorAll(".m").forEach((s) => s.classList.add("dit"));
    motsAllumes = -1;
  }
  function planA(t) { let r = null; for (const p of plans) if (p.t0 <= t && !p.montage) r = p; return r; }
  function indexPhrase(t) {
    const ph = TL.phrases;
    let lo = 0, hi = ph.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (ph[m].debut - 0.03 <= t) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }

  /* ---------- chapitres : rail (ordinateur) et menu du lecteur (téléphone, paysage) ---------- */
  const rail = $(".rail ol"), menu = $(".menu-chap"), menuOl = $(".menu-chap ol"), boutonMenu = $(".l-chapitres");
  function construireChapitres() {
    rail.textContent = ""; menuOl.textContent = "";
    TL.chapitres.forEach((c, k) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.chap = k;
      // nom accessible = texte du bouton (« Chapitre 7 : L'exil ») ; seuls le numéro et, au survol, le titre se voient
      b.innerHTML = `<span class="vh">Chapitre </span><span class="num">${c.n}</span><span class="vh"> : </span><span class="titre"></span>`;
      b.querySelector(".titre").textContent = c.titre;
      li.appendChild(b);
      rail.appendChild(li);
      const li2 = document.createElement("li");
      const b2 = document.createElement("button");
      b2.type = "button";
      b2.dataset.chap = k;
      b2.innerHTML = `<span class="num">${c.n}</span><span class="titre"></span>`;
      b2.querySelector(".titre").textContent = c.titre;
      li2.appendChild(b2);
      menuOl.appendChild(li2);
    });
  }
  function ouvrirMenu(ouvert) {
    menu.hidden = !ouvert;
    boutonMenu.setAttribute("aria-expanded", ouvert);
    if (ouvert) (menu.querySelector('[aria-current="step"]') || menu.querySelector("button")).focus({ preventScroll: true });
  }
  function allerChapitre(k) {
    k = clamp(k, 0, TL.chapitres.length - 1);
    seek(TL.chapitres[k].carton[0] + 0.01);
  }
  function chapitreA(t) { let r = 0; TL.chapitres.forEach((c, k) => { if (c.carton[0] <= t) r = k; }); return r; }

  /* ---------- horloge ---------- */
  function temps() {
    if (mode === "fixe") return tLecture;
    if (mode === "lecture") return enPause ? tLecture : tLecture + (performance.now() - tRef) / 1000;
    const ct = audio.currentTime, now = performance.now();
    if (ct !== derCt) { derCt = ct; derPerf = now; }
    return audio.paused ? ct : ct + Math.min(0.08, (now - derPerf) / 1000);
  }
  function seek(t) {
    t = clamp(t, 0, TL.duree - 0.05);
    if (mode === "son") { audio.currentTime = t; derCt = -1; tSaut = performance.now(); }
    else { tLecture = t; tRef = performance.now(); }
    phraseActive = -2;
    reveiller();
  }
  function jouerPause() {
    reveiller();
    if (mode === "son") { if (audio.paused) audio.play(); else audio.pause(); }
    else if (mode === "lecture") { if (enPause) { enPause = false; tRef = performance.now(); } else { tLecture = temps(); enPause = true; } majBoutonJouer(); }
  }
  function majBoutonJouer() {
    const pause = mode === "son" ? audio.paused : enPause;
    const b = $(".l-jouer");
    b.dataset.pause = pause ? "1" : "0";
    b.setAttribute("aria-label", pause ? "Lecture" : "Pause");
  }
  function phraseSuivante(sens = 1) {
    const t = temps();
    const i = clamp(indexPhrase(t) + sens, 0, TL.phrases.length - 1);
    seek(TL.phrases[i].debut - 0.02);
    if (mode === "lecture" && enPause) { enPause = false; tRef = performance.now(); majBoutonJouer(); }
    reveiller();
  }

  /* ---------- image par image ---------- */
  function rendu() {
    const t = temps();
    // plans visibles : celui en cours et ceux qui entrent en fondu
    let actifs = 0;
    for (const p of plans) {
      const vis = t >= p.t0 - 0.05 && t < p.t1;
      if (vis !== !p.el.hidden) p.el.hidden = !vis;
      // 1,5 s avant son entrée, l'image est redécodée hors du fil principal : sous pression mémoire, le navigateur
      // jette les images décodées tôt, et le décodage retombait au moment de l'affichage (gel mesuré : 2,7 s)
      if (!p.noir && p.charge && !p.chaud && !vis && t >= p.t0 - 1.5 && t < p.t0) { p.chaud = true; p.calques.forEach((i) => i.decode().catch(() => {})); }
      if (!vis) { if (t < p.t0 - 1.5 || t >= p.t1) p.chaud = false; continue; }
      if (!p.charge) charger(p);
      actifs++;
      p.el.style.opacity = clamp((t - p.t0) / (p.fondu || 0.8), 0, 1);
      dessinerPlan(p, t);
    }
    gererMemoire(t);
    // carton
    const ci = chapitreA(t), c = TL.chapitres[ci];
    const ca = c.carton[0], cb = c.carton[1];
    const oc = t >= ca && t < cb + 0.35 ? Math.min(clamp((t - ca) / 0.3, 0, 1), clamp((cb + 0.35 - t) / 0.35, 0, 1)) : 0;
    carton.style.opacity = oc;
    if (ci !== chapActif) {
      chapActif = ci;
      $(".carton-n").textContent = c.n;
      $(".carton-titre").textContent = c.titre;
      $(".l-chap").textContent = c.titre;
      document.querySelectorAll("[data-chap]").forEach((b) => { if (+b.dataset.chap === ci) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
    }
    // phrase
    const i = indexPhrase(t);
    if (i !== phraseActive) {
      phraseActive = i;
      if (i >= 0) construirePhrase(i);
      else sous.textContent = "";
      if (MESURE && i >= 0) window.__journal.push({ type: "phrase", i: i + 1, t: audio.currentTime, tl: TL.phrases[i].debut, perf: performance.now() });
    }
    if (i >= 0) {
      const p = TL.phrases[i];
      const suiv = TL.phrases[i + 1];
      const longSilence = p.silence_apres + (p.carton_apres || 0) >= 1.4 || !suiv;
      const finAff = !suiv ? TL.fin_ecran : longSilence ? p.fin + (p.lettre ? 1.0 : 0.7) : suiv.debut;
      const op = Math.min(clamp((t - (p.debut - 0.03)) / 0.18, 0, 1), clamp((finAff + 0.5 - t) / 0.5, 0, 1));
      sous.style.opacity = oc > 0.6 || t >= TL.fin_ecran ? 0 : op;   // le titre de fin la remplace, même place, même image
      if (mode !== "lecture" || p.lettre) {
        let n = -1;
        for (let k = 0; k < p.mots.length; k++) if (p.mots[k][1] - 0.04 <= t) n = k;
        if (n !== motsAllumes) {
          const spans = sous.querySelectorAll(".m");
          for (let k = 0; k < spans.length; k++) spans[k].classList.toggle("dit", k <= n);
          if (MESURE && n > motsAllumes) for (let k = Math.max(0, motsAllumes + 1); k <= n; k++) window.__journal.push({ type: "mot", i: i + 1, k, t: audio.currentTime, tl: p.mots[k][1], perf: performance.now() });
          motsAllumes = n;
        }
      }
    } else sous.style.opacity = 0;
    // temps affiché (figé à la durée du récit) et ligne de progression
    const tr = Math.min(t, TL.fin_ecran);
    const s = Math.floor(tr);
    if (s !== secondeAff) { secondeAff = s; $(".l-t").textContent = fmt(tr); }
    prog.style.transform = `scaleX(${(tr / TL.fin_ecran).toFixed(4)})`;
    // fin
    const estFin = t >= TL.fin_ecran;
    if (estFin !== finAffichee) {
      finAffichee = estFin;
      fin.hidden = !estFin;
      if (estFin && !logosPoses) { logosPoses = true; poserLogos($(".fin-logos"), MARQUE.fin && MARQUE.fin.logos); }
      corps.dataset.etat = estFin ? "fin" : "recit";
      if (estFin) ouvrirMenu(false);
      if (estFin && mode !== "fixe") requestAnimationFrame(() => $("#fin-titre").focus({ preventScroll: true }));
    }
    if (mode === "lecture" && !enPause && t >= TL.duree) { tLecture = TL.duree; enPause = true; majBoutonJouer(); }
    return actifs;
  }
  let tSaut = 0, secoursFait = false;
  function surveillerSon() {
    if (mode !== "son" || audio.paused || secoursFait || audio.readyState >= 2 || !tSaut) return;
    if (performance.now() - tSaut < 2500) return;
    // la lecture n'a pas repris 2,5 s après un saut : bascule sur l'autre fichier, au même instant du récit
    secoursFait = true;
    const t = audio.currentTime, actuel = audio.currentSrc;
    const autre = [...audio.querySelectorAll("source")].map((x) => x.src).find((u) => u !== actuel);
    if (!autre) return;
    audio.querySelectorAll("source").forEach((x) => x.remove());
    audio.src = autre;
    audio.load();
    audio.currentTime = t;
    audio.play().catch(() => majBoutonJouer());
    if (MESURE) window.__journal.push({ type: "secours", t, de: actuel, vers: autre });
  }
  // La boucle d'images tourne tant que le temps avance (lecture, fondu en cours) et s'arrête sinon :
  // pause, fin de la bande, écran figé. Toute action (lecture, saut, redimensionnement, retour d'onglet) la relance.
  let enBoucle = false, reveilA = 0;
  function bouge() {
    if (performance.now() - reveilA < 1600) return true;        // laisser finir fondus et cartons après une action
    if (mode === "son") return !audio.paused;
    if (mode === "lecture") return !enPause;
    return false;
  }
  function boucle() {
    rendu(); surveillerSon();
    if (bouge()) requestAnimationFrame(boucle); else enBoucle = false;
  }
  function reveiller() {
    reveilA = performance.now();
    if (!enBoucle && plans.length) { enBoucle = true; requestAnimationFrame(boucle); }
  }

  /* ---------- démarrage ---------- */
  function demarrer(m, t0 = 0) {
    mode = m;
    corps.dataset.mode = m;
    if (m === "lecture") TL = timelineLecture();
    corps.dataset.etat = "recit";
    construireChapitres();
    construirePlans();
    $(".l-d").textContent = fmt(TL.fin_ecran);
    phraseActive = -2; chapActif = -1;
    if (m === "son") {
      recitParti = true;
      poserSources();
      audio.currentTime = t0;
      const pr = audio.play();
      if (pr && pr.catch) pr.catch(() => { majBoutonJouer(); });
    } else { tLecture = t0; tRef = performance.now(); enPause = m === "fixe"; }
    majBoutonJouer();
    reveiller();
    // le bouton cliqué disparaît avec l'écran d'ouverture : le focus passe au lecteur
    requestAnimationFrame(() => $(".l-jouer").focus({ preventScroll: true }));
  }
  let recitParti = false;
  function poserSources() {
    if (!audio.querySelector("source")) {
        // WebM/Opus en premier (Avast vide les réponses audio/* sauf le WebM) ; Safari (WebKit) prend d'abord le m4a,
        // qu'il lit et parcourt nativement ; l'autre fichier reste en secours
        const webm = [TLA.audio.webm, "audio/webm; codecs=opus"], m4a = [TLA.audio.m4a, "audio/mp4"];
        const ordre = /Apple/.test(navigator.vendor) ? [m4a, webm] : [webm, m4a];
        for (const [src, type] of ordre) {
          const s = document.createElement("source");
          s.src = src; s.type = type;
          audio.appendChild(s);
        }
        audio.preload = "auto";
        audio.load();
      }
  }
  // « Écouter » : l'ouverture (19 s sur Pélagie, une fois par visite) puis le récit, sans autre geste.
  // Dans le geste : la bande est amorcée en muet (play puis pause : iOS ne laisse jouer plus tard qu'un son déjà lancé
  // par un toucher) et se charge pendant l'ouverture.
  function ecouter() {
    const O = window.OUVERTURE;
    if (!O || !O.aJouer()) { demarrer("son"); return; }
    poserSources();
    const muet = audio.muted;
    audio.muted = true;
    const pr = audio.play();
    const fin = () => { if (!recitParti) { audio.pause(); audio.currentTime = 0; } audio.muted = muet; };
    if (pr && pr.then) pr.then(fin, () => { audio.muted = muet; }); else fin();
    O.jouer().then(() => demarrer("son"));
  }

  /* ---------- événements ---------- */
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-action],[data-chap]");
    if (b && b.dataset.chap !== undefined) { const dansMenu = !!b.closest(".menu-chap"); allerChapitre(+b.dataset.chap); if (dansMenu) { ouvrirMenu(false); boutonMenu.focus({ preventScroll: true }); } return; }
    const a = b && b.dataset.action;
    if (a !== "chapitres" && !e.target.closest(".menu-chap") && !menu.hidden) ouvrirMenu(false);
    if (a === "passer") { if (window.OUVERTURE) window.OUVERTURE.passer(); }
    else if (a === "ecouter") ecouter();
    else if (a === "lire") demarrer("lecture");
    else if (a === "jouer") jouerPause();
    else if (a === "son") { audio.muted = !audio.muted; b.setAttribute("aria-pressed", audio.muted); b.setAttribute("aria-label", audio.muted ? "Remettre le son" : "Couper le son"); }
    else if (a === "suite") phraseSuivante(1);
    else if (a === "chapitres") ouvrirMenu(menu.hidden);
    else if (!b && mode === "lecture" && corps.dataset.etat === "recit" && e.target.closest(".recit")) phraseSuivante(1);
  });
  let espaceTraite = false;
  document.addEventListener("keydown", (e) => {
    if (corps.dataset.etat === "ouverture") { if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); window.OUVERTURE.passer(); } return; }
    if (corps.dataset.etat === "accueil" || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && !menu.hidden) { e.preventDefault(); ouvrirMenu(false); boutonMenu.focus({ preventScroll: true }); return; }
    if (e.key === " " && !e.target.closest("a")) { e.preventDefault(); if (!e.repeat) { espaceTraite = true; jouerPause(); } }
    else if (e.key === "ArrowRight") { e.preventDefault(); allerChapitre(chapitreA(temps()) + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); const k = chapitreA(temps()); allerChapitre(temps() - TL.chapitres[k].carton[0] > 3 ? k : k - 1); }
    else if (mode === "lecture" && (e.key === "ArrowDown" || e.key === "PageDown")) { e.preventDefault(); phraseSuivante(1); }
    else if (mode === "lecture" && (e.key === "ArrowUp" || e.key === "PageUp")) { e.preventDefault(); phraseSuivante(-1); }
  });
  document.addEventListener("keyup", (e) => { if (e.key === " " && espaceTraite) { e.preventDefault(); espaceTraite = false; } });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && mode === "lecture" && !enPause) { tLecture = temps(); enPause = true; majBoutonJouer(); }
    if (!document.hidden) { phraseActive = -2; derCt = -1; reveiller(); }
  });
  audio.addEventListener("play", () => { majBoutonJouer(); reveiller(); });
  audio.addEventListener("pause", () => { majBoutonJouer(); reveiller(); });
  audio.addEventListener("seeked", reveiller);
  addEventListener("resize", () => {   // changement d'orientation ou de taille : les fenêtres sont recalculées
    if (W === innerWidth && H === innerHeight) return;
    W = innerWidth; H = innerHeight;
    if (plans.length) { construirePlans(); phraseActive = -2; reveiller(); } else appliquerZones();
  });
  appliquerZones();

  /* ---------- logos (contenu/marque.js) : fichiers officiels seulement, sinon un emplacement vide ---------- */
  const MARQUE = window.MARQUE || {};
  function poserLogos(el, logos) {
    el.textContent = "";
    for (const l of logos || []) {
      if (l.fichier) { const i = new Image(); if (l.l) { i.width = l.l; i.height = l.h; } i.src = l.fichier; i.alt = l.nom; i.className = "logo"; el.appendChild(i); }   // taille déclarée : pas de décalage à l affichage
      else { const s = document.createElement("span"); s.className = "logo logo-vide"; s.textContent = `Logo ${l.nom} à venir`; el.appendChild(s); }
    }
  }
  let logosPoses = false;   // posés à la première apparition de l'écran de fin : rien dans le premier écran de l'accueil
  $(".fin-credit").textContent = (MARQUE.fin && MARQUE.fin.texte) || "";

  /* ---------- ouverture : fil de chargement d'1 px, durée ---------- */
  // durée réelle du récit (de la première image à la dernière phrase), en minutes et secondes, arrondie comme le lecteur
  $(".duree-min").textContent = `${Math.floor(TLA.fin_ecran / 60)} min ${String(Math.floor(TLA.fin_ecran % 60)).padStart(2, "0")}`;
  const fil = $(".fil span");
  // l'image de l'accueil (le fauteuil, aussi 1er plan de l'ouverture et 3e plan du récit), décodée avant « prêt »
  const aCharger = ["fauteuil"].map((id) => `assets/img/${id}.webp`);
  let faits = 0;
  const pas = () => { faits++; fil.style.transform = `scaleX(${faits / (aCharger.length + 1)})`; };
  const prets = [document.fonts.ready.then(pas), ...aCharger.map((src) => { const i = new Image(); i.src = src; return i.decode().catch(() => {}).then(pas); })];

  const tFixe = Q.get("t");
  Promise.all(prets).then(async () => {
    if (Q.has("rendu")) { demarrer("fixe", 0); enBoucle = true; }   // film : aucune boucle d'images, chaque image est posée par __rendre
    else if (tFixe !== null) {
      if (Q.get("mode") === "lecture") { demarrer("lecture", 0); enPause = true; tLecture = +tFixe; }
      else demarrer("fixe", +tFixe);
      await Promise.all(plans.filter((p) => +tFixe >= p.t0 - 0.05 && +tFixe < p.t1).map(charger));
      rendu();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    else {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));   // l'écran d'ouverture est affiché
      await Promise.all(document.getAnimations().filter((a) => a.animationName === "entre").map((a) => a.finished.catch(() => {})));
    }
    window.__pret = true;
  });

  /* ---------- test des bords : chaque plan visible à l'instant t, en px écran ---------- */
  function geometrie(t) {
    return plans.filter((p) => !p.noir && t >= p.t0 - 0.05 && t < p.t1).map((p) => {
      const g = geometriePlan(p, t), w = p.win;
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2 + g.dy;
      const fen = { x: cx - (w.w / 2) * g.f, y: cy - (w.h / 2) * g.f, w: w.w * g.f, h: w.h * g.f };
      const img = { x: fen.x + g.tx * g.f, y: fen.y + g.ty * g.f, w: p.iw * g.S * g.f, h: p.ih * g.S * g.f };
      return { img: p.img, mode: p.mode, voulu: p.voulu, t0: p.t0, t1: p.t1, fondu: p.fondu || 0.8, rot: g.rot,
               opacite: clamp((t - p.t0) / (p.fondu || 0.8), 0, 1), S: g.S * g.f, fen, image: img };
    });
  }
  async function poser(t) {   // mode figé : aller à t, charger les images visibles, dessiner
    tLecture = t; phraseActive = -2;
    await Promise.all(plans.filter((p) => t >= p.t0 - 0.05 && t < p.t1).map(charger));
    rendu();
  }
  /* ---------- film (?rendu=1) : window.__rendre(T), T en secondes du film (ouverture 0-19 s, puis le récit à T − 19) ---------- */
  if (Q.has("rendu")) {
    corps.dataset.rendu = "1";   // css : ni lecteur, ni rail, ni progression, ni « Passer » ; aucune transition CSS
    const courbe = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 4);   // ≈ cubic-bezier(0.16, 1, 0.3, 1) des mots (0,22 s ; lettre 0,45 s)
    window.__rendre = async (T) => {
      const O = window.OUVERTURE, D = O.duree, sec = $(".ouverture");
      if (T < D + 0.6) {   // l'ouverture, puis son fondu de sortie de 0,6 s au-dessus du récit qui démarre
        await O.rendreA(T);
        sec.style.opacity = T < D ? 1 : (1 - (T - D) / 0.6).toFixed(3);
      } else if (!sec.hidden) { sec.hidden = true; sec.style.opacity = ""; }
      if (T < D) { corps.dataset.etat = "ouverture"; return; }
      const t = T - D;
      tLecture = t;
      await Promise.all(plans.filter((p) => t >= p.t0 - 0.05 && t < p.t1).map(charger));
      corps.dataset.etat = t >= TL.fin_ecran ? "fin" : "recit";
      rendu();
      const i = phraseActive;
      if (i >= 0) {
        const p = TL.phrases[i], d = p.lettre ? 0.45 : 0.22;
        sous.querySelectorAll(".m").forEach((s, k) => { s.style.opacity = courbe((t - (p.mots[k][1] - 0.04)) / d).toFixed(3); });
      }
      await Promise.all([...fin.querySelectorAll("img")].map((im) => im.decode().catch(() => {})));   // logos de fin
      for (const a of document.getAnimations()) if (a.animationName === "entre" && fin.contains(a.effect.target)) {
        a.pause(); a.currentTime = Math.max(0, t - TL.fin_ecran) * 1000;
      }
    };
  }
  window.__recit = { temps, seek, demarrer, plans: () => plans, TL: () => TL, rendu, geometrie, poser, zones: () => Z, CAP, boucleActive: () => enBoucle };
})();
