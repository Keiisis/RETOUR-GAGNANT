/* Ouverture A+B « Le dossier, en générique » (validée par Kevin le 11/12/2026 ; source : ../ouverture/ab.html).
   Jouée après le toucher « Écouter l'histoire » (le geste autorise le son), 19 s sur Pélagie, puis le récit enchaîne seul.
   Plan 1 : le roi au fauteuil ; trois archives tombent sur les temps, le logo RGB s'imprime comme un tampon (accent 4,46 s).
   Plan 2 : la plage de Ouidah, l'emblème OHT entier sur le ciel. Plan 3 : le roi debout, « Béhanzin » en titre de film.
   Musique : Pélagie, « Hommage aux rois », 0:11,0 → 0:30,0 (assets/son/pelagie-ouverture.*), chargée au toucher seulement.
   Chaque image est une fonction du temps ; horloge = position de la musique quand elle joue.
   Une fois par visite (sessionStorage) ; ?ouverture=0 la saute, ?ouverture=1 la force ; ?ouverture_t=4.2 la fige (planches).
   Passer : bouton (clic, toucher), Entrée, Échap. Mouvement réduit : fondus seuls, positions finales.
   Règle 1,25 px/px : chaque photo plein cadre est bornée à la taille qui la garde nette au zoom le plus fort de sa piste. */
(() => {
  "use strict";
  const Q = new URLSearchParams(location.search);
  const REDUIT = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CAP = 1.25, DUREE = 19.0;
  const sec = document.querySelector(".ouverture");
  const son = document.querySelector(".o-son");
  const corps = document.body;
  if (!sec) return;

  sec.querySelectorAll("[data-lettres]").forEach((el) => {
    el.innerHTML = [...el.textContent].map((c) => `<span class="o-l o-anime">${c}</span>`).join("");
  });

  /* Temps de l'extrait, mesurés par earshot le 11/12/2026 : 126 BPM ; premiers temps de mesure 2,252 · 4,168 · 6,084 ·
     8,011 · 9,927 · 11,842 · 13,746 · 15,65 · 17,554 ; accents 4,46 (+22 dB) · 8,14 · 16,44 · 0,29 · 13,61 ; section 13,15. */
  function scenario(P) {
    const pistes = [];
    const coupe = (a, b) => [[0, { o: 0 }], [a - 0.001, {}, "c"], [a, { o: 1 }, "c"], ...(b ? [[b - 0.001, {}, "c"], [b, { o: 0 }, "c"]] : [])];
    pistes.push(["#o1", [[0, { o: 0.3 }], [0.75, { o: 1 }, "o"], [8.01, {}, "c"], [8.011, { o: 0 }, "c"]]]);
    pistes.push(["#o2", coupe(8.011, 11.842)]);
    pistes.push(["#o3", coupe(11.842)]);
    pistes.push(["#o1 > .o-fond", [[0, { s: P ? 1.32 : 1.03, x: 0 }], [8.011, { s: P ? 1.38 : 1.1, x: P ? -2 : -3 }, "l"]]]);
    // roi debout : poussée 1,06 → 1,025 (passe 5 : 1,12 → 1,04 l'agrandissait 1,38 fois à 1440, au-delà de 1,25)
    pistes.push(["#o3 > .o-fond", [[11.842, { s: 1.06, y: 1 }], [19, { s: 1.025, y: -1 }, "s"]]]);
    pistes.push(["#o2 > .o-fond", [[8.011, { s: 1.04 }], [11.842, { s: 1.1 }, "l"]]]);
    const pieces = P
      ? [["#o-p1", 0.294, [-60, -10, -14], [10, 30, -6]], ["#o-p2", 2.252, [90, 40, 12], [12, 30, 5]], ["#o-p3", 3.204, [10, -90, -9], [-30, 34, -4]]]
      : [["#o-p1", 0.294, [-70, 30, -14], [10, 6, -5]], ["#o-p2", 2.252, [120, 10, 12], [26, -6, 5]], ["#o-p3", 3.204, [0, -100, -9], [4, 4, -3]]];
    for (const [sel, t, [x0, y0, r0], [x1, y1, r1]] of pieces) {
      pistes.push([sel, [
        [0, { o: 0, x: x0, y: y0, r: r0, s: P ? 1.25 : 1.08 }],
        [t - 0.001, { o: 0 }, "c"], [t, { o: 1 }, "c"],
        [t + 0.42, { x: x1, y: y1, r: r1, s: P ? 1.2 : 1.04 }, "O"],
        [4.46, {}, "c"], [5.05, { x: 0, y: 0, r: 0, s: 1 }, "O"],
      ]]);
    }
    const tampon = (t) => [[0, { o: 0, s: 1.9, r: -8 }], [t - 0.24, { o: 0 }, "c"], [t, { o: 1, s: 1, r: 0 }, "i"], [t + 0.07, { s: 1.035 }, "o"], [t + 0.26, { s: 1 }, "O"]];
    pistes.push(["#o-rgb", tampon(4.46)]);
    pistes.push(["#o-oht", [[0, { o: 0, s: 1.6, r: -6 }], [8.011, {}, "c"], [8.14, { o: 1, s: 1, r: 0 }, "i"], [8.21, { s: 1.03 }, "o"], [8.4, { s: 1 }, "O"], [11.842, { s: 1.035 }, "l"]]]);
    pistes.push(["#o-pile", [[0, { x: 0, y: 0 }], [4.46, {}, "c"], [4.51, { x: 0.9, y: 0.5 }, "o"], [4.58, { x: -0.6, y: -0.3 }, "io"], [4.66, { x: 0.3, y: 0.1 }, "io"], [4.77, { x: 0, y: 0 }, "o"]]]);
    const mot = (t) => [[0, { o: 0, y: 4 }], [t, {}, "c"], [t + 0.75, { o: 1, y: 0 }, "O"]];
    pistes.push([".o-carte-rgb .o-nom .o-mot", mot(4.9)], [".o-carte-rgb .o-role .o-mot", mot(4.97)]);
    pistes.push([".o-carte-oht .o-role .o-mot", mot(8.6)], [".o-carte-oht .o-nom .o-mot", mot(8.67)]);
    const n = "Béhanzin".length;
    for (let i = 0; i < n; i++) {
      const t = 13.61 + i * 0.06;
      pistes.push([`.o-titre .o-l:nth-child(${i + 1})`, [[0, { o: 0, y: 12 }], [t, {}, "c"], [t + 0.85, { o: 1, y: 0 }, "O"]]]);
    }
    pistes.push([".o-sous-titre .o-mot", mot(15.65)]);
    pistes.push([".o-duo", [[0, { o: 0, y: -3 }], [16.44, {}, "c"], [17.1, { o: 1, y: 0 }, "O"]]]);
    return pistes;
  }

  const EASE = {
    l: (u) => u, o: (u) => 1 - Math.pow(1 - u, 3), O: (u) => 1 - Math.pow(1 - u, 5), i: (u) => u * u * u,
    io: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
    s: (u) => u * u * u * (u * (u * 6 - 15) + 10), c: () => 0,
  };
  const BASE = { o: 1, x: 0, y: 0, s: 1, r: 0 };
  function etat(k, t) {
    let cur = { ...BASE, ...k[0][1] };
    if (t <= k[0][0]) return cur;
    for (let i = 1; i < k.length; i++) {
      const [t1, p1, e] = k[i], t0 = k[i - 1][0], suiv = { ...cur, ...p1 };
      if (t < t1) {
        const u = EASE[e || "o"](Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
        const r = {};
        for (const c in suiv) r[c] = cur[c] + (suiv[c] - cur[c]) * u;
        return r;
      }
      cur = suiv;
    }
    return cur;
  }
  const poser = (el, p) => {
    el.style.opacity = p.o.toFixed(3);
    el.style.transform = `translate3d(${p.x.toFixed(3)}vmin, ${p.y.toFixed(3)}vmin, 0) rotate(${p.r.toFixed(3)}deg) scale(${p.s.toFixed(4)})`;
  };

  let pistes = [];
  function construire() {
    pistes = scenario(innerWidth / innerHeight < 0.85).map(([sel, k]) => ({ sel, k, els: [...sec.querySelectorAll(sel)], fin: etat(k, 1e9) }));
    for (const id of ["#o1", "#o2", "#o3"]) {   // 1,25 px/px au zoom le plus fort de la piste
      const img = sec.querySelector(`${id} > .o-fond`), p = pistes.find((x) => x.sel === `${id} > .o-fond`);
      const smax = Math.max(1, ...p.k.map(([, v]) => v.s ?? 1)), c = CAP / smax;
      img.style.maxWidth = Math.floor(+img.getAttribute("width") * c) + "px";
      img.style.maxHeight = Math.floor(+img.getAttribute("height") * c) + "px";
    }
  }
  function rendre(t) {
    for (const p of pistes) {
      let v = etat(p.k, t);
      if (REDUIT) v = { ...p.fin, o: v.o };
      for (const el of p.els) poser(el, v);
    }
  }

  /* images : chargées après l'affichage de l'accueil (jamais dans son premier écran) ; le son, au toucher seulement */
  let charge = null;
  function charger() {
    if (!charge) charge = Promise.all([...sec.querySelectorAll("img[data-src]")].map((i) => { i.src = i.dataset.src; return i.decode().catch(() => {}); }));
    return charge;
  }
  addEventListener("load", () => setTimeout(charger, 400));

  let enCours = false, fini = null, depart = 0, attendSon = false, avecSon = false, sonParti = false, fixe = null;
  function temps() {
    if (fixe !== null) return fixe;
    if (avecSon && sonParti && !son.paused) return son.currentTime;
    if (attendSon) {   // l'image attend la musique (1,2 s au plus), puis part sur l'horloge
      if (performance.now() - depart < 1200) return 0;
      attendSon = false; avecSon = false; depart = performance.now();
    }
    return (performance.now() - depart) / 1000;
  }
  function boucle() {
    if (!enCours) return;
    const t = temps();
    rendre(t);
    if (t >= DUREE) return terminer(false);
    requestAnimationFrame(boucle);
  }
  function terminer(passe) {
    if (!enCours) return;
    enCours = false;
    rendre(DUREE);
    try { sessionStorage.setItem("behanzin-ouverture", "vue"); } catch { /* stockage bloqué */ }
    if (!son.paused) {   // fin naturelle : l'extrait s'est déjà éteint ; « Passer » : fondu court
      const v0 = son.volume, t0 = performance.now(), d = passe ? 300 : 120;
      const f = () => { const u = Math.min(1, (performance.now() - t0) / d); son.volume = v0 * (1 - u); if (u < 1) requestAnimationFrame(f); else { son.pause(); son.volume = v0; } };
      f();
    }
    sec.classList.add("sortie");   // fondu de 0,6 s au-dessus du récit qui démarre
    setTimeout(() => { sec.hidden = true; sec.classList.remove("sortie"); }, 650);
    window.__ouverture = { passe, t: +temps().toFixed(3) };
    fini(passe);
  }

  window.OUVERTURE = {
    duree: DUREE,
    aJouer() {
      if (Q.get("ouverture") === "0" || Q.has("t")) return false;
      if (Q.get("ouverture") === "1") return true;
      try { return sessionStorage.getItem("behanzin-ouverture") !== "vue"; } catch { return true; }
    },
    // à appeler DANS le geste « Écouter » : le play() de la musique doit partir du toucher (iOS)
    jouer() {
      charger();
      if (!son.querySelector("source")) {
        for (const [src, type] of [["assets/son/pelagie-ouverture.webm", "audio/webm; codecs=opus"], ["assets/son/pelagie-ouverture.m4a", "audio/mp4"]]) {
          const s = document.createElement("source"); s.src = src; s.type = type; son.appendChild(s);
        }
        son.load();
      }
      sec.hidden = false;
      corps.dataset.etat = "ouverture";
      construire(); rendre(0);
      enCours = true; avecSon = true; sonParti = false; attendSon = true; fixe = null;
      depart = performance.now();
      son.currentTime = 0;
      son.addEventListener("playing", () => { sonParti = true; attendSon = false; }, { once: true });
      const pr = son.play();
      if (pr && pr.catch) pr.catch(() => { avecSon = false; attendSon = false; depart = performance.now(); });
      requestAnimationFrame(() => sec.querySelector(".o-passer").focus({ preventScroll: true }));
      requestAnimationFrame(boucle);
      return new Promise((r) => { fini = r; });
    },
    passer() { terminer(true); },
    // film (?rendu=1) : l'ouverture posée à l'instant t, images décodées
    async rendreA(t) {
      await Promise.all([charger(), document.fonts.ready]);
      if (sec.hidden) { sec.hidden = false; construire(); }
      fixe = t; rendre(Math.min(t, DUREE));
    },
    enCours: () => enCours,
    temps,
  };
  addEventListener("resize", () => { if (!sec.hidden) { construire(); rendre(enCours ? temps() : fixe ?? 0); } });

  // ?ouverture_t=4.2 : l'ouverture figée à cet instant (planches, contrôles), sans son
  if (Q.has("ouverture_t")) {
    fixe = parseFloat(Q.get("ouverture_t")) || 0;
    sec.hidden = false;
    corps.dataset.etat = "ouverture";
    construire(); rendre(fixe);
    Promise.all([charger(), document.fonts.ready]).then(() => { rendre(fixe); requestAnimationFrame(() => requestAnimationFrame(() => { window.__ouverturePrete = true; })); });
  }
})();
