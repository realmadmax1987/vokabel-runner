// Vokabel-Runner v3 – Objekt-Grafik: Fahrzeuge (12 Stile), Rampen, Sperren, Münzen, Items.
//
//   VR.ObjRender.draw(c, view, obj, z, env)        env = { t, world, speed }
//   VR.ObjRender.drawItemIcon(c, x, y, size, kind) Item-Symbol (HUD/Shop), zentriert in size×size
//
// Alles wird perspektivisch korrekt über die Kamera aus core.js projiziert (eigene, allokationsfreie
// Projektion mit denselben Formeln wie view.proj). Fahrzeuge sind Profil-Extrusionen: der Querschnitt
// (Profil) wird entlang der Strecke gezogen; sichtbare Seitenflächen hängen von Spur und Kamera ab.
'use strict';
(function () {
  const VR = window.VR;
  const C = VR.C, U = VR.util;
  const TH = C.TRAIN_H, CAM = C.CAM, TAU = Math.PI * 2;
  const ZN = -CAM + 0.5;                  // nahe Schnittebene (alles davor wird abgeschnitten)
  const NIGHT = { castle: 1, moon: 1, space: 1, underwater: 1 };

  // ---------------------------------------------------------------- Zustand pro Zeichenaufruf
  let V = null, c = null, PX = 0, PY = 0, PS = 1, OY = 0, T = 0, NITE = false, WID = '';

  // Farb-Cache für shade(), damit pro Frame keine Strings neu berechnet werden
  const SH = new Map();
  function sh(col, k) {
    if (!k || col.charCodeAt(0) !== 35) return col;
    k = Math.round(k * 100) / 100;
    const key = col + k;
    let r = SH.get(key);
    if (r === undefined) { r = U.shade(col, k); SH.set(key, r); }
    return r;
  }
  function alpha(hex, a) {          // '#rrggbb' → 'rgba(...)' (gecacht)
    const key = hex + '@' + a;
    let r = SH.get(key);
    if (r === undefined) {
      const n = parseInt(hex.slice(1), 16);
      r = 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
      SH.set(key, r);
    }
    return r;
  }

  // Projektion (identisch zu view.proj, aber ohne Objekt-Allokation); OY = Zeichenversatz nach oben
  function P(x, y, z) {
    const d = z + CAM, dd = d > 0.35 ? d : 0.35;
    PS = V.F / dd;
    PX = V.cx + (x - V.camX) * PS;
    PY = V.hy + (V.camH + V.camY - y - OY) * PS;
  }
  const camHt = () => V.camH + V.camY - OY;   // Kamerahöhe relativ zum (versetzten) Objekt
  function M(x, y, z) { P(x, y, z); c.moveTo(PX, PY); }
  function L(x, y, z) { P(x, y, z); c.lineTo(PX, PY); }
  function qX(x, y0, y1, z0, z1) { c.beginPath(); M(x, y0, z0); L(x, y1, z0); L(x, y1, z1); L(x, y0, z1); c.closePath(); }
  function qY(x0, x1, y, z0, z1) { c.beginPath(); M(x0, y, z0); L(x1, y, z0); L(x1, y, z1); L(x0, y, z1); c.closePath(); }
  function qZ(x0, x1, y0, y1, z) { c.beginPath(); M(x0, y0, z); L(x1, y0, z); L(x1, y1, z); L(x0, y1, z); c.closePath(); }
  function fill(col) { c.fillStyle = col; c.fill(); }
  function wline(x0, y0, z0, x1, y1, z1, w, col) {
    if (z0 < ZN || z1 < ZN) return;
    c.beginPath(); M(x0, y0, z0); P(x1, y1, z1); c.lineTo(PX, PY);
    c.lineWidth = Math.max(0.6, w * PS); c.strokeStyle = col; c.stroke();
  }

  // Quader (sichtbare Flächen: Seite je nach Kamera, Deckel, Front)
  function box(x0, x1, y0, y1, z0, z1, top, front, side) {
    if (z1 <= ZN) return;
    const za = z0 < ZN ? ZN : z0;
    if (side) {
      if (V.camX < x0) { qX(x0, y0, y1, za, z1); fill(side); }
      else if (V.camX > x1) { qX(x1, y0, y1, za, z1); fill(side); }
    }
    if (top && camHt() > y1) { qY(x0, x1, y1, za, z1); fill(top); }
    if (front && z0 >= ZN) { qZ(x0, x1, y0, y1, z0); fill(front); }
  }

  // ---------------------------------------------------------------- lokale Front-Zeichnung
  // Nach frontBegin(x, z) ist das Koordinatensystem: Welt-Einheiten, x quer, y nach OBEN, Ursprung am Boden.
  function frontBegin(x, z) { P(x, 0, z); c.save(); c.translate(PX, PY); c.scale(PS, -PS); return PS; }
  function lr(x, y, w, h, r, col) { U.rr(c, x, y, w, h, r); c.fillStyle = col; c.fill(); }
  function lc(x, y, r, col) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = col; c.fill(); }
  function lpoly(a, col) { c.beginPath(); c.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]); c.closePath(); c.fillStyle = col; c.fill(); }
  function lline(x0, y0, x1, y1, w, col) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
  function ltext(str, x, y, size, col, weight) {
    c.save(); c.translate(x, y); c.scale(size / 40, -size / 40);
    c.font = (weight || 900) + ' 40px system-ui, "Segoe UI", Roboto, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(str, 0, 2); c.restore();
  }
  // Scheibe mit Spiegelung
  function lglass(x, y, w, h, r, F, tint) {
    lr(x, y, w, h, r, tint || F.glass);
    if (F.s < 9) return;
    // Spiegelung: zwei schräge Lichtstreifen, rechnerisch innerhalb der Scheibe (kein clip nötig)
    const k = Math.min(w, h), x0 = x + w * 0.1, i = r * 0.6, top = y + h - i, bot = y + i;
    c.fillStyle = F.night ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.17)';
    c.beginPath(); c.moveTo(x0, bot); c.lineTo(x0 + k * 0.28, bot); c.lineTo(x0 + k * 0.7, top); c.lineTo(x0 + k * 0.42, top); c.fill();
    c.beginPath(); c.moveTo(x0 + k * 0.4, bot); c.lineTo(x0 + k * 0.48, bot); c.lineTo(x0 + k * 0.84, top); c.lineTo(x0 + k * 0.76, top); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(x + i * 0.5, y, w - i, h * 0.1);
  }
  // Scheinwerfer: aus (Chromring + Glas) oder an (hell + Leuchthof, später in glowPass)
  function llamp(x, y, r, F, ring) {
    lc(x, y, r * 1.28, ring || '#3a3f48');
    if (F.lit) { lc(x, y, r, '#fffbe8'); F.lamps.push(x, y, r); }
    else {
      lc(x, y, r, '#cfd8e3'); lc(x + r * 0.15, y - r * 0.15, r * 0.6, '#aab6c4');
      lc(x - r * 0.32, y + r * 0.32, r * 0.3, 'rgba(255,255,255,0.85)');
    }
  }
  function lrectLamp(x, y, w, h, F) {
    lr(x - 0.03, y - 0.03, w + 0.06, h + 0.06, 0.05, '#2a2e35');
    if (F.lit) { lr(x, y, w, h, 0.04, '#fffbe8'); F.lamps.push(x + w / 2, y + h / 2, Math.max(w, h) * 0.45); }
    else { lr(x, y, w, h, 0.04, '#c9d3de'); lr(x + w * 0.1, y + h * 0.55, w * 0.5, h * 0.25, 0.02, 'rgba(255,255,255,0.8)'); }
  }
  // Leucht-Verläufe: einmal je Kontext/Farbe als Einheitskreis erzeugt, dann nur verschoben/skaliert
  let GCC = null, GC = null;
  function glowGrad(col, a, mid) {
    if (GCC !== c) { GCC = c; GC = new Map(); }
    const key = col + '|' + a + '|' + (mid || 0);
    let g = GC.get(key);
    if (g === undefined) {
      g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, alpha(col, a)); if (mid) g.addColorStop(mid, alpha(col, Math.round(a * 45) / 100)); g.addColorStop(1, alpha(col, 0));
      GC.set(key, g);
    }
    return g;
  }
  function glow(x, y, r, col, a, mid) {     // additiver Lichthof um (x, y) im aktuellen Koordinatensystem
    if (!(r > 0)) return;
    c.globalCompositeOperation = 'lighter'; c.fillStyle = glowGrad(col, a, mid);
    c.save(); c.translate(x, y); c.scale(r, r); c.fillRect(-1, -1, 2, 2); c.restore();
    c.globalCompositeOperation = 'source-over';
  }
  function glowPass(F) {
    if (!F.lit || !F.lamps.length) return;
    const k = F.night ? 5.5 : 4.5;
    for (let i = 0; i < F.lamps.length; i += 3) glow(F.lamps[i], F.lamps[i + 1], Math.min(0.55, F.lamps[i + 2] * k), '#fff2c4', 0.95, 0.18);
  }
  // Räder von vorne (unter der Front)
  function lwheelsFront(F, r, xw, w, col) {
    const ww = w || 0.3;
    lr(-xw - ww / 2, 0, ww, r * 2, ww * 0.35, col || '#1d2026');
    lr(xw - ww / 2, 0, ww, r * 2, ww * 0.35, col || '#1d2026');
  }

  // ---------------------------------------------------------------- Seitenwand-Helfer
  // Zeichnet auf der sichtbaren Längsseite eines Wagens. Koordinaten: y (Höhe), l (0 = Wagenanfang, nach hinten)
  const SW = { x: 0, sgn: 1, k: 0, z0: 0, len: 0, s: 1, st: null };
  function sZ(l) { return SW.z0 + l; }
  function sRect(y0, y1, l0, l1, col) {
    let a = SW.z0 + l0; const b = SW.z0 + l1;
    if (b <= ZN) return; if (a < ZN) a = ZN;
    qX(SW.x, y0, y1, a, b); fill(sh(col, SW.k));
  }
  function sPoly(a, col) {     // [y,l, y,l, ...]
    for (let i = 1; i < a.length; i += 2) if (SW.z0 + a[i] < ZN) return;
    c.beginPath(); M(SW.x, a[0], SW.z0 + a[1]);
    for (let i = 2; i < a.length; i += 2) L(SW.x, a[i], SW.z0 + a[i + 1]);
    c.closePath(); fill(sh(col, SW.k));
  }
  function sLine(y0, l0, y1, l1, w, col) { wline(SW.x, y0, SW.z0 + l0, SW.x, y1, SW.z0 + l1, w, sh(col, SW.k)); }
  // Stapel-Varianten: viele Linien/Rechtecke in EINEM Pfad (spart Zeichenaufrufe)
  function sLinesBegin() { c.beginPath(); }
  function sLineAdd(y0, l0, y1, l1) {
    const a = SW.z0 + l0, b = SW.z0 + l1; if (a < ZN || b < ZN) return;
    M(SW.x, y0, a); L(SW.x, y1, b);
  }
  function sLinesEnd(w, col) { c.lineWidth = Math.max(0.6, w * SW.s); c.strokeStyle = sh(col, SW.k); c.stroke(); }
  function sRectAdd(y0, y1, l0, l1) {
    let a = SW.z0 + l0; const b = SW.z0 + l1;
    if (b <= ZN) return; if (a < ZN) a = ZN;
    M(SW.x, y0, a); L(SW.x, y1, a); L(SW.x, y1, b); L(SW.x, y0, b); c.closePath();
  }
  function sEll(y, l, r, ry, col, xo) {
    const z = SW.z0 + l, x = SW.x + (xo || 0);
    if (z - r <= ZN) return;
    P(x, y, z - r); const xa = PX; P(x, y, z + r); const xb = PX; P(x, y, z);
    c.beginPath(); c.ellipse((xa + xb) / 2, PY, Math.abs(xb - xa) / 2 + 0.01, (ry || r) * PS, 0, 0, TAU); fill(sh(col, SW.k));
  }
  function sWin(y0, y1, l0, l1, F, frame, fw, glassCol) {
    if (frame) sRect(y0 - fw, y1 + fw, l0 - fw, l1 + fw, frame);
    sRect(y0, y1, l0, l1, glassCol || F.glass);
    if (SW.s > 9) {
      const w = l1 - l0, h = y1 - y0;
      sPoly([y1, l0 + w * 0.18, y1, l0 + w * 0.18 + h * 0.45, y0, l0 + w * 0.18 + h * 0.1, y0, l0 + w * 0.18 - h * 0.3], F.night ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.16)');
    }
  }
  // Rad auf der Seitenwand; rot = Drehwinkel; type: 'disc' | 'spoke' | 'tread'
  function sWheel(l, r, F, type, rimCol, out) {
    const z = SW.z0 + l, x = SW.x + SW.sgn * (out || 0.02);
    if (z - r <= ZN) return;
    P(x, r, z - r); const xa = PX; P(x, r, z + r); const xb = PX; P(x, r, z);
    const cx = (xa + xb) / 2, cy = PY, rx = Math.abs(xb - xa) / 2, ry = r * PS;
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); fill('#1b1e24');
    if (ry < 2.5) return;
    if (type === 'tread') {
      c.strokeStyle = '#3a3f47'; c.lineWidth = Math.max(1, ry * 0.12);
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = F.rot + i * TAU / 10, ca = Math.cos(a), sa = Math.sin(a);
        c.moveTo(cx + ca * rx * 0.8, cy + sa * ry * 0.8); c.lineTo(cx + ca * rx * 0.98, cy + sa * ry * 0.98);
      }
      c.stroke();
    }
    const rim = rimCol || '#aab3bf';
    c.beginPath(); c.ellipse(cx, cy, rx * 0.62, ry * 0.62, 0, 0, TAU); fill(type === 'spoke' ? '#3b2410' : sh(rim, -0.25));
    if (type === 'spoke') {
      c.beginPath(); c.ellipse(cx, cy, rx * 0.86, ry * 0.86, 0, 0, TAU); c.lineWidth = Math.max(1, ry * 0.13); c.strokeStyle = rim; c.stroke();
      c.lineWidth = Math.max(1, ry * 0.07);
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = F.rot + i * TAU / 8;
        c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * rx * 0.84, cy + Math.sin(a) * ry * 0.84);
      }
      c.stroke();
      c.beginPath(); c.ellipse(cx, cy, rx * 0.2, ry * 0.2, 0, 0, TAU); fill(rim);
      return;
    }
    c.beginPath(); c.ellipse(cx, cy, rx * 0.5, ry * 0.5, 0, 0, TAU); fill(rim);
    if (ry > 5) {
      c.fillStyle = sh(rim, -0.35);
      for (let i = 0; i < 5; i++) {
        const a = F.rot + i * TAU / 5;
        c.beginPath(); c.ellipse(cx + Math.cos(a) * rx * 0.3, cy + Math.sin(a) * ry * 0.3, rx * 0.07, ry * 0.07, 0, 0, TAU); c.fill();
      }
    }
    c.beginPath(); c.ellipse(cx - rx * 0.12, cy - ry * 0.12, rx * 0.16, ry * 0.16, 0, 0, TAU); fill('rgba(255,255,255,0.55)');
  }
  function sArch(l, r, col) { sEll(r * 0.95, l, r * 1.18, r * 1.18, col || '#16181d'); }

  // ---------------------------------------------------------------- Dach-Helfer
  const RF = { cx: 0, z0: 0, len: 0 };
  function rRect(x0, x1, l0, l1, col, y) {
    let a = RF.z0 + l0; const b = RF.z0 + l1;
    if (b <= ZN) return; if (a < ZN) a = ZN;
    qY(RF.cx + x0, RF.cx + x1, (y || TH) + 0.004, a, b); fill(col);
  }
  function rBox(x0, x1, h, l0, l1, col, y) {
    const y0 = y || TH;
    box(RF.cx + x0, RF.cx + x1, y0, y0 + h, RF.z0 + l0, RF.z0 + l1, sh(col, 0.1), col, sh(col, -0.18));
  }

  // Dach aus der Nähe: Verlauf über die Breite (dunkle Ränder), Lichtkante zur Kamera, Querfugen
  function roofKit(w, col, step) {
    if (SW.s <= 8) return;
    const a = 0.12, b = RF.len - 0.12, cam = V.camX > RF.cx ? 1 : -1;
    for (const s of [-1, 1]) {
      rRect(s > 0 ? w - 0.1 : -w, s > 0 ? w : -w + 0.1, a, b, sh(col, -0.16));
      rRect(s > 0 ? w - 0.24 : -w + 0.1, s > 0 ? w - 0.1 : -w + 0.24, a, b, sh(col, -0.07));
    }
    rRect(cam > 0 ? w - 0.36 : -w + 0.26, cam > 0 ? w - 0.26 : -w + 0.36, a, b, sh(col, 0.22));
    // Querfugen (ein Pfad)
    c.beginPath();
    const st = step || 2;
    for (let l = st * 0.5; l < RF.len - 0.3; l += st) {
      const z = RF.z0 + l; if (z < ZN + 0.2) continue;
      M(RF.cx - w + 0.05, TH + 0.008, z); L(RF.cx + w - 0.05, TH + 0.008, z);
    }
    c.lineWidth = Math.max(0.6, 0.035 * SW.s); c.strokeStyle = sh(col, -0.22); c.stroke();
  }
  // Längsrippen (ein Pfad) und flache Dachluke
  function roofRibs(xs, col) {
    if (SW.s <= 8) return;
    const za = Math.max(RF.z0 + 0.3, ZN + 0.2), zb = RF.z0 + RF.len - 0.3; if (zb <= za) return;
    c.beginPath(); for (const x of xs) { M(RF.cx + x, TH + 0.012, za); L(RF.cx + x, TH + 0.012, zb); }
    c.lineWidth = Math.max(0.6, 0.03 * SW.s); c.strokeStyle = col; c.stroke();
  }
  function hatch(l, hw, col) {
    if (SW.s <= 8 || RF.z0 + l + hw * 2 <= ZN + 0.2) return;
    rBox(-hw, hw, 0.05, l, l + hw * 2, col);
    if (camHt() > TH + 0.05) { rRect(-hw + 0.08, hw - 0.08, l + 0.08, l + hw * 2 - 0.08, sh(col, 0.12), TH + 0.05); rRect(-hw + 0.08, hw - 0.08, l + hw - 0.03, l + hw + 0.03, sh(col, -0.2), TH + 0.052); }
  }
  // Klima-/Lüftungskasten mit Gitter und Ventilator
  function acUnit(l, hw, len, col) {
    const z0 = RF.z0 + l, z1 = z0 + len; if (z1 <= ZN + 0.2) return;
    rBox(-hw, hw, 0.2, l, l + len, col);
    if (SW.s > 12 && camHt() > TH + 0.2) {
      const y = TH + 0.2 + 0.004;
      c.beginPath();
      for (let k = 0.12; k < len * 0.45; k += 0.1) { const z = z0 + k; if (z < ZN) continue; M(RF.cx - hw + 0.08, y, z); L(RF.cx + hw - 0.08, y, z); }
      c.lineWidth = Math.max(0.6, 0.03 * SW.s); c.strokeStyle = sh(col, -0.25); c.stroke();
      const zc = z0 + len * 0.72, r = Math.min(hw * 0.62, len * 0.22);
      if (zc - r > ZN) {
        P(RF.cx, y, zc - r); const ya = PY; P(RF.cx, y, zc + r); const yb = PY; P(RF.cx, y, zc);
        const rx = r * PS, ry = Math.max(0.5, Math.abs(ya - yb) / 2);
        c.beginPath(); c.ellipse(PX, PY, rx, ry, 0, 0, TAU); fill(sh(col, -0.32));
        c.beginPath(); c.ellipse(PX, PY, rx * 0.28, ry * 0.28, 0, 0, TAU); fill(sh(col, 0.15));
        c.beginPath(); for (let i = 0; i < 4; i++) { const an = i * Math.PI / 4 + T * 6; c.moveTo(PX, PY); c.lineTo(PX + Math.cos(an) * rx * 0.85, PY + Math.sin(an) * ry * 0.85); c.moveTo(PX, PY); c.lineTo(PX - Math.cos(an) * rx * 0.85, PY - Math.sin(an) * ry * 0.85); }
        c.lineWidth = Math.max(0.6, 0.04 * PS); c.strokeStyle = sh(col, -0.1); c.stroke();
      }
    }
  }

  // ---------------------------------------------------------------- Profile
  function profBox(b, r) {
    return r ? [[-1, b], [1, b], [1, TH - r], [1 - r, TH], [-1 + r, TH], [-1, TH - r]] : [[-1, b], [1, b], [1, TH], [-1, TH]];
  }
  function profRound(b, r, n, w) {
    w = w || 1;
    const p = [[-w, b], [w, b], [w, TH - r]];
    for (let i = 1; i < n; i++) { const a = (i / n) * Math.PI / 2; p.push([w - r + Math.cos(a) * r, TH - r + Math.sin(a) * r]); }
    p.push([w - r, TH], [-w + r, TH]);
    for (let i = 1; i < n; i++) { const a = Math.PI / 2 + (i / n) * Math.PI / 2; p.push([-w + r + Math.cos(a) * r, TH - r + Math.sin(a) * r]); }
    p.push([-w, TH - r]);
    return p;
  }

  // ---------------------------------------------------------------- Fahrzeug-Stile
  const STY = {};
  function def(key, st) {
    st.key = key;
    st.b = Math.min(...st.prof.map(p => p[1]));
    st.E = [];
    let best = 0;
    const n = st.prof.length;
    for (let i = 0; i < n; i++) {
      const p = st.prof[i], q = st.prof[(i + 1) % n];
      let nx = q[1] - p[1], ny = -(q[0] - p[0]); const ln = Math.hypot(nx, ny); nx /= ln; ny /= ln;
      let col;
      if (st.smooth) col = sh(st.base, U.clamp(0.16 * ny - 0.07 * nx - 0.06, -0.45, 0.3));
      else if (ny > 0.75) col = st.roof;
      else if (Math.abs(nx) > 0.9) col = sh(st.base, nx < 0 ? -0.04 : -0.12);
      else if (ny > 0) col = sh(st.bevel || st.roof, nx < 0 ? 0.02 : -0.1);
      else col = sh(st.base, -0.35);
      st.E.push({ x0: p[0], y0: p[1], x1: q[0], y1: q[1], nx, ny, col });
      if (nx > 0.9 && ln > best) { best = ln; st.wallX = p[0]; st.wy0 = Math.min(p[1], q[1]); st.wy1 = Math.max(p[1], q[1]); }
      if (ny > 0.9 && p[1] >= TH - 0.01) st.topE = st.E[st.E.length - 1];
    }
    st.edgeCol = sh(st.roof, -0.28);
    st.gap = st.gap || 0.45;
    STY[key] = st;
  }
  // Band über die volle Seitenwand (auf Wandhöhe beschnitten)
  function bands(list) {
    for (let i = 0; i < list.length; i += 3) {
      const y0 = Math.max(list[i], SW.st.wy0), y1 = Math.min(list[i + 1], SW.st.wy1);
      if (y1 > y0) sRect(y0, y1, 0, SW.len, list[i + 2]);
    }
  }
  function fbands(list) { for (let i = 0; i < list.length; i += 3) { c.fillStyle = list[i + 2]; c.fillRect(-1.2, list[i], 2.4, list[i + 1] - list[i]); } }

  // 1 – Tartanbahn: Sport-Materialwagen (blau/orange, Rolltore, Sportmatten)
  def('cart', {
    name: 'Sport-Materialwagen', base: '#2463cc', roof: '#dfe6ee', prof: profBox(0.55, 0.14),
    wheel: { r: 0.34, type: 'disc', rim: '#e6ebf1' },
    side(F) {
      bands([0.55, 0.78, '#163f86', 0.78, 0.98, '#ff7a1a', 2.7, 2.86, '#ffffff']);
      const L0 = F.k === 0 ? 1.6 : 0.5, L1 = SW.len - 0.5;
      if (F.k === 0) sWin(1.62, 2.5, 0.25, 1.25, F, '#163f86', 0.06);
      const n = Math.max(1, Math.round((L1 - L0) / 2.4)), pw = (L1 - L0) / n;
      for (let i = 0; i < n; i++) {
        const a = L0 + i * pw + 0.12, b = L0 + (i + 1) * pw - 0.12;
        sRect(1.08, 2.58, a, b, '#e8edf3');
        if (SW.s > 8) { sLinesBegin(); for (let y = 1.2; y < 2.55; y += 0.17) sLineAdd(y, a, y, b); sLinesEnd(0.025, '#b8c3cf'); }
        sRect(1.08, 1.16, a, b, '#9aa6b4');
        if (SW.s > 7 && i % 2 === 0) { sEll(1.84, (a + b) / 2, 0.36, 0.36, '#ff7a1a'); sEll(1.84, (a + b) / 2, 0.29, 0.29, '#ffffff'); sLine(1.84, (a + b) / 2 - 0.28, 1.84, (a + b) / 2 + 0.28, 0.04, '#ff7a1a'); sLine(1.56, (a + b) / 2, 2.12, (a + b) / 2, 0.04, '#ff7a1a'); }
      }
      for (const l of [0.95, SW.len - 0.95]) { sArch(l, this.wheel.r); sWheel(l, this.wheel.r, F, 'disc', this.wheel.rim); }
    },
    deco(F) {
      rRect(-0.86, 0.86, 0.25, RF.len - 0.25, '#c8d1dc');
      roofKit(0.86, '#dfe6ee', 1.6);
      const n = Math.max(1, Math.floor((RF.len - 1) / 3.2));
      for (let i = 0; i < n; i++) { const a = 0.6 + i * (RF.len - 1.2) / n, col = i % 2 ? '#ff7a1a' : '#3b82f6'; rBox(-0.62, 0.62, 0.16, a, a + 2.2, col); rRect(-0.54, 0.54, a + 0.08, a + 2.12, sh(col, 0.18), TH + 0.16); rRect(-0.02, 0.02, a + 0.1, a + 2.1, sh(col, -0.12), TH + 0.161); }
      if (F.k === 0 && F.lit) beacon(0, 0.6, F, '#ffb020');
    },
    under(F) { lwheelsFront(F, 0.34, 0.72); },
    front(F) {
      fbands([0.55, 0.74, '#163f86', 0.78, 0.98, '#ff7a1a', 2.7, 2.86, '#ffffff']);
      lglass(-0.84, 1.62, 1.68, 1.0, 0.14, F);
      lline(0, 1.66, -0.32, 2.2, 0.035, '#1b2533');
      lr(-0.42, 1.12, 0.84, 0.36, 0.08, '#ffffff'); ltext('SPORT', 0, 1.3, 0.24, '#2463cc');
      llamp(-0.66, 1.3, 0.14, F); llamp(0.66, 1.3, 0.14, F);
      lr(-1.0, 0.55, 2.0, 0.2, 0.05, '#1b2a44');
      lc(-0.88, 2.78, 0.05, F.lit ? '#ffd0a0' : '#ff9a3c'); lc(0.88, 2.78, 0.05, F.lit ? '#ffd0a0' : '#ff9a3c');
    },
  });

  // 2 – Schule: gelber Schulbus
  def('bus', {
    name: 'Schulbus', base: '#ffc21a', roof: '#f3f1e8', prof: profBox(0.45, 0.18),
    wheel: { r: 0.46, type: 'disc', rim: '#d9dde3' },
    side(F) {
      bands([0.45, 0.66, '#2a2a2a', 1.12, 1.22, '#2a2a2a', 1.36, 1.42, '#2a2a2a', 2.66, 2.74, '#e3a600']);
      const L0 = F.k === 0 ? 1.55 : 0.4, L1 = SW.len - 0.45;
      sRect(1.52, 2.6, L0 - 0.08, L1 + 0.08, '#222');
      const n = Math.max(2, Math.round((L1 - L0) / 1.3)), pw = (L1 - L0) / n;
      for (let i = 0; i < n; i++) sWin(1.58, 2.54, L0 + i * pw + 0.06, L0 + (i + 1) * pw - 0.06, F, null, 0, null);
      if (F.k === 0) {           // Tür vorne
        sRect(0.58, 2.62, 0.3, 1.32, '#222');
        sWin(0.66, 1.5, 0.36, 0.78, F); sWin(0.66, 1.5, 0.84, 1.26, F);
        sWin(1.58, 2.54, 0.36, 0.78, F); sWin(1.58, 2.54, 0.84, 1.26, F);
      }
      if (SW.s > 7) { sRect(0.8, 0.98, SW.len - 0.5, SW.len - 0.3, '#ff5a3c'); sRect(0.8, 0.98, 0.15, 0.3, '#ffae2b'); }
      for (const l of [F.k === 0 ? 2.15 : 1.6, SW.len - 1.7]) { sArch(l, this.wheel.r); sWheel(l, this.wheel.r, F, 'disc', this.wheel.rim); }
    },
    deco(F) {
      rRect(-0.82, 0.82, 0.2, RF.len - 0.2, '#e6e3d7');
      roofKit(0.82, '#e6e3d7', 1.8);
      if (SW.s > 8) { c.beginPath(); for (const x of [-0.42, 0.42]) { const za = Math.max(RF.z0 + 0.4, ZN + 0.2), zb = RF.z0 + RF.len - 0.4; if (zb > za) { M(RF.cx + x, TH + 0.01, za); L(RF.cx + x, TH + 0.01, zb); } } c.lineWidth = Math.max(0.6, 0.05 * SW.s); c.strokeStyle = '#cfcab9'; c.stroke(); }
      rBox(-0.55, 0.55, 0.22, RF.len * 0.35, RF.len * 0.35 + 1.6, '#f8f8f4');
      acUnit(RF.len * 0.72, 0.4, 1.1, '#d4d1c6');
      hatch(RF.len * 0.12 + 0.6, 0.32, '#dad6c8');
      rRect(-0.3, 0.3, 1.0, 1.6, '#c9c6b9'); rRect(-0.3, 0.3, RF.len - 1.6, RF.len - 1.0, '#c9c6b9');
      if (F.k === 0) { rRect(-0.95, -0.75, 0.2, 0.4, '#ff5a3c'); rRect(0.75, 0.95, 0.2, 0.4, '#ff5a3c'); }
    },
    under(F) { lwheelsFront(F, 0.46, 0.68, 0.32); },
    front(F) {
      fbands([0.45, 0.7, '#262626', 2.66, 2.74, '#e3a600']);
      lglass(-0.9, 1.42, 1.8, 1.2, 0.1, F);
      lline(0, 1.42, 0, 2.62, 0.05, '#1a1a1a');
      lline(-0.45, 1.5, -0.1, 1.95, 0.03, '#111'); lline(0.45, 1.5, 0.8, 1.95, 0.03, '#111');
      lr(-0.7, 2.76, 1.4, 0.2, 0.04, '#141414');
      ltext('SCHULE', 0, 2.86, 0.16, F.lit || F.night ? '#ffb02e' : '#ff9a1e');
      for (let y = 0.82; y < 1.25; y += 0.1) lr(-0.38, y, 0.76, 0.05, 0.02, '#2a2a2a');
      lrectLamp(-0.88, 0.86, 0.32, 0.2, F); lrectLamp(0.56, 0.86, 0.32, 0.2, F);
      lc(-0.72, 1.22, 0.06, '#ff8a1e'); lc(0.72, 1.22, 0.06, '#ff8a1e');
      lr(-1.0, 1.32, 2.0, 0.05, 0, '#2a2a2a');
    },
    after(F) {   // Außenspiegel
      lline(-1.0, 2.5, -1.18, 2.62, 0.04, '#222'); lr(-1.28, 2.1, 0.14, 0.5, 0.05, '#222');
      lline(1.0, 2.5, 1.18, 2.62, 0.04, '#222'); lr(1.14, 2.1, 0.14, 0.5, 0.05, '#222');
    },
  });

  // 3 – München: Trambahn (blau-weiß, Stromabnehmer)
  def('tram', {
    name: 'Trambahn', base: '#1f6fd6', roof: '#dfe5ec', bevel: '#f3f6fa', prof: profRound(0.38, 0.36, 3),
    side(F) {
      bands([0.38, 1.02, '#f5f7fa', 1.02, 1.42, '#1f6fd6', 1.42, 2.48, '#f5f7fa', 2.48, 2.72, '#1f6fd6', 2.72, 3, '#f5f7fa']);
      sRect(0.38, 0.5, 0, SW.len, '#5b6573');
      const doors = [SW.len * 0.27, SW.len * 0.73];
      let l = 0.35;
      const winEnd = SW.len - 0.35;
      // Fensterband mit Türen dazwischen
      const segs = [[l, doors[0] - 0.7], [doors[0] + 0.7, doors[1] - 0.7], [doors[1] + 0.7, winEnd]];
      for (const [a, b] of segs) {
        if (b - a < 0.4) continue;
        const n = Math.max(1, Math.round((b - a) / 1.4)), pw = (b - a) / n;
        for (let i = 0; i < n; i++) sWin(1.5, 2.42, a + i * pw + 0.05, a + (i + 1) * pw - 0.05, F, null, 0);
      }
      for (const d of doors) {
        sRect(0.52, 2.5, d - 0.62, d + 0.62, '#1a5bb5');
        sWin(1.0, 2.4, d - 0.54, d - 0.04, F); sWin(1.0, 2.4, d + 0.04, d + 0.54, F);
        if (SW.s > 8) sEll(1.0 - 0.18, d, 0.06, 0.06, '#41d36a');
      }
      if (SW.s > 6) { sRect(0.06, 0.4, 1.0, 2.4, '#2c323a'); sRect(0.06, 0.4, SW.len - 2.4, SW.len - 1.0, '#2c323a'); }
    },
    deco(F) {
      roofKit(0.64, '#dfe5ec', 2);
      rBox(-0.5, 0.5, 0.26, RF.len * 0.5 - 1.2, RF.len * 0.5 + 0.6, '#c3ccd6');
      acUnit(RF.len * 0.78 - 0.6, 0.42, 1.2, '#cdd5de');
      roofRibs([-0.42, 0.42], '#c9d1db'); hatch(RF.len * 0.2 + 1, 0.28, '#d0d8e1');
      if (F.k === 0 && camHt() > TH) pantograph(1.8, F);
    },
    under(F) { lr(-0.75, 0.04, 1.5, 0.36, 0.04, '#2c323a'); },
    front(F) {
      fbands([0.38, 1.02, '#f5f7fa', 1.02, 1.42, '#1f6fd6', 1.42, 2.48, '#f5f7fa', 2.48, 3, '#1f6fd6']);
      lr(-1, 0.38, 2, 0.14, 0, '#5b6573');
      // Panorama-Frontscheibe
      c.beginPath(); c.moveTo(-0.86, 1.36); c.lineTo(0.86, 1.36); c.lineTo(0.8, 2.4); c.quadraticCurveTo(0, 2.5, -0.8, 2.4); c.closePath();
      c.fillStyle = '#16212e'; c.fill();
      lglass(-0.8, 1.42, 1.6, 0.92, 0.12, F);
      lr(-0.62, 2.54, 1.24, 0.24, 0.05, '#101418');
      ltext('Stadtmitte', 0, 2.66, 0.15, '#ffd65a', 800);
      // „Lächeln“ in Blau
      c.beginPath(); c.moveTo(-1, 1.02); c.quadraticCurveTo(0, 0.62, 1, 1.02); c.lineTo(1, 1.12); c.quadraticCurveTo(0, 0.74, -1, 1.12); c.closePath(); c.fillStyle = '#1f6fd6'; c.fill();
      llamp(-0.62, 0.8, 0.1, F); llamp(0.62, 0.8, 0.1, F);
      lc(-0.86, 0.62, 0.045, '#ff4d4d'); lc(0.86, 0.62, 0.045, '#ff4d4d');
    },
  });

  // 4 – London: roter Doppeldecker
  def('double', {
    name: 'Doppeldeckerbus', base: '#d42330', roof: '#c42330', bevel: '#c51f2b', prof: profRound(0.42, 0.3, 3),
    wheel: { r: 0.45, type: 'disc', rim: '#cfd5dc' },
    side(F) {
      bands([0.42, 0.62, '#272727', 1.84, 1.98, '#f2e3bd']);
      const winRow = (y0, y1, L0, L1) => {
        sRect(y0 - 0.05, y1 + 0.05, L0 - 0.05, L1 + 0.05, '#222');
        const n = Math.max(2, Math.round((L1 - L0) / 1.25)), pw = (L1 - L0) / n;
        for (let i = 0; i < n; i++) sWin(y0, y1, L0 + i * pw + 0.05, L0 + (i + 1) * pw - 0.05, F);
      };
      winRow(1.08, 1.72, F.k === 0 ? 1.45 : 0.35, SW.len - 0.4);
      winRow(2.12, 2.72, 0.3, SW.len - 0.35);
      if (F.k === 0) { sRect(0.55, 1.78, 0.28, 1.25, '#222'); sWin(0.62, 1.7, 0.33, 0.73, F); sWin(0.62, 1.7, 0.8, 1.2, F); }
      for (const l of [F.k === 0 ? 1.9 : 1.5, SW.len - 1.6]) { sArch(l, this.wheel.r); sWheel(l, this.wheel.r, F, 'disc', this.wheel.rim); }
    },
    deco(F) {
      roofKit(0.7, '#c42330', 2);
      rRect(-0.5, 0.5, 0.35, RF.len - 0.35, '#ebe5d8');
      roofRibs([-0.5, 0.5], '#a31c26'); roofRibs([-0.28, 0.28], '#ddd5c4');
      hatch(RF.len * 0.36, 0.3, '#ddd5c4');
      if (SW.s > 8) { c.beginPath(); for (let l = 1.35; l < RF.len - 0.5; l += 2) { const z = RF.z0 + l; if (z < ZN + 0.2) continue; M(RF.cx - 0.48, TH + 0.01, z); L(RF.cx + 0.48, TH + 0.01, z); } c.lineWidth = Math.max(0.6, 0.03 * SW.s); c.strokeStyle = '#cfc6b4'; c.stroke(); }
      acUnit(0.6, 0.28, 0.8, '#d9d2c4');
      acUnit(RF.len * 0.62, 0.34, 1.2, '#d9d2c4');
    },
    under(F) { lwheelsFront(F, 0.45, 0.68, 0.32); },
    front(F) {
      fbands([0.42, 0.64, '#272727', 1.84, 1.98, '#f2e3bd']);
      lr(-0.92, 2.08, 1.84, 0.7, 0.1, '#1b1b1b');
      lglass(-0.86, 2.13, 0.82, 0.6, 0.08, F); lglass(0.04, 2.13, 0.82, 0.6, 0.08, F);
      lr(-0.92, 1.0, 1.84, 0.8, 0.08, '#1b1b1b');
      lglass(-0.86, 1.05, 1.72, 0.7, 0.07, F);
      lline(0, 1.05, 0, 1.75, 0.04, '#111');
      lr(-0.55, 1.86, 1.1, 0.14, 0.03, '#111'); ltext('Linie 7', 0, 1.93, 0.11, '#ffd23f', 800);
      for (let y = 0.7; y < 0.93; y += 0.07) lr(-0.32, y, 0.64, 0.035, 0.01, '#8a1119');
      llamp(-0.68, 0.82, 0.12, F); llamp(0.68, 0.82, 0.12, F);
      lr(-0.25, 0.48, 0.5, 0.12, 0.02, '#f5f5f5'); ltext('V 7', 0, 0.54, 0.09, '#111', 800);
    },
  });

  // 5 – New York: silberner U-Bahn-Wagen
  def('subway', {
    name: 'U-Bahn-Wagen', base: '#c3cad2', roof: '#a3acb7', prof: profRound(0.42, 0.26, 2),
    wheel: { r: 0.3, type: 'disc', rim: '#6c7480' },
    side(F) {
      bands([0.42, 0.56, '#7f8893', 2.44, 2.56, '#d23a7a']);
      if (SW.s > 9) { sLinesBegin(); for (let l = 0.2; l < SW.len; l += 0.22) sLineAdd(0.6, l, 1.48, l); sLinesEnd(0.025, '#9ea7b2'); }
      const nd = 3, dw = 0.62;
      const dl = []; for (let i = 0; i < nd; i++) dl.push(SW.len * (i + 0.5) / nd);
      // Fenster zwischen den Türen
      let prev = 0.25;
      for (let i = 0; i <= nd; i++) {
        const end = i < nd ? dl[i] - dw - 0.15 : SW.len - 0.25;
        if (end - prev > 0.5) {
          const n = Math.max(1, Math.round((end - prev) / 1.1)), pw = (end - prev) / n;
          for (let j = 0; j < n; j++) sWin(1.62, 2.34, prev + j * pw + 0.06, prev + (j + 1) * pw - 0.06, F, '#8d96a1', 0.04);
        }
        if (i < nd) prev = dl[i] + dw + 0.15;
      }
      for (const d of dl) {
        sRect(0.52, 2.4, d - dw, d + dw, '#aab2bc');
        sLine(0.52, d, 2.4, d, 0.03, '#59616b');
        sWin(1.62, 2.28, d - dw + 0.12, d - 0.1, F); sWin(1.62, 2.28, d + 0.1, d + dw - 0.12, F);
      }
      for (const l of [0.75, 1.45, SW.len - 1.45, SW.len - 0.75]) sWheel(l, this.wheel.r, F, 'disc', this.wheel.rim);
    },
    deco(F) {
      rRect(-0.7, 0.7, 0.25, RF.len - 0.25, '#949eaa');
      roofKit(0.74, '#a3acb7', 1.4);
      roofRibs([-0.56, -0.5, 0.5, 0.56], '#868f9b');
      for (let l = 1.2; l < RF.len - 1; l += 3.2) acUnit(l, 0.42, 1.4, '#b6bec8');
    },
    under(F) { lwheelsFront(F, 0.3, 0.62, 0.26); lr(-0.8, 0.12, 1.6, 0.3, 0.04, '#3d434b'); },
    front(F) {
      fbands([0.42, 0.6, '#7f8893', 2.44, 2.56, '#d23a7a']);
      lr(-0.3, 0.6, 0.6, 2.0, 0.06, '#a4adb8');
      lglass(-0.22, 1.66, 0.44, 0.72, 0.06, F);
      lglass(-0.9, 1.66, 0.5, 0.72, 0.06, F); lglass(0.4, 1.66, 0.5, 0.72, 0.06, F);
      lc(-0.65, 2.72, 0.15, '#2fa84f'); ltext('V', -0.65, 2.72, 0.2, '#ffffff');
      lr(0.32, 2.62, 0.62, 0.2, 0.03, '#111'); ltext('Ufer', 0.63, 2.72, 0.12, '#ffffff', 800);
      lrectLamp(-0.86, 0.92, 0.26, 0.16, F); lrectLamp(0.6, 0.92, 0.26, 0.16, F);
      lc(-0.86, 2.92, 0.045, '#ffffff'); lc(0.86, 2.92, 0.045, '#ffffff');
      lr(-1, 0.42, 2, 0.18, 0.03, '#5d6570');
      for (let x = -0.9; x < 0.95; x += 0.12) lr(x, 0.44, 0.05, 0.14, 0, '#4a515b');
    },
  });

  // 6 – Strand: Eiswagen (mint/rosa, Markise, Riesen-Waffel)
  def('icecream', {
    name: 'Eiswagen', base: '#8ee6d0', roof: '#fff4f8', bevel: '#ffffff', prof: profRound(0.52, 0.5, 4),
    wheel: { r: 0.4, type: 'disc', rim: '#ffffff' },
    side(F) {
      bands([0.52, 0.74, '#ff7eb6', 0.74, 0.96, '#f5d398', 2.52, 2.62, '#ff7eb6']);
      if (SW.s > 9) { sLinesBegin(); for (let l = 0.2; l < SW.len - 0.2; l += 0.3) { sLineAdd(0.74, l, 0.96, l + 0.22); sLineAdd(0.96, l, 0.74, l + 0.22); } sLinesEnd(0.02, '#d9b170'); }
      const a = F.k === 0 ? 1.6 : 0.6, b = SW.len - 0.6;
      if (F.k === 0) sWin(1.6, 2.4, 0.4, 1.3, F, '#ff7eb6', 0.05);
      sRect(1.2, 2.42, a, b, '#ffffff');
      sWin(1.36, 2.32, a + 0.1, b - 0.1, F, null, 0, F.night ? '#ffd88a' : '#4a3a55');
      if (SW.s > 7) {
        // Eis-Bilder in der Luke
        const n = Math.max(1, Math.floor((b - a) / 1.2));
        for (let i = 0; i < n; i++) {
          const m = a + (i + 0.5) * (b - a) / n;
          sPoly([1.42, m, 1.82, m - 0.18, 1.82, m + 0.18], '#e7b46a');
          sEll(1.95, m, 0.21, 0.19, ['#ff8fc0', '#fff2c8', '#9b6b4a', '#8ee6d0'][i % 4]);
        }
      }
      sRect(1.18, 1.3, a - 0.1, b + 0.1, '#ff7eb6');
      // Markise (ragt schräg heraus)
      awning(a, b, F);
      for (const l of [F.k === 0 ? 1.0 : 0.9, SW.len - 0.9]) { sArch(l, this.wheel.r); sWheel(l, this.wheel.r, F, 'disc', this.wheel.rim); }
    },
    deco(F) {
      rRect(-0.5, 0.5, 0.3, RF.len - 0.3, '#ffe6f0');
      if (SW.s > 6) for (let l = 0.6; l < RF.len - 0.5; l += 0.9) rRect(-0.12, 0.12, l, l + 0.24, ['#ff7eb6', '#8ee6d0', '#ffd34d'][Math.round(l / 0.9) % 3]);
    },
    under(F) { lwheelsFront(F, 0.4, 0.66, 0.3); },
    front(F) {
      fbands([0.52, 0.76, '#ff7eb6', 2.52, 2.62, '#ff7eb6']);
      lglass(-0.78, 1.66, 1.56, 0.8, 0.22, F);
      llamp(-0.62, 1.1, 0.17, F, '#e8e8e8'); llamp(0.62, 1.1, 0.17, F, '#e8e8e8');
      c.beginPath(); c.moveTo(-0.32, 1.1); c.quadraticCurveTo(0, 0.82, 0.32, 1.1); c.lineWidth = 0.06; c.strokeStyle = '#ff5c9f'; c.stroke();
      lc(-0.12, 1.38, 0.04, '#3a2a44'); lc(0.12, 1.38, 0.04, '#3a2a44');
      lr(-1, 0.52, 2, 0.2, 0.06, '#ff7eb6');
    },
    after(F) { if (F.k === 0) bigCone(F); },
  });

  // 7 – Kreuzfahrtschiff: Gepäck-Container auf Rollwagen
  const CONT = ['#e2572b', '#2b7bd6', '#2fa36b', '#e0a51e', '#8a4fd6', '#d63a4a'];
  def('container', {
    name: 'Container', base: '#e2572b', roof: '#c94b23', prof: profBox(0.58, 0),
    gap: 0.35, perCar: true,
    side(F) {
      const col = F.col;
      sRect(0.58, TH, 0, SW.len, col);
      if (SW.s > 6) {
        const d = sh(col, -0.16);
        c.beginPath(); for (let l = 0.3; l < SW.len - 0.2; l += 0.34) sRectAdd(0.72, 2.86, l, l + 0.12); c.fillStyle = sh(d, SW.k); c.fill();
      }
      sRect(0.58, 0.72, 0, SW.len, sh(col, -0.3)); sRect(2.86, TH, 0, SW.len, sh(col, -0.25));
      sRect(0.58, TH, 0, 0.14, sh(col, -0.3)); sRect(0.58, TH, SW.len - 0.14, SW.len, sh(col, -0.3));
      if (SW.s > 8) { sRect(1.9, 2.3, 0.5, 1.6, '#f4f4f4'); sLine(2.1, 0.6, 2.1, 1.5, 0.05, sh(col, -0.1)); }
      // Rollwagen
      sRect(0.22, 0.58, -0.05, SW.len + 0.05, '#3a3f47');
      sRect(0.22, 0.3, -0.05, SW.len + 0.05, '#ffcc33');
      for (const l of [0.6, 1.3, SW.len - 1.3, SW.len - 0.6]) sWheel(l, 0.22, F, 'disc', '#9aa3ad', 0.03);
    },
    deco(F) {
      rRect(-1, 1, 0, RF.len, sh(F.col, 0.08));
      if (SW.s > 5) for (let l = 0.4; l < RF.len - 0.2; l += 0.6) rRect(-0.92, 0.92, l, l + 0.12, sh(F.col, -0.05));
    },
    under(F) { lr(-1.02, 0.22, 2.04, 0.36, 0.02, '#3a3f47'); lr(-1.02, 0.22, 2.04, 0.08, 0, '#ffcc33'); lwheelsFront(F, 0.22, 0.75, 0.22); },
    front(F) {
      const col = F.col;
      c.fillStyle = col; c.fillRect(-1, 0.58, 2, 2.42);
      for (let x = -0.92; x < 0.95; x += 0.23) lr(x, 0.72, 0.09, 2.14, 0, sh(col, -0.12));
      lline(0, 0.72, 0, 2.86, 0.03, sh(col, -0.4));
      for (const x of [-0.62, -0.28, 0.28, 0.62]) { lr(x - 0.03, 0.75, 0.06, 2.08, 0.02, '#9aa3ad'); lr(x - 0.07, 1.5, 0.14, 0.22, 0.03, '#6b737d'); }
      lr(-1, 0.58, 2, 0.14, 0, sh(col, -0.3)); lr(-1, 2.86, 2, 0.14, 0, sh(col, -0.3));
      lr(-1, 0.58, 0.12, 2.42, 0, sh(col, -0.3)); lr(0.88, 0.58, 0.12, 2.42, 0, sh(col, -0.3));
      for (const [x, y] of [[-1, 0.58], [0.84, 0.58], [-1, 2.84], [0.84, 2.84]]) lr(x, y, 0.16, 0.16, 0.02, '#3a3f47');
      lr(-0.36, 2.35, 0.72, 0.3, 0.04, '#f4f4f4'); ltext('VR 07', 0, 2.5, 0.18, sh(col, -0.35));
      if (F.k === 0) { lrectLamp(-0.92, 0.32, 0.24, 0.14, F); lrectLamp(0.68, 0.32, 0.24, 0.14, F); }
    },
    endCap(F) {   // Folgewagen: Türseite nur in der Nähe voll, sonst schlichte Rückwand
      if (F.s > 14) this.front(F); else endCapSimple(F);
    },
  });

  // 8 – Dubai: Einschienenbahn (weiß-gold, Panoramaband, Betonträger)
  def('monorail', {
    name: 'Einschienenbahn', base: '#f3f5f8', roof: '#e3e8ee', bevel: '#f7f9fb',
    prof: [[-0.8, 0.5], [0.8, 0.5], [1, 0.82], [1, 2.42], [0.86, 2.78], [0.62, 3], [-0.62, 3], [-0.86, 2.78], [-1, 2.42], [-1, 0.82]],
    gap: 0.3,
    pre(o, cx, z, len) {     // Fahrwerk-Schiene unter dem Zug (zurückgesetzt, im Schatten)
      box(cx - 0.3, cx + 0.3, 0, 0.3, z + 0.5, z + len - 0.5, '#6d675d', '#3f3b35', '#4a453e');
    },
    side(F) {
      bands([0.82, 0.92, '#c7ced7', 1.12, 1.24, '#d6a93a', 1.62, 2.38, '#123547', 2.38, 2.44, '#d6a93a']);
      if (SW.s > 6) for (let l = 1.2; l < SW.len - 0.5; l += 1.5) sRect(1.62, 2.38, l, l + 0.05, '#0b2230');
      if (SW.s > 9) sPoly([2.38, 0.4, 2.38, SW.len * 0.4, 1.62, SW.len * 0.4 - 0.5, 1.62, 0.15], F.night ? 'rgba(255,220,150,0.18)' : 'rgba(255,255,255,0.14)');
      for (const l of [SW.len * 0.32, SW.len * 0.72]) { sRect(1.28, 2.36, l - 0.42, l + 0.42, '#e3e7ec'); sLine(1.28, l, 2.36, l, 0.025, '#a9b1bb'); }
      if (F.lit && SW.s > 5) {   // Lauflicht
        const ph = (T * 6) % 1.2;
        for (let l = ph; l < SW.len; l += 1.2) sRect(0.98, 1.06, l, l + 0.5, '#ffe9a8');
      }
    },
    deco(F) {
      roofKit(0.62, '#e3e8ee', 2.2);
      rRect(-0.5, 0.5, 0.2, RF.len - 0.2, '#d2d9e1'); rRect(-0.04, 0.04, 0.2, RF.len - 0.2, '#d6a93a');
      acUnit(RF.len * 0.3, 0.32, 1.2, '#e9edf2'); if (RF.len > 7) acUnit(RF.len * 0.66, 0.32, 1.2, '#e9edf2');
    },

    front(F) {
      // Wrap-around-Scheibe
      c.beginPath(); c.moveTo(-0.92, 1.62); c.quadraticCurveTo(0, 1.42, 0.92, 1.62); c.lineTo(0.84, 2.58); c.quadraticCurveTo(0, 2.86, -0.84, 2.58); c.closePath();
      c.fillStyle = '#d6a93a'; c.fill();
      c.beginPath(); c.moveTo(-0.86, 1.68); c.quadraticCurveTo(0, 1.5, 0.86, 1.68); c.lineTo(0.79, 2.52); c.quadraticCurveTo(0, 2.78, -0.79, 2.52); c.closePath();
      c.fillStyle = F.night ? '#21485e' : '#123547'; c.fill();
      if (F.s > 9) { c.save(); c.clip(); c.fillStyle = 'rgba(255,255,255,0.16)'; c.beginPath(); c.moveTo(-0.6, 2.8); c.lineTo(-0.25, 2.8); c.lineTo(-0.55, 1.4); c.lineTo(-0.9, 1.4); c.fill(); c.restore(); }
      // goldenes Pfeil-Emblem
      lpoly([-0.5, 1.36, 0, 1.08, 0.5, 1.36, 0.5, 1.26, 0, 0.98, -0.5, 1.26], '#d6a93a');
      lrectLamp(-0.86, 1.2, 0.34, 0.08, F); lrectLamp(0.52, 1.2, 0.34, 0.08, F);
      lr(-1, 0.5, 2, 0.42, 0.03, '#c7ced7');
      lr(-0.7, 0.62, 1.4, 0.06, 0.03, '#d6a93a');
    },
    endCap(F) { lr(-0.4, 1.0, 0.8, 1.8, 0.08, '#d9dee5'); },
  });

  // 9 – Unterwasser: U-Boot (koralle-orange, Bullaugen, Tauchflossen)
  def('sub', {
    name: 'U-Boot', base: '#ff8a3d', roof: '#ff9d57', smooth: true, hover: true,
    prof: [[-0.6, 0.35], [0.6, 0.35], [0.92, 0.62], [1.05, 1.05], [1.05, 2.3], [0.92, 2.72], [0.6, 3], [-0.6, 3], [-0.92, 2.72], [-1.05, 2.3], [-1.05, 1.05], [-0.92, 0.62]],
    gap: 0.6,
    side(F) {
      bands([1.05, 1.2, '#18a8a3', 2.18, 2.3, '#18a8a3']);
      if (SW.s > 9) for (let l = 0.3; l < SW.len; l += 0.42) { sEll(1.12, l, 0.03, 0.03, '#0f6f6c'); sEll(2.24, l, 0.03, 0.03, '#0f6f6c'); }
      for (let l = 1.1; l < SW.len - 0.6; l += 1.55) {
        sEll(1.7, l, 0.36, 0.36, '#c98a2c'); sEll(1.7, l, 0.3, 0.3, '#f2c45a');
        sEll(1.7, l, 0.23, 0.23, F.night ? '#bdf3ff' : '#1d5673');
        if (SW.s > 8) sEll(1.78, l - 0.06, 0.07, 0.07, 'rgba(255,255,255,0.6)');
      }
      if (F.k === 0) {           // Tauchflosse vorne
        const x = SW.x, s = SW.sgn;
        if (SW.z0 + 0.5 > ZN) {
          c.beginPath(); M(x, 1.62, SW.z0 + 0.5); L(x + s * 0.55, 1.58, SW.z0 + 0.8); L(x + s * 0.55, 1.58, SW.z0 + 1.3); L(x, 1.62, SW.z0 + 1.7); c.closePath(); fill('#18a8a3');
        }
      }
      if (F.k === F.cars - 1 && SW.s > 4) { // Heckflosse
        const x = SW.x, s = SW.sgn, l1 = SW.len;
        c.beginPath(); M(x, 1.7, SW.z0 + l1 - 1.4); L(x + s * 0.6, 1.66, SW.z0 + l1 - 0.6); L(x + s * 0.6, 1.66, SW.z0 + l1); L(x, 1.7, SW.z0 + l1); c.closePath(); fill('#139692');
      }
    },
    deco(F) {
      rRect(-0.12, 0.12, 0.2, RF.len - 0.2, '#e8742a');
      if (F.k === 0) {
        rBox(-0.34, 0.34, 0.42, 1.1, 2.3, '#ff9550');
        wline(RF.cx + 0.15, TH + 0.42, RF.z0 + 1.4, RF.cx + 0.15, TH + 1.1, RF.z0 + 1.4, 0.06, '#5b6470');
        wline(RF.cx + 0.15, TH + 1.1, RF.z0 + 1.4, RF.cx + 0.15, TH + 1.1, RF.z0 + 1.15, 0.08, '#5b6470');
      }
    },
    front(F) {
      fbands([1.05, 1.2, '#18a8a3', 2.18, 2.3, '#18a8a3']);
      // gewölbte Bug-Schattierung
      const g = c.createRadialGradient(-0.3, 2.2, 0.05, 0, 1.7, 1.45);
      g.addColorStop(0, 'rgba(255,255,255,0.32)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(0,0,0,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
      c.fillStyle = g; c.fillRect(-1.2, 0, 2.4, 3.2);
      lc(0, 1.7, 0.62, '#c98a2c'); lc(0, 1.7, 0.55, '#f2c45a');
      lc(0, 1.7, 0.46, F.night ? '#a6ecff' : '#1d5673');
      if (F.s > 8) {
        c.save(); c.beginPath(); c.arc(0, 1.7, 0.46, 0, TAU); c.clip();
        c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(-0.4, 1.4, 0.18, 0.8); c.fillRect(-0.15, 1.4, 0.07, 0.8);
        // kleiner Fisch drinnen (Kapitän)
        c.fillStyle = '#ffd34d'; c.beginPath(); c.ellipse(0.12, 1.62, 0.16, 0.1, 0, 0, TAU); c.fill();
        lpoly([0.26, 1.62, 0.38, 1.72, 0.38, 1.52], '#ffd34d'); lc(0.04, 1.65, 0.025, '#222');
        c.restore();
        for (let i = 0; i < 12; i++) { const a = i * TAU / 12; lc(Math.cos(a) * 0.585, 1.7 + Math.sin(a) * 0.585, 0.025, '#9a6a1e'); }
      }
      llamp(0, 2.66, 0.11, F); llamp(-0.72, 0.9, 0.1, F); llamp(0.72, 0.9, 0.1, F);
    },
    after(F) {
      if (!F.lit) return;
      // aufsteigende Luftblasen
      for (let i = 0; i < 5; i++) {
        const ph = (T * 0.8 + i * 0.21) % 1;
        const x = (i % 2 ? 0.8 : -0.8) + Math.sin(T * 3 + i) * 0.1;
        c.globalAlpha = 1 - ph;
        c.beginPath(); c.arc(x, 0.6 + ph * 2.6, 0.06 + i * 0.012, 0, TAU); c.lineWidth = 0.025; c.strokeStyle = '#d8f6ff'; c.stroke();
      }
      c.globalAlpha = 1;
    },
  });

  // 10 – Zauberschloss: verzauberte Kutsche (lila-gold, große Speichenräder, Laternen)
  def('carriage', {
    name: 'Zauberkutsche', base: '#5b2a8c', roof: '#2e1849', bevel: '#3a1f5c', prof: profRound(0.88, 0.5, 4),
    wheel: { r: 0.62, type: 'spoke', rim: '#f2c14e' }, gap: 0.7,
    side(F) {
      bands([0.88, 1.02, '#f2c14e', 2.5, 2.58, '#f2c14e']);
      const ws = [SW.len * 0.22, SW.len * 0.78];
      for (const m of ws) {
        sRect(1.4, 2.3, m - 0.6, m + 0.6, '#f2c14e');
        sEll(2.3, m, 0.6, 0.28, '#f2c14e');
        const g = F.night ? '#ffd27a' : '#ffcf6b';
        sRect(1.46, 2.28, m - 0.53, m + 0.53, g); sEll(2.28, m, 0.53, 0.22, g);
        if (SW.s > 7) { sPoly([2.42, m - 0.53, 2.42, m - 0.22, 1.85, m - 0.42, 1.46, m - 0.4, 1.46, m - 0.53], '#8a2f6f'); sPoly([2.42, m + 0.53, 2.42, m + 0.22, 1.85, m + 0.42, 1.46, m + 0.4, 1.46, m + 0.53], '#8a2f6f'); }
      }
      // Tür mit Stern-Wappen
      const d = SW.len * 0.5;
      sRect(1.04, 2.46, d - 0.5, d + 0.5, '#4a2275');
      if (SW.s > 6) {
        sLine(1.1, d - 0.44, 2.4, d - 0.44, 0.04, '#f2c14e'); sLine(1.1, d + 0.44, 2.4, d + 0.44, 0.04, '#f2c14e');
        const st = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.13 : 0.3; st.push(1.75 - Math.sin(a) * r, d + Math.cos(a) * r); }
        sPoly(st, '#ffe08a');
      }
      if (SW.s > 8) for (const m of ws) { sEll(1.2, m, 0.12, 0.08, '#f2c14e'); sEll(2.68, m, 0.1, 0.07, '#f2c14e'); }
      // Unterbau + Räder
      sRect(0.62, 0.9, 0.4, SW.len - 0.4, '#2a1840');
      for (const l of [0.85, SW.len - 0.85]) sWheel(l, this.wheel.r, F, 'spoke', this.wheel.rim, 0.1);
    },
    deco(F) {
      rRect(-0.42, 0.42, 0.3, RF.len - 0.3, '#3d2163');
      if (SW.s > 4) {
        for (const l of [0.35, RF.len - 0.35]) for (const x of [-0.45, 0.45]) {
          P(RF.cx + x, TH + 0.14, RF.z0 + l); if (RF.z0 + l > ZN) { c.beginPath(); c.arc(PX, PY, 0.14 * PS, 0, TAU); fill('#f2c14e'); }
        }
        wline(RF.cx - 0.45, TH + 0.12, RF.z0 + 0.35, RF.cx - 0.45, TH + 0.12, RF.z0 + RF.len - 0.35, 0.05, '#f2c14e');
        wline(RF.cx + 0.45, TH + 0.12, RF.z0 + 0.35, RF.cx + 0.45, TH + 0.12, RF.z0 + RF.len - 0.35, 0.05, '#f2c14e');
      }
    },
    under(F) {
      lr(-0.6, 0.3, 1.2, 0.6, 0.06, '#2a1840');
      lr(-1.12, 0, 0.12, 1.24, 0.05, '#1e1230'); lr(1.0, 0, 0.12, 1.24, 0.05, '#1e1230');
      lc(-1.06, 0.62, 0.1, '#f2c14e'); lc(1.06, 0.62, 0.1, '#f2c14e');
    },
    front(F) {
      fbands([0.88, 1.02, '#f2c14e', 2.5, 2.58, '#f2c14e']);
      lr(-0.62, 1.38, 1.24, 0.98, 0.5, '#f2c14e');
      lr(-0.55, 1.44, 1.1, 0.86, 0.45, F.night ? '#ffd27a' : '#ffcf6b');
      lc(0, 1.95, 0.32, 'rgba(255,250,220,0.55)');
      lline(0, 1.44, 0, 2.3, 0.05, '#c8962e'); lline(-0.55, 1.86, 0.55, 1.86, 0.05, '#c8962e');
      // Vorhänge, seitlich gerafft
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(s * 0.56, 2.3); c.lineTo(s * 0.2, 2.3); c.quadraticCurveTo(s * 0.26, 1.95, s * 0.46, 1.8);
        c.quadraticCurveTo(s * 0.36, 1.6, s * 0.42, 1.42); c.lineTo(s * 0.56, 1.42); c.closePath(); c.fillStyle = '#8a2f6f'; c.fill();
        lc(s * 0.47, 1.8, 0.04, '#f2c14e');
      }
      lr(-0.55, 2.18, 1.1, 0.12, 0.03, '#a83c86');
      const st = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.08 : 0.19; st.push(Math.cos(a) * r, 1.15 + Math.sin(a) * r); }
      lpoly(st, '#ffe08a');
      for (const x of [-0.8, 0.8]) { c.beginPath(); c.moveTo(x - 0.14, 1.12); c.quadraticCurveTo(x, 1.32, x + 0.14, 1.12); c.lineWidth = 0.04; c.strokeStyle = '#f2c14e'; c.stroke(); }
    },
    after(F) {     // Laternen + Funkeln
      const fl = 0.85 + 0.15 * Math.sin(T * 13 + F.seed);
      for (const x of [-1.12, 1.12]) {
        lr(x - 0.03, 2.0, 0.06, 0.5, 0.02, '#1e1230');
        lr(x - 0.12, 2.42, 0.24, 0.34, 0.06, '#f2c14e');
        lr(x - 0.08, 2.47, 0.16, 0.24, 0.04, '#fff1b8');
        lpoly([x - 0.14, 2.76, x + 0.14, 2.76, x, 2.92], '#f2c14e');
        F.glows.push(x, 2.59, 0.55 * fl);
      }
      if (F.s > 6) for (let i = 0; i < 6; i++) {
        const ph = (T * 0.5 + i / 6 + F.seed * 0.1) % 1, a = Math.sin((T + i) * 4) * 0.5 + 0.5;
        const x = Math.sin(i * 2.4 + F.seed) * 1.2, y = 0.8 + ph * 2.8;
        sparkle(x, y, 0.07 + 0.07 * a, a * (1 - ph));
      }
    },
  });

  // 11 – Mond: Mondfahrzeug (weiß/orange, Solarflügel, Ballonräder)
  def('rover', {
    name: 'Mondfahrzeug', base: '#e9edf2', roof: '#d5dce4', prof: profRound(1.02, 0.34, 3),
    wheel: { r: 0.5, type: 'tread', rim: '#c7ced8' }, gap: 0.8,
    side(F) {
      bands([1.02, 1.16, '#5c6672', 1.2, 1.36, '#ff7b2e', 2.62, 2.7, '#ff7b2e']);
      if (SW.s > 6) for (let l = 1.5; l < SW.len - 0.5; l += 1.6) sLine(1.4, l, 2.58, l, 0.025, '#b9c2cc');
      sEll(2.0, F.k === 0 ? 0.95 : SW.len * 0.5, 0.34, 0.34, '#9aa4b0');
      sEll(2.0, F.k === 0 ? 0.95 : SW.len * 0.5, 0.27, 0.27, F.night ? '#ffd27a' : '#2a4b78');
      if (SW.s > 8) { for (let i = 0; i < 4; i++) sRect(1.55, 1.62, SW.len - 1.6 + i * 0.3, SW.len - 1.45 + i * 0.3, '#7b8591'); }
      sRect(0.45, 1.02, 0.25, SW.len - 0.25, '#4a525d');
      const n = SW.len > 5 ? 3 : 2;
      for (let i = 0; i < n; i++) { const l = 0.75 + i * (SW.len - 1.5) / (n - 1); sWheel(l, this.wheel.r, F, 'tread', this.wheel.rim, 0.12); }
    },
    deco(F) {
      // Solarflügel
      const a = 0.4, b = RF.len - 0.4;
      rRect(-0.86, 0.86, a, b, '#9aa4b0');
      const n = Math.max(1, Math.round((b - a) / 1.4));
      for (let i = 0; i < n; i++) {
        const p = a + i * (b - a) / n + 0.06, q = a + (i + 1) * (b - a) / n - 0.06;
        rRect(-0.8, -0.04, p, q, '#2547a0'); rRect(0.04, 0.8, p, q, '#2547a0');
        if (SW.s > 8) { rRect(-0.8, 0.8, (p + q) / 2 - 0.02, (p + q) / 2 + 0.02, '#4a6fd0'); }
      }
      if (F.k === 0 && RF.z0 + 0.7 > ZN) {   // Antennenschüssel
        const x = RF.cx - 0.55, z = RF.z0 + 0.7;
        wline(x, TH, z, x, TH + 0.7, z, 0.05, '#7b8591');
        P(x, TH + 0.85, z); const r = 0.32 * PS;
        c.beginPath(); c.ellipse(PX, PY, r, r * 0.6, -0.4, 0, TAU); fill('#f1f4f8');
        c.beginPath(); c.ellipse(PX, PY, r * 0.7, r * 0.4, -0.4, 0, TAU); fill('#cdd5de');
        c.beginPath(); c.arc(PX, PY, Math.max(1, r * 0.12), 0, TAU); fill('#ff7b2e');
      }
      if (F.lit && F.k === 0) beacon(0.55, 0.5, F, '#ff5a2e');
    },
    under(F) { lr(-0.82, 0.42, 1.64, 0.6, 0.06, '#4a525d'); lwheelsFront(F, 0.5, 0.86, 0.36, '#2a2e35'); for (const x of [-0.86, 0.86]) for (let y = 0.1; y < 0.95; y += 0.18) lr(x - 0.18, y, 0.36, 0.06, 0, '#3e444d'); },
    front(F) {
      fbands([1.02, 1.18, '#5c6672', 1.2, 1.36, '#ff7b2e']);
      lr(-0.84, 1.74, 1.68, 0.96, 0.3, '#c9a24a');
      lglass(-0.78, 1.8, 1.56, 0.84, 0.26, F, F.night ? '#2c3f5c' : '#203048');
      for (let i = 0; i < 5; i++) lpoly([-0.8 + i * 0.36, 1.2, -0.62 + i * 0.36, 1.36, -0.5 + i * 0.36, 1.36, -0.68 + i * 0.36, 1.2], '#2a2e35');
      llamp(-0.72, 1.54, 0.1, F); llamp(-0.44, 1.54, 0.1, F); llamp(0.44, 1.54, 0.1, F); llamp(0.72, 1.54, 0.1, F);
      lr(-0.18, 1.46, 0.36, 0.18, 0.04, '#3a404a'); lc(0, 1.55, 0.06, F.lit ? '#ff5a2e' : '#7a2a1a');
    },
  });

  // 12 – Weltraumstation: Fracht-Kapsel (dunkles Metall, Neon, Schwebe-Düsen)
  def('capsule', {
    name: 'Fracht-Kapsel', base: '#2c3654', roof: '#3a4670', bevel: '#36416a', hover: true,
    prof: [[-0.62, 0.62], [0.62, 0.62], [1, 1.0], [1, 2.6], [0.62, 3], [-0.62, 3], [-1, 2.6], [-1, 1.0]],
    gap: 0.5,
    pre(o, cx, z, len, cars, carLen, gap) {  // Schwebe-Lichtflecken unter den Düsen
      const pulse = Math.round((0.5 + 0.15 * Math.sin(T * 6 + (o.wz || 0))) * 20) / 20;
      for (let k = 0; k < cars; k++) for (const l of [0.7, carLen - 0.7]) {
        const zz = z + k * (carLen + gap) + l;
        if (zz - 0.7 <= ZN) continue;
        P(cx, 0.02, zz - 0.7); const ya = PY; P(cx, 0.02, zz + 0.7); const yb = PY; P(cx, 0.02, zz);
        const rx = 0.85 * PS, ry = Math.max(1, (ya - yb) / 2);
        if (rx < 4) continue;
        c.save(); c.translate(PX, (ya + yb) / 2); c.scale(1, ry / rx);
        glow(0, 0, rx, '#3ef2ff', pulse);
        c.restore();
      }
    },
    side(F) {
      bands([1.0, 1.08, '#1a2038', 1.14, 1.22, '#3ef2ff', 2.4, 2.48, '#ff4fd8']);
      if (SW.s > 6) for (let l = 0.9; l < SW.len - 0.4; l += 1.8) sLine(1.26, l, 2.38, l, 0.03, '#1a2038');
      const m = SW.len * 0.5;
      sRect(1.38, 2.26, m - 0.9, m + 0.9, '#232b45');
      if (SW.s > 6) for (let i = 0; i < 6; i++) { const a = m - 0.9 + i * 0.3; sPoly([1.38, a, 1.38, a + 0.15, 1.52, a + 0.3, 1.52, a + 0.15], '#ffcc33'); }
      sRect(1.6, 2.2, m - 0.8, m + 0.8, '#39446c');
      const blink = Math.sin(T * 5 + F.seed) > 0;
      sEll(2.05, m + 0.6, 0.06, 0.06, blink ? '#7dff9a' : '#2b6a3a');
      sEll(2.05, m - 0.6, 0.06, 0.06, '#3ef2ff');
      // Düsen unten
      for (const l of [0.7, SW.len - 0.7]) { sRect(0.62, 0.9, l - 0.35, l + 0.35, '#1a2038'); }
    },
    deco(F) {
      rRect(-0.62, 0.62, 0.15, RF.len - 0.15, '#33406a');
      rRect(-0.6, -0.54, 0.2, RF.len - 0.2, '#3ef2ff'); rRect(0.54, 0.6, 0.2, RF.len - 0.2, '#3ef2ff');
      if (F.k === 0) rBox(-0.25, 0.25, 0.18, 0.8, 1.6, '#4a5682');
    },
    under(F) { lr(-0.5, 0.3, 1.0, 0.34, 0.08, '#1a2038'); lc(-0.3, 0.32, 0.12, '#3ef2ff'); lc(0.3, 0.32, 0.12, '#3ef2ff'); },
    front(F) {
      fbands([1.0, 1.08, '#1a2038', 2.4, 2.48, '#ff4fd8']);
      const hx = [-0.62, 1.12, -0.38, 0.78, 0.38, 0.78, 0.62, 1.12, 0.62, 2.12, 0.38, 2.46, -0.38, 2.46, -0.62, 2.12];
      lpoly(hx, '#3ef2ff');
      lpoly([-0.55, 1.15, -0.34, 0.86, 0.34, 0.86, 0.55, 1.15, 0.55, 2.09, 0.34, 2.38, -0.34, 2.38, -0.55, 2.09], '#1e2540');
      lr(-0.4, 1.4, 0.8, 0.7, 0.08, '#2c3654');
      ltext('K-07', 0, 1.75, 0.24, '#3ef2ff');
      for (const x of [-0.82, 0.82]) { lpoly([x - 0.1, 1.5, x, 1.65, x + 0.1, 1.5, x + 0.1, 1.38, x, 1.53, x - 0.1, 1.38], '#ff4fd8'); }
      llamp(-0.8, 2.25, 0.09, F, '#1a2038'); llamp(0.8, 2.25, 0.09, F, '#1a2038');
      if (F.s > 6) { F.glows.push(0, 1.6, 1.0); }
    },
    endCap(F) { lr(-0.5, 1.2, 1.0, 1.4, 0.1, '#232b45'); lr(-0.45, 1.85, 0.9, 0.06, 0, '#3ef2ff'); },
  });

  // Vereinfachte Darstellung für ferne Fahrzeuge (wenige große Flächen statt hunderter Details).
  //   band: [y0, y1, Farbe, …] über die ganze Seitenwand ('G' = Glasfarbe) · win: Frontscheiben [x, y, w, h, Farbe?]
  //   lamps: Scheinwerfer [x, y, …] · wheels: Radius (Räder an beiden Enden) · side(F): eigene Zusatzflächen
  const LO = {
    cart: { band: [0.55, 0.78, '#163f86', 0.78, 0.98, '#ff7a1a', 1.08, 2.58, '#e8edf3', 2.7, 2.86, '#ffffff'], win: [[-0.84, 1.62, 1.68, 1.0]], lamps: [-0.66, 1.3, 0.66, 1.3], wheels: 0.34 },
    bus: { band: [0.45, 0.66, '#2a2a2a', 1.12, 1.22, '#2a2a2a', 1.52, 2.6, '#222222', 1.58, 2.54, 'G', 2.66, 2.74, '#e3a600'], win: [[-0.9, 1.42, 1.8, 1.2]], lamps: [-0.72, 0.96, 0.72, 0.96], wheels: 0.46 },
    tram: { band: [0.38, 1.02, '#f5f7fa', 1.02, 1.42, '#1f6fd6', 1.42, 2.48, '#f5f7fa', 1.5, 2.42, 'G', 2.48, 2.72, '#1f6fd6', 2.72, 3, '#f5f7fa'], win: [[-0.8, 1.42, 1.6, 0.92]], lamps: [-0.62, 0.8, 0.62, 0.8] },
    double: { band: [0.42, 0.62, '#272727', 1.03, 1.77, '#222222', 1.08, 1.72, 'G', 1.84, 1.98, '#f2e3bd', 2.07, 2.77, '#222222', 2.12, 2.72, 'G'], win: [[-0.86, 1.05, 1.72, 0.7], [-0.86, 2.13, 1.72, 0.6]], lamps: [-0.68, 0.82, 0.68, 0.82], wheels: 0.45 },
    subway: { band: [0.42, 0.56, '#7f8893', 1.58, 2.38, '#8d96a1', 1.62, 2.34, 'G', 2.44, 2.56, '#d23a7a'], win: [[-0.9, 1.66, 1.8, 0.72]], lamps: [-0.73, 1.0, 0.73, 1.0] },
    icecream: { band: [0.52, 0.74, '#ff7eb6', 0.74, 0.96, '#f5d398', 1.18, 1.3, '#ff7eb6', 1.3, 2.42, '#ffffff', 1.36, 2.32, 'G', 2.52, 2.62, '#ff7eb6'], win: [[-0.78, 1.66, 1.56, 0.8]], lamps: [-0.62, 1.1, 0.62, 1.1], wheels: 0.4 },
    container: { band: [0.58, 0.72, 'D', 2.86, 3, 'D'], under: [0.22, 0.58, '#3a3f47', 0.22, 0.3, '#ffcc33'], win: [], lamps: [], wheels: 0.22 },
    monorail: { band: [0.82, 0.92, '#c7ced7', 1.12, 1.24, '#d6a93a', 1.62, 2.38, '#123547', 2.38, 2.44, '#d6a93a'], win: [[-0.84, 1.66, 1.68, 0.92, '#123547']], lamps: [-0.69, 1.24, 0.69, 1.24] },
    sub: { band: [1.05, 1.2, '#18a8a3', 2.18, 2.3, '#18a8a3'], win: [], circ: [0, 1.7, 0.55], lamps: [0, 2.66, -0.72, 0.9, 0.72, 0.9],
      side(F) { for (let l = 1.1; l < SW.len - 0.6; l += 1.55) { sEll(1.7, l, 0.34, 0.34, '#e0a640'); sEll(1.7, l, 0.23, 0.23, F.night ? '#bdf3ff' : '#1d5673'); } } },
    carriage: { band: [0.62, 0.9, '#2a1840', 0.88, 1.02, '#f2c14e', 2.5, 2.58, '#f2c14e'], win: [[-0.6, 1.4, 1.2, 0.95, '#ffcf6b']], lamps: [], wheels: 0.62,
      side(F) { for (const m of [SW.len * 0.22, SW.len * 0.78]) sRect(1.42, 2.3, m - 0.56, m + 0.56, F.night ? '#ffd27a' : '#ffcf6b'); sRect(1.04, 2.46, SW.len * 0.5 - 0.5, SW.len * 0.5 + 0.5, '#4a2275'); } },
    rover: { band: [0.45, 1.02, '#4a525d', 1.02, 1.16, '#5c6672', 1.2, 1.36, '#ff7b2e', 2.62, 2.7, '#ff7b2e'], win: [[-0.8, 1.76, 1.6, 0.92, '#c9a24a'], [-0.74, 1.82, 1.48, 0.8]], lamps: [-0.72, 1.54, -0.44, 1.54, 0.44, 1.54, 0.72, 1.54], wheels: 0.5 },
    capsule: { band: [1.0, 1.08, '#1a2038', 1.14, 1.22, '#3ef2ff', 2.4, 2.48, '#ff4fd8'], win: [[-0.6, 0.86, 1.2, 1.56, '#3ef2ff'], [-0.52, 0.94, 1.04, 1.4, '#1e2540']], lamps: [-0.8, 2.25, 0.8, 2.25],
      side(F) { const m = SW.len * 0.5; sRect(1.38, 2.26, m - 0.9, m + 0.9, '#39446c'); } },
  };
  for (const k in LO) STY[k].lo = LO[k];

  // Welt-Zuordnung und Synonyme (worlds.js liefert trainStyle; wir akzeptieren auch Welt-IDs und deutsche Namen)
  const ALIAS = {
    track: 'cart', school: 'bus', munich: 'tram', london: 'double', newyork: 'subway', beach: 'icecream',
    ship: 'container', dubai: 'monorail', underwater: 'sub', castle: 'carriage', moon: 'rover', space: 'capsule',
  };
  const KEYWORDS = [
    ['material', 'cart'], ['sport', 'cart'], ['cart', 'cart'], ['wagon', 'cart'],
    ['double', 'double'], ['doppel', 'double'], ['decker', 'double'],
    ['school', 'bus'], ['schul', 'bus'], ['bus', 'bus'],
    ['tram', 'tram'], ['straßen', 'tram'],
    ['subway', 'subway'], ['ubahn', 'subway'], ['u-bahn', 'subway'], ['metro', 'subway'],
    ['ice', 'icecream'], ['eis', 'icecream'],
    ['container', 'container'], ['luggage', 'container'], ['gepäck', 'container'],
    ['mono', 'monorail'], ['schiene', 'monorail'],
    ['sub', 'sub'], ['boot', 'sub'], ['boat', 'sub'],
    ['carriage', 'carriage'], ['coach', 'carriage'], ['kutsch', 'carriage'],
    ['rover', 'rover'], ['lunar', 'rover'], ['mond', 'rover'], ['moon', 'rover'],
    ['capsule', 'capsule'], ['kapsel', 'capsule'], ['cargo', 'capsule'], ['fracht', 'capsule'], ['space', 'capsule'],
  ];
  const RESOLVED = new Map();
  function resolve(key) {
    if (!key) return null;
    let r = RESOLVED.get(key);
    if (r !== undefined) return r;
    r = STY[key] || STY[ALIAS[key]] || null;
    if (!r) { const k = String(key).toLowerCase(); for (const [w, s] of KEYWORDS) if (k.indexOf(w) >= 0) { r = STY[s]; break; } }
    RESOLVED.set(key, r);
    return r;
  }
  function styleFor(o, env) {
    const w = env && env.world;
    return resolve(o.style) || (w && (resolve(w.trainStyle) || resolve(w.id))) || STY.bus;
  }

  // ---------------------------------------------------------------- Zusatz-Details
  function sparkle(x, y, r, a) {      // 4-zackiges Funkeln (lokal, y oben)
    if (a <= 0.02) return;
    c.globalAlpha = a; c.fillStyle = '#fff6c8';
    c.beginPath(); c.moveTo(x, y + r * 2); c.lineTo(x + r * 0.35, y + r * 0.35); c.lineTo(x + r * 2, y); c.lineTo(x + r * 0.35, y - r * 0.35);
    c.lineTo(x, y - r * 2); c.lineTo(x - r * 0.35, y - r * 0.35); c.lineTo(x - r * 2, y); c.lineTo(x - r * 0.35, y + r * 0.35); c.closePath(); c.fill();
    c.globalAlpha = 1;
  }
  function beacon(x, l, F, col) {     // Rundumleuchte auf dem Dach (blinkt bei fahrenden Fahrzeugen)
    const z = RF.z0 + l; if (z <= ZN) return;
    box(RF.cx + x - 0.12, RF.cx + x + 0.12, TH, TH + 0.08, z - 0.12, z + 0.12, '#444', '#333', '#2a2a2a');
    P(RF.cx + x, TH + 0.2, z);
    const r = 0.13 * PS, on = Math.sin(T * 14) > 0;
    c.beginPath(); c.ellipse(PX, PY, r, r * 1.1, 0, 0, TAU); fill(on ? '#fff3c4' : col);
    if (on) glow(PX, PY, r * 6, col, 0.8);
  }
  function pantograph(l, F) {          // Stromabnehmer der Tram
    const cx = RF.cx, z = RF.z0 + l; if (z - 0.6 <= ZN) return;
    box(cx - 0.35, cx + 0.35, TH, TH + 0.12, z - 0.45, z + 0.45, '#8b95a1', '#6f7884', '#5d6672');
    const h = TH + 0.95, col = '#3c434c';
    wline(cx - 0.3, TH + 0.12, z - 0.4, cx, TH + 0.6, z, 0.05, col);
    wline(cx + 0.3, TH + 0.12, z - 0.4, cx, TH + 0.6, z, 0.05, col);
    wline(cx - 0.3, TH + 0.12, z + 0.4, cx, TH + 0.6, z, 0.05, col);
    wline(cx + 0.3, TH + 0.12, z + 0.4, cx, TH + 0.6, z, 0.05, col);
    wline(cx, TH + 0.6, z, cx - 0.4, h, z, 0.05, col); wline(cx, TH + 0.6, z, cx + 0.4, h, z, 0.05, col);
    wline(cx - 0.65, h, z, cx + 0.65, h, z, 0.07, '#2a2f35');
  }
  function awning(a, b, F) {           // gestreifte Markise am Eiswagen
    const x = SW.x, s = SW.sgn, n = Math.max(3, Math.round((b - a) / 0.32));
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const p = SW.z0 + a + i * w, q = p + w;
      if (p <= ZN) continue;
      c.beginPath(); M(x, 2.62, p); L(x, 2.62, q); L(x + s * 0.5, 2.32, q); L(x + s * 0.5, 2.32, p); c.closePath();
      fill(i % 2 ? '#ffffff' : '#ff6fae');
      if (SW.s > 7) { c.beginPath(); M(x + s * 0.5, 2.32, p); L(x + s * 0.5, 2.32, q); L(x + s * 0.5, 2.2, (p + q) / 2); c.closePath(); fill(i % 2 ? '#f1f1f1' : '#ff5c9f'); }
    }
  }
  function bigCone(F) {                // Riesen-Waffeleis auf dem Fahrerhaus (lokal)
    const y0 = TH - 0.05;
    lpoly([-0.26, y0 + 0.5, 0.26, y0 + 0.5, 0, y0 - 0.15], '#e2a85a');
    if (F.s > 8) { lline(-0.18, y0 + 0.42, 0.06, y0 + 0.02, 0.025, '#b97c35'); lline(0.18, y0 + 0.42, -0.06, y0 + 0.02, 0.025, '#b97c35'); }
    lc(-0.12, y0 + 0.6, 0.2, '#ff8fc0'); lc(0.13, y0 + 0.6, 0.2, '#8ee6d0'); lc(0, y0 + 0.8, 0.2, '#fff2c8');
    lc(0.02, y0 + 1.02, 0.07, '#e5243b'); lc(0.0, y0 + 1.04, 0.025, '#fff');
    lc(-0.07, y0 + 0.86, 0.05, 'rgba(255,255,255,0.7)');
  }

  // ---------------------------------------------------------------- Fahrzeug zeichnen
  const FI = { t: 0, k: 0, cars: 1, lit: false, moving: false, night: false, s: 1, glass: '', lamps: [], glows: [], rot: 0, col: '', seed: 0 };
  const GLASS_DAY = '#2b3f57', GLASS_NIGHT = '#f6c96c';

  function drawTrain(o, z, env) {
    const st = styleFor(o, env);
    const len = Math.max(2, o.len || 12);
    if (z + len <= ZN) return;
    const cx = (o.lane || 0) * C.LANE_W + (o.dx || 0);
    const moving = (o.speed || 0) > 0;
    const cars = U.clamp(o.cars || Math.max(1, Math.round(len / 9)), 1, 8);
    const gap = st.gap, carLen = (len - gap * (cars - 1)) / cars;
    const seed = ((o.wz || 0) * 7.13) % 10;
    OY += moving ? Math.sin(T * 31 + seed) * 0.012 : 0;
    if (st.hover) OY += 0.08 + Math.sin(T * 2.2 + seed) * 0.07;

    FI.moving = moving; FI.lit = moving; FI.night = NITE; FI.cars = cars; FI.seed = seed;
    FI.glass = NITE ? GLASS_NIGHT : GLASS_DAY;
    FI.rot = moving ? -T * (o.speed + (env.speed || 0)) / 0.4 : 0;

    // Kontakt-Schatten (am Boden, unabhängig vom Schweben)
    const oy = OY; OY = 0;
    const zs = Math.max(z - 0.35, ZN);
    const sa = st.hover ? 0.6 : 1;
    P(cx, 0, Math.max(z, ZN)); const nearS = PS;
    qY(cx - 1.15, cx + 1.15, 0.012, zs, z + len + 0.25); fill(st.hover ? 'rgba(0,0,0,0.060)' : 'rgba(0,0,0,0.100)');
    if (nearS > 5) {
      qY(cx - 1.03, cx + 1.03, 0.014, Math.max(z - 0.12, ZN), z + len); fill(st.hover ? 'rgba(0,0,0,0.132)' : 'rgba(0,0,0,0.220)');
      if (z > ZN) { qY(cx - 0.98, cx + 0.98, 0.016, Math.max(z - 0.02, ZN), Math.min(z + 0.9, z + len)); fill(st.hover ? 'rgba(0,0,0,0.108)' : 'rgba(0,0,0,0.180)'); }
    } else { qY(cx - 1.03, cx + 1.03, 0.014, Math.max(z - 0.12, ZN), z + len); fill(st.hover ? 'rgba(0,0,0,0.180)' : 'rgba(0,0,0,0.300)'); }
    if (moving && z > ZN + 0.3) headBeam(cx, z);
    if (st.pre) st.pre(o, cx, z, len, cars, carLen, gap);
    OY = oy;

    for (let k = cars - 1; k >= 0; k--) {
      const z0 = z + k * (carLen + gap), z1 = z0 + carLen;
      if (z1 <= ZN) continue;
      if (z0 - CAM > C.FAR + 10) continue;
      FI.k = k; FI.col = st.perCar ? CONT[(Math.floor(Math.abs(o.wz || 0)) + k) % CONT.length] : st.base;
      if (k < cars - 1) coupler(st, cx, z1, z1 + gap);
      drawCar(st, cx, z0, z1, carLen);
    }
    OY = 0;
  }

  function coupler(st, cx, a, b) {
    if (b <= ZN) return;
    const y0 = st.b + 0.25, y1 = Math.min(TH - 0.35, y0 + 1.9);
    if (st.key === 'container' || st.key === 'rover' || st.key === 'carriage') { box(cx - 0.12, cx + 0.12, 0.3, 0.46, a, b, '#555b63', '#3a3f47', '#3a3f47'); return; }
    box(cx - 0.62, cx + 0.62, y0, y1, a, b, '#3b4049', '#2b3038', '#30353d');
  }

  function drawCar(st, cx, z0, z1, carLen) {
    const ch = camHt();
    const visR = V.camX > cx + st.wallX, visL = V.camX < cx - st.wallX;
    const za = z0 < ZN ? ZN : z0;
    P(cx, 0, za); FI.s = PS;
    const lod = PS;

    // Unterbau
    if (lod > 4 && st.b > 0.25 && !st.hover && st.key !== 'monorail') box(cx - 0.78, cx + 0.78, 0.1, st.b + 0.02, z0 + 0.3, z1 - 0.3, null, '#23262c', '#2b2f36');

    // Profil-Flächen
    const E = st.E;
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      const vx = V.camX - (cx + e.x0), vy = ch - e.y0;
      if (e.nx * vx + e.ny * vy <= 0) continue;
      c.beginPath(); M(cx + e.x0, e.y0, za); L(cx + e.x1, e.y1, za); L(cx + e.x1, e.y1, z1); L(cx + e.x0, e.y0, z1); c.closePath();
      fill(st.perCar && !st.smooth ? (e.ny > 0.75 ? sh(FI.col, 0.06) : sh(FI.col, e.nx < 0 ? -0.04 : -0.12)) : e.col);
    }
    // Kantenlinien am Dach (Volumen/Lesbarkeit)
    if (lod > 5 && ch > TH && !st.smooth) {
      const e = st.topE, lc2 = st.perCar ? sh(FI.col, -0.3) : st.edgeCol;
      wline(cx + e.x0, e.y0, za, cx + e.x0, e.y0, z1, 0.03, lc2);
      wline(cx + e.x1, e.y1, za, cx + e.x1, e.y1, z1, 0.03, lc2);
      if (z0 >= ZN) wline(cx + e.x0, e.y0, z0, cx + e.x1, e.y1, z0, 0.03, 'rgba(255,255,255,0.55)');
    }
    // Seitenwand-Details
    // Seitenwand: volle Details nur in der Nähe, weiter weg wenige große Flächen (LOD nach Bildschirmgröße)
    if ((visR || visL) && st.side && lod > 2.2) {
      SW.st = st; SW.sgn = visR ? 1 : -1; SW.x = cx + SW.sgn * (st.wallX + 0.003); SW.k = visR ? -0.12 : -0.04;
      SW.z0 = z0; SW.len = carLen; SW.s = lod;
      if (lod > SIDE_LOD || !st.lo) st.side(FI); else sideLo(st, FI);
    }
    // Dach
    if (st.deco && ch > TH && lod > DECO_LOD) { RF.cx = cx; RF.z0 = z0; RF.len = carLen; SW.s = lod; st.deco(FI); }
    // Stirnseite
    if (z0 >= ZN) {
      FI.lamps.length = 0; FI.glows.length = 0;
      frontBegin(cx, z0);
      const full = lod > FRONT_LOD || !st.lo;
      if (st.under && full) st.under(FI);
      c.save();
      c.beginPath(); const p = st.prof; c.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); c.closePath();
      c.fillStyle = FI.col; c.fill();
      if (full) {
        c.clip();
        if (FI.k === 0) st.front(FI); else (st.endCap ? st.endCap(FI) : endCap(FI));
        // weiche Kanten-Schattierung für Volumen
        c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(0.82, 0, 0.4, TH + 0.1); c.fillRect(-1.2, 0, 2.4, st.b + 0.12);
        c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(-1.2, TH - 0.1, 2.4, 0.2);
      } else if (lod > 1.2) frontLo(st, FI);
      c.restore();
      if (FI.k === 0 && st.after && lod > 5) st.after(FI);
      glowPass(FI);
      if (FI.glows.length) softGlows(FI);
      c.restore();
    }
  }

  // Detailstufen (Pixel pro Welt-Einheit an der Wagenfront). Bei 400 px Breite: 9 ≈ 33, 8 ≈ 38, 7 ≈ 45 Einheiten entfernt.
  const SIDE_LOD = 9, DECO_LOD = 8, FRONT_LOD = 7;
  function loCol(col, F) { return col === 'G' ? F.glass : col === 'D' ? sh(F.col, -0.3) : col; }
  function sideLo(st, F) {
    const lo = st.lo, b = lo.band;
    for (let i = 0; i < b.length; i += 3) {
      const y0 = Math.max(b[i], st.wy0), y1 = Math.min(b[i + 1], st.wy1);
      if (y1 > y0) { const g = b[i + 2] === 'G'; sRect(y0, y1, g ? 0.3 : 0, g ? SW.len - 0.3 : SW.len, loCol(b[i + 2], F)); }
    }
    if (lo.under) for (let i = 0; i < lo.under.length; i += 3) sRect(lo.under[i], lo.under[i + 1], -0.05, SW.len + 0.05, lo.under[i + 2]);
    if (lo.side) lo.side(F);
    if (lo.wheels && SW.s > 4) {
      const r = lo.wheels;
      for (const l of [Math.min(1.2, SW.len * 0.2), Math.max(SW.len - 1.2, SW.len * 0.8)]) { sEll(r, l, r, r, '#1b1e24', SW.sgn * 0.02); if (SW.s > 5) sEll(r, l, r * 0.5, r * 0.5, '#aab3bf', SW.sgn * 0.02); }
    }
  }
  function frontLo(st, F) {
    const lo = st.lo, b = lo.band, w = st.wallX;
    if (F.s > 3.5) for (let i = 0; i < b.length; i += 3) { c.fillStyle = loCol(b[i + 2], F); c.fillRect(-w, b[i], 2 * w, b[i + 1] - b[i]); }
    if (F.k > 0) { lr(-0.42, 0.8, 0.84, 1.8, 0.08, sh(F.col, -0.2)); return; }
    for (const r of lo.win) lr(r[0], r[1], r[2], r[3], 0.08, r[4] || F.glass);
    if (lo.circ) { lc(lo.circ[0], lo.circ[1], lo.circ[2], '#e0a640'); lc(lo.circ[0], lo.circ[1], lo.circ[2] * 0.8, F.night ? '#a6ecff' : '#1d5673'); }
    const L = lo.lamps;
    for (let i = 0; i < L.length; i += 2) {
      lc(L[i], L[i + 1], 0.13, '#3a3f48');
      lc(L[i], L[i + 1], 0.1, F.lit ? '#fffbe8' : '#cfd8e3');
      if (F.lit) F.lamps.push(L[i], L[i + 1], 0.1);
    }
  }
  function endCapSimple(F) { lr(-0.9, 0.7, 1.8, 2.2, 0.04, sh(F.col, -0.18)); lr(-0.9, 2.6, 1.8, 0.12, 0, sh(F.col, -0.3)); }

  function endCap(F) {     // Rückwand eines Folgewagens (zwischen den Wagen sichtbar)
    lr(-0.45, 0.7, 0.9, 1.95, 0.08, sh(F.col, -0.2));
    lglass(-0.32, 1.7, 0.64, 0.8, 0.06, F);
  }
  function softGlows(F) {
    const sp = WID === 'space';
    for (let i = 0; i < F.glows.length; i += 3) glow(F.glows[i], F.glows[i + 1], F.glows[i + 2], sp ? '#3ef2ff' : '#ffd678', sp ? 0.35 : 0.55);
  }
  const BEAM_LEN = 5.5;
  function headBeam(cx, z) {      // zwei weiche Scheinwerferkegel auf dem Boden vor fahrenden Fahrzeugen
    const zf = Math.max(z - BEAM_LEN, -1.5);
    if (z - zf < 0.8) return;
    P(cx, 0, z); const y0 = PY; P(cx, 0, zf); const y1 = PY;
    if (y1 - y0 < 2) return;
    const a = NITE ? 0.22 : 0.12;
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(255,238,180,' + a + ')'); g.addColorStop(0.6, 'rgba(255,238,180,' + (a * 0.45).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,238,180,0)');
    c.globalCompositeOperation = 'lighter'; c.fillStyle = g;
    const k = (z - zf) / BEAM_LEN;
    for (const sx of [-0.6, 0.6]) {
      c.beginPath(); M(cx + sx - 0.2, 0.02, z); L(cx + sx + 0.2, 0.02, z);
      L(cx + sx * (1 + 0.5 * k) + 0.2 + 0.6 * k, 0.02, zf); L(cx + sx * (1 + 0.5 * k) - 0.2 - 0.6 * k, 0.02, zf); c.closePath(); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }

  // ---------------------------------------------------------------- Rampe
  const RAMP = {
    def: { deck: '#7d8a99', tread: '#677382', edge: '#ffc72c', edge2: '#2b2f36', frame: '#4b5563', arrow: '#ffd84a' },
    wood: { deck: '#a26b3a', tread: '#7d4f27', edge: '#f2c14e', edge2: '#5a3417', frame: '#5a3417', arrow: '#ffe08a' },
    neon: { deck: '#38426a', tread: '#2b3354', edge: '#3ef2ff', edge2: '#1a2038', frame: '#1f2744', arrow: '#ff4fd8' },
    sand: { deck: '#8fa1b3', tread: '#76889a', edge: '#ff7eb6', edge2: '#ffffff', frame: '#5c6b7a', arrow: '#ffffff' },
  };
  const RAMP_OF = { carriage: 'wood', container: 'wood', capsule: 'neon', rover: 'neon', icecream: 'sand' };

  function drawRamp(o, z, env) {
    const st = styleFor(o, env), R = RAMP[RAMP_OF[st.key]] || RAMP.def;
    const len = o.len || C.RAMP_LEN, z1 = z + len;
    if (z1 <= ZN) return;
    const cx = (o.lane || 0) * C.LANE_W + (o.dx || 0), x0 = cx - 1, x1 = cx + 1;
    const za = Math.max(z, ZN);
    const yAt = zz => TH * (zz - z) / len;
    const ya = yAt(za);
    // Schatten
    qY(cx - 1.18, cx + 1.18, 0.012, Math.max(z - 0.2, ZN), z1); fill('rgba(0,0,0,0.2)');
    // sichtbare Seite: Fachwerk
    let sx = null;
    if (V.camX < x0) sx = x0; else if (V.camX > x1) sx = x1;
    if (sx !== null) {
      c.beginPath(); M(sx, 0, za); L(sx, ya, za); L(sx, TH, z1); L(sx, 0, z1); c.closePath(); fill('rgba(20,24,32,0.35)');
      const bw = 0.12;
      const segs = 4;
      for (let i = 0; i <= segs; i++) {
        const zz = z + len * i / segs; if (zz < za) continue;
        wline(sx, 0, zz, sx, yAt(zz), zz, bw, R.frame);
        if (i > 0) { const zp = z + len * (i - 1) / segs; if (zp >= za) wline(sx, 0, zp, sx, yAt(zz), zz, bw * 0.7, R.frame); }
      }
      wline(sx, 0.05, za, sx, 0.05, z1, bw, R.frame);
    }
    // Fahrbahn
    c.beginPath(); M(x0, ya, za); L(x1, ya, za); L(x1, TH, z1); L(x0, TH, z1); c.closePath(); fill(R.deck);
    P(cx, 0, za); const lod = PS;
    if (lod > 3) {
      // Querriffel
      for (let zz = z + 0.25; zz < z1 - 0.05; zz += 0.32) {
        if (zz < za) continue;
        const y = yAt(zz);
        c.beginPath(); M(x0 + 0.18, y + 0.005, zz); L(x1 - 0.18, y + 0.005, zz); c.lineWidth = Math.max(1, 0.06 * PS); c.strokeStyle = R.tread; c.stroke();
      }
      // Pfeile nach oben
      const ph = (T * 1.2) % 1;
      for (let i = 0; i < 3; i++) {
        const zz = z + 0.5 + (i + ph * 0) * 1.25;
        if (zz < za || zz + 0.8 > z1) continue;
        const pts = [-0.5, 0, 0, 0.55, 0.5, 0, 0.5, 0.28, 0, 0.83, -0.5, 0.28];
        c.beginPath();
        for (let j = 0; j < pts.length; j += 2) { const zq = zz + pts[j + 1]; P(cx + pts[j], yAt(zq) + 0.01, zq); if (j) c.lineTo(PX, PY); else c.moveTo(PX, PY); }
        c.closePath(); c.globalAlpha = 0.55 + 0.45 * Math.max(0, Math.sin(T * 5 - i * 1.2));
        fill(R.arrow); c.globalAlpha = 1;
      }
    }
    // Seitenleisten mit Warnstreifen
    const seg = 0.5;
    for (const [ea, eb] of [[x0, x0 + 0.16], [x1 - 0.16, x1]]) {
      let n = 0;
      for (let zz = z; zz < z1 - 0.01; zz += seg, n++) {
        const zb = Math.min(zz + seg, z1); if (zb <= za) continue;
        const zq = Math.max(zz, za);
        c.beginPath(); M(ea, yAt(zq) + 0.06, zq); L(eb, yAt(zq) + 0.06, zq); L(eb, yAt(zb) + 0.06, zb); L(ea, yAt(zb) + 0.06, zb); c.closePath();
        fill(n % 2 ? R.edge2 : R.edge);
      }
    }
    // Auffahrkante
    if (z >= ZN) { qZ(x0, x1, 0, 0.06, z); fill(R.edge); }
  }

  // ---------------------------------------------------------------- Sperren
  // Jede Welt hat eigene Materialien und Farben. Form, Pfeilsymbole und Blinklichter bleiben überall gleich,
  // damit man sofort erkennt: niedrig = springen, Portal = rollen, Wand = ausweichen.
  //   p1: Muster des Sprung-Bretts · p2: Muster von Portal-Rahmen und Wand-Bändern
  //   pat: 'diag' | 'blocks' | 'diamond' | 'wood' | 'rail' | 'gold' | 'coral' | 'neon'
  //   lk (Lampenart): 'lamp' | 'candle' | 'pearl' | 'neon' · fx: weltspezifische Zusätze
  const BAR_BASE = {
    p1: { pat: 'diag', a: '#ffffff', b: '#e53935' }, p2: null,
    post: '#d9dde3', postD: '#9aa1aa', foot: '#3a3f47', refl: '#e53935', refl2: null,
    top: '#f4f4f4', side: '#b42323',
    sign: '#2bb673', signD: '#1f9d55', fg: '#ffffff',
    hi: '#2563eb', hiD: '#1d4ed8', hiTop: '#f2f2f2', hiSide: '#a87d00',
    wall: '#e8ebef', wallS: '#9aa2ad', edge: '#e53935',
    stop: '#e53935', stopD: '#b71c1c', x: '#ffffff', arr: '#ffd84a', arrD: '#1f2329',
    lamp: '#ffb020', lamp2: '#ff3b30', lk: 'lamp', fx: '',
  };
  function barTheme(o) { const r = Object.assign({}, BAR_BASE, o); if (!r.p2) r.p2 = r.p1; return r; }
  const BAR = {
    '': barTheme({}),
    // Leichtathletik-Hürde: weiß-schwarz, Tartan-Orange
    track: barTheme({
      p1: { pat: 'blocks', a: '#ffffff', b: '#1d1f24' }, post: '#f1f3f6', postD: '#b9c0c8', foot: '#2a2d33', refl: '#1d1f24',
      top: '#ffffff', side: '#3a3f47', sign: '#ff6a1a', signD: '#c44f0c', hi: '#2463cc', hiD: '#163f86', hiTop: '#ffffff', hiSide: '#3a3f47',
      wall: '#f1f3f6', wallS: '#a9b1bb', edge: '#ff6a1a', stop: '#e8452c', stopD: '#a8281a', arr: '#ff6a1a' }),
    // Schulbank-Holz mit gelb-schwarzen Enden, Tafel-Schild mit Kreide-Pfeilen
    school: barTheme({
      p1: { pat: 'wood', a: '#c98b4f', b: '#9c6634', trim: ['#ffcf1a', '#22252b'] }, p2: { pat: 'diag', a: '#ffcf1a', b: '#22252b' },
      post: '#3b8f5a', postD: '#2a6a42', foot: '#22252b', refl: '#ffcf1a', refl2: '#22252b', top: '#dba36a', side: '#8a5a2b',
      sign: '#2e5e45', signD: '#7a5230', fg: '#f4f1e6', hi: '#2e5e45', hiD: '#7a5230', hiTop: '#dba36a', hiSide: '#8a5a2b',
      wall: '#f4efe2', wallS: '#b9ad92', edge: '#ffcf1a', stop: '#e5463a', stopD: '#a82f25', arr: '#ffcf1a' }),
    // blau-weiße Rauten
    munich: barTheme({
      p1: { pat: 'diamond', a: '#ffffff', b: '#2a83dc' }, post: '#e8edf3', postD: '#a7b2bf', refl: '#2a83dc', refl2: '#ffffff',
      top: '#ffffff', side: '#1a5bb5', sign: '#1a4f9c', signD: '#ffffff', hi: '#1a4f9c', hiD: '#ffffff', hiTop: '#ffffff', hiSide: '#1a5bb5',
      wall: '#f3f6fa', wallS: '#a9b4c2', edge: '#2a83dc', stop: '#d32f2f', stopD: '#9a1f1f', arr: '#ffffff', arrD: '#1a4f9c' }),
    // rot-weiß mit schwarzen Pfosten
    london: barTheme({
      p1: { pat: 'diag', a: '#ffffff', b: '#d42330' }, post: '#26282d', postD: '#111215', foot: '#111215', refl: '#ffffff', refl2: '#26282d',
      top: '#ffffff', side: '#8a1119', sign: '#1d1f24', signD: '#f2e3bd', hi: '#123d8a', hiD: '#f2e3bd', hiTop: '#f2efe8', hiSide: '#8a1119',
      wall: '#f2efe8', wallS: '#b5aea2', edge: '#d42330', stop: '#d42330', stopD: '#8a1119', arr: '#ffd23f', arrD: '#1d1f24' }),
    // orange-weiße Straßen-Barrikade
    newyork: barTheme({
      p1: { pat: 'diag', a: '#ffffff', b: '#ff6a13', sw: 0.3 }, post: '#9aa3ad', postD: '#6c7480', refl: '#ff6a13', refl2: '#ffffff',
      top: '#ffffff', side: '#c24e0a', sign: '#1f2329', signD: '#ff6a13', hi: '#1f2329', hiD: '#ff6a13', hiTop: '#ffffff', hiSide: '#c24e0a',
      wall: '#eceef1', wallS: '#9aa3ad', edge: '#ff6a13', stop: '#ff6a13', stopD: '#c24e0a', arr: '#ffffff', arrD: '#1f2329' }),
    // Treibholz mit bunten Surfbrett-Streifen
    beach: barTheme({
      p1: { pat: 'wood', a: '#d6b993', b: '#a98a66', surf: ['#ff5c8a', '#ffd34d', '#36c5d6'] },
      post: '#c09b70', postD: '#8c6c4a', foot: '#8c6c4a', refl: '#36c5d6', refl2: '#ff5c8a', top: '#e4cba7', side: '#9a7a56',
      sign: '#24b3c4', signD: '#ffffff', hi: '#24b3c4', hiD: '#ffffff', hiTop: '#e4cba7', hiSide: '#9a7a56',
      wall: '#e6d2b3', wallS: '#ae9070', edge: '#ff5c8a', stop: '#ff5c8a', stopD: '#c23a63', arr: '#ffd34d', arrD: '#2a5560', lamp: '#ffd34d' }),
    // weiße Schiffsreling, Rettungsring-Rot, Marineblau
    ship: barTheme({
      p1: { pat: 'rail', a: '#ffffff', b: '#c3ccd6' }, p2: { pat: 'diag', a: '#ffffff', b: '#e5383b' },
      post: '#ffffff', postD: '#c3ccd6', foot: '#1c3b5a', refl: '#e5383b', refl2: '#ffffff', top: '#ffffff', side: '#c3ccd6',
      sign: '#e5383b', signD: '#ffffff', hi: '#1c3b5a', hiD: '#ffffff', hiTop: '#ffffff', hiSide: '#c3ccd6',
      wall: '#f5f7fa', wallS: '#aab4c0', edge: '#1c3b5a', stop: '#e5383b', stopD: '#a3201f', arr: '#ffffff', arrD: '#1c3b5a', fx: 'ship' }),
    // Sand und Gold
    dubai: barTheme({
      p1: { pat: 'gold', a: '#f1dcb0', b: '#c99a2e' }, post: '#d6a93a', postD: '#9c7720', foot: '#6d5520', refl: '#f1dcb0', refl2: '#d6a93a',
      top: '#f7e7c4', side: '#b8892a', sign: '#123547', signD: '#d6a93a', fg: '#f7d27a', hi: '#123547', hiD: '#d6a93a', hiTop: '#f7e7c4', hiSide: '#b8892a',
      wall: '#f3e6c9', wallS: '#c4ad7f', edge: '#d6a93a', stop: '#b8322a', stopD: '#7d1f19', x: '#f7e7c4', arr: '#d6a93a', arrD: '#123547' }),
    // Korallen, Muscheln, Algen; leuchtende Perlen statt Lampen
    underwater: barTheme({
      p1: { pat: 'coral', a: '#ff7f9e', b: '#ffb0c2' }, post: '#f06c8a', postD: '#b84862', foot: '#c9a87a', refl: '#ffd0dc', refl2: '#f06c8a',
      top: '#ffa3b8', side: '#c9506c', sign: '#18a8a3', signD: '#0f6f6c', hi: '#18a8a3', hiD: '#0f6f6c', hiTop: '#ffa3b8', hiSide: '#c9506c',
      wall: '#ff9bb0', wallS: '#c9667e', edge: '#ff6f91', stop: '#18a8a3', stopD: '#0f6f6c', arr: '#fff1b0', arrD: '#0f6f6c',
      lk: 'pearl', lamp: '#bdf3ff', lamp2: '#bdf3ff', fx: 'sea' }),
    // dunkles Holz, Violett-Gold, Kerzen statt Warnlampen
    castle: barTheme({
      p1: { pat: 'wood', a: '#6a4528', b: '#3e2715', trim: ['#f2c14e', '#5b2a8c'] }, p2: { pat: 'diag', a: '#f2c14e', b: '#5b2a8c' },
      post: '#4a2f1b', postD: '#26170b', foot: '#26170b', refl: '#f2c14e', refl2: '#4a2f1b', top: '#86603e', side: '#3e2715',
      sign: '#5b2a8c', signD: '#f2c14e', fg: '#ffe08a', hi: '#5b2a8c', hiD: '#f2c14e', hiTop: '#86603e', hiSide: '#3e2715',
      wall: '#5a3b24', wallS: '#2e1d10', edge: '#f2c14e', stop: '#5b2a8c', stopD: '#f2c14e', x: '#ffe08a', arr: '#ffe08a', arrD: '#2e1849',
      lk: 'candle', lamp: '#ffb347', lamp2: '#ffb347', fx: 'castle' }),
    // Metallgrau mit Orange, Nieten
    moon: barTheme({
      p1: { pat: 'diag', a: '#c9cfd6', b: '#ff7b2e' }, post: '#8a939e', postD: '#5c6672', foot: '#4a525d', refl: '#ff7b2e', refl2: '#c9cfd6',
      top: '#dfe4ea', side: '#6c7480', sign: '#2a2e35', signD: '#ff7b2e', fg: '#ffa463', hi: '#2a2e35', hiD: '#ff7b2e', hiTop: '#dfe4ea', hiSide: '#6c7480',
      wall: '#b9c0c8', wallS: '#79828d', edge: '#ff7b2e', stop: '#ff7b2e', stopD: '#b8521a', arr: '#ff7b2e', arrD: '#2a2e35', lamp: '#ff7b2e', fx: 'moon' }),
    // durchscheinende Neon-Energiebarriere (Cyan/Magenta)
    space: barTheme({
      p1: { pat: 'neon', a: '#3ef2ff', b: '#ff4fd8' }, post: '#2c3654', postD: '#1a2038', foot: '#1a2038', refl: '#3ef2ff', refl2: '#2c3654',
      top: null, side: null, sign: '#141a33', signD: '#3ef2ff', fg: '#3ef2ff', hi: '#141a33', hiD: '#ff4fd8', hiTop: null, hiSide: null,
      wall: '#3ef2ff', wallS: '#1a2038', edge: '#3ef2ff', stop: '#ff4fd8', stopD: '#ff4fd8', x: '#ffffff', arr: '#3ef2ff', arrD: '#141a33',
      lk: 'neon', lamp: '#3ef2ff', lamp2: '#ff4fd8', fx: 'space' }),
  };
  const barOf = () => BAR[WID] || BAR[''];

  function barrierBegin(o, z) {
    const cx = (o.lane || 0) * C.LANE_W + (o.dx || 0);
    return cx;
  }
  function shadowRect(x0, x1, za, zb, a) { if (zb <= ZN) return; qY(x0, x1, 0.012, Math.max(za, ZN), zb); fill('rgba(0,0,0,' + a + ')'); }

  // Signallicht (lokal, y oben) in der Art der Welt
  function bLamp(x, y, r, on, B, col, lod) {
    switch (B.lk) {
      case 'candle': {        // Kerze im Goldhalter, flackernde Flamme
        const f = 0.82 + 0.18 * Math.sin(T * 17 + x * 9) * Math.sin(T * 7.3 + x);
        lr(x - r * 1.1, y - r * 0.35, r * 2.2, r * 0.5, r * 0.2, '#f2c14e');
        lr(x - r * 0.55, y, r * 1.1, r * 2.1, r * 0.25, '#fff1d0');
        lr(x - r * 0.55, y, r * 0.35, r * 2.1, r * 0.15, '#e9d3a8');
        const fy = y + r * 2.75;
        if (lod > 4) glow(x, fy, r * 6 * f, '#ffb347', 0.7);
        c.beginPath(); c.ellipse(x, fy, r * 0.42 * f, r * 0.8 * f, 0, 0, TAU); c.fillStyle = '#ffb53a'; c.fill();
        c.beginPath(); c.ellipse(x, fy - r * 0.15, r * 0.22 * f, r * 0.42 * f, 0, 0, TAU); c.fillStyle = '#fff6d6'; c.fill();
        return;
      }
      case 'pearl': {         // Muschel mit leuchtender Perle
        r *= 1.6;
        c.beginPath(); c.moveTo(x, y - r * 0.4); c.arc(x, y - r * 0.4, r * 1.7, 0.15 * Math.PI, 0.85 * Math.PI); c.closePath();
        c.fillStyle = '#ffd6e0'; c.fill();
        if (lod > 6) { c.beginPath(); for (let i = 1; i < 5; i++) { const a = (0.15 + 0.7 * i / 5) * Math.PI; c.moveTo(x, y - r * 0.4); c.lineTo(x + Math.cos(a) * r * 1.6, y - r * 0.4 + Math.sin(a) * r * 1.6); } c.lineWidth = r * 0.16; c.strokeStyle = '#f2a8bb'; c.stroke(); }
        if (on && lod > 4) glow(x, y + r * 0.6, r * 4.5, '#bdf3ff', 0.75);
        lc(x, y + r * 0.6, r * 0.75, on ? '#ffffff' : '#e3f4ff');
        lc(x - r * 0.25, y + r * 0.85, r * 0.22, 'rgba(255,255,255,0.9)');
        return;
      }
      case 'neon': {          // Energie-Emitter
        lr(x - r * 1.2, y - r * 0.9, r * 2.4, r * 1.8, r * 0.4, '#1a2038');
        if (lod > 4) glow(x, y, r * (on ? 5.5 : 3.5), col, on ? 0.8 : 0.45);
        lc(x, y, r * 0.7, on ? '#ffffff' : col);
        return;
      }
      default:
        lc(x, y, r * 1.3, '#2a2e35');
        lc(x, y, r, on ? '#fff4c2' : col);
        if (on && lod > 4) glow(x, y, r * 5, col, 0.85);
    }
  }

  // Muster-Fläche (lokal, y oben) – Rechteck x, y, w, h
  function face(x, y, w, h, M2, lod) {
    const pat = M2.pat;
    if (pat === 'rail') { railFace(x, y, w, h, M2, lod); return; }
    if (pat === 'neon') { neonFace(x, y, w, h, M2, lod); return; }
    c.fillStyle = M2.a; c.fillRect(x, y, w, h);
    if (lod < 6) {             // fern: ruhige Grundform statt feiner Muster
      c.fillStyle = pat === 'wood' || pat === 'coral' ? sh(M2.a, -0.12) : M2.b;
      if (pat === 'blocks' || pat === 'diag') { const n = 5, bw = w / n; for (let i = 1; i < n; i += 2) c.fillRect(x + i * bw, y, bw, h); }
      else c.fillRect(x, y + h * 0.4, w, h * 0.2);
      return;
    }
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.fillStyle = M2.b;
    switch (pat) {
      case 'diag': diagFill(x, y, w, h, M2.sw || 0.22); break;
      case 'blocks': {
        const n = Math.max(3, Math.round(w / 0.34)) | 1, bw = w / n;
        for (let i = 1; i < n; i += 2) c.fillRect(x + i * bw, y, bw, h);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y + h - h * 0.14, w, h * 0.08);
        break;
      }
      case 'diamond': {        // Rauten: Rhomben in Diagonalreihen abwechselnd hell/dunkel
        const a = 0.19, b = 0.13;
        c.beginPath();
        for (let j = -1; j * b < h + b; j++) {
          const yc = y + j * b;
          for (let k = -2; k * 2 * a < w + 2 * a; k++) {
            const xc = x + 2 * k * a + ((j & 1) ? a : 0);
            const u = Math.round(((xc - x) / a - j) / 2);
            if (u & 1) continue;
            c.moveTo(xc - a, yc); c.lineTo(xc, yc + b); c.lineTo(xc + a, yc); c.lineTo(xc, yc - b); c.closePath();
          }
        }
        c.fill();
        break;
      }
      case 'wood': {
        const n = Math.max(2, Math.round(h / 0.16)), ph = h / n;
        c.fillStyle = sh(M2.a, 0.1); for (let i = 0; i < n; i += 2) c.fillRect(x, y + i * ph, w, ph);
        c.fillStyle = M2.b;
        for (let i = 1; i < n; i++) c.fillRect(x, y + i * ph - 0.012, w, 0.024);
        if (lod > 10) {        // Maserung und Nägel
          c.beginPath();
          for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
            const gx = x + ((i * 0.37 + k * 0.61) % 1) * w * 0.85, gy = y + (i + 0.5) * ph;
            c.moveTo(gx, gy); c.quadraticCurveTo(gx + 0.12, gy + ph * 0.18, gx + 0.26, gy);
          }
          c.lineWidth = 0.014; c.strokeStyle = M2.b; c.stroke();
          for (let i = 0; i < n; i++) { lc(x + 0.08, y + (i + 0.5) * ph, 0.022, '#3a2a1c'); lc(x + w - 0.08, y + (i + 0.5) * ph, 0.022, '#3a2a1c'); }
        }
        if (M2.surf) { const sy = y + h * 0.14, sw = h * 0.09; for (let i = 0; i < 3; i++) { c.fillStyle = M2.surf[i]; c.fillRect(x, sy + i * sw * 1.15, w, sw); } }
        if (M2.trim) {
          const tw = Math.min(0.32, w * 0.18);
          for (const tx of [x, x + w - tw]) { c.fillStyle = M2.trim[0]; c.fillRect(tx, y, tw, h); c.fillStyle = M2.trim[1]; c.save(); c.beginPath(); c.rect(tx, y, tw, h); c.clip(); diagFill(tx, y, tw, h, 0.09); c.restore(); }
        }
        break;
      }
      case 'gold': {
        const bh = Math.min(0.08, h * 0.16);
        c.fillRect(x, y, w, bh); c.fillRect(x, y + h - bh, w, bh);
        c.fillStyle = sh(M2.a, -0.08); c.fillRect(x, y + bh, w, h * 0.06);
        c.fillStyle = M2.b;
        const yc = y + h / 2, s = Math.min(0.12, h * 0.22);
        c.beginPath();
        for (let xc = x + 0.2; xc < x + w; xc += 0.36) { c.moveTo(xc - s, yc); c.lineTo(xc, yc + s); c.lineTo(xc + s, yc); c.lineTo(xc, yc - s); c.closePath(); }
        c.fill();
        c.fillStyle = '#fff6dc'; c.beginPath();
        for (let xc = x + 0.38; xc < x + w - 0.1; xc += 0.36) { c.moveTo(xc + 0.035, yc); c.arc(xc, yc, 0.035, 0, TAU); }
        c.fill();
        break;
      }
      case 'coral': {
        c.beginPath();
        for (let i = 0; i < 14; i++) {
          const bx = x + ((i * 0.618) % 1) * w, by = y + ((i * 0.381 + 0.2) % 1) * h, r = 0.05 + ((i * 7) % 5) * 0.018;
          c.moveTo(bx + r, by); c.arc(bx, by, r, 0, TAU);
        }
        c.fill();
        c.fillStyle = sh(M2.a, -0.2); c.beginPath();
        for (let i = 0; i < 22; i++) { const bx = x + ((i * 0.4142 + 0.1) % 1) * w, by = y + ((i * 0.7071) % 1) * h; c.moveTo(bx + 0.022, by); c.arc(bx, by, 0.022, 0, TAU); }
        c.fill();
        if (lod > 9) for (let i = 0; i < 3; i++) {        // kleine Muscheln
          const sx = x + (0.18 + i * 0.36) * w, sy = y + h * (i % 2 ? 0.3 : 0.62);
          c.beginPath(); c.moveTo(sx, sy - 0.05); c.arc(sx, sy - 0.05, 0.1, 0.15 * Math.PI, 0.85 * Math.PI); c.closePath(); c.fillStyle = '#fff1e6'; c.fill();
          c.beginPath(); c.moveTo(sx, sy - 0.05); c.lineTo(sx, sy + 0.04); c.moveTo(sx, sy - 0.05); c.lineTo(sx - 0.05, sy + 0.03); c.moveTo(sx, sy - 0.05); c.lineTo(sx + 0.05, sy + 0.03);
          c.lineWidth = 0.012; c.strokeStyle = '#e8a7b4'; c.stroke();
        }
        break;
      }
    }
    c.restore();
  }
  function diagFill(x, y, w, h, sw) {
    c.beginPath();
    for (let i = -h; i < w + h; i += sw * 2) { c.moveTo(x + i, y); c.lineTo(x + i + sw, y); c.lineTo(x + i + sw + h, y + h); c.lineTo(x + i + h, y + h); c.closePath(); }
    c.fill();
  }
  function railFace(x, y, w, h, M2, lod) {          // Reling: Handlauf, Zwischenstangen, Stützen
    c.fillStyle = M2.b;
    const n = Math.max(2, Math.round(w / 0.5));
    for (let i = 0; i <= n; i++) c.fillRect(x + i * (w - 0.06) / n, y, 0.06, h);
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x, y + h - 0.16, w, 0.04);
    lr(x - 0.03, y + h - 0.13, w + 0.06, 0.13, 0.05, M2.a);
    c.fillStyle = M2.a; c.fillRect(x, y + h * 0.42, w, 0.06); c.fillRect(x, y + 0.02, w, 0.06);
    if (lod > 8) { c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(x, y + h - 0.05, w, 0.025); c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x, y + h * 0.42, w, 0.02); }
  }
  function neonFace(x, y, w, h, M2, lod) {          // Energiefeld: durchscheinend, Scanlinien, helle Kanten
    c.fillStyle = alpha(M2.a, 0.26); c.fillRect(x, y, w, h);
    c.globalCompositeOperation = 'lighter';
    if (lod > 5) {
      const ph = (T * 0.6) % 0.12;
      c.fillStyle = alpha(M2.a, 0.22);
      for (let yy = y + ph; yy < y + h - 0.02; yy += 0.12) c.fillRect(x, yy, w, 0.025);
      const sx = x + ((T * 0.9) % 1.4) / 1.4 * (w + 0.6) - 0.3;          // wandernder Lichtschimmer
      c.fillStyle = alpha(M2.b, 0.25); c.fillRect(Math.max(x, sx), y, Math.min(0.22, x + w - sx), h);
    }
    c.fillStyle = M2.a; c.fillRect(x, y + h - 0.045, w, 0.045); c.fillStyle = M2.b; c.fillRect(x, y, w, 0.045);
    c.globalCompositeOperation = 'source-over';
  }
  // Algen an Pfosten (lokal, wiegen sich)
  function algae(x, y0, y1, lod) {
    if (lod < 6) return;
    c.beginPath();
    for (let k = -1; k <= 1; k += 2) {
      const bx = x + k * 0.05, sw = Math.sin(T * 2 + x * 3 + k) * 0.08;
      c.moveTo(bx, y0); c.bezierCurveTo(bx + 0.12 + sw, y0 + (y1 - y0) * 0.33, bx - 0.12 + sw, y0 + (y1 - y0) * 0.66, bx + sw * 1.5, y1);
    }
    c.lineWidth = 0.05; c.lineCap = 'round'; c.strokeStyle = '#2fbf71'; c.stroke(); c.lineCap = 'butt';
  }
  function lifebuoy(x, y, r) {                      // Rettungsring (lokal), Loch bleibt durchsichtig
    const ri = r * 0.55;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.arc(x, y, ri, TAU, 0, true); c.closePath(); c.fillStyle = '#e5383b'; c.fill();
    c.beginPath();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.6; c.moveTo(x + Math.cos(a - 0.32) * r, y + Math.sin(a - 0.32) * r); c.arc(x, y, r, a - 0.32, a + 0.32); c.arc(x, y, ri, a + 0.32, a - 0.32, true); c.closePath(); }
    c.fillStyle = '#ffffff'; c.fill();
    c.beginPath(); c.arc(x, y, ri, 0, TAU); c.lineWidth = r * 0.08; c.strokeStyle = '#a3201f'; c.stroke();
  }
  function coralTuft(x, y, s, col) {                // kleiner verzweigter Korallenstock (lokal)
    c.beginPath();
    c.moveTo(x, y); c.lineTo(x, y + s);
    c.moveTo(x, y + s * 0.45); c.lineTo(x - s * 0.45, y + s * 0.85);
    c.moveTo(x, y + s * 0.6); c.lineTo(x + s * 0.4, y + s * 1.05);
    c.moveTo(x - s * 0.3, y + s * 0.67); c.lineTo(x - s * 0.3, y + s * 1.0);
    c.lineWidth = s * 0.2; c.lineCap = 'round'; c.strokeStyle = col; c.stroke(); c.lineCap = 'butt';
  }
  function rivets(x0, x1, y, lod, col) { if (lod < 9) return; c.fillStyle = col; c.beginPath(); for (let x = x0; x <= x1 + 1e-6; x += 0.25) { c.moveTo(x + 0.03, y); c.arc(x, y, 0.03, 0, TAU); } c.fill(); }

  // niedrig → springen: Hürde mit Brett, Aufwärts-Pfeilen und Signallichtern
  function drawLow(o, z) {
    const cx = barrierBegin(o, z), H = C.LOW_BARRIER_H, B = barOf(), neon = B.p1.pat === 'neon';
    if (z + 0.4 <= ZN) return;
    P(cx, 0, Math.max(z, ZN)); const lod = PS;
    shadowRect(cx - 1.12, cx + 1.12, z - 0.25, z + 0.55, neon ? 0.12 : 0.22);
    // Füße (Kufen) + Beine in der Tiefe
    for (const sx of [-0.86, 0.86]) {
      box(cx + sx - 0.08, cx + sx + 0.08, 0, 0.08, z - 0.3, z + 0.5, sh(B.foot, 0.12), B.foot, sh(B.foot, -0.1));
      box(cx + sx - 0.06, cx + sx + 0.06, 0.08, H - 0.4, z + 0.04, z + 0.16, B.post, sh(B.post, -0.08), B.postD);
    }
    // Brett (3D)
    if (B.top) box(cx - 1.0, cx + 1.0, B.p1.pat === 'rail' ? H - 0.13 : H - 0.46, H, z, z + 0.18, B.top, null, B.side);
    if (z < ZN) return;
    frontBegin(cx, z);
    if (B.fx === 'sea') { algae(-0.86, 0.05, H - 0.42, lod); algae(0.86, 0.05, H - 0.5, lod); }
    face(-1.0, H - 0.46, 2.0, 0.46, B.p1, lod);
    if (B.fx === 'ship') lifebuoy(-0.64, H - 0.26, 0.17);
    if (B.fx === 'sea' && lod > 6) { coralTuft(-0.62, H - 0.02, 0.3, '#e0405f'); coralTuft(0.58, H - 0.02, 0.24, '#ff9a5a'); }
    if (neon) { c.globalCompositeOperation = 'lighter'; c.fillStyle = alpha(B.p1.a, 0.8); for (const sx of [-0.86, 0.86]) c.fillRect(sx - 0.018, 0.12, 0.036, H - 0.6); c.globalCompositeOperation = 'source-over'; }
    // „Spring“-Schild in der Mitte
    lr(-0.3, H - 0.52, 0.6, 0.58, 0.1, B.signD);
    lr(-0.26, H - 0.48, 0.52, 0.5, 0.08, B.sign);
    const yb = H - 0.42;
    lpoly([-0.18, yb + 0.12, 0, yb + 0.28, 0.18, yb + 0.12, 0.18, yb + 0.03, 0, yb + 0.19, -0.18, yb + 0.03], B.fg);
    lpoly([-0.18, yb + 0.28, 0, yb + 0.44, 0.18, yb + 0.28, 0.18, yb + 0.19, 0, yb + 0.35, -0.18, yb + 0.19], B.fg);
    if (neon && lod > 4) glow(0, H - 0.23, 0.45, B.p1.a, 0.35);
    if (!neon && B.p1.pat !== 'rail') { c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.025; c.strokeRect(-1.0, H - 0.46, 2.0, 0.46); }
    const on = Math.sin(T * 7 + o.wz) > 0.2;
    bLamp(-0.88, H + 0.08, 0.07, on, B, B.lamp, lod); bLamp(0.88, H + 0.08, 0.07, !on, B, B.lamp, lod);
    c.restore();
  }

  // hoch → rollen: Portal mit Schild, Abwärts-Pfeilen und freiem Durchgang
  function drawHigh(o, z) {
    const cx = barrierBegin(o, z), Y0 = C.HIGH_BARRIER_Y0, Y1 = C.HIGH_BARRIER_Y1, B = barOf(), neon = B.p2.pat === 'neon';
    if (z + 0.4 <= ZN) return;
    P(cx, 0, Math.max(z, ZN)); const lod = PS;
    shadowRect(cx - 1.25, cx - 0.95, z - 0.3, z + 0.5, 0.25); shadowRect(cx + 0.95, cx + 1.25, z - 0.3, z + 0.5, 0.25);
    shadowRect(cx - 0.95, cx + 0.95, z + 0.0, z + 0.4, neon ? 0.05 : 0.1);
    for (const sx of [-1.1, 1.1]) {
      box(cx + sx - 0.2, cx + sx + 0.2, 0, 0.12, z - 0.15, z + 0.35, sh(B.foot, 0.15), B.foot, sh(B.foot, -0.1));
      box(cx + sx - 0.09, cx + sx + 0.09, 0.12, Y1 + 0.1, z + 0.02, z + 0.2, sh(B.post, 0.06), B.post, B.postD);
    }
    if (B.hiTop) box(cx - 1.08, cx + 1.08, Y0, Y1, z, z + 0.16, B.hiTop, null, B.hiSide);
    if (z < ZN) return;
    frontBegin(cx, z);
    // Pfosten: Reflexstreifen bzw. Algen/Neonringe
    c.fillStyle = B.refl;
    for (const sx of [-1.1, 1.1]) for (let y = 0.3; y < Y0 - 0.1; y += 0.36) c.fillRect(sx - 0.09, y, 0.18, 0.13);
    if (neon && lod > 4) for (const sx of [-1.1, 1.1]) glow(sx, Y0 * 0.5, 0.5, B.refl, 0.3);
    if (B.fx === 'sea') { algae(-1.1, 0.1, Y0 - 0.15, lod); algae(1.1, 0.1, Y0 - 0.3, lod); }
    if (B.fx === 'castle' && lod > 5) for (const sx of [-1.1, 1.1]) lc(sx, Y1 + 0.12, 0.11, '#f2c14e');
    // Tafel
    face(-1.08, Y0, 2.16, Y1 - Y0, B.p2, lod);
    if (neon) {
      lr(-0.94, Y0 + 0.14, 1.88, Y1 - Y0 - 0.28, 0.1, alpha(B.hiD, 0.85));
      lr(-0.9, Y0 + 0.18, 1.8, Y1 - Y0 - 0.36, 0.08, 'rgba(14,18,40,0.82)');
    } else {
      lr(-0.94, Y0 + 0.14, 1.88, Y1 - Y0 - 0.28, 0.1, B.hiD);
      lr(-0.9, Y0 + 0.18, 1.8, Y1 - Y0 - 0.36, 0.08, B.hi);
      if (lod > 7) { c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(-0.86, Y1 - 0.36, 1.72, 0.12); }
    }
    // große Abwärts-Doppelpfeile (ducken/rollen), sanft wippend
    const bob = Math.sin(T * 6 + o.wz) * 0.035;
    const chev = (ax, yt, w, h, t) => lpoly([ax - w, yt, ax, yt - h, ax + w, yt, ax + w, yt - t, ax, yt - h - t, ax - w, yt - t], B.fg);
    for (const ax of [-0.6, 0, 0.6]) { chev(ax, Y0 + 1.04 + bob, 0.23, 0.22, 0.12); chev(ax, Y0 + 0.72 + bob, 0.23, 0.22, 0.12); }
    if (neon && lod > 4) glow(0, Y0 + 0.75, 0.9, B.fg, 0.25);
    const on = Math.sin(T * 7 + o.wz) > 0;
    bLamp(-0.98, Y0 - 0.02, 0.07, on, B, B.lamp2, lod); bLamp(0.98, Y0 - 0.02, 0.07, !on, B, B.lamp2, lod);
    c.restore();
  }

  // voll → ausweichen: massive Barrikade mit X und Seitenpfeilen
  function drawFull(o, z) {
    const cx = barrierBegin(o, z), H = C.FULL_BARRIER_H, B = barOf(), neon = B.p2.pat === 'neon';
    if (z + 0.6 <= ZN) return;
    P(cx, 0, Math.max(z, ZN)); const lod = PS;
    shadowRect(cx - 1.2, cx + 1.2, z - 0.3, z + 0.9, neon ? 0.12 : 0.25);
    if (neon) box(cx - 1.0, cx + 1.0, 0, H, z, z + 0.65, alpha(B.wall, 0.22), null, 'rgba(26,32,56,0.55)');
    else box(cx - 1.0, cx + 1.0, 0, H, z, z + 0.65, sh(B.wall, -0.06), null, B.wallS);
    // Kante oben
    if (camHt() > H) { qY(cx - 1.0, cx + 1.0, H + 0.002, Math.max(z, ZN), z + 0.12); fill(B.edge); }
    if (z < ZN) return;
    frontBegin(cx, z);
    if (neon) {
      neonFace(-1.0, 0, 2.0, H, B.p2, lod);
      c.fillStyle = 'rgba(14,18,40,0.35)'; c.fillRect(-1.0, 0.3, 2.0, H - 0.72);
    } else {
      lr(-1.0, 0, 2.0, H, 0.04, B.wall);
      if (B.fx === 'castle') {           // senkrechte Bohlen mit Eisenbeschlägen
        c.fillStyle = sh(B.wall, -0.25); for (let x = -0.75; x < 1; x += 0.25) c.fillRect(x - 0.012, 0, 0.024, H);
        if (lod > 7) { c.fillStyle = '#2a2a30'; c.fillRect(-1, 0.5, 2, 0.08); c.fillRect(-1, 1.85, 2, 0.08); rivets(-0.9, 0.9, 0.54, lod, '#8a8a96'); rivets(-0.9, 0.9, 1.89, lod, '#8a8a96'); }
      } else if (B.fx === 'moon') { rivets(-0.9, 0.9, 0.38, lod, '#7b8591'); rivets(-0.9, 0.9, H - 0.5, lod, '#7b8591'); }
      else if (B.p1.pat === 'coral') { face(-1.0, 0.3, 2.0, H - 0.72, B.p1, lod); if (lod > 6) { coralTuft(-0.7, H - 0.02, 0.36, '#e0405f'); coralTuft(0.55, H - 0.02, 0.3, '#ff9a5a'); coralTuft(0.15, H - 0.02, 0.22, '#c86bd8'); } }
      face(-1.0, H - 0.42, 2.0, 0.42, B.p2, lod);
      face(-1.0, 0, 2.0, 0.3, B.p2, lod);
    }
    // großes Stopp-X
    if (neon) {
      if (lod > 4) glow(0, 1.16, 1.0, B.stop, 0.35);
      lr(-0.72, 0.45, 1.44, 1.42, 0.16, alpha(B.stop, 0.9));
      lr(-0.66, 0.51, 1.32, 1.3, 0.12, 'rgba(20,14,44,0.9)');
    } else {
      lr(-0.72, 0.45, 1.44, 1.42, 0.16, B.stopD);
      lr(-0.66, 0.51, 1.32, 1.3, 0.12, B.stop);
    }
    c.save(); c.translate(0, 1.16); c.rotate(Math.PI / 4);
    const xc = neon ? B.stop : B.x;
    lr(-0.58, -0.1, 1.16, 0.2, 0.06, xc); lr(-0.1, -0.58, 0.2, 1.16, 0.06, xc);
    if (neon) { lr(-0.5, -0.04, 1.0, 0.08, 0.04, '#ffd6f6'); lr(-0.04, -0.5, 0.08, 1.0, 0.04, '#ffd6f6'); }
    c.restore();
    // Ausweich-Pfeile
    const sw = Math.sin(T * 5 + o.wz) * 0.05;
    lpoly([-0.99 - sw, 1.16, -0.75 - sw, 1.46, -0.75 - sw, 0.86], B.arrD);
    lpoly([-0.95 - sw, 1.16, -0.78 - sw, 1.38, -0.78 - sw, 0.94], B.arr);
    lpoly([0.99 + sw, 1.16, 0.75 + sw, 1.46, 0.75 + sw, 0.86], B.arrD);
    lpoly([0.95 + sw, 1.16, 0.78 + sw, 1.38, 0.78 + sw, 0.94], B.arr);
    if (!neon) { c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(-1.0, 0, 2.0, 0.06); c.fillRect(0.9, 0, 0.1, H); }
    const on = Math.sin(T * 6 + o.wz) > 0;
    bLamp(-0.82, H + 0.1, 0.09, on, B, B.lamp2, lod); bLamp(0.82, H + 0.1, 0.09, !on, B, neon ? B.lamp : B.lamp2, lod);
    c.restore();
  }

  // ---------------------------------------------------------------- Münze
  function drawCoin(o, z, env) {
    if (z <= ZN + 0.3) return;
    const x = (o.lane || 0) * C.LANE_W + (o.dx || 0);
    const y = (o.y != null ? o.y : 0.9) + (o.dy || 0);
    // Schatten auf der Fläche darunter (Boden oder Dach)
    const surf = Math.abs(y - 0.9) < 0.3 ? 0 : (Math.abs(y - TH - 0.9) < 0.3 ? TH : -1);   // Schatten nur auf Boden/Dach
    if (surf >= 0 && !(o.fly > 0)) {
      P(x, surf + 0.01, z); const r = 0.3 * PS;
      if (r > 1) { c.beginPath(); c.ellipse(PX, PY, r, r * 0.3, 0, 0, TAU); fill('rgba(0,0,0,0.16)'); }
    }
    const fly = o.fly || 0;
    P(x, y + fly * 1.6, z);
    const R = 0.34 * PS * (1 + fly * 0.5);
    if (R < 0.7) return;
    const ph = T * 4.2 + (o.wz || 0) * 0.45;
    const cs = Math.cos(ph), w = Math.max(0.08, Math.abs(cs));
    const X = PX, Y = PY;
    if (fly) c.globalAlpha *= Math.max(0, 1 - fly);
    if (R < 3.5) { c.beginPath(); c.ellipse(X, Y, R * w, R, 0, 0, TAU); fill('#ffc928'); c.globalAlpha = 1; return; }
    const th = R * 0.16 * Math.sqrt(Math.max(0, 1 - w * w)), dir = Math.sin(ph) > 0 ? 1 : -1;
    // Rand (Dicke)
    c.beginPath(); c.ellipse(X - dir * th * 0.5, Y, R * w, R, 0, 0, TAU); fill('#b67a00');
    if (th > 0.3) { c.fillStyle = '#b67a00'; c.fillRect(X - dir * th * 0.5 - (dir > 0 ? 0 : 0), Y - R, dir * th, R * 2); }
    // Vorderseite
    const fx = X + dir * th * 0.5;
    c.beginPath(); c.ellipse(fx, Y, R * w, R, 0, 0, TAU); fill('#ffc928');
    c.beginPath(); c.ellipse(fx, Y, R * w * 0.78, R * 0.78, 0, 0, TAU); fill('#f0a500');
    c.beginPath(); c.ellipse(fx + R * w * 0.04, Y + R * 0.04, R * w * 0.7, R * 0.7, 0, 0, TAU); fill('#ffd84a');
    // Prägung: Stern
    if (w > 0.25) {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = (i % 2 ? 0.2 : 0.46) * R;
        const px = fx + Math.cos(a) * r * w, py = Y + Math.sin(a) * r;
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.closePath(); fill(cs > 0 ? '#e89400' : '#d98a00');
    }
    // Glanz
    c.beginPath(); c.ellipse(fx - R * w * 0.35, Y - R * 0.42, R * w * 0.22, R * 0.14, -0.6, 0, TAU); fill('rgba(255,255,255,0.75)');
    // Glitzern, wenn die Münze frontal steht
    if (w > 0.93 && R > 5) {
      const a = (w - 0.93) / 0.07;
      c.globalAlpha *= a; c.fillStyle = '#fff';
      const sx = fx + R * w * 0.45, sy = Y - R * 0.5, s = R * 0.55;
      c.beginPath(); c.moveTo(sx, sy - s); c.lineTo(sx + s * 0.15, sy - s * 0.15); c.lineTo(sx + s, sy); c.lineTo(sx + s * 0.15, sy + s * 0.15);
      c.lineTo(sx, sy + s); c.lineTo(sx - s * 0.15, sy + s * 0.15); c.lineTo(sx - s, sy); c.lineTo(sx - s * 0.15, sy - s * 0.15); c.closePath(); c.fill();
    }
    c.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- Items (in der Welt)
  const ITEM_COL = {
    magnet: '#ff4d5a', jetpack: '#ff9a1f', springs: '#36d06f', x2: '#ffcc1a', shield: '#3ad6ff',
    heart: '#ff4d6d', joker: '#ffe14d', slowmo: '#6aa8ff', board: '#b46cff', chest: '#ffb347',
  };
  function drawItem(o, z, env) {
    if (z <= ZN + 0.4) return;
    const x = (o.lane || 0) * C.LANE_W + (o.dx || 0);
    const fly = o.fly || 0;
    const base = (o.y != null ? o.y : 1.2) + (o.dy || 0);
    const bob = Math.sin(T * 2.6 + (o.wz || 0)) * 0.13;
    const y = base + bob + fly * 2;
    const col = ITEM_COL[o.kind] || '#ffffff';
    // Bodenschatten + Leuchtring
    const surf = Math.abs(base - 1.2) < 0.45 ? 0 : (Math.abs(base - TH - 1.2) < 0.45 ? TH : -1);
    if (surf >= 0 && !fly) {
      P(x, surf + 0.01, z); const r = 0.5 * PS;
      if (r > 1.5) {
        c.beginPath(); c.ellipse(PX, PY, r * (0.75 - bob), r * 0.24, 0, 0, TAU); fill('rgba(0,0,0,0.18)');
        const pr = (T * 0.9 + (o.wz || 0) * 0.1) % 1;
        c.globalAlpha = 1 - pr; c.lineWidth = Math.max(1, 0.05 * PS); c.strokeStyle = col;
        c.beginPath(); c.ellipse(PX, PY, r * (0.4 + pr * 0.9), r * (0.12 + pr * 0.28), 0, 0, TAU); c.stroke();
        c.globalAlpha = 1;
      }
    }
    P(x, y, z);
    const S = 1.15 * PS * (1 + fly * 0.4);
    if (S < 2) return;
    const X = PX, Y = PY;
    if (fly) c.globalAlpha = Math.max(0, 1 - fly);
    // Leuchten
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(X, Y, 0, X, Y, S * 0.95);
    g.addColorStop(0, alpha(col, 0.55)); g.addColorStop(0.55, alpha(col, 0.22)); g.addColorStop(1, alpha(col, 0));
    c.fillStyle = g; c.fillRect(X - S, Y - S, S * 2, S * 2);
    c.globalCompositeOperation = 'source-over';
    // Glas-Kugel
    const R = S * 0.5;
    c.beginPath(); c.arc(X, Y, R, 0, TAU); fill('rgba(255,255,255,0.20)');
    c.lineWidth = Math.max(1, R * 0.07); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.stroke();
    c.beginPath(); c.arc(X, Y, R * 0.92, 0, TAU); c.lineWidth = Math.max(1, R * 0.05); c.strokeStyle = alpha(col, 0.9); c.stroke();
    drawItemIcon(c, X, Y, S * 0.74, o.kind);
    // Glanzpunkt + kreisende Funken
    c.beginPath(); c.ellipse(X - R * 0.45, Y - R * 0.5, R * 0.22, R * 0.12, -0.7, 0, TAU); fill('rgba(255,255,255,0.75)');
    if (S > 12) {
      c.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) {
        const a = T * 2.2 + i * TAU / 3 + (o.wz || 0), rx = R * 1.25, s = R * (0.08 + 0.05 * Math.sin(T * 6 + i * 2));
        const px = X + Math.cos(a) * rx, py = Y + Math.sin(a) * rx * 0.45;
        c.beginPath(); c.moveTo(px, py - s * 2); c.lineTo(px + s * 0.5, py); c.lineTo(px, py + s * 2); c.lineTo(px - s * 0.5, py); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(px - s * 2, py); c.lineTo(px, py + s * 0.5); c.lineTo(px + s * 2, py); c.lineTo(px, py - s * 0.5); c.closePath(); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- Item-Symbole (HUD/Shop/Welt)
  // Gezeichnet in einem 100×100-Raum (−50..50), dann skaliert. Gradienten werden je Kontext gecacht.
  const GCACHE = new WeakMap();
  function grads(ctx) {
    let g = GCACHE.get(ctx);
    if (g) return g;
    const lin = (x0, y0, x1, y1, stops) => { const gr = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => gr.addColorStop(s[0], s[1])); return gr; };
    const rad = (x, y, r0, r1, stops) => { const gr = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; };
    g = {
      red: lin(0, -40, 0, 40, [[0, '#ff7a85'], [0.5, '#f2293a'], [1, '#a50f1f']]),
      silver: lin(0, 0, 0, 16, [[0, '#ffffff'], [0.5, '#c9d1db'], [1, '#8a95a3']]),
      orange: lin(-40, 0, 40, 0, [[0, '#ffb35c'], [0.45, '#ff8a1e'], [1, '#c45a00']]),
      flame: lin(0, 15, 0, 50, [[0, '#fff6b0'], [0.4, '#ffb020'], [1, 'rgba(255,80,0,0)']]),
      green: lin(0, -30, 0, 20, [[0, '#7cf0a5'], [0.6, '#22b45a'], [1, '#13843f']]),
      gold: rad(-12, -16, 4, 60, [[0, '#fff6b8'], [0.45, '#ffcc1a'], [1, '#d68a00']]),
      bubble: rad(-14, -16, 4, 48, [[0, 'rgba(255,255,255,0.95)'], [0.25, 'rgba(160,240,255,0.75)'], [0.8, 'rgba(40,170,240,0.75)'], [1, 'rgba(20,110,200,0.9)']]),
      heart: rad(-14, -16, 4, 55, [[0, '#ffb3c1'], [0.4, '#ff3b5c'], [1, '#b0102e']]),
      bulb: rad(0, -12, 4, 40, [[0, '#ffffff'], [0.35, '#fff3a0'], [1, '#ffc928']]),
      glass: lin(-30, 0, 30, 0, [[0, 'rgba(200,230,255,0.85)'], [0.5, 'rgba(255,255,255,0.95)'], [1, 'rgba(160,200,240,0.85)']]),
      sand: lin(0, -30, 0, 30, [[0, '#ffe08a'], [1, '#f2a900']]),
      wood: lin(0, -30, 0, 40, [[0, '#c27a3e'], [1, '#7a4419']]),
      board: lin(-45, 0, 45, 0, [[0, '#7c3aed'], [0.5, '#c084fc'], [1, '#22d3ee']]),
      glowB: rad(0, 22, 2, 40, [[0, 'rgba(120,240,255,0.9)'], [1, 'rgba(120,240,255,0)']]),
      chestGold: rad(0, -20, 2, 30, [[0, '#fff9c4'], [0.5, '#ffd23f'], [1, '#e09a00']]),
    };
    GCACHE.set(ctx, g);
    return g;
  }
  const OUT = '#1d1b2e';
  function ipath(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); }
  function istar(ctx, x, y, R, r, n, rot) { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, rr = i % 2 ? r : R; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); }
  function heartPath(ctx, x, y, s) {
    ctx.beginPath(); ctx.moveTo(x, y + s * 0.95);
    ctx.bezierCurveTo(x - s * 1.55, y - s * 0.1, x - s * 0.95, y - s * 1.25, x, y - s * 0.45);
    ctx.bezierCurveTo(x + s * 0.95, y - s * 1.25, x + s * 1.55, y - s * 0.1, x, y + s * 0.95); ctx.closePath();
  }
  function stroke(ctx, w, col) { ctx.lineWidth = w; ctx.strokeStyle = col || OUT; ctx.lineJoin = 'round'; ctx.stroke(); }

  const ICONS = {
    magnet(ctx, g) {
      ctx.rotate(-0.4); ctx.translate(0, -6);
      ctx.beginPath(); ctx.arc(0, -4, 32, Math.PI, 0); ctx.lineTo(32, 22); ctx.lineTo(13, 22); ctx.lineTo(13, -4); ctx.arc(0, -4, 13, 0, Math.PI, true); ctx.lineTo(-13, 22); ctx.lineTo(-32, 22); ctx.closePath();
      ctx.fillStyle = g.red; ctx.fill(); stroke(ctx, 5);
      for (const x of [-32, 13]) {
        ctx.save(); ctx.translate(0, 22); ctx.fillStyle = g.silver; ctx.fillRect(x, 0, 19, 15); ctx.restore();
        ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.strokeRect(x, 22, 19, 15);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(0, -4, 26, Math.PI * 1.1, Math.PI * 1.45); ctx.arc(0, -4, 21, Math.PI * 1.45, Math.PI * 1.1, true); ctx.closePath(); ctx.fill();
      // Anziehungs-Funken unter den Polen
      ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      for (const x of [-22.5, 22.5]) for (const [dx, l] of [[-7, 6], [0, 9], [7, 6]]) { ctx.beginPath(); ctx.moveTo(x + dx * 0.9, 43); ctx.lineTo(x + dx * 1.5, 43 + l); ctx.stroke(); }
      ctx.lineCap = 'butt';
      ctx.translate(0, 6); ctx.rotate(0.4);
    },
    jetpack(ctx, g) {
      ctx.fillStyle = g.flame;
      for (const x of [-17, 17]) { ctx.beginPath(); ctx.moveTo(x - 9, 22); ctx.quadraticCurveTo(x, 62, x + 9, 22); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = '#fff3b0'; for (const x of [-17, 17]) { ctx.beginPath(); ctx.moveTo(x - 4, 22); ctx.quadraticCurveTo(x, 40, x + 4, 22); ctx.closePath(); ctx.fill(); }
      U.rr(ctx, -8, -20, 16, 34, 4); ctx.fillStyle = '#5b6472'; ctx.fill(); stroke(ctx, 4);
      for (const x of [-17, 17]) {
        U.rr(ctx, x - 13, -34, 26, 56, 12); ctx.fillStyle = g.orange; ctx.fill(); stroke(ctx, 5);
        ctx.fillStyle = '#e3e8ee'; U.rr(ctx, x - 13, -34, 26, 12, 6); ctx.fill(); stroke(ctx, 3.5);
        ctx.fillStyle = '#3a3f48'; ipath(ctx, [x - 9, 20, x + 9, 20, x + 6, 28, x - 6, 28]); ctx.fill(); stroke(ctx, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; U.rr(ctx, x - 9, -18, 5, 30, 2.5); ctx.fill();
      }
      ctx.fillStyle = '#ffe14d'; istar(ctx, 0, -2, 7, 3, 5, -Math.PI / 2); ctx.fill();
    },
    springs(ctx, g) {
      // Feder
      ctx.strokeStyle = OUT; ctx.lineWidth = 9; ctx.lineCap = 'round';
      const zig = [-14, 18, 14, 25, -14, 32, 14, 39, -14, 46];
      ctx.beginPath(); ctx.moveTo(zig[0], zig[1]); for (let i = 2; i < zig.length; i += 2) ctx.lineTo(zig[i], zig[i + 1]); ctx.stroke();
      ctx.strokeStyle = '#d6dde6'; ctx.lineWidth = 4.5; ctx.stroke(); ctx.lineCap = 'butt';
      // Schuh
      ctx.beginPath(); ctx.moveTo(-36, 14); ctx.lineTo(-34, -16); ctx.quadraticCurveTo(-30, -30, -14, -30); ctx.lineTo(-2, -30); ctx.lineTo(4, -12);
      ctx.quadraticCurveTo(30, -10, 40, 2); ctx.quadraticCurveTo(44, 14, 36, 14); ctx.closePath();
      ctx.fillStyle = g.green; ctx.fill(); stroke(ctx, 5);
      U.rr(ctx, -38, 8, 80, 10, 5); ctx.fillStyle = '#ffffff'; ctx.fill(); stroke(ctx, 4);
      ctx.fillStyle = '#ffffff'; for (let i = 0; i < 3; i++) { U.rr(ctx, -8 + i * 8, -22 + i * 3, 10, 4, 2); ctx.fill(); }
      ctx.fillStyle = '#ffe14d'; istar(ctx, -22, -6, 8, 3.5, 5, -Math.PI / 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      for (const x of [-46, -50]) { ctx.beginPath(); ctx.moveTo(x, -6 + (x + 46) * 2); ctx.lineTo(x, 10 + (x + 46) * 2); ctx.stroke(); }
      ctx.lineCap = 'butt';
    },
    x2(ctx, g) {
      istar(ctx, 0, 2, 48, 24, 5, -Math.PI / 2); ctx.fillStyle = g.gold; ctx.fill(); stroke(ctx, 5);
      istar(ctx, 0, 2, 36, 18, 5, -Math.PI / 2); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.font = '900 30px system-ui, "Segoe UI", Roboto, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 7; ctx.strokeStyle = '#8a3a00'; ctx.strokeText('×2', 0, 7); ctx.fillStyle = '#ffffff'; ctx.fillText('×2', 0, 7);
    },
    shield(ctx, g) {
      ctx.beginPath(); ctx.arc(0, 0, 44, 0, TAU); ctx.fillStyle = g.bubble; ctx.fill(); stroke(ctx, 4, '#0d4f8a');
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(19, -16); ctx.quadraticCurveTo(19, 12, 0, 24); ctx.quadraticCurveTo(-19, 12, -19, -16); ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill(); stroke(ctx, 3.5, '#0d4f8a');
      ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(12, -12); ctx.quadraticCurveTo(12, 7, 0, 16); ctx.closePath(); ctx.fillStyle = '#3ad6ff'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 36, Math.PI * 1.1, Math.PI * 1.45); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
    },
    heart(ctx, g) {
      heartPath(ctx, 0, 2, 34); ctx.fillStyle = g.heart; ctx.fill(); stroke(ctx, 5);
      ctx.beginPath(); ctx.ellipse(-14, -14, 9, 5.5, -0.7, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
      ctx.beginPath(); ctx.arc(26, 22, 15, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); stroke(ctx, 4);
      ctx.fillStyle = '#ff3b5c'; ctx.fillRect(18, 19, 16, 6); ctx.fillRect(23, 14, 6, 16);
    },
    joker(ctx, g) {
      ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) { const a = Math.PI + 0.2 + i * (Math.PI - 0.4) / 6; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 36, -10 + Math.sin(a) * 36); ctx.lineTo(Math.cos(a) * 47, -10 + Math.sin(a) * 47); ctx.stroke(); }
      ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.arc(0, -10, 27, Math.PI * 0.8, Math.PI * 0.2); ctx.quadraticCurveTo(14, 12, 12, 20); ctx.lineTo(-12, 20); ctx.quadraticCurveTo(-14, 12, -22, 6); ctx.closePath();
      ctx.fillStyle = g.bulb; ctx.fill(); stroke(ctx, 5);
      for (let i = 0; i < 3; i++) { U.rr(ctx, -13, 20 + i * 8, 26, 8, 3); ctx.fillStyle = i % 2 ? '#8792a2' : '#c3cbd6'; ctx.fill(); stroke(ctx, 3); }
      ctx.beginPath(); ctx.moveTo(-5, 45); ctx.lineTo(5, 45); ctx.lineTo(0, 49); ctx.closePath(); ctx.fillStyle = OUT; ctx.fill();
      ctx.font = '900 30px system-ui, "Segoe UI", Roboto, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e08a00'; ctx.fillText('!', 0, -8);
      ctx.beginPath(); ctx.ellipse(-12, -22, 6, 4, -0.7, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    },
    slowmo(ctx, g) {
      U.rr(ctx, -30, -46, 60, 10, 4); ctx.fillStyle = g.wood; ctx.fill(); stroke(ctx, 4);
      U.rr(ctx, -30, 36, 60, 10, 4); ctx.fill(); stroke(ctx, 4);
      ctx.beginPath(); ctx.moveTo(-22, -36); ctx.lineTo(22, -36); ctx.quadraticCurveTo(22, -8, 5, 0); ctx.quadraticCurveTo(22, 8, 22, 36); ctx.lineTo(-22, 36); ctx.quadraticCurveTo(-22, 8, -5, 0); ctx.quadraticCurveTo(-22, -8, -22, -36); ctx.closePath();
      ctx.fillStyle = g.glass; ctx.fill(); stroke(ctx, 4);
      ctx.fillStyle = g.sand;
      ctx.beginPath(); ctx.moveTo(-14, -18); ctx.lineTo(14, -18); ctx.quadraticCurveTo(10, -6, 2, -1); ctx.lineTo(-2, -1); ctx.quadraticCurveTo(-10, -6, -14, -18); ctx.closePath(); ctx.fill();
      ctx.fillRect(-1.5, -1, 3, 20);
      ctx.beginPath(); ctx.moveTo(-19, 35); ctx.quadraticCurveTo(0, 12, 19, 35); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; U.rr(ctx, -17, -32, 5, 18, 2.5); ctx.fill();
      for (const x of [-30, 26]) { ctx.fillStyle = '#7a4419'; ctx.fillRect(x, -36, 4, 72); }
      ctx.fillStyle = '#6aa8ff'; ctx.beginPath(); ctx.arc(34, -28, 9, 0, TAU); ctx.fill(); stroke(ctx, 3);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(34, -28); ctx.lineTo(34, -34); ctx.moveTo(34, -28); ctx.lineTo(38, -26); ctx.stroke();
    },
    board(ctx, g) {
      ctx.fillStyle = g.glowB; ctx.beginPath(); ctx.ellipse(0, 26, 44, 14, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.rotate(-0.28);
      U.rr(ctx, -46, -12, 92, 22, 11); ctx.fillStyle = g.board; ctx.fill(); stroke(ctx, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ipath(ctx, [-26, -8, -14, -8, -22, 6, -34, 6]); ctx.fill(); ipath(ctx, [-8, -8, 4, -8, -4, 6, -16, 6]); ctx.fill();
      ctx.fillStyle = '#ffe14d'; istar(ctx, 24, -1, 8, 3.5, 5, -Math.PI / 2); ctx.fill();
      ctx.fillStyle = '#2a2f3a'; U.rr(ctx, -30, 10, 18, 7, 3); ctx.fill(); U.rr(ctx, 14, 10, 18, 7, 3); ctx.fill();
      ctx.fillStyle = '#7df3ff'; U.rr(ctx, -27, 13, 12, 3, 1.5); ctx.fill(); U.rr(ctx, 17, 13, 12, 3, 1.5); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-44, 30); ctx.lineTo(-30, 30); ctx.moveTo(-48, 38); ctx.lineTo(-38, 38); ctx.stroke(); ctx.lineCap = 'butt';
    },
    chest(ctx, g) {
      // Münzen-Glanz oben
      ctx.beginPath(); ctx.ellipse(0, -16, 30, 12, 0, 0, TAU); ctx.fillStyle = g.chestGold; ctx.fill();
      for (const [x, y] of [[-14, -22], [4, -26], [18, -19], [-2, -16]]) { ctx.beginPath(); ctx.ellipse(x, y, 8, 5, 0, 0, TAU); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#c98a00'; ctx.stroke(); }
      // Deckel (offen, nach hinten gekippt)
      ctx.beginPath(); ctx.moveTo(-40, -14); ctx.lineTo(-34, -40); ctx.quadraticCurveTo(0, -52, 34, -40); ctx.lineTo(40, -14); ctx.quadraticCurveTo(0, -24, -40, -14); ctx.closePath();
      ctx.fillStyle = g.wood; ctx.fill(); stroke(ctx, 4.5);
      // Kasten
      U.rr(ctx, -40, -12, 80, 50, 6); ctx.fillStyle = g.wood; ctx.fill(); stroke(ctx, 5);
      ctx.fillStyle = '#5a3110'; for (const y of [2, 18]) ctx.fillRect(-36, y, 72, 2.5);
      ctx.fillStyle = '#ffcc1a';
      for (const x of [-40, 28]) { ctx.fillRect(x, -12, 12, 50); }
      ctx.strokeStyle = OUT; ctx.lineWidth = 3; for (const x of [-40, 28]) ctx.strokeRect(x, -12, 12, 50);
      U.rr(ctx, -9, -8, 18, 22, 4); ctx.fillStyle = '#ffcc1a'; ctx.fill(); stroke(ctx, 3.5);
      ctx.beginPath(); ctx.arc(0, 1, 3.5, 0, TAU); ctx.fillStyle = OUT; ctx.fill(); ctx.fillRect(-1.5, 2, 3, 7);
      ctx.fillStyle = '#ffffff'; istar(ctx, 22, -34, 7, 2.5, 4, 0); ctx.fill(); istar(ctx, -26, -30, 5, 2, 4, 0.4); ctx.fill();
    },
  };

  function drawItemIcon(ctx, x, y, size, kind) {
    if (!(size > 0)) return;
    const g = grads(ctx);
    ctx.save();
    ctx.translate(x, y); ctx.scale(size / 100, size / 100);
    const f = ICONS[kind];
    if (f) f(ctx, g);
    else {
      ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); stroke(ctx, 5);
      ctx.font = '900 50px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = OUT; ctx.fillText('?', 0, 3);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- Einstieg
  function draw(ctx, view, o, z, env) {
    if (!o || o.type === 'hint' || o.type === 'gate' || o.type === 'skygate' || o.type === 'finish') return;
    if ((o.type === 'coin' || o.type === 'item') && (o.taken || o.hit) && !(o.fly > 0)) return;
    c = ctx; V = view; env = env || {};
    T = env.t || 0;
    const w = env.world; WID = w && w.id || ''; NITE = !!NIGHT[WID];
    if (z > C.FAR + 2) return;
    const fade = U.clamp((C.FAR + 2 - z) / 16, 0, 1);
    const fly = o.fly || 0;
    const ga = c.globalAlpha;
    OY = 0;
    if (fly > 0 && o.type !== 'coin' && o.type !== 'item') {     // weggeschleudert: hoch, seitlich, verblassen
      OY = fly * 2.6 + (o.dy || 0);
      c.globalAlpha = ga * fade * Math.max(0, 1 - fly);
    } else {
      if (o.type !== 'coin' && o.type !== 'item') OY = o.dy || 0;
      c.globalAlpha = ga * fade;
    }
    if (c.globalAlpha <= 0.01) { c.globalAlpha = ga; return; }
    let saved = false;
    if (fly > 0 && o.type !== 'coin' && o.type !== 'item') {
      P((o.lane || 0) * C.LANE_W, 1, z);
      c.save(); saved = true;
      const sgn = (o.lane || 0) >= 0 ? 1 : -1;
      c.translate(PX, PY); c.rotate(sgn * fly * 0.9); c.translate(-PX + sgn * fly * PS * 1.8, -PY);
    }
    try {
      switch (o.type) {
        case 'train': drawTrain(o, z, env); break;
        case 'ramp': drawRamp(o, z, env); break;
        case 'low': drawLow(o, z); break;
        case 'high': drawHigh(o, z); break;
        case 'full': drawFull(o, z); break;
        case 'coin': drawCoin(o, z, env); break;
        case 'item': drawItem(o, z, env); break;
      }
    } finally {
      if (saved) c.restore();
      c.globalAlpha = ga; c.globalCompositeOperation = 'source-over';
      OY = 0;
    }
  }

  VR.ObjRender = {
    draw,
    drawItemIcon,
    styleOf: (o, env) => styleFor(o || {}, env || {}).key,
    STYLES: Object.keys(STY).map(k => ({ id: k, name: STY[k].name })),
    ITEM_COLORS: ITEM_COL,
  };
})();
