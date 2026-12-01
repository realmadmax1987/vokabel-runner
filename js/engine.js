// Vokabel-Runner v3 – Lauf-Spiel (VR.Engine): Physik, Kollisionen, Vokabel-Tore, Items, Zeichen-Orchestrierung.
//
//   const eng = new VR.Engine(canvas, hooks);
//   eng.startLevel(levelDef, { quiz, profile });   eng.pause(); eng.resume(); eng.stop(); eng.revive(); eng.setIdle(worldId);
//
// Zeichnen: Hintergrund/Szenerie über VR.WorldRender, Objekte über VR.ObjRender, Figur über VR.Chars.
// Die Engine zeichnet selbst: Tore + Antwort-Tafeln, Himmels-Tore, Ziel, Partikel, Punkte-Texte, Tempolinien, Hinweise.
'use strict';
(function () {
  const C = VR.C, U = VR.util;
  const LANE_COL = ['#2f7cf6', '#a24cf0', '#f47a16'];
  const LANE_COL_D = ['#1d4fb0', '#6f2bb0', '#b5530a'];
  const GATE_TOP = 3.9;
  const ASK_SECS = 6;            // Frage wird ~6 s vor dem Tor gezogen (adaptiv)
  const HESITANT_SECS = 1.2;
  const TIMED = ['jetpack', 'magnet', 'springs', 'x2', 'slowmo'];
  const ITEM = {
    magnet: { name: 'Münz-Magnet', sub: 'Alle Münzen fliegen zu dir!', dur: 10, up: true },
    jetpack: { name: 'Raketenrucksack', sub: 'Ab in die Luft!', dur: 8, up: true },
    springs: { name: 'Sprungschuhe', sub: 'Super-Sprung – hoch auf die Züge!', dur: 10, up: true },
    x2: { name: 'Doppelpunkte', sub: 'Alle Punkte zählen doppelt!', dur: 15, up: true },
    slowmo: { name: 'Zeitlupe', sub: 'Alles läuft langsamer.', dur: 6 },
    shield: { name: 'Schutzblase', sub: 'Hält einen Zusammenstoß aus.' },
    heart: { name: 'Extra-Herz', sub: '' },
    joker: { name: 'Joker-Birne', sub: 'Die nächsten 2 Tore: Die Lösung leuchtet!' },
    board: { name: 'Brett-Ladung', sub: '+1 Schwebebrett – doppelt tippen!' },
    chest: { name: 'Schatzkiste', sub: '' },
  };
  const ITEM_COL = { magnet: '#ef4444', jetpack: '#f97316', springs: '#22c55e', x2: '#facc15', slowmo: '#38bdf8', shield: '#60a5fa', heart: '#f43f5e', joker: '#fde047', board: '#a78bfa', chest: '#f59e0b' };
  const CRASH_TIP = { low: 'Wisch nach oben zum Springen!', high: 'Wisch nach unten zum Rollen!', full: 'Wechsle die Spur!', train: 'Weich aus – oder nimm die Rampe!' };
  const F = (w, s) => w + ' ' + Math.round(s) + 'px system-ui, "Segoe UI", Roboto, sans-serif';
  const noop = () => {};
  const isLong = o => o.type === 'train' || o.type === 'ramp';

  class Engine {
    constructor(canvas, hooks) {
      this.cv = canvas;
      this.c = canvas.getContext('2d');
      this.h = {};
      for (const k of ['onHud', 'onPrompt', 'onToast', 'onLevelDone', 'onFail', 'sfx', 'speak', 'saveStats', 'onEvent']) {
        const f = hooks && hooks[k];
        this.h[k] = typeof f === 'function' ? (...a) => { try { return f(...a); } catch (e) { console.warn('hook ' + k, e); } } : noop;
      }
      this.view = VR.makeView();
      this.state = 'off';           // off | idle | run | pause | dying | failed | finishing | done
      this.t = 0; this.gt = 0;
      this.world = this._worldById('track');
      this.objs = []; this.act = []; this.sky = []; this.scen = [[], []];
      this.dist = 0; this.speed = 0; this.px = 0; this.lane = 0; this.y = 0;
      this.camX = 0; this.camY = 0; this.shake = 0; this.flash = 0; this.flashCol = '255,255,255';
      // Pools (keine Allokation pro Frame)
      this.parts = Array.from({ length: 320 }, () => ({ on: false }));
      this.texts = Array.from({ length: 24 }, () => ({ on: false }));
      this.lines = Array.from({ length: 26 }, () => ({ a: 0, r: 0, v: 0, l: 0 }));
      this._dw = Array.from({ length: 400 }, () => ({ k: 0, z: 0, kind: 0, ref: null }));
      this._dwList = [];
      this.perf = { frames: 0, time: 0, worst: 0, slow: 0, fpsAvg: 60 };
      this.W = 0; this.H = 0; this.dpr = 1;
      // Größe nur bei Änderung lesen (clientWidth erzwingt sonst in jedem Frame ein Layout)
      this._sizeDirty = true; this._sizeCheckT = 0;
      const markSize = () => { this._sizeDirty = true; };
      window.addEventListener('resize', markSize);
      if (typeof ResizeObserver === 'function') { try { new ResizeObserver(markSize).observe(canvas); } catch (_) { /* egal */ } }
      this._resize();
      this._bindInput();
      this._last = performance.now();
      this._raf = requestAnimationFrame(ts => this._frame(ts));
    }

    // ================= öffentliche API =================
    startLevel(def, opt = {}) {
      this.def = def || {};
      this.quiz = opt.quiz || null;
      this.profile = opt.profile || {};
      this.world = this._worldById(this.def.world);
      let built = null;
      if (this.def.objects) built = { objects: this.def.objects, length: this.def.length };
      else if (VR.Levels && VR.Levels.build) built = VR.Levels.build(this.def);
      if (!built) built = { objects: [], length: 300 };
      this.objs = built.objects.map(o => Object.assign({}, o, { wz0: o.wz }));
      this.objs.sort((a, b) => a.wz - b.wz);
      this.finishObj = this.objs.find(o => o.type === 'finish');
      if (!this.finishObj) { this.finishObj = { type: 'finish', lane: 0, wz: built.length || 300, wz0: built.length || 300 }; this.objs.push(this.finishObj); }
      this.length = this.finishObj.wz;
      this._moveTrigger = (VR.Levels && VR.Levels.MOVE_TRIGGER) || C.FAR;
      this.totalGates = this.objs.filter(o => o.type === 'gate').length;
      this.i0 = 0; this.sky.length = 0;
      this._resetPlayer();
      const p = this.profile;
      this.boards = Math.max(0, p.boardCount | 0);
      this.pmult = Math.max(1, p.mult | 0 || 1);
      this.score = 0; this.coins = 0; this.combo = 0; this.maxCombo = 0;
      this.correct = 0; this.wrong = 0; this.asked = 0; this.crashes = 0; this.itemsUsed = 0;
      this.mistakes = [];
      this.hearts = 3; this.maxHearts = C.MAX_HEARTS;
      this.runT = 0; this.startedAt = Date.now();
      this.perf = { frames: 0, time: 0, worst: 0, slow: 0, fpsAvg: 60 };
      this.revived = false;
      this.hint = null; this.timeScale = 1; this.pendingGate = null; this._hintY = null;
      this.lastHud = 0; this.fin = null; this.confettiT = 0;
      this.dist = 0; this.camY = 0; this.camX = 0;
      this._initScenery();
      this.state = 'run';
      this.h.onPrompt(null);
      this._hud(true);
    }
    pause() { if (this.state === 'run' || this.state === 'finishing') { this._paused = this.state; this.state = 'pause'; } }
    resume() { if (this.state === 'pause') { this.state = this._paused || 'run'; this._last = performance.now(); } }
    stop() { this.state = 'off'; this.objs = []; this.act.length = 0; this.sky.length = 0; this.h.onPrompt(null); this._clearFx(); this.c.setTransform(1, 0, 0, 1, 0, 0); }
    revive() {
      if (this.state !== 'failed' && this.state !== 'dying') return;
      this.hearts = 1; this.invul = 2; this.revived = true; this.dieT = 0; this.stumbleT = 0;
      this.crashSlow = 0.6; this.state = 'run';
      this._burst(this._pScreen().X, this._pScreen().Y - 40, '#7dd3fc', 30, 'ring');
      this.h.onToast('Weiter geht’s!', 'Du bist 2 Sekunden unverwundbar.', 'good');
      this.h.sfx('powerup');
      // offene Tor-Frage wieder anzeigen (_fail hat die Karte ausgeblendet)
      const g = this.pendingGate;
      if (g && g.q && !g.done) {
        if (g.type === 'skygate' && !(this.jet > 0)) { g.done = true; this.pendingGate = null; }
        else this.h.onPrompt(g.q.ask, g.q.dir, g.q);
      }
      this._hud(true);
    }
    setIdle(worldId) {
      this.world = this._worldById(worldId);
      this.state = 'idle';
      this.objs = []; this.sky.length = 0; this.i0 = 0; this.def = { num: 0 };
      this._resetPlayer();
      this.dist = 0; this.camX = 0; this.camY = 0; this.idleGen = 25; this.hint = null; this.timeScale = 1; this.pendingGate = null;
      this._clearFx();
      this._initScenery();
      this.h.onPrompt(null);
    }
    // Befehle: 'left' | 'right' | 'up' | 'down' | 'board'
    cmd(name) {
      if (this.state !== 'run') return;
      if (name === 'left' || name === 'right') this._laneCmd(name === 'left' ? -1 : 1);
      else if (name === 'up') this._jumpCmd();
      else if (name === 'down') this._rollCmd();
      else if (name === 'board') this._useBoard();
    }

    // ================= Interna: Setup =================
    _worldById(id) {
      const ws = VR.Worlds || [];
      return ws.find(w => w.id === id) || ws[0] || { id: id || 'track', name: 'Welt', palette: {} };
    }
    _resetPlayer() {
      this.lane = 0; this.prevLane = 0; this.px = 0; this.lean = 0;
      this.y = 0; this.vy = 0; this.ground = 0; this.grounded = true; this.onRoof = false;
      this.roll = 0; this.rollQueued = false; this.jumpBuf = 0; this.coyote = 0;
      this.jet = 0; this.jetTotal = 0; this.glide = false;
      this.magnet = 0; this.magnetTotal = 0; this.springs = 0; this.springsTotal = 0; this.x2 = 0; this.x2Total = 0; this.slowmo = 0; this.slowmoTotal = 0;
      this.shield = false; this.joker = 0; this.boardT = 0;
      this.invul = 0; this.stumbleT = 0; this.lastStumble = -99; this.stumbleLock = 0;
      this.cheer = 0; this.crashSlow = 0; this.dieT = 0;
      this.lastLaneT = -99; this.speed = 0; this.queuedAct = null;
    }
    _resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
      if (!this._sizeDirty && dpr === this.dpr && this.W) return;
      this._sizeDirty = false;
      const W =this.cv.clientWidth || window.innerWidth, H = this.cv.clientHeight || window.innerHeight;
      if (W === this.W && H === this.H && dpr === this.dpr) return;
      this.W = W; this.H = H; this.dpr = dpr;
      this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
      this._grad = {};
    }
    _initScenery() {
      this.scen = [[], []];
      this._scenRnd = U.seeded(U.hash(this.world.id + ':' + (this.def && this.def.num || 0)));
      this._fillScenery();
    }
    _fillScenery() {
      const WR = VR.WorldRender;
      if (!WR || !WR.makeScenery) return;
      for (let s = 0; s < 2; s++) {
        const list = this.scen[s], side = s ? 1 : -1;
        while (list.length && this._scEnd(list[0]) < this.dist - C.CAM - 4) list.shift();
        let end = list.length ? this._scEnd(list[list.length - 1]) : this.dist - C.CAM - 2;
        let guard = 0;
        while (end < this.dist + C.FAR + 10 && guard++ < 40) {
          const it = WR.makeScenery(this.world, side, end, this._scenRnd);
          if (!it) break;
          if (it.wz === undefined) it.wz = end;
          it._side = side;
          list.push(it);
          const e = this._scEnd(it);
          end = e > end ? e : end + 4;
        }
      }
    }
    _scEnd(it) { const e = VR.WorldRender.sceneryEnd ? VR.WorldRender.sceneryEnd(it) : it.wz + 6; return isFinite(e) ? e : it.wz + 6; }

    // ================= Eingabe =================
    _bindInput() {
      const cv = this.cv;
      cv.style.touchAction = 'none';
      let sx = 0, sy = 0, st = 0, fired = false, active = false, lastTap = 0, lastTapX = 0, lastTapY = 0, pid = null;
      cv.addEventListener('pointerdown', e => {
        if (VR.Audio && VR.Audio.unlock) try { VR.Audio.unlock(); } catch (_) { /* egal */ }
        sx = e.clientX; sy = e.clientY; st = performance.now(); fired = false; active = true; pid = e.pointerId;
      });
      cv.addEventListener('pointermove', e => {
        if (!active || fired || e.pointerId !== pid) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.hypot(dx, dy) < 24) return;
        fired = true;
        if (Math.abs(dx) > Math.abs(dy)) this.cmd(dx > 0 ? 'right' : 'left');
        else this.cmd(dy < 0 ? 'up' : 'down');
      });
      const up = e => {
        if (!active || e.pointerId !== pid) return;
        active = false;
        if (fired) return;
        const now = performance.now();
        if (now - st > 350 || Math.hypot(e.clientX - sx, e.clientY - sy) > 20) return;
        if (now - lastTap < 330 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 60) { this.cmd('board'); lastTap = 0; }
        else { lastTap = now; lastTapX = e.clientX; lastTapY = e.clientY; }
      };
      cv.addEventListener('pointerup', up);
      cv.addEventListener('pointercancel', () => { active = false; });
      window.addEventListener('keydown', e => {
        if (this.state !== 'run') return;
        const k = e.key;
        let c = null;
        if (k === 'ArrowLeft' || k === 'a' || k === 'A') c = 'left';
        else if (k === 'ArrowRight' || k === 'd' || k === 'D') c = 'right';
        else if (k === 'ArrowUp' || k === 'w' || k === 'W') c = 'up';
        else if (k === 'ArrowDown' || k === 's' || k === 'S') c = 'down';
        else if (k === ' ') c = 'board';
        if (c) { e.preventDefault(); if (!e.repeat) this.cmd(c); }
      });
    }
    _laneCmd(d) {
      const nl = U.clamp(this.lane + d, -1, 1);
      if (nl === this.lane) { this.lean = d * 0.6; return; }
      this.prevLane = this.lane; this.lane = nl; this.lastLaneT = this.gt;
      const lt = this._laneTimes || (this._laneTimes = [-99, -99, -99, -99, -99, -99]); lt.shift(); lt.push(this.gt);
      this.h.sfx('swish'); this.h.onEvent('lane');
      this._hintAction(d < 0 ? 'left' : 'right');
    }
    _queueTut(kind) {   // Tutorial: zu frühes Wischen wird gemerkt und im richtigen Moment ausgeführt
      const hn = this.hint;
      if (!hn || hn.done || hn.o.need !== kind || hn.o.at === undefined) return false;
      if (hn.o.at - this.dist <= this.nominal * (kind === 'jump' ? 0.3 : 0.4)) return false;
      this.queuedAct = { kind, at: hn.o.at };
      this._hintAction(kind);
      return true;
    }
    _jumpCmd() {
      if (this.jet > 0) return;
      if (this._queueTut('jump')) return;
      if (this.grounded || this.coyote > 0) this._doJump();
      else this.jumpBuf = 0.16;
    }
    _doJump() {
      this.vy = this.springs > 0 ? C.JUMP_V_SPRING : C.JUMP_V;
      this.y += 0.01; this.grounded = false; this.coyote = 0; this.jumpBuf = 0;
      this.roll = 0; this.rollQueued = false;
      this.h.sfx('jump'); this.h.onEvent('jump');
      this._hintAction('jump');
      if (this.springs > 0) this._burst(this._pScreen().X, this._pScreen().Y, '#86efac', 10, 'dot');
    }
    _rollCmd() {
      if (this.jet > 0) return;
      if (this._queueTut('roll')) return;
      if (!this.grounded) { this.vy = Math.min(this.vy, -26); this.rollQueued = true; this.glide = false; }
      else this._startRoll();
      this._hintAction('roll');
    }
    _startRoll() {
      this.roll = 0.7; this.rollQueued = false;
      this.h.sfx('roll'); this.h.onEvent('roll');
    }
    _useBoard() {
      if (this.boardT > 0 || this.boards <= 0) return;
      this.boards--; if (this.profile) this.profile.boardCount = this.boards;
      this.boardT = 30; this.itemsUsed++;
      this.h.sfx('board'); this.h.onEvent('board');
      this.h.onToast('Schwebebrett!', '30 Sekunden – es fängt einen Zusammenstoß ab.', 'item');
      const p = this._pScreen(); this._burst(p.X, p.Y, '#c4b5fd', 22, 'spark');
      this._hud(true);
    }

    // ================= Hauptschleife =================
    _frame(ts) {
      this._raf = requestAnimationFrame(t2 => this._frame(t2));
      let dt = (ts - this._last) / 1000; this._last = ts;
      if (!(dt > 0)) dt = 1 / 60;
      const pf = this.perf;
      if (this.state !== 'off' && this.state !== 'pause') {
        pf.frames++; pf.time += dt; if (dt > pf.worst && pf.frames > 5) pf.worst = dt; if (dt > 1 / 40) pf.slow++;
        pf.fpsAvg += (1 / Math.max(dt, 1e-3) - pf.fpsAvg) * 0.05;
        // adaptive Auflösung: bei Ruckeln Pixeldichte stufenweise senken (2 → 1,25)
        const aw = this._aw || (this._aw = { t: 0, n: 0, good: 0, ups: 0 });
        if (dt < 0.25) { aw.t += dt; aw.n++; }
        if (aw.t > 2) {
          const fps = aw.n / aw.t; aw.t = 0; aw.n = 0;
          const cur = this.dprCap || Math.min(window.devicePixelRatio || 1, 2);
          const maxD = Math.min(window.devicePixelRatio || 1, 2);
          if (this.state !== 'run') aw.good = 0;
          else if (fps < 50 && cur > 1.25) { this.dprCap = Math.max(1.25, cur - 0.25); pf.dprCap = this.dprCap; aw.good = 0; }
          else if (fps > 58 && cur < maxD && (aw.ups || 0) < 2) { if (++aw.good >= 5) { this.dprCap = Math.min(maxD, cur + 0.25); pf.dprCap = this.dprCap; aw.good = 0; aw.ups = (aw.ups || 0) + 1; } }
          else aw.good = 0;
        }
      }
      dt = Math.min(dt, 0.05);
      if (this.state === 'off') return;
      this._sizeCheckT += dt;
      if (this._sizeCheckT > 2) { this._sizeCheckT = 0; this._sizeDirty = true; }   // Sicherheitsnetz, falls ein Größenereignis fehlt
      this._resize();
      this.t += dt;
      const P = this.prof, t0 = P ? performance.now() : 0;
      if (this.state === 'idle') this._updateIdle(dt);
      else if (this.state !== 'pause' && this.state !== 'failed' && this.state !== 'done') this._update(dt);
      else if (this.state === 'failed' || this.state === 'done') this._updateFx(dt);
      const t1 = P ? performance.now() : 0;
      this._draw();
      if (P) { P.update += t1 - t0; P.draw += performance.now() - t1; P.n++; }
    }

    _nominalSpeed() {
      const sp = this.def.speed || [10, 12];
      const k = U.clamp(this.dist / Math.max(1, this.length), 0, 1);
      return U.lerp(sp[0], sp[1], k);
    }

    _update(dt) {
      // Zeitlupe für Tutorial-Hinweise
      const tsTarget = this.hint && !this.hint.done ? 0.5 : 1;
      this.timeScale += (tsTarget - this.timeScale) * Math.min(1, dt * 6);
      const sdt = dt * this.timeScale;
      this.gt += sdt;
      const running = this.state === 'run';
      if (running) this.runT += dt;

      // Tempo
      const nominal = this._nominalSpeed();
      this.nominal = nominal;
      let sp = nominal * Math.min(1, 0.35 + this.runT * 0.9);
      if (this.slowmo > 0) sp *= 0.6;
      if (this.crashSlow > 0) sp *= 1 - this.crashSlow * 0.55;
      if (this.state === 'dying') sp = this.speed * Math.max(0, 1 - dt * 4);
      if (this.state === 'finishing') { this.fin.t += dt; sp = this.fin.v * Math.max(0, 1 - this.fin.t / 1.6); }
      this.speed = sp;
      const distPrev = this.dist;
      this.dist += sp * sdt;

      // Timer
      const dec = k => { if (this[k] > 0) this[k] = Math.max(0, this[k] - sdt); };
      dec('roll'); dec('invul'); dec('stumbleT'); dec('stumbleLock'); dec('cheer'); dec('jumpBuf'); dec('coyote');
      dec('magnet'); dec('springs'); dec('x2'); dec('slowmo'); dec('crashSlow');
      if (this.boardT > 0) { this.boardT = Math.max(0, this.boardT - sdt); if (this.boardT === 0) this.h.onToast('Brett ist leer', 'Doppelt tippen für ein neues.', 'info'); }
      if (this.jet > 0) {
        this.jet -= sdt;
        // sanfte Landung: über den ganzen Gleitflug (~1,4 s) und kurz danach unverwundbar
        if (this.jet <= 0) { this.jet = 0; this.glide = true; this.vy = 0; this.invul = Math.max(this.invul, 2.2); this.h.sfx('land'); }
      }
      this.shake = Math.max(0, this.shake - dt * 1.6);
      this.flash = Math.max(0, this.flash - dt * 2.2);

      // Spurwechsel (weich, ~0.15 s) + Neigung
      const dLane = this.lane - this.px;
      const step = Math.sign(dLane) * Math.min(Math.abs(dLane), Math.max(Math.abs(dLane) * sdt * 14, sdt * 4));
      this.px += step;
      const leanT = U.clamp(dLane * 1.6, -1, 1);
      this.lean += (leanT - this.lean) * Math.min(1, dt * 12);
      const pX = this.px * C.LANE_W;

      // Aktive Objekte sammeln (sortiert nach wz0), bewegte Züge mitführen
      const act = this.act; act.length = 0;
      const objs = this.objs;
      // (verschobene Himmels-Tore bleiben aktiv, bis sie durchflogen sind)
      while (this.i0 < objs.length && objs[this.i0].wz0 + 60 < this.dist - C.CAM && !(objs[this.i0].moving && objs[this.i0].wz + objs[this.i0].len > this.dist - C.CAM - 2) && !(objs[this.i0].type === 'skygate' && !objs[this.i0].done)) this.i0++;
      for (let i = this.i0; i < objs.length; i++) {
        const o = objs[i];
        if (o.wz0 - this.dist > C.FAR + 4) break;
        if (o.moving && o.wz + o.len < this.dist - C.CAM - 2) continue;
        o.wzPrev = o.wz;
        // fahrende Züge: starten, sobald sie in Sicht kommen (z ≤ MOVE_TRIGGER), dann wz −= speed·dt (siehe levels.js)
        if (o.type === 'train' && o.speed > 0 && (o.moving || o.wz - this.dist <= this._moveTrigger)) { o.moving = true; o.wz -= o.speed * sdt; }
        act.push(o);
      }

      // Standhöhe
      let ground = 0, roofHere = false;
      for (let i = 0; i < act.length; i++) {
        const o = act[i];
        if (o.type !== 'train' && o.type !== 'ramp') continue;
        if (Math.abs(o.lane * C.LANE_W - pX) > 1.2) continue;
        if (o.type === 'train') {
          if (this.dist >= o.wz - 0.35 && this.dist <= o.wz + o.len + 0.25 && this.y >= C.TRAIN_H - 0.6) { if (C.TRAIN_H > ground) ground = C.TRAIN_H; roofHere = true; }
        } else {
          const len = o.len || C.RAMP_LEN;
          if (this.dist >= o.wz && this.dist <= o.wz + len + 0.3) {
            const hh = C.TRAIN_H * U.clamp((this.dist - o.wz) / len, 0, 1);
            if (this.y >= hh - 1.6 && hh > ground) ground = hh;
          }
        }
      }
      this.ground = ground;

      // Vertikal
      const wasGrounded = this.grounded;
      if (this.jet > 0) {
        this.y += (C.JET_Y - this.y) * Math.min(1, sdt * 3.2); this.vy = 0; this.grounded = false;
      } else if (this.y > ground + 0.001 || this.vy > 0) {
        if (this.roll > 0 && this.vy <= 0 && !this.glide) this.vy = Math.min(this.vy, -26);   // rollend von der Kante: schnell runter
        const g = this.glide && this.vy < 0 ? C.GRAVITY * 0.18 : C.GRAVITY;
        this.vy -= g * sdt;
        if (this.glide) this.vy = Math.max(this.vy, -4.5);
        this.y += this.vy * sdt;
        this.grounded = false;
        if (this.y <= ground) this._land(ground);
        if (wasGrounded && !this.grounded && this.vy <= 0) this.coyote = 0.1;
      } else {
        this.y = ground; this.vy = 0; this.grounded = true;
      }
      const onRoofNow = this.grounded && ground >= C.TRAIN_H - 0.01 && roofHere;
      if (onRoofNow && !this.onRoof && this.state === 'run') { this.h.onEvent('roof'); if (this.gt - (this._roofT || -9) > 1.5) this.h.sfx('land'); this._roofT = this.gt; }
      this.onRoof = onRoofNow;
      if (this.grounded && this.jumpBuf > 0) this._doJump();

      if (running || this.state === 'dying') this._collide(act, distPrev, pX, sdt);

      // Punkte für Strecke
      if (running) this.score += sp * sdt * 0.5 * this._mult();

      // Szenerie, Partikel, Kamera
      this._fillScenery();
      this._updateFx(dt);
      this._camera(dt, pX);

      // Tod / Ziel
      if (this.state === 'dying') { this.dieT += dt; if (this.dieT > 1.3) { this.state = 'failed'; this.h.onFail(this._result(0)); } }
      if (this.state === 'finishing') {
        this.confettiT -= dt;
        if (this.confettiT <= 0 && this.fin.t < 1.6) { this.confettiT = 0.12; this._confetti(14); }
        if (this.fin.t > 2.3 && !this.fin.sent) { this.fin.sent = true; this.state = 'done'; this.h.onLevelDone(this._result(this.fin.stars)); }
      }
      if (this.t - this.lastHud > 0.1) this._hud();
    }

    _land(ground) {
      const impact = -this.vy;
      this.y = ground; this.vy = 0; this.grounded = true;
      if (this.glide) { this.glide = false; this.invul = Math.max(this.invul, 1); }
      if (impact > 6) {
        this.h.sfx('land');
        const p = this._pScreen();
        for (let i = 0; i < 8; i++) this._part(p.X + U.rnd(-14, 14), p.Y, U.rnd(-90, 90), U.rnd(-80, -20), 0.45, 'rgba(255,255,255,.75)', U.rnd(2, 4), 'dot', 200);
      }
      if (this.rollQueued) this._startRoll();
    }

    _camera(dt, pX) {
      const tx = pX * 0.35;
      this.camX += (tx - this.camX) * Math.min(1, dt * 6);
      let ty = this.ground;
      if (this.jet > 0 || this.glide) ty = Math.max(this.y * 0.82, this.ground);
      else if (this.y > this.ground + 2.5) ty = this.ground + (this.y - this.ground - 2.5) * 0.5;
      this.camY += (ty - this.camY) * Math.min(1, dt * 3.2);
    }

    _mult() { return this.pmult * (this.x2 > 0 ? 2 : 1); }
    _comboF() { return Math.min(5, 1 + Math.floor(this.combo / 3)); }

    // ================= Kollisionen & Ereignisse =================
    _collide(act, distPrev, pX, sdt) {
      const running = this.state === 'run';
      const top = this.y + (this.roll > 0 ? C.ROLL_H : C.PLAYER_H);
      let insideTrain = false;
      for (let i = 0; i < act.length; i++) {
        const o = act[i];
        const dz = o.wz - this.dist;
        switch (o.type) {
          case 'low': case 'high': case 'full': {
            if (o.hit || !running) break;
            if (o.wz > this.dist + 0.45 || o.wz < distPrev - 0.45) break;
            if (Math.abs(o.lane * C.LANE_W - pX) > 1.15) break;   // etwas nachsichtig beim Spurwechsel
            let hit;
            if (o.type === 'low') hit = this.y < C.LOW_BARRIER_H - 0.08;
            else if (o.type === 'high') hit = top > C.HIGH_BARRIER_Y0 + 0.05 && this.y < C.HIGH_BARRIER_Y1;
            else hit = this.y < C.FULL_BARRIER_H - 0.08;
            if (hit) this._crash(o);
            else if (!o.passed) { o.passed = true; }
            break;
          }
          case 'train': {
            const lat = Math.abs(o.lane * C.LANE_W - pX);
            if (lat > 1.35) { o.ghost = 0; break; }
            const end = o.wz + o.len;
            if (this.dist < o.wz - 0.6 || this.dist > end + 0.3) { o.ghost = 0; break; }
            const below = this.y < C.TRAIN_H - 0.4;
            if (!below) break;
            const frontWasAhead = (o.wzPrev !== undefined ? o.wzPrev : o.wz) - distPrev > 0.05;
            if (this.invul > 0 || !running) { if (this.dist > o.wz - 0.2) { insideTrain = true; o.ghost = 1; } break; }
            if (frontWasAhead && dz <= 0.4) { o.ghost = 1; insideTrain = true; this._crash(o); }
            else if (dz < -0.2 && this.stumbleLock <= 0) this._stumble(o);
            break;
          }
          case 'ramp': {
            if (!running || this.stumbleLock > 0) break;
            const len = o.len || C.RAMP_LEN;
            if (Math.abs(o.lane * C.LANE_W - pX) > 1.2 || this.dist < o.wz || this.dist > o.wz + len) break;
            const hh = C.TRAIN_H * (this.dist - o.wz) / len;
            if (this.y < hh - 1.6 && this.invul <= 0) this._stumble(o);
            break;
          }
          case 'coin': {
            if (o.taken || !running && this.state !== 'finishing') break;
            this._coinCheck(o, dz, pX);
            break;
          }
          case 'item': {
            if (o.taken || !running) break;
            const iy = o.y !== undefined ? o.y : 1.0;
            if (Math.abs(dz) < 0.9 && Math.abs(o.lane * C.LANE_W - pX) < 1.2 && iy > this.y - 0.5 && iy < this.y + 2.3) this._collectItem(o);
            break;
          }
          case 'gate': {
            if (o.done || !running) break;
            if (!o.q && dz < this.nominal * ASK_SECS && this._canAsk()) this._ask(o);
            if (o.q) o.appear = Math.min(1, (o.appear || 0) + sdt * 2.5);
            if (this.dist >= o.wz) { if (o.q) this._passGate(o, false); else o.done = true; }
            break;
          }
          case 'skygate': {
            if (o.done || !running) break;
            if (!o.q && this.jet > 0 && dz < this.nominal * ASK_SECS && dz / Math.max(1, this.speed) < this.jet - 0.25 && this._canAsk()) this._ask(o);
            if (o.q) o.appear = Math.min(1, (o.appear || 0) + sdt * 2.5);
            if (this.dist >= o.wz) { if (o.q) this._passGate(o, true); else o.done = true; }
            break;
          }
          case 'hint': {
            if (o.shown || !running) break;
            if (dz < 0.5) this._showHint(o);
            break;
          }
          case 'finish': {
            if (running && this.dist >= o.wz) this._finish();
            break;
          }
        }
      }
      if (this.invul > 0 && insideTrain) this.invul = Math.max(this.invul, 0.3);
      // Himmels-Münzband (von der Engine erzeugt)
      if (this.sky.length) {
        for (let i = 0; i < this.sky.length; i++) { const o = this.sky[i]; if (!o.taken) this._coinCheck(o, o.wz - this.dist, pX); }
        while (this.sky.length && this.sky[0].wz < this.dist - 3) this.sky.shift();
      }
      // Hinweis beenden
      const hn = this.hint;
      if (hn && !hn.done && this.dist > (hn.o.at !== undefined ? hn.o.at + 1.5 : hn.o.wz + 14)) hn.done = true;
      // gepufferte Tutorial-Aktion genau im richtigen Moment ausführen
      const qa = this.queuedAct;
      if (qa && running) {
        const left = qa.at - this.dist;
        if (left <= this.nominal * (qa.kind === 'jump' ? 0.2 : 0.3)) { this.queuedAct = null; if (qa.kind === 'jump') { if (this.grounded) this._doJump(); else this.jumpBuf = 0.16; } else this._startRoll(); }
        else if (left < -1) this.queuedAct = null;
      }
      if (hn) { hn.t += sdt; if (hn.done) { hn.out += sdt * 3; if (hn.out >= 1) this.hint = null; } }
    }

    _coinCheck(o, dz, pX) {
      const cy = o.y !== undefined ? o.y : 0.9;
      const ox = (o.lane || 0) * C.LANE_W;
      if (this.magnet > 0 && dz < 16 && dz > -1.5 && Math.abs(cy - this.y) < 5) {
        const k = U.clamp(1 - dz / 16, 0, 1), e = k * k;
        o.dx = (pX - ox) * e; o.dy = (this.y + 1 - cy) * e;
        if (dz < 1.2) this._takeCoin(o);
        return;
      }
      if (Math.abs(dz) < 0.85 && Math.abs(ox - pX) < 1.15 && cy > this.y - 0.5 && cy < this.y + 2.3) this._takeCoin(o);
    }
    _takeCoin(o) {
      o.taken = true;
      this.coins++; this.score += 10 * this._mult();
      if (this.t - (this._coinSfxT || 0) > 0.05) { this.h.sfx('coin'); this._coinSfxT = this.t; }
      this.h.onEvent('coin');
      const p = this._pScreen(1.3);
      for (let i = 0; i < 3; i++) this._part(p.X + U.rnd(-10, 10), p.Y + U.rnd(-10, 10), U.rnd(-60, 60), U.rnd(-140, -60), 0.4, '#ffe066', U.rnd(2, 3.5), 'spark', 120);
    }

    _crash(o) {
      if (this.invul > 0 || this.state !== 'run') return;
      o.hit = true;
      if (o.type !== 'train') o.fly = 0.001;
      const p = this._pScreen(0.9);
      this.combo = Math.max(0, this.combo);
      if (this.boardT > 0) {
        this.boardT = 0; this.invul = 1; this.shake = 0.25;
        this.h.sfx('crash');
        this.h.onToast('Brett zerbrochen!', 'Es hat dich gerettet.', 'info');
        this._burst(p.X, p.Y + 20, '#c4b5fd', 26, 'spark');
        this._hud(true); return;
      }
      if (this.shield) {
        this.shield = false; this.invul = 1; this.shake = 0.2;
        this.h.sfx('shield');
        this.h.onToast('Blase geplatzt!', 'Sie hat dich beschützt.', 'info');
        this._burst(p.X, p.Y, '#93c5fd', 30, 'ring');
        this._hud(true); return;
      }
      this.hearts--; this.crashes++;
      this.invul = 1.6; this.shake = 0.55; this.flash = 0.35; this.flashCol = '255,60,60';
      this.stumbleT = 0.55; this.crashSlow = 1; this.roll = 0;
      this.h.sfx('crash'); this.h.onEvent('crash');
      this._burst(p.X, p.Y, '#fde68a', 22, 'spark');
      this._float('-1 ❤', p.X, p.Y - 70, '#ff6b6b', 30);
      if (this.hearts <= 0) { this._fail(); return; }
      this.h.onToast('Autsch!', VR.controlText(CRASH_TIP[o.type] || 'Pass auf!'), 'bad');
      this._hud(true);
    }
    _stumble(o) {
      if (this.invul > 0) return;
      const again = this.gt - this.lastStumble < 5;
      this.lastStumble = this.gt; this.stumbleLock = 0.35;
      const back = this.prevLane !== this.lane ? this.prevLane : U.clamp(this.lane + (this.px < this.lane ? -1 : 1), -1, 1);
      this.lane = back; this.prevLane = back;
      this.stumbleT = 0.45; this.shake = Math.max(this.shake, 0.18);
      this.h.sfx('stumble'); this.h.onEvent('stumble');
      if (again) { this._crash(o); return; }
      this.h.onToast('Gestolpert!', 'Nochmal stolpern kostet ein Herz.', 'bad');
    }
    _fail() {
      this.state = 'dying'; this.dieT = 0; this.stumbleT = 0;
      this.h.onPrompt(null); this.h.sfx('fail');
      this._hud(true);
    }
    _finish() {
      this.state = 'finishing';
      const total = this.asked;
      const pct = total ? this.correct / total : 1;
      let stars = 1;
      if (pct >= 0.7) stars = 2;
      if (pct >= 0.9 && this.crashes <= 1) stars = 3;
      this.fin = { t: 0, v: this.speed, stars, sent: false };
      this.cheer = 3; this.confettiT = 0;
      this.h.onPrompt(null); this.h.sfx('finish');
      this._confetti(60);
      this.flash = 0.4; this.flashCol = '255,255,255';
      this._hud(true);
    }
    _result(stars) {
      return {
        levelNum: this.def.num || 0, stars, score: Math.round(this.score), coins: this.coins,
        correct: this.correct, wrong: this.wrong, total: this.asked, crashes: this.crashes,
        maxCombo: this.maxCombo, mistakes: this.mistakes.slice(), timeSec: Math.round(this.runT), itemsUsed: this.itemsUsed,
      };
    }

    // ---- Vokabel-Tore ----
    // immer nur EINE offene Frage: das nächste Tor wird erst gefragt, wenn das vorige durchlaufen ist
    _canAsk() { const p = this.pendingGate; return !p || !!p.done; }
    _ask(o) {
      if (!this.quiz) { o.done = true; return; }
      let q = null;
      try { q = this.quiz.next(3); } catch (e) { console.warn(e); }
      if (!q || !q.opts || !q.opts.length) { o.done = true; return; }
      o.q = q; o.appear = 0; o.askT = this.gt;
      this.pendingGate = o;
      const w = q.word, de = typeof shortDe === 'function' ? shortDe(w.de) : w.de;
      const say = typeof speakText === 'function' ? speakText(w.en) : w.en;
      if (q.isNew) {
        // Lernmoment: Ein ganz neues Wort wird gezeigt statt geraten – die Lösung leuchtet, Joker bleibt erhalten
        o.teach = true;
        this.h.onToast('✨ Neues Wort!', w.en + ' = ' + de, 'info');
      } else if (this.joker > 0 && o.type === 'gate') { o.joker = true; this.joker--; }   // Joker nur für Boden-Tore
      this.h.onPrompt(q.ask, q.dir, q);   // die UI spricht englische Fragewörter (en-de) selbst
      if (q.isNew && q.dir === 'de-en') this.h.speak(say);
      this.h.sfx('ding');
      this._hud(true);
    }
    _passGate(o, sky) {
      o.done = true; o.passT = 0;
      const q = o.q;
      const idx = U.clamp(Math.round(this.px), -1, 1) + 1;
      o.chosen = idx;
      const opt = q.opts[idx] || null;   // weniger als 3 Antworten: leere Spur zählt als falsch
      const ok = !!(opt && opt.ok);
      // zögerlich = knapp vor dem Tor gewechselt, oft hin und her gewechselt (nur Boden-Tor) oder Joker-Hilfe
      let flips = 0; for (const tt of (this._laneTimes || [])) if (tt > this.gt - 2.5 && tt > (o.askT || 0)) flips++;
      const hesitant = (this.gt - this.lastLaneT < HESITANT_SECS && this.lastLaneT > (o.askT || 0)) || (!sky && flips >= 3) || !!o.joker || !!o.teach || !!q.isNew;   // neues Wort: Treffer war gezeigt → Box steigt noch nicht (wie in den Mini-Spielen)
      const readT = this.gt - (o.askT || 0);
      // weich werten (kein echter Fehler im Lernstand): Lernmoment bei neuen Wörtern oder zu kurze Lesezeit im Flug
      const soft = !!o.teach || (sky && readT < 3);
      this.asked++;
      if (this.pendingGate === o) this.pendingGate = null;
      // Fragekarte nur ausblenden, wenn keine andere gefragte Pforte mehr offen ist
      let nx = null;
      for (const g of this.act) if (g !== o && (g.type === 'gate' || g.type === 'skygate') && g.q && !g.done && (!nx || g.wz < nx.wz)) nx = g;
      if (nx) { this.pendingGate = nx; this.h.onPrompt(nx.q.ask, nx.q.dir, nx.q); } else this.h.onPrompt(null);
      const p = this._pScreen(2.4);
      if (ok) {
        this.combo++; this.correct++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        const cf = this._comboF();
        const pts = (sky ? 200 : 100) * cf * this._mult();
        this.score += pts; this.coins += 5; this.cheer = 0.8;
        this.h.sfx('right');
        if (this.combo % 3 === 0 && cf > 1) this.h.sfx('combo');
        this.h.onToast(o.teach ? 'Neues Wort gelernt!' : sky ? 'Himmels-Treffer!' : 'Richtig!', '+' + pts + ' Punkte  ·  🪙 +5' + (cf > 1 ? '  ·  Combo ×' + cf : ''), 'good');
        this._float('+' + pts, p.X, p.Y - 26, '#7CFF9B', 34);
        this._burst(p.X, p.Y - 20, '#4ade80', 24, 'spark');
        this._burst(p.X, p.Y - 20, '#fde047', 12, 'star');
        try { this.quiz.record(q, true, { hesitant }); } catch (e) { console.warn(e); }
        this.h.onEvent('correct');
      } else {
        if (!o.teach) this.combo = 0;
        this.wrong++;
        if (!this.mistakes.some(w => w.key === q.word.key)) this.mistakes.push(q.word);
        const w = q.word, de = typeof shortDe === 'function' ? shortDe(w.de) : w.de;
        this.h.sfx('wrong');
        if (o.teach) this.h.onToast('Fast! Merk es dir:', w.en + ' = ' + de, 'info');
        else this.h.onToast(sky ? 'Knapp daneben!' : 'Leider falsch!', w.en + ' = ' + de, 'bad');
        this.h.speak(typeof speakText === 'function' ? speakText(w.en) : w.en);
        const info = opt ? { chosenKey: opt.key } : {};
        if (soft) info.soft = true;
        try { this.quiz.record(q, false, info); } catch (e) { console.warn(e); }
        this.h.onEvent('wrong');
        this._float('✗', p.X, p.Y - 26, '#ff6b6b', 40);
        if (!sky && !o.teach) {
          this.hearts--; this.shake = 0.35; this.flash = 0.3; this.flashCol = '255,60,60';
          if (this.hearts <= 0) { this.h.saveStats(); this._fail(); return; }
        }
      }
      this.h.saveStats();
      this._hud(true);
    }

    // ---- Items ----
    _collectItem(o) {
      o.taken = true; this.itemsUsed++;
      const k = o.kind, d = ITEM[k] || { name: k, sub: '' };
      const up = d.up ? 2 * ((this.profile.upgrades && this.profile.upgrades[k]) | 0) : 0;
      const dur = (d.dur || 0) + up;
      let title = d.name, sub = d.sub;
      switch (k) {
        case 'magnet': this.magnet = this.magnetTotal = dur; break;
        case 'springs': this.springs = this.springsTotal = dur; break;
        case 'x2': this.x2 = this.x2Total = dur; break;
        case 'slowmo': this.slowmo = this.slowmoTotal = dur; break;
        case 'shield': this.shield = true; break;
        case 'joker': this.joker = 2; break;
        case 'board': this.boards++; if (this.profile) this.profile.boardCount = this.boards; break;
        case 'heart':
          if (this.hearts < this.maxHearts) { this.hearts++; sub = 'Jetzt hast du ' + this.hearts + ' Herzen.'; }
          else { this.score += 250 * this._mult(); sub = 'Herzen voll: +250 Punkte'; }
          break;
        case 'chest': {
          if (Math.random() < 0.22) { this.boards++; if (this.profile) this.profile.boardCount = this.boards; sub = '+1 Schwebebrett!'; }
          else { const n = U.rint(1, 6) * 50; this.coins += n; sub = '🪙 +' + n + ' Münzen!'; }
          break;
        }
        case 'jetpack': this._startJet(dur); break;
      }
      this.h.sfx(k === 'jetpack' ? 'jet' : 'powerup');
      this.h.onEvent('item', k);
      if (k === 'jetpack') this.h.onEvent('jetpack');
      this.h.onToast(title + '!', sub, 'item');
      const p = this._pScreen(1.2);
      this._burst(p.X, p.Y, ITEM_COL[k] || '#fff', 26, 'spark');
      this._burst(p.X, p.Y, '#ffffff', 1, 'ring');
      this._hud(true);
    }
    _startJet(dur) {
      const nv = Math.max(this.nominal || 10, 6);
      const ng = this.objs.find(o => (o.type === 'gate' || o.type === 'finish') && !o.done && o.wz > this.dist);
      // Himmels-Tore dieses Flugs neu verteilen: nacheinander gefragt, jedes mit ≥ SKY_GAP s Lesezeit, alle vor der Landung
      const SKY_GAP = 3.4;
      const sg = this.objs.filter(o => o.type === 'skygate' && !o.done && !o.q && o.wz0 > this.dist && o.wz0 < this.dist + nv * 9.5);
      // Flug so lang, dass alle Himmels-Tore Platz haben (3 Tore → ~11 s), aber nie bis ins nächste Boden-Tor
      if (sg.length) dur = Math.max(dur, 1.0 + sg.length * SKY_GAP);
      if (ng) dur = U.clamp((ng.wz - this.dist) / nv - 2.6, 3, dur);
      this.jet = this.jetTotal = dur; this.roll = 0; this.rollQueued = false; this.glide = false;
      if (sg.length) {
        const k = Math.min(sg.length, Math.floor((dur - 0.7) / SKY_GAP));
        const gap = k ? Math.min(4, (dur - 0.7) / k) : 0;
        sg.forEach((o, i) => { if (i < k) o.wz = this.dist + nv * gap * (i + 1); else o.done = true; });
      }
      // Münzband in Flughöhe – weicht Himmels-Toren aus
      const sp = nv;
      const from = this.dist + sp * 1.1, to = this.dist + sp * (dur - 0.8);
      const skyG = this.objs.filter(o => o.type === 'skygate' && !o.done && o.wz > from - 8 && o.wz < to + 8).map(o => o.wz);
      const ph = Math.random() * 6;
      this.sky.length = 0;
      for (let z = from; z < to; z += 2.1) {
        if (skyG.some(g => Math.abs(g - z) < 7)) continue;
        if (this.finishObj && z > this.finishObj.wz - 4) break;
        const lane = Math.round(Math.sin(z * 0.045 + ph) * 1.25);
        this.sky.push({ type: 'coin', lane: U.clamp(lane, -1, 1), wz: z, wz0: z, y: C.JET_Y + 0.3 });
      }
    }

    // ---- Tutorial-Hinweise ----
    _showHint(o) {
      o.shown = true;
      if (this.hint && !this.hint.done) this.hint.done = true;
      this.hint = { o, t: 0, out: 0, done: false };
      this.h.sfx('tick');
    }
    _hintAction(a) {
      const hn = this.hint;
      if (!hn || hn.done) return;
      const need = hn.o.need;
      if (!need || need === a || (need === 'lane' && (a === 'left' || a === 'right'))) hn.done = true;
    }

    // ---- HUD ----
    _hud(force) {
      if (!force && this.t - this.lastHud < 0.1) return;
      this.lastHud = this.t;
      const items = [];
      if (this.jet > 0) items.push({ kind: 'jetpack', left: this.jet, total: this.jetTotal });
      if (this.magnet > 0) items.push({ kind: 'magnet', left: this.magnet, total: this.magnetTotal });
      if (this.springs > 0) items.push({ kind: 'springs', left: this.springs, total: this.springsTotal });
      if (this.x2 > 0) items.push({ kind: 'x2', left: this.x2, total: this.x2Total });
      if (this.slowmo > 0) items.push({ kind: 'slowmo', left: this.slowmo, total: this.slowmoTotal });
      if (this.boardT > 0) items.push({ kind: 'board', left: this.boardT, total: 30 });
      if (this.shield) items.push({ kind: 'shield', left: 1, total: 1 });
      if (this.joker > 0) items.push({ kind: 'joker', left: this.joker, total: 2 });
      this.h.onHud({
        score: Math.round(this.score), coins: this.coins, hearts: Math.max(0, this.hearts), maxHearts: this.maxHearts,
        combo: this.combo, comboMult: this._comboF(), mult: this._mult(),
        progress: U.clamp(this.dist / Math.max(1, this.length), 0, 1), items, boards: this.boards,
        levelNum: this.def.num || 0, worldName: this.world.name || '',
        gates: this.asked, totalGates: this.totalGates, correct: this.correct,
      });
    }

    // ================= Menü-Hintergrund =================
    _updateIdle(dt) {
      this.speed = 5.5; this.nominal = 5.5;
      this.dist += this.speed * dt; this.gt += dt;
      // Deko: abgestellte Züge an der Seite und Münzlinien in der Mitte
      while (this.idleGen < this.dist + C.FAR + 10) {
        const r = Math.random(), z = this.idleGen;
        if (r < 0.45) this.objs.push({ type: 'train', lane: Math.random() < 0.5 ? -1 : 1, wz: z, wz0: z, len: U.rint(10, 18), speed: 0, cars: 2, style: this.world.trainStyle });
        else if (r < 0.75) for (let k = 0; k < 6; k++) this.objs.push({ type: 'coin', lane: 0, wz: z + k * 2, wz0: z + k * 2, y: 0.9 });
        this.idleGen += U.rnd(22, 38);
      }
      while (this.objs.length && this.objs[0].wz0 + 30 < this.dist - C.CAM) this.objs.shift();
      const act = this.act; act.length = 0;
      for (const o of this.objs) { if (o.wz0 - this.dist > C.FAR + 4) break; act.push(o); }
      this._fillScenery();
      this._updateFx(dt);
      this.camX += (0 - this.camX) * Math.min(1, dt * 3); this.camY += (0 - this.camY) * Math.min(1, dt * 3);
    }

    // ================= Effekte =================
    _clearFx() { for (const p of this.parts) p.on = false; for (const t of this.texts) t.on = false; }
    _part(x, y, vx, vy, life, col, r, kind, g) {
      const ps = this.parts;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.on) continue;
        p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.max = life; p.col = col; p.r = r; p.kind = kind; p.g = g === undefined ? 600 : g;
        p.rot = Math.random() * 6.28; p.vr = U.rnd(-8, 8);
        return p;
      }
      return null;
    }
    _burst(x, y, col, n, kind) {
      if (kind === 'ring') { this._part(x, y, 0, 0, 0.5, col, 10, 'ring', 0); if (n <= 1) return; }
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, v = U.rnd(80, 300);
        this._part(x, y, Math.cos(a) * v, Math.sin(a) * v - 80, U.rnd(0.45, 0.9), col, U.rnd(2, 5), kind === 'ring' ? 'dot' : kind, 380);
      }
    }
    _confetti(n) {
      const cols = ['#ff5d73', '#4cc9f0', '#ffd23f', '#8ac926', '#b388eb', '#ff9f1c', '#ffffff'];
      for (let i = 0; i < n; i++) this._part(U.rnd(0, this.W), U.rnd(-40, -5), U.rnd(-40, 40), U.rnd(60, 220), U.rnd(2.2, 3.4), U.pick(cols), U.rnd(4, 8), 'conf', 90);
    }
    _float(text, x, y, col, size) {
      const ts = this.texts;
      let t = ts.find(q => !q.on) || ts[0];
      t.on = true; t.text = text; t.x = x; t.y = y; t.col = col; t.size = size; t.life = 1.1; t.max = 1.1;
    }
    _updateFx(dt) {
      for (const p of this.parts) {
        if (!p.on) continue;
        p.life -= dt; if (p.life <= 0) { p.on = false; continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.kind === 'conf') { p.vx += Math.sin(this.t * 3 + p.rot) * 60 * dt; }
      }
      for (const t of this.texts) { if (!t.on) continue; t.life -= dt; t.y -= 55 * dt; if (t.life <= 0) t.on = false; }
      for (const o of this.act) if (o.fly) { o.fly = Math.min(2, o.fly + dt * 2.2); if (o.fly < 1.2) o.wz += dt * (this.speed + 16); }   // weggeschleudert: fliegt nach vorne weg
      for (const o of this.act) if (o.passT !== undefined) o.passT += dt;
      // Tempolinien
      const fast = this._speedFx();
      if (fast > 0) for (const l of this.lines) { l.r += l.v * dt * (1 + fast); if (l.r > 1.3 || l.l <= 0) { do { l.a = Math.random() * 6.283; } while (Math.abs(l.a - Math.PI / 2) < 0.55); /* nicht durch die Figur */ l.r = U.rnd(0.25, 0.6); l.v = U.rnd(0.9, 1.6); l.l = U.rnd(0.06, 0.16); } }
    }
    _speedFx() {
      if (this.state !== 'run') return 0;
      let f = U.clamp((this.speed - 15) / 8, 0, 1);
      if (this.jet > 0) f = Math.max(f, 0.75);
      if (this.slowmo > 0) f *= 0.3;
      return f;
    }

    // Bildschirmposition des Spielers (h = Höhe über den Füßen)
    _pScreen(h = 0) { return this.view.proj(this.px * C.LANE_W, this.y + h, 0); }

    // ================= Zeichnen =================
    _draw() {
      const c = this.c, W = this.W, H = this.H, v = this.view;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      let sx = 0, sy = 0;
      if (this.shake > 0) { const a = this.shake * 14; sx = U.rnd(-a, a); sy = U.rnd(-a, a); }
      v.update(W, H, this.camX, this.camY);
      c.save();
      c.translate(sx, sy);
      const env = this._env || (this._env = { t: 0, dist: 0, speed: 0, W: 0, H: 0, world: null });
      env.t = this.t; env.dist = this.dist; env.speed = this.speed; env.W = W; env.H = H; env.world = this.world;
      const WR = VR.WorldRender;
      const P = this.prof; let tp = P ? performance.now() : 0;
      const lap = k => { if (P) { const n = performance.now(); P[k] = (P[k] || 0) + n - tp; tp = n; } };
      if (WR && WR.drawBackground) WR.drawBackground(c, v, this.world, env);
      else { c.fillStyle = '#7ec8f0'; c.fillRect(0, 0, W, H); }

      // Zeichenliste: Szenerie + Objekte + Spieler, fern → nah
      const L = this._dwList; L.length = 0;
      let n = 0;
      const add = (key, kind, ref, z) => { const d = this._dw[n++] || (this._dw[n - 1] = { k: 0, z: 0, kind: 0, ref: null }); d.k = key; d.kind = kind; d.ref = ref; d.z = z; L.push(d); };
      const pX = this.px * C.LANE_W, FARC = C.FAR;
      for (let s = 0; s < 2; s++) for (const it of this.scen[s]) {
        const z = it.wz - this.dist, zNear = (it.z0 !== undefined ? it.z0 : it.wz) - this.dist;   // wz = hinteres Ende (Sortierschlüssel), z0 = nahes Ende
        if (zNear > FARC || z < -C.CAM + 0.5) continue;
        add(z, 0, it, z);
      }
      for (const o of this.act) {
        const z = o.wz - this.dist;
        if (o.type === 'hint' || o.taken) continue;
        if (z > FARC && o.type !== 'gate' && o.type !== 'finish' && o.type !== 'skygate') continue;
        if (z > C.FAR) continue;
        let key = z;
        if (isLong(o)) {
          const end = z + (o.len || C.RAMP_LEN);
          if (end < -C.CAM + 0.4) continue;
          if (z < 0 && end > -0.5) {
            const same = Math.abs(o.lane * C.LANE_W - pX) < 1.3;
            key = same || this.y > C.TRAIN_H - 0.6 ? 0.001 : -0.001;
          }
        } else if (z < -C.CAM + 0.6) continue;
        if (o.type === 'gate' || o.type === 'finish') key = z + 0.02;
        add(key, 1, o, z);
      }
      for (const o of this.sky) { const z = o.wz - this.dist; if (!o.taken && z < C.FAR && z > -2) add(z, 1, o, z); }
      if (this.state !== 'idle') add(0, 2, null, 0);
      L.sort((a, b) => b.k - a.k);
      lap('bg');

      const envO = this._envO || (this._envO = { t: 0, world: null, speed: 0, dist: 0 });
      envO.t = this.t; envO.world = this.world; envO.speed = this.speed; envO.dist = this.dist;
      for (let i = 0; i < L.length; i++) {
        const d = L[i];
        if (d.kind === 0) { if (WR && WR.drawScenery) WR.drawScenery(c, v, d.ref, d.z, env); lap('scen'); }
        else if (d.kind === 1) { this._drawObj(d.ref, d.z, envO); lap('obj'); }
        else { this._drawPlayer(); lap('player'); }
      }

      // Overlays in der Welt
      this._drawSigns();
      this._drawParticles();
      this._drawSpeedLines();
      if (WR && WR.drawOverlay) WR.drawOverlay(c, v, this.world, env);   // Welt-Vordergrund: Schwebeteilchen unter Wasser, Glühwürmchen im Zauberschloss
      c.restore();
      this._drawScreenFx();
      if (this.state === 'finishing' || this.state === 'done') this._drawFinishFx();
      if (this.hint) this._drawHint();
      lap('overlay');
    }

    _drawObj(o, z, envO) {
      const c = this.c;
      switch (o.type) {
        case 'gate': return this._drawGate(o, z);
        case 'skygate': return this._drawSkyGate(o, z);
        case 'finish': return this._drawFinish(o, z);
      }
      const OR = VR.ObjRender;
      if (!OR || !OR.draw) return;
      if (o.type === 'coin' && !(this.magnet > 0)) { o.dx = 0; o.dy = 0; }
      if (o.ghost) { c.save(); c.globalAlpha = 0.5; OR.draw(c, this.view, o, z, envO); c.restore(); }
      else OR.draw(c, this.view, o, z, envO);
    }

    _drawPlayer() {
      const c = this.c, v = this.view, x = this.px * C.LANE_W;
      const base = v.proj(x, this.y, 0), s = base.s;
      // Schatten auf der Standfläche
      const g = v.proj(x, this.ground, 0);
      const hAbove = Math.max(0, this.y - this.ground);
      const sh = Math.max(0.25, 1 - hAbove / 6);
      c.fillStyle = 'rgba(0,0,0,' + (0.28 * sh).toFixed(3) + ')';
      c.beginPath(); c.ellipse(g.X, g.Y, s * 0.55 * sh, s * 0.16 * sh, 0, 0, 6.283); c.fill();

      let state = 'run';
      if (this.state === 'dying' || this.state === 'failed') state = 'fall';
      else if (this.stumbleT > 0) state = 'stumble';
      else if (this.jet > 0 || this.glide) state = 'jet';
      else if (this.roll > 0) state = 'roll';
      else if (this.state === 'finishing' || this.state === 'done') state = this.fin && this.fin.t > 0.7 ? 'cheer' : 'run';
      else if (!this.grounded) state = 'jump';
      else if (this.cheer > 0) state = 'cheer';
      const look = this._look || (this._look = {});
      look.char = this.profile.char || 'juna'; look.skin = this.profile.skin; look.board = this.profile.board;
      const anim = this._anim || (this._anim = {});
      anim.t = this.t; anim.state = state; anim.lean = U.clamp(this.lean, -1, 1); anim.onBoard = this.boardT > 0;
      anim.invul = this.invul > 0; anim.diver = this.world.id === 'underwater'; anim.vy = this.vy;
      anim.speed = this.speed;
      anim.invul = this.invul > 0 && this.state === 'run';   // Figur blinkt selbst; Brett zeichnet drawBack bei onBoard
      anim.p = this.grounded ? 0 : U.clamp(0.5 - this.vy / (2 * C.JUMP_V), 0, 1);   // Sprung-Phase 0..1
      c.save();
      const Ch = VR.Chars;
      if (Ch && Ch.drawBack) Ch.drawBack(c, base.X, base.Y, s, look, anim);
      c.restore();
      // Schutzblase
      if (this.shield && this.state === 'run') {
        const r = s * 1.25, cy = base.Y - s * 0.95;
        const gr = c.createRadialGradient(base.X - r * 0.3, cy - r * 0.35, r * 0.1, base.X, cy, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.7, 'rgba(120,190,255,0.12)'); gr.addColorStop(1, 'rgba(120,200,255,0.45)');
        c.fillStyle = gr; c.beginPath(); c.arc(base.X, cy, r * (1 + Math.sin(this.t * 4) * 0.02), 0, 6.283); c.fill();
        c.strokeStyle = 'rgba(200,235,255,0.7)'; c.lineWidth = Math.max(1.5, s * 0.04); c.stroke();
      }
      // Magnet-Aura
      if (this.magnet > 0 && this.state === 'run') {
        // Magnetfeld: zwei pulsierende Ringe am Boden + kreisende Funken
        const g0 = v.proj(x, this.y, 0);
        for (let k = 0; k < 2; k++) {
          const ph = (this.t * 1.2 + k * 0.5) % 1;
          c.strokeStyle = (k ? 'rgba(96,165,250,' : 'rgba(248,113,113,') + (0.75 * (1 - ph)).toFixed(3) + ')';
          c.lineWidth = Math.max(2, s * 0.07) * (1 - ph * 0.5);
          c.beginPath(); c.ellipse(g0.X, g0.Y, s * (0.5 + ph * 1.6), s * (0.15 + ph * 0.48), 0, 0, 6.283); c.stroke();
        }
        for (let k = 0; k < 6; k++) {
          const an = this.t * 3 + k * 1.047, rx = s * 0.75, ry = s * 0.25;
          const px = g0.X + Math.cos(an) * rx, py = g0.Y - s * 0.9 + Math.sin(an) * ry - Math.sin(an * 2) * s * 0.35;
          c.fillStyle = k % 2 ? '#fca5a5' : '#bfdbfe'; c.beginPath(); c.arc(px, py, Math.max(1.5, s * 0.05), 0, 6.283); c.fill();
        }
      }
      // Taucher: aufsteigende Luftblasen
      if (this.world.id === 'underwater' && this.state !== 'off' && Math.random() < 0.12) this._part(base.X + U.rnd(-s * 0.15, s * 0.15), base.Y - s * 1.75, U.rnd(-12, 12), U.rnd(-90, -50), 1.4, 'rgba(220,245,255,.85)', U.rnd(2, 4.5), 'bubble', -30);
      // Sprungschuhe: Funken an den Füßen
      if (this.springs > 0 && this.state === 'run' && Math.random() < 0.3) this._part(base.X + U.rnd(-s * 0.25, s * 0.25), base.Y, U.rnd(-30, 30), U.rnd(-60, -10), 0.35, '#86efac', U.rnd(1.5, 3), 'dot', 0);
    }

    // ---- Tor-Rahmen (in der Welt) ----
    _drawGate(o, z) {
      const GA = U.clamp((z + 0.8) / 2.8, 0, 1);
      if (GA <= 0.01) return;
      const c = this.c, v = this.view;
      const xs = [-C.ROAD_HALF, -C.LANE_W / 2, C.LANE_W / 2, C.ROAD_HALF];
      const zz = Math.max(z, -C.CAM + 0.6);
      const u = v.proj(0, 0, zz).s;
      const accent = (this.world.palette && (this.world.palette.accent || this.world.palette.gate)) || '#22c55e';
      c.save();
      // Bodenmarkierung + Vorhänge in den Durchgängen
      for (let i = 0; i < 3; i++) {
        const a = v.proj(xs[i] + 0.15, 0, zz), b = v.proj(xs[i + 1] - 0.15, GATE_TOP, zz);
        let col = LANE_COL[i], al = 0.2;
        if (o.done) {
          const opt = o.q && o.q.opts[i];
          if (opt && opt.ok) { col = '#22c55e'; al = 0.5; } else if (i === o.chosen) { col = '#ef4444'; al = 0.5; } else al = 0.06;
        } else if ((o.joker || o.teach) && o.q && o.q.opts[i] && o.q.opts[i].ok) { col = '#fde047'; al = 0.3 + 0.2 * Math.sin(this.t * 8); }
        const gl = v.proj(xs[i] + 0.3, 0, zz - 0.3), gr = v.proj(xs[i + 1] - 0.3, 0, zz - 0.3), fl = v.proj(xs[i] + 0.3, 0, zz + 0.3), fr = v.proj(xs[i + 1] - 0.3, 0, zz + 0.3);
        c.globalAlpha = GA * (o.done ? 0.35 : 0.95); c.fillStyle = o.done ? '#ffffff' : LANE_COL[i];
        c.beginPath(); c.moveTo(gl.X, gl.Y); c.lineTo(gr.X, gr.Y); c.lineTo(fr.X, fr.Y); c.lineTo(fl.X, fl.Y); c.closePath(); c.fill();
        // Energie-Vorhang: oben kräftiger, unten durchsichtig
        const hh = a.Y - b.Y, ww = b.X - a.X;
        for (let k = 0; k < 4; k++) { c.globalAlpha = GA * al * (1 - k * 0.22); c.fillStyle = col; c.fillRect(a.X, b.Y + hh * k / 4, ww, hh / 4 + 0.5); }
        if (u > 5 && !o.done) {
          c.globalAlpha = GA * 0.45; c.fillStyle = '#ffffff';
          const ph = (this.t * 0.7 + i * 0.27) % 1;
          for (let k = 0; k < 3; k++) { const yy = b.Y + ((ph + k / 3) % 1) * hh; c.fillRect(a.X, yy, ww, Math.max(1, u * 0.045)); }
        }
      }
      c.globalAlpha = GA;
      // Pfosten (runde Säulen mit Licht oben)
      for (let i = 0; i < 4; i++) {
        const b = v.proj(xs[i], 0, zz), t = v.proj(xs[i], GATE_TOP, zz), w = Math.max(2.5, u * 0.3);
        c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.ellipse(b.X, b.Y, w * 1.1, w * 0.35, 0, 0, 6.283); c.fill();
        c.fillStyle = '#c9d4e0'; U.rr(c, b.X - w / 2, t.Y, w, b.Y - t.Y, w * 0.35); c.fill();
        c.fillStyle = '#f4f8fc'; c.fillRect(b.X - w * 0.38, t.Y + w * 0.3, w * 0.42, b.Y - t.Y - w * 0.4);
        c.fillStyle = '#8fa2b6'; c.fillRect(b.X + w * 0.22, t.Y + w * 0.3, w * 0.16, b.Y - t.Y - w * 0.4);
        const ci = i === 0 ? 0 : i === 3 ? 2 : -1;
        c.fillStyle = ci >= 0 ? LANE_COL[ci] : '#ffffff';
        c.beginPath(); c.arc(b.X, t.Y, w * 0.55, 0, 6.283); c.fill();
      }
      // Banner oben
      const l = v.proj(-C.ROAD_HALF - 0.35, GATE_TOP + 0.85, zz), r = v.proj(C.ROAD_HALF + 0.35, GATE_TOP - 0.05, zz);
      const bw = r.X - l.X, bh = r.Y - l.Y, rad = bh * 0.32;
      c.fillStyle = 'rgba(0,0,0,.22)'; U.rr(c, l.X + bh * 0.06, l.Y + bh * 0.14, bw, bh, rad); c.fill();
      c.fillStyle = U.shade(accent, -0.3); U.rr(c, l.X, l.Y, bw, bh, rad); c.fill();
      c.fillStyle = accent; U.rr(c, l.X, l.Y, bw, bh * 0.7, rad); c.fill();
      c.fillStyle = 'rgba(255,255,255,.22)'; U.rr(c, l.X + bh * 0.2, l.Y + bh * 0.08, bw - bh * 0.4, bh * 0.18, bh * 0.09); c.fill();
      if (bh > 6) {
        const nB = 15;
        for (let k = 0; k < nB; k++) {
          const on = (Math.floor(this.t * 7) + k) % 3 === 0;
          c.fillStyle = on ? '#fff3b0' : 'rgba(255,255,255,.3)';
          c.beginPath(); c.arc(l.X + bw * (k + 0.5) / nB, l.Y + bh * 0.85, Math.max(1, bh * 0.075), 0, 6.283); c.fill();
        }
        const label = o.done ? (o.q && o.q.opts[o.chosen] && o.q.opts[o.chosen].ok ? 'SUPER!' : 'NÄCHSTES MAL!') : o.q ? 'WÄHLE DEIN TOR!' : '? ? ?';
        c.font = F(900, bh * 0.44); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = 'rgba(0,0,0,.28)'; c.fillText(label, l.X + bw / 2 + bh * 0.03, l.Y + bh * 0.38 + bh * 0.04);
        c.fillStyle = '#ffffff'; c.fillText(label, l.X + bw / 2, l.Y + bh * 0.38);
      }
      c.restore();
    }

    // ---- Himmels-Tor: drei Leuchtringe in Flughöhe ----
    _drawSkyGate(o, z) {
      if (!o.q && (o.done || !(this.jet > 0))) return;
      const GA = U.clamp((z + 0.5) / 2.5, 0, 1);
      if (GA <= 0.01) return;
      const c = this.c, v = this.view;
      c.save();
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * C.LANE_W, p = v.proj(x, C.JET_Y + 0.9, Math.max(z, 0.2)), s = p.s, R = s * 1.12;
        let col = LANE_COL[i];
        if (o.done && o.q) { const opt = o.q.opts[i]; col = opt && opt.ok ? '#22c55e' : i === o.chosen ? '#ef4444' : '#cbd5e1'; }
        else if ((o.joker || o.teach) && o.q && o.q.opts[i] && o.q.opts[i].ok) col = '#fde047';
        c.globalAlpha = GA * 0.16; c.fillStyle = col; c.beginPath(); c.arc(p.X, p.Y, R, 0, 6.283); c.fill();
        c.globalAlpha = GA * 0.35; c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(3, s * 0.34); c.beginPath(); c.arc(p.X, p.Y, R, 0, 6.283); c.stroke();
        c.globalAlpha = GA; c.strokeStyle = col; c.lineWidth = Math.max(2, s * 0.18); c.beginPath(); c.arc(p.X, p.Y, R, 0, 6.283); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(1, s * 0.05); c.beginPath(); c.arc(p.X, p.Y, R, -2.6 + this.t * 2, -1.6 + this.t * 2); c.stroke();
        // kleine Sterne auf dem Ring
        for (let k = 0; k < 4; k++) { const an = this.t * 1.5 + k * 1.571 + i; c.fillStyle = '#fff'; c.beginPath(); c.arc(p.X + Math.cos(an) * R, p.Y + Math.sin(an) * R, Math.max(1, s * 0.07), 0, 6.283); c.fill(); }
      }
      c.restore();
    }

    // ---- Ziel ----
    _drawFinish(o, z) {
      if (z < -C.CAM + 1.2) return;
      const c = this.c, v = this.view;
      // Zielstreifen am Boden (Schachbrett)
      const n = 10, x0 = -C.ROAD_HALF, w = 2 * C.ROAD_HALF / n;
      for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) {
        const za = z + row * 0.5, zb = za + 0.5;
        const a = v.proj(x0 + i * w, 0, za), b = v.proj(x0 + (i + 1) * w, 0, za), d = v.proj(x0 + (i + 1) * w, 0, zb), e = v.proj(x0 + i * w, 0, zb);
        c.fillStyle = (i + row) % 2 ? '#111827' : '#ffffff';
        c.beginPath(); c.moveTo(a.X, a.Y); c.lineTo(b.X, b.Y); c.lineTo(d.X, d.Y); c.lineTo(e.X, e.Y); c.closePath(); c.fill();
      }
      // Pfosten
      const H = 4.6;
      for (const sx of [-1, 1]) {
        const b = v.proj(sx * (C.ROAD_HALF + 0.2), 0, z), t = v.proj(sx * (C.ROAD_HALF + 0.2), H, z), ww = Math.max(3, b.s * 0.35);
        c.fillStyle = '#f8fafc'; c.fillRect(b.X - ww / 2, t.Y, ww, b.Y - t.Y);
        c.fillStyle = '#ef4444'; for (let k = 0; k < 6; k++) c.fillRect(b.X - ww / 2, t.Y + (b.Y - t.Y) * (k / 6), ww, (b.Y - t.Y) / 12);
      }
      // Banner
      const l = v.proj(-C.ROAD_HALF - 0.2, H + 1.0, z), r = v.proj(C.ROAD_HALF + 0.2, H - 0.2, z);
      const bw = r.X - l.X, bh = r.Y - l.Y;
      const sq = bh / 2, cols = Math.ceil(bw / sq);
      c.save(); U.rr(c, l.X, l.Y, bw, bh, bh * 0.15); c.clip();
      for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#111827' : '#ffffff'; c.fillRect(l.X + i * sq, l.Y + j * sq, sq + 0.5, sq + 0.5); }
      c.restore();
      const pw = bw * 0.42;
      c.fillStyle = '#ef4444'; U.rr(c, l.X + bw / 2 - pw / 2, l.Y - bh * 0.1, pw, bh * 1.2, bh * 0.25); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = Math.max(1, bh * 0.07); c.stroke();
      if (bh > 6) { c.font = F(900, bh * 0.7); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ZIEL', l.X + bw / 2, l.Y + bh * 0.52); }
    }

    // ---- Antwort-Tafeln (groß, im Bildschirmraum über den Durchgängen) ----
    _drawSigns() {
      const objs = this.act;
      let next = null;
      for (const o of objs) {
        if ((o.type === 'gate' || o.type === 'skygate') && o.q) {
          if (o.done) { if (o.passT !== undefined && o.passT < 0.9) this._signsFor(o, o.wz - this.dist); }
          else if (!next || o.wz < next.wz) next = o;
        }
      }
      this._signsBot = 0;
      if (next) this._signsFor(next, next.wz - this.dist);
    }
    _signsFor(o, z) {
      const c = this.c, v = this.view, W = this.W, H = this.H, sky = o.type === 'skygate';
      const q = o.q, n = q.opts.length;
      const anchorY = sky ? C.JET_Y + 2.1 : GATE_TOP + 0.75;
      const zz = Math.max(z, 0.4);
      const real = v.proj(0, anchorY, zz).s;
      const longest = q.opts.reduce((m, p) => Math.max(m, p.text.length), 0);
      // Tafeln wachsen mit der Nähe, bleiben aber immer ganz im Bild (auch bei 360 px Breite)
      const pw = Math.min(Math.max(C.LANE_W * 0.9 * real, Math.min(W * 0.295, 220)), (W - 26) / 3.2);
      const ph = pw * (longest > 30 ? 0.78 : longest > 20 ? 0.66 : longest > 12 ? 0.56 : 0.48);
      const spread = Math.min(Math.max(C.LANE_W * real, pw * 1.06), (W - pw) / 2 - 8);
      const top = v.proj(0, anchorY, zz).Y;
      let cy = top - ph * 0.62;
      const minY = Math.max(H * 0.205, this.safeTop || 0) + ph / 2;   // safeTop: Unterkante der Fragekarte (setzt die UI)
      if (cy < minY) cy = minY;
      let alpha = U.clamp(o.appear || 0, 0, 1);
      let lift = 0;
      if (o.done) { const k = U.clamp((o.passT || 0) / 0.9, 0, 1); alpha = 1 - k * k; lift = -k * 40; }
      if (alpha <= 0.01) return;
      const curLane = U.clamp(Math.round(this.px), -1, 1) + 1;
      // einheitliche Schrift: jede Tafel höchstens 30 % größer als die kleinste
      const tw = pw * 0.86, th = ph * 0.66;
      let minS = 1e9; for (let i = 0; i < n; i++) minS = Math.min(minS, this._fit(q.opts[i].text, tw, th).size);
      const capS = minS * 1.3;
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 7);
      c.save();
      for (let i = 0; i < n; i++) {
        const opt = q.opts[i];
        const laneX = v.proj((i - 1) * C.LANE_W, anchorY, zz);
        const mine = !o.done && i === curLane;
        const sc = (mine ? 1.06 : 1) * (0.85 + 0.15 * alpha);
        const w = pw * sc, h = ph * sc, y = cy + lift + (1 - alpha) * 30;
        const x = U.clamp(this.view.cx + (i - 1) * spread + (laneX.X - (this.view.cx + (i - 1) * C.LANE_W * real)) * 0.6, 8 + w / 2, W - 8 - w / 2);
        c.globalAlpha = alpha;
        // Verbindungsschnur zum Durchgang
        if (!o.done && laneX.Y > y + h / 2 + 4) {
          c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2;
          c.beginPath(); c.moveTo(x, y + h / 2); c.lineTo(laneX.X, laneX.Y); c.stroke();
        }
        let bg = '#ffffff', fg = '#13263d', band = LANE_COL[i], bandD = LANE_COL_D[i];
        const jok = (o.joker || o.teach) && opt.ok && !o.done;
        if (o.done) {
          if (opt.ok) { bg = '#22c55e'; fg = '#ffffff'; band = '#15803d'; bandD = '#14532d'; }
          else if (i === o.chosen) { bg = '#ef4444'; fg = '#ffffff'; band = '#b91c1c'; bandD = '#7f1d1d'; }
          else { bg = '#e5e7eb'; fg = '#6b7280'; }
        }
        const r = h * 0.2, x0 = x - w / 2, y0 = y - h / 2;
        if (!o.done && alpha > 0.05 && y0 + h + 6 > this._signsBot) this._signsBot = y0 + h + 6;
        // Leuchten (Joker / aktive Spur)
        if (jok) {
          c.save(); c.shadowColor = '#ffd23f'; c.shadowBlur = 14 + 16 * pulse;
          c.fillStyle = 'rgba(255,214,51,' + (0.55 + 0.4 * pulse).toFixed(3) + ')';
          U.rr(c, x0 - 8, y0 - 8, w + 16, h + 16, r + 8); c.fill(); c.restore();
        }
        // Schatten
        c.fillStyle = 'rgba(0,0,0,.28)'; U.rr(c, x0 + 2, y0 + 6, w, h, r); c.fill();
        // Karte mit farbigem Fuß
        c.fillStyle = bandD; U.rr(c, x0, y0, w, h, r); c.fill();
        c.fillStyle = bg; U.rr(c, x0, y0, w, h - h * 0.13, r); c.fill();
        c.fillStyle = band; c.fillRect(x0 + r * 0.6, y0 + h * 0.8, w - r * 1.2, h * 0.07);
        // Glanz
        c.fillStyle = 'rgba(255,255,255,.35)'; U.rr(c, x0 + w * 0.06, y0 + h * 0.06, w * 0.88, h * 0.16, h * 0.08); c.fill();
        // Rand
        c.lineWidth = mine ? Math.max(4, h * 0.075) : Math.max(2, h * 0.035);
        c.strokeStyle = mine ? '#ffc531' : 'rgba(0,0,0,.18)';
        U.rr(c, x0, y0, w, h, r); c.stroke();
        if (mine) { c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,.9)'; U.rr(c, x0 + c.lineWidth * 2.5, y0 + 4, w - 10, h - 8, r * 0.8); c.stroke(); }
        { const ft = this._fit(opt.text, tw, th, capS), k = sc; c.fillStyle = fg; c.font = F(800, ft.size * k); c.textAlign = 'center'; c.textBaseline = 'middle';
          const lh = ft.size * k * 1.1, ty = y0 + h * 0.43 - (ft.lines.length - 1) * lh / 2;
          for (let li = 0; li < ft.lines.length; li++) c.fillText(ft.lines[li], x, ty + li * lh); }
        // Häkchen/Kreuz nach dem Durchlaufen
        if (o.done && (opt.ok || i === o.chosen)) {
          const br = Math.min(h * 0.2, 15), bx = Math.min(x0 + w - br * 0.35, W - br - 5), by = y0 - br * 0.05;
          c.fillStyle = opt.ok ? '#16a34a' : '#dc2626'; c.beginPath(); c.arc(bx, by, br + 2.5, 0, 6.283); c.fill();
          c.fillStyle = '#fff'; c.beginPath(); c.arc(bx, by, br, 0, 6.283); c.fill();
          c.font = F(900, br * 1.3); c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillStyle = opt.ok ? '#16a34a' : '#dc2626'; c.fillText(opt.ok ? '✓' : '✗', bx, by + 1);
        }
        if (jok) {
          // Abzeichen über der linken oberen Ecke – verdeckt keinen Text (💡 Joker, ✨ neues Wort)
          const br = Math.min(h * 0.18, 15), bx = Math.max(x0 + br * 0.2, br + 5), by = y0 - br * 0.45;
          c.fillStyle = '#b45309'; c.beginPath(); c.arc(bx, by, br + 2, 0, 6.283); c.fill();
          c.fillStyle = '#fde047'; c.beginPath(); c.arc(bx, by, br, 0, 6.283); c.fill();
          c.font = F(400, br * 1.2); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.teach ? '✨' : '💡', bx, by + 1);
          if (o.teach && br > 9) {   // kleines „NEU“-Fähnchen
            c.font = F(900, br * 0.8); const lw = c.measureText('NEU').width + br * 0.8, lx = bx + br + 2, ly = by - br * 0.55;
            c.fillStyle = '#7c3aed'; U.rr(c, lx, ly, lw, br * 1.1, br * 0.4); c.fill();
            c.fillStyle = '#ffffff'; c.textAlign = 'left'; c.fillText('NEU', lx + br * 0.4, ly + br * 0.58);
          }
        }
      }
      c.restore();
    }

    _drawParticles() {
      const c = this.c;
      for (const p of this.parts) {
        if (!p.on) continue;
        const a = U.clamp(p.life / p.max * 1.6, 0, 1);
        c.globalAlpha = a;
        if (p.kind === 'ring') {
          const k = 1 - p.life / p.max;
          c.strokeStyle = p.col; c.lineWidth = 3 * (1 - k) + 1;
          c.beginPath(); c.arc(p.x, p.y, p.r + k * 90, 0, 6.283); c.stroke();
        } else if (p.kind === 'conf') {
          c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
          c.fillStyle = p.col; c.fillRect(-p.r / 2, -p.r * 0.3, p.r, p.r * 0.6 * Math.abs(Math.cos(p.rot * 1.7)) + 1);
          c.restore();
        } else if (p.kind === 'spark') {
          c.strokeStyle = p.col; c.lineWidth = p.r * 0.7; c.lineCap = 'round';
          c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); c.stroke();
        } else if (p.kind === 'bubble') {
          c.strokeStyle = p.col; c.lineWidth = 1.3; c.beginPath(); c.arc(p.x + Math.sin(this.t * 4 + p.rot) * 3, p.y, p.r, 0, 6.283); c.stroke();
          c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.3, 0, 6.283); c.fill();
        } else if (p.kind === 'star') {
          c.fillStyle = p.col; c.beginPath();
          for (let k = 0; k < 10; k++) { const an = p.rot + k * Math.PI / 5, rr = k % 2 ? p.r * 0.45 : p.r * 1.3; c.lineTo(p.x + Math.cos(an) * rr, p.y + Math.sin(an) * rr); }
          c.closePath(); c.fill();
        } else {
          c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill();
        }
      }
      c.globalAlpha = 1;
      // Punkte-Texte
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const t of this.texts) {
        if (!t.on) continue;
        const k = 1 - t.life / t.max;
        const sc = k < 0.15 ? 0.6 + k / 0.15 * 0.5 : 1.1 - Math.min(0.1, (k - 0.15));
        c.globalAlpha = U.clamp(t.life / t.max * 2, 0, 1);
        c.font = F(900, t.size * sc);
        c.lineWidth = Math.max(3, t.size * 0.16); c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineJoin = 'round';
        c.strokeText(t.text, t.x, t.y); c.fillStyle = t.col; c.fillText(t.text, t.x, t.y);
      }
      c.globalAlpha = 1;
    }

    _drawSpeedLines() {
      const f = this._speedFx();
      if (f <= 0) return;
      const c = this.c, cx = this.W / 2, cy = this.view.hy + 10, R = Math.hypot(this.W, this.H) * 0.6;
      c.strokeStyle = 'rgba(255,255,255,' + (0.5 * f).toFixed(3) + ')';
      c.lineCap = 'round';
      for (const l of this.lines) {
        if (l.l <= 0) continue;
        const r0 = (0.18 + l.r * 0.82) * R, r1 = r0 + l.l * (1.2 + f) * R;
        c.lineWidth = 2 + 3.5 * l.r;
        c.beginPath(); c.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0 * 0.7); c.lineTo(cx + Math.cos(l.a) * r1, cy + Math.sin(l.a) * r1 * 0.7); c.stroke();
      }
    }

    _drawScreenFx() {
      const c = this.c, W = this.W, H = this.H;
      const run = this.state === 'run';
      if (run && this.x2 > 0) this._vignette('x2', '255,196,0', 0.36 + 0.1 * Math.sin(this.t * 5), 0.55);
      if (run && this.slowmo > 0) this._vignette('slow', '56,150,248', 0.42, 0.5);
      if (run && this.hearts === 1) this._vignette('low', '235,40,60', 0.22 + 0.12 * Math.sin(this.t * 4), 0.62);
      if (this.hint && this.timeScale < 0.95) {
        c.fillStyle = 'rgba(10,20,40,' + ((1 - this.timeScale) * 0.35).toFixed(3) + ')'; c.fillRect(0, 0, W, H);
      }
      if (this.flash > 0) { c.fillStyle = 'rgba(' + this.flashCol + ',' + Math.min(0.6, this.flash * 1.4).toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
      if (this.state === 'dying' || this.state === 'failed') {
        const k = Math.min(1, (this.dieT || 1.3) / 1.3);
        c.fillStyle = 'rgba(20,10,30,' + (0.45 * k).toFixed(3) + ')'; c.fillRect(0, 0, W, H);
      }
    }

    // elliptische Bildschirm-Vignette (passt sich dem Hochformat an), Verlauf gecacht
    _vignette(key, rgb, alpha, inner) {
      const c = this.c, W = this.W, H = this.H;
      const g = this._grad[key] || (this._grad[key] = (() => { const gg = c.createRadialGradient(0, 0, inner, 0, 0, 1.3); gg.addColorStop(0, 'rgba(' + rgb + ',0)'); gg.addColorStop(0.55, 'rgba(' + rgb + ',0.35)'); gg.addColorStop(1, 'rgba(' + rgb + ',1)'); return gg; })());
      c.save(); c.translate(W / 2, H / 2); c.scale(W / 2, H / 2);
      c.globalAlpha = U.clamp(alpha, 0, 1); c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    _drawHint() {
      const hn = this.hint, o = hn.o, c = this.c, W = this.W, H = this.H;
      const inK = U.clamp(hn.t * 4, 0, 1), a = (hn.done ? 1 - hn.out : 1) * inK;
      if (a <= 0) return;
      // Position: oben unter der Fragekarte. Sind Antwort-Tafeln zu sehen, wird der Hinweis kompakt und rückt
      // direkt unter die Tafeln – so verdeckt er weder die Antworten noch lange die Strecke.
      const signs = this._signsBot > 0;
      const tk = signs ? 0.72 : 1;
      let ty = Math.max(H * 0.205, (this.safeTop || 0) + 8);
      if (signs) ty = Math.max(ty, this._signsBot + 8);
      ty = Math.min(ty, H * 0.8 - 112 * tk - 60);
      if (this._hintY === null || this._hintY === undefined || hn.t < 0.02) { this._hintY = ty; this._hintK = tk; }
      else { const f = Math.min(1, 0.016 * 9); this._hintY += (ty - this._hintY) * f; this._hintK += (tk - this._hintK) * f; }
      const k = this._hintK;
      const w = Math.min(W - 32, 380), h = 112 * k, x = (W - w) / 2;
      const y = this._hintY + (1 - inK) * -16 + (hn.done ? -hn.out * 14 : 0);
      const pop = 1 + (1 - inK) * 0.08;
      c.save(); c.globalAlpha = a;
      c.translate(W / 2, y + h / 2); c.scale(pop, pop); c.translate(-W / 2, -(y + h / 2));
      c.fillStyle = 'rgba(0,0,0,.28)'; U.rr(c, x + 2, y + 6, w, h, 28 * k); c.fill();
      c.fillStyle = 'rgba(14,27,54,.9)'; U.rr(c, x, y, w, h, 28 * k); c.fill();
      c.strokeStyle = '#ffd23f'; c.lineWidth = 3.5; c.stroke();
      // linke Hälfte: Wisch-Animation
      const need = o.need || '';
      const ax = x + 58 * k, ay = y + h / 2, ph = (hn.t * 1.25) % 1;
      c.fillStyle = 'rgba(255,210,63,.16)'; c.beginPath(); c.arc(ax, ay, 40 * k, 0, 6.283); c.fill();
      c.strokeStyle = 'rgba(255,210,63,.55)'; c.lineWidth = 2; c.stroke();
      let dx = 0, dy = 0;
      if (need === 'jump') dy = -1; else if (need === 'roll') dy = 1; else if (need === 'left') dx = -1; else if (need === 'right') dx = 1;
      else if (need === 'lane') dx = Math.floor(hn.t * 0.8) % 2 ? 1 : -1;
      if (dx || dy) {
        // Pfeil
        c.save(); c.translate(ax, ay); c.scale(k, k); c.rotate(Math.atan2(dy, dx));
        c.fillStyle = 'rgba(255,255,255,.95)';
        c.beginPath(); c.moveTo(26, 0); c.lineTo(8, -15); c.lineTo(8, -6); c.lineTo(-22, -6); c.lineTo(-22, 6); c.lineTo(8, 6); c.lineTo(8, 15); c.closePath(); c.fill();
        c.restore();
        // Finger wischt
        const m = ph < 0.7 ? ph / 0.7 : 1, fa = ph < 0.7 ? 1 : 1 - (ph - 0.7) / 0.3;
        const fx = ax + dx * (m * 44 - 22) * k, fy = ay + (dy * (m * 44 - 22) + 14) * k;
        c.globalAlpha = a * fa;
        if (!VR.noTouch) { c.font = F(400, 30 * k); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('👆', fx + 6 * k, fy); }   // am PC kein Wisch-Finger
        c.globalAlpha = a;
      } else { c.font = F(400, 38 * k); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.icon || '💡', ax, ay + 2); }
      // rechte Hälfte: Text
      const tx = x + 112 * k, tw = w - 112 * k - 16;
      let size = 23 * Math.max(k, 0.8), lines = this._wrap(VR.controlText(o.text || ''), tw, size);
      if (lines.length > 2 || lines.length * size * 1.22 > h - 14) { size = 19 * Math.max(k, 0.85); lines = this._wrap(VR.controlText(o.text || ''), tw, size); }
      c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = F(800, size); c.fillStyle = '#ffffff';
      const lh = size * 1.22, y0 = y + h / 2 - (lines.length - 1) * lh / 2;
      lines.forEach((ln, i) => c.fillText(ln, tx, y0 + i * lh));
      // „Zeitlupe“-Kennzeichen
      c.font = F(800, 11); c.fillStyle = '#ffd23f'; c.textAlign = 'right';
      c.fillText('ZEITLUPE', x + w - 14 - 4 * k, y + 6 + 10 * k);
      c.restore();
    }
    _drawFinishFx() {
      const f = this.fin; if (!f) return;
      const c = this.c, W = this.W, H = this.H, t = f.t;
      if (t < 0.15) return;
      const k = U.clamp((t - 0.15) / 0.35, 0, 1), pop = k < 1 ? 0.4 + 0.8 * Math.sin(k * Math.PI * 0.75) : 1;
      const out = this.state === 'done' ? 1 : 1;
      c.save(); c.globalAlpha = out;
      c.translate(W / 2, H * 0.3); c.scale(pop, pop); c.rotate(Math.sin(t * 3) * 0.03);
      const size = Math.min(64, W * 0.15);
      c.font = F(900, size); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineJoin = 'round'; c.lineWidth = size * 0.2; c.strokeStyle = '#7c2d12'; c.strokeText('Geschafft!', 0, 0);
      c.lineWidth = size * 0.08; c.strokeStyle = '#ffffff'; c.strokeText('Geschafft!', 0, 0);
      const g = this._grad.fin || (this._grad.fin = (() => { const gg = c.createLinearGradient(0, -size / 2, 0, size / 2); gg.addColorStop(0, '#fff176'); gg.addColorStop(1, '#ff9800'); return gg; })());
      c.fillStyle = g; c.fillText('Geschafft!', 0, 0);
      // Sterne erscheinen nacheinander
      for (let i = 0; i < 3; i++) {
        const st = U.clamp((t - 0.6 - i * 0.25) / 0.25, 0, 1);
        if (st <= 0) continue;
        const sx = (i - 1) * size * 1.15, sy = size * 1.15 + (i === 1 ? -size * 0.15 : 0), R = size * 0.48 * (st < 1 ? 0.5 + st * 0.7 : 1.0);
        const on = i < f.stars;
        c.beginPath();
        for (let q = 0; q < 10; q++) { const an = -Math.PI / 2 + q * Math.PI / 5, rr = q % 2 ? R * 0.45 : R; c.lineTo(sx + Math.cos(an) * rr, sy + Math.sin(an) * rr); }
        c.closePath();
        c.fillStyle = on ? '#ffd23f' : 'rgba(255,255,255,.35)'; c.fill();
        c.lineWidth = size * 0.06; c.strokeStyle = on ? '#b45309' : 'rgba(0,0,0,.25)'; c.stroke();
        if (on && st >= 1 && !f['s' + i]) { f['s' + i] = true; this.h.sfx('star'); }
      }
      c.restore();
    }
    // Text in Box (w×h) einpassen: größte Schrift mit Zeilenumbruch (max. 4 Zeilen); Ergebnis gecacht
    _fit(text, w, h, cap) {
      const key = text + '|' + (w | 0) + '|' + (h | 0) + '|' + (cap ? cap | 0 : 0);
      const m = this._fitC || (this._fitC = new Map());
      let r = m.get(key); if (r) return r;
      if (m.size > 400) m.clear();
      const c = this.c, words = String(text).split(/\s+/);
      let size = Math.min(h * 0.62, cap || 1e9), lines = [text];
      for (; size > 9; size -= 0.5) {
        c.font = F(800, size);
        const ln = []; let cur = '', ok = true;
        for (const wd of words) {
          const t = cur ? cur + ' ' + wd : wd;
          if (c.measureText(t).width <= w) cur = t;
          else { if (cur) ln.push(cur); cur = wd; if (c.measureText(wd).width > w) { ok = false; break; } }
        }
        if (cur) ln.push(cur);
        if (ok && ln.length <= 4 && ln.length * size * 1.1 <= h) { lines = ln; break; }
      }
      r = { size, lines }; m.set(key, r); return r;
    }
    _wrap(text, w, size) {
      const c = this.c; c.font = F(800, size);
      const words = text.split(' '), out = [];
      let cur = '';
      for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > w && cur) { out.push(cur); cur = wd; } else cur = t; }
      if (cur) out.push(cur);
      return out.slice(0, 3);
    }
  }

  Engine.ITEMS = ITEM;
  VR.Engine = Engine;
})();
