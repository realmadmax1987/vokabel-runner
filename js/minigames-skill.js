// Vokabel-Runner v3 – Bonus-Mini-Spiele (Geschick): sentence (Satz-Baumeister), hoops (Korbwurf).
// Schnittstelle: DESIGN.md §10. Jedes Spiel zeichnet alles selbst und ruft am Ende genau einmal host.finish(...).
// Wörter kommen ausschließlich über host.quiz (pickWords / next), Ergebnisse gehen über
// host.record(word, ok, dir, info) – info = { chosenKey, hesitant, soft } (optional, für quiz.record).
//
// Lern-Logik (adaptiv):
//  • Satz-Baumeister: Sätze nach Lern-Priorität (quiz.pickWords: fällig/schwach zuerst), höchstens wenige neue;
//    neue Sätze werden erst gezeigt + vorgelesen; sichere Sätze bekommen Köder-Bausteine (is/are, my/your …);
//    Fehler/Tipps machen das Ergebnis „zögerlich“ bzw. falsch; falsche Sätze kommen in derselben Runde wieder.
//  • Korbwurf: quiz.next(3) (Richtung „schlau“, Verwechslungs-Ablenker), neue Wörter zuerst vorstellen,
//    Englisch wird vorgelesen, langes Zögern zählt als unsicher, Fehlwurf meldet die Verwechslung (chosenKey).
'use strict';
(function () {
  const VR = window.VR;
  const U = VR.util;
  const TAU = Math.PI * 2;
  const F = (size, weight = 800) => weight + ' ' + Math.max(1, Math.round(size)) + 'px system-ui, "Segoe UI", Roboto, sans-serif';
  const sd = de => (typeof shortDe === 'function' ? shortDe(de) : String(de).split(/\s*;\s*/)[0]);
  const deFirst = de => String(de).split(/\s*;\s*/)[0].trim();
  const clamp01 = k => (k < 0 ? 0 : k > 1 ? 1 : k);
  const easeOut = k => 1 - Math.pow(1 - k, 3);
  const easeIn = k => k * k * k;
  const easeInOut = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const easeOutBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const kindOf = w => { try { return VR.Quiz && VR.Quiz.kind ? VR.Quiz.kind(w) : 'word'; } catch (e) { return 'word'; } };

  // ------------------------------------------------------------------ Text
  const INTRO_MAX = 12, INTRO_OUT = 0.25;   // Anleitung bleibt stehen, bis getippt wird (Sicherheits-Zeitlimit 12 s)
  const fitCache = new Map();
  function layoutText(c, text, maxW, maxH, maxLines, weight, maxSize) {
    text = String(text);
    const key = text + '\u0001' + (maxW | 0) + '|' + (maxH | 0) + '|' + maxLines + '|' + weight + '|' + (maxSize | 0);
    let r = fitCache.get(key);
    if (r) return r;
    if (fitCache.size > 800) fitCache.clear();
    const words = text.split(/\s+/).filter(Boolean);
    r = null;
    for (let size = Math.floor(Math.min(maxSize, maxH / 1.05)); size >= 9; size--) {
      c.font = F(size, weight);
      const rows = []; let line = ''; let fits = true;
      for (const w of words) {
        const t = line ? line + ' ' + w : w;
        if (c.measureText(t).width <= maxW) line = t;
        else { if (line) rows.push(line); line = w; if (c.measureText(w).width > maxW) { fits = false; break; } }
      }
      if (line) rows.push(line);
      if (fits && rows.length <= maxLines && rows.length * size * 1.12 <= maxH) { r = { size, rows }; break; }
    }
    if (!r) { c.font = F(10, weight); const w0 = c.measureText(text).width || 1; r = { size: Math.max(7, 10 * maxW / w0), rows: [text] }; }
    fitCache.set(key, r);
    return r;
  }
  function drawText(c, text, x, y, maxW, maxH, o = {}) {
    const L = layoutText(c, text, maxW, maxH, o.lines || 2, o.weight || 800, o.max || 44);
    c.font = F(L.size, o.weight || 800); c.textAlign = o.align || 'center'; c.textBaseline = 'middle';
    const n = L.rows.length, lh = L.size * 1.12;
    for (let i = 0; i < n; i++) {
      const yy = y + (i - (n - 1) / 2) * lh;
      if (o.stroke) { c.lineJoin = 'round'; c.lineWidth = o.strokeW || L.size * 0.22; c.strokeStyle = o.stroke; c.strokeText(L.rows[i], x, yy); }
      c.fillStyle = o.color || '#fff'; c.fillText(L.rows[i], x, yy);
    }
    return L.size;
  }
  function label(c, text, x, y, size, color, o = {}) {
    c.font = F(size, o.weight || 800); c.textAlign = o.align || 'center'; c.textBaseline = 'middle';
    if (o.stroke) { c.lineJoin = 'round'; c.lineWidth = o.strokeW || size * 0.22; c.strokeStyle = o.stroke; c.strokeText(text, x, y); }
    c.fillStyle = color; c.fillText(text, x, y);
  }
  function starPath(c, x, y, r1, r2, n = 5, rot = -Math.PI / 2) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1, a = rot + i * Math.PI / n; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.closePath();
  }
  function drawStar(c, x, y, r, fill, stroke, lw) {
    starPath(c, x, y, r, r * 0.48); c.fillStyle = fill; c.fill();
    if (stroke) { c.lineJoin = 'round'; c.lineWidth = lw || r * 0.14; c.strokeStyle = stroke; c.stroke(); }
  }
  function drawCoin(c, x, y, r) {
    c.beginPath(); c.arc(x, y + r * 0.12, r, 0, TAU); c.fillStyle = '#b7791f'; c.fill();
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = '#fbbf24'; c.fill();
    c.beginPath(); c.arc(x, y, r * 0.72, 0, TAU); c.lineWidth = r * 0.14; c.strokeStyle = '#f59e0b'; c.stroke();
    drawStar(c, x, y, r * 0.42, '#fde68a');
    c.beginPath(); c.ellipse(x - r * 0.38, y - r * 0.4, r * 0.22, r * 0.12, -0.7, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fill();
  }
  function shadowBox(c, x, y, w, h, r, fill, sh, shY) {
    c.save(); c.shadowColor = sh || 'rgba(0,0,0,0.28)'; c.shadowBlur = Math.max(4, Math.min(30, h * 0.12)); c.shadowOffsetY = shY != null ? shY : Math.min(10, h * 0.05);
    U.rr(c, x, y, w, h, r); c.fillStyle = fill; c.fill(); c.restore();
  }
  function speakerIcon(c, x, y, s, col) {
    c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - s * 0.5, y - s * 0.2); c.lineTo(x - s * 0.25, y - s * 0.2); c.lineTo(x + s * 0.05, y - s * 0.48);
    c.lineTo(x + s * 0.05, y + s * 0.48); c.lineTo(x - s * 0.25, y + s * 0.2); c.lineTo(x - s * 0.5, y + s * 0.2); c.closePath(); c.fill();
    c.lineWidth = s * 0.11;
    c.beginPath(); c.arc(x + s * 0.12, y, s * 0.24, -0.9, 0.9); c.stroke();
    c.beginPath(); c.arc(x + s * 0.12, y, s * 0.44, -0.9, 0.9); c.stroke();
    c.lineCap = 'butt';
  }

  // ------------------------------------------------------------------ Effekte
  class Fx {
    constructor() { this.parts = []; this.texts = []; this.rings = []; }
    burst(x, y, o = {}) {
      const n = o.n || 14, cols = o.colors || ['#fde047', '#fff', '#facc15'];
      for (let i = 0; i < n; i++) {
        const a = (o.dir != null ? o.dir + (Math.random() - 0.5) * (o.spread || 1.6) : Math.random() * TAU);
        const sp = (o.speed || 240) * (0.45 + Math.random() * 0.75);
        this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0), g: o.grav != null ? o.grav : 520,
          life: (o.life || 0.8) * (0.7 + Math.random() * 0.5), age: 0, size: (o.size || 6) * (0.6 + Math.random() * 0.7),
          col: cols[i % cols.length], shape: o.shape || 'circle', rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 });
      }
      if (this.parts.length > 450) this.parts.splice(0, this.parts.length - 450);
    }
    text(x, y, str, color, size, o = {}) { this.texts.push({ x, y, str, color, size, age: 0, life: o.life || 1.0, vy: o.vy != null ? o.vy : -70 }); }
    ring(x, y, color, r, o = {}) { this.rings.push({ x, y, color, r, age: 0, life: o.life || 0.45, flat: o.flat || 1, lw: o.lw || 5 }); }
    update(dt) {
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i]; p.age += dt;
        if (p.age >= p.life) { this.parts.splice(i, 1); continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 1.2; p.rot += p.vr * dt;
      }
      for (let i = this.texts.length - 1; i >= 0; i--) { const t = this.texts[i]; t.age += dt; t.y += t.vy * dt; t.vy *= 1 - dt * 2.2; if (t.age >= t.life) this.texts.splice(i, 1); }
      for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.age += dt; if (r.age >= r.life) this.rings.splice(i, 1); }
    }
    draw(c) {
      for (const r of this.rings) {
        const k = r.age / r.life;
        c.globalAlpha = 1 - k; c.strokeStyle = r.color; c.lineWidth = r.lw * (1 - k) + 1;
        c.beginPath(); c.ellipse(r.x, r.y, r.r * (0.3 + easeOut(k) * 0.9), r.r * r.flat * (0.3 + easeOut(k) * 0.9), 0, 0, TAU); c.stroke();
      }
      for (const p of this.parts) {
        const k = p.age / p.life; c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; c.fillStyle = p.col;
        if (p.shape === 'star') drawStar(c, p.x, p.y, p.size, p.col);
        else if (p.shape === 'rect') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size, -p.size * 0.35, p.size * 2, p.size * 0.7); c.restore(); }
        else if (p.shape === 'chip') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size * 0.6, -p.size * 0.45, p.size * 1.2, p.size * 0.9); c.restore(); }
        else { c.beginPath(); c.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, TAU); c.fill(); }
      }
      c.globalAlpha = 1;
      for (const t of this.texts) {
        const k = t.age / t.life, pop = t.age < 0.15 ? easeOutBack(t.age / 0.15) : 1;
        c.globalAlpha = k > 0.65 ? (1 - k) / 0.35 : 1;
        label(c, t.str, t.x, t.y, t.size * pop, t.color, { stroke: 'rgba(20,20,40,0.85)', weight: 900 });
      }
      c.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------ Basis (Ablauf, HUD, Intro, Countdown, Ende)
  class SkillBase {
    constructor(host, def) {
      this.host = host; this.def = def; this.fx = new Fx();
      this.state = 'init'; this.T = 0; this.st = 0; this.timeLeft = def.dur;
      this.score = 0; this.shown = 0; this.correct = 0; this.wrong = 0; this.streak = 0; this.bestStreak = 0;
      this.missed = []; this.finished = false; this.shake = 0; this.flashA = 0; this.flashCol = '#fff'; this.lastTick = 99;
      this.endInfo = null; this.banner = null;
    }
    get W() { return this.host.W || (this.host.canvas && this.host.canvas.clientWidth) || 400; }
    get H() { return this.host.H || (this.host.canvas && this.host.canvas.clientHeight) || 760; }
    get S() { return U.clamp(Math.min(this.W / 400, this.H / 780), 0.72, 1.8); }
    get top() { return 12 * this.S + (this.host.safeTop || 0); }
    get hudRow() { return Math.max(this.top + 40 * this.S, 52); }
    get hudBottom() { return this.hudRow + 24 * this.S; }

    sfx(n) { try { if (this.host.sfx) this.host.sfx(n); } catch (e) { /* Ton ist optional */ } }
    speak(en) { try { if (this.host.speak && en) this.host.speak(en); } catch (e) { /* Sprache ist optional */ } }
    rec(word, dir, ok, info = {}) {
      if (ok) this.correct++;
      else { this.wrong++; if (!this.missed.some(w => w.key === word.key)) this.missed.push(word); }
      try { if (this.host.record) this.host.record(word, ok, dir, info); } catch (e) { console.warn('Mini-Spiel: record fehlgeschlagen', e); }
    }
    addStreak() { this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); if (this.streak >= 3 && this.streak % 3 === 0) this.sfx('combo'); }
    mult() { return this.streak >= 6 ? 3 : this.streak >= 3 ? 2 : 1; }
    breakStreak() { this.streak = 0; }
    flash(col, a = 0.3) { this.flashCol = col; this.flashA = a; }
    say(text, sub, kind, life = 1.6) { this.banner = { text, sub, kind, t: 0, life }; }

    // ---- Schnittstelle ----
    start() {
      if (this.state !== 'init') return;
      this.state = 'intro'; this.st = 0; this.T = 0;
      if (this.init) this.init();
      this.sfx('swoosh');
    }
    update(dt) {
      if (!(dt > 0) || this.state === 'init' || this.state === 'stopped' || this.state === 'done') return;
      if (dt > 1) dt /= 1000;
      dt = Math.min(dt, 0.05);
      this.T += dt; this.st += dt;
      if (this.state === 'intro') { if (this.st > INTRO_MAX) this.toCount(); }   // wartet aufs Antippen; nur Sicherheits-Zeitlimit
      else if (this.state === 'count') {
        const n = Math.floor(this.st / 0.8);
        if (n !== this._cn) { this._cn = n; if (n < 3) this.sfx('countdown'); }
        if (this.st >= 2.4) { this.state = 'play'; this.st = 0; this.sfx('ding'); if (this.begin) this.begin(); }
      } else if (this.state === 'play') {
        if (!this.frozen || !this.frozen()) this.timeLeft = Math.max(0, this.timeLeft - dt);
        const sec = Math.ceil(this.timeLeft);
        if (sec <= 5 && sec !== this.lastTick && sec > 0) { this.lastTick = sec; this.sfx('tick'); }
        if (this.play) this.play(dt);
        if (this.timeLeft <= 0 && (!this.canEnd || this.canEnd())) this.toEnd();
      } else if (this.state === 'end') {
        const nStars = this.endInfo.stars;
        for (let i = 0; i < 3; i++) if (i < nStars && !this.endInfo.starSfx[i] && this.st > 0.9 + i * 0.35) { this.endInfo.starSfx[i] = true; this.sfx('star'); }
        if (this.st > 1.75 && !this.endInfo.coinSfx && this.endInfo.coins > 0) { this.endInfo.coinSfx = true; this.sfx('coin'); }
        if (this.st > 8) this.doFinish();
      }
      if (this.ambient) this.ambient(dt);
      if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.life) this.banner = null; }
      this.fx.update(dt);
      this.shown += (this.score - this.shown) * Math.min(1, dt * 8);
      if (Math.abs(this.score - this.shown) < 0.5) this.shown = this.score;
      this.shake = Math.max(0, this.shake - dt); this.flashA = Math.max(0, this.flashA - dt * 1.4);
    }
    toCount() { this.state = 'count'; this.st = 0; this._cn = -1; }
    toEnd() {
      if (this.state !== 'play') return;
      if (this.onEnd) this.onEnd();
      this.state = 'end'; this.st = 0; this.banner = null;
      const tot = this.correct + this.wrong, acc = tot ? this.correct / tot : 0, need = this.def.starNeed || 6;
      const stars = this.correct === 0 ? 0 : acc >= 0.85 && this.correct >= need ? 3 : acc >= 0.6 && this.correct >= Math.ceil(need / 2) ? 2 : 1;
      const coins = Math.max(0, Math.round(this.coinsFor ? this.coinsFor() : this.correct * 4 + this.bestStreak * 2));
      const title = !tot ? 'Zeit um!' : stars === 3 ? 'Spitzenklasse!' : stars === 2 ? 'Gut gemacht!' : 'Gut gekämpft!';
      this.endInfo = { stars, coins, title, acc, starSfx: [] };
      this.shown = this.score;
      this.sfx('finish');
      const W = this.W;
      for (let i = 0; i < 4; i++) this.fx.burst(W * (0.15 + i * 0.23), -10, { n: 16, colors: ['#f472b6', '#facc15', '#60a5fa', '#4ade80', '#fb923c'], shape: 'rect', speed: 200, grav: 260, life: 2.4, size: 6, dir: Math.PI / 2, spread: 1.8 });
    }
    doFinish() {
      if (this.finished) return;
      this.finished = true; this.state = 'done';
      try { this.host.finish({ score: Math.round(this.score), coins: this.endInfo ? this.endInfo.coins : 0, correct: this.correct, wrong: this.wrong }); }
      catch (e) { console.warn('Mini-Spiel: finish fehlgeschlagen', e); }
    }
    stop() { if (this.state !== 'done') this.state = 'stopped'; }
    pointerDown(x, y) {
      if (this.state === 'intro') { if (this.st > 0.6) { this.sfx('click'); this.toCount(); } return; }
      if (this.state === 'end') { if (this.st > 1.8) { this.sfx('click'); this.doFinish(); } return; }
      if (this.state === 'play' && this.down) this.down(x, y);
    }
    pointerMove(x, y) { if (this.state === 'play' && this.move) this.move(x, y); }
    pointerUp(x, y) { if (this.state === 'play' && this.up) this.up(x, y); }

    draw(c) {
      const W = this.W, H = this.H;
      c.save();
      c.textBaseline = 'middle';
      if (this.shake > 0) { const k = this.shake * 16 * this.S; c.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 0.6); }
      this.drawBg(c);
      if (this.state !== 'init') this.drawGame(c);
      this.fx.draw(c);
      if (this.flashA > 0) { c.globalAlpha = this.flashA; c.fillStyle = this.flashCol; c.fillRect(-20, -20, W + 40, H + 40); c.globalAlpha = 1; }
      this.drawHud(c);
      if (this.banner && this.state === 'play') this.drawBanner(c);
      if (this.state === 'intro') this.drawIntro(c);
      else if (this.state === 'count') { this.drawCount(c); if (this.st < INTRO_OUT) this.drawIntro(c, this.st / INTRO_OUT); }
      else if (this.state === 'play' && this.st < 0.7) this.drawLos(c);
      else if (this.state === 'end' || this.state === 'done') this.drawEnd(c);
      c.restore();
    }

    // ---- HUD: Titel links (rechts oben bleibt frei für „Überspringen“), Zeitbalken + Punkte ----
    drawHud(c) {
      const S = this.S, W = this.W, pad = 12 * S, top = this.top, ph = 32 * S, d = this.def;
      c.font = F(15 * S, 900); const tw = c.measureText(d.title).width;
      const pw = tw + ph + 16 * S;
      U.rr(c, pad, top, pw, ph, ph / 2); c.fillStyle = 'rgba(10,14,36,0.6)'; c.fill();
      c.beginPath(); c.arc(pad + ph / 2, top + ph / 2, ph / 2 - 3 * S, 0, TAU); c.fillStyle = d.color; c.fill();
      this.drawIcon(c, pad + ph / 2, top + ph / 2, ph * 0.3);
      label(c, d.title, pad + ph + 6 * S, top + ph / 2 + 0.5 * S, 15 * S, '#fff', { align: 'left', weight: 900 });
      // Zeile 2: Zeitbalken + Punkte
      const ry = this.hudRow, rh = 24 * S;
      const txt = Math.round(this.shown).toLocaleString('de-DE');
      const bump = this.score - this.shown > 1 ? 1.1 : 1;
      c.font = F(17 * S, 900); const sw = Math.max(c.measureText(txt).width, 22 * S) + rh + 16 * S;
      U.rr(c, W - pad - sw, ry, sw, rh, rh / 2); c.fillStyle = 'rgba(10,14,36,0.6)'; c.fill();
      drawStar(c, W - pad - sw + rh / 2 + 1 * S, ry + rh / 2, 9 * S * bump, '#facc15', '#b45309', 1.5 * S);
      label(c, txt, W - pad - 9 * S, ry + rh / 2 + 1 * S, 17 * S * bump, '#fff', { align: 'right', weight: 900 });
      const bx = pad, bw = W - pad * 2 - sw - 8 * S, bh = 14 * S, by = ry + (rh - bh) / 2, frac = this.timeLeft / this.def.dur;
      U.rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = 'rgba(10,14,36,0.5)'; c.fill();
      const col = frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#facc15' : '#f87171';
      if (frac > 0.001) {
        const fw = Math.max(bh - 4 * S, (bw - 4 * S) * frac);
        U.rr(c, bx + 2 * S, by + 2 * S, fw, bh - 4 * S, (bh - 4 * S) / 2); c.fillStyle = col; c.fill();
        U.rr(c, bx + 5 * S, by + 3.2 * S, Math.max(0, fw - 6 * S), (bh - 4 * S) * 0.3, 2 * S); c.fillStyle = 'rgba(255,255,255,0.45)'; c.fill();
      }
      const pulse = frac < 0.25 && this.state === 'play' ? 1 + Math.sin(this.T * 12) * 0.1 : 1;
      label(c, Math.ceil(this.timeLeft) + ' s', bx + bw / 2, by + bh / 2 + 0.5 * S, 11 * S * pulse, '#fff', { stroke: 'rgba(0,0,0,0.55)', strokeW: 3 * S, weight: 900 });
      if (this.hudExtra) this.hudExtra(c, ry + rh + 6 * S);
    }
    streakBadge(c, x, y) {
      if (this.streak < 2 || this.state !== 'play') return 0;
      const S = this.S, m = this.mult(), txt = 'Serie ' + this.streak + (m > 1 ? '  ×' + m : '');
      c.font = F(12.5 * S, 900); const w = c.measureText(txt).width + 30 * S, h = 22 * S;
      U.rr(c, x, y, w, h, h / 2); c.fillStyle = 'rgba(234,88,12,0.92)'; c.fill();
      const fx = x + 12 * S, fy = y + h / 2, r = 7 * S, f = 1 + Math.sin(this.T * 18) * 0.08;
      c.beginPath(); c.moveTo(fx, fy - r * 1.25 * f); c.quadraticCurveTo(fx + r, fy - r * 0.2, fx + r * 0.7, fy + r * 0.5);
      c.quadraticCurveTo(fx, fy + r * 1.1, fx - r * 0.7, fy + r * 0.5); c.quadraticCurveTo(fx - r, fy - r * 0.2, fx, fy - r * 1.25 * f);
      c.fillStyle = '#fde047'; c.fill();
      label(c, txt, x + 22 * S, y + h / 2 + 0.5 * S, 12.5 * S, '#fff', { align: 'left', weight: 900 });
      return w;
    }
    dim(c, a) { c.fillStyle = 'rgba(8,10,30,' + a + ')'; c.fillRect(-20, -20, this.W + 40, this.H + 40); }

    drawBanner(c) {
      const b = this.banner, S = this.S, W = this.W;
      const k = b.t < 0.25 ? easeOutBack(b.t / 0.25) : 1, a = b.t > b.life - 0.3 ? (b.life - b.t) / 0.3 : 1;
      const y = this.bannerY ? this.bannerY() : this.H * 0.5;
      const good = b.kind === 'good', bad = b.kind === 'bad';
      const bg = good ? '#16a34a' : bad ? '#e11d48' : '#334155';
      const pw = Math.min(W - 40 * S, 330 * S), ph = b.sub ? 66 * S : 44 * S;
      c.save(); c.globalAlpha = clamp01(a); c.translate(W / 2, y); c.scale(k, k);
      shadowBox(c, -pw / 2, -ph / 2, pw, ph, ph / 2.4, bg, 'rgba(0,0,0,0.35)');
      U.rr(c, -pw / 2 + 4 * S, -ph / 2 + 3 * S, pw - 8 * S, ph * 0.38, ph / 3); c.fillStyle = 'rgba(255,255,255,0.13)'; c.fill();
      if (b.sub) {
        drawText(c, b.text, 0, -ph / 2 + 22 * S, pw - 30 * S, 26 * S, { color: '#fff', weight: 900, max: 21 * S, lines: 1 });
        drawText(c, b.sub, 0, ph / 2 - 20 * S, pw - 30 * S, 24 * S, { color: 'rgba(255,255,255,0.92)', weight: 800, max: 16 * S, lines: 1 });
      } else drawText(c, b.text, 0, 1 * S, pw - 30 * S, 30 * S, { color: '#fff', weight: 900, max: 21 * S, lines: 1 });
      c.restore(); c.globalAlpha = 1;
    }

    // out: 0 = voll sichtbar, 1 = ausgeblendet (läuft in den ersten Zehntelsekunden des Countdowns)
    drawIntro(c, out = 0) {
      const S = this.S, W = this.W, H = this.H, d = this.def;
      out = clamp01(out);
      const k = out > 0 ? 1 : easeOutBack(clamp01(this.st / 0.45));
      if (out === 0) this.dim(c, 0.55);
      const pw = Math.min(W - 40 * S, 350 * S), ph = 392 * S, px = (W - pw) / 2, py = H * 0.5 - ph / 2;
      c.save(); c.translate(W / 2, py + ph / 2); c.scale(k * (1 - out * 0.3), k * (1 - out * 0.3)); c.globalAlpha = 1 - out; c.translate(-W / 2, -(py + ph / 2));
      shadowBox(c, px, py, pw, ph, 26 * S, '#fffdf7', 'rgba(0,0,0,0.4)');
      const hh = 124 * S;
      c.save(); U.rr(c, px, py, pw, hh, 26 * S); c.clip();
      this.drawIntroArt(c, px, py, pw, hh);
      c.restore();
      label(c, 'Bonus-Spiel', W / 2, py + hh + 20 * S, 13 * S, '#94a3b8', { weight: 800 });
      label(c, d.title, W / 2, py + hh + 48 * S, 30 * S, '#0f172a', { weight: 900 });
      for (let i = 0; i < d.how.length; i++) {
        const yy = py + hh + 92 * S + i * 38 * S;
        c.beginPath(); c.arc(px + 30 * S, yy, 11 * S, 0, TAU); c.fillStyle = d.color; c.fill();
        label(c, String(i + 1), px + 30 * S, yy + 0.5 * S, 12 * S, '#fff', { weight: 900 });
        drawText(c, d.how[i], px + 50 * S, yy, pw - 70 * S, 36 * S, { color: '#334155', weight: 700, max: 15.5 * S, lines: 2, align: 'left' });
      }
      // Start-Knopf: deutlich und sanft pulsierend – das Spiel startet erst nach dem Antippen
      const ready = this.state === 'intro' && this.st > 0.6;
      const bw = Math.min(pw - 56 * S, 240 * S), bh = 44 * S, bx = W / 2 - bw / 2, by = py + ph - bh - 20 * S;
      const pulse = ready ? 1 + Math.sin(this.T * 4.5) * 0.035 : 1;
      c.save(); c.translate(W / 2, by + bh / 2); c.scale(pulse, pulse); c.translate(-W / 2, -(by + bh / 2));
      U.rr(c, bx, by + 4 * S, bw, bh, bh / 2); c.fillStyle = d.dark; c.fill();
      U.rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = d.color; c.fill();
      U.rr(c, bx + 8 * S, by + 4 * S, bw - 16 * S, bh * 0.34, bh / 3); c.fillStyle = 'rgba(255,255,255,0.22)'; c.fill();
      c.font = F(17 * S, 900);
      const tw = c.measureText('Tippen zum Starten').width, gx = W / 2 - (tw + 18 * S) / 2;
      label(c, 'Tippen zum Starten', gx + tw / 2, by + bh / 2 + 1 * S, 17 * S, '#fff', { weight: 900, stroke: 'rgba(0,0,0,0.2)', strokeW: 3 * S });
      const tx = gx + tw + 8 * S, ty = by + bh / 2;
      c.beginPath(); c.moveTo(tx, ty - 7 * S); c.lineTo(tx + 11 * S, ty); c.lineTo(tx, ty + 7 * S); c.closePath(); c.fillStyle = '#fff'; c.fill();
      c.restore();
      c.restore(); c.globalAlpha = 1;
    }
    drawCount(c) {
      const S = this.S, W = this.W, H = this.H, n = 3 - Math.floor(this.st / 0.8), f = (this.st % 0.8) / 0.8;
      this.dim(c, 0.42);
      // Scheibe + Ring stehen fest (in jedem Moment gut lesbar), nur die Ziffer springt herein
      const k = 0.62 + 0.38 * easeOutBack(clamp01(f / 0.3)), a = f > 0.85 ? 0.35 + 0.65 * (1 - f) / 0.15 : 1;
      const cx = W / 2, cy = H * 0.45, R = 74 * S;
      c.beginPath(); c.arc(cx, cy + 5 * S, R + 6 * S, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
      c.beginPath(); c.arc(cx, cy, R + 6 * S, 0, TAU); c.fillStyle = 'rgba(10,14,36,0.86)'; c.fill();
      c.beginPath(); c.arc(cx, cy, R - 4 * S, 0, TAU); c.lineWidth = 9 * S; c.strokeStyle = 'rgba(255,255,255,0.14)'; c.stroke();
      c.beginPath(); c.arc(cx, cy, R - 4 * S, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - f)); c.strokeStyle = this.def.color; c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt';
      c.globalAlpha = a;
      label(c, String(Math.max(1, n)), cx, cy + 5 * S, 100 * S * k, '#fff', { stroke: this.def.dark, strokeW: 12 * S, weight: 900 });
      c.globalAlpha = 1;
      label(c, this.def.ready || 'Mach dich bereit …', cx, cy + R + 40 * S, 20 * S, '#fff', { stroke: 'rgba(0,0,0,0.6)', strokeW: 6 * S, weight: 900 });
    }
    drawLos(c) {
      const S = this.S, k = this.st / 0.7, sc = easeOutBack(clamp01(k / 0.4)) * (1 + k * 0.3);
      c.globalAlpha = 1 - clamp01((k - 0.5) / 0.5);
      label(c, 'Los!', this.W / 2, this.H * 0.48, 90 * S * sc, '#fff', { stroke: this.def.color, strokeW: 14 * S, weight: 900 });
      c.globalAlpha = 1;
    }
    drawEnd(c) {
      const S = this.S, W = this.W, H = this.H, e = this.endInfo; if (!e) return;
      const t = this.st;
      this.dim(c, 0.58 * clamp01(t / 0.4));
      const pw = Math.min(W - 32 * S, 360 * S), hasMiss = this.missed.length > 0;
      const nMiss = Math.min(3, this.missed.length);
      const ph = (338 + (hasMiss ? 34 + nMiss * 32 : 0)) * S, px = (W - pw) / 2;
      const py = Math.max(this.top + 8 * S, H * 0.5 - ph / 2) + (1 - easeOutBack(clamp01(t / 0.6))) * H * 0.6;
      shadowBox(c, px, py, pw, ph, 28 * S, '#fffdf7', 'rgba(0,0,0,0.45)');
      c.save(); U.rr(c, px, py, pw, 80 * S, 28 * S); c.clip();
      const g = c.createLinearGradient(0, py, 0, py + 80 * S); g.addColorStop(0, U.shade(this.def.color, 0.15)); g.addColorStop(1, this.def.color);
      c.fillStyle = g; c.fillRect(px, py, pw, 80 * S);
      c.globalAlpha = 0.14; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(px + pw * (i / 8), py + 80 * S, 26 * S + (i % 3) * 6 * S, 0, TAU); c.fillStyle = '#fff'; c.fill(); }
      c.restore(); c.globalAlpha = 1;
      label(c, e.title, W / 2, py + 40 * S, 30 * S, '#fff', { stroke: this.def.dark, strokeW: 6 * S, weight: 900 });
      for (let i = 0; i < 3; i++) {
        const sx = W / 2 + (i - 1) * 64 * S, sy = py + 122 * S - (i === 1 ? 10 * S : 0);
        const kt = clamp01((t - 0.9 - i * 0.35) / 0.35), on = i < e.stars;
        drawStar(c, sx, sy, 27 * S, '#e2e8f0', '#cbd5e1', 3 * S);
        if (on && kt > 0) {
          const sc = easeOutBack(kt);
          c.save(); c.translate(sx, sy); c.scale(sc, sc); c.rotate((1 - kt) * 1.2);
          drawStar(c, 0, 0, 27 * S, '#facc15', '#b45309', 3 * S);
          c.beginPath(); c.ellipse(-7 * S, -9 * S, 6 * S, 3.5 * S, -0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.75)'; c.fill();
          c.restore();
          if (!e['b' + i] && kt > 0.5) { e['b' + i] = true; this.fx.burst(sx, sy, { n: 12, colors: ['#fde047', '#fff'], shape: 'star', speed: 180, grav: 200, size: 5 }); }
        }
      }
      const shownScore = Math.round(this.score * easeOut(clamp01((t - 0.4) / 1.2)));
      label(c, shownScore.toLocaleString('de-DE'), W / 2, py + 188 * S, 40 * S, '#0f172a', { weight: 900 });
      label(c, 'Punkte', W / 2, py + 216 * S, 13 * S, '#64748b', { weight: 700 });
      const cols = this.endCols ? this.endCols() : [['richtig', String(this.correct), '#16a34a'], ['daneben', String(this.wrong), '#dc2626'], ['beste Serie', String(this.bestStreak), '#ea580c']];
      const cw = (pw - 40 * S) / 3;
      for (let i = 0; i < 3; i++) {
        const cx = px + 20 * S + cw * (i + 0.5), cy = py + 254 * S;
        U.rr(c, cx - cw / 2 + 4 * S, cy - 22 * S, cw - 8 * S, 46 * S, 12 * S); c.fillStyle = '#f1f5f9'; c.fill();
        label(c, cols[i][1], cx, cy - 6 * S, 20 * S, cols[i][2], { weight: 900 });
        label(c, cols[i][0], cx, cy + 13 * S, 11 * S, '#64748b', { weight: 700 });
      }
      const coinY = py + 304 * S, ck = clamp01((t - 1.6) / 0.4);
      if (ck > 0) {
        const sc = easeOutBack(ck);
        c.save(); c.translate(W / 2, coinY); c.scale(sc, sc);
        U.rr(c, -64 * S, -18 * S, 128 * S, 36 * S, 18 * S); c.fillStyle = '#fef3c7'; c.fill();
        drawCoin(c, -38 * S, 0, 12 * S);
        label(c, '+' + e.coins, 8 * S, 1 * S, 20 * S, '#92400e', { weight: 900 });
        c.restore();
      }
      if (hasMiss) {
        const my = py + 340 * S;
        label(c, 'Merk dir:', px + 22 * S, my + 4 * S, 14 * S, '#475569', { align: 'left', weight: 900 });
        for (let i = 0; i < nMiss; i++) {
          const w = this.missed[this.missed.length - 1 - i], yy = my + 32 * S + i * 32 * S;
          U.rr(c, px + 18 * S, yy - 14 * S, pw - 36 * S, 28 * S, 9 * S); c.fillStyle = '#fff1f2'; c.fill();
          drawText(c, w.en + '  =  ' + deFirst(w.de), W / 2, yy, pw - 52 * S, 22 * S, { color: '#9f1239', weight: 800, max: 15 * S, lines: 1 });
        }
      }
      if (t > 1.8) {
        c.globalAlpha = 0.6 + Math.sin(t * 5) * 0.4;
        label(c, 'Tippen zum Weiter', W / 2, Math.min(H - 20 * S, py + ph + 26 * S), 15 * S, '#fff', { stroke: 'rgba(0,0,0,0.5)', strokeW: 4 * S });
        c.globalAlpha = 1;
      }
    }
    // „Neu!“-Karte: erst zeigen, dann üben
    drawNewCard(c, en, deText, k, cy, head) {
      const S = this.S, W = this.W;
      const a = clamp01(k / 0.12) * (k > 0.88 ? (1 - k) / 0.12 : 1), sc = easeOutBack(clamp01(k / 0.18));
      const pw = Math.min(W - 40 * S, 340 * S), ph = 150 * S;
      c.save(); c.globalAlpha = a; c.translate(W / 2, cy); c.scale(sc, sc);
      this.dim(c, 0);
      shadowBox(c, -pw / 2, -ph / 2, pw, ph, 22 * S, '#ffffff', 'rgba(0,0,0,0.4)');
      U.rr(c, -pw / 2, -ph / 2, pw, ph, 22 * S); c.lineWidth = 4 * S; c.strokeStyle = '#a855f7'; c.stroke();
      c.font = F(13 * S, 900); const hw = c.measureText(head).width + 34 * S;
      U.rr(c, -hw / 2, -ph / 2 - 14 * S, hw, 28 * S, 14 * S); c.fillStyle = '#a855f7'; c.fill();
      label(c, head, 0, -ph / 2, 13 * S, '#fff', { weight: 900 });
      speakerIcon(c, pw / 2 - 26 * S, -ph / 2 + 26 * S, 18 * S, '#a855f7');
      drawText(c, en, 0, -14 * S, pw - 70 * S, 64 * S, { color: '#1e3a8a', weight: 900, max: 30 * S, lines: 2 });
      drawText(c, deText, 0, 44 * S, pw - 40 * S, 40 * S, { color: '#475569', weight: 800, max: 19 * S, lines: 2 });
      c.restore(); c.globalAlpha = 1;
    }
  }

  // =================================================================== Satz-Zerlegung
  // „I’m from Greenwich.“ → toks ['I’m','from','Greenwich'], end '.'
  // Apostrophe bleiben im Wort, Kommas hängen am Wort davor, Klammern/… fallen weg.
  function tokenize(en) {
    let s = String(en).split(/\s*;\s*/)[0];
    s = s.replace(/\([^)]*\)/g, ' ').replace(/…|\.\.\./g, ' ').replace(/[‘`´']/g, '’').replace(/[“”„"]/g, '');
    s = s.replace(/\s+([,!?.])/g, '$1').replace(/\s+/g, ' ').trim();
    const m = s.match(/[.!?]+$/); const end = m ? m[0] : '';
    if (m) s = s.slice(0, -end.length).trim();
    const toks = s.split(' ').map(t => t.replace(/^[,;:]+/, '')).filter(t => t && /[\p{L}\p{N}]/u.test(t));
    return { toks, end, text: toks.join(' ') + end };
  }
  // Köder-Bausteine: typische Verwechslungen (nur für sichere Sätze)
  const DECOYS = {
    'is': ['are', 'am'], 'are': ['is', 'am'], 'am': ['is', 'are'], 'my': ['your', 'his'], 'your': ['my', 'you'], 'his': ['her', 'my'], 'her': ['his', 'she'],
    'a': ['an', 'the'], 'an': ['a'], 'the': ['a'], 'this': ['that', 'these'], 'that': ['this'], 'these': ['this', 'those'],
    'don’t': ['doesn’t', 'not'], 'doesn’t': ['don’t'], 'i’m': ['I'], 'you’re': ['your'], 'it’s': ['its', 'is'], 'we’re': ['were', 'are'],
    'here': ['there', 'where'], 'there': ['their', 'here'], 'where': ['what', 'who'], 'what': ['where', 'who'], 'how': ['who', 'what'], 'who': ['how', 'where'],
    'from': ['for', 'of'], 'in': ['on', 'at'], 'on': ['in', 'at'], 'at': ['in', 'on'], 'to': ['too', 'two'], 'with': ['without'], 'for': ['from', 'four'],
    'he': ['she'], 'she': ['he'], 'we': ['us'], 'they': ['there'], 'like': ['likes'], 'likes': ['like'], 'love': ['loves'], 'loves': ['love'],
    'go': ['goes'], 'do': ['does'], 'does': ['do'], 'have': ['has'], 'has': ['have'], 'can': ['can’t'], 'can’t': ['can'], 'let’s': ['lets'],
    'friends': ['friend'], 'dogs': ['dog'], 'cats': ['cat'], 'not': ['no'], 'no': ['not'], 'and': ['but'], 'but': ['and'],
  };
  function pickDecoys(toks, n) {
    if (n <= 0) return [];
    const have = new Set(toks.map(t => t.toLowerCase().replace(/,$/, '')));
    const cands = [];
    toks.forEach((t, i) => {
      const comma = /,$/.test(t), base = t.replace(/,$/, ''), alts = DECOYS[base.toLowerCase()];
      if (!alts) return;
      for (let a of alts) {
        if (have.has(a.toLowerCase())) continue;
        if (i === 0 && /^[A-Z]/.test(base)) a = a.charAt(0).toUpperCase() + a.slice(1);
        cands.push(a + (comma ? ',' : ''));
      }
    });
    U.shuffle(cands);
    const out = [];
    for (const c of cands) { if (out.length >= n) break; if (!out.some(o => o.toLowerCase() === c.toLowerCase())) out.push(c); }
    return out;
  }

  // =================================================================== 1) SATZ-BAUMEISTER
  class SentenceGame extends SkillBase {
    constructor(host) {
      super(host, { id: 'sentence', title: 'Satz-Baumeister', color: '#f59e0b', dark: '#7c2d12', dur: 45, starNeed: 4, ready: 'Helm auf – gleich wird gebaut!',
        how: ['Lies den deutschen Satz oben.', 'Tippe die englischen Bausteine in der richtigen Reihenfolge an.', 'Ohne Fehler gibt’s Extra-Punkte!'] });
      this.queue = []; this.r = null; this.round = 0; this.perfect = 0; this.sentencesDone = 0; this.lastKey = null;
      this.mode = 'words'; this.dust = [];
      const rnd = U.seeded(17);
      this.marks = [];
      for (let i = 0; i < 9; i++) this.marks.push({ x: rnd(), y: rnd(), r: 0.04 + rnd() * 0.08, k: (rnd() * 3) | 0, a: rnd() * TAU });
    }
    drawIcon(c, x, y, s) { // drei gestapelte Bausteine
      const b = (bx, by, col) => { U.rr(c, bx, by, s * 0.95, s * 0.72, s * 0.18); c.fillStyle = col; c.fill(); c.lineWidth = s * 0.12; c.strokeStyle = '#78350f'; c.stroke(); };
      b(x - s * 1.0, y + s * 0.05, '#fde68a'); b(x + s * 0.05, y + s * 0.05, '#fdba74'); b(x - s * 0.48, y - s * 0.75, '#fff7ed');
    }

    // ---- Wortwahl (adaptiv über quiz.pickWords) ----
    init() { this.refill(); }
    refill() {
      const quiz = this.host.quiz; if (!quiz) return;
      const pick = (n, f) => { try { return quiz.pickWords(n, f) || []; } catch (e) { console.warn('Mini-Spiel: pickWords fehlgeschlagen', e); return []; } };
      const nTok = w => tokenize(w.en).toks.length;
      let list = pick(10, w => kindOf(w) === 'sentence' && nTok(w) >= 3 && nTok(w) <= 10);
      this.mode = 'words';
      if (list.length < 3) {
        const more = pick(10, w => kindOf(w) !== 'sentence' && nTok(w) >= 3 && nTok(w) <= 10);
        list = list.concat(more);
      }
      if (list.length < 3) list = list.concat(pick(10, w => nTok(w) === 2 && !list.includes(w)));
      if (!list.length) { // Notfall: nur Einzelwörter → Buchstaben-Bausteine
        list = pick(10, w => /^[A-Za-z]{3,9}$/.test(w.en.trim()));
        this.mode = 'letters';
      }
      // höchstens 2 ganz neue Sätze pro Runde, nicht gleich am Anfang
      const isNew = w => { try { return quiz.isNew(w); } catch (e) { return false; } };
      const known = list.filter(w => !isNew(w)), fresh = list.filter(isNew).slice(0, known.length ? 2 : 4);
      const out = known.slice();
      fresh.forEach((w, i) => out.splice(Math.min(out.length, 1 + i * 3), 0, w));
      if (out.length > 1 && out[0].key === this.lastKey) out.push(out.shift());
      this.queue = this.queue.concat(out);
    }
    boxOf(w) {
      const st = this.host.quiz && this.host.quiz.stats && this.host.quiz.stats[w.key];
      if (!st) return 0;
      if (st.de) return st.de.box || 0;
      try { return VR.Quiz.boxOf(this.host.quiz.stats, w); } catch (e) { return 0; }
    }
    begin() { this.nextSentence(); }
    nextSentence() {
      if (!this.queue.length) this.refill();
      const w = this.queue.shift();
      if (!w) { this.r = null; return; }
      this.lastKey = w.key; this.round++;
      let toks, end = '', joiner = ' ';
      if (this.mode === 'letters') { toks = w.en.trim().toLowerCase().split(''); joiner = ''; }
      else ({ toks, end } = tokenize(w.en));
      const box = this.boxOf(w), isNew = this.host.quiz && this.host.quiz.isNew ? this.host.quiz.isNew(w) : false;
      const nDecoy = this.mode === 'letters' ? 0 : box >= 3 ? 2 : box >= 2 ? 1 : 0;
      const decoys = pickDecoys(toks, nDecoy);
      const tiles = [];
      toks.forEach(t => tiles.push({ text: t, decoy: false }));
      decoys.forEach(t => tiles.push({ text: t, decoy: true }));
      // mischen, aber nie schon in richtiger Reihenfolge
      let order;
      for (let tries = 0; tries < 12; tries++) {
        order = U.shuffle(tiles.map((_, i) => i));
        const seq = order.filter(i => !tiles[i].decoy).map(i => tiles[i].text).join('\u0001');
        if (toks.length < 2 || seq !== toks.join('\u0001')) break;
      }
      const rot = U.seeded(U.hash(w.key) + this.round);
      const r = this.r = {
        w, toks, end, joiner, idx: 0, mistakes: 0, hints: 0, idle: 0, t: 0, phase: isNew ? 'preview' : 'build', pt: isNew ? 3.2 : 0,
        isNew, box, tiles: order.map((i, n) => ({ ...tiles[i], n, st: 'pool', x: 0, y: 0, k: 0, fly: 0, shake: 0, glow: 0, a: 0, enter: n * 0.05,
          rot: (rot() - 0.5) * 0.12, w: 0, sx: 0, sy: 0, slot: -1, land: 0 })),
        placed: [], doneT: 0, slide: 0, lay: null,
      };
      if (isNew) { this.speak(w.en); this.sfx('ding'); }
      else this.sfx('swish');
      this.layout(true);
      return r;
    }
    // ---- Layout ----
    zones() {
      const S = this.S, W = this.W, H = this.H;
      const cardY = this.hudBottom + 30 * S, cardH = 104 * S;
      const beamY = cardY + cardH + 22 * S;
      const benchY = Math.max(beamY + 210 * S, H * 0.565);
      return { S, W, H, cardY, cardH, beamY, beamH: benchY - beamY - 18 * S, benchY, padX: 16 * S };
    }
    tileMetrics(c, text) {
      const S = this.S, letters = this.mode === 'letters';
      const fs = (letters ? 26 : 21) * S;
      c.font = F(fs, 900);
      const w = Math.max(letters ? 46 * S : 50 * S, c.measureText(text).width + 26 * S);
      return { w, h: (letters ? 54 : 50) * S, fs };
    }
    flowRows(items, maxW, gap) { // items: [{w}] → rows [[i,…]] + row widths
      const rows = []; let cur = [], cw = 0;
      items.forEach((it, i) => {
        const add = (cur.length ? gap : 0) + it.w;
        if (cur.length && cw + add > maxW) { rows.push({ idx: cur, w: cw }); cur = [i]; cw = it.w; }
        else { cur.push(i); cw += add; }
      });
      if (cur.length) rows.push({ idx: cur, w: cw });
      return rows;
    }
    layout(force) {
      const r = this.r; if (!r) return;
      const Z = this.zones(), c = this.host.ctx, key = Z.W + 'x' + Z.H;
      if (!force && r.lay && r.lay.key === key) return;
      for (const t of r.tiles) { const m = this.tileMetrics(c, t.text); t.w = m.w; t.h = m.h; t.fs = m.fs; }
      const gap = 10 * Z.S, maxW = Z.W - Z.padX * 2 - 8 * Z.S;
      // Werkbank (Pool): Startplätze
      const pool = r.tiles.slice();
      const rows = this.flowRows(pool, maxW, gap), rh = pool[0] ? pool[0].h + 14 * Z.S : 60;
      const totalH = rows.length * rh, y0 = Z.benchY + 40 * Z.S + Math.max(0, (Z.H - Z.benchY - 70 * Z.S - totalH) / 2);
      rows.forEach((row, ri) => {
        let x = Z.W / 2 - row.w / 2;
        row.idx.forEach(i => { const t = pool[i]; t.px = x + t.w / 2; t.py = y0 + ri * rh + t.h / 2; x += t.w + gap; });
      });
      // Bauplatz (Lösung): Slots für die richtigen Wörter in Reihenfolge
      const sol = r.toks.map(text => this.tileMetrics(c, text));
      const sgap = (r.joiner ? 8 : 5) * Z.S;
      const srows = this.flowRows(sol, maxW, sgap), srh = (sol[0] ? sol[0].h : 50) + 22 * Z.S;
      const sy0 = Z.beamY + Math.max(8 * Z.S, (Z.beamH - srows.length * srh) / 2);
      const slots = [];
      srows.forEach((row, ri) => {
        let x = Z.W / 2 - row.w / 2;
        row.idx.forEach(i => { const m = sol[i]; slots[i] = { x: x + m.w / 2, y: sy0 + ri * srh + m.h / 2, w: m.w, h: m.h, row: ri }; x += m.w + sgap; });
      });
      r.lay = { key, slots, rows: srows.map((row, ri) => ({ y: sy0 + ri * srh + (sol[0] ? sol[0].h : 50), x0: Z.W / 2 - row.w / 2, x1: Z.W / 2 + row.w / 2 })) };
      for (const t of r.tiles) {
        if (t.st === 'pool') { t.x = t.px; t.y = t.py; }
        else if (t.st === 'placed' && t.slot >= 0) { const s = slots[t.slot]; t.x = s.x; t.y = s.y; }
      }
    }
    resize() { if (this.r) this.layout(true); }

    // ---- Spiel ----
    frozen() { return this.r && (this.r.phase === 'preview'); }
    play(dt) {
      const r = this.r; this.dtLast = dt;
      if (!r) { this.nextSentence(); return; }
      this.layout(false);
      r.t += dt;
      for (const t of r.tiles) {
        t.shake = Math.max(0, t.shake - dt * 2.2); t.land = Math.max(0, t.land - dt * 3);
        if (t.st === 'pool') t.k = Math.min(1, t.k + dt * 4);
        if (t.st === 'fly') {
          t.fly = Math.min(1, t.fly + dt / 0.32);
          const s = r.lay.slots[t.slot], e = easeInOut(t.fly);
          t.x = U.lerp(t.sx, s.x, e); t.y = U.lerp(t.sy, s.y, e) - Math.sin(e * Math.PI) * 70 * this.S;
          if (t.fly >= 1) { t.st = 'placed'; t.land = 1; this.puff(s.x, s.y + s.h / 2); this.sfx('land'); }
        }
        if (t.st === 'poof') { t.a += dt * 3; if (t.a >= 1) t.st = 'gone'; }
        if (t.glow > 0 && t.st !== 'pool') t.glow = 0;
      }
      if (r.phase === 'preview') {
        r.pt -= dt;
        if (r.pt <= 0) { r.phase = 'build'; r.t = 0; this.sfx('swish'); }
      } else if (r.phase === 'build') {
        r.idle += dt;
        const need = this.nextTile();
        if (need && !need.glow && (r.idle > 7 || r.mistakes >= 2 + r.hints * 2)) {
          need.glow = 0.001; r.hints++; r.idle = 0;
          if (r.hints === 1) this.say('Tipp: Der leuchtende Baustein kommt als Nächstes.', null, 'info', 2.2);
        }
        for (const t of r.tiles) if (t.glow > 0) t.glow += dt;
      } else if (r.phase === 'done') {
        r.doneT += dt;
        if (r.doneT > 1.9) { r.slide = Math.min(1, r.slide + dt * 3.2); if (r.slide >= 1) this.nextSentence(); }
      }
      for (let i = this.dust.length - 1; i >= 0; i--) { const d = this.dust[i]; d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vy -= 10 * dt; if (d.t > d.life) this.dust.splice(i, 1); }
    }
    nextTile() {
      const r = this.r; if (!r || r.idx >= r.toks.length) return null;
      const want = r.toks[r.idx];
      let best = null;
      for (const t of r.tiles) if (t.st === 'pool' && t.text === want && (!best || t.glow > best.glow)) best = t;
      return best;
    }
    puff(x, y) {
      const S = this.S;
      for (let i = 0; i < 8; i++) this.dust.push({ x: x + (Math.random() - 0.5) * 50 * S, y, vx: (Math.random() - 0.5) * 70 * S, vy: -Math.random() * 25 * S, t: 0, life: 0.45 + Math.random() * 0.3, r: (4 + Math.random() * 5) * S });
    }
    hitTile(x, y) {
      const r = this.r; if (!r) return null;
      for (let i = r.tiles.length - 1; i >= 0; i--) {
        const t = r.tiles[i]; if (t.st !== 'pool') continue;
        const pad = 4 * this.S;
        if (Math.abs(x - t.x) <= t.w / 2 + pad && Math.abs(y - t.y) <= t.h / 2 + pad) return t;
      }
      return null;
    }
    down(x, y) {
      const r = this.r; if (!r) return;
      if (r.phase === 'preview') { if (r.t > 0.8) { r.pt = Math.min(r.pt, 0.15); } return; }
      if (r.phase !== 'build') return;
      const Z = this.zones();
      // Satz anhören (Lautsprecher in der Karte) – zählt als Hilfe
      if (this.spkHit && Math.hypot(x - this.spkHit.x, y - this.spkHit.y) < this.spkHit.r) {
        this.speak(r.w.en); this.sfx('click');
        if (!r.heard) { r.heard = true; r.hints++; }
        return;
      }
      const t = this.hitTile(x, y); if (!t) return;
      r.idle = 0;
      if (t.text === r.toks[r.idx]) {
        t.st = 'fly'; t.fly = 0; t.sx = t.x; t.sy = t.y; t.slot = r.idx; t.glow = 0;
        r.placed.push(t); r.idx++;
        this.score += 10; this.sfx('pop');
        this.fx.text(t.x, t.y - t.h * 0.6, '+10', '#fde68a', 18 * Z.S, { life: 0.6 });
        if (r.idx >= r.toks.length) this.solved();
      } else {
        r.mistakes++; t.shake = 1; this.sfx('wrong'); this.shake = 0.12;
        if (t.decoy) {
          t.st = 'poof'; t.a = 0;
          this.fx.burst(t.x, t.y, { n: 14, colors: ['#d97706', '#fcd34d', '#92400e'], shape: 'chip', speed: 220, grav: 700, size: 6, life: 0.7 });
          this.say('Falle! „' + t.text + '“ gehört nicht hinein.', null, 'bad', 1.5);
        } else this.say('Noch nicht – such das ' + (r.idx === 0 ? 'erste' : 'nächste') + ' Wort!', null, 'bad', 1.2);
      }
    }
    solved() {
      const r = this.r, Z = this.zones(), S = Z.S;
      r.phase = 'done'; r.doneT = 0;
      // Bewertung fürs Lernsystem: fehlerfrei → sicher; kleine Hilfe → richtig, aber zögerlich; viele Fehler → nochmal üben
      const slips = r.mistakes + r.hints;
      const ok = slips <= 2, hesitant = ok && (slips > 0 || r.isNew);
      this.rec(r.w, 'de-en', ok, ok ? { hesitant } : {});
      this.sentencesDone++;
      const n = r.toks.length;
      if (ok) {
        this.addStreak();
        const perfect = slips === 0;
        if (perfect) this.perfect++;
        const pts = Math.round((40 * n + (perfect ? 150 : 0)) * this.mult());
        this.score += pts;
        this.fx.text(Z.W / 2, Z.beamY + 10 * S, '+' + pts, '#86efac', 34 * S, { life: 1.3 });
        this.say(perfect ? 'Perfekt gebaut!' : 'Geschafft!', r.toks.join(r.joiner) + r.end, 'good', 1.9);
        this.sfx('right');
      } else {
        this.breakStreak();
        this.score += 10 * n;
        this.say('Fertig – den üben wir gleich nochmal!', r.toks.join(r.joiner) + r.end, 'info', 1.9);
        this.sfx('ding');
        // in dieser Runde wiederholen
        if (!this.queue.some(w => w.key === r.w.key)) this.queue.splice(Math.min(2, this.queue.length), 0, r.w);
      }
      this.speak(r.w.en);
      for (const t of r.tiles) if (t.st === 'pool' && t.decoy) { t.st = 'poof'; t.a = 0; }
      const rows = r.lay.rows;
      rows.forEach(row => {
        for (let i = 0; i < 4; i++) this.fx.burst(U.lerp(row.x0, row.x1, (i + 0.5) / 4), row.y - 30 * S, { n: 8, colors: ok ? ['#fde047', '#fff', '#86efac'] : ['#fff', '#bae6fd'], shape: 'star', speed: 200, size: 5, up: 120 });
      });
      if (ok) this.flash('#fef9c3', 0.18);
    }
    onEnd() {
      const r = this.r;
      // abgebrochener Satz mit Fehlern → sanft als „noch nicht sicher“ melden
      if (r && r.phase === 'build' && r.mistakes > 0) { try { this.host.record && this.host.record(r.w, false, 'de-en', { soft: true }); } catch (e) { /* egal */ } }
    }
    coinsFor() { return this.correct * 7 + this.perfect * 3 + this.bestStreak * 2; }
    endCols() { return [['Sätze', String(this.correct), '#16a34a'], ['fehlerfrei', String(this.perfect), '#ea580c'], ['beste Serie', String(this.bestStreak), '#2563eb']]; }
    bannerY() {
      const Z = this.zones(), r = this.r;
      const last = r && r.lay && r.lay.rows.length ? r.lay.rows[r.lay.rows.length - 1].y + 20 * Z.S : Z.beamY + 80 * Z.S;
      return U.clamp((last + Z.benchY) / 2 + 8 * Z.S, last + 36 * Z.S, Z.benchY - 30 * Z.S);
    }

    // ---- Zeichnen ----
    drawBg(c) {
      const W = this.W, H = this.H, S = this.S, Z = this.zones();
      if (!this.bgG || this.bgK !== W + 'x' + H) {
        this.bgK = W + 'x' + H;
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1e40af'); g.addColorStop(0.55, '#1d4ed8'); g.addColorStop(1, '#1e3a8a');
        this.bgG = g;
        const v = c.createRadialGradient(W / 2, H * 0.35, H * 0.1, W / 2, H * 0.4, H * 0.8); v.addColorStop(0, 'rgba(255,255,255,0.08)'); v.addColorStop(1, 'rgba(0,0,0,0.25)');
        this.bgV = v;
      }
      c.fillStyle = this.bgG; c.fillRect(-20, -20, W + 40, H + 40);
      // Bauplan-Raster
      const g1 = 20 * S;
      c.lineWidth = 1; c.strokeStyle = 'rgba(191,219,254,0.10)';
      c.beginPath();
      for (let x = (W / 2) % g1; x < W; x += g1) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = 0; y < H; y += g1) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
      c.strokeStyle = 'rgba(191,219,254,0.2)'; c.lineWidth = 1.2;
      c.beginPath();
      for (let x = (W / 2) % (g1 * 5); x < W; x += g1 * 5) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = 0; y < H; y += g1 * 5) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
      // Zeichen-Skizzen (Zirkel-Kreise, Maßlinien, Häuschen)
      c.strokeStyle = 'rgba(219,234,254,0.22)'; c.lineWidth = 1.5 * S;
      for (const m of this.marks) {
        const x = m.x * W, y = 80 * S + m.y * (Z.benchY - 80 * S), rr = m.r * W;
        if (m.k === 0) { c.beginPath(); c.arc(x, y, rr, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(x - rr * 1.2, y); c.lineTo(x + rr * 1.2, y); c.moveTo(x, y - rr * 1.2); c.lineTo(x, y + rr * 1.2); c.stroke(); }
        else if (m.k === 1) { c.beginPath(); c.moveTo(x - rr, y + rr * 0.6); c.lineTo(x - rr, y - rr * 0.2); c.lineTo(x, y - rr * 0.9); c.lineTo(x + rr, y - rr * 0.2); c.lineTo(x + rr, y + rr * 0.6); c.closePath(); c.stroke(); c.strokeRect(x - rr * 0.25, y + rr * 0.05, rr * 0.5, rr * 0.55); }
        else { c.beginPath(); c.moveTo(x - rr, y); c.lineTo(x + rr, y); c.moveTo(x - rr, y - 5 * S); c.lineTo(x - rr, y + 5 * S); c.moveTo(x + rr, y - 5 * S); c.lineTo(x + rr, y + 5 * S); c.stroke(); }
      }
      c.fillStyle = this.bgV; c.fillRect(0, 0, W, H);
      // Kran am Rand (Silhouette)
      this.drawCrane(c, Z);
      // Werkbank unten
      this.drawBench(c, Z);
    }
    drawCrane(c, Z) {
      const S = Z.S, W = Z.W, x = W - 30 * S, top = Z.cardY + Z.cardH + 44 * S, bot = Z.benchY;
      c.save(); c.globalAlpha = 0.22; c.strokeStyle = '#bfdbfe'; c.lineWidth = 2 * S;
      // Mast (Gitter)
      c.beginPath(); c.moveTo(x - 8 * S, bot); c.lineTo(x - 8 * S, top); c.moveTo(x + 8 * S, bot); c.lineTo(x + 8 * S, top);
      for (let y = bot; y > top + 10 * S; y -= 18 * S) { c.moveTo(x - 8 * S, y); c.lineTo(x + 8 * S, y - 18 * S); c.moveTo(x - 8 * S, y - 18 * S); c.lineTo(x + 8 * S, y - 18 * S); }
      // Ausleger nach links
      c.moveTo(x + 14 * S, top); c.lineTo(x - W * 0.86, top); c.moveTo(x + 14 * S, top + 10 * S); c.lineTo(x - W * 0.86, top + 10 * S);
      for (let xx = x; xx > x - W * 0.86; xx -= 16 * S) { c.moveTo(xx, top); c.lineTo(xx - 8 * S, top + 10 * S); c.lineTo(xx - 16 * S, top); }
      c.stroke();
      // Seil + Haken (Laufkatze fährt über den nächsten Bauplatz)
      const r = this.r, slot = r && r.lay && r.phase === 'build' ? r.lay.slots[Math.min(r.idx, r.toks.length - 1)] : null;
      const want = slot ? U.clamp(slot.x - slot.w / 2 + Math.min(slot.w, 54 * S) / 2, x - W * 0.86 + 10 * S, x - 20 * S) : x - W * 0.3;
      this.hookX = this.hookX == null ? want : this.hookX + (want - this.hookX) * Math.min(1, (this.dtLast || 0.016) * 6);
      const hx = this.hookX, sw = Math.sin(this.T * 1.3) * 4 * S, hy = slot ? Math.max(top + 30 * S, slot.y - slot.h / 2 - 26 * S) : top + 40 * S;
      c.fillStyle = '#bfdbfe'; c.fillRect(hx - 9 * S, top - 2 * S, 18 * S, 8 * S);
      c.beginPath(); c.moveTo(hx, top + 6 * S); c.lineTo(hx + sw, hy); c.stroke();
      c.globalAlpha = slot ? 0.75 : 0.3; c.strokeStyle = '#fde68a'; c.lineWidth = 3 * S;
      c.beginPath(); c.arc(hx + sw, hy + 8 * S, 7 * S, -Math.PI * 0.1, Math.PI * 1.05); c.stroke();
      c.restore();
    }
    drawBench(c, Z) {
      const S = Z.S, W = Z.W, H = Z.H, y = Z.benchY;
      if (!this.benchG || this.benchK !== W + 'x' + H) {
        this.benchK = W + 'x' + H;
        const g = c.createLinearGradient(0, y, 0, H); g.addColorStop(0, '#8b5a2b'); g.addColorStop(0.12, '#7a4a22'); g.addColorStop(1, '#4a2c14');
        this.benchG = g;
      }
      // Kante
      c.fillStyle = '#5b3716'; c.fillRect(0, y - 4 * S, W, H - y + 4 * S);
      U.rr(c, -10, y, W + 20, H - y + 20, 18 * S); c.fillStyle = this.benchG; c.fill();
      c.fillStyle = 'rgba(255,224,170,0.35)'; c.fillRect(0, y, W, 3 * S);
      // Dielen + Maserung
      c.strokeStyle = 'rgba(40,20,5,0.35)'; c.lineWidth = 2 * S;
      const plank = 46 * S;
      c.beginPath();
      for (let yy = y + plank; yy < H; yy += plank) { c.moveTo(0, yy); c.lineTo(W, yy); }
      c.stroke();
      c.strokeStyle = 'rgba(255,220,160,0.07)'; c.lineWidth = 1.5 * S;
      const rnd = U.seeded(3);
      c.beginPath();
      for (let yy = y + 10 * S; yy < H; yy += 9 * S) {
        const x0 = rnd() * W * 0.6, len = 40 * S + rnd() * W * 0.4;
        c.moveTo(x0, yy); c.bezierCurveTo(x0 + len * 0.3, yy - 3 * S, x0 + len * 0.6, yy + 3 * S, x0 + len, yy);
      }
      c.stroke();
      // Nägel + Werkzeug-Deko
      c.fillStyle = 'rgba(30,15,5,0.5)';
      for (let yy = y + plank / 2; yy < H; yy += plank) { c.beginPath(); c.arc(14 * S, yy, 2.5 * S, 0, TAU); c.arc(W - 14 * S, yy, 2.5 * S, 0, TAU); c.fill(); }
      // Schild „Werkbank“
      c.font = F(11 * S, 900); const lw = c.measureText('WERKBANK').width + 20 * S;
      U.rr(c, W / 2 - lw / 2, y + 8 * S, lw, 20 * S, 6 * S); c.fillStyle = 'rgba(253,230,138,0.92)'; c.fill();
      label(c, 'WERKBANK', W / 2, y + 18.5 * S, 11 * S, '#78350f', { weight: 900 });
    }
    drawGame(c) {
      const r = this.r, Z = this.zones(), S = Z.S, W = Z.W;
      // Karte mit deutschem Satz
      if (this.state === 'play' || this.state === 'end' || this.state === 'done') this.drawCard(c, Z);
      this.drawBeams(c, Z);
      if (!r) return;
      const slideX = -easeIn(r.slide) * W * 1.1;
      // Staub
      for (const d of this.dust) { const k = d.t / d.life; c.globalAlpha = (1 - k) * 0.6; c.fillStyle = '#fde9c4'; c.beginPath(); c.arc(d.x + slideX, d.y, d.r * (0.6 + k), 0, TAU); c.fill(); }
      c.globalAlpha = 1;
      // nächster Slot: blinkender Platzhalter
      if (r.phase === 'build' && r.lay.slots[r.idx]) {
        const s = r.lay.slots[r.idx], a = 0.45 + Math.sin(this.T * 6) * 0.25, pw = Math.min(s.w, 54 * S);
        c.save(); c.globalAlpha = a; c.setLineDash([6 * S, 5 * S]); c.lineWidth = 2.5 * S; c.strokeStyle = '#fde68a';
        U.rr(c, s.x - s.w / 2, s.y - s.h / 2, pw, s.h, 10 * S); c.stroke(); c.restore();
      }
      // Bausteine: erst Werkbank, dann platzierte, fliegende oben drauf
      for (const t of r.tiles) if (t.st === 'pool' || t.st === 'poof') this.drawTile(c, t, 0);
      for (const t of r.tiles) if (t.st === 'placed') this.drawTile(c, t, slideX);
      for (const t of r.tiles) if (t.st === 'fly') this.drawTile(c, t, 0);
      // Satzzeichen am Ende
      if (r.phase === 'done' && r.end) {
        const s = r.lay.slots[r.toks.length - 1], k = easeOutBack(clamp01(r.doneT / 0.3));
        label(c, r.end, s.x + s.w / 2 + 12 * S + slideX, s.y + 4 * S, 34 * S * k, '#fff', { stroke: '#1e3a8a', strokeW: 6 * S, weight: 900 });
      }
      // Vorschau für neue Sätze
      if (r.phase === 'preview') {
        const k = clamp01(r.t / 3.2);
        c.globalAlpha = 0.45 * clamp01(r.t / 0.2) * clamp01((3.2 - r.t) / 0.3); c.fillStyle = '#0b1030'; c.fillRect(0, 0, Z.W, Z.H); c.globalAlpha = 1;
        this.drawNewCard(c, r.w.en, this.mode === 'letters' ? sd(r.w.de) : deFirst(r.w.de), k, Z.H * 0.5, this.mode === 'letters' ? '✨ Neues Wort – hör gut zu!' : '✨ Neuer Satz – hör gut zu!');
      }
    }
    drawCard(c, Z) {
      const r = this.r, S = Z.S, W = Z.W, pw = W - 2 * Z.padX, x = Z.padX, y = Z.cardY, h = Z.cardH;
      const enter = r ? easeOutBack(clamp01(r.t / 0.35)) : 1;
      const done = r && r.phase === 'done';
      c.save(); c.translate(W / 2, y + h / 2); c.scale(0.9 + 0.1 * enter, 0.9 + 0.1 * enter); c.translate(-W / 2, -(y + h / 2));
      // Papier mit Klebeband
      shadowBox(c, x, y, pw, h, 14 * S, '#fffbeb', 'rgba(0,0,0,0.35)');
      c.fillStyle = 'rgba(30,64,175,0.07)';
      for (let yy = y + 30 * S; yy < y + h - 6 * S; yy += 18 * S) c.fillRect(x + 12 * S, yy, pw - 24 * S, 1.2 * S);
      c.save(); c.translate(x + 26 * S, y + 2 * S); c.rotate(-0.35); c.fillStyle = 'rgba(253,224,71,0.75)'; c.fillRect(-24 * S, -8 * S, 48 * S, 16 * S); c.restore();
      c.save(); c.translate(x + pw - 26 * S, y + 2 * S); c.rotate(0.35); c.fillStyle = 'rgba(253,224,71,0.75)'; c.fillRect(-24 * S, -8 * S, 48 * S, 16 * S); c.restore();
      const head = this.mode === 'letters' ? 'Bau das englische Wort:' : 'Bau den Satz auf Englisch:';
      label(c, head, x + 18 * S, y + 22 * S, 12.5 * S, '#92400e', { align: 'left', weight: 900 });
      // Lautsprecher (Hilfe: Satz anhören)
      const sx = x + pw - 26 * S, sy = y + 24 * S;
      if (r && r.phase === 'build') {
        c.beginPath(); c.arc(sx, sy, 15 * S, 0, TAU); c.fillStyle = r.heard ? '#e5e7eb' : '#fde68a'; c.fill();
        speakerIcon(c, sx + 1 * S, sy, 15 * S, '#92400e');
        this.spkHit = { x: sx, y: sy, r: 24 * S };
      } else this.spkHit = null;
      if (r) {
        const txt = this.mode === 'letters' ? sd(r.w.de) : deFirst(r.w.de);
        drawText(c, txt, W / 2, y + h / 2 + 12 * S, pw - 40 * S, h - 40 * S, { color: done ? '#15803d' : '#1e293b', weight: 900, max: 25 * S, lines: 2 });
      }
      c.restore();
      // Fortschritt: Sätze geschafft (kleine Ziegel)
      if (this.state === 'play') {
        const n = this.sentencesDone, bx = W - Z.padX, by = y + h + 6 * S;
        this.streakBadge(c, Z.padX, by - 2 * S);
        const txt = 'Gebaut: ' + n, decoys = r ? r.tiles.filter(t => t.decoy).length : 0;
        c.font = F(12 * S, 900); const w = c.measureText(txt).width + 34 * S, hh = 22 * S;
        U.rr(c, bx - w, by - 2 * S, w, hh, hh / 2); c.fillStyle = 'rgba(10,14,36,0.55)'; c.fill();
        this.drawIcon(c, bx - w + 14 * S, by - 2 * S + hh / 2, 6 * S);
        label(c, txt, bx - 9 * S, by - 2 * S + hh / 2 + 0.5 * S, 12 * S, '#fde68a', { align: 'right', weight: 900 });
        if (decoys && r.phase === 'build') {
          const t2 = decoys === 1 ? 'Achtung: 1 Falle!' : 'Achtung: ' + decoys + ' Fallen!';
          c.font = F(12 * S, 900); const w2 = c.measureText(t2).width + 22 * S, x2 = bx - w - 8 * S - w2;
          U.rr(c, x2, by - 2 * S, w2, hh, hh / 2); c.fillStyle = 'rgba(190,18,60,0.9)'; c.fill();
          label(c, t2, x2 + w2 / 2, by - 2 * S + hh / 2 + 0.5 * S, 12 * S, '#fff', { weight: 900 });
        }
      }
    }
    drawBeams(c, Z) {
      const r = this.r, S = Z.S; if (!r || !r.lay) return;
      const slideX = -easeIn(r.slide) * Z.W * 1.1;
      for (const row of r.lay.rows) {
        const x0 = row.x0 - 16 * S + slideX, x1 = row.x1 + 16 * S + slideX, y = row.y + 4 * S, h = 12 * S;
        // Stahlträger
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x0 + 3 * S, y + h, x1 - x0, 5 * S);
        c.fillStyle = '#ea580c'; c.fillRect(x0, y, x1 - x0, h);
        c.fillStyle = '#fb923c'; c.fillRect(x0, y, x1 - x0, 3 * S);
        c.fillStyle = '#9a3412'; c.fillRect(x0, y + h - 3 * S, x1 - x0, 3 * S);
        c.fillStyle = '#7c2d12';
        for (let xx = x0 + 10 * S; xx < x1 - 4 * S; xx += 22 * S) { c.beginPath(); c.arc(xx, y + h / 2, 2 * S, 0, TAU); c.fill(); }
        // Stützen
        c.fillStyle = 'rgba(234,88,12,0.5)';
        c.fillRect(x0 + 6 * S, y + h, 6 * S, 14 * S); c.fillRect(x1 - 12 * S, y + h, 6 * S, 14 * S);
      }
    }
    drawTile(c, t, ox) {
      const S = this.S, r = this.r;
      if (t.st === 'gone') return;
      let x = t.x + ox, y = t.y, sc = 1, rot = t.st === 'pool' ? t.rot : t.st === 'fly' ? t.rot * (1 - t.fly) : 0, a = 1;
      if (t.st === 'pool') {
        const k = clamp01((r.t - t.enter) / 0.35); sc = easeOutBack(k); a = clamp01(k * 3);
        if (r.phase === 'preview') a *= 0.35;
      }
      if (t.st === 'fly') sc = 1 + Math.sin(t.fly * Math.PI) * 0.12;
      if (t.st === 'placed' && t.land > 0) sc = 1 + t.land * 0.08;
      if (t.st === 'poof') { a = 1 - t.a; sc = 1 + t.a * 0.4; }
      if (t.shake > 0) x += Math.sin(t.shake * 40) * 7 * S * t.shake;
      if (sc <= 0.01) return;
      const w = t.w, h = t.h, done = r.phase === 'done' && t.st === 'placed';
      c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(rot); c.scale(sc, t.st === 'placed' && t.land > 0 ? 1 - t.land * 0.1 : sc);
      // Leuchten (Tipp)
      if (t.glow > 0 && t.st === 'pool') {
        const p = 0.5 + Math.sin(t.glow * 7) * 0.5;
        c.save(); c.shadowColor = '#fde047'; c.shadowBlur = 22 * S + p * 18 * S;
        U.rr(c, -w / 2 - 5 * S, -h / 2 - 5 * S, w + 10 * S, h + 10 * S, 15 * S); c.fillStyle = 'rgba(253,224,71,' + (0.65 + p * 0.35) + ')'; c.fill(); c.restore();
        const ay = -h / 2 - 16 * S - Math.abs(Math.sin(t.glow * 6)) * 9 * S;
        c.beginPath(); c.moveTo(0, ay + 10 * S); c.lineTo(-11 * S, ay - 4 * S); c.lineTo(-4 * S, ay - 4 * S); c.lineTo(-4 * S, ay - 14 * S);
        c.lineTo(4 * S, ay - 14 * S); c.lineTo(4 * S, ay - 4 * S); c.lineTo(11 * S, ay - 4 * S); c.closePath();
        c.fillStyle = '#fde047'; c.fill(); c.lineWidth = 2.5 * S; c.strokeStyle = '#78350f'; c.stroke();
      }
      // Körper: Holzklotz mit Kante
      const dep = 6 * S;
      U.rr(c, -w / 2, -h / 2 + dep, w, h - dep * 0.2, 11 * S);
      c.fillStyle = done ? '#15803d' : t.shake > 0.3 ? '#9f1239' : '#b45309'; c.fill();
      U.rr(c, -w / 2, -h / 2, w, h - dep, 11 * S);
      const g = c.createLinearGradient(0, -h / 2, 0, h / 2 - dep);
      if (done) { g.addColorStop(0, '#bbf7d0'); g.addColorStop(1, '#4ade80'); }
      else if (t.shake > 0.3) { g.addColorStop(0, '#fecdd3'); g.addColorStop(1, '#fb7185'); }
      else { g.addColorStop(0, '#fde9b8'); g.addColorStop(1, '#f2b766'); }
      c.fillStyle = g; c.fill();
      // Maserung
      c.save(); U.rr(c, -w / 2, -h / 2, w, h - dep, 11 * S); c.clip();
      c.strokeStyle = done ? 'rgba(21,128,61,0.18)' : 'rgba(146,64,14,0.16)'; c.lineWidth = 1.4 * S;
      const seed = (t.text.length * 7 + t.n * 13) % 10;
      c.beginPath();
      for (let i = 0; i < 3; i++) { const yy = -h / 2 + (8 + i * 11 + seed * 0.6) * S; c.moveTo(-w / 2, yy); c.bezierCurveTo(-w / 6, yy - 3 * S, w / 6, yy + 4 * S, w / 2, yy - 1 * S); }
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.35)'; U.rr(c, -w / 2 + 5 * S, -h / 2 + 3 * S, w - 10 * S, 5 * S, 3 * S); c.fill();
      c.restore();
      label(c, t.text, 0, -dep / 2 + 1 * S, t.fs, done ? '#14532d' : '#4a2508', { weight: 900 });
      c.restore(); c.globalAlpha = 1;
    }
    drawIntroArt(c, px, py, pw, ph) {
      const S = this.S;
      const g = c.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, '#2563eb'); g.addColorStop(1, '#1e3a8a');
      c.fillStyle = g; c.fillRect(px, py, pw, ph);
      c.strokeStyle = 'rgba(191,219,254,0.18)'; c.lineWidth = 1;
      c.beginPath(); for (let x = px; x < px + pw; x += 14 * S) { c.moveTo(x, py); c.lineTo(x, py + ph); } for (let y = py; y < py + ph; y += 14 * S) { c.moveTo(px, y); c.lineTo(px + pw, y); } c.stroke();
      // Träger + Klötze, die sich nacheinander einsortieren
      const cx = px + pw / 2, by = py + ph * 0.72;
      c.fillStyle = '#ea580c'; c.fillRect(cx - 120 * S, by, 240 * S, 10 * S); c.fillStyle = '#fb923c'; c.fillRect(cx - 120 * S, by, 240 * S, 3 * S);
      const words = ['I', 'like', 'my', 'bike'], ws = [34, 56, 50, 58];
      let x = cx - 108 * S;
      words.forEach((wd, i) => {
        const k = clamp01(((this.st * 1.4) % 4.2 - i * 0.7) / 0.45);
        const w = ws[i] * S, h = 40 * S, yy = by - h / 2 - 2 * S - (1 - easeOutBack(k)) * 50 * S;
        if (k > 0) {
          c.save(); c.globalAlpha = clamp01(k * 3);
          U.rr(c, x, yy - h / 2 + 5 * S, w, h - 5 * S, 9 * S); c.fillStyle = '#b45309'; c.fill();
          U.rr(c, x, yy - h / 2, w, h - 5 * S, 9 * S); c.fillStyle = '#fbd38d'; c.fill();
          label(c, wd, x + w / 2, yy - 2 * S, 18 * S, '#4a2508', { weight: 900 });
          c.restore();
        }
        x += w + 6 * S;
      });
      // Helm
      const hx = cx + 92 * S, hy = py + 36 * S;
      c.beginPath(); c.arc(hx, hy + 8 * S, 22 * S, Math.PI, 0); c.fillStyle = '#facc15'; c.fill();
      c.fillStyle = '#eab308'; c.fillRect(hx - 30 * S, hy + 6 * S, 60 * S, 6 * S); c.fillRect(hx - 4 * S, hy - 14 * S, 8 * S, 20 * S);
      label(c, 'Bau mit!', px + 66 * S, py + 30 * S, 18 * S, '#fde68a', { weight: 900, stroke: '#1e3a8a', strokeW: 4 * S });
    }
  }

  // =================================================================== 2) KORBWURF
  // Pseudo-3D: x quer, y hoch, z in die Tiefe. Ball startet bei z = 0, Körbe stehen bei z = HZ.
  const HZ = 9, DCAM = 6, RIM_Y = 3.05, RIM_R = 0.42, BALL_R = 0.17, TUBE = 0.035, SPACING = 1.62, GRAV = 15;
  const BOARD_Z = HZ + RIM_R + 0.16, BOARD_HW = 0.74, BOARD_Y0 = RIM_Y - 0.16, BOARD_Y1 = RIM_Y + 1.02, BALL_Y0 = 0.55, T_IDEAL = 1.12;
  const HOOP_COLS = [['#0ea5e9', '#075985'], ['#ec4899', '#9d174d'], ['#8b5cf6', '#5b21b6']];

  class HoopsGame extends SkillBase {
    constructor(host) {
      super(host, { id: 'hoops', title: 'Korbwurf', color: '#f97316', dark: '#7c2d12', dur: 45, starNeed: 6, ready: 'Ball bereit …',
        how: ['Lies das Wort oben.', 'Wisch den Ball nach oben zum richtigen Korb.', 'Triffst du ohne Ring, gibt’s Extra-Punkte!'] });
      this.SHOTS = 8;
      this.q = null; this.phase = 'idle'; this.pt = 0; this.shots = 0; this.round = 0; this.swishes = 0; this.airballs = 0;
      this.ball = null; this.drag = null; this.hoopFx = [0, 0, 0].map(() => ({ net: 0, glow: 0, glowCol: '#4ade80', shake: 0, rim: 0 }));
      this.qT = 0; this.tries = 0; this.handT = 0; this.trail = [];
      const rnd = U.seeded(23);
      this.city = []; let x = 0;
      while (x < 1) { const w = 0.04 + rnd() * 0.07; this.city.push({ x, w, h: 0.25 + rnd() * 0.75, win: rnd() }); x += w + 0.004; }
      this.stars = []; for (let i = 0; i < 40; i++) this.stars.push({ x: rnd(), y: rnd() * 0.5, r: 0.5 + rnd() * 1.2, p: rnd() * TAU });
    }
    drawIcon(c, x, y, s) {
      c.beginPath(); c.arc(x, y, s, 0, TAU); c.fillStyle = '#fed7aa'; c.fill();
      c.strokeStyle = '#7c2d12'; c.lineWidth = s * 0.18;
      c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke();
    }
    // ---- Kamera ----
    cam() {
      const S = this.S, W = this.W, H = this.H;
      const key = W + 'x' + H;
      if (this._cam && this._cam.key === key) return this._cam;
      const promptBottom = this.hudBottom + 30 * S + 92 * S;
      const sh = Math.min((W / 2 - 8 * S) / (SPACING + BOARD_HW + 0.06), H * 0.11);
      const F0 = sh * (HZ + DCAM), near = F0 / DCAM;
      const Yr = Math.max(promptBottom + (BOARD_Y1 - RIM_Y) * sh + 26 * S, H * 0.4);
      const Y0 = H * 0.83;
      const camY = (Y0 - Yr + BALL_Y0 * near - RIM_Y * sh) / (near - sh);
      const hy = Yr + (RIM_Y - camY) * sh;
      this._cam = { key, F: F0, sh, hy, camY, cx: W / 2, Y0, Yr, promptBottom };
      return this._cam;
    }
    P(x, y, z) {
      const k = this.cam(), s = k.F / Math.max(0.5, z + DCAM);
      return { X: k.cx + x * s, Y: k.hy - (y - k.camY) * s, s };
    }
    hoopX(i) { // sanftes Pendeln in späteren Runden
      const sway = this.shots >= 4 ? Math.min(0.32, (this.shots - 3) * 0.08) : 0;
      return (i - 1) * SPACING + Math.sin(this.T * 0.9 + i * 2.1) * sway;
    }
    resize() { this._cam = null; }

    // ---- Ablauf ----
    init() { this.newBall(true); }
    begin() { this.phase = 'wait'; this.pt = 0.1; }
    frozen() { return this.phase === 'new'; }
    canEnd() { return !this.ball || this.ball.st !== 'fly'; }
    newBall(instant) {
      this.ball = { st: 'hold', x: 0, y: BALL_Y0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, rot: 0, t: 0, enter: instant ? 1 : 0, scored: -1, hits: 0, bounces: 0, inNet: 0, crossed: false };
    }
    newQ() {
      let q = null;
      try { q = this.host.quiz ? this.host.quiz.next(3, { maxLen: 20 }) : null; } catch (e) { console.warn('Mini-Spiel: quiz.next fehlgeschlagen', e); }
      if (!q || !q.opts || q.opts.length < 2) { this.phase = 'wait'; this.pt = 1; return; }
      this.q = q; this.round++; this.qT = 0; this.tries = 0; this.result = null;
      for (const h of this.hoopFx) h.mark = null;
      while (q.opts.length < 3) q.opts.push({ text: '', ok: false, key: null });
      if (q.isNew) { this.phase = 'new'; this.pt = 2.6; this.newT = 0; this.speak(q.word.en); this.sfx('ding'); }
      else { this.phase = 'aim'; if (q.dir === 'en-de') this.speak(q.word.en); this.sfx('swish'); }
      this.boardIn = 0;
    }
    play(dt) {
      this.qT += dt; this.boardIn = Math.min(1, (this.boardIn || 0) + dt * 3);
      for (const h of this.hoopFx) { h.net = Math.max(0, h.net - dt); h.glow = Math.max(0, h.glow - dt * 0.6); h.shake = Math.max(0, h.shake - dt * 2.5); h.rim = Math.max(0, h.rim - dt * 3); }
      const b = this.ball;
      if (b) { b.enter = Math.min(1, b.enter + dt * 3); }
      if (this.phase === 'wait') { this.pt -= dt; if (this.pt <= 0) this.newQ(); }
      else if (this.phase === 'new') { this.newT += dt; this.pt -= dt; if (this.pt <= 0) { this.phase = 'aim'; this.qT = 0; this.sfx('swish'); } }
      else if (this.phase === 'aim') { this.handT += dt; }
      else if (this.phase === 'fly') this.sim(dt);
      else if (this.phase === 'after') {
        this.pt -= dt;
        if (b && b.st === 'fly') this.sim(dt);
        if (this.pt <= 0) {
          if (this.shots >= this.SHOTS) { this.timeLeftBonus = Math.ceil(this.timeLeft); this.score += this.timeLeftBonus * 10; this.timeLeft = 0; this.toEnd(); return; }
          this.newBall(false);
          if (this.result === 'retry') { this.phase = 'aim'; this.qT = 0; } else { this.phase = 'wait'; this.pt = 0.05; }
        }
      }
      // Spur
      if (b && b.st === 'fly') { const p = this.P(b.x, b.y, b.z); this.trail.push({ X: p.X, Y: p.Y, r: BALL_R * p.s, t: 0 }); }
      for (let i = this.trail.length - 1; i >= 0; i--) { this.trail[i].t += dt; if (this.trail[i].t > 0.22) this.trail.splice(i, 1); }
    }

    // ---- Eingabe: Wischen ----
    down(x, y) {
      if (this.phase === 'new') { if (this.newT > 0.8) this.pt = Math.min(this.pt, 0.15); return; }
      if (this.spk && this.q && this.q.dir === 'en-de' && Math.hypot(x - this.spk.x, y - this.spk.y) < 26 * this.S) { this.speak(this.q.word.en); this.sfx('click'); return; }
      if (this.phase !== 'aim' || !this.ball || this.ball.st !== 'hold') return;
      const p = this.P(this.ball.x, this.ball.y, this.ball.z);
      if (y < this.cam().Yr + 40 * this.S) return;   // zu weit oben → kein Wurf-Start
      this.drag = { x0: x, y0: y, x, y, t0: this.T, pts: [{ x, y, t: this.T }], nearBall: Math.hypot(x - p.X, y - p.Y) < BALL_R * p.s * 2.4 };
    }
    move(x, y) {
      const d = this.drag; if (!d) return;
      d.x = x; d.y = y; d.pts.push({ x, y, t: this.T }); if (d.pts.length > 12) d.pts.shift();
    }
    up(x, y) {
      const d = this.drag; this.drag = null; if (!d || this.phase !== 'aim') return;
      d.x = x; d.y = y; d.pts.push({ x, y, t: this.T });
      const up = d.y0 - d.y, H = this.H;
      if (up < 28 * this.S) return;   // kein Wurf, nur Tippen
      // Geschwindigkeit aus den letzten Punkten
      const a = d.pts[0], z = d.pts[d.pts.length - 1], dt = Math.max(0.03, z.t - a.t);
      const vUp = Math.max(0, (a.y - z.y) / dt);
      const lenK = up / (H * 0.3), velK = vUp / (H * 1.5);
      let p = U.clamp(0.55 * lenK + 0.45 * velK, 0.35, 1.9);
      this.throwBall((d.x - d.x0) / up, p);
    }
    // slope = dx/dy des Wischers, power 1 = ideal
    throwBall(slope, power) {
      const b = this.ball, k = this.cam();
      // Ziel-x in Korb-Ebene aus der Wisch-Richtung (wie auf dem Bildschirm gezielt)
      let xAt = slope * (k.Y0 - k.Yr) / k.sh;
      // Ziel-Hilfe: zum nächsten Korb ziehen (Kinder-freundlich, aber nicht automatisch)
      let best = 0, bd = 1e9;
      for (let i = 0; i < 3; i++) { const dd = Math.abs(xAt - this.hoopX(i)); if (dd < bd) { bd = dd; best = i; } }
      const hx = this.hoopX(best);
      if (bd < SPACING * 0.55) xAt = hx + (xAt - hx) * 0.22;
      // Kraft-Hilfe: Fehler stauchen
      let pa = power;
      if (Math.abs(pa - 1) < 0.4) pa = 1 + (pa - 1) * 0.25; else pa = 1 + Math.sign(pa - 1) * (0.1 + (Math.abs(pa - 1) - 0.4) * 0.9);
      // Bogen: nach T Sekunden fällt der Ball durch Ringhöhe; die Kraft bestimmt, WO (Tiefe) – zu schwach = vorn auf den Ring, zu stark = ans Brett
      const T = T_IDEAL;
      const zAt = HZ + (pa - 1) * 2.2 + 0.12;
      const vz = zAt / T;
      const vy = (RIM_Y + Math.max(0, pa - 1) * 1.6 - BALL_Y0 + GRAV * T * T / 2) / T;
      b.vx = xAt / T; b.vy = vy; b.vz = vz;
      b.st = 'fly'; b.t = 0; b.spin = -9 - Math.random() * 3; b.aim = best;
      this.phase = 'fly'; this.shotPower = pa; this.handT = 0;
      this.sfx('throw');
    }
    sim(dt) {
      const b = this.ball; if (!b || b.st !== 'fly') return;
      const n = 6, h = dt / n;
      for (let i = 0; i < n; i++) {
        const py = b.y;
        b.vy -= GRAV * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.rot += b.spin * h;
        for (let k = 0; k < 3; k++) {
          const hx = this.hoopX(k);
          // Ring: nächster Punkt auf dem Kreis
          const dx = b.x - hx, dz = b.z - HZ, dh = Math.hypot(dx, dz) || 1e-6;
          const cxp = hx + dx / dh * RIM_R, czp = HZ + dz / dh * RIM_R;
          const nx = b.x - cxp, ny = b.y - RIM_Y, nz = b.z - czp, nd = Math.hypot(nx, ny, nz);
          if (nd < BALL_R + TUBE && nd > 1e-6) {
            const ux = nx / nd, uy = ny / nd, uz = nz / nd, vn = b.vx * ux + b.vy * uy + b.vz * uz;
            const push = BALL_R + TUBE - nd; b.x += ux * push; b.y += uy * push; b.z += uz * push;
            if (vn < 0) { const e = 1.55; b.vx -= e * vn * ux; b.vy -= e * vn * uy; b.vz -= e * vn * uz; b.vx *= 0.9; b.vz *= 0.9; b.spin *= -0.6; }
            if (b.t - (b.lastRim || -1) > 0.08) { b.hits++; b.lastRim = b.t; this.hoopFx[k].rim = 1; this.sfx('land'); }
          }
          // Treffer: Mitte fällt durch die Ring-Ebene
          if (b.scored < 0 && py > RIM_Y && b.y <= RIM_Y && b.vy < 0 && Math.hypot(b.x - hx, b.z - HZ) < RIM_R - BALL_R * 0.25) {
            b.scored = k; b.inNet = 0; this.hoopFx[k].net = 0.9; this.score_(k);
          }
        }
        // Brett
        for (let k = 0; k < 3; k++) {
          const hx = this.hoopX(k);
          if (b.z + BALL_R > BOARD_Z && b.z < BOARD_Z + 0.3 && Math.abs(b.x - hx) < BOARD_HW && b.y > BOARD_Y0 && b.y < BOARD_Y1 && b.vz > 0) {
            b.z = BOARD_Z - BALL_R; b.vz = -b.vz * 0.72; b.vx *= 0.8; b.hits++; this.hoopFx[k].shake = 0.6; this.sfx('land');
          }
        }
        // im Netz: abbremsen und mittig halten
        if (b.scored >= 0 && b.y < RIM_Y && b.y > RIM_Y - 0.7) {
          const hx = this.hoopX(b.scored);
          b.vx += (hx - b.x) * 60 * h; b.vz += (HZ - b.z) * 60 * h; b.vx *= 1 - 6 * h; b.vz *= 1 - 6 * h; b.vy = Math.max(b.vy, -4.5);
        }
        // Boden
        if (b.y < BALL_R) {
          b.y = BALL_R;
          if (b.vy < 0) { b.vy = -b.vy * 0.52; b.vx *= 0.75; b.vz *= 0.75; b.bounces++; if (b.bounces <= 3) this.sfx('land'); }
        }
      }
      b.t += dt;
      if (b.scored < 0 && !b.resolved && (b.t > 2.6 || (b.bounces >= 1 && b.z > 2) || b.z > HZ + 3 || Math.abs(b.x) > 6)) this.airball();
      if ((b.resolved || b.scored >= 0) && (b.t > 3.4 || (b.bounces >= 3))) b.st = 'rest';
    }
    score_(k) { // Ball ist durch Korb k gefallen → Antwort auswerten
      const q = this.q, o = q.opts[k], b = this.ball, S = this.S;
      b.resolved = true;
      this.shots++;
      const p = this.P(this.hoopX(k), RIM_Y - 0.3, HZ), pb = this.P(this.hoopX(k), BOARD_Y1, BOARD_Z);
      const hes = q.isNew || this.qT > 8 || this.tries > 1;
      if (o && o.ok) {
        const swish = b.hits === 0;
        if (swish) this.swishes++;
        this.rec(q.word, q.dir, true, { hesitant: hes });
        this.addStreak();
        const pts = Math.round((100 + (swish ? 50 : 0) + Math.round((1 - clamp01(this.qT / 10)) * 50)) * this.mult());
        this.score += pts;
        this.fx.text(p.X, pb.Y - 22 * S, '+' + pts, '#86efac', 30 * S, { life: 1.2, vy: -50 });
        if (swish) this.fx.text(p.X, pb.Y - 56 * S, 'Sauber!', '#fde047', 20 * S, { life: 1.2, vy: -50 });
        this.fx.burst(p.X, p.Y, { n: 22, colors: ['#fde047', '#fff', '#86efac', HOOP_COLS[k][0]], shape: 'star', speed: 260, size: 6, up: 160 });
        this.hoopFx[k].glow = 1.4; this.hoopFx[k].glowCol = '#4ade80'; this.hoopFx[k].mark = 'ok';
        this.sfx('right'); this.sfx('swish');
        this.speak(q.word.en);
        this.say(swish ? 'Treffer – ohne Ring!' : 'Treffer!', q.word.en + ' = ' + deFirst(q.word.de), 'good', 1.5);
        this.result = 'ok'; this.phase = 'after'; this.pt = 1.6;
      } else {
        this.rec(q.word, q.dir, false, o && o.key ? { chosenKey: o.key } : {});
        this.breakStreak();
        const ok = q.opts.findIndex(x => x.ok);
        this.hoopFx[k].glow = 2.2; this.hoopFx[k].glowCol = '#f43f5e'; this.hoopFx[k].shake = 1; this.hoopFx[k].mark = 'bad';
        if (ok >= 0) { this.hoopFx[ok].glow = 2.2; this.hoopFx[ok].glowCol = '#4ade80'; this.hoopFx[ok].mark = 'ok'; }
        this.sfx('wrong'); this.shake = 0.25; this.flash('#f43f5e', 0.16);
        this.speak(q.word.en);
        this.say('Falscher Korb!', 'Richtig: ' + q.answer, 'bad', 2.2);
        this.result = 'wrong'; this.phase = 'after'; this.pt = 2.3;
      }
    }
    airball() {
      const b = this.ball; b.resolved = true;
      this.tries++; this.airballs++;
      this.sfx('swoosh');
      const short = (this.shotPower || 1) < 1;
      this.say('Daneben!', this.tries >= 2 ? 'Tipp: ' + (short ? 'wisch etwas kräftiger' : 'wisch etwas sanfter') : 'Nochmal werfen', 'info', 1.4);
      this.result = 'retry'; this.phase = 'after'; this.pt = 1.0;
    }
    onEnd() { this.drag = null; }
    coinsFor() { return this.correct * 5 + this.swishes * 2 + this.bestStreak * 2; }
    endCols() { return [['Treffer', this.correct + '/' + Math.max(this.shots, this.correct + this.wrong), '#16a34a'], ['ohne Ring', String(this.swishes), '#ea580c'], ['beste Serie', String(this.bestStreak), '#2563eb']]; }
    bannerY() { return this.cam().Y0 - 120 * this.S; }

    // ---- Zeichnen ----
    drawBg(c) {
      const W = this.W, H = this.H, S = this.S, k = this.cam();
      if (!this.skyG || this.skyK !== W + 'x' + H) {
        this.skyK = W + 'x' + H;
        const g = c.createLinearGradient(0, 0, 0, k.hy); g.addColorStop(0, '#1e1b4b'); g.addColorStop(0.45, '#6d28d9'); g.addColorStop(0.8, '#f472b6'); g.addColorStop(1, '#fdba74');
        this.skyG = g;
        const f = c.createLinearGradient(0, k.hy, 0, H); f.addColorStop(0, '#9a3412'); f.addColorStop(0.25, '#c2410c'); f.addColorStop(1, '#7c2d12');
        this.floorG = f;
        const sun = c.createRadialGradient(W * 0.5, k.hy, 0, W * 0.5, k.hy, W * 0.6); sun.addColorStop(0, 'rgba(254,215,170,0.8)'); sun.addColorStop(1, 'rgba(254,215,170,0)');
        this.sunG = sun;
      }
      c.fillStyle = this.skyG; c.fillRect(-20, -20, W + 40, k.hy + 21);
      for (const s of this.stars) { c.globalAlpha = (0.4 + Math.sin(this.T * 2 + s.p) * 0.3) * (1 - s.y * 1.6); c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x * W, s.y * k.hy, s.r * S, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
      c.fillStyle = this.sunG; c.fillRect(0, 0, W, k.hy);
      c.beginPath(); c.arc(W * 0.5, k.hy - 4 * S, 46 * S, Math.PI, 0); c.fillStyle = 'rgba(255,237,213,0.85)'; c.fill();
      // Stadt-Silhouette
      const cityH = Math.min(k.hy - k.promptBottom + 10 * S, 170 * S);
      c.fillStyle = '#3b1d5e';
      for (const b of this.city) {
        const x = b.x * W, w = b.w * W, h = b.h * cityH * 0.8;
        c.fillRect(x, k.hy - h, w, h);
        if (b.win > 0.4) {
          c.fillStyle = 'rgba(253,224,71,0.55)';
          for (let yy = k.hy - h + 6 * S; yy < k.hy - 6 * S; yy += 9 * S) for (let xx = x + 3 * S; xx < x + w - 4 * S; xx += 7 * S) if (((xx * 7 + yy * 3) | 0) % 5 < 2) c.fillRect(xx, yy, 2.5 * S, 3.5 * S);
          c.fillStyle = '#3b1d5e';
        }
      }
      // Zaun (Maschendraht)
      const fy = k.hy - 70 * S;
      c.fillStyle = 'rgba(30,27,75,0.35)'; c.fillRect(0, fy, W, k.hy - fy);
      c.strokeStyle = 'rgba(203,213,225,0.28)'; c.lineWidth = 1 * S;
      c.beginPath();
      for (let x = -80 * S; x < W + 80 * S; x += 12 * S) { c.moveTo(x, fy); c.lineTo(x + (k.hy - fy), k.hy); c.moveTo(x, fy); c.lineTo(x - (k.hy - fy), k.hy); }
      c.stroke();
      c.strokeStyle = 'rgba(148,163,184,0.7)'; c.lineWidth = 3 * S; c.beginPath(); c.moveTo(0, fy); c.lineTo(W, fy); c.stroke();
      c.fillStyle = 'rgba(100,116,139,0.8)'; for (let x = 20 * S; x < W; x += 90 * S) c.fillRect(x, fy - 4 * S, 4 * S, k.hy - fy + 4 * S);
      // Boden (Platz) mit Linien in Perspektive
      c.fillStyle = this.floorG; c.fillRect(-20, k.hy, W + 40, H - k.hy + 20);
      c.strokeStyle = 'rgba(255,237,213,0.55)'; c.lineWidth = 3 * S;
      const line = (x0, z0, x1, z1) => { const a = this.P(x0, 0, z0), b = this.P(x1, 0, z1); c.beginPath(); c.moveTo(a.X, a.Y); c.lineTo(b.X, b.Y); c.stroke(); };
      line(-3.6, 0.3, -3.6, HZ + 1.5); line(3.6, 0.3, 3.6, HZ + 1.5); line(-3.6, HZ + 1.5, 3.6, HZ + 1.5);
      line(-1.0, HZ - 4.2, 1.0, HZ - 4.2); line(-1.0, HZ - 4.2, -1.0, HZ + 1.5); line(1.0, HZ - 4.2, 1.0, HZ + 1.5);
      // Halbkreis (Wurflinie)
      c.beginPath();
      for (let i = 0; i <= 24; i++) { const a = Math.PI * i / 24, p = this.P(Math.cos(a) * 3.1, 0, HZ - Math.sin(a) * 3.1 * 1.3); if (i) c.lineTo(p.X, p.Y); else c.moveTo(p.X, p.Y); }
      c.stroke();
      // Emblem in der Platzmitte: Stern im Doppelring
      c.save(); c.globalAlpha = 0.16; c.strokeStyle = '#ffedd5'; c.fillStyle = '#ffedd5'; c.lineWidth = 3 * S;
      const ring = (rad) => { c.beginPath(); for (let i = 0; i <= 40; i++) { const a = TAU * i / 40, p = this.P(Math.cos(a) * rad, 0, 3.2 + Math.sin(a) * rad); if (i) c.lineTo(p.X, p.Y); else c.moveTo(p.X, p.Y); } c.stroke(); };
      ring(1.25); ring(1.0);
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.32 : 0.75, p = this.P(Math.cos(a) * rr, 0, 3.2 - Math.sin(a) * rr); if (i) c.lineTo(p.X, p.Y); else c.moveTo(p.X, p.Y); }
      c.closePath(); c.fill();
      c.restore();
      // leichte Platz-Textur
      c.globalAlpha = 0.08; c.fillStyle = '#000';
      for (let z = 1; z < HZ + 2; z += 1.2) { const a = this.P(-6, 0, z), b = this.P(-6, 0, z + 0.6); c.fillRect(0, a.Y, W, Math.max(1, (a.Y - b.Y) * 0.4)); }
      c.globalAlpha = 1;
      // Vignette unten
      const vg = c.createLinearGradient(0, H * 0.75, 0, H); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.3)');
      c.fillStyle = vg; c.fillRect(0, H * 0.75, W, H * 0.25);
    }
    drawGame(c) {
      const S = this.S, b = this.ball, k = this.cam();
      if (this.state === 'play' || this.state === 'end' || this.state === 'done') this.drawPrompt(c);
      // Körbe: Pfosten + Brett + hinterer Ring/Netz
      for (let i = 0; i < 3; i++) this.drawHoopBack(c, i);
      const inFront = b && !(b.z > HZ - RIM_R * 0.9 && b.y < RIM_Y + BALL_R * 1.4 && b.z < BOARD_Z);
      if (b && !inFront) { this.drawShadow(c, b); this.drawBall(c, b); }
      for (let i = 0; i < 3; i++) this.drawHoopFront(c, i);
      // Spur
      for (const t of this.trail) { c.globalAlpha = (1 - t.t / 0.22) * 0.25; c.fillStyle = '#fed7aa'; c.beginPath(); c.arc(t.X, t.Y, t.r * (1 - t.t * 2), 0, TAU); c.fill(); }
      c.globalAlpha = 1;
      if (b && inFront) { this.drawShadow(c, b); this.drawBall(c, b); }
      // Würfe übrig (Bälle unten links)
      if (this.state === 'play') {
        const left = this.SHOTS - this.shots, r = 8 * S, y0 = this.H - 22 * S;
        label(c, 'Würfe', 16 * S, y0 - 20 * S, 11 * S, 'rgba(255,237,213,0.85)', { align: 'left', weight: 900 });
        for (let i = 0; i < this.SHOTS; i++) {
          const x = 16 * S + r + i * (r * 2 + 4 * S);
          c.globalAlpha = i < left ? 1 : 0.25;
          this.ballSprite(c, x, y0, r, 0);
        }
        c.globalAlpha = 1;
        this.streakBadge(c, this.W - 12 * S - 120 * S, y0 - 11 * S);
      }
      // Ziel-Hilfe beim Wischen
      if (this.drag && b && b.st === 'hold') this.drawAim(c);
      // Hand-Hinweis
      if (this.phase === 'aim' && b && b.st === 'hold' && !this.drag && (this.shots === 0 && this.airballs === 0 ? this.handT > 1.2 : this.handT > 6)) this.drawHand(c);
      // Neues Wort
      if (this.phase === 'new' && this.q) {
        const kk = clamp01(this.newT / 2.6);
        c.globalAlpha = 0.45 * clamp01(this.newT / 0.2) * clamp01(this.pt / 0.3); c.fillStyle = '#0b1030'; c.fillRect(0, 0, this.W, this.H); c.globalAlpha = 1;
        this.drawNewCard(c, this.q.word.en, sd(this.q.word.de), kk, this.H * 0.5, '✨ Neues Wort – merk es dir!');
      }
    }
    drawPrompt(c) {
      const S = this.S, W = this.W, q = this.q, y = this.hudBottom + 30 * S, h = 84 * S, pw = Math.min(W - 32 * S, 380 * S), x = (W - pw) / 2;
      shadowBox(c, x, y, pw, h, 20 * S, 'rgba(255,255,255,0.96)', 'rgba(30,10,60,0.45)');
      const head = !q ? 'Gleich geht’s los …' : q.dir === 'de-en' ? 'Wirf in den Korb mit dem englischen Wort:' : 'Wirf in den Korb mit der Übersetzung:';
      label(c, head, W / 2, y + 17 * S, 12 * S, '#9a3412', { weight: 900 });
      if (q) {
        const k = easeOutBack(clamp01((this.qT + (this.phase === 'new' ? 0 : 0.3)) / 0.35));
        c.save(); c.translate(W / 2, y + 50 * S); c.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
        drawText(c, q.ask, 0, 0, pw - (q.dir === 'en-de' ? 80 : 40) * S, 48 * S, { color: '#1e1b4b', weight: 900, max: 30 * S, lines: 2 });
        c.restore();
        if (q.dir === 'en-de') { speakerIcon(c, x + pw - 26 * S, y + 50 * S, 16 * S, '#c2410c'); this.spk = { x: x + pw - 26 * S, y: y + 50 * S }; } else this.spk = null;
      }
    }
    boardRect(i) {
      const hx = this.hoopX(i), a = this.P(hx - BOARD_HW, BOARD_Y1, BOARD_Z), b = this.P(hx + BOARD_HW, BOARD_Y0, BOARD_Z);
      return { x: a.X, y: a.Y, w: b.X - a.X, h: b.Y - a.Y, s: a.s, hx };
    }
    drawHoopBack(c, i) {
      const S = this.S, fx = this.hoopFx[i], q = this.q, br = this.boardRect(i), cols = HOOP_COLS[i];
      const sh = fx.shake > 0 ? Math.sin(fx.shake * 50) * 4 * S * fx.shake : 0;
      // Pfosten
      const p0 = this.P(br.hx, 0, BOARD_Z + 0.55), p1 = this.P(br.hx, BOARD_Y0 + 0.2, BOARD_Z + 0.55);
      c.fillStyle = '#334155'; c.fillRect(p0.X - 0.07 * p0.s, p1.Y, 0.14 * p0.s, p0.Y - p1.Y);
      c.fillStyle = '#475569'; c.fillRect(p0.X - 0.07 * p0.s, p1.Y, 0.04 * p0.s, p0.Y - p1.Y);
      c.beginPath(); c.ellipse(p0.X, p0.Y, 0.3 * p0.s, 0.08 * p0.s, 0, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
      c.fillStyle = '#1e293b'; c.fillRect(p0.X - 0.22 * p0.s, p0.Y - 0.12 * p0.s, 0.44 * p0.s, 0.14 * p0.s);
      // Brett
      c.save(); c.translate(sh, 0);
      const bin = easeOutBack(clamp01((this.boardIn || 0) * 1.0 - i * 0.12));
      shadowBox(c, br.x, br.y, br.w, br.h, 8 * S, '#f8fafc', 'rgba(0,0,0,0.35)');
      U.rr(c, br.x, br.y, br.w, br.h, 8 * S); c.lineWidth = 4 * S; c.strokeStyle = cols[0]; c.stroke();
      if (fx.glow > 0) {
        c.save(); c.globalAlpha = clamp01(fx.glow) * (0.6 + Math.sin(this.T * 14) * 0.25); c.shadowColor = fx.glowCol; c.shadowBlur = 24 * S;
        U.rr(c, br.x - 3 * S, br.y - 3 * S, br.w + 6 * S, br.h + 6 * S, 10 * S); c.lineWidth = 6 * S; c.strokeStyle = fx.glowCol; c.stroke(); c.restore();
      }
      // Zielquadrat
      const t0 = this.P(br.hx - 0.3, RIM_Y + 0.42, BOARD_Z), t1 = this.P(br.hx + 0.3, RIM_Y + 0.02, BOARD_Z);
      c.lineWidth = 2.5 * S; c.strokeStyle = cols[0]; c.strokeRect(t0.X, t0.Y, t1.X - t0.X, t1.Y - t0.Y);
      // Wort
      const o = q && this.state === 'play' && this.phase !== 'wait' ? q.opts[i] : null;
      if (o && o.text) {
        const ty = br.y + (t0.Y - br.y) / 2 + 1 * S;
        c.save(); c.translate(br.x + br.w / 2, ty); c.scale(bin, bin);
        drawText(c, o.text, 0, 0, br.w - 12 * S, t0.Y - br.y - 6 * S, { color: '#0f172a', weight: 900, max: 20 * S, lines: 2 });
        c.restore();
      } else {
        c.globalAlpha = 0.25; label(c, '?', br.x + br.w / 2, br.y + (t0.Y - br.y) / 2, 22 * S, cols[1], { weight: 900 }); c.globalAlpha = 1;
      }
      if (fx.mark && fx.glow > 0) {   // Abzeichen ✓ / ✗ oben am Brett
        const mx = br.x + br.w - 4 * S, my = br.y + 4 * S, R = 13 * S, ok = fx.mark === 'ok', kk = Math.min(1, fx.glow * 3);
        c.save(); c.translate(mx, my); c.scale(kk, kk);
        c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fillStyle = ok ? '#16a34a' : '#e11d48'; c.fill(); c.lineWidth = 2.5 * S; c.strokeStyle = '#fff'; c.stroke();
        c.lineWidth = 3.5 * S; c.lineCap = 'round'; c.strokeStyle = '#fff'; c.beginPath();
        if (ok) { c.moveTo(-6 * S, 0); c.lineTo(-1.5 * S, 5 * S); c.lineTo(6.5 * S, -5 * S); } else { c.moveTo(-5 * S, -5 * S); c.lineTo(5 * S, 5 * S); c.moveTo(5 * S, -5 * S); c.lineTo(-5 * S, 5 * S); }
        c.stroke(); c.lineCap = 'butt'; c.restore();
      }
      c.restore();
      // Halterung
      const m = this.P(br.hx, RIM_Y, BOARD_Z), m2 = this.P(br.hx, RIM_Y, HZ + RIM_R);
      c.fillStyle = '#64748b'; c.fillRect(m.X - 0.06 * m.s, m2.Y - 0.06 * m.s, 0.12 * m.s, m.Y - m2.Y + 0.08 * m.s);
      // hinterer Ring + Netz hinten
      this.drawRim(c, i, true);
      this.drawNet(c, i, true);
    }
    drawHoopFront(c, i) { this.drawNet(c, i, false); this.drawRim(c, i, false); }
    rimPts(i) {
      const hx = this.hoopX(i), out = [];
      for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; out.push({ a, x: hx + Math.cos(a) * RIM_R, z: HZ + Math.sin(a) * RIM_R }); }
      return out;
    }
    drawRim(c, i, back) {
      const S = this.S, fx = this.hoopFx[i], hx = this.hoopX(i);
      const ctr = this.P(hx, RIM_Y, HZ), rx = RIM_R * ctr.s, ry = RIM_R * ctr.s * 0.26;
      const wob = fx.rim > 0 ? Math.sin(fx.rim * 30) * 2 * S * fx.rim : 0;
      c.lineWidth = Math.max(2, TUBE * 2.2 * ctr.s);
      c.strokeStyle = back ? '#c2410c' : '#f97316';
      c.beginPath(); c.ellipse(ctr.X, ctr.Y + wob, rx, ry, 0, back ? Math.PI : 0, back ? TAU : Math.PI); c.stroke();
      if (!back) { c.lineWidth = Math.max(1, TUBE * 0.7 * ctr.s); c.strokeStyle = '#fdba74'; c.beginPath(); c.ellipse(ctr.X, ctr.Y + wob - 1 * S, rx, ry, 0, 0.3, Math.PI - 0.3); c.stroke(); }
    }
    drawNet(c, i, back) {
      const S = this.S, fx = this.hoopFx[i], hx = this.hoopX(i);
      const t = 0.9 - fx.net, act = fx.net > 0 ? Math.sin(clamp01(t / 0.9) * Math.PI) : 0;
      const wav = fx.net > 0 ? Math.sin(t * 22) * 0.04 * fx.net : 0;
      const levels = [{ y: 0, r: 1 }, { y: -0.24 - act * 0.12, r: 0.82 + act * 0.1 }, { y: -0.48 - act * 0.25, r: 0.66 + act * 0.12 }, { y: -0.68 - act * 0.3, r: 0.55 + act * 0.1 }];
      const N = 16;
      const pt = (lv, k) => { const L = levels[lv], a = (k / N) * TAU, rr = RIM_R * (L.r + (lv ? wav * Math.sin(a * 3 + t * 10) : 0)); return this.P(hx + Math.cos(a) * rr, RIM_Y + L.y, HZ + Math.sin(a) * rr); };
      c.strokeStyle = back ? 'rgba(226,232,240,0.55)' : 'rgba(255,255,255,0.95)';
      c.lineWidth = Math.max(1, 1.4 * S);
      c.beginPath();
      for (let k = 0; k < N; k++) {
        const a = (k / N) * TAU, isBack = Math.sin(a) > 0;
        if (isBack !== back) continue;
        for (let lv = 0; lv < levels.length - 1; lv++) {
          const o = lv % 2 ? 0.5 : 0;
          const p1 = pt(lv, k + o), p2 = pt(lv + 1, k + 0.5 - o), p3 = pt(lv + 1, k - 0.5 - o + 0);
          c.moveTo(p1.X, p1.Y); c.lineTo(p2.X, p2.Y); c.moveTo(p1.X, p1.Y); c.lineTo(p3.X, p3.Y);
        }
      }
      c.stroke();
    }
    drawShadow(c, b) {
      const p = this.P(b.x, 0, b.z), k = clamp01(1 - b.y / 6) * (b.st === 'hold' ? 0.55 : 1);
      c.globalAlpha = 0.35 * k; c.fillStyle = '#000';
      c.beginPath(); c.ellipse(p.X, p.Y, BALL_R * p.s * (1.2 - k * 0.2), BALL_R * p.s * 0.32, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
    }
    ballSprite(c, X, Y, r, rot) {
      const g = c.createRadialGradient(X - r * 0.35, Y - r * 0.4, r * 0.1, X, Y, r);
      g.addColorStop(0, '#fdba74'); g.addColorStop(0.55, '#f97316'); g.addColorStop(1, '#9a3412');
      c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fillStyle = g; c.fill();
      c.save(); c.beginPath(); c.arc(X, Y, r, 0, TAU); c.clip();
      c.translate(X, Y); c.rotate(rot);
      c.strokeStyle = 'rgba(67,20,7,0.85)'; c.lineWidth = Math.max(1, r * 0.09);
      c.beginPath(); c.moveTo(-r, 0); c.lineTo(r, 0); c.moveTo(0, -r); c.lineTo(0, r); c.stroke();
      c.beginPath(); c.arc(-r * 1.25, 0, r * 0.85, -0.9, 0.9); c.stroke();
      c.beginPath(); c.arc(r * 1.25, 0, r * 0.85, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
      c.restore();
      c.beginPath(); c.ellipse(X - r * 0.38, Y - r * 0.45, r * 0.28, r * 0.15, -0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.4)'; c.fill();
      c.beginPath(); c.arc(X, Y, r, 0, TAU); c.lineWidth = Math.max(1, r * 0.06); c.strokeStyle = 'rgba(67,20,7,0.6)'; c.stroke();
    }
    drawBall(c, b) {
      const p = this.P(b.x, b.y, b.z);
      let r = BALL_R * p.s, X = p.X, Y = p.Y;
      if (b.st === 'hold') {
        const e = easeOutBack(b.enter);
        X += (1 - e) * this.W * 0.6; Y += Math.sin(this.T * 3) * 3 * this.S;
        if (this.drag) { const d = this.drag; Y += Math.max(-20, Math.min(30, (d.y - d.y0) * 0.15)) * this.S; X += U.clamp((d.x - d.x0) * 0.1, -15, 15) * this.S; r *= 0.97; }
        c.beginPath(); c.arc(X, Y, r * 1.25, 0, TAU);
        c.fillStyle = 'rgba(255,237,213,' + (0.12 + Math.sin(this.T * 4) * 0.06) + ')'; c.fill();
      }
      this.ballSprite(c, X, Y, r, b.rot);
    }
    drawAim(c) {
      const d = this.drag, S = this.S, b = this.ball, up = d.y0 - d.y;
      if (up < 10 * S) return;
      const p = this.P(b.x, b.y, b.z);
      const len = Math.min(up, this.H * 0.35), ang = Math.atan2(-(d.y0 - d.y), d.x - d.x0);
      const k = clamp01(len / (this.H * 0.3));
      c.save(); c.translate(p.X, p.Y - BALL_R * p.s * 1.3); c.rotate(ang + Math.PI / 2);
      const col = k < 0.55 ? '#fde047' : k < 1 ? '#4ade80' : '#fb923c';
      c.globalAlpha = 0.85;
      for (let i = 0; i < 6; i++) { const yy = -i * 16 * S * (0.6 + k); c.beginPath(); c.arc(0, yy, (5 - i * 0.5) * S, 0, TAU); c.fillStyle = i < Math.round(k * 6) ? col : 'rgba(255,255,255,0.35)'; c.fill(); }
      c.restore(); c.globalAlpha = 1;
    }
    drawHand(c) {
      const S = this.S, b = this.ball, p = this.P(b.x, b.y, b.z), t = (this.T * 0.9) % 1.4;
      const k = easeInOut(clamp01(t / 0.9)), a = t < 0.1 ? t / 0.1 : t > 1.0 ? clamp01((1.4 - t) / 0.4) : 1;
      const x = p.X + 20 * S, y = p.Y + 30 * S - k * 150 * S;
      c.save(); c.globalAlpha = a * 0.95;
      // Spur
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 6 * S; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 10 * S, p.Y + 30 * S); c.lineTo(x - 10 * S, y + 6 * S); c.stroke(); c.lineCap = 'butt';
      // Hand (Finger)
      c.translate(x, y); c.rotate(-0.15);
      U.rr(c, -8 * S, -26 * S, 16 * S, 34 * S, 8 * S); c.fillStyle = '#fde2c4'; c.fill(); c.lineWidth = 2 * S; c.strokeStyle = '#7c2d12'; c.stroke();
      U.rr(c, -14 * S, 0, 34 * S, 30 * S, 12 * S); c.fillStyle = '#fde2c4'; c.fill(); c.stroke();
      c.restore();
      label(c, 'Wisch nach oben!', this.W / 2, p.Y + BALL_R * p.s + 34 * S, 17 * S, '#fff', { stroke: 'rgba(60,20,0,0.7)', strokeW: 5 * S, weight: 900 });
    }
    drawIntroArt(c, px, py, pw, ph) {
      const S = this.S;
      const g = c.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, '#4c1d95'); g.addColorStop(0.7, '#db2777'); g.addColorStop(1, '#fb923c');
      c.fillStyle = g; c.fillRect(px, py, pw, ph);
      const cx = px + pw * 0.62, cy = py + ph * 0.36;
      // Brett + Ring + Netz
      U.rr(c, cx - 46 * S, cy - 36 * S, 92 * S, 62 * S, 6 * S); c.fillStyle = '#f8fafc'; c.fill(); c.lineWidth = 3 * S; c.strokeStyle = '#0ea5e9'; c.stroke();
      label(c, 'ball', cx, cy - 12 * S, 18 * S, '#0f172a', { weight: 900 });
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.5 * S;
      c.beginPath(); for (let i = -3; i <= 3; i++) { c.moveTo(cx + i * 9 * S, cy + 30 * S); c.lineTo(cx + i * 6 * S + 4 * S, cy + 58 * S); c.moveTo(cx + i * 9 * S, cy + 30 * S); c.lineTo(cx + i * 6 * S - 4 * S, cy + 58 * S); } c.stroke();
      c.beginPath(); c.ellipse(cx, cy + 30 * S, 30 * S, 7 * S, 0, 0, TAU); c.lineWidth = 4 * S; c.strokeStyle = '#f97316'; c.stroke();
      // Ball auf Bogen (quadratische Kurve: Start unten links → hoch → von oben in den Ring)
      const x0 = px + pw * 0.14, y0 = py + ph * 0.92, x2 = cx, y2 = cy + 26 * S, x1 = (x0 + x2) / 2 - 10 * S, y1 = py - ph * 0.55;
      const at = tt => { const u = 1 - tt; return [u * u * x0 + 2 * u * tt * x1 + tt * tt * x2, u * u * y0 + 2 * u * tt * y1 + tt * tt * y2]; };
      c.setLineDash([4 * S, 6 * S]); c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2 * S;
      c.beginPath(); for (let i = 0; i <= 24; i++) { const p = at(i / 24); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } c.stroke();
      c.setLineDash([]);
      const t = (this.st * 0.6) % 1, p = at(Math.min(1, t * 1.15)), dropY = t > 0.87 ? (t - 0.87) * 260 * S : 0;
      c.globalAlpha = t > 0.92 ? (1 - t) / 0.08 : 1;
      this.ballSprite(c, p[0], p[1] + dropY, 14 * S * (1 - Math.min(1, t * 1.15) * 0.35), t * 8);
      c.globalAlpha = 1;
      // Ring vorne nochmal drüber (Ball fällt durch)
      c.beginPath(); c.ellipse(cx, cy + 30 * S, 30 * S, 7 * S, 0, 0, Math.PI); c.lineWidth = 4 * S; c.strokeStyle = '#f97316'; c.stroke();
    }
  }

  // =================================================================== Registrierung
  VR.MiniGames = VR.MiniGames || {};
  VR.MiniGames.sentence = { id: 'sentence', name: 'Satz-Baumeister', icon: '🧱', desc: 'Bau englische Sätze aus Wort-Bausteinen.', minWords: 3, create: host => new SentenceGame(host) };
  VR.MiniGames.hoops = { id: 'hoops', name: 'Korbwurf', icon: '🏀', desc: 'Wirf den Ball in den Korb mit der richtigen Übersetzung.', minWords: 6, create: host => new HoopsGame(host) };
  // für Tests
  VR.MiniGames._skill = { tokenize, pickDecoys };
})();
