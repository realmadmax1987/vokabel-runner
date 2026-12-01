// Vokabel-Runner v3 – Welten: Daten (VR.Worlds) + Darstellung (VR.WorldRender).
// Alles per Canvas 2D gezeichnet, Assets (Himmel, Horizont, Straßen-Texturen, Wolken, Leucht-Sprites) werden
// je Welt/Größe einmal vorberechnet und gecacht. Die Strecke wird zeilenweise perspektivisch texturiert
// (mit eigenen Mip-Stufen gegen Flimmern), Szenerie ist echtes 3D (Wände/Dächer/Fenster) bzw. skalierte Sprites.
//
// Szenerie-Items (makeScenery): { k, side, z0, wz, len, x, gap, seed, … }
//   z0 = Beginn (nahes Ende), wz = hinteres Ende = Sortier-Tiefe. Die Engine sortiert mit z = item.wz - dist
//   (ein seitliches Gebäude muss vor allen Strecken-Objekten in seinem Bereich gezeichnet werden – deshalb das
//   hintere Ende als Sortierschlüssel), drawScenery(c, view, item, z, env) bekommt genau dieses z.
//   sceneryEnd(item) = wz + Abstand → dort beginnt das nächste Item derselben Seite.
'use strict';
(function () {
  const C = VR.C, U = VR.util;
  const CAM = C.CAM, RH = C.ROAD_HALF, FAR = C.FAR, LW = C.LANE_W;
  const TAU = Math.PI * 2;

  // ======================================================================================
  //  WELT-DATEN
  // ======================================================================================
  // palette: sky [oben, mitte, Horizont], fog, ground, road, line (Spurlinie), edge (Randlinie), accent, ui (Kartenfarbe),
  //          dark, light – darf von anderen Modulen (UI-Karte, Objekte) genutzt werden.
  const WORLDS = [
    { id: 'track', name: 'Tartanbahn', emoji: '🏟️', trainStyle: 'sport', music: 'sport',
      palette: { sky: ['#2f8de0', '#6fbcf2', '#d6f0ff'], fog: '#d3ecfb', ground: '#5cae4b', road: '#c9533b', line: '#ffffff', edge: '#ffffff', accent: '#ef5a3c', ui: '#ef5a3c', dark: '#24324a', light: '#ffffff' } },
    { id: 'school', name: 'Schule', emoji: '🏫', trainStyle: 'schoolbus', music: 'school',
      palette: { sky: ['#3a95e6', '#7fc6f4', '#e2f4ff'], fog: '#e0f1fb', ground: '#6bb957', road: '#5c6169', line: '#ffffff', edge: '#ffffff', accent: '#ffc531', ui: '#f5b622', dark: '#2b3340', light: '#fff8e8' } },
    { id: 'munich', name: 'München', emoji: '🥨', trainStyle: 'tram', music: 'alpine',
      palette: { sky: ['#2a7fdc', '#69b2f0', '#e3f2ff'], fog: '#e2eefa', ground: '#68b453', road: '#8f8a84', line: '#f4f1ea', edge: '#e9e4d8', accent: '#2f7fd6', ui: '#2f7fd6', dark: '#2b3a52', light: '#ffffff' } },
    { id: 'london', name: 'London', emoji: '💂', trainStyle: 'doubledecker', music: 'brit',
      palette: { sky: ['#7d93ab', '#a9bacb', '#dde4ea'], fog: '#d5dde4', ground: '#5e9a5a', road: '#4b4f55', line: '#ffffff', edge: '#f2c230', accent: '#d42a2a', ui: '#d42a2a', dark: '#262b33', light: '#f2f2ee' } },
    { id: 'newyork', name: 'New York', emoji: '🗽', trainStyle: 'subway', music: 'city',
      palette: { sky: ['#3b2b6b', '#d9607a', '#ffc47a'], fog: '#f2b28a', ground: '#7d7c80', road: '#3f4247', line: '#ffffff', edge: '#ffd23f', accent: '#ffb02e', ui: '#ff8a3d', dark: '#221b33', light: '#fff4dc' } },
    { id: 'beach', name: 'Urlaub am Strand', emoji: '🏖️', trainStyle: 'icecream', music: 'beach',
      palette: { sky: ['#1c9be8', '#5cc4f5', '#d8f6ff'], fog: '#d4f2fc', ground: '#efd59a', road: '#efd8a2', line: '#ffffff', edge: '#2e86de', accent: '#ff7b54', ui: '#1fb6d6', dark: '#1d4f6e', light: '#fffaf0' } },
    { id: 'ship', name: 'Kreuzfahrtschiff', emoji: '🚢', trainStyle: 'container', music: 'sea',
      palette: { sky: ['#2287e0', '#63b9f2', '#dcf3ff'], fog: '#d6eefb', ground: '#1676b8', road: '#2f6fb3', line: '#ffffff', edge: '#ffffff', accent: '#ff5b4a', ui: '#2a7dd6', dark: '#173a5c', light: '#ffffff' } },
    { id: 'dubai', name: 'Dubai', emoji: '🏙️', trainStyle: 'monorail', music: 'desert',
      palette: { sky: ['#4a8fd6', '#9cc7e8', '#fbe3b4'], fog: '#f6e2bd', ground: '#e6c58b', road: '#3b4048', line: '#e9b949', edge: '#ffffff', accent: '#e9b949', ui: '#d9a032', dark: '#2a2c33', light: '#fffaf0' } },
    { id: 'underwater', name: 'Unterwasser', emoji: '🐠', trainStyle: 'submarine', music: 'deep',
      palette: { sky: ['#41c7e0', '#1b7fb6', '#0d4f86'], fog: '#155f93', ground: '#b9ad7c', road: '#d4c28c', line: '#e8fbff', edge: '#9ff3ff', accent: '#ff8a5c', ui: '#1897c9', dark: '#0a2f52', light: '#e8fbff' } },
    { id: 'castle', name: 'Zauberschloss', emoji: '🏰', trainStyle: 'carriage', music: 'magic',
      palette: { sky: ['#0f0b2e', '#2e1f5e', '#6a4a9c'], fog: '#4a3a7a', ground: '#2b4636', road: '#6d6684', line: '#ffd86b', edge: '#c9b8ff', accent: '#ffd86b', ui: '#7a5cd6', dark: '#140f2c', light: '#fff3c4' } },
    { id: 'moon', name: 'Mond', emoji: '🌙', trainStyle: 'rover', music: 'moon',
      palette: { sky: ['#000000', '#05060c', '#141a2c'], fog: '#2a2f3e', ground: '#8e8e93', road: '#a9a9ad', line: '#ffffff', edge: '#ff9f2e', accent: '#ff9f2e', ui: '#8a93a8', dark: '#121318', light: '#f2f2f2' } },
    { id: 'space', name: 'Weltraumstation', emoji: '🚀', trainStyle: 'capsule', music: 'space',
      palette: { sky: ['#03040e', '#0c0a2a', '#1d1450'], fog: '#1b1748', ground: '#070a1c', road: '#2a3150', line: '#2ef2ff', edge: '#ff4fd8', accent: '#2ef2ff', ui: '#6b4bff', dark: '#05060f', light: '#e6fbff' } },
  ];
  WORLDS.forEach((w, i) => { w.index = i; });
  const WORLDS_BY_ID = {}; WORLDS.forEach(w => { WORLDS_BY_ID[w.id] = w; });

  // ---- interne Darstellungs-Konfiguration je Welt ----
  // sun: Licht kommt von links (-1) oder rechts (1) → beleuchtete Seitenwände. night: Fenster/Lampen leuchten.
  const RC = {
    track: { L: 12, sunSide: -1, fogK: 0.75,
      sky: { sun: [0.8, 0.3, 0.05, '#fffbe0', '#fff2a8'], clouds: { n: 7, col: '#ffffff', shade: '#c8dcef', y: [0.1, 0.62] } },
      horizon: [{ t: 'hills', col: '#9fc9b4', h: 0.05, seed: 3 }, { t: 'stadium', col: '#8fa7bd', h: 0.09, seed: 7 }, { t: 'treeline', col: '#4f8f53', h: 0.035, seed: 2 }],
      scen: { L: [['flags', 3], ['hurdles', 3], ['floodlight', 2], ['highjump', 2], ['tree', 2], ['podium', 1]],
              R: [['stands', 6], ['floodlight', 2], ['scoreboard', 1], ['flags', 1]] } },
    school: { L: 12, sunSide: -1, fogK: 0.75,
      sky: { sun: [0.82, 0.26, 0.05, '#fffbe0', '#fff2a8'], clouds: { n: 8, col: '#ffffff', shade: '#cadcee', y: [0.08, 0.6] } },
      horizon: [{ t: 'hills', col: '#a8d2b8', h: 0.06, seed: 5 }, { t: 'houses', col: '#93aec4', h: 0.05, seed: 11 }, { t: 'treeline', col: '#5c9d5a', h: 0.03, seed: 4 }],
      scen: { L: [['house', 4], ['tree', 4], ['busstop', 2], ['bikes', 2], ['playground', 2], ['hoop', 1]],
              R: [['school', 6], ['tree', 3], ['bikes', 1], ['hoop', 1], ['busstop', 1]] } },
    munich: { L: 12, sunSide: 1, fogK: 0.7,
      sky: { sun: [0.2, 0.25, 0.05, '#fffbe0', '#fff2a8'], clouds: { n: 6, col: '#ffffff', shade: '#c5d8ee', y: [0.06, 0.45] } },
      horizon: [{ t: 'alps', col: '#9db4d0', snow: '#f4f8ff', h: 0.15, seed: 9 }, { t: 'alps', col: '#7f97b6', snow: '#e8f0fb', h: 0.09, seed: 21 }, { t: 'roofs', col: '#8e9fb4', h: 0.045, seed: 6, towers: true }],
      scen: { L: [['bavhouse', 6], ['chestnut', 3], ['maypole', 1], ['beergarden', 2], ['twintower', 1]],
              R: [['bavhouse', 6], ['chestnut', 2], ['beergarden', 1], ['maypole', 1], ['twintower', 1]] } },
    london: { L: 12, sunSide: -1, fogK: 0.9,
      sky: { overcast: true, clouds: { n: 11, col: '#eef1f4', shade: '#a9b5c2', y: [0.02, 0.6], big: true } },
      horizon: [{ t: 'londonsky', col: '#9eabb9', h: 0.13, seed: 4 }, { t: 'roofs', col: '#8592a1', h: 0.045, seed: 13, chimneys: true }],
      scen: { L: [['terrace', 6], ['planetree', 2], ['phonebox', 2], ['lamp', 2], ['clocktower', 1], ['postbox', 1]],
              R: [['terrace', 6], ['planetree', 2], ['lamp', 2], ['phonebox', 1], ['postbox', 1], ['clocktower', 1]] } },
    newyork: { L: 12, sunSide: 0, fogK: 0.85, dusk: true,
      sky: { sun: [0.5, 0.86, 0.13, '#fff1c2', '#ffb35c'], clouds: { n: 6, col: '#ffb08a', shade: '#9a5a8a', y: [0.1, 0.55], streak: true } },
      horizon: [{ t: 'skyline', col: '#6c4f86', h: 0.2, seed: 8, lights: '#ffd98a' }, { t: 'skyline', col: '#4a3a66', h: 0.12, seed: 15, lights: '#ffe6a8' }],
      scen: { L: [['tower', 6], ['brownstone', 3], ['taxi', 2], ['hydrant', 1], ['subway', 1], ['hotdog', 1], ['nylamp', 2]],
              R: [['tower', 6], ['brownstone', 3], ['taxi', 2], ['nylamp', 2], ['hydrant', 1], ['torchtower', 1]] } },
    beach: { L: 12, sunSide: -1, fogK: 0.6, seaLeft: true,
      sky: { sun: [0.78, 0.22, 0.055, '#fffde8', '#fff0a0'], clouds: { n: 5, col: '#ffffff', shade: '#cbe3f2', y: [0.08, 0.5] }, gulls: true, boat: true },
      horizon: [{ t: 'island', col: '#6fae9a', h: 0.05, seed: 3 }],
      scen: { L: [['umbrella', 4], ['lifeguard', 1], ['surfboards', 2], ['sandcastle', 2], ['towel', 2], ['crab', 1]],
              R: [['palm', 6], ['beachhut', 3], ['kiosk', 1], ['umbrella', 2], ['palm2', 3]] } },
    ship: { L: 12, sunSide: -1, fogK: 0.6, sea: true,
      sky: { sun: [0.2, 0.24, 0.05, '#fffde8', '#fff0a0'], clouds: { n: 6, col: '#ffffff', shade: '#c6dcef', y: [0.08, 0.55] }, gulls: true },
      horizon: [{ t: 'island', col: '#7aa6b0', h: 0.035, seed: 12, light: true }],
      scen: { L: [['lifeboat', 4], ['deckchairs', 3], ['superstructure', 3], ['pool', 1], ['funnel', 1], ['mast', 1]],
              R: [['lifeboat', 4], ['deckchairs', 3], ['superstructure', 3], ['pool', 1], ['funnel', 1], ['bar', 1]] } },
    dubai: { L: 12, sunSide: 1, fogK: 0.85,
      sky: { sun: [0.25, 0.2, 0.05, '#fffdf0', '#fff1c4'], haze: '#ffe7b8', clouds: { n: 3, col: '#fff7ea', shade: '#e8d2b4', y: [0.1, 0.4], streak: true } },
      horizon: [{ t: 'dunes', col: '#e4c18a', h: 0.04, seed: 5 }, { t: 'glassline', col: '#b9b4c4', h: 0.14, seed: 17 }],
      scen: { L: [['glasstower', 3], ['palm2', 4], ['palm', 2], ['fountain', 1], ['goldlamp', 2], ['needle', 1]],
              R: [['glasstower', 3], ['palm2', 4], ['palm', 2], ['sailhotel', 1], ['goldlamp', 2], ['fountain', 1]] } },
    underwater: { L: 12, sunSide: 0, fogK: 1.0, water: true,
      sky: { water: true },
      horizon: [{ t: 'reef', col: '#1d6a99', h: 0.08, seed: 6 }, { t: 'reef', col: '#185c88', h: 0.045, seed: 19, kelp: true }],
      scen: { L: [['coral', 5], ['kelp', 4], ['rockarch', 1], ['wreck', 1], ['chest', 1], ['anemone', 2], ['jelly', 2], ['fishschool', 2]],
              R: [['coral', 5], ['kelp', 4], ['clam', 1], ['turtle', 1], ['anemone', 2], ['jelly', 2], ['fishschool', 2], ['anchor', 1]] } },
    castle: { L: 12, sunSide: 1, fogK: 0.8, night: true,
      sky: { moon: [0.78, 0.25, 0.07], stars: 140, clouds: { n: 4, col: '#7a68b8', shade: '#3a2c6e', y: [0.12, 0.5], streak: true, night: true } },
      horizon: [{ t: 'castlehill', col: '#3b3070', h: 0.15, seed: 7, lights: '#ffd86b' }, { t: 'pines', col: '#1c2a2e', h: 0.05, seed: 3 }],
      scen: { L: [['ctower', 4], ['candles', 3], ['spookytree', 3], ['magiclamp', 2], ['mushrooms', 2], ['cwall', 2]],
              R: [['ctower', 4], ['candles', 3], ['spookytree', 2], ['magiclamp', 2], ['mushrooms', 2], ['cwall', 3]] } },
    moon: { L: 12, sunSide: -1, fogK: 0.25, space: true,
      sky: { stars: 220, earth: [0.74, 0.26, 0.085] },
      horizon: [{ t: 'craterrim', col: '#5c5c64', h: 0.06, seed: 4 }, { t: 'craterrim', col: '#76767e', h: 0.03, seed: 9 }],
      scen: { L: [['crater', 4], ['rocks', 3], ['lander', 1], ['habitat', 2], ['beacon', 2], ['dishm', 1], ['moonflag', 1]],
              R: [['crater', 4], ['rocks', 3], ['solarfarm', 2], ['habitat', 2], ['beacon', 2], ['lander', 1]] } },
    space: { L: 12, sunSide: 1, fogK: 0.35, space: true, voidGround: true,
      sky: { stars: 260, nebula: true, planet: [0.22, 0.3, 0.1] },
      horizon: [{ t: 'station', col: '#2a2860', h: 0.1, seed: 5, lights: '#2ef2ff' }],
      scen: { L: [['module', 5], ['solar', 3], ['pylon', 3], ['holo', 1], ['dock', 1], ['greenhouse', 1]],
              R: [['module', 5], ['solar', 3], ['pylon', 3], ['holo', 1], ['dishs', 1], ['greenhouse', 1]] } },
  };

  // ======================================================================================
  //  HILFEN: Projektion (allokationsfrei), Farben, Nebel
  // ======================================================================================
  let VCX = 0, VHY = 0, VF = 1, VCH = 5, VCAMX = 0, VW = 400, VH = 800;
  function setView(v) { VCX = v.cx; VHY = v.hy; VF = v.F; VCH = v.camH + v.camY; VCAMX = v.camX; VW = v.W; VH = v.H; }
  const sOf = z => { const d = z + CAM; return VF / (d > 0.35 ? d : 0.35); };
  const pX = (x, s) => VCX + (x - VCAMX) * s;
  const pY = (y, s) => VHY + (VCH - y) * s;

  // Pfad-Bausteine (nur Pfad, kein fill)
  function qX(c, x, y0, y1, z0, z1) {   // Fläche in Ebene x = const
    const a = sOf(z0), b = sOf(z1), xa = pX(x, a), xb = pX(x, b);
    c.moveTo(xa, pY(y0, a)); c.lineTo(xb, pY(y0, b)); c.lineTo(xb, pY(y1, b)); c.lineTo(xa, pY(y1, a)); c.closePath();
  }
  function qZ(c, x0, x1, y0, y1, z) {   // Fläche in Ebene z = const (zeigt zur Kamera) → Rechteck
    const s = sOf(z), X0 = pX(x0, s), X1 = pX(x1, s), Y0 = pY(y0, s), Y1 = pY(y1, s);
    c.rect(X0 < X1 ? X0 : X1, Y1 < Y0 ? Y1 : Y0, Math.abs(X1 - X0), Math.abs(Y0 - Y1));
  }
  function qY(c, x0, x1, y, z0, z1) {   // Fläche in Ebene y = const (Boden/Dach)
    const a = sOf(z0), b = sOf(z1);
    c.moveTo(pX(x0, a), pY(y, a)); c.lineTo(pX(x1, a), pY(y, a)); c.lineTo(pX(x1, b), pY(y, b)); c.lineTo(pX(x0, b), pY(y, b)); c.closePath();
  }
  function fillPath(c, col) { c.fillStyle = col; c.fill(); }

  // Farben
  function hexRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h.slice(0, 6), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function rgbHex(r, g, b) { return '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1); }
  function mix(a, b, k) { const A = hexRgb(a), B = hexRgb(b); return rgbHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k); }
  const _mixM = new Map();
  function mixM(a, b, k) { const key = a + b + k; let v = _mixM.get(key); if (v === undefined) { v = mix(a, b, Math.min(1, k)); _mixM.set(key, v); } return v; }
  function rgba(hex, a) { const A = hexRgb(hex); return 'rgba(' + A[0] + ',' + A[1] + ',' + A[2] + ',' + a + ')'; }
  const _shadeMemo = new Map();
  function sh(hex, k) {   // gemerktes shade()
    const key = hex + k; let v = _shadeMemo.get(key);
    if (v === undefined) { v = U.shade(hex, k); _shadeMemo.set(key, v); }
    return v;
  }

  // Nebel: Farbe je Tiefe zur Nebelfarbe mischen (11 Stufen, gecacht)
  const FOG_N = 10;
  let FOGCOL = '#ffffff', FOGMAP = new Map(), FB = 0, FOG_WORLD = '';
  function fogFor(world) {
    if (FOG_WORLD === world.id) return;
    FOG_WORLD = world.id; FOGCOL = world.palette.fog; FOGMAP = new Map();
  }
  function F(col) {   // Farbe mit aktuellem Nebel
    if (FB === 0) return col;
    let arr = FOGMAP.get(col);
    if (!arr) { arr = new Array(FOG_N + 1); FOGMAP.set(col, arr); }
    let v = arr[FB];
    if (v === undefined) v = arr[FB] = mix(col, FOGCOL, FB / FOG_N * 0.92);
    return v;
  }
  function fogBucket(z, rc) {
    const k = U.clamp((z - 18) / (FAR - 18), 0, 1);
    return Math.round(Math.pow(k, 0.85) * FOG_N * rc.fogK);
  }

  // Leucht-Sprite (radialer Verlauf), je Farbe gecacht
  const _glow = new Map();
  function glowSprite(col) {
    let g = _glow.get(col);
    if (g) return g;
    g = document.createElement('canvas'); g.width = g.height = 64;
    const x = g.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, rgba(col, 0.9)); gr.addColorStop(0.25, rgba(col, 0.45)); gr.addColorStop(0.6, rgba(col, 0.12)); gr.addColorStop(1, rgba(col, 0));
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _glow.set(col, g); return g;
  }
  function glow(c, X, Y, r, col, a) {
    if (r < 1) return;
    const ga = c.globalAlpha; c.globalAlpha = ga * (a === undefined ? 1 : a);
    c.drawImage(glowSprite(col), X - r, Y - r, r * 2, r * 2); c.globalAlpha = ga;
  }
  function ell(c, x, y, rx, ry) { c.moveTo(x + rx, y); c.ellipse(x, y, rx > 0 ? rx : 0.01, ry > 0 ? ry : 0.01, 0, 0, TAU); }
  function circ(c, x, y, r) { c.moveTo(x + r, y); c.arc(x, y, r > 0 ? r : 0.01, 0, TAU); }
  // Bodenschatten (Ellipse auf dem Boden, perspektivisch abgeflacht)
  function groundShadow(c, x, z, rx, rz, a) {
    const s = sOf(z), ry = rz * VCH * s * s / VF;
    c.fillStyle = 'rgba(0,0,0,' + (a || 0.22) + ')'; c.beginPath(); ell(c, pX(x, s), pY(0, s), rx * s, ry); c.fill();
  }
  function hashInt(a, b, c2) { let h = (a * 374761393 + b * 668265263 + c2 * 2246822519) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return (h ^ (h >>> 16)) >>> 0; }

  function makeCanvas(w, h) { const k = document.createElement('canvas'); k.width = Math.max(1, Math.ceil(w)); k.height = Math.max(1, Math.ceil(h)); return k; }

  // ======================================================================================
  //  CACHE je Welt + Bildgröße
  // ======================================================================================
  const PADX = 40, PADY = 40;
  let CACHE = null;
  const TEX = {};   // Straßen-Texturen je Welt (unabhängig von der Bildgröße)
  function getCache(c, view, world) {
    const tr = c.getTransform ? c.getTransform() : { a: 1 };
    const dpr = Math.max(1, Math.min(3, Math.round(Math.hypot(tr.a, tr.b || 0) * 100) / 100 || 1));
    if (CACHE && CACHE.id === world.id && CACHE.W === view.W && CACHE.H === view.H && CACHE.dpr === dpr) return CACHE;
    const rc = RC[world.id];
    const K = { id: world.id, W: view.W, H: view.H, dpr, hy: view.hy, rc, world };
    K.sky = buildSky(world, rc, view.W, view.H, view.hy, dpr);
    K.layers = rc.horizon.map((L, i) => buildLayer(world, rc, L, i, view.W, view.H, view.hy, dpr));
    K.clouds = rc.sky.clouds ? buildClouds(rc.sky.clouds, dpr) : null;
    K.cloudPos = [];
    if (rc.sky.clouds) {
      const r = U.seeded(77 + world.index * 13), n = rc.sky.clouds.n;
      for (let i = 0; i < n; i++) {
        const depth = (i * 0.618 + r() * 0.15) % 1;   // 0 = fern/klein, 1 = nah/groß
        K.cloudPos.push({ x: (i + 0.25 + r() * 0.5) / n, y: U.lerp(rc.sky.clouds.y[0], rc.sky.clouds.y[1], 1 - depth * 0.85 + r() * 0.08), d: depth, v: r() < 0.5 ? 0 : 1, spr: i % 3 });
      }
      K.cloudPos.sort((a, b) => a.d - b.d);
    }
    // Boden-Verlauf
    const pal = world.palette;
    const g = c.createLinearGradient(0, view.hy, 0, view.H);
    const gcol = rc.voidGround ? '#070a1c' : pal.ground;
    g.addColorStop(0, mix(gcol, pal.fog, 0.7)); g.addColorStop(0.12, mix(gcol, pal.fog, 0.25)); g.addColorStop(0.5, gcol); g.addColorStop(1, sh(gcol, -0.12));
    K.groundGrad = g;
    // Nebel am Horizont
    const fh = (view.H - view.hy) * 0.11, fg = c.createLinearGradient(0, view.hy - view.hy * 0.22, 0, view.hy + fh);
    fg.addColorStop(0, rgba(pal.fog, 0)); fg.addColorStop(0.55, rgba(pal.fog, 0.55 * rc.fogK)); fg.addColorStop(0.72, rgba(pal.fog, 0.62 * rc.fogK)); fg.addColorStop(1, rgba(pal.fog, 0));
    K.fogGrad = fg; K.fogY0 = view.hy - view.hy * 0.22; K.fogY1 = view.hy + fh;
    if (rc.sea || rc.seaLeft) {
      const sg = c.createLinearGradient(0, view.hy, 0, view.H);
      const sea = rc.sea ? '#1676b8' : '#1aa0cf';
      sg.addColorStop(0, mix(sea, pal.fog, 0.55)); sg.addColorStop(0.08, mix(sea, '#7fd6ef', 0.25)); sg.addColorStop(0.45, sea); sg.addColorStop(1, sh(sea, -0.25));
      K.seaGrad = sg;
    }
    if (rc.voidGround) K.voidCan = buildVoid(world, view.W, view.H, view.hy, dpr);
    if (world.id === 'underwater') K.rays = buildRays(view.W, view.H, dpr);
    CACHE = K;
    return K;
  }

  // ======================================================================================
  //  HIMMEL
  // ======================================================================================
  function buildSky(world, rc, W, H, hy, dpr) {
    const cw = W + PADX * 2, chh = hy + PADY + 4;
    const can = makeCanvas(cw * dpr, chh * dpr), c = can.getContext('2d');
    c.scale(dpr, dpr); c.translate(PADX, PADY);
    const p = world.palette, S = rc.sky, R = U.seeded(1000 + world.index * 7);
    const g = c.createLinearGradient(0, -PADY, 0, hy);
    g.addColorStop(0, p.sky[0]); g.addColorStop(0.55, p.sky[1]); g.addColorStop(1, p.sky[2]);
    c.fillStyle = g; c.fillRect(-PADX, -PADY, cw, chh);
    if (S.haze) { const hg = c.createLinearGradient(0, hy * 0.5, 0, hy); hg.addColorStop(0, rgba(S.haze, 0)); hg.addColorStop(1, rgba(S.haze, 0.65)); c.fillStyle = hg; c.fillRect(-PADX, hy * 0.5, cw, hy * 0.5 + 4); }
    const m = Math.min(W, H);
    if (S.stars) {
      for (let i = 0; i < S.stars; i++) {
        const x = R() * (cw) - PADX, y = R() * (hy + PADY) - PADY, r = R() < 0.08 ? 1.3 : R() < 0.4 ? 0.8 : 0.5;
        const fade = U.clamp(1 - (y / hy) * 0.7, 0.15, 1);
        c.fillStyle = R() < 0.15 ? 'rgba(255,220,180,' + fade + ')' : R() < 0.2 ? 'rgba(180,210,255,' + fade + ')' : 'rgba(255,255,255,' + fade + ')';
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      }
    }
    if (S.nebula) {   // Nebelschwaden + Milchstraßenband
      const blobs = [['#7b3fe4', 0.25, 0.2, 0.5], ['#ff4fd8', 0.75, 0.45, 0.35], ['#2ef2ff', 0.55, 0.15, 0.3], ['#3f6bff', 0.1, 0.65, 0.4]];
      for (const [col, bx, by, br] of blobs) {
        const gg = c.createRadialGradient(bx * W, by * hy, 0, bx * W, by * hy, br * W);
        gg.addColorStop(0, rgba(col, 0.32)); gg.addColorStop(0.5, rgba(col, 0.1)); gg.addColorStop(1, rgba(col, 0));
        c.fillStyle = gg; c.fillRect(-PADX, -PADY, cw, chh);
      }
      c.save(); c.translate(W * 0.5, hy * 0.45); c.rotate(-0.35);
      for (let i = 0; i < 260; i++) { const x = (R() - 0.5) * W * 1.6, y = (R() + R() + R() - 1.5) * hy * 0.12; c.fillStyle = 'rgba(255,255,255,' + (0.2 + R() * 0.6) + ')'; c.fillRect(x, y, 0.8, 0.8); }
      c.restore();
    }
    if (S.sun) {
      const [sx, sy, sr, col, glowc] = S.sun, X = sx * W, Y = sy * hy, r = sr * m * (rc.dusk ? 1.6 : 1);
      const gg = c.createRadialGradient(X, Y, r * 0.5, X, Y, r * (rc.dusk ? 7 : 6));
      gg.addColorStop(0, rgba(glowc, 0.75)); gg.addColorStop(0.25, rgba(glowc, 0.25)); gg.addColorStop(1, rgba(glowc, 0));
      c.fillStyle = gg; c.fillRect(-PADX, -PADY, cw, chh);
      if (!rc.dusk) {   // sanfte Strahlen
        c.save(); c.translate(X, Y); c.globalAlpha = 0.12; c.fillStyle = '#ffffff';
        for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.beginPath(); c.moveTo(r * 1.3, -r * 0.18); c.lineTo(r * 4.2, 0); c.lineTo(r * 1.3, r * 0.18); c.fill(); }
        c.restore();
      }
      const dg = c.createRadialGradient(X - r * 0.25, Y - r * 0.25, 0, X, Y, r);
      dg.addColorStop(0, '#ffffff'); dg.addColorStop(0.7, col); dg.addColorStop(1, glowc);
      c.fillStyle = dg; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill();
      if (rc.dusk) {   // Streifen vor der tiefen Sonne
        c.fillStyle = rgba('#d9607a', 0.35);
        for (let i = 0; i < 4; i++) c.fillRect(X - r * 1.2, Y + r * (-0.1 + i * 0.22), r * 2.4, r * 0.06 + i * 0.6);
      }
    }
    if (S.moon) {
      const [mx, my, mr] = S.moon, X = mx * W, Y = my * hy, r = mr * m;
      const gg = c.createRadialGradient(X, Y, r, X, Y, r * 5);
      gg.addColorStop(0, 'rgba(255,240,200,0.45)'); gg.addColorStop(0.3, 'rgba(200,170,255,0.15)'); gg.addColorStop(1, 'rgba(200,170,255,0)');
      c.fillStyle = gg; c.fillRect(-PADX, -PADY, cw, chh);
      const dg = c.createRadialGradient(X - r * 0.3, Y - r * 0.3, 0, X, Y, r);
      dg.addColorStop(0, '#fffdf2'); dg.addColorStop(1, '#f1e2b8');
      c.fillStyle = dg; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill();
      c.fillStyle = 'rgba(190,170,130,0.35)';
      for (const [dx, dy, rr] of [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.16], [-0.05, 0.4, 0.12], [0.35, -0.35, 0.1], [-0.45, 0.25, 0.09]]) { c.beginPath(); c.arc(X + dx * r, Y + dy * r, rr * r, 0, TAU); c.fill(); }
    }
    if (S.earth) {
      const [ex, ey, er] = S.earth, X = ex * W, Y = ey * hy, r = er * m;
      const gg = c.createRadialGradient(X, Y, r * 0.9, X, Y, r * 1.6);
      gg.addColorStop(0, 'rgba(120,190,255,0.5)'); gg.addColorStop(1, 'rgba(120,190,255,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(X, Y, r * 1.6, 0, TAU); c.fill();
      c.save(); c.beginPath(); c.arc(X, Y, r, 0, TAU); c.clip();
      const og = c.createRadialGradient(X - r * 0.3, Y - r * 0.3, 0, X, Y, r);
      og.addColorStop(0, '#5fb0ff'); og.addColorStop(1, '#1d55b8'); c.fillStyle = og; c.fillRect(X - r, Y - r, r * 2, r * 2);
      c.fillStyle = '#55b04f';
      const blob = (bx, by, bw, bh, rot) => { c.beginPath(); c.ellipse(X + bx * r, Y + by * r, bw * r, bh * r, rot, 0, TAU); c.fill(); };
      blob(-0.35, -0.25, 0.32, 0.22, 0.5); blob(-0.2, 0.05, 0.16, 0.3, -0.3); blob(0.3, 0.25, 0.28, 0.16, 0.2); blob(0.42, -0.2, 0.14, 0.2, 0.8);
      c.fillStyle = '#c9a65a'; blob(0.3, 0.3, 0.12, 0.07, 0.2);
      c.fillStyle = 'rgba(255,255,255,0.85)';
      blob(0, -0.86, 0.6, 0.16, 0); blob(-0.1, 0.5, 0.35, 0.05, 0.2); blob(0.3, -0.05, 0.3, 0.04, -0.2); blob(-0.5, 0.25, 0.2, 0.04, 0.4);
      const sg = c.createLinearGradient(X - r, Y, X + r, Y);   // Nachtseite
      sg.addColorStop(0, 'rgba(0,0,20,0)'); sg.addColorStop(0.55, 'rgba(0,0,20,0.05)'); sg.addColorStop(1, 'rgba(0,0,20,0.75)');
      c.fillStyle = sg; c.fillRect(X - r, Y - r, r * 2, r * 2);
      c.restore();
    }
    if (S.planet) {
      const [px, py, pr] = S.planet, X = px * W, Y = py * hy, r = pr * m;
      c.save(); c.translate(X, Y); c.rotate(-0.35);
      c.strokeStyle = 'rgba(255,200,140,0.55)'; c.lineWidth = r * 0.16; c.beginPath(); c.ellipse(0, 0, r * 1.85, r * 0.42, 0, Math.PI, TAU); c.stroke();
      c.rotate(0.35);
      const og = c.createRadialGradient(-r * 0.35, -r * 0.35, 0, 0, 0, r);
      og.addColorStop(0, '#ffd2a1'); og.addColorStop(0.6, '#e0795a'); og.addColorStop(1, '#6a2a5e');
      c.fillStyle = og; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip(); c.fillStyle = 'rgba(120,40,70,0.25)';
      for (let i = -3; i <= 3; i++) c.fillRect(-r, i * r * 0.26, r * 2, r * 0.08); c.restore();
      c.rotate(-0.35);
      c.strokeStyle = 'rgba(255,214,160,0.8)'; c.lineWidth = r * 0.16; c.beginPath(); c.ellipse(0, 0, r * 1.85, r * 0.42, 0, 0, Math.PI); c.stroke();
      c.strokeStyle = 'rgba(255,240,210,0.5)'; c.lineWidth = r * 0.05; c.beginPath(); c.ellipse(0, 0, r * 1.55, r * 0.33, 0, 0, Math.PI); c.stroke();
      c.restore();
      c.fillStyle = '#9fd7ff'; c.beginPath(); c.arc(W * 0.86, hy * 0.18, r * 0.22, 0, TAU); c.fill();
      c.fillStyle = 'rgba(0,0,30,0.5)'; c.beginPath(); c.arc(W * 0.86 + r * 0.08, hy * 0.18 + r * 0.04, r * 0.2, 0, TAU); c.fill();
      c.fillStyle = '#c4b5fd'; c.beginPath(); c.arc(W * 0.64, hy * 0.62, r * 0.12, 0, TAU); c.fill();
    }
    if (S.overcast) {   // Wolkendecke
      for (let i = 0; i < 26; i++) {
        const x = R() * cw - PADX, y = R() * hy * 0.45 - PADY * 0.5, rr = (0.12 + R() * 0.2) * W;
        const gg = c.createRadialGradient(x, y, 0, x, y, rr);
        gg.addColorStop(0, 'rgba(235,240,245,0.55)'); gg.addColorStop(1, 'rgba(235,240,245,0)');
        c.fillStyle = gg; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
    }
    if (S.water) {   // Wasseroberfläche von unten
      const wg = c.createLinearGradient(0, -PADY, 0, hy * 0.3);
      wg.addColorStop(0, 'rgba(210,255,255,0.75)'); wg.addColorStop(1, 'rgba(210,255,255,0)');
      c.fillStyle = wg; c.fillRect(-PADX, -PADY, cw, hy * 0.3 + PADY);
      c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1.2;
      for (let i = 0; i < 40; i++) {
        const x = R() * cw - PADX, y = -PADY + R() * (hy * 0.22 + PADY), w = 10 + R() * 40;
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y + 4, x + w, y); c.stroke();
      }
    }
    return can;
  }

  function buildClouds(cfg, dpr) {
    const out = [];
    for (let v = 0; v < 3; v++) {
      const w = 220, h = cfg.streak ? 60 : 110, can = makeCanvas(w * dpr, h * dpr), c = can.getContext('2d');
      c.scale(dpr, dpr);
      const R = U.seeded(31 + v * 17);
      if (cfg.streak) {
        for (let i = 0; i < 9; i++) {
          const x = 30 + R() * 160, y = 22 + R() * 18, rx = 30 + R() * 60, ry = 5 + R() * 6;
          c.fillStyle = rgba(cfg.shade, 0.5); c.beginPath(); c.ellipse(x, y + 3, rx, ry, 0, 0, TAU); c.fill();
          c.fillStyle = rgba(cfg.col, 0.75); c.beginPath(); c.ellipse(x, y, rx, ry * 0.8, 0, 0, TAU); c.fill();
        }
      } else {
        const puffs = [];
        const n = 7 + v * 2;
        for (let i = 0; i < n; i++) { const t = i / (n - 1); puffs.push([30 + t * 160 + (R() - 0.5) * 16, 72 - Math.sin(t * Math.PI) * (26 + R() * 14) - R() * 8, 18 + Math.sin(t * Math.PI) * 18 + R() * 8]); }
        c.fillStyle = cfg.shade;
        for (const [x, y, r] of puffs) { c.beginPath(); c.arc(x, y + 6, r, 0, TAU); c.fill(); }
        c.fillRect(30, 70, 160, 14); c.beginPath(); c.arc(30, 77, 7, 0, TAU); c.arc(190, 77, 7, 0, TAU); c.fill();
        c.fillStyle = cfg.col;
        for (const [x, y, r] of puffs) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
        c.fillRect(32, 64, 156, 10);
        c.fillStyle = cfg.night ? 'rgba(255,240,200,0.18)' : 'rgba(255,255,255,0.8)';
        for (const [x, y, r] of puffs) { c.beginPath(); c.arc(x - r * 0.25, y - r * 0.3, r * 0.55, 0, TAU); c.fill(); }
      }
      out.push(can);
    }
    return out;
  }

  // ======================================================================================
  //  HORIZONT-SILHOUETTEN (vorgezeichnet, Parallaxe über camX)
  // ======================================================================================
  // Felsinsel mit Leuchtturm und kleinem Hafenort (Schiffswelt) – andere Silhouette als die Strandinsel
  function drawRockIsland(c, can, L, R, p, cw, base, top) {
    const ix = cw * (0.14 + R() * 0.12), iw = cw * (0.3 + R() * 0.06), peak = 0.62 + R() * 0.1;
    // Felsumriss: flacher Hafen-Sockel links, steile Klippe rechts, zerklüftete Kante
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const k = i / 36;
      let hgt;
      if (k < 0.08) hgt = top * 0.25 * (k / 0.08);
      else if (k < 0.38) hgt = top * (0.25 + 0.05 * Math.sin(k * 30));
      else if (k < peak) hgt = top * (0.25 + 0.95 * Math.pow((k - 0.38) / (peak - 0.38), 0.8));
      else if (k < 0.9) hgt = top * (1.2 - 0.2 * (k - peak) / (0.9 - peak));
      else hgt = top * 1.0 * Math.max(0, (1 - k) / 0.1);   // senkrechte Klippe
      if (k > 0.4 && k < 0.95) hgt += (R() - 0.5) * top * 0.12;
      pts.push([ix + k * iw, base - Math.max(0, hgt)]);
    }
    c.beginPath(); c.moveTo(ix, base + 6); for (const [x, y] of pts) c.lineTo(x, y); c.lineTo(ix + iw, base + 6); c.closePath(); c.fill();
    // Schattenseite der Klippe
    c.fillStyle = 'rgba(20,40,60,0.18)';
    c.beginPath(); c.moveTo(ix + iw * (peak + 0.05), base - top * 1.1); c.lineTo(ix + iw * 0.97, base - top * 0.5); c.lineTo(ix + iw, base + 2); c.lineTo(ix + iw * 0.8, base + 2); c.closePath(); c.fill();
    // Hafenort: kleine Häuser mit Satteldächern auf dem flachen Sockel
    const roof = mix(L.col, '#b8705a', 0.35), wall = mix(L.col, '#f4ecdc', 0.55);
    let hx = ix + iw * 0.1;
    const nh = 4 + Math.floor(R() * 3);
    for (let i = 0; i < nh && hx < ix + iw * 0.4; i++) {
      const w = 5 + R() * 4, h = 4 + R() * 4, gy = base - top * 0.25 + 1;
      c.fillStyle = wall; c.fillRect(hx, gy - h, w, h);
      c.fillStyle = roof; c.beginPath(); c.moveTo(hx - 0.8, gy - h); c.lineTo(hx + w / 2, gy - h - w * 0.45); c.lineTo(hx + w + 0.8, gy - h); c.closePath(); c.fill();
      if (i === 1) { c.fillStyle = wall; c.fillRect(hx + w / 2 - 1, gy - h - w * 0.45 - 6, 2, 7); c.fillStyle = roof; c.beginPath(); c.moveTo(hx + w / 2 - 1.6, gy - h - w * 0.45 - 6); c.lineTo(hx + w / 2, gy - h - w * 0.45 - 10); c.lineTo(hx + w / 2 + 1.6, gy - h - w * 0.45 - 6); c.fill(); }
      hx += w + 0.8 + R() * 2;
    }
    // Hafenmole mit kleinem Leuchtfeuer
    c.fillStyle = L.col; c.fillRect(ix - cw * 0.04, base - 2, cw * 0.05, 2.5);
    c.fillStyle = '#f3f3f3'; c.fillRect(ix - cw * 0.04, base - 6, 2, 4);
    // Leuchtturm auf dem Gipfel
    const lx = ix + iw * peak, ly = Math.min(...pts.filter(q => Math.abs(q[0] - lx) < iw * 0.04).map(q => q[1])) + 1;
    c.fillStyle = '#f3f3f3'; c.beginPath(); c.moveTo(lx - 3, ly); c.lineTo(lx - 2, ly - 18); c.lineTo(lx + 2, ly - 18); c.lineTo(lx + 3, ly); c.fill();
    c.fillStyle = '#e04a3a'; c.fillRect(lx - 2.8, ly - 6, 5.6, 3); c.fillRect(lx - 2.3, ly - 13, 4.6, 3);
    c.fillStyle = '#ffe28a'; c.fillRect(lx - 2, ly - 21, 4, 3);
    c.fillStyle = '#4a5a68'; c.beginPath(); c.moveTo(lx - 2.6, ly - 21); c.lineTo(lx, ly - 24); c.lineTo(lx + 2.6, ly - 21); c.fill();
    const lg = c.createRadialGradient(lx, ly - 19.5, 0, lx, ly - 19.5, 9);
    lg.addColorStop(0, 'rgba(255,240,170,0.55)'); lg.addColorStop(1, 'rgba(255,240,170,0)');
    c.fillStyle = lg; c.fillRect(lx - 9, ly - 29, 18, 18);
    // ferne Inselkette
    c.fillStyle = mix(L.col, p.fog, 0.5);
    const jx = cw * (0.6 + R() * 0.12), jw = cw * (0.2 + R() * 0.06); c.beginPath(); c.moveTo(jx, base);
    for (let i = 0; i <= 24; i++) { const k = i / 24; c.lineTo(jx + k * jw, base - Math.sin(k * Math.PI) * top * (0.45 + 0.25 * Math.sin(k * 7 + L.seed))); }
    c.lineTo(jx + jw, base + 6); c.lineTo(jx, base + 6); c.fill();
    return can;
  }
  function buildLayer(world, rc, L, idx, W, H, hy, dpr) {
    const hh = Math.max(20, L.h * H + 30), cw = W + PADX * 2;
    const can = makeCanvas(cw * dpr, hh * dpr), c = can.getContext('2d');
    c.scale(dpr, dpr);
    const base = hh - 6, R = U.seeded(L.seed * 97 + idx), p = world.palette, top = L.h * H;
    // Verlauf Silhouette → zum Horizont hin heller (Dunst)
    const g = c.createLinearGradient(0, base - top, 0, base + 6);
    g.addColorStop(0, L.col); g.addColorStop(1, mix(L.col, p.fog, 0.45));
    c.fillStyle = g;
    const t = L.t;
    if (t === 'hills' || t === 'island' || t === 'dunes' || t === 'craterrim' || t === 'treeline' || t === 'pines') {
      c.beginPath(); c.moveTo(0, hh);
      if (t === 'island') {
        if (L.light) return drawRockIsland(c, can, L, R, p, cw, base, top);
        // Meer-Horizont mit flacher Sandinsel: unregelmäßiger Umriss aus zwei Kuppen
        const ix = cw * (0.12 + R() * 0.18), iw = cw * (0.32 + R() * 0.08);
        const bumpA = 0.25 + R() * 0.15, bumpB = 0.6 + R() * 0.15, hA = 0.75 + R() * 0.25, hB = 0.45 + R() * 0.3;
        const ihAt = k => {   // Inselhöhe an Stelle k (0..1) in px
          const edge = Math.pow(Math.sin(k * Math.PI), 0.7);
          return top * 0.62 * edge * (0.45 + hA * Math.exp(-Math.pow((k - bumpA) / 0.17, 2)) * 0.55 + hB * Math.exp(-Math.pow((k - bumpB) / 0.14, 2)) * 0.45);
        };
        c.moveTo(ix, base);
        for (let i = 0; i <= 40; i++) { const k = i / 40; c.lineTo(ix + k * iw, base - ihAt(k)); }
        c.lineTo(ix + iw, base + 6); c.lineTo(ix, base + 6); c.fill();
        // heller Sandsaum an der Wasserlinie
        c.fillStyle = mix(L.col, '#f1e3b8', 0.45);
        c.beginPath(); c.moveTo(ix + iw * 0.04, base + 1); c.quadraticCurveTo(ix + iw * 0.5, base - 2.2, ix + iw * 0.96, base + 1); c.lineTo(ix + iw * 0.96, base + 2); c.lineTo(ix + iw * 0.04, base + 2); c.fill();
        // Palmen in zwei Gruppen, je Palme eigene Höhe, Neigung und Abstand
        const n = 3 + Math.floor(R() * 4), nA = Math.max(1, Math.min(n - 1, Math.round(n * (0.4 + R() * 0.25))));
        const palms = [];
        for (let i = 0; i < n; i++) {
          const inA = i < nA, cen = inA ? bumpA : bumpB, j = inA ? i : i - nA, cnt = inA ? nA : n - nA;
          const k = Math.min(0.92, Math.max(0.08, cen + (j - (cnt - 1) / 2) * (0.035 + R() * 0.04) + (R() - 0.5) * 0.03));
          palms.push({ k, hgt: top * 0.58 * (0.75 + R() * 0.5), lean: (R() - 0.5) * 2 * 0.21 + (inA ? -0.06 : 0.06) });
        }
        palms.sort((a, b) => a.hgt - b.hgt);
        const pc = mix(L.col, '#2f6f5a', 0.25);
        c.strokeStyle = pc; c.fillStyle = pc; c.lineCap = 'round';
        for (const pm of palms) {
          const px = ix + iw * pm.k, py = base - ihAt(pm.k) + 1.5, hgt = pm.hgt;
          const tx = px + Math.sin(pm.lean) * hgt, ty = py - Math.cos(pm.lean) * hgt;
          c.lineWidth = 1.6; c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + Math.sin(pm.lean) * hgt * 0.15, py - hgt * 0.55, tx, ty); c.stroke();
          // Wedel als gefüllte, hängende Blätter
          const fr = hgt * (0.5 + R() * 0.15), nf = 5 + Math.floor(R() * 2), rot = (R() - 0.5) * 0.4;
          for (let f = 0; f < nf; f++) {
            const a = -Math.PI + rot + (f + 0.5) * Math.PI / nf, ca = Math.cos(a), aa = Math.abs(ca);
            // seitliche Wedel hängen weit über, mittlere bilden nur einen kurzen Schopf
            const len = fr * (0.6 + 0.4 * aa) * (0.85 + R() * 0.3);
            const ex = tx + ca * len * (0.75 + 0.25 * aa), ey = ty - len * 0.55 * (1 - aa) + len * 0.55 * aa * aa * aa;
            const mx = tx + ca * len * 0.45, my = ty - len * (0.45 - 0.15 * aa), th = Math.max(1.3, fr * 0.14);
            c.beginPath(); c.moveTo(tx, ty); c.quadraticCurveTo(mx, my - th, ex, ey); c.quadraticCurveTo(mx, my + th * 0.6, tx, ty + 0.6); c.fill();
          }
          c.beginPath(); c.arc(tx, ty + 0.6, 1.2, 0, TAU); c.fill();
        }
        c.lineCap = 'butt';
        // zweite, ferne Insel
        c.fillStyle = mix(L.col, p.fog, 0.5);
        const jx = cw * (0.62 + R() * 0.1), jw = cw * (0.16 + R() * 0.08); c.beginPath(); c.moveTo(jx, base);
        for (let i = 0; i <= 20; i++) { const k = i / 20; c.lineTo(jx + k * jw, base - Math.sin(k * Math.PI) * top * (0.35 + 0.1 * Math.sin(k * 5 + L.seed))); }
        c.lineTo(jx + jw, base + 6); c.lineTo(jx, base + 6); c.fill();
        return can;
      }
      const n = t === 'treeline' || t === 'pines' ? 90 : 26;
      for (let i = 0; i <= n; i++) {
        const k = i / n, x = k * cw;
        let y;
        if (t === 'hills') y = base - top * (0.45 + 0.35 * Math.sin(k * 7 + L.seed) + 0.2 * Math.sin(k * 17 + L.seed * 2));
        else if (t === 'dunes') y = base - top * (0.4 + 0.45 * Math.abs(Math.sin(k * 5 + L.seed)) + 0.1 * Math.sin(k * 23));
        else if (t === 'craterrim') y = base - top * (0.3 + 0.5 * Math.abs(Math.sin(k * 4 + L.seed)) * (0.6 + 0.4 * Math.sin(k * 13)) + R() * 0.08);
        else if (t === 'pines') y = base - top * (i % 2 ? 0.25 + R() * 0.2 : 0.7 + R() * 0.3);
        else y = base - top * (0.5 + R() * 0.5);
        if (t === 'treeline') { c.lineTo(x, y + 2); c.quadraticCurveTo(x + cw / n / 2, y - top * 0.2, x + cw / n, y + 2); }
        else c.lineTo(x, y);
      }
      c.lineTo(cw, hh); c.closePath(); c.fill();
      if (t === 'dunes') {   // Licht-/Schattenkanten der Dünen
        c.fillStyle = 'rgba(255,240,210,0.35)';
        for (let i = 0; i < 6; i++) { const x = R() * cw, w = 40 + R() * 60; c.beginPath(); c.moveTo(x, base); c.quadraticCurveTo(x + w * 0.3, base - top * 0.9, x + w, base); c.fill(); }
      }
      return can;
    }
    if (t === 'alps') {
      const pts = [];
      let x = -20;
      while (x < cw + 40) { const w = 30 + R() * 50, hgt = top * (0.45 + R() * 0.55); pts.push([x, base - hgt]); pts.push([x + w * 0.5, base - hgt * (0.3 + R() * 0.3)]); x += w; }
      c.beginPath(); c.moveTo(-20, hh);
      for (const [px, py] of pts) c.lineTo(px, py);
      c.lineTo(cw + 40, hh); c.closePath(); c.fill();
      // Schneekappen + Schattenseite
      for (let i = 0; i < pts.length - 1; i += 2) {
        const [px, py] = pts[i], hgt = base - py;
        if (hgt < top * 0.55) continue;
        const sn = hgt * 0.28;
        c.fillStyle = L.snow; c.beginPath(); c.moveTo(px, py);
        c.lineTo(px - sn * 0.75, py + sn); c.lineTo(px - sn * 0.35, py + sn * 0.8); c.lineTo(px - sn * 0.05, py + sn * 1.1); c.lineTo(px + sn * 0.3, py + sn * 0.75); c.lineTo(px + sn * 0.7, py + sn * 0.95);
        c.closePath(); c.fill();
        c.fillStyle = 'rgba(20,40,80,0.12)'; c.beginPath(); c.moveTo(px, py); c.lineTo(px + hgt * 0.7, base); c.lineTo(px + hgt * 0.2, base); c.closePath(); c.fill();
      }
      return can;
    }
    if (t === 'stadium') {   // gegenüberliegende Tribüne mit Dachbögen + Flutlicht
      c.beginPath(); c.moveTo(0, hh);
      for (let i = 0; i <= 40; i++) { const k = i / 40; c.lineTo(k * cw, base - top * (0.55 + 0.12 * Math.cos(k * TAU * 1.5))); }
      c.lineTo(cw, hh); c.fill();
      c.strokeStyle = L.col; c.lineWidth = 2;
      for (let i = 0; i < 6; i++) { const x = cw * (0.08 + i * 0.17); c.beginPath(); c.moveTo(x, base - top * 0.6); c.lineTo(x, base - top * 1.05); c.stroke(); c.fillStyle = L.col; c.fillRect(x - 6, base - top * 1.12, 12, 6); c.fillStyle = '#ffffff'; for (let k = 0; k < 3; k++) c.fillRect(x - 5 + k * 4, base - top * 1.1, 2, 2); }
      c.fillStyle = 'rgba(255,255,255,0.25)';
      for (let i = 0; i < 160; i++) c.fillRect(R() * cw, base - top * (0.1 + R() * 0.4), 1.5, 1.5);
      return can;
    }
    if (t === 'houses' || t === 'roofs') {
      let x = -10;
      while (x < cw + 10) {
        const w = 14 + R() * 22, hgt = top * (0.35 + R() * 0.45);
        c.fillRect(x, base - hgt, w, hgt + 6);
        if (R() < 0.75) { c.beginPath(); c.moveTo(x - 2, base - hgt); c.lineTo(x + w / 2, base - hgt - w * 0.4); c.lineTo(x + w + 2, base - hgt); c.fill(); }
        if (L.chimneys && R() < 0.6) c.fillRect(x + w * 0.7, base - hgt - w * 0.4, 3, w * 0.35);
        if (L.towers && R() < 0.12) {   // Kirchturm mit Zwiebel
          const tx = x + w / 2; c.fillRect(tx - 3, base - top * 1.3, 6, top * 1.3); c.beginPath(); c.ellipse(tx, base - top * 1.35, 5, 6, 0, 0, TAU); c.fill();
          c.fillRect(tx - 0.6, base - top * 1.6, 1.2, top * 0.25);
        }
        x += w + R() * 4;
      }
      if (t === 'houses') { c.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 70; i++) c.fillRect(R() * cw, base - top * R() * 0.5, 2, 2); }
      return can;
    }
    if (t === 'londonsky') {
      let x = -10;
      while (x < cw + 10) { const w = 10 + R() * 18, hgt = top * (0.2 + R() * 0.3); c.fillRect(x, base - hgt, w, hgt + 6); x += w; }
      // Kuppel (eigene Form)
      const dx = cw * 0.28; c.fillRect(dx - 18, base - top * 0.55, 36, top * 0.55); c.beginPath(); c.ellipse(dx, base - top * 0.55, 15, top * 0.32, 0, Math.PI, TAU); c.fill(); c.fillRect(dx - 2, base - top * 0.95, 4, top * 0.12);
      // Riesenrad
      const wx = cw * 0.68, wr = top * 0.55, wy = base - wr - 4;
      c.strokeStyle = L.col; c.lineWidth = 1.6; c.beginPath(); c.arc(wx, wy, wr, 0, TAU); c.stroke();
      c.lineWidth = 0.8; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr); c.stroke(); c.fillRect(wx + Math.cos(a) * wr - 1.5, wy + Math.sin(a) * wr - 1.5, 3, 3); }
      c.lineWidth = 2; c.beginPath(); c.moveTo(wx - wr * 0.5, base); c.lineTo(wx, wy); c.lineTo(wx + wr * 0.5, base); c.stroke();
      // schlanker Turm + Kräne
      c.fillRect(cw * 0.45, base - top * 0.95, 8, top * 0.95); c.beginPath(); c.moveTo(cw * 0.45, base - top * 0.95); c.lineTo(cw * 0.45 + 4, base - top * 1.2); c.lineTo(cw * 0.45 + 8, base - top * 0.95); c.fill();
      c.fillRect(cw * 0.86, base - top * 0.8, 3, top * 0.8); c.fillRect(cw * 0.86 - 20, base - top * 0.8, 34, 2.5);
      return can;
    }
    if (t === 'skyline' || t === 'glassline' || t === 'station') {
      let x = -10, i = 0;
      const wins = [];
      while (x < cw + 10) {
        const w = (t === 'station' ? 18 : 12) + R() * 20;
        let hgt = top * (0.25 + Math.pow(R(), 1.5) * 0.75);
        if (t === 'station') {
          const y0 = base - hgt * 0.5 - R() * top * 0.3;
          c.fillRect(x, y0, w, hgt * 0.35);
          c.fillRect(x + w / 2 - 1, y0 - top * 0.3, 2, top * 0.3 + hgt * 0.35 + 20);
          if (R() < 0.5) { c.beginPath(); c.arc(x + w / 2, y0, w * 0.35, Math.PI, TAU); c.fill(); }
          wins.push([x + w / 2, y0 - top * 0.3]);
          for (let k = 0; k < 4; k++) wins.push([x + 3 + R() * (w - 6), y0 + 2 + R() * (hgt * 0.3)]);
        } else {
          c.fillRect(x, base - hgt, w, hgt + 6);
          if (t === 'skyline') {
            if (R() < 0.3) { c.fillRect(x + w * 0.2, base - hgt - 6, w * 0.6, 6); if (R() < 0.6) c.fillRect(x + w / 2 - 1, base - hgt - 22, 2, 16); }
            else if (R() < 0.2) { c.beginPath(); c.moveTo(x, base - hgt); c.lineTo(x + w / 2, base - hgt - w * 1.2); c.lineTo(x + w, base - hgt); c.fill(); }
            if (L.lights) for (let k = 0; k < hgt / 6; k++) if (R() < 0.45) wins.push([x + 2 + R() * (w - 4), base - hgt + 3 + R() * (hgt - 3)]);
          } else {
            if (R() < 0.35) { c.beginPath(); c.moveTo(x, base - hgt); c.lineTo(x + w, base - hgt - w * 0.6); c.lineTo(x + w, base - hgt); c.fill(); }
            if (i === 5) { c.beginPath(); c.moveTo(x - 4, base); c.lineTo(x + w / 2 - 2, base - top * 1.6); c.lineTo(x + w / 2, base - top * 2.1); c.lineTo(x + w / 2 + 2, base - top * 1.6); c.lineTo(x + w + 4, base); c.fill(); }
            c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(x + w * 0.65, base - hgt, w * 0.2, hgt); c.fillStyle = g;
          }
        }
        x += w + (t === 'station' ? 12 + R() * 30 : R() * 3); i++;
      }
      if (L.lights) { c.fillStyle = L.lights; for (const [wx, wy] of wins) c.fillRect(wx, wy, 1.6, 1.6); }
      return can;
    }
    if (t === 'castlehill') {
      // Hügel mit Märchenschloss: schlanke Rundtürme mit hohen Kegeldächern, Zinnenmauer, leuchtende Fenster
      const cx = cw * 0.36, hillTop = base - top * 0.42;
      c.beginPath(); c.moveTo(0, hh);
      for (let i = 0; i <= 40; i++) { const k = i / 40; c.lineTo(k * cw, base - top * 0.12 * (0.5 + 0.5 * Math.sin(k * 7 + 1)) - top * 0.34 * Math.exp(-Math.pow((k - 0.36) * 4.2, 2))); }
      c.lineTo(cw, hh); c.fill();
      const wallY = hillTop + top * 0.02, wallH = top * 0.16;
      c.fillRect(cx - 62, wallY - wallH, 124, wallH + 8);
      for (let x = cx - 62; x < cx + 60; x += 7) c.fillRect(x, wallY - wallH - 4, 4, 4);
      const towers = [[-60, 0.34, 9], [-40, 0.5, 8], [-20, 0.72, 10], [0, 0.95, 13], [22, 0.62, 9], [42, 0.46, 8], [60, 0.3, 9]];
      const lights = [];
      for (const [dx, hk, w] of towers) {
        const th = top * hk, x = cx + dx, y0 = wallY - th;
        c.fillRect(x - w / 2, y0, w, th + 2);
        c.beginPath(); c.moveTo(x - w / 2 - 2.5, y0 + 1); c.lineTo(x, y0 - w * 2.3); c.lineTo(x + w / 2 + 2.5, y0 + 1); c.fill();
        c.fillRect(x - 0.6, y0 - w * 2.3 - 6, 1.2, 6);
        c.beginPath(); c.moveTo(x + 0.6, y0 - w * 2.3 - 6); c.lineTo(x + 6, y0 - w * 2.3 - 4.5); c.lineTo(x + 0.6, y0 - w * 2.3 - 3); c.fill();
        for (let k = 0; k < 3; k++) if (R() < 0.75) lights.push([x - 1.1, y0 + 5 + k * th * 0.22]);
      }
      // Tor
      c.fillStyle = mix(L.col, '#000000', 0.3); c.beginPath(); c.moveTo(cx - 7, wallY + 2); c.lineTo(cx - 7, wallY - 8); c.arc(cx, wallY - 8, 7, Math.PI, TAU); c.lineTo(cx + 7, wallY + 2); c.fill();
      c.fillStyle = L.lights; for (const [lx, ly] of lights) { c.fillRect(lx, ly, 2.2, 3.4); }
      for (let k = 0; k < 8; k++) c.fillRect(cx - 55 + R() * 110, wallY - wallH * 0.7 + R() * wallH * 0.4, 2, 2.6);
      return can;
    }
    if (t === 'reef') {
      c.beginPath(); c.moveTo(0, hh);
      for (let i = 0; i <= 50; i++) { const k = i / 50; c.lineTo(k * cw, base - top * (0.3 + 0.5 * Math.abs(Math.sin(k * 5 + L.seed)) + 0.25 * Math.sin(k * 31) * Math.sin(k * 7))); }
      c.lineTo(cw, hh); c.fill();
      if (L.kelp) {
        c.strokeStyle = L.col; c.lineWidth = 2.2; c.lineCap = 'round';
        for (let i = 0; i < 22; i++) { const x = R() * cw, h2 = top * (0.8 + R() * 1.4); c.beginPath(); c.moveTo(x, base); c.bezierCurveTo(x + 6, base - h2 * 0.3, x - 6, base - h2 * 0.6, x + 3, base - h2); c.stroke(); }
      }
      return can;
    }
    return can;
  }

  function buildVoid(world, W, H, hy, dpr) {   // Weltraum unter der Plattform
    const cw = W + PADX * 2, chh = H - hy + PADY;
    const can = makeCanvas(cw * dpr, chh * dpr), c = can.getContext('2d');
    c.scale(dpr, dpr); c.translate(PADX, 0);
    const g = c.createLinearGradient(0, 0, 0, chh);
    g.addColorStop(0, '#1d1450'); g.addColorStop(0.3, '#0c0a2a'); g.addColorStop(1, '#03040e');
    c.fillStyle = g; c.fillRect(-PADX, 0, cw, chh);
    const R = U.seeded(4242);
    for (const [col, bx, by, br] of [['#ff4fd8', 0.15, 0.35, 0.4], ['#2ef2ff', 0.85, 0.5, 0.35]]) {
      const gg = c.createRadialGradient(bx * W, by * chh, 0, bx * W, by * chh, br * W);
      gg.addColorStop(0, rgba(col, 0.2)); gg.addColorStop(1, rgba(col, 0)); c.fillStyle = gg; c.fillRect(-PADX, 0, cw, chh);
    }
    for (let i = 0; i < 260; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + R() * 0.7) + ')'; const r = R() < 0.1 ? 1.2 : 0.6; c.fillRect(R() * cw - PADX, R() * chh, r, r); }
    return can;
  }

  function buildRays(W, H, dpr) {   // Lichtstrahlen-Sprite für Unterwasser
    const can = makeCanvas(80 * dpr, 400 * dpr), c = can.getContext('2d');
    c.scale(dpr, dpr);
    const g = c.createLinearGradient(0, 0, 0, 400);
    g.addColorStop(0, 'rgba(220,255,255,0.55)'); g.addColorStop(0.6, 'rgba(220,255,255,0.12)'); g.addColorStop(1, 'rgba(220,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(30, 0); c.lineTo(50, 0); c.lineTo(80, 400); c.lineTo(0, 400); c.closePath(); c.fill();
    return can;
  }

  // ======================================================================================
  //  STRECKEN-TEXTUREN (je Welt einmal, Weltkoordinaten x ∈ [-XH, XH], z ∈ [0, L) kachelnd)
  // ======================================================================================
  const TPU = 40, XH = 11;
  function buildTexture(world) {
    const rc = RC[world.id], L = rc.L, tw = XH * 2 * TPU, th = L * TPU;
    const can = makeCanvas(tw, th), t = can.getContext('2d');
    t.setTransform(TPU, 0, 0, -TPU, XH * TPU, th);   // Welt (x,z) → Textur; großes z = oben (fern)
    const R = U.seeded(500 + world.index * 31);
    const rr = (a, b) => a + R() * (b - a);
    const box = (x0, x1, z0, z1, col) => { t.fillStyle = col; t.fillRect(x0, z0, x1 - x0, z1 - z0); };
    const wrap = (z, d, cb) => { cb(z); if (z + d > L) cb(z - L); if (z < 0) cb(z + L); };
    const specks = (x0, x1, n, cols, s0, s1) => { for (let i = 0; i < n; i++) { t.fillStyle = cols[i % cols.length]; const s = rr(s0, s1); t.fillRect(rr(x0, x1), R() * L, s, s); } };
    const mirror = cb => { cb(1); cb(-1); };
    const lineZ = (x, w, col) => box(x - w / 2, x + w / 2, 0, L, col);
    const dashes = (x, w, on, per, col, off) => { for (let z = (off || 0); z < L; z += per) wrap(z, on, zz => box(x - w / 2, x + w / 2, zz, zz + on, col)); };
    const cobbles = (x0, x1, cols, mortar, rowD) => {
      box(x0, x1, 0, L, mortar);
      const rows = Math.round(L / rowD), d = L / rows;
      for (let r = 0; r < rows; r++) {
        let x = x0 - R() * 0.4;
        while (x < x1) {
          const w = rr(0.34, 0.58), z = r * d;
          const xa = Math.max(x0, x + 0.035), xb = Math.min(x1, x + w - 0.035);
          if (xb > xa) {
            const col = cols[Math.floor(R() * cols.length)];
            t.fillStyle = col; U.rr(t, xa, z + 0.035, xb - xa, d - 0.07, 0.08); t.fill();
            t.fillStyle = 'rgba(255,255,255,0.13)'; t.fillRect(xa + 0.04, z + d - 0.14, xb - xa - 0.08, 0.06);
            t.fillStyle = 'rgba(0,0,0,0.12)'; t.fillRect(xa + 0.04, z + 0.05, xb - xa - 0.08, 0.05);
          }
          x += w;
        }
      }
    };
    const slabs = (x0, x1, sw, sd, base, cols, seam, stagger) => {
      box(x0, x1, 0, L, seam);
      const rows = Math.round(L / sd), d = L / rows;
      for (let r = 0; r < rows; r++) {
        const off = stagger && r % 2 ? sw / 2 : 0;
        for (let x = x0 - off; x < x1; x += sw) {
          const xa = Math.max(x0, x + 0.03), xb = Math.min(x1, x + sw - 0.03);
          if (xb > xa) box(xa, xb, r * d + 0.03, (r + 1) * d - 0.03, R() < 0.5 ? base : cols[Math.floor(R() * cols.length)]);
        }
      }
    };
    const grass = (x0, x1, a, b, flowers) => {
      box(x0, x1, 0, L, a);
      for (let z = 0; z < L; z += 3) box(x0, x1, z, z + 1.5, b);
      specks(x0, x1, 900, [sh(a, -0.12), sh(a, 0.12)], 0.04, 0.1);
      if (flowers) for (let i = 0; i < 70; i++) { t.fillStyle = flowers[i % flowers.length]; t.beginPath(); t.arc(rr(x0, x1), R() * L, 0.06, 0, TAU); t.fill(); }
    };
    const edgeFade = col => {   // äußere Kante → flache Bodenfarbe (keine Naht)
      for (const sd of [-1, 1]) {
        const g = t.createLinearGradient(sd * (XH - 1.5), 0, sd * XH, 0);
        g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, 1)); t.fillStyle = g;
        t.fillRect(sd > 0 ? XH - 1.5 : -XH, 0, 1.5, L);
      }
    };
    const P = world.palette;
    const extra = { steam: [] };
    switch (world.id) {
      case 'track': {
        grass(-XH, -3.9, '#58a846', '#62b350');
        box(-3.9, 5.4, 0, L, '#c9533b');
        specks(-3.9, 5.4, 9000, ['#b8472f', '#d8644a', '#a8402b', '#cf5a40'], 0.025, 0.06);
        box(-4.0, -3.72, 0, L, '#f1f1ef'); box(-3.72, -3.66, 0, L, '#9c3b2a');
        for (let z = 0; z < L; z += 1) box(-4.0, -3.72, z, z + 0.04, '#c9c9c4');
        for (const x of [-1.2, 1.2, 3.7, 5.3]) lineZ(x, 0.12, '#ffffff');
        for (const z of [2, 8]) { box(-1.2 - 0.06, -1.2 + 0.06, z, z + 0.5, '#ffd23f'); box(1.2 - 0.06, 1.2 + 0.06, z + 3, z + 3.5, '#3b82f6'); }
        for (let z = 0.5; z < L; z += 6) for (const lc of [-2.4, 0, 2.4]) { box(lc - 0.5, lc + 0.5, z, z + 0.08, 'rgba(255,255,255,0.75)'); }
        slabs(5.4, XH, 2, 2, '#cdc8be', ['#c4bfb4', '#d5d0c6'], '#b3ada2');
        edgeFade(P.ground); break;
      }
      case 'school': {
        box(-3.7, 3.7, 0, L, '#5c6169');
        specks(-3.7, 3.7, 7000, ['#4f545b', '#6a6f77', '#53575e', '#737880'], 0.02, 0.06);
        for (let i = 0; i < 3; i++) { t.fillStyle = 'rgba(30,32,36,0.13)'; t.beginPath(); t.ellipse(rr(-2.6, 2.6), rr(1.5, L - 1.5), rr(0.4, 0.7), rr(0.5, 1.0), rr(0, 3), 0, TAU); t.fill(); }
        t.strokeStyle = 'rgba(25,27,30,0.6)'; t.lineWidth = 0.035;
        for (let i = 0; i < 6; i++) { let x = rr(-3.4, 3.4), z = R() * L; t.beginPath(); t.moveTo(x, z); for (let k = 0; k < 5; k++) { x += rr(-0.25, 0.25); z += rr(0.1, 0.35); t.lineTo(x, z); } t.stroke(); }
        dashes(-1.2, 0.13, 3, 6, '#f3f3f0'); dashes(1.2, 0.13, 3, 6, '#f3f3f0');
        lineZ(-3.45, 0.12, '#f3f3f0'); lineZ(3.45, 0.12, '#f3f3f0');
        mirror(sd => { box(sd > 0 ? 3.7 : -3.95, sd > 0 ? 3.95 : -3.7, 0, L, '#bdbab2'); for (let z = 0; z < L; z += 1) box(sd > 0 ? 3.7 : -3.95, sd > 0 ? 3.95 : -3.7, z, z + 0.035, '#8e8b84');
          slabs(sd > 0 ? 3.95 : -7.4, sd > 0 ? 7.4 : -3.95, 0.9, 0.9, '#d9d3c5', ['#d0c9ba', '#e0dacd'], '#b8b1a2', false); });
        // Hüpfkästchen (Kreide)
        t.strokeStyle = 'rgba(255,255,255,0.85)'; t.lineWidth = 0.05;
        const hx = 5.0, hz = 3;
        const sq = (x, z, col) => { t.fillStyle = col; t.fillRect(x, z, 0.62, 0.62); t.strokeRect(x, z, 0.62, 0.62); };
        sq(hx, hz, 'rgba(255,170,200,0.35)'); sq(hx, hz + 0.62, 'rgba(255,230,120,0.35)'); sq(hx - 0.31, hz + 1.24, 'rgba(140,210,255,0.35)'); sq(hx + 0.31, hz + 1.24, 'rgba(140,210,255,0.35)');
        sq(hx, hz + 1.86, 'rgba(170,255,170,0.35)'); sq(hx - 0.31, hz + 2.48, 'rgba(255,170,200,0.35)'); sq(hx + 0.31, hz + 2.48, 'rgba(255,170,200,0.35)');
        t.beginPath(); t.arc(hx + 0.31, hz + 3.5, 0.4, 0, Math.PI); t.stroke();
        // Kreide-Sonne links
        t.strokeStyle = 'rgba(255,225,90,0.8)'; t.beginPath(); t.arc(-5.6, 8, 0.4, 0, TAU); t.stroke();
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; t.beginPath(); t.moveTo(-5.6 + Math.cos(a) * 0.55, 8 + Math.sin(a) * 0.55); t.lineTo(-5.6 + Math.cos(a) * 0.8, 8 + Math.sin(a) * 0.8); t.stroke(); }
        mirror(sd => grass(sd > 0 ? 7.4 : -XH, sd > 0 ? XH : -7.4, '#6bb957', '#74c260', ['#fff6a8', '#ffffff', '#ffb3c8']));
        edgeFade(P.ground); break;
      }
      case 'munich': {
        cobbles(-3.7, 3.7, ['#9a948c', '#8c867e', '#a8a297', '#827d76', '#978d80', '#a39a8b'], '#5d5953', 0.42);
        for (const x of [-1.2, 1.2]) { box(x - 0.16, x + 0.16, 0, L, '#e4dfd3'); for (let z = 0; z < L; z += 0.9) box(x - 0.16, x + 0.16, z, z + 0.03, '#b7b1a5'); }
        for (const lc of [-2.4, 0, 2.4]) for (const r of [-0.72, 0.72]) { lineZ(lc + r, 0.14, '#3d3a36'); lineZ(lc + r - 0.025, 0.06, '#dfe3e8'); lineZ(lc + r - 0.04, 0.02, '#ffffff'); }
        mirror(sd => { box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, 0, L, '#d6d0c3'); for (let z = 0; z < L; z += 1.2) box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, z, z + 0.035, '#a9a397');
          slabs(sd > 0 ? 3.98 : -7.2, sd > 0 ? 7.2 : -3.98, 1.2, 0.8, '#cdc6b7', ['#c4bcab', '#d6cfc1', '#bfb7a6'], '#a8a091', true);
          grass(sd > 0 ? 7.2 : -XH, sd > 0 ? XH : -7.2, '#68b453', '#71bd5c', ['#ff6b6b', '#ffd23f', '#ffffff', '#c084fc']); });
        edgeFade(P.ground); break;
      }
      case 'london': {
        box(-3.7, 3.7, 0, L, '#4b4f55');
        specks(-3.7, 3.7, 7000, ['#43464c', '#575b61', '#3f4247', '#61656b'], 0.02, 0.05);
        dashes(-1.2, 0.13, 2, 4, '#f0f0ec'); dashes(1.2, 0.13, 2, 4, '#f0f0ec');
        mirror(sd => { for (const o of [3.28, 3.46]) lineZ(sd * o, 0.09, '#f2c230'); });
        for (let z = 1; z < L; z += 6) for (const lc of [-2.4, 2.4]) { box(lc - 0.3, lc + 0.3, z, z + 0.08, 'rgba(255,255,255,0.6)'); }
        mirror(sd => { box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, 0, L, '#a3a09a'); for (let z = 0; z < L; z += 0.8) box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, z, z + 0.035, '#7e7b75');
          slabs(sd > 0 ? 3.98 : -XH, sd > 0 ? XH : -3.98, 1.5, 1.5, '#aca89f', ['#a39f96', '#b5b1a8', '#9e9a91'], '#8a867f', false); });
        edgeFade('#a9a59c'); break;
      }
      case 'newyork': {
        box(-3.7, 3.7, 0, L, '#3f4247');
        specks(-3.7, 3.7, 7000, ['#383a3f', '#4a4d52', '#34363a', '#53565b'], 0.02, 0.05);
        for (let i = 0; i < 4; i++) { t.fillStyle = 'rgba(20,20,22,0.1)'; t.beginPath(); t.ellipse(rr(-2.8, 2.8), rr(1.5, L - 1.5), rr(0.4, 0.8), rr(0.5, 1.1), rr(0, 3), 0, TAU); t.fill(); }
        t.strokeStyle = 'rgba(15,15,16,0.7)'; t.lineWidth = 0.05;
        for (let i = 0; i < 5; i++) { let x = rr(-3.4, 3.4), z = R() * L; t.beginPath(); t.moveTo(x, z); for (let k = 0; k < 6; k++) { x += rr(-0.4, 0.4); z += rr(0.2, 0.5); t.lineTo(x, z); } t.stroke(); }
        dashes(-1.2, 0.13, 3, 6, '#f2f2ee'); dashes(1.2, 0.13, 3, 6, '#f2f2ee');
        lineZ(-3.5, 0.08, '#ffd23f'); lineZ(-3.34, 0.08, '#ffd23f'); lineZ(3.45, 0.12, '#f2f2ee');
        for (const [mx, mz] of [[0, 4], [-2.4, 10]]) {
          t.fillStyle = '#26272a'; t.beginPath(); t.arc(mx, mz, 0.48, 0, TAU); t.fill();
          t.fillStyle = '#55524d'; t.beginPath(); t.arc(mx, mz, 0.42, 0, TAU); t.fill();
          t.strokeStyle = '#35342f'; t.lineWidth = 0.035; for (let k = -3; k <= 3; k++) { t.beginPath(); t.moveTo(mx - 0.4, mz + k * 0.1); t.lineTo(mx + 0.4, mz + k * 0.1); t.stroke(); t.beginPath(); t.moveTo(mx + k * 0.1, mz - 0.4); t.lineTo(mx + k * 0.1, mz + 0.4); t.stroke(); }
          extra.steam.push([mx, mz]);
        }
        mirror(sd => { box(sd > 0 ? 3.7 : -4.0, sd > 0 ? 4.0 : -3.7, 0, L, '#a8a6a0'); lineZ(sd * 3.72, 0.05, '#7b7c80');
          slabs(sd > 0 ? 4.0 : -XH, sd > 0 ? XH : -4.0, 1.5, 1.5, '#b9b5ac', ['#b1ada4', '#c2beb5', '#aaa69d'], '#94908a', false); });
        for (let i = 0; i < 40; i++) { t.fillStyle = 'rgba(40,40,40,0.25)'; t.beginPath(); t.arc(rr(4.2, 9) * (R() < 0.5 ? -1 : 1), R() * L, 0.05, 0, TAU); t.fill(); }
        edgeFade('#b5b1a8'); break;
      }
      case 'beach': {
        box(-XH, XH, 0, L, '#efd8a2');
        t.lineWidth = 0.05;
        for (let z = 0; z < L; z += 0.32) { t.strokeStyle = (Math.round(z / 0.32) % 2) ? 'rgba(255,248,225,0.55)' : 'rgba(200,165,100,0.28)'; t.beginPath(); for (let x = -XH; x <= XH; x += 0.5) { const zz = z + Math.sin(x * 0.9 + z * 2) * 0.08; if (x === -XH) t.moveTo(x, zz); else t.lineTo(x, zz); } t.stroke(); }
        specks(-XH, XH, 3000, ['#e2c78c', '#f7e6bd', '#d9bd85'], 0.025, 0.06);
        for (let i = 0; i < 14; i++) { const x = rr(-6, 9), z = R() * L; for (let k = 0; k < 4; k++) { t.fillStyle = 'rgba(190,150,90,0.4)'; t.beginPath(); t.ellipse(x + (k % 2 ? 0.18 : -0.18), z + k * 0.55, 0.08, 0.14, 0, 0, TAU); t.fill(); } }
        for (let i = 0; i < 60; i++) { t.fillStyle = ['#ffffff', '#ffd1dc', '#ffe8c2'][i % 3]; t.beginPath(); t.arc(rr(-7, 10), R() * L, rr(0.04, 0.08), 0, TAU); t.fill(); }
        for (const x of [-3.7, -1.2, 1.2, 3.7]) { lineZ(x, 0.2, '#2e86de'); lineZ(x, 0.11, '#ffffff'); }
        // nasser Sand → Meer (links transparent)
        let g = t.createLinearGradient(-4.5, 0, -7.2, 0); g.addColorStop(0, 'rgba(205,175,120,0)'); g.addColorStop(1, 'rgba(195,160,105,0.85)'); t.fillStyle = g; t.fillRect(-7.2, 0, 2.7, L);
        t.globalCompositeOperation = 'destination-out';
        g = t.createLinearGradient(-7.4, 0, -8.6, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); t.fillStyle = g; t.fillRect(-8.6, 0, 1.2, L);
        t.fillStyle = '#000'; t.fillRect(-XH, 0, XH - 8.6, L);
        t.globalCompositeOperation = 'source-over';
        // Grasbüschel rechts
        t.strokeStyle = '#7fae55'; t.lineWidth = 0.05;
        for (let i = 0; i < 50; i++) { const x = rr(7.5, 10.5), z = R() * L; for (let k = -2; k <= 2; k++) { t.beginPath(); t.moveTo(x, z); t.lineTo(x + k * 0.08, z + 0.25); t.stroke(); } }
        break;
      }
      case 'ship': {
        // Teakdeck (Planken längs)
        box(-9.25, 9.25, 0, L, '#4d331f');
        for (let x = -9.25; x < 9.25; x += 0.3) {
          let z = -R() * 4;
          while (z < L) {
            const len = rr(2.5, 5), col = mix('#b37b4b', R() < 0.5 ? '#c99360' : '#9b6639', R() * 0.5);
            wrap(z, len, zz => box(x + 0.02, x + 0.28, zz + 0.03, zz + len - 0.03, col));
            z += len;
          }
        }
        t.strokeStyle = 'rgba(80,45,20,0.18)'; t.lineWidth = 0.02;
        for (let i = 0; i < 260; i++) { const x = Math.floor(rr(-9.2, 9.2) / 0.3) * 0.3 + rr(0.06, 0.24), z = R() * L; t.beginPath(); t.moveTo(x, z); t.lineTo(x + rr(-0.03, 0.03), z + rr(0.5, 1.5)); t.stroke(); }
        // blaue Joggingbahn
        box(-3.75, 3.75, 0, L, '#2f6fb3');
        specks(-3.75, 3.75, 6000, ['#2a64a3', '#3679bf', '#28609c'], 0.025, 0.05);
        for (const x of [-3.62, -1.2, 1.2, 3.62]) lineZ(x, 0.12, '#ffffff');
        for (let z = 1; z < L; z += 4) for (const lc of [-2.4, 0, 2.4]) { t.fillStyle = 'rgba(255,255,255,0.55)'; t.beginPath(); t.moveTo(lc - 0.3, z); t.lineTo(lc, z + 0.45); t.lineTo(lc + 0.3, z); t.lineTo(lc + 0.3, z + 0.12); t.lineTo(lc, z + 0.57); t.lineTo(lc - 0.3, z + 0.12); t.closePath(); t.fill(); }
        mirror(sd => { box(sd > 0 ? 3.75 : -3.9, sd > 0 ? 3.9 : -3.75, 0, L, '#e9edf0'); box(sd > 0 ? 8.95 : -9.25, sd > 0 ? 9.25 : -8.95, 0, L, '#eef2f5'); for (let z = 0; z < L; z += 2) box(sd > 0 ? 8.95 : -9.25, sd > 0 ? 9.25 : -8.95, z, z + 0.05, '#c3ccd4'); });
        break;
      }
      case 'dubai': {
        box(-3.7, 3.7, 0, L, '#3b4048');
        specks(-3.7, 3.7, 4000, ['#353a42', '#434851', '#3f444c'], 0.02, 0.05);
        for (let i = 0; i < 140; i++) { t.fillStyle = 'rgba(255,240,200,0.35)'; t.fillRect(rr(-3.6, 3.6), R() * L, 0.03, 0.03); }
        for (const x of [-1.2, 1.2]) { lineZ(x, 0.2, '#8f6d23'); lineZ(x, 0.13, '#e9b949'); lineZ(x - 0.03, 0.03, '#fff1b8'); }
        lineZ(-3.45, 0.12, '#ffffff'); lineZ(3.45, 0.12, '#ffffff');
        mirror(sd => {
          box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, 0, L, '#ece5d6');
          const x0 = sd > 0 ? 3.98 : -8, x1 = sd > 0 ? 8 : -3.98;
          box(x0, x1, 0, L, '#eadcc0');
          for (let z = 0; z < L; z += 1.2) for (let x = x0; x < x1 - 0.1; x += 1.2) {
            const cx = x + 0.6, cz = z + 0.6;
            t.strokeStyle = '#d4c19c'; t.lineWidth = 0.03; t.strokeRect(x, z, 1.2, 1.2);
            for (const rot of [0, Math.PI / 4]) { t.save(); t.translate(cx, cz); t.rotate(rot); t.fillStyle = '#c79a4a'; t.fillRect(-0.32, -0.32, 0.64, 0.64); t.restore(); }
            t.fillStyle = '#2c8f9c'; t.beginPath(); t.arc(cx, cz, 0.17, 0, TAU); t.fill();
            t.fillStyle = '#f4ead6'; t.beginPath(); t.arc(cx, cz, 0.07, 0, TAU); t.fill();
          }
          box(sd > 0 ? 8 : -XH, sd > 0 ? XH : -8, 0, L, '#e6c58b');
        });
        t.strokeStyle = 'rgba(190,150,90,0.35)'; t.lineWidth = 0.04;
        for (let z = 0; z < L; z += 0.45) for (const sd of [-1, 1]) { t.beginPath(); for (let x = 8; x <= XH; x += 0.3) { const zz = z + Math.sin(x * 1.3 + z) * 0.1; if (x === 8) t.moveTo(sd * x, zz); else t.lineTo(sd * x, zz); } t.stroke(); }
        edgeFade(P.ground); break;
      }
      case 'underwater': {
        box(-XH, XH, 0, L, '#b5a877');
        box(-3.9, 3.9, 0, L, '#d4c28c');
        t.lineWidth = 0.06;
        for (let z = 0; z < L; z += 0.4) { t.strokeStyle = (Math.round(z / 0.4) % 2) ? 'rgba(255,250,220,0.35)' : 'rgba(120,110,70,0.25)'; t.beginPath(); for (let x = -XH; x <= XH; x += 0.5) { const zz = z + Math.sin(x * 1.1 + z * 1.7) * 0.1; if (x === -XH) t.moveTo(x, zz); else t.lineTo(x, zz); } t.stroke(); }
        specks(-XH, XH, 2500, ['#a99c6c', '#e2d4a2', '#9b8f62'], 0.03, 0.07);
        for (let i = 0; i < 90; i++) { const x = rr(-XH, XH); if (Math.abs(x) < 3.9) continue; t.fillStyle = ['#8d8c86', '#a3a29b', '#7a786f'][i % 3]; t.beginPath(); t.ellipse(x, R() * L, rr(0.08, 0.2), rr(0.06, 0.14), 0, 0, TAU); t.fill(); }
        for (let i = 0; i < 40; i++) { t.fillStyle = ['#fff2f5', '#ffd6c9', '#f5f0e0'][i % 3]; t.beginPath(); t.arc(rr(-XH, XH), R() * L, 0.06, 0, TAU); t.fill(); }
        t.strokeStyle = '#3e9a74'; t.lineWidth = 0.05;
        for (let i = 0; i < 60; i++) { const x = rr(4.3, 10.5) * (R() < 0.5 ? -1 : 1), z = R() * L; for (let k = -2; k <= 2; k++) { t.beginPath(); t.moveTo(x, z); t.lineTo(x + k * 0.07, z + 0.3); t.stroke(); } }
        for (const x of [-1.2, 1.2]) { lineZ(x, 0.3, 'rgba(200,250,255,0.22)'); for (let z = 0.25; z < L; z += 0.5) { t.fillStyle = 'rgba(160,240,255,0.5)'; t.beginPath(); t.arc(x, z, 0.12, 0, TAU); t.fill(); t.fillStyle = '#f2feff'; t.beginPath(); t.arc(x, z, 0.075, 0, TAU); t.fill(); } }
        for (const x of [-3.75, 3.75]) for (let z = 0.3; z < L; z += 0.6) { t.fillStyle = '#7f7a6a'; t.beginPath(); t.ellipse(x, z - 0.03, 0.17, 0.13, 0, 0, TAU); t.fill(); t.fillStyle = '#ece6d6'; t.beginPath(); t.ellipse(x, z, 0.15, 0.12, 0, 0, TAU); t.fill(); }
        edgeFade('#a89c6e'); break;
      }
      case 'castle': {
        cobbles(-3.7, 3.7, ['#6d6684', '#625c78', '#787090', '#5a546e', '#716a86'], '#3a364c', 0.42);
        for (const x of [-1.2, 1.2]) {
          lineZ(x, 0.32, 'rgba(255,216,107,0.12)');
          for (let z = 0.3; z < L; z += 0.6) { t.fillStyle = 'rgba(255,216,107,0.35)'; t.beginPath(); t.moveTo(x, z - 0.2); t.lineTo(x + 0.14, z); t.lineTo(x, z + 0.2); t.lineTo(x - 0.14, z); t.fill(); t.fillStyle = '#ffe9a6'; t.beginPath(); t.moveTo(x, z - 0.12); t.lineTo(x + 0.07, z); t.lineTo(x, z + 0.12); t.lineTo(x - 0.07, z); t.fill(); }
        }
        mirror(sd => { box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, 0, L, '#a99fc4'); lineZ(sd * 3.84, 0.04, '#d8cff0'); for (let z = 0; z < L; z += 1) box(sd > 0 ? 3.7 : -3.98, sd > 0 ? 3.98 : -3.7, z, z + 0.04, '#6f6790');
          const x0 = sd > 0 ? 3.98 : -6.8, x1 = sd > 0 ? 6.8 : -3.98; box(x0, x1, 0, L, '#2c2940');
          for (let z = 0; z < L;) { const d = Math.min(rr(0.6, 1.1), L - z); let x = x0; while (x < x1) { const w = rr(0.6, 1.2), xx = x; t.fillStyle = ['#4a4560', '#524c6a', '#433e58'][Math.floor(R() * 3)]; U.rr(t, xx + 0.04, z + 0.04, Math.min(w, x1 - xx) - 0.08, d - 0.08, 0.1); t.fill(); x += w; } z += d; }
          grass(sd > 0 ? 6.8 : -XH, sd > 0 ? XH : -6.8, '#2b4636', '#2f4c3a', ['#7ff7ff', '#ff9ff3', '#fff2a8']); });
        edgeFade(P.ground); break;
      }
      case 'moon': {
        box(-XH, XH, 0, L, '#8e8e93'); box(-4.2, 4.2, 0, L, '#a9a9ad');
        specks(-XH, XH, 12000, ['#9a9a9f', '#b8b8bc', '#838388', '#c4c4c8'], 0.02, 0.07);
        for (let i = 0; i < 26; i++) {
          const x = rr(-XH + 1, XH - 1), r = rr(0.12, Math.abs(x) < 4 ? 0.35 : 0.7), z = rr(r * 1.2, L - r * 1.2);
          t.fillStyle = 'rgba(255,255,255,0.22)'; t.beginPath(); t.arc(x, z + r * 0.12, r * 1.1, 0, TAU); t.fill();
          t.fillStyle = 'rgba(60,60,66,0.35)'; t.beginPath(); t.arc(x, z, r, 0, TAU); t.fill();
          t.fillStyle = 'rgba(140,140,146,0.6)'; t.beginPath(); t.arc(x, z - r * 0.15, r * 0.75, 0, TAU); t.fill();
        }
        for (const lc of [-2.4, 0, 2.4]) for (const o of [-0.55, 0.55]) { lineZ(lc + o, 0.24, 'rgba(110,110,116,0.45)'); for (let z = 0; z < L; z += 0.2) { t.fillStyle = 'rgba(80,80,86,0.4)'; t.fillRect(lc + o - 0.11, z, 0.22, 0.06); } }
        for (let i = 0; i < 10; i++) { const x = rr(-9, 9), z = rr(0, L - 2.2); for (let k = 0; k < 4; k++) { t.fillStyle = 'rgba(70,70,76,0.45)'; U.rr(t, x + (k % 2 ? 0.15 : -0.15) - 0.07, z + k * 0.5, 0.14, 0.24, 0.05); t.fill(); } }
        dashes(-1.2, 0.12, 1, 2, '#f4f4f4'); dashes(1.2, 0.12, 1, 2, '#f4f4f4');
        dashes(-3.7, 0.16, 1.4, 2, '#ff9f2e'); dashes(3.7, 0.16, 1.4, 2, '#ff9f2e');
        edgeFade(P.ground); break;
      }
      case 'space': {
        box(-6.4, 6.4, 0, L, '#141829');
        for (let z = 0; z < L; z += 1.5) for (let x = -6.3; x < 6.3; x += 1.575) {
          const road = Math.abs(x + 0.78) < 3.7;
          const base = road ? (R() < 0.5 ? '#262c48' : '#2a3150') : (R() < 0.5 ? '#343b5c' : '#3a4266');
          box(x + 0.03, x + 1.545, z + 0.03, z + 1.47, base);
          box(x + 0.03, x + 1.545, z + 1.38, z + 1.47, sh(base, 0.18)); box(x + 0.03, x + 0.1, z + 0.03, z + 1.47, sh(base, 0.1));
          box(x + 1.47, x + 1.545, z + 0.03, z + 1.47, sh(base, -0.25));
          t.fillStyle = '#5a6488'; for (const [rx, rz] of [[0.15, 0.15], [1.42, 0.15], [0.15, 1.3], [1.42, 1.3]]) { t.beginPath(); t.arc(x + rx, z + rz, 0.04, 0, TAU); t.fill(); }
          if (!road && R() < 0.25) for (let k = 0; k < 5; k++) box(x + 0.35, x + 1.2, z + 0.4 + k * 0.15, z + 0.46 + k * 0.15, '#1a1f36');
        }
        mirror(sd => { const a = sd > 0 ? 4.0 : -4.45, b = sd > 0 ? 4.45 : -4.0; box(a, b, 0, L, '#1b1b22');
          t.save(); t.beginPath(); t.rect(a, 0, b - a, L); t.clip(); t.fillStyle = '#f2c230'; for (let z = -1; z < L + 1; z += 0.5) { t.beginPath(); t.moveTo(a, z); t.lineTo(a, z + 0.25); t.lineTo(b, z + 0.5); t.lineTo(b, z + 0.25); t.fill(); } t.restore();
          box(sd > 0 ? 6.15 : -6.45, sd > 0 ? 6.45 : -6.15, 0, L, '#8a93b8'); lineZ(sd * 6.3, 0.05, '#cdd5f2'); });
        const neon = (x, col) => { lineZ(x, 0.5, rgba(col, 0.12)); lineZ(x, 0.26, rgba(col, 0.3)); lineZ(x, 0.13, col); lineZ(x, 0.05, '#ffffff'); };
        neon(-1.2, '#2ef2ff'); neon(1.2, '#2ef2ff'); neon(-3.75, '#ff4fd8'); neon(3.75, '#ff4fd8');
        break;
      }
    }
    // Mip-Stufen: Höhe halbiert je Stufe (anisotrop), Breite jede 2. Stufe ab Stufe 2
    const levels = [{ can, w: tw, h: th, tpu: TPU }];
    let prev = levels[0], k = 1;
    while (prev.h > 2) {
      const w = k >= 2 && k % 2 === 0 ? Math.max(32, Math.round(prev.w / 2)) : prev.w, h = Math.max(1, Math.round(prev.h / 2));
      const cv = makeCanvas(w, h), x = cv.getContext('2d');
      x.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in x) x.imageSmoothingQuality = 'high';
      x.drawImage(prev.can, 0, 0, prev.w, prev.h, 0, 0, w, h);
      prev = { can: cv, w, h, tpu: h / L }; levels.push(prev); k++;
    }
    const tex = { levels, L, extra };
    if (world.id === 'underwater') tex.caustic = buildCaustics(L);
    return tex;
  }

  function buildCaustics(L) {   // helles Lichtnetz (Voronoi-Kanten), kachelnd
    const T = 4, P = 48, R = U.seeded(99), pts = [];
    for (let i = 0; i < 14; i++) pts.push([R() * P, R() * P]);
    const tile = makeCanvas(P, P), x = tile.getContext('2d'), img = x.createImageData(P, P);
    for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) {
      let d1 = 1e9, d2 = 1e9;
      for (const [qx, qy] of pts) for (let ox = -P; ox <= P; ox += P) for (let oy = -P; oy <= P; oy += P) {
        const dx = px - qx - ox, dy = py - qy - oy, d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const v = Math.exp(-(d2 - d1) * 0.55), i = (py * P + px) * 4;
      img.data[i] = 220; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = Math.round(255 * v);
    }
    x.putImageData(img, 0, 0);
    const tpu = P / T, tw = XH * 2 * tpu, th = L * tpu, can = makeCanvas(tw, th), c = can.getContext('2d');
    c.fillStyle = c.createPattern(tile, 'repeat'); c.fillRect(0, 0, tw, th);
    return { can, w: tw, h: th, tpu };
  }

  // ---- perspektivische Zeilen-Texturierung der Strecke ----
  function drawRows(c, view, tex, dist) {
    const K = (view.camH + view.camY) * view.F, hy = view.hy, F = view.F, L = tex.L, lv = tex.levels;
    const bottom = view.H + 24, x0 = -XH, ww = XH * 2, nL = lv.length - 1;
    // Ab dieser Tiefe liegt der Texturrand links/rechts außerhalb des Bildes: dort dürfen die Zeilen höher sein
    // (die Textur ändert sich pro Pixel kaum) → deutlich weniger drawImage-Aufrufe ohne Treppenkanten am Rand
    const edgeOut = view.cx * K / ((XH - Math.abs(view.camX)) * F) + 2;
    let Y = bottom;
    while (Y > hy + 0.6) {
      const dy = Y - hy, rowH = dy > edgeOut ? (dy > 380 ? 5 : dy > 260 ? 4 : 3) : dy > 210 ? 2 : 1;
      const Y0 = Math.max(hy + 0.5, Y - rowH);
      const zN = K / dy - CAM, zF = K / (Y0 - hy) - CAM;
      const s = F / ((zN + zF) * 0.5 + CAM), dz = zF - zN;
      let li = 0, vt = dz * TPU;
      while (vt > 1.6 && li < nL) { vt *= 0.5; li++; }
      const l = lv[li];
      let wz = (zF + dist) % L; if (wz < 0) wz += L;
      let sy = (L - wz) * l.tpu, shh = dz * l.tpu;
      if (shh < 0.5) shh = 0.5; if (shh > l.h) shh = l.h;
      if (sy + shh > l.h) sy = l.h - shh;
      c.drawImage(l.can, 0, sy, l.w, shh, view.cx + (x0 - view.camX) * s, Y0, ww * s, Y - Y0 + 0.75);
      Y = Y0;
    }
  }
  function drawCaustics(c, view, ca, dist, t) {
    const K = (view.camH + view.camY) * view.F, hy = view.hy, F = view.F, L = ca.h / ca.tpu;
    const prevOp = c.globalCompositeOperation, ga = c.globalAlpha;
    c.globalCompositeOperation = 'lighter';
    const off = t * 0.35, ox = Math.sin(t * 0.7) * 0.4;
    for (let Y = Math.round(view.H + 20); Y > hy + 40;) {
      const dy = Y - hy, rowH = dy > 250 ? 3 : 2, Y0 = Y - rowH;
      const zN = K / dy - CAM, zF = K / (Y0 - hy) - CAM, s = F / ((zN + zF) * 0.5 + CAM);
      if (zF > 55) break;
      c.globalAlpha = 0.28 * U.clamp(1 - zF / 55, 0, 1);
      let wz = (zF + dist + off) % L; if (wz < 0) wz += L;
      let sy = (L - wz) * ca.tpu, shh = Math.max(0.6, (zF - zN) * ca.tpu);
      if (sy + shh > ca.h) sy = ca.h - shh;
      c.drawImage(ca.can, 0, sy, ca.w, shh, view.cx + (-XH + ox - view.camX) * s, Y0, XH * 2 * s, rowH);
      Y = Y0;
    }
    c.globalCompositeOperation = prevOp; c.globalAlpha = ga;
  }

  // ======================================================================================
  //  HINTERGRUND
  // ======================================================================================
  function drawBackground(c, view, world, env) {
    world = typeof world === 'string' ? (WORLDS_BY_ID[world] || WORLDS[0]) : (world || WORLDS[0]); env = env || {};
    const K = getCache(c, view, world), rc = K.rc, t = env.t || 0, dist = env.dist || 0;
    setView(view); fogFor(world);
    const W = view.W, H = view.H, hy = view.hy, camX = view.camX;
    if (!TEX[world.id]) TEX[world.id] = buildTexture(world);
    const tex = TEX[world.id];
    // Himmel
    c.drawImage(K.sky, -PADX - camX * 2, -PADY, W + PADX * 2, hy + PADY + 4);
    if (rc.sky.stars) {   // funkelnde Sterne
      const R = U.seeded(55 + world.index);
      c.fillStyle = '#ffffff';
      for (let i = 0; i < 22; i++) {
        const x = R() * W, y = R() * hy * 0.85, ph = R() * 10, sp = 1.5 + R() * 2, r = 1 + R() * 1.2, a = 0.5 + 0.5 * Math.sin(t * sp + ph);
        if (a < 0.15) continue;
        c.globalAlpha = a;
        c.fillRect(x - r * 2, y - 0.4, r * 4, 0.8); c.fillRect(x - 0.4, y - r * 2, 0.8, r * 4);
        c.beginPath(); c.arc(x, y, r * 0.6, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
    }
    if (K.clouds) {
      const cfg = rc.sky.clouds, span = W + 300;
      for (const cp of K.cloudPos) {
        const sc = (0.35 + cp.d * 0.7) * Math.max(0.8, W / 420) * (cfg.big ? 1.4 : 1);
        const cw = 220 * sc, chh = (cfg.streak ? 60 : 110) * sc;
        let x = (cp.x * span + t * (3 + cp.d * 7) + dist * 0.02 * cp.d) % span; x -= 150;
        x -= camX * (1 + cp.d * 3);
        c.globalAlpha = 0.65 + cp.d * 0.35;
        c.drawImage(K.clouds[cp.spr], x - cw / 2, cp.y * hy - chh * 0.65, cw, chh);
      }
      c.globalAlpha = 1;
    }
    if (rc.sky.gulls) drawGulls(c, W, hy, t, camX);
    if (rc.sky.water) {   // Oberfläche schimmert
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.5;
      for (let i = 0; i < 9; i++) { const y = 8 + i * hy * 0.035, x = ((i * 97 + t * 18 * (i % 2 ? 1 : -1)) % (W + 120) + W + 120) % (W + 120) - 60; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 25, y + 5 + Math.sin(t * 2 + i) * 3, x + 60, y); c.stroke(); }
    }
    // Horizont-Silhouetten (fern → nah)
    for (let i = 0; i < K.layers.length; i++) {
      const lay = K.layers[i], cfg = rc.horizon[i], lh = Math.max(20, cfg.h * H + 30);
      c.drawImage(lay, -PADX - camX * (3 + i * 5), hy - lh + 6, W + PADX * 2, lh);
    }
    if (rc.sky.water) drawFishFar(c, W, hy, t);
    if (rc.sky.boat) drawBoat(c, W, hy, t, camX);
    // Boden
    if (rc.voidGround) c.drawImage(K.voidCan, -PADX - camX * 4, hy, W + PADX * 2, H - hy + PADY);
    else { c.fillStyle = K.seaGrad || K.groundGrad; c.fillRect(-PADX, hy, W + PADX * 2, H - hy + PADY); }
    if (rc.sea || rc.seaLeft) drawSea(c, rc, t, dist);
    if (rc.seaLeft) {   // Land rechts außerhalb der Textur
      c.fillStyle = K.groundGrad; c.beginPath();
      const sN = sOf(-3), sF = sOf(2000);
      c.moveTo(pX(XH - 0.05, sF), hy); c.lineTo(W + PADX, hy); c.lineTo(W + PADX, H + PADY); c.lineTo(pX(XH - 0.05, sN), pY(0, sN)); c.closePath(); c.fill();
    }
    drawRows(c, view, tex, dist);
    // lebendige Strecken-Details
    if (tex.caustic) drawCaustics(c, view, tex.caustic, dist, t);
    if (world.id === 'newyork') drawSteam(c, tex, dist, t);
    if (world.id === 'space') drawNeonPulses(c, dist, t);
    if (world.id === 'ship') drawShipRail(c, dist);
    if (rc.seaLeft) drawFoam(c, dist, t);
    // Nebel am Horizont
    c.fillStyle = K.fogGrad; c.fillRect(-PADX, K.fogY0, W + PADX * 2, K.fogY1 - K.fogY0);
    if (world.id === 'underwater') drawRays(c, K, W, H, t);
  }

  function drawGulls(c, W, hy, t, camX) {
    c.strokeStyle = '#3b4a5a'; c.lineWidth = 1.6; c.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const x = ((i * 131 + t * (14 + i * 3)) % (W + 80)) - 40 - camX * 4, y = hy * (0.22 + i * 0.09) + Math.sin(t * 0.8 + i) * 6, s = 5 + i, f = Math.sin(t * 7 + i * 2) * 0.6;
      c.beginPath(); c.moveTo(x - s, y - s * f * 0.6); c.quadraticCurveTo(x - s * 0.4, y - s * 0.5, x, y); c.quadraticCurveTo(x + s * 0.4, y - s * 0.5, x + s, y - s * f * 0.6); c.stroke();
    }
    c.lineCap = 'butt';
  }
  function drawBoat(c, W, hy, t, camX) {   // Segelboot am Horizont (links über dem Meer)
    const x = ((t * 4) % (W * 0.5 + 60)) - 30 - camX * 3, y = hy + 2 + Math.sin(t * 1.5) * 0.6;
    c.fillStyle = '#2b4a6e'; c.beginPath(); c.moveTo(x - 9, y - 3); c.lineTo(x + 9, y - 3); c.lineTo(x + 6, y); c.lineTo(x - 6, y); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x, y - 22); c.lineTo(x + 9, y - 5); c.fill();
    c.fillStyle = '#ff7b54'; c.beginPath(); c.moveTo(x - 1, y - 5); c.lineTo(x - 1, y - 18); c.lineTo(x - 8, y - 5); c.fill();
  }
  function drawFishFar(c, W, hy, t) {   // ferner Fischschwarm
    c.fillStyle = 'rgba(20,70,120,0.55)';
    c.beginPath();
    for (let i = 0; i < 18; i++) {
      const bx = ((t * 12 + i * 9) % (W + 200)) - 100, x = bx + Math.sin(i * 1.7) * 30, y = hy * 0.55 + Math.sin(i * 2.3) * 18 + Math.sin(t * 1.5 + i) * 3;
      ell(c, x, y, 4, 1.8); c.moveTo(x - 3, y); c.lineTo(x - 7, y - 2.5); c.lineTo(x - 7, y + 2.5); c.closePath();
    }
    c.fill();
  }
  function drawSea(c, rc, t, dist) {
    // Glitzern auf dem Meer (Ebene y = 0, beim Schiff tiefer)
    const yS = rc.sea ? -7 : 0, xL = rc.sea ? 9.4 : 8.4;
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 70; i++) {
      const k = (i * 0.6180339) % 1, side = rc.sea ? (i % 2 ? 1 : -1) : -1;
      const x = side * (xL + 0.5 + ((i * 7.31) % 1) * 30), zz = ((k * 140 - dist * (rc.sea ? 1 : 0) - t * 2) % 140 + 140) % 140 - 5;
      const s = sOf(zz); if (s < 1.2) continue;
      const a = 0.5 + 0.5 * Math.sin(t * 2.5 + i * 1.3); if (a < 0.2) continue;
      const X = pX(x, s), Y = pY(yS, s), w = s * (0.6 + a * 0.8);
      c.globalAlpha = a * 0.7; c.fillRect(X - w, Y, w * 2, Math.max(0.8, s * 0.06));
    }
    c.globalAlpha = 1;
  }
  function foamX(z, base, amp, ph) { return base + Math.sin(z * 0.45 + ph) * amp + Math.sin(z * 0.13 - ph * 0.5) * amp * 0.6; }
  function drawFoam(c, dist, t) {   // Brandung an der Wasserkante
    const zMin = -3, zMax = 110;
    for (let layer = 1; layer >= 0; layer--) {
      const base = -7.95 - layer * 0.9, amp = 0.35 + layer * 0.3, ph = t * (1.2 + layer * 0.4) + layer * 2;
      c.fillStyle = layer ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.85)';
      c.beginPath();
      let first = true;
      for (let z = zMin; z <= zMax; z += z < 20 ? 0.8 : 3) {
        const s = sOf(z), X = pX(foamX(z + dist, base, amp, ph), s), Y = pY(0, s);
        if (first) { c.moveTo(X, Y); first = false; } else c.lineTo(X, Y);
      }
      for (let z = zMax; z >= zMin; z -= z < 20 ? 0.8 : 3) { const s = sOf(z); c.lineTo(pX(foamX(z + dist, base, amp, ph) - 0.35, s), pY(0, s)); }
      c.closePath(); c.fill();
    }
  }
  function drawSteam(c, tex, dist, t) {
    const L = tex.L;
    for (const [mx, mz] of tex.extra.steam) {
      for (let k = Math.floor((dist - 4) / L); k * L + mz - dist < 70; k++) {
        const z = k * L + mz - dist; if (z < -3) continue;
        const s = sOf(z), X = pX(mx, s), Y = pY(0, s);
        for (let i = 0; i < 5; i++) {
          const ph = (t * 0.6 + i / 5) % 1, r = s * (0.4 + ph * 1.2);
          glow(c, X + Math.sin(t * 1.3 + i * 2) * s * 0.3 * ph, Y - s * ph * 2.6, r, '#f4eee8', 0.55 * (1 - ph));
        }
      }
    }
  }
  function drawNeonPulses(c, dist, t) {
    const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter';
    const L = [[-1.2, 'rgba(120,250,255,0.9)'], [1.2, 'rgba(120,250,255,0.9)'], [-3.75, 'rgba(255,120,230,0.9)'], [3.75, 'rgba(255,120,230,0.9)']];
    for (let j = 0; j < 4; j++) {
      const x = L[j][0]; c.fillStyle = L[j][1]; c.beginPath();
      for (let i = 0; i < 4; i++) {
        const z = ((i * 22 + j * 5 - t * 26 - dist * 0.3) % 88 + 88) % 88 - 3;
        qY(c, x - 0.09, x + 0.09, 0.01, z, z + 3.2);
      }
      c.fill();
    }
    c.globalCompositeOperation = op;
  }
  function drawShipRail(c, dist) {
    for (const sd of [-1, 1]) {
      const x = sd * 9.15, zN = -3, zF = FAR;
      c.fillStyle = 'rgba(190,225,245,0.28)'; c.beginPath(); qX(c, x, 0.12, 1.0, zN, zF); c.fill();
      c.fillStyle = '#f4f7fa'; c.beginPath(); qX(c, x, 1.0, 1.14, zN, zF); c.fill();
      c.fillStyle = '#c9d3dc'; c.beginPath(); qX(c, x, 0.05, 0.13, zN, zF); c.fill();
      c.fillStyle = '#dfe6ec'; c.beginPath();
      const step = 2, off = ((-dist) % step + step) % step;
      for (let z = zN + off; z < 70; z += step) { const s = sOf(z), X = pX(x, s), w = Math.max(1, s * 0.07); c.rect(X - w / 2, pY(1.0, s), w, s * 1.0); }
      c.fill();
    }
  }
  function drawRays(c, K, W, H, t) {
    const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const x = W * (i / 5) + Math.sin(t * 0.25 + i * 1.7) * W * 0.08 - W * 0.1, a = 0.35 + 0.25 * Math.sin(t * 0.6 + i * 2.1);
      c.globalAlpha = a; c.save(); c.translate(x, -20); c.rotate(-0.22 + Math.sin(t * 0.2 + i) * 0.05);
      c.drawImage(K.rays, -W * 0.08, 0, W * (0.16 + (i % 3) * 0.06), H * 0.95); c.restore();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = op;
  }

  // Optionale Vordergrund-Effekte (Bildschirm-Raum) – die Engine darf das nach allem anderen aufrufen.
  function drawOverlay(c, view, world, env) {
    if (typeof world === 'string') world = WORLDS_BY_ID[world];
    if (!world) return; env = env || {};
    const W = view.W, H = view.H, t = env.t || 0;
    if (world.id === 'underwater') {
      if (CACHE && CACHE.id === world.id) {
        if (!CACHE.ovl) { const gg = c.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, 'rgba(0,60,110,0)'); gg.addColorStop(0.6, 'rgba(0,60,110,0.06)'); gg.addColorStop(1, 'rgba(0,40,90,0.22)'); CACHE.ovl = gg; }
        c.fillStyle = CACHE.ovl; c.fillRect(0, 0, W, H);
      }
      c.strokeStyle = 'rgba(230,255,255,0.55)'; c.lineWidth = 1.2;
      for (let i = 0; i < 16; i++) {
        const k = ((t * (0.08 + (i % 4) * 0.03) + i * 0.137) % 1), x = ((i * 0.618) % 1) * W + Math.sin(t * 2 + i) * 6, y = H * (1 - k), r = 2 + (i % 4) * 1.5;
        c.globalAlpha = Math.min(1, (1 - k) * 2) * 0.8; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      }
      c.globalAlpha = 1;
    } else if (world.id === 'castle') {
      for (let i = 0; i < 14; i++) {
        const x = ((i * 0.618 + Math.sin(t * 0.3 + i) * 0.05) % 1) * W, y = H * (0.25 + ((i * 0.381) % 1) * 0.6) + Math.sin(t * 1.3 + i * 2) * 14, a = 0.4 + 0.4 * Math.sin(t * 3 + i * 1.7);
        glow(c, x, y, 7, i % 3 ? '#ffe9a6' : '#c9b8ff', a);
      }
    }
  }

  // ======================================================================================
  //  SZENERIE – Grundbausteine
  // ======================================================================================
  const ZCLIP = -2.6;
  let GA = 1, LS = -1, NIGHT = false, TT = 0;   // Grund-Alpha des Items, Lichtseite, Nacht, Zeit
  let BX = 0, BY = 0, BS = 1;
  function bp(x, y, z) { const s = sOf(z); BS = s; BX = pX(x, s); BY = pY(y, s); }
  function A(a) { return GA * a; }

  // Quader an Seite sd: Innenkante xi (>0), Tiefe dep, Höhe y0..y1, z von zN..zF
  function cube(c, sd, xi, dep, y0, y1, zN, zF, cWall, cFront, cTop) {
    const xa = sd * xi, xb = sd * (xi + dep), zn = zN < ZCLIP ? ZCLIP : zN;
    if (zF <= zn) return;
    if (cTop && VCH > y1) { c.beginPath(); qY(c, xa, xb, y1, zn, zF); fillPath(c, F(cTop)); }
    c.beginPath(); qX(c, xa, y0, y1, zn, zF); fillPath(c, F(cWall));
    if (zN >= ZCLIP && cFront) { c.beginPath(); qZ(c, xa, xb, y0, y1, zN); fillPath(c, F(cFront)); }
  }
  // Wandfarbe je nach Licht: Innenwand der Seite sd ist beleuchtet, wenn das Licht von der Gegenseite kommt
  function wallCol(col, sd) { return LS === -sd ? col : sh(col, -0.16); }
  function frontCol(col) { return sh(col, -0.1); }
  function topCol(col) { return sh(col, 0.12); }

  // Fenster auf einer Seitenwand (Ebene x): Spalten entlang z, Reihen ys
  // o = { glass, lit, litP (0..100), frame, refl, seed, sill }
  function winX(c, x, zS, zE, ys, wh, dz, ww, o) {
    const n = Math.max(1, Math.floor((zE - zS - 0.6) / dz)), start = zS + (zE - zS - (n - 1) * dz - ww) / 2;
    const sNear = sOf(Math.max(zS, ZCLIP));
    if (sNear * wh < 1.6) return;
    const det = o.frame && sOf(Math.max(start, ZCLIP)) * ww > 7;
    let kFar = FB >= 7 ? 0 : n;   // ab hier zu schmal (oder zu neblig) für Einzelfenster → Streifen
    if (kFar) for (let k = 0; k < n; k++) { const z1 = start + k * dz + ww; if (z1 >= ZCLIP && sOf(z1) * ww < 2.4) { kFar = k; break; } }
    if (kFar < n) {
      const zA = Math.max(start + kFar * dz, ZCLIP), zB = start + (n - 1) * dz + ww, sA = sOf(zA);
      if (sA * wh >= 1.1) {
        const sB = sOf(zB); c.beginPath(); for (const y of ys) { if (pY(y, sB) < -4) break; qX(c, x, y, y + wh, zA, zB); }
        fillPath(c, F(o.litP ? mixM(o.glass, o.lit, o.litP / 140) : o.glass));
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      let col;
      if (pass === 0) { if (!det) continue; col = o.frame; }
      else if (pass === 1) col = o.glass; else if (pass === 2) { if (!o.litP) continue; col = o.lit; } else { if (!o.refl || !det) continue; col = o.refl; }
      c.beginPath();
      for (let k = 0; k < n; k++) {
        const z0 = start + k * dz, z1 = z0 + ww;
        if (z1 < ZCLIP) continue;
        if (k >= kFar) break;
        const s1 = sOf(z1), Xf = pX(x, s1);
        if (Xf < -12 || Xf > VW + 12) continue;   // ganze Spalte seitlich außerhalb
        for (let r = 0; r < ys.length; r++) {
          const y = ys[r];
          if (pY(y, s1) < -4) break;   // diese und alle höheren Reihen liegen über dem Bildrand
          if (pass === 0) { const f = 0.09; qX(c, x, y - f, y + wh + f, Math.max(z0 - f, ZCLIP), z1 + f); continue; }
          const lit = o.litP && (hashInt(o.seed, k, r) % 100) < o.litP;
          if (pass === 1 && lit) continue;
          if (pass === 2 && !lit) continue;
          if (pass === 3) { if (lit) continue; qX(c, x, y + wh * 0.55, y + wh, Math.max(z0, ZCLIP), z0 + ww * 0.45); continue; }
          qX(c, x, y, y + wh, Math.max(z0, ZCLIP), z1);
        }
      }
      fillPath(c, F(col));
    }
    if (o.sill && det) {
      c.beginPath();
      for (let k = 0; k < n; k++) { const z0 = start + k * dz; if (z0 + ww < ZCLIP) continue; if (sOf(z0 + ww) * wh < 4) break; for (const y of ys) qX(c, x, y - 0.14, y - 0.02, Math.max(z0 - 0.12, ZCLIP), z0 + ww + 0.12); }
      fillPath(c, F(o.sill));
    }
  }
  // Fenster auf einer Front (Ebene z), Spalten entlang x
  function winZ(c, xa, xb, z, ys, wh, dx, ww, o) {
    if (z < ZCLIP) return;
    const s = sOf(z); if (s * wh < 1.6) return;
    const lo = Math.min(xa, xb), hi = Math.max(xa, xb), n = Math.max(1, Math.floor((hi - lo - 0.5) / dx)), start = lo + (hi - lo - (n - 1) * dx - ww) / 2;
    const det = o.frame && s * ww > 7;
    ys = ys.filter(y => pY(y, s) > -4);   // Reihen über dem Bildrand weglassen
    if (!ys.length) return;
    if (s * ww < 2.4 || FB >= 7) {   // fern: eine Fensterreihe = ein Streifen
      c.beginPath(); for (const y of ys) qZ(c, start, start + (n - 1) * dx + ww, y, y + wh, z);
      fillPath(c, F(o.litP ? mixM(o.glass, o.lit, o.litP / 140) : o.glass)); return;
    }
    if (det) { c.beginPath(); for (let k = 0; k < n; k++) for (const y of ys) qZ(c, start + k * dx - 0.09, start + k * dx + ww + 0.09, y - 0.09, y + wh + 0.09, z); fillPath(c, F(o.frame)); }
    c.beginPath(); for (let k = 0; k < n; k++) for (let r = 0; r < ys.length; r++) { if (o.litP && hashInt(o.seed + 7, k, r) % 100 < o.litP) continue; qZ(c, start + k * dx, start + k * dx + ww, ys[r], ys[r] + wh, z); } fillPath(c, F(o.glass));
    if (o.litP) { c.beginPath(); for (let k = 0; k < n; k++) for (let r = 0; r < ys.length; r++) { if (!(hashInt(o.seed + 7, k, r) % 100 < o.litP)) continue; qZ(c, start + k * dx, start + k * dx + ww, ys[r], ys[r] + wh, z); } fillPath(c, F(o.lit)); }
    if (o.refl && det) { c.beginPath(); for (let k = 0; k < n; k++) for (const y of ys) qZ(c, start + k * dx, start + k * dx + ww * 0.4, y + wh * 0.5, y + wh, z); fillPath(c, F(o.refl)); }
  }
  function floors(y0, fh, n) { const a = []; for (let i = 0; i < n; i++) a.push(y0 + i * fh); return a; }
  // Satteldach längs (First parallel zur Strecke)
  function roofLong(c, sd, xi, dep, h, rh, zN, zF, col) {
    const xa = sd * xi, xb = sd * (xi + dep), xr = sd * (xi + dep / 2), zn = Math.max(zN, ZCLIP);
    const s0 = sOf(zn), s1 = sOf(zF);
    c.beginPath(); c.moveTo(pX(xa, s0), pY(h, s0)); c.lineTo(pX(xa, s1), pY(h, s1)); c.lineTo(pX(xr, s1), pY(h + rh, s1)); c.lineTo(pX(xr, s0), pY(h + rh, s0)); c.closePath();
    fillPath(c, F(LS === -sd ? sh(col, 0.08) : sh(col, -0.08)));
    if (zN >= ZCLIP) { const s = sOf(zN); c.beginPath(); c.moveTo(pX(xa, s), pY(h, s)); c.lineTo(pX(xb, s), pY(h, s)); c.lineTo(pX(xr, s), pY(h + rh, s)); c.closePath(); fillPath(c, F(sh(col, -0.2))); }
    // Ziegelreihen
    if (s0 * rh > 14) { c.strokeStyle = F(sh(col, -0.25)); c.lineWidth = Math.max(0.6, s0 * 0.03); c.beginPath(); for (let k = 1; k < 4; k++) { const f = k / 4; c.moveTo(pX(xa + (xr - xa) * f, s0), pY(h + rh * f, s0)); c.lineTo(pX(xa + (xr - xa) * f, s1), pY(h + rh * f, s1)); } c.stroke(); }
  }
  // Giebel zur Straße (First quer): Innenwand bekommt Dreiecksgiebel, vordere Dachfläche sichtbar
  function roofCross(c, sd, xi, dep, h, rh, zN, zF, wallC, roofC) {
    const xa = sd * xi, xb = sd * (xi + dep), zm = (zN + zF) / 2;
    if (zF < ZCLIP) return;
    const sa = sOf(Math.max(zN, ZCLIP)), sb = sOf(zF), sm = sOf(Math.max(zm, ZCLIP));
    c.beginPath(); c.moveTo(pX(xa, sa), pY(h, sa)); c.lineTo(pX(xa, sb), pY(h, sb)); c.lineTo(pX(xa, sm), pY(h + rh, sm)); c.closePath(); fillPath(c, F(wallC));
    if (zm > ZCLIP) {   // vordere Dachfläche (zur Kamera geneigt)
      const zn = Math.max(zN - 0.3, ZCLIP), s0 = sOf(zn), ov = 0.3;
      c.beginPath(); c.moveTo(pX(xa - sd * ov, s0), pY(h - 0.1, s0)); c.lineTo(pX(xb, s0), pY(h - 0.1, s0)); c.lineTo(pX(xb, sm), pY(h + rh + 0.15, sm)); c.lineTo(pX(xa - sd * ov, sm), pY(h + rh + 0.15, sm)); c.closePath(); fillPath(c, F(roofC));
    }
    // Ortgang (Dachkante am Giebel)
    c.strokeStyle = F(sh(roofC, -0.25)); c.lineWidth = Math.max(1, sa * 0.12); c.lineCap = 'round';
    c.beginPath(); c.moveTo(pX(xa - sd * 0.3, sa), pY(h - 0.1, sa)); c.lineTo(pX(xa - sd * 0.3, sm), pY(h + rh + 0.15, sm)); c.lineTo(pX(xa - sd * 0.3, sb), pY(h - 0.1, sb)); c.stroke(); c.lineCap = 'butt';
  }
  // Tür auf der Seitenwand
  function doorX(c, x, z0, w, hgt, col, frameC) {
    if (z0 + w < ZCLIP) return;
    if (frameC) { c.beginPath(); qX(c, x, 0, hgt + 0.15, Math.max(z0 - 0.15, ZCLIP), z0 + w + 0.15); fillPath(c, F(frameC)); }
    c.beginPath(); qX(c, x, 0, hgt, Math.max(z0, ZCLIP), z0 + w); fillPath(c, F(col));
  }
  // Text auf Seitenwand (vereinfachte Perspektive: gestauchte Schrift in der Wandmitte)
  const _tw = new Map();
  function textW(c, text) {   // Breite bei 100 px (900er Schnitt), gecacht
    let v = _tw.get(text);
    if (v === undefined) { const f = c.font; c.font = '900 100px system-ui, "Segoe UI", Roboto, sans-serif'; v = c.measureText(text).width; c.font = f; _tw.set(text, v); }
    return v;
  }
  function signX(c, x, zc, y, w, h, text, bg, fg) {
    if (zc - w / 2 < ZCLIP) return;
    const s = sOf(zc); if (s * h < 6) return;
    c.beginPath(); qX(c, x, y - h / 2, y + h / 2, zc - w / 2, zc + w / 2); fillPath(c, F(bg));
    const s0 = sOf(zc - w / 2), s1 = sOf(zc + w / 2), X0 = pX(x, s0), X1 = pX(x, s1), Y = pY(y, s);
    const fs = h * s * 0.62; if (fs < 5) return;
    const spr = textSprite(text, fg), sw = Math.abs(X1 - X0) * 0.9, th = fs * 1.25, tw = Math.min(sw, spr.width / spr.height * th * Math.abs(X1 - X0) / (w * s));
    c.drawImage(spr, (X0 + X1) / 2 - tw / 2, Y - th / 2, tw, th);
  }
  const _ts = new Map();
  function textSprite(text, col) {   // Schrift einmal rendern (64 px hoch), dann skaliert zeichnen
    const key = text + col; let k = _ts.get(key);
    if (k) return k;
    const m = makeCanvas(10, 10).getContext('2d'); m.font = '900 52px system-ui, "Segoe UI", Roboto, sans-serif';
    const w = Math.ceil(m.measureText(text).width) + 8;
    k = makeCanvas(w, 64); const x = k.getContext('2d');
    x.font = '900 52px system-ui, "Segoe UI", Roboto, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = col; x.fillText(text, w / 2, 34);
    _ts.set(key, k); return k;
  }
  function signZ(c, xc, z, y, w, h, text, bg, fg) {
    if (z < ZCLIP) return;
    const s = sOf(z); if (s * h < 6) return;
    const X = pX(xc, s), Y = pY(y, s);
    c.fillStyle = F(bg); U.rr(c, X - w * s / 2, Y - h * s / 2, w * s, h * s, h * s * 0.2); c.fill();
    const fs = h * s * 0.62; if (fs < 5) return;
    const spr = textSprite(text, fg), th = fs * 1.25, tw = Math.min(w * s * 0.88, spr.width / spr.height * th);
    c.drawImage(spr, X - tw / 2, Y - th / 2, tw, th);
  }

  // ---- Sprite-Bausteine (Billboards, Fußpunkt X,Y, u = Pixel/Einheit) ----
  const CROWN = [[0, 0, 1], [-0.62, 0.28, 0.72], [0.62, 0.22, 0.74], [-0.3, -0.5, 0.7], [0.34, -0.44, 0.64], [0, 0.42, 0.78], [-0.8, -0.1, 0.5], [0.82, -0.12, 0.5]];
  function tree(c, X, Y, u, h, r, trunk, leaf, seed, flowers) {
    const sway = Math.sin(TT * 1.1 + seed) * 0.05 * u * h * 0.3;
    c.fillStyle = 'rgba(0,0,0,' + 0.18 + ')'; c.beginPath(); ell(c, X + LS * -u * 0.3, Y, u * r * 0.9, u * r * 0.25); c.fill();
    c.fillStyle = F(trunk); c.beginPath(); c.moveTo(X - u * 0.17, Y); c.lineTo(X - u * 0.09, Y - u * h * 0.62); c.lineTo(X + u * 0.09, Y - u * h * 0.62); c.lineTo(X + u * 0.17, Y); c.fill();
    const cx = X + sway, cy = Y - u * h * 0.66, R = u * r;
    if (R < 4) { c.fillStyle = F(leaf[1]); c.beginPath(); circ(c, cx, cy, R); c.fill(); return; }
    if (R > 10) { c.strokeStyle = F(trunk); c.lineWidth = u * 0.1; c.beginPath(); c.moveTo(X, Y - u * h * 0.45); c.lineTo(cx - R * 0.5, cy + R * 0.1); c.moveTo(X, Y - u * h * 0.5); c.lineTo(cx + R * 0.45, cy); c.stroke(); }
    c.fillStyle = F(leaf[0]); c.beginPath(); for (const [dx, dy, k] of CROWN) circ(c, cx + dx * R + R * 0.08, cy + dy * R + R * 0.14, R * k * 0.62); c.fill();
    c.fillStyle = F(leaf[1]); c.beginPath(); for (const [dx, dy, k] of CROWN) circ(c, cx + dx * R, cy + dy * R, R * k * 0.56); c.fill();
    c.fillStyle = F(leaf[2]); c.beginPath(); for (const [dx, dy, k] of CROWN) if (dy < 0.3) circ(c, cx + dx * R + LS * R * 0.1, cy + dy * R - R * 0.14, R * k * 0.3); c.fill();
    if (flowers && R > 8) { c.fillStyle = F(flowers); c.beginPath(); for (let i = 0; i < 14; i++) { const a = i * 2.4 + seed, rr2 = R * (0.3 + ((i * 37) % 10) / 16); const fx = cx + Math.cos(a) * rr2, fy = cy + Math.sin(a) * rr2 * 0.8; c.moveTo(fx, fy - R * 0.07); c.lineTo(fx + R * 0.025, fy + R * 0.02); c.lineTo(fx - R * 0.025, fy + R * 0.02); c.closePath(); } c.fill(); }
  }
  function palm(c, X, Y, u, h, lean, seed, cols) {
    const sway = Math.sin(TT * 1.2 + seed) * 0.12;
    const tx = X + lean * u * h * 0.35, ty = Y - u * h;
    if (u < 22) { c.fillStyle = 'rgba(0,0,0,0.13)'; c.beginPath(); ell(c, X + lean * u * 0.8, Y, u * 1.4, u * 0.35); c.fill(); }
    // Stamm mit Ringen
    const n = 9;
    c.fillStyle = F(cols ? cols[0] : '#9a6b3f');
    c.beginPath();
    for (let i = 0; i <= n; i++) { const k = i / n, x = X + lean * u * h * 0.35 * k * k, y = Y - u * h * k, w = u * (0.22 - 0.08 * k); if (i === 0) c.moveTo(x - w, y); else c.lineTo(x - w, y); }
    for (let i = n; i >= 0; i--) { const k = i / n, x = X + lean * u * h * 0.35 * k * k, y = Y - u * h * k, w = u * (0.22 - 0.08 * k); c.lineTo(x + w, y); }
    c.fill();
    if (u > 6) { c.strokeStyle = F(cols ? cols[1] : '#7a5130'); c.lineWidth = Math.max(0.8, u * 0.05); c.beginPath(); for (let i = 1; i < n; i++) { const k = i / n, x = X + lean * u * h * 0.35 * k * k, y = Y - u * h * k, w = u * (0.22 - 0.08 * k); c.moveTo(x - w, y); c.lineTo(x + w, y + u * 0.06); } c.stroke(); }
    // Wedel
    const fr = u * h * 0.32;
    for (let pass = 0; pass < 2; pass++) {
      c.fillStyle = F(pass ? '#3fae4a' : '#23803a');
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        if ((i % 2) !== pass) continue;
        const a = -Math.PI / 2 + (i - 3.5) * 0.48 + sway * (1 + (i % 3) * 0.3), droop = 0.45 + Math.abs(i - 3.5) * 0.12;
        const ex = tx + Math.cos(a) * fr * 1.1, ey = ty + Math.sin(a) * fr * 0.35 + fr * droop;
        const mx = tx + Math.cos(a) * fr * 0.6, my = ty + Math.sin(a) * fr * 0.55 - fr * 0.1;
        const nx = -Math.sin(a) * fr * 0.13, ny = Math.cos(a) * fr * 0.13;
        c.moveTo(tx, ty); c.quadraticCurveTo(mx + nx, my + ny, ex, ey); c.quadraticCurveTo(mx - nx, my - ny, tx, ty);
      }
      c.fill();
    }
    if (u > 5) { c.fillStyle = F('#6b4423'); c.beginPath(); circ(c, tx - u * 0.12, ty + u * 0.15, u * 0.15); circ(c, tx + u * 0.14, ty + u * 0.12, u * 0.14); circ(c, tx, ty + u * 0.28, u * 0.14); c.fill(); }
  }
  function flag(c, X, Y, w, h, cols, seed, dir) {   // Fahne an Mast-Spitze (X,Y), weht in Richtung dir
    const n = 8;
    for (let b = 0; b < cols.length; b++) {
      c.fillStyle = F(cols[b]); c.beginPath();
      const y0 = Y + h * b / cols.length, y1 = Y + h * (b + 1) / cols.length;
      for (let i = 0; i <= n; i++) { const k = i / n, x = X + dir * w * k, wv = Math.sin(TT * 5 + seed - k * 4) * h * 0.12 * k; if (i === 0) c.moveTo(x, y0 + wv); else c.lineTo(x, y0 + wv); }
      for (let i = n; i >= 0; i--) { const k = i / n, x = X + dir * w * k, wv = Math.sin(TT * 5 + seed - k * 4) * h * 0.12 * k; c.lineTo(x, y1 + wv); }
      c.fill();
    }
  }
  function pole(c, X, Y, u, h, w, col) { c.fillStyle = F(col); c.fillRect(X - u * w / 2, Y - u * h, u * w, u * h); }
  const SPECT = ['', '#e63946', '#3b82f6', '#ffd23f', '#2bb673', '#f97316', '#ffffff', '#f1c7a0', '#c98c5e', '#8a5a3c', '#f5d6b8'];
  function person(c, X, Y, u, body, head, phase, arms) {   // kleine Figur (Zuschauer, Gäste)
    const b = Math.max(0, Math.sin(TT * 7 + phase)) * u * 0.12;
    c.fillStyle = F(body); U.rr(c, X - u * 0.24, Y - u * 0.95 - b, u * 0.48, u * 0.7, u * 0.18); c.fill();
    c.fillStyle = F(head); c.beginPath(); circ(c, X, Y - u * 1.12 - b, u * 0.2); c.fill();
    if (arms && u > 5) { const a = Math.sin(TT * 9 + phase) * 0.5; c.strokeStyle = F(body); c.lineWidth = u * 0.12; c.lineCap = 'round'; c.beginPath(); c.moveTo(X - u * 0.2, Y - u * 0.85 - b); c.lineTo(X - u * (0.35 + a * 0.1), Y - u * 1.45 - b); c.moveTo(X + u * 0.2, Y - u * 0.85 - b); c.lineTo(X + u * (0.35 - a * 0.1), Y - u * 1.45 - b); c.stroke(); c.lineCap = 'butt'; }
  }
  // Zylinder-Schattierung (Sprite je Farbe)
  const _cyl = new Map();
  function cylSprite(col) {
    let s = _cyl.get(col); if (s) return s;
    s = makeCanvas(64, 1); const x = s.getContext('2d'), g = x.createLinearGradient(0, 0, 64, 0);
    const lit = LS < 0;
    g.addColorStop(0, sh(col, lit ? -0.05 : -0.35)); g.addColorStop(lit ? 0.3 : 0.7, sh(col, 0.18)); g.addColorStop(0.5, col); g.addColorStop(1, sh(col, lit ? -0.38 : -0.05));
    x.fillStyle = g; x.fillRect(0, 0, 64, 1); _cyl.set(col, s); return s;
  }
  function cyl(c, X, Ytop, w, h, col) { if (w < 0.5 || h < 0.5) return; c.drawImage(cylSprite(F(col)), X - w / 2, Ytop, w, h); }
  function lampGlow(c, X, Y, r, col, a) { if (!NIGHT) return; const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; glow(c, X, Y, r, col, (a || 0.8) * GA); c.globalCompositeOperation = op; }
  // Auto/Fahrzeug als Quader (längs zur Strecke), mit Rädern und Fenstern
  function car(c, sd, xi, zc, len, w, h, body, glassC, roofC, extra) {
    const z0 = zc - len / 2, z1 = zc + len / 2;
    if (z1 < ZCLIP) return;
    const xa = sd * xi, xb = sd * (xi + w);
    groundShadow(c, sd * (xi + w / 2), zc, w * 0.7, len * 0.55, 0.25);
    cube(c, sd, xi, w, 0.25, h * 0.55, z0, z1, wallCol(body, sd), frontCol(body), topCol(body));
    // Kabine
    const ci = xi + 0.12, cw = w - 0.24, cz0 = z0 + len * 0.22, cz1 = z1 - len * 0.18;
    cube(c, sd, ci, cw, h * 0.55, h, cz0, cz1, wallCol(roofC || body, sd), frontCol(roofC || body), topCol(roofC || body));
    c.beginPath(); qX(c, sd * ci, h * 0.6, h * 0.94, Math.max(cz0 + 0.15, ZCLIP), cz1 - 0.15); fillPath(c, F(glassC));
    if (cz0 >= ZCLIP) { c.beginPath(); qZ(c, sd * (ci + 0.1), sd * (ci + cw - 0.1), h * 0.6, h * 0.94, cz0); fillPath(c, F(sh(glassC, 0.15))); }
    // Räder
    const s0 = sOf(Math.max(z0 + len * 0.18, ZCLIP)), s1 = sOf(z1 - len * 0.18);
    c.fillStyle = F('#1d1f22'); c.beginPath(); circ(c, pX(xa, s0), pY(0.3, s0), s0 * 0.32); circ(c, pX(xa, s1), pY(0.3, s1), s1 * 0.32); c.fill();
    if (s0 > 8) { c.fillStyle = F('#b8bcc2'); c.beginPath(); circ(c, pX(xa, s0), pY(0.3, s0), s0 * 0.14); circ(c, pX(xa, s1), pY(0.3, s1), s1 * 0.14); c.fill(); }
    if (z0 >= ZCLIP) { const s = sOf(z0); c.fillStyle = F('#ffe9a8'); c.beginPath(); circ(c, pX(sd * (xi + 0.25), s), pY(h * 0.42, s), s * 0.12); circ(c, pX(xb - sd * 0.25, s), pY(h * 0.42, s), s * 0.12); c.fill(); }
    if (extra) extra(xa, xb, z0, z1);
  }

  // ======================================================================================
  //  SZENERIE – Arten
  // ======================================================================================
  // make(it, r, world): setzt len, x, gap (+ eigene Parameter). draw(c, it, zN, zF): zeichnet (zN = nahes Ende).
  const KINDS = {};
  const P2 = (r, a) => a[Math.floor(r() * a.length)];
  const R2 = (r, a, b) => a + r() * (b - a);
  function K(name, make, draw) { KINDS[name] = { make, draw }; }
  const center = (zN, zF) => (zN + zF) / 2;

  // ---------- allgemein ----------
  K('tree', (it, r) => { it.len = 2; it.x = R2(r, 5.2, 7.5); it.gap = R2(r, 1, 4); it.h = R2(r, 4.5, 6.5); it.r = R2(r, 1.5, 2.1); it.leaf = P2(r, [['#2f7a35', '#46a046', '#7fcf5f'], ['#2d6e3e', '#3f9452', '#77c27a'], ['#3d7f2a', '#5aa83b', '#9ad65a']]); },
    (c, it, zN, zF) => { const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); tree(c, BX, BY, BS, it.h, it.r, '#7a5232', it.leaf, it.seed); });
  K('chestnut', (it, r) => { it.len = 3; it.x = R2(r, 5.6, 8); it.gap = R2(r, 0.5, 3); it.h = R2(r, 6, 7.5); it.r = R2(r, 2.2, 2.8); },
    (c, it, zN, zF) => { const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); tree(c, BX, BY, BS, it.h, it.r, '#6b4a33', ['#2b6a33', '#3c8a3f', '#6fbf5a'], it.seed, '#fdf0d0'); });
  K('planetree', (it, r) => { it.len = 2.5; it.x = R2(r, 5.0, 5.6); it.gap = R2(r, 0.5, 3); it.h = R2(r, 6.5, 8); it.r = R2(r, 1.9, 2.4); },
    (c, it, zN, zF) => { const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); tree(c, BX, BY, BS, it.h, it.r, '#8a8068', ['#3b6b34', '#548c45', '#8cbf6a'], it.seed);
      if (BS > 6) { c.fillStyle = F('#c7c0a6'); c.beginPath(); ell(c, BX - BS * 0.05, BY - BS * it.h * 0.3, BS * 0.07, BS * 0.15); ell(c, BX + BS * 0.06, BY - BS * it.h * 0.45, BS * 0.06, BS * 0.12); c.fill(); }
      c.strokeStyle = F('#3b3b3b'); c.lineWidth = Math.max(1, BS * 0.06); c.beginPath(); c.arc(BX, BY, BS * 0.55, Math.PI, TAU); c.stroke(); });
  K('palm', (it, r) => { it.len = 2; it.x = R2(r, 5.0, 8); it.gap = R2(r, 1, 4); it.h = R2(r, 6, 8.5); it.lean = R2(r, -0.6, 0.6); },
    (c, it, zN, zF) => { const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); palm(c, BX, BY, BS, it.h, it.lean - it.side * 0.3, it.seed); });
  K('palm2', (it, r) => { it.len = 4; it.x = R2(r, 5.5, 8); it.gap = R2(r, 1, 3); it.hs = [R2(r, 6, 8), R2(r, 4.5, 6.5), R2(r, 5, 7.5)]; },
    (c, it, zN, zF) => { for (let i = 2; i >= 0; i--) { const z = zN + 0.6 + i * 1.4; if (z < -1) continue; bp(it.side * (it.x + (i % 2) * 1.4), 0, z); palm(c, BX, BY, BS, it.hs[i], (i - 1) * 0.5 - it.side * 0.2, it.seed + i * 3); } });

  // ---------- 1 Tartanbahn ----------
  K('stands', (it, r) => { it.len = R2(r, 16, 24); it.x = 5.7; it.gap = R2(r, 0.5, 2); it.tiers = 6; it.seat = P2(r, ['#2f6fd6', '#e8553e', '#25a35a', '#f2b62a']); },
    (c, it, zN, zF) => {
      const sd = it.side, zn = Math.max(zN, ZCLIP), T = it.tiers, td = 1.05, th = 0.72;
      const sNear = sOf(zn);
      // Dach + Rückwand
      const xr0 = it.x + T * td, xr1 = xr0 + 0.6, rh = T * th + 3.6;
      cube(c, sd, xr0, 0.6, 0, rh, zN, zF, '#d9dde3', '#c3c8cf', null);
      c.beginPath(); qY(c, sd * (it.x + 1.2), sd * xr1, rh, zn, zF); fillPath(c, F('#eef1f4'));
      c.beginPath(); qX(c, sd * (it.x + 1.2), rh - 0.35, rh, zn, zF); fillPath(c, F(it.seat));
      // Stufen von oben (außen) nach unten (innen)
      for (let i = T - 1; i >= 0; i--) {
        const xi = it.x + i * td, y0 = i * th;
        c.beginPath(); qX(c, sd * xi, 0, y0 + th, zn, zF); fillPath(c, F(i === 0 ? '#2b3445' : '#aeb5be'));
        c.beginPath(); qY(c, sd * xi, sd * (xi + td), y0 + th, zn, zF); fillPath(c, F(i % 2 ? it.seat : sh(it.seat, -0.12)));
        if (zN >= ZCLIP) { c.beginPath(); qZ(c, sd * xi, sd * (xi + td), 0, y0 + th, zN); fillPath(c, F('#9ba3ad')); }
        // Zuschauer (gebündelt je Farbe: wenige fill-Aufrufe)
        if (sNear > 7) {
          const xs = sd * (xi + td * 0.55), yb = y0 + th, z0 = zN + 0.5 + (i % 2) * 0.4;
          for (let ci = 1; ci < 11; ci++) {
            c.beginPath();
            for (let zz = z0; zz < zF - 0.3; zz += 0.85) {
              if (zz < ZCLIP + 0.5) continue;
              const hsh = hashInt(it.seed, i, Math.round(zz * 10)), s = sOf(zz); if (s < 3) break;
              const col = hsh % 7, skin = 7 + ((hsh >>> 3) % 4);
              if (col === 0 || (ci !== col && ci !== skin)) continue;
              const X = pX(xs, s), Y = pY(yb, s), b = Math.max(0, Math.sin(TT * 7 + (hsh % 100) * 0.1)) * s * 0.12;
              if (ci === col) {
                c.rect(X - s * 0.24, Y - s * 0.95 - b, s * 0.48, s * 0.72);
                if (hsh % 3 === 0 && s > 5) { const w = Math.sin(TT * 9 + hsh) * s * 0.12; c.rect(X - s * 0.36 + w, Y - s * 1.55 - b, s * 0.11, s * 0.65); c.rect(X + s * 0.25 - w, Y - s * 1.55 - b, s * 0.11, s * 0.65); }
              } else { c.moveTo(X + s * 0.2, Y - s * 1.12 - b); c.arc(X, Y - s * 1.12 - b, s * 0.2, 0, TAU); }
            }
            fillPath(c, F(SPECT[ci]));
          }
        }
      }
      // Bandenwerbung
      if (sNear > 6) {
        const x = sd * (it.x - 0.05);
        for (let k = 0, zz = zN + 0.4; zz < zF - 3; zz += 6, k++) signX(c, x, zz + 2.5, 0.55, 4.6, 0.7, k % 2 ? 'VOKABEL-CUP' : 'LERN MIT!', k % 2 ? '#1f4fb4' : '#ffd23f', k % 2 ? '#ffffff' : '#1f2a44');
      }
      // Dachstützen
      c.fillStyle = F('#8d96a3');
      for (let zz = zN + 1; zz < zF; zz += 5) { if (zz < ZCLIP) continue; const s = sOf(zz); c.fillRect(pX(sd * (it.x + 1.25), s) - s * 0.08, pY(rh, s), s * 0.16, s * (rh - T * th * 0.25)); }
    });
  K('floodlight', (it, r) => { it.len = 1.5; it.x = R2(r, 6, 7.5); it.gap = R2(r, 2, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, h = 17;
      groundShadow(c, it.side * it.x, z, 0.6, 0.6, 0.2);
      c.fillStyle = F('#8f98a3'); c.beginPath(); c.moveTo(X - u * 0.3, Y); c.lineTo(X - u * 0.12, Y - u * h); c.lineTo(X + u * 0.12, Y - u * h); c.lineTo(X + u * 0.3, Y); c.fill();
      if (u > 3) { c.strokeStyle = F('#6d7681'); c.lineWidth = Math.max(0.6, u * 0.04); c.beginPath(); for (let k = 1; k < 12; k++) { const y = Y - u * h * k / 12, w = u * (0.3 - 0.18 * k / 12); c.moveTo(X - w, y); c.lineTo(X + w, y - u * h / 12); } c.stroke(); }
      const hx = X - it.side * u * 0.3, hy = Y - u * h;
      c.fillStyle = F('#4b5563'); c.fillRect(hx - u * 1.6, hy - u * 1.9, u * 3.2, u * 2.0);
      c.fillStyle = F('#fff8d8'); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { c.fillRect(hx - u * 1.45 + i * u * 0.78, hy - u * 1.75 + j * u * 0.62, u * 0.6, u * 0.48); }
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; glow(c, hx, hy - u * 0.9, u * 3.2, '#fff6c8', 0.35 * GA); c.globalCompositeOperation = op;
    });
  K('flags', (it, r) => { it.len = 5; it.x = R2(r, 5.2, 6.5); it.gap = R2(r, 1, 4); it.c = P2(r, [[['#e63946', '#ffffff'], ['#2f6fd6', '#ffd23f'], ['#25a35a', '#ffffff']], [['#ff7b54', '#ffd23f'], ['#7c3aed', '#ffffff'], ['#0ea5e9', '#f8fafc']]]); },
    (c, it, zN, zF) => {
      for (let i = 2; i >= 0; i--) {
        const z = zN + 0.8 + i * 1.7; if (z < -1) continue; bp(it.side * it.x, 0, z); const u = BS;
        pole(c, BX, BY, u, 7.5, 0.1, '#d6dbe1');
        c.fillStyle = F('#c9a227'); c.beginPath(); circ(c, BX, BY - u * 7.55, u * 0.12); c.fill();
        flag(c, BX, BY - u * 7.4, u * 1.8, u * 1.15, it.c[i], it.seed + i * 2, -it.side);
      }
    });
  K('hurdles', (it, r) => { it.len = 6; it.x = R2(r, 5, 6.2); it.gap = R2(r, 1, 3); },
    (c, it, zN, zF) => {
      for (let i = 2; i >= 0; i--) {
        const z = zN + 0.8 + i * 2.2; if (z < ZCLIP) continue;
        const sd = it.side, x0 = sd * it.x, x1 = sd * (it.x + 1.4), s = sOf(z), h = 0.9;
        c.fillStyle = F('#40464f'); c.fillRect(pX(x0, s) - s * 0.04, pY(h, s), s * 0.08, s * h); c.fillRect(pX(x1, s) - s * 0.04, pY(h, s), s * 0.08, s * h);
        c.fillStyle = F('#40464f'); c.fillRect(Math.min(pX(x0, s), pX(x0, s) + sd * s * 0.4) - s * 0.0, pY(0.04, s), s * 0.4, s * 0.06);
        for (let k = 0; k < 5; k++) { const xa = x0 + (x1 - x0) * k / 5, xb = x0 + (x1 - x0) * (k + 1) / 5; c.fillStyle = F(k % 2 ? '#ffffff' : '#e63946'); c.fillRect(Math.min(pX(xa, s), pX(xb, s)), pY(h, s), Math.abs(pX(xb, s) - pX(xa, s)), s * 0.16); }
      }
    });
  K('highjump', (it, r) => { it.len = 4; it.x = R2(r, 5, 6); it.gap = R2(r, 1, 4); },
    (c, it, zN, zF) => {
      const sd = it.side; groundShadow(c, sd * (it.x + 1.5), center(zN, zF), 2, 2, 0.2);
      cube(c, sd, it.x + 0.3, 3, 0, 0.8, zN + 0.5, zF - 0.5, wallCol('#2f6fd6', sd), '#2a5fb8', '#3b82f6');
      if (zN + 0.5 >= ZCLIP) { const s = sOf(zN + 0.5); c.fillStyle = F('#ffd23f'); c.fillRect(Math.min(pX(sd * (it.x + 0.3), s), pX(sd * (it.x + 3.3), s)), pY(0.5, s), s * 3, s * 0.1); }
      const za = zN + 0.2; if (za < ZCLIP) return; const s = sOf(za), xa = pX(sd * (it.x + 0.4), s), xb = pX(sd * (it.x + 3.2), s);
      c.fillStyle = F('#9aa3ad'); c.fillRect(xa - s * 0.05, pY(2.4, s), s * 0.1, s * 2.4); c.fillRect(xb - s * 0.05, pY(2.4, s), s * 0.1, s * 2.4);
      c.fillStyle = F('#ffffff'); c.fillRect(Math.min(xa, xb), pY(1.9, s), Math.abs(xb - xa), s * 0.07);
      c.fillStyle = F('#e63946'); for (let k = 0; k < 6; k += 2) c.fillRect(Math.min(xa, xb) + Math.abs(xb - xa) * k / 6, pY(1.9, s), Math.abs(xb - xa) / 6, s * 0.07);
    });
  K('podium', (it, r) => { it.len = 4; it.x = 5.4; it.gap = R2(r, 2, 4); },
    (c, it, zN, zF) => {
      const sd = it.side, z = zN + 1;
      const B = [[1.3, 1.0, '#c0c7d1', '2'], [0, 1.5, '#f2c230', '1'], [2.6, 0.7, '#cd7f32', '3']];
      for (const [dx, h, col, n] of B) {
        cube(c, sd, it.x + dx, 1.3, 0, h, z, z + 1.3, wallCol(col, sd), frontCol(col), topCol(col));
        if (z >= ZCLIP) { const s = sOf(z); if (s > 8) { c.fillStyle = F('#ffffff'); c.font = '900 ' + (s * 0.6) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, pX(sd * (it.x + dx + 0.65), s), pY(h * 0.5, s)); } }
      }
      if (z >= ZCLIP) { const s = sOf(z + 0.6); const X = pX(sd * (it.x + 0.65), s), Y = pY(1.5, s); c.fillStyle = F('#ffd23f'); c.beginPath(); c.moveTo(X - s * 0.3, Y - s * 0.9); c.lineTo(X + s * 0.3, Y - s * 0.9); c.lineTo(X + s * 0.15, Y - s * 0.4); c.lineTo(X + s * 0.08, Y - s * 0.1); c.lineTo(X + s * 0.2, Y); c.lineTo(X - s * 0.2, Y); c.lineTo(X - s * 0.08, Y - s * 0.1); c.lineTo(X - s * 0.15, Y - s * 0.4); c.closePath(); c.fill(); }
    });
  K('scoreboard', (it, r) => { it.len = 2; it.x = R2(r, 7, 8.5); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, w = 7, h = 3.6, y0 = 5.5;
      pole(c, X - u * 2.5, Y, u, y0, 0.3, '#5b6470'); pole(c, X + u * 2.5, Y, u, y0, 0.3, '#5b6470');
      c.fillStyle = F('#1f2937'); U.rr(c, X - u * w / 2, Y - u * (y0 + h), u * w, u * h, u * 0.2); c.fill();
      c.fillStyle = F('#0b1220'); c.fillRect(X - u * (w / 2 - 0.25), Y - u * (y0 + h - 0.25), u * (w - 0.5), u * (h - 0.5));
      if (u > 4) {
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = F('#ffd23f'); c.font = '900 ' + (u * 0.6) + 'px system-ui'; c.fillText('VOKABEL-CUP', X, Y - u * (y0 + h - 0.95));
        c.fillStyle = F('#4ade80'); c.font = '800 ' + (u * 0.95) + 'px ui-monospace, monospace';
        const sec = Math.floor(TT) % 60; c.fillText('0' + (Math.floor(TT / 60) % 10) + ':' + (sec < 10 ? '0' : '') + sec, X, Y - u * (y0 + 1.05));
      }
    });

  // ---------- 2 Schule ----------
  K('school', (it, r) => { it.len = R2(r, 20, 28); it.x = 5.8; it.dep = 9; it.fl = P2(r, [2, 3, 3]); it.h = it.fl * 3.3 + 0.8; it.gap = R2(r, 1.5, 4);
      it.col = P2(r, ['#f2c08c', '#f5d6a1', '#efb7a0', '#f7e3b0']); it.roof = P2(r, ['#b44a3a', '#8c3b32', null]); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h;
      groundShadow(c, xi, center(zN, zF), 0.6, it.len * 0.5, 0.0001);
      c.beginPath(); qY(c, xi, xi - sd * 0.9, 0.01, Math.max(zN, ZCLIP), zF); fillPath(c, 'rgba(0,0,0,0.12)');
      cube(c, sd, it.x, it.dep, 0, h, zN, zF, wallCol(it.col, sd), frontCol(it.col), it.roof ? null : '#b8b2a8');
      // Sockel + Gesimse
      c.beginPath(); qX(c, xi, 0, 0.7, Math.max(zN, ZCLIP), zF); fillPath(c, F(sh(it.col, -0.3)));
      for (let f = 1; f <= it.fl; f++) { c.beginPath(); qX(c, xi, f * 3.3 + 0.55, f * 3.3 + 0.75, Math.max(zN, ZCLIP), zF); fillPath(c, F('#ffffff')); }
      if (it.roof) roofLong(c, sd, it.x, it.dep, h, 2.8, zN, zF, it.roof);
      else { c.beginPath(); qX(c, xi, h - 0.05, h + 0.35, Math.max(zN, ZCLIP), zF); fillPath(c, F('#e9e4da')); }
      const mid = center(zN, zF), ys = floors(1.4, 3.3, it.fl);
      winX(c, xi, zN, mid - 2.2, ys, 2.0, 2.3, 1.7, { glass: '#7fb2d9', frame: '#ffffff', refl: '#cde6f7', seed: it.seed, sill: '#e8e2d8' });
      winX(c, xi, mid + 2.2, zF, ys, 2.0, 2.3, 1.7, { glass: '#7fb2d9', frame: '#ffffff', refl: '#cde6f7', seed: it.seed + 1, sill: '#e8e2d8' });
      winZ(c, xi, sd * (it.x + it.dep), zN, ys, 2.0, 2.3, 1.7, { glass: '#6a9cc4', frame: '#f4f4f4', seed: it.seed });
      // Kinderbilder in Fenstern
      if (sOf(Math.max(zN, ZCLIP)) > 9) {
        const cols = ['#ff6b6b', '#ffd23f', '#4ade80', '#60a5fa', '#f472b6'];
        for (let k = 0; k < 6; k++) { const zz = zN + 1.5 + k * 2.3 * 2; if (zz > mid - 2.5 || zz < ZCLIP) continue; c.beginPath(); qX(c, xi - sd * 0.01, 1.8, 2.6, zz, zz + 0.6); fillPath(c, F(cols[(it.seed + k) % 5])); }
      }
      // Eingang mit Vordach, Uhr, Schild
      if (mid + 2 > ZCLIP) {
        doorX(c, xi, mid - 1.4, 2.8, 2.6, '#5d8fb8', '#ffffff');
        if (mid - 1.4 > ZCLIP) { c.beginPath(); qX(c, xi - sd * 0.02, 0, 2.6, mid - 0.04, mid + 0.04); fillPath(c, F('#ffffff')); }
        c.beginPath(); qY(c, xi, xi - sd * 1.4, 3.0, Math.max(mid - 2, ZCLIP), mid + 2); fillPath(c, F('#e74c3c'));
        c.beginPath(); qX(c, xi - sd * 1.4, 2.8, 3.0, Math.max(mid - 2, ZCLIP), mid + 2); fillPath(c, F('#c0392b'));
        signX(c, xi - sd * 0.02, mid, h - 1.0, 6.5, 1.3, 'SCHULE', '#2f7d4a', '#ffffff');
        const sc = sOf(mid); if (mid > ZCLIP && sc > 5) { const X = pX(xi - sd * 0.02, sc), Y = pY(h + 0.9, sc), rr2 = sc * 0.7; c.fillStyle = F('#ffffff'); c.beginPath(); ell(c, X, Y, rr2 * 0.55, rr2); c.fill(); c.strokeStyle = F('#333'); c.lineWidth = Math.max(1, sc * 0.08); c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y - rr2 * 0.7); c.moveTo(X, Y); c.lineTo(X + rr2 * 0.3, Y + rr2 * 0.1); c.stroke(); }
      }
    });
  K('house', (it, r) => { it.len = R2(r, 7, 9); it.x = R2(r, 6, 7); it.dep = 7; it.h = R2(r, 4.6, 6.2); it.gap = R2(r, 1.5, 4);
      it.col = P2(r, ['#f4d6a0', '#ffd0c4', '#cfe6ff', '#e1f5c4', '#fff1b8', '#ffffff', '#e8d5f5']); it.roof = P2(r, ['#b44a3a', '#7f4f24', '#56606e', '#9c4a2a']); it.door = P2(r, ['#2f6fd6', '#c0392b', '#2bb673', '#7a4e2d']); it.cross = r() < 0.5; },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h;
      c.beginPath(); qY(c, xi, xi - sd * 0.7, 0.01, Math.max(zN, ZCLIP), zF); fillPath(c, 'rgba(0,0,0,0.12)');
      cube(c, sd, it.x, it.dep, 0, h, zN, zF, wallCol(it.col, sd), frontCol(it.col), null);
      if (it.cross) roofCross(c, sd, it.x, it.dep, h, 3.2, zN, zF, wallCol(it.col, sd), it.roof); else roofLong(c, sd, it.x, it.dep, h, 2.6, zN, zF, it.roof);
      winX(c, xi, zN, zF, [1.3, 3.5].filter(y => y + 1.2 < h), 1.25, 2.4, 1.2, { glass: '#7aa7cc', frame: '#ffffff', refl: '#d4ebfa', seed: it.seed, sill: '#ffffff' });
      winZ(c, xi, sd * (it.x + it.dep), zN, [1.3, 3.5].filter(y => y + 1.2 < h), 1.25, 2.6, 1.2, { glass: '#6b97bb', frame: '#f2f2f2', seed: it.seed });
      doorX(c, xi, zN + it.len * 0.5 - 0.55, 1.1, 2.1, it.door, '#ffffff');
      // Schornstein + Hecke
      const zc = zN + it.len * 0.7; if (zc > ZCLIP) { const s = sOf(zc); const X = pX(sd * (it.x + 1.6), s); c.fillStyle = F('#8a4b3a'); c.fillRect(X - s * 0.3, pY(h + 2.6, s), s * 0.6, s * 1.8); }
      if (zN > ZCLIP) { cube(c, sd, it.x - 1.4, 0.6, 0, 0.9, zN + 0.3, zF - 0.3, wallCol('#3f8f3f', sd), '#367a36', '#4fa24f'); }
    });
  K('busstop', (it, r) => { it.len = 3.6; it.x = 4.7; it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const sd = it.side, x0 = it.x + 0.4, z0 = zN + 0.3, z1 = zF - 0.6;
      // Wartehäuschen: Rückwand Glas, Dach
      c.beginPath(); qX(c, sd * (x0 + 1.4), 0.1, 2.4, Math.max(z0, ZCLIP), z1); fillPath(c, 'rgba(180,220,240,0.45)');
      c.beginPath(); qX(c, sd * (x0 + 1.4), 0.2, 0.9, Math.max(z0 + 0.4, ZCLIP), z1 - 0.4); fillPath(c, F('#3b82f6'));
      if (z0 >= ZCLIP) { c.beginPath(); qZ(c, sd * x0, sd * (x0 + 1.4), 0.1, 2.4, z0); fillPath(c, 'rgba(180,220,240,0.4)'); }
      c.beginPath(); qY(c, sd * (x0 - 0.15), sd * (x0 + 1.5), 2.5, Math.max(z0 - 0.15, ZCLIP), z1 + 0.15); fillPath(c, F('#4b5563'));
      c.beginPath(); qX(c, sd * (x0 - 0.15), 2.4, 2.6, Math.max(z0 - 0.15, ZCLIP), z1 + 0.15); fillPath(c, F('#374151'));
      cube(c, sd, x0 + 0.8, 0.5, 0.45, 0.6, z0 + 0.5, z1 - 0.5, '#9c6b3f', '#8a5d35', '#b07a49');
      // Haltestellenschild
      const zs = zF - 0.3; if (zs < ZCLIP) return; const s = sOf(zs), X = pX(sd * (it.x - 0.1), s), Y = pY(0, s);
      c.fillStyle = F('#6b7280'); c.fillRect(X - s * 0.05, Y - s * 2.9, s * 0.1, s * 2.9);
      c.fillStyle = F('#ffd23f'); c.beginPath(); circ(c, X, Y - s * 3.1, s * 0.42); c.fill();
      c.strokeStyle = F('#2bb673'); c.lineWidth = Math.max(1, s * 0.06); c.beginPath(); c.arc(X, Y - s * 3.1, s * 0.42, 0, TAU); c.stroke();
      if (s > 7) { c.fillStyle = F('#1f8a4c'); c.font = '900 ' + (s * 0.5) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', X, Y - s * 3.07); }
    });
  K('bikes', (it, r) => { it.len = 4; it.x = R2(r, 4.8, 5.4); it.gap = R2(r, 1, 4); it.cols = [P2(r, ['#e63946', '#3b82f6', '#2bb673']), P2(r, ['#f97316', '#a855f7', '#ffd23f']), P2(r, ['#0ea5e9', '#ef4444', '#22c55e'])]; },
    (c, it, zN, zF) => {
      const sd = it.side;
      c.beginPath(); qX(c, sd * (it.x + 0.6), 0.4, 0.5, Math.max(zN + 0.3, ZCLIP), zF - 0.3); fillPath(c, F('#9ca3af'));
      for (let i = 2; i >= 0; i--) {
        const z = zN + 0.8 + i * 1.2; if (z < ZCLIP) continue; const s = sOf(z), X = pX(sd * (it.x + 0.6), s), Y = pY(0, s), rr2 = s * 0.33;
        c.strokeStyle = F('#222'); c.lineWidth = Math.max(1, s * 0.05);
        c.beginPath(); c.arc(X - sd * s * 0.55, Y - rr2, rr2, 0, TAU); c.moveTo(X + sd * s * 0.55 + rr2, Y - rr2); c.arc(X + sd * s * 0.55, Y - rr2, rr2, 0, TAU); c.stroke();
        c.strokeStyle = F(it.cols[i]); c.lineWidth = Math.max(1, s * 0.07); c.beginPath();
        c.moveTo(X - sd * s * 0.55, Y - rr2); c.lineTo(X - sd * s * 0.1, Y - rr2 * 2.3); c.lineTo(X + sd * s * 0.35, Y - rr2 * 2.3); c.lineTo(X + sd * s * 0.55, Y - rr2); c.moveTo(X - sd * s * 0.1, Y - rr2 * 2.3); c.lineTo(X, Y - rr2); c.lineTo(X + sd * s * 0.35, Y - rr2 * 2.3); c.stroke();
      }
    });
  K('playground', (it, r) => { it.len = 6; it.x = R2(r, 5.4, 6.4); it.gap = R2(r, 1, 4); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 1, z1 = zN + 4;
      if (z1 < ZCLIP) return;
      const sa = sOf(Math.max(z0, ZCLIP)), sb = sOf(z1), x = sd * (it.x + 1);
      c.strokeStyle = F('#e63946'); c.lineWidth = Math.max(1, sa * 0.12); c.lineCap = 'round';
      c.beginPath(); c.moveTo(pX(x - 0.8, sa), pY(0, sa)); c.lineTo(pX(x, sa), pY(2.8, sa)); c.lineTo(pX(x + 0.8, sa), pY(0, sa));
      c.moveTo(pX(x - 0.8, sb), pY(0, sb)); c.lineTo(pX(x, sb), pY(2.8, sb)); c.lineTo(pX(x + 0.8, sb), pY(0, sb));
      c.moveTo(pX(x, sa), pY(2.8, sa)); c.lineTo(pX(x, sb), pY(2.8, sb)); c.stroke();
      for (let k = 0; k < 2; k++) {
        const zz = z0 + 1 + k * 1.1, sw = Math.sin(TT * 2.2 + k * 1.5) * 0.6, s = sOf(zz);
        c.strokeStyle = F('#555'); c.lineWidth = Math.max(0.7, s * 0.03);
        const sx = pX(x + sw * sd * 0.6, s), sy = pY(0.6 + Math.abs(sw) * 0.2, s);
        c.beginPath(); c.moveTo(pX(x, s), pY(2.8, s)); c.lineTo(sx, sy); c.stroke();
        c.fillStyle = F(k ? '#3b82f6' : '#ffd23f'); c.fillRect(sx - s * 0.3, sy - s * 0.04, s * 0.6, s * 0.12);
      }
      c.lineCap = 'butt';
      // Rutsche
      const zs = zN + 5; if (zs < ZCLIP) return; const s = sOf(zs);
      c.fillStyle = F('#2bb673'); c.beginPath(); c.moveTo(pX(sd * (it.x + 0.2), s), pY(0, s)); c.lineTo(pX(sd * (it.x + 1.8), s), pY(2, s)); c.lineTo(pX(sd * (it.x + 2.0), s), pY(1.8, s)); c.lineTo(pX(sd * (it.x + 0.5), s), pY(0, s)); c.fill();
      c.fillStyle = F('#f97316'); c.fillRect(pX(sd * (it.x + 2.1), s) - s * 0.05, pY(2, s), s * 0.1, s * 2);
    });
  K('hoop', (it, r) => { it.len = 2; it.x = R2(r, 5, 6); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 0.6), 0, z); const u = BS, X = BX, Y = BY;
      pole(c, X, Y, u, 3.6, 0.14, '#4b5563');
      const bx = X - it.side * u * 0.5;
      c.fillStyle = F('#ffffff'); c.fillRect(bx - u * 0.7, Y - u * 4.3, u * 1.4, u * 1.0);
      c.strokeStyle = F('#e63946'); c.lineWidth = Math.max(1, u * 0.06); c.strokeRect(bx - u * 0.3, Y - u * 4.0, u * 0.6, u * 0.45);
      c.strokeStyle = F('#f97316'); c.beginPath(); ell(c, bx - it.side * u * 0.35, Y - u * 3.45, u * 0.3, u * 0.08); c.stroke();
      if (u > 6) { c.strokeStyle = F('#f3f4f6'); c.lineWidth = 1; c.beginPath(); for (let k = -2; k <= 2; k++) { c.moveTo(bx - it.side * u * 0.35 + k * u * 0.12, Y - u * 3.45); c.lineTo(bx - it.side * u * 0.35 + k * u * 0.07, Y - u * 3.0); } c.stroke(); }
    });

  // ---------- 3 München ----------
  K('bavhouse', (it, r) => { it.len = R2(r, 6.5, 9); it.x = R2(r, 5.4, 6); it.dep = 8; it.fl = P2(r, [3, 3, 4]); it.h = it.fl * 2.9 + 0.6; it.gap = R2(r, 0.2, 1.2);
      it.col = P2(r, ['#f7e08a', '#f6c6c0', '#cfe9d4', '#cfe3f7', '#fbf4e6', '#f3d2a8', '#e9d4f2']); it.roof = P2(r, ['#b5543a', '#9b4a35', '#6d4a3a']); it.shut = P2(r, ['#2f7a3a', '#2a5ea8', '#8a3a2a', null]);
      it.shop = r() < 0.6; it.awn = P2(r, ['#2f7fd6', '#c0392b', '#2f7a3a', '#e3a21a']); it.cross = r() < 0.65; it.paint = r() < 0.4; },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h, zn = Math.max(zN, ZCLIP);
      c.beginPath(); qY(c, xi, xi - sd * 0.8, 0.01, zn, zF); fillPath(c, 'rgba(0,0,0,0.13)');
      cube(c, sd, it.x, it.dep, 0, h, zN, zF, wallCol(it.col, sd), frontCol(it.col), null);
      if (it.cross) roofCross(c, sd, it.x, it.dep, h, 3.6, zN, zF, wallCol(it.col, sd), it.roof); else roofLong(c, sd, it.x, it.dep, h, 2.8, zN, zF, it.roof);
      // Ecklisenen
      c.beginPath(); qX(c, xi - sd * 0.01, 0, h, zn, Math.max(zN + 0.35, zn)); qX(c, xi - sd * 0.01, 0, h, Math.max(zF - 0.35, zn), zF); fillPath(c, F('#ffffff'));
      const ys = floors(it.shop ? 3.4 : 1.2, 2.9, it.shop ? it.fl - 1 : it.fl);
      if (it.shut && sOf(zn) > 6) {   // Fensterläden
        const n = Math.max(1, Math.floor((it.len - 0.6) / 2.1)), start = zN + (it.len - (n - 1) * 2.1 - 1.1) / 2;
        c.beginPath(); for (let k = 0; k < n; k++) { const z0 = start + k * 2.1; if (z0 - 0.5 < ZCLIP) continue; for (const y of ys) { qX(c, xi - sd * 0.02, y, y + 1.5, z0 - 0.5, z0 - 0.08); qX(c, xi - sd * 0.02, y, y + 1.5, z0 + 1.18, z0 + 1.6); } } fillPath(c, F(it.shut));
      }
      winX(c, xi, zN, zF, ys, 1.5, 2.1, 1.1, { glass: '#6f9fc6', frame: '#ffffff', refl: '#d2e9fa', seed: it.seed, sill: '#ffffff' });
      // Blumenkästen
      if (sOf(zn) > 7) { const n = Math.max(1, Math.floor((it.len - 0.6) / 2.1)), start = zN + (it.len - (n - 1) * 2.1 - 1.1) / 2; c.beginPath(); for (let k = 0; k < n; k++) { const z0 = start + k * 2.1; if (z0 < ZCLIP) continue; for (const y of ys.slice(0, 2)) qX(c, xi - sd * 0.15, y - 0.35, y - 0.05, z0 - 0.1, z0 + 1.2); } fillPath(c, F('#e2324a')); }
      if (it.paint && sOf(zn) > 5) { c.beginPath(); qX(c, xi - sd * 0.01, h - 0.9, h - 0.6, zn + 0.4, zF - 0.4); fillPath(c, F(sh(it.awn, 0.2))); }
      winZ(c, xi, sd * (it.x + it.dep), zN, ys, 1.5, 2.2, 1.1, { glass: '#5f8db3', frame: '#f5f5f5', seed: it.seed });
      if (it.shop) {
        const za = zN + 0.6, zb = zF - 0.6;
        c.beginPath(); qX(c, xi, 0.3, 2.5, Math.max(za, ZCLIP), zb); fillPath(c, F('#3b4a5a'));
        c.beginPath(); qX(c, xi - sd * 0.01, 0.45, 2.35, Math.max(za + 0.15, ZCLIP), zb - 0.15); fillPath(c, F('#8fb6d3'));
        // Markise (gestreift)
        const sa = sOf(Math.max(za, ZCLIP)), sb = sOf(zb), n = 8;
        for (let k = 0; k < n; k++) {
          const z0 = za + (zb - za) * k / n, z1 = za + (zb - za) * (k + 1) / n; if (z1 < ZCLIP) continue;
          const s0 = sOf(Math.max(z0, ZCLIP)), s1 = sOf(z1);
          c.fillStyle = F(k % 2 ? '#ffffff' : it.awn); c.beginPath();
          c.moveTo(pX(xi, s0), pY(3.0, s0)); c.lineTo(pX(xi, s1), pY(3.0, s1)); c.lineTo(pX(xi - sd * 1.2, s1), pY(2.4, s1)); c.lineTo(pX(xi - sd * 1.2, s0), pY(2.4, s0)); c.fill();
        }
        if (sa > 9 && it.seed % 3 === 0) {   // Brezel-Schild
          const zz = zN + 0.3; if (zz > ZCLIP) { const s = sOf(zz), X = pX(xi - sd * 0.9, s), Y = pY(3.9, s); c.strokeStyle = F('#333'); c.lineWidth = s * 0.05; c.beginPath(); c.moveTo(pX(xi, s), Y - s * 0.5); c.lineTo(X, Y - s * 0.5); c.stroke(); c.strokeStyle = F('#b06a2a'); c.lineWidth = s * 0.14; c.beginPath(); c.arc(X - s * 0.18, Y, s * 0.24, 0, TAU); c.moveTo(X + s * 0.42, Y); c.arc(X + s * 0.18, Y, s * 0.24, 0, TAU); c.stroke(); }
        }
        void sb;
      } else doorX(c, xi, zN + it.len / 2 - 0.6, 1.2, 2.3, '#6b4423', '#ffffff');
    });
  K('twintower', (it, r) => { it.len = 14; it.x = R2(r, 8, 10); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const sd = it.side, col = '#b5674a';
      // Kirchenschiff
      cube(c, sd, it.x + 1, 7, 0, 12, zN + 5, zF, wallCol(col, sd), frontCol(col), null);
      roofLong(c, sd, it.x + 1, 7, 12, 6, zN + 5, zF, '#7a4a3a');
      winX(c, sd * (it.x + 1), zN + 5, zF, [3], 6, 2.6, 1.0, { glass: '#4a6a8a', seed: it.seed });
      // zwei Türme
      for (const dz of [0, 3.2]) {
        const z0 = zN + dz, tw = 2.8;
        cube(c, sd, it.x + 2, tw, 0, 24, z0, z0 + tw, wallCol(col, sd), frontCol(col), null);
        const zc = z0 + tw / 2; if (zc < ZCLIP) continue;
        const s = sOf(zc), X = pX(sd * (it.x + 2 + tw / 2), s), Y = pY(24, s), w = tw * s * 1.08;
        // Zwiebel-/Helmhaube (eigene Form)
        c.fillStyle = F('#3fae8a'); c.beginPath(); c.moveTo(X - w / 2, Y); c.bezierCurveTo(X - w * 0.75, Y - w * 0.6, X - w * 0.2, Y - w * 0.95, X, Y - w * 1.25); c.bezierCurveTo(X + w * 0.2, Y - w * 0.95, X + w * 0.75, Y - w * 0.6, X + w / 2, Y); c.fill();
        c.fillStyle = F('#2b8a6b'); c.beginPath(); c.moveTo(X, Y); c.bezierCurveTo(X + w * 0.1, Y - w * 0.5, X + w * 0.6, Y - w * 0.55, X + w / 2, Y); c.fill();
        c.fillStyle = F('#e2b13c'); c.beginPath(); circ(c, X, Y - w * 1.3, w * 0.07); c.fill(); c.fillRect(X - w * 0.02, Y - w * 1.6, w * 0.04, w * 0.3);
        if (s > 2.5) { c.fillStyle = F('#ffffff'); c.beginPath(); circ(c, pX(sd * (it.x + 2) - sd * 0.01, s), pY(19, s), s * 0.75); c.fill(); c.strokeStyle = F('#333'); c.lineWidth = Math.max(0.7, s * 0.08); c.beginPath(); const cx = pX(sd * (it.x + 2), s), cy = pY(19, s); c.moveTo(cx, cy); c.lineTo(cx, cy - s * 0.55); c.moveTo(cx, cy); c.lineTo(cx + s * 0.35, cy); c.stroke(); }
        winX(c, sd * (it.x + 2), z0, z0 + tw, [6, 11, 15.5], 2.2, 1.2, 0.8, { glass: '#3d4f63', seed: it.seed + dz });
      }
    });
  K('maypole', (it, r) => { it.len = 2; it.x = R2(r, 5, 6.5); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, h = 17;
      c.fillStyle = F('#ffffff'); c.fillRect(X - u * 0.16, Y - u * h, u * 0.32, u * h);
      if (u > 2) { c.fillStyle = F('#2f7fd6'); c.beginPath(); for (let i = 0; i < 34; i++) { const y = Y - u * h + i * u * h / 34; c.moveTo(X - u * 0.16, y); c.lineTo(X + u * 0.16, y + u * 0.3); c.lineTo(X + u * 0.16, y + u * 0.5); c.lineTo(X - u * 0.16, y + u * 0.2); c.closePath(); } c.fill(); }
      // Schilder-Arme
      const cols = ['#e63946', '#ffd23f', '#2bb673', '#a855f7', '#f97316', '#0ea5e9'];
      for (let i = 0; i < 6; i++) {
        const y = Y - u * (6 + i * 1.6), sdir = i % 2 ? 1 : -1;
        c.fillStyle = F('#7a5232'); c.fillRect(Math.min(X, X + sdir * u * 1.3), y, u * 1.3, u * 0.08);
        c.fillStyle = F(cols[i]); U.rr(c, X + sdir * u * 1.3 - u * 0.4, y - u * 0.1, u * 0.8, u * 0.6, u * 0.12); c.fill();
        if (u > 6) { c.fillStyle = F('#ffffff'); c.beginPath(); circ(c, X + sdir * u * 1.3, y + u * 0.2, u * 0.13); c.fill(); }
      }
      // Kränze + Spitze
      c.strokeStyle = F('#2f8a4a'); c.lineWidth = Math.max(1, u * 0.18); for (const y of [4.8, 14.5]) { c.beginPath(); ell(c, X, Y - u * y, u * 0.75, u * 0.2); c.stroke(); }
      c.fillStyle = F('#2f8a4a'); c.beginPath(); circ(c, X, Y - u * h, u * 0.45); c.fill();
      flag(c, X, Y - u * (h + 0.4), u * 1.5, u * 0.7, ['#ffffff', '#2f7fd6'], it.seed, 1);
    });
  K('beergarden', (it, r) => { it.len = 9; it.x = R2(r, 5.2, 6); it.gap = R2(r, 1, 3); },
    (c, it, zN, zF) => {
      const sd = it.side;
      for (let i = 2; i >= 0; i--) {
        const z = zN + 1.5 + i * 3; if (z < ZCLIP) continue;
        const s = sOf(z), x = sd * (it.x + 1.2), X = pX(x, s), Y = pY(0, s), u = s;
        groundShadow(c, x, z, 1.4, 1.0, 0.18);
        c.fillStyle = F('#8a5a32'); c.fillRect(X - u * 1.1, Y - u * 0.8, u * 2.2, u * 0.14); c.fillRect(X - u * 0.9, Y - u * 0.8, u * 0.1, u * 0.8); c.fillRect(X + u * 0.8, Y - u * 0.8, u * 0.1, u * 0.8);
        c.fillStyle = F('#7a4e2d'); c.fillRect(X - u * 1.2, Y - u * 0.45, u * 2.4, u * 0.1);
        if (u > 6) { c.fillStyle = F('#f7d36b'); for (let k = -1; k <= 1; k++) { c.fillRect(X + k * u * 0.6 - u * 0.1, Y - u * 1.15, u * 0.2, u * 0.33); c.fillStyle = F('#ffffff'); c.fillRect(X + k * u * 0.6 - u * 0.1, Y - u * 1.2, u * 0.2, u * 0.07); c.fillStyle = F('#f7d36b'); } }
        // Schirm (blau-weiß Rauten)
        c.fillStyle = F('#d8d2c4'); c.fillRect(X - u * 0.04, Y - u * 2.6, u * 0.08, u * 2.6);
        for (let k = 0; k < 8; k++) { c.fillStyle = F(k % 2 ? '#ffffff' : '#3a86d9'); c.beginPath(); c.moveTo(X, Y - u * 3.0); c.lineTo(X - u * 1.6 + k * u * 0.4, Y - u * 2.4); c.lineTo(X - u * 1.2 + k * u * 0.4, Y - u * 2.4); c.fill(); }
      }
      bp(sd * (it.x + 3.5), 0, zN + 4.5); if (zN + 4.5 > -1) tree(c, BX, BY, BS, 6.5, 2.4, '#6b4a33', ['#2b6a33', '#3c8a3f', '#6fbf5a'], it.seed, '#fff7e8');
    });

  // ---------- 4 London ----------
  K('terrace', (it, r) => { it.units = P2(r, [2, 3, 3, 4]); it.uw = 4; it.len = it.units * it.uw; it.x = 6.2; it.dep = 8; it.h = R2(r, 9, 10.5); it.gap = R2(r, 0.5, 2);
      it.col = P2(r, ['#9c4a35', '#b0603f', '#c9a86b', '#8a3f30', '#d8cdb8']); it.stucco = r() < 0.5; it.doors = [0, 1, 2, 3].map(() => P2(r, ['#1f3a8a', '#b91c1c', '#14532d', '#111827', '#7c2d12', '#facc15'])); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h, zn = Math.max(zN, ZCLIP), sN = sOf(zn);
      c.beginPath(); qY(c, xi, xi - sd * 0.9, 0.01, zn, zF); fillPath(c, 'rgba(0,0,0,0.14)');
      cube(c, sd, it.x, it.dep, 0, h, zN, zF, wallCol(it.col, sd), frontCol(it.col), '#6b5a52');
      if (it.stucco) { c.beginPath(); qX(c, xi - sd * 0.01, 0, 3.2, zn, zF); fillPath(c, F(wallCol('#efe9dc', sd))); }
      // Ziegelfugen-Andeutung
      if (sN > 10 && !it.stucco) { c.strokeStyle = F(sh(it.col, -0.18)); c.lineWidth = 0.7; c.beginPath(); const sa = sOf(zn), sb = sOf(zF); for (let y = 0.4; y < h; y += 0.45) { c.moveTo(pX(xi, sa), pY(y, sa)); c.lineTo(pX(xi, sb), pY(y, sb)); } c.stroke(); }
      // Gesims + Brüstung
      c.beginPath(); qX(c, xi - sd * 0.05, h - 0.3, h + 0.4, zn, zF); fillPath(c, F('#efe9dc'));
      c.beginPath(); qX(c, xi - sd * 0.03, 3.2, 3.45, zn, zF); fillPath(c, F('#efe9dc'));
      for (let u2 = 0; u2 < it.units; u2++) {
        const z0 = zN + u2 * it.uw, z1 = z0 + it.uw;
        winX(c, xi, z0 + 1.4, z1, [4.2, 7.0], 1.9, 1.3, 0.95, { glass: '#3a4c5e', frame: '#f4f1ea', refl: '#8fa6bb', seed: it.seed + u2, sill: '#f4f1ea' });
        winX(c, xi, z0 + 1.4, z1, [0.9], 1.7, 2.6, 1.6, { glass: '#3a4c5e', frame: '#f4f1ea', refl: '#8fa6bb', seed: it.seed + u2 + 9 });
        doorX(c, xi, z0 + 0.25, 1.0, 2.4, it.doors[u2], '#f4f1ea');
        if (z0 + 0.25 > ZCLIP && sOf(z0) > 8) { const s = sOf(z0 + 0.75); c.fillStyle = F('#e2b13c'); c.beginPath(); circ(c, pX(xi - sd * 0.02, s) , pY(1.2, s), s * 0.05); c.fill(); }
        // Schornstein
        const zc = z0 + it.uw - 0.6; if (zc > ZCLIP) { const s = sOf(zc), X = pX(sd * (it.x + 0.8), s); c.fillStyle = F(sh(it.col, -0.1)); c.fillRect(X - s * 0.6, pY(h + 1.6, s), s * 1.2, s * 1.6); c.fillStyle = F('#c2703d'); for (let k = 0; k < 3; k++) c.fillRect(X - s * 0.5 + k * s * 0.38, pY(h + 2.0, s), s * 0.2, s * 0.4); }
      }
      // Geländer vorne
      if (sN > 5) { c.strokeStyle = F('#14161a'); c.lineWidth = Math.max(0.8, sN * 0.04); c.beginPath(); const sa = sOf(zn), sb = sOf(zF); c.moveTo(pX(xi - sd * 0.8, sa), pY(1.0, sa)); c.lineTo(pX(xi - sd * 0.8, sb), pY(1.0, sb)); for (let zz = Math.ceil(zn * 2) / 2; zz < zF; zz += 0.5) { const s = sOf(zz); c.moveTo(pX(xi - sd * 0.8, s), pY(1.0, s)); c.lineTo(pX(xi - sd * 0.8, s), pY(0, s)); } c.stroke(); }
      winZ(c, xi, sd * (it.x + it.dep), zN, [4.2, 7.0], 1.9, 1.6, 0.95, { glass: '#3a4c5e', frame: '#f4f1ea', seed: it.seed });
    });
  K('phonebox', (it, r) => { it.len = 1.5; it.x = R2(r, 4.6, 5.0); it.gap = R2(r, 2, 6); },
    (c, it, zN, zF) => {
      const sd = it.side, z = zN + 0.3; groundShadow(c, sd * (it.x + 0.5), z + 0.5, 0.7, 0.6, 0.25);
      cube(c, sd, it.x, 1.0, 0, 2.6, z, z + 1.0, wallCol('#d0102a', sd), '#b80d24', '#e01a35');
      if (z >= ZCLIP) {
        c.beginPath(); qZ(c, sd * (it.x + 0.15), sd * (it.x + 0.85), 0.3, 2.0, z); fillPath(c, F('#d6ecf5'));
        if (sOf(z) > 7) { c.beginPath(); for (let k = 1; k < 3; k++) qZ(c, sd * (it.x + 0.15 + k * 0.233) - 0.02, sd * (it.x + 0.15 + k * 0.233) + 0.02, 0.3, 2.0, z); for (let k = 1; k < 4; k++) qZ(c, sd * (it.x + 0.15), sd * (it.x + 0.85), 0.3 + k * 0.425 - 0.02, 0.3 + k * 0.425 + 0.02, z); fillPath(c, F('#b80d24')); }
        signZ(c, sd * (it.x + 0.5), z - 0.01, 2.25, 0.8, 0.22, 'PHONE', '#111', '#ffffff');
        const s = sOf(z); c.fillStyle = F('#e01a35'); c.beginPath(); c.ellipse(pX(sd * (it.x + 0.5), s), pY(2.6, s), s * 0.55, s * 0.18, 0, Math.PI, TAU); c.fill();
      }
      c.beginPath(); qX(c, sd * it.x - sd * 0.01, 0.3, 2.0, Math.max(z + 0.15, ZCLIP), z + 0.85); fillPath(c, F('#c2dde9'));
    });
  K('postbox', (it, r) => { it.len = 1; it.x = R2(r, 4.4, 4.8); it.gap = R2(r, 2, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      groundShadow(c, it.side * it.x, z, 0.4, 0.4, 0.25);
      cyl(c, X, Y - u * 1.4, u * 0.6, u * 1.4, '#d0102a');
      c.fillStyle = F('#b80d24'); c.beginPath(); c.ellipse(X, Y - u * 1.4, u * 0.34, u * 0.22, 0, Math.PI, TAU); c.fill();
      c.fillStyle = F('#14161a'); c.fillRect(X - u * 0.2, Y - u * 1.15, u * 0.4, u * 0.07); c.fillRect(X - u * 0.32, Y - u * 0.12, u * 0.64, u * 0.12);
    });
  K('lamp', (it, r) => { it.len = 1; it.x = R2(r, 4.3, 4.6); it.gap = R2(r, 2, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#1c1f24'); c.fillRect(X - u * 0.14, Y - u * 0.6, u * 0.28, u * 0.6); c.fillRect(X - u * 0.06, Y - u * 4.0, u * 0.12, u * 4.0);
      c.fillRect(X - u * 0.35, Y - u * 4.1, u * 0.7, u * 0.1);
      c.fillStyle = F('#fff2c4'); c.beginPath(); c.moveTo(X - u * 0.28, Y - u * 4.15); c.lineTo(X + u * 0.28, Y - u * 4.15); c.lineTo(X + u * 0.2, Y - u * 4.75); c.lineTo(X - u * 0.2, Y - u * 4.75); c.fill();
      c.fillStyle = F('#1c1f24'); c.beginPath(); c.moveTo(X - u * 0.32, Y - u * 4.75); c.lineTo(X, Y - u * 5.05); c.lineTo(X + u * 0.32, Y - u * 4.75); c.fill();
      lampGlow(c, X, Y - u * 4.45, u * 1.6, '#ffd98a');
    });
  K('clocktower', (it, r) => { it.len = 6; it.x = R2(r, 9, 11); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const sd = it.side, tw = 4.2, z0 = zN + 0.9, col = '#cdb07a', H1 = 30;
      cube(c, sd, it.x, tw, 0, H1, z0, z0 + tw, wallCol(col, sd), frontCol(col), null);
      const xi = sd * it.x, zn = Math.max(z0, ZCLIP), s0 = sOf(zn);
      if (s0 > 1.5) {   // vertikale Lisenen
        c.beginPath(); for (let k = 1; k < 5; k++) { const zz = z0 + tw * k / 5; if (zz < ZCLIP) continue; qX(c, xi - sd * 0.01, 2, 22, zz - 0.06, zz + 0.06); } fillPath(c, F(sh(col, -0.22)));
        if (z0 >= ZCLIP) { c.beginPath(); for (let k = 1; k < 5; k++) { const xx = sd * (it.x + tw * k / 5); qZ(c, xx - 0.06, xx + 0.06, 2, 22, z0); } fillPath(c, F(sh(col, -0.3))); }
      }
      cube(c, sd, it.x - 0.3, tw + 0.6, 22, 26.5, z0 - 0.3, z0 + tw + 0.3, wallCol('#d9c08c', sd), frontCol('#d9c08c'), null);
      // Uhren (Seite + Front), Zeiger laufen
      const hrs = (TT / 60) % 12, mins = (TT * 1.2) % 60;
      const face = (X, Y, rx, ry) => {
        c.fillStyle = F('#2a2f3a'); c.beginPath(); ell(c, X, Y, rx * 1.15, ry * 1.15); c.fill();
        c.fillStyle = F('#fbf6e6'); c.beginPath(); ell(c, X, Y, rx, ry); c.fill();
        if (ry > 4) { c.strokeStyle = F('#1f2430'); c.lineWidth = Math.max(1, ry * 0.08); c.lineCap = 'round'; const a1 = hrs / 12 * TAU - Math.PI / 2, a2 = mins / 60 * TAU - Math.PI / 2; c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a1) * rx * 0.5, Y + Math.sin(a1) * ry * 0.5); c.moveTo(X, Y); c.lineTo(X + Math.cos(a2) * rx * 0.8, Y + Math.sin(a2) * ry * 0.8); c.stroke(); c.lineCap = 'butt'; }
      };
      const zc = z0 + tw / 2; if (zc > ZCLIP) { const sa = sOf(zc - 1.4), sb = sOf(zc + 1.4), s = sOf(zc); face(pX(xi - sd * 0.31, s), pY(24.2, s), Math.abs(pX(xi, sb) - pX(xi, sa)) * 0.5, s * 1.4); }
      if (z0 - 0.3 >= ZCLIP) { const s = sOf(z0 - 0.3); face(pX(sd * (it.x + tw / 2), s), pY(24.2, s), s * 1.5, s * 1.5); }
      // Spitzhelm mit Goldspitze
      if (zc > ZCLIP) {
        const s = sOf(zc), X = pX(sd * (it.x + tw / 2), s), Y = pY(26.5, s), w = (tw + 0.6) * s;
        c.fillStyle = F('#3f5a52'); c.beginPath(); c.moveTo(X - w / 2, Y); c.lineTo(X - w * 0.28, Y - s * 2); c.lineTo(X, Y - s * 9); c.lineTo(X + w * 0.28, Y - s * 2); c.lineTo(X + w / 2, Y); c.fill();
        c.fillStyle = F('#2f463f'); c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y - s * 9); c.lineTo(X + w * (LS > 0 ? -0.28 : 0.28), Y - s * 2); c.lineTo(X + w * (LS > 0 ? -0.5 : 0.5), Y); c.fill();
        c.fillStyle = F('#e2b13c'); c.fillRect(X - s * 0.06, Y - s * 10.2, s * 0.12, s * 1.3);
        if (s > 2) { c.fillStyle = F('#e2b13c'); for (let k = -2; k <= 2; k++) c.fillRect(X + k * w * 0.18 - s * 0.05, Y - s * 0.9, s * 0.1, s * 0.9); }
      }
      winX(c, xi, z0, z0 + tw, [5, 9, 13, 17], 2.4, 1.05, 0.55, { glass: '#4b5a6b', seed: it.seed });
    });

  // ---------- 5 New York ----------
  K('tower', (it, r) => { it.len = R2(r, 10, 15); it.x = R2(r, 6.2, 7); it.dep = 12; it.h = R2(r, 26, 52); it.gap = R2(r, 0.8, 2.5);
      it.col = P2(r, ['#b9a68e', '#8d9bb0', '#a08a7a', '#6f7d92', '#c8bba5', '#7a6f80']); it.glass = r() < 0.35; it.set = r() < 0.6; it.top = P2(r, ['tank', 'antenna', 'crown', 'flat']); it.lit = 30 + (r() * 30 | 0); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h, zn = Math.max(zN, ZCLIP);
      const wc = it.glass ? '#5f7f9e' : it.col;
      const h1 = it.set ? h * 0.72 : h;
      c.beginPath(); qY(c, xi, xi - sd * 1.2, 0.01, zn, zF); fillPath(c, 'rgba(0,0,0,0.18)');
      cube(c, sd, it.x, it.dep, 0, h1, zN, zF, wallCol(wc, sd), frontCol(wc), null);
      // Erdgeschoss-Läden
      c.beginPath(); qX(c, xi - sd * 0.01, 0, 3.6, zn, zF); fillPath(c, F('#2d2a33'));
      c.beginPath(); qX(c, xi - sd * 0.02, 0.4, 3.0, Math.max(zN + 0.6, ZCLIP), zF - 0.6); fillPath(c, F('#ffc979'));
      const ys1 = []; for (let y = 4.6; y < h1 - 1.5; y += 2.4) ys1.push(y);
      if (it.glass) { winX(c, xi, zN, zF, ys1, 1.9, 1.4, 1.25, { glass: '#3e5a78', lit: '#ffe6a0', litP: it.lit, refl: '#7fa2c4', seed: it.seed }); }
      else winX(c, xi, zN, zF, ys1, 1.5, 1.6, 0.9, { glass: '#3a3f52', lit: '#ffd98a', litP: it.lit, seed: it.seed });
      winZ(c, xi, sd * (it.x + it.dep), zN, ys1, 1.5, 1.6, 0.9, { glass: '#2f3446', lit: '#ffd98a', litP: it.lit, seed: it.seed });
      // Warmes Abendlicht an der Kante
      c.beginPath(); qX(c, xi - sd * 0.02, h1 - 0.5, h1, zn, zF); fillPath(c, F('#ffb98a'));
      if (it.set) {
        const x2 = it.x + 2.2, d2 = it.dep - 3.5, z2a = zN + 1.8, z2b = zF - 1.8;
        cube(c, sd, x2, d2, h1, h, z2a, z2b, wallCol(wc, sd), frontCol(wc), null);
        const ys2 = []; for (let y = h1 + 1; y < h - 1.2; y += 2.4) ys2.push(y);
        winX(c, sd * x2, z2a, z2b, ys2, 1.5, 1.6, 0.9, { glass: '#3a3f52', lit: '#ffd98a', litP: it.lit, seed: it.seed + 3 });
        c.beginPath(); qX(c, sd * x2 - sd * 0.02, h - 0.4, h, Math.max(z2a, ZCLIP), z2b); fillPath(c, F('#ffb98a'));
      }
      const zc = center(zN, zF); if (zc < ZCLIP) return;
      const s = sOf(zc), X = pX(sd * (it.x + it.dep * 0.4), s), Y = pY(h, s);
      if (it.top === 'tank' && s > 1.5) {
        c.fillStyle = F('#5a4636'); c.fillRect(X - s * 0.9, Y - s * 1.0, s * 0.12, s * 1.0); c.fillRect(X + s * 0.78, Y - s * 1.0, s * 0.12, s * 1.0);
        cyl(c, X, Y - s * 3.2, s * 2.0, s * 2.2, '#8a6a4a'); c.fillStyle = F('#5a4636'); c.beginPath(); c.moveTo(X - s * 1.05, Y - s * 3.2); c.lineTo(X, Y - s * 4.0); c.lineTo(X + s * 1.05, Y - s * 3.2); c.fill();
      } else if (it.top === 'antenna') {
        c.fillStyle = F('#4b4f5a'); c.fillRect(X - s * 0.08, Y - s * 9, s * 0.16, s * 9);
        const on = Math.sin(TT * 3 + it.seed) > 0; if (on) { c.fillStyle = '#ff3b3b'; c.beginPath(); circ(c, X, Y - s * 9, Math.max(1.2, s * 0.2)); c.fill(); glow(c, X, Y - s * 9, s * 1.5 + 3, '#ff5050', 0.8 * GA); }
      } else if (it.top === 'crown') {
        c.fillStyle = F(sh(wc, 0.1)); c.beginPath(); c.moveTo(X - s * 2.2, Y); c.lineTo(X - s * 1.2, Y - s * 2.5); c.lineTo(X, Y - s * 6); c.lineTo(X + s * 1.2, Y - s * 2.5); c.lineTo(X + s * 2.2, Y); c.fill();
        c.fillStyle = F('#ffe6a0'); c.beginPath(); for (let k = 0; k < 4; k++) { const yy = Y - s * (0.8 + k * 1.2), ww = s * (1.6 - k * 0.35); c.rect(X - ww / 2, yy - s * 0.25, ww, s * 0.18); } c.fill();
      }
    });
  K('brownstone', (it, r) => { it.len = R2(r, 8, 12); it.x = 6.0; it.dep = 9; it.h = R2(r, 13, 16); it.gap = R2(r, 0.3, 1.2); it.col = P2(r, ['#8a5a44', '#7a4a3a', '#9a6a50', '#6e4535']); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h, zn = Math.max(zN, ZCLIP), sN = sOf(zn);
      c.beginPath(); qY(c, xi, xi - sd * 1.0, 0.01, zn, zF); fillPath(c, 'rgba(0,0,0,0.18)');
      cube(c, sd, it.x, it.dep, 0, h, zN, zF, wallCol(it.col, sd), frontCol(it.col), '#4b3a33');
      c.beginPath(); qX(c, xi - sd * 0.05, h - 0.6, h + 0.3, zn, zF); fillPath(c, F('#d9c7a8'));
      const ys = floors(1.2, 2.8, Math.floor((h - 1.5) / 2.8));
      winX(c, xi, zN, zF, ys, 1.6, 1.8, 1.0, { glass: '#2f3446', lit: '#ffcf7a', litP: 35, frame: '#d9c7a8', seed: it.seed });
      winZ(c, xi, sd * (it.x + it.dep), zN, ys, 1.6, 1.8, 1.0, { glass: '#2f3446', lit: '#ffcf7a', litP: 35, seed: it.seed });
      if (sN > 4) {   // Feuerleiter
        const za = zN + it.len * 0.3, zb = za + 3.4;
        c.strokeStyle = F('#16181c'); c.lineWidth = Math.max(0.8, sN * 0.04);
        c.beginPath();
        for (let i = 1; i < ys.length; i++) {
          const y = ys[i] - 0.15, sa = sOf(Math.max(za, ZCLIP)), sb = sOf(zb), xo = xi - sd * 0.9;
          if (zb < ZCLIP) break;
          c.moveTo(pX(xo, sa), pY(y, sa)); c.lineTo(pX(xo, sb), pY(y, sb)); c.moveTo(pX(xo, sa), pY(y + 0.9, sa)); c.lineTo(pX(xo, sb), pY(y + 0.9, sb));
          c.moveTo(pX(xo, sa), pY(y, sa)); c.lineTo(pX(xi, sa), pY(y, sa)); c.moveTo(pX(xo, sb), pY(y, sb)); c.lineTo(pX(xi, sb), pY(y, sb));
          const up = i % 2 ? [za, zb] : [zb, za], s1 = sOf(Math.max(up[0], ZCLIP)), s2 = sOf(up[1]);
          c.moveTo(pX(xo + sd * 0.4, s1), pY(y, s1)); c.lineTo(pX(xo + sd * 0.4, s2), pY(ys[i - 1] - 0.15, s2));
        }
        c.stroke();
      }
      // Eingangstreppe
      const zs = zN + 1; if (zs > ZCLIP) { cube(c, sd, it.x - 1.5, 1.5, 0, 0.5, zs, zs + 1.4, wallCol('#a0826a', sd), '#8f735e', '#b8987d'); cube(c, sd, it.x - 0.8, 0.8, 0.5, 1.0, zs, zs + 1.4, wallCol('#a0826a', sd), '#8f735e', '#b8987d'); doorX(c, xi, zs + 0.2, 1.0, 2.4, '#3b2a22', '#d9c7a8'); }
      const zc = zN + it.len * 0.6; if (zc > ZCLIP) { const s = sOf(zc), X = pX(sd * (it.x + 3), s), Y = pY(h, s); if (s > 1.5) { c.fillStyle = F('#4a3a2c'); c.fillRect(X - s * 0.7, Y - s * 0.9, s * 0.1, s * 0.9); c.fillRect(X + s * 0.6, Y - s * 0.9, s * 0.1, s * 0.9); cyl(c, X, Y - s * 2.7, s * 1.6, s * 1.8, '#7a5a3e'); c.fillStyle = F('#4a3a2c'); c.beginPath(); c.moveTo(X - s * 0.85, Y - s * 2.7); c.lineTo(X, Y - s * 3.4); c.lineTo(X + s * 0.85, Y - s * 2.7); c.fill(); } }
    });
  K('taxi', (it, r) => { it.len = 5; it.x = 4.35; it.gap = R2(r, 1, 5); },
    (c, it, zN, zF) => {
      car(c, it.side, it.x, center(zN, zF), 4.2, 1.8, 1.55, '#ffc61a', '#3d5266', '#ffc61a', (xa, xb, z0, z1) => {
        if (z1 < ZCLIP) return;
        const sa = sOf(Math.max(z0, ZCLIP)), sb = sOf(z1);
        if (sa > 6) { const n = 10; for (let k = 0; k < n; k++) { const za = z0 + 0.6 + (z1 - z0 - 1.2) * k / n, zb = za + (z1 - z0 - 1.2) / n; if (za < ZCLIP) continue; c.beginPath(); qX(c, xa - it.side * 0.01, 0.62, 0.74, za, zb); fillPath(c, F(k % 2 ? '#111' : '#f5f5f5')); } }
        const zm = (z0 + z1) / 2; if (zm > ZCLIP) { const s = sOf(zm); c.fillStyle = F('#fff6c8'); c.fillRect(pX((xa + xb) / 2, s) - s * 0.3, pY(1.85, s), s * 0.6, s * 0.28); }
        void sb;
      });
    });
  K('hydrant', (it, r) => { it.len = 1; it.x = R2(r, 4.3, 4.6); it.gap = R2(r, 2, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      groundShadow(c, it.side * it.x, z, 0.3, 0.3, 0.25);
      cyl(c, X, Y - u * 0.8, u * 0.4, u * 0.8, '#d62828');
      c.fillStyle = F('#b51f1f'); c.beginPath(); c.arc(X, Y - u * 0.8, u * 0.22, Math.PI, TAU); c.fill();
      c.fillStyle = F('#e63946'); c.fillRect(X - u * 0.34, Y - u * 0.6, u * 0.68, u * 0.15);
      c.fillStyle = F('#f2c230'); c.fillRect(X - u * 0.05, Y - u * 1.08, u * 0.1, u * 0.1);
    });
  K('nylamp', (it, r) => { it.len = 1; it.x = R2(r, 4.3, 4.5); it.gap = R2(r, 3, 7); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, dir = -it.side;
      c.fillStyle = F('#3e4a43'); c.fillRect(X - u * 0.09, Y - u * 6.2, u * 0.18, u * 6.2);
      c.strokeStyle = F('#3e4a43'); c.lineWidth = u * 0.14; c.beginPath(); c.moveTo(X, Y - u * 6.1); c.quadraticCurveTo(X, Y - u * 6.9, X + dir * u * 1.6, Y - u * 6.8); c.stroke();
      c.fillStyle = F('#4b5a52'); c.beginPath(); c.ellipse(X + dir * u * 1.8, Y - u * 6.75, u * 0.55, u * 0.18, 0, 0, TAU); c.fill();
      c.fillStyle = '#fff1c4'; c.beginPath(); c.ellipse(X + dir * u * 1.8, Y - u * 6.65, u * 0.4, u * 0.08, 0, 0, TAU); c.fill();
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; glow(c, X + dir * u * 1.8, Y - u * 6.5, u * 1.8, '#ffd98a', 0.55 * GA); c.globalCompositeOperation = op;
    });
  K('subway', (it, r) => { it.len = 4; it.x = 4.6; it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.5, z1 = zF - 0.5;
      // Treppenschacht (dunkel) + Geländer
      c.beginPath(); qY(c, sd * (it.x + 0.2), sd * (it.x + 1.8), 0.02, Math.max(z0, ZCLIP), z1); fillPath(c, F('#14161a'));
      if (z0 >= ZCLIP) { c.beginPath(); qZ(c, sd * (it.x + 0.2), sd * (it.x + 1.8), 0, 1.05, z0); fillPath(c, 'rgba(30,70,40,0.55)'); }
      c.beginPath(); qX(c, sd * (it.x + 0.2), 0.95, 1.05, Math.max(z0, ZCLIP), z1); qX(c, sd * (it.x + 1.8), 0.95, 1.05, Math.max(z0, ZCLIP), z1); fillPath(c, F('#2f6b3f'));
      for (const zz of [z0, z1]) { if (zz < ZCLIP) continue; const s = sOf(zz); for (const xx of [it.x + 0.2, it.x + 1.8]) { const X = pX(sd * xx, s); c.fillStyle = F('#2f6b3f'); c.fillRect(X - s * 0.05, pY(2.2, s), s * 0.1, s * 2.2); c.fillStyle = '#7dffa0'; c.beginPath(); circ(c, X, pY(2.35, s), s * 0.2); c.fill(); glow(c, X, pY(2.35, s), s * 0.9 + 2, '#8affb0', 0.6 * GA); } }
      if (z0 >= ZCLIP) signZ(c, sd * (it.x + 1), z0, 1.5, 1.4, 0.3, 'SUBWAY', '#14161a', '#ffffff');
    });
  K('hotdog', (it, r) => { it.len = 3; it.x = 4.5; it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const sd = it.side, z = zN + 0.8; groundShadow(c, sd * (it.x + 0.6), z + 0.7, 1, 0.9, 0.2);
      cube(c, sd, it.x, 1.2, 0.35, 1.3, z, z + 1.6, wallCol('#d9dde2', sd), '#c3c8ce', '#eef1f4');
      c.beginPath(); qX(c, sd * it.x - sd * 0.01, 0.7, 1.0, Math.max(z, ZCLIP), z + 1.6); fillPath(c, F('#e63946'));
      if (z < ZCLIP) return; const s = sOf(z + 0.8), X = pX(sd * (it.x + 0.6), s), Y = pY(1.3, s);
      c.fillStyle = F('#222'); c.beginPath(); circ(c, pX(sd * it.x, sOf(z + 0.3)), pY(0.3, sOf(z + 0.3)), sOf(z + 0.3) * 0.28); circ(c, pX(sd * it.x, sOf(z + 1.3)), pY(0.3, sOf(z + 1.3)), sOf(z + 1.3) * 0.28); c.fill();
      c.fillStyle = F('#d1d5db'); c.fillRect(X - s * 0.04, Y - s * 1.5, s * 0.08, s * 1.5);
      for (let k = 0; k < 6; k++) { c.fillStyle = F(k % 2 ? '#ffd23f' : '#2f7fd6'); c.beginPath(); c.moveTo(X, Y - s * 1.9); c.lineTo(X - s * 1.2 + k * s * 0.4, Y - s * 1.35); c.lineTo(X - s * 0.8 + k * s * 0.4, Y - s * 1.35); c.fill(); }
    });
  K('torchtower', (it, r) => { it.len = 10; it.x = R2(r, 9, 11); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      // Art-déco-Turm (eigene Form): gestufte Krone mit Bögen und Nadel
      const sd = it.side, col = '#c9c2b4', z0 = zN + 1, d = 8;
      cube(c, sd, it.x, d, 0, 60, z0, z0 + 8, wallCol(col, sd), frontCol(col), null);
      const ys = []; for (let y = 4; y < 58; y += 2.4) ys.push(y);
      winX(c, sd * it.x, z0, z0 + 8, ys, 1.5, 1.5, 0.7, { glass: '#384056', lit: '#ffe6a0', litP: 40, seed: it.seed });
      winZ(c, sd * it.x, sd * (it.x + d), z0, ys, 1.5, 1.5, 0.7, { glass: '#384056', lit: '#ffe6a0', litP: 40, seed: it.seed });
      let y = 60, w = 8, zz = z0;
      for (let k = 0; k < 4; k++) { const nw = w - 1.6; zz += 0.8; cube(c, sd, it.x + (8 - nw) / 2, nw, y, y + 4, zz, zz + nw, wallCol('#d8d2c4', sd), frontCol('#d8d2c4'), null); y += 4; w = nw; }
      const zc = z0 + 4; if (zc < ZCLIP) return; const s = sOf(zc), X = pX(sd * (it.x + 4), s), Y = pY(y, s);
      c.fillStyle = F('#e6e1d6'); c.beginPath(); c.moveTo(X - s * 1.4, Y); c.lineTo(X, Y - s * 7); c.lineTo(X + s * 1.4, Y); c.fill();
      c.fillStyle = F('#b5ada0'); c.fillRect(X - s * 0.1, Y - s * 16, s * 0.2, s * 9);
      if (Math.sin(TT * 2.5) > 0) glow(c, X, Y - s * 16, s * 1.5 + 3, '#ff5050', 0.9 * GA);
      c.fillStyle = F('#ffe6a0'); c.beginPath(); for (let k = 0; k < 5; k++) { const yy = Y - s * (0.6 + k * 1.2), ww = s * (2.2 - k * 0.4); c.rect(X - ww / 2, yy - s * 0.2, ww, s * 0.18); } c.fill();
    });

  // ---------- 6 Strand ----------
  K('umbrella', (it, r) => { it.len = 3; it.x = R2(r, 5.0, 6.5); it.gap = R2(r, 1, 4); it.cols = P2(r, [['#e63946', '#ffffff'], ['#2f7fd6', '#ffffff'], ['#ffd23f', '#ff7b54'], ['#2bb673', '#ffffff'], ['#a855f7', '#f9a8d4']]); it.tw = P2(r, ['#ff7b54', '#3b82f6', '#22c55e', '#f472b6']); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; const sd = it.side;
      // Handtuch
      c.beginPath(); qY(c, sd * (it.x - 0.2), sd * (it.x + 0.9), 0.02, Math.max(z - 1.0, ZCLIP), z + 0.9); fillPath(c, F(it.tw));
      c.beginPath(); qY(c, sd * (it.x - 0.2), sd * (it.x + 0.9), 0.025, Math.max(z - 0.2, ZCLIP), z + 0.1); fillPath(c, F('#ffffff'));
      bp(sd * (it.x + 0.4), 0, z); const u = BS, X = BX, Y = BY, tilt = -sd * 0.25 + Math.sin(TT + it.seed) * 0.03;
      if (z > 4) { c.fillStyle = 'rgba(0,0,0,0.12)'; c.beginPath(); ell(c, X - sd * u * 0.6, Y + u * 0.1, u * 1.7, u * 0.4); c.fill(); }
      const tx = X + Math.sin(tilt) * u * 2.6, ty = Y - Math.cos(tilt) * u * 2.6;
      c.strokeStyle = F('#e8e2d6'); c.lineWidth = Math.max(1, u * 0.08); c.beginPath(); c.moveTo(X, Y); c.lineTo(tx, ty); c.stroke();
      const n = 8, R = u * 1.6;
      for (let k = 0; k < n; k++) {
        const a0 = Math.PI + k * Math.PI / n + tilt, a1 = Math.PI + (k + 1) * Math.PI / n + tilt;
        c.fillStyle = F(it.cols[k % 2]); c.beginPath(); c.moveTo(tx + Math.sin(tilt) * u * 0.5, ty - Math.cos(tilt) * u * 0.5);
        c.lineTo(tx + Math.cos(a0) * R, ty + Math.sin(a0) * R * 0.45 + u * 0.35); c.quadraticCurveTo(tx + Math.cos((a0 + a1) / 2) * R * 1.05, ty + Math.sin((a0 + a1) / 2) * R * 0.5 + u * 0.5, tx + Math.cos(a1) * R, ty + Math.sin(a1) * R * 0.45 + u * 0.35); c.fill();
      }
    });
  K('lifeguard', (it, r) => { it.len = 3; it.x = R2(r, 5.4, 6.4); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.5, z1 = zF - 0.5, x0 = it.x, x1 = it.x + 2;
      if (z1 < ZCLIP) return;
      groundShadow(c, sd * (x0 + 1), center(z0, z1), 1.6, 1.4, 0.18);
      c.strokeStyle = F('#a8794a'); c.lineWidth = Math.max(1, sOf(Math.max(z0, ZCLIP)) * 0.14);
      c.beginPath();
      for (const zz of [z0, z1]) { if (zz < ZCLIP) continue; const s = sOf(zz); for (const xx of [x0, x1]) { c.moveTo(pX(sd * xx, s), pY(0, s)); c.lineTo(pX(sd * (xx + (xx === x0 ? 0.3 : -0.3)), s), pY(3, s)); } c.moveTo(pX(sd * x0, s), pY(0.6, s)); c.lineTo(pX(sd * x1, s), pY(2.4, s)); }
      c.stroke();
      cube(c, sd, x0 + 0.1, 1.8, 3, 4.8, z0, z1, wallCol('#e63946', sd), '#d12f3c', null);
      c.beginPath(); qX(c, sd * (x0 + 0.1) - sd * 0.01, 3.6, 4.4, Math.max(z0 + 0.25, ZCLIP), z1 - 0.25); fillPath(c, F('#ffffff'));
      if (z0 >= ZCLIP) { c.beginPath(); qZ(c, sd * (x0 + 0.3), sd * (x0 + 1.7), 3.5, 4.5, z0); fillPath(c, F('#ffffff')); }
      c.beginPath(); qY(c, sd * (x0 - 0.2), sd * (x0 + 2.1), 5.0, Math.max(z0 - 0.3, ZCLIP), z1 + 0.3); fillPath(c, F('#ffd23f'));
      const zc = center(z0, z1); if (zc > ZCLIP) { const s = sOf(zc), X = pX(sd * (x0 + 1), s); pole(c, X, pY(5, s), s, 2.2, 0.06, '#ddd'); flag(c, X, pY(7.1, s), s * 1.1, s * 0.7, ['#e63946', '#ffd23f'], it.seed, -sd);
        const rx = pX(sd * x0, sOf(z0 + 0.6)), ry = pY(2.2, sOf(z0 + 0.6)), rs = sOf(z0 + 0.6); c.strokeStyle = F('#ff7b54'); c.lineWidth = rs * 0.16; c.beginPath(); c.arc(rx, ry, rs * 0.38, 0, TAU); c.stroke(); }
    });
  K('surfboards', (it, r) => { it.len = 3; it.x = R2(r, 5, 6); it.gap = R2(r, 1, 4); it.cols = [P2(r, ['#ff7b54', '#22d3ee', '#facc15']), P2(r, ['#a855f7', '#34d399', '#f472b6']), P2(r, ['#3b82f6', '#fb923c', '#ffffff'])]; },
    (c, it, zN, zF) => {
      for (let i = 2; i >= 0; i--) {
        const z = zN + 0.6 + i * 0.8; if (z < -1) continue; bp(it.side * (it.x + i * 0.2), 0, z); const u = BS, X = BX, Y = BY, a = (i - 1) * 0.12;
        c.save(); c.translate(X, Y); c.rotate(a);
        c.fillStyle = F(it.cols[i]); c.beginPath(); c.ellipse(0, -u * 1.3, u * 0.34, u * 1.35, 0, 0, TAU); c.fill();
        c.fillStyle = F('#ffffff'); c.fillRect(-u * 0.04, -u * 2.5, u * 0.08, u * 2.4);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(-u * 0.12, -u * 1.6, u * 0.08, u * 0.7, 0, 0, TAU); c.fill();
        c.restore();
      }
    });
  K('sandcastle', (it, r) => { it.len = 3; it.x = R2(r, 4.8, 5.8); it.gap = R2(r, 1, 4); },
    (c, it, zN, zF) => {
      const sd = it.side, z = zN + 0.8; if (z < -1) return;
      cube(c, sd, it.x, 1.6, 0, 0.6, z, z + 1.4, wallCol('#e2c27e', sd), '#d4b26b', '#ecd096');
      for (const [dx, dz] of [[0, 0], [1.2, 0], [0, 1.0], [1.2, 1.0]]) cube(c, sd, it.x + dx, 0.4, 0, 1.1, z + dz, z + dz + 0.4, wallCol('#dcb872', sd), '#cfa962', '#ecd096');
      if (z >= ZCLIP) { const s = sOf(z), X = pX(sd * (it.x + 0.2), s); pole(c, X, pY(1.1, s), s, 0.7, 0.04, '#7a5232'); flag(c, X, pY(1.8, s), s * 0.4, s * 0.25, ['#e63946'], it.seed, -sd); }
      const zb = z + 2; if (zb > ZCLIP) { const s = sOf(zb), X = pX(sd * (it.x + 0.8), s), Y = pY(0, s); c.fillStyle = F('#ff4d6d'); c.beginPath(); c.moveTo(X - s * 0.3, Y - s * 0.6); c.lineTo(X + s * 0.3, Y - s * 0.6); c.lineTo(X + s * 0.22, Y); c.lineTo(X - s * 0.22, Y); c.fill(); c.fillStyle = F('#c9184a'); c.fillRect(X - s * 0.32, Y - s * 0.65, s * 0.64, s * 0.08); }
    });
  K('towel', (it, r) => { it.len = 3; it.x = R2(r, 4.7, 5.6); it.gap = R2(r, 1, 3); it.col = P2(r, ['#f472b6', '#38bdf8', '#facc15', '#a3e635']); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.4;
      c.beginPath(); qY(c, sd * it.x, sd * (it.x + 1.1), 0.02, Math.max(z0, ZCLIP), z0 + 2); fillPath(c, F(it.col));
      c.beginPath(); for (let k = 0; k < 4; k++) qY(c, sd * it.x, sd * (it.x + 1.1), 0.025, Math.max(z0 + 0.3 + k * 0.45, ZCLIP), z0 + 0.5 + k * 0.45); fillPath(c, F('#ffffff'));
      const zb = z0 + 1; if (zb < ZCLIP) return; const s = sOf(zb), X = pX(sd * (it.x + 1.7), s), Y = pY(0.42, s), rr2 = s * 0.42;
      const cols = ['#e63946', '#ffffff', '#3b82f6', '#ffd23f'];
      for (let k = 0; k < 4; k++) { c.fillStyle = F(cols[k]); c.beginPath(); c.moveTo(X, Y); c.arc(X, Y, rr2, k * Math.PI / 2 + TT * 0.5, (k + 1) * Math.PI / 2 + TT * 0.5); c.fill(); }
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); circ(c, X - rr2 * 0.35, Y - rr2 * 0.35, rr2 * 0.25); c.fill();
    });
  K('crab', (it, r) => { it.len = 2; it.x = R2(r, 4.8, 6); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; const walk = Math.sin(TT * 0.8 + it.seed) * 0.6;
      bp(it.side * (it.x + walk), 0, z); const u = BS, X = BX, Y = BY, l = Math.sin(TT * 10) * u * 0.05;
      c.strokeStyle = F('#c2410c'); c.lineWidth = Math.max(1, u * 0.06);
      c.beginPath(); for (let k = -1; k <= 1; k += 2) for (let j = 0; j < 3; j++) { c.moveTo(X + k * u * 0.2, Y - u * 0.18); c.lineTo(X + k * u * (0.45 + j * 0.06), Y - u * 0.05 + (j % 2 ? l : -l)); } c.stroke();
      c.fillStyle = F('#f97316'); c.beginPath(); ell(c, X, Y - u * 0.22, u * 0.32, u * 0.18); c.fill();
      c.beginPath(); circ(c, X - u * 0.42, Y - u * 0.42, u * 0.12); circ(c, X + u * 0.42, Y - u * 0.42, u * 0.12); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); circ(c, X - u * 0.1, Y - u * 0.42, u * 0.07); circ(c, X + u * 0.1, Y - u * 0.42, u * 0.07); c.fill();
      c.fillStyle = '#111'; c.beginPath(); circ(c, X - u * 0.1, Y - u * 0.42, u * 0.035); circ(c, X + u * 0.1, Y - u * 0.42, u * 0.035); c.fill();
    });
  K('beachhut', (it, r) => { it.n = P2(r, [2, 3]); it.len = it.n * 2.6; it.x = R2(r, 6, 7); it.gap = R2(r, 1, 3); it.cols = [0, 1, 2].map(() => P2(r, ['#ff7b54', '#38bdf8', '#facc15', '#34d399', '#f472b6', '#a78bfa'])); },
    (c, it, zN, zF) => {
      const sd = it.side;
      for (let i = it.n - 1; i >= 0; i--) {
        const z0 = zN + i * 2.6 + 0.2, z1 = z0 + 2.2, col = it.cols[i];
        cube(c, sd, it.x, 2.2, 0, 2.6, z0, z1, wallCol(col, sd), frontCol(col), null);
        if (sOf(Math.max(z0, ZCLIP)) > 6) { c.beginPath(); for (let k = 1; k < 6; k++) qX(c, sd * it.x - sd * 0.01, k * 0.45, k * 0.45 + 0.05, Math.max(z0, ZCLIP), z1); fillPath(c, F(sh(col, -0.2))); }
        c.beginPath(); qX(c, sd * it.x - sd * 0.02, 0, 1.9, Math.max(z0 + 0.6, ZCLIP), z1 - 0.6); fillPath(c, F('#ffffff'));
        roofCross(c, sd, it.x - 0.1, 2.4, 2.6, 1.0, z0 - 0.1, z1 + 0.1, wallCol(col, sd), '#f4f1ea');
      }
    });
  K('kiosk', (it, r) => { it.len = 5; it.x = R2(r, 6, 7); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.5, z1 = zF - 0.5, col = '#fff1f2';
      cube(c, sd, it.x, 3, 0, 3, z0, z1, wallCol(col, sd), frontCol(col), '#f9a8d4');
      c.beginPath(); qX(c, sd * it.x - sd * 0.01, 1.0, 2.2, Math.max(z0 + 0.4, ZCLIP), z1 - 0.4); fillPath(c, F('#5b3a29'));
      c.beginPath(); qX(c, sd * it.x - sd * 0.02, 0, 1.0, Math.max(z0, ZCLIP), z1); fillPath(c, F('#f472b6'));
      const n = 8; for (let k = 0; k < n; k++) { const za = z0 + (z1 - z0) * k / n, zb = za + (z1 - z0) / n; if (zb < ZCLIP) continue; const sa = sOf(Math.max(za, ZCLIP)), sb = sOf(zb); c.fillStyle = F(k % 2 ? '#ffffff' : '#f472b6'); c.beginPath(); c.moveTo(pX(sd * it.x, sa), pY(2.6, sa)); c.lineTo(pX(sd * it.x, sb), pY(2.6, sb)); c.lineTo(pX(sd * (it.x - 1), sb), pY(2.1, sb)); c.lineTo(pX(sd * (it.x - 1), sa), pY(2.1, sa)); c.fill(); }
      // Riesen-Eiswaffel auf dem Dach
      const zc = center(z0, z1); if (zc < ZCLIP) return; const s = sOf(zc), X = pX(sd * (it.x + 1.5), s), Y = pY(3, s);
      c.fillStyle = F('#e0a458'); c.beginPath(); c.moveTo(X - s * 0.7, Y - s * 1.6); c.lineTo(X + s * 0.7, Y - s * 1.6); c.lineTo(X, Y); c.fill();
      if (s > 5) { c.strokeStyle = F('#b7793a'); c.lineWidth = s * 0.04; c.beginPath(); for (let k = -2; k <= 2; k++) { c.moveTo(X + k * s * 0.25, Y - s * 1.6); c.lineTo(X + k * s * 0.05 + s * 0.2, Y - s * 0.4); } c.stroke(); }
      c.fillStyle = F('#ffb3c8'); c.beginPath(); circ(c, X - s * 0.25, Y - s * 1.9, s * 0.5); circ(c, X + s * 0.3, Y - s * 1.85, s * 0.45); c.fill();
      c.fillStyle = F('#fff3d6'); c.beginPath(); circ(c, X, Y - s * 2.5, s * 0.5); c.fill();
      c.fillStyle = F('#e63946'); c.beginPath(); circ(c, X + s * 0.05, Y - s * 3.05, s * 0.16); c.fill();
      signX(c, sd * it.x - sd * 0.03, zc, 2.75, 3.5, 0.5, 'EIS', '#f472b6', '#ffffff');
    });

  // ---------- 7 Kreuzfahrtschiff ----------
  K('lifeboat', (it, r) => { it.len = 7; it.x = R2(r, 5.6, 6.6); it.gap = R2(r, 0.5, 2); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.8, z1 = zF - 0.8, x0 = it.x + 0.4, w = 1.9, y0 = 1.6;
      if (z1 < ZCLIP) return;
      // Davits
      for (const zz of [z0 + 0.6, z1 - 0.6]) { if (zz < ZCLIP) continue; const s = sOf(zz); c.strokeStyle = F('#d7dde3'); c.lineWidth = Math.max(1, s * 0.16); c.beginPath(); c.moveTo(pX(sd * (x0 + w + 0.6), s), pY(0, s)); c.lineTo(pX(sd * (x0 + w + 0.6), s), pY(4.2, s)); c.quadraticCurveTo(pX(sd * (x0 + w / 2), s), pY(4.6, s), pX(sd * (x0 + w / 2), s), pY(3.9, s)); c.stroke(); }
      // Rumpf (gerundet) orange
      const zm = Math.max(z0, ZCLIP), s0 = sOf(zm), s1 = sOf(z1), xa = sd * x0;
      c.fillStyle = F(wallCol('#ff7a1a', sd)); c.beginPath();
      c.moveTo(pX(xa, s0), pY(y0 + 0.9, s0)); c.lineTo(pX(xa, s1), pY(y0 + 0.9, s1)); c.quadraticCurveTo(pX(xa + sd * 0.4, s1), pY(y0, s1), pX(xa + sd * w / 2, s1), pY(y0, s1)); c.lineTo(pX(xa + sd * w / 2, s0), pY(y0, s0)); c.quadraticCurveTo(pX(xa + sd * 0.4, s0), pY(y0, s0), pX(xa, s0), pY(y0 + 0.9, s0)); c.fill();
      if (z0 >= ZCLIP) { const s = sOf(z0); c.fillStyle = F('#e86a12'); c.beginPath(); c.ellipse(pX(sd * (x0 + w / 2), s), pY(y0 + 0.9, s), w * s / 2, s * 0.9, 0, 0, Math.PI); c.fill(); }
      cube(c, sd, x0 + 0.1, w - 0.2, y0 + 0.9, y0 + 1.9, z0 + 0.6, z1 - 0.6, wallCol('#ffffff', sd), '#e8edf2', '#f4f7fa');
      winX(c, sd * (x0 + 0.1), z0 + 0.6, z1 - 0.6, [y0 + 1.2], 0.45, 0.9, 0.5, { glass: '#3b6b8f', seed: it.seed });
      c.beginPath(); qX(c, xa - sd * 0.01, y0 + 0.75, y0 + 0.9, zm, z1); fillPath(c, F('#ffffff'));
    });
  K('deckchairs', (it, r) => { it.len = 7; it.x = R2(r, 4.6, 5.2); it.gap = R2(r, 0.5, 2); it.col = P2(r, ['#2f7fd6', '#14b8a6', '#f97316', '#e11d48']); },
    (c, it, zN, zF) => {
      const sd = it.side;
      for (let i = 3; i >= 0; i--) {
        const z = zN + 0.7 + i * 1.6; if (z < ZCLIP) continue;
        const s = sOf(z), x0 = pX(sd * (it.x + 0.2), s), x1 = pX(sd * (it.x + 2.2), s), Y = pY(0, s);
        c.fillStyle = 'rgba(0,0,0,0.15)'; c.fillRect(Math.min(x0, x1), Y - s * 0.05, Math.abs(x1 - x0), s * 0.12);
        c.strokeStyle = F('#f4f7fa'); c.lineWidth = Math.max(1, s * 0.07);
        c.beginPath(); c.moveTo(x0, Y); c.lineTo(x0, Y - s * 0.45); c.lineTo(pX(sd * (it.x + 1.6), s), Y - s * 0.45); c.lineTo(x1, Y - s * 1.2); c.moveTo(pX(sd * (it.x + 1.6), s), Y); c.lineTo(pX(sd * (it.x + 1.6), s), Y - s * 0.45); c.stroke();
        c.strokeStyle = F(it.col); c.lineWidth = Math.max(1, s * 0.22); c.lineCap = 'round';
        c.beginPath(); c.moveTo(x0, Y - s * 0.55); c.lineTo(pX(sd * (it.x + 1.55), s), Y - s * 0.55); c.lineTo(pX(sd * (it.x + 2.1), s), Y - s * 1.2); c.stroke(); c.lineCap = 'butt';
        if (i === 1 && s > 6) { c.fillStyle = F('#ffffff'); c.beginPath(); ell(c, pX(sd * (it.x + 0.8), s), Y - s * 0.75, s * 0.32, s * 0.12); c.fill(); }
      }
    });
  K('superstructure', (it, r) => { it.len = R2(r, 16, 24); it.x = R2(r, 5.4, 6); it.dep = 6; it.fl = P2(r, [2, 3, 3]); it.h = it.fl * 2.7; it.gap = R2(r, 0.5, 2); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, zn = Math.max(zN, ZCLIP), h = it.h;
      c.beginPath(); qY(c, xi, xi - sd * 0.7, 0.01, zn, zF); fillPath(c, 'rgba(0,0,0,0.12)');
      for (let f = it.fl - 1; f >= 0; f--) {
        const xin = it.x + f * 0.9, y0 = f * 2.7, y1 = y0 + 2.7;
        cube(c, sd, xin, it.dep - f * 0.9, y0, y1, zN + f * 0.6, zF - f * 0.6, wallCol('#f6f8fa', sd), '#e3e8ee', '#ffffff');
        const xx = sd * xin;
        // Fensterband
        c.beginPath(); qX(c, xx - sd * 0.01, y0 + 0.9, y0 + 2.1, Math.max(zN + f * 0.6 + 0.6, ZCLIP), zF - f * 0.6 - 0.6); fillPath(c, F('#1f4f7a'));
        if (sOf(zn) > 6) { c.beginPath(); for (let zz = zN + f * 0.6 + 1.6; zz < zF - f * 0.6 - 0.6; zz += 1.6) { if (zz < ZCLIP) continue; qX(c, xx - sd * 0.02, y0 + 0.9, y0 + 2.1, zz - 0.05, zz + 0.05); } fillPath(c, F('#e3e8ee')); c.beginPath(); qX(c, xx - sd * 0.02, y0 + 1.6, y0 + 2.05, Math.max(zN + f * 0.6 + 0.6, ZCLIP), zF - f * 0.6 - 0.6); fillPath(c, 'rgba(160,210,240,0.35)'); }
        // Reling oben
        c.beginPath(); qX(c, xx - sd * 0.02, y1 - 0.1, y1, Math.max(zN + f * 0.6, ZCLIP), zF - f * 0.6); fillPath(c, F('#2f6fb3'));
        if (zN + f * 0.6 >= ZCLIP) winZ(c, xx, sd * (it.x + it.dep), zN + f * 0.6, [y0 + 0.9], 1.2, 1.4, 0.9, { glass: '#1f4f7a', seed: it.seed + f });
      }
      // Bullaugen + Tür unten
      if (sOf(zn) > 5) { c.fillStyle = F('#2b4f6e'); c.beginPath(); for (let zz = zN + 1; zz < zF - 1; zz += 1.4) { if (zz < ZCLIP) continue; const s = sOf(zz); circ(c, pX(xi - sd * 0.01, s), pY(0.55, s), s * 0.22); } c.fill(); }
      doorX(c, xi, zN + it.len * 0.4, 1.2, 2.2, '#9fb3c4', '#ffffff');
      const zc = zN + it.len * 0.5; if (zc > ZCLIP) signX(c, xi - sd * 0.02, zc + 3, h - 0.4, 6, 0.6, 'SONNENDECK', '#2f6fb3', '#ffffff');
    });
  K('pool', (it, r) => { it.len = 9; it.x = R2(r, 4.6, 5.2); it.gap = R2(r, 1, 3); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.5, z1 = zF - 0.5, x0 = it.x, x1 = it.x + 3.2;
      if (z1 < ZCLIP) return;
      cube(c, sd, x0, x1 - x0, 0, 0.5, z0, z1, wallCol('#e6edf2', sd), '#d5dee5', '#f4f7fa');
      c.beginPath(); qY(c, sd * (x0 + 0.2), sd * (x1 - 0.2), 0.48, Math.max(z0 + 0.2, ZCLIP), z1 - 0.2); fillPath(c, F('#2ec4e6'));
      // Wellen-Glanz
      const sa = sOf(Math.max(z0 + 0.4, ZCLIP)); if (sa > 4) { c.strokeStyle = 'rgba(255,255,255,' + 0.6 * GA + ')'; c.lineWidth = Math.max(1, sa * 0.04); c.beginPath(); for (let k = 0; k < 7; k++) { const zz = z0 + 0.6 + ((k * 1.1 + TT * 0.6) % 7.6); if (zz > z1 - 0.3 || zz < ZCLIP) continue; const s = sOf(zz), xa = pX(sd * (x0 + 0.5 + (k % 3) * 0.7), s); c.moveTo(xa, pY(0.49, s)); c.quadraticCurveTo(xa + s * 0.3, pY(0.49, s) - s * 0.05, xa + s * 0.6, pY(0.49, s)); } c.stroke(); }
      // Schwimmring
      const zr = z0 + 3 + Math.sin(TT * 0.7) * 0.4; if (zr > ZCLIP) { const s = sOf(zr), X = pX(sd * (x0 + 1.6), s), Y = pY(0.5, s); c.strokeStyle = F('#ff5b4a'); c.lineWidth = s * 0.18; c.beginPath(); ell(c, X, Y, s * 0.4, s * 0.14); c.stroke(); }
      // Leiter
      if (z0 + 0.5 > ZCLIP) { const s = sOf(z0 + 0.6), X = pX(sd * (x0 + 0.1), s); c.strokeStyle = F('#c9d3dc'); c.lineWidth = Math.max(1, s * 0.06); c.beginPath(); c.moveTo(X, pY(0.5, s)); c.lineTo(X, pY(1.4, s)); c.quadraticCurveTo(X, pY(1.6, s), X + sd * s * 0.3, pY(1.6, s)); c.stroke(); }
    });
  K('funnel', (it, r) => { it.len = 6; it.x = R2(r, 6.5, 7.5); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.5, d = 4.5;
      cube(c, sd, it.x, 3.4, 0, 13, z0, z0 + d, wallCol('#e8443a', sd), '#cf372e', null);
      c.beginPath(); qX(c, sd * it.x - sd * 0.01, 8, 9.2, Math.max(z0, ZCLIP), z0 + d); fillPath(c, F('#ffffff'));
      c.beginPath(); qX(c, sd * it.x - sd * 0.01, 9.2, 10, Math.max(z0, ZCLIP), z0 + d); fillPath(c, F('#2f6fb3'));
      cube(c, sd, it.x, 3.4, 13, 14.2, z0, z0 + d, wallCol('#1f2937', sd), '#111827', '#374151');
      if (z0 >= ZCLIP) { c.beginPath(); qZ(c, sd * it.x, sd * (it.x + 3.4), 8, 9.2, z0); fillPath(c, F('#f0f0f0')); c.beginPath(); qZ(c, sd * it.x, sd * (it.x + 3.4), 9.2, 10, z0); fillPath(c, F('#2a63a0')); }
      const zc = z0 + d / 2; if (zc < ZCLIP) return; const s = sOf(zc), X = pX(sd * (it.x + 1.7), s), Y = pY(14.2, s);
      for (let i = 0; i < 6; i++) { const ph = (TT * 0.35 + i / 6) % 1, rr2 = s * (1 + ph * 2.4); glow(c, X - sd * s * ph * 5, Y - s * ph * 6, rr2, '#e5e7eb', 0.75 * (1 - ph) * GA); }
    });
  K('mast', (it, r) => { it.len = 3; it.x = R2(r, 6, 7); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#f4f7fa'); c.beginPath(); c.moveTo(X - u * 0.3, Y); c.lineTo(X - u * 0.12, Y - u * 14); c.lineTo(X + u * 0.12, Y - u * 14); c.lineTo(X + u * 0.3, Y); c.fill();
      c.fillRect(X - u * 1.4, Y - u * 9.5, u * 2.8, u * 0.2);
      const a = TT * 2.2, w = Math.cos(a) * u * 1.6; c.fillStyle = F('#374151'); c.fillRect(X - Math.abs(w), Y - u * 14.3, Math.abs(w) * 2, u * 0.3);
      if (Math.sin(TT * 3) > 0) glow(c, X, Y - u * 14.6, u * 0.8 + 2, '#ff5050', 0.9 * GA);
      // Wimpelleine
      const cols = ['#e63946', '#ffd23f', '#2bb673', '#2f7fd6', '#f97316'];
      for (let k = 0; k < 8; k++) { const t2 = k / 8, x = X + -it.side * u * (0.3 + t2 * 5), y = Y - u * (13.5 - t2 * 10) + Math.sin(t2 * 3) * u * 0.6; c.fillStyle = F(cols[k % 5]); c.beginPath(); c.moveTo(x, y); c.lineTo(x - it.side * u * 0.45, y); c.lineTo(x - it.side * u * 0.22, y + u * 0.55 + Math.sin(TT * 6 + k) * u * 0.08); c.fill(); }
    });
  K('bar', (it, r) => { it.len = 6; it.x = R2(r, 5, 5.8); it.gap = R2(r, 1, 3); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.6, z1 = zF - 0.6;
      cube(c, sd, it.x + 0.4, 2.4, 0, 1.15, z0 + 0.5, z1 - 0.5, wallCol('#8a5a32', sd), '#7a4e2d', '#c49a6c');
      for (const zz of [z0 + 0.3, z1 - 0.3]) { if (zz < ZCLIP) continue; const s = sOf(zz); c.fillStyle = F('#7a5232'); c.fillRect(pX(sd * (it.x + 0.6), s) - s * 0.08, pY(3, s), s * 0.16, s * 3); }
      c.beginPath(); qY(c, sd * (it.x - 0.3), sd * (it.x + 3.4), 3.0, Math.max(z0 - 0.4, ZCLIP), z1 + 0.4); fillPath(c, F('#d9b26a'));
      c.beginPath(); qX(c, sd * (it.x - 0.3), 2.5, 3.0, Math.max(z0 - 0.4, ZCLIP), z1 + 0.4); fillPath(c, F('#c79a4f'));
      if (sOf(Math.max(z0, ZCLIP)) > 6) { c.strokeStyle = F('#a87d3a'); c.lineWidth = 1; c.beginPath(); for (let zz = z0 - 0.3; zz < z1 + 0.4; zz += 0.25) { if (zz < ZCLIP) continue; const s = sOf(zz); c.moveTo(pX(sd * (it.x - 0.3), s), pY(3, s)); c.lineTo(pX(sd * (it.x - 0.3), s), pY(2.45, s)); } c.stroke(); }
      for (let k = 0; k < 3; k++) { const zz = z0 + 1 + k * 1.3; if (zz < ZCLIP) continue; const s = sOf(zz), X = pX(sd * (it.x + 0.1), s), Y = pY(0, s); c.fillStyle = F('#c9d3dc'); c.fillRect(X - s * 0.04, Y - s * 0.8, s * 0.08, s * 0.8); c.fillStyle = F('#e11d48'); c.beginPath(); ell(c, X, Y - s * 0.82, s * 0.28, s * 0.09); c.fill(); }
      signX(c, sd * (it.x + 0.4) - sd * 0.01, center(z0, z1), 0.7, 3, 0.5, 'SAFTBAR', '#7a4e2d', '#ffe9a8');
    });

  // ---------- 8 Dubai ----------
  K('glasstower', (it, r) => { it.len = R2(r, 9, 14); it.x = R2(r, 8, 10.5); it.dep = 11; it.h = R2(r, 30, 75); it.gap = R2(r, 3, 9);
      it.col = P2(r, ['#4f9cc7', '#5fb3a8', '#8fb4d6', '#5b86c4', '#cfa95a', '#7aa9cf', '#9fc6d9']); it.top = P2(r, ['slant', 'spire', 'flat', 'round', 'notch']); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, h = it.h, zn = Math.max(zN, ZCLIP), col = it.col;
      c.beginPath(); qY(c, xi, xi - sd * 1.4, 0.01, zn, zF); fillPath(c, 'rgba(90,60,20,0.16)');
      // Glasfassade mit Himmelsspiegelung (Verlauf oben hell → unten dunkler) in 6 Bändern
      const bands = 6;
      for (let b = 0; b < bands; b++) {
        const y0 = h * b / bands, y1 = h * (b + 1) / bands, k = 1 - b / (bands - 1);
        c.beginPath(); qX(c, xi, y0, y1 + 0.02, zn, zF); fillPath(c, F(wallWithK(col, sd, k)));
        if (zN >= ZCLIP) { c.beginPath(); qZ(c, xi, sd * (it.x + it.dep), y0, y1 + 0.02, zN); fillPath(c, F(sh(wallWithK(col, sd, k), -0.12))); }
      }
      const sN = sOf(zn);
      // Himmelsspiegelung: zwei schräge helle Bänder über die Fassade
      const sa = sOf(zn), sb = sOf(zF), ref = (za, zb, zc2, zd, a) => {
        const s1 = sOf(Math.max(za, ZCLIP)), s2 = sOf(Math.max(zb, ZCLIP)), s3 = sOf(Math.max(zc2, ZCLIP)), s4 = sOf(Math.max(zd, ZCLIP));
        c.beginPath(); c.moveTo(pX(xi, s1), pY(h, s1)); c.lineTo(pX(xi, s2), pY(h, s2)); c.lineTo(pX(xi, s3), pY(0, s3)); c.lineTo(pX(xi, s4), pY(0, s4)); c.closePath();
        fillPath(c, 'rgba(255,255,255,' + a * GA + ')');
      };
      const L2 = it.len;
      if (zF > ZCLIP) { ref(zN + L2 * 0.05, zN + L2 * 0.32, zN + L2 * 0.62, zN + L2 * 0.38, 0.2); ref(zN + L2 * 0.45, zN + L2 * 0.55, zN + L2 * 0.88, zN + L2 * 0.78, 0.12); }
      if (sN > 1.6) {   // Brüstungsbänder (Geschosse) + Pfosten
        c.beginPath(); for (let y = 3.6; y < h; y += 3.6) { c.moveTo(pX(xi, sa), pY(y, sa)); c.lineTo(pX(xi, sb), pY(y, sb)); c.lineTo(pX(xi, sb), pY(y + 0.45, sb)); c.lineTo(pX(xi, sa), pY(y + 0.45, sa)); c.closePath(); } fillPath(c, F(sh(wallCol(col, sd), -0.22)));
        if (sN > 3) { c.beginPath(); for (let zz = zN + 1.5; zz < zF - 0.2; zz += 1.5) { if (zz < ZCLIP) continue; qX(c, xi - sd * 0.01, 0, h, zz - 0.05, zz + 0.05); } fillPath(c, F(sh(wallCol(col, sd), -0.3))); }
        if (zN >= ZCLIP) { const s0 = sOf(zN), xa = pX(xi, s0), xb = pX(sd * (it.x + it.dep), s0); c.fillStyle = F(sh(frontCol(col), -0.25)); for (let y = 3.6; y < h; y += 3.6) c.fillRect(Math.min(xa, xb), pY(y + 0.45, s0), Math.abs(xb - xa), 0.45 * s0); }
      }
      // helle Kante
      c.beginPath(); qX(c, xi - sd * 0.03, 3.5, h, zn, Math.max(zn + 0.25, zN + 0.25)); fillPath(c, 'rgba(255,255,255,' + 0.5 * GA + ')');
      c.beginPath(); qX(c, xi - sd * 0.02, 0, 3.5, zn, zF); fillPath(c, F('#e9dcc3'));
      const zc = center(zN, zF); if (zc < ZCLIP) return; const s = sOf(zc), Xi = pX(xi, s), Xo = pX(sd * (it.x + it.dep), s), Y = pY(h, s);
      c.fillStyle = F(sh(col, 0.15));
      if (it.top === 'slant') { c.beginPath(); c.moveTo(Xi, Y); c.lineTo(Xo, Y); c.lineTo(Xo, Y - s * 8); c.fill(); }
      else if (it.top === 'spire') { c.beginPath(); c.moveTo(Xi, Y); c.lineTo(Xo, Y); c.lineTo((Xi + Xo) / 2, Y - s * 16); c.fill(); c.fillStyle = F('#d9dde3'); c.fillRect((Xi + Xo) / 2 - s * 0.08, Y - s * 24, s * 0.16, s * 9); }
      else if (it.top === 'round') { c.beginPath(); c.ellipse((Xi + Xo) / 2, Y, Math.abs(Xo - Xi) / 2, s * 4, 0, Math.PI, TAU); c.fill(); }
      else if (it.top === 'notch') { c.beginPath(); c.moveTo(Xi, Y); c.lineTo(Xi, Y - s * 6); c.lineTo((Xi + Xo) / 2, Y - s * 3); c.lineTo(Xo, Y - s * 6); c.lineTo(Xo, Y); c.fill(); }
    });
  function wallWithK(col, sd, k) { return sh(wallCol(col, sd), 0.28 - k * 0.42); }
  K('needle', (it, r) => { it.len = 14; it.x = R2(r, 22, 26); it.gap = R2(r, 4, 8); it.rings = 5 + Math.floor(r() * 3); },
    (c, it, zN, zF) => {
      // Ringturm (eigene Form): sich verjüngender Rundturm mit umlaufenden Ringbalkonen und Kuppel
      const sd = it.side, z0 = zN + 3; if (z0 + 8 < ZCLIP) return;
      const zc = z0 + 4, s = sOf(zc), X = pX(sd * (it.x + 4), s), Y = pY(0, s);
      const HT = 128, rB = 5.2, rT = 1.8, rAt = y => rB + (rT - rB) * (y / HT);
      const hiL = LS < 0;
      // Schaft: dunkle Schattenseite, Mittelton, Lichtkante (als Trapeze)
      const band = (f0, f1, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(X + rB * s * f0, Y); c.lineTo(X + rT * s * f0, Y - HT * s); c.lineTo(X + rT * s * f1, Y - HT * s); c.lineTo(X + rB * s * f1, Y); c.fill(); };
      band(-1, 1, F('#a9bccd'));
      band(hiL ? 0.25 : -1, hiL ? 1 : -0.25, F('#8197ad'));
      band(hiL ? -0.7 : 0.35, hiL ? -0.35 : 0.7, 'rgba(255,255,255,' + 0.35 * GA + ')');
      // Fensterbänder (nur nah genug)
      if (s > 1.4) { c.fillStyle = F('#6a849e'); for (let y = 4; y < HT - 4; y += 3) { const w = rAt(y) * s; c.fillRect(X - w * 0.9, Y - y * s, w * 1.8, Math.max(0.6, s * 0.12)); } }
      // Ringbalkone: Ellipsen, oben hell, unten Schattenkante
      const n = it.rings;
      for (let i = 1; i <= n; i++) {
        const y = HT * (i / (n + 1)) * (0.9 + 0.1 * (i / n)), rr = rAt(y) + 1.1 + (i === n ? 0.6 : 0), ry = Math.max(0.6, rr * s * 0.22);
        c.fillStyle = F('#6f8399'); c.beginPath(); ell(c, X, Y - y * s + ry * 0.5, rr * s, ry); c.fill();
        c.fillStyle = F('#e3eaf1'); c.beginPath(); ell(c, X, Y - y * s, rr * s, ry); c.fill();
        c.fillStyle = F('#a9bccd'); c.beginPath(); ell(c, X, Y - y * s - ry * 0.15, rAt(y) * s, ry * 0.7); c.fill();
      }
      // Kuppel + kurze Antenne mit Blinklicht
      c.fillStyle = F('#dfe6ee'); c.beginPath(); c.ellipse(X, Y - HT * s, rT * s * 1.15, rT * s * 1.3, 0, Math.PI, TAU); c.fill();
      c.fillStyle = F('#c8d3df'); c.fillRect(X - s * 0.18, Y - (HT + 14) * s, s * 0.36, 13 * s);
      if (Math.sin(TT * 2) > 0) glow(c, X, Y - (HT + 14) * s, s * 2 + 3, '#ff5050', 0.9 * GA);
      // Sockelbau
      c.fillStyle = F('#d9cbb0'); c.fillRect(X - rB * s * 1.6, Y - 4 * s, rB * s * 3.2, 4 * s);
    });
  K('sailhotel', (it, r) => { it.len = 12; it.x = R2(r, 21, 25); it.gap = R2(r, 4, 8); it.col = P2(r, ['#7fb6d6', '#8cc3c0', '#9fb9dc']); },
    (c, it, zN, zF) => {
      // Tor-Zwillingsturm (eigene Form): zwei gerade, symmetrisch zueinander geneigte Glasflügel,
      // unten weit offen (Tor), oben durch ein Aussichtsdeck verbunden, dazwischen Himmelsbrücken
      const sd = it.side, zc = center(zN, zF); if (zc < ZCLIP) return;
      const s = sOf(zc), X = pX(sd * (it.x + 4), s), Y = pY(0, s), H2 = 50 * s, y0 = Y - 4 * s, yT = Y - H2;
      const gB = 6 * s, gT = 1.2 * s, wB = 7.5 * s, wT = 3.2 * s;   // innerer Abstand / Flügelbreite unten und oben
      const glass = it.col, hiL = LS < 0;
      const xIn = (m, t) => X + m * (gB + (gT - gB) * t), xOut = (m, t) => X + m * (gB + wB + (gT + wT - gB - wB) * t);
      // Sockel
      c.fillStyle = F('#e7dcc6'); c.fillRect(X - (gB + wB) * 1.15, Y - 4 * s, (gB + wB) * 2.3, 4 * s);
      c.fillStyle = F('#cdbfa5'); c.fillRect(X - (gB + wB) * 1.15, Y - 4 * s, (gB + wB) * 2.3, 0.7 * s);
      for (const m of [-1, 1]) {
        const lit = (m < 0) === hiL, col = lit ? sh(glass, 0.16) : sh(glass, -0.14);
        c.fillStyle = F(col);
        c.beginPath(); c.moveTo(xIn(m, 0), y0); c.lineTo(xOut(m, 0), y0); c.lineTo(xOut(m, 1), yT); c.lineTo(xIn(m, 1), yT); c.closePath(); c.fill();
        // schmale Innenkante (Tiefe) in dunklerem Ton
        c.fillStyle = F(sh(glass, -0.3));
        c.beginPath(); c.moveTo(xIn(m, 0), y0); c.lineTo(xIn(m, 0) - m * 0.9 * s, y0); c.lineTo(xIn(m, 1) - m * 0.4 * s, yT); c.lineTo(xIn(m, 1), yT); c.closePath(); c.fill();
        // Spiegel-Streifen diagonal
        c.fillStyle = 'rgba(255,255,255,' + (lit ? 0.32 : 0.14) * GA + ')';
        const a = 0.25, b = 0.45;
        c.beginPath(); c.moveTo(xIn(m, 0) + m * wB * a, y0); c.lineTo(xIn(m, 0) + m * wB * b, y0); c.lineTo(xIn(m, 1) + m * wT * (b + 0.15), yT + s); c.lineTo(xIn(m, 1) + m * wT * (a + 0.1), yT + s); c.closePath(); c.fill();
        // Geschosslinien
        if (s > 1.5) {
          c.strokeStyle = F(sh(glass, -0.28)); c.lineWidth = Math.max(0.5, s * 0.07); c.beginPath();
          for (let k = 1; k < 15; k++) { const t2 = k / 15, yy = y0 + (yT - y0) * t2; c.moveTo(xIn(m, t2), yy); c.lineTo(xOut(m, t2), yy); }
          c.stroke();
        }
      }
      // Himmelsbrücken im Torbogen
      c.fillStyle = F('#f2f4f6');
      for (const f of [0.42, 0.68]) { const yy = y0 + (yT - y0) * f; c.fillRect(xIn(-1, f), yy, xIn(1, f) - xIn(-1, f), Math.max(1, s * 1.5)); }
      // Aussichtsdeck oben, das beide Flügel verbindet
      const dw = (gT + wT) * 1.25;
      c.fillStyle = F('#eef1f4'); c.fillRect(X - dw, yT - 3 * s, dw * 2, 3 * s);
      c.fillStyle = F(sh(glass, -0.2)); c.fillRect(X - dw * 0.92, yT - 2.3 * s, dw * 1.84, 1.2 * s);
      c.fillStyle = F('#c8d3df'); c.fillRect(X - s * 0.15, yT - 9 * s, s * 0.3, 6 * s);
      glow(c, X, yT - 9 * s, s * 1.5 + 2, '#fff2c4', 0.6 * GA);
    });
  K('fountain', (it, r) => { it.len = 5; it.x = R2(r, 5.2, 6); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const sd = it.side, zc = center(zN, zF); if (zc < ZCLIP) return;
      const xc = sd * (it.x + 1.8);
      c.beginPath(); qY(c, xc - 1.8, xc + 1.8, 0.5, Math.max(zc - 1.8, ZCLIP), zc + 1.8); fillPath(c, F('#38bdf8'));
      cube(c, sd, it.x, 3.6, 0, 0.5, zc - 1.8, zc + 1.8, wallCol('#efe6d2', sd), '#e0d5bd', null);
      const s = sOf(zc), X = pX(xc, s), Y = pY(0.5, s);
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter';
      for (let j = 0; j < 7; j++) {
        const a = (j - 3) * 0.32, hh = (3.2 + Math.sin(TT * 3 + j) * 0.5) * s;
        c.strokeStyle = 'rgba(200,240,255,' + 0.5 * GA + ')'; c.lineWidth = Math.max(1, s * 0.1);
        c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + Math.sin(a) * s * 1.2, Y - hh * 1.6, X + Math.sin(a) * s * 2.2, Y - s * 0.1); c.stroke();
      }
      glow(c, X, Y - s * 1.5, s * 2.2, '#bff0ff', 0.4 * GA);
      c.globalCompositeOperation = op;
    });
  K('goldlamp', (it, r) => { it.len = 1; it.x = R2(r, 4.4, 4.7); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#b8892b'); c.fillRect(X - u * 0.08, Y - u * 5, u * 0.16, u * 5); c.fillRect(X - u * 0.2, Y - u * 0.5, u * 0.4, u * 0.5);
      for (const dx of [-1, 1]) { c.strokeStyle = F('#b8892b'); c.lineWidth = u * 0.08; c.beginPath(); c.moveTo(X, Y - u * 4.6); c.quadraticCurveTo(X + dx * u * 0.8, Y - u * 5.2, X + dx * u * 0.9, Y - u * 4.6); c.stroke();
        c.fillStyle = F('#fff1c4'); U.rr(c, X + dx * u * 0.9 - u * 0.2, Y - u * 4.6, u * 0.4, u * 0.6, u * 0.12); c.fill(); }
      c.fillStyle = F('#e9b949'); c.beginPath(); c.moveTo(X - u * 0.15, Y - u * 5); c.lineTo(X, Y - u * 5.6); c.lineTo(X + u * 0.15, Y - u * 5); c.fill();
    });

  // ---------- 9 Unterwasser ----------
  K('coral', (it, r) => { it.len = 3; it.x = R2(r, 4.6, 7); it.gap = R2(r, 0.3, 2.5); it.t = P2(r, ['branch', 'brain', 'fan', 'tube']); it.col = P2(r, ['#ff6b8b', '#ff9f43', '#c56cf0', '#ffd32a', '#ff5e57', '#7bed9f']); it.h = R2(r, 1.2, 2.6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, col = it.col, h = it.h;
      c.fillStyle = 'rgba(0,30,60,0.2)'; c.beginPath(); ell(c, X, Y, u * 1.1, u * 0.25); c.fill();
      if (it.t === 'brain') { c.fillStyle = F(sh(col, -0.15)); c.beginPath(); c.ellipse(X, Y, u * 1.1, u * h * 0.6, 0, Math.PI, TAU); c.fill(); c.fillStyle = F(col); c.beginPath(); c.ellipse(X - u * 0.1, Y - u * 0.05, u * 0.95, u * h * 0.5, 0, Math.PI, TAU); c.fill(); if (u > 6) { c.strokeStyle = F(sh(col, -0.25)); c.lineWidth = u * 0.05; c.beginPath(); for (let k = 0; k < 5; k++) { c.moveTo(X - u * 0.8 + k * u * 0.3, Y - u * 0.1); c.quadraticCurveTo(X - u * 0.6 + k * u * 0.3, Y - u * h * 0.5, X - u * 0.5 + k * u * 0.3, Y - u * 0.1); } c.stroke(); } }
      else if (it.t === 'fan') { const sw = Math.sin(TT * 1.2 + it.seed) * 0.08; c.save(); c.translate(X, Y); c.rotate(sw); c.fillStyle = F(col); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-u * 1.8, -u * h * 0.4, -u * 1.4, -u * h * 1.4, 0, -u * h * 1.3); c.bezierCurveTo(u * 1.4, -u * h * 1.4, u * 1.8, -u * h * 0.4, 0, 0); c.fill(); if (u > 5) { c.strokeStyle = F(sh(col, -0.3)); c.lineWidth = Math.max(0.6, u * 0.04); c.beginPath(); for (let k = -3; k <= 3; k++) { c.moveTo(0, 0); c.quadraticCurveTo(k * u * 0.25, -u * h * 0.6, k * u * 0.38, -u * h * 1.15); } c.stroke(); } c.restore(); }
      else if (it.t === 'tube') { for (let k = -2; k <= 2; k++) { const hh = u * h * (0.6 + ((k + 2) * 37 % 5) / 8); c.fillStyle = F(k % 2 ? col : sh(col, -0.15)); U.rr(c, X + k * u * 0.32 - u * 0.14, Y - hh, u * 0.28, hh, u * 0.12); c.fill(); c.fillStyle = F(sh(col, -0.4)); c.beginPath(); ell(c, X + k * u * 0.32, Y - hh + u * 0.05, u * 0.1, u * 0.05); c.fill(); } }
      else { c.strokeStyle = F(col); c.lineCap = 'round'; const br = (x, y, a, l, d) => { if (d > 3 || l * u < 1.5) return; const x2 = x + Math.cos(a) * l * u, y2 = y + Math.sin(a) * l * u; c.lineWidth = Math.max(1, u * (0.26 - d * 0.05)); c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); br(x2, y2, a - 0.45, l * 0.72, d + 1); br(x2, y2, a + 0.42, l * 0.7, d + 1); }; br(X, Y, -Math.PI / 2 + Math.sin(TT + it.seed) * 0.05, h * 0.55, 0); c.lineCap = 'butt'; }
    });
  K('kelp', (it, r) => { it.len = 2; it.x = R2(r, 4.6, 7.5); it.gap = R2(r, 0.3, 2); it.h = R2(r, 4, 9); it.n = 2 + (r() * 3 | 0); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      for (let j = 0; j < it.n; j++) {
        const bx = X + (j - (it.n - 1) / 2) * u * 0.45, hh = it.h * (0.75 + 0.25 * ((j * 7 + it.seed) % 5) / 5);
        c.strokeStyle = F(j % 2 ? '#2e8b57' : '#3fa66b'); c.lineWidth = Math.max(1, u * 0.2); c.lineCap = 'round';
        c.beginPath(); c.moveTo(bx, Y);
        const segs = 8; let px = bx, py = Y;
        for (let k = 1; k <= segs; k++) { const t2 = k / segs; px = bx + Math.sin(TT * 1.4 + t2 * 3 + j + it.seed) * u * 0.55 * t2; py = Y - u * hh * t2; c.lineTo(px, py); }
        c.stroke();
        if (u > 5) { c.fillStyle = F('#4cbf7a'); c.beginPath(); for (let k = 2; k <= segs; k += 2) { const t2 = k / segs, lx = bx + Math.sin(TT * 1.4 + t2 * 3 + j + it.seed) * u * 0.55 * t2, ly = Y - u * hh * t2; ell(c, lx + u * 0.25, ly, u * 0.3, u * 0.1); } c.fill(); }
      }
      c.lineCap = 'butt';
    });
  K('rockarch', (it, r) => { it.len = 6; it.x = R2(r, 6, 8); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 1.5), 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#5d6b7a'); c.beginPath(); c.moveTo(X - u * 3, Y); c.quadraticCurveTo(X - u * 3.2, Y - u * 5, X, Y - u * 5.4); c.quadraticCurveTo(X + u * 3.2, Y - u * 5, X + u * 3, Y); c.lineTo(X + u * 1.6, Y); c.quadraticCurveTo(X + u * 1.4, Y - u * 3.4, X, Y - u * 3.5); c.quadraticCurveTo(X - u * 1.4, Y - u * 3.4, X - u * 1.6, Y); c.closePath(); c.fill();
      c.fillStyle = F('#7a8898'); c.beginPath(); c.moveTo(X - u * 2.8 * -LS, Y); c.quadraticCurveTo(X - u * 3 * -LS, Y - u * 4.8, X, Y - u * 5.3); c.lineTo(X, Y - u * 4.6); c.quadraticCurveTo(X - u * 2.2 * -LS, Y - u * 4, X - u * 2.2 * -LS, Y); c.fill();
      c.fillStyle = F('#ff6b8b'); c.beginPath(); circ(c, X - u * 1.5, Y - u * 4.5, u * 0.35); circ(c, X + u * 0.8, Y - u * 5.3, u * 0.3); c.fill();
      c.fillStyle = F('#ffd32a'); c.beginPath(); circ(c, X + u * 2.2, Y - u * 3.8, u * 0.3); c.fill();
    });
  K('wreck', (it, r) => { it.len = 9; it.x = R2(r, 7, 9); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 2), 0, z); const u = BS, X = BX, Y = BY, d = -it.side;
      c.save(); c.translate(X, Y); c.rotate(d * 0.18);
      c.fillStyle = F('#5a4232'); c.beginPath(); c.moveTo(-u * 4, -u * 2.2); c.lineTo(u * 4, -u * 2.6); c.quadraticCurveTo(u * 3.5, u * 0.3, 0, u * 0.3); c.quadraticCurveTo(-u * 3.5, u * 0.3, -u * 4, -u * 2.2); c.fill();
      if (u > 4) { c.strokeStyle = F('#3f2e22'); c.lineWidth = u * 0.06; c.beginPath(); for (let k = 0; k < 4; k++) { c.moveTo(-u * 3.8, -u * (1.7 - k * 0.45)); c.lineTo(u * 3.7, -u * (2.1 - k * 0.5)); } c.stroke(); c.fillStyle = F('#1e3a4a'); c.beginPath(); circ(c, -u * 1.5, -u * 1.3, u * 0.35); circ(c, u * 0.4, -u * 1.45, u * 0.35); c.fill(); }
      c.fillStyle = F('#4a3628'); c.fillRect(-u * 0.15, -u * 7.5, u * 0.3, u * 5.2); c.fillRect(-u * 1.6, -u * 6.2, u * 3.2, u * 0.2);
      c.fillStyle = F('rgba(220,210,190,0.7)'); c.beginPath(); c.moveTo(u * 0.15, -u * 7.3); c.quadraticCurveTo(u * 1.6, -u * 6.4 + Math.sin(TT) * u * 0.2, u * 0.4, -u * 4.6); c.lineTo(u * 0.15, -u * 4.6); c.fill();
      c.restore();
      c.fillStyle = F('#3fa66b'); c.beginPath(); circ(c, X - u * 3, Y - u * 0.2, u * 0.5); circ(c, X + u * 3.4, Y - u * 0.4, u * 0.4); c.fill();
    });
  K('chest', (it, r) => { it.len = 3; it.x = R2(r, 4.8, 5.8); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const sd = it.side, z0 = zN + 0.8;
      cube(c, sd, it.x, 1.6, 0, 0.9, z0, z0 + 1.1, wallCol('#8b5a2b', sd), '#7a4e25', '#a06a35');
      if (z0 < ZCLIP) return; const s = sOf(z0), xa = pX(sd * it.x, s), xb = pX(sd * (it.x + 1.6), s), Y = pY(0.9, s), lo = Math.min(xa, xb), w = Math.abs(xb - xa);
      c.fillStyle = F('#ffd23f'); c.fillRect(lo, pY(0.55, s), w, s * 0.1); c.fillRect(lo + w / 2 - s * 0.1, pY(0.7, s), s * 0.2, s * 0.25);
      c.fillStyle = F('#ffd700'); c.beginPath(); ell(c, lo + w / 2, Y, w * 0.45, s * 0.25); c.fill();
      c.fillStyle = F('#7a4e25'); c.save(); c.translate(lo + w / 2, Y - s * 0.05); c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.lineTo(w / 2, -s * 0.9); c.quadraticCurveTo(0, -s * 1.3, -w / 2, -s * 0.9); c.closePath(); c.fill(); c.restore();
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; glow(c, lo + w / 2, Y, s * (1.2 + 0.2 * Math.sin(TT * 3)), '#ffd23f', 0.7 * GA); c.globalCompositeOperation = op;
      c.fillStyle = '#fffbe0'; for (let k = 0; k < 3; k++) { const a = TT * 2 + k * 2.1, rr2 = (0.4 + 0.3 * Math.sin(TT * 4 + k)) * s; c.fillRect(lo + w / 2 + Math.cos(a) * w * 0.4 - rr2 * 0.1, Y - s * 0.5 + Math.sin(a) * s * 0.3, rr2 * 0.2, rr2 * 0.2); }
    });
  K('anemone', (it, r) => { it.len = 2; it.x = R2(r, 4.6, 6); it.gap = R2(r, 0.5, 3); it.col = P2(r, ['#ff8fab', '#c56cf0', '#ffb347', '#7bed9f']); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F(sh(it.col, -0.25)); U.rr(c, X - u * 0.45, Y - u * 0.7, u * 0.9, u * 0.7, u * 0.25); c.fill();
      c.strokeStyle = F(it.col); c.lineWidth = Math.max(1, u * 0.13); c.lineCap = 'round'; c.beginPath();
      for (let k = 0; k < 11; k++) { const a = -Math.PI / 2 + (k - 5) * 0.22, w = Math.sin(TT * 2 + k * 0.7 + it.seed) * 0.25; c.moveTo(X + (k - 5) * u * 0.08, Y - u * 0.65); c.quadraticCurveTo(X + Math.cos(a + w) * u * 0.6, Y - u * 0.65 + Math.sin(a + w) * u * 0.6, X + Math.cos(a + w * 1.6) * u * 1.0, Y - u * 0.65 + Math.sin(a + w * 1.6) * u * 1.0); }
      c.stroke(); c.lineCap = 'butt';
      // Anemonenfisch (orange mit weißen Streifen)
      const fx = X + Math.sin(TT * 1.3 + it.seed) * u * 0.8, fy = Y - u * 1.6 + Math.cos(TT * 1.7) * u * 0.2, dir = Math.cos(TT * 1.3 + it.seed) > 0 ? 1 : -1;
      c.fillStyle = F('#ff7f11'); c.beginPath(); ell(c, fx, fy, u * 0.32, u * 0.18); c.moveTo(fx - dir * u * 0.25, fy); c.lineTo(fx - dir * u * 0.5, fy - u * 0.16); c.lineTo(fx - dir * u * 0.5, fy + u * 0.16); c.fill();
      if (u > 7) { c.fillStyle = '#ffffff'; c.fillRect(fx - u * 0.04, fy - u * 0.17, u * 0.08, u * 0.34); c.fillRect(fx + dir * u * 0.17, fy - u * 0.13, u * 0.06, u * 0.26); }
    });
  K('jelly', (it, r) => { it.len = 2; it.x = R2(r, 4.6, 8); it.gap = R2(r, 1, 4); it.col = P2(r, ['#ff9ff3', '#c8a2ff', '#9ff3ff']); it.y = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; const pulse = Math.sin(TT * 2.4 + it.seed), y = it.y + Math.sin(TT * 0.8 + it.seed) * 0.5;
      bp(it.side * it.x, y, z); const u = BS, X = BX, Y = BY, w = u * (0.75 + pulse * 0.08), h = u * (0.6 - pulse * 0.06);
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; glow(c, X, Y, u * 1.4, it.col, 0.35 * GA); c.globalCompositeOperation = op;
      c.strokeStyle = 'rgba(255,220,255,' + 0.55 * GA + ')'; c.lineWidth = Math.max(0.8, u * 0.05); c.beginPath();
      for (let k = -3; k <= 3; k++) { c.moveTo(X + k * w * 0.22, Y); for (let j = 1; j <= 5; j++) c.lineTo(X + k * w * 0.22 + Math.sin(TT * 3 + j + k) * u * 0.1, Y + j * u * 0.32); }
      c.stroke();
      c.globalAlpha = GA * 0.75; c.fillStyle = F(it.col); c.beginPath(); c.ellipse(X, Y, w, h, 0, Math.PI, TAU); c.quadraticCurveTo(X, Y + h * 0.35, X - w, Y); c.fill(); c.globalAlpha = GA;
      c.fillStyle = 'rgba(255,255,255,' + 0.5 * GA + ')'; c.beginPath(); ell(c, X - w * 0.35, Y - h * 0.55, w * 0.22, h * 0.18); c.fill();
    });
  K('fishschool', (it, r) => { it.len = 4; it.x = R2(r, 4.8, 7); it.gap = R2(r, 1, 4); it.col = P2(r, ['#ffd32a', '#4cc9f0', '#ff9f43', '#f8f9fa']); it.y = R2(r, 1.5, 4); },
    (c, it, zN, zF) => {
      const zc = center(zN, zF); if (zc < -1) return;
      for (let i = 0; i < 9; i++) {
        const a = TT * 0.9 + i * 0.7 + it.seed, rad = 0.8 + (i % 3) * 0.4;
        const x = it.side * (it.x + Math.cos(a) * rad), z = zc + Math.sin(a) * rad * 1.2, y = it.y + Math.sin(a * 2 + i) * 0.4;
        if (z < ZCLIP) continue; bp(x, y, z); const u = BS, dir = -Math.sin(a) * it.side >= 0 ? 1 : -1;
        if (u < 2) continue;
        c.fillStyle = F(it.col); c.beginPath(); ell(c, BX, BY, u * 0.3, u * 0.14); c.moveTo(BX - dir * u * 0.22, BY); c.lineTo(BX - dir * u * 0.45, BY - u * 0.14); c.lineTo(BX - dir * u * 0.45, BY + u * 0.14); c.fill();
        if (u > 8) { c.fillStyle = '#111'; c.beginPath(); circ(c, BX + dir * u * 0.17, BY - u * 0.03, u * 0.035); c.fill(); }
      }
    });
  K('clam', (it, r) => { it.len = 2.5; it.x = R2(r, 4.8, 6); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, o = (Math.sin(TT * 0.8 + it.seed) * 0.5 + 0.5) * 0.7;
      c.fillStyle = F('#a37bd6'); c.beginPath(); c.ellipse(X, Y - u * 0.2, u * 0.9, u * 0.35, 0, 0, Math.PI); c.fill();
      c.fillStyle = F('#f5f0ff'); c.beginPath(); circ(c, X, Y - u * 0.3, u * 0.2); c.fill();
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; glow(c, X, Y - u * 0.3, u * 0.8, '#ffffff', 0.5 * o * GA); c.globalCompositeOperation = op;
      c.fillStyle = F('#b893e6'); c.beginPath(); c.ellipse(X, Y - u * 0.2, u * 0.9, u * (0.15 + o * 0.8), 0, Math.PI, TAU); c.fill();
      if (u > 5) { c.strokeStyle = F('#8a62c0'); c.lineWidth = u * 0.04; c.beginPath(); for (let k = -3; k <= 3; k++) { c.moveTo(X, Y - u * 0.2); c.lineTo(X + k * u * 0.27, Y - u * 0.2 - u * (0.15 + o * 0.8) * Math.cos(k * 0.35)); } c.stroke(); }
    });
  K('turtle', (it, r) => { it.len = 4; it.x = R2(r, 5, 7); it.gap = R2(r, 3, 6); it.y = R2(r, 2.5, 4.5); },
    (c, it, zN, zF) => {
      const zc = center(zN, zF) + Math.sin(TT * 0.3 + it.seed) * 1.2; if (zc < -1) return;
      bp(it.side * (it.x + Math.sin(TT * 0.25) * 0.8), it.y + Math.sin(TT * 0.9) * 0.3, zc); const u = BS, X = BX, Y = BY, fl = Math.sin(TT * 2.5) * 0.5, d = -it.side;
      c.fillStyle = F('#6fbf73'); for (const [fx, fy, k] of [[0.55, -0.15, 1], [0.55, 0.2, -1], [-0.55, -0.12, 1], [-0.55, 0.18, -1]]) { c.save(); c.translate(X + fx * u * d, Y + fy * u); c.rotate((k * fl + (fx > 0 ? -0.6 : 0.6)) * d); c.beginPath(); ell(c, u * 0.35 * d * Math.sign(fx), 0, u * 0.4, u * 0.12); c.fill(); c.restore(); }
      c.beginPath(); circ(c, X + d * u * 0.95, Y - u * 0.05, u * 0.22); c.fill();
      c.fillStyle = F('#4a7d3a'); c.beginPath(); ell(c, X, Y, u * 0.75, u * 0.38); c.fill();
      if (u > 5) { c.strokeStyle = F('#7fae55'); c.lineWidth = u * 0.04; c.beginPath(); ell(c, X, Y - u * 0.04, u * 0.38, u * 0.18); c.moveTo(X - u * 0.75, Y); c.lineTo(X - u * 0.38, Y); c.moveTo(X + u * 0.38, Y); c.lineTo(X + u * 0.75, Y); c.stroke(); c.fillStyle = '#111'; c.beginPath(); circ(c, X + d * u * 1.05, Y - u * 0.1, u * 0.04); c.fill(); }
    });
  K('anchor', (it, r) => { it.len = 3; it.x = R2(r, 5, 6.5); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.save(); c.translate(X, Y); c.rotate(-it.side * 0.3);
      c.strokeStyle = F('#4b5563'); c.lineWidth = u * 0.22; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, -u * 3.2); c.lineTo(0, -u * 0.3); c.moveTo(-u * 0.8, -u * 2.6); c.lineTo(u * 0.8, -u * 2.6); c.moveTo(-u * 1.2, -u * 0.9); c.quadraticCurveTo(0, u * 0.3, u * 1.2, -u * 0.9); c.stroke();
      c.lineWidth = u * 0.12; c.beginPath(); c.arc(0, -u * 3.5, u * 0.3, 0, TAU); c.stroke(); c.lineCap = 'butt'; c.restore();
      c.strokeStyle = F('#6b7280'); c.lineWidth = Math.max(1, u * 0.08); c.beginPath(); for (let k = 0; k < 8; k++) { c.moveTo(X + k * u * 0.35, Y - u * 0.05); c.arc(X + k * u * 0.35, Y - u * 0.05, u * 0.12, 0, TAU); } c.stroke();
    });

  // ---------- 10 Zauberschloss ----------
  K('ctower', (it, r) => { it.len = 4; it.x = R2(r, 6.5, 9); it.gap = R2(r, 1.5, 4); it.h = R2(r, 10, 18); it.w = R2(r, 2.6, 3.6); it.roof = P2(r, ['#4b3f9c', '#3b2f7a', '#6d3fa0', '#2f4f8a']); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + it.w / 2), 0, z); const u = BS, X = BX, Y = BY, w = it.w * u, h = it.h * u;
      cyl(c, X, Y - h, w, h, '#8a83a6');
      if (u > 3) { c.fillStyle = F('#6f6890'); for (let k = 1; k < it.h / 1.2; k++) { const yy = Y - k * u * 1.2; c.fillRect(X - w / 2, yy, w, Math.max(0.6, u * 0.05)); } }
      // Zinnenkranz
      c.fillStyle = F('#9a93b6'); c.fillRect(X - w * 0.6, Y - h - u * 0.6, w * 1.2, u * 0.6);
      for (let k = 0; k < 5; k++) c.fillRect(X - w * 0.6 + k * w * 0.27, Y - h - u * 1.0, w * 0.15, u * 0.4);
      // Kegeldach
      c.fillStyle = F(it.roof); c.beginPath(); c.moveTo(X - w * 0.66, Y - h - u * 0.6); c.lineTo(X, Y - h - u * 0.6 - w * 1.5); c.lineTo(X + w * 0.66, Y - h - u * 0.6); c.fill();
      c.fillStyle = F(sh(it.roof, LS < 0 ? 0.25 : -0.2)); c.beginPath(); c.moveTo(X - w * 0.66 * -LS, Y - h - u * 0.6); c.lineTo(X, Y - h - u * 0.6 - w * 1.5); c.lineTo(X - w * 0.15 * -LS, Y - h - u * 0.6); c.fill();
      if (u > 2) flag(c, X, Y - h - u * 0.6 - w * 1.5, u * 1.2, u * 0.6, ['#ffd86b'], it.seed, -it.side);
      // leuchtende Bogenfenster
      const n = Math.floor(it.h / 3.5);
      for (let k = 0; k < n; k++) {
        const wy = Y - u * (2.5 + k * 3.5), ww = u * 0.55, wh = u * 1.1, on = (hashInt(it.seed, k, 3) % 4) !== 0;
        c.fillStyle = on ? F('#ffd86b') : F('#2b2445'); c.beginPath(); c.moveTo(X - ww / 2, wy); c.lineTo(X - ww / 2, wy - wh * 0.7); c.arc(X, wy - wh * 0.7, ww / 2, Math.PI, TAU); c.lineTo(X + ww / 2, wy); c.fill();
        if (on) lampGlow(c, X, wy - wh * 0.5, u * 1.3, '#ffcf6b', 0.6);
      }
    });
  K('cwall', (it, r) => { it.len = R2(r, 8, 14); it.x = R2(r, 6, 7.5); it.gap = R2(r, 0.5, 2); },
    (c, it, zN, zF) => {
      const sd = it.side, h = 5, xi = sd * it.x, zn = Math.max(zN, ZCLIP), col = '#7d7598';
      cube(c, sd, it.x, 1.6, 0, h, zN, zF, wallCol(col, sd), frontCol(col), '#8f88aa');
      const sN = sOf(zn);
      if (sN > 3) { c.strokeStyle = F(sh(col, -0.25)); c.lineWidth = Math.max(0.6, sN * 0.03); c.beginPath(); const sa = sOf(zn), sb = sOf(zF); for (let y = 0.8; y < h; y += 0.8) { c.moveTo(pX(xi, sa), pY(y, sa)); c.lineTo(pX(xi, sb), pY(y, sb)); } c.stroke(); }
      // Zinnen
      c.beginPath(); for (let zz = zN + 0.2; zz < zF - 0.4; zz += 1.2) { if (zz < ZCLIP) continue; qX(c, xi, h, h + 0.8, zz, zz + 0.6); } fillPath(c, F(wallCol(col, sd)));
      c.beginPath(); for (let zz = zN + 0.2; zz < zF - 0.4; zz += 1.2) { if (zz < ZCLIP || VCH < h) continue; qY(c, xi, sd * (it.x + 1.6), h + 0.8, zz, zz + 0.6); } fillPath(c, F('#9a93b6'));
      // Banner + Fackeln
      for (let k = 0, zz = zN + 2; zz < zF - 1; zz += 4.5, k++) {
        if (zz < ZCLIP) continue;
        c.beginPath(); qX(c, xi - sd * 0.02, 1.6, 4.2, zz, zz + 1.2); fillPath(c, F(k % 2 ? '#6d28d9' : '#1e3a8a'));
        const s = sOf(zz + 0.6); if (s > 6) { c.fillStyle = F('#ffd86b'); c.beginPath(); const X = pX(xi - sd * 0.03, s), Y = pY(3.2, s); for (let j = 0; j < 5; j++) { const a = -Math.PI / 2 + j * TAU / 5, a2 = a + TAU / 10; c.lineTo(X + Math.cos(a) * s * 0.3 * 0.6, Y + Math.sin(a) * s * 0.3); c.lineTo(X + Math.cos(a2) * s * 0.12 * 0.6, Y + Math.sin(a2) * s * 0.12); } c.fill(); }
        const zt = zz + 2.8; if (zt > zF - 0.3) continue; const st = sOf(zt), X = pX(xi - sd * 0.3, st), Y = pY(3.2, st), fl = 1 + Math.sin(TT * 12 + k) * 0.15;
        c.fillStyle = F('#4b3a2a'); c.fillRect(X - st * 0.06, Y, st * 0.12, st * 0.6);
        c.fillStyle = '#ff9f1c'; c.beginPath(); c.ellipse(X, Y - st * 0.2 * fl, st * 0.14, st * 0.3 * fl, 0, 0, TAU); c.fill(); c.fillStyle = '#ffe66b'; c.beginPath(); c.ellipse(X, Y - st * 0.12, st * 0.07, st * 0.15, 0, 0, TAU); c.fill();
        lampGlow(c, X, Y - st * 0.2, st * 2.2 * fl, '#ffb347', 0.7);
      }
    });
  K('candles', (it, r) => { it.len = 5; it.x = R2(r, 4.8, 6.5); it.gap = R2(r, 1, 3); it.n = 4 + (r() * 4 | 0); },
    (c, it, zN, zF) => {
      for (let i = it.n - 1; i >= 0; i--) {
        const z = zN + 0.4 + i * (it.len - 0.8) / it.n, y = 3.2 + ((i * 37) % 7) * 0.4 + Math.sin(TT * 1.5 + i * 1.3 + it.seed) * 0.35;
        if (z < -1) continue; bp(it.side * (it.x + (i % 3) * 0.6), y, z); const u = BS, X = BX, Y = BY, fl = 1 + Math.sin(TT * 14 + i * 3) * 0.12;
        c.fillStyle = F('#f8f1dc'); c.fillRect(X - u * 0.11, Y - u * 0.75, u * 0.22, u * 0.75);
        c.fillStyle = F('#e8dcc0'); c.fillRect(X + u * 0.02, Y - u * 0.75, u * 0.09, u * 0.75);
        c.fillStyle = '#ffb347'; c.beginPath(); c.ellipse(X, Y - u * 0.95 * fl, u * 0.09, u * 0.2 * fl, 0, 0, TAU); c.fill();
        c.fillStyle = '#fff3b0'; c.beginPath(); c.ellipse(X, Y - u * 0.9, u * 0.045, u * 0.1, 0, 0, TAU); c.fill();
        lampGlow(c, X, Y - u * 0.95, u * 1.5 * fl, '#ffd86b', 0.75);
      }
    });
  K('spookytree', (it, r) => { it.len = 3; it.x = R2(r, 5.5, 8); it.gap = R2(r, 1, 3); it.h = R2(r, 5, 7.5); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.strokeStyle = F('#1f1a2e'); c.lineCap = 'round';
      const R = U.seeded(it.seed);
      const br = (x, y, a, l, d) => { const x2 = x + Math.cos(a) * l * u, y2 = y + Math.sin(a) * l * u; c.lineWidth = Math.max(1, u * (0.42 - d * 0.1)); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + x2) / 2 + Math.sin(a) * l * u * 0.2, (y + y2) / 2, x2, y2); c.stroke(); if (d < 3 && l * u > 3) { br(x2, y2, a - 0.5 - R() * 0.3, l * 0.68, d + 1); br(x2, y2, a + 0.45 + R() * 0.3, l * 0.64, d + 1); } };
      br(X, Y, -Math.PI / 2 + Math.sin(TT * 0.6 + it.seed) * 0.03, it.h * 0.45, 0);
      c.lineCap = 'butt';
      if (u > 5 && it.seed % 2) { const ex = X + u * 0.2, ey = Y - u * it.h * 0.5, bl = Math.sin(TT * 0.7 + it.seed) > 0.95 ? 0.2 : 1; c.fillStyle = '#ffe66b'; c.beginPath(); ell(c, ex - u * 0.12, ey, u * 0.07, u * 0.07 * bl); ell(c, ex + u * 0.12, ey, u * 0.07, u * 0.07 * bl); c.fill(); }
    });
  K('magiclamp', (it, r) => { it.len = 1; it.x = R2(r, 4.4, 4.7); it.gap = R2(r, 2.5, 5); it.col = P2(r, ['#9ff3ff', '#ffd86b', '#e0b3ff']); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#2a2440'); c.fillRect(X - u * 0.08, Y - u * 4, u * 0.16, u * 4); c.fillRect(X - u * 0.22, Y - u * 0.4, u * 0.44, u * 0.4);
      c.strokeStyle = F('#2a2440'); c.lineWidth = u * 0.08; c.beginPath(); c.moveTo(X, Y - u * 3.8); c.quadraticCurveTo(X - it.side * u * 0.9, Y - u * 4.5, X - it.side * u * 1.0, Y - u * 3.9); c.stroke();
      const lx = X - it.side * u * 1.0, ly = Y - u * 3.55 + Math.sin(TT * 2 + it.seed) * u * 0.05;
      c.fillStyle = F('#2a2440'); c.fillRect(lx - u * 0.28, ly - u * 0.4, u * 0.56, u * 0.08);
      c.fillStyle = it.col; U.rr(c, lx - u * 0.22, ly - u * 0.32, u * 0.44, u * 0.62, u * 0.1); c.fill();
      lampGlow(c, lx, ly, u * 2.4, it.col, 0.85);
      for (let k = 0; k < 4; k++) { const a = TT * 1.5 + k * 1.57 + it.seed, rr2 = u * 0.8; c.fillStyle = it.col; c.globalAlpha = GA * (0.5 + 0.5 * Math.sin(TT * 5 + k)); c.fillRect(lx + Math.cos(a) * rr2, ly + Math.sin(a) * rr2 * 0.6 - u * 0.2, Math.max(1, u * 0.07), Math.max(1, u * 0.07)); }
      c.globalAlpha = GA;
    });
  K('mushrooms', (it, r) => { it.len = 2.5; it.x = R2(r, 4.6, 6.5); it.gap = R2(r, 1, 3); it.col = P2(r, ['#ff5fa2', '#4ff0ff', '#b98cff']); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      const M = [[-0.5, 0.9, 0.5], [0.3, 1.4, 0.7], [0.9, 0.7, 0.4]];
      for (const [dx, h, rr2] of M) {
        const x = X + dx * u, top = Y - h * u;
        c.fillStyle = F('#e9e2f5'); c.fillRect(x - u * 0.1, top, u * 0.2, h * u);
        c.fillStyle = it.col; c.beginPath(); c.ellipse(x, top, rr2 * u, rr2 * u * 0.6, 0, Math.PI, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); circ(c, x - rr2 * u * 0.4, top - rr2 * u * 0.25, rr2 * u * 0.12); circ(c, x + rr2 * u * 0.3, top - rr2 * u * 0.35, rr2 * u * 0.1); c.fill();
        lampGlow(c, x, top - rr2 * u * 0.2, rr2 * u * 2.4 * (0.9 + 0.1 * Math.sin(TT * 2 + dx * 5)), it.col, 0.55);
      }
    });

  // ---------- 11 Mond ----------
  K('crater', (it, r) => { it.len = R2(r, 3, 6); it.x = R2(r, 5, 7.5); it.gap = R2(r, 0.5, 3); it.rad = R2(r, 1.2, 2.6); },
    (c, it, zN, zF) => {
      const zc = center(zN, zF); if (zc < ZCLIP) return; const xc = it.side * (it.x + it.rad);
      const s = sOf(zc), X = pX(xc, s), Y = pY(0, s), rx = it.rad * s, ry = it.rad * VCH * s * s / VF;
      c.fillStyle = F('#b4b4b9'); c.beginPath(); c.ellipse(X, Y - s * 0.25, rx * 1.18, ry * 1.18 + s * 0.3, 0, 0, TAU); c.fill();
      c.fillStyle = F('#6e6e74'); c.beginPath(); c.ellipse(X, Y - s * 0.1, rx, ry + s * 0.15, 0, 0, TAU); c.fill();
      c.fillStyle = F('#8a8a90'); c.beginPath(); c.ellipse(X - LS * rx * 0.12, Y, rx * 0.86, ry * 0.8 + s * 0.1, 0, 0, TAU); c.fill();
      c.fillStyle = F('#cfcfd4'); c.beginPath(); c.ellipse(X, Y - s * 0.28, rx * 1.18, ry * 0.5, 0, Math.PI * 1.05, Math.PI * 1.95); c.ellipse(X, Y - s * 0.12, rx * 1.0, ry * 0.4, 0, Math.PI * 1.95, Math.PI * 1.05, true); c.fill();
    });
  K('rocks', (it, r) => { it.len = 2.5; it.x = R2(r, 4.6, 7); it.gap = R2(r, 0.5, 3); it.n = 2 + (r() * 3 | 0); },
    (c, it, zN, zF) => {
      for (let i = it.n - 1; i >= 0; i--) {
        const z = zN + 0.4 + i * 0.6; if (z < -1) continue; bp(it.side * (it.x + (i % 2) * 0.9), 0, z); const u = BS, X = BX, Y = BY, sz = 0.4 + ((it.seed + i * 13) % 7) / 8;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); ell(c, X - LS * u * sz * 0.8, Y, u * sz * 1.2, u * sz * 0.25); c.fill();
        c.fillStyle = F('#7d7d84'); c.beginPath(); c.moveTo(X - u * sz, Y); c.lineTo(X - u * sz * 0.8, Y - u * sz * 0.7); c.lineTo(X - u * sz * 0.1, Y - u * sz * 1.05); c.lineTo(X + u * sz * 0.7, Y - u * sz * 0.75); c.lineTo(X + u * sz, Y); c.fill();
        c.fillStyle = F('#b5b5bb'); c.beginPath(); c.moveTo(X - u * sz * 0.8 * -LS, Y - u * sz * 0.7); c.lineTo(X - u * sz * 0.1, Y - u * sz * 1.05); c.lineTo(X + u * sz * 0.1 * -LS, Y - u * sz * 0.3); c.lineTo(X - u * sz * -LS, Y); c.fill();
      }
    });
  K('lander', (it, r) => { it.len = 5; it.x = R2(r, 6, 7.5); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      // Mondlandefähre (eigenes Design)
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 1.5), 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); ell(c, X - LS * u * 0.8, Y, u * 2.6, u * 0.4); c.fill();
      c.strokeStyle = F('#c9ccd3'); c.lineWidth = Math.max(1, u * 0.12);
      c.beginPath(); c.moveTo(X - u * 1.0, Y - u * 1.6); c.lineTo(X - u * 2.0, Y); c.moveTo(X + u * 1.0, Y - u * 1.6); c.lineTo(X + u * 2.0, Y); c.moveTo(X - u * 0.5, Y - u * 1.4); c.lineTo(X - u * 0.7, Y + u * 0.1); c.moveTo(X + u * 0.5, Y - u * 1.4); c.lineTo(X + u * 0.7, Y + u * 0.1); c.stroke();
      c.fillStyle = F('#9aa0aa'); c.beginPath(); ell(c, X - u * 2.0, Y, u * 0.35, u * 0.1); ell(c, X + u * 2.0, Y, u * 0.35, u * 0.1); c.fill();
      c.fillStyle = F('#d6a520'); c.beginPath(); c.moveTo(X - u * 1.3, Y - u * 1.2); c.lineTo(X - u * 1.0, Y - u * 2.4); c.lineTo(X + u * 1.0, Y - u * 2.4); c.lineTo(X + u * 1.3, Y - u * 1.2); c.closePath(); c.fill();
      c.fillStyle = F('#f2c94c'); c.fillRect(X - u * (LS < 0 ? 1.1 : -0.4), Y - u * 2.3, u * 0.7, u * 1.0);
      c.fillStyle = F('#e9ebef'); c.beginPath(); c.moveTo(X - u * 1.0, Y - u * 2.4); c.lineTo(X - u * 0.9, Y - u * 3.6); c.lineTo(X - u * 0.3, Y - u * 4.1); c.lineTo(X + u * 0.6, Y - u * 4.0); c.lineTo(X + u * 1.0, Y - u * 3.3); c.lineTo(X + u * 1.0, Y - u * 2.4); c.fill();
      c.fillStyle = F('#22303f'); c.beginPath(); c.moveTo(X - u * 0.6, Y - u * 3.1); c.lineTo(X - u * 0.3, Y - u * 3.6); c.lineTo(X + u * 0.1, Y - u * 3.55); c.lineTo(X - u * 0.1, Y - u * 3.05); c.fill();
      c.strokeStyle = F('#e9ebef'); c.lineWidth = Math.max(1, u * 0.05); c.beginPath(); c.moveTo(X + u * 0.6, Y - u * 4.0); c.lineTo(X + u * 0.9, Y - u * 4.8); c.stroke();
      c.fillStyle = F('#c9ccd3'); c.beginPath(); c.ellipse(X + u * 0.95, Y - u * 4.9, u * 0.35, u * 0.12, -0.4, 0, TAU); c.fill();
      if (Math.sin(TT * 3 + it.seed) > 0.3) glow(c, X + u * 1.0, Y - u * 3.3, u * 0.6 + 2, '#4ade80', 0.9 * GA);
    });
  K('habitat', (it, r) => { it.len = 7; it.x = R2(r, 6, 8); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const zc = center(zN, zF); if (zc < -1) return; bp(it.side * (it.x + 2.5), 0, zc); const u = BS, X = BX, Y = BY, R = u * 2.6;
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); ell(c, X - LS * u * 1.2, Y, R * 1.3, u * 0.5); c.fill();
      // Verbindungsröhre
      { const ax = X - it.side * R * 0.95; c.fillStyle = F('#c9ccd3'); c.fillRect(Math.min(ax, ax - it.side * u * 1.3), Y - u * 1.1, u * 1.3, u * 1.1); c.fillStyle = F('#aeb3bc'); c.beginPath(); c.ellipse(ax - it.side * u * 1.3, Y - u * 0.55, u * 0.3, u * 0.55, 0, 0, TAU); c.fill(); c.fillStyle = F('#ff9f2e'); c.fillRect(Math.min(ax, ax - it.side * u * 1.3), Y - u * 1.1, u * 1.3, u * 0.12); }
      // Kuppel
      c.fillStyle = F('#e5e7eb'); c.beginPath(); c.ellipse(X, Y, R, R * 0.95, 0, Math.PI, TAU); c.fill();
      c.fillStyle = F('#bfc4cc'); c.beginPath(); c.ellipse(X - LS * R * 0.25, Y, R * 0.75, R * 0.95, 0, Math.PI * (LS < 0 ? 1.5 : 1), Math.PI * (LS < 0 ? 2 : 1.5)); c.lineTo(X, Y); c.fill();
      if (u > 3) { c.strokeStyle = F('#9aa0aa'); c.lineWidth = Math.max(0.7, u * 0.04); c.beginPath(); for (let k = 1; k < 4; k++) c.ellipse(X, Y, R * k / 4, R * 0.95, 0, Math.PI, TAU); for (let k = 1; k < 3; k++) { c.moveTo(X - R, Y - R * 0.95 * k / 3); c.ellipse(X, Y, R * Math.sqrt(1 - (k / 3) ** 2), R * 0.95 * k / 3 * 0.15, 0, Math.PI, TAU); } c.stroke(); }
      // Fensterband leuchtet
      c.fillStyle = F('#ffd98a'); for (let k = -2; k <= 2; k++) { c.beginPath(); ell(c, X + k * R * 0.32, Y - R * 0.35, u * 0.22, u * 0.18); c.fill(); }
      glow(c, X, Y - R * 0.35, R * 1.2, '#ffd98a', 0.25 * GA);
      c.fillStyle = F('#ff9f2e'); c.fillRect(X - u * 0.4, Y - u * 1.4, u * 0.8, u * 1.4);
      if (Math.sin(TT * 2 + it.seed) > 0) glow(c, X, Y - R * 0.98, u * 0.6 + 2, '#ff4040', 0.9 * GA);
    });
  K('beacon', (it, r) => { it.len = 1; it.x = R2(r, 4.4, 4.8); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#c9ccd3'); c.fillRect(X - u * 0.06, Y - u * 1.6, u * 0.12, u * 1.6); c.fillRect(X - u * 0.25, Y - u * 0.15, u * 0.5, u * 0.15);
      const ph = (TT * 1.5 + it.wzSeed) % 1, on = ph < 0.5;
      c.fillStyle = on ? '#ffb347' : F('#7a5a2a'); c.beginPath(); circ(c, X, Y - u * 1.75, u * 0.18); c.fill();
      if (on) glow(c, X, Y - u * 1.75, u * 1.4 + 3, '#ff9f2e', 0.9 * GA);
    });
  K('dishm', (it, r) => { it.len = 4; it.x = R2(r, 6, 8); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 1), 0, z); const u = BS, X = BX, Y = BY, a = Math.sin(TT * 0.3 + it.seed) * 0.5;
      c.strokeStyle = F('#aeb3bc'); c.lineWidth = Math.max(1, u * 0.12); c.beginPath(); c.moveTo(X - u * 0.9, Y); c.lineTo(X, Y - u * 2.2); c.lineTo(X + u * 0.9, Y); c.moveTo(X, Y); c.lineTo(X, Y - u * 2.2); c.stroke();
      c.save(); c.translate(X, Y - u * 2.6); c.rotate(-0.5 + a);
      c.fillStyle = F('#e5e7eb'); c.beginPath(); c.ellipse(0, 0, u * 1.7, u * 0.7, 0, 0, Math.PI); c.fill();
      c.fillStyle = F('#c4c8d0'); c.beginPath(); c.ellipse(0, 0, u * 1.7, u * 0.25, 0, 0, TAU); c.fill();
      c.strokeStyle = F('#9aa0aa'); c.lineWidth = Math.max(1, u * 0.06); c.beginPath(); c.moveTo(-u * 1.2, 0); c.lineTo(0, -u * 1.2); c.lineTo(u * 1.2, 0); c.stroke();
      c.fillStyle = F('#ff5050'); c.beginPath(); circ(c, 0, -u * 1.2, u * 0.12); c.fill();
      c.restore();
    });
  K('moonflag', (it, r) => { it.len = 2; it.x = R2(r, 5, 6.5); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY, dir = -it.side;
      c.fillStyle = F('#d8dbe0'); c.fillRect(X - u * 0.04, Y - u * 3.2, u * 0.08, u * 3.2); c.fillRect(Math.min(X, X + dir * u * 1.6), Y - u * 3.2, u * 1.6, u * 0.06);
      // eigene Team-Fahne: Blau mit Stern + Buch
      const fx = Math.min(X, X + dir * u * 1.6);
      c.fillStyle = F('#1f4fb4'); c.fillRect(fx, Y - u * 3.15, u * 1.6, u * 1.0);
      c.fillStyle = F('#ffd23f'); c.beginPath(); const sx = fx + u * 0.5, sy = Y - u * 2.65; for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + j * Math.PI / 5, rr2 = j % 2 ? u * 0.13 : u * 0.3; c.lineTo(sx + Math.cos(a) * rr2, sy + Math.sin(a) * rr2); } c.fill();
      c.fillStyle = F('#ffffff'); c.fillRect(fx + u * 0.95, Y - u * 2.85, u * 0.45, u * 0.4);
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); ell(c, X - LS * u * 0.8, Y, u * 0.9, u * 0.12); c.fill();
    });
  K('solarfarm', (it, r) => { it.len = 8; it.x = R2(r, 5.5, 7); it.gap = R2(r, 1, 4); },
    (c, it, zN, zF) => {
      const sd = it.side;
      for (let i = 2; i >= 0; i--) {
        const z0 = zN + 0.5 + i * 2.5, z1 = z0 + 1.6; if (z1 < ZCLIP) continue;
        const s0 = sOf(Math.max(z0, ZCLIP)), s1 = sOf(z1), xa = sd * it.x, xb = sd * (it.x + 3.2);
        c.fillStyle = F('#9aa0aa'); for (const zz of [z0 + 0.3, z1 - 0.3]) { if (zz < ZCLIP) continue; const s = sOf(zz); c.fillRect(pX(sd * (it.x + 1.6), s) - s * 0.05, pY(1.1, s), s * 0.1, s * 1.1); }
        c.fillStyle = F('#1e3a8a'); c.beginPath(); c.moveTo(pX(xa, s0), pY(0.8, s0)); c.lineTo(pX(xb, s0), pY(1.6, s0)); c.lineTo(pX(xb, s1), pY(1.6, s1)); c.lineTo(pX(xa, s1), pY(0.8, s1)); c.closePath(); c.fill();
        if (s0 > 5) { c.strokeStyle = F('#5b8def'); c.lineWidth = 0.8; c.beginPath(); for (let k = 1; k < 6; k++) { const xx = xa + (xb - xa) * k / 6, yy = 0.8 + 0.8 * k / 6; c.moveTo(pX(xx, s0), pY(yy, s0)); c.lineTo(pX(xx, s1), pY(yy, s1)); } c.stroke(); }
        c.fillStyle = 'rgba(255,255,255,' + 0.25 * GA + ')'; c.beginPath(); c.moveTo(pX(xa, s0), pY(0.8, s0)); c.lineTo(pX(xa + (xb - xa) * 0.35, s0), pY(1.08, s0)); c.lineTo(pX(xa + (xb - xa) * 0.35, s1), pY(1.08, s1)); c.lineTo(pX(xa, s1), pY(0.8, s1)); c.fill();
      }
    });

  // ---------- 12 Weltraumstation ----------
  K('module', (it, r) => { it.len = R2(r, 10, 16); it.x = R2(r, 6.8, 8); it.dep = 4.5; it.y0 = R2(r, 0.8, 3); it.h = R2(r, 3.5, 5); it.gap = R2(r, 1, 3); it.neon = P2(r, ['#2ef2ff', '#ff4fd8', '#a3ff4f']); },
    (c, it, zN, zF) => {
      const sd = it.side, xi = sd * it.x, y0 = it.y0, y1 = y0 + it.h, zn = Math.max(zN, ZCLIP), col = '#c7cde0';
      // Stützen
      for (let zz = zN + 1; zz < zF; zz += 4) { if (zz < ZCLIP) continue; const s = sOf(zz); c.fillStyle = F('#5a6488'); c.fillRect(pX(sd * (it.x + it.dep / 2), s) - s * 0.15, pY(y0, s), s * 0.3, s * y0); }
      cube(c, sd, it.x, it.dep, y0, y1, zN, zF, wallCol(col, sd), frontCol(col), null);
      // Rundung andeuten: obere/untere Schattenbänder
      c.beginPath(); qX(c, xi - sd * 0.01, y0, y0 + it.h * 0.2, zn, zF); fillPath(c, F(sh(wallCol(col, sd), -0.18)));
      c.beginPath(); qX(c, xi - sd * 0.01, y1 - it.h * 0.15, y1, zn, zF); fillPath(c, F(sh(wallCol(col, sd), 0.12)));
      if (VCH > y1) { c.beginPath(); qY(c, xi, sd * (it.x + it.dep), y1, zn, zF); fillPath(c, F('#e3e7f2')); }
      // Panel-Fugen
      if (sOf(zn) > 3) { c.beginPath(); for (let zz = zN + 2; zz < zF; zz += 2) { if (zz < ZCLIP) continue; qX(c, xi - sd * 0.02, y0, y1, zz - 0.03, zz + 0.03); } fillPath(c, F('#8f97b3')); }
      // Neonstreifen
      c.beginPath(); qX(c, xi - sd * 0.03, y0 + it.h * 0.24, y0 + it.h * 0.3, zn, zF); fillPath(c, it.neon);
      // Bullaugen
      const sN = sOf(zn); if (sN > 2.5) { c.fillStyle = F('#22304f'); c.beginPath(); for (let zz = zN + 1.2; zz < zF - 0.5; zz += 1.6) { if (zz < ZCLIP) continue; const s = sOf(zz); circ(c, pX(xi - sd * 0.02, s), pY(y0 + it.h * 0.62, s), s * 0.42); } c.fill();
        c.fillStyle = '#9fe9ff'; c.beginPath(); for (let zz = zN + 1.2, k = 0; zz < zF - 0.5; zz += 1.6, k++) { if (zz < ZCLIP || hashInt(it.seed, k, 1) % 3 === 0) continue; const s = sOf(zz); circ(c, pX(xi - sd * 0.03, s), pY(y0 + it.h * 0.62, s), s * 0.3); } c.fill(); }
      if (zN >= ZCLIP) { const s = sOf(zN), X = pX(sd * (it.x + it.dep / 2), s), Y = pY((y0 + y1) / 2, s); c.fillStyle = F('#aab2cc'); c.beginPath(); circ(c, X, Y, s * it.h * 0.42); c.fill(); c.fillStyle = it.neon; c.beginPath(); circ(c, X, Y, s * 0.35); c.fill(); glow(c, X, Y, s * 1.5, it.neon, 0.6 * GA); }
    });
  K('solar', (it, r) => { it.len = 6; it.x = R2(r, 7, 9); it.gap = R2(r, 1.5, 4); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 1), 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#5a6488'); c.fillRect(X - u * 0.15, Y - u * 9, u * 0.3, u * 9);
      for (const [dy, w] of [[3.5, 4], [7.2, 3.4]]) {
        for (const d of [-1, 1]) {
          const x0 = X + d * u * 0.3, x1 = X + d * u * (0.3 + w);
          c.fillStyle = F('#1d3a8f'); c.fillRect(Math.min(x0, x1), Y - u * (dy + 1.2), Math.abs(x1 - x0), u * 2.4);
          if (u > 3) { c.strokeStyle = F('#5d8bff'); c.lineWidth = Math.max(0.6, u * 0.04); c.beginPath(); for (let k = 1; k < 6; k++) { const xx = x0 + (x1 - x0) * k / 6; c.moveTo(xx, Y - u * (dy + 1.2)); c.lineTo(xx, Y - u * (dy - 1.2)); } c.moveTo(Math.min(x0, x1), Y - u * dy); c.lineTo(Math.max(x0, x1), Y - u * dy); c.stroke(); }
          c.fillStyle = 'rgba(160,200,255,' + 0.25 * GA + ')'; c.fillRect(Math.min(x0, x1), Y - u * (dy + 1.2), Math.abs(x1 - x0) * 0.3, u * 2.4);
        }
      }
      if (Math.sin(TT * 2 + it.seed) > 0) glow(c, X, Y - u * 9.2, u * 0.6 + 2, '#ff4fd8', 0.9 * GA);
    });
  K('pylon', (it, r) => { it.len = 1.5; it.x = R2(r, 4.6, 5.2); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * it.x, 0, z); const u = BS, X = BX, Y = BY;
      c.fillStyle = F('#3a4266'); c.beginPath(); c.moveTo(X - u * 0.3, Y); c.lineTo(X - u * 0.12, Y - u * 5); c.lineTo(X + u * 0.12, Y - u * 5); c.lineTo(X + u * 0.3, Y); c.fill();
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) { const y = Y - u * (1.4 + k * 1.4), ph = (TT * 2 - k * 0.3) % 1; c.strokeStyle = 'rgba(46,242,255,' + (0.4 + 0.6 * (1 - ph)) * GA + ')'; c.lineWidth = Math.max(1, u * 0.08); c.beginPath(); ell(c, X, y, u * 0.5, u * 0.14); c.stroke(); }
      glow(c, X, Y - u * 5.2, u * 1.4, '#2ef2ff', 0.8 * GA);
      c.globalCompositeOperation = op;
      c.fillStyle = '#d9ffff'; c.beginPath(); circ(c, X, Y - u * 5.2, u * 0.16); c.fill();
    });
  K('holo', (it, r) => { it.len = 4; it.x = R2(r, 5.4, 6.5); it.gap = R2(r, 3, 6); it.txt = P2(r, ['LERN MIT!', 'VOKABEL-STATION', 'HELLO!', 'GREAT JOB!']); },
    (c, it, zN, zF) => {
      const sd = it.side, zc = center(zN, zF); if (zc < ZCLIP) return;
      const s = sOf(zc), X = pX(sd * (it.x + 0.5), s), Y = pY(0, s);
      c.fillStyle = F('#3a4266'); c.fillRect(X - s * 0.6, Y - s * 0.4, s * 1.2, s * 0.4);
      const op = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter';
      const fl = 0.75 + 0.25 * Math.sin(TT * 17) * Math.sin(TT * 3), w = s * 4.2, h = s * 2.2, y0 = Y - s * 3.2;
      c.fillStyle = 'rgba(46,242,255,' + 0.12 * fl * GA + ')'; c.beginPath(); c.moveTo(X - s * 0.5, Y - s * 0.4); c.lineTo(X - w / 2, y0 + h); c.lineTo(X + w / 2, y0 + h); c.lineTo(X + s * 0.5, Y - s * 0.4); c.fill();
      c.fillStyle = 'rgba(46,242,255,' + 0.22 * fl * GA + ')'; c.fillRect(X - w / 2, y0, w, h);
      if (s > 4) { c.fillStyle = 'rgba(46,242,255,' + 0.25 * GA + ')'; for (let k = 0; k < h; k += 3) c.fillRect(X - w / 2, y0 + ((k + TT * 20) % h), w, 1); }
      c.strokeStyle = 'rgba(160,250,255,' + 0.8 * fl * GA + ')'; c.lineWidth = Math.max(1, s * 0.06); c.strokeRect(X - w / 2, y0, w, h);
      if (s > 5) { c.fillStyle = 'rgba(220,255,255,' + 0.95 * fl * GA + ')'; c.font = '900 ' + (s * 0.55) + 'px system-ui, "Segoe UI", Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const tw = textW(c, it.txt) * s * 0.0055; c.save(); c.translate(X, y0 + h / 2); if (tw > w * 0.9) c.scale(w * 0.9 / tw, 1); c.fillText(it.txt, 0, 0); c.restore(); }
      c.globalCompositeOperation = op;
    });
  K('dock', (it, r) => { it.len = 8; it.x = R2(r, 7, 9); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const zc = center(zN, zF); if (zc < -1) return; bp(it.side * (it.x + 2), 0, zc); const u = BS, X = BX, Y = BY, d = -it.side, bob = Math.sin(TT * 0.8) * u * 0.15;
      c.fillStyle = F('#5a6488'); c.fillRect(X - u * 0.25, Y - u * 6, u * 0.5, u * 6); c.fillRect(Math.min(X, X + d * u * 2.6), Y - u * 6, u * 2.6, u * 0.45);
      // Shuttle (eigene Form)
      const sx = X + d * u * 3.2, sy = Y - u * 5.2 + bob;
      c.fillStyle = F('#e6e9f2'); c.beginPath(); c.moveTo(sx - u * 1.6, sy + u * 0.5); c.quadraticCurveTo(sx - u * 1.7, sy - u * 0.9, sx, sy - u * 1.1); c.quadraticCurveTo(sx + u * 1.9, sy - u * 0.9, sx + u * 1.9, sy + u * 0.5); c.closePath(); c.fill();
      c.fillStyle = F('#b4bbd0'); c.beginPath(); c.moveTo(sx - u * 1.6, sy + u * 0.5); c.lineTo(sx + u * 1.9, sy + u * 0.5); c.lineTo(sx + u * 1.5, sy + u * 0.9); c.lineTo(sx - u * 1.2, sy + u * 0.9); c.fill();
      c.fillStyle = F('#ff4fd8'); c.fillRect(sx - u * 1.2, sy - u * 0.1, u * 2.8, u * 0.12);
      c.fillStyle = '#9fe9ff'; c.beginPath(); ell(c, sx + d * u * 0.9, sy - u * 0.45, u * 0.45, u * 0.25); c.fill();
      glow(c, sx - d * u * 1.9, sy + u * 0.3, u * 0.9, '#2ef2ff', (0.5 + 0.3 * Math.sin(TT * 9)) * GA);
    });
  K('greenhouse', (it, r) => { it.len = 7; it.x = R2(r, 6, 8); it.gap = R2(r, 2, 5); },
    (c, it, zN, zF) => {
      const zc = center(zN, zF); if (zc < -1) return; bp(it.side * (it.x + 2.5), 0.6, zc); const u = BS, X = BX, Y = BY, R = u * 2.8;
      c.fillStyle = F('#3a4266'); c.fillRect(X - R * 1.05, Y, R * 2.1, u * 0.6);
      c.fillStyle = F('#2bb673'); for (let k = -3; k <= 3; k++) { c.beginPath(); circ(c, X + k * R * 0.26, Y - u * (0.5 + ((k + 3) * 13 % 5) * 0.18), u * 0.55); c.fill(); }
      c.fillStyle = F('#ff9ff3'); c.beginPath(); circ(c, X - R * 0.3, Y - u * 0.9, u * 0.15); circ(c, X + R * 0.4, Y - u * 1.1, u * 0.15); c.fill();
      c.fillStyle = 'rgba(160,240,255,' + 0.22 * GA + ')'; c.beginPath(); c.ellipse(X, Y, R, R * 0.9, 0, Math.PI, TAU); c.fill();
      c.strokeStyle = F('#c7cde0'); c.lineWidth = Math.max(0.8, u * 0.06); c.beginPath(); c.ellipse(X, Y, R, R * 0.9, 0, Math.PI, TAU); for (let k = 1; k < 4; k++) c.ellipse(X, Y, R * k / 4, R * 0.9, 0, Math.PI, TAU); c.moveTo(X - R * 0.86, Y - R * 0.45); c.lineTo(X + R * 0.86, Y - R * 0.45); c.stroke();
      c.fillStyle = 'rgba(255,255,255,' + 0.35 * GA + ')'; c.beginPath(); c.ellipse(X + LS * R * 0.45, Y - R * 0.6, R * 0.15, R * 0.3, LS * 0.5, 0, TAU); c.fill();
    });
  K('dishs', (it, r) => { it.len = 5; it.x = R2(r, 7, 9); it.gap = R2(r, 3, 6); },
    (c, it, zN, zF) => {
      const z = center(zN, zF); if (z < -1) return; bp(it.side * (it.x + 1.5), 0, z); const u = BS, X = BX, Y = BY, a = TT * 0.25 + it.seed;
      c.fillStyle = F('#5a6488'); c.fillRect(X - u * 0.25, Y - u * 4.5, u * 0.5, u * 4.5);
      c.save(); c.translate(X, Y - u * 5.2); c.rotate(-0.6 + Math.sin(a) * 0.3);
      c.fillStyle = F('#d7dcea'); c.beginPath(); c.ellipse(0, 0, u * 2.6, u * 1.1, 0, 0, Math.PI); c.fill();
      c.fillStyle = F('#aab2cc'); c.beginPath(); c.ellipse(0, 0, u * 2.6, u * 0.4, 0, 0, TAU); c.fill();
      c.strokeStyle = F('#8f97b3'); c.lineWidth = Math.max(1, u * 0.08); c.beginPath(); c.moveTo(-u * 1.8, 0); c.lineTo(0, -u * 1.8); c.lineTo(u * 1.8, 0); c.stroke();
      c.restore();
      const tx = X + Math.sin(-0.6 + Math.sin(a) * 0.3) * u * 1.8, ty = Y - u * 5.2 - Math.cos(-0.6 + Math.sin(a) * 0.3) * u * 1.8;
      glow(c, tx, ty, u * 0.9 + 2, '#2ef2ff', (0.6 + 0.4 * Math.sin(TT * 6)) * GA);
    });

  // ======================================================================================
  //  ÖFFENTLICHE SCHNITTSTELLE
  // ======================================================================================
  const _lastK = {};   // Abwechslung: Wahrzeichen nicht direkt wiederholen
  function makeScenery(world, side, wz, rnd) {
    world = typeof world === 'string' ? (WORLDS_BY_ID[world] || WORLDS[0]) : (world || WORLDS[0]); rnd = rnd || Math.random; side = side < 0 ? -1 : 1;
    const rc = RC[world.id], list = side < 0 ? rc.scen.L : rc.scen.R, key = world.id + side;
    const hist = _lastK[key] || (_lastK[key] = []), land = _lastK[world.id] || (_lastK[world.id] = []);
    let k = list[0][0];
    for (let tries = 0; tries < 6; tries++) {
      const tot = list.reduce((s, e) => s + e[1], 0);
      let x = rnd() * tot; for (const [n, w] of list) { if ((x -= w) < 0) { k = n; break; } }
      const weight = (list.find(e => e[0] === k) || [0, 9])[1];
      if (weight <= 1 && (hist.includes(k) || land.includes(k))) continue;   // seltene Wahrzeichen: nicht kurz hintereinander (beide Seiten)
      if (weight <= 3 && hist[hist.length - 1] === k) continue;  // kleine Dinge nicht doppelt
      break;
    }
    hist.push(k); if (hist.length > 6) hist.shift();
    if ((list.find(e => e[0] === k) || [0, 9])[1] <= 1) { land.push(k); if (land.length > 3) land.shift(); } else if (rnd() < 0.08) land.shift();
    const it = { k, side, w: world.id, z0: wz, seed: (rnd() * 1e6) | 0, wzSeed: rnd() };
    KINDS[k].make(it, rnd, world);
    it.wz = it.z0 + it.len;
    return it;
  }
  function sceneryEnd(it) { return it.wz + (it.gap || 0); }
  function drawScenery(c, view, it, z, env) {
    const zF = z, zN = z - it.len;
    if (zN > FAR + 6 || zF < -3) return;
    const kind = KINDS[it.k]; if (!kind) return;
    const world = WORLDS_BY_ID[it.w] || WORLDS[0], rc = RC[world.id];
    setView(view); fogFor(world);
    LS = rc.sunSide || -1; NIGHT = !!(rc.night || rc.dusk || rc.space || rc.water); TT = (env && env.t) || 0;
    FB = fogBucket(Math.max(zN, 0) * 0.7 + Math.max(zF, 0) * 0.3, rc);
    const fade = U.clamp((FAR + 2 - zF) / 26, 0, 1);   // Einblenden am Sichtende (Engine zeigt Items ab wz - dist ≤ FAR)
    if (fade <= 0.01) return;
    { const Xi = pX(it.side * Math.max(0, it.x - 3), sOf(zF)); if (it.side > 0 ? Xi > VW + 30 : Xi < -30) return; }
    const ga = c.globalAlpha; GA = ga * fade; c.globalAlpha = GA;
    kind.draw(c, it, zN, zF, env);
    c.globalAlpha = ga; GA = 1;
  }

  // Vorab bauen (optional, z. B. beim Level-Laden), damit der erste Frame nicht stockt
  function prepare(world) { world = world || WORLDS[0]; if (!TEX[world.id]) TEX[world.id] = buildTexture(world); }

  VR.Worlds = WORLDS;
  VR.Worlds.byId = id => WORLDS_BY_ID[id] || WORLDS[0];
  VR.WorldRender = { drawBackground, makeScenery, sceneryEnd, drawScenery, drawOverlay, prepare, kinds: Object.keys(KINDS) };



})();
