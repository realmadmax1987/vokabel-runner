// Vokabel-Runner v3 – Audio: Soundeffekte + Musik, komplett per WebAudio synthetisiert (keine Dateien).
//
//   VR.Audio.unlock()            – beim ersten Tippen aufrufen (passiert auch automatisch)
//   VR.Audio.sfx('coin')         – Soundeffekt (Namen siehe SFX unten / DESIGN.md §11)
//   VR.Audio.music('beach')      – Welt-Musik mit weicher Überblendung; null = Musik aus
//   VR.Audio.setSound(on), VR.Audio.setMusic(on)
//
// Aufbau: sfxBus ─┐                       ┌→ Hall (Convolver) ─┐
//         musikBus ┴→ master → Limiter → Ausgang      Echo (Delay) ┘
// Musik: kleiner Sequenzer (16tel-Raster) mit Melodie, Bass, Akkorden, Arpeggio und Schlagzeug.
// Jede Welt hat einen eigenen 8-Takt-Song; Durchgänge wechseln sich ab (Melodie / Melodie+Arp / Pause-Groove).
'use strict';
(function () {
  const SFX_VOL = 0.62, MUSIC_VOL = 0.26, LOOKAHEAD = 0.25, TICK_MS = 30;

  // ---------------------------------------------------------------- Grundgerüst
  // Baut die Signalkette auf einem (Offline-)AudioContext. Wird auch von der Testseite benutzt.
  function buildGraph(ctx) {
    const A = { ctx };
    A.master = ctx.createGain(); A.master.gain.value = 0.9;
    // Sicherheits-Begrenzer: linear bis 0,6, darüber weich gesättigt (nie über 0,98). Kein Kompressor –
    // der würde in Chrome automatisch „Make-up Gain“ draufgeben und alles pumpen lassen.
    const pre = ctx.createGain(); pre.gain.value = 0.5;
    const lim = ctx.createWaveShaper(), N = 2048, curve = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const s = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(s);   // Eingang 0..±2
      curve[i] = a < 0.6 ? s : Math.sign(s) * (0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38));
    }
    lim.curve = curve; lim.oversample = '2x';
    A.master.connect(pre); pre.connect(lim); lim.connect(ctx.destination);
    A.sfx = ctx.createGain(); A.sfx.gain.value = SFX_VOL; A.sfx.connect(A.master);
    A.music = ctx.createGain(); A.music.gain.value = MUSIC_VOL; A.music.connect(A.master);
    // Rauschpuffer (2 s) für Schlagzeug, Wusch-Geräusche
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    A.noiseBuf = nb;
    // Kleiner Raumhall: erzeugte Impulsantwort (abklingendes, gefiltertes Rauschen)
    const len = Math.floor(ctx.sampleRate * 1.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { const k = i / len; lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * k); d[i] = lp * Math.pow(1 - k, 2.6) * 0.9; }
    }
    A.rev = ctx.createConvolver(); A.rev.buffer = ir;
    const revOut = ctx.createGain(); revOut.gain.value = 0.55; A.rev.connect(revOut); revOut.connect(A.master);
    A.sfxRev = ctx.createGain(); A.sfxRev.gain.value = SFX_VOL; A.sfxRev.connect(A.rev);
    A.musRev = ctx.createGain(); A.musRev.gain.value = MUSIC_VOL; A.musRev.connect(A.rev);
    // Echo für die Musik-Melodie (Zeit stellt der Song ein)
    A.echoIn = ctx.createGain(); A.echoIn.gain.value = MUSIC_VOL;
    A.echo = ctx.createDelay(1.5); A.echo.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const elp = ctx.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 2400;
    A.echoIn.connect(A.echo); A.echo.connect(elp); elp.connect(fb); fb.connect(A.echo);
    const eOut = ctx.createGain(); eOut.gain.value = 0.5; elp.connect(eOut); eOut.connect(A.master);
    return A;
  }

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // Ein Ton mit Hüllkurve. o: {t, f, f1?, type, dur, att, peak, out, rev, filter:{type,f,f1,q}, vib:{rate,depth}, detune}
  function tone(A, o) {
    const ctx = A.ctx, t = o.t, dur = o.dur, end = t + dur;
    const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + (o.glide || dur));
    if (o.detune) osc.detune.value = o.detune;
    let node = osc;
    if (o.filter) {
      const fl = ctx.createBiquadFilter(); fl.type = o.filter.type || 'lowpass';
      fl.frequency.setValueAtTime(o.filter.f, t);
      if (o.filter.f1) fl.frequency.exponentialRampToValueAtTime(o.filter.f1, t + (o.filter.time || dur));
      fl.Q.value = o.filter.q || 0.7;
      node.connect(fl); node = fl;
    }
    const g = ctx.createGain(), att = o.att || 0.004;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.peak, t + att);
    if (o.hold) g.gain.setValueAtTime(o.peak * (o.sus == null ? 1 : o.sus), t + att + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    node.connect(g); g.connect(o.out || A.sfx);
    if (o.rev) { const r = ctx.createGain(); r.gain.value = o.rev; g.connect(r); r.connect(o.revOut || A.sfxRev); }
    if (o.vib) {
      const l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = o.vib.rate; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(o.vib.depth, t + (o.vib.delay || 0.01));
      l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(end + 0.05);
    }
    osc.start(t); osc.stop(end + 0.03);
    return g;
  }
  // Gefiltertes Rauschen. o: {t, dur, att, peak, type, f, f1, q, out, rev}
  function noise(A, o) {
    const ctx = A.ctx, t = o.t, end = t + o.dur;
    const src = ctx.createBufferSource(); src.buffer = A.noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = o.type || 'bandpass'; fl.Q.value = o.q || 1;
    fl.frequency.setValueAtTime(o.f, t);
    if (o.f1) fl.frequency.exponentialRampToValueAtTime(o.f1, t + (o.ftime || o.dur));
    const g = ctx.createGain(), att = o.att || 0.003;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.peak, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(fl); fl.connect(g); g.connect(o.out || A.sfx);
    if (o.rev) { const r = ctx.createGain(); r.gain.value = o.rev; g.connect(r); r.connect(o.revOut || A.sfxRev); }
    src.start(t, Math.random() * 1.2); src.stop(end + 0.03);
  }
  // Glockenton (Grundton + unharmonische Teiltöne)
  function bell(A, t, f, dur, peak, rev, out, revOut) {
    tone(A, { t, f, type: 'sine', dur, peak, rev, out, revOut });
    tone(A, { t, f: f * 2.76, type: 'sine', dur: dur * 0.45, peak: peak * 0.28, out, rev: rev && rev * 0.5, revOut });
    tone(A, { t, f: f * 5.4, type: 'sine', dur: dur * 0.18, peak: peak * 0.1, out });
  }

  // ---------------------------------------------------------------- Soundeffekte
  // Kleine Gedächtnis-Zähler, damit Serien (Münzen, Sterne, Combo) musikalisch ansteigen.
  const streak = { coin: { n: 0, t: -9 }, star: { n: 0, t: -9 }, combo: { n: 0, t: -9 } };
  function bump(name, now, gap, max) {
    const s = streak[name]; s.n = now - s.t < gap ? Math.min(s.n + 1, max) : 0; s.t = now; return s.n;
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];

  const SFX = {
    coin(A, t) {
      const n = bump('coin', t, 0.5, 7), f = 988 * Math.pow(2, PENTA[n] / 12);
      tone(A, { t, f, type: 'triangle', dur: 0.07, peak: 0.16 });
      tone(A, { t: t + 0.055, f: f * 1.335, type: 'triangle', dur: 0.22, peak: 0.15 });
      tone(A, { t: t + 0.055, f: f * 2.67, type: 'sine', dur: 0.12, peak: 0.035 });
    },
    jump(A, t) {
      tone(A, { t, f: 250, f1: 640, glide: 0.13, type: 'triangle', dur: 0.17, peak: 0.24 });
      tone(A, { t, f: 500, f1: 1280, glide: 0.13, type: 'sine', dur: 0.12, peak: 0.05 });
      noise(A, { t, dur: 0.12, peak: 0.05, f: 1200, f1: 3200, q: 1.2 });
    },
    roll(A, t) {
      noise(A, { t, dur: 0.3, att: 0.03, peak: 0.16, type: 'lowpass', f: 1500, f1: 260, q: 2 });
      tone(A, { t, f: 150, f1: 70, type: 'sine', dur: 0.16, peak: 0.2 });
    },
    swish(A, t) { noise(A, { t, dur: 0.14, att: 0.03, peak: 0.13, f: 900, f1: 2800, q: 1.3 }); },
    swoosh(A, t) { noise(A, { t, dur: 0.38, att: 0.12, peak: 0.14, f: 450, f1: 3200, q: 1.1 }); },
    throw(A, t) {
      noise(A, { t, dur: 0.24, att: 0.05, peak: 0.13, f: 650, f1: 1900, q: 1.5 });
      tone(A, { t, f: 280, f1: 520, type: 'sine', dur: 0.18, peak: 0.06 });
    },
    land(A, t) {
      tone(A, { t, f: 160, f1: 52, type: 'sine', dur: 0.15, peak: 0.34 });
      noise(A, { t, dur: 0.07, peak: 0.1, type: 'lowpass', f: 900, q: 0.8 });
    },
    right(A, t) {
      [784, 988, 1175, 1568].forEach((f, i) => {
        const last = i === 3;
        tone(A, { t: t + i * 0.065, f, type: 'triangle', dur: last ? 0.42 : 0.2, peak: last ? 0.14 : 0.12, rev: 0.25 });
        if (last) tone(A, { t: t + i * 0.065, f: f * 2, type: 'sine', dur: 0.3, peak: 0.035, rev: 0.3 });
      });
    },
    wrong(A, t) {
      const lp = { type: 'lowpass', f: 1100, f1: 500, q: 1 };
      tone(A, { t, f: 311, type: 'square', dur: 0.15, peak: 0.12, filter: lp });
      tone(A, { t: t + 0.15, f: 233, f1: 218, type: 'square', dur: 0.34, peak: 0.12, filter: lp, vib: { rate: 7, depth: 4, delay: 0.12 } });
      tone(A, { t: t + 0.15, f: 116, type: 'sine', dur: 0.3, peak: 0.12 });
    },
    crash(A, t) {
      noise(A, { t, dur: 0.5, peak: 0.36, type: 'lowpass', f: 2600, f1: 350, q: 0.9 });
      tone(A, { t, f: 115, f1: 40, type: 'sine', dur: 0.38, peak: 0.42 });
      tone(A, { t, f: 523, type: 'square', dur: 0.14, peak: 0.04, filter: { type: 'bandpass', f: 1200, q: 3 } });
      tone(A, { t: t + 0.01, f: 741, type: 'square', dur: 0.12, peak: 0.035, filter: { type: 'bandpass', f: 1600, q: 3 } });
      [0.18, 0.3].forEach((d, i) => tone(A, { t: t + d, f: 1500 - i * 300, f1: 1100 - i * 250, type: 'sine', dur: 0.1, peak: 0.04 }));
    },
    stumble(A, t) {
      tone(A, { t, f: 210, f1: 95, type: 'sine', dur: 0.11, peak: 0.28 });
      tone(A, { t: t + 0.1, f: 180, f1: 85, type: 'sine', dur: 0.12, peak: 0.22 });
      tone(A, { t: t + 0.02, f: 420, f1: 300, type: 'triangle', dur: 0.2, peak: 0.07, vib: { rate: 14, depth: 25 } });
    },
    item(A, t) {
      [1047, 1319, 1568, 2093].forEach((f, i) => tone(A, { t: t + i * 0.045, f, type: 'sine', dur: 0.2, peak: 0.1, rev: 0.35 }));
      tone(A, { t, f: 523, f1: 1047, type: 'triangle', dur: 0.18, peak: 0.07 });
    },
    powerup(A, t) {
      tone(A, { t, f: 300, f1: 1200, type: 'triangle', dur: 0.36, peak: 0.15, vib: { rate: 16, depth: 35 } });
      [1047, 1319, 1568].forEach((f, i) => tone(A, { t: t + 0.28 + i * 0.03, f, type: 'sine', dur: 0.45, peak: 0.08, rev: 0.4 }));
    },
    board(A, t) {
      noise(A, { t, dur: 0.42, att: 0.1, peak: 0.12, f: 380, f1: 1600, q: 1.4 });
      tone(A, { t, f: 110, f1: 220, type: 'sawtooth', dur: 0.48, att: 0.06, peak: 0.1, filter: { type: 'lowpass', f: 500, f1: 1200 } });
      tone(A, { t: t + 0.2, f: 880, type: 'sine', dur: 0.3, peak: 0.06, rev: 0.3 });
    },
    jet(A, t) {
      noise(A, { t, dur: 0.75, att: 0.08, peak: 0.24, type: 'lowpass', f: 300, f1: 1900, ftime: 0.35, q: 1.5 });
      noise(A, { t, dur: 0.6, att: 0.05, peak: 0.12, f: 140, q: 2 });
      tone(A, { t, f: 62, f1: 95, type: 'sine', dur: 0.6, peak: 0.24 });
    },
    shield(A, t) {
      tone(A, { t, f: 400, f1: 900, type: 'sine', dur: 0.22, peak: 0.1 });
      [880, 1109, 1319].forEach((f, i) => bell(A, t + 0.08 + i * 0.02, f, 0.6, 0.07, 0.35));
    },
    ding(A, t) { bell(A, t, 1319, 0.7, 0.18, 0.3); },
    level(A, t) {
      const n = [523, 659, 784, 1047];
      n.forEach((f, i) => {
        const last = i === 3, d = last ? 0.5 : 0.12;
        tone(A, { t: t + i * 0.1, f, type: 'triangle', dur: d, peak: 0.13, rev: 0.25 });
        tone(A, { t: t + i * 0.1, f, type: 'square', dur: d, peak: 0.035, filter: { type: 'lowpass', f: 1800 } });
      });
      tone(A, { t: t + 0.3, f: 262, type: 'sine', dur: 0.5, peak: 0.12 });
    },
    star(A, t) {
      const n = bump('star', t, 1.6, 4), f = [1047, 1319, 1568, 2093, 2637][n];
      bell(A, t, f, 0.6, 0.15, 0.4);
      noise(A, { t, dur: 0.25, peak: 0.025, type: 'highpass', f: 6000, q: 0.7, rev: 0.5 });
    },
    finish(A, t) {
      [392, 523, 659].forEach((f, i) => tone(A, { t: t + i * 0.09, f, type: 'triangle', dur: 0.12, peak: 0.13 }));
      const tt = t + 0.3;
      [784, 988, 1175, 1568].forEach(f => {
        tone(A, { t: tt, f, type: 'triangle', dur: 1.0, att: 0.01, hold: 0.25, sus: 0.7, peak: 0.08, rev: 0.35 });
        tone(A, { t: tt, f, type: 'square', dur: 0.8, peak: 0.018, filter: { type: 'lowpass', f: 2000 }, vib: { rate: 6, depth: 4, delay: 0.3 } });
      });
      tone(A, { t: tt, f: 196, type: 'sine', dur: 0.9, peak: 0.16 });
      tone(A, { t: tt, f: 140, f1: 50, type: 'sine', dur: 0.3, peak: 0.25 });
      noise(A, { t: tt, dur: 0.6, peak: 0.04, type: 'highpass', f: 5000, rev: 0.4 });
    },
    fail(A, t) {
      const n = [392, 370, 349, 330];
      n.forEach((f, i) => {
        const last = i === 3;
        tone(A, { t: t + i * 0.28, f, f1: last ? f * 0.94 : null, glide: 0.7, type: 'sawtooth', dur: last ? 0.9 : 0.26, att: 0.03, peak: 0.1,
          filter: { type: 'lowpass', f: 900, f1: 500 }, vib: last ? { rate: 5.5, depth: 6, delay: 0.25 } : null });
        tone(A, { t: t + i * 0.28, f: f / 2, type: 'triangle', dur: last ? 0.9 : 0.26, att: 0.03, peak: 0.08 });
      });
    },
    click(A, t) {
      tone(A, { t, f: 1500, f1: 900, type: 'sine', dur: 0.04, peak: 0.14 });
      noise(A, { t, dur: 0.015, peak: 0.04, type: 'highpass', f: 3000 });
    },
    buy(A, t) {
      tone(A, { t, f: 1319, type: 'triangle', dur: 0.08, peak: 0.12 });
      tone(A, { t: t + 0.07, f: 1760, type: 'triangle', dur: 0.1, peak: 0.12 });
      bell(A, t + 0.15, 2093, 0.5, 0.11, 0.3);
      [0, 0.04, 0.09, 0.13].forEach(d => tone(A, { t: t + 0.18 + d, f: 2400 + Math.random() * 900, type: 'sine', dur: 0.06, peak: 0.03 }));
    },
    pop(A, t) {
      tone(A, { t, f: 360, f1: 1150, glide: 0.06, type: 'sine', dur: 0.08, peak: 0.26 });
      noise(A, { t, dur: 0.03, peak: 0.06, f: 2500, q: 2 });
    },
    shoot(A, t) {
      tone(A, { t, f: 1150, f1: 260, type: 'triangle', dur: 0.15, peak: 0.16 });
      noise(A, { t, dur: 0.04, peak: 0.05, type: 'highpass', f: 2500 });
    },
    tick(A, t) {
      tone(A, { t, f: 1750, type: 'sine', dur: 0.035, peak: 0.1 });
      noise(A, { t, dur: 0.03, peak: 0.08, f: 2600, q: 6 });
    },
    countdown(A, t) {
      tone(A, { t, f: 784, type: 'triangle', dur: 0.2, peak: 0.17 });
      tone(A, { t, f: 1568, type: 'sine', dur: 0.12, peak: 0.04 });
    },
    combo(A, t) {
      const n = bump('combo', t, 8, 6), base = 523 * Math.pow(2, n * 2 / 12);
      [1, 1.26, 1.5, 2].forEach((m, i) => tone(A, { t: t + i * 0.05, f: base * m, type: 'triangle', dur: i === 3 ? 0.3 : 0.12, peak: 0.1, rev: 0.25 }));
    },
  };
  // Mindestabstand gleicher Effekte (Münzregen soll nicht übersteuern oder rattern)
  const MIN_GAP = { coin: 0.035, tick: 0.03, click: 0.03, swish: 0.05, pop: 0.03, star: 0.08 };
  // Lautstärke-Abgleich je Effekt (gemessen mit dev/audio.html): kleine Effekte leiser, große kräftiger
  const GAIN = {
    coin: 3, jump: 2.2, roll: 3, swish: 6, swoosh: 6, throw: 7, land: 2, right: 3.3, wrong: 2.4, crash: 1.8, stumble: 2.3,
    item: 3.2, powerup: 3.5, board: 4.5, jet: 3, shield: 3.2, ding: 2.4, level: 2.6, star: 2.8, finish: 1.7, fail: 3.5,
    click: 2.1, buy: 4, pop: 1.9, shoot: 2.7, tick: 2.7, countdown: 2.6, combo: 5,
  };
  function playSfx(A, name, t) {
    const bus = A.sfx, rbus = A.sfxRev, k = GAIN[name] || 1, ctx = A.ctx;
    const g = ctx.createGain(); g.gain.value = k; g.connect(bus);
    const r = ctx.createGain(); r.gain.value = k; r.connect(rbus);
    A.sfx = g; A.sfxRev = r;
    try { SFX[name](A, t); } finally { A.sfx = bus; A.sfxRev = rbus; }
  }

  // ---------------------------------------------------------------- Musik: Instrumente
  // Melodie-Stimmen: (A, t, midi, dur, vel, P) – P = Player (out, rev, echo)
  const LEAD = {
    square(A, t, m, d, v, P) {
      tone(A, { t, f: mtof(m), type: 'square', dur: d + 0.06, att: 0.01, hold: d * 0.5, sus: 0.7, peak: 0.055 * v, out: P.out, rev: 0.25, revOut: A.musRev,
        filter: { type: 'lowpass', f: 2400, f1: 1300, q: 1 }, vib: { rate: 5.5, depth: mtof(m) * 0.006, delay: 0.15 } });
      P.echo(tone(A, { t, f: mtof(m), type: 'triangle', dur: d + 0.05, att: 0.01, peak: 0.05 * v, out: P.out }));
    },
    saw(A, t, m, d, v, P) {
      [-7, 7].forEach(dt => tone(A, { t, f: mtof(m), detune: dt, type: 'sawtooth', dur: d + 0.08, att: 0.012, hold: d * 0.4, sus: 0.7, peak: 0.035 * v, out: P.out,
        rev: 0.2, revOut: A.musRev, filter: { type: 'lowpass', f: 3000, f1: 1200, q: 2 } }));
      P.echo(tone(A, { t, f: mtof(m), type: 'triangle', dur: d + 0.05, peak: 0.04 * v, out: P.out }));
    },
    triangle(A, t, m, d, v, P) {
      P.echo(tone(A, { t, f: mtof(m), type: 'triangle', dur: d + 0.08, att: 0.008, hold: d * 0.6, sus: 0.8, peak: 0.11 * v, out: P.out, rev: 0.2, revOut: A.musRev,
        vib: { rate: 5, depth: mtof(m) * 0.005, delay: 0.2 } }));
    },
    sine(A, t, m, d, v, P) {
      P.echo(tone(A, { t, f: mtof(m), type: 'sine', dur: d + 0.25, att: 0.03, hold: d * 0.6, sus: 0.8, peak: 0.12 * v, out: P.out, rev: 0.5, revOut: A.musRev,
        vib: { rate: 4.5, depth: mtof(m) * 0.007, delay: 0.25 } }));
      tone(A, { t, f: mtof(m) * 2, type: 'sine', dur: d * 0.5 + 0.05, att: 0.03, peak: 0.015 * v, out: P.out });
    },
    mallet(A, t, m, d, v, P) {   // Xylophon
      const f = mtof(m), dur = Math.min(0.55, d + 0.2);
      P.echo(tone(A, { t, f, type: 'sine', dur, peak: 0.13 * v, out: P.out, rev: 0.25, revOut: A.musRev }));
      tone(A, { t, f: f * 3.93, type: 'sine', dur: 0.06, peak: 0.04 * v, out: P.out });
      tone(A, { t, f: f * 2, type: 'triangle', dur: 0.12, peak: 0.025 * v, out: P.out });
    },
    bell(A, t, m, d, v, P) {     // Celesta / Spieluhr
      const f = mtof(m);
      P.echo(tone(A, { t, f, type: 'sine', dur: Math.max(0.6, d + 0.3), peak: 0.11 * v, out: P.out, rev: 0.45, revOut: A.musRev }));
      tone(A, { t, f: f * 2.76, type: 'sine', dur: 0.25, peak: 0.03 * v, out: P.out });
      tone(A, { t, f: f * 2, type: 'sine', dur: 0.4, peak: 0.025 * v, out: P.out });
    },
    pan(A, t, m, d, v, P) {      // Steeldrum
      const f = mtof(m), dur = Math.min(0.7, d + 0.25);
      P.echo(tone(A, { t, f: f * 1.01, f1: f, glide: 0.03, type: 'sine', dur, peak: 0.12 * v, out: P.out, rev: 0.25, revOut: A.musRev }));
      tone(A, { t, f: f * 2, type: 'sine', dur: dur * 0.6, peak: 0.05 * v, out: P.out });
      tone(A, { t, f: f * 3.01, type: 'sine', dur: dur * 0.3, peak: 0.025 * v, out: P.out });
    },
    organ(A, t, m, d, v, P) {
      const f = mtof(m);
      [[1, 0.06], [2, 0.035], [3, 0.018], [4, 0.01]].forEach(([k, p], i) => {
        const g = tone(A, { t, f: f * k, type: 'sine', dur: d + 0.05, att: 0.008, hold: d * 0.85, sus: 0.9, peak: p * v, out: P.out, rev: 0.25, revOut: A.musRev,
          vib: { rate: 6.2, depth: f * k * 0.004, delay: 0.05 } });
        if (!i) P.echo(g);
      });
    },
    accordion(A, t, m, d, v, P) {
      const f = mtof(m);
      [-9, 9].forEach((dt, i) => {
        const g = tone(A, { t, f, detune: dt, type: 'sawtooth', dur: d + 0.06, att: 0.025, hold: d * 0.8, sus: 0.9, peak: 0.028 * v, out: P.out,
          rev: 0.15, revOut: A.musRev, filter: { type: 'lowpass', f: 1700, q: 0.8 } });
        if (!i) P.echo(g);
      });
      tone(A, { t, f: f * 2, type: 'square', dur: d + 0.05, att: 0.025, hold: d * 0.8, sus: 0.9, peak: 0.01 * v, out: P.out, filter: { type: 'lowpass', f: 2500 } });
    },
    pluck(A, t, m, d, v, P) {    // gezupft (Laute)
      const f = mtof(m), dur = Math.min(0.6, d + 0.18);
      P.echo(tone(A, { t, f, type: 'sawtooth', dur, peak: 0.07 * v, out: P.out, rev: 0.3, revOut: A.musRev, filter: { type: 'lowpass', f: 3200, f1: 500, time: 0.25, q: 3 } }));
      tone(A, { t, f: f * 0.5, type: 'triangle', dur: dur * 0.7, peak: 0.03 * v, out: P.out });
    },
    epiano(A, t, m, d, v, P) {   // E-Piano (kleine FM)
      const ctx = A.ctx, f = mtof(m), dur = Math.min(1.2, d + 0.35);
      const car = tone(A, { t, f, type: 'sine', dur, peak: 0.11 * v, out: P.out, rev: 0.3, revOut: A.musRev });
      P.echo(car);
      const mod = ctx.createOscillator(), mg = ctx.createGain();
      mod.frequency.value = f; mg.gain.setValueAtTime(f * 1.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.3);
      // FM über zweiten Sinus in Hörweite des Trägers
      const c2 = ctx.createOscillator(), g2 = ctx.createGain(); c2.frequency.value = f;
      mod.connect(mg); mg.connect(c2.frequency);
      g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.035 * v, t + 0.005); g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
      c2.connect(g2); g2.connect(P.out);
      mod.start(t); c2.start(t); mod.stop(t + dur); c2.stop(t + dur);
    },
  };
  const BASS = {
    round(A, t, m, d, v, P) {
      tone(A, { t, f: mtof(m), type: 'sine', dur: d + 0.05, att: 0.006, hold: d * 0.6, sus: 0.8, peak: 0.24 * v, out: P.out });
      tone(A, { t, f: mtof(m) * 2, type: 'triangle', dur: Math.min(d, 0.2), peak: 0.05 * v, out: P.out });
    },
    synth(A, t, m, d, v, P) {
      tone(A, { t, f: mtof(m), type: 'sawtooth', dur: d + 0.03, att: 0.005, hold: d * 0.5, sus: 0.7, peak: 0.1 * v, out: P.out,
        filter: { type: 'lowpass', f: 900, f1: 260, time: 0.18, q: 4 } });
      tone(A, { t, f: mtof(m), type: 'sine', dur: d + 0.03, att: 0.005, peak: 0.14 * v, out: P.out });
    },
    tuba(A, t, m, d, v, P) {
      tone(A, { t, f: mtof(m), type: 'sawtooth', dur: d + 0.06, att: 0.025, hold: d * 0.5, sus: 0.8, peak: 0.1 * v, out: P.out, filter: { type: 'lowpass', f: 520, q: 1 } });
      tone(A, { t, f: mtof(m), type: 'sine', dur: d + 0.06, att: 0.02, peak: 0.13 * v, out: P.out });
    },
    pluck(A, t, m, d, v, P) {    // Kontrabass gezupft
      tone(A, { t, f: mtof(m), type: 'triangle', dur: Math.min(d + 0.15, 0.6), att: 0.004, peak: 0.24 * v, out: P.out, filter: { type: 'lowpass', f: 900, f1: 300, time: 0.2 } });
    },
  };
  function padChord(A, t, ms, d, v, P, kind) {
    ms.forEach((m, i) => {
      if (kind === 'organ') tone(A, { t, f: mtof(m), type: 'sine', dur: d + 0.1, att: 0.04, hold: d * 0.8, sus: 0.9, peak: 0.028 * v, out: P.out, rev: 0.3, revOut: A.musRev });
      else if (kind === 'stab') tone(A, { t, f: mtof(m), type: 'triangle', dur: Math.min(d, 0.22) + 0.04, att: 0.006, peak: 0.04 * v, out: P.out, filter: { type: 'lowpass', f: 1800 } });
      else tone(A, { t, f: mtof(m), detune: (i - 1) * 6, type: 'triangle', dur: d + 0.2, att: 0.12, hold: d * 0.7, sus: 0.85, peak: 0.032 * v, out: P.out,
        rev: 0.4, revOut: A.musRev, filter: { type: 'lowpass', f: 1500 } });
    });
  }
  function arpNote(A, t, m, d, v, P, kind) {
    if (kind === 'bell') tone(A, { t, f: mtof(m), type: 'sine', dur: 0.35, peak: 0.045 * v, out: P.out, rev: 0.4, revOut: A.musRev });
    else if (kind === 'saw') tone(A, { t, f: mtof(m), type: 'sawtooth', dur: d * 0.9 + 0.02, peak: 0.025 * v, out: P.out, filter: { type: 'lowpass', f: 2600, f1: 900, q: 3 }, rev: 0.2, revOut: A.musRev });
    else tone(A, { t, f: mtof(m), type: 'triangle', dur: Math.min(0.25, d + 0.08), peak: 0.04 * v, out: P.out, rev: 0.25, revOut: A.musRev });
  }
  // Schlagzeug. kit: 'pop' | 'soft' | 'brush' | 'hand' | 'electro'
  function drum(A, t, part, v, P, kit) {
    const out = P.out, soft = kit === 'soft' || kit === 'brush';
    if (part === 'k') {
      tone(A, { t, f: soft ? 120 : 150, f1: 46, glide: 0.12, type: 'sine', dur: 0.26, peak: (soft ? 0.22 : 0.3) * v, out });
      if (!soft) noise(A, { t, dur: 0.012, peak: 0.04 * v, type: 'lowpass', f: 2500, out });
    } else if (part === 's') {
      if (kit === 'hand') {   // Darbuka/Bongo-artig
        tone(A, { t, f: 420, f1: 330, type: 'sine', dur: 0.1, peak: 0.12 * v, out });
        noise(A, { t, dur: 0.05, peak: 0.05 * v, f: 3000, q: 1.5, out });
      } else if (soft) {      // Seitenschlag / Besen
        noise(A, { t, dur: kit === 'brush' ? 0.16 : 0.06, att: kit === 'brush' ? 0.02 : 0.002, peak: 0.07 * v, f: 2400, q: 0.8, out, rev: 0.2, revOut: A.musRev });
        if (kit === 'soft') tone(A, { t, f: 800, type: 'triangle', dur: 0.03, peak: 0.04 * v, out });
      } else {
        noise(A, { t, dur: 0.14, peak: 0.11 * v, f: 2000, q: 0.7, out, rev: 0.25, revOut: A.musRev });
        tone(A, { t, f: 200, f1: 160, type: 'triangle', dur: 0.08, peak: 0.08 * v, out });
      }
    } else if (part === 'h') {
      noise(A, { t, dur: kit === 'hand' || kit === 'brush' ? 0.05 : 0.035, peak: (kit === 'electro' ? 0.035 : 0.03) * v, type: 'highpass', f: kit === 'brush' ? 5000 : 7500, q: 0.7, out });
    }
  }

  // ---------------------------------------------------------------- Musik: Songs
  // Notenschrift (ein Zeichen = ein Raster-Schritt):
  //   Melodie: a–g = Stufe 1–7 tiefe Oktave, 1–7 = mittlere Oktave, H–N (oder 8 = H) = hohe Oktave
  //            '-' = Ton halten, '.' = Pause, '|' = nur Lesehilfe
  //   Bass:    R = Grundton, T = Terz, F = Quinte, O = Oktave, '-' halten, '.' Pause
  //   Akkord:  x = anschlagen, '-' halten, '.' Pause      Arp: 0–3 = Akkordton (3 = Grundton + Oktave)
  //   Drums:   x = Schlag, o = leiser Schlag, '.' = nichts
  // chords: Stufe je Takt (8 Takte). Melodie A spielt über Takt 1–4, B über Takt 5–8.
  const SC = {
    major: [0, 2, 4, 5, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10], harm: [0, 2, 3, 5, 7, 8, 11], hijaz: [0, 1, 4, 5, 7, 8, 10],
  };
  const SONGS = {
    // 1 Tartanbahn – sportlich, treibend
    track: { bpm: 124, root: 60, scale: 'major', spb: 16, beat: 4, lead: 'square', bass: 'synth', pad: 'stab', arp: 'tri', kit: 'pop', echo: 0.75,
      chords: [1, 5, 6, 4, 1, 5, 4, 5],
      melA: '5.3.5.8---5-3-1-|2-5-7-5-4-2-5---|3.3.6-5-3-1-3-6-|4.4.6.8-6-5-4---',
      melB: '8-8-5-8-J---8-7-|5---7---I-7-5---|6-6-4-6-8---6-5-|5-4-2-4-5-------',
      bassP: ['R.R.O.R.R.R.O.F.'], padP: '..x...x...x...x.', arpP: '0.1.2.3.2.1.0.1.',
      k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' },
    // 2 Schule – verspielt, Xylophon, leicht geswingt
    school: { bpm: 112, root: 65, scale: 'major', spb: 16, beat: 4, swing: 0.16, lead: 'mallet', bass: 'pluck', pad: 'stab', arp: 'bell', kit: 'soft', echo: 0.5,
      chords: [1, 6, 2, 5, 1, 4, 5, 1],
      melA: '1-3-5-3-1-3-5---|6-5-6-8-6-5-3---|4-2-4-6-6-4-2---|7-5-2-5-7-I-7---',
      melB: '8.8.7-6-5-3-1---|4-6-8-6-4-6-8---|7-5-I-7-5-4-2---|3-2-1---------..',
      bassP: ['R...F.T.R...F.O.'], padP: '....x.......x...', arpP: '0...2...1...3...',
      k: 'x.....x.x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    // 3 München – Ländler im Dreiertakt, Akkordeon und Tuba
    munich: { bpm: 138, root: 58, scale: 'major', spb: 12, beat: 4, lead: 'accordion', bass: 'tuba', pad: 'stab', arp: 'tri', kit: 'soft', echo: 0.25,
      chords: [1, 1, 5, 5, 5, 5, 1, 1],
      melA: '1-3-5---5---|8---5---3---|4-2-7---5---|2-4-7---I---',
      melB: 'I-8-7-6-5---|4-5-7-5-I---|8-5-3-5-8---|1---3---1---',
      bassP: ['R-..........', 'F-..........'], padP: '....x...x...', arpP: '0...1...2...',
      k: 'x...........', s: '....o...o...', h: '............', fill: false },
    // 4 London – flott, Orgel, etwas Shuffle
    london: { bpm: 116, root: 55, scale: 'major', spb: 16, beat: 4, swing: 0.1, lead: 'organ', bass: 'round', pad: 'organ', arp: 'tri', kit: 'pop', echo: 0.4, leadOct: 12,
      chords: [1, 3, 4, 5, 1, 6, 2, 5],
      melA: '3-5-8---7-5-3-5-|7---5-3-2-3-5---|6-8-6-4-3-4-6---|5-7-I---7-5-4-2-',
      melB: '8---7-8-5---3-5-|6---5-6-3---1-3-|2-4-6-4-2-4-6-8-|7---I---7-5-2---',
      bassP: ['R---T---F---T---', 'R---F---O---F---'], padP: 'x-------x-------', arpP: '0.2.1.3.0.2.1.3.',
      k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    // 5 New York – jazzig, E-Piano, laufender Bass, Besen
    newyork: { bpm: 100, root: 62, scale: 'dorian', spb: 16, beat: 4, swing: 0.28, lead: 'epiano', bass: 'pluck', pad: 'organ', arp: 'bell', kit: 'brush', echo: 0.35, sevenths: true,
      chords: [1, 4, 1, 4, 7, 7, 4, 4],
      melA: '5.5.3-1-.6-5-3-.|4-6-8-.6-5---4-.|3-1-g-1-3-5-6---|4-6---4-3-1-----',
      melB: '7---I-8-7-5-4---|2-4-7-I-7-5-4-2-|4---6---8---6---|5-4-3-1---------',
      bassP: ['R---T---F---O---', 'O---F---T---R---'], padP: '..x-......x-....', arpP: '0..2..1..3..2...',
      k: 'x.........x.....', s: '....o.......x...', h: 'x...x.x.x...x.x.' },
    // 6 Strand – Calypso mit Steeldrum
    beach: { bpm: 108, root: 60, scale: 'major', spb: 16, beat: 4, lead: 'pan', bass: 'round', pad: 'stab', arp: 'tri', kit: 'hand', echo: 0.35,
      chords: [1, 4, 5, 1, 4, 1, 5, 1],
      melA: '5-3-8-.5-3-.1-3-|4-6-8-.6-4-.6-8-|7-5-I-.7-5-.4-2-|1-3-5---3-1-----',
      melB: '8.8.6-8-.6-4-6--|5.5.3-5-.3-1-3--|2-4-5-7-I-7-5-4-|3---1---8-------',
      bassP: ['R..F..R.R..F..O.'], padP: '..x..x....x..x..', arpP: '0..1..2.3..2..1.',
      k: 'x...x...x...x...', s: '...o..x....o..x.', h: 'xoxoxoxoxoxoxoxo' },
    // 7 Kreuzfahrtschiff – Seemannslied im 6/8-Takt
    ship: { bpm: 84, root: 62, scale: 'mixo', spb: 6, beat: 3, lead: 'accordion', bass: 'tuba', pad: 'stab', arp: 'tri', kit: 'soft', echo: 0.3,
      chords: [1, 7, 1, 5, 4, 1, 7, 1],
      melA: '1-1-35|7-6-5-|1-3-5-|5-----',
      melB: '4-4-68|5-3-1-|7-7-I-|8-----',
      bassP: ['R--F--', 'R--O--'], padP: '.xx.xx', arpP: '0.1.2.',
      k: 'x.....', s: '...o..', h: '.x..x.', fill: false },
    // 8 Dubai – orientalische Tonleiter, gezupfte Laute, Handtrommel
    dubai: { bpm: 100, root: 62, scale: 'hijaz', spb: 16, beat: 4, lead: 'pluck', bass: 'round', pad: 'organ', arp: 'tri', kit: 'hand', echo: 0.5,
      chords: [1, 1, 2, 1, 7, 7, 2, 1],
      melA: '1-2-3-4-5---3-2-|5-4-3-2-3---1---|2-4-6---4-2-1---|3-2-1-------....',
      melB: '7-8-I-8-7---4---|4-5-6-5-4-3-2---|2-4-6-8-6-4-2---|1---a---1-------',
      bassP: ['R..R..F.R...F...'], padP: 'x---------------', arpP: '0.1.2.1.0.1.2.3.',
      k: 'x.....x...x.....', s: '...o..x....o..x.', h: '..x...x...x...x.' },
    // 9 Unterwasser – schwebend, weiche Sinus-Melodie mit Echo, Glitzer-Arpeggio
    underwater: { bpm: 88, root: 63, scale: 'major', spb: 16, beat: 4, lead: 'sine', bass: 'round', pad: 'pad', arp: 'bell', kit: 'soft', echo: 0.75, arpAlways: true,
      chords: [1, 4, 6, 5, 1, 4, 2, 5],
      melA: '5-------3---5---|6-------8---6---|J---8---6-------|7---------5-----',
      melB: '3---5---8---7---|6---8---J-------|6-----4-----2---|2-----5---------',
      bassP: ['R-------F-------'], padP: 'x---------------', arpP: '0.2.1.3.0.2.1.3.',
      k: 'x.........x.....', s: '................', h: '..o...o...o...o.', fill: false },
    // 10 Zauberschloss – Walzer mit Spieluhr
    castle: { bpm: 132, root: 62, scale: 'harm', spb: 12, beat: 4, lead: 'bell', bass: 'round', pad: 'pad', arp: 'bell', kit: 'soft', echo: 0.5,
      chords: [1, 4, 5, 1, 6, 4, 5, 5],
      melA: '1---3---5---|8---6---4---|5---7---I---|8-------5---',
      melB: '6---8---J---|K---J---8---|I---7---5---|7-6-5-4-5-7-',
      bassP: ['R-..........', 'F-..........'], padP: '....x...x...', arpP: '0...1...2...',
      k: 'x...........', s: '............', h: '....o...o...', fill: false },
    // 11 Mond – hüpfend, leicht schwerelos
    moon: { bpm: 96, root: 65, scale: 'lydian', spb: 16, beat: 4, lead: 'triangle', bass: 'synth', pad: 'pad', arp: 'bell', kit: 'soft', echo: 0.6,
      chords: [1, 2, 1, 2, 3, 6, 2, 1],
      melA: '1---5---8-.7-5--|2---6---I-.8-6--|3---5---8---J---|I-------6---4---',
      melB: '3-5-7-5-3-5-7-J-|8---6---3---6---|4-6-I-6-4-6-I-K-|8-------........',
      bassP: ['R.....R.F.....O.'], padP: 'x-------x-------', arpP: '0.1.2.3.2.1.0.1.',
      k: 'x.....x...x.....', s: '....x.......x...', h: '..x...x...x...x.' },
    // 12 Weltraumstation – Synth-Pop, schnelle Arpeggios
    space: { bpm: 126, root: 57, scale: 'minor', spb: 16, beat: 4, lead: 'saw', bass: 'synth', pad: 'pad', arp: 'saw', kit: 'electro', echo: 0.75, leadOct: 12,
      chords: [1, 6, 3, 7, 4, 6, 7, 7],
      melA: '1-3-5-8-7-5-3-5-|6---8---J---8-6-|5---3---5-7-J---|7---I---7---2---',
      melB: '8-.8-.6-8-J---8-|6-.6-.8-6-5---3-|7-.7-.I-7-5---7-|I-------7---2---',
      bassP: ['R.RR.RR.R.RR.RO.'], padP: 'x-------x-------', arpP: '0123012301230123',
      k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' },
    // Menü – ruhig und freundlich (wird für unbekannte IDs genutzt)
    menu: { bpm: 96, root: 55, scale: 'major', spb: 16, beat: 4, lead: 'mallet', bass: 'round', pad: 'pad', arp: 'bell', kit: 'soft', echo: 0.5, leadOct: 12,
      chords: [1, 5, 6, 4, 1, 5, 4, 1],
      melA: '3---5-6-5---3---|2---5-7-5---2---|3---6-8-J---6---|4---6---8-------',
      melB: '8---7---5---3---|I---7---5---2---|6---8---J---8---|8---------------',
      bassP: ['R-------F---R---'], padP: 'x---------------', arpP: '0...2...1...3...',
      k: 'x.......x.......', s: '................', h: '....o.......o...', fill: false },
  };

  // Lautheits-Abgleich je Song (gemessen: lautestes 1-s-Fenster ≈ −31 dBFS, damit kein Welt-Wechsel springt)
  const SONG_VOL = { track: 1.45, school: 2.0, munich: 2.6, london: 0.8, newyork: 1.8, beach: 1.15, ship: 1.7, dubai: 1.15,
    underwater: 0.72, castle: 1.45, moon: 1.55, space: 1.5, menu: 0.72 };

  // Notenstrings → Ereignisse [{step, idx, len}] je Takt
  const NOTE_CH = 'abcdefg1234567HIJKLMN';
  function parseLine(str, spb, isMel) {
    const s = str.replace(/\|/g, ''), bars = [];
    for (let b = 0; b * spb < s.length; b++) {
      const ev = []; let cur = null;
      for (let i = 0; i < spb; i++) {
        const ch = s[b * spb + i] || '.';
        if (ch === '-') { if (cur) cur.len++; continue; }
        cur = null;
        if (ch === '.') continue;
        const idx = isMel ? (ch === '8' ? 14 : NOTE_CH.indexOf(ch)) - 7 : ch;
        if (isMel && idx < -7) throw new Error('Unbekannte Note ' + ch);
        cur = { step: i, idx, len: 1 }; ev.push(cur);
      }
      bars.push(ev);
    }
    return bars;
  }
  function prepSong(id) {
    const S = SONGS[id];
    if (S._p) return S;
    const spb = S.spb, sc = SC[S.scale];
    S._p = {
      melA: parseLine(S.melA, spb, true), melB: parseLine(S.melB, spb, true),
      bass: S.bassP.map(p => parseLine(p, spb, false)[0]), pad: parseLine(S.padP, spb, false)[0], arp: parseLine(S.arpP, spb, false)[0],
      sc, deg: idx => S.root + 12 * Math.floor(idx / 7) + sc[((idx % 7) + 7) % 7],
    };
    return S;
  }

  // ---------------------------------------------------------------- Musik: Sequenzer
  class Player {
    constructor(A, id, t0) {
      this.A = A; this.id = id; this.S = prepSong(id); this.P = this.S._p;
      this.stepDur = 60 / this.S.bpm / this.S.beat;
      this.out = A.ctx.createGain(); this.out.gain.value = 0; this.out.connect(A.music);
      this.echoSend = A.ctx.createGain(); this.echoSend.gain.value = this.S.echo * 0.5; this.echoSend.connect(A.echoIn);
      this.t = t0; this.step = 0; this.bar = 0; this.cycle = 0; this.stopAt = Infinity; this.dead = false;
      this.echo = g => { if (g) g.connect(this.echoSend); return g; };
    }
    fadeIn(t, sec) { const g = this.out.gain; g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.exponentialRampToValueAtTime(SONG_VOL[this.id] || 1, t + sec); }
    fadeOut(t, sec) {
      const g = this.out.gain; g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.exponentialRampToValueAtTime(0.0001, t + sec); this.stopAt = t + sec;
    }
    chordIdx(bar) { return this.S.chords[bar] - 1; }
    chordMidis(ci, base) {   // Dreiklang (+ Septime) um base gelegt
      const P = this.P, out = [P.deg(ci), P.deg(ci + 2), P.deg(ci + 4)];
      if (this.S.sevenths) out.push(P.deg(ci + 6));
      return out.map(m => { while (m < base) m += 12; while (m >= base + 12) m -= 12; return m; }).sort((a, b) => a - b);
    }
    schedule(until) {
      while (this.t < until && this.t < this.stopAt) { this.playStep(this.t); this.advance(); }
      if (this.t >= this.stopAt) this.dead = true;
    }
    advance() {
      this.t += this.stepDur; this.step++;
      if (this.step >= this.S.spb) { this.step = 0; this.bar++; if (this.bar >= this.S.chords.length) { this.bar = 0; this.cycle++; } }
    }
    playStep(t0) {
      const A = this.A, S = this.S, P = this.P, st = this.step, bar = this.bar, cyc = this.cycle % 4, sd = this.stepDur;
      const t = t0 + (st % 2 === 1 ? (S.swing || 0) * sd : 0);
      const hum = () => 0.88 + Math.random() * 0.14;
      const ci = this.chordIdx(bar), root = S.root;
      const dur = len => len * sd * 0.92;
      // Melodie: Durchgang 0,1,3 – in Durchgang 2 Pause („Atempause“), damit es nicht nervt
      const melOn = cyc !== 2;
      if (melOn) {
        const mel = bar < 4 ? P.melA[bar] : P.melB[bar - 4];
        for (const e of mel) if (e.step === st) {
          let m = P.deg(e.idx) + (S.leadOct || 0);
          LEAD[S.lead](A, t, m, dur(e.len), hum() * (st % S.beat === 0 ? 1 : 0.9), this);
          if (cyc === 3) LEAD.bell(A, t, m + 12, dur(e.len), 0.35, this);   // glitzernde Doppelung im 4. Durchgang
        }
      }
      // Bass
      const bassBar = P.bass[bar % P.bass.length];
      for (const e of bassBar) if (e.step === st) {
        // Bass eine Oktave unter dem Grundton, aber hoch genug für Handy-Lautsprecher (≈ 80–170 Hz)
        let bm = root - 12 + P.sc[ci % 7];
        if (bm > root - 12 + 4) bm -= 12;
        const off = { R: 0, O: 12, F: P.deg(ci + 4) - P.deg(ci), T: P.deg(ci + 2) - P.deg(ci) }[e.idx] || 0;
        BASS[S.bass](A, t, bm + off, dur(e.len), hum(), this);
      }
      // Akkorde
      for (const e of P.pad) if (e.step === st) padChord(A, t, this.chordMidis(ci, root - 5), dur(e.len), hum(), this, S.pad);
      // Arpeggio: ab Durchgang 1 (oder immer)
      if (S.arpAlways || cyc >= 1) {
        for (const e of P.arp) if (e.step === st) {
          const tones = this.chordMidis(ci, root + 7); tones.push(tones[0] + 12);
          arpNote(A, t, tones[+e.idx] || tones[0], sd, hum() * (cyc === 2 ? 1.25 : 1), this, S.arp);
        }
      }
      // Schlagzeug (+ kleiner Wirbel im letzten Takt)
      const last = bar === S.chords.length - 1 && S.fill !== false && S.spb === 16 && cyc !== 0;
      const v = c => (c === 'x' ? 1 : c === 'o' ? 0.5 : 0) * hum();
      if (S.k[st] !== '.') drum(A, t, 'k', v(S.k[st]), this, S.kit);
      if (last && st >= 12) drum(A, t, 's', 0.35 + (st - 12) * 0.15, this, S.kit);
      else if (S.s[st] !== '.') drum(A, t, 's', v(S.s[st]), this, S.kit);
      if (S.h[st] !== '.' && !(cyc === 0 && bar < 2)) drum(A, t, 'h', v(S.h[st]), this, S.kit);
    }
  }

  // ---------------------------------------------------------------- Laufzeit
  let A = null, unlocked = false, soundOn = true, musicOn = true, wanted = null, players = [], timer = null;
  const lastSfx = {};

  function ensureCtx() {
    if (A) return A;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { A = buildGraph(new AC({ latencyHint: 'interactive' })); }
    catch (e) { try { A = buildGraph(new AC()); } catch (e2) { A = null; } }
    if (A && !musicOn) A.music.gain.value = 0;
    if (A && !soundOn) A.sfx.gain.value = 0;
    return A;
  }
  function tick() {
    if (!A) return;
    const until = A.ctx.currentTime + LOOKAHEAD;
    for (const p of players) {
      if (p.t < A.ctx.currentTime - 0.2) p.t = A.ctx.currentTime + 0.05;   // nach Hängern nicht nachholen
      p.schedule(until);
    }
    for (const p of players) if (p.dead && A.ctx.currentTime > p.stopAt + 0.5) { try { p.out.disconnect(); p.echoSend.disconnect(); } catch (e) {} }
    players = players.filter(p => !(p.dead && A.ctx.currentTime > p.stopAt + 0.5));
    if (!players.length && timer) { clearInterval(timer); timer = null; }
  }
  function startTimer() { if (!timer) timer = setInterval(tick, TICK_MS); }
  function songFor(id) { return id && SONGS[id] ? id : 'menu'; }
  function applyMusic() {
    if (!A || !unlocked) return;
    const now = A.ctx.currentTime;
    const want = musicOn && wanted ? songFor(wanted) : null;
    const cur = players.find(p => p.stopAt === Infinity);
    if (cur && cur.id === want) return;
    if (cur) cur.fadeOut(now, want ? 1.2 : 0.8);
    if (want) {
      const p = new Player(A, want, now + (cur ? 0.6 : 0.08));
      A.echo.delayTime.setValueAtTime(p.stepDur * 3, now + 0.5);
      p.fadeIn(p.t, cur ? 1.6 : 1.0);
      players.push(p);
    }
    startTimer(); tick();
  }

  function unlock() {
    if (!ensureCtx()) return;
    const ctx = A.ctx;
    if (ctx.state === 'suspended' && !document.hidden) { const pr = ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
    if (!unlocked) {
      try {   // stiller Puffer: weckt Audio auf älteren mobilen WebViews
        const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
      } catch (e) {}
      unlocked = true;
      applyMusic();
    }
  }
  function sfx(name) {
    if (!soundOn || !unlocked || !A || !SFX[name]) return;
    if (A.ctx.state !== 'running') return;
    const t = A.ctx.currentTime + 0.005;
    if (MIN_GAP[name] && lastSfx[name] && t - lastSfx[name] < MIN_GAP[name]) return;
    lastSfx[name] = t;
    try { playSfx(A, name, t); } catch (e) { /* Audio darf das Spiel nie stören */ }
  }
  function music(id) { wanted = id || null; applyMusic(); }
  function setSound(on) {
    soundOn = !!on;
    if (A) { const g = A.sfx.gain, n = A.ctx.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(soundOn ? SFX_VOL : 0, n + 0.05); }
  }
  function setMusic(on) {
    musicOn = !!on;
    if (A) {
      const g = A.music.gain, n = A.ctx.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n);
      g.linearRampToValueAtTime(musicOn ? MUSIC_VOL : 0, n + 0.4);
      A.echoIn.gain.setValueAtTime(musicOn ? MUSIC_VOL : 0, n + (musicOn ? 0 : 0.4));
    }
    applyMusic();
  }

  // Erstes Tippen/Taste entsperrt Audio automatisch (Android/iOS verlangen eine Nutzer-Geste)
  const GESTURES = ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click'];
  function onGesture() {
    unlock();
    if (A && A.ctx.state === 'running') GESTURES.forEach(ev => document.removeEventListener(ev, onGesture, true));
  }
  if (typeof document !== 'undefined') {
    GESTURES.forEach(ev => document.addEventListener(ev, onGesture, true));
    // App im Hintergrund → Audio pausieren (spart Akku, keine Musik bei gesperrtem Handy)
    document.addEventListener('visibilitychange', () => {
      if (!A) return;
      try {
        if (document.hidden) { const pr = A.ctx.suspend(); if (pr && pr.catch) pr.catch(() => {}); }
        else if (unlocked) { const pr = A.ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
      } catch (e) {}
    });
  }

  VR.Audio = {
    unlock, sfx, music, setSound, setMusic,
    // nur für Tests (dev/audio.html)
    _internals: { SONG_VOL, buildGraph, Player, SONGS, SFX, SC, prepSong, playSfx, GAIN, NAMES: Object.keys(SFX),
      state: () => ({ ctx: A ? A.ctx.state : 'none', unlocked, soundOn, musicOn, wanted, players: players.map(p => p.id + (p.stopAt === Infinity ? '' : '(aus)')) }) },
  };
})();
