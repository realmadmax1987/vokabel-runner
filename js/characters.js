// Vokabel-Runner v3 – Figuren (VR.Chars)
// 12 eigene Figuren mit Outfits, Lauf-Rückansicht (alle Animationen), Vorderansicht mit Gesicht,
// 8 Schwebebretter mit Leuchtspur. Alles Canvas 2D, keine Bilddateien.
// API (DESIGN.md §9): CAST, BOARDS, drawBack(c,X,Y,s,look,anim), drawFront(c,X,Y,s,look,anim), drawBoard(c,X,Y,s,boardId,t)
'use strict';
(function () {
  const VR = window.VR = window.VR || {};
  const PI = Math.PI, TAU = PI * 2;
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const OUT = '#21173a';           // gemeinsame Konturfarbe (dunkles Violett)
  let LW = 0.03;                   // Konturbreite in Einheiten (wird je Aufruf aus s berechnet)

  // ------------------------------------------------------------------ Farben (mit Cache)
  // Alpha/Mischanteil werden gerastert (1/40 bzw. 1/64), damit Werte, die sich in jedem Bild
  // ändern (Partikel, Pulsieren, Rauch), den Cache nicht endlos wachsen lassen. Dazu eine Obergrenze.
  const _rgb = new Map(), _mix = new Map(), _rgba = new Map(), CACHE_MAX = 3000;
  function rgb(h) {
    let v = _rgb.get(h); if (v) return v;
    if (_rgb.size > CACHE_MAX) _rgb.clear();
    let x = h.charAt(0) === '#' ? h.slice(1) : h;
    if (x.length === 3) x = x[0] + x[0] + x[1] + x[1] + x[2] + x[2];
    const n = parseInt(x.slice(0, 6), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; _rgb.set(h, v); return v;
  }
  function mix(a, b, k) {
    k = Math.round(k * 64) / 64;
    const key = a + b + k; let v = _mix.get(key); if (v) return v;
    if (_mix.size > CACHE_MAX) _mix.clear();
    const A = rgb(a), B = rgb(b);
    const r = Math.round(A[0] + (B[0] - A[0]) * k), g = Math.round(A[1] + (B[1] - A[1]) * k), bl = Math.round(A[2] + (B[2] - A[2]) * k);
    v = '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1); _mix.set(key, v); return v;
  }
  function rgba(h, a) {
    a = Math.round(a * 40) / 40;
    const key = h + '|' + a; let v = _rgba.get(key); if (v) return v;
    if (_rgba.size > CACHE_MAX) _rgba.clear();
    const A = rgb(h); v = 'rgba(' + A[0] + ',' + A[1] + ',' + A[2] + ',' + a + ')'; _rgba.set(key, v); return v;
  }
  const dk = col => mix(col, '#2a1a58', 0.3);     // Schatten: Richtung Violett (wirkt lebendiger als Schwarz)
  const dk2 = col => mix(col, '#170c33', 0.52);
  const lt = col => mix(col, '#fffaf0', 0.34);    // Glanz: warmes Weiß

  // ------------------------------------------------------------------ Pfade (ohne beginPath)
  function pCirc(c, x, y, r) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); }
  function pEll(c, x, y, rx, ry, rot) { rot = rot || 0; c.moveTo(x + cos(rot) * rx, y + sin(rot) * rx); c.ellipse(x, y, rx, ry, rot, 0, TAU); }
  function pRR(c, x, y, w, h, r) {
    r = max(0, min(r, w / 2, h / 2));
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function pStar(c, x, y, R, r, n, rot) {
    n = n || 5; rot = rot || 0;
    for (let i = 0; i < n * 2; i++) {
      const a = rot - PI / 2 + i * PI / n, rr = i & 1 ? r : R;
      if (i === 0) c.moveTo(x + cos(a) * rr, y + sin(a) * rr); else c.lineTo(x + cos(a) * rr, y + sin(a) * rr);
    }
    c.closePath();
  }
  // Rumpf: Schultern oben (w1), Saum unten (w2)
  function pTorso(c, w1, w2, y1, y2) {
    c.moveTo(-w1 + 0.07, y1);
    c.quadraticCurveTo(0, y1 - 0.035, w1 - 0.07, y1);
    c.quadraticCurveTo(w1 + 0.015, y1 + 0.01, w1, y1 + 0.13);
    c.lineTo(w2, y2 - 0.06); c.quadraticCurveTo(w2, y2, w2 - 0.06, y2);
    c.lineTo(-w2 + 0.06, y2); c.quadraticCurveTo(-w2, y2, -w2, y2 - 0.06);
    c.lineTo(-w1, y1 + 0.13); c.quadraticCurveTo(-w1 - 0.015, y1 + 0.01, -w1 + 0.07, y1);
    c.closePath();
  }
  function pCloud(c, x, y, r, n) {
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n - PI / 2, cx = x + cos(a) * r * 0.6, cy = y + sin(a) * r * 0.6;
      pCirc(c, cx, cy, r * 0.46);
    }
    pCirc(c, x, y, r * 0.68);
  }

  // ------------------------------------------------------------------ Zeichen-Grundbausteine
  // Fläche mit Kontur (außen), Glanzkante oben links, Schattenkante unten rechts (Cel-Shading ohne Verläufe)
  function part(c, col, sz, fn, a, b, d, e, f, g) {
    c.beginPath(); fn(c, a, b, d, e, f, g);
    c.lineWidth = LW * 2; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = col; c.fill();
    if (sz > 0) shadeIn(c, col, sz, fn, a, b, d, e, f, g);
  }
  function shadeIn(c, col, sz, fn, a, b, d, e, f, g) {
    c.save(); c.clip();
    c.fillStyle = lt(col); c.fillRect(-9, -9, 18, 18);
    c.beginPath(); c.save(); c.translate(sz * 0.42, sz * 0.42); fn(c, a, b, d, e, f, g); c.restore();
    c.fillStyle = col; c.fill();
    c.beginPath(); c.rect(-9, -9, 18, 18); c.save(); c.translate(-sz, -sz * 0.7); fn(c, a, b, d, e, f, g); c.restore();
    c.fillStyle = dk(col); c.fill('evenodd');
    c.restore();
  }
  // nur füllen (Details innerhalb einer Fläche)
  function fillP(c, col, fn, a, b, d, e, f, g) { c.beginPath(); fn(c, a, b, d, e, f, g); c.fillStyle = col; c.fill(); }
  function line(c, col, w, x1, y1, x2, y2) {
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round'; c.stroke();
  }
  // Gliedmaße als Röhre mit Kontur, Schatten- und Glanzlinie
  function tube(c, col, w, x1, y1, x2, y2, x3, y3) {
    const three = x3 !== undefined;
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); if (three) c.lineTo(x3, y3);
    c.lineWidth = w + LW * 2; c.strokeStyle = OUT; c.stroke();
    c.lineWidth = w; c.strokeStyle = col; c.stroke();
    c.save(); c.translate(w * 0.2, w * 0.12);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); if (three) c.lineTo(x3, y3);
    c.restore(); c.lineWidth = w * 0.36; c.strokeStyle = dk(col); c.stroke();
    c.save(); c.translate(-w * 0.22, -w * 0.06);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); if (three) c.lineTo(x3, y3);
    c.restore(); c.lineWidth = w * 0.13; c.strokeStyle = lt(col); c.stroke();
  }
  // Wuschel/Wolke (Locken, Bommel, Fell)
  function cloud(c, col, x, y, r, n) {
    c.beginPath(); pCloud(c, x, y, r, n || 6);
    c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke();
    c.fillStyle = col; c.fill();
    // Locken-Struktur: Schattenbögen unten rechts, Glanzbögen oben links je Locke
    n = n || 6; c.lineCap = 'round';
    const lw = r * 0.09;
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n - PI / 2, cx = x + cos(a) * r * 0.6, cy = y + sin(a) * r * 0.6, rr = r * 0.33;
      const d = cos(a) + sin(a);
      if (d > -0.2) { c.beginPath(); c.arc(cx, cy, rr, -0.1, PI * 0.65); c.lineWidth = lw; c.strokeStyle = dk(col); c.stroke(); }
      if (d < 0.6) { c.beginPath(); c.arc(cx, cy, rr * 0.85, PI * 1.1, PI * 1.5); c.lineWidth = lw * 0.8; c.strokeStyle = lt(col); c.stroke(); }
    }
    c.beginPath(); c.arc(x, y, r * 0.42, -0.2, PI * 0.7); c.lineWidth = lw; c.strokeStyle = dk(col); c.stroke();
  }
  // Schwanz/Zopf als geschlossene, sich verjüngende Form entlang Mittellinie (pts flach [x,y,...], rad[i])
  const _tl = new Array(40);
  function pTaper(c, pts, rad) {
    const n = pts.length >> 1;
    for (let i = 0; i < n; i++) {
      const i0 = max(0, i - 1), i1 = min(n - 1, i + 1);
      let dx = pts[i1 * 2] - pts[i0 * 2], dy = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      _tl[i * 4] = pts[i * 2] - dy * rad[i]; _tl[i * 4 + 1] = pts[i * 2 + 1] + dx * rad[i];
      _tl[i * 4 + 2] = pts[i * 2] + dy * rad[i]; _tl[i * 4 + 3] = pts[i * 2 + 1] - dx * rad[i];
    }
    c.moveTo(_tl[0], _tl[1]);
    for (let i = 1; i < n; i++) c.quadraticCurveTo(_tl[(i - 1) * 4], _tl[(i - 1) * 4 + 1], (_tl[(i - 1) * 4] + _tl[i * 4]) / 2, (_tl[(i - 1) * 4 + 1] + _tl[i * 4 + 1]) / 2);
    c.lineTo(_tl[(n - 1) * 4], _tl[(n - 1) * 4 + 1]);
    const ex = pts[(n - 1) * 2], ey = pts[(n - 1) * 2 + 1];
    const a0 = Math.atan2(_tl[(n - 1) * 4 + 1] - ey, _tl[(n - 1) * 4] - ex);
    c.arc(ex, ey, rad[n - 1], a0, a0 + PI, true);
    for (let i = n - 2; i >= 0; i--) c.quadraticCurveTo(_tl[(i + 1) * 4 + 2], _tl[(i + 1) * 4 + 3], (_tl[(i + 1) * 4 + 2] + _tl[i * 4 + 2]) / 2, (_tl[(i + 1) * 4 + 3] + _tl[i * 4 + 3]) / 2);
    c.lineTo(_tl[2], _tl[3]);
    c.closePath();
  }
  // Geringelter Schwanz: Grundfarbe, Ringe (quer zur Mittellinie), dunkle Spitze
  function ringTail(c, pts, rad, col, ringCol, tipCol, rings) {
    const n = pts.length >> 1;
    part(c, col, 0.06, pTaper, pts, rad);
    c.save(); c.beginPath(); pTaper(c, pts, rad); c.clip();
    c.lineCap = 'butt';
    for (let r = 0; r < rings; r++) {
      const k = (r + 0.55) / (rings + 0.3), f = k * (n - 1), i = Math.floor(f), u = f - i, j = min(n - 1, i + 1);
      const x = lerp(pts[i * 2], pts[j * 2], u), y = lerp(pts[i * 2 + 1], pts[j * 2 + 1], u);
      let dx = pts[j * 2] - pts[i * 2], dy = pts[j * 2 + 1] - pts[i * 2 + 1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const isTip = r === rings - 1, w = isTip ? 0.5 : 0.075;
      c.beginPath(); c.moveTo(x - dy * 0.4 + dx * (isTip ? 0.2 : 0), y + dx * 0.4 + dy * (isTip ? 0.2 : 0)); c.lineTo(x + dy * 0.4 + dx * (isTip ? 0.2 : 0), y - dx * 0.4 + dy * (isTip ? 0.2 : 0));
      c.lineWidth = w; c.strokeStyle = isTip ? tipCol : ringCol; c.stroke();
    }
    // Glanzlinie entlang der Oberseite
    c.beginPath(); for (let i = 0; i < n; i++) { const x = pts[i * 2] - rad[i] * 0.35, y = pts[i * 2 + 1] - rad[i] * 0.35; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
    c.lineWidth = 0.025; c.lineCap = 'round'; c.strokeStyle = rgba('#ffffff', 0.35); c.stroke();
    c.restore();
  }
  function glint(c, x, y, r) {   // kleiner Glanzpunkt
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); pCirc(c, x, y, r); c.fill();
  }
  function hash01(i) { let h = (i * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; }
  function frac(v) { return v - Math.floor(v); }

  // ------------------------------------------------------------------ Pose (pseudo-3D-Skelett)
  // Gelenkwinkel: a = vor/zurück (vorne +), b = seitlich abspreizen (0 = hängt, PI/2 = waagrecht, ~2.8 = hoch)
  const J = {
    rootY: 0, rot: 0, hdx: 0, hdy: 0, hrot: 0, look: 0, expr: 'smile', ground: true,
    A: [{ a1: 0, b1: 0, a2: 0, b2: 0 }, { a1: 0, b1: 0, a2: 0, b2: 0 }],
    L: [{ th: 0, sg: 0, k: 0 }, { th: 0, sg: 0, k: 0 }],
  };
  function mkLimb() { return { ax: 0, ay: 0, bx: 0, by: 0, cx: 0, cy: 0, near: 0, sc: 1, v: 0, y3: 0, side: 0 }; }
  const SOL = { A: [mkLimb(), mkLimb()], L: [mkLimb(), mkLimb()] };
  function setA(i, a1, b1, a2, b2) { const A = J.A[i]; A.a1 = a1; A.b1 = b1; A.a2 = a2; A.b2 = b2; }
  function setL(i, th, sg, k) { const L = J.L[i]; L.th = th; L.sg = sg; L.k = k; }

  function solveLimb(o, back, side, rx, ry, a1, b1, a2, b2, l1, l2, isLeg) {
    let dx = side * sin(b1), dy = -cos(b1) * cos(a1), dz = cos(b1) * sin(a1);
    const ex = side * rx + dx * l1, ey = ry + dy * l1, ez = dz * l1;
    dx = side * sin(b2); dy = -cos(b2) * cos(a2); dz = cos(b2) * sin(a2);
    const hx = ex + dx * l2, hy = ey + dy * l2, hz = ez + dz * l2;
    const ne = back ? -ez : ez, nh = back ? -hz : hz;
    o.side = side;
    o.ax = back ? side * rx : -side * rx; o.ay = -ry;
    o.bx = (back ? ex : -ex) * (1 + 0.1 * ne); o.by = -ey + 0.3 * ne;
    o.cx = (back ? hx : -hx) * (1 + 0.1 * nh); o.cy = -hy + 0.3 * nh;
    o.near = (ne + nh) * 0.5; o.sc = 1 + 0.16 * nh; o.y3 = hy;
    o.v = isLeg && back ? clamp((-dz - 0.25) * 1.7, 0, 1) : 0;
    o.toe = isLeg && !back ? clamp(dz * 1.5, -1, 1) : 0;
  }

  function computePose(st, t, lean, p, onBoard) {
    J.rootY = 0; J.rot = 0; J.hdx = 0; J.hdy = 0; J.hrot = 0; J.look = 0; J.expr = 'smile'; J.ground = true;
    if (onBoard && st !== 'fall' && st !== 'stumble' && st !== 'cheer') {
      const sw = sin(t * 2.4), crouch = st === 'roll' ? 1.5 : st === 'jump' ? 1.15 : 0.8;
      setL(0, crouch * 0.42, 0.22, crouch); setL(1, crouch * 0.42, 0.22, crouch);
      setA(0, 0.25, 0.85 + 0.1 * sw, 0.8, 0.7 + 0.1 * sw); setA(1, 0.25, 0.85 - 0.1 * sw, 0.8, 0.7 - 0.1 * sw);
      J.rot = lean * 0.3 + 0.035 * sw; J.hrot = -lean * 0.12; J.expr = 'grin';
      return;
    }
    switch (st) {
      case 'jump': {
        const f = sin(t * 7) * 0.08;
        setL(0, 1.05, 0.1, 1.95); setL(1, 0.3, 0.08, 1.75);
        setA(0, 0.3, 2.2 + f, 0.5, 2.75 + f); setA(1, 0.15, 1.45 - f, 0.7, 2.05 - f);
        J.ground = false; J.rootY = 0.08; J.expr = 'wow'; J.hrot = 0.05; J.rot = lean * 0.22;
        break;
      }
      case 'cheer': {
        const b = abs(sin(t * 7)), w = sin(t * 14) * 0.16;
        J.rootY = 0.16 * b; J.ground = false;
        setA(0, 0.1, 2.5 + w, 0.25, 2.95 + w); setA(1, 0.1, 2.5 - w, 0.25, 2.95 - w);
        setL(0, 0.3 * b, 0.1, 0.6 * b); setL(1, 0.3 * b, 0.1, 0.6 * b);
        J.expr = 'happy'; J.hrot = 0.07 * sin(t * 7);
        break;
      }
      case 'idle': case 'wave': {
        const br = sin(t * 2.2);
        setA(0, 0.05, 0.14 + 0.02 * br, 0.38, 0.07); setA(1, 0.05, 0.14 + 0.02 * br, 0.38, 0.07);
        setL(0, 0, 0.06, 0.02); setL(1, 0, 0.06, 0.02);
        J.rootY = 0.008 * br; J.hrot = 0.045 * sin(t * 0.9); J.look = sin(t * 0.7);
        if (st === 'wave') {
          setA(1, 0.25, 2.05, 0.4, 2.75 + 0.42 * sin(t * 9));
          J.expr = 'grin'; J.hrot = 0.08; J.look = 0.4;
        }
        break;
      }
      case 'stumble': {
        const w = sin(t * 16);
        setA(0, 0.4, 1.75 + 0.45 * w, 0.9, 2.3 + 0.45 * w); setA(1, -0.3, 2.15 - 0.45 * w, 0.2, 2.6 - 0.45 * w);
        setL(0, 0.55, 0.16, 1.15); setL(1, -0.1, 0.05, 0.25);
        J.rot = 0.2 * sin(t * 9) + lean * 0.2; J.expr = 'oops'; J.hrot = -0.14 * w;
        break;
      }
      case 'fall': {
        const k = p == null ? 1 : 1 - Math.pow(1 - clamp(p, 0, 1), 3);
        J.rot = -1.32 * k; J.ground = false; J.rootY = 0.04;
        setA(0, 0.2, 2.4, 0.5, 2.7); setA(1, 0.3, 2.0, 0.4, 1.9);
        setL(0, 0.45, 0.26, 0.7); setL(1, -0.2, 0.2, 0.3);
        J.expr = 'dizzy'; J.hrot = 0.25 * k;
        break;
      }
      case 'jet': {
        const h = sin(t * 4);
        setL(0, -0.18 + 0.08 * sin(t * 3), 0.07, 0.6); setL(1, -0.1 + 0.08 * sin(t * 3 + 1.3), 0.07, 0.5);
        setA(0, -0.35, 0.62 + 0.05 * h, -0.1, 0.95); setA(1, -0.35, 0.62 - 0.05 * h, -0.1, 0.95);
        J.ground = false; J.rootY = 0.05 * h; J.rot = lean * 0.3; J.expr = 'grin'; J.hdy = 0.01 * h;
        break;
      }
      default: { // run
        const ph = t * 15;
        for (let i = 0; i < 2; i++) {
          const f = ph + (i ? PI : 0);
          setL(i, 0.62 * sin(f), 0.04, 0.22 + 1.65 * Math.pow(max(0, sin(f + 1.87)), 2));
          const a = -0.85 * sin(f);
          setA(i, a, 0.17, a + 1.5, 0.08);
        }
        J.rot = lean * 0.22; J.hrot = -lean * 0.08 + 0.025 * sin(ph); J.hdx = 0.012 * sin(ph); J.hdy = 0.012 * cos(ph * 2);
        J.expr = 'grin';
      }
    }
  }

  function solvePose(K) {
    const G = K.kit.G, back = K.back;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, A = J.A[i], L = J.L[i];
      solveLimb(SOL.A[i], back, side, G.sx, G.sy, A.a1, A.b1, A.a2, A.b2, G.l1, G.l2, false);
      solveLimb(SOL.L[i], back, side, G.hx, G.hipY, L.th, L.sg, L.th - L.k, L.sg * 0.5, G.lt, G.ls, true);
    }
    if (J.ground) {
      const rest = G.hipY - G.lt - G.ls;
      const lo = min(SOL.L[0].y3, SOL.L[1].y3);
      J.rootY += rest - lo;
    }
  }

  // ------------------------------------------------------------------ Standard-Körperteile
  function pelvis(c, K, col) {
    const G = K.kit.G;
    part(c, col || K.P.pants, 0.04, pRR, -G.hemW + 0.02, -G.hipY - 0.1, (G.hemW - 0.02) * 2, 0.19, 0.08);
  }
  function jacket(c, K, col, sz) {
    const G = K.kit.G;
    part(c, col, sz == null ? 0.09 : sz, pTorso, G.torsoW, G.hemW, -G.shoulderTop, -G.hem);
  }
  function clipTorso(c, K) {
    const G = K.kit.G;
    c.save(); c.beginPath(); pTorso(c, G.torsoW, G.hemW, -G.shoulderTop, -G.hem); c.clip();
  }

  function drawLeg(c, K, L) {
    const kit = K.kit, P = K.P, G = kit.G, w = G.legW;
    const style = P.legs || kit.legs || 'pants';
    const skin = P.leg || P.skin;
    if (style === 'shorts') {
      tube(c, skin, w * 0.92, L.ax, L.ay, L.bx, L.by, L.cx, L.cy);
      const k = kit.shortsLen || 0.62;
      tube(c, P.pants, w * 1.3, L.ax, L.ay - 0.03, lerp(L.ax, L.bx, k), lerp(L.ay, L.by, k));
    } else {
      tube(c, style === 'skin' ? skin : P.pants, w, L.ax, L.ay, L.bx, L.by, L.cx, L.cy);
    }
    if (P.stripe2 && style !== 'shorts') {   // Seitenstreifen (Anzug)
      c.save(); c.globalAlpha = 0.9;
      line(c, P.stripe2, w * 0.22, lerp(L.ax, L.bx, 0.15), lerp(L.ay, L.by, 0.15), L.bx, L.by);
      c.restore();
    }
    if (P.sock && !K.diver) tube(c, P.sock, w * 0.98, lerp(L.bx, L.cx, 0.62), lerp(L.by, L.cy, 0.62), L.cx, L.cy);
    if (P.boot && !K.diver) tube(c, P.boot, w * 1.28, lerp(L.bx, L.cx, kit.bootTop || 0.3), lerp(L.by, L.cy, kit.bootTop || 0.3), L.cx, L.cy);
    drawFoot(c, K, L);
  }

  function drawFoot(c, K, L) {
    const kit = K.kit, P = K.P, back = K.back;
    c.save(); c.translate(L.cx, L.cy); c.scale(L.sc, L.sc);
    const v = L.v;
    if (K.diver) { fin(c, K, L); c.restore(); return; }
    const type = kit.foot || 'sneaker';
    if (type === 'talon') {
      const col = P.beak;
      for (let k = -1; k <= 1; k++) {
        const ang = k * 0.5 + (back ? 0 : 0);
        line(c, OUT, 0.07, 0, 0.02, sin(ang) * 0.1, 0.07 + cos(ang) * 0.02 - (back ? 0.05 : 0) * (1 - abs(k)));
        line(c, col, 0.045, 0, 0.02, sin(ang) * 0.1, 0.07 + cos(ang) * 0.02 - (back ? 0.05 : 0) * (1 - abs(k)));
      }
      c.restore(); return;
    }
    if (type === 'paw' || type === 'dino' || type === 'robo' || type === 'moon') {
      const col = type === 'paw' ? P.paw : type === 'dino' ? P.top : type === 'robo' ? P.shell : P.boot2 || P.boot;
      const rw = type === 'moon' ? 0.13 : type === 'dino' ? 0.13 : 0.11;
      if (back) {
        part(c, col, 0.04, pEll, 0, 0.04, rw, 0.075 + v * 0.03, 0);
        if (v > 0.1) {   // Sohle zur Kamera
          part(c, type === 'paw' ? '#2a2633' : dk(col), 0, pEll, 0, 0.05 - v * 0.02, rw * 0.8, 0.03 + v * 0.05, 0);
          if (type === 'paw') { c.fillStyle = '#5b5566'; for (let k = -1; k <= 1; k++) { c.beginPath(); pCirc(c, k * 0.045, 0.02 - v * 0.04, 0.02); c.fill(); } }
        }
        if (type === 'moon') { fillP(c, P.stripe || '#ff7b29', pRR, -rw, 0.06, rw * 2, 0.03, 0.01); }
      } else {
        part(c, col, 0.04, pEll, 0, 0.045, rw + 0.01, 0.08, 0);
        if (type === 'dino' || type === 'paw') {
          for (let k = -1; k <= 1; k++) part(c, type === 'dino' ? '#fffdf5' : '#3a3644', 0, pEll, k * 0.055, 0.1, 0.022, 0.03, 0);
        }
        if (type === 'robo') { fillP(c, P.glow, pRR, -0.06, 0.03, 0.12, 0.025, 0.012); }
        if (type === 'moon') { fillP(c, P.stripe || '#ff7b29', pRR, -rw - 0.01, 0.075, rw * 2 + 0.02, 0.03, 0.01); }
      }
      c.restore(); return;
    }
    // Turnschuh / Stiefel
    const col = type === 'boot' ? P.boot : P.shoe, sole = P.sole || '#f4efe6';
    if (back) {
      part(c, col, 0.04, pRR, -0.105, -0.02, 0.21, 0.12, 0.055);
      fillP(c, P.shoe2 || dk(col), pRR, -0.03, -0.015, 0.06, 0.055, 0.02);   // Fersenlasche
      part(c, sole, 0, pRR, -0.11, 0.07, 0.22, 0.04, 0.02);
      if (v > 0.08) {
        part(c, sole, 0.02, pEll, 0, 0.05 - v * 0.035, 0.1, 0.03 + v * 0.07, 0);
        c.strokeStyle = dk(sole); c.lineWidth = 0.014;
        for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(-0.06, 0.05 - v * 0.035 + k * v * 0.035); c.lineTo(0.06, 0.05 - v * 0.035 + k * v * 0.035); c.stroke(); }
      }
    } else {
      part(c, col, 0.04, pRR, -0.12, -0.02, 0.24, 0.125, 0.06);
      part(c, sole, 0, pEll, 0, 0.075, 0.095, 0.035, 0);
      if (type !== 'boot') {
        c.strokeStyle = P.shoe2 || '#ffffff'; c.lineWidth = 0.018;
        for (let k = 0; k < 2; k++) { c.beginPath(); c.moveTo(-0.04, 0.0 + k * 0.025); c.lineTo(0.04, 0.0 + k * 0.025); c.stroke(); }
      }
      part(c, sole, 0, pRR, -0.125, 0.085, 0.25, 0.035, 0.015);
    }
    c.restore();
  }

  function fin(c, K, L) {   // Taucher-Flossen
    const v = L.v, col = '#ffcf33', back = K.back;
    const dir = back ? lerp(-0.26, 0.3, v) : 0.24;
    c.beginPath(); c.moveTo(-0.08, 0.03); c.lineTo(0.08, 0.03); c.lineTo(0.15, 0.03 + dir); c.quadraticCurveTo(0, 0.03 + dir * 1.15, -0.15, 0.03 + dir); c.closePath();
    c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = col; c.fill();
    c.strokeStyle = dk(col); c.lineWidth = 0.015;
    for (let k = -1; k <= 1; k += 2) { c.beginPath(); c.moveTo(k * 0.05, 0.05); c.lineTo(k * 0.1, 0.03 + dir * 0.9); c.stroke(); }
    part(c, '#2b3a55', 0.03, pRR, -0.09, -0.03, 0.18, 0.1, 0.045);
  }

  function drawArm(c, K, A, i) {
    const kit = K.kit, P = K.P, G = kit.G, w = G.armW;
    const sl = kit.sleeve || 'long';
    const skin = P.arm || P.skin;
    if (kit.arm) { kit.arm(c, K, A, i); return; }
    if (sl === 'long') tube(c, P.sleeve || P.top, w, A.ax, A.ay, A.bx, A.by, A.cx, A.cy);
    else {
      tube(c, skin, w * 0.82, A.ax, A.ay, A.bx, A.by, A.cx, A.cy);
      if (sl === 'short') tube(c, P.sleeve || P.top, w * 1.18, A.ax, A.ay, lerp(A.ax, A.bx, 0.62), lerp(A.ay, A.by, 0.62));
    }
    if (P.cuff) tube(c, P.cuff, w * 1.12, lerp(A.bx, A.cx, 0.7), lerp(A.by, A.cy, 0.7), lerp(A.bx, A.cx, 0.92), lerp(A.by, A.cy, 0.92));
    if (kit.hand) kit.hand(c, K, A); else hand(c, K, A, P.hand || skin);
    if (kit.holds) kit.holds(c, K, A, i);
  }
  function hand(c, K, A, col) {
    const r = 0.068 * A.sc;
    if (K.kit.glowHands) {
      c.save(); c.globalAlpha = 0.25 + 0.1 * sin(K.t * 6); c.fillStyle = K.P.glow;
      c.beginPath(); pCirc(c, A.cx, A.cy, r * 2.3); c.fill(); c.globalAlpha = 0.45; c.beginPath(); pCirc(c, A.cx, A.cy, r * 1.6); c.fill(); c.restore();
    }
    part(c, col, 0.03, pCirc, A.cx, A.cy, r);
  }

  // ------------------------------------------------------------------ Gesicht (Vorderansicht)
  function face(c, K, o) {
    const e = J.expr, t = K.t, P = K.P;
    const ex = o.ex || 0.125, ey = o.ey == null ? 0.03 : o.ey, er = o.er || 1, my = o.my || 0.165;
    const iris = o.iris || P.eye || '#4a2c1d';
    const blink = (e === 'smile' || e === 'grin') && (t % 3.7) < 0.13;
    const lx = J.look * 0.016 * er;
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, x = sd * ex;
      if (e === 'happy') {
        c.beginPath(); c.arc(x, ey + 0.035 * er, 0.055 * er, PI + 0.4, TAU - 0.4);
        c.lineWidth = 0.034; c.strokeStyle = OUT; c.stroke();
      } else if (e === 'dizzy') {
        c.beginPath();
        for (let k = 0; k < 18; k++) { const a = k * 0.7 + t * 8 * sd, r = 0.006 + k * 0.0032 * er; const px = x + cos(a) * r, py = ey + sin(a) * r; if (k) c.lineTo(px, py); else c.moveTo(px, py); }
        c.lineWidth = 0.022; c.strokeStyle = OUT; c.stroke();
      } else if (blink) {
        c.beginPath(); c.arc(x, ey - 0.015, 0.055 * er, 0.3, PI - 0.3);
        c.lineWidth = 0.03; c.strokeStyle = OUT; c.stroke();
      } else {
        const big = e === 'oops' || e === 'wow' ? 1.08 : 1;
        part(c, '#ffffff', 0, pEll, x, ey, 0.064 * er * big, 0.08 * er * big, 0);
        const ir = (e === 'oops' ? 0.04 : 0.049) * er;
        c.fillStyle = iris; c.beginPath(); pCirc(c, x + lx, ey + 0.012 * er, ir); c.fill();
        c.fillStyle = dk(iris); c.beginPath(); c.arc(x + lx, ey + 0.012 * er, ir, PI * 1.05, TAU * 0.98); c.fill();
        c.fillStyle = '#140a22'; c.beginPath(); pCirc(c, x + lx, ey + 0.015 * er, ir * 0.55); c.fill();
        glint(c, x + lx - 0.017 * er, ey - 0.012 * er, 0.017 * er);
        glint(c, x + lx + 0.016 * er, ey + 0.032 * er, 0.008 * er);
        if (o.lash) { line(c, OUT, 0.02, x + sd * 0.048 * er, ey - 0.055 * er, x + sd * 0.085 * er, ey - 0.08 * er); }
      }
      if (o.brow !== false) {
        const raise = e === 'oops' || e === 'wow' ? 0.035 : e === 'happy' ? 0.02 : 0;
        const by = ey - 0.115 * er - raise;
        const tilt = e === 'oops' ? 0.02 : e === 'dizzy' ? -0.015 : 0;
        c.beginPath(); c.moveTo(x - 0.05 * er, by + 0.012 + sd * tilt); c.quadraticCurveTo(x, by - 0.022, x + 0.05 * er, by + 0.012 - sd * tilt);
        c.lineWidth = 0.028; c.strokeStyle = o.browCol || dk2(P.hair || '#3a2a20'); c.stroke();
      }
    }
    if (o.blush !== false) {
      c.fillStyle = 'rgba(255,92,128,0.33)';
      for (let i = 0; i < 2; i++) { c.beginPath(); pEll(c, (i ? 1 : -1) * (ex + 0.075), ey + 0.1, 0.052, 0.028, 0); c.fill(); }
    }
    if (o.freckles) {
      c.fillStyle = rgba('#a0522d', 0.55);
      for (let i = 0; i < 6; i++) { const sd = i < 3 ? -1 : 1, k = i % 3; c.beginPath(); pCirc(c, sd * (ex + 0.03 + k * 0.03), ey + 0.075 + (k === 1 ? -0.015 : 0), 0.009); c.fill(); }
    }
    if (o.nose !== false) {
      c.beginPath(); c.arc(0, ey + 0.055, 0.022, 0.35, PI - 0.35); c.lineWidth = 0.022; c.strokeStyle = dk(P.skin || '#c08060'); c.stroke();
    }
    mouth(c, e, my, o.mw || 1);
  }
  function pMouthOpen(c, w, my, d) {
    c.moveTo(-0.075 * w, my - 0.012); c.quadraticCurveTo(0, my + d, 0.075 * w, my - 0.012); c.quadraticCurveTo(0, my + 0.008, -0.075 * w, my - 0.012); c.closePath();
  }
  function mouth(c, e, my, w) {
    c.lineCap = 'round';
    if (e === 'smile') {
      c.beginPath(); c.arc(0, my - 0.05, 0.065 * w, 0.35, PI - 0.35); c.lineWidth = 0.03; c.strokeStyle = OUT; c.stroke();
    } else if (e === 'grin' || e === 'happy') {
      const d = e === 'happy' ? 0.13 : 0.105;
      part(c, '#6e1c33', 0, pMouthOpen, w, my, d);
      c.save(); c.beginPath(); pMouthOpen(c, w, my, d); c.clip();
      c.fillStyle = '#ff7a93'; c.beginPath(); pEll(c, 0, my + d * 0.62, 0.045 * w, 0.03, 0); c.fill();
      c.fillStyle = '#ffffff'; c.fillRect(-0.08 * w, my - 0.03, 0.16 * w, 0.03);
      c.restore();
    } else if (e === 'wow' || e === 'oops') {
      part(c, '#6e1c33', 0, pEll, 0, my + 0.005, 0.03 * w, e === 'wow' ? 0.042 : 0.032, 0);
    } else if (e === 'dizzy') {
      c.beginPath(); c.moveTo(-0.06 * w, my); c.quadraticCurveTo(-0.03 * w, my - 0.025, 0, my); c.quadraticCurveTo(0.03 * w, my + 0.025, 0.06 * w, my);
      c.lineWidth = 0.028; c.strokeStyle = OUT; c.stroke();
    }
  }
  function ears(c, K, col, y, x) {
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1;
      part(c, col, 0.02, pEll, sd * (x || 0.305), y || 0.03, 0.068, 0.085, 0);
      c.fillStyle = dk(col); c.beginPath(); pEll(c, sd * ((x || 0.305) + 0.005), (y || 0.03) + 0.005, 0.03, 0.045, 0); c.fill();
    }
  }
  function headBall(c, col, R, sz) { part(c, col, sz || 0.07, pCirc, 0, 0, R); }

  // ------------------------------------------------------------------ Ausrüstung: Raketenrucksack & Taucher
  function jetpack(c, K) {
    const t = K.t, back = K.back, G = K.kit.G;
    const y0 = -G.sy - (back ? 0.1 : 0.2), h = back ? 0.56 : 0.54, tw = back ? 0.105 : 0.09;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, x = sd * (back ? 0.16 : 0.25);
      // Flamme
      const L = (back ? 0.55 : 0.4) + 0.1 * sin(t * 41 + i * 2) + 0.06 * sin(t * 23 + i);
      const fx = x, fy = y0 + h + 0.05;
      c.save(); c.globalAlpha = 0.35; c.fillStyle = '#ffb347'; c.beginPath(); pEll(c, fx, fy + L * 0.45, 0.16, L * 0.62, 0); c.fill(); c.restore();
      flame(c, fx, fy, 0.1, L, '#ff7a1a');
      flame(c, fx, fy, 0.07, L * 0.72, '#ffd23f');
      flame(c, fx, fy, 0.038, L * 0.42, '#fffbe6');
      // Tank
      part(c, '#dfe5ee', 0.06, pRR, x - tw, y0, tw * 2, h, 0.09);
      fillP(c, '#e8423f', pRR, x - tw, y0 + 0.13, tw * 2, 0.055, 0.01);
      part(c, '#e8423f', 0.03, pEll, x, y0 + 0.02, tw, 0.055, 0);
      part(c, '#4b5368', 0.02, pRR, x - 0.07, y0 + h - 0.02, 0.14, 0.09, 0.025);
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(x - tw + 0.025, y0 + 0.2, 0.02, h - 0.26);
    }
    if (back) {
      part(c, '#9aa4b8', 0.04, pRR, -0.06, y0 + 0.08, 0.12, h - 0.14, 0.03);
      c.fillStyle = sin(t * 8) > 0 ? '#59f0a0' : '#2c8a5c'; c.beginPath(); pCirc(c, 0, y0 + 0.16, 0.022); c.fill();
      // Rauchwölkchen
      for (let k = 0; k < 6; k++) {
        const ph = frac(t * 1.6 + k / 6), sd = k & 1 ? 1 : -1;
        c.fillStyle = rgba('#ffffff', 0.35 * (1 - ph));
        c.beginPath(); pCirc(c, sd * (0.13 + ph * 0.25), y0 + h + 0.4 + ph * 0.55, 0.05 + ph * 0.12); c.fill();
      }
    }
  }
  function flame(c, x, y, w, L, col) {
    c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x - w * 1.1, y + L * 0.45, x, y + L); c.quadraticCurveTo(x + w * 1.1, y + L * 0.45, x + w, y); c.closePath();
    c.fillStyle = col; c.fill();
  }
  function divingTank(c, K) {
    const back = K.back, G = K.kit.G, y0 = -G.sy - 0.04;
    if (back) {
      part(c, '#ffcc29', 0.07, pRR, -0.13, y0, 0.26, 0.52, 0.12);
      fillP(c, '#2b3a55', pRR, -0.13, y0 + 0.14, 0.26, 0.045, 0.01);
      part(c, '#7c8799', 0.02, pRR, -0.035, y0 - 0.07, 0.07, 0.09, 0.02);
      c.strokeStyle = OUT; c.lineWidth = 0.05; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, y0 - 0.05); c.quadraticCurveTo(0.2, y0 - 0.12, 0.2, y0 - 0.3); c.stroke();
      c.strokeStyle = '#3b4a66'; c.lineWidth = 0.03; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(-0.09, y0 + 0.21, 0.025, 0.24);
    } else {
      part(c, '#ffcc29', 0.05, pRR, 0.14, y0 - 0.08, 0.16, 0.2, 0.07);
      part(c, '#7c8799', 0.02, pRR, 0.19, y0 - 0.13, 0.06, 0.07, 0.02);
    }
  }
  // Tauchermaske; im Kopf-Koordinatensystem (Kopfmitte 0,0)
  function diveMask(c, K, R, ey) {
    ey = ey == null ? 0.03 : ey;
    if (K.back) {
      c.beginPath(); c.moveTo(-R * 1.02, ey); c.quadraticCurveTo(0, ey + 0.06, R * 1.02, ey);
      c.lineWidth = 0.075; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 0.05; c.strokeStyle = '#2b3a55'; c.stroke();
      part(c, '#2b3a55', 0, pRR, -0.06, ey - 0.02, 0.12, 0.07, 0.02);
    } else {
      line(c, OUT, 0.07, -R, ey, R, ey); line(c, '#2b3a55', 0.045, -R, ey, R, ey);
      part(c, '#ff7a1a', 0, pRR, -0.25, ey - 0.12, 0.5, 0.21, 0.08);
      c.fillStyle = 'rgba(160,225,255,0.45)'; c.beginPath(); pRR(c, -0.22, ey - 0.095, 0.44, 0.155, 0.06); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.moveTo(-0.18, ey - 0.08); c.lineTo(-0.1, ey - 0.08); c.lineTo(-0.16, ey + 0.04); c.lineTo(-0.2, ey + 0.04); c.closePath(); c.fill();
      // Schnorchel
      c.strokeStyle = OUT; c.lineWidth = 0.07; c.lineCap = 'round';
      c.beginPath(); c.moveTo(R * 0.95, ey + 0.12); c.quadraticCurveTo(R * 1.15, ey + 0.05, R * 1.1, ey - 0.42); c.stroke();
      c.strokeStyle = '#ffcf33'; c.lineWidth = 0.045; c.stroke();
      part(c, '#ff7a1a', 0, pRR, R * 1.04, ey - 0.47, 0.12, 0.07, 0.03);
    }
  }

  // ------------------------------------------------------------------ Figuren-Bausätze
  const BASE_G = {
    sx: 0.245, sy: 1.04, l1: 0.25, l2: 0.23, armW: 0.135,
    hx: 0.115, hipY: 0.64, lt: 0.3, ls: 0.27, legW: 0.16,
    headY: 1.47, headR: 0.32, shoulderTop: 1.13, hem: 0.6, torsoW: 0.27, hemW: 0.26,
  };
  const KIT = {};

  // ---------- 1. Juna ----------
  function junaPuffs(c, K) {
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, bob = sin(K.t * 15 + i) * 0.008;
      cloud(c, K.P.hair, sd * 0.31, 0.06 + bob, 0.165, 7);
    }
  }
  function pBeanie(c) { c.moveTo(-0.335, -0.08); c.bezierCurveTo(-0.35, -0.5, 0.35, -0.5, 0.335, -0.08); c.closePath(); }
  function beanie(c, K, col, col2, bob) {
    part(c, col, 0.07, pBeanie);
    c.save(); c.beginPath(); pBeanie(c); c.clip();
    c.strokeStyle = dk(col); c.lineWidth = 0.018;
    for (let k = -3; k <= 3; k++) { c.beginPath(); c.moveTo(k * 0.08, -0.1); c.quadraticCurveTo(k * 0.07, -0.3, k * 0.035, -0.42); c.stroke(); }
    c.restore();
    part(c, col2, 0.03, pRR, -0.365, -0.15, 0.73, 0.12, 0.06);
    c.strokeStyle = dk(col2); c.lineWidth = 0.016;
    for (let k = -8; k <= 8; k++) { c.beginPath(); c.moveTo(k * 0.04, -0.135); c.lineTo(k * 0.04, -0.045); c.stroke(); }
    cloud(c, bob, 0, -0.45, 0.115, 7);
  }
  KIT.juna = {
    pal: {
      classic: { skin: '#9a6444', hair: '#2b1a17', hat: '#58d6b5', hat2: '#33b996', bobble: '#eafff8', top: '#ff8a2b', top2: '#ffd04d', pants: '#4f7fd0', shoe: '#ffd23f', shoe2: '#ff8a2b', sole: '#fff4d6', sock: '#ffffff', bag: '#7158e2', bag2: '#ffd23f', eye: '#3b2414' },
      herbst: { skin: '#9a6444', hair: '#2b1a17', hat: '#f2a541', hat2: '#d9822b', bobble: '#fff3df', top: '#c8553d', top2: '#f6d6ad', pants: '#5b4a7a', shoe: '#7bd389', shoe2: '#2f8f5b', sole: '#fff8ea', sock: '#f6d6ad', bag: '#2d6a4f', bag2: '#ffd166', eye: '#3b2414' },
      winter: { skin: '#9a6444', hair: '#2b1a17', hat: '#ffffff', hat2: '#e85d75', bobble: '#ff8fa3', top: '#7ec8f0', top2: '#ffffff', pants: '#3d4f8f', legs: 'pants', shoe: '#e85d75', shoe2: '#ffffff', sole: '#ffffff', bag: '#e85d75', bag2: '#ffffff', eye: '#3b2414' },
    },
    legs: 'shorts', shortsLen: 0.6,
    ball: { head: 'hair' },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.fillStyle = P.top2; c.fillRect(-0.4, -1.2, 0.8, 0.13);
      c.fillStyle = dk(P.top); c.fillRect(-0.4, -0.67, 0.8, 0.07);
      if (!K.back) {
        line(c, dk2(P.top), 0.02, 0, -1.08, 0, -0.62);
        c.fillStyle = '#c9ced8'; c.fillRect(-0.018, -0.98, 0.036, 0.06);
        line(c, dk(P.top), 0.016, -0.2, -0.8, -0.1, -0.86); line(c, dk(P.top), 0.016, 0.2, -0.8, 0.1, -0.86);
      } else {
        c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(-0.4, -0.8, 0.8, 0.03);
      }
      c.restore();
      part(c, P.top2, 0.02, pRR, -0.14, -1.17, 0.28, 0.08, 0.04);   // Kragen
    },
    back(c, K) {
      const P = K.P;
      if (K.gear) return;
      if (K.back) {
        const sw = sin(K.t * 15) * 0.006;
        part(c, P.bag, 0.07, pRR, -0.205, -1.06 + sw, 0.41, 0.45, 0.12);
        part(c, dk(P.bag), 0.03, pRR, -0.205, -1.06 + sw, 0.41, 0.17, 0.1);
        part(c, P.bag2, 0.02, pStar, -0.06, -0.78 + sw, 0.09, 0.04, 5, 0.1);
        part(c, P.bag2, 0.01, pStar, 0.09, -0.86 + sw, 0.05, 0.022, 5, -0.2);
        part(c, P.bag2, 0.01, pStar, 0.07, -0.69 + sw, 0.035, 0.016, 5, 0.3);
        part(c, '#e8e8f0', 0, pRR, -0.03, -0.92 + sw, 0.06, 0.035, 0.015);
      } else {
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; part(c, P.bag, 0, pRR, sd * 0.17 - 0.035, -1.12, 0.07, 0.36, 0.03); }
      }
    },
    head(c, K) {
      const P = K.P;
      junaPuffs(c, K);
      if (K.back) {
        headBall(c, P.skin, 0.31);
        c.beginPath(); pCirc(c, 0, -0.02, 0.33);
        for (let k = -2; k <= 2; k++) pCirc(c, k * 0.11, 0.22 - abs(k) * 0.03, 0.075);
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        c.strokeStyle = lt(P.hair); c.lineWidth = 0.018;
        for (let k = 0; k < 7; k++) { const x = -0.22 + k * 0.075, y = 0.02 + (k & 1) * 0.07; c.beginPath(); c.arc(x, y, 0.035, PI * 0.9, PI * 1.9); c.stroke(); }
        if (K.diver) diveMask(c, K, 0.33);
      } else {
        part(c, P.skin, 0.07, pEll, 0, 0.02, 0.305, 0.3, 0);
        cloud(c, P.hair, -0.19, -0.17, 0.1, 5); cloud(c, P.hair, 0.2, -0.17, 0.09, 5); cloud(c, P.hair, 0.02, -0.2, 0.09, 5);
        face(c, K, { lash: true });
        if (K.diver) diveMask(c, K, 0.31);
      }
      beanie(c, K, P.hat, P.hat2, P.bobble);
    },
  };

  // ---------- 2. Theo ----------
  function pMessyHair(c, back) {
    const n = 15;
    for (let i = 0; i <= n; i++) {
      const a = PI * 0.92 + i / n * PI * 1.16;
      const r = 0.33 + (i & 1 ? 0.065 : 0) * (1 - abs(sin(a)) * 0.3);
      const x = cos(a) * r, y = -0.02 + sin(a) * r;
      if (i === 0) c.moveTo(x, y); else { const am = a - PI * 1.16 / n / 2; c.quadraticCurveTo(cos(am) * (r + 0.03), -0.02 + sin(am) * (r + 0.03), x, y); }
    }
    if (back) { c.quadraticCurveTo(0.33, 0.2, 0.18, 0.27); c.lineTo(0.08, 0.22); c.lineTo(0, 0.29); c.lineTo(-0.08, 0.22); c.lineTo(-0.18, 0.27); c.quadraticCurveTo(-0.33, 0.2, -0.32, 0.05); }
    else { c.quadraticCurveTo(0.3, -0.1, 0.2, -0.12); c.lineTo(0.12, -0.08); c.lineTo(0.05, -0.15); c.lineTo(-0.04, -0.09); c.lineTo(-0.13, -0.15); c.lineTo(-0.2, -0.08); c.quadraticCurveTo(-0.3, -0.08, -0.31, 0.02); }
    c.closePath();
  }
  function headphones(c, K) {
    const P = K.P;
    c.beginPath(); c.moveTo(-0.15, 0.3); c.quadraticCurveTo(0, K.back ? 0.38 : 0.43, 0.15, 0.3);
    c.lineWidth = 0.065; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 0.04; c.strokeStyle = '#2d2f3a'; c.stroke();
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1;
      part(c, P.phones, 0.025, pEll, sd * 0.165, 0.33, 0.06, 0.075, sd * 0.35);
      if (!K.back) fillP(c, '#2d2f3a', pEll, sd * 0.155, 0.335, 0.025, 0.04, sd * 0.35);
    }
  }
  function bookPatch(c, x, y, s, col, page) {
    part(c, col, 0, pRR, x - 0.075 * s, y - 0.055 * s, 0.15 * s, 0.11 * s, 0.015);
    c.fillStyle = page; c.fillRect(x - 0.06 * s, y - 0.04 * s, 0.055 * s, 0.08 * s); c.fillRect(x + 0.005 * s, y - 0.04 * s, 0.055 * s, 0.08 * s);
    line(c, col, 0.012, x, y - 0.045 * s, x, y + 0.045 * s);
  }
  KIT.theo = {
    pal: {
      classic: { skin: '#f4c9a4', hair: '#c4552b', top: '#263c6e', top2: '#f6b93b', pants: '#5a6275', shoe: '#f1f2f6', shoe2: '#ef4444', sole: '#ffffff', phones: '#ef4444', glasses: '#2b2b38', eye: '#4a7a3a' },
      forscher: { skin: '#f4c9a4', hair: '#c4552b', top: '#2f7d4f', top2: '#f4e1a1', pants: '#c2a878', shoe: '#8b5e3c', shoe2: '#f4e1a1', sole: '#f4e1a1', phones: '#f59e0b', glasses: '#5a3a1a', eye: '#4a7a3a' },
      nacht: { skin: '#f4c9a4', hair: '#c4552b', top: '#3b2a6b', top2: '#a5f3fc', pants: '#232838', shoe: '#a5f3fc', shoe2: '#3b2a6b', sole: '#ffffff', phones: '#a5f3fc', glasses: '#c9d1e0', eye: '#4a7a3a' },
    },
    legs: 'pants', ball: { head: 'hair' },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.fillStyle = dk(P.top); c.fillRect(-0.4, -0.68, 0.8, 0.08);
      if (K.back) {
        bookPatch(c, 0.0, -0.8, 1.1, P.top2, '#fffaf0');
      } else {
        part(c, dk(P.top), 0, pRR, -0.16, -0.84, 0.32, 0.14, 0.06);   // Bauchtasche
        bookPatch(c, -0.12, -0.98, 0.85, P.top2, '#fffaf0');
        line(c, '#f3f3f3', 0.016, -0.05, -1.08, -0.06, -0.94); line(c, '#f3f3f3', 0.016, 0.05, -1.08, 0.06, -0.94);
      }
      c.restore();
      if (K.back) part(c, P.top, 0.04, pEll, 0, -1.08, 0.2, 0.09, 0);   // Kapuze
    },
    back(c, K) { },
    head(c, K) {
      const P = K.P;
      ears(c, K, P.skin);
      if (K.back) {
        headBall(c, P.skin, 0.31);
        part(c, P.hair, 0.07, pMessyHair, true);
        line(c, P.glasses, 0.02, -0.3, 0.0, -0.33, 0.06); line(c, P.glasses, 0.02, 0.3, 0.0, 0.33, 0.06);
        if (K.diver) diveMask(c, K, 0.33);
      } else {
        part(c, P.skin, 0.07, pEll, 0, 0.02, 0.305, 0.3, 0);
        face(c, K, { freckles: true, iris: P.eye });
        if (!K.diver) {
          c.lineWidth = 0.026; c.strokeStyle = P.glasses;
          for (let i = 0; i < 2; i++) { c.beginPath(); pCirc(c, (i ? 1 : -1) * 0.125, 0.03, 0.095); c.stroke(); }
          c.beginPath(); c.moveTo(-0.032, 0.02); c.quadraticCurveTo(0, 0.0, 0.032, 0.02); c.stroke();
          c.fillStyle = 'rgba(255,255,255,0.35)';
          for (let i = 0; i < 2; i++) { c.beginPath(); c.arc((i ? 1 : -1) * 0.125, 0.03, 0.075, PI * 1.1, PI * 1.45); c.lineTo((i ? 1 : -1) * 0.125, 0.03); c.fill(); }
        } else diveMask(c, K, 0.31);
        part(c, P.hair, 0.06, pMessyHair, false);
      }
      c.save(); c.translate(0, 0); headphones(c, K); c.restore();
    },
  };

  // ---------- 3. Kofi ----------
  function pSeven(c, x, y, s) { c.moveTo(x - 0.08 * s, y - 0.1 * s); c.lineTo(x + 0.08 * s, y - 0.1 * s); c.lineTo(x - 0.02 * s, y + 0.12 * s); }
  function seven(c, x, y, s, col) {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); pSeven(c, x, y, s); c.lineWidth = 0.075 * s; c.strokeStyle = '#ffffff'; c.stroke();
    c.beginPath(); pSeven(c, x, y, s); c.lineWidth = 0.05 * s; c.strokeStyle = col; c.stroke();
  }
  function pHiTop(c, back) {
    c.moveTo(-0.275, -0.1); c.lineTo(-0.29, -0.4);
    const n = 6, w = 0.58 / n;
    for (let k = 0; k < n; k++) { const x = -0.29 + k * w; c.quadraticCurveTo(x + w * 0.5, -0.55 - (k & 1) * 0.015, x + w, -0.5 + (k === n - 1 ? 0.1 : 0)); }
    c.lineTo(0.275, -0.1);
    if (back) c.quadraticCurveTo(0, -0.02, -0.275, -0.1);
    else { c.lineTo(0.2, -0.16); c.quadraticCurveTo(0, -0.2, -0.2, -0.16); c.lineTo(-0.275, -0.1); }
    c.closePath();
  }
  KIT.kofi = {
    pal: {
      classic: { skin: '#5e3a26', hair: '#2b1e19', top: '#fbfbff', top2: '#e63946', pants: '#e63946', pants2: '#ffffff', shoe: '#e63946', shoe2: '#ffffff', sole: '#ffffff', sock: '#ffffff', cuff: '#e63946', eye: '#2a1810' },
      auswaerts: { skin: '#5e3a26', hair: '#2b1e19', top: '#1d3557', top2: '#ffd23f', pants: '#1d3557', pants2: '#ffd23f', shoe: '#ffd23f', shoe2: '#1d3557', sole: '#ffffff', sock: '#ffffff', cuff: '#ffd23f', eye: '#2a1810' },
      tuerkis: { skin: '#5e3a26', hair: '#2b1e19', top: '#2ec4b6', top2: '#ffffff', pants: '#14746f', pants2: '#ffffff', shoe: '#ffffff', shoe2: '#2ec4b6', sole: '#ffffff', sock: '#2ec4b6', cuff: '#ffffff', eye: '#2a1810' },
    },
    legs: 'shorts', shortsLen: 0.78, sleeve: 'none', ball: { head: 'hair' },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      // Ärmelausschnitte + Saum
      c.lineWidth = 0.05; c.strokeStyle = P.top2;
      for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; c.beginPath(); c.arc(sd * 0.36, -1.0, 0.16, 0, TAU); c.stroke(); }
      c.fillStyle = P.top2; c.fillRect(-0.4, -0.66, 0.8, 0.04);
      if (K.back) {
        seven(c, 0, -0.84, 1.55, P.top2);
        c.beginPath(); c.arc(0, -1.17, 0.12, 0.1, PI - 0.1); c.lineWidth = 0.04; c.strokeStyle = P.top2; c.stroke();
      } else {
        c.beginPath(); c.moveTo(-0.12, -1.13); c.lineTo(0, -1.0); c.lineTo(0.12, -1.13); c.lineWidth = 0.045; c.strokeStyle = P.top2; c.stroke();
        seven(c, 0.08, -0.84, 0.95, P.top2);
      }
      c.restore();
      // Seitenstreifen der Shorts sieht man an den Beinen (siehe legs)
    },
    back(c, K) { },
    head(c, K) {
      const P = K.P;
      ears(c, K, P.skin);
      if (K.back) headBall(c, P.skin, 0.31); else part(c, P.skin, 0.07, pEll, 0, 0.02, 0.305, 0.3, 0);
      // Fade: Seiten kurz rasiert (weicher Übergang zur Haut)
      c.save(); c.beginPath(); if (K.back) pCirc(c, 0, 0, 0.31); else pEll(c, 0, 0.02, 0.305, 0.3, 0); c.clip();
      if (K.back) {
        c.fillStyle = rgba(P.hair, 0.92); c.fillRect(-0.4, -0.4, 0.8, 0.5);
        c.fillStyle = rgba(P.hair, 0.6); c.fillRect(-0.4, 0.1, 0.8, 0.06);
        c.fillStyle = rgba(P.hair, 0.3); c.fillRect(-0.4, 0.16, 0.8, 0.06);
      } else {
        c.fillStyle = rgba(P.hair, 0.8); c.fillRect(-0.4, -0.4, 0.8, 0.25);
        c.fillStyle = rgba(P.hair, 0.55); c.fillRect(-0.4, -0.16, 0.09, 0.14); c.fillRect(0.31, -0.16, 0.09, 0.14);
        c.fillStyle = rgba(P.hair, 0.25); c.fillRect(-0.4, -0.02, 0.07, 0.07); c.fillRect(0.33, -0.02, 0.07, 0.07);
      }
      c.restore();
      // Hi-Top: lockiger Block mit Kanten-Schnitt
      part(c, P.hair, 0.05, pHiTop, K.back);
      c.save(); c.beginPath(); pHiTop(c, K.back); c.clip();
      c.strokeStyle = lt(P.hair); c.lineWidth = 0.014; c.lineCap = 'round';
      for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) {
        const x = -0.24 + k * 0.08 + (r & 1) * 0.04, y = -0.46 + r * 0.075;
        c.beginPath(); c.arc(x, y, 0.022, PI * 1.05, PI * 1.75); c.stroke();
      }
      c.restore();
      if (K.back) { if (K.diver) diveMask(c, K, 0.32); }
      else { if (K.diver) diveMask(c, K, 0.31); else face(c, K, { browCol: '#1a120f', ey: 0.05, my: 0.19 }); }
    },
  };

  // ---------- 4. Mira ----------
  function braid(c, K, x0, y0, x1, y1, bend, segs, col, tie) {
    const n = segs;
    for (let i = n - 1; i >= 0; i--) {
      const k = i / (n - 1);
      const x = lerp(x0, x1, k) + sin(k * PI) * bend, y = lerp(y0, y1, k);
      const r = 0.075 * (1 - k * 0.35);
      part(c, col, 0.025, pEll, x, y, r, r * 1.15, (i & 1 ? 0.5 : -0.5));
    }
    const ex = x1, ey = y1;
    part(c, tie, 0.01, pEll, ex, ey + 0.05, 0.05, 0.03, 0);
    part(c, col, 0.02, pEll, ex, ey + 0.12, 0.045, 0.06, 0);
  }
  KIT.mira = {
    pal: {
      classic: { skin: '#eab48b', hair: '#15121c', top: '#ffcf33', top2: '#f4a300', pants: '#7b4fbf', boot: '#3caa5c', shoe: '#3caa5c', sole: '#2a7a40', tie: '#ff5d8f', eye: '#3a2412' },
      meer: { skin: '#eab48b', hair: '#15121c', top: '#3d8bfd', top2: '#1f5fbf', pants: '#2b2d42', boot: '#ff7aa2', shoe: '#ff7aa2', sole: '#c94a72', tie: '#ffd23f', eye: '#3a2412' },
    },
    legs: 'pants', foot: 'boot', bootTop: 0.15, ball: { head: 'hair' },
    g: { hem: 0.5, hemW: 0.3 },
    torso(c, K) {
      const P = K.P;
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.strokeStyle = P.top2; c.lineWidth = 0.02;
      if (K.back) {
        line(c, P.top2, 0.02, 0, -1.0, 0, -0.5);
        c.fillStyle = P.top2; c.fillRect(-0.4, -0.56, 0.8, 0.06);
      } else {
        line(c, P.top2, 0.025, 0.035, -1.1, 0.035, -0.5);
        for (let k = 0; k < 4; k++) { part(c, '#ffffff', 0.01, pCirc, -0.035, -1.02 + k * 0.12, 0.022); }
        line(c, P.top2, 0.02, -0.25, -0.68, -0.14, -0.68); line(c, P.top2, 0.02, 0.14, -0.68, 0.25, -0.68);
        c.fillStyle = P.top2; c.fillRect(-0.4, -0.56, 0.8, 0.06);
      }
      c.restore();
      if (K.back) part(c, P.top, 0.04, pEll, 0, -1.07, 0.21, 0.1, 0);   // Kapuze
      else part(c, P.top2, 0.02, pRR, -0.15, -1.17, 0.3, 0.08, 0.04);
    },
    back(c, K) { },
    head(c, K) {
      const P = K.P, sw = sin(K.t * 15) * 0.05 * (K.st === 'run' ? 1 : 0.3) - J.rot * 0.6;
      ears(c, K, P.skin);
      if (K.back) {
        headBall(c, P.skin, 0.31);
        part(c, P.hair, 0.07, pRR, -0.335, -0.35, 0.67, 0.6, 0.3);
        line(c, rgba(lt(P.hair), 0.6), 0.016, 0, -0.3, 0, 0.05);
        c.strokeStyle = rgba(lt(P.hair), 0.35); c.lineWidth = 0.014;
        for (let k = -2; k <= 2; k += 4) { c.beginPath(); c.moveTo(k * 0.04, -0.28); c.quadraticCurveTo(k * 0.14, -0.05, k * 0.09, 0.18); c.stroke(); }
        if (K.diver) diveMask(c, K, 0.33);
        braid(c, K, 0, 0.24, sw * 2.2, 0.95, sw, 8, P.hair, P.tie);
      } else {
        part(c, P.hair, 0.06, pRR, -0.35, -0.33, 0.7, 0.6, 0.3);
        part(c, P.skin, 0.07, pEll, 0, 0.03, 0.29, 0.29, 0);
        if (K.diver) diveMask(c, K, 0.31); else face(c, K, { lash: true, ey: 0.05, my: 0.18 });
        c.beginPath(); c.moveTo(-0.33, 0.0); c.quadraticCurveTo(-0.34, -0.36, 0, -0.35); c.quadraticCurveTo(0.34, -0.36, 0.33, 0.0);
        c.lineTo(0.27, -0.13); c.lineTo(0.18, -0.08); c.lineTo(0.09, -0.13); c.lineTo(0, -0.08); c.lineTo(-0.09, -0.13); c.lineTo(-0.18, -0.08); c.lineTo(-0.27, -0.13); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        c.strokeStyle = lt(P.hair); c.lineWidth = 0.018; c.beginPath(); c.arc(-0.05, -0.05, 0.22, PI * 1.2, PI * 1.5); c.stroke();
        braid(c, K, 0.27, 0.2, 0.3 + sw * 0.5, 0.72, 0.06, 7, P.hair, P.tie);
      }
    },
  };

  // ---------- 5. Pip (Waschbär) ----------
  const _tp = new Array(16), _tr = new Array(8), _dp = new Array(10), _dr = new Array(5);
  KIT.pip = {
    pal: {
      classic: { skin: '#a7adb7', fur: '#a7adb7', fur2: '#4a4f5c', fur3: '#eeeae2', top: '#147a7a', shirt: '#f2e8d5', sleeve: '#f2e8d5', pants: '#7a6a52', paw: '#3e3b48', bag: '#c98b4a', eye: '#2a1c12' },
      abenteuer: { skin: '#a7adb7', fur: '#a7adb7', fur2: '#4a4f5c', fur3: '#eeeae2', top: '#c0392b', shirt: '#fbe7a1', sleeve: '#fbe7a1', pants: '#556b2f', paw: '#3e3b48', bag: '#6d4c2f', eye: '#2a1c12' },
    },
    legs: 'shorts', shortsLen: 0.7, sleeve: 'short', foot: 'paw', ball: { head: 'fur', ears: true },
    tail(c, K) {
      const t = K.t, back = K.back, run = K.st === 'run' ? 1 : 0.4;
      const sw = sin(t * 9) * 0.35 * run - J.rot * 0.8;
      const n = 8;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        let x, y;
        if (back) { x = 0.03 + k * 0.5 + sin(sw + k * 1.5) * k * 0.16; y = -0.66 + sin(k * PI * 0.8) * 0.2 - k * k * 0.32; }
        else { x = 0.12 + k * 0.42 + sin(sw) * 0.03 * k; y = -0.62 + sin(k * 1.4) * 0.06 - k * k * 0.42; }
        _tp[i * 2] = x; _tp[i * 2 + 1] = y; _tr[i] = 0.06 + sin(min(1, k * 1.25) * PI * 0.75) * 0.085;
      }
      ringTail(c, _tp, _tr, K.P.fur, K.P.fur2, K.P.fur2, 4);
    },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.shirt, 0.06);
      if (K.back) {
        jacket(c, K, P.top);
        clipTorso(c, K); line(c, dk(P.top), 0.018, 0, -1.1, 0, -0.6); c.restore();
      } else {
        for (let i = 0; i < 2; i++) {
          const sd = i ? 1 : -1;
          c.beginPath(); c.moveTo(sd * 0.27, -1.1); c.lineTo(sd * 0.08, -1.1); c.lineTo(sd * 0.1, -0.6); c.lineTo(sd * 0.26, -0.6); c.lineTo(sd * 0.275, -0.98); c.closePath();
          c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.top; c.fill();
          part(c, dk(P.top), 0, pRR, sd * 0.18 - 0.05, -0.78, 0.1, 0.07, 0.015);
        }
      }
      // Gurt der Umhängetasche
      const back = K.back;
      c.beginPath(); c.moveTo(back ? 0.22 : -0.22, -1.1); c.lineTo(back ? -0.24 : 0.24, -0.7);
      c.lineWidth = 0.075; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 0.05; c.strokeStyle = dk(P.bag); c.stroke();
    },
    back(c, K) {
      const P = K.P;
      if (K.back) {
        this.tail(c, K);
        if (!K.gear) { part(c, P.bag, 0.04, pRR, -0.38, -0.78, 0.22, 0.18, 0.04); part(c, dk(P.bag), 0.02, pRR, -0.38, -0.78, 0.22, 0.09, 0.04); part(c, '#ffd23f', 0, pCirc, -0.27, -0.69, 0.018); }
      } else {
        this.tail(c, K);
      }
    },
    holds(c, K, A, i) {
      if (!K.back && i === 0 && !K.gear) { part(c, K.P.bag, 0.04, pRR, 0.22, -0.78, 0.2, 0.18, 0.04); part(c, dk(K.P.bag), 0.02, pRR, 0.22, -0.78, 0.2, 0.09, 0.04); }
    },
    head(c, K) {
      const P = K.P;
      for (let i = 0; i < 2; i++) {
        const sd = i ? 1 : -1, wig = sin(K.t * 3 + i) * 0.03;
        part(c, P.fur2, 0.02, pEll, sd * 0.24, -0.25, 0.11, 0.12, sd * (0.3 + wig));
        if (!K.back) fillP(c, P.fur3, pEll, sd * 0.24, -0.24, 0.06, 0.07, sd * 0.3);
      }
      if (K.back) {
        part(c, P.fur, 0.07, pEll, 0, 0, 0.34, 0.31, 0);
        c.strokeStyle = rgba(P.fur2, 0.55); c.lineWidth = 0.03; c.lineCap = 'round';
        for (let k = 0; k < 2; k++) { c.beginPath(); c.arc(0, 0.42 - k * 0.12, 0.34, PI * 1.36, PI * 1.64); c.stroke(); }
        cloud(c, P.fur3, -0.14, 0.27, 0.09, 5); cloud(c, P.fur3, 0.14, 0.27, 0.09, 5); cloud(c, P.fur3, 0, 0.3, 0.09, 5);
        if (K.diver) diveMask(c, K, 0.34);
      } else {
        // Wangenfell
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; c.beginPath(); c.moveTo(sd * 0.2, -0.05); c.lineTo(sd * 0.42, 0.1); c.lineTo(sd * 0.3, 0.12); c.lineTo(sd * 0.38, 0.2); c.lineTo(sd * 0.15, 0.22); c.closePath(); c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.fur3; c.fill(); }
        part(c, P.fur, 0.07, pEll, 0, 0, 0.32, 0.3, 0);
        fillP(c, P.fur3, pEll, 0, 0.15, 0.17, 0.12, 0);
        // Maske
        c.beginPath(); c.moveTo(-0.31, 0.02); c.quadraticCurveTo(-0.25, -0.1, -0.08, -0.04); c.quadraticCurveTo(0, 0.0, 0.08, -0.04); c.quadraticCurveTo(0.25, -0.1, 0.31, 0.02);
        c.quadraticCurveTo(0.22, 0.14, 0.08, 0.08); c.quadraticCurveTo(0, 0.06, -0.08, 0.08); c.quadraticCurveTo(-0.22, 0.14, -0.31, 0.02); c.closePath();
        c.fillStyle = P.fur2; c.fill();
        fillP(c, P.fur3, pEll, -0.12, -0.13, 0.06, 0.025, -0.2); fillP(c, P.fur3, pEll, 0.12, -0.13, 0.06, 0.025, 0.2);
        if (K.diver) diveMask(c, K, 0.32);
        else face(c, K, { ey: 0.025, er: 1.05, nose: false, blush: false, brow: false, my: 0.2, mw: 0.8 });
        part(c, '#26222e', 0.015, pEll, 0, 0.12, 0.045, 0.03, 0);
        glint(c, -0.012, 0.11, 0.01);
        c.strokeStyle = rgba(OUT, 0.5); c.lineWidth = 0.01;
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; for (let k = 0; k < 2; k++) { c.beginPath(); c.moveTo(sd * 0.12, 0.16 + k * 0.03); c.lineTo(sd * 0.26, 0.14 + k * 0.05); c.stroke(); } }
      }
    },
  };

  // ---------- 6. Lumi (Roboter) ----------
  const PIX = {
    open: ['0110', '1111', '1111', '0110'],
    blink: ['0000', '0000', '1111', '0000'],
    happy: ['0110', '1001', '0000', '0000'],
    heart: ['01010', '11111', '01110', '00100'],
    x: ['1001', '0110', '0110', '1001'],
    wide: ['0110', '1001', '1001', '0110'],
    star: ['00100', '11111', '01110', '01010'],
  };
  function pixels(c, pat, x, y, p, col) {
    const h = pat.length, w = pat[0].length;
    c.fillStyle = col;
    for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) if (pat[r].charCodeAt(q) === 49) c.fillRect(x + (q - w / 2) * p, y + (r - h / 2) * p, p * 0.86, p * 0.86);
  }
  KIT.lumi = {
    pal: {
      classic: { shell: '#f3f6fb', trim: '#9fb3c8', screen: '#16213e', glow: '#4dd8ff', joint: '#5f6f86', accent: '#ff8fab', skin: '#f3f6fb', top: '#f3f6fb' },
      koralle: { shell: '#ffd6c9', trim: '#e7987f', screen: '#3a1f2b', glow: '#ffe066', joint: '#8a5a52', accent: '#ff6b6b', skin: '#ffd6c9', top: '#ffd6c9' },
      galaxie: { shell: '#34305a', trim: '#8d86c9', screen: '#0c0a1e', glow: '#c77dff', joint: '#1f1c38', accent: '#5ef2d0', skin: '#34305a', top: '#34305a' },
    },
    foot: 'robo', legs: 'skin', legColor: 'joint', ball: { head: 'shell' },
    g: { sy: 0.92, sx: 0.2, l1: 0.2, l2: 0.19, armW: 0.085, hipY: 0.5, lt: 0.22, ls: 0.21, legW: 0.1, hx: 0.11, headY: 1.33, headR: 0.37, shoulderTop: 1.0, hem: 0.52, torsoW: 0.24, hemW: 0.22 },
    arm(c, K, A) {
      const P = K.P;
      tube(c, P.joint, 0.085, A.ax, A.ay, A.bx, A.by, A.cx, A.cy);
      part(c, P.trim, 0.02, pCirc, A.bx, A.by, 0.05);
      part(c, P.shell, 0.03, pCirc, A.cx, A.cy, 0.075 * A.sc);
      fillP(c, P.glow, pCirc, A.cx, A.cy, 0.02 * A.sc);
    },
    torso(c, K) {
      const P = K.P;
      part(c, P.joint, 0.03, pRR, -0.16, -0.6, 0.32, 0.1, 0.04);
      part(c, P.shell, 0.09, pEll, 0, -0.76, 0.25, 0.25, 0);
      fillP(c, P.trim, pRR, -0.25, -0.74, 0.5, 0.03, 0.01);
      if (K.back) {
        part(c, P.screen, 0, pRR, -0.11, -0.95, 0.22, 0.15, 0.04);
        const lvl = Math.floor(frac(K.t * 0.8) * 4);
        for (let k = 0; k < 3; k++) { c.fillStyle = k < lvl ? P.glow : rgba(P.glow, 0.2); c.fillRect(-0.085 + k * 0.06, -0.92, 0.045, 0.09); }
      } else {
        c.save(); c.globalAlpha = 0.35 + 0.2 * sin(K.t * 3); fillP(c, P.glow, pCirc, 0, -0.82, 0.09); c.restore();
        part(c, P.glow, 0, pCirc, 0, -0.82, 0.05);
        glint(c, -0.015, -0.835, 0.015);
      }
    },
    back(c, K) { },
    head(c, K) {
      const P = K.P, t = K.t, e = J.expr;
      // Antenne
      const aw = sin(t * 5) * 0.06 - J.rot * 0.5;
      c.beginPath(); c.moveTo(0, -0.34); c.quadraticCurveTo(aw * 0.5, -0.46, aw, -0.56);
      c.lineWidth = 0.05; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 0.025; c.strokeStyle = P.joint; c.stroke();
      c.save(); c.globalAlpha = 0.3 + 0.25 * sin(t * 6); fillP(c, P.glow, pCirc, aw, -0.58, 0.08); c.restore();
      part(c, P.glow, 0, pCirc, aw, -0.58, 0.045); glint(c, aw - 0.012, -0.592, 0.012);
      for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; part(c, P.trim, 0.02, pEll, sd * 0.37, 0.02, 0.06, 0.1, 0); fillP(c, P.glow, pEll, sd * 0.395, 0.02, 0.015, 0.05, 0); }
      part(c, P.shell, 0.09, pCirc, 0, 0, 0.37);
      c.fillStyle = 'rgba(255,255,255,0.65)'; c.beginPath(); pEll(c, -0.16, -0.2, 0.08, 0.04, -0.6); c.fill();
      if (K.back) {
        c.beginPath(); c.ellipse(0, 0.0, 0.37, 0.1, 0, 0, PI); c.lineWidth = 0.018; c.strokeStyle = P.trim; c.stroke();
        for (let k = 0; k < 3; k++) line(c, P.trim, 0.025, -0.08, 0.14 + k * 0.045, 0.08, 0.14 + k * 0.045);
        c.fillStyle = sin(t * 4) > 0 ? P.accent : rgba(P.accent, 0.35); c.beginPath(); pCirc(c, 0, -0.16, 0.03); c.fill();
        if (K.diver) diveMask(c, K, 0.37, -0.02);
      } else {
        part(c, P.screen, 0, pRR, -0.27, -0.17, 0.54, 0.36, 0.15);
        c.save(); c.beginPath(); pRR(c, -0.27, -0.17, 0.54, 0.36, 0.15); c.clip();
        c.fillStyle = rgba(P.glow, 0.08); for (let k = 0; k < 9; k++) c.fillRect(-0.3, -0.16 + k * 0.04, 0.6, 0.012);
        const blink = (e === 'smile' || e === 'grin') && (t % 3.3) < 0.12;
        let pat = PIX.open;
        if (blink) pat = PIX.blink; else if (e === 'happy') pat = (t % 1.2) < 0.6 ? PIX.heart : PIX.star;
        else if (e === 'grin') pat = PIX.happy; else if (e === 'dizzy') pat = PIX.x; else if (e === 'oops' || e === 'wow') pat = PIX.wide;
        const p = 0.028, lx = J.look * 0.02;
        for (let i = 0; i < 2; i++) {
          const x = (i ? 1 : -1) * 0.11 + lx;
          c.save(); c.globalAlpha = 0.35; pixels(c, pat, x, -0.02, p * 1.25, P.glow); c.restore();
          pixels(c, pat, x, -0.02, p, P.glow);
        }
        const mp = e === 'oops' || e === 'wow' ? ['010', '101', '010'] : e === 'dizzy' ? ['10101', '01010'] : e === 'smile' ? ['10001', '01110'] : ['1000001', '0111110'];
        pixels(c, mp, lx, 0.11, 0.02, P.glow);
        c.restore();
        c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.moveTo(-0.22, -0.17); c.lineTo(-0.1, -0.17); c.lineTo(-0.2, 0.19); c.lineTo(-0.27, 0.19); c.closePath(); c.fill();
        for (let i = 0; i < 2; i++) { c.fillStyle = rgba(P.accent, 0.8); c.beginPath(); pEll(c, (i ? 1 : -1) * 0.3, 0.12, 0.035, 0.02, 0); c.fill(); }
        if (K.diver) diveMask(c, K, 0.37, -0.0);
      }
    },
  };

  // ---------- 7. Professor Uhu ----------
  function featherHand(c, K, A) {
    const P = K.P, ang = Math.atan2(A.cy - A.by, A.cx - A.bx);
    for (let k = -1; k <= 1; k++) {
      part(c, k ? P.fur2 : P.fur, 0.015, pEll, A.cx + cos(ang + k * 0.5) * 0.06 * A.sc, A.cy + sin(ang + k * 0.5) * 0.06 * A.sc, 0.07 * A.sc, 0.032 * A.sc, ang + k * 0.5);
    }
  }
  function book(c, K, x, y, rot, s) {
    const P = K.P;
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
    part(c, '#fffaf0', 0, pRR, -0.11, -0.14, 0.22, 0.27, 0.02);
    part(c, P.book, 0.04, pRR, -0.125, -0.15, 0.22, 0.28, 0.025);
    fillP(c, dk(P.book), pRR, -0.125, -0.15, 0.04, 0.28, 0.02);
    part(c, '#ffd23f', 0, pStar, 0.02, -0.02, 0.05, 0.022, 5, 0);
    c.restore();
  }
  KIT.uhu = {
    pal: {
      classic: { fur: '#8b5e3c', fur2: '#5e3b22', fur3: '#f1e3c6', belly: '#e9d8b4', skin: '#8b5e3c', beak: '#f2a541', top: '#8a7653', top2: '#5b4632', hat: '#26263f', tassel: '#ffd23f', glasses: '#b08d57', book: '#b23a48', eye: '#f7b32b', pants: '#5b4632' },
      schnee: { fur: '#f3f1ea', fur2: '#b9b6aa', fur3: '#ffffff', belly: '#ffffff', skin: '#f3f1ea', beak: '#3b3b3b', top: '#3d5a80', top2: '#24364f', hat: '#1b1b2f', tassel: '#e5e7eb', glasses: '#9aa5b1', book: '#2a9d8f', eye: '#ffcf33', pants: '#24364f' },
    },
    foot: 'talon', legs: 'skin', legColor: 'beak', sleeve: 'long', ball: { head: 'fur', tufts: true },
    g: { headY: 1.42, headR: 0.36, hipY: 0.5, lt: 0.22, ls: 0.2, legW: 0.075, hx: 0.12, torsoW: 0.29, hemW: 0.32, hem: 0.46, sy: 1.0, armW: 0.15 },
    arm(c, K, A, i) {
      const P = K.P;
      tube(c, P.top, 0.15, A.ax, A.ay, A.bx, A.by, A.cx, A.cy);
      if (K.back) part(c, P.top2, 0, pEll, A.bx, A.by, 0.045, 0.06, 0);
      featherHand(c, K, A);
      if (i === 0 && !K.gear) book(c, K, A.cx + (K.back ? -0.04 : 0.04), A.cy + 0.05, K.back ? -0.25 : 0.25, 0.9 * A.sc);
    },
    torso(c, K) {
      const P = K.P;
      if (K.back) {
        for (let k = -1; k <= 1; k++) part(c, k ? P.fur2 : P.fur, 0.02, pEll, k * 0.09, -0.42, 0.06, 0.13, k * 0.35);
      }
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.strokeStyle = rgba(dk2(P.top), 0.35); c.lineWidth = 0.012;
      for (let x = -0.36; x < 0.36; x += 0.06) for (let y = -1.15; y < -0.45; y += 0.06) {
        c.beginPath(); const d = ((Math.round(x / 0.06)) & 1) ? 1 : -1; c.moveTo(x, y); c.lineTo(x + 0.025 * d, y + 0.03); c.stroke();
      }
      if (K.back) {
        line(c, dk(P.top), 0.02, 0, -1.12, 0, -0.62);
        c.beginPath(); c.moveTo(-0.02, -0.62); c.lineTo(0, -0.46); c.lineTo(0.02, -0.62); c.fillStyle = dk2(P.top); c.fill();
      } else {
        c.beginPath(); c.moveTo(-0.13, -1.13); c.lineTo(0, -0.74); c.lineTo(0.13, -1.13); c.closePath(); c.fillStyle = P.belly; c.fill();
        c.strokeStyle = rgba(P.fur2, 0.5); c.lineWidth = 0.014;
        for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(-0.03 + (k & 1) * 0.06, -1.05 + k * 0.06, 0.03, 0.3, PI - 0.3); c.stroke(); }
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; c.beginPath(); c.moveTo(sd * 0.13, -1.13); c.lineTo(sd * 0.03, -0.76); c.lineTo(sd * 0.2, -0.95); c.closePath(); c.fillStyle = P.top2; c.fill(); }
        for (let k = 0; k < 2; k++) part(c, '#d4b15f', 0, pCirc, 0.05, -0.7 + k * 0.1, 0.022);
        part(c, '#f5f0e0', 0, pRR, 0.13, -1.02, 0.08, 0.035, 0.01);
      }
      c.restore();
    },
    back(c, K) { },
    head(c, K) {
      const P = K.P, t = K.t, e = J.expr;
      for (let i = 0; i < 2; i++) {
        const sd = i ? 1 : -1;
        c.beginPath(); c.moveTo(sd * 0.12, -0.28); c.quadraticCurveTo(sd * 0.3, -0.42, sd * 0.36, -0.48); c.quadraticCurveTo(sd * 0.33, -0.3, sd * 0.3, -0.16); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.fur2; c.fill();
      }
      part(c, P.fur, 0.09, pEll, 0, 0, 0.37, 0.35, 0);
      if (K.back) {
        c.strokeStyle = P.fur2; c.lineWidth = 0.016;
        for (let r = 0; r < 4; r++) for (let k = -2; k <= 2; k++) {
          const x = k * 0.1 + (r & 1) * 0.05, y = -0.15 + r * 0.1;
          if (x * x + y * y < 0.1) { c.beginPath(); c.arc(x, y, 0.04, 0.3, PI - 0.3); c.stroke(); }
        }
        if (K.diver) diveMask(c, K, 0.37, 0.0);
      } else {
        fillP(c, P.fur3, pCirc, -0.13, 0.02, 0.18); fillP(c, P.fur3, pCirc, 0.13, 0.02, 0.18);
        c.strokeStyle = rgba(P.fur2, 0.45); c.lineWidth = 0.012;
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; c.beginPath(); c.moveTo(sd * 0.13 + cos(a) * 0.12, 0.02 + sin(a) * 0.12); c.lineTo(sd * 0.13 + cos(a) * 0.16, 0.02 + sin(a) * 0.16); c.stroke(); } }
        if (K.diver) diveMask(c, K, 0.37, 0.0);
        else {
          const blink = (e === 'smile' || e === 'grin') && (t % 4.1) < 0.14;
          for (let i = 0; i < 2; i++) {
            const sd = i ? 1 : -1, x = sd * 0.13, y = 0.02;
            if (e === 'happy' || blink) { c.beginPath(); c.arc(x, y + 0.03, 0.07, PI + 0.4, TAU - 0.4); c.lineWidth = 0.035; c.strokeStyle = OUT; c.stroke(); }
            else if (e === 'dizzy') { line(c, OUT, 0.03, x - 0.05, y - 0.05, x + 0.05, y + 0.05); line(c, OUT, 0.03, x + 0.05, y - 0.05, x - 0.05, y + 0.05); }
            else {
              part(c, P.eye, 0.02, pCirc, x, y, 0.09);
              fillP(c, '#140a22', pCirc, x + J.look * 0.015, y + 0.005, e === 'oops' || e === 'wow' ? 0.03 : 0.05);
              glint(c, x - 0.03, y - 0.03, 0.022); glint(c, x + 0.03, y + 0.035, 0.01);
            }
            // Brauen-Federn
            const by = -0.12 - (e === 'oops' || e === 'wow' ? 0.04 : 0);
            c.beginPath(); c.moveTo(sd * 0.03, by + 0.04); c.quadraticCurveTo(sd * 0.14, by - 0.04, sd * 0.25, by - 0.01); c.lineTo(sd * 0.14, by + 0.01); c.closePath();
            c.fillStyle = P.fur2; c.fill();
          }
          c.lineWidth = 0.024; c.strokeStyle = P.glasses;
          for (let i = 0; i < 2; i++) { c.beginPath(); pCirc(c, (i ? 1 : -1) * 0.13, 0.02, 0.115); c.stroke(); }
          c.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 2; i++) { c.beginPath(); c.arc((i ? 1 : -1) * 0.13, 0.02, 0.1, PI * 1.1, PI * 1.4); c.lineTo((i ? 1 : -1) * 0.13, 0.02); c.fill(); }
          line(c, P.glasses, 0.024, -0.02, 0.0, 0.02, 0.0);
        }
        const open = e === 'grin' || e === 'happy' || e === 'wow' || e === 'oops';
        c.beginPath(); c.moveTo(-0.05, 0.1); c.lineTo(0.05, 0.1); c.lineTo(0, open ? 0.2 : 0.21); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.beak; c.fill();
        if (open) { c.beginPath(); c.moveTo(-0.035, 0.14); c.lineTo(0.035, 0.14); c.lineTo(0, 0.17); c.closePath(); c.fillStyle = '#6e1c33'; c.fill(); }
        glint(c, -0.015, 0.12, 0.01);
      }
      // Doktorhut
      part(c, P.hat, 0.03, pEll, 0, -0.3, 0.2, 0.09, 0);
      c.beginPath(); c.moveTo(-0.4, -0.38); c.lineTo(0, K.back ? -0.47 : -0.5); c.lineTo(0.4, -0.38); c.lineTo(0, K.back ? -0.29 : -0.32); c.closePath();
      c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hat; c.fill();
      c.beginPath(); c.moveTo(-0.4, -0.38); c.lineTo(0, -0.47); c.lineTo(0.4, -0.38); c.lineTo(0, -0.43); c.closePath(); c.fillStyle = lt(P.hat); c.fill();
      const ts = clamp(sin(t * 6) * 0.04 - J.rot * 0.3, -0.08, 0.08);
      line(c, P.tassel, 0.018, 0, -0.4, 0.3 + ts, -0.35);
      line(c, OUT, 0.06, 0.3 + ts, -0.35, 0.31 + ts, -0.2);
      line(c, P.tassel, 0.04, 0.3 + ts, -0.35, 0.31 + ts, -0.2);
      part(c, P.tassel, 0, pCirc, 0, -0.4, 0.025);
    },
  };

  // ---------- 8. Nova (Astronautin) ----------
  KIT.nova = {
    pal: {
      classic: { skin: '#c98e64', hair: '#3b2316', top: '#f3f5fa', stripe: '#ff7b29', stripe2: '#ff7b29', pants: '#f3f5fa', boot: '#9aa3b5', boot2: '#d6dbe6', glove: '#ff7b29', pack: '#dfe4ee', eye: '#3a2412' },
      mars: { skin: '#c98e64', hair: '#3b2316', top: '#d0603d', stripe: '#ffd166', stripe2: '#ffd166', pants: '#d0603d', boot: '#5b4a42', boot2: '#8a776c', glove: '#ffd166', pack: '#f2e3d5', eye: '#3a2412' },
      nebel: { skin: '#c98e64', hair: '#3b2316', top: '#6c63ff', stripe: '#5ef2d0', stripe2: '#5ef2d0', pants: '#6c63ff', boot: '#2d2a55', boot2: '#4a4580', glove: '#5ef2d0', pack: '#d9d6ff', eye: '#3a2412' },
    },
    legs: 'pants', foot: 'moon', sleeve: 'long', ball: { head: 'helmet' },
    g: { legW: 0.18, armW: 0.15 },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K, P.top);
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.fillStyle = P.stripe; c.fillRect(-0.4, -0.78, 0.8, 0.05);
      if (!K.back) {
        part(c, '#3a4258', 0.02, pRR, -0.13, -1.02, 0.26, 0.15, 0.03);
        const cols = ['#ff4d6d', '#ffd23f', '#59f0a0'];
        for (let k = 0; k < 3; k++) { c.fillStyle = sin(K.t * 4 + k * 2) > -0.3 ? cols[k] : rgba(cols[k], 0.3); c.beginPath(); pCirc(c, -0.07 + k * 0.07, -0.945, 0.022); c.fill(); }
        line(c, dk(P.top), 0.015, 0, -0.74, 0, -0.62);
      }
      c.restore();
      part(c, P.stripe, 0.02, pRR, -0.2, -0.66, 0.4, 0.06, 0.02);
    },
    back(c, K) {
      const P = K.P;
      if (K.gear || !K.back) return;
      part(c, P.pack, 0.07, pRR, -0.2, -1.08, 0.4, 0.42, 0.08);
      part(c, '#3a4258', 0, pRR, -0.13, -1.0, 0.26, 0.1, 0.03);
      const cols = ['#59f0a0', '#ffd23f', '#ff4d6d'];
      for (let k = 0; k < 3; k++) { c.fillStyle = frac(K.t * 1.2 + k * 0.33) < 0.6 ? cols[k] : rgba(cols[k], 0.3); c.beginPath(); pCirc(c, -0.07 + k * 0.07, -0.95, 0.022); c.fill(); }
      for (let k = 0; k < 3; k++) line(c, dk(P.pack), 0.02, -0.12, -0.84 + k * 0.05, 0.12, -0.84 + k * 0.05);
      part(c, P.stripe, 0.02, pRR, -0.2, -0.72, 0.4, 0.05, 0.02);
    },
    head(c, K) {
      const P = K.P, t = K.t;
      // Antenne am Helm
      line(c, OUT, 0.045, 0.24, -0.28, 0.3, -0.48); line(c, '#9aa3b5', 0.025, 0.24, -0.28, 0.3, -0.48);
      c.fillStyle = sin(t * 5) > 0 ? '#ff4d6d' : '#7a2433'; c.beginPath(); pCirc(c, 0.3, -0.5, 0.03); c.fill();
      if (K.back) {
        headBall(c, P.skin, 0.27, 0.05);
        cloud(c, P.hair, 0, -0.07, 0.27, 8);
      } else {
        cloud(c, P.hair, 0, -0.1, 0.3, 8);
        part(c, P.skin, 0.06, pEll, 0, 0.04, 0.27, 0.265, 0);
        cloud(c, P.hair, -0.12, -0.18, 0.09, 5); cloud(c, P.hair, 0.1, -0.2, 0.09, 5);
        face(c, K, { ey: 0.05, my: 0.18, ex: 0.115, er: 0.95 });
      }
      // Glashelm
      c.beginPath(); pCirc(c, 0, -0.01, 0.41);
      c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke();
      c.fillStyle = 'rgba(170,220,255,0.22)'; c.fill();
      c.lineWidth = 0.022; c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.beginPath(); c.arc(0, -0.01, 0.36, PI * 1.1, PI * 1.45); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); pEll(c, -0.2, -0.22, 0.07, 0.035, -0.75); c.fill();
      c.beginPath(); pCirc(c, -0.27, -0.08, 0.018); c.fill();
      c.lineWidth = 0.014; c.strokeStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.arc(0, -0.01, 0.38, PI * 0.1, PI * 0.35); c.stroke();
      part(c, P.stripe, 0.03, pRR, -0.27, 0.3, 0.54, 0.1, 0.05);
      part(c, P.top, 0.02, pRR, -0.23, 0.36, 0.46, 0.06, 0.03);
      if (K.back && !K.gear) {
        for (let i = 0; i < 2; i++) {
          const sd = i ? 1 : -1;
          c.beginPath(); c.moveTo(sd * 0.12, 0.42); c.quadraticCurveTo(sd * 0.3, 0.5, sd * 0.14, 0.58);
          c.lineWidth = 0.055; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 0.032; c.strokeStyle = '#9aa3b5'; c.stroke();
        }
      }
    },
  };
  KIT.nova.arm = function (c, K, A) {
    const P = K.P;
    tube(c, P.top, 0.15, A.ax, A.ay, A.bx, A.by, A.cx, A.cy);
    tube(c, P.stripe, 0.16, lerp(A.ax, A.bx, 0.45), lerp(A.ay, A.by, 0.45), lerp(A.ax, A.bx, 0.62), lerp(A.ay, A.by, 0.62));
    part(c, P.glove, 0.03, pCirc, A.cx, A.cy, 0.08 * A.sc);
  };

  // ---------- 9. Ozzy (Skater) ----------
  function plaid(c, col, x0, y0, w, h) {
    c.fillStyle = col; c.fillRect(x0, y0, w, h);
    c.fillStyle = rgba(dk2(col), 0.45);
    for (let x = x0; x < x0 + w; x += 0.13) c.fillRect(x, y0, 0.05, h);
    for (let y = y0; y < y0 + h; y += 0.13) c.fillRect(x0, y, w, 0.05);
    c.fillStyle = rgba('#ffffff', 0.35);
    for (let x = x0 + 0.09; x < x0 + w; x += 0.13) c.fillRect(x, y0, 0.012, h);
    for (let y = y0 + 0.09; y < y0 + h; y += 0.13) c.fillRect(x0, y, w, 0.012);
  }
  function pDeck(c, L, W) { pRR(c, -L / 2, -W / 2, L, W, W / 2); }
  KIT.ozzy = {
    pal: {
      classic: { skin: '#d9a07a', hair: '#6b4226', cap: '#2b9348', cap2: '#f1faee', top: '#d62828', shirt: '#f1faee', pants: '#3a3f58', shoe: '#22252e', shoe2: '#f1faee', sole: '#f1faee', deck: '#f77f00', deck2: '#fcbf49', eye: '#2d5a3a' },
      blau: { skin: '#d9a07a', hair: '#6b4226', cap: '#f59e0b', cap2: '#22252e', top: '#1d4ed8', shirt: '#fef3c7', pants: '#4b5563', shoe: '#b91c1c', shoe2: '#ffffff', sole: '#ffffff', deck: '#7b2cbf', deck2: '#c77dff', eye: '#2d5a3a' },
      sonne: { skin: '#d9a07a', hair: '#6b4226', cap: '#e76f51', cap2: '#ffffff', top: '#f4a261', shirt: '#264653', pants: '#2a9d8f', shoe: '#f1faee', shoe2: '#e76f51', sole: '#e76f51', deck: '#264653', deck2: '#e9c46a', eye: '#2d5a3a' },
    },
    legs: 'pants', ball: { head: 'cap' }, g: { legW: 0.18 },
    board(c, K, front) {
      const P = K.P, sw = sin(K.t * 15) * 0.01;
      c.save(); c.translate(front ? -0.05 : 0, (front ? -1.0 : -0.86) + sw); c.rotate(front ? 0.62 : -0.55);
      if (front) {   // von vorn: Brett ragt hinter Kopf und Hüfte hervor (Griffband-Seite)
        part(c, P.deck, 0.03, pDeck, 1.25, 0.27);
        fillP(c, '#2b2b33', pDeck, 1.17, 0.19);
        c.fillStyle = 'rgba(255,255,255,0.12)'; for (let k = -5; k <= 5; k++) c.fillRect(k * 0.1, -0.08, 0.012, 0.16);
        c.restore(); return;
      }
      if (!front) {
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; part(c, '#9aa3b5', 0, pRR, sd * 0.3 - 0.03, -0.12, 0.06, 0.24, 0.02); part(c, '#f1faee', 0.02, pEll, sd * 0.3, -0.13, 0.05, 0.035, 0); part(c, '#f1faee', 0.02, pEll, sd * 0.3, 0.13, 0.05, 0.035, 0); }
      }
      part(c, P.deck, 0.05, pDeck, 0.95, 0.26);
      c.save(); c.beginPath(); pDeck(c, 0.95, 0.26); c.clip();
      if (front) { c.fillStyle = '#2b2b33'; c.fillRect(-0.6, -0.2, 1.2, 0.4); }
      else {
        c.fillStyle = P.deck2;
        c.beginPath(); c.moveTo(-0.3, 0.13); c.lineTo(-0.15, -0.13); c.lineTo(-0.05, 0.02); c.lineTo(0.08, -0.13); c.lineTo(0.2, 0.13); c.closePath(); c.fill();
        part(c, '#ffffff', 0, pStar, 0.0, 0.03, 0.045, 0.02, 5, 0);
      }
      c.restore();
      if (!front) for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; part(c, '#9aa3b5', 0, pRR, sd * 0.3 - 0.07, -0.025, 0.14, 0.05, 0.02); }
      c.restore();
      // Gurt
      if (!front) { line(c, OUT, 0.07, -0.25, -1.08, 0.25, -0.7); line(c, '#2b2b33', 0.045, -0.25, -1.08, 0.25, -0.7); }
    },
    torso(c, K) {
      const P = K.P, G = K.kit.G;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      plaid(c, P.top, -0.4, -1.2, 0.8, 0.7);
      if (!K.back) {
        c.beginPath(); c.moveTo(-0.08, -1.15); c.lineTo(0.08, -1.15); c.lineTo(0.12, -0.55); c.lineTo(-0.12, -0.55); c.closePath();
        c.fillStyle = P.shirt; c.fill();
        line(c, dk2(P.top), 0.02, -0.08, -1.15, -0.12, -0.55); line(c, dk2(P.top), 0.02, 0.08, -1.15, 0.12, -0.55);
      }
      c.restore();
      c.beginPath(); pTorso(c, G.torsoW, G.hemW, -G.shoulderTop, -G.hem);
      c.lineWidth = 0.02; c.strokeStyle = dk(P.top); c.stroke();
      if (!K.back) {
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; c.beginPath(); c.moveTo(sd * 0.03, -1.15); c.lineTo(sd * 0.16, -1.15); c.lineTo(sd * 0.1, -1.03); c.closePath(); c.fillStyle = dk(P.top); c.fill(); }
      }
    },
    back(c, K) { if (!K.gear) this.board(c, K, !K.back); },
    head(c, K) {
      const P = K.P;
      ears(c, K, P.skin);
      if (K.back) {
        headBall(c, P.skin, 0.31);
        c.beginPath(); pCirc(c, 0, 0, 0.325);
        for (let k = -3; k <= 3; k++) { const x = k * 0.08, yb = 0.29 - abs(k) * 0.025; c.moveTo(x - 0.05, 0.14); c.quadraticCurveTo(x - 0.045, yb, x + 0.015, yb + 0.005); c.quadraticCurveTo(x + 0.03, 0.2, x + 0.05, 0.14); }
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        // Kappe verkehrt herum: Schirm zeigt zur Kamera
        part(c, P.cap, 0.06, pBeanie);
        part(c, dk(P.cap), 0.03, pEll, 0, -0.06, 0.25, 0.1, 0);
        fillP(c, rgba(OUT, 0.25), pEll, 0, -0.1, 0.22, 0.04, 0);
        part(c, P.cap2, 0, pCirc, 0, -0.42, 0.03);
        if (K.diver) diveMask(c, K, 0.33, 0.05);
      } else {
        part(c, P.skin, 0.07, pEll, 0, 0.02, 0.305, 0.3, 0);
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; c.beginPath(); c.moveTo(sd * 0.3, -0.1); c.lineTo(sd * 0.36, 0.08); c.lineTo(sd * 0.28, 0.02); c.lineTo(sd * 0.3, 0.14); c.lineTo(sd * 0.22, 0.0); c.closePath(); c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill(); }
        if (K.diver) diveMask(c, K, 0.31); else face(c, K, { iris: P.eye });
        part(c, P.cap, 0.06, pBeanie);
        // Öffnung für den Verschluss: Haarbüschel
        c.beginPath(); c.moveTo(-0.1, -0.08); c.quadraticCurveTo(0, -0.24, 0.1, -0.08); c.closePath();
        c.fillStyle = P.hair; c.fill(); c.lineWidth = LW; c.strokeStyle = OUT; c.stroke();
        line(c, P.cap2, 0.02, -0.08, -0.12, 0.08, -0.12);
        part(c, P.cap2, 0, pCirc, 0, -0.42, 0.03);
      }
    },
  };

  // ---------- 10. Rosa ----------
  const RAINBOW = ['#ff595e', '#ff924c', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'];
  function scarf(c, K) {
    const t = K.t, back = K.back, run = K.st === 'run' || K.st === 'jet' ? 1 : 0.35;
    // Schalenden
    for (let k = 0; k < 2; k++) {
      const sd = k ? 1 : -1, fl = sin(t * 12 + k) * 0.06 * run;
      const x0 = back ? 0.06 * sd : 0.12, y0 = back ? 0.36 : 0.38;
      const x1 = back ? 0.28 * sd + (0.15 + fl) * run * (k ? 1 : 0.6) : 0.14 + k * 0.08, y1 = back ? 0.62 + k * 0.08 : 0.82 + k * 0.05;
      c.beginPath(); c.moveTo(x0 - 0.06, y0); c.lineTo(x0 + 0.06, y0); c.lineTo(x1 + 0.065, y1); c.lineTo(x1 - 0.065, y1); c.closePath();
      c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke();
      c.save(); c.clip();
      for (let i = 0; i < 6; i++) { c.fillStyle = RAINBOW[i]; const yy = lerp(y0, y1, i / 6); c.fillRect(-0.6, yy, 1.2, (y1 - y0) / 6 + 0.005); }
      c.restore();
      if (!back && k === 0) continue;
    }
    // Wickel um den Hals
    c.beginPath(); pRR(c, -0.22, 0.24, 0.44, 0.16, 0.08);
    c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke();
    c.save(); c.clip();
    for (let i = 0; i < 9; i++) { c.fillStyle = RAINBOW[i % 6]; c.save(); c.translate(-0.25 + i * 0.06, 0.32); c.rotate(0.6); c.fillRect(-0.03, -0.2, 0.06, 0.4); c.restore(); }
    c.fillStyle = 'rgba(40,20,80,0.18)'; c.fillRect(-0.3, 0.34, 0.6, 0.06);
    c.restore();
  }
  KIT.rosa = {
    pal: {
      classic: { skin: '#f0c2a0', hair: '#ff7eb6', top: '#5b8fd6', top2: '#3f6fb3', pants: '#2f2f46', shoe: '#ffffff', shoe2: '#ff7eb6', sole: '#ffd6e8', eye: '#3a6a8a' },
      mint: { skin: '#f0c2a0', hair: '#5fe0c0', top: '#efe7d8', top2: '#cdbfa6', pants: '#6a4c93', shoe: '#ffca3a', shoe2: '#6a4c93', sole: '#ffffff', eye: '#3a6a8a' },
      sonne: { skin: '#f0c2a0', hair: '#ffb347', top: '#ff6b81', top2: '#d94a62', pants: '#1f3b5a', shoe: '#ffffff', shoe2: '#1982c4', sole: '#ffffff', eye: '#3a6a8a' },
    },
    legs: 'pants', ball: { head: 'hair' },
    pins: [['#ffca3a', -0.15, -0.95], ['#ff595e', 0.15, -0.9], ['#8ac926', -0.12, -0.75], ['#1982c4', 0.17, -1.02]],
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.strokeStyle = P.top2; c.lineWidth = 0.016; c.setLineDash([0.03, 0.025]);
      if (K.back) {
        c.beginPath(); c.moveTo(-0.3, -1.0); c.quadraticCurveTo(0, -0.94, 0.3, -1.0); c.stroke();
        c.beginPath(); c.moveTo(-0.12, -0.94); c.lineTo(-0.12, -0.62); c.moveTo(0.12, -0.94); c.lineTo(0.12, -0.62); c.stroke();
        c.setLineDash([]);
        // Herz-Aufnäher
        c.save(); c.translate(0, -0.8);
        c.beginPath(); c.moveTo(0, 0.08); c.bezierCurveTo(-0.16, -0.02, -0.09, -0.15, 0, -0.06); c.bezierCurveTo(0.09, -0.15, 0.16, -0.02, 0, 0.08); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = '#ff595e'; c.fill();
        glint(c, -0.05, -0.05, 0.015);
        c.restore();
        part(c, '#ffca3a', 0, pCirc, 0.18, -1.02, 0.03); part(c, '#8ac926', 0, pCirc, -0.2, -0.68, 0.028);
      } else {
        c.beginPath(); c.moveTo(-0.27, -0.92); c.lineTo(0.27, -0.92); c.stroke();
        c.setLineDash([]);
        line(c, P.top2, 0.022, 0, -1.1, 0, -0.6);
        const pins = this.pins;
        for (let i = 0; i < pins.length; i++) { part(c, pins[i][0], 0.01, pCirc, pins[i][1], pins[i][2], 0.032); glint(c, pins[i][1] - 0.01, pins[i][2] - 0.01, 0.009); }
        for (let k = 0; k < 3; k++) part(c, '#d9d9e3', 0, pCirc, 0.04, -1.0 + k * 0.13, 0.014);
      }
      c.setLineDash([]);
      c.restore();
    },
    back(c, K) { },
    head(c, K) {
      const P = K.P;
      ears(c, K, P.skin);
      if (K.back) {
        headBall(c, P.skin, 0.31);
        c.beginPath(); pCirc(c, 0, -0.03, 0.33);
        c.moveTo(-0.3, 0.05); c.quadraticCurveTo(-0.2, 0.28, -0.05, 0.2); c.lineTo(0, 0.27); c.lineTo(0.05, 0.2); c.quadraticCurveTo(0.2, 0.28, 0.3, 0.05);
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        c.strokeStyle = rgba(lt(P.hair), 0.55); c.lineWidth = 0.016;
        for (let k = -1; k <= 1; k += 2) { c.beginPath(); c.moveTo(k * 0.08, -0.3); c.quadraticCurveTo(k * 0.16, -0.08, k * 0.1, 0.15); c.stroke(); }
        c.beginPath(); c.arc(-0.06, -0.08, 0.2, PI * 1.15, PI * 1.45); c.lineWidth = 0.03; c.strokeStyle = rgba('#ffffff', 0.35); c.stroke();
        if (K.diver) diveMask(c, K, 0.33);
      } else {
        part(c, P.skin, 0.07, pEll, 0, 0.02, 0.305, 0.3, 0);
        if (K.diver) diveMask(c, K, 0.31); else face(c, K, { lash: true, iris: P.eye });
        c.beginPath(); c.moveTo(-0.33, 0.05); c.quadraticCurveTo(-0.36, -0.38, 0.02, -0.36); c.quadraticCurveTo(0.36, -0.36, 0.34, 0.02);
        c.quadraticCurveTo(0.3, -0.08, 0.22, -0.1); c.quadraticCurveTo(0.05, -0.08, -0.12, -0.2); c.quadraticCurveTo(-0.2, -0.05, -0.33, 0.05); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        c.strokeStyle = lt(P.hair); c.lineWidth = 0.02; c.beginPath(); c.moveTo(-0.1, -0.3); c.quadraticCurveTo(0.1, -0.25, 0.2, -0.15); c.stroke();
        part(c, '#ffca3a', 0, pStar, 0.24, -0.2, 0.05, 0.022, 5, 0.2);
        part(c, '#ffca3a', 0, pCirc, -0.31, 0.11, 0.018); part(c, '#ffca3a', 0, pCirc, 0.31, 0.11, 0.018);
      }
      if (!K.back || !K.gear || true) scarf(c, K);
    },
  };

  // ---------- 11. Vela, die Sternwächterin ----------
  const CONST = [[-0.6, 0.15], [-0.35, 0.3], [-0.45, 0.55], [-0.15, 0.48], [0.25, 0.2], [0.5, 0.35], [0.35, 0.62], [0.6, 0.75], [0.05, 0.82], [-0.3, 0.85]];
  const LINKS = [0, 1, 1, 2, 1, 3, 4, 5, 5, 6, 6, 7, 3, 8, 8, 9];
  function pCape(c, t, back, run) {
    const fl = sin(t * 10) * 0.035 * run, fl2 = sin(t * 10 + 1.5) * 0.035 * run;
    if (back) {
      c.moveTo(-0.24, -1.14); c.lineTo(0.24, -1.14);
      c.quadraticCurveTo(0.4, -0.76, 0.48 + fl, -0.44);
      c.quadraticCurveTo(0.36, -0.39 + fl2, 0.24, -0.44); c.quadraticCurveTo(0.12, -0.37 + fl, 0, -0.43);
      c.quadraticCurveTo(-0.12, -0.37 + fl2, -0.24, -0.44); c.quadraticCurveTo(-0.36, -0.39 + fl, -0.48 - fl2, -0.44);
      c.quadraticCurveTo(-0.4, -0.76, -0.24, -1.14); c.closePath();
    } else {
      c.moveTo(-0.22, -1.12); c.lineTo(0.22, -1.12);
      c.quadraticCurveTo(0.46, -0.6, 0.52 + fl, -0.22);
      c.quadraticCurveTo(0, -0.12 + fl2, -0.52 - fl2, -0.22);
      c.quadraticCurveTo(-0.46, -0.6, -0.22, -1.12); c.closePath();
    }
  }
  KIT.vela = {
    pal: {
      classic: { skin: '#e0ac86', hair: '#2c3c78', streak: '#dfe7f2', top: '#14707e', top2: '#d9e2ec', pants: '#14707e', boot: '#d9e2ec', shoe: '#d9e2ec', sole: '#9fb3c8', cape: '#0d3b52', capeIn: '#1b9aaa', glow: '#7df9ff', mask: '#0b2530', eye: '#2a5d6a' },
      morgenrot: { skin: '#e0ac86', hair: '#e8a33a', streak: '#fff3c4', top: '#a3214f', top2: '#fde68a', pants: '#a3214f', boot: '#fde68a', shoe: '#fde68a', sole: '#d4a73b', cape: '#4c0b22', capeIn: '#ff8a7a', glow: '#ffc4a8', mask: '#3a0a1c', eye: '#5a2a1a' },
      polarlicht: { skin: '#e0ac86', hair: '#23407a', streak: '#c8ffe6', top: '#1a7a4c', top2: '#d1fae5', pants: '#1a7a4c', boot: '#d1fae5', shoe: '#d1fae5', sole: '#86efac', cape: '#08301f', capeIn: '#34d399', glow: '#a7f3d0', mask: '#062016', eye: '#1f5a3a' },
    },
    legs: 'pants', foot: 'boot', bootTop: 0.25, glowHands: true, ball: { head: 'hair' },
    cape(c, K) {
      const P = K.P, t = K.t, back = K.back, run = K.st === 'run' || K.st === 'jet' || K.st === 'jump' ? 1 : 0.4;
      part(c, back ? P.cape : mix(P.cape, P.capeIn, 0.3), 0.08, pCape, t, back, run);
      if (!back) {
        c.fillStyle = rgba('#ffffff', 0.8);
        for (let k = 0; k < 6; k++) { const x = (k & 1 ? 1 : -1) * (0.33 + (k % 3) * 0.04), y = -0.85 + k * 0.1; c.beginPath(); pStar(c, x, y, 0.025, 0.009, 4, 0); c.fill(); }
        return;
      }
      c.save(); c.beginPath(); pCape(c, t, back, run); c.clip();
      // Sternbilder
      c.strokeStyle = rgba(P.glow, 0.45); c.lineWidth = 0.012;
      const px = k => CONST[k][0] * (0.24 + CONST[k][1] * 0.24), py = k => -1.08 + CONST[k][1] * 0.72;
      c.beginPath();
      for (let i = 0; i < LINKS.length; i += 2) { c.moveTo(px(LINKS[i]), py(LINKS[i])); c.lineTo(px(LINKS[i + 1]), py(LINKS[i + 1])); }
      c.stroke();
      for (let k = 0; k < CONST.length; k++) {
        const tw = 0.6 + 0.4 * sin(t * 3 + k * 1.7);
        c.fillStyle = rgba('#ffffff', 0.5 + 0.5 * tw); c.beginPath(); pStar(c, px(k), py(k), 0.03 * tw + 0.012, 0.01, 4, 0); c.fill();
      }
      c.restore();
    },
    emblem(c, P, x, y, s) {
      part(c, P.top2, 0.02, pCirc, x, y, 0.1 * s);
      fillP(c, P.top, pCirc, x, y, 0.072 * s);
      part(c, P.glow, 0, pStar, x, y, 0.065 * s, 0.022 * s, 4, 0);
    },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      c.fillStyle = P.top2;
      c.beginPath(); c.moveTo(-0.3, -1.1); c.lineTo(-0.14, -1.1); c.lineTo(-0.3, -0.85); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0.3, -1.1); c.lineTo(0.14, -1.1); c.lineTo(0.3, -0.85); c.closePath(); c.fill();
      c.restore();
      part(c, P.top2, 0.02, pRR, -0.26, -0.7, 0.52, 0.06, 0.02);
      part(c, P.glow, 0, pRR, -0.04, -0.705, 0.08, 0.07, 0.02);
      if (!K.back) { this.emblem(c, P, 0, -0.9, 1.05); part(c, P.top2, 0, pStar, 0, -1.1, 0.06, 0.03, 4, 0); }
    },
    back(c, K) {
      this.cape(c, K);
      if (K.back) part(c, K.P.top2, 0.03, pRR, -0.25, -1.2, 0.5, 0.1, 0.05);   // silberner Umhangkragen
    },
    head(c, K) {
      const P = K.P, t = K.t, sw = sin(t * 15) * 0.06 * (K.st === 'run' ? 1 : 0.3) - J.rot * 0.6;
      ears(c, K, P.skin);
      if (K.back) {
        headBall(c, P.skin, 0.31);
        part(c, P.hair, 0.07, pRR, -0.33, -0.35, 0.66, 0.58, 0.3);
        c.strokeStyle = rgba(P.streak, 0.85); c.lineWidth = 0.035; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-0.2, -0.24); c.quadraticCurveTo(-0.27, 0.0, -0.22, 0.2); c.stroke();
        // Maskenband mit kleiner Schleife
        line(c, OUT, 0.05, -0.32, 0.02, 0.32, 0.02); line(c, P.mask, 0.028, -0.32, 0.02, 0.32, 0.02);
        for (let k = 0; k < 2; k++) {
          const sd = k ? 1 : -1, f = sin(t * 13 + k * 2) * 0.03;
          c.beginPath(); c.moveTo(sd * 0.02, 0.02); c.quadraticCurveTo(sd * 0.07, 0.08 + f, sd * 0.11 + f, 0.13);
          c.lineWidth = 0.045; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 0.025; c.strokeStyle = P.mask; c.stroke();
        }
        // Pferdeschwanz
        c.save(); c.translate(0, -0.28); c.rotate(sw);
        c.beginPath(); c.moveTo(-0.09, 0); c.quadraticCurveTo(-0.2, 0.32, 0.0, 0.66); c.quadraticCurveTo(0.17, 0.32, 0.09, 0); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        line(c, rgba(P.streak, 0.8), 0.028, -0.03, 0.08, 0.0, 0.5);
        part(c, P.top2, 0, pStar, 0, 0.0, 0.075, 0.03, 4, 0);
        part(c, P.glow, 0, pStar, 0.0, 0.66, 0.05, 0.02, 4, t * 2);
        c.restore();
        if (K.diver) diveMask(c, K, 0.33, 0.06);
      } else {
        c.save(); c.translate(0, -0.3); c.rotate(0.9 + sw);
        c.beginPath(); c.moveTo(-0.07, 0); c.quadraticCurveTo(-0.12, 0.25, 0.02, 0.5); c.quadraticCurveTo(0.12, 0.25, 0.07, 0); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        c.restore();
        part(c, P.skin, 0.07, pEll, 0, 0.02, 0.305, 0.3, 0);
        if (!K.diver) {
          // Maske
          c.beginPath(); c.moveTo(-0.3, -0.02); c.quadraticCurveTo(-0.25, -0.1, -0.05, -0.06); c.quadraticCurveTo(0, -0.04, 0.05, -0.06); c.quadraticCurveTo(0.25, -0.1, 0.3, -0.02);
          c.quadraticCurveTo(0.28, 0.12, 0.12, 0.12); c.quadraticCurveTo(0.03, 0.12, 0, 0.07); c.quadraticCurveTo(-0.03, 0.12, -0.12, 0.12); c.quadraticCurveTo(-0.28, 0.12, -0.3, -0.02); c.closePath();
          c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.mask; c.fill();
          c.strokeStyle = rgba(P.glow, 0.7); c.lineWidth = 0.012; c.stroke();
          face(c, K, { lash: true, ey: 0.03, er: 0.95, browCol: dk2(P.hair), blush: true });
          part(c, P.glow, 0, pStar, 0.27, -0.07, 0.035, 0.012, 4, 0);
        } else { face(c, K, { ey: 0.03 }); diveMask(c, K, 0.31); }
        c.beginPath(); c.moveTo(-0.33, 0.04); c.quadraticCurveTo(-0.35, -0.37, 0, -0.35); c.quadraticCurveTo(0.35, -0.37, 0.33, 0.04);
        c.quadraticCurveTo(0.24, -0.16, 0.0, -0.17); c.quadraticCurveTo(-0.24, -0.16, -0.33, 0.04); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.hair; c.fill();
        c.strokeStyle = rgba(P.streak, 0.9); c.lineWidth = 0.035; c.beginPath(); c.moveTo(-0.22, -0.28); c.quadraticCurveTo(-0.3, -0.12, -0.31, 0.03); c.stroke();
      }
    },
  };

  // ---------- 12. Dino-Dani ----------
  function spikes(c, K, x0, y0, x1, y1, n, s0, s1) {
    const P = K.P;
    for (let i = n - 1; i >= 0; i--) {
      const k = i / max(1, n - 1), x = lerp(x0, x1, k), y = lerp(y0, y1, k), s = lerp(s0, s1, k);
      c.beginPath(); c.moveTo(x - s * 0.8, y + s * 0.35); c.quadraticCurveTo(x - s * 0.2, y - s * 0.4, x, y - s * 1.0); c.quadraticCurveTo(x + s * 0.2, y - s * 0.4, x + s * 0.8, y + s * 0.35); c.closePath();
      c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.spike; c.fill();
      c.fillStyle = lt(P.spike); c.beginPath(); c.moveTo(x - s * 0.45, y + s * 0.2); c.quadraticCurveTo(x - s * 0.15, y - s * 0.3, x, y - s * 0.85); c.lineTo(x - s * 0.1, y + s * 0.2); c.closePath(); c.fill();
    }
  }
  KIT.dani = {
    pal: {
      classic: { skin: '#f1c6a0', hair: '#7a4a2a', top: '#4caf50', belly: '#d4e88a', spike: '#ff9f1c', pants: '#4caf50', eye: '#3a2412' },
      feuer: { skin: '#f1c6a0', hair: '#7a4a2a', top: '#e63946', belly: '#ffd166', spike: '#ffd23f', pants: '#e63946', eye: '#3a2412' },
      eis: { skin: '#f1c6a0', hair: '#7a4a2a', top: '#5fa8d3', belly: '#e0fbfc', spike: '#ffffff', pants: '#5fa8d3', eye: '#3a2412' },
    },
    legs: 'pants', foot: 'dino', ball: { head: 'top', spikes: true }, g: { legW: 0.18, armW: 0.15 },
    tail(c, K) {
      const P = K.P, t = K.t, back = K.back, run = K.st === 'run' ? 1 : 0.4;
      const sw = sin(t * 9) * 0.22 * run - J.rot * 0.7;
      c.beginPath();
      if (back) {
        // dicker Schwanz, schwingt zur Seite und liegt hinten fast am Boden
        const tx = 0.16 + sin(sw) * 0.3;
        _dp[0] = 0; _dp[1] = -0.68; _dp[2] = tx * 0.3; _dp[3] = -0.52; _dp[4] = tx * 0.7; _dp[5] = -0.33; _dp[6] = tx * 1.05; _dp[7] = -0.16; _dp[8] = tx * 1.3; _dp[9] = -0.07;
        _dr[0] = 0.16; _dr[1] = 0.14; _dr[2] = 0.11; _dr[3] = 0.075; _dr[4] = 0.04;
        
        part(c, P.top, 0.07, pTaper, _dp, _dr);
        for (let i = 3; i >= 0; i--) { const mx = lerp(_dp[i * 2], _dp[i * 2 + 2], 0.5), my = lerp(_dp[i * 2 + 1], _dp[i * 2 + 3], 0.5) - _dr[i] * 0.2; spikes(c, K, mx, my, mx, my, 1, 0.07 - i * 0.01, 0.07 - i * 0.01); }

      } else {
        const tx = 0.55 + sin(sw) * 0.05;
        c.moveTo(0.1, -0.75); c.quadraticCurveTo(0.35, -0.7, tx, -0.3 + sin(sw) * 0.04); c.quadraticCurveTo(0.35, -0.45, 0.12, -0.5); c.closePath();
        c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke(); c.fillStyle = P.top; c.fill();
      }
    },
    torso(c, K) {
      const P = K.P;
      pelvis(c, K);
      jacket(c, K, P.top);
      clipTorso(c, K);
      if (!K.back) {
        part(c, P.belly, 0.04, pEll, 0, -0.82, 0.17, 0.25, 0);
        c.strokeStyle = dk(P.belly); c.lineWidth = 0.016;
        for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(-0.13 + abs(k - 1.5) * 0.02, -0.98 + k * 0.1); c.quadraticCurveTo(0, -0.95 + k * 0.1, 0.13 - abs(k - 1.5) * 0.02, -0.98 + k * 0.1); c.stroke(); }
      } else {
        c.fillStyle = rgba(dk(P.top), 0.5);
        for (let k = 0; k < 5; k++) { c.beginPath(); pCirc(c, (k & 1 ? 0.15 : -0.16), -1.0 + k * 0.08, 0.035); c.fill(); }
      }
      c.restore();
    },
    back(c, K) {
      if (K.back) { this.tail(c, K); if (!K.gear) spikes(c, K, 0, -1.12, 0, -0.68, 5, 0.085, 0.06); }
      else this.tail(c, K);
    },
    hand(c, K, A) {
      const P = K.P;
      part(c, P.top, 0.03, pCirc, A.cx, A.cy, 0.078 * A.sc);
      for (let k = -1; k <= 1; k++) part(c, '#fffdf5', 0, pEll, A.cx + k * 0.035 * A.sc, A.cy + 0.06 * A.sc, 0.017 * A.sc, 0.025 * A.sc, 0);
    },
    head(c, K) {
      const P = K.P, t = K.t;
      if (K.back) {
        for (let i = 0; i < 2; i++) part(c, P.top, 0.03, pCirc, (i ? 1 : -1) * 0.17, -0.31, 0.085);   // Dino-Augenhügel
        part(c, P.top, 0.09, pEll, 0, -0.02, 0.38, 0.37, 0);
        c.save(); c.beginPath(); pEll(c, 0, -0.02, 0.38, 0.37, 0); c.clip();
        c.fillStyle = rgba(dk(P.top), 0.45);
        for (let k = 0; k < 6; k++) { c.beginPath(); pCirc(c, -0.24 + (k % 3) * 0.24 + (k > 2 ? 0.12 : 0), -0.1 + (k > 2 ? 0.2 : 0), 0.04); c.fill(); }
        c.restore();
        spikes(c, K, 0, -0.32, 0, 0.3, 5, 0.085, 0.06);
        if (K.diver) diveMask(c, K, 0.38, 0.05);
      } else {
        spikes(c, K, -0.1, -0.42, 0.25, -0.33, 3, 0.09, 0.07);
        part(c, P.top, 0.09, pEll, 0, -0.02, 0.4, 0.39, 0);
        // Gesichtsöffnung
        part(c, P.skin, 0.06, pEll, 0, 0.08, 0.27, 0.25, 0);
        c.save(); c.beginPath(); pEll(c, 0, 0.08, 0.27, 0.25, 0); c.clip();
        cloud(c, P.hair, -0.12, -0.12, 0.09, 5); cloud(c, P.hair, 0.1, -0.13, 0.09, 5);
        c.restore();
        if (K.diver) diveMask(c, K, 0.38, 0.08);
        else face(c, K, { ey: 0.08, my: 0.2, ex: 0.1, er: 0.88 });
        // Zähne am Kapuzenrand
        for (let k = -3; k <= 3; k++) {
          const a = -PI / 2 + k * 0.33, x = cos(a) * 0.27, y = 0.08 + sin(a) * 0.25;
          c.beginPath(); c.moveTo(x - 0.03, y - 0.005); c.lineTo(x + 0.03, y - 0.005); c.lineTo(x * 0.92, y + 0.055); c.closePath();
          c.lineWidth = LW * 1.5; c.strokeStyle = OUT; c.stroke(); c.fillStyle = '#ffffff'; c.fill();
        }
        // Dino-Augen oben auf der Kapuze
        for (let i = 0; i < 2; i++) {
          const sd = i ? 1 : -1, bl = (t % 4.3) < 0.12;
          part(c, '#ffffff', 0.02, pEll, sd * 0.16, -0.3, 0.075, bl ? 0.015 : 0.075, 0);
          if (!bl) { fillP(c, '#1a1426', pCirc, sd * 0.16 + J.look * 0.015, -0.29, 0.04); glint(c, sd * 0.16 - 0.015, -0.31, 0.013); }
        }
        fillP(c, dk2(P.top), pEll, -0.05, -0.17, 0.018, 0.012, 0); fillP(c, dk2(P.top), pEll, 0.05, -0.17, 0.018, 0.012, 0);
      }
    },
  };

  // ------------------------------------------------------------------ Katalog
  const CAST = [
    { id: 'juna', name: 'Juna', bio: 'Flitzt mit ihrem Sternen-Rucksack durch jede Stadt und kennt alle Abkürzungen.', price: 0, unlock: {},
      skins: [{ id: 'classic', name: 'Windjacke', price: 0 }, { id: 'herbst', name: 'Herbstlaub', price: 400 }, { id: 'winter', name: 'Schneeflocke', price: 700 }] },
    { id: 'theo', name: 'Theo', bio: 'Liest beim Laufen Wörterbücher – und hört dabei Musik.', price: 600, unlock: {},
      skins: [{ id: 'classic', name: 'Bücherwurm', price: 0 }, { id: 'forscher', name: 'Forscher', price: 450 }, { id: 'nacht', name: 'Nachteule', price: 750 }] },
    { id: 'kofi', name: 'Kofi', bio: 'Trifft jeden Korb und springt höher als alle anderen.', price: 900, unlock: { stars: 6 },
      skins: [{ id: 'classic', name: 'Heimtrikot', price: 0 }, { id: 'auswaerts', name: 'Auswärtstrikot', price: 500 }, { id: 'tuerkis', name: 'Türkis-Team', price: 800 }] },
    { id: 'mira', name: 'Mira', bio: 'Springt in jede Pfütze – je größer, desto besser!', price: 1200, unlock: { stars: 12 },
      skins: [{ id: 'classic', name: 'Regenwetter', price: 0 }, { id: 'meer', name: 'Meeresblau', price: 600 }] },
    { id: 'pip', name: 'Pip', bio: 'Ein neugieriger Waschbär, der alles einsammelt, was glänzt.', price: 1600, unlock: { stars: 20 },
      skins: [{ id: 'classic', name: 'Petrol-Weste', price: 0 }, { id: 'abenteuer', name: 'Abenteurer', price: 700 }] },
    { id: 'lumi', name: 'Lumi', bio: 'Ein kleiner Roboter, der jedes Wort in 1000 Sprachen piepsen kann.', price: 2000, unlock: { stars: 30 },
      skins: [{ id: 'classic', name: 'Schneeweiß', price: 0 }, { id: 'koralle', name: 'Koralle', price: 800 }, { id: 'galaxie', name: 'Galaxie', price: 1200 }] },
    { id: 'uhu', name: 'Professor Uhu', bio: 'Weiß fast alles und erklärt es gern – auch nachts um drei.', price: 2500, unlock: { stars: 42 },
      skins: [{ id: 'classic', name: 'Tweed', price: 0 }, { id: 'schnee', name: 'Schnee-Eule', price: 900 }] },
    { id: 'nova', name: 'Nova', bio: 'Trainiert für ihre erste Reise zum Mond – Schritt für Schritt.', price: 3000, unlock: { stars: 56 },
      skins: [{ id: 'classic', name: 'Startrampe', price: 0 }, { id: 'mars', name: 'Mars-Mission', price: 900 }, { id: 'nebel', name: 'Sternennebel', price: 1300 }] },
    { id: 'ozzy', name: 'Ozzy', bio: 'Sein Brett hat er immer dabei – für den Fall der Fälle.', price: 3500, unlock: { stars: 72 },
      skins: [{ id: 'classic', name: 'Karo-Rot', price: 0 }, { id: 'blau', name: 'Karo-Blau', price: 900 }, { id: 'sonne', name: 'Sonnenuntergang', price: 1300 }] },
    { id: 'rosa', name: 'Rosa', bio: 'Sammelt Anstecker aus jeder Stadt und malt die Welt bunt.', price: 4000, unlock: { stars: 90 },
      skins: [{ id: 'classic', name: 'Jeans-Look', price: 0 }, { id: 'mint', name: 'Minze', price: 1000 }, { id: 'sonne', name: 'Sommer', price: 1400 }] },
    { id: 'vela', name: 'Vela die Sternwächterin', bio: 'Bewacht nachts die Sterne. Ihre Handschuhe leuchten den Weg.', price: 5000, unlock: { stars: 115 },
      skins: [{ id: 'classic', name: 'Nachthimmel', price: 0 }, { id: 'morgenrot', name: 'Morgenrot', price: 1200 }, { id: 'polarlicht', name: 'Polarlicht', price: 1600 }] },
    { id: 'dani', name: 'Dino-Dani', bio: 'Trägt am liebsten das Dino-Kostüm – auch in der Schule.', price: 6000, unlock: { stars: 140 },
      skins: [{ id: 'classic', name: 'Waldgrün', price: 0 }, { id: 'feuer', name: 'Feuer-Dino', price: 1200 }, { id: 'eis', name: 'Eis-Dino', price: 1600 }] },
  ];

  const BOARDS = [
    { id: 'wolke', name: 'Wolkengleiter', price: 0, trail: 'spark', deck: '#7dd3fc', rim: '#0284c7', glow: '#a5f3fc', pat: 'clouds' },
    { id: 'regenbogen', name: 'Regenbogen-Rakete', price: 800, trail: 'rainbow', deck: '#ffffff', rim: '#8b5cf6', glow: '#f9a8d4', pat: 'rainbow' },
    { id: 'lava', name: 'Lava-Flitzer', price: 1200, trail: 'fire', deck: '#3b1a1a', rim: '#f97316', glow: '#fb923c', pat: 'lava' },
    { id: 'blatt', name: 'Blattsegler', price: 1200, trail: 'leaf', deck: '#7cb518', rim: '#3f6212', glow: '#d9f99d', pat: 'leaf' },
    { id: 'blubber', name: 'Blubberbrett', price: 1500, trail: 'bubbles', deck: '#22d3ee', rim: '#0e7490', glow: '#cffafe', pat: 'bubbles' },
    { id: 'pixel', name: 'Pixel-Pfeil', price: 2000, trail: 'pixel', deck: '#1e1b4b', rim: '#22c55e', glow: '#4ade80', pat: 'pixel' },
    { id: 'sternen', name: 'Sternenstaub', price: 2500, trail: 'stars', deck: '#23185e', rim: '#fbbf24', glow: '#fde68a', pat: 'stars' },
    { id: 'frost', name: 'Frostkufe', price: 3000, trail: 'snow', deck: '#e0f2fe', rim: '#3b82f6', glow: '#bae6fd', pat: 'ice' },
  ];
  const BOARD_BY = {}; BOARDS.forEach(b => { BOARD_BY[b.id] = b; });

  // Kits vervollständigen
  for (const id in KIT) {
    const k = KIT[id];
    k.G = Object.assign({}, BASE_G, k.g || {});
    if (k.legColor) for (const s in k.pal) k.pal[s].leg = k.pal[s][k.legColor];
  }

  // ------------------------------------------------------------------ Kontext
  const K = { back: true, t: 0, P: null, kit: null, st: 'run', diver: false, gear: null, lean: 0 };
  const EMPTY = {};
  const DEF_LOOK = { char: 'juna', skin: 'classic', board: 'wolke' };
  function palOf(kit, skin) { return kit.pal[skin] || kit.pal.classic; }
  function setLW(s) { LW = max(0.022, 1.1 / max(1, s)); }

  function drawHead(c) {
    const kit = K.kit, G = kit.G, P = K.P;
    c.save(); c.translate(J.hdx, -G.headY + J.hdy); c.rotate(J.hrot);
    kit.head(c, K);
    c.restore();
  }
  function drawGear(c) {
    if (K.gear === 'jet') jetpack(c, K);
    else if (K.gear === 'diver') divingTank(c, K);
  }

  function renderBody(c) {
    const kit = K.kit, back = K.back;
    c.save();
    c.rotate(J.rot);
    c.translate(0, -J.rootY);
    if (!back) { drawGear(c); kit.back(c, K); }
    for (let i = 0; i < 2; i++) if (SOL.A[i].near < -0.04) drawArm(c, K, SOL.A[i], i);
    const l0 = SOL.L[0], l1 = SOL.L[1];
    if (l0.near <= l1.near) { drawLeg(c, K, l0); drawLeg(c, K, l1); } else { drawLeg(c, K, l1); drawLeg(c, K, l0); }
    if (kit !== KIT.lumi && kit !== KIT.uhu && kit !== KIT.dani) {   // Hals (unter dem Kragen)
      const G = kit.G; tube(c, K.P.skin, 0.14, J.hdx * 0.5, -G.sy + 0.06, J.hdx, -G.headY + 0.22);
    }
    kit.torso(c, K);
    if (back) { kit.back(c, K); drawGear(c); }
    drawHead(c);
    for (let i = 0; i < 2; i++) if (SOL.A[i].near >= -0.04) drawArm(c, K, SOL.A[i], i);
    if (J.expr === 'dizzy') dizzyStars(c);
    c.restore();
  }
  function dizzyStars(c) {
    const G = K.kit.G, t = K.t;
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * TAU / 3, x = cos(a) * 0.3, y = -G.headY - 0.48 + sin(a) * 0.08;
      part(c, '#ffd23f', 0, pStar, x, y, 0.075, 0.032, 5, a);
    }
  }

  // Zusammengerollt als Kugel (Rollen): Merkmale wandern über die Kugel nach oben
  function drawBall(c) {
    const P = K.P, kit = K.kit, t = K.t, R = 0.43, cy = -0.44;
    const bc = kit === KIT.lumi ? P.shell : P.top;
    // Bewegungsbögen links/rechts
    c.save(); c.strokeStyle = '#ffffff'; c.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1;
      for (let k = 0; k < 2; k++) { c.globalAlpha = 0.55 - k * 0.25; c.lineWidth = 0.04 - k * 0.015; c.beginPath(); c.arc(0, cy, R + 0.09 + k * 0.08, sd > 0 ? -0.7 : PI - 0.35, sd > 0 ? 0.35 : PI + 0.7); c.stroke(); }
    }
    c.restore();
    part(c, bc, 0.1, pCirc, 0, cy, R);
    c.save(); c.beginPath(); pCirc(c, 0, cy, R); c.clip();
    const a = t * 16;
    // Breitengrade, die über die Kugel nach oben wandern (Vorwärtsrolle)
    c.lineWidth = 0.03; c.strokeStyle = rgba(dk(bc), 0.55);
    for (let k = 0; k < 3; k++) {
      const ph = frac(t * 2.6 + k / 3), yy = cy + R * (1 - 2 * ph) * 0.95, w = Math.sqrt(max(0, R * R - (yy - cy) * (yy - cy)));
      c.beginPath(); c.ellipse(0, yy, w, w * 0.28, 0, 0, PI); c.stroke();
    }
    const hc = P.hat || P.cap || (kit.ball.head === 'hair' ? P.hair : kit.ball.head === 'fur' ? P.fur : kit.ball.head === 'shell' ? P.trim : kit.ball.head === 'helmet' ? '#bfe6ff' : P.top);
    feat(c, hc, 0, a, 0.25, cy, R);
    if (P.bobble) feat(c, P.bobble, 0, a - 0.55, 0.09, cy, R);
    const hand = kit === KIT.nova ? P.glove : kit === KIT.lumi ? P.shell : kit === KIT.uhu ? P.fur : P.hand || P.skin;
    const shoe = P.shoe || P.boot || P.paw || (kit === KIT.lumi ? P.shell : kit === KIT.uhu ? P.beak : P.top);
    const legC = (P.legs || kit.legs) === 'shorts' || (P.legs || kit.legs) === 'skin' ? (P.leg || P.skin) : P.pants;
    const backC = P.bag || P.pack || P.cape || P.deck || P.spike || P.belly || dk(bc);
    feat(c, hand, -0.3, a + PI * 0.5, 0.075, cy, R);
    feat(c, hand, 0.3, a + PI * 0.5, 0.075, cy, R);
    feat(c, legC, -0.13, a + PI * 0.95, 0.12, cy, R);
    feat(c, legC, 0.13, a + PI * 0.95, 0.12, cy, R);
    feat(c, shoe, -0.15, a + PI * 1.25, 0.1, cy, R);
    feat(c, shoe, 0.15, a + PI * 1.25, 0.1, cy, R);
    if (kit.ball.spikes) for (let k = 0; k < 12; k++) feat(c, P.spike, 0, a + k * 0.52, 0.055, cy, R);
    else feat(c, backC, 0, a + PI * 1.62, 0.17, cy, R);
    c.restore();
    c.beginPath(); pCirc(c, 0, cy, R); c.lineWidth = LW * 2; c.strokeStyle = OUT; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); pEll(c, -0.17, cy - 0.22, 0.09, 0.05, -0.6); c.fill();
    // Staub
    for (let k = 0; k < 4; k++) {
      const ph = frac(t * 2.5 + k / 4), sd = k & 1 ? 1 : -1;
      c.fillStyle = rgba('#ffffff', 0.4 * (1 - ph)); c.beginPath(); pCirc(c, sd * (0.25 + ph * 0.3), -0.02 + ph * 0.1, 0.05 + ph * 0.07); c.fill();
    }
  }
  function feat(c, col, x, ang, r, cy, R) {
    const d = cos(ang);
    if (d <= 0.05) return;
    const y = cy - sin(ang) * R * 0.78;
    part(c, col, r * 0.3, pEll, x * (0.6 + 0.4 * d), y, r, r * (0.3 + 0.7 * d), 0);
  }

  // ------------------------------------------------------------------ Schwebebretter
  function pDeckBack(c, y) {
    c.moveTo(-0.47, -0.13 + y);
    c.lineTo(-0.33, -0.32 + y);
    c.quadraticCurveTo(0, -0.43 + y, 0.33, -0.32 + y);
    c.lineTo(0.47, -0.13 + y);
    c.quadraticCurveTo(0.48, -0.08 + y, 0.4, -0.075 + y);
    c.quadraticCurveTo(0, -0.03 + y, -0.4, -0.075 + y);
    c.quadraticCurveTo(-0.48, -0.08 + y, -0.47, -0.13 + y); c.closePath();
  }
  function pDeckSide(c, y) {
    c.moveTo(-0.7, y);
    c.quadraticCurveTo(-0.94, y, -0.99, y - 0.21);
    c.quadraticCurveTo(-0.9, y - 0.15, -0.72, y - 0.14);
    c.lineTo(0.7, y - 0.14);
    c.quadraticCurveTo(0.92, y - 0.15, 1.02, y - 0.27);
    c.quadraticCurveTo(1.0, y, 0.7, y);
    c.closePath();
  }
  function boardPattern(c, B, t, side) {
    const W = 1.0;
    switch (B.pat) {
      case 'clouds': c.fillStyle = 'rgba(255,255,255,0.85)'; for (let k = 0; k < 5; k++) { c.beginPath(); pCloud(c, -0.8 + k * 0.4, -0.3 + (k & 1) * 0.05, 0.1, 5); c.fill(); } break;
      case 'rainbow': for (let i = 0; i < 6; i++) { c.fillStyle = RAINBOW[i]; if (side) c.fillRect(-1.1, -0.345 + i * 0.024, 2.2, 0.026); else { c.beginPath(); c.moveTo(-0.37 + i * 0.124, 0); c.lineTo(-0.37 + (i + 1) * 0.124, 0); c.lineTo(-0.2 + (i + 1) * 0.067, -0.5); c.lineTo(-0.2 + i * 0.067, -0.5); c.closePath(); c.fill(); } } break;
      case 'lava': {
        c.strokeStyle = B.rim; c.lineWidth = 0.025; c.lineJoin = 'round';
        const g = 0.6 + 0.4 * sin(t * 4);
        c.globalAlpha = g;
        c.beginPath(); c.moveTo(-0.9, -0.3); c.lineTo(-0.5, -0.2); c.lineTo(-0.3, -0.35); c.lineTo(0.1, -0.22); c.lineTo(0.35, -0.38); c.lineTo(0.8, -0.25);
        c.moveTo(-0.3, -0.35); c.lineTo(-0.2, -0.5); c.moveTo(0.1, -0.22); c.lineTo(0.2, -0.1); c.stroke();
        c.strokeStyle = '#ffd23f'; c.lineWidth = 0.01; c.stroke(); c.globalAlpha = 1; break;
      }
      case 'leaf': c.strokeStyle = '#d9f99d'; c.lineWidth = 0.02; c.beginPath(); c.moveTo(-1, -0.28); c.lineTo(1, -0.28); for (let k = -4; k <= 4; k++) { c.moveTo(k * 0.2, -0.28); c.lineTo(k * 0.2 + 0.1, -0.42); c.moveTo(k * 0.2, -0.28); c.lineTo(k * 0.2 + 0.1, -0.14); } c.stroke(); break;
      case 'bubbles': c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 0.015; for (let k = 0; k < 9; k++) { c.beginPath(); pCirc(c, -0.85 + k * 0.21, -0.25 - (k % 3) * 0.08, 0.035 + (k % 2) * 0.02); c.stroke(); } break;
      case 'pixel': for (let k = 0; k < 40; k++) { const on = hash01(k + Math.floor(t * 3) * 7) > 0.55; if (!on) continue; c.fillStyle = k & 1 ? B.rim : B.glow; c.fillRect(-1 + (k % 20) * 0.1, -0.5 + Math.floor(k / 20) * 0.1 + 0.15, 0.08, 0.08); } break;
      case 'stars': for (let k = 0; k < 9; k++) { c.fillStyle = k % 3 ? '#fde68a' : '#ffffff'; c.beginPath(); pStar(c, -0.85 + k * 0.21, -0.25 - (k % 3) * 0.08, 0.04, 0.017, 5, k); c.fill(); } break;
      case 'ice': c.strokeStyle = '#ffffff'; c.lineWidth = 0.018; c.beginPath(); for (let k = -4; k <= 4; k++) { c.moveTo(k * 0.2, -0.45); c.lineTo(k * 0.2 + 0.1, -0.3); c.lineTo(k * 0.2, -0.1); } c.stroke(); c.strokeStyle = rgba(B.rim, 0.5); c.beginPath(); c.moveTo(-1, -0.3); c.lineTo(1, -0.3); c.stroke(); break;
    }
  }
  // Partikel der Leuchtspur. (x0,y0) Start, (dx,dy) Richtung (Einheitsvektor), len Länge, spread Breite
  function trailParticles(c, B, t, x0, y0, dx, dy, len, spread, n) {
    const nx = -dy, ny = dx;
    for (let i = 0; i < n; i++) {
      const ph = frac(t * 1.4 + i * 0.618034), h = hash01(i * 7 + 3) - 0.5;
      const along = ph * len, off = h * spread * (0.4 + ph);
      const x = x0 + dx * along + nx * off, y = y0 + dy * along + ny * off, a = (1 - ph);
      const s = 0.05 * (1 - ph * 0.5);
      switch (B.trail) {
        case 'spark': c.fillStyle = rgba(i & 1 ? '#ffffff' : B.glow, a); c.beginPath(); pStar(c, x, y, s * 1.2, s * 0.3, 4, ph * 3); c.fill(); break;
        case 'rainbow': c.fillStyle = rgba(RAINBOW[i % 6], a * 0.9); c.beginPath(); pCirc(c, x, y, s * 0.9); c.fill(); break;
        case 'fire': c.fillStyle = rgba(ph < 0.3 ? '#fff3b0' : ph < 0.6 ? '#ffb347' : '#ff5a36', a); c.beginPath(); pCirc(c, x, y - ph * 0.1, s * (1.3 - ph)); c.fill(); break;
        case 'leaf': c.save(); c.translate(x, y); c.rotate(t * 3 + i); c.fillStyle = rgba(i % 3 ? '#a3e635' : '#facc15', a); c.beginPath(); pEll(c, 0, 0, s * 1.2, s * 0.55, 0); c.fill(); c.restore(); break;
        case 'bubbles': c.strokeStyle = rgba('#ffffff', a); c.lineWidth = 0.012; c.beginPath(); pCirc(c, x, y, s * (0.6 + ph)); c.stroke(); break;
        case 'pixel': c.fillStyle = rgba(i & 1 ? B.glow : B.rim, a); c.fillRect(x - s * 0.6, y - s * 0.6, s * 1.2, s * 1.2); break;
        case 'stars': c.fillStyle = rgba(i % 3 ? '#fde68a' : '#ffffff', a); c.beginPath(); pStar(c, x, y, s * 1.1, s * 0.45, 5, ph * 4); c.fill(); break;
        case 'snow': c.strokeStyle = rgba('#ffffff', a); c.lineWidth = 0.012; c.beginPath(); for (let k = 0; k < 3; k++) { const aa = k * PI / 3 + ph * 2; c.moveTo(x - cos(aa) * s, y - sin(aa) * s); c.lineTo(x + cos(aa) * s, y + sin(aa) * s); } c.stroke(); break;
      }
    }
  }
  function ribbon(c, B, t, x0, y0, x1, y1, w0, w1) {
    // weiches Leuchtband (Verlauf) – wird pro Aufruf erzeugt (nur 1–2 je Bild)
    const g = c.createLinearGradient(x0, y0, x1, y1);
    if (B.trail === 'rainbow') { for (let i = 0; i < 6; i++) g.addColorStop(i / 5, rgba(RAINBOW[i], 0.55 * (1 - i / 6))); }
    else { g.addColorStop(0, rgba(B.glow, 0.75)); g.addColorStop(0.5, rgba(B.glow, 0.3)); g.addColorStop(1, rgba(B.glow, 0)); }
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const wav = sin(t * 9) * 0.03;
    c.fillStyle = g; c.beginPath();
    c.moveTo(x0 + nx * w0, y0 + ny * w0);
    c.quadraticCurveTo((x0 + x1) / 2 + nx * (w0 + w1) * 0.5 + wav, (y0 + y1) / 2 + ny * (w0 + w1) * 0.5, x1 + nx * w1, y1 + ny * w1);
    c.lineTo(x1 - nx * w1, y1 - ny * w1);
    c.quadraticCurveTo((x0 + x1) / 2 - nx * (w0 + w1) * 0.5 + wav, (y0 + y1) / 2 - ny * (w0 + w1) * 0.5, x0 - nx * w0, y0 - ny * w0);
    c.closePath(); c.fill();
  }
  // Brett von hinten (unter der laufenden Figur); lokale Einheiten, Boden y=0
  function boardBack(c, B, t) {
    const hov = sin(t * 5) * 0.02;
    c.scale(1.12, 1.12);
    // Leuchtspur zur Kamera hin (nach unten)
    ribbon(c, B, t, 0, -0.06 + hov, 0, 0.9, 0.36, 0.62);
    trailParticles(c, B, t, 0, -0.05 + hov, 0, 1, 0.95, 0.8, 16);
    c.save(); c.globalAlpha = 0.5; c.fillStyle = B.glow; c.beginPath(); pEll(c, 0, 0.0, 0.5, 0.08, 0); c.fill(); c.restore();
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1;
      part(c, '#3d4459', 0, pRR, sd * 0.24 - 0.1, -0.06 + hov, 0.2, 0.07, 0.03);
      c.save(); c.globalAlpha = 0.7 + 0.3 * sin(t * 9 + i); fillP(c, B.glow, pEll, sd * 0.24, 0.015 + hov, 0.085, 0.03, 0); c.restore();
      fillP(c, '#ffffff', pEll, sd * 0.24, 0.012 + hov, 0.045, 0.012, 0);
    }
    part(c, B.rim, 0, pDeckBack, 0.065 + hov);
    part(c, B.deck, 0.05, pDeckBack, hov);
    c.save(); c.beginPath(); pDeckBack(c, hov); c.clip(); c.translate(0, hov + 0.06); c.scale(0.55, 0.8); boardPattern(c, B, t, false); c.restore();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); pEll(c, -0.17, -0.31 + hov, 0.12, 0.025, -0.15); c.fill();
    fillP(c, B.glow, pRR, -0.42, -0.02 + hov, 0.84, 0.025, 0.012);
  }
  // Brett von der Seite (Shop/Vorschau); X,Y = Boden unter Brettmitte
  function boardSide(c, B, t) {
    const hov = sin(t * 3) * 0.04, y = -0.42 + hov;
    ribbon(c, B, t, -0.8, y - 0.05, -2.1, y + 0.05, 0.08, 0.2);
    trailParticles(c, B, t, -0.8, y - 0.05, -1, 0, 1.3, 0.35, 16);
    c.save(); c.globalAlpha = 0.35 + 0.1 * sin(t * 3); c.fillStyle = B.glow; c.beginPath(); pEll(c, 0, -0.02, 0.8 - hov, 0.07, 0); c.fill(); c.restore();
    c.fillStyle = 'rgba(30,20,60,0.18)'; c.beginPath(); pEll(c, 0, 0, 0.7, 0.05, 0); c.fill();
    for (let i = 0; i < 2; i++) {
      const x = i ? 0.42 : -0.42;
      const cg = c.createLinearGradient(0, y + 0.1, 0, y + 0.4);
      cg.addColorStop(0, rgba(B.glow, 0.55 + 0.2 * sin(t * 8 + i))); cg.addColorStop(1, rgba(B.glow, 0));
      c.fillStyle = cg;
      c.beginPath(); c.moveTo(x - 0.11, y + 0.1); c.lineTo(x + 0.11, y + 0.1); c.lineTo(x + 0.06, y + 0.4); c.lineTo(x - 0.06, y + 0.4); c.closePath(); c.fill();
      part(c, '#3d4459', 0.03, pRR, x - 0.15, y - 0.02, 0.3, 0.12, 0.05);
      c.save(); c.globalAlpha = 0.75 + 0.25 * sin(t * 9 + i); fillP(c, B.glow, pRR, x - 0.12, y + 0.07, 0.24, 0.035, 0.017); c.restore();
      fillP(c, '#ffffff', pRR, x - 0.07, y + 0.077, 0.14, 0.015, 0.007);
    }
    part(c, B.rim, 0, pDeckSide, y + 0.06);
    part(c, B.deck, 0.05, pDeckSide, y);
    c.save(); c.beginPath(); pDeckSide(c, y); c.clip(); c.translate(0, y + 0.2); boardPattern(c, B, t, true); c.restore();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(-0.62, y - 0.125, 1.0, 0.018);
    fillP(c, B.glow, pRR, -0.72, y + 0.035, 1.44, 0.022, 0.011);
  }

  // ------------------------------------------------------------------ öffentliche Zeichenfunktionen
  function prep(c, X, Y, s, look, anim, back) {
    look = look || DEF_LOOK; anim = anim || EMPTY;
    const kit = KIT[look.char] || KIT.juna;
    K.back = back; K.t = anim.t || 0; K.kit = kit; K.P = palOf(kit, look.skin);
    K.st = anim.state || (back ? 'run' : 'idle'); K.diver = !!anim.diver; K.lean = clamp(anim.lean || 0, -1, 1);
    K.gear = K.st === 'jet' ? 'jet' : K.diver ? 'diver' : null;
    setLW(s);
    c.save(); c.translate(X, Y); c.scale(s, s);
    if (anim.invul && (Math.floor(K.t * 14) & 1)) c.globalAlpha *= 0.42;
    return anim;
  }

  function drawBack(c, X, Y, s, look, anim) {
    anim = prep(c, X, Y, s, look, anim, true);
    const t = K.t;
    if (anim.shadow) { c.fillStyle = 'rgba(20,10,40,0.25)'; c.beginPath(); pEll(c, 0, 0, 0.42, 0.1, 0); c.fill(); }
    if (anim.onBoard) {
      const B = BOARD_BY[(look && look.board) || 'wolke'] || BOARDS[0];
      c.save(); c.rotate(K.lean * 0.18); boardBack(c, B, t); c.restore();
      c.translate(0, -0.28 - sin(t * 5) * 0.022);
    }
    if (K.st === 'roll' && !anim.onBoard) { drawBall(c); c.restore(); return; }
    computePose(K.st, t, K.lean, anim.p, !!anim.onBoard);
    solvePose(K);
    renderBody(c);
    c.restore();
  }

  function drawFront(c, X, Y, s, look, anim) {
    anim = prep(c, X, Y, s, look, anim, false);
    const t = K.t;
    computePose(K.st === 'roll' ? 'jump' : K.st, t, -K.lean, anim.p, false);
    solvePose(K);
    if (anim.shadow !== false) {
      const k = 1 - clamp(J.rootY, 0, 0.3);
      c.fillStyle = 'rgba(20,10,40,0.22)'; c.beginPath(); pEll(c, 0, 0.01, 0.46 * k, 0.09 * k, 0); c.fill();
    }
    renderBody(c);
    c.restore();
  }

  function drawBoard(c, X, Y, s, boardId, t, view) {
    const B = BOARD_BY[boardId] || BOARDS[0];
    setLW(s);
    c.save(); c.translate(X, Y); c.scale(s, s);
    if (view === 'back') boardBack(c, B, t || 0); else { c.translate(0.35, 0); boardSide(c, B, t || 0); }
    c.restore();
  }

  VR.Chars = {
    CAST, BOARDS,
    DEFAULT_LOOK: DEF_LOOK,
    drawBack, drawFront, drawBoard,
    get(id) { return CAST.find(ch => ch.id === id) || CAST[0]; },
    board(id) { return BOARD_BY[id] || BOARDS[0]; },
    skinName(id, skin) { const ch = this.get(id); const sk = ch.skins.find(x => x.id === skin); return sk ? sk.name : ch.skins[0].name; },
  };
})();
