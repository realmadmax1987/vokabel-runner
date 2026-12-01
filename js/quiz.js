// Vokabel-Runner v3 – Lernsystem (Leitner + Richtungen + Verwechslungen).
// Benutzt von Engine (Tore, Himmels-Blasen) und Mini-Spielen.
//
//   const quiz = new VR.Quiz({ pool, dir, stats, allWords });
//   const q = quiz.next(3);          // { word, dir, ask, answer, opts:[{text, ok, key}], isNew, box }
//   quiz.record(q, ok, { chosenKey, hesitant, soft });
//   quiz.pickWords(n)                 // n Wörter für Mini-Spiele, nach Lern-Priorität
//
// pool/allWords: [{ en, de, key, unit }]   stats: Objekt key → Lerndaten (wird direkt verändert; danach speichern!)
// dir: 'smart' (empfohlen) | 'de-en' (Deutsch fragen, Englisch antworten) | 'en-de' | 'mix'
'use strict';
(function () {
  const DAY = 864e5;
  const INTERVAL = [0, 0, 1 * DAY, 3 * DAY, 7 * DAY, 21 * DAY];   // Fälligkeit je Box (0 = neu, 1 = lernt gerade)
  const MAX_LEARNING = 7;   // so viele „wackelige" Wörter gleichzeitig, bevor keine neuen dazukommen
  const NEW_EVERY = 3;      // höchstens jede 3. Frage ein ganz neues Wort

  function norm(s) { return String(s).replace(/\([^)]*\)/g, '').replace(/[.!?…,’'"]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function forms(s) { return String(s).split(/\s*;\s*/).map(norm).filter(Boolean); }
  function lev(a, b) {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function similarity(a, b) { a = norm(a); b = norm(b); const m = Math.max(a.length, b.length) || 1; return 1 - lev(a, b) / m; }
  function kind(w) {
    const en = w.en.trim();
    if (/[.!?]$/.test(en) || en.split(/\s+/).length >= 4) return 'sentence';
    if (/^to\s/i.test(en)) return 'verb';
    if (/^\d|^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred)/i.test(en)) return 'number';
    if (/^(black|blue|brown|green|grey|orange|pink|purple|red|white|yellow)$/i.test(en)) return 'colour';
    if (en.split(/\s+/).length >= 2) return 'phrase';
    return 'word';
  }
  const shortDeLocal = de => (typeof shortDe === 'function' ? shortDe(de) : String(de).split(/\s*;\s*/)[0]);
  const wlen = w => Math.max(w.en.length, shortDeLocal(w.de).length);   // längste angezeigte Fassung
  // Äußere Form eines Antworttextes – das, was ein Kind auch ohne Wortkenntnis sieht
  // Zwischenspeicher (Vergleichsformen, Wortart, Form) – next() bewertet hunderte Kandidaten
  const winfoCache = new Map(), shapeCache = new Map();
  function winfo(w) {
    let x = winfoCache.get(w.key);
    if (!x || x.en !== w.en || x.de !== w.de) { x = { en: w.en, de: w.de, fe: forms(w.en), fd: forms(w.de), k: kind(w) }; winfoCache.set(w.key, x); }
    return x;
  }
  function shapeC(t, d) {
    const k = d + '|' + t; let x = shapeCache.get(k);
    if (!x) { x = shape(t, d); if (shapeCache.size > 4000) shapeCache.clear(); shapeCache.set(k, x); }
    return x;
  }
  function shape(t, d) {
    t = String(t).trim();
    const end = /[.!?]$/.test(t);
    const core = t.replace(/\([^)]*\)/g, '').trim();
    return {
      end, mark: end ? t.slice(-1) : '',
      comma: /,/.test(core), dots: /…|\.\.\./.test(core), paren: /\(/.test(t), slash: /\//.test(t),
      cap: d === 'en-de' && !end ? /^[A-ZÄÖÜ]/.test(core) : false,   // dt. Nomen groß, Verben/Adjektive klein
      to: /^to\s/i.test(core),
      words: core.split(/\s+/).filter(Boolean).length,
    };
  }

  class Quiz {
    constructor({ pool, dir = 'smart', stats = {}, allWords = null, now = Date.now() }) {
      this.pool = pool.slice(); this.dir = dir; this.stats = stats; this.all = allWords || pool; this.now = now;
      this.qn = 0; this.recent = []; this.retry = []; this.recentDistr = []; this.lastNewQ = -99;
      this.sessionSeen = new Set();
      for (const w of this.pool) this._migrate(w);
    }

    // ---- Lerndaten ----
    _st(w) { return this.stats[w.key] || (this.stats[w.key] = { r: 0, w: 0, s: 0, t: 0 }); }
    _migrate(w) {
      const st = this.stats[w.key];
      if (!st || st.de) return;
      const box = (st.s || 0) >= 2 ? 2 : (st.r || st.w) ? 1 : 0;   // v1/v2-Daten übernehmen
      st.de = { box, due: 0, r: 0, w: 0 }; st.en = { box, due: 0, r: 0, w: 0 };
    }
    rec(w, d) {   // d = 'de-en' | 'en-de' → Lerndaten dieser Richtung
      const st = this._st(w), k = d === 'de-en' ? 'de' : 'en';
      return st[k] || (st[k] = { box: 0, due: 0, r: 0, w: 0 });
    }
    static boxOf(stats, w) {   // Gesamtstand (schwächere Richtung) 0..5
      const st = stats[w.key]; if (!st) return 0;
      if (!st.de && !st.en) return (st.s || 0) >= 2 ? 2 : (st.r || st.w) ? 1 : 0;
      return Math.min(st.de ? st.de.box : 0, st.en ? st.en.box : 0);
    }
    // 0 = neu, 1 = schwierig, 2 = geübt, 3 = sicher (für Listen/Statistik)
    static levelOf(stats, w) {
      const st = stats[w.key]; if (!st) return 0;
      const b = Quiz.boxOf(stats, w);
      if (b >= 3) return 3;
      if ((st.w || 0) > (st.r || 0)) return 1;
      return (st.r || st.w) ? 2 : 0;
    }
    isNew(w) { const st = this.stats[w.key]; return !st || (!(st.r || 0) && !(st.w || 0)); }
    _box(w) { return Quiz.boxOf(this.stats, w); }
    _learningCount() { return this.pool.filter(w => { const b = this._box(w); return !this.isNew(w) && b <= 1; }).length; }

    // ---- Wortwahl ----
    // fit (optional): nur Wörter, die zur Darstellung passen (z. B. kurz genug). Passt keines → die kürzesten.
    _pickWord(fit) {
      this.qn++;
      let P = fit ? this.pool.filter(fit) : this.pool;
      if (!P.length) P = this.pool.slice().sort((a, b) => wlen(a) - wlen(b)).slice(0, Math.min(this.pool.length, 5));
      const inP = new Set(P.map(w => w.key));
      // 1) fällige Fehler-Wiederholungen dieser Sitzung – nur gegen die letzten 2 Fragen gesperrt,
      //    sonst kommen sie im selben Level gar nicht mehr dran. Unpassende bleiben in der Liste.
      const last2 = this.recent.slice(-2);
      const ri = this.retry.findIndex(r => r.due <= this.qn && inP.has(r.w.key) && !last2.includes(r.w.key));
      if (ri >= 0) return this.retry.splice(ri, 1)[0].w;
      const win = Math.max(1, Math.min(10, Math.floor(P.length / 2)));
      const recentWin = this.recent.slice(-win);
      const avoid = k => recentWin.includes(k);
      const now = this.now = Date.now();
      const cands = P.filter(w => !avoid(w.key) && !this.retry.some(r => r.w.key === w.key));
      const notLast2 = P.filter(w => !last2.includes(w.key));
      const list = cands.length ? cands : notLast2.length ? notLast2 : P;
      // 2) neue Wörter dosiert einführen
      const fresh = list.filter(w => this.isNew(w) && !this.sessionSeen.has(w.key));
      const canNew = fresh.length && this.qn - this.lastNewQ >= NEW_EVERY && this._learningCount() < MAX_LEARNING;
      // 3) Bewertung: fällig/überfällig, niedrige Box, lange nicht gesehen, in dieser Sitzung selten
      const score = w => {
        if (this.isNew(w)) return canNew ? 2.2 + Math.random() : -5;
        const st = this._st(w), b = this._box(w);
        const due = Math.min(st.de ? st.de.due : 0, st.en ? st.en.due : 0);
        let s = Math.random() * 0.8;
        if (due <= now) s += 1.5 + Math.min((now - due) / DAY, 10) * 0.15;
        s += (5 - b) * 0.35;
        s += Math.min((now - (st.t || 0)) / DAY, 7) * 0.08;
        s += ((st.w || 0) / ((st.r || 0) + (st.w || 0) + 1)) * 1.2;
        if (this.sessionSeen.has(w.key)) s -= 1.2;
        return s;
      };
      let best = null, bs = -1e9;
      for (const w of list) { const s = score(w); if (s > bs) { bs = s; best = w; } }
      if (!best || bs <= -5) {
        // Kein neues Wort erlaubt und nichts Bekanntes verfügbar → unsichere Wörter dieser Sitzung festigen
        const last3 = this.recent.slice(-3);
        const shaky = P.filter(w => this.sessionSeen.has(w.key) && !last3.includes(w.key))
          .sort((a, b) => this._box(a) - this._box(b) || Math.random() - 0.5);
        best = shaky[0] || list.find(w => !this.isNew(w)) || fresh[0] || list[0];
      }
      if (this.isNew(best)) this.lastNewQ = this.qn;
      return best;
    }
    _dirFor(w) {
      if (this.dir === 'de-en' || this.dir === 'en-de') return this.dir;
      if (this.dir === 'mix') return Math.random() < 0.5 ? 'de-en' : 'en-de';
      // smart: erst wiedererkennen (EN→DE), dann selbst bilden (DE→EN), später gemischt mit Fokus auf die schwächere Richtung
      const en = this.rec(w, 'en-de'), de = this.rec(w, 'de-en');
      if (en.box < 2) return 'en-de';
      if (de.box < en.box) return 'de-en';
      if (en.box < de.box) return 'en-de';
      return Math.random() < 0.6 ? 'de-en' : 'en-de';
    }

    // nOpts Antwortmöglichkeiten; opts.maxLen: Antworten kürzer halten (z. B. für Ballons)
    next(nOpts = 3, opts = {}) {
      const fit = opts.maxLen ? x => wlen(x) <= opts.maxLen : null;
      const w = this._pickWord(fit);
      const d = opts.dir || this._dirFor(w);
      const ansOf = x => (d === 'de-en' ? x.en : shortDeLocal(x.de));
      const askOf = x => (d === 'de-en' ? shortDeLocal(x.de) : x.en);
      let answer = ansOf(w); const ask = askOf(w);
      const box = this.rec(w, d).box, wk = kind(w), st = this._st(w);
      const wEn = winfo(w).fe, wDe = winfo(w).fd;
      const aShape = shapeC(answer, d);
      // Ablenker sollen aussehen wie die Lösung: gleiche Form (Satz, Wortpaar, Verb …), gleiche Satzzeichen,
      // ähnliche Länge – sonst lässt sich die Antwort ohne Wortkenntnis erraten.
      const scoreOf = (c, foreign) => {
        const t = ansOf(c);
        if (opts.maxLen && t.length > opts.maxLen) return null;
        const cs = shapeC(t, d);
        // Rang: 0 = gleiche Form und Satzzeichen, 1 = andere Wortart, 2/3 = Satz gegen Nicht-Satz (verrät alles)
        const tier = (cs.end !== aShape.end ? 2 : 0) + (winfo(c).k !== wk ? 1 : 0);
        if (foreign && tier) return null;
        let s = Math.random() * 0.8;
        s += ((st.conf && st.conf[c.key]) || 0) * 3;                        // schon mal verwechselt → bewusst wieder anbieten
        // Auffällige Merkmale, an denen man die Lösung ohne Wortkenntnis erkennt, wenn nur eine Option sie hat:
        // Komma („mouse, mice“), „…“-Lücke, „derselbe / dieselbe“, „to …“, groß (Nomen) gegen klein
        const odd = (cs.comma !== aShape.comma) + (cs.dots !== aShape.dots) + (cs.slash !== aShape.slash) + (cs.to !== aShape.to) + (cs.cap !== aShape.cap);
        s -= odd * 1.8;
        if (cs.comma && aShape.comma) s += 0.8;                             // Wortpaar zu Wortpaar
        if (cs.paren === aShape.paren) s += 0.3;
        if (cs.mark === aShape.mark) s += 0.4;                              // gleiches Satzzeichen . ! ?
        s -= Math.min(Math.abs(cs.words - aShape.words), 4) * 0.35;         // ähnlich viele Wörter
        s -= Math.min(Math.abs(t.length - answer.length) / Math.max(answer.length, 4), 2);   // Länge verrät nichts
        if (box >= 2 && !tier) s += similarity(t, answer) * 2.5;                    // sichere Wörter: ähnliche Schreibweise (three/there)
        if (c.unit === w.unit) s += 0.5;
        if (foreign) s -= 0.6;                                              // aus anderer Lektion nur, wenn nötig
        if (this.recentDistr.includes(c.key)) s -= 0.8;                     // nicht immer dieselben Ablenker
        return { c, t, s, tier, good: !tier && !odd };
      };
      const skip = c => c.key === w.key || winfo(c).fe.some(v => wEn.includes(v)) || winfo(c).fd.some(v => wDe.includes(v));
      const base = this.pool.length >= 10 ? this.pool : this.all;
      const scored = [];
      for (const c of base) { if (skip(c)) continue; const x = scoreOf(c, false); if (x) scored.push(x); }
      // Zu wenige formgleiche Ablenker im Level-Pool → aus dem übrigen Wortschatz ergänzen
      if (this.all !== base && scored.filter(x => x.good).length < nOpts + 1) {
        const inBase = new Set(base.map(c => c.key));
        for (const c of this.all) {
          if (inBase.has(c.key) || skip(c)) continue;
          const x = scoreOf(c, true); if (x) scored.push(x);
        }
      }
      scored.sort((a, b) => a.tier - b.tier || b.s - a.s);
      const out = [{ text: answer, ok: true, key: w.key }];
      const used = new Set([norm(answer)]), usedEn = [...wEn], usedDe = [...wDe];
      for (const { c, t } of scored) {
        if (out.length >= nOpts) break;
        if (used.has(norm(t))) continue;
        if (winfo(c).fe.some(v => usedEn.includes(v)) || winfo(c).fd.some(v => usedDe.includes(v))) continue;
        used.add(norm(t)); usedEn.push(...winfo(c).fe); usedDe.push(...winfo(c).fd);
        out.push({ text: t, ok: false, key: c.key });
        this.recentDistr.push(c.key); if (this.recentDistr.length > 12) this.recentDistr.shift();
      }
      // „Schau mal! / Schaut mal!“ neben einfachen Antworten fällt auf → dann überall nur die erste Form zeigen
      const dbl = o => / \/ /.test(o.text);
      if (out.some(dbl) && !out.every(dbl)) {
        for (const o of out) if (dbl(o)) o.text = o.text.split(' / ')[0];
        answer = out[0].text;
      }
      VR.util.shuffle(out);
      this.recent.push(w.key);
      if (this.recent.length > Math.max(1, Math.min(10, Math.floor(this.pool.length / 2)))) this.recent.shift();
      this.sessionSeen.add(w.key);
      return { word: w, dir: d, ask, answer, opts: out, isNew: this.isNew(w), box };
    }

    // Ergebnis speichern. info.chosenKey: gewählte falsche Antwort (für Verwechslungen),
    // info.hesitant: knapp/zögerlich richtig → Box steigt nicht, info.soft: zählt nicht als Fehler (z. B. Zeit abgelaufen im Bonus)
    record(q, ok, info = {}) {
      const w = q.word, st = this._st(w), r = this.rec(w, q.dir), now = Date.now();
      const wasNew = !(st.r || 0) && !(st.w || 0);
      st.t = now;
      if (ok && wasNew && !this.retry.some(x => x.w.key === w.key)) this.retry.push({ w, due: this.qn + VR.util.rint(5, 8) });   // neues Wort festigen
      if (ok) {
        st.r = (st.r || 0) + 1; st.s = (st.s || 0) + 1; r.r++;
        if (!info.hesitant) r.box = Math.min(5, Math.max(r.box, 1) + 1);
        else r.box = Math.max(r.box, 1);
        r.due = now + INTERVAL[r.box];
      } else if (info.soft) {
        // Zeit abgelaufen / verpasst / unsicher: kein echter Fehler → nur eine Box zurück und bald wiederholen
        st.s = 0;
        r.box = Math.max(1, r.box - 1);
        r.due = Math.min(r.due || now, now + INTERVAL[r.box]);
        if (!this.retry.some(x => x.w.key === w.key)) this.retry.push({ w, due: this.qn + VR.util.rint(3, 6) });
      } else {
        st.s = 0;
        st.w = (st.w || 0) + 1; r.w++;
        r.box = 1; r.due = now;
        if (info.chosenKey && info.chosenKey !== w.key) {
          st.conf = st.conf || {}; st.conf[info.chosenKey] = (st.conf[info.chosenKey] || 0) + 1;
          const other = this.pool.find(x => x.key === info.chosenKey);
          if (other && !this.retry.some(x => x.w.key === other.key)) this.retry.push({ w: other, due: this.qn + VR.util.rint(5, 8) });
        }
        if (!this.retry.some(x => x.w.key === w.key)) this.retry.push({ w, due: this.qn + VR.util.rint(3, 6) });
      }
      return r.box;
    }

    // Für Mini-Spiele: n verschiedene Wörter, wichtigste zuerst (fällig/schwach), dann gemischt
    pickWords(n, filter) {
      const now = Date.now();
      const list = this.pool.filter(w => !filter || filter(w));
      const sc = w => {
        const st = this.stats[w.key];
        if (!st) return 1 + Math.random();
        const due = Math.min(st.de ? st.de.due : 0, st.en ? st.en.due : 0);
        return (due <= now ? 2 : 0) + (5 - Quiz.boxOf(this.stats, w)) * 0.4 + (this.sessionSeen.has(w.key) ? 0.8 : 0) + Math.random();
      };
      const out = list.map(w => ({ w, s: sc(w) })).sort((a, b) => b.s - a.s).slice(0, n).map(x => x.w);
      return VR.util.shuffle(out);
    }
  }
  Quiz.kind = kind; Quiz.similarity = similarity; Quiz.norm = norm; Quiz.forms = forms;
  VR.Quiz = Quiz;
})();
