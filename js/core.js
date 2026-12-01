// Vokabel-Runner v3 – gemeinsamer Kern: Namensraum, Konstanten, Mathe-Helfer, Projektion.
// Alle anderen Dateien hängen sich an window.VR. Keine ES-Module (klassische <script>-Tags).
'use strict';
window.VR = window.VR || {};

VR.C = {
  LANE_W: 2.4,          // Abstand der Spurmitten (Welt-Einheiten); Spuren: -1, 0, 1
  ROAD_HALF: 3.7,       // halbe Streckenbreite
  CAM: 7,               // Kamera steht CAM Einheiten hinter dem Spieler
  FAR: 120,             // Sichtweite (Objekte weiter weg werden nicht gezeichnet)
  TRAIN_H: 3.0,         // Dachhöhe von Zügen/Containern (begehbar)
  RAMP_LEN: 4.5,        // Länge einer Rampe (steigt linear von 0 auf TRAIN_H)
  PLAYER_H: 1.8,        // Körpergröße der Figur
  ROLL_H: 0.9,          // Höhe beim Rollen/Ducken
  GRAVITY: 30,
  JUMP_V: 10.2,         // ergibt ~1,7 Einheiten Sprunghöhe
  JUMP_V_SPRING: 15.5,  // mit Sprungschuhen (~4 Einheiten, über Züge)
  JET_Y: 6.5,           // Flughöhe mit Raketenrucksack
  LOW_BARRIER_H: 1.0,   // niedrige Sperre: drüberspringen
  HIGH_BARRIER_Y0: 1.25,// hohe Sperre: frei bis 1.25, blockiert 1.25..2.7 → drunter rollen
  HIGH_BARRIER_Y1: 2.7,
  FULL_BARRIER_H: 2.4,  // Vollsperre: Spur wechseln (oder mit Sprungschuhen drüber)
  MAX_HEARTS: 5,
};

VR.util = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, k) => a + (b - a) * k,
  rnd: (a, b) => a + Math.random() * (b - a),
  rint: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  pick: arr => arr[Math.floor(Math.random() * arr.length)],
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  // deterministischer Zufall (für reproduzierbare Level): const r = VR.util.seeded(42); r() → 0..1
  seeded(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; },
  hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; },
  // abgerundetes Rechteck als Pfad (danach fill()/stroke())
  rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  },
  // Farbe aufhellen/abdunkeln: shade('#3b82f6', -0.2) → 20 % dunkler; akzeptiert #rgb/#rrggbb
  shade(hex, k) {
    let h = hex.replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = k < 0 ? 0 : 255, t = Math.abs(k);
    r = Math.round(r + (f - r) * t); g = Math.round(g + (f - g) * t); b = Math.round(b + (f - b) * t);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  },
  // Text so groß wie möglich in Box (w×h) einpassen, bis 3 Zeilen; zentriert um (x,y)
  fitText(c, text, x, y, w, h, color, weight = 800) {
    const F = s => weight + ' ' + s + 'px system-ui, "Segoe UI", Roboto, sans-serif';
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = h * 0.55; c.font = F(size);
    const tw = c.measureText(text).width;
    if (tw <= w) { c.fillText(text, x, y); return size; }
    const one = size * w / tw, sp = text.split(' ');
    let best = null;
    for (let n = 2; n <= 3 && sp.length >= n; n++) {
      const per = Math.ceil(sp.length / n), rows = [];
      for (let i = 0; i < sp.length; i += per) rows.push(sp.slice(i, i + per).join(' '));
      let s2 = h / (rows.length * 1.15); c.font = F(s2);
      const m = Math.max(...rows.map(r => c.measureText(r).width));
      if (m > w) s2 *= w / m;
      if (!best || s2 > best.s) best = { s: s2, rows };
    }
    if (best && best.s > one * 1.1) {
      c.font = F(best.s); const n = best.rows.length;
      best.rows.forEach((r, i) => c.fillText(r, x, y + (i - (n - 1) / 2) * best.s * 1.1));
      return best.s;
    }
    c.font = F(one); c.fillText(text, x, y); return one;
  },
};

// Steuerungstexte: auf Geräten ohne Touchscreen (PC/Chrome-Erweiterung) Tasten statt Wischgesten nennen
VR.noTouch = !(('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.matchMedia && matchMedia('(pointer: coarse)').matches));
VR.controlText = function (s) {
  if (!VR.noTouch || !s) return s;
  return String(s)
    .replace(/Wisch nach oben/g, 'Drück ↑').replace(/Wisch nach unten/g, 'Drück ↓')
    .replace(/Wisch nach links/g, 'Drück ←').replace(/Wisch nach rechts/g, 'Drück →')
    .replace(/Wisch zur Seite/g, 'Drück ← oder →').replace(/[Ww]isch/g, 'Drück');
};

// Kamera/Projektion. Pro Frame: view.update(W, H, camX, camY).
// Weltkoordinaten: x quer (Spur * LANE_W), y hoch (Boden 0), z = Abstand VOR dem Spieler (Spieler bei z=0).
// proj(x,y,z) → { X, Y (Bildschirmpixel), s (Pixel pro Welt-Einheit in dieser Tiefe) }
VR.makeView = function () {
  const v = {
    W: 0, H: 0, hy: 0, F: 1, camH: 5, cx: 0, camX: 0, camY: 0,
    update(W, H, camX = 0, camY = 0) {
      this.W = W; this.H = H; this.hy = H * 0.36; this.cx = W / 2;
      this.F = Math.min(W * 0.31, H * 0.26) * VR.C.CAM / VR.C.LANE_W;
      this.camH = (H * 0.80 - this.hy) * VR.C.CAM / this.F;   // Boden bei z=0 liegt auf 80 % Bildhöhe
      this.camX = camX; this.camY = camY;
    },
    proj(x, y, z) {
      const d = Math.max(z + VR.C.CAM, 0.35), s = this.F / d;
      return { X: this.cx + (x - this.camX) * s, Y: this.hy + (this.camH + this.camY - y) * s, s };
    },
  };
  return v;
};
