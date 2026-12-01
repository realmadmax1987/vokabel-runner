// Vokabel-Runner v3 – Bonus-Mini-Spiele (Action): rain (Wort-Regen), swipe (Blitz-Check), pop (Schießbude).
// Schnittstelle: DESIGN.md §10. Jedes Spiel zeichnet alles selbst und ruft am Ende genau einmal host.finish(...).
// Wörter kommen ausschließlich über host.quiz.next(...) (adaptiv: fällige/schwache Wörter, Verwechslungs-Ablenker),
// Ergebnisse gehen über host.record(word, ok, dir, info) – info = { chosenKey, hesitant, soft } (optional, für quiz.record).
'use strict';
(function () {
  const VR = window.VR;
  const U = VR.util;
  const TAU = Math.PI * 2;
  const F = (size, weight = 800) => weight + ' ' + Math.max(1, Math.round(size)) + 'px system-ui, "Segoe UI", Roboto, sans-serif';
  const sd = de => (typeof shortDe === 'function' ? shortDe(de) : String(de).split(/\s*;\s*/)[0]);
  const easeOutBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const easeOut = k => 1 - Math.pow(1 - k, 3);
  const easeInOut = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const clamp01 = k => (k < 0 ? 0 : k > 1 ? 1 : k);

  // ------------------------------------------------------------------ Text-Layout (mit Cache)
  const fitCache = new Map();
  function layoutText(c, text, maxW, maxH, maxLines, weight, maxSize) {
    text = String(text);
    const key = text + '\u0001' + (maxW | 0) + '|' + (maxH | 0) + '|' + maxLines + '|' + weight + '|' + (maxSize | 0);
    let r = fitCache.get(key);
    if (r) return r;
    if (fitCache.size > 600) fitCache.clear();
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
    if (!r) { // Notlösung: eine Zeile, auf Breite gestaucht
      c.font = F(10, weight); const w0 = c.measureText(text).width || 1;
      r = { size: Math.max(7, 10 * maxW / w0), rows: [text] };
    }
    fitCache.set(key, r);
    return r;
  }
  // Text zentriert um (x,y) in Box maxW×maxH
  function drawText(c, text, x, y, maxW, maxH, o = {}) {
    const L = layoutText(c, text, maxW, maxH, o.lines || 2, o.weight || 800, o.max || 44);
    c.font = F(L.size, o.weight || 800); c.textAlign = o.align || 'center'; c.textBaseline = 'middle';
    const n = L.rows.length, lh = L.size * 1.1;
    for (let i = 0; i < n; i++) {
      const yy = y + (i - (n - 1) / 2) * lh;
      if (o.stroke) { c.lineJoin = 'round'; c.lineWidth = o.strokeW || L.size * 0.22; c.strokeStyle = o.stroke; c.strokeText(L.rows[i], x, yy); }
      c.fillStyle = o.color || '#fff'; c.fillText(L.rows[i], x, yy);
    }
    return L.size;
  }
  // Lösungspaar „✓ en = de“: passt es nicht groß in eine Zeile, Englisch und Deutsch untereinander
  function drawPair(c, w, x, y, maxW, maxH, color, max) {
    const one = '✓ ' + w.en + ' = ' + sd(w.de);
    const L = layoutText(c, one, maxW, maxH / 2, 1, 900, max);
    if (L.size >= max * 0.78) return drawText(c, one, x, y, maxW, maxH / 2, { color, weight: 900, max, lines: 1 });
    drawText(c, '✓ ' + w.en, x, y - maxH * 0.24, maxW, maxH * 0.48, { color, weight: 900, max, lines: 1 });
    return drawText(c, '= ' + sd(w.de), x, y + maxH * 0.26, maxW, maxH * 0.48, { color, weight: 800, max: max * 0.9, lines: 1 });
  }
  // Aufgaben-Zeile: Sätze und Wendungen heißen „Übersetzung“, nicht „Wort“
  function askLabel(verb, q) {
    const en = q.dir === 'de-en', k = VR.Quiz && VR.Quiz.kind ? VR.Quiz.kind(q.word) : 'word';
    if (k === 'sentence' || k === 'phrase') return verb + ' die ' + (en ? 'englische' : 'deutsche') + ' Übersetzung von';
    return verb + ' das ' + (en ? 'englische' : 'deutsche') + ' Wort für';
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
  function checkPath(c, x, y, s) { c.beginPath(); c.moveTo(x - s * 0.5, y); c.lineTo(x - s * 0.12, y + s * 0.38); c.lineTo(x + s * 0.55, y - s * 0.42); }
  function crossPath(c, x, y, s) { c.beginPath(); c.moveTo(x - s * 0.4, y - s * 0.4); c.lineTo(x + s * 0.4, y + s * 0.4); c.moveTo(x + s * 0.4, y - s * 0.4); c.lineTo(x - s * 0.4, y + s * 0.4); }
  function shadowBox(c, x, y, w, h, r, fill, sh, shY) {
    c.save(); c.shadowColor = sh || 'rgba(0,0,0,0.28)'; c.shadowBlur = Math.max(4, h * 0.12); c.shadowOffsetY = shY != null ? shY : h * 0.05;
    U.rr(c, x, y, w, h, r); c.fillStyle = fill; c.fill(); c.restore();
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
      if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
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

  // ------------------------------------------------------------------ Basis für alle drei Spiele
  class MiniBase {
    constructor(host, def) {
      this.host = host; this.def = def; this.fx = new Fx();
      this.state = 'init'; this.T = 0; this.st = 0; this.timeLeft = def.dur;
      this.score = 0; this.shown = 0; this.correct = 0; this.wrong = 0; this.streak = 0; this.bestStreak = 0;
      this.missed = []; this.finished = false; this.shake = 0; this.flashA = 0; this.flashCol = '#fff'; this.lastTick = 99;
      this.asked = 0; this.endInfo = null;
    }
    get W() { return this.host.W || (this.host.canvas && this.host.canvas.clientWidth) || 400; }
    get H() { return this.host.H || (this.host.canvas && this.host.canvas.clientHeight) || 760; }
    get S() { return U.clamp(Math.min(this.W / 400, this.H / 760), 0.72, 1.9); }
    get top() { return 12 * this.S + (this.host.safeTop || 0); }
    get hudBottom() { return this.top + 34 * this.S + 10 * this.S + 16 * this.S; }

    sfx(n) { try { if (this.host.sfx) this.host.sfx(n); } catch (e) { /* Ton ist optional */ } }
    speak(en) { try { if (this.host.speak && en) this.host.speak(en); } catch (e) { /* Sprache ist optional */ } }
    ask(n, opts) {
      const quiz = this.host.quiz; if (!quiz) return null;
      let q = null;
      try { q = quiz.next(n, opts); } catch (e) { console.warn('Mini-Spiel: quiz.next fehlgeschlagen', e); return null; }
      if (!q || !q.opts || q.opts.length < 2) return null;
      this.asked++;
      return q;
    }
    // Ergebnis melden: ok, info = { chosenKey, hesitant, soft }
    rec(q, ok, info = {}) {
      if (ok) { this.correct++; } else {
        this.wrong++;
        if (!this.missed.some(w => w.key === q.word.key)) this.missed.push(q.word);
      }
      try { if (this.host.record) this.host.record(q.word, ok, q.dir, info); } catch (e) { console.warn('Mini-Spiel: record fehlgeschlagen', e); }
    }
    hit(points, x, y) {
      this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.score += points;
      if (x != null) this.fx.text(x, y, '+' + points, '#86efac', 30 * this.S);
    }
    miss() { this.streak = 0; this.shake = 0.35; }
    flash(col, a = 0.35) { this.flashCol = col; this.flashA = a; }
    pairText(w) { return w.en + ' = ' + sd(w.de); }

    // ---- Schnittstelle ----
    start() {
      if (this.state !== 'init') return;
      this.state = 'intro'; this.st = 0; this.T = 0;
      if (this.init) this.init();
      this.sfx('swoosh');
    }
    update(dt) {
      if (!(dt > 0) || this.state === 'init' || this.state === 'stopped' || this.state === 'done') return;
      if (dt > 1) dt /= 1000;               // falls der Host Millisekunden liefert
      dt = Math.min(dt, 0.05);
      this.T += dt; this.st += dt;
      if (this.state === 'intro') { if (this.st > 12) this.toCount(); }   // Anleitung wartet aufs Antippen (Sicherheits-Zeitlimit 12 s)
      else if (this.state === 'count') {
        const n = Math.floor(this.st / 0.8);
        if (n !== this._cn) { this._cn = n; if (n < 3) this.sfx('countdown'); }
        if (this.st >= 2.4) { this.state = 'play'; this.st = 0; this.sfx('ding'); if (this.begin) this.begin(); }
      } else if (this.state === 'play') {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        const sec = Math.ceil(this.timeLeft);
        if (sec <= 5 && sec !== this.lastTick && sec > 0) { this.lastTick = sec; this.sfx('tick'); }
        if (this.play) this.play(dt);
        if (this.timeLeft <= 0) this.toEnd();
      } else if (this.state === 'end') {
        if (this.endAnim) this.endAnim(dt);
        const nStars = this.endInfo.stars;
        for (let i = 0; i < 3; i++) if (i < nStars && !this.endInfo.starSfx[i] && this.st > 0.9 + i * 0.35) { this.endInfo.starSfx[i] = true; this.sfx('star'); }
        if (this.st > 7) this.doFinish();
      }
      if (this.state !== 'play' && this.state !== 'end' && this.idle) this.idle(dt);
      this.fx.update(dt);
      this.shown += (this.score - this.shown) * Math.min(1, dt * 8);
      if (Math.abs(this.score - this.shown) < 0.5) this.shown = this.score;
      this.shake = Math.max(0, this.shake - dt); this.flashA = Math.max(0, this.flashA - dt * 1.4);
    }
    toCount() { this.state = 'count'; this.st = 0; this._cn = -1; }
    toEnd() {
      if (this.state !== 'play') return;
      this.state = 'end'; this.st = 0;
      const tot = this.correct + this.wrong, acc = tot ? this.correct / tot : 0;
      const stars = this.correct === 0 ? 0 : acc >= 0.85 && this.correct >= 6 ? 3 : acc >= 0.6 && this.correct >= 3 ? 2 : 1;
      const coins = Math.max(0, this.correct * 4 + this.bestStreak * 2);
      const title = !tot ? 'Zeit um!' : acc >= 0.85 ? 'Spitzenklasse!' : acc >= 0.6 ? 'Gut gemacht!' : 'Gut gekämpft!';
      this.endInfo = { stars, coins, title, acc, starSfx: [] };
      this.shown = this.score;
      this.sfx('finish');
      const W = this.W;
      for (let i = 0; i < 4; i++) this.fx.burst(W * (0.15 + i * 0.23), -10, { n: 16, colors: ['#f472b6', '#facc15', '#60a5fa', '#4ade80', '#fb923c'], shape: 'rect', speed: 200, grav: 260, life: 2.4, size: 6, dir: Math.PI / 2, spread: 1.8 });
      if (this.onEnd) this.onEnd();
    }
    doFinish() {
      if (this.finished) return;
      this.finished = true; this.state = 'done';
      try { this.host.finish({ score: Math.round(this.score), coins: this.endInfo ? this.endInfo.coins : 0, correct: this.correct, wrong: this.wrong }); }
      catch (e) { console.warn('Mini-Spiel: finish fehlgeschlagen', e); }
    }
    stop() { if (this.state !== 'done') this.state = 'stopped'; }
    pointerDown(x, y) {
      if (this.state === 'intro') { if (this.st > 0.5) this.toCount(); return; }
      if (this.state === 'end') { if (this.st > 1.6) { this.sfx('click'); this.doFinish(); } return; }
      if (this.state === 'play' && this.down) this.down(x, y);
    }
    pointerMove(x, y) { if (this.state === 'play' && this.move) this.move(x, y); }
    pointerUp(x, y) { if (this.state === 'play' && this.up) this.up(x, y); }

    draw(c) {
      const W = this.W, H = this.H;
      c.save();
      c.textBaseline = 'middle';
      if (this.shake > 0) { const k = this.shake * 18 * this.S; c.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 0.6); }
      this.drawBg(c);
      if (this.state !== 'init') this.drawGame(c);
      this.fx.draw(c);
      if (this.flashA > 0) { c.globalAlpha = this.flashA; c.fillStyle = this.flashCol; c.fillRect(-20, -20, W + 40, H + 40); c.globalAlpha = 1; }
      this.drawHud(c);
      if (this.state === 'intro') this.drawIntro(c);
      else if (this.state === 'count') this.drawCount(c);
      else if (this.state === 'play' && this.st < 0.55) this.drawLos(c);
      else if (this.state === 'end' || this.state === 'done') this.drawEnd(c);
      c.restore();
    }

    // ---- HUD: Titel, Punkte, Zeitbalken, Serie ----
    drawHud(c) {
      const S = this.S, W = this.W, pad = 12 * S, top = this.top, ph = 34 * S, d = this.def;
      c.font = F(15 * S, 800); const tw = c.measureText(d.title).width;
      const pw = tw + ph + 16 * S;
      U.rr(c, pad, top, pw, ph, ph / 2); c.fillStyle = 'rgba(12,18,40,0.62)'; c.fill();
      c.beginPath(); c.arc(pad + ph / 2, top + ph / 2, ph / 2 - 3 * S, 0, TAU); c.fillStyle = d.color; c.fill();
      c.font = F(16 * S, 400); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(d.icon, pad + ph / 2, top + ph / 2 + 1 * S);
      label(c, d.title, pad + ph + 6 * S, top + ph / 2 + 0.5 * S, 15 * S, '#fff', { align: 'left' });
      // Punkte
      const txt = Math.round(this.shown).toLocaleString('de-DE');
      c.font = F(18 * S, 900); const sw = Math.max(c.measureText(txt).width, 20 * S) + ph + 18 * S;
      U.rr(c, W - pad - sw, top, sw, ph, ph / 2); c.fillStyle = 'rgba(12,18,40,0.62)'; c.fill();
      const bump = this.score - this.shown > 1 ? 1.12 : 1;
      drawStar(c, W - pad - sw + ph / 2, top + ph / 2, 11 * S * bump, '#facc15', '#b45309', 1.6 * S);
      label(c, txt, W - pad - 10 * S, top + ph / 2 + 1 * S, 18 * S * bump, '#fff', { align: 'right', weight: 900 });
      // Zeitbalken
      const by = top + ph + 10 * S, bw = W - 2 * pad, bh = 16 * S, frac = this.timeLeft / this.def.dur;
      U.rr(c, pad, by, bw, bh, bh / 2); c.fillStyle = 'rgba(12,18,40,0.5)'; c.fill();
      const low = frac < 0.25, col = frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#facc15' : '#f87171';
      if (frac > 0.001) {
        const fw = Math.max(bh, (bw - 4 * S) * frac);
        U.rr(c, pad + 2 * S, by + 2 * S, fw, bh - 4 * S, (bh - 4 * S) / 2); c.fillStyle = col; c.fill();
        U.rr(c, pad + 2 * S + 3 * S, by + 3.5 * S, Math.max(0, fw - 6 * S), (bh - 4 * S) * 0.32, 2 * S); c.fillStyle = 'rgba(255,255,255,0.45)'; c.fill();
      }
      const pulse = low && this.state === 'play' ? 1 + Math.sin(this.T * 12) * 0.08 : 1;
      label(c, Math.ceil(this.timeLeft) + ' s', W / 2, by + bh / 2 + 0.5 * S, 11.5 * S * pulse, '#fff', { stroke: 'rgba(0,0,0,0.55)', strokeW: 3 * S, weight: 900 });
      // Serie
      if (this.streak >= 2 && this.state === 'play') {
        const sy = by + bh + 8 * S, txt2 = 'Serie ' + this.streak + (this.mult && this.mult() > 1 ? '  ×' + this.mult() : '');
        c.font = F(13 * S, 900); const w2 = c.measureText(txt2).width + 34 * S;
        U.rr(c, pad, sy, w2, 24 * S, 12 * S); c.fillStyle = 'rgba(234,88,12,0.9)'; c.fill();
        this.drawFlame(c, pad + 13 * S, sy + 12 * S, 8 * S);
        label(c, txt2, pad + 24 * S, sy + 12.5 * S, 13 * S, '#fff', { align: 'left', weight: 900 });
      }
    }
    drawFlame(c, x, y, r) {
      const f = 1 + Math.sin(this.T * 18) * 0.08;
      c.beginPath(); c.moveTo(x, y - r * 1.25 * f); c.quadraticCurveTo(x + r, y - r * 0.2, x + r * 0.7, y + r * 0.5);
      c.quadraticCurveTo(x, y + r * 1.1, x - r * 0.7, y + r * 0.5); c.quadraticCurveTo(x - r, y - r * 0.2, x, y - r * 1.25 * f);
      c.fillStyle = '#fde047'; c.fill();
      c.beginPath(); c.ellipse(x, y + r * 0.35, r * 0.35, r * 0.5, 0, 0, TAU); c.fillStyle = '#fff7ed'; c.fill();
    }
    dim(c, a) { c.fillStyle = 'rgba(8,12,32,' + a + ')'; c.fillRect(-20, -20, this.W + 40, this.H + 40); }

    drawIntro(c) {
      const S = this.S, W = this.W, H = this.H, d = this.def;
      const k = easeOutBack(clamp01(this.st / 0.45)), out = 0;
      this.dim(c, 0.55 * (1 - out));
      const nHow = d.how.length, ph = (206 + nHow * 36 + 70) * S;
      const pw = Math.min(W - 40 * S, 350 * S), px = (W - pw) / 2, py = U.clamp(H * 0.5 - ph / 2, this.top + 8 * S, Math.max(this.top + 8 * S, H - ph - 12 * S));
      c.save(); c.translate(W / 2, py + ph / 2); c.scale(k * (1 - out * 0.3), k * (1 - out * 0.3)); c.globalAlpha = 1 - out; c.translate(-W / 2, -(py + ph / 2));
      shadowBox(c, px, py, pw, ph, 26 * S, '#fffdf7', 'rgba(0,0,0,0.4)');
      U.rr(c, px, py, pw, 96 * S, 26 * S); c.save(); c.clip(); c.fillStyle = d.color; c.fillRect(px, py, pw, 96 * S);
      c.globalAlpha = 0.15; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(px + pw * (i / 7), py + 96 * S, 30 * S, 0, TAU); c.fillStyle = '#fff'; c.fill(); }
      c.restore();
      c.globalAlpha = 1 - out;
      c.font = F(46 * S, 400); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      c.fillText(d.icon, W / 2, py + 50 * S + Math.sin(this.T * 4) * 3 * S);
      label(c, 'Bonus-Spiel', W / 2, py + 118 * S, 13 * S, '#94a3b8', { weight: 800 });
      label(c, d.title, W / 2, py + 146 * S, 32 * S, '#0f172a', { weight: 900 });
      for (let i = 0; i < d.how.length; i++) drawText(c, d.how[i], W / 2, py + 190 * S + i * 36 * S, pw - 40 * S, 34 * S, { color: '#334155', weight: 700, max: 17 * S, lines: 2 });
      // Start-Knopf: sanft pulsierend in der Spielfarbe
      const pulse = 1 + Math.sin(this.T * 5) * 0.045, bw = Math.min(pw - 50 * S, 250 * S), bh = 52 * S, by = py + ph - 46 * S;
      c.save(); c.translate(W / 2, by); c.scale(pulse, pulse);
      shadowBox(c, -bw / 2, -bh / 2, bw, bh, bh / 2, d.color, 'rgba(0,0,0,0.3)');
      label(c, 'Tippen zum Starten ▶', 0, 1 * S, 19 * S, '#fff', { stroke: d.dark || 'rgba(0,0,0,0.35)', strokeW: 4 * S, weight: 900 });
      c.restore();
      c.restore(); c.globalAlpha = 1;
    }
    drawCount(c) {
      const S = this.S, W = this.W, H = this.H, n = 3 - Math.floor(this.st / 0.8), f = (this.st % 0.8) / 0.8;
      this.dim(c, 0.3);
      const k = easeOutBack(clamp01(f / 0.35)), a = f > 0.8 ? (1 - f) / 0.2 : 1;
      const cx = W / 2, cy = H * 0.48, R = 70 * S;
      c.globalAlpha = a;
      c.beginPath(); c.arc(cx, cy, R * k, 0, TAU); c.fillStyle = 'rgba(20,16,60,0.75)'; c.fill();   // dunkle Scheibe: Zahl auf jedem Hintergrund lesbar
      c.beginPath(); c.arc(cx, cy, R * k, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - f)); c.lineWidth = 8 * S; c.strokeStyle = this.def.color; c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt';
      label(c, String(Math.max(1, n)), cx, cy + 4 * S, 96 * S * k, '#fff', { stroke: this.def.dark || '#1e293b', strokeW: 12 * S, weight: 900 });
      c.globalAlpha = 1;
      label(c, 'Mach dich bereit …', cx, cy + R + 36 * S, 18 * S, '#fff', { stroke: 'rgba(0,0,0,0.5)', strokeW: 5 * S });
    }
    drawLos(c) {
      const S = this.S, k = this.st / 0.55, sc = easeOutBack(clamp01(k / 0.4)) * (1 + k * 0.3);
      c.globalAlpha = 1 - clamp01((k - 0.5) / 0.5);
      label(c, 'Los!', this.W / 2, this.H * 0.48, 90 * S * sc, '#fff', { stroke: this.def.color, strokeW: 14 * S, weight: 900 });
      c.globalAlpha = 1;
    }
    drawEnd(c) {
      const S = this.S, W = this.W, H = this.H, e = this.endInfo; if (!e) return;
      const t = this.st;
      this.dim(c, 0.55 * clamp01(t / 0.4));
      const pw = Math.min(W - 32 * S, 360 * S), hasMiss = this.missed.length > 0;
      const nMiss = Math.min(3, this.missed.length);
      const ph = (338 + (hasMiss ? 34 + nMiss * 30 : 0)) * S, px = (W - pw) / 2;
      const py = Math.max(this.top + 8 * S, H * 0.5 - ph / 2) + (1 - easeOutBack(clamp01(t / 0.6))) * H * 0.6;
      shadowBox(c, px, py, pw, ph, 28 * S, '#fffdf7', 'rgba(0,0,0,0.45)');
      // Kopf
      U.rr(c, px, py, pw, 78 * S, 28 * S); c.save(); c.clip(); c.fillStyle = this.def.color; c.fillRect(px, py, pw, 78 * S); c.restore();
      label(c, e.title, W / 2, py + 40 * S, 30 * S, '#fff', { stroke: this.def.dark || '#1e293b', strokeW: 6 * S, weight: 900 });
      // Sterne
      for (let i = 0; i < 3; i++) {
        const sx = W / 2 + (i - 1) * 64 * S, sy = py + 120 * S - (i === 1 ? 10 * S : 0);
        const kt = clamp01((t - 0.9 - i * 0.35) / 0.35), on = i < e.stars;
        drawStar(c, sx, sy, 27 * S, '#e2e8f0', '#cbd5e1', 3 * S);
        if (on && kt > 0) {
          const sc = easeOutBack(kt);
          c.save(); c.translate(sx, sy); c.scale(sc, sc); c.rotate((1 - kt) * 1.2);
          drawStar(c, 0, 0, 27 * S, '#facc15', '#b45309', 3 * S);
          c.beginPath(); c.ellipse(-7 * S, -9 * S, 6 * S, 3.5 * S, -0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.75)'; c.fill();
          c.restore();
          if (kt < 1 && !e['b' + i] && kt > 0.5) { e['b' + i] = true; this.fx.burst(sx, sy, { n: 12, colors: ['#fde047', '#fff'], shape: 'star', speed: 180, grav: 200, size: 5 }); }
        }
      }
      // Punkte (zählt hoch)
      const shownScore = Math.round(this.score * easeOut(clamp01((t - 0.4) / 1.2)));
      label(c, shownScore.toLocaleString('de-DE'), W / 2, py + 186 * S, 40 * S, '#0f172a', { weight: 900 });
      label(c, 'Punkte', W / 2, py + 214 * S, 13 * S, '#64748b', { weight: 700 });
      // Werte
      const cols = [['richtig', String(this.correct), '#16a34a'], ['daneben', String(this.wrong), '#dc2626'], ['beste Serie', String(this.bestStreak), '#ea580c']];
      const cw = (pw - 40 * S) / 3;
      for (let i = 0; i < 3; i++) {
        const cx = px + 20 * S + cw * (i + 0.5), cy = py + 252 * S;
        U.rr(c, cx - cw / 2 + 4 * S, cy - 22 * S, cw - 8 * S, 46 * S, 12 * S); c.fillStyle = '#f1f5f9'; c.fill();
        label(c, cols[i][1], cx, cy - 6 * S, 20 * S, cols[i][2], { weight: 900 });
        label(c, cols[i][0], cx, cy + 13 * S, 11 * S, '#64748b', { weight: 700 });
      }
      // Münzen
      const coinY = py + 302 * S, ck = clamp01((t - 1.6) / 0.4);
      if (ck > 0) {
        const sc = easeOutBack(ck);
        c.save(); c.translate(W / 2, coinY); c.scale(sc, sc);
        U.rr(c, -62 * S, -18 * S, 124 * S, 36 * S, 18 * S); c.fillStyle = '#fef3c7'; c.fill();
        drawCoin(c, -36 * S, 0, 12 * S);
        label(c, '+' + e.coins, 8 * S, 1 * S, 20 * S, '#92400e', { weight: 900 });
        c.restore();
      }
      // Merk-dir-Liste
      if (hasMiss) {
        const my = py + 338 * S;
        label(c, 'Merk dir:', px + 22 * S, my + 4 * S, 14 * S, '#475569', { align: 'left', weight: 900 });
        for (let i = 0; i < nMiss; i++) {
          const w = this.missed[this.missed.length - 1 - i], yy = my + 30 * S + i * 30 * S;
          U.rr(c, px + 18 * S, yy - 13 * S, pw - 36 * S, 26 * S, 9 * S); c.fillStyle = '#fff1f2'; c.fill();
          drawText(c, w.en + '  =  ' + sd(w.de), W / 2, yy, pw - 52 * S, 22 * S, { color: '#9f1239', weight: 800, max: 15 * S, lines: 1 });
        }
      }
      if (t > 1.6) {
        c.globalAlpha = 0.6 + Math.sin(t * 5) * 0.4;
        label(c, 'Tippen zum Weiter', W / 2, py + ph + 26 * S, 15 * S, '#fff', { stroke: 'rgba(0,0,0,0.5)', strokeW: 4 * S });
        c.globalAlpha = 1;
      }
    }
    // „Neues Wort!“-Karte (erst zeigen, dann abfragen)
    drawNewWord(c, q, k, cy) {
      const S = this.S, W = this.W;
      const a = clamp01(k / 0.15) * (k > 0.85 ? (1 - k) / 0.15 : 1), sc = easeOutBack(clamp01(k / 0.2));
      const pw = Math.min(W - 48 * S, 330 * S), ph = 128 * S;
      c.save(); c.globalAlpha = a; c.translate(W / 2, cy); c.scale(sc, sc);
      shadowBox(c, -pw / 2, -ph / 2, pw, ph, 22 * S, '#ffffff', 'rgba(0,0,0,0.35)');
      U.rr(c, -pw / 2, -ph / 2, pw, ph, 22 * S); c.lineWidth = 4 * S; c.strokeStyle = '#a855f7'; c.stroke();
      U.rr(c, -56 * S, -ph / 2 - 14 * S, 112 * S, 28 * S, 14 * S); c.fillStyle = '#a855f7'; c.fill();
      label(c, '✨ Neues Wort', 0, -ph / 2, 13 * S, '#fff', { weight: 900 });
      drawText(c, q.word.en, 0, -16 * S, pw - 36 * S, 44 * S, { color: '#1e3a8a', weight: 900, max: 32 * S });
      drawText(c, '= ' + sd(q.word.de), 0, 32 * S, pw - 36 * S, 34 * S, { color: '#334155', weight: 800, max: 24 * S });
      c.restore(); c.globalAlpha = 1;
    }
  }

  // =================================================================== 1) WORT-REGEN
  class Rain extends MiniBase {
    constructor(host) {
      super(host, { id: 'rain', title: 'Wort-Regen', icon: '🌧️', color: '#2563eb', dark: '#1e3a8a', dur: 40,
        how: ['Zieh den Korb nach links und rechts.', 'Fang die richtige Übersetzung – die falschen lässt du fallen!'] });
      this.drops = []; this.q = null; this.phase = 'idle'; this.pt = 0; this.speedK = 1; this.bx = 0; this.btx = 0; this.bvx = 0;
      this.col = 1; this.enterT = 0; this.mood = 'idle'; this.moodT = 0; this.squash = 0; this.drag = false; this.round = 0;
      this.feedback = null; this.cloudPuff = [0, 0, 0];
      this.streaks = []; for (let i = 0; i < 70; i++) this.streaks.push({ x: Math.random(), y: Math.random(), l: 0.5 + Math.random(), v: 0.7 + Math.random() * 0.6 });
      this.flowers = []; const r = U.seeded(7); for (let i = 0; i < 16; i++) this.flowers.push({ x: r(), y: r(), c: ['#f472b6', '#fde047', '#fff', '#c084fc'][i % 4], s: 0.7 + r() * 0.6 });
    }
    lay() {
      const S = this.S, W = this.W, H = this.H, cw = W / 3;
      const askY = this.hudBottom + 16 * S, askH = 96 * S;
      return { S, W, H, cw, colX: [cw * 0.5, cw * 1.5, cw * 2.5], askY, askH, cloudY: askY + askH + 70 * S,
        groundY: H - 96 * S, catchY: H - 96 * S - 82 * S, dw: cw - 14 * S, dh: 62 * S };
    }
    init() { const L = this.lay(); this.bx = this.btx = L.colX[1]; }
    mult() { return this.streak >= 9 ? 3 : this.streak >= 4 ? 2 : 1; }
    begin() { this.phase = 'wait'; this.pt = 0.15; }
    colOf(x) { const L = this.lay(); const i = U.clamp(Math.floor(x / L.cw), 0, 2); return Math.abs(x - L.colX[i]) < L.cw * 0.42 ? i : -1; }
    newQ() {
      const q = this.ask(3, { maxLen: 18 });
      if (!q) { this.phase = 'wait'; this.pt = 1; return; }
      this.q = q; this.round++; this.qT = 0; this.wrongTry = false;
      if (q.isNew) { this.phase = 'new'; this.pt = 2.2; this.speak(q.word.en); this.sfx('ding'); }
      else { if (q.dir === 'en-de') this.speak(q.word.en); this.spawn(); }
    }
    spawn() {
      const L = this.lay(), q = this.q;
      this.phase = 'fall'; this.drops = [];
      const cols = U.shuffle([0, 1, 2]);
      const readT = Math.min(1.2, (q.ask.length + q.opts.reduce((a, o) => a + o.text.length, 0)) * 0.022);
      const dur = (3.3 + readT) / this.speedK;
      q.opts.forEach((o, i) => {
        const col = cols[i % 3];
        this.drops.push({ o, col, x: L.colX[col], y: L.cloudY, delay: i === 0 ? 0 : Math.random() * 0.35, t: 0, dur: dur * (0.96 + Math.random() * 0.08),
          st: 'fall', k: 0, wob: Math.random() * TAU, a: 1 });
        this.cloudPuff[col] = 0.4;
      });
      this.sfx('swish');
    }
    play(dt) {
      const L = this.lay();
      // Korb folgt dem Finger
      const prev = this.bx;
      this.bx += (this.btx - this.bx) * Math.min(1, dt * 16);
      this.bvx = (this.bx - prev) / Math.max(dt, 1e-3);
      const c = this.colOf(this.bx);
      if (c !== this.col) { this.col = c; this.enterT = this.T; }
      this.squash = Math.max(0, this.squash - dt * 3); this.moodT -= dt; if (this.moodT <= 0) this.mood = 'idle';
      for (let i = 0; i < 3; i++) this.cloudPuff[i] = Math.max(0, this.cloudPuff[i] - dt);
      if (this.feedback) { this.feedback.t += dt; if (this.feedback.t > this.feedback.life) this.feedback = null; }
      if (this.phase === 'wait') { this.pt -= dt; if (this.pt <= 0) this.newQ(); }
      else if (this.phase === 'new') { this.pt -= dt; if (this.pt <= 0) this.spawn(); }
      else if (this.phase === 'fall' || this.phase === 'after') {
        this.qT += dt;
        let alive = 0;
        for (const d of this.drops) {
          if (d.st === 'fall') {
            d.t += dt; alive++;
            const p = clamp01((d.t - d.delay) / d.dur);
            d.k = p;
            d.y = L.cloudY + (L.catchY - L.cloudY) * (p * 0.8 + p * p * 0.2);
            if (this.phase === 'fall' && p >= 1) this.reach(d, L);
            else if (this.phase === 'after' && p >= 1) d.st = 'fade';
          } else if (d.st === 'drop') {         // daneben → fällt weiter in die Pfütze
            d.vy = (d.vy || 160) + 900 * dt; d.y += d.vy * dt; alive++;
            if (d.y > L.groundY - 4 * L.S) { d.st = 'gone'; this.fx.ring(d.x, L.groundY + 14 * L.S, 'rgba(219,234,254,0.9)', 44 * L.S, { flat: 0.28, life: 0.6 }); this.fx.burst(d.x, L.groundY, { n: 8, colors: ['#bfdbfe', '#e0f2fe'], speed: 160, grav: 700, size: 3.5, dir: -Math.PI / 2, spread: 1.6, life: 0.5 }); }
          } else if (d.st === 'in') { d.a -= dt * 4; d.y += (L.catchY + 26 * L.S - d.y) * Math.min(1, dt * 14); d.x += (this.bx - d.x) * Math.min(1, dt * 14); if (d.a <= 0) d.st = 'gone'; else alive++; }
          else if (d.st === 'fade') { d.a -= dt * 3; if (d.a <= 0) d.st = 'gone'; else alive++; }
        }
        if (this.phase === 'after') { this.pt -= dt; if (this.pt <= 0 && alive === 0) { this.drops = []; this.phase = 'wait'; this.pt = 0.1; } }
      }
    }
    reach(d, L) {
      const q = this.q, S = L.S;
      if (this.colOf(this.bx) === d.col) {
        d.st = 'in';
        if (d.o.ok) {
          const hes = q.isNew || this.T - this.enterT < 0.45;
          this.rec(q, true, { hesitant: hes });
          const pts = (100 + Math.round((1 - clamp01(this.qT / 8)) * 50)) * this.mult();
          this.hit(pts, this.bx, L.catchY - 40 * S);
          if (this.mult() > 1 && this.streak % 5 === 0) this.sfx('combo');
          this.sfx('right'); this.speak(q.word.en);
          this.mood = 'happy'; this.moodT = 0.9; this.squash = 1;
          this.fx.burst(this.bx, L.catchY, { n: 18, colors: ['#fde047', '#fff', '#86efac'], shape: 'star', speed: 260, size: 6, up: 120 });
          this.fx.ring(this.bx, L.catchY, '#fde047', 70 * S);
          this.speedK = Math.min(1.45, this.speedK + 0.05);
          this.endRound(0.55);
        } else {
          this.rec(q, false, { chosenKey: d.o.key });
          this.badFeedback('Das war „' + d.o.text + '“', L);
          this.mood = 'sad'; this.moodT = 1.4; this.squash = 0.7;
          this.fx.burst(this.bx, L.catchY, { n: 14, colors: ['#93c5fd', '#e0f2fe', '#60a5fa'], speed: 240, size: 5, up: 80 });
          this.endRound(1.5);
        }
      } else {
        d.st = 'drop'; d.vy = 200;
        if (d.o.ok) {   // richtige Antwort verpasst → zählt als (weicher) Fehler
          this.rec(q, false, { soft: true });
          this.badFeedback('Verpasst!', L);
          this.mood = 'sad'; this.moodT = 1.2;
          this.endRound(1.5);
        }
      }
    }
    badFeedback(head, L) {
      const q = this.q;
      this.miss(); this.sfx('wrong'); this.flash('#ef4444', 0.18);
      this.speedK = Math.max(0.85, this.speedK - 0.1);
      this.feedback = { head, w: q.word, t: 0, life: 1.6 };
      this.speak(q.word.en);
    }
    endRound(wait) {
      this.phase = 'after'; this.pt = wait;
      for (const d of this.drops) if (d.st === 'fall') d.st = 'fade';
    }
    down(x) { this.drag = true; this.btx = U.clamp(x, this.lay().cw * 0.35, this.W - this.lay().cw * 0.35); }
    move(x) { if (this.drag) this.btx = U.clamp(x, this.lay().cw * 0.35, this.W - this.lay().cw * 0.35); }
    up() {
      this.drag = false;
      const L = this.lay(), i = U.clamp(Math.floor(this.btx / L.cw), 0, 2); this.btx = L.colX[i];   // einrasten
    }
    idle(dt) { for (let i = 0; i < 3; i++) this.cloudPuff[i] = Math.max(0, this.cloudPuff[i] - dt); }
    onEnd() { this.feedback = null; for (const d of this.drops) if (d.st !== 'gone') d.st = 'fade'; }
    endAnim(dt) { for (const d of this.drops) if (d.st === 'fade') { d.a -= dt * 3; if (d.a <= 0) d.st = 'gone'; } }

    // ---- Zeichnen ----
    drawBg(c) {
      const L = this.lay(), { W, H, S } = L;
      if (!this.bgG || this.bgG.H !== H) {
        const g = c.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#36508f'); g.addColorStop(0.45, '#6f95d8'); g.addColorStop(0.8, '#a9d4f2'); g.addColorStop(1, '#cfeaf7');
        this.bgG = { g, H };
      }
      c.fillStyle = this.bgG.g; c.fillRect(0, 0, W, H);
      // Regenbogen-Schimmer
      c.save(); c.globalAlpha = 0.16; c.lineWidth = 10 * S;
      ['#f87171', '#fbbf24', '#4ade80', '#60a5fa', '#a78bfa'].forEach((col, i) => { c.beginPath(); c.arc(W * 0.85, L.groundY + 40 * S, W * 0.75 - i * 10 * S, Math.PI * 1.05, Math.PI * 1.55); c.strokeStyle = col; c.stroke(); });
      c.restore();
      // Hügel
      const hill = (yb, amp, col, ph) => {
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= W + 10; x += 10) c.lineTo(x, yb - Math.sin(x / W * 3.1 + ph) * amp - Math.sin(x / W * 7.3 + ph * 2) * amp * 0.25);
        c.lineTo(W, H); c.closePath(); c.fillStyle = col; c.fill();
      };
      hill(L.groundY - 70 * S, 26 * S, '#7cc59a', 0.6);
      // kleine Bäume
      for (let i = 0; i < 6; i++) {
        const x = W * (0.08 + i * 0.17), yb = L.groundY - 70 * S - Math.sin(x / W * 3.1 + 0.6) * 26 * S - Math.sin(x / W * 7.3 + 1.2) * 6.5 * S;
        c.fillStyle = '#5b8c62'; c.fillRect(x - 1.5 * S, yb - 10 * S, 3 * S, 12 * S);
        c.beginPath(); c.arc(x, yb - 16 * S, 9 * S, 0, TAU); c.fillStyle = '#4f9a63'; c.fill();
      }
      hill(L.groundY - 30 * S, 18 * S, '#5fb57a', 2.1);
      // Boden/Wiese
      if (!this.grG || this.grG.H !== H) { const g = c.createLinearGradient(0, L.groundY, 0, H); g.addColorStop(0, '#5cc15e'); g.addColorStop(1, '#2f8a40'); this.grG = { g, H }; }
      c.fillStyle = this.grG.g; c.fillRect(0, L.groundY, W, H - L.groundY);
      c.fillStyle = '#7ed67a'; c.fillRect(0, L.groundY, W, 4 * S);
      // Pfützen unter den Spalten
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.ellipse(L.colX[i], L.groundY + 16 * S, L.cw * 0.36, 9 * S, 0, 0, TAU); c.fillStyle = 'rgba(147,197,253,0.65)'; c.fill();
        c.beginPath(); c.ellipse(L.colX[i] - 10 * S, L.groundY + 14 * S, L.cw * 0.14, 3 * S, 0, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.45)'; c.fill();
      }
      // Grasbüschel + Blumen
      c.fillStyle = '#3f9d4c';
      for (let i = 0; i < 18; i++) {
        const x = (i * 97.3 + 23) % W, y = L.groundY + 38 * S + ((i * 37) % 46) * S, sway = Math.sin(this.T * 1.6 + i) * 1.5 * S;
        c.beginPath();
        for (const [dx, h, lean] of [[-5, 10, -5], [0, 14, 1], [5, 11, 6]]) {
          c.moveTo(x + (dx - 2.2) * S, y); c.quadraticCurveTo(x + dx * S, y - h * 0.6 * S, x + (dx + lean) * S + sway, y - h * S); c.quadraticCurveTo(x + (dx + 0.6) * S, y - h * 0.5 * S, x + (dx + 2.2) * S, y);
        }
        c.fill();
      }
      for (const f of this.flowers) {
        const x = f.x * W, y = L.groundY + 30 * S + f.y * (H - L.groundY - 40 * S), r = 4 * S * f.s;
        c.fillStyle = f.c; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.256) * r, y + Math.sin(k * 1.256) * r, r * 0.7, 0, TAU); c.fill(); }
        c.beginPath(); c.arc(x, y, r * 0.55, 0, TAU); c.fillStyle = '#f59e0b'; c.fill();
      }
      // Hintergrund-Wolken oben
      const t = this.T;
      this.cloud(c, ((t * 8 * S) % (W + 200 * S)) - 100 * S, this.hudBottom - 30 * S, 150 * S, 'rgba(226,232,255,0.35)');
      this.cloud(c, W - ((t * 5 * S + 120 * S) % (W + 220 * S)) + 60 * S, this.hudBottom + 30 * S, 120 * S, 'rgba(226,232,255,0.25)');
      // Regen-Striche
      c.strokeStyle = 'rgba(224,242,254,0.35)'; c.lineWidth = 1.4 * S; c.beginPath();
      const top = L.cloudY, span = L.groundY - top;
      for (const s of this.streaks) {
        const y = top + ((s.y * span + t * 520 * S * s.v) % span), x = (s.x * W + (y - top) * 0.12) % W, l = 14 * S * s.l;
        c.moveTo(x, y); c.lineTo(x + l * 0.12, y + l);
      }
      c.stroke();
    }
    cloud(c, x, y, w, col) {
      c.fillStyle = col; c.beginPath();
      c.arc(x - w * 0.28, y + w * 0.04, w * 0.2, 0, TAU); c.arc(x, y - w * 0.06, w * 0.27, 0, TAU); c.arc(x + w * 0.28, y + w * 0.03, w * 0.21, 0, TAU);
      c.rect(x - w * 0.42, y, w * 0.84, w * 0.2); c.fill();
    }
    drawGame(c) {
      const L = this.lay(), { W, S } = L;
      // Frage-Karte
      const q = this.q, showAsk = this.state === 'play' && q && this.phase !== 'new';
      const cw = Math.min(W - 32 * S, 380 * S), cx = (W - cw) / 2;
      shadowBox(c, cx, L.askY, cw, L.askH, 20 * S, 'rgba(255,255,255,0.96)');
      if (showAsk) {
        const lab = askLabel('Fang', q);
        label(c, lab, W / 2, L.askY + 20 * S, 13 * S, '#64748b', { weight: 800 });
        drawText(c, q.ask, W / 2, L.askY + 56 * S, cw - 30 * S, 52 * S, { color: '#0f2a5c', weight: 900, max: 36 * S });
      } else {
        label(c, this.state === 'play' ? (this.phase === 'new' ? 'Neues Wort – schau genau hin!' : 'Pass gut auf …') : this.state === 'intro' || this.state === 'count' ? 'Gleich regnet es Wörter!' : 'Zeit um!', W / 2, L.askY + L.askH / 2, 18 * S, '#64748b', { weight: 800 });
      }
      // Regenwolken je Spalte
      for (let i = 0; i < 3; i++) {
        const p = this.cloudPuff[i], sc = 1 + Math.sin(clamp01(p / 0.4) * Math.PI) * 0.12, x = L.colX[i], y = L.cloudY - 26 * S;
        c.save(); c.translate(x, y); c.scale(sc, sc);
        this.cloud(c, 0, 4 * S, L.cw * 0.9, '#7b8db8');
        this.cloud(c, 0, 0, L.cw * 0.86, '#eef2ff');
        c.beginPath(); c.ellipse(-L.cw * 0.12, -6 * S, L.cw * 0.12, 6 * S, 0, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
        c.restore();
      }
      // Tropfen
      for (const d of this.drops) if (d.st !== 'gone' && d.y < L.catchY + 40 * S) this.drawDrop(c, d, L);
      this.drawBasket(c, this.bx, L.groundY + 6 * S, Math.min(S, L.cw / 150));
      for (const d of this.drops) if (d.st !== 'gone' && d.y >= L.catchY + 40 * S) this.drawDrop(c, d, L);
      if (this.phase === 'new' && q) this.drawNewWord(c, q, 1 - this.pt / 2.2, (L.cloudY + L.catchY) / 2 - 20 * S);
      // Feedback-Banner
      if (this.feedback) {
        const f = this.feedback, k = f.t / f.life, a = k < 0.1 ? k / 0.1 : k > 0.85 ? (1 - k) / 0.15 : 1, sc = easeOutBack(clamp01(f.t / 0.25));
        const bw = Math.min(W - 40 * S, 340 * S), bh = 100 * S, by = L.cloudY + 40 * S;
        c.save(); c.globalAlpha = a; c.translate(W / 2, by + bh / 2); c.scale(sc, sc);
        shadowBox(c, -bw / 2, -bh / 2, bw, bh, 18 * S, '#fff1f2');
        U.rr(c, -bw / 2, -bh / 2, bw, bh, 18 * S); c.lineWidth = 3 * S; c.strokeStyle = '#fb7185'; c.stroke();
        drawText(c, f.head, 0, -28 * S, bw - 30 * S, 22 * S, { color: '#be123c', weight: 900, max: 17 * S, lines: 1 });
        drawPair(c, f.w, 0, 14 * S, bw - 30 * S, 56 * S, '#14532d', 22 * S);
        c.restore(); c.globalAlpha = 1;
      }
    }
    drawDrop(c, d, L) {
      const S = L.S, w = L.dw, h = L.dh;
      let k = d.st === 'fall' ? clamp01((d.t - d.delay) / 0.25) : 1;
      if (d.st === 'fall' && d.t < d.delay) return;
      const sc = d.st === 'in' ? 0.5 + d.a * 0.5 : easeOutBack(k);
      const x = d.x + Math.sin(this.T * 2.2 + d.wob) * 3 * S, y = d.y;
      c.save(); c.globalAlpha = clamp01(d.a); c.translate(x, y); c.rotate(Math.sin(this.T * 1.7 + d.wob) * 0.04); c.scale(sc, sc);
      // Tropfen-Form: abgerundeter Körper mit Spitze oben
      const r = h * 0.42, l = -w / 2, t = -h / 2, rgt = w / 2, b = h / 2;
      c.beginPath();
      c.moveTo(-14 * S, t);
      c.quadraticCurveTo(-4 * S, t - 4 * S, 0, t - 18 * S);
      c.quadraticCurveTo(4 * S, t - 4 * S, 14 * S, t);
      c.arcTo(rgt, t, rgt, b, r); c.arcTo(rgt, b, l, b, r); c.arcTo(l, b, l, t, r); c.arcTo(l, t, 0, t, r); c.closePath();
      if (!this.dropG || this.dropG.h !== h) { const g = c.createLinearGradient(0, -h / 2 - 18 * S, 0, h / 2); g.addColorStop(0, '#f0f9ff'); g.addColorStop(1, '#a5d8ff'); this.dropG = { g, h }; }
      c.fillStyle = this.dropG.g; c.fill();
      c.lineWidth = 2.5 * S; c.strokeStyle = '#2b6cb0'; c.stroke();
      c.beginPath(); c.ellipse(l + 16 * S, t + 11 * S, 9 * S, 4 * S, -0.3, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
      drawText(c, d.o.text, 0, 3 * S, w - 16 * S, h - 12 * S, { color: '#0b2545', weight: 900, max: 22 * S, lines: 3 });
      c.restore(); c.globalAlpha = 1;
    }
    // Korb-Figur „Tropfi“-artig: Weidenkorb mit Gesicht, Füßchen und Armen
    drawBasket(c, x, gy, S) {
      const sq = this.squash, sx = 1 + sq * 0.12, sy = 1 - sq * 0.1;
      const tilt = U.clamp(this.bvx / (900 * S), -0.18, 0.18);
      const hop = this.mood === 'happy' ? Math.abs(Math.sin(this.moodT * 10)) * 8 * S : 0;
      c.beginPath(); c.ellipse(x, gy + 2 * S, 52 * S, 9 * S, 0, 0, TAU); c.fillStyle = 'rgba(20,60,30,0.3)'; c.fill();
      c.save(); c.translate(x, gy - hop); c.rotate(tilt); c.scale(sx, sy);
      const OL = '#5b3413', lw = 2.6 * S;
      // Füße
      const step = this.drag || Math.abs(this.bvx) > 40 ? Math.sin(this.T * 18) * 4 * S : 0;
      for (const s of [-1, 1]) {
        c.beginPath(); c.ellipse(s * 22 * S, -6 * S - (s > 0 ? step : -step) * 0.5, 15 * S, 8 * S, 0, 0, TAU); c.fillStyle = '#f97316'; c.fill(); c.lineWidth = lw; c.strokeStyle = OL; c.stroke();
      }
      // Körper (Trapez)
      const bt = -80 * S, bb = -12 * S, wt = 58 * S, wb = 42 * S;
      const body = () => { c.beginPath(); c.moveTo(-wt, bt); c.lineTo(wt, bt); c.quadraticCurveTo(wb + 4 * S, bb, wb - 6 * S, bb); c.lineTo(-wb + 6 * S, bb); c.quadraticCurveTo(-wb - 4 * S, bb, -wt, bt); c.closePath(); };
      body(); c.fillStyle = '#c8843f'; c.fill();
      c.save(); body(); c.clip();
      for (let i = 0; i < 5; i++) { const yy = bt + 6 * S + i * 13 * S; c.fillStyle = i % 2 ? '#b8732f' : '#d4934f'; c.fillRect(-wt, yy, wt * 2, 7 * S); }
      c.strokeStyle = 'rgba(91,52,19,0.35)'; c.lineWidth = 2 * S;
      for (let i = -4; i <= 4; i++) { c.beginPath(); c.moveTo(i * 13 * S, bt); c.lineTo(i * 10 * S, bb); c.stroke(); }
      c.restore();
      body(); c.lineWidth = lw; c.strokeStyle = OL; c.stroke();
      // Arme
      const up = this.mood === 'happy';
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(s * 50 * S, -52 * S);
        if (up) c.quadraticCurveTo(s * 72 * S, -70 * S, s * 66 * S, -98 * S); else c.quadraticCurveTo(s * 70 * S, -50 * S, s * 62 * S, -78 * S);
        c.lineWidth = 6 * S; c.strokeStyle = OL; c.lineCap = 'round'; c.stroke(); c.lineWidth = 3.5 * S; c.strokeStyle = '#d4934f'; c.stroke(); c.lineCap = 'butt';
        c.beginPath(); c.arc(s * (up ? 66 : 62) * S, (up ? -100 : -80) * S, 6 * S, 0, TAU); c.fillStyle = '#f5c27a'; c.fill(); c.lineWidth = 2 * S; c.strokeStyle = OL; c.stroke();
      }
      // Rand
      U.rr(c, -64 * S, bt - 9 * S, 128 * S, 16 * S, 8 * S); c.fillStyle = '#e3a25e'; c.fill(); c.lineWidth = lw; c.strokeStyle = OL; c.stroke();
      c.strokeStyle = 'rgba(91,52,19,0.45)'; c.lineWidth = 2 * S;
      for (let i = -7; i <= 7; i++) { c.beginPath(); c.moveTo(i * 8 * S - 3 * S, bt - 7 * S); c.lineTo(i * 8 * S + 3 * S, bt + 5 * S); c.stroke(); }
      // Schleife
      c.fillStyle = '#ef4444'; c.beginPath(); c.moveTo(44 * S, bt); c.lineTo(34 * S, bt - 12 * S); c.lineTo(34 * S, bt + 10 * S); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(44 * S, bt); c.lineTo(54 * S, bt - 12 * S); c.lineTo(54 * S, bt + 10 * S); c.closePath(); c.fill();
      c.beginPath(); c.arc(44 * S, bt, 4 * S, 0, TAU); c.fillStyle = '#b91c1c'; c.fill();
      // Gesicht – Augen schauen zum nächsten Tropfen der eigenen Spalte
      let lx = 0, ly = -1;
      const tgt = this.drops.find(d => d.st === 'fall' && d.t > d.delay);
      if (tgt) { const dx = tgt.x - x, dy = tgt.y - (gy - 50 * S), m = Math.hypot(dx, dy) || 1; lx = dx / m; ly = dy / m; }
      const blink = (this.T % 3.3) < 0.12;
      for (const s of [-1, 1]) {
        const ex = s * 18 * S, ey = -48 * S;
        c.beginPath(); c.ellipse(ex, ey, 11 * S, blink ? 1.5 * S : 13 * S, 0, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2 * S; c.strokeStyle = OL; c.stroke();
        if (!blink) {
          c.beginPath(); c.arc(ex + lx * 4 * S, ey + ly * 5 * S, 5.5 * S, 0, TAU); c.fillStyle = '#1e1b2e'; c.fill();
          c.beginPath(); c.arc(ex + lx * 4 * S - 2 * S, ey + ly * 5 * S - 2 * S, 1.8 * S, 0, TAU); c.fillStyle = '#fff'; c.fill();
        }
        c.beginPath(); c.ellipse(s * 33 * S, -32 * S, 6 * S, 3.5 * S, 0, 0, TAU); c.fillStyle = 'rgba(244,114,182,0.55)'; c.fill();
      }
      c.lineWidth = 2.5 * S; c.strokeStyle = OL; c.lineCap = 'round';
      if (this.mood === 'happy') { c.beginPath(); c.arc(0, -30 * S, 9 * S, 0.15, Math.PI - 0.15); c.fillStyle = '#7f1d1d'; c.fill(); c.stroke(); }
      else if (this.mood === 'sad') { c.beginPath(); c.arc(0, -20 * S, 7 * S, Math.PI + 0.4, -0.4); c.stroke(); }
      else { c.beginPath(); c.arc(0, -32 * S, 6 * S, 0.3, Math.PI - 0.3); c.stroke(); }
      c.lineCap = 'butt';
      c.restore();
    }
  }

  // =================================================================== 2) BLITZ-CHECK
  class Swipe extends MiniBase {
    constructor(host) {
      super(host, { id: 'swipe', title: 'Blitz-Check', icon: '⚡', color: '#7c3aed', dark: '#3b0764', dur: 30,
        how: ['Passt das Wortpaar? Wisch nach rechts.', 'Passt es nicht? Wisch nach links. Sei schnell!'] });
      this.card = null; this.out = []; this.phase = 'idle'; this.pt = 0; this.lastTruth = []; this.drag = null; this.fb = null;
      this.bolt = null; this.boltT = 2; this.press = [0, 0]; this.edge = 0; this.edgeCol = '#22c55e';
      this.stars = []; const r = U.seeded(11); for (let i = 0; i < 60; i++) this.stars.push({ x: r(), y: r(), s: 0.5 + r(), p: r() * TAU });
    }
    mult() { return this.streak >= 10 ? 4 : this.streak >= 6 ? 3 : this.streak >= 3 ? 2 : 1; }
    lay() {
      const S = this.S, W = this.W, H = this.H;
      const cw = Math.min(W - 52 * S, 340 * S), ch = Math.min(330 * S, H * 0.43);
      const btnY = H - 92 * S, cy = this.hudBottom + 36 * S + (btnY - 60 * S - this.hudBottom - 36 * S) / 2;
      return { S, W, H, cw, ch, cx: W / 2, cy, btnY, btnR: 40 * S, btnDX: Math.min(110 * S, W * 0.27) };
    }
    begin() { this.phase = 'wait'; this.pt = 0.05; }
    newCard() {
      const q = this.ask(3, { maxLen: 26 });
      if (!q) { this.pt = 1; return; }
      let truth;
      if (q.isNew) truth = true;
      else {
        const l = this.lastTruth;
        if (l.length >= 2 && l[l.length - 1] === l[l.length - 2]) truth = !l[l.length - 1];
        else truth = Math.random() < 0.5;
      }
      const wrongs = q.opts.filter(o => !o.ok);
      if (!wrongs.length) truth = true;
      const opt = truth ? q.opts.find(o => o.ok) : wrongs[0];   // wrongs[0]: von quiz bevorzugter Ablenker (Verwechslung/ähnlich)
      this.lastTruth.push(truth); if (this.lastTruth.length > 4) this.lastTruth.shift();
      const en = q.dir === 'de-en' ? opt.text : q.ask, de = q.dir === 'de-en' ? q.ask : opt.text;
      this.card = { q, opt, truth, en, de, t: 0, dx: 0, dy: 0, life: q.isNew ? 9 : 7, isNew: q.isNew };
      this.phase = 'card';
      if (q.isNew) { this.speak(q.word.en); this.sfx('ding'); } else this.sfx('swish');
    }
    decide(saysTrue) {
      const cd = this.card; if (!cd || this.phase !== 'card') return;
      const q = cd.q, ok = saysTrue === cd.truth, rt = cd.t, L = this.lay(), S = L.S;
      if (ok) {
        // Bestätigt (richtiges Paar, schnell) = volle Wertung; Ablehnen eines falschen Paares beweist weniger → „zögerlich“
        this.rec(q, true, { hesitant: cd.isNew || !cd.truth || rt > 3.2 });
        const prevM = this.mult();
        const pts = (100 + (rt < 1.6 ? 50 : 0)) * this.mult();
        this.hit(pts, L.cx + (saysTrue ? 1 : -1) * 70 * S, L.cy - L.ch / 2);
        if (this.mult() > prevM) { this.sfx('combo'); this.fx.text(L.cx, L.cy - L.ch / 2 - 40 * S, 'Blitz-Serie ×' + this.mult() + '!', '#fde047', 26 * S, { life: 1.3 }); }
        this.sfx('right');
        if (cd.truth) this.speak(q.word.en);
        this.edge = 0.6; this.edgeCol = '#22c55e';
        this.bolt = { x: L.cx + (saysTrue ? 1 : -1) * L.cw * 0.4, t: 0, big: true };
        this.fx.burst(L.cx + (saysTrue ? 1 : -1) * L.cw * 0.45, L.cy, { n: 16, colors: ['#fde047', '#fff', '#a78bfa'], shape: 'star', speed: 260, size: 6 });
        this.flyOut(saysTrue ? 1 : -1, true);
        this.phase = 'wait'; this.pt = 0.28;
      } else {
        this.rec(q, false, saysTrue ? { chosenKey: cd.opt.key } : {});
        this.miss(); this.sfx('wrong'); this.flash('#ef4444', 0.2); this.edge = 0.6; this.edgeCol = '#ef4444';
        this.fb = { head: cd.truth ? 'Doch, das stimmte!' : 'Nein, das passt nicht!', w: q.word,
          bad: cd.truth ? null : (q.dir === 'de-en' ? cd.opt.text + ' ≠ ' + q.ask : q.ask + ' ≠ ' + cd.opt.text), t: 0, life: 1.9 };
        this.speak(q.word.en);
        this.flyOut(saysTrue ? 1 : -1, false);
        this.phase = 'fb'; this.pt = 1.9;
      }
    }
    timeout() {
      const cd = this.card; const q = cd.q;
      this.rec(q, false, { soft: true });
      this.miss(); this.sfx('wrong');
      this.fb = { head: 'Zu langsam!', w: q.word, bad: null, t: 0, life: 1.7 };
      this.speak(q.word.en);
      this.flyOut(0, false);
      this.phase = 'fb'; this.pt = 1.7;
    }
    flyOut(dir, good) {
      const cd = this.card; if (!cd) return;
      this.out.push({ cd, dir, good, k: 0, x0: cd.dx, y0: cd.dy });
      this.card = null; this.drag = null;
    }
    play(dt) {
      this.idle(dt);
      for (let i = this.out.length - 1; i >= 0; i--) { const o = this.out[i]; o.k += dt / (o.dir ? 0.4 : 0.5); if (o.k >= 1) this.out.splice(i, 1); }
      if (this.fb) { this.fb.t += dt; if (this.fb.t > this.fb.life) this.fb = null; }
      if (this.phase === 'wait' || this.phase === 'fb') { this.pt -= dt; if (this.pt <= 0) this.newCard(); }
      else if (this.phase === 'card' && this.card) {
        const cd = this.card; cd.t += dt;
        if (!this.drag) { cd.dx += (0 - cd.dx) * Math.min(1, dt * 14); cd.dy += (0 - cd.dy) * Math.min(1, dt * 14); }
        if (cd.t >= cd.life) this.timeout();
      }
    }
    onEnd() { this.fb = null; if (this.card) this.flyOut(0, false); }
    endAnim(dt) { this.idle(dt); for (let i = this.out.length - 1; i >= 0; i--) { const o = this.out[i]; o.k += dt / 0.5; if (o.k >= 1) this.out.splice(i, 1); } }
    idle(dt) {
      this.press[0] = Math.max(0, this.press[0] - dt * 5); this.press[1] = Math.max(0, this.press[1] - dt * 5);
      this.edge = Math.max(0, this.edge - dt * 1.6);
      this.boltT -= dt;
      if (this.bolt) { this.bolt.t += dt; if (this.bolt.t > 0.45) this.bolt = null; }
      if (this.boltT <= 0) { this.boltT = 3 + Math.random() * 4; if (!this.bolt) this.bolt = { x: this.W * (0.15 + Math.random() * 0.7), t: 0, big: false }; }
    }
    btnHit(x, y) {
      const L = this.lay();
      for (const s of [-1, 1]) if (Math.hypot(x - (L.cx + s * L.btnDX), y - L.btnY) < L.btnR * 1.35) return s;
      return 0;
    }
    down(x, y) {
      if (this.phase !== 'card' || !this.card) return;
      const b = this.btnHit(x, y);
      if (b) { this.press[b > 0 ? 1 : 0] = 1; this.sfx('click'); this.decide(b > 0); return; }
      this.drag = { x0: x, y0: y, lx: x, t: this.T, vx: 0 };
    }
    move(x, y) {
      const d = this.drag, cd = this.card; if (!d || !cd) return;
      const dt = Math.max(1e-3, this.T - d.t); d.vx = (x - d.lx) / dt; d.lx = x; d.t = this.T;
      cd.dx = x - d.x0; cd.dy = (y - d.y0) * 0.35;
    }
    up(x) {
      const d = this.drag, cd = this.card; this.drag = null; if (!d || !cd) return;
      const L = this.lay(), th = Math.min(95 * L.S, L.W * 0.22);
      const dx = x - d.x0;
      if (Math.abs(dx) > th || (Math.abs(dx) > 30 * L.S && Math.abs(d.vx) > 900 * L.S && Math.sign(d.vx) === Math.sign(dx))) this.decide(dx > 0);
    }

    drawBg(c) {
      const { W, H, S } = this.lay();
      if (!this.bgG || this.bgG.H !== H) {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1e1b4b'); g.addColorStop(0.5, '#3b2a8c'); g.addColorStop(1, '#6d28d9');
        const r = c.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, H * 0.6); r.addColorStop(0, 'rgba(167,139,250,0.35)'); r.addColorStop(1, 'rgba(167,139,250,0)');
        this.bgG = { g, r, H };
      }
      c.fillStyle = this.bgG.g; c.fillRect(0, 0, W, H); c.fillStyle = this.bgG.r; c.fillRect(0, 0, W, H);
      for (const s of this.stars) { c.globalAlpha = 0.35 + 0.35 * Math.sin(this.T * 2 + s.p); c.fillStyle = '#e0e7ff'; c.fillRect(s.x * W, s.y * H * 0.7, 1.6 * S * s.s, 1.6 * S * s.s); }
      c.globalAlpha = 1;
      // Blitz im Hintergrund
      if (this.bolt) {
        const b = this.bolt, a = 1 - b.t / 0.45;
        c.save(); c.globalAlpha = a * (b.big ? 0.9 : 0.45); c.strokeStyle = '#fef9c3'; c.lineWidth = (b.big ? 6 : 4) * S; c.lineJoin = 'round';
        c.shadowColor = '#fde047'; c.shadowBlur = 18 * S;
        const r = U.seeded(Math.floor(b.x * 13) + 1); c.beginPath(); let x = b.x, y = this.hudBottom;
        c.moveTo(x, y); for (let i = 0; i < 6; i++) { x += (r() - 0.5) * 60 * S; y += H * 0.07; c.lineTo(x, y); }
        c.stroke(); c.restore();
        if (b.t < 0.08) { c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(0, 0, W, H); }
      }
      // Gewitterwolken oben/unten
      const cl = (y, col, ph) => { c.fillStyle = col; c.beginPath(); for (let i = -1; i < 8; i++) { const x = ((i * 70 + this.T * 6 + ph) % (W + 140)) - 70; c.arc(x * S / S, y, 46 * S, 0, TAU); } c.fill(); };
      cl(-6 * S, 'rgba(49,46,129,0.9)', 0); cl(10 * S, 'rgba(30,27,75,0.95)', 35);
      cl(H + 18 * S, 'rgba(76,29,149,0.9)', 20);
      // Rand-Leuchten je nach Wisch-Richtung
      const cd = this.card, L = this.lay();
      const k = cd ? U.clamp(cd.dx / (110 * S), -1, 1) : 0;
      const drawEdge = (side, a, col) => {
        if (a <= 0.01) return;
        const g = c.createLinearGradient(side > 0 ? W : 0, 0, side > 0 ? W - 110 * S : 110 * S, 0);
        g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = a; c.fillStyle = g; c.fillRect(side > 0 ? W - 110 * S : 0, 0, 110 * S, H); c.globalAlpha = 1;
      };
      drawEdge(1, Math.max(0, k) * 0.7, '#22c55e'); drawEdge(-1, Math.max(0, -k) * 0.7, '#ef4444');
      if (this.edge > 0) { drawEdge(1, this.edge, this.edgeCol); drawEdge(-1, this.edge, this.edgeCol); }
      void L;
    }
    drawCard(c, cd, x, y, rot, sc, a, L) {
      const S = L.S, w = L.cw, h = L.ch;
      c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(rot); c.scale(sc, sc);
      shadowBox(c, -w / 2, -h / 2, w, h, 26 * S, '#ffffff', 'rgba(0,0,0,0.4)', 8 * S);
      U.rr(c, -w / 2, -h / 2, w, h, 26 * S); c.save(); c.clip();
      c.fillStyle = '#facc15'; c.fillRect(-w / 2, -h / 2, w, 46 * S);
      c.fillStyle = '#f5f3ff'; c.fillRect(-w / 2, h / 2 - 16 * S, w, 16 * S);
      if (cd) {
        const k = 1 - cd.t / cd.life;
        c.fillStyle = k > 0.35 ? '#8b5cf6' : '#ef4444'; c.fillRect(-w / 2, h / 2 - 8 * S, w * k, 8 * S);
      }
      c.restore();
      // Blitz-Symbol + Kopfzeile
      c.save(); c.translate(-w / 2 + 28 * S, -h / 2 + 23 * S); c.beginPath();
      c.moveTo(2 * S, -14 * S); c.lineTo(-8 * S, 2 * S); c.lineTo(0, 2 * S); c.lineTo(-3 * S, 14 * S); c.lineTo(8 * S, -3 * S); c.lineTo(0, -3 * S); c.closePath();
      c.fillStyle = '#7c2d12'; c.fill(); c.restore();
      label(c, 'Stimmt das?', 0, -h / 2 + 24 * S, 18 * S, '#422006', { weight: 900 });
      if (cd && cd.isNew) { U.rr(c, w / 2 - 70 * S, -h / 2 + 10 * S, 58 * S, 26 * S, 13 * S); c.fillStyle = '#a855f7'; c.fill(); label(c, 'NEU', w / 2 - 41 * S, -h / 2 + 23.5 * S, 13 * S, '#fff', { weight: 900 }); }
      if (cd) {
        const top = -h / 2 + 46 * S, avail = h - 46 * S - 16 * S, half = avail / 2;
        label(c, 'Englisch', 0, top + 18 * S, 12 * S, '#94a3b8', { weight: 800 });
        drawText(c, cd.en, 0, top + half * 0.5 + 14 * S, w - 36 * S, half - 44 * S, { color: '#1e3a8a', weight: 900, max: 38 * S });
        // Gleichheitszeichen mit Fragezeichen
        const my = top + half;
        c.strokeStyle = '#ede9fe'; c.lineWidth = 2 * S; c.beginPath(); c.moveTo(-w / 2 + 20 * S, my); c.lineTo(w / 2 - 20 * S, my); c.stroke();
        c.beginPath(); c.arc(0, my, 20 * S, 0, TAU); c.fillStyle = '#ede9fe'; c.fill();
        label(c, '=?', 0, my + 1 * S, 18 * S, '#6d28d9', { weight: 900 });
        label(c, 'Deutsch', 0, my + 30 * S, 12 * S, '#94a3b8', { weight: 800 });
        drawText(c, cd.de, 0, my + half * 0.5 + 12 * S, w - 36 * S, half - 44 * S, { color: '#1f2937', weight: 900, max: 34 * S });
        // Stempel beim Ziehen
        const k = U.clamp(cd.dx / (95 * S), -1, 1);
        if (Math.abs(k) > 0.15) {
          const good = k > 0, txt = good ? 'STIMMT' : 'STIMMT NICHT', col = good ? '#16a34a' : '#dc2626';
          c.save(); c.globalAlpha = Math.min(1, (Math.abs(k) - 0.15) * 1.6);
          c.translate(good ? -w * 0.18 : w * 0.18, -h / 2 + 86 * S); c.rotate(good ? -0.25 : 0.25);
          c.font = F(22 * S, 900); const tw = c.measureText(txt).width + 24 * S;
          U.rr(c, -tw / 2, -20 * S, tw, 40 * S, 10 * S); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill(); c.lineWidth = 4 * S; c.strokeStyle = col; c.stroke();
          label(c, txt, 0, 1 * S, 22 * S, col, { weight: 900 });
          c.restore();
        }
      }
      c.restore(); c.globalAlpha = 1;
    }
    drawGame(c) {
      const L = this.lay(), S = L.S;
      // Stapel dahinter
      for (let i = 2; i >= 1; i--) {   // Kartenrücken: lila mit Blitz-Muster
        c.save(); c.translate(L.cx, L.cy + i * 14 * S); c.scale(1 - i * 0.05, 1 - i * 0.05);
        shadowBox(c, -L.cw / 2, -L.ch / 2, L.cw, L.ch, 26 * S, i === 2 ? '#4c1d95' : '#5b21b6', 'rgba(0,0,0,0.35)');
        U.rr(c, -L.cw / 2 + 10 * S, -L.ch / 2 + 10 * S, L.cw - 20 * S, L.ch - 20 * S, 18 * S); c.lineWidth = 2.5 * S; c.strokeStyle = 'rgba(250,204,21,0.45)'; c.stroke();
        c.save(); U.rr(c, -L.cw / 2, -L.ch / 2, L.cw, L.ch, 26 * S); c.clip();
        c.fillStyle = 'rgba(255,255,255,0.06)';
        for (let yy = -L.ch / 2; yy < L.ch / 2; yy += 44 * S) for (let xx = -L.cw / 2 + ((yy / (44 * S)) & 1) * 22 * S; xx < L.cw / 2; xx += 44 * S) {
          c.beginPath(); c.moveTo(xx + 2 * S, yy - 9 * S); c.lineTo(xx - 5 * S, yy + 1 * S); c.lineTo(xx, yy + 1 * S); c.lineTo(xx - 2 * S, yy + 9 * S); c.lineTo(xx + 5 * S, yy - 2 * S); c.lineTo(xx, yy - 2 * S); c.closePath(); c.fill();
        }
        c.restore(); c.restore();
      }
      for (const o of this.out) {
        const k = easeInOut(o.k);
        if (o.dir) this.drawCard(c, o.cd, L.cx + o.x0 + o.dir * k * L.W * 1.1, L.cy + o.y0 - Math.sin(k * Math.PI) * 30 * S + k * 60 * S, o.dir * (0.1 + k * 0.5), 1, 1 - k * 0.3, L);
        else this.drawCard(c, o.cd, L.cx, L.cy + k * L.H * 0.6, 0, 1 - k * 0.3, 1 - k, L);
      }
      const cd = this.card;
      if (cd) {
        const kin = easeOutBack(clamp01(cd.t / 0.3));
        this.drawCard(c, cd, L.cx + cd.dx, L.cy + cd.dy + (1 - kin) * 40 * S, cd.dx * 0.0016, 0.85 + kin * 0.15, clamp01(cd.t / 0.15), L);
      } else if (this.state !== 'play' || this.phase === 'idle') {
        this.drawCard(c, null, L.cx, L.cy, 0, 1, 1, L);
        if (this.state !== 'count') {   // im Countdown liegt die Zahl auf der Karte – kein Textbrei
          label(c, 'Wortpaar prüfen', L.cx, L.cy + 20 * S, 22 * S, '#6d28d9', { weight: 900 });
          label(c, '← falsch        richtig →', L.cx, L.cy + 58 * S, 15 * S, '#94a3b8', { weight: 800 });
        }
      }
      // Feedback
      if (this.fb) {
        const f = this.fb, k = f.t / f.life, a = k < 0.1 ? k / 0.1 : k > 0.85 ? (1 - k) / 0.15 : 1, sc = easeOutBack(clamp01(f.t / 0.25));
        const bw = Math.min(L.W - 40 * S, 340 * S), bh = (f.bad ? 140 : 112) * S;
        c.save(); c.globalAlpha = a; c.translate(L.cx, L.cy); c.scale(sc, sc);
        shadowBox(c, -bw / 2, -bh / 2, bw, bh, 20 * S, '#fff1f2', 'rgba(0,0,0,0.4)');
        U.rr(c, -bw / 2, -bh / 2, bw, bh, 20 * S); c.lineWidth = 3 * S; c.strokeStyle = '#fb7185'; c.stroke();
        let y = -bh / 2 + 24 * S;
        label(c, f.head, 0, y, 19 * S, '#be123c', { weight: 900 }); y += 30 * S;
        if (f.bad) { drawText(c, f.bad, 0, y, bw - 30 * S, 24 * S, { color: '#9f1239', weight: 800, max: 17 * S, lines: 1 }); y += 30 * S; }
        drawPair(c, f.w, 0, y + 14 * S, bw - 30 * S, 56 * S, '#14532d', 22 * S);
        c.restore(); c.globalAlpha = 1;
      }
      // Knöpfe
      const act = this.state === 'play' && this.phase === 'card';
      const btn = (s, col, dark, pr) => {
        const x = L.cx + s * L.btnDX, y = L.btnY + pr * 4 * S, r = L.btnR * (1 - pr * 0.08);
        c.globalAlpha = act ? 1 : 0.5;
        c.beginPath(); c.arc(x, L.btnY + 6 * S, L.btnR, 0, TAU); c.fillStyle = dark; c.fill();
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = col; c.fill();
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.lineWidth = 4 * S; c.strokeStyle = 'rgba(255,255,255,0.85)'; c.stroke();
        c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 9 * S; c.strokeStyle = '#fff';
        if (s > 0) checkPath(c, x, y, 34 * S); else crossPath(c, x, y, 30 * S);
        c.stroke(); c.lineCap = 'butt';
        label(c, s > 0 ? 'stimmt' : 'stimmt nicht', x, L.btnY + L.btnR + 22 * S, 15 * S, '#fff', { stroke: 'rgba(0,0,0,0.45)', strokeW: 4 * S });
        c.globalAlpha = 1;
      };
      btn(-1, '#ef4444', '#991b1b', this.press[0]); btn(1, '#22c55e', '#15803d', this.press[1]);
      // Erklär-Zeile über der Karte (erste Karten)
      if (act && cd && this.asked <= 3) {
        const hy = L.cy - L.ch / 2 - 34 * S, a = clamp01(cd.t / 0.3);
        c.globalAlpha = a;
        c.font = F(15 * S, 800); const tw = c.measureText('← stimmt nicht   ·   stimmt →').width + 30 * S;
        U.rr(c, L.cx - tw / 2, hy - 16 * S, tw, 32 * S, 16 * S); c.fillStyle = 'rgba(15,10,40,0.45)'; c.fill();
        label(c, '← stimmt nicht   ·   stimmt →', L.cx, hy + 1 * S, 15 * S, '#ede9fe', { weight: 800 });
        c.globalAlpha = 1;
      }
      // Wisch-Hinweis
      if (act && cd && cd.t > 2.2 && Math.abs(cd.dx) < 5) {
        const k = (this.T * 1.2) % 1;
        c.globalAlpha = Math.sin(k * Math.PI) * 0.8;
        label(c, '👉', L.cx - 40 * S + k * 80 * S, L.cy + L.ch / 2 + 22 * S, 26 * S, '#fff', { weight: 400 });
        c.globalAlpha = 1;
      }
    }
  }

  // =================================================================== 3) SCHIESSBUDE
  // 4 Schienen, je eine Zielscheibe mit Wort-Schild, die pendelnd hin und her fährt (immer ganz sichtbar).
  class Pop extends MiniBase {
    constructor(host) {
      super(host, { id: 'pop', title: 'Schießbude', icon: '🎯', color: '#dc2626', dark: '#7f1d1d', dur: 40,
        how: ['Tipp auf die Zielscheibe mit der richtigen Übersetzung.', 'Je schneller du triffst, desto mehr Punkte!'] });
      this.targets = []; this.q = null; this.phase = 'idle'; this.pt = 0; this.round = 0;
      this.rowPh = [0, 2.1, 4.0, 1.1]; this.rowW = [1, 0.83, 1.17, 0.94]; this.chain = [0, 0, 0, 0]; this.rowX = [0, 0, 0, 0]; this.rowV = [0, 0, 0, 0];
      this.speed = 0.55; this.gunA = -Math.PI / 2; this.gunTA = -Math.PI / 2; this.recoil = 0; this.corks = []; this.holes = []; this.hits = 0;
      this.firstTry = true; this.tip = false; this.note = null; this.star = null;
    }
    lay() {
      const S = this.S, W = this.W, H = this.H;
      const signY = this.hudBottom + 34 * S, signH = 80 * S;
      const counterY = H - 128 * S;
      const top = signY + signH + 14 * S, bot = counterY - 4 * S, g = (bot - top) / 4;
      const r = Math.min(30 * S, g * 0.24), ph = Math.min(42 * S, g * 0.33), pw = Math.min(156 * S, W * 0.4);
      const rows = [0, 1, 2, 3].map(i => top + g * i);                  // Oberkante je Reihe
      const cy = rows.map(y => y + r + 6 * S);                           // Scheiben-Mitte
      const rail = cy.map(y => y + r * 0.95 + ph / 2 + 14 * S);          // Schiene
      return { S, W, H, signY, signH, counterY, rows, cy, rail, g, r, pw, ph, amp: Math.max(0, (W - pw) / 2 - 10 * S) };
    }
    mult() { return this.streak >= 8 ? 3 : this.streak >= 4 ? 2 : 1; }
    begin() { this.phase = 'wait'; this.pt = 0.1; }
    tPos(t, L) { return { x: this.rowX[t.row], y: L.cy[t.row] }; }
    moveRows(dt, L) {
      for (let i = 0; i < 4; i++) {
        this.rowPh[i] += dt * this.speed * this.rowW[i];
        const x = L.W / 2 + Math.sin(this.rowPh[i]) * L.amp;
        this.rowV[i] = dt > 0 ? (x - this.rowX[i]) / dt : 0; this.rowX[i] = x; this.chain[i] += this.rowV[i] * dt;
      }
    }
    newQ() {
      const q = this.ask(4, { maxLen: 16 });
      if (!q) { this.pt = 1; return; }
      this.q = q; this.round++; this.qT = 0; this.firstTry = true; this.tip = false; this.note = null;
      this.speed = Math.min(1.35, 0.5 + this.round * 0.07);
      const rows = U.shuffle([0, 1, 2, 3]);
      this.targets = q.opts.map((o, i) => ({ o, row: rows[i], up: 0, st: 'rise', delay: i * 0.1, t: 0, wob: 0 }));
      this.star = this.round > 1 && Math.random() < 0.4 ? { t: -1.5 - Math.random() * 2, dir: Math.random() < 0.5 ? 1 : -1, gap: U.rint(0, 2), hit: false } : null;
      if (q.isNew) { this.phase = 'new'; this.pt = 2.2; this.speak(q.word.en); this.sfx('ding'); }
      else { this.phase = 'aim'; if (q.dir === 'en-de') this.speak(q.word.en); this.sfx('swish'); }
    }
    starPos(L) {
      const s = this.star; if (!s || s.t < 0 || s.hit) return null;
      const k = s.t / 3.6; if (k > 1) return null;
      const x = s.dir > 0 ? -30 * L.S + k * (L.W + 60 * L.S) : L.W + 30 * L.S - k * (L.W + 60 * L.S);
      return { x, y: (L.rail[s.gap] + L.rows[s.gap + 1]) / 2 + 6 * L.S + Math.sin(k * 14) * 8 * L.S };
    }
    play(dt) {
      const L = this.lay();
      this.moveRows(dt, L);
      this.gunA += (this.gunTA - this.gunA) * Math.min(1, dt * 20); this.recoil = Math.max(0, this.recoil - dt * 6);
      if (this.note) { this.note.t += dt; if (this.note.t > this.note.life) this.note = null; }
      if (this.star && this.phase === 'aim') this.star.t += dt;
      for (let i = this.corks.length - 1; i >= 0; i--) { const k = this.corks[i]; k.k += dt / 0.13; if (k.k >= 1) { this.corks.splice(i, 1); this.land(k); } }
      for (let i = this.holes.length - 1; i >= 0; i--) { this.holes[i].a -= dt * 0.5; if (this.holes[i].a <= 0) this.holes.splice(i, 1); }
      for (const t of this.targets) {
        t.t += dt; t.wob = Math.max(0, t.wob - dt * 2.5);
        if (t.st === 'rise' && this.phase !== 'new') { if (t.t > t.delay) t.up = Math.min(1, t.up + dt * 4); if (t.up >= 1) t.st = 'up'; }
        else if (t.st === 'down' || t.st === 'hit') { if (t.t > 0.12) t.up = Math.max(0, t.up - dt * 5); }
      }
      if (this.phase === 'wait') { this.pt -= dt; if (this.pt <= 0) this.newQ(); }
      else if (this.phase === 'new') { this.pt -= dt; if (this.pt <= 0) { this.phase = 'aim'; for (const t of this.targets) t.t = 0; this.sfx('swish'); } }
      else if (this.phase === 'aim') {
        this.qT += dt;
        if (this.qT > 11) {   // Zeit für diese Frage um → Lösung zeigen
          if (this.firstTry) { this.rec(this.q, false, { soft: true }); this.firstTry = false; this.miss(); }
          this.sfx('wrong'); this.speak(this.q.word.en);
          this.note = { text: 'Zu langsam – hier leuchtet es!', t: 0, life: 1.8, bad: true };
          this.tip = true; this.phase = 'show'; this.pt = 1.8;
        }
      } else if (this.phase === 'show') {
        this.pt -= dt;
        if (this.pt <= 0) { for (const t of this.targets) if (t.st !== 'hit') { t.st = 'down'; t.t = 0; } this.phase = 'wait'; this.pt = 0.45; }
      } else if (this.phase === 'after') { this.pt -= dt; if (this.pt <= 0) { this.phase = 'wait'; this.pt = 0.05; } }
    }
    idle(dt) { this.moveRows(dt * 0.6, this.lay()); }
    onEnd() { for (const t of this.targets) if (t.st !== 'hit') { t.st = 'down'; t.t = 0; } this.star = null; }
    endAnim(dt) { for (const t of this.targets) { t.t += dt; t.up = Math.max(0, t.up - dt * 4); } this.moveRows(dt * 0.4, this.lay()); }
    pick(x, y) {
      const L = this.lay(); let best = null, bd = 1e9;
      for (const t of this.targets) {
        if ((t.st !== 'up' && t.st !== 'rise') || t.up < 0.6) continue;
        const p = this.tPos(t, L), py = p.y + L.r * 0.95;
        const inPlate = Math.abs(x - p.x) < L.pw / 2 + 8 * L.S && Math.abs(y - py) < L.ph / 2 + 10 * L.S;
        const inDisc = Math.hypot(x - p.x, y - p.y) < L.r * 1.2;
        if (inPlate || inDisc) { const d = Math.hypot(x - p.x, y - (p.y + py) / 2); if (d < bd) { bd = d; best = t; } }
      }
      return best;
    }
    down(x, y) {
      const L = this.lay();
      if (y < L.signY - 10 * L.S || y > L.counterY + 10 * L.S) return;
      const gx = L.W / 2, gy = L.H - 40 * L.S;
      this.gunTA = Math.atan2(y - gy, x - gx); this.recoil = 1; this.sfx('shoot');
      const sp = this.starPos(L);
      let tgt = null;
      if (sp && Math.hypot(x - sp.x, y - sp.y) < 34 * L.S) tgt = 'star';
      else if (this.phase === 'aim' || this.phase === 'show') tgt = this.pick(x, y);
      const a = U.clamp(this.gunTA, -Math.PI + 0.25, -0.25);
      this.corks.push({ x0: gx + Math.cos(a) * 82 * L.S, y0: gy + Math.sin(a) * 82 * L.S, x, y, k: 0, tgt });
      if (tgt === 'star') this.star.hit = true;
      else if (tgt) tgt.locked = true;
    }
    land(k) {
      const L = this.lay(), S = L.S, t = k.tgt, q = this.q;
      if (t === 'star') {
        this.score += 50; this.fx.text(k.x, k.y - 28 * S, 'Bonus +50', '#fde047', 24 * S);
        this.fx.burst(k.x, k.y, { n: 22, colors: ['#fde047', '#fff', '#f59e0b'], shape: 'star', speed: 280, size: 6 });
        this.sfx('coin'); return;
      }
      if (!t || (t.st !== 'up' && t.st !== 'rise')) {   // daneben → Korken-Abdruck an der Wand
        this.holes.push({ x: k.x, y: k.y, a: 1 });
        this.fx.burst(k.x, k.y, { n: 6, colors: ['#d6b38a', '#a16207'], speed: 120, size: 3, grav: 600, life: 0.4 });
        return;
      }
      const p = this.tPos(t, L);
      if (t.o.ok) {
        t.st = 'hit'; t.t = 0; this.hits++;
        if (this.firstTry) {
          this.rec(q, true, { hesitant: q.isNew || this.qT > 4.5 });
          const prevM = this.mult();
          const pts = (100 + Math.round((1 - clamp01(this.qT / 6)) * 80)) * this.mult();
          this.hit(pts, p.x, p.y - 40 * S);
          if (this.mult() > prevM) { this.sfx('combo'); this.fx.text(L.W / 2, L.signY + L.signH + 30 * S, 'Treffer-Serie ×' + this.mult() + '!', '#fde047', 26 * S, { life: 1.3 }); }
        } else { this.score += 20; this.fx.text(p.x, p.y - 40 * S, '+20', '#86efac', 24 * S); }
        this.firstTry = false;
        this.sfx('pop'); this.sfx('right'); this.speak(q.word.en);
        this.fx.burst(p.x, p.y, { n: 20, colors: ['#ef4444', '#fff', '#fde047', '#b45309'], shape: 'rect', speed: 320, size: 6, up: 120 });
        this.fx.burst(p.x, p.y, { n: 10, colors: ['#fde047', '#fff'], shape: 'star', speed: 200, size: 5 });
        this.fx.ring(p.x, p.y, '#fff', L.r * 2.6);
        this.note = { text: '✓ ' + q.word.en + ' = ' + sd(q.word.de), t: 0, life: 1.0, bad: false };
        for (const o of this.targets) if (o !== t && o.st !== 'hit') { o.st = 'down'; o.t = 0; }
        this.phase = 'after'; this.pt = 0.75;
      } else {
        if (t.st === 'up' || t.st === 'rise') { t.st = 'wrong'; t.t = 0; t.wob = 1; }
        if (this.firstTry) { this.rec(q, false, { chosenKey: t.o.key }); this.firstTry = false; }
        this.miss(); this.sfx('wrong'); this.flash('#ef4444', 0.15);
        this.tip = true;   // richtige Scheibe leuchtet jetzt
        this.note = { text: 'Daneben! Triff die leuchtende Scheibe.', t: 0, life: 2.2, bad: true };
      }
    }

    drawBg(c) {
      const L = this.lay(), { W, H, S } = L;
      if (!this.wall || this.wall.W !== W || this.wall.H !== H) {
        const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3b2314'); g.addColorStop(0.5, '#5a3520'); g.addColorStop(1, '#3b2314');
        const v = c.createRadialGradient(W / 2, H * 0.5, H * 0.15, W / 2, H * 0.5, H * 0.75); v.addColorStop(0, 'rgba(255,200,120,0.2)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
        this.wall = { g, v, W, H };
      }
      c.fillStyle = this.wall.g; c.fillRect(0, 0, W, H);
      const pw = 44 * S;
      for (let i = 0; i * pw < W; i++) {
        c.fillStyle = i % 2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.03)'; c.fillRect(i * pw, 0, pw, H);
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(i * pw, 0, 1.5 * S, H);
        c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 1 * S; c.beginPath();
        for (let k = 0; k < 3; k++) { const x = i * pw + pw * (0.3 + k * 0.2); c.moveTo(x, 0); c.bezierCurveTo(x + 4 * S, H * 0.3, x - 4 * S, H * 0.6, x + 2 * S, H); }
        c.stroke();
      }
      c.fillStyle = this.wall.v; c.fillRect(0, 0, W, H);
      // Markise oben
      const aw = this.hudBottom + 8 * S, n = 8, sw = W / n;
      for (let i = 0; i < n; i++) {
        c.fillStyle = i % 2 ? '#fff1d6' : '#e63946'; c.fillRect(i * sw, 0, sw, aw);
        c.beginPath(); c.arc(i * sw + sw / 2, aw, sw / 2, 0, Math.PI); c.fill();
      }
      c.fillStyle = 'rgba(0,0,0,0.15)'; for (let i = 0; i < n; i++) { c.beginPath(); c.arc(i * sw + sw / 2, aw + 3 * S, sw / 2, 0.1, Math.PI - 0.1); c.lineWidth = 3 * S; c.strokeStyle = 'rgba(0,0,0,0.18)'; c.stroke(); }
      // Lichterkette
      c.strokeStyle = '#1f1309'; c.lineWidth = 2 * S; c.beginPath();
      const ly = aw + 22 * S;
      for (let x = 0; x <= W; x += 4) c.lineTo(x, ly + Math.sin((x / W) * Math.PI * 4) * 7 * S);
      c.stroke();
      const cols = ['#fde047', '#f87171', '#60a5fa', '#4ade80'];
      for (let i = 0; i < 14; i++) {
        const x = (i + 0.5) * W / 14, y = ly + Math.sin((x / W) * Math.PI * 4) * 7 * S + 6 * S, on = ((Math.floor(this.T * 3) + i) % 3) !== 0;
        if (on) { c.beginPath(); c.arc(x, y, 10 * S, 0, TAU); c.fillStyle = 'rgba(253,224,71,0.2)'; c.fill(); }
        c.beginPath(); c.ellipse(x, y, 4 * S, 5.5 * S, 0, 0, TAU); c.fillStyle = on ? cols[i % 4] : '#57534e'; c.fill();
      }
      for (const h of this.holes) { c.globalAlpha = h.a * 0.7; c.beginPath(); c.arc(h.x, h.y, 4 * S, 0, TAU); c.fillStyle = '#1c0f06'; c.fill(); }
      c.globalAlpha = 1;
    }
    drawGame(c) {
      const L = this.lay(), { W, H, S } = L, q = this.q;
      // Schild an Seilen
      const sw = Math.min(W - 52 * S, 340 * S), sx = (W - sw) / 2, bad = this.note && this.note.bad;
      c.strokeStyle = '#d6b38a'; c.lineWidth = 3 * S; c.beginPath(); c.moveTo(sx + 34 * S, L.signY - 34 * S); c.lineTo(sx + 34 * S, L.signY); c.moveTo(sx + sw - 34 * S, L.signY - 34 * S); c.lineTo(sx + sw - 34 * S, L.signY); c.stroke();
      shadowBox(c, sx, L.signY, sw, L.signH, 14 * S, bad ? '#b91c1c' : '#8b5a2b');
      U.rr(c, sx + 6 * S, L.signY + 6 * S, sw - 12 * S, L.signH - 12 * S, 10 * S); c.fillStyle = '#fff4dc'; c.fill();
      for (const xx of [sx + 13 * S, sx + sw - 13 * S]) { c.beginPath(); c.arc(xx, L.signY + 13 * S, 2.5 * S, 0, TAU); c.fillStyle = '#78350f'; c.fill(); }
      if ((this.state === 'play' || this.state === 'end') && q && this.phase !== 'new') {
        if (this.note) drawText(c, this.note.text, W / 2, L.signY + 21 * S, sw - 40 * S, 18 * S, { color: this.note.bad ? '#b91c1c' : '#15803d', weight: 900, max: 14 * S, lines: 1 });
        else label(c, askLabel('Triff', q), W / 2, L.signY + 21 * S, 12.5 * S, '#92400e', { weight: 800 });
        drawText(c, q.ask, W / 2, L.signY + 51 * S, sw - 40 * S, 36 * S, { color: '#431407', weight: 900, max: 32 * S, lines: 1 });
        if (this.phase === 'aim') { // Zeit-Uhr
          const k = 1 - clamp01(this.qT / 11), ux = sx + sw - 2 * S, uy = L.signY + 2 * S;
          c.beginPath(); c.arc(ux, uy, 15 * S, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2 * S; c.strokeStyle = '#78350f'; c.stroke();
          c.beginPath(); c.moveTo(ux, uy); c.arc(ux, uy, 11 * S, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.closePath();
          c.fillStyle = k > 0.3 ? '#f59e0b' : '#ef4444'; c.fill();
        }
      } else label(c, this.state === 'play' ? (this.phase === 'new' ? 'Neues Wort – merk es dir!' : 'Achtung …') : 'Gleich geht’s los!', W / 2, L.signY + L.signH / 2, 20 * S, '#92400e', { weight: 900 });
      // Schienen
      if (!this.railG || this.railG.S !== S) { const g = c.createLinearGradient(0, -6 * S, 0, 6 * S); g.addColorStop(0, '#e5e7eb'); g.addColorStop(0.5, '#6b7280'); g.addColorStop(1, '#374151'); this.railG = { g, S }; }
      for (let i = 0; i < 4; i++) {
        const ry = L.rail[i];
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, ry + 5 * S, W, 5 * S);
        c.save(); c.translate(0, ry); U.rr(c, -10, -6 * S, W + 20, 12 * S, 6 * S); c.fillStyle = this.railG.g; c.fill(); c.restore();
        c.fillStyle = '#1f2937'; const step = 16 * S, off = ((this.chain[i] % step) + step) % step;
        for (let x = -step + off; x < W + step; x += step) c.fillRect(x, ry - 1.5 * S, 7 * S, 3 * S);
        for (const xx of [8 * S, W - 8 * S]) { c.beginPath(); c.arc(xx, ry, 6 * S, 0, TAU); c.fillStyle = '#9ca3af'; c.fill(); c.lineWidth = 1.5 * S; c.strokeStyle = '#374151'; c.stroke(); }
      }
      for (const t of this.targets) this.drawTarget(c, t, L);
      const sp = this.starPos(L);
      if (sp) {
        c.save(); c.translate(sp.x, sp.y); c.rotate(this.T * 3);
        c.beginPath(); c.arc(0, 0, 26 * S, 0, TAU); c.fillStyle = 'rgba(253,224,71,0.25)'; c.fill();
        drawStar(c, 0, 0, 22 * S, '#facc15', '#a16207', 3 * S);
        c.restore();
      }
      // Tresen
      const cy = L.counterY;
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, cy - 6 * S, W, 6 * S);
      c.fillStyle = '#7a4a24'; c.fillRect(0, cy, W, 22 * S);
      c.fillStyle = '#b07440'; c.fillRect(0, cy, W, 6 * S);
      if (!this.cntG || this.cntG.H !== H) { const g = c.createLinearGradient(0, cy + 22 * S, 0, H); g.addColorStop(0, '#be123c'); g.addColorStop(1, '#4c0519'); this.cntG = { g, H }; }
      c.fillStyle = this.cntG.g; c.fillRect(0, cy + 22 * S, W, H - cy);
      c.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < W; x += 36 * S) c.fillRect(x + 18 * S, cy + 22 * S, 10 * S, H);
      c.strokeStyle = '#fbbf24'; c.lineWidth = 3 * S; c.beginPath(); for (let x = 0; x <= W; x += 30 * S) { c.moveTo(x, cy + 22 * S); c.quadraticCurveTo(x + 15 * S, cy + 40 * S, x + 30 * S, cy + 22 * S); } c.stroke();
      // Preise auf dem Tresen (eigene kleine Kuscheltiere)
      this.drawPrize(c, W - 46 * S, cy + 2 * S, S, '#60a5fa', 0);
      this.drawPrize(c, W - 92 * S, cy + 2 * S, S * 0.8, '#f472b6', 1);
      // Treffer-Tafel
      U.rr(c, 16 * S, H - 64 * S, 92 * S, 44 * S, 12 * S); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fill();
      label(c, 'Treffer', 62 * S, H - 51 * S, 11 * S, '#fde68a', { weight: 800 });
      label(c, String(this.hits), 62 * S, H - 32 * S, 18 * S, '#fff', { weight: 900 });
      for (const k of this.corks) {
        const e = easeOut(k.k), x = U.lerp(k.x0, k.x, e), y = U.lerp(k.y0, k.y, e), r = (7 - e * 3) * S;
        c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0, 0, TAU); c.fillStyle = '#d6a76c'; c.fill(); c.lineWidth = 1.5 * S; c.strokeStyle = '#7c4a1e'; c.stroke();
      }
      this.drawGun(c, L);
      if (this.phase === 'new' && q) this.drawNewWord(c, q, 1 - this.pt / 2.2, (L.cy[1] + L.cy[2]) / 2);
    }
    drawPrize(c, x, y, s, col, kind) {   // rundes Plüsch-Monster mit Ohren
      const b = Math.sin(this.T * 3 + kind) * 1.5 * s;
      c.save(); c.translate(x, y - b);
      c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 2 * s;
      for (const e of [-1, 1]) { c.beginPath(); c.ellipse(e * 11 * s, -34 * s, 6 * s, 9 * s, e * 0.4, 0, TAU); c.fill(); c.stroke(); }
      c.beginPath(); c.ellipse(0, -18 * s, 18 * s, 18 * s, 0, 0, TAU); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(0, -12 * s, 10 * s, 8 * s, 0, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
      c.fillStyle = '#111'; for (const e of [-1, 1]) { c.beginPath(); c.arc(e * 6 * s, -22 * s, 2.4 * s, 0, TAU); c.fill(); }
      c.beginPath(); c.arc(0, -15 * s, 2 * s, 0, TAU); c.fill();
      c.restore();
    }
    drawTarget(c, t, L) {
      if (t.up <= 0.01) return;
      const S = L.S, p = this.tPos(t, L), r = L.r, base = L.rail[t.row];
      const fl = easeOutBack(t.up);   // Aufklappen am Scharnier der Schiene
      const wob = t.wob > 0 ? Math.sin(t.wob * 26) * 0.14 * t.wob : 0;
      c.save(); c.translate(p.x, base); c.rotate(wob); c.scale(1, fl); c.translate(-p.x, -base);
      // Halter
      c.fillStyle = '#374151'; c.fillRect(p.x - 4 * S, p.y, 8 * S, base - p.y);
      U.rr(c, p.x - 12 * S, base - 8 * S, 24 * S, 10 * S, 3 * S); c.fillStyle = '#4b5563'; c.fill();
      const glow = this.tip && t.o.ok && t.st !== 'hit', bad = t.st === 'wrong';
      if (glow) {
        const pl = 0.5 + 0.5 * Math.sin(this.T * 10);
        c.beginPath(); c.arc(p.x, p.y + r * 0.5, r * (1.7 + pl * 0.2), 0, TAU); c.fillStyle = 'rgba(253,224,71,' + (0.3 + pl * 0.3) + ')'; c.fill();
      }
      // Scheibe
      c.beginPath(); c.arc(p.x + 2 * S, p.y + 3 * S, r, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
      const rings = bad ? ['#6b7280', '#e5e7eb', '#6b7280', '#e5e7eb', '#6b7280'] : ['#dc2626', '#fff', '#dc2626', '#fff', '#dc2626'];
      for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(p.x, p.y, r * (1 - i * 0.19), 0, TAU); c.fillStyle = rings[i]; c.fill(); }
      c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.lineWidth = 2.5 * S; c.strokeStyle = bad ? '#374151' : '#450a0a'; c.stroke();
      c.beginPath(); c.ellipse(p.x - r * 0.35, p.y - r * 0.45, r * 0.25, r * 0.12, -0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
      // Wort-Schild unter der Scheibe
      const pw = L.pw, ph = L.ph, py = p.y + r * 0.95;
      U.rr(c, p.x - pw / 2 + 2 * S, py - ph / 2 + 4 * S, pw, ph, 10 * S); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fill();
      U.rr(c, p.x - pw / 2, py - ph / 2, pw, ph, 10 * S); c.fillStyle = glow ? '#fef08a' : bad ? '#d1d5db' : '#fffbeb'; c.fill();
      c.lineWidth = 3 * S; c.strokeStyle = glow ? '#ca8a04' : bad ? '#6b7280' : '#92400e'; c.stroke();
      drawText(c, t.o.text, p.x, py + 1 * S, pw - 16 * S, ph - 8 * S, { color: bad ? '#6b7280' : '#1c1917', weight: 900, max: 22 * S });
      if (bad) { c.lineCap = 'round'; c.lineWidth = 5 * S; c.strokeStyle = '#ef4444'; crossPath(c, p.x, p.y, 30 * S); c.stroke(); c.lineCap = 'butt'; }
      c.restore();
    }
    drawGun(c, L) {
      const S = L.S, gx = L.W / 2, gy = L.H - 40 * S;
      const a = U.clamp(this.gunA, -Math.PI + 0.25, -0.25), rc = this.recoil * 10 * S;
      // Halterung
      c.beginPath(); c.ellipse(gx, gy + 18 * S, 40 * S, 12 * S, 0, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
      c.save(); c.translate(gx, gy); c.rotate(a + Math.PI / 2); c.translate(0, rc);
      U.rr(c, -9 * S, -78 * S, 18 * S, 66 * S, 5 * S); c.fillStyle = '#374151'; c.fill(); c.lineWidth = 2 * S; c.strokeStyle = '#111827'; c.stroke();
      c.fillStyle = '#9ca3af'; c.fillRect(-5 * S, -74 * S, 3 * S, 58 * S);
      U.rr(c, -11 * S, -84 * S, 22 * S, 10 * S, 3 * S); c.fillStyle = '#1f2937'; c.fill();
      c.beginPath(); c.ellipse(0, -86 * S, 6 * S, 3 * S, 0, 0, TAU); c.fillStyle = this.recoil > 0.2 ? '#111' : '#d6a76c'; c.fill();
      c.beginPath(); c.moveTo(-16 * S, -18 * S); c.lineTo(16 * S, -18 * S); c.lineTo(20 * S, 24 * S); c.quadraticCurveTo(0, 34 * S, -20 * S, 24 * S); c.closePath();
      c.fillStyle = '#92400e'; c.fill(); c.lineWidth = 2.5 * S; c.strokeStyle = '#451a03'; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 2 * S; c.beginPath(); c.moveTo(-8 * S, -12 * S); c.lineTo(-10 * S, 20 * S); c.stroke();
      if (this.recoil > 0.6) { c.beginPath(); c.arc(0, -96 * S, 12 * S * this.recoil, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fill(); }
      c.restore();
    }
  }

  // ------------------------------------------------------------------ Registrierung
  VR.MiniGames = VR.MiniGames || {};
  VR.MiniGames.rain = { id: 'rain', name: 'Wort-Regen', icon: '🌧️', desc: 'Fang die richtige Übersetzung mit dem Korb!', minWords: 6, create(host) { return new Rain(host); } };
  VR.MiniGames.swipe = { id: 'swipe', name: 'Blitz-Check', icon: '⚡', desc: 'Stimmt das Wortpaar? Wisch nach rechts oder links!', minWords: 6, create(host) { return new Swipe(host); } };
  VR.MiniGames.pop = { id: 'pop', name: 'Schießbude', icon: '🎯', desc: 'Triff die Zielscheibe mit dem richtigen Wort!', minWords: 6, create(host) { return new Pop(host); } };
  VR.MiniGames._actionHelpers = { layoutText, drawText };
})();
