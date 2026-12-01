// Vokabel-Runner v3 – Bonus-Mini-Spiele „Knobeln“: odd (Was passt nicht?), memory (Wort-Paare), spell (Buchstaben-Salat).
// Schnittstelle siehe DESIGN.md §10:
//   VR.MiniGames.odd.create(host) → { start, update(dt), draw(ctx), pointerDown/Move/Up(x, y), stop }
//   host = { canvas, ctx, W, H, quiz, words, dir, record(word, ok, dir[, info]), speak(en), sfx(name), finish({score, coins, correct, wrong}) }
// Wörter kommen ausschließlich über host.quiz (next / pickWords), Ergebnisse gehen über host.record.
// Optionales 4. Argument von record: { hesitant, chosenKey, soft } (wie VR.Quiz#record) – ein Host darf es ignorieren.
'use strict';
(function () {
  const U = VR.util;
  const TAU = Math.PI * 2;
  const F = (w, s) => w + ' ' + Math.max(1, Math.round(s)) + 'px system-ui, "Segoe UI", Roboto, sans-serif';
  const sd = de => (typeof shortDe === 'function' ? shortDe(de) : String(de).split(/\s*;\s*/)[0]);
  const spk = en => (typeof speakText === 'function' ? speakText(en) : String(en));
  const c01 = k => (k < 0 ? 0 : k > 1 ? 1 : k);
  const easeOut = k => 1 - Math.pow(1 - c01(k), 3);
  const easeIn = k => c01(k) * c01(k) * c01(k);
  const easeBack = k => { k = c01(k); const s = 1.70158; k -= 1; return k * k * ((s + 1) * k + s) + 1; };
  const easeElastic = k => { k = c01(k); if (k === 0 || k === 1) return k; return Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * (TAU / 3)) + 1; };
  const forms = s => (VR.Quiz && VR.Quiz.forms ? VR.Quiz.forms(s) : [String(s).toLowerCase()]);

  // zwei Einträge mit gleicher Bedeutung/Schreibweise dürfen nicht gleichzeitig vorkommen (sonst wäre das Spiel unfair)
  function overlaps(a, b) {
    if (a.key === b.key) return true;
    const ae = forms(a.en), be = forms(b.en), ad = forms(a.de), bd = forms(b.de);
    return ae.some(x => be.includes(x)) || ad.some(x => bd.includes(x)) || sd(a.de).toLowerCase() === sd(b.de).toLowerCase();
  }
  // n Wörter über das Lernsystem: zuerst die wichtigsten (fällig/schwach), Überschneidungen raus.
  // minAll fehlt: notfalls aus allen Wörtern auffüllen (nur Anzeige, z. B. Füllpaare).
  // minAll = Zahl: nur aus dem gewählten Wortpool; fremde Wörter erst, wenn sonst weniger als minAll da wären.
  function fetchWords(quiz, n, filter, avoid, minAll) {
    avoid = avoid || [];
    const ok = w => (!filter || filter(w)) && !avoid.some(a => a.key === w.key);
    const out = [];
    let cap = n;
    const add = w => { if (out.length < cap && !out.some(o => overlaps(o, w)) && !avoid.some(a => overlaps(a, w))) out.push(w); };
    quiz.pickWords(n, ok).forEach(add);
    if (out.length < n) quiz.pickWords(n * 5, ok).forEach(add);
    if (minAll != null) cap = Math.min(n, minAll);
    if (out.length < cap && quiz.all) {
      // zuerst Wörter aus denselben Units wie der Pool, dann der Rest
      const units = new Set((quiz.pool || []).map(w => w.unit));
      const rest = U.shuffle(quiz.all.filter(ok));
      rest.filter(w => units.has(w.unit)).forEach(add);
      rest.forEach(add);
    }
    return out;
  }
  // gehört das Wort zum gewählten Wortpool? (Wörter von außerhalb werden nur gezeigt, nie gespeichert)
  function inPool(quiz, w) {
    if (!quiz || !w || !quiz.pool || !quiz.pool.length) return true;
    return quiz.pool.some(p => p.key === w.key);
  }
  function findWord(quiz, key) {
    return (quiz.pool && quiz.pool.find(w => w.key === key)) || (quiz.all && quiz.all.find(w => w.key === key)) || null;
  }
  function wrapLines(c, text, maxW) {
    const ws = String(text).split(' '), lines = []; let cur = '';
    for (const w of ws) { const t = cur ? cur + ' ' + w : w; if (cur && c.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines;
  }
  // Text in Box einpassen; „a / b“ wird bevorzugt an der Schrägstrich-Stelle umbrochen, Schrift max. maxSize
  function fitRows(c, text, x, y, w, h, color, maxSize) {
    maxSize = maxSize || 30;
    const cands = [], sl = String(text).split(' / '), ws = [];
    // ein einzelnes „/“ oder „…“ bleibt am Wort davor hängen (sonst stünde es allein in einer Zeile)
    for (const t of String(text).split(' ')) { if (/^(\/|\.\.\.|…)$/.test(t) && ws.length) ws[ws.length - 1] += ' ' + t; else ws.push(t); }
    cands.push({ rows: [text], bonus: 1 });
    if (sl.length > 1) cands.push({ rows: sl.map((r, i) => (i < sl.length - 1 ? r + ' /' : r)), bonus: 1.2 });
    for (let n = 2; n <= 3 && ws.length >= n; n++) {
      const per = Math.ceil(ws.length / n), rows = [];
      for (let i = 0; i < ws.length; i += per) rows.push(ws.slice(i, i + per).join(' '));
      cands.push({ rows, bonus: 1 });
    }
    let best = null;
    for (const cd of cands) {
      let size = Math.min(maxSize, h / (cd.rows.length * 1.18));
      c.font = F(800, 20);
      for (const r of cd.rows) { const mw = c.measureText(r).width; if (mw > 0) size = Math.min(size, 20 * w / mw); }
      const score = Math.min(maxSize, size * cd.bonus);   // einzeilig bevorzugt, solange es groß genug passt
      if (!best || score > best.score + 0.01) best = { rows: cd.rows, size, score };
    }
    c.font = F(800, best.size); c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    const n = best.rows.length;
    best.rows.forEach((r, i) => c.fillText(r, x, y + (i - (n - 1) / 2) * best.size * 1.15));
    return best.size;
  }
  function starPath(c, x, y, r, rot) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (rot || 0) + i * Math.PI / 5, rr = i % 2 ? r * 0.47 : r;
      if (i) c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
  }
  function drawCoin(c, x, y, r) {
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, '#fff6b0'); g.addColorStop(0.55, '#fbbf24'); g.addColorStop(1, '#b7791f');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.strokeStyle = '#92580c'; c.lineWidth = Math.max(1, r * 0.14); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(1, r * 0.12);
    c.beginPath(); c.arc(x, y, r * 0.6, Math.PI * 1.1, Math.PI * 1.6); c.stroke();
  }
  function shadowFill(c, color, blur, oy, fill) {
    c.save(); c.shadowColor = color; c.shadowBlur = blur; c.shadowOffsetY = oy; c.fillStyle = fill; c.fill(); c.restore();
  }
  // kleines Lautsprecher-Symbol (selbst gezeichnet, kein Emoji)
  function speaker(c, x, y, s, color) {
    c.save(); c.fillStyle = color; c.strokeStyle = color; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - s * 0.5, y - s * 0.18); c.lineTo(x - s * 0.22, y - s * 0.18); c.lineTo(x + s * 0.08, y - s * 0.45);
    c.lineTo(x + s * 0.08, y + s * 0.45); c.lineTo(x - s * 0.22, y + s * 0.18); c.lineTo(x - s * 0.5, y + s * 0.18); c.closePath(); c.fill();
    c.lineWidth = s * 0.12;
    c.beginPath(); c.arc(x + s * 0.12, y, s * 0.28, -0.8, 0.8); c.stroke();
    c.beginPath(); c.arc(x + s * 0.12, y, s * 0.52, -0.8, 0.8); c.stroke();
    c.restore();
  }
  function checkMark(c, x, y, s, color, lw) {
    c.save(); c.strokeStyle = color; c.lineWidth = lw || s * 0.22; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x - s * 0.42, y + s * 0.02); c.lineTo(x - s * 0.12, y + s * 0.32); c.lineTo(x + s * 0.45, y - s * 0.33); c.stroke(); c.restore();
  }
  function crossMark(c, x, y, s, color, lw) {
    c.save(); c.strokeStyle = color; c.lineWidth = lw || s * 0.22; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - s * 0.33, y - s * 0.33); c.lineTo(x + s * 0.33, y + s * 0.33);
    c.moveTo(x + s * 0.33, y - s * 0.33); c.lineTo(x - s * 0.33, y + s * 0.33); c.stroke(); c.restore();
  }

  // ======================================================================
  // Grundgerüst: Countdown, Zeitbalken, Punkte, Partikel, Endbildschirm
  // ======================================================================
  const INTRO = 4.2, END_T = 4.0, INTRO_MAX = 12;
  class Base {
    constructor(host, def) {
      this.h = host; this.def = def;
      this.t = 0; this.pt = 0; this.phase = 'idle';
      this.timeLeft = def.time; this.holdClock = false;
      this.score = 0; this.shownScore = 0; this.correct = 0; this.wrong = 0; this.combo = 0; this.bestCombo = 0;
      this.fx = []; this.floats = []; this.finished = false; this.stopped = false;
      this.lastCount = -1; this.lastTick = 0; this.starsPlayed = 0; this.endReason = ''; this.stars = 0;
      this.shakeT = 0; this.bg = null; this.bgKey = '';
    }
    get W() { return this.h.W || (this.h.canvas && this.h.canvas.clientWidth) || 400; }
    get FH() { return this.h.H || (this.h.canvas && this.h.canvas.clientHeight) || 800; }   // volle Höhe
    get ST() { return Math.max(0, this.h.safeTop || 0); }                                      // Kamera-Loch/Statusleiste
    get H() { return this.FH - this.ST; }                                                       // Spielfläche unter dem sicheren Rand
    sfx(n) { try { if (this.h.sfx) this.h.sfx(n); } catch (e) { /* Ton ist optional */ } }
    say(en) { try { if (this.h.speak && en) this.h.speak(spk(en)); } catch (e) { /* Sprache optional */ } }
    rec(word, ok, dir, info) { try { if (this.h.record && word && inPool(this.h.quiz, word)) this.h.record(word, ok, dir, info || {}); } catch (e) { /* Host-Fehler nicht ins Spiel tragen */ } }

    start() {
      if (this.phase !== 'idle') return;
      this.phase = 'intro'; this.pt = 0;
      this.init();
    }
    stop() { this.stopped = true; }
    end(reason) {
      if (this.phase === 'end') return;
      this.phase = 'end'; this.pt = 0; this.endReason = reason; this.holdClock = true;
      const tot = this.correct + this.wrong, rate = tot ? this.correct / tot : 0;
      this.stars = this.correct === 0 ? 0 : 1 + (rate >= 0.7 && this.correct >= this.def.goal * 0.5 ? 1 : 0) + (rate >= 0.9 && this.correct >= this.def.goal * 0.75 ? 1 : 0);
      this.onEnd && this.onEnd();
      this.sfx(reason === 'done' ? 'level' : 'finish');
    }
    finishOnce() {
      if (this.finished) return;
      this.finished = true;
      const res = { score: Math.round(this.score), coins: Math.round(this.score / 20) + this.stars * 5, correct: this.correct, wrong: this.wrong };
      try { this.h.finish(res); } catch (e) { /* ignorieren */ }
    }
    addScore(n, x, y, color) {
      this.score += n;
      if (x != null) this.float('+' + n, x, y, color || '#fde047', 26);
    }
    float(text, x, y, color, size) { this.floats.push({ text, x, y, color, size: size || 24, life: 0, max: 1.1 }); }
    burst(x, y, n, colors, kind, power) {
      power = power || 1;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = (80 + Math.random() * 260) * power;
        this.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * power, life: 0, max: 0.7 + Math.random() * 0.7,
          color: U.pick(colors), size: 3 + Math.random() * 5, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14, kind: kind || 'conf' });
      }
    }
    ring(x, y, r, color) { this.fx.push({ x, y, r, color, life: 0, max: 0.55, kind: 'ring' }); }

    update(dt) {
      if (this.stopped || this.phase === 'idle') return;
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      this.t += dt; this.pt += dt;
      if (this.phase === 'intro') {
        // Anleitung wartet aufs Antippen (Sicherheits-Zeitlimit INTRO_MAX), danach Countdown 3-2-1
        if (!this.introGo && this.pt >= 1.2) {
          this.introWait = (this.introWait || 0) + dt;
          if (this.introWait < INTRO_MAX) this.pt = 1.2; else this.introGo = true;
        }
        if (this.introGo && this.pt >= 1.2) {
          const n = Math.floor(this.pt - 1.2);
          if (n !== this.lastCount && n < 3) { this.lastCount = n; this.sfx('countdown'); }
        }
        if (this.pt >= INTRO) { this.phase = 'play'; this.pt = 0; this.sfx('swoosh'); this.onPlay(); }
      } else if (this.phase === 'play') {
        if (!this.holdClock) this.timeLeft = Math.max(0, this.timeLeft - dt);
        const s = Math.ceil(this.timeLeft);
        if (this.timeLeft <= 5 && this.timeLeft > 0 && s !== this.lastTick) { this.lastTick = s; this.sfx('tick'); }
        this.step(dt);
        if (this.phase === 'play' && this.timeLeft <= 0) this.end('time');
      } else if (this.phase === 'end') {
        this.step(dt);
        for (let i = this.starsPlayed; i < 3; i++) {
          if (this.pt >= 0.75 + i * 0.32) { this.starsPlayed = i + 1; if (i < this.stars) { this.sfx('star'); this.endStarFx(i); } } else break;
        }
        if (this.pt >= END_T) this.finishOnce();
      }
      this.shownScore += (this.score - this.shownScore) * Math.min(1, dt * 7);
      if (Math.abs(this.score - this.shownScore) < 0.5) this.shownScore = this.score;
      if (this.shakeT > 0) this.shakeT -= dt;
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const p = this.fx[i]; p.life += dt;
        if (p.life >= p.max) { this.fx.splice(i, 1); continue; }
        if (p.kind !== 'ring') { p.vy += 520 * dt; p.vx *= 1 - dt * 1.6; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
      }
      for (let i = this.floats.length - 1; i >= 0; i--) { const f = this.floats[i]; f.life += dt; if (f.life >= f.max) this.floats.splice(i, 1); }
    }

    pointerDown(x, y) {
      if (this.stopped) return;
      if (this.phase === 'intro') { if (this.pt >= 0.6 && !this.introGo) { this.introGo = true; this.pt = Math.max(this.pt, 1.2); this.sfx('click'); } return; }
      if (this.phase === 'play') this.tap(x, y - this.ST);
    }
    pointerMove(x, y) { this.px = x; this.py = y - this.ST; }
    pointerUp() { /* Spiele reagieren auf das Antippen */ }

    // ---- Zeichnen ----
    cachedBg(c, W, H) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), key = W + 'x' + H + '@' + dpr;
      if (key !== this.bgKey) {
        const off = document.createElement('canvas');
        off.width = Math.max(1, Math.round(W * dpr)); off.height = Math.max(1, Math.round(H * dpr));
        const g = off.getContext('2d'); g.scale(dpr, dpr);
        this.paintBg(g, W, H);
        this.bg = off; this.bgKey = key;
      }
      c.drawImage(this.bg, 0, 0, W, H);
    }
    draw(c) {
      c = c || this.h.ctx;
      const W = this.W, H = this.H, ST = this.ST;
      c.save();
      c.textBaseline = 'middle';
      this.cachedBg(c, W, H + ST);
      this.drawBgAnim && this.drawBgAnim(c, W, H + ST);
      if (ST) c.translate(0, ST);
      if (this.phase === 'play' || this.phase === 'end') {
        c.save();
        if (this.shakeT > 0) { const k = this.shakeT * 22; c.translate(Math.sin(this.t * 70) * k, Math.cos(this.t * 53) * k * 0.4); }
        this.render(c, W, H);
        c.restore();
      }
      this.drawHud(c, W, H);
      this.drawFx(c);
      if (this.phase === 'intro') this.drawIntro(c, W, H);
      if (this.phase === 'play' && this.pt < 0.8) this.drawGo(c, W, H);
      if (this.phase === 'end') this.drawEnd(c, W, H);
      c.restore();
    }
    drawFx(c) {
      for (const p of this.fx) {
        const k = p.life / p.max;
        if (p.kind === 'ring') {
          c.globalAlpha = 1 - k; c.strokeStyle = p.color; c.lineWidth = 6 * (1 - k) + 1;
          c.beginPath(); c.arc(p.x, p.y, p.r * (0.6 + easeOut(k) * 0.9), 0, TAU); c.stroke(); continue;
        }
        c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        c.fillStyle = p.color;
        if (p.kind === 'spark') { starPath(c, p.x, p.y, p.size * 1.3, p.rot); c.fill(); }
        else { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9); c.restore(); }
      }
      c.globalAlpha = 1;
      for (const f of this.floats) {
        const k = f.life / f.max, y = f.y - easeOut(k) * 60, sc = k < 0.15 ? easeBack(k / 0.15) : 1;
        c.globalAlpha = k > 0.65 ? (1 - k) / 0.35 : 1;
        c.font = F(900, f.size * sc); c.textAlign = 'center';
        c.lineWidth = 5; c.strokeStyle = 'rgba(20,16,50,.75)'; c.lineJoin = 'round';
        c.strokeText(f.text, f.x, y); c.fillStyle = f.color; c.fillText(f.text, f.x, y);
      }
      c.globalAlpha = 1;
    }
    drawHud(c, W, H) {
      const d = this.def, top = 12;
      // Titel links
      c.font = F(800, 15);
      const tw = c.measureText(d.name).width, pw = tw + 52;
      U.rr(c, 12, top, pw, 38, 19); shadowFill(c, 'rgba(0,0,0,.28)', 8, 3, 'rgba(255,255,255,.95)');
      const ig = c.createLinearGradient(0, top + 4, 0, top + 34);
      ig.addColorStop(0, U.shade(d.accent, 0.25)); ig.addColorStop(1, U.shade(d.accent, -0.15));
      c.fillStyle = ig; c.beginPath(); c.arc(12 + 19, top + 19, 15, 0, TAU); c.fill();
      c.font = F(400, 16); c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(d.icon, 12 + 19, top + 20);
      c.font = F(800, 15); c.textAlign = 'left'; c.fillStyle = '#1f2340'; c.fillText(d.name, 12 + 40, top + 20);
      // Punkte rechts
      const st = String(Math.round(this.shownScore));
      c.font = F(900, 18);
      const sw = Math.max(58, c.measureText(st).width + 48), sx = W - 12 - sw;
      U.rr(c, sx, top, sw, 38, 19); shadowFill(c, 'rgba(0,0,0,.28)', 8, 3, 'rgba(255,255,255,.95)');
      const bump = this.score > this.shownScore + 1 ? 1.15 : 1;
      c.save(); c.translate(sx + 20, top + 19); c.scale(bump, bump);
      starPath(c, 0, 0, 11, 0); c.fillStyle = '#fbbf24'; c.fill(); c.strokeStyle = '#d97706'; c.lineWidth = 1.5; c.stroke();
      c.restore();
      c.textAlign = 'right'; c.fillStyle = '#1f2340'; c.fillText(st, sx + sw - 13, top + 20);
      // Zeitbalken
      const by = top + 50, bx = 30, bw = W - 46, bh = 16, frac = c01(this.timeLeft / this.def.time);
      U.rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = 'rgba(10,10,40,.35)'; c.fill();
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.stroke();
      if (frac > 0) {
        const col = frac > 0.5 ? '#34d399' : frac > 0.22 ? '#fbbf24' : '#f87171';
        const fw = Math.max(bh, (bw - 4) * frac);
        U.rr(c, bx + 2, by + 2, fw, bh - 4, (bh - 4) / 2); c.fillStyle = col; c.fill();
        U.rr(c, bx + 5, by + 3.5, Math.max(0, fw - 6), (bh - 4) * 0.35, 3); c.fillStyle = 'rgba(255,255,255,.45)'; c.fill();
      }
      c.font = F(900, 11); c.textAlign = 'right'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = 'rgba(15,20,50,.55)';
      c.strokeText(Math.ceil(this.timeLeft) + ' s', bx + bw - 8, by + bh / 2 + 0.5);
      c.fillStyle = '#fff'; c.fillText(Math.ceil(this.timeLeft) + ' s', bx + bw - 8, by + bh / 2 + 0.5);
      // Uhr
      const warn = this.phase === 'play' && this.timeLeft <= 5 && this.timeLeft > 0;
      const cs = warn ? 1 + Math.max(0, Math.sin(this.t * TAU * 2)) * 0.12 : 1;
      c.save(); c.translate(bx, by + bh / 2); c.scale(cs, cs);
      c.beginPath(); c.arc(0, 0, 15, 0, TAU); shadowFill(c, 'rgba(0,0,0,.3)', 6, 2, warn ? '#fee2e2' : '#fff');
      c.strokeStyle = warn ? '#ef4444' : d.accent; c.lineWidth = 3; c.stroke();
      c.strokeStyle = '#1f2340'; c.lineWidth = 2.2; c.lineCap = 'round';
      const a = -Math.PI / 2 + (1 - frac) * TAU;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); c.moveTo(0, 0); c.lineTo(0, -6); c.stroke();
      c.restore();
      if (this.hudExtra) this.hudExtra(c, W, H, by + bh + 12);
    }
    drawIntro(c, W, H) {
      const p = this.pt, d = this.def;
      const out = c01((p - (INTRO - 0.3)) / 0.3);
      c.fillStyle = 'rgba(12,10,40,' + (0.5 * (1 - out)) + ')'; c.fillRect(0, -this.ST, W, H + this.ST);
      const pw = Math.min(W - 40, 360), ph = 300, px = (W - pw) / 2;
      const py0 = H * 0.47 - ph / 2;
      const py = py0 - (1 - easeBack(p / 0.55)) * (H * 0.6) - easeIn(out) * 40;
      c.save(); c.globalAlpha = 1 - out;
      U.rr(c, px, py, pw, ph, 28); shadowFill(c, 'rgba(0,0,0,.4)', 24, 10, '#fff');
      // Kopf
      const cx = W / 2;
      const g = c.createLinearGradient(0, py - 46, 0, py + 46);
      g.addColorStop(0, U.shade(d.accent, 0.3)); g.addColorStop(1, U.shade(d.accent, -0.2));
      c.beginPath(); c.arc(cx, py + 4, 46, 0, TAU); shadowFill(c, 'rgba(0,0,0,.3)', 10, 4, g);
      c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke();
      const wob = Math.sin(this.t * 3) * 0.08;
      c.save(); c.translate(cx, py + 6); c.rotate(wob); c.font = F(400, 46); c.textAlign = 'center'; c.fillStyle = '#000'; c.fillText(d.icon, 0, 0); c.restore();
      c.font = F(900, 28); c.textAlign = 'center'; c.fillStyle = '#1f2340';
      c.fillText(d.name, cx, py + 78);
      c.font = F(600, 16); c.fillStyle = '#4b5170';
      const lines = wrapLines(c, d.hint, pw - 44);
      lines.forEach((l, i) => c.fillText(l, cx, py + 112 + i * 22));
      // Countdown
      const cy = py + ph - 62;
      if (!this.introGo) {
        // gut sichtbarer, sanft pulsierender Start-Knopf
        const pulse = 1 + Math.sin(this.t * 5) * 0.045, bw = Math.min(pw - 50, 250), bh = 54;
        c.save(); c.translate(cx, cy); c.scale(pulse, pulse);
        U.rr(c, -bw / 2, -bh / 2, bw, bh, bh / 2);
        const bg = c.createLinearGradient(0, -bh / 2, 0, bh / 2);
        bg.addColorStop(0, U.shade(d.accent, 0.18)); bg.addColorStop(1, U.shade(d.accent, -0.22));
        shadowFill(c, 'rgba(0,0,0,.3)', 10, 4, bg);
        c.font = F(900, 19); c.textAlign = 'center'; c.fillStyle = '#fff';
        c.fillText('Tippen zum Starten ▶', 0, 1);
        c.restore();
      } else {
        const n = 3 - Math.floor(p - 1.2), k = (p - 1.2) % 1;
        c.beginPath(); c.arc(cx, cy, 40, 0, TAU); c.fillStyle = U.shade(d.accent, 0.85); c.fill();
        c.strokeStyle = d.accent; c.lineWidth = 7; c.lineCap = 'round';
        c.beginPath(); c.arc(cx, cy, 40, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)); c.stroke();
        if (n >= 1) {
          const sc = 1 + (1 - easeOut(k / 0.3)) * 0.8;
          c.save(); c.translate(cx, cy + 2); c.scale(sc, sc);
          c.font = F(900, 44); c.fillStyle = U.shade(d.accent, -0.35); c.fillText(String(n), 0, 0); c.restore();
        }
      }
      c.restore();
    }
    drawGo(c, W, H) {
      const k = this.pt / 0.8, sc = 0.6 + easeBack(k / 0.35) * 0.6, a = k > 0.6 ? (1 - k) / 0.4 : 1;
      c.save(); c.globalAlpha = a; c.translate(W / 2, H * 0.45); c.scale(sc, sc); c.rotate(-0.06);
      c.font = F(900, 76); c.textAlign = 'center'; c.lineJoin = 'round';
      c.lineWidth = 14; c.strokeStyle = '#fff'; c.strokeText('Los!', 0, 0);
      c.lineWidth = 5; c.strokeStyle = U.shade(this.def.accent, -0.4); c.strokeText('Los!', 0, 0);
      c.fillStyle = this.def.accent; c.fillText('Los!', 0, 0);
      c.restore();
    }
    endStarFx(i) {
      const W = this.W, H = this.H, pw = Math.min(W - 40, 360), ph = 360, py = H * 0.47 - ph / 2;
      const x = W / 2 + (i - 1) * 76, y = py + 132 - (i === 1 ? 12 : 0);
      this.burst(x, y, 14, ['#fde047', '#fbbf24', '#fff'], 'spark', 0.7);
      this.ring(x, y, 34, '#fde047');
      if (i === this.stars - 1 && this.stars >= 2) this.burst(W / 2, py - 10, 60, ['#f472b6', '#60a5fa', '#34d399', '#fde047', '#a78bfa', '#fb923c'], 'conf', 1.3);
    }
    drawEnd(c, W, H) {
      const p = this.pt, d = this.def;
      c.fillStyle = 'rgba(12,10,40,' + Math.min(0.6, p * 1.4) + ')'; c.fillRect(0, -this.ST, W, H + this.ST);
      const pw = Math.min(W - 40, 360), ph = 360, px = (W - pw) / 2, py0 = H * 0.47 - ph / 2;
      const py = py0 - (1 - easeBack((p - 0.1) / 0.55)) * (H * 0.7);
      c.save();
      U.rr(c, px, py, pw, ph, 28); shadowFill(c, 'rgba(0,0,0,.45)', 26, 10, '#fff');
      // Band
      const title = this.endReason === 'done' ? (this.stars === 3 ? 'Spitze!' : 'Geschafft!') : 'Zeit um!';
      const bw = pw * 0.86, bx = (W - bw) / 2, bty = py - 18;
      c.fillStyle = U.shade(d.accent, -0.35);
      c.beginPath(); c.moveTo(bx - 16, bty + 10); c.lineTo(bx + 12, bty + 10); c.lineTo(bx + 12, bty + 52); c.lineTo(bx - 16, bty + 52); c.lineTo(bx - 4, bty + 31); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(bx + bw + 16, bty + 10); c.lineTo(bx + bw - 12, bty + 10); c.lineTo(bx + bw - 12, bty + 52); c.lineTo(bx + bw + 16, bty + 52); c.lineTo(bx + bw + 4, bty + 31); c.closePath(); c.fill();
      const g = c.createLinearGradient(0, bty, 0, bty + 46);
      g.addColorStop(0, U.shade(d.accent, 0.2)); g.addColorStop(1, U.shade(d.accent, -0.12));
      U.rr(c, bx, bty, bw, 46, 12); shadowFill(c, 'rgba(0,0,0,.3)', 8, 4, g);
      c.font = F(900, 26); c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(title, W / 2, bty + 24);
      const sub = this.stars === 3 ? 'Alles super gelöst!' : this.stars === 2 ? 'Richtig stark!' : this.stars === 1 ? 'Gut gemacht – weiter so!' : 'Beim nächsten Mal klappt’s!';
      c.font = F(700, 15); c.fillStyle = '#6b7090'; c.fillText(sub, W / 2, py + 54);
      // Sterne
      for (let i = 0; i < 3; i++) {
        const x = W / 2 + (i - 1) * 76, y = py + 132 - (i === 1 ? 12 : 0), r = i === 1 ? 34 : 28;
        starPath(c, x, y, r, 0); c.fillStyle = '#e5e7f0'; c.fill();
        const k = (p - 0.75 - i * 0.32) / 0.4;
        if (i < this.stars && k > 0) {
          const sc = easeElastic(k);
          c.save(); c.translate(x, y); c.scale(sc, sc);
          const sg = c.createLinearGradient(0, -r, 0, r);
          sg.addColorStop(0, '#fff3a3'); sg.addColorStop(0.5, '#fbbf24'); sg.addColorStop(1, '#f59e0b');
          starPath(c, 0, 0, r, 0); shadowFill(c, 'rgba(245,158,11,.6)', 14, 0, sg);
          c.strokeStyle = '#c2700a'; c.lineWidth = 2.5; c.lineJoin = 'round'; c.stroke();
          c.restore();
        }
      }
      // Punkte zählen hoch
      const sk = easeOut((p - 0.6) / 1.2), val = Math.round(this.score * sk);
      c.font = F(700, 14); c.fillStyle = '#8a8fb0'; c.fillText('PUNKTE', W / 2, py + 196);
      c.font = F(900, 40); c.fillStyle = '#1f2340'; c.fillText(String(val), W / 2, py + 228);
      // Richtig/Falsch
      const ry = py + 278;
      c.font = F(800, 16);
      const t1 = this.correct + ' richtig', t2 = this.wrong + ' falsch';
      const w1 = c.measureText(t1).width + 34, w2 = c.measureText(t2).width + 34, gap = 10, x0 = W / 2 - (w1 + w2 + gap) / 2;
      U.rr(c, x0, ry - 16, w1, 32, 16); c.fillStyle = '#dcfce7'; c.fill();
      U.rr(c, x0 + w1 + gap, ry - 16, w2, 32, 16); c.fillStyle = '#fee2e2'; c.fill();
      checkMark(c, x0 + 15, ry, 13, '#16a34a', 3); crossMark(c, x0 + w1 + gap + 15, ry, 14, '#dc2626', 3);
      c.textAlign = 'left'; c.fillStyle = '#166534'; c.fillText(t1, x0 + 26, ry + 1);
      c.fillStyle = '#991b1b'; c.fillText(t2, x0 + w1 + gap + 26, ry + 1);
      // Münzen
      const coins = Math.round(this.score / 20) + this.stars * 5, ck = c01((p - 1.9) / 0.35);
      if (ck > 0) {
        const cy = py + 324, sc = easeBack(ck);
        c.save(); c.translate(W / 2, cy); c.scale(sc, sc);
        c.font = F(900, 20);
        const txt = '+' + coins, tw = c.measureText(txt).width;
        drawCoin(c, -tw / 2 - 6, 0, 12);
        c.textAlign = 'left'; c.fillStyle = '#b45309'; c.fillText(txt, -tw / 2 + 12, 1);
        c.restore();
      }
      c.restore();
    }
  }

  // ======================================================================
  // ODD – Was passt nicht?
  // ======================================================================
  const ODD_ROUNDS = 8;
  class OddGame extends Base {
    constructor(host) {
      super(host, { id: 'odd', name: 'Was passt nicht?', icon: '🔍', time: 45, goal: ODD_ROUNDS, accent: '#7c3aed',
        hint: 'Drei Paare stimmen, eines ist falsch übersetzt. Finde das falsche Paar und tipp es an!' });
      this.round = 0; this.results = []; this.cards = []; this.oldCards = []; this.recentFill = [];
      this.state = 'wait'; this.stT = 0; this.rt = 0; this.q = null; this.drift = [];
      const r = U.seeded(7);
      for (let i = 0; i < 16; i++) this.drift.push({ x: r(), y: r(), s: 18 + r() * 40, v: 6 + r() * 14, a: 0.05 + r() * 0.08, rot: (r() - 0.5) * 0.6 });
    }
    init() { this.prepareRound(); }
    onPlay() { this.enterRound(); }
    prepareRound() {
      const quiz = this.h.quiz, LEN = 24;
      const okLen = w => w.en.length <= LEN && sd(w.de).length <= LEN;
      let q = null, wrongOpt = null;
      for (let tries = 0; tries < 4 && !wrongOpt; tries++) {
        q = quiz.next(2, { maxLen: LEN });
        wrongOpt = q && q.opts.find(o => !o.ok);
      }
      if (!wrongOpt) { this.next = null; return; }
      const wrongWord = findWord(quiz, wrongOpt.key) || { key: wrongOpt.key, en: wrongOpt.text, de: wrongOpt.text };
      // Füllpaare: nach Lernpriorität, aber nicht immer dieselben wie in den letzten Runden
      let fill = fetchWords(quiz, 3, okLen, [q.word, wrongWord].concat(this.recentFill));
      if (fill.length < 3) fill = fetchWords(quiz, 3, okLen, [q.word, wrongWord]);
      this.recentFill = fill.concat([q.word, wrongWord]);
      const cards = fill.map(w => ({ en: w.en, de: sd(w.de), word: w, odd: false }));
      const oddCard = q.dir === 'de-en'
        ? { en: wrongOpt.text, de: q.ask, fixSide: 'en', fix: q.answer }
        : { en: q.ask, de: wrongOpt.text, fixSide: 'de', fix: q.answer };
      oddCard.word = q.word; oddCard.odd = true;
      cards.push(oddCard);
      U.shuffle(cards);
      cards.forEach((cd, i) => { cd.i = i; cd.mark = null; cd.markT = 0; cd.shake = 0; cd.press = 0; });
      this.next = { q, wrongOpt, cards };
    }
    enterRound() {
      if (!this.next) { this.end('done'); return; }
      this.q = this.next.q; this.wrongOpt = this.next.wrongOpt; this.cards = this.next.cards; this.next = null;
      this.state = 'in'; this.stT = 0; this.rt = 0; this.holdClock = false;
      this.sfx('swish');
    }
    layout(W, H) {
      const top = 146, bottom = H - 22, gap = 14;
      const ch = Math.min(136, (bottom - top - gap * 3) / 4), cw = Math.min(W - 32, 480);
      const total = ch * 4 + gap * 3, y0 = top + Math.max(0, (bottom - top - total) / 2) * 0.5;
      return { x: (W - cw) / 2, y0, cw, ch, gap };
    }
    cardRect(i, W, H) { const L = this.layout(W, H); return { x: L.x, y: L.y0 + i * (L.ch + L.gap), w: L.cw, h: L.ch }; }
    tap(x, y) {
      if (this.state !== 'play') return;
      const W = this.W, H = this.H;
      const cd = this.cards.find(k => { const r = this.cardRect(k.i, W, H); return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; });
      if (!cd) return;
      cd.press = 1;
      const odd = this.cards.find(k => k.odd), r = this.cardRect(odd.i, W, H);
      const q = this.q;
      this.state = 'reveal'; this.stT = 0; this.holdClock = true;
      odd.mark = 'odd'; odd.markT = 0;
      if (cd.odd) {
        // richtig erkannt: Wort sitzt
        // neues Wort: lässt sich auch durch Ausschluss der drei anderen Paare finden → nur „wackelig“
        this.rec(q.word, true, q.dir, { hesitant: this.rt > 8 || !!q.isNew });
        this.correct++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
        const pts = 100 + Math.max(0, Math.round(80 - this.rt * 10)) + (this.combo >= 2 ? (this.combo - 1) * 25 : 0);
        this.addScore(pts, r.x + r.w / 2, r.y + r.h / 2, '#fde047');
        if (this.combo >= 2) { this.float('Serie ×' + this.combo + '!', r.x + r.w / 2, r.y - 4, '#f0abfc', 20); this.sfx('combo'); }
        this.results.push(true); this.sfx('right');
        this.burst(r.x + r.w - 34, r.y + r.h / 2, 22, ['#fde047', '#a78bfa', '#34d399', '#fff'], 'spark', 0.8);
        this.ring(r.x + r.w - 34, r.y + r.h / 2, 30, '#fde047');
        this.revealDur = 1.5;
      } else {
        // falsches Paar übersehen → die falsche Zuordnung wird als Verwechslung gespeichert
        this.rec(q.word, false, q.dir, { chosenKey: this.wrongOpt.key });
        // das angetippte (eigentlich richtige) Paar war unsicher
        this.rec(cd.word, false, 'en-de', { soft: true });
        this.wrong++; this.combo = 0; this.results.push(false);
        cd.mark = 'fine'; cd.markT = 0; cd.shake = 0.5;
        this.sfx('wrong'); this.shakeT = 0.25;
        this.revealDur = 2.6;
      }
      this.say(q.word.en);
      this.round++;
    }
    step(dt) {
      for (const cd of this.cards) { cd.markT += dt; if (cd.shake > 0) cd.shake -= dt; cd.press = Math.max(0, cd.press - dt * 5); }
      if (this.phase !== 'play') return;
      this.stT += dt;
      if (this.state === 'in' && this.stT > 0.55) { this.state = 'play'; this.stT = 0; }
      else if (this.state === 'play') this.rt += dt;
      else if (this.state === 'reveal' && this.stT > this.revealDur) {
        if (this.round >= ODD_ROUNDS) { this.end('done'); return; }
        this.state = 'out'; this.stT = 0; this.oldCards = this.cards; this.prepareRound(); this.sfx('swoosh');
      } else if (this.state === 'out' && this.stT > 0.32) { this.oldCards = []; this.enterRound(); }
    }
    onEnd() {
      if (this.endReason === 'done' && this.correct) {
        const bonus = Math.round(this.timeLeft) * 4;
        if (bonus > 0) { this.score += bonus; this.float('Zeitbonus +' + bonus, this.W / 2, 150, '#86efac', 22); }
      }
    }
    paintBg(c, W, H) {
      const g = c.createLinearGradient(0, 0, W * 0.3, H);
      g.addColorStop(0, '#3b1d8f'); g.addColorStop(0.55, '#24308f'); g.addColorStop(1, '#0d5f74');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      const glow = (x, y, r, col) => { const rg = c.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = rg; c.fillRect(0, 0, W, H); };
      glow(W * 0.15, H * 0.2, W * 0.8, 'rgba(236,72,153,.28)');
      glow(W * 0.9, H * 0.75, W * 0.9, 'rgba(45,212,191,.25)');
      glow(W * 0.5, H * 0.5, W * 0.7, 'rgba(255,255,255,.06)');
      // Punktraster
      c.fillStyle = 'rgba(255,255,255,.07)';
      for (let y = 10; y < H; y += 22) for (let x = (y / 22 % 2) * 11 + 6; x < W; x += 22) { c.beginPath(); c.arc(x, y, 1.3, 0, TAU); c.fill(); }
      // große Lupe als Wasserzeichen
      c.save(); c.translate(W * 0.78, H * 0.86); c.rotate(-0.6);
      c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 16;
      c.beginPath(); c.arc(0, 0, W * 0.2, 0, TAU); c.stroke();
      c.lineWidth = 26; c.lineCap = 'round'; c.beginPath(); c.moveTo(W * 0.2 + 8, 0); c.lineTo(W * 0.42, 0); c.stroke();
      c.restore();
    }
    drawBgAnim(c, W, H) {
      c.textAlign = 'center';
      for (const d of this.drift) {
        const y = ((d.y * (H + 80) - this.t * d.v) % (H + 80) + H + 80) % (H + 80) - 40;
        c.save(); c.translate(d.x * W + Math.sin(this.t * 0.6 + d.s) * 10, y); c.rotate(d.rot);
        c.globalAlpha = d.a; c.font = F(900, d.s); c.fillStyle = '#fff'; c.fillText('?', 0, 0); c.restore();
      }
      c.globalAlpha = 1;
    }
    hudExtra(c, W, H, y) {
      const n = ODD_ROUNDS, sp = 22, x0 = W / 2 - (n - 1) * sp / 2;
      for (let i = 0; i < n; i++) {
        const x = x0 + i * sp, res = this.results[i];
        c.beginPath(); c.arc(x, y + 4, 7, 0, TAU);
        if (res === true) { c.fillStyle = '#34d399'; c.fill(); checkMark(c, x, y + 4, 8, '#fff', 2); }
        else if (res === false) { c.fillStyle = '#f87171'; c.fill(); crossMark(c, x, y + 4, 8, '#fff', 2); }
        else if (i === this.round && this.phase === 'play') {
          const pulse = 1 + Math.sin(this.t * 6) * 0.15;
          c.beginPath(); c.arc(x, y + 4, 7 * pulse, 0, TAU); c.fillStyle = '#fff'; c.fill();
        } else { c.fillStyle = 'rgba(255,255,255,.25)'; c.fill(); }
      }
      if (this.phase === 'play' || this.phase === 'end') {
        c.font = F(800, 19); c.textAlign = 'center'; c.lineJoin = 'round';
        const txt = this.state === 'reveal' ? (this.results[this.results.length - 1] ? 'Richtig erkannt!' : 'Das hier war falsch:') : 'Welches Paar ist falsch?';
        c.lineWidth = 4; c.strokeStyle = 'rgba(20,10,60,.5)'; c.strokeText(txt, W / 2, y + 34);
        c.fillStyle = '#fff'; c.fillText(txt, W / 2, y + 34);
      }
    }
    render(c, W, H) {
      const draw = (cards, mode, k) => {
        for (const cd of cards) {
          const r = this.cardRect(cd.i, W, H);
          let dx = 0, alpha = 1;
          if (mode === 'in') { const kk = c01((k - cd.i * 0.07) / 0.42); dx = (1 - easeBack(kk)) * (W * 1.1); }
          else if (mode === 'out') { const kk = c01((k - cd.i * 0.04) / 0.26); dx = -easeIn(kk) * W * 1.2; alpha = 1 - kk * 0.5; }
          if (cd.shake > 0) dx += Math.sin(cd.shake * 60) * cd.shake * 18;
          c.globalAlpha = alpha;
          this.drawCard(c, cd, r.x + dx, r.y, r.w, r.h);
          c.globalAlpha = 1;
        }
      };
      if (this.state === 'out') draw(this.oldCards, 'out', this.stT);
      else draw(this.cards, this.state === 'in' ? 'in' : 'idle', this.stT);
    }
    drawCard(c, cd, x, y, w, h) {
      const pr = 1 - cd.press * 0.04;
      c.save(); c.translate(x + w / 2, y + h / 2); c.scale(pr, pr); c.translate(-w / 2, -h / 2);
      const isOdd = cd.mark === 'odd', fine = cd.mark === 'fine';
      const mk = easeOut(cd.markT / 0.35);
      const found = isOdd && this.results[this.results.length - 1] === true;
      // Leuchten
      if (isOdd) {
        const pulse = 0.6 + Math.sin(this.t * 7) * 0.4;
        U.rr(c, -4, -4, w + 8, h + 8, 24); c.fillStyle = found ? 'rgba(253,224,71,' + (0.55 * pulse) + ')' : 'rgba(248,113,113,' + (0.6 * pulse) + ')'; c.fill();
      }
      U.rr(c, 0, 0, w, h, 20);
      const bg = isOdd ? '#fff1f1' : fine ? '#effdf4' : '#ffffff';
      shadowFill(c, 'rgba(10,5,40,.4)', 16, 6, bg);
      // Unterkante (3D)
      c.save(); U.rr(c, 0, 0, w, h, 20); c.clip();
      c.fillStyle = 'rgba(80,60,160,.08)'; c.fillRect(0, h - 6, w, 6);
      c.restore();
      if (isOdd || fine) { U.rr(c, 1.5, 1.5, w - 3, h - 3, 19); c.strokeStyle = isOdd ? '#ef4444' : '#22c55e'; c.lineWidth = 3; c.stroke(); }
      // Zeilen
      const half = h / 2, padL = 58, tw = w - padL - (cd.mark ? 66 : 18);
      const tag = (ty, label, col) => {
        U.rr(c, 14, ty - 11, 34, 22, 11); c.fillStyle = col; c.fill();
        c.font = F(800, 11); c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(label, 31, ty + 0.5);
      };
      const enY = half * 0.5 + 2, deY = half * 1.5 - 2;
      tag(enY, 'EN', '#2563eb'); tag(deY, 'DE', '#ea580c');
      // Trennlinie mit „=“
      c.strokeStyle = '#e4e2f3'; c.lineWidth = 2; c.setLineDash([5, 5]);
      c.beginPath(); c.moveTo(14, half); c.lineTo(w - 14, half); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.arc(31, half, 10, 0, TAU); c.fillStyle = '#ede9fe'; c.fill();
      c.font = F(900, 14); c.textAlign = 'center'; c.fillStyle = '#6d28d9'; c.fillText(isOdd ? '≠' : '=', 31, half + 0.5);
      const cx = padL + tw / 2, th = half * 0.72;
      const line = (txt, ty, col, side) => {
        if (isOdd && cd.fixSide === side && mk > 0) {
          // falsche Angabe durchstreichen, richtige erscheint darunter
          c.globalAlpha = 1 - mk * 0.45;
          const wy = ty - half * 0.24 * mk;
          const s1 = U.fitText(c, txt, cx, wy, tw, th * (1 - mk * 0.55), '#a06060', 700);
          c.font = F(700, s1); const ww = Math.min(tw, c.measureText(txt).width);
          c.strokeStyle = '#ef4444'; c.lineWidth = 2.5;
          c.beginPath(); c.moveTo(cx - ww / 2 - 3, wy); c.lineTo(cx - ww / 2 - 3 + (ww + 6) * mk, wy); c.stroke();
          c.globalAlpha = mk;
          U.fitText(c, cd.fix, cx, ty + half * 0.2, tw, th * 0.72, '#15803d', 900);
          c.globalAlpha = 1;
        } else U.fitText(c, txt, cx, ty, tw, th, col, 800);
      };
      line(cd.en, enY, '#1e3a8a', 'en');
      line(cd.de, deY, '#9a3412', 'de');
      // Stempel
      if (cd.mark) {
        const sx = w - 36, sy = half, sc = 1 + (1 - easeOut(cd.markT / 0.25)) * 1.4;
        c.save(); c.translate(sx, sy); c.rotate(-0.25); c.scale(sc, sc); c.globalAlpha = c01(cd.markT / 0.12);
        c.beginPath(); c.arc(0, 0, 22, 0, TAU);
        shadowFill(c, 'rgba(0,0,0,.25)', 6, 2, isOdd ? '#ef4444' : '#22c55e');
        c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.stroke();
        if (isOdd) crossMark(c, 0, 0, 22, '#fff', 4.5); else checkMark(c, 0, 1, 22, '#fff', 4.5);
        c.restore();
        if (fine && cd.markT < 2.4) {
          c.font = F(800, 11); c.textAlign = 'center'; c.fillStyle = '#15803d'; c.fillText('stimmt', sx, sy + 34);
        }
      }
      c.restore();
    }
    _dbg() {
      const W = this.W, H = this.H;
      return { state: this.state, round: this.round, cards: this.cards.map(cd => Object.assign({ odd: cd.odd, en: cd.en, de: cd.de }, this.cardRect(cd.i, W, H))) };
    }
  }

  // ======================================================================
  // WORT-PAARE (id 'memory') – 6 Paare Englisch/Deutsch
  // ======================================================================
  const PAIRS = 6;
  const memOk = w => w.en.length <= 22 && sd(w.de).length <= 22;
  class MemoryGame extends Base {
    constructor(host) {
      super(host, { id: 'memory', name: 'Wort-Paare', icon: '🃏', time: 50, goal: PAIRS, accent: '#0d9488',
        hint: 'Deck zwei Karten auf. Finde immer das englische Wort und seine deutsche Übersetzung!' });
      this.cards = []; this.open = []; this.checkT = -1; this.missT = -1; this.moves = 0; this.found = 0;
      this.backCache = null; this.backKey = ''; this.faulted = new Set();
    }
    init() {
      const words = fetchWords(this.h.quiz, PAIRS, memOk, null, 3);
      this.pairs = words.length;
      this.def.goal = Math.max(1, words.length);
      const cards = [];
      words.forEach(w => {
        cards.push({ word: w, lang: 'en', text: w.en });
        cards.push({ word: w, lang: 'de', text: sd(w.de) });
      });
      U.shuffle(cards);
      cards.forEach((cd, i) => Object.assign(cd, { i, flip: 0, target: 0, matched: false, seen: false, wasSeen: false, shake: 0, matchT: -1, deal: 0 }));
      this.cards = cards;
    }
    onPlay() {
      if (!this.cards.length) { this.end('done'); return; }
      this.dealT = 0; this.sfx('swish');
    }
    grid(W, H) {
      const n = this.cards.length || PAIRS * 2, land = W > H * 0.9;
      const cols = land ? (n <= 6 ? 3 : 4) : (n <= 6 ? 2 : 3), rows = Math.ceil(n / cols);
      const top = 150, bottom = H - 24, gap = 12;
      let cw = (Math.min(W, land ? 760 : 560) - 40 - gap * (cols - 1)) / cols;
      let ch = Math.min(cw * 1.45, (bottom - top - gap * (rows - 1)) / rows);
      cw = Math.min(cw, ch / 1.05);
      const gw = cols * cw + (cols - 1) * gap, gh = rows * ch + (rows - 1) * gap;
      return { cols, rows, cw, ch, gap, x0: (W - gw) / 2, y0: top + (bottom - top - gh) / 2, gw, gh };
    }
    cardRect(i, W, H) {
      const G = this.grid(W, H), col = i % G.cols, row = Math.floor(i / G.cols);
      return { x: G.x0 + col * (G.cw + G.gap), y: G.y0 + row * (G.ch + G.gap), w: G.cw, h: G.ch };
    }
    partner(cd) { return this.cards.find(k => k !== cd && k.word.key === cd.word.key); }
    closeOpen() { for (const k of this.open) { k.target = 0; } this.open = []; this.missT = -1; }
    tap(x, y) {
      if (this.dealT < 0.2 + this.cards.length * 0.06) return;
      const W = this.W, H = this.H;
      const cd = this.cards.find(k => { const r = this.cardRect(k.i, W, H); return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; });
      if (!cd || cd.matched || cd.target === 1) return;
      if (this.open.length >= 2) { if (this.checkT > 0) return; this.closeOpen(); }
      cd.target = 1; cd.wasSeen = cd.seen; cd.seen = true;
      this.open.push(cd);
      this.sfx('swish');
      if (cd.lang === 'en') this.say(cd.word.en);
      if (this.open.length === 2) { this.moves++; this.checkT = 0.42; }
    }
    evaluate() {
      const [a, b] = this.open, W = this.W, H = this.H;
      const dir = a.lang === 'en' ? 'en-de' : 'de-en';
      if (a.word.key === b.word.key) {
        a.matched = b.matched = true; a.matchT = b.matchT = 0;
        // Zweite Karte noch nie gesehen → Glückstreffer: zählt nur „wackelig“
        const lucky = !b.wasSeen, hadFault = this.faulted.has(a.word.key);
        this.rec(a.word, true, dir, { hesitant: lucky || hadFault });
        this.correct++; this.found++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
        const ra = this.cardRect(a.i, W, H), rb = this.cardRect(b.i, W, H);
        const mx = (ra.x + ra.w / 2 + rb.x + rb.w / 2) / 2, my = (ra.y + ra.h / 2 + rb.y + rb.h / 2) / 2;
        const pts = 100 + (lucky ? 0 : 40) + (this.combo >= 2 ? (this.combo - 1) * 30 : 0);
        this.addScore(pts, mx, my, '#fde047');
        if (this.combo >= 2) { this.float('Serie ×' + this.combo + '!', mx, my - 30, '#99f6e4', 20); this.sfx('combo'); }
        else this.sfx('right');
        for (const r of [ra, rb]) { this.burst(r.x + r.w / 2, r.y + r.h / 2, 14, ['#fde047', '#5eead4', '#fff', '#a7f3d0'], 'spark', 0.7); this.ring(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.5, '#5eead4'); }
        this.say(a.word.en);
        this.open = [];
        if (this.found >= this.pairs) {
          const bonus = Math.round(this.timeLeft) * 6;
          if (bonus) { this.score += bonus; { const G = this.grid(W, H); this.float('Zeitbonus +' + bonus, W / 2, G.y0 + 44, '#86efac', 26); } }
          this.holdClock = true; this.doneT = 0.9;
        }
      } else {
        this.combo = 0;
        // Vokabel-Fehler nur, wenn die passende Karte schon bekannt war und die Sprachen verschieden sind
        const p = this.partner(a);
        if (a.lang !== b.lang && p && p.seen && p !== b && !this.faulted.has(a.word.key)) {
          this.faulted.add(a.word.key);
          this.rec(a.word, false, dir, { chosenKey: b.word.key });
          this.wrong++;
          a.hint = 1.6; // Partner kurz hervorheben
        }
        a.shake = b.shake = 0.4;
        this.sfx('wrong');
        this.missT = 1.0;
      }
    }
    step(dt) {
      if (this.dealT != null) this.dealT += dt;
      for (const cd of this.cards) {
        const sp = 5.5;
        if (cd.flip < cd.target) cd.flip = Math.min(cd.target, cd.flip + dt * sp);
        else if (cd.flip > cd.target) cd.flip = Math.max(cd.target, cd.flip - dt * sp);
        if (cd.shake > 0) cd.shake -= dt;
        if (cd.matchT >= 0) cd.matchT += dt;
        if (cd.hint > 0) cd.hint -= dt;
      }
      if (this.phase !== 'play') return;
      if (this.checkT > 0) { this.checkT -= dt; if (this.checkT <= 0) { this.checkT = -1; this.evaluate(); } }
      if (this.missT > 0) { this.missT -= dt; if (this.missT <= 0) { this.closeOpen(); this.sfx('swoosh'); } }
      if (this.doneT > 0) { this.doneT -= dt; if (this.doneT <= 0) this.end('done'); }
    }
    onEnd() {
      if (this.endReason === 'time') for (const cd of this.cards) if (!cd.matched) { cd.target = 1; cd.reveal = true; }
    }
    paintBg(c, W, H) {
      // Holztisch
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#9a6236'); g.addColorStop(1, '#5e3519');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      const r = U.seeded(11);
      const plank = 92;
      for (let x = -10; x < W + plank; x += plank) {
        c.fillStyle = r() < 0.5 ? 'rgba(255,220,170,.05)' : 'rgba(40,15,0,.06)'; c.fillRect(x, 0, plank, H);
        c.fillStyle = 'rgba(30,10,0,.35)'; c.fillRect(x, 0, 2, H);
        for (let k = 0; k < 9; k++) {
          const gx = x + 8 + r() * (plank - 16), amp = 2 + r() * 5, ph = r() * 10;
          c.strokeStyle = r() < 0.5 ? 'rgba(60,25,5,.16)' : 'rgba(255,220,180,.07)'; c.lineWidth = 1 + r() * 1.5;
          c.beginPath();
          for (let y = 0; y <= H; y += 12) { const xx = gx + Math.sin(y * 0.018 + ph) * amp; if (y) c.lineTo(xx, y); else c.moveTo(xx, y); }
          c.stroke();
        }
        if (r() < 0.8) { // Astloch
          const kx = x + 20 + r() * (plank - 40), ky = r() * H;
          c.fillStyle = 'rgba(50,20,5,.25)'; c.beginPath(); c.ellipse(kx, ky, 5, 11, 0, 0, TAU); c.fill();
        }
      }
      // Lampenlicht
      const lg = c.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.7);
      lg.addColorStop(0, 'rgba(255,230,170,.18)'); lg.addColorStop(1, 'rgba(0,0,0,.35)');
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
      // Filzmatte
      const G = this.grid(W, H);
      const mx = G.x0 - 14, my = G.y0 - 14, mw = G.gw + 28, mh = G.gh + 28;
      U.rr(c, mx, my, mw, mh, 22); shadowFill(c, 'rgba(0,0,0,.45)', 22, 10, '#13573a');
      const fg = c.createRadialGradient(W / 2, my + mh * 0.4, 10, W / 2, my + mh / 2, mh * 0.75);
      fg.addColorStop(0, '#24945f'); fg.addColorStop(1, '#125236');
      U.rr(c, mx, my, mw, mh, 22); c.fillStyle = fg; c.fill();
      // Filzstruktur
      for (let i = 0; i < 1400; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.06)'; c.fillRect(mx + r() * mw, my + r() * mh, 1.5, 1.5); }
      U.rr(c, mx + 7, my + 7, mw - 14, mh - 14, 16); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.6; c.setLineDash([7, 5]); c.stroke(); c.setLineDash([]);
    }
    backImage(w, h) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), key = Math.round(w) + 'x' + Math.round(h) + '@' + dpr;
      if (key === this.backKey) return this.backCache;
      const off = document.createElement('canvas'); off.width = Math.ceil(w * dpr); off.height = Math.ceil(h * dpr);
      const c = off.getContext('2d'); c.scale(dpr, dpr);
      U.rr(c, 0, 0, w, h, 14);
      const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2b4fb8'); g.addColorStop(1, '#3b1f8c');
      c.fillStyle = g; c.fill();
      c.save(); U.rr(c, 0, 0, w, h, 14); c.clip();
      // Rautenmuster
      c.strokeStyle = 'rgba(255,255,255,.09)'; c.lineWidth = 1.5;
      for (let k = -h; k < w + h; k += 14) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + h, h); c.stroke(); c.beginPath(); c.moveTo(k, h); c.lineTo(k + h, 0); c.stroke(); }
      const sh = c.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(255,255,255,.22)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.2)');
      c.fillStyle = sh; c.fillRect(0, 0, w, h);
      c.restore();
      U.rr(c, 6, 6, w - 12, h - 12, 9); c.strokeStyle = '#fcd34d'; c.lineWidth = 2; c.stroke();
      // Emblem: Kompass-Stern
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.26;
      c.beginPath(); c.arc(cx, cy, R * 1.12, 0, TAU); c.fillStyle = 'rgba(15,10,60,.35)'; c.fill();
      c.strokeStyle = 'rgba(252,211,77,.7)'; c.lineWidth = 1.5; c.stroke();
      c.beginPath();
      for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + i * Math.PI / 8, rr = i % 2 ? R * 0.32 : (i % 4 ? R * 0.62 : R); c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      c.closePath();
      const sg = c.createLinearGradient(0, cy - R, 0, cy + R); sg.addColorStop(0, '#fff3b0'); sg.addColorStop(1, '#f59e0b');
      c.fillStyle = sg; c.fill(); c.strokeStyle = '#b45309'; c.lineWidth = 1; c.stroke();
      c.beginPath(); c.arc(cx, cy, R * 0.16, 0, TAU); c.fillStyle = '#3b1f8c'; c.fill();
      this.backCache = off; this.backKey = key;
      return off;
    }
    hudExtra(c, W, H, y) {
      const pill = (x, txt, col) => {
        c.font = F(800, 14); const w = c.measureText(txt).width + 24;
        U.rr(c, x - w / 2, y - 2, w, 28, 14); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
        c.textAlign = 'center'; c.fillStyle = col; c.fillText(txt, x, y + 12.5);
      };
      pill(W / 2 - 64, 'Paare ' + this.found + '/' + (this.pairs || PAIRS), '#a7f3d0');
      pill(W / 2 + 64, 'Züge ' + this.moves, '#fde68a');
    }
    render(c, W, H) {
      const G = this.grid(W, H), dealDur = 0.38;
      const back = this.backImage(G.cw, G.ch);
      const order = this.cards.slice().sort((a, b) => (a.flip > 0 && a.flip < 1 ? 1 : 0) - (b.flip > 0 && b.flip < 1 ? 1 : 0));
      for (const cd of order) {
        const r = this.cardRect(cd.i, W, H);
        let x = r.x, y = r.y, rot = 0;
        const dk = this.dealT == null ? 0 : c01((this.dealT - cd.i * 0.06) / dealDur);
        if (dk <= 0) continue;
        if (dk < 1) {
          const e = easeOut(dk), sx = W / 2 - r.w / 2, sy = H + 20;
          x = U.lerp(sx, r.x, e); y = U.lerp(sy, r.y, e) - Math.sin(e * Math.PI) * 40; rot = (1 - e) * (cd.i % 2 ? 0.5 : -0.5);
        }
        if (cd.shake > 0) x += Math.sin(cd.shake * 55) * cd.shake * 14;
        this.drawCard(c, cd, x, y, r.w, r.h, rot, back);
      }
    }
    drawCard(c, cd, x, y, w, h, rot, back) {
      const f = cd.flip, sx = Math.max(0.02, Math.abs(Math.cos(f * Math.PI))), lift = Math.sin(f * Math.PI);
      let sc = 1 + lift * 0.08;
      if (cd.matchT >= 0) sc *= (cd.matchT < 0.5 ? 1 + Math.sin(cd.matchT / 0.5 * Math.PI) * 0.1 : 1) - 0.05 * easeOut((cd.matchT - 0.4) / 0.4);
      c.save();
      if (cd.matchT > 0.4 && this.phase === 'play') c.globalAlpha = 1 - 0.18 * easeOut((cd.matchT - 0.4) / 0.4); c.translate(x + w / 2, y + h / 2); c.rotate(rot); c.scale(sx * sc, sc);
      // Schatten
      c.save(); c.globalAlpha = 0.35 - lift * 0.15; U.rr(c, -w / 2 + 2 + lift * 6, -h / 2 + 5 + lift * 10, w, h, 14); c.fillStyle = '#000'; c.fill(); c.restore();
      if (f < 0.5) {
        c.drawImage(back, -w / 2, -h / 2, w, h);
      } else {
        const en = cd.lang === 'en';
        const col = cd.matched ? '#16a34a' : en ? '#2563eb' : '#ea580c';
        U.rr(c, -w / 2, -h / 2, w, h, 14); c.fillStyle = cd.matched ? '#f0fdf4' : '#fffaf0'; c.fill();
        c.save(); U.rr(c, -w / 2, -h / 2, w, h, 14); c.clip();
        const hb = Math.max(20, h * 0.2);
        c.fillStyle = col; c.fillRect(-w / 2, -h / 2, w, hb);
        c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(-w / 2, -h / 2, w, hb * 0.45);
        c.restore();
        c.font = F(900, Math.min(11, w * 0.11)); c.textAlign = 'center'; c.fillStyle = '#fff';
        c.fillText(en ? 'ENGLISCH' : 'DEUTSCH', en ? -6 : 0, -h / 2 + hb / 2 + 0.5);
        if (en) speaker(c, w / 2 - 14, -h / 2 + hb / 2, 12, '#fff');
        // Textfeld zwischen Kopfleiste und Häkchen-Ecke (unten 26 px frei), Schrift wächst mit der Karte
        const tTop = -h / 2 + hb + 4, tBot = h / 2 - 26;
        fitRows(c, cd.text, 0, (tTop + tBot) / 2, w - 22, Math.min(tBot - tTop, w * 0.95), cd.reveal ? '#7c7f99' : '#1f2340', Math.min(34, w * 0.3));
        const miss = !cd.matched && this.missT > 0 && this.open.includes(cd);
        U.rr(c, -w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 13); c.strokeStyle = cd.matched ? '#22c55e' : miss ? '#ef4444' : 'rgba(0,0,0,.12)'; c.lineWidth = cd.matched || miss ? 3.5 : 1.5; c.stroke();
        if (miss) { c.save(); c.translate(w / 2 - 14, h / 2 - 14); c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fillStyle = '#ef4444'; c.fill(); crossMark(c, 0, 0, 13, '#fff', 2.6); c.restore(); }
        if (cd.matched) {
          const k = easeBack(cd.matchT / 0.35);
          c.save(); c.translate(w / 2 - 14, h / 2 - 14); c.scale(k, k);
          c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fillStyle = '#22c55e'; c.fill(); checkMark(c, 0, 0.5, 13, '#fff', 2.6);
          c.restore();
        }
      }
      c.restore();
      // Hinweis: Partner der falschen Karte leuchtet kurz (zeigt, wo die richtige Übersetzung lag)
      if (cd.hint > 0) {
        const p = this.partner(cd);
        if (p && !p.matched) {
          const r = this.cardRect(p.i, this.W, this.H);
          c.save(); c.globalAlpha = Math.min(1, cd.hint) * (0.5 + 0.5 * Math.sin(this.t * 12));
          U.rr(c, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 17); c.strokeStyle = '#fde047'; c.lineWidth = 4; c.stroke(); c.restore();
        }
      }
    }
    _dbg() {
      const W = this.W, H = this.H;
      return { open: this.open.length, found: this.found, moves: this.moves, cards: this.cards.map(cd => Object.assign({ key: cd.word.key, lang: cd.lang, matched: cd.matched, up: cd.target }, this.cardRect(cd.i, W, H))) };
    }
  }

  // ======================================================================
  // SPELL – Buchstaben-Salat
  // ======================================================================
  const VEG = [
    { c: '#e5483b', d: '#a92a20' },   // Tomate
    { c: '#3fae5a', d: '#22743a' },   // Gurke
    { c: '#f58a1f', d: '#b65d0c' },   // Karotte
    { c: '#e9b512', d: '#a8800a' },   // Mais
    { c: '#e0478f', d: '#a12761' },   // Radieschen
    { c: '#8b5cf6', d: '#5b34b8' },   // Rotkohl
  ];
  const CONFUSE = { a: 'eou', e: 'ai', i: 'ey', o: 'ua', u: 'oa', y: 'ie', b: 'dp', d: 'bt', p: 'bq', c: 'ks', k: 'c', s: 'cz', z: 's', m: 'n', n: 'm', v: 'wf', w: 'v', f: 'v', g: 'jk', j: 'g', t: 'd', l: 'r', r: 'l', h: 'n', q: 'k', x: 's' };
  const SPELL_RE = /^[A-Za-z]{2,10}$/;
  const spellOk = w => SPELL_RE.test(spk(w.en).trim());
  class SpellGame extends Base {
    constructor(host) {
      super(host, { id: 'spell', name: 'Buchstaben-Salat', icon: '🥗', time: 45, goal: 5, accent: '#e8590c',
        hint: 'Hier ist alles durcheinander! Tipp die Buchstaben in der richtigen Reihenfolge an.' });
      this.queue = []; this.cur = null; this.done = 0; this.wordNo = 0; this.retried = new Set(); this.leaves = [];
      const r = U.seeded(5);
      for (let i = 0; i < 9; i++) this.leaves.push({ x: (i / 8 - 0.5) * 1.6 + (r() - 0.5) * 0.15, r: 0.7 + r() * 0.5, k: i % 3, ph: r() * 6 });
    }
    init() {
      const quiz = this.h.quiz;
      this.queue = fetchWords(quiz, 10, spellOk, null, 3);
    }
    onPlay() { this.nextWord(); }
    nextWord() {
      const w = this.queue.shift();
      if (!w) { this.end('done'); return; }
      const target = spk(w.en).trim();
      const letters = target.split('');
      const tiles = letters.map(ch => ({ ch }));
      // Köder ab dem 3. Wort: verwechselbare Buchstaben (e/i, b/d, m/n …), die im Wort nicht vorkommen
      if (this.wordNo >= 2) {
        const low = target.toLowerCase(), have = new Set(low.split('')), pickd = [];
        const pool = [];
        for (const ch of low) for (const alt of (CONFUSE[ch] || '')) if (!have.has(alt) && !pool.includes(alt)) pool.push(alt);
        U.shuffle(pool);
        while (pickd.length < 2 && pool.length) pickd.push(pool.shift());
        const fb = U.shuffle('aeiorstlnmdu'.split('').filter(ch => !have.has(ch)));
        while (pickd.length < 2 && fb.length) pickd.push(fb.shift());
        const caps = target === target.toUpperCase();   // „TV“: Köder auch groß, sonst verraten sie sich
        pickd.forEach(ch => tiles.push({ ch: caps ? ch.toUpperCase() : ch, decoy: true }));
      }
      // mischen, aber nie in richtiger Reihenfolge lassen
      let tries = 0;
      do U.shuffle(tiles); while (tries++ < 10 && tiles.length > 2 && tiles.map(t => t.ch).join('') === target);
      const r = U.seeded(U.hash(target) + this.wordNo);
      tiles.forEach((t, i) => Object.assign(t, { i, used: false, col: VEG[Math.floor(r() * VEG.length)], rot: (r() - 0.5) * 0.28, jx: (r() - 0.5) * 10, jy: (r() - 0.5) * 10,
        enter: i * 0.05, shake: 0, flyT: -1, slot: -1, glow: 0 }));
      this.cur = { word: w, target, tiles, slots: letters.map(() => ({ filled: false, popT: -1, tile: null })), idx: 0, mistakes: 0, letterMiss: 0, listened: false, hinted: false, idle: 0, state: 'in', stT: 0 };
      this.wordNo++;
      this.holdClock = false;
      this.sfx('swish');
    }
    layout(W, H) {
      const cur = this.cur, n = cur ? cur.target.length : 6, m = cur ? cur.tiles.length : 8;
      const cwid = Math.min(W - 40, 520), card = { x: (W - cwid) / 2, y: 136, w: cwid, h: 132 };
      const ss = Math.min(48, (Math.min(W, 520) - 32 - (n - 1) * 6) / n), sy = card.y + card.h + 30;
      const bowl = { cx: W / 2, cy: H - 92, rx: Math.min(W * 0.46, 240), ry: 34 };
      const cols = m <= 4 ? m : m <= 8 ? 4 : m <= 10 ? 5 : 4, rows = Math.ceil(m / cols);
      const ts = Math.min(68, (Math.min(W, 520) - 40) / cols - 14);
      const areaTop = sy + ss + 30, areaBot = bowl.cy - bowl.ry - 30;
      const gapY = Math.min(ts * 0.4, Math.max(8, (areaBot - areaTop - rows * ts) / Math.max(1, rows)));
      const gh = rows * ts + (rows - 1) * gapY;
      const ty0 = areaTop + Math.max(0, (areaBot - areaTop - gh) / 2);
      return { card, ss, sy, bowl, cols, rows, ts, ty0, gapY, n, m };
    }
    slotPos(j, L, W) { const tot = L.n * L.ss + (L.n - 1) * 6; return { x: W / 2 - tot / 2 + j * (L.ss + 6), y: L.sy }; }
    tileHome(t, L, W) {
      const row = Math.floor(t.i / L.cols), col = t.i % L.cols;
      const inRow = Math.min(L.cols, L.m - row * L.cols), gx = (Math.min(W, 520) - 40) / L.cols;
      const x = W / 2 + (col - (inRow - 1) / 2) * gx;
      return { x: x + t.jx, y: L.ty0 + row * (L.ts + L.gapY) + L.ts / 2 + t.jy };
    }
    listenRect(L) { return { x: L.card.x + L.card.w / 2 - 62, y: L.card.y + L.card.h - 40, w: 124, h: 30 }; }
    tap(x, y) {
      const cur = this.cur; if (!cur || cur.state !== 'play') return;
      const W = this.W, H = this.H, L = this.layout(W, H);
      const lr = this.listenRect(L);
      if (x >= lr.x - 6 && x <= lr.x + lr.w + 6 && y >= lr.y - 6 && y <= lr.y + lr.h + 6) {
        cur.listened = true; this.say(cur.word.en); this.sfx('click'); this.listenT = 0.3; return;
      }
      let hit = null, best = 1e9;
      for (const t of cur.tiles) {
        if (t.used) continue;
        const p = this.tileHome(t, L, W), d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
        if (d <= L.ts * 0.62 && d < best) { best = d; hit = t; }
      }
      if (!hit) return;
      cur.idle = 0;
      const need = cur.target[cur.idx];
      if (hit.ch.toLowerCase() === need.toLowerCase()) {
        hit.used = true; hit.flyT = 0; hit.slot = cur.idx; hit.from = this.tileHome(hit, L, W); hit.ch = need;
        cur.slots[cur.idx].tile = hit;
        cur.idx++; cur.letterMiss = 0;
        for (const t of cur.tiles) t.glow = 0;
        this.score += 10;
        this.sfx('pop');
        if (cur.idx >= cur.target.length) this.wordDone();
      } else {
        hit.shake = 0.45; cur.mistakes++; cur.letterMiss++;
        this.sfx('wrong'); this.shakeT = 0.12;
        if (cur.letterMiss >= 2) this.showHint();
      }
    }
    showHint() {
      const cur = this.cur, need = cur.target[cur.idx].toLowerCase();
      const t = cur.tiles.find(k => !k.used && k.ch.toLowerCase() === need);
      if (t) { t.glow = 1; cur.hinted = true; }
    }
    wordDone() {
      const cur = this.cur, W = this.W;
      cur.state = 'done'; cur.stT = 0; this.holdClock = true;
      const ok = cur.mistakes < 3;
      const hesitant = cur.mistakes > 0 || cur.hinted || cur.listened;
      this.rec(cur.word, ok, 'de-en', ok ? { hesitant } : {});
      if (ok) {
        this.correct++; this.done++;
        const perfect = !hesitant;
        this.combo = perfect ? this.combo + 1 : 0; this.bestCombo = Math.max(this.bestCombo, this.combo);
        const pts = 50 + cur.target.length * 10 + (perfect ? 40 : 0) + (this.combo >= 2 ? (this.combo - 1) * 20 : 0);
        const Lp = this.layout(W, this.H); this.addScore(pts, W / 2, Lp.sy + Lp.ss + 70, '#fde047');
        this.sfx(this.combo >= 2 ? 'combo' : 'right');
        cur.msg = perfect ? U.pick(['Super!', 'Perfekt!', 'Klasse!', 'Stark!']) : U.pick(['Geschafft!', 'Gut!', 'Prima!']);
      } else {
        this.wrong++; this.combo = 0;
        this.sfx('ding');
        cur.msg = 'Knapp! Das üben wir gleich noch mal.';
        if (!this.retried.has(cur.word.key)) { this.retried.add(cur.word.key); this.queue.splice(Math.min(2, this.queue.length), 0, cur.word); }
      }
      this.say(cur.word.en);
      const L = this.layout(W, this.H), p0 = this.slotPos(0, L, W), p1 = this.slotPos(L.n - 1, L, W);
      this.burst((p0.x + p1.x + L.ss) / 2, L.sy + L.ss / 2, ok ? 30 : 8, ok ? ['#fde047', '#4ade80', '#fb923c', '#f472b6', '#fff'] : ['#fde68a'], 'conf', 0.8);
    }
    step(dt) {
      if (this.listenT > 0) this.listenT -= dt;
      const cur = this.cur; if (!cur) return;
      cur.stT += dt;
      for (const t of cur.tiles) {
        if (t.shake > 0) t.shake -= dt;
        if (t.flyT >= 0 && t.flyT < 1) {
          t.flyT = Math.min(1, t.flyT + dt / 0.28);
          if (t.flyT >= 1) { const s = cur.slots[t.slot]; s.filled = true; s.popT = 0; }
        }
      }
      for (const s of cur.slots) if (s.popT >= 0) s.popT += dt;
      if (this.phase !== 'play') return;
      if (cur.state === 'in' && cur.stT > 0.25 + cur.tiles.length * 0.05) { cur.state = 'play'; cur.stT = 0; }
      else if (cur.state === 'play') {
        cur.idle += dt;
        if (cur.idle > 7 && !cur.tiles.some(t => t.glow)) this.showHint();
      } else if (cur.state === 'done' && cur.stT > 1.5) {
        cur.state = 'out'; cur.stT = 0; this.sfx('swoosh');
      } else if (cur.state === 'out' && cur.stT > 0.4) {
        this.nextWord();
      }
    }
    onEnd() {
      const cur = this.cur;
      // Zeit vorbei mitten im Wort: nur bei vielen Fehlern als „schwierig“ merken
      if (cur && this.endReason === 'time' && (cur.state === 'play' || cur.state === 'in') && cur.mistakes >= 3) {
        this.rec(cur.word, false, 'de-en', { soft: true });
        this.wrong++;
      }
    }
    paintBg(c, W, H) {
      // Küchenwand
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#ffe8b8'); g.addColorStop(0.6, '#ffd3a1'); g.addColorStop(1, '#ffc29a');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      const tile = 46, wallEnd = H * 0.72;
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2;
      for (let y = 0; y < wallEnd; y += tile) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (let x = 0; x < W; x += tile) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, wallEnd); c.stroke(); }
      c.fillStyle = 'rgba(232,89,12,.06)';
      for (let y = 0; y < wallEnd; y += tile) for (let x = ((y / tile) % 2) * tile; x < W; x += tile * 2) c.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      // Sonnenfleck
      const sg = c.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.7);
      sg.addColorStop(0, 'rgba(255,255,255,.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = sg; c.fillRect(0, 0, W, H);
      // Tischdecke (Karomuster)
      const ty = wallEnd;
      c.fillStyle = '#fff6ee'; c.fillRect(0, ty, W, H - ty);
      const cs = 26;
      c.fillStyle = 'rgba(220,38,38,.35)';
      for (let x = 0; x < W; x += cs * 2) c.fillRect(x, ty, cs, H - ty);
      for (let y = ty; y < H; y += cs * 2) c.fillRect(0, y, W, cs);
      const tg = c.createLinearGradient(0, ty, 0, ty + 30); tg.addColorStop(0, 'rgba(120,40,0,.25)'); tg.addColorStop(1, 'rgba(120,40,0,0)');
      c.fillStyle = tg; c.fillRect(0, ty, W, 30);
      c.fillStyle = '#c2410c'; c.fillRect(0, ty - 3, W, 4);
      // Schüssel
      const L = this.layout(W, H), b = L.bowl;
      c.save();
      c.fillStyle = 'rgba(80,20,0,.22)'; c.beginPath(); c.ellipse(b.cx, b.cy + 78, b.rx * 0.8, 16, 0, 0, TAU); c.fill();
      // Salat hinter dem Rand
      for (const lf of this.leaves) {
        const lx = b.cx + lf.x * b.rx * 0.55, ly = b.cy - 6;
        const cols = [['#5bbf3f', '#2f8a22'], ['#86d64a', '#4e9e22'], ['#e5483b', '#a92a20']][lf.k];
        if (lf.k === 2) {   // Tomatenscheibe
          c.save(); c.translate(lx, ly - 8); c.rotate(lf.x * 0.6);
          c.beginPath(); c.arc(0, 0, 15 * lf.r, 0, TAU); c.fillStyle = '#e5483b'; c.fill();
          c.beginPath(); c.arc(0, 0, 12 * lf.r, 0, TAU); c.fillStyle = '#f87766'; c.fill();
          c.fillStyle = '#fde68a';
          for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; c.beginPath(); c.ellipse(Math.cos(a) * 7 * lf.r, Math.sin(a) * 7 * lf.r, 2, 1.3, a, 0, TAU); c.fill(); }
          c.restore(); continue;
        }
        c.fillStyle = cols[0]; c.strokeStyle = cols[1]; c.lineWidth = 2;
        c.save(); c.translate(lx, ly); c.rotate(lf.x * 0.45);
        c.beginPath();
        for (let a = 0; a <= 40; a++) {
          const th = Math.PI + a / 40 * Math.PI, rr = 1 + 0.09 * Math.sin(th * 9 + lf.ph);
          const px = Math.cos(th) * 27 * lf.r * rr, py = Math.sin(th) * 30 * lf.r * rr;
          if (a) c.lineTo(px, py); else c.moveTo(px, py);
        }
        c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-3 * lf.r, -14 * lf.r, 0, -26 * lf.r); c.stroke();
        c.restore();
      }
      const bg = c.createLinearGradient(b.cx - b.rx, 0, b.cx + b.rx, 0);
      bg.addColorStop(0, '#0f766e'); bg.addColorStop(0.35, '#2dd4bf'); bg.addColorStop(0.7, '#14b8a6'); bg.addColorStop(1, '#0d5e57');
      c.beginPath(); c.moveTo(b.cx - b.rx, b.cy);
      c.bezierCurveTo(b.cx - b.rx * 0.95, b.cy + 70, b.cx - b.rx * 0.5, b.cy + 82, b.cx, b.cy + 82);
      c.bezierCurveTo(b.cx + b.rx * 0.5, b.cy + 82, b.cx + b.rx * 0.95, b.cy + 70, b.cx + b.rx, b.cy);
      c.closePath(); c.fillStyle = bg; c.fill();
      // Punktmuster auf der Schüssel
      c.save(); c.clip();
      c.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = -6; i <= 6; i++) for (let j = 0; j < 3; j++) { c.beginPath(); c.arc(b.cx + i * b.rx * 0.15 + (j % 2) * b.rx * 0.075, b.cy + 24 + j * 18, 3.2, 0, TAU); c.fill(); }
      c.restore();
      c.beginPath(); c.ellipse(b.cx, b.cy, b.rx, 12, 0, 0, TAU); c.fillStyle = '#99f6e4'; c.fill();
      c.strokeStyle = '#0f766e'; c.lineWidth = 3; c.stroke();
      c.beginPath(); c.ellipse(b.cx, b.cy + 1, b.rx - 10, 7, 0, 0, TAU); c.fillStyle = '#3b8a2c'; c.fill();
      c.restore();
    }
    drawBgAnim(c, W, H) {
      // kleine Blätter, die über der Schüssel wippen
      const b = this.layout(W, H).bowl;
      for (let i = 0; i < 5; i++) {
        const x = b.cx + (i - 2) * b.rx * 0.32, y = b.cy - 2 + Math.sin(this.t * 2 + i) * 2;
        c.fillStyle = i % 2 ? '#7dd34a' : '#4fae36';
        c.beginPath(); c.ellipse(x, y, 16, 9, Math.sin(this.t * 1.5 + i) * 0.3 + (i - 2) * 0.3, Math.PI, TAU); c.fill();
      }
    }
    hudExtra(c, W, H, y) {
      const txt = 'Wörter ' + this.done;
      c.font = F(800, 14); const w = c.measureText(txt).width + 24;
      U.rr(c, W / 2 - w / 2, y - 2, w, 28, 14); c.fillStyle = 'rgba(120,40,0,.22)'; c.fill();
      c.textAlign = 'center'; c.fillStyle = '#7c2d12'; c.fillText(txt, W / 2, y + 12.5);
    }
    drawTile(c, x, y, s, t, rot, extra) {
      c.save(); c.translate(x, y); c.rotate(rot || 0);
      const sc = extra && extra.scale || 1; c.scale(sc, sc);
      const h = s / 2;
      if (t.glow) {
        const p = 0.5 + 0.5 * Math.sin(this.t * 8);
        U.rr(c, -h - 6, -h - 6, s + 12, s + 12, 16); c.fillStyle = 'rgba(253,224,71,' + (0.45 + p * 0.45) + ')'; c.fill();
      }
      U.rr(c, -h, -h + 4, s, s, 14); c.fillStyle = 'rgba(60,20,0,.28)'; c.fill();
      U.rr(c, -h, -h, s, s, 14); c.fillStyle = t.col.d; c.fill();
      const g = c.createLinearGradient(0, -h, 0, h);
      g.addColorStop(0, U.shade(t.col.c, 0.22)); g.addColorStop(1, t.col.c);
      U.rr(c, -h, -h, s, s - 5, 14); c.fillStyle = g; c.fill();
      U.rr(c, -h + 5, -h + 4, s - 10, s * 0.28, 9); c.fillStyle = 'rgba(255,255,255,.28)'; c.fill();
      if (extra && extra.red) { U.rr(c, -h, -h, s, s, 14); c.fillStyle = 'rgba(239,68,68,' + extra.red + ')'; c.fill(); }
      c.font = F(900, s * 0.58); c.textAlign = 'center'; c.lineJoin = 'round';
      c.lineWidth = s * 0.09; c.strokeStyle = t.col.d; c.strokeText(t.ch, 0, -1);
      c.fillStyle = '#fff'; c.fillText(t.ch, 0, -1);
      c.restore();
    }
    render(c, W, H) {
      const cur = this.cur; if (!cur) return;
      const L = this.layout(W, H), st = cur.state, k = cur.stT;
      const outK = st === 'out' ? easeIn(k / 0.4) : 0;
      // Aufgaben-Karte
      const cd = L.card;
      c.save(); c.globalAlpha = 1 - outK;
      U.rr(c, cd.x, cd.y, cd.w, cd.h, 22); shadowFill(c, 'rgba(120,40,0,.3)', 16, 6, '#fff');
      U.rr(c, cd.x, cd.y, cd.w, cd.h, 22); c.strokeStyle = 'rgba(232,89,12,.25)'; c.lineWidth = 2; c.stroke();
      c.font = F(700, 14); c.textAlign = 'center'; c.fillStyle = '#9a6a4a';
      c.fillText('Wie heißt das auf Englisch?', W / 2, cd.y + 22);
      U.fitText(c, sd(cur.word.de), W / 2, cd.y + 60, cd.w - 30, 50, '#1f2340', 900);
      const lr = this.listenRect(L), lp = this.listenT > 0 ? 0.94 : 1;
      c.save(); c.translate(lr.x + lr.w / 2, lr.y + lr.h / 2); c.scale(lp, lp);
      U.rr(c, -lr.w / 2, -lr.h / 2, lr.w, lr.h, 15); c.fillStyle = cur.listened ? '#dbeafe' : '#eef4ff'; c.fill();
      c.strokeStyle = '#93b4f5'; c.lineWidth = 1.5; c.stroke();
      speaker(c, -lr.w / 2 + 20, 0, 14, '#2563eb');
      c.font = F(800, 13); c.textAlign = 'left'; c.fillStyle = '#1d4ed8'; c.fillText('Anhören', -lr.w / 2 + 34, 0.5);
      c.font = F(700, 10); c.fillStyle = '#7c95c9'; c.fillText('Tipp', -lr.w / 2 + 92, 0.5);
      c.restore();
      c.restore();
      // Felder
      const doneK = st === 'done' ? k : st === 'out' ? 2 : -1;
      for (let j = 0; j < L.n; j++) {
        const p = this.slotPos(j, L, W), s = cur.slots[j];
        let wy = 0;
        if (doneK >= 0) wy = -Math.max(0, Math.sin(Math.min(Math.PI, (doneK - j * 0.06) * 7))) * 14;
        if (!s.filled) {
          U.rr(c, p.x, p.y, L.ss, L.ss, 10); c.fillStyle = 'rgba(255,255,255,.55)'; c.fill();
          c.setLineDash([5, 4]); c.strokeStyle = j === cur.idx && st === 'play' ? '#e8590c' : 'rgba(154,106,74,.55)'; c.lineWidth = 2; c.stroke(); c.setLineDash([]);
          if (j === cur.idx && st === 'play') {
            const a = 0.5 + 0.5 * Math.sin(this.t * 6);
            c.fillStyle = 'rgba(232,89,12,' + (0.4 + a * 0.6) + ')'; U.rr(c, p.x + L.ss * 0.25, p.y + L.ss - 9, L.ss * 0.5, 4, 2); c.fill();
          }
        } else {
          const pk = s.popT >= 0 ? s.popT : 1, sc = 1 + Math.max(0, 1 - pk / 0.18) * 0.2;
          c.save(); c.globalAlpha = 1 - outK;
          this.drawTile(c, p.x + L.ss / 2, p.y + L.ss / 2 + wy - outK * 40, L.ss, s.tile, 0, { scale: sc });
          c.restore();
        }
      }
      if (st === 'done' || st === 'out') {
        c.save(); c.globalAlpha = (1 - outK) * c01(k / 0.2);
        const ok = cur.mistakes < 3, msg = cur.msg || '';
        c.font = F(900, 22); c.textAlign = 'center'; c.lineJoin = 'round';
        const mw = c.measureText(msg).width; if (mw > W - 40) c.font = F(900, 22 * (W - 40) / mw);
        c.lineWidth = 5; c.strokeStyle = '#fff'; c.strokeText(msg, W / 2, L.sy + L.ss + 30);
        c.fillStyle = ok ? '#15803d' : '#b45309'; c.fillText(msg, W / 2, L.sy + L.ss + 30);
        c.restore();
      }
      // Kacheln
      const b = L.bowl;
      for (const t of cur.tiles) {
        if (t.used && t.flyT >= 1) continue;
        const home = this.tileHome(t, L, W);
        let x = home.x, y = home.y, rot = t.rot, sc = 1, alpha = 1, size = L.ts;
        if (t.used && t.flyT >= 0) {
          const e = easeOut(t.flyT), sp = this.slotPos(t.slot, L, W), tx = sp.x + L.ss / 2, ty = sp.y + L.ss / 2;
          x = U.lerp(t.from.x, tx, e); y = U.lerp(t.from.y, ty, e) - Math.sin(e * Math.PI) * 50;
          rot = t.rot * (1 - e) + e * TAU * 0.5 * (1 - e); size = U.lerp(L.ts, L.ss, e);
        } else if (st === 'in') {
          const kk = c01((k - t.enter) / 0.4);
          if (kk <= 0) continue;
          const e = easeOut(kk);
          x = U.lerp(b.cx, home.x, e); y = U.lerp(b.cy - 10, home.y, e) - Math.sin(e * Math.PI) * 90; sc = 0.4 + 0.6 * easeBack(kk);
          rot = t.rot + (1 - e) * 3;
        } else if (st === 'out') {
          const kk = easeIn(c01(k / 0.4));
          x = U.lerp(home.x, b.cx + (home.x - W / 2) * 0.3, kk); y = U.lerp(home.y, b.cy, kk); sc = 1 - kk * 0.6; alpha = 1 - kk;
        }
        if (t.shake > 0) x += Math.sin(t.shake * 70) * t.shake * 16;
        c.save(); c.globalAlpha = alpha;
        this.drawTile(c, x, y, size, t, rot, { scale: sc, red: t.shake > 0 ? Math.min(0.6, t.shake * 1.5) : 0 });
        c.restore();
      }
    }
    _dbg() {
      const cur = this.cur, W = this.W, H = this.H; if (!cur) return null;
      const L = this.layout(W, H);
      return { state: cur.state, target: cur.target, idx: cur.idx, need: cur.target[cur.idx], listen: this.listenRect(L),
        tiles: cur.tiles.filter(t => !t.used).map(t => Object.assign({ ch: t.ch, decoy: !!t.decoy }, this.tileHome(t, L, W))) };
    }
  }

  VR.MiniGames = VR.MiniGames || {};
  VR.MiniGames.odd = { id: 'odd', name: 'Was passt nicht?', icon: '🔍', desc: 'Finde das falsch übersetzte Paar!', minWords: 6, create: host => new OddGame(host) };
  VR.MiniGames.memory = { id: 'memory', name: 'Wort-Paare', icon: '🃏', desc: 'Finde die Paare aus Englisch und Deutsch.', minWords: 6,
    canPlay: pool => (pool || []).filter(memOk).length >= 3, create: host => new MemoryGame(host) };
  VR.MiniGames.spell = { id: 'spell', name: 'Buchstaben-Salat', icon: '🥗', desc: 'Setz das englische Wort aus Buchstaben zusammen.', minWords: 3,
    canPlay: pool => (pool || []).filter(spellOk).length >= 3, create: host => new SpellGame(host) };
})();
