// Vokabel-Runner v3 – Oberfläche: Bildschirme, Profil, Weltkarte, HUD, Shop, Missionen, Tagesbonus,
// Statistik, Wörter, Eigene Liste, Einstellungen, Mini-Spiel-Host.  (DESIGN.md §12)
// Nutzt: VR.Quiz, VR.Engine, VR.Levels, VR.Worlds, VR.Chars, VR.Audio, VR.MiniGames, VR.ObjRender.
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const U = VR.util;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt instanceof Node) e.append(txt); else if (txt != null) e.textContent = txt; return e; };
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('vr_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('vr_' + k, JSON.stringify(v)); } catch (e) { /* voll/gesperrt */ } },
  };
  // Sichere Ränder: auch die CSS-Variablen von Capacitor 8 (SystemBars) berücksichtigen, falls env() auf älteren WebViews 0 liefert
  try {
    const rs = document.documentElement.style;
    rs.setProperty('--sat', 'max(env(safe-area-inset-top, 0px), var(--safe-area-inset-top, 0px))');
    rs.setProperty('--sab', 'max(env(safe-area-inset-bottom, 0px), var(--safe-area-inset-bottom, 0px))');
  } catch (e) { /* egal */ }
  const DPR = () => Math.min(window.devicePixelRatio || 1, 2);
  const fmt = n => Math.round(n).toLocaleString('de-DE');
  const dayStr = d => { d = d || new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

  // =====================================================================
  // Profil v3 + Migration
  // =====================================================================
  const CAST = (VR.Chars && VR.Chars.CAST) || [{ id: 'juna', name: 'Juna', bio: '', price: 0, unlock: {}, skins: [{ id: 'classic', name: 'Standard', price: 0 }] }];
  const BOARDS = (VR.Chars && VR.Chars.BOARDS) || [{ id: 'wolke', name: 'Wolkengleiter', price: 0 }];
  const UPGRADES = [
    { id: 'magnet', name: 'Münz-Magnet', base: 10 },
    { id: 'jetpack', name: 'Raketenrucksack', base: 8 },
    { id: 'springs', name: 'Sprungschuhe', base: 10 },
    { id: 'x2', name: 'Doppelpunkte', base: 15 },
  ];
  const UP_PRICES = [200, 400, 800, 1500, 3000];
  const STOCK = { n: 3, price: 150 };

  function defaultProfile() {
    return {
      v: 3, coins: 0, char: 'juna', skin: 'classic', board: 'wolke',
      owned: { chars: ['juna'], skins: { juna: ['classic'] }, boards: ['wolke'] },
      boardCount: 2, upgrades: { magnet: 0, jetpack: 0, springs: 0, x2: 0 },
      levels: {}, missions: { set: 0, active: [], prog: {} }, mult: 1,
      daily: { last: null, streak: 0 },
      settings: { units: ['pua1'], dir: 'smart', sound: true, music: true },
      tips: 0, best: 0, created: Date.now(),
    };
  }
  let profile = LS.get('profile3', null);
  if (!profile || profile.v !== 3) {
    profile = defaultProfile();
    const old = LS.get('profile', null);                       // v2-Profil: Münzen übernehmen
    profile.coins = Math.max(0, (old && old.coins) | 0 || LS.get('coinsTotal', 0) | 0);
    const os = LS.get('settings', null);                       // v2-Einstellungen: Units + Ton übernehmen
    if (os) {
      if (Array.isArray(os.units) && os.units.length) profile.settings.units = os.units.slice();
      if (typeof os.sound === 'boolean') profile.settings.sound = os.sound;
    }
    if (old) profile.migratedFrom = 2;
  }
  (function normalize() {
    const d = defaultProfile(), p = profile;
    for (const k in d) if (p[k] === undefined) p[k] = d[k];
    p.owned = Object.assign({ chars: [], skins: {}, boards: [] }, p.owned);
    p.upgrades = Object.assign(d.upgrades, p.upgrades);
    p.settings = Object.assign(d.settings, p.settings);
    p.missions = Object.assign({ set: 0, active: [], prog: {} }, p.missions);
    p.daily = Object.assign({ last: null, streak: 0 }, p.daily);
    for (const ch of CAST) if (!ch.price && !p.owned.chars.includes(ch.id)) p.owned.chars.push(ch.id);
    for (const b of BOARDS) if (!b.price && !p.owned.boards.includes(b.id)) p.owned.boards.push(b.id);
    if (!CAST.some(c => c.id === p.char) || !p.owned.chars.includes(p.char)) { p.char = CAST[0].id; p.skin = 'classic'; }
    if (!BOARDS.some(b => b.id === p.board) || !p.owned.boards.includes(p.board)) p.board = BOARDS[0].id;
    if (!skinOwned(p.char, p.skin)) p.skin = (charById(p.char).skins[0] || { id: 'classic' }).id;
    p.mult = U.clamp(p.mult | 0 || 1, 1, 10);
    p.coins = Math.max(0, p.coins | 0);
  })();
  function charById(id) { return CAST.find(c => c.id === id) || CAST[0]; }
  function skinOwned(charId, skinId) {
    const ch = charById(charId), sk = ch.skins.find(s => s.id === skinId);
    if (!sk) return false;
    return !sk.price || ((profile.owned.skins[charId] || []).includes(skinId));
  }
  let saveTimer = null;
  function saveProfile(now) {
    clearTimeout(saveTimer);
    if (now) { LS.set('profile3', profile); return; }
    saveTimer = setTimeout(() => LS.set('profile3', profile), 400);
  }
  const settings = profile.settings;
  saveProfile(true);

  let stats = LS.get('stats', {});
  let custom = LS.get('custom', []);
  let history = LS.get('history', []);
  function saveStats() { LS.set('stats', stats); }
  function saveSettings() { saveProfile(); }

  const totalStars = () => Object.values(profile.levels).reduce((a, l) => a + (l.stars | 0), 0);
  const levelStars = n => (profile.levels[n] && profile.levels[n].stars) | 0;
  const levelOpen = n => n <= 1 || levelStars(n - 1) > 0;
  function nextLevel() { for (let n = 1; n <= 100; n++) if (!levelStars(n)) return n; return 100; }

  // =====================================================================
  // Wortschatz (aus v2 übernommen, Logik unverändert)
  // =====================================================================
  // Vokabelliste vom Familien-Server (Heim-WLAN). Fällt ohne Verbindung auf die zuletzt geladene bzw. eingebaute Liste zurück.
  // Web-Version (GitHub Pages) setzt in js/config.js VR_VOCAB_URL = null und liefert die Liste als VR_VOCAB_BUNDLE mit.
  const VOCAB_URL = window.VR_VOCAB_URL !== undefined ? window.VR_VOCAB_URL : 'http://192.168.178.171/api/vokabeln/runner';
  let serverVocab = LS.get('serverVocab', null);   // { version, units, at }
  const BUNDLE = window.VR_VOCAB_BUNDLE;
  if (BUNDLE && Array.isArray(BUNDLE.units) && BUNDLE.units.length && (!serverVocab || serverVocab.version !== BUNDLE.version)) {
    serverVocab = { version: BUNDLE.version, units: BUNDLE.units, at: BUNDLE.at };
    LS.set('serverVocab', serverVocab);
  }
  function allUnits() {
    const base = serverVocab && serverVocab.units && serverVocab.units.length
      ? serverVocab.units.map(u => ({ id: u.id, name: u.name, topic: u.topic, words: u.words.filter(w => w.en && w.de) }))
      : VOCAB_UNITS.map(u => ({ id: u.id, name: u.name, topic: u.topic, words: parseWordList(u.words) }));
    return base.concat(custom.map(c => ({ id: c.id, name: c.name, topic: 'eigene Liste', words: c.words, custom: true })));
  }
  function keyOf(w) { return (w.en + '|' + w.de).toLowerCase(); }
  function wordsOf(unitIds) {
    const out = [];
    for (const u of allUnits()) if (unitIds.includes(u.id)) for (const w of u.words) out.push({ en: w.en, de: w.de, unit: u.id, key: keyOf(w) });
    return out;
  }
  function allWords() { return wordsOf(allUnits().map(u => u.id)); }
  const lvl = w => VR.Quiz.levelOf(stats, w.key ? w : { key: keyOf(w) });
  settings.units = settings.units.filter(id => allUnits().some(u => u.id === id));
  if (!settings.units.length) settings.units = [allUnits()[0].id];

  function vocabStatus(msg) {
    const n = allUnits().reduce((a, u) => a + u.words.length, 0);
    const when = serverVocab && serverVocab.at ? new Date(serverVocab.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
    $('vocabInfo').textContent = msg || (n + ' Wörter · ' + (when ? (VOCAB_URL ? 'vom Server, Stand ' : 'Liste vom ') + when : 'eingebaute Liste'));
  }
  async function updateVocab(manual) {
    if (!VOCAB_URL) { vocabStatus(); return; }   // Web-Version: neue Vokabeln kommen mit jeder neuen Spiel-Version
    if (manual) vocabStatus('🔄 Suche Familien-Server …');
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(VOCAB_URL + '?t=' + Date.now(), { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = typeof r.json === 'function' ? await r.json() : r.data;
      if (!j || !Array.isArray(j.units) || !j.units.length) throw new Error('leer');
      const changed = !serverVocab || serverVocab.version !== j.version;
      serverVocab = { version: j.version, units: j.units, at: Date.now() };
      LS.set('serverVocab', serverVocab);
      const ids = allUnits().map(u => u.id);
      settings.units = settings.units.filter(id => ids.includes(id));
      if (!settings.units.length) settings.units = [ids[0]];
      saveSettings();
      if (page === 'scrSettings') renderSettings();
      vocabStatus();
      if (manual) gToast(changed ? '✅ Neue Vokabelliste geladen: ' + j.words + ' Wörter in ' + j.units.length + ' Abschnitten.' : '✅ Vokabeln sind aktuell (' + j.words + ' Wörter).', 'good', 3500);
    } catch (e) {
      vocabStatus();
      if (manual) gToast('Familien-Server nicht erreichbar. Das klappt nur im WLAN zu Hause. Die bisherige Liste bleibt.', 'bad', 4200);
    }
  }

  // =====================================================================
  // Ton & Sprache
  // =====================================================================
  const AU = {
    call(fn, ...a) { try { if (VR.Audio && VR.Audio[fn]) return VR.Audio[fn](...a); } catch (e) { /* Ton ist optional */ } },
    sfx(n) { AU.call('sfx', n); },
    music(id) { AU.call('music', id); },
    unlock() { AU.call('unlock'); },
    apply() { AU.call('setSound', !!settings.sound); AU.call('setMusic', !!settings.music); },
  };
  AU.apply();
  function speak(text) {
    if (!settings.sound || !text) return;
    const clean = speakText(text);
    const tts = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech;
    if (tts) { tts.stop().catch(() => {}).finally(() => tts.speak({ text: clean, lang: 'en-GB', rate: 0.9, pitch: 1.0, volume: 1.0 }).catch(() => {})); return; }
    if (window.speechSynthesis) {
      try {
        const go = () => { const u = new SpeechSynthesisUtterance(clean); u.lang = 'en-GB'; u.rate = 0.9; speechSynthesis.speak(u); };
        // Safari/iOS verschluckt eine Ansage, die direkt nach cancel() kommt → kurz warten
        if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(go, 60); } else go();
      } catch (e) { /* egal */ }
    }
  }
  // iOS/Safari: Sprachausgabe muss einmal innerhalb einer Nutzer-Geste starten, sonst bleibt sie stumm
  if (window.speechSynthesis && !(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech)) {
    const unlockSpeech = () => {
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* egal */ }
      ['touchend', 'click', 'keydown'].forEach(ev => document.removeEventListener(ev, unlockSpeech, true));
    };
    ['touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, unlockSpeech, true));
  }

  // =====================================================================
  // Welten / Level-Daten
  // =====================================================================
  const FALLBACK_PAL = { sky: ['#2f8de0', '#6fbcf2', '#d6f0ff'], ground: '#5cae4b', ui: '#ef5a3c', accent: '#ef5a3c', dark: '#24324a', light: '#fff' };
  const WORLDS = VR.Worlds || [];
  const worldOf = id => WORLDS.find(w => w.id === id) || { id, name: id, emoji: '🌍', palette: FALLBACK_PAL };
  const LEVELS = (VR.Levels && VR.Levels.list) || [];
  const levelDef = n => (VR.Levels ? VR.Levels.get(n) : { num: n, world: 'track', name: 'Level ' + n, gates: 6, miniGame: 'rain' });
  const MINI_FALLBACK = { rain: ['Wort-Regen', '🌧️'], swipe: ['Blitz-Check', '⚡'], pop: ['Schießbude', '🎯'], odd: ['Was passt nicht?', '🔍'], memory: ['Wort-Paare', '🃏'], spell: ['Buchstaben-Salat', '🔤'], sentence: ['Satz-Baumeister', '🧱'], hoops: ['Korbwurf', '🏀'] };
  function miniInfo(id) {
    const g = VR.MiniGames && VR.MiniGames[id];
    const f = MINI_FALLBACK[id] || ['Bonus-Spiel', '🎮'];
    return { id, name: (g && g.name) || f[0], icon: (g && g.icon) || f[1], desc: (g && g.desc) || '' };
  }
  const DIRS = [
    { id: 'smart', label: '🧠 Schlau', info: 'Empfohlen: Neue Wörter erst wiedererkennen (Englisch → Deutsch), sitzen sie, selbst bilden (Deutsch → Englisch). Die schwächere Richtung kommt öfter.' },
    { id: 'de-en', label: 'DE → EN', info: 'Deutsches Wort – du suchst das englische.' },
    { id: 'en-de', label: 'EN → DE', info: 'Englisches Wort – du suchst das deutsche.' },
    { id: 'mix', label: '🔀 Mix', info: 'Beide Richtungen zufällig gemischt.' },
  ];

  // =====================================================================
  // Bildschirm-Verwaltung
  // =====================================================================
  const PAGES = ['scrStart', 'scrMap', 'scrShop', 'scrMissions', 'scrStats', 'scrWords', 'scrCustom', 'scrSettings', 'scrHelp'];
  const MODALS = ['scrLevel', 'scrPause', 'scrDone', 'scrFail', 'scrMiniDone', 'scrDaily', 'scrInstall', 'confirmBox'];
  const BACK = { scrMap: 'scrStart', scrShop: 'scrStart', scrMissions: 'scrStart', scrStats: 'scrStart', scrWords: 'scrStart', scrCustom: 'scrStart', scrSettings: 'scrStart', scrHelp: 'scrSettings' };
  let page = null;       // aktuelle Seite (null = Lauf/Mini-Spiel)
  let mode = 'menu';     // menu | run | mini
  let engMode = 'off';
  const eng = new VR.Engine($('game'), {
    onHud, onPrompt, onToast, onLevelDone, onFail, onEvent,
    sfx: n => AU.sfx(n), speak: en => speak(en), saveStats,
  });

  function idleWorld() { return levelDef(nextLevel()).world; }
  function setEngineIdle(on) {
    if (on) { if (engMode !== 'idle') { eng.setIdle(idleWorld()); engMode = 'idle'; } }
    else if (engMode === 'idle') { eng.stop(); engMode = 'off'; }
  }
  function closeModals(except) { for (const m of MODALS) if (m !== except) $(m).classList.add('hidden'); }
  function openModal(id) { const e = $(id); e.classList.remove('hidden'); e.classList.remove('anim-in'); void e.offsetWidth; e.classList.add('anim-in'); }
  function closeModal(id) { $(id).classList.add('hidden'); }
  function showPage(id) {
    closeModals();
    for (const p of PAGES) $(p).classList.toggle('hidden', p !== id);
    page = id; mode = 'menu';
    $('hud').classList.add('hidden'); $('mini').classList.add('hidden'); $('miniUi').classList.add('hidden');
    // Start: Welt läuft im Hintergrund; ganze Seiten decken alles ab → Engine schlafen legen
    setEngineIdle(id === 'scrStart');
    if (id === 'scrStart') { renderStart(); AU.music(idleWorld()); }
    if (id === 'scrMap') renderMap();
    if (id === 'scrShop') { shopSel = null; renderShop(); }
    if (id === 'scrMissions') renderMissions();
    if (id === 'scrStats') renderStats();
    if (id === 'scrWords') renderWords();
    if (id === 'scrCustom') renderCustom();
    if (id === 'scrSettings') renderSettings();
    const e = $(id); e.classList.remove('anim-in'); void e.offsetWidth; e.classList.add('anim-in');
    const body = e.querySelector('.page-body'); if (body && id !== 'scrMap') body.scrollTop = 0;
  }
  const isOpen = id => !$(id).classList.contains('hidden');
  // Zurück-Taste (Android) / Escape: immer etwas Sinnvolles tun, nie ins Leere laufen
  function goBack() {
    if (isOpen('confirmBox')) { confirmDone(false); return; }
    if (isOpen('scrMiniDone')) { $('btnMdMap').click(); return; }
    if (mode === 'mini') { $('btnSkipMini').click(); return; }      // fragt „Überspringen?“
    if (isOpen('scrDone')) { $('btnDoneMap').click(); return; }
    if (isOpen('scrFail')) { $('btnFailMap').click(); return; }
    if (mode === 'run') { if (isOpen('scrPause')) resumeRun(); else pauseRun(); return; }
    for (const m of ['scrLevel', 'scrDaily', 'scrInstall']) if (isOpen(m)) { closeModal(m); return; }
    if (page && BACK[page]) showPage(BACK[page]);
  }
  // Ist gerade irgendein Fenster offen? (dann schließt die Zurück-Taste das Fenster statt die App zu verkleinern)
  const anyModalOpen = () => MODALS.some(isOpen);
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { AU.sfx('click'); goBack(); }));
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { AU.sfx('click'); closeModal(b.closest('.screen').id); }));

  // Kleine Meldung außerhalb des Laufs
  let gTimer = null;
  function gToast(text, kind, ms) {
    const e = $('globalToast');
    e.textContent = text; e.className = 'global-toast ' + (kind || 'info');
    clearTimeout(gTimer); gTimer = setTimeout(() => e.classList.add('hidden'), ms || 2400);
  }
  // Bestätigung (eigenes Fenster statt confirm())
  let confirmCb = null;
  function ask(text, yes, cb) {
    $('confirmText').textContent = text; $('confirmYes').textContent = yes || 'OK';
    confirmCb = cb; openModal('confirmBox');
  }
  function confirmDone(ok) { closeModal('confirmBox'); const cb = confirmCb; confirmCb = null; if (ok && cb) cb(); }
  $('confirmYes').onclick = () => confirmDone(true);
  $('confirmNo').onclick = () => confirmDone(false);

  // =====================================================================
  // Zeichen-Helfer für Figuren (Vorderansicht) und Icons
  // =====================================================================
  function sizeCanvas(cv) {
    const r = cv.getBoundingClientRect(), d = DPR();
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    return { c, W: r.width, H: r.height };
  }
  function drawFig(c, X, Y, s, look, anim, back) {
    try {
      if (back && VR.Chars && VR.Chars.drawBack) VR.Chars.drawBack(c, X, Y, s, look, anim);
      else if (VR.Chars && VR.Chars.drawFront) VR.Chars.drawFront(c, X, Y, s, look, anim);
    } catch (e) { /* Figur optional */ }
  }
  function itemIcon(c, x, y, size, kind) { try { if (VR.ObjRender && VR.ObjRender.drawItemIcon) VR.ObjRender.drawItemIcon(c, x, y, size, kind); } catch (e) { /* optional */ } }
  function boardDraw(c, X, Y, s, id, t, view) { try { if (VR.Chars && VR.Chars.drawBoard) VR.Chars.drawBoard(c, X, Y, s, id, t, view); } catch (e) { /* optional */ } }
  // Schwebebrett schräg von oben (Shop, Tagesbonus, Vorrat, HUD): die Oberseite mit Muster ist das Verkaufsargument.
  // X,Y = Mitte des Bretts, L = Länge in Pixeln, t = Zeit (Schweben/Glitzern)
  const RAINBOW6 = ['#ff4d5e', '#ff9f1a', '#ffe14d', '#4ade80', '#38bdf8', '#a78bfa'];
  const BOARD_FALLBACK = { deck: '#7dd3fc', rim: '#0284c7', glow: '#a5f3fc', pat: 'clouds' };
  function deckPath(c, hl, hw) {   // Brett-Umriss in Brett-Koordinaten (x längs, y quer), Spitze rechts
    c.beginPath();
    c.moveTo(-hl + hw * 0.9, -hw);
    c.lineTo(hl - hw * 1.3, -hw);
    c.bezierCurveTo(hl - hw * 0.2, -hw, hl + hw * 0.15, -hw * 0.35, hl, 0);
    c.bezierCurveTo(hl + hw * 0.15, hw * 0.35, hl - hw * 0.2, hw, hl - hw * 1.3, hw);
    c.lineTo(-hl + hw * 0.9, hw);
    c.bezierCurveTo(-hl - hw * 0.05, hw, -hl - hw * 0.05, -hw, -hl + hw * 0.9, -hw);
    c.closePath();
  }
  function deckPattern(c, B, hl, hw, t) {
    const r = U.seeded(U.hash(B.pat || 'x'));
    switch (B.pat) {
      case 'clouds':
        c.fillStyle = 'rgba(255,255,255,0.92)';
        for (let k = 0; k < 4; k++) {
          const x = -hl * 0.62 + k * hl * 0.42, y = (k & 1 ? 0.25 : -0.2) * hw, R = hw * 0.32;
          c.beginPath(); c.arc(x - R * 0.8, y + R * 0.2, R * 0.65, 0, 7); c.arc(x, y - R * 0.15, R, 0, 7); c.arc(x + R * 0.85, y + R * 0.2, R * 0.6, 0, 7); c.fill();
        }
        break;
      case 'rainbow': {
        const sw = hw * 0.55;
        for (let i = 0; i < 6; i++) {
          c.fillStyle = RAINBOW6[i]; const x0 = -hl * 0.2 + (i - 3) * sw * 1.02;
          c.beginPath(); c.moveTo(x0 - hw * 0.7, hw * 1.1); c.lineTo(x0 + sw - hw * 0.7, hw * 1.1); c.lineTo(x0 + sw + hw * 0.7, -hw * 1.1); c.lineTo(x0 + hw * 0.7, -hw * 1.1); c.closePath(); c.fill();
        }
        c.fillStyle = '#ffe14d';
        for (let k = 0; k < 3; k++) star5(c, hl * (0.35 + k * 0.17), (k - 1) * hw * 0.45, hw * 0.14);
        break;
      }
      case 'lava': {
        const g = 0.65 + 0.35 * Math.sin(t * 4);
        c.lineJoin = 'round'; c.lineCap = 'round';
        const crack = () => { c.beginPath(); c.moveTo(-hl * 0.85, -hw * 0.1); c.lineTo(-hl * 0.5, hw * 0.35); c.lineTo(-hl * 0.15, -hw * 0.3); c.lineTo(hl * 0.2, hw * 0.25); c.lineTo(hl * 0.55, -hw * 0.25); c.lineTo(hl * 0.85, hw * 0.05);
          c.moveTo(-hl * 0.15, -hw * 0.3); c.lineTo(-hl * 0.05, -hw * 0.85); c.moveTo(hl * 0.2, hw * 0.25); c.lineTo(hl * 0.32, hw * 0.8); c.moveTo(-hl * 0.5, hw * 0.35); c.lineTo(-hl * 0.6, hw * 0.85); };
        c.globalAlpha = g; crack(); c.strokeStyle = '#f97316'; c.lineWidth = hw * 0.22; c.stroke();
        crack(); c.strokeStyle = '#ffd23f'; c.lineWidth = hw * 0.08; c.stroke(); c.globalAlpha = 1;
        break;
      }
      case 'leaf':
        c.strokeStyle = '#d9f99d'; c.lineWidth = hw * 0.09; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-hl * 0.85, 0); c.lineTo(hl * 0.85, 0);
        for (let k = -3; k <= 3; k++) { const x = k * hl * 0.22; c.moveTo(x, 0); c.quadraticCurveTo(x + hl * 0.08, -hw * 0.3, x + hl * 0.16, -hw * 0.72); c.moveTo(x, 0); c.quadraticCurveTo(x + hl * 0.08, hw * 0.3, x + hl * 0.16, hw * 0.72); }
        c.stroke();
        break;
      case 'bubbles':
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = Math.max(1, hw * 0.07);
        for (let k = 0; k < 11; k++) {
          const x = -hl * 0.85 + r() * hl * 1.7, y = (r() * 2 - 1) * hw * 0.62, R = hw * (0.1 + r() * 0.2);
          c.beginPath(); c.arc(x, y, R, 0, 7); c.stroke();
          c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.arc(x - R * 0.35, y - R * 0.35, R * 0.25, 0, 7); c.fill();
        }
        break;
      case 'pixel': {
        const q = hw * 0.34, tick = Math.floor(t * 3);
        for (let i = 0; i < 18; i++) for (let j = 0; j < 6; j++) {
          const v = U.hash('p' + i + ':' + j + ':' + (((i + j + tick) % 4) === 0 ? tick : 0)) % 100;
          if (v < 55) continue;
          c.fillStyle = v > 85 ? '#ffffff' : (i + j) & 1 ? B.rim : B.glow;
          c.fillRect(-hl * 0.85 + i * q * 1.02, -hw + j * q * 1.02, q * 0.86, q * 0.86);
        }
        break;
      }
      case 'stars':
        for (let k = 0; k < 12; k++) { c.fillStyle = k % 3 ? '#fde68a' : '#ffffff'; star5(c, -hl * 0.85 + r() * hl * 1.7, (r() * 2 - 1) * hw * 0.65, hw * (0.1 + r() * 0.12)); }
        c.fillStyle = 'rgba(255,255,255,0.7)';
        for (let k = 0; k < 20; k++) { c.beginPath(); c.arc(-hl + r() * hl * 2, (r() * 2 - 1) * hw * 0.8, hw * 0.03, 0, 7); c.fill(); }
        break;
      case 'ice': {
        const ig = c.createLinearGradient(-hl, 0, hl, 0);
        ig.addColorStop(0, '#bfe3ff'); ig.addColorStop(0.5, '#f0f9ff'); ig.addColorStop(1, '#93c5fd');
        c.fillStyle = ig; c.fillRect(-hl * 1.1, -hw * 1.1, hl * 2.2, hw * 2.2);
        c.strokeStyle = '#3b82f6'; c.lineWidth = hw * 0.09; c.lineCap = 'round';
        for (let k = 0; k < 5; k++) {
          const x = -hl * 0.7 + k * hl * 0.35, y = (k & 1 ? 0.25 : -0.2) * hw, R = hw * 0.36;
          c.beginPath(); for (let a = 0; a < 3; a++) { const an = a * Math.PI / 3; c.moveTo(x - Math.cos(an) * R, y - Math.sin(an) * R); c.lineTo(x + Math.cos(an) * R, y + Math.sin(an) * R); } c.stroke();
        }
        c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = hw * 0.06;
        c.beginPath(); c.moveTo(-hl * 0.9, hw * 0.72); c.lineTo(hl * 0.8, hw * 0.72); c.moveTo(-hl * 0.85, -hw * 0.72); c.lineTo(hl * 0.6, -hw * 0.72); c.stroke();
        break;
      }
    }
  }
  function star5(c, x, y, R) {
    c.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i & 1 ? R * 0.45 : R; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath(); c.fill();
  }
  function boardTop(c, X, Y, L, id, t, opt) {
    opt = opt || {};
    let B = BOARD_FALLBACK;
    try { if (VR.Chars && VR.Chars.board) B = Object.assign({}, BOARD_FALLBACK, VR.Chars.board(id)); } catch (e) { /* Standard */ }
    const hl = L / 2, hw = L * 0.16, tilt = opt.tilt == null ? -0.32 : opt.tilt, squash = 0.5;
    const hov = opt.still ? 0 : Math.sin(t * 2.6) * L * 0.025;
    const thick = Math.max(2, L * 0.055);
    c.save();
    c.lineJoin = 'round';
    // Schatten + Schwebeglühen am Boden
    const gy = Y + L * 0.2;
    if (!opt.noShadow) {
      const sg = c.createRadialGradient(X, gy, 1, X, gy, hl * 0.95);
      sg.addColorStop(0, hexA(B.glow, 0.55)); sg.addColorStop(0.55, hexA(B.glow, 0.18)); sg.addColorStop(1, hexA(B.glow, 0));
      c.fillStyle = sg; c.beginPath(); c.ellipse(X, gy, hl * 0.95, hl * 0.2, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(10,6,34,0.28)'; c.beginPath(); c.ellipse(X, gy, hl * 0.62, hl * 0.09, 0, 0, 7); c.fill();
    }
    const base = (dy) => { c.translate(X, Y - hov + dy); c.scale(1, squash); c.rotate(tilt); };
    // Düsen-Lichtkegel unter dem Brett
    if (!opt.noShadow) for (const fx of [-0.5, 0.5]) {
      const px = fx * hl * 0.9, sx = X + px * Math.cos(tilt), sy = Y - hov + thick + px * Math.sin(tilt) * squash;
      const ey = sy + (gy - sy) * 0.7, cg = c.createLinearGradient(0, sy, 0, ey);
      cg.addColorStop(0, hexA(B.glow, 0.8)); cg.addColorStop(0.35, hexA(B.glow, 0.3)); cg.addColorStop(1, hexA(B.glow, 0));
      c.fillStyle = cg; c.beginPath(); c.moveTo(sx - hw * 0.3, sy); c.lineTo(sx + hw * 0.3, sy); c.lineTo(sx + hw * 0.08, ey); c.lineTo(sx - hw * 0.08, ey); c.closePath(); c.fill();
    }
    // Leuchtspur hinter dem Heck
    if (!opt.noTrail) {
      c.save(); base(0);
      for (let i = 0; i < 9; i++) {
        const ph = ((t * 1.3 + i * 0.618) % 1), a = 1 - ph;
        c.fillStyle = hexA(i % 3 ? B.glow : '#ffffff', a * 0.9);
        const x = -hl - ph * hl * 0.9, y = ((i * 0.37) % 1 - 0.5) * hw * 1.4 * (0.5 + ph);
        c.beginPath(); c.arc(x, y, hw * 0.14 * (1 - ph * 0.5), 0, 7); c.fill();
      }
      c.restore();
    }
    // Brettkante (Dicke): gestapelte Kopien in Randfarbe
    for (let k = thick; k > 0; k -= 1) {
      c.save(); base(k); deckPath(c, hl, hw); c.fillStyle = U.shade(B.rim, k > thick * 0.5 ? -0.35 : -0.1); c.fill(); c.restore();
    }
    // Leuchtstreifen an der Kante
    c.save(); base(thick * 0.55); deckPath(c, hl, hw); c.strokeStyle = hexA(B.glow, 0.85); c.lineWidth = Math.max(1, L * 0.012) / squash; c.stroke(); c.restore();
    // Oberseite
    c.save(); base(0);
    deckPath(c, hl, hw); c.fillStyle = B.deck; c.fill();
    c.save(); deckPath(c, hl, hw); c.clip(); deckPattern(c, B, hl, hw, t);
    // Glanz
    const gl = c.createLinearGradient(0, -hw, 0, hw);
    gl.addColorStop(0, 'rgba(255,255,255,0.38)'); gl.addColorStop(0.35, 'rgba(255,255,255,0.05)'); gl.addColorStop(1, 'rgba(0,0,0,0.18)');
    c.fillStyle = gl; c.fillRect(-hl * 1.2, -hw * 1.2, hl * 2.4, hw * 2.4);
    c.restore();
    deckPath(c, hl, hw); c.strokeStyle = B.rim; c.lineWidth = Math.max(1.2, L * 0.022); c.stroke();
    c.restore();
    c.restore();
  }
  function hexA(hex, a) {
    let h = String(hex || '#ffffff').replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function smallCanvas(w, h, draw) {
    const cv = document.createElement('canvas'), d = 2; cv.width = w * d; cv.height = h * d;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const c = cv.getContext('2d'); c.scale(d, d); draw(c); return cv;
  }
  const myLook = () => ({ char: profile.char, skin: profile.skin, board: profile.board });

  // Eine UI-Animationsschleife für alle sichtbaren Figuren-Leinwände
  const anims = { hero: { st: 'idle', until: 0 }, shop: { st: 'idle', until: 0 } };
  function uiFrame(ts) {
    requestAnimationFrame(uiFrame);
    const t = ts / 1000;
    if (page === 'scrStart' && mode === 'menu') drawHero(t);
    if (page === 'scrShop' && mode === 'menu') drawShopStage(t);
    if (page === 'scrMap' && mode === 'menu') drawMapMarker(t);
    if (mode === 'run' && !$('scrFail').classList.contains('hidden')) drawFail(t);
    if (mode === 'run' && hudState.boardsVisible) drawBoardBtn(t);
  }
  requestAnimationFrame(uiFrame);

  function animState(a, t) {
    if (a.until > t) return a.st;
    // ab und zu winken, sonst ruhig stehen
    return (t % 7) < 1.6 ? 'wave' : 'idle';
  }
  function drawHero(t) {
    const { c, W, H } = sizeCanvas($('heroCv'));
    c.clearRect(0, 0, W, H);
    const s = Math.min(H / 2.25, W / 1.5);
    // Bühne: weicher Lichtkreis
    const g = c.createRadialGradient(W / 2, H * 0.93, 4, W / 2, H * 0.93, s * 1.1);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.ellipse(W / 2, H * 0.93, s * 1.1, s * 0.28, 0, 0, Math.PI * 2); c.fill();
    drawFig(c, W / 2, H * 0.93, s, myLook(), { t, state: animState(anims.hero, t) });
  }
  $('heroCv').addEventListener('click', () => {
    anims.hero = { st: 'cheer', until: performance.now() / 1000 + 1.4 }; AU.sfx('pop');
  });

  // =====================================================================
  // Start
  // =====================================================================
  // Multiplikator-Pille: Flammen-Abzeichen + „×N“ statt eines rosa „✖“ (sah aus wie „falsch“/„schließen“)
  function multPill(pill, valEl) {
    if (!pill) return;
    const ico = pill.querySelector('i');
    if (ico && !ico.dataset.fixed) {
      ico.dataset.fixed = '1'; ico.textContent = '🔥';
      ico.style.background = 'radial-gradient(circle at 40% 30%, #ff8fbf, #e0336f 58%, #9b1747)';
      ico.style.fontSize = '15px';
    }
    pill.setAttribute('aria-label', 'Punkte-Multiplikator ×' + profile.mult);
    pill.title = 'Punkte-Multiplikator';
    if (valEl) valEl.textContent = '×' + profile.mult;
  }
  function renderStart() {
    $('sCoins').textContent = fmt(profile.coins);
    $('sStars').textContent = totalStars();
    multPill($('sMultPill'), $('sMult'));
    const n = nextLevel(), d = levelDef(n), w = worldOf(d.world);
    $('sNext').textContent = 'Level ' + n + ' · ' + w.emoji + ' ' + w.name;
    $('heroName').textContent = charById(profile.char).name;
    $('dailyDot').classList.toggle('hidden', !dailyCanClaim());
    $('missionDot').classList.toggle('hidden', !profile.missions.active.some(m => missionDone(m)));
  }
  $('btnPlay').onclick = () => { AU.unlock(); AU.sfx('click'); showPage('scrMap'); };
  $('btnShop').onclick = () => { AU.sfx('click'); showPage('scrShop'); };
  $('btnMissions').onclick = () => { AU.sfx('click'); showPage('scrMissions'); };
  $('sMultPill').addEventListener('click', () => $('btnMissions').click());   // kein Inline-onclick (Chrome-Erweiterung erlaubt das nicht)
  if (VR.noTouch && $('hBoardHint')) $('hBoardHint').textContent = 'Leertaste';   // am PC: Brett per Leertaste
  $('btnDaily').onclick = () => { AU.sfx('click'); openDaily(); };
  $('btnStats').onclick = () => { AU.sfx('click'); showPage('scrStats'); };
  $('btnWords').onclick = () => { AU.sfx('click'); showPage('scrWords'); };
  $('btnCustom').onclick = () => { AU.sfx('click'); showPage('scrCustom'); };
  $('btnSettings').onclick = () => { AU.sfx('click'); showPage('scrSettings'); };

  // =====================================================================
  // Weltkarte
  // =====================================================================
  const NODE_GAP = 92;
  let mapBuilt = false, mapNodes = [], markerCv = null, markerNode = 0;
  function nodeX(i) { return 50 + Math.sin(i * 0.95 + 0.4) * 27; }   // Prozent der Breite
  function buildMap() {
    const inner = $('mapInner'); inner.innerHTML = '';
    mapNodes = [];
    const groups = (VR.Levels && VR.Levels.WORLDS) || [{ id: 'track', from: 1, to: 100 }];
    let gi = 0;
    for (const g of groups) {
      const w = worldOf(g.id), P = Object.assign({}, FALLBACK_PAL, w.palette || {});
      const sec = el('div', 'world-sec');
      sec.style.setProperty('--sky0', P.sky[0]); sec.style.setProperty('--sky1', P.sky[1]); sec.style.setProperty('--sky2', P.sky[2]);
      sec.style.setProperty('--ground', P.ground); sec.style.setProperty('--ui', P.ui || P.accent); sec.style.setProperty('--dark', P.dark || '#222');
      const head = el('div', 'world-head');
      head.append(el('span', 'wh-emoji', w.emoji), el('div', 'wh-txt'));
      head.children[1].append(el('small', null, 'Welt ' + (gi + 1)), el('b', null, w.name));
      const ws = el('div', 'wh-stars'); ws.dataset.from = g.from; ws.dataset.to = g.to; head.append(ws);
      sec.append(head);
      const wm = el('div', 'world-watermark', w.emoji); sec.append(wm);
      const count = g.to - g.from + 1, H = count * NODE_GAP + 40;
      const field = el('div', 'world-field'); field.style.height = H + 'px';
      // Weg als SVG
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 ' + H); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('path-svg');
      let dPath = '';
      for (let k = 0; k < count; k++) {
        const n = g.from + k, x = nodeX(n), y = 50 + k * NODE_GAP;
        if (k === 0) dPath += 'M ' + x + ' ' + (y - 60);
        const px = nodeX(n - 1), py = y - NODE_GAP;
        dPath += k === 0 ? ' L ' + x + ' ' + y : ' C ' + px + ' ' + (py + NODE_GAP * 0.5) + ' ' + x + ' ' + (y - NODE_GAP * 0.5) + ' ' + x + ' ' + y;
      }
      const last = g.to, lx = nodeX(last + 1);
      dPath += ' C ' + nodeX(last) + ' ' + (50 + (count - 1) * NODE_GAP + NODE_GAP * 0.5) + ' ' + lx + ' ' + (H - 10) + ' ' + lx + ' ' + (H + 30);
      for (const cls of ['path-shadow', 'path-main', 'path-dash']) {
        const p = document.createElementNS(svgNS, 'path'); p.setAttribute('d', dPath); p.setAttribute('class', cls);
        p.setAttribute('vector-effect', 'non-scaling-stroke'); svg.append(p);
      }
      field.append(svg);
      for (let k = 0; k < count; k++) {
        const n = g.from + k, def = levelDef(n);
        const b = el('button', 'node' + (def.boss ? ' boss' : ''));
        b.style.left = nodeX(n) + '%'; b.style.top = (50 + k * NODE_GAP) + 'px';
        b.innerHTML = '<span class="n"></span><span class="st"><i></i><i></i><i></i></span>';
        b.querySelector('.n').textContent = n;
        if (def.boss) b.append(el('span', 'crown', '👑'));
        b.onclick = () => onNode(n);
        field.append(b);
        mapNodes[n] = b;
      }
      sec.append(field);
      inner.append(sec);
      gi++;
    }
    // Ende der Karte
    const end = el('div', 'map-end'); end.append(el('div', 'trophy', '🏆'), el('b', null, 'Alle 100 Level!'), el('span', null, 'Schaffst du überall 3 Sterne?'));
    inner.append(end);
    markerCv = el('canvas', 'marker');
    inner.append(markerCv);
    mapBuilt = true;
  }
  function renderMap() {
    if (!mapBuilt) buildMap();
    $('mStars').textContent = totalStars(); $('mCoins').textContent = fmt(profile.coins);
    const cur = nextLevel();
    for (let n = 1; n <= 100; n++) {
      const b = mapNodes[n]; if (!b) continue;
      const st = levelStars(n), open = levelOpen(n);
      b.classList.toggle('done', st > 0); b.classList.toggle('locked', !open); b.classList.toggle('current', n === cur && open);
      b.querySelector('.n').textContent = open ? n : '🔒';
      [...b.querySelectorAll('.st i')].forEach((i, k) => i.classList.toggle('on', k < st));
    }
    document.querySelectorAll('.wh-stars').forEach(ws => {
      let s = 0; const a = +ws.dataset.from, z = +ws.dataset.to;
      for (let n = a; n <= z; n++) s += levelStars(n);
      ws.textContent = '⭐ ' + s + '/' + (z - a + 1) * 3;
    });
    markerNode = cur;
    placeMarker();
    requestAnimationFrame(() => {
      const b = mapNodes[cur]; if (!b) return;
      const sc = $('mapScroll'), r = b.getBoundingClientRect(), rs = sc.getBoundingClientRect();
      sc.scrollTop += r.top - rs.top - rs.height * 0.45;
    });
    AU.music(levelDef(cur).world);
  }
  function placeMarker() {
    const b = mapNodes[markerNode]; if (!b || !markerCv) return;
    const inner = $('mapInner'), rb = b.getBoundingClientRect(), ri = inner.getBoundingClientRect();
    const right = nodeX(markerNode) < 55, bw = rb.width / 2;
    markerCv.style.left = (rb.left - ri.left + bw + (right ? bw + 2 : -bw - 70)) + 'px';
    markerCv.style.top = (rb.top - ri.top + rb.height / 2 - 66) + 'px';
  }
  function drawMapMarker(t) {
    if (!markerCv) return;
    const { c, W, H } = sizeCanvas(markerCv);
    c.clearRect(0, 0, W, H);
    drawFig(c, W / 2, H - 4, H / 2.15, myLook(), { t, state: (t % 5) < 1.2 ? 'wave' : 'idle' });
  }
  window.addEventListener('resize', () => { if (page === 'scrMap') placeMarker(); });
  function onNode(n) {
    AU.unlock();
    if (!levelOpen(n)) { AU.sfx('wrong'); gToast('🔒 Schaffe erst Level ' + (n - 1) + '!', 'info'); return; }
    AU.sfx('click');
    openLevelCard(n);
  }

  // =====================================================================
  // Level-Startkarte
  // =====================================================================
  let cardLevel = 1;
  function segButtons(box, current, onPick) {
    box.innerHTML = '';
    for (const d of DIRS) {
      const b = el('button', d.id === current ? 'on' : '', d.label);
      b.onclick = () => { AU.sfx('click'); onPick(d.id); };
      box.append(b);
    }
  }
  function unitChips(box, onChange) {
    box.innerHTML = '';
    for (const u of allUnits()) {
      const b = el('button', 'chip' + (settings.units.includes(u.id) ? ' on' : ''));
      const known = u.words.filter(w => lvl(w) === 3).length;
      const pct = u.words.length ? Math.round(known / u.words.length * 100) : 0;
      b.append(el('span', 'chip-name', u.name), el('small', null, u.words.length + ' Wörter · ' + pct + ' % sicher'));
      const bar = el('div', 'bar'); const i = el('i'); i.style.width = pct + '%'; bar.append(i); b.append(bar);
      b.onclick = () => {
        AU.sfx('click');
        settings.units = settings.units.includes(u.id) ? settings.units.filter(x => x !== u.id) : settings.units.concat(u.id);
        saveSettings(); onChange();
      };
      box.append(b);
    }
  }
  function poolInfo(pool) {
    const now = Date.now(); let due = 0, fresh = 0;
    for (const w of pool) {
      const st = stats[w.key];
      if (!st || (!(st.r || 0) && !(st.w || 0))) { fresh++; continue; }
      const dd = Math.min(st.de ? st.de.due : 0, st.en ? st.en.due : 0);
      if (dd <= now) due++;
    }
    return { due, fresh };
  }
  function openLevelCard(n) {
    cardLevel = n;
    const d = levelDef(n), w = worldOf(d.world), P = Object.assign({}, FALLBACK_PAL, w.palette || {});
    const ban = $('lvBanner');
    ban.style.setProperty('--sky0', P.sky[0]); ban.style.setProperty('--sky1', P.sky[1]); ban.style.setProperty('--ui', P.ui || P.accent);
    $('lvWorld').textContent = w.emoji + ' ' + w.name;
    $('lvNum').textContent = (d.boss ? '👑 Boss-Level ' : 'Level ') + n;
    $('lvName').textContent = d.name || '';
    const st = levelStars(n);
    $('lvStars').innerHTML = '<i></i><i></i><i></i>';
    [...$('lvStars').children].forEach((i, k) => i.classList.toggle('on', k < st));
    $('lvTwist').textContent = d.twist || '';
    $('lvTwist').classList.toggle('hidden', !d.twist);
    $('lvGates').textContent = d.gates || '–';
    const mi = miniInfo(d.miniGame);
    $('lvMiniIco').textContent = mi.icon; $('lvMini').textContent = 'Bonus: ' + mi.name;
    const best = profile.levels[n] && profile.levels[n].best;
    $('lvGoal').innerHTML = '';
    if (st >= 3) $('lvGoal').append(el('span', null, '🏆 Alle Sterne! Bestwert: ' + fmt(best || 0) + ' Punkte'));
    else {
      const g = el('span');
      g.innerHTML = '<b>⭐⭐⭐</b> = mind. 90 % richtig und höchstens 1 Zusammenstoß';
      $('lvGoal').append(g);
    }
    renderLevelOpts();
    openModal('scrLevel');
    prebuild(n);
  }
  // Strecke + Welt-Texturen schon bauen, während die Startkarte offen ist (kein Ruckler beim Losrennen)
  let preBuilt = null;
  function prebuild(n) {
    setTimeout(() => {
      if (cardLevel !== n || $('scrLevel').classList.contains('hidden')) return;
      try {
        const d = levelDef(n);
        if (!(preBuilt && preBuilt.n === n) && VR.Levels && VR.Levels.build) { const b = VR.Levels.build(d); preBuilt = { n, objects: b.objects, length: b.length }; }
        if (VR.WorldRender && VR.WorldRender.prepare && VR.Worlds && VR.Worlds.byId) VR.WorldRender.prepare(VR.Worlds.byId(d.world));
      } catch (e) { preBuilt = null; }
    }, 450);
  }
  function renderLevelOpts() {
    segButtons($('lvDir'), settings.dir, id => { settings.dir = id; saveSettings(); renderLevelOpts(); });
    unitChips($('lvUnits'), renderLevelOpts);
    const pool = wordsOf(settings.units), pi = poolInfo(pool);
    // Zahl immer auf die Auswahl bezogen – nie „55 neue Wörter“ neben „5 Tore“ (das wirkt, als kämen alle heute dran)
    $('lvLearn').textContent = pi.due ? pi.due : pool.length;
    $('lvLearnLbl').textContent = pi.due ? 'Wörter zum Wiederholen'
      : pi.fresh === pool.length ? 'Wörter zum Entdecken'
      : pi.fresh ? 'Wörter in deiner Auswahl'
      : 'Wörter – alle sitzen!';
    $('btnGo').disabled = pool.length < 3;
    $('btnGo').textContent = pool.length < 3 ? 'Bitte Units wählen' : 'Los geht’s!';
  }
  $('lvAll').onclick = e => { e.preventDefault(); settings.units = allUnits().map(u => u.id); saveSettings(); renderLevelOpts(); };
  $('lvNone').onclick = e => { e.preventDefault(); settings.units = []; saveSettings(); renderLevelOpts(); };
  $('btnGo').onclick = () => { AU.unlock(); AU.sfx('click'); startLevel(cardLevel); };

  // =====================================================================
  // Lauf
  // =====================================================================
  let run = null;
  function startLevel(n, pool) {
    pool = pool || wordsOf(settings.units);
    if (pool.length < 3) { gToast('Bitte mindestens eine Unit auswählen (mind. 3 Wörter).', 'bad'); return; }
    const def0 = levelDef(n);
    const def = preBuilt && preBuilt.n === n ? Object.assign({}, def0, { objects: preBuilt.objects, length: preBuilt.length }) : def0;
    const quiz = new VR.Quiz({ pool, dir: settings.dir, stats, allWords: allWords() });
    run = { n, def, quiz, pool, revived: false, coins: 0, ended: false, failRes: null, lastHud: null, boardTipShown: false };
    closeModals();
    for (const p of PAGES) $(p).classList.add('hidden');
    page = null; mode = 'run';
    $('mini').classList.add('hidden'); $('miniUi').classList.add('hidden');
    resetHud(def);
    $('hud').classList.remove('hidden');
    engMode = 'run';
    eng.startLevel(def, { quiz, profile, revive: false });
    gateTicks();
    AU.music(def.world);
  }
  function pauseRun() {
    // nur während des Laufens pausieren – nicht beim Sturz ('dying'), sonst öffnet sich danach das Fail-Fenster über der Pause
    if (mode !== 'run' || (eng.state !== 'run' && eng.state !== 'finishing')) return;
    if (!$('scrPause').classList.contains('hidden')) return;
    eng.pause(); AU.sfx('click');
    const h = run && run.lastHud;
    $('pauseInfo').textContent = h ? 'Level ' + run.n + ' · ' + Math.round(h.progress * 100) + ' % geschafft · 🪙 ' + h.coins : '';
    pauseSwitches();
    openModal('scrPause');
  }
  function resumeRun() { closeModal('scrPause'); eng.resume(); }
  function pauseSwitches() {
    $('btnPSound').textContent = settings.sound ? '🔊 Ton an' : '🔇 Ton aus';
    $('btnPMusic').textContent = settings.music ? '🎵 Musik an' : '🎵 Musik aus';
    $('btnPSound').classList.toggle('off', !settings.sound); $('btnPMusic').classList.toggle('off', !settings.music);
  }
  function abandonRun() {   // Lauf abbrechen: gesammelte Münzen behalten
    if (!run || run.ended) return;
    run.ended = true;
    const c = run.failRes ? run.failRes.coins : (run.lastHud ? run.lastHud.coins : 0);
    if (run.failRes) logRun(run.failRes, 0);
    else {   // über das Pause-Menü beendet: Antworten stehen schon im Lernstand → auch in der Statistik zählen
      let r = null;
      try { if (typeof eng._result === 'function') r = eng._result(0); } catch (e) { r = null; }
      const h = run.lastHud || {};
      if (!r) r = { levelNum: run.n, score: h.score | 0, coins: h.coins | 0, correct: eng.correct | 0, wrong: eng.wrong | 0, timeSec: eng.runT || 0, maxCombo: eng.maxCombo | 0, crashes: eng.crashes | 0 };
      if ((r.correct | 0) + (r.wrong | 0) > 0) logRun(r, 0);
    }
    profile.coins += c | 0; saveProfile(true);
  }
  $('btnPause').onclick = () => pauseRun();
  $('btnResume').onclick = () => { AU.sfx('click'); resumeRun(); };
  $('btnRestart').onclick = () => { AU.sfx('click'); abandonRun(); eng.stop(); startLevel(run.n, run.pool); };
  $('btnQuit').onclick = () => { AU.sfx('click'); abandonRun(); eng.stop(); engMode = 'off'; showPage('scrMap'); };
  $('btnPSound').onclick = () => { settings.sound = !settings.sound; AU.apply(); saveSettings(); pauseSwitches(); };
  $('btnPMusic').onclick = () => { settings.music = !settings.music; AU.apply(); saveSettings(); pauseSwitches(); };
  $('hBoard').addEventListener('click', () => eng.cmd && eng.cmd('board'));

  // ---------------- HUD ----------------
  const hudState = { hearts: -1, maxShown: 0, coins: -1, score: -1, mult: -1, combo: -1, prog: -1, boards: -1, boardsVisible: false, items: '', label: '' };
  function resetHud(def) {
    for (const k in hudState) hudState[k] = typeof hudState[k] === 'string' ? '' : -1;
    hudState.boardsVisible = false;
    $('hItems').innerHTML = ''; itemEls = {};
    $('toasts').innerHTML = '';
    $('prompt').classList.add('hidden');
    $('hCombo').classList.add('hidden');
    $('hBoard').classList.add('hidden');
    const w = worldOf(def.world);
    $('hLevel').textContent = 'Level ' + def.num + ' · ' + w.emoji + ' ' + w.name;
    $('hProg').style.width = '0%'; $('hRunner').style.left = '0%';
    $('hGates').textContent = 'Tore 0/' + (def.gates || 0);
    $('hGateTicks').innerHTML = '';
  }
  function gateTicks() {
    const box = $('hGateTicks'); box.innerHTML = '';
    try {
      const L = eng.length || 1;
      for (const o of eng.objs || []) if (o.type === 'gate') { const t = el('i'); t.style.left = (o.wz / L * 100) + '%'; box.append(t); }
    } catch (e) { /* nur Deko */ }
  }
  function bump(e) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
  let itemEls = {};
  function onHud(h) {
    if (!run) return;
    run.lastHud = h;
    // Herzen
    const maxShown = Math.max(3, h.hearts);
    if (h.hearts !== hudState.hearts || maxShown !== hudState.maxShown) {
      const box = $('hHearts');
      if (box.children.length !== maxShown) { box.innerHTML = ''; for (let i = 0; i < maxShown; i++) box.append(el('i', 'heart')); }
      [...box.children].forEach((e, i) => e.classList.toggle('on', i < h.hearts));
      if (hudState.hearts >= 0 && h.hearts < hudState.hearts) { const lost = box.children[h.hearts]; if (lost) bump(lost); box.classList.remove('hurt'); void box.offsetWidth; box.classList.add('hurt'); }
      if (hudState.hearts >= 0 && h.hearts > hudState.hearts) bump(box.children[h.hearts - 1]);
      hudState.hearts = h.hearts; hudState.maxShown = maxShown;
    }
    if (h.coins !== hudState.coins) { $('hCoins').textContent = fmt(h.coins); if (hudState.coins >= 0) bump($('hCoins').parentNode); hudState.coins = h.coins; }
    if (h.score !== hudState.score) { $('hScore').textContent = fmt(h.score); hudState.score = h.score; }
    if (h.mult !== hudState.mult) { $('hMult').textContent = '×' + h.mult; $('hMult').classList.toggle('hidden', !(h.mult > 1)); hudState.mult = h.mult; }
    const pr = Math.round(h.progress * 1000) / 10;
    if (pr !== hudState.prog) { $('hProg').style.width = pr + '%'; $('hRunner').style.left = pr + '%'; hudState.prog = pr; }
    const lab = '🚪 ' + (h.gates || 0) + '/' + (h.totalGates || 0);
    if (lab !== hudState.label) { $('hGates').textContent = lab; hudState.label = lab; }
    // Combo
    if (h.combo !== hudState.combo) {
      const cb = $('hCombo');
      if (h.combo >= 2) {
        cb.classList.remove('hidden'); $('hComboN').textContent = h.combo;
        const cf = h.comboMult || Math.min(5, 1 + Math.floor(h.combo / 3));
        $('hComboX').textContent = '×' + cf;
        cb.classList.toggle('hot', cf >= 3); bump(cb);
      } else cb.classList.add('hidden');
      hudState.combo = h.combo;
    }
    // Brett-Vorrat
    const boardActive = (h.items || []).some(i => i.kind === 'board');
    const showB = h.boards > 0 && !boardActive;
    if (showB !== hudState.boardsVisible || h.boards !== hudState.boards) {
      $('hBoard').classList.toggle('hidden', !showB);
      $('hBoardN').textContent = '×' + h.boards;
      if (hudState.boards >= 0 && h.boards > hudState.boards) bump($('hBoard'));
      hudState.boardsVisible = showB; hudState.boards = h.boards;
      if (showB && !run.boardTipShown && (profile.tips | 0) < 4 && eng.state === 'run') {
        run.boardTipShown = true; profile.tips = (profile.tips | 0) + 1; saveProfile();
        setTimeout(() => { if (mode === 'run') onToast('Tipp: Doppelt tippen!', 'Dann fährst du 30 s auf deinem Schwebebrett.', 'info'); }, 2500);
      }
      saveProfile();
    }
    renderItems(h.items || []);
  }
  function renderItems(items) {
    const box = $('hItems'), seen = {};
    for (const it of items) {
      seen[it.kind] = 1;
      let e = itemEls[it.kind];
      if (!e) {
        e = itemEls[it.kind] = el('div', 'item-ring');
        e.cv = el('canvas'); e.cv.width = 112; e.cv.height = 112; e.append(e.cv);
        e.lbl = el('b'); e.append(e.lbl);
        box.append(e); bump(e);
      }
      const frac = it.total > 0 ? U.clamp(it.left / it.total, 0, 1) : 1;
      const key = Math.round(frac * 60) + '|' + Math.ceil(it.left);
      if (e.key === key) continue;
      e.key = key;
      const c = e.cv.getContext('2d'); c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 56, 56);
      const col = (VR.ObjRender && VR.ObjRender.ITEM_COLORS && VR.ObjRender.ITEM_COLORS[it.kind]) || '#fde047';
      c.beginPath(); c.arc(28, 28, 25, 0, Math.PI * 2); c.fillStyle = 'rgba(16,12,44,0.72)'; c.fill();
      c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.arc(28, 28, 23, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = frac < 0.25 && it.total > 2 ? '#ff5d5d' : col; c.lineCap = 'round';
      c.beginPath(); c.arc(28, 28, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); c.stroke();
      itemIcon(c, 28, 28, 34, it.kind);
      e.lbl.textContent = it.kind === 'shield' ? '' : it.kind === 'joker' ? '×' + it.left : Math.ceil(it.left) + ' s';
      e.classList.toggle('ending', frac < 0.25 && it.total > 2);
    }
    for (const k in itemEls) if (!seen[k]) { itemEls[k].remove(); delete itemEls[k]; }
  }
  function drawBoardBtn(t) {
    const cv = $('hBoardCv'), c = cv.getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 60, 40);
    boardTop(c, 30, 17 + Math.sin(t * 3) * 1.5, 46, profile.board, t, { still: true, noTrail: true });
  }

  // ---------------- Prompt & Toasts ----------------
  function onPrompt(text, dir, q) {
    const e = $('prompt');
    if (!text) { e.classList.add('hidden'); return; }
    $('promptLabel').textContent = dir === 'de-en' ? 'Was heißt auf Englisch …' : 'Was heißt auf Deutsch …';
    $('promptWord').textContent = text;
    const tag = $('promptTag');
    let tg = '';
    if (q && q.isNew) tg = '✨ Neues Wort';
    else if (q && q.box === 1) tg = '🔁 Nochmal üben';
    else if (q && q.box >= 4) tg = '💪 Profi-Frage';
    tag.textContent = tg; tag.classList.toggle('hidden', !tg);
    tag.className = 'prompt-tag' + (tg ? '' : ' hidden') + (q && q.isNew ? ' new' : q && q.box === 1 ? ' again' : ' pro');
    $('promptSay').classList.toggle('hidden', dir !== 'en-de');
    $('promptSay').onclick = () => speak(text);
    e.classList.toggle('long', text.length > 22);
    e.classList.remove('hidden', 'pop'); void e.offsetWidth; e.classList.add('pop');
    // Antwort-Tafeln der Engine bleiben unter der Fragekarte (wichtig auf kurzen Bildschirmen)
    let top = 0; for (let n = e; n; n = n.offsetParent) top += n.offsetTop;
    eng.safeTop = top + e.offsetHeight + 8;
    if (dir === 'en-de') speak(text);
  }
  function onToast(text, sub, kind) {
    const box = $('toasts');
    const t = el('div', 'toast ' + (kind || 'info'));
    t.append(el('b', null, text)); if (sub) t.append(el('small', null, sub));
    box.prepend(t);
    while (box.children.length > 1) box.lastChild.remove();
    const ms = kind === 'bad' ? 2300 : kind === 'item' ? 1900 : 1500;
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
  }

  // ---------------- Ereignisse → Missionen ----------------
  function onEvent(name, data) {
    if (name === 'board') saveProfile();
    missionEvent(name, 1);
  }

  // ---------------- Level geschafft ----------------
  function logRun(r, stars) {
    history.push({ d: Date.now(), score: r.score | 0, right: r.correct | 0, wrong: r.wrong | 0, level: r.levelNum, coins: r.coins | 0,
      secs: Math.round(r.timeSec || 0), combo: r.maxCombo | 0, world: run ? run.def.world : '', stars: stars | 0, crashes: r.crashes | 0 });
    if (history.length > 400) history = history.slice(-400);
    LS.set('history', history);
  }
  function onLevelDone(r) {
    if (!run || run.ended) return;
    run.ended = true; run.result = r;
    const n = run.n, prev = profile.levels[n] || { stars: 0, best: 0 };
    const isRecord = r.score > (prev.best | 0) && prev.best > 0;
    profile.levels[n] = { stars: Math.max(prev.stars | 0, r.stars | 0), best: Math.max(prev.best | 0, r.score | 0) };
    profile.coins += r.coins | 0;
    profile.best = Math.max(profile.best | 0, r.score | 0);
    logRun(r, r.stars);
    missionEvent('level', 1);
    if (r.stars >= 3) missionEvent('star3', 1);
    if (!r.crashes) missionEvent('nocrash', 1);
    missionEvent('combo', r.maxCombo | 0, true);
    saveProfile(true); saveStats();
    $('prompt').classList.add('hidden');
    setTimeout(() => showDone(r, isRecord, prev.stars | 0), 250);
  }
  function coinVal(n) { const s = el('span', 'coin-val'); s.append(el('i', 'coin-ico'), document.createTextNode(fmt(n | 0))); return s; }
  function kpiBox(box, list) {
    box.innerHTML = '';
    for (const [v, l, cls] of list) { const d = el('div', cls || ''); const b = el('b'); if (v instanceof Node) b.append(v); else b.textContent = v; d.append(b, el('span', null, l)); box.append(d); }
  }
  function mistakeList(box, words) {
    box.innerHTML = '';
    const seen = new Set();
    for (const w of words) {
      if (!w || seen.has(w.key || w.en)) continue; seen.add(w.key || w.en);
      const d = el('div', 'mistake');
      d.append(el('b', null, w.en), el('span', null, shortDe(w.de)));
      const sb = el('button', 'say', '🔈'); sb.onclick = () => { AU.unlock(); speak(w.en); }; d.append(sb);
      box.append(d);
    }
    return seen.size;
  }
  function showDone(r, isRecord, prevStars) {
    if (mode !== 'run') return;
    $('doneTitle').textContent = (run.def.boss ? '👑 Boss-Level ' : 'Level ') + run.n + ' geschafft!';
    const stars = [...$('doneStars').children];
    stars.forEach(s => s.className = '');
    $('doneRecord').classList.toggle('hidden', !isRecord);
    const tot = (r.correct | 0) + (r.wrong | 0);
    const pct = tot ? Math.round(r.correct / tot * 100) : 100;
    // Warum fehlt ein Stern? (gleiche Schwellen wie engine.js: 2★ ≥ 70 %, 3★ ≥ 90 % und ≤ 1 Zusammenstoß)
    let why = $('doneWhy');
    if (!why) {
      why = el('div'); why.id = 'doneWhy';
      why.style.cssText = 'margin:0 auto 6px;text-align:center';
      $('doneStars').after(why);
    }
    why.innerHTML = '';
    const rawPct = tot ? r.correct / tot : 1, st = r.stars | 0;
    const chips = [];
    let head = '';
    if (st < 2) { head = 'Für den 2. Stern:'; chips.push(['🎯', 'mind. 70 % richtig', 'du: ' + pct + ' %']); }
    else if (st < 3) {
      head = 'Für den 3. Stern:';
      if (rawPct < 0.9) chips.push(['🎯', 'mind. 90 % richtig', 'du: ' + pct + ' %']);
      if ((r.crashes | 0) > 1) chips.push(['💥', 'höchstens 1 Zusammenstoß', 'du: ' + (r.crashes | 0)]);
    }
    if (chips.length) {
      why.append(el('div', null, head));
      why.firstChild.style.cssText = 'font-size:12px;font-weight:900;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin-bottom:5px';
      const row = el('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;gap:6px';
      for (const [ic, tx, you] of chips) {
        const ch = el('span');
        ch.style.cssText = 'display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:14px;background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1.5px rgba(255,210,63,.35);font-size:13px;font-weight:800;white-space:nowrap';
        const yo = el('b', null, you); yo.style.cssText = 'color:#ffb35c;font-weight:900';
        ch.append(document.createTextNode(ic + ' ' + tx + ' · '), yo);
        row.append(ch);
      }
      why.append(row);
    }
    why.classList.toggle('hidden', !chips.length);
    kpiBox($('doneKpis'), [
      [r.correct + '/' + tot, 'richtig (' + pct + ' %)', 'good'],
      [coinVal(r.coins), 'Münzen'],
      ['🔥 ' + (r.maxCombo | 0), 'beste Combo'],
      [(r.crashes | 0) + '', 'Zusammenstöße', r.crashes > 1 ? 'warn' : ''],
    ]);
    const nm = mistakeList($('doneMistakes'), r.mistakes || []);
    $('doneMistakesWrap').classList.toggle('hidden', !nm);
    renderMissionMini($('doneMissions'));
    const mi = miniInfo(run.def.miniGame);
    const hasMini = !!pickMini(run.def.miniGame);
    $('bonusName').textContent = hasMini ? mi.icon + ' ' + mi.name : (run.n < 100 ? 'Level ' + (run.n + 1) : 'Weltkarte');
    $('btnBonus').querySelector('span').textContent = hasMini ? '🎮 Bonus-Spiel' : (run.n < 100 ? 'Nächstes Level ▶' : '🗺️ Zur Karte');
    openModal('scrDone');
    // Punkte hochzählen
    const sc = $('doneScore'), t0 = performance.now(), target = r.score | 0;
    (function cnt(ts) { const k = Math.min(1, (ts - t0) / 1100); sc.textContent = fmt(target * (1 - Math.pow(1 - k, 3))); if (k < 1 && mode === 'run') requestAnimationFrame(cnt); })(t0);
    // Sterne nacheinander
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        if (i < r.stars) { stars[i].className = 'on' + (i >= prevStars ? ' new' : ''); AU.sfx('star'); }
        else stars[i].className = 'off';
      }, 450 + i * 420);
    }
    setTimeout(() => AU.sfx('level'), 200);
  }
  $('btnBonus').onclick = () => {
    AU.sfx('click');
    if (pickMini(run.def.miniGame)) startMini(run.def.miniGame);
    else afterBonus();
  };
  $('btnDoneAgain').onclick = () => { AU.sfx('click'); eng.stop(); startLevel(run.n, run.pool); };
  $('btnDoneMap').onclick = () => { AU.sfx('click'); eng.stop(); engMode = 'off'; showPage('scrMap'); };

  // ---------------- Keine Herzen ----------------
  function onFail(r) {
    if (!run || run.ended) return;
    run.failRes = r;
    $('prompt').classList.add('hidden');
    setTimeout(() => {
      if (mode !== 'run') return;
      const cost = 50 * run.n;
      $('reviveCost').textContent = run.revived ? 'nur einmal pro Lauf' : 'für ' + fmt(cost) + ' Münzen' + (profile.coins < cost ? ' – du hast zu wenig' : '');
      $('btnRevive').disabled = run.revived || profile.coins < cost;
      const tot = (r.correct | 0) + (r.wrong | 0);
      $('failInfo').textContent = 'Du hast ' + Math.round(eng.length ? (run.lastHud ? run.lastHud.progress : 0) * 100 : 0) + ' % geschafft · ' + (r.correct | 0) + ' von ' + tot + ' Wörtern richtig · Münzen-Konto: 🪙 ' + fmt(profile.coins);
      const nm = mistakeList($('failMistakes'), r.mistakes || []);
      $('failMistakesWrap').classList.toggle('hidden', !nm);
      openModal('scrFail');
    }, 200);
  }
  function drawFail(t) {
    const { c, W, H } = sizeCanvas($('failCv'));
    c.clearRect(0, 0, W, H);
    drawFig(c, W / 2, H - 6, H / 2.2, myLook(), { t, state: 'stumble' });
  }
  $('btnRevive').onclick = () => {
    const cost = 50 * run.n;
    if (run.revived || profile.coins < cost) return;
    profile.coins -= cost; saveProfile(true);
    run.revived = true; run.failRes = null;
    AU.sfx('buy'); closeModal('scrFail'); closeModal('scrPause');
    eng.revive();
  };
  $('btnFailRestart').onclick = () => { AU.sfx('click'); abandonRun(); eng.stop(); startLevel(run.n, run.pool); };
  $('btnFailMap').onclick = () => { AU.sfx('click'); abandonRun(); eng.stop(); engMode = 'off'; showPage('scrMap'); };

  // =====================================================================
  // Mini-Spiel-Host
  // =====================================================================
  let mini = null;
  function pickMini(id) {
    const M = VR.MiniGames || {};
    const ok = g => g && typeof g.create === 'function' && (!g.minWords || (run && run.pool.length >= g.minWords)) && (!g.canPlay || !run || safeCanPlay(g, run.pool));
    const safeCanPlay = (g, pool) => { try { return !!g.canPlay(pool); } catch (e) { return true; } };
    if (ok(M[id])) return M[id];
    const alts = Object.keys(M).filter(k => ok(M[k]));
    if (!alts.length) return null;
    return M[alts[(run ? run.n : 0) % alts.length]];
  }
  function startMini(id) {
    const G = pickMini(id);
    if (!G) { afterBonus(); return; }
    closeModals();
    eng.stop(); engMode = 'off';
    $('hud').classList.add('hidden');
    mode = 'mini';
    const cv = $('mini');
    cv.classList.remove('hidden'); $('miniUi').classList.remove('hidden');
    const ctx = cv.getContext('2d');
    // Dasselbe Quiz wie im Lauf: offene Fehler-Wiederholungen kommen im Bonus zuerst dran,
    // und die Dosierung neuer Wörter gilt für das ganze Level (Tore + Bonus).
    const quiz = run.quiz || new VR.Quiz({ pool: run.pool, dir: settings.dir, stats, allWords: allWords() });
    const M = mini = { G, cv, ctx, inst: null, done: false, raf: 0, last: 0, dpr: 1, res: null, t0: performance.now() };
    const host = {
      canvas: cv, ctx, W: 0, H: 0, quiz, words: run.pool, dir: settings.dir, safeTop: safeTopPx(),
      record(word, ok, dir, info) {
        if (!word) return;
        const d = dir === 'de-en' || dir === 'en-de' ? dir : (settings.dir === 'de-en' || settings.dir === 'en-de' ? settings.dir : 'en-de');
        // info = {chosenKey, hesitant, soft}: Verwechslungen + „wackelig“ ans Lernsystem weiterreichen
        const inf = info && typeof info === 'object' ? { chosenKey: info.chosenKey, hesitant: !!info.hesitant, soft: !!info.soft } : {};
        try { quiz.record({ word, dir: d }, !!ok, inf); } catch (e) { /* ungültiges Wort */ }
        saveStats();
        if (ok) missionEvent('correct', 1);
      },
      speak: en => speak(en),
      sfx: n => AU.sfx(n),
      finish(res) { if (M.done) return; M.done = true; setTimeout(() => endMini(res || {}), 30); },
    };
    M.host = host;
    sizeMini();
    try { M.inst = G.create(host); if (M.inst && M.inst.start) M.inst.start(); }
    catch (e) { console.error('Mini-Spiel ' + G.id, e); endMini({}); return; }
    M.last = performance.now();
    const loop = ts => {
      if (mini !== M || M.done) return;
      M.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (ts - M.last) / 1000)); M.last = ts;
      sizeMini();
      try {
        if (M.inst.update) M.inst.update(dt);
        ctx.setTransform(M.dpr, 0, 0, M.dpr, 0, 0);
        if (M.inst.draw) M.inst.draw(ctx);
      } catch (e) { console.error('Mini-Spiel ' + G.id, e); M.done = true; endMini({}); }
    };
    M.raf = requestAnimationFrame(loop);
    AU.sfx('countdown');
  }
  // Höhe der Statusleiste/Kamera-Aussparung in CSS-Pixeln (getComputedStyle löst env() nicht auf → messen)
  function safeTopPx() {
    try {
      const pr = document.createElement('div');
      pr.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:var(--sat,0px);visibility:hidden;pointer-events:none';
      document.body.append(pr); const h = pr.offsetHeight; pr.remove();
      return h | 0;
    } catch (e) { return 0; }
  }
  function sizeMini() {
    const M = mini; if (!M) return;
    const d = DPR(), W = window.innerWidth, H = window.innerHeight;
    if (M.host.W !== W || M.host.H !== H || M.dpr !== d) {
      M.dpr = d; M.host.W = W; M.host.H = H;
      M.cv.width = Math.round(W * d); M.cv.height = Math.round(H * d);
      M.ctx.setTransform(d, 0, 0, d, 0, 0);
      if (M.inst && M.inst.resize) try { M.inst.resize(W, H); } catch (e) { /* optional */ }
    }
  }
  function miniPt(e) { const r = $('mini').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  const miniCall = (fn, e) => {
    const M = mini; if (!M || M.done || !M.inst || !M.inst[fn]) return;
    e.preventDefault();
    try { M.inst[fn](...miniPt(e)); } catch (err) { console.error('Mini-Spiel ' + fn, err); }
  };
  $('mini').addEventListener('pointerdown', e => { AU.unlock(); try { $('mini').setPointerCapture(e.pointerId); } catch (_) { /* egal */ } miniCall('pointerDown', e); });
  $('mini').addEventListener('pointermove', e => miniCall('pointerMove', e));
  $('mini').addEventListener('pointerup', e => miniCall('pointerUp', e));
  $('mini').addEventListener('pointercancel', e => miniCall('pointerUp', e));
  $('btnSkipMini').onclick = () => {
    const M = mini; if (!M || M.done) return;
    AU.sfx('click');
    ask('Bonus-Spiel überspringen? Dann gibt es keine Bonus-Münzen.', 'Überspringen', () => {
      if (mini !== M || M.done) return;
      M.done = true; M.skipped = true;
      try { M.inst && M.inst.stop && M.inst.stop(); } catch (e) { /* egal */ }
      endMini(null);
    });
  };
  function endMini(res) {
    const M = mini; if (!M) return;
    cancelAnimationFrame(M.raf);
    if (res && M.inst && M.inst.stop) { try { M.inst.stop(); } catch (e) { /* egal */ } }
    mini = null;
    mode = 'menu';   // Bonus vorbei: Zurück-Taste wieder aktiv (page bleibt null, Ergebnisfenster offen)
    if (res && ((res.correct | 0) + (res.wrong | 0)) > 0) {   // Bonus-Antworten zählen in der Statistik mit (eigener Typ 'mini')
      history.push({ d: Date.now(), score: res.score | 0, right: res.correct | 0, wrong: res.wrong | 0, level: run ? run.n : 0,
        coins: Math.max(0, Math.round(res.coins | 0)), secs: Math.round((performance.now() - M.t0) / 1000), combo: 0, world: 'mini', game: M.G.id, stars: 0, crashes: 0 });
      if (history.length > 400) history = history.slice(-400);
      LS.set('history', history);
    }
    $('miniUi').classList.add('hidden');
    // eingefrorenes Mini-Spiel-Endbild nicht hinter der Belohnung stehen lassen → Welt des nächsten Levels läuft im Hintergrund
    $('mini').classList.add('hidden'); setEngineIdle(true);
    const coins = res ? Math.max(0, Math.round(res.coins | 0)) : 0;
    profile.coins += coins;
    if (res) missionEvent('mini', 1);
    saveProfile(true); saveStats();
    $('mdTitle').textContent = res ? 'Bonus geschafft!' : 'Bonus übersprungen';
    $('mdCoins').textContent = '+' + fmt(coins);
    if (res) { $('mdKpis').className = 'kpis three'; kpiBox($('mdKpis'), [[String(res.correct | 0), 'richtig', 'good'], [String(res.wrong | 0), 'falsch'], [fmt(res.score | 0), 'Punkte']]); }
    else $('mdKpis').innerHTML = '';
    afterBonus(true);
    if (res && coins) AU.sfx('finish');
  }
  function afterBonus(fromMini) {
    const nx = Math.min(100, run.n + 1);
    $('mdNext').textContent = run.n >= 100 ? 'Alle Level geschafft!' : 'Level ' + nx + ' · ' + levelDef(nx).name;
    $('btnNextLevel').querySelector('span').textContent = run.n >= 100 ? '🏆 Zur Karte' : 'Nächstes Level ▶';
    if (!fromMini) { $('mdTitle').textContent = 'Super gelaufen!'; $('mdCoins').textContent = '+' + fmt(run.result ? run.result.coins : 0); $('mdKpis').innerHTML = ''; }
    closeModals(); openModal('scrMiniDone');
  }
  $('btnNextLevel').onclick = () => {
    AU.sfx('click');
    const nx = Math.min(100, run.n + 1);
    $('mini').classList.add('hidden');
    showPage('scrMap');
    if (run.n < 100) setTimeout(() => openLevelCard(nx), 350);
  };
  $('btnMdMap').onclick = () => { AU.sfx('click'); $('mini').classList.add('hidden'); showPage('scrMap'); };

  // =====================================================================
  // Missionen
  // =====================================================================
  const MISSIONS = [
    { id: 'jump', t: n => 'Spring ' + n + '-mal', v: [15, 25, 40, 60, 90] },
    { id: 'roll', t: n => 'Roll ' + n + '-mal', v: [10, 18, 28, 40, 60] },
    { id: 'coin', t: n => 'Sammle ' + n + ' Münzen', v: [120, 250, 400, 600, 900] },
    { id: 'correct', t: n => 'Beantworte ' + n + ' Wörter richtig', v: [10, 15, 25, 35, 50] },
    { id: 'roof', t: n => 'Lande ' + n + '-mal auf einem Zugdach', v: [3, 5, 8, 12, 16] },
    { id: 'item', t: n => 'Sammle ' + n + ' Extras ein', v: [3, 5, 8, 11, 15] },
    { id: 'jetpack', t: n => 'Flieg ' + n + '-mal mit dem Raketenrucksack', v: [1, 2, 3, 4, 5], min: 7 },
    { id: 'board', t: n => 'Fahr ' + n + '-mal Schwebebrett', v: [1, 2, 3, 4, 5] },
    { id: 'lane', t: n => 'Wechsle ' + n + '-mal die Spur', v: [40, 80, 120, 170, 220] },
    { id: 'star3', t: n => n === 1 ? 'Schaffe ein Level mit 3 Sternen' : 'Schaffe ' + n + ' Level mit 3 Sternen', v: [1, 1, 2, 2, 3] },
    { id: 'level', t: n => 'Schaffe ' + n + ' Level', v: [2, 3, 4, 5, 6] },
    { id: 'combo', t: n => 'Schaffe eine Combo von ' + n, v: [4, 6, 8, 10, 12], max: true },
    { id: 'mini', t: n => n === 1 ? 'Spiel ein Bonus-Spiel' : 'Spiel ' + n + ' Bonus-Spiele', v: [1, 2, 3, 3, 4] },
    { id: 'nocrash', t: n => n === 1 ? 'Schaffe ein Level ohne Zusammenstoß' : 'Schaffe ' + n + ' Level ohne Zusammenstoß', v: [1, 1, 2, 2, 3] },
  ];
  const MDEF = {}; MISSIONS.forEach(m => { MDEF[m.id] = m; });
  const MICON = { jump: '⬆️', roll: '⬇️', coin: '🪙', correct: '✅', roof: '🚃', item: '🎁', jetpack: '🚀', board: '🛹', lane: '↔️', star3: '⭐', level: '🏁', combo: '🔥', mini: '🎮', nocrash: '🛡️' };
  function newMissionSet() {
    const M = profile.missions, tier = Math.min(4, Math.floor(M.set / 2));
    const r = U.seeded(U.hash('missions' + M.set + ':' + (profile.created || 1)));
    const reached = nextLevel();
    const ids = MISSIONS.filter(m => !m.min || reached >= m.min).map(m => m.id);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    M.active = ids.slice(0, 3).map(id => ({ id, n: MDEF[id].v[tier] }));
    M.prog = {};
  }
  if (!profile.missions.active || !profile.missions.active.length || profile.missions.active.some(m => !MDEF[m.id])) { newMissionSet(); saveProfile(true); }
  const missionDone = m => (profile.missions.prog[m.id] | 0) >= m.n;
  const missionText = m => MDEF[m.id].t(m.n);
  const setReward = () => 150 + 50 * Math.min(10, profile.missions.set);
  function missionEvent(ev, amount, isMax) {
    const M = profile.missions;
    const m = M.active.find(x => x.id === ev);
    if (!m || missionDone(m)) return;
    if (isMax) M.prog[ev] = Math.max(M.prog[ev] | 0, amount);
    else M.prog[ev] = (M.prog[ev] | 0) + amount;
    if (missionDone(m)) {
      AU.sfx('ding');
      const msg = '🎯 Mission geschafft!';
      if (mode === 'run' && eng.state === 'run') onToast(msg, missionText(m), 'item'); else gToast(msg + ' ' + missionText(m), 'good');
      if (M.active.every(missionDone)) {
        const bonus = setReward();
        const up = profile.mult < 10;
        if (up) profile.mult++;
        profile.coins += bonus;
        M.set++;
        newMissionSet();
        setTimeout(() => {
          const t = up ? 'Multiplikator ×' + profile.mult + '!' : 'Missions-Set geschafft!';
          if (mode === 'run' && eng.state === 'run') onToast(t, '🪙 +' + bonus + ' Münzen', 'item'); else gToast('🎉 ' + t + ' 🪙 +' + bonus, 'good', 3200);
          AU.sfx('powerup');
        }, 900);
      }
    }
    saveProfile();
  }
  function missionRow(m, compact) {
    const d = el('div', 'mission' + (missionDone(m) ? ' done' : '') + (compact ? ' compact' : ''));
    const p = Math.min(profile.missions.prog[m.id] | 0, m.n);
    d.append(el('i', 'm-ico', missionDone(m) ? '✔' : MICON[m.id] || '🎯'));
    const mid = el('div', 'm-mid');
    mid.append(el('b', null, missionText(m)));
    const bar = el('div', 'bar'); const fi = el('i'); fi.style.width = (p / m.n * 100) + '%'; bar.append(fi); mid.append(bar);
    d.append(mid, el('span', 'm-cnt', p + '/' + m.n));
    return d;
  }
  function renderMissions() {
    multPill($('miMult').parentNode, $('miMult')); $('miMultBig').textContent = profile.mult;
    $('miSetTitle').textContent = 'Missions-Set ' + (profile.missions.set + 1) + ' · Belohnung 🪙 ' + setReward() + (profile.mult < 10 ? ' + ×' + (profile.mult + 1) : '');
    const box = $('missionList'); box.innerHTML = '';
    profile.missions.active.forEach(m => box.append(missionRow(m)));
  }
  function renderMissionMini(box) {
    box.innerHTML = '';
    box.append(el('div', 'sec-title', '🎯 Missionen · ×' + profile.mult));
    profile.missions.active.forEach(m => box.append(missionRow(m, true)));
  }

  // =====================================================================
  // Tagesbonus
  // =====================================================================
  const DAILY = [{ c: 50 }, { c: 80 }, { b: 1 }, { c: 120 }, { c: 150 }, { b: 2 }, { c: 300, b: 1 }];
  function dailyCanClaim() { return profile.daily.last !== dayStr(); }
  function dailyContinuing() { const y = new Date(); y.setDate(y.getDate() - 1); return profile.daily.last === dayStr(y); }
  function renderDaily() {
    const can = dailyCanClaim(), D = profile.daily;
    const claimed = can ? (dailyContinuing() ? D.streak % 7 : 0) : D.streak;
    const today = can ? claimed + 1 : D.streak;
    const g = $('dailyGrid'); g.innerHTML = '';
    DAILY.forEach((r, i) => {
      const day = i + 1;
      const d = el('div', 'day' + (day <= claimed ? ' got' : '') + (day === today ? ' today' : '') + (day === 7 ? ' big' : ''));
      d.append(el('small', null, 'Tag ' + day));
      const ic = el('div', 'd-ico');
      if (r.c) ic.append(el('i', 'coin-ico'));
      if (r.b) ic.append(smallCanvas(44, 32, c => boardTop(c, 22, 13, 40, profile.board, 0.9, { still: true, noTrail: true })));
      d.append(ic);
      d.append(el('b', null, [r.c ? '🪙 ' + r.c : '', r.b ? r.b + ' Brett' + (r.b > 1 ? 'er' : '') : ''].filter(Boolean).join(' + ')));
      if (day <= claimed) d.append(el('em', 'check', '✔'));
      g.append(d);
    });
    // Nach dem Abholen bleibt der große Knopf benutzbar (schließt das Fenster) – nur grau dargestellt
    const bc = $('btnClaim');
    bc.disabled = false;
    bc.textContent = can ? 'Abholen!' : 'Okay, bis morgen! 👋';
    bc.style.filter = can ? '' : 'grayscale(.85) brightness(.8)';
    $('dailyInfo').textContent = can ? 'Komm jeden Tag wieder – die Geschenke werden größer!' : 'Heute schon abgeholt. Bis morgen! 👋';
  }
  function openDaily() { renderDaily(); openModal('scrDaily'); }
  $('btnClaim').onclick = () => {
    if (!dailyCanClaim()) { AU.sfx('click'); closeModal('scrDaily'); return; }
    const D = profile.daily;
    D.streak = dailyContinuing() ? (D.streak % 7) + 1 : 1;
    D.last = dayStr();
    const r = DAILY[D.streak - 1];
    profile.coins += r.c || 0; profile.boardCount += r.b || 0;
    saveProfile(true); AU.sfx('buy');
    renderDaily(); renderStart();
    gToast('🎁 ' + [r.c ? '+' + r.c + ' Münzen' : '', r.b ? '+' + r.b + ' Schwebebrett' + (r.b > 1 ? 'er' : '') : ''].filter(Boolean).join(' und ') + '!', 'good');
    setTimeout(() => { if (!$('scrDaily').classList.contains('hidden')) closeModal('scrDaily'); }, 1300);
  };

  // =====================================================================
  // Garderobe / Shop
  // =====================================================================
  let shopTab = 'chars', shopSel = null, shopBack = false;
  const SHOP_TABS = [['chars', '🧒', 'Figuren'], ['skins', '👕', 'Outfits'], ['boards', '🛹', 'Bretter'], ['up', '⚡', 'Extras'], ['stock', '📦', 'Vorrat']];
  function shopLook() {
    const l = myLook();
    if (shopSel && shopSel.type === 'char') { l.char = shopSel.id; l.skin = 'classic'; const ch = charById(shopSel.id); if (!ch.skins.some(s => s.id === 'classic')) l.skin = ch.skins[0].id; }
    if (shopSel && shopSel.type === 'skin') { l.char = shopSel.char; l.skin = shopSel.id; }
    if (shopSel && shopSel.type === 'board') l.board = shopSel.id;
    return l;
  }
  function skinChar() { return shopSel && shopSel.type === 'char' ? shopSel.id : shopSel && shopSel.type === 'skin' ? shopSel.char : profile.char; }
  function drawShopStage(t) {
    const { c, W, H } = sizeCanvas($('shopCv'));
    c.clearRect(0, 0, W, H);
    const s = H / 2.3, X = W / 2, Y = H - 14;
    const gr = Math.min(s * 1.2, W / 2 - 2), g = c.createRadialGradient(X, Y, 3, X, Y, gr);
    g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.ellipse(X, Y, gr, gr * 0.25, 0, 0, Math.PI * 2); c.fill();
    const look = shopLook();
    if (shopTab === 'boards' && !shopBack) {
      const L = Math.min(W * 0.62, H * 1.25); boardTop(c, W * 0.54, H * 0.5, L, look.board, t);
      return;
    }
    if (shopBack) drawFig(c, X, Y - (shopTab === 'boards' ? s * 0.35 : 0), s, look, { t, state: shopTab === 'boards' ? 'run' : 'run', onBoard: shopTab === 'boards' }, true);
    else drawFig(c, X, Y, s, look, { t, state: animState(anims.shop, t) });
  }
  $('shopCv').addEventListener('click', () => { anims.shop = { st: 'cheer', until: performance.now() / 1000 + 1.3 }; AU.sfx('pop'); });
  $('btnTurn').onclick = () => { shopBack = !shopBack; AU.sfx('swoosh'); };
  function priceTag(p, pre) { const s = el('span', 'coin-val'); if (pre) s.append(document.createTextNode(pre)); s.append(el('i', 'coin-ico'), document.createTextNode(fmt(p))); return s; }
  function renderShop() {
    $('shCoins').textContent = fmt(profile.coins);
    const tabs = $('shopTabs'); tabs.innerHTML = '';
    for (const [id, icon, label] of SHOP_TABS) {
      const b = el('button', id === shopTab ? 'on' : '');
      b.append(el('i', null, icon), el('span', null, label));
      b.onclick = () => { AU.sfx('click'); shopTab = id; shopSel = null; shopBack = false; renderShop(); };
      tabs.append(b);
    }
    $('btnTurn').classList.toggle('hidden', shopTab === 'up' || shopTab === 'stock');
    const grid = $('shopGrid'); grid.innerHTML = ''; grid.className = 'shop-grid ' + shopTab;
    const stars = totalStars();
    if (shopTab === 'chars') {
      for (const ch of CAST) {
        const owned = profile.owned.chars.includes(ch.id), eq = profile.char === ch.id;
        const need = (ch.unlock && ch.unlock.stars) | 0, locked = !owned && stars < need;
        const card = shopCard(smallCanvas(84, 96, c => drawFig(c, 42, 90, 40, { char: ch.id, skin: 'classic', board: profile.board }, { t: 0.4, state: 'idle', shadow: true })),
          ch.name, eq ? '✓ dabei' : owned ? 'auswählen' : locked ? '🔒 ⭐ ' + need : priceTag(ch.price), { eq, owned, locked, sel: shopSel && shopSel.type === 'char' && shopSel.id === ch.id });
        card.onclick = () => {
          if (owned) { profile.char = ch.id; if (!skinOwned(ch.id, profile.skin)) profile.skin = ch.skins[0].id; saveProfile(); shopSel = null; anims.shop = { st: 'wave', until: performance.now() / 1000 + 1.5 }; AU.sfx('swish'); }
          else { shopSel = { type: 'char', id: ch.id }; AU.sfx('click'); }
          renderShop();
        };
        grid.append(card);
      }
    } else if (shopTab === 'skins') {
      const ch = charById(skinChar()), chOwned = profile.owned.chars.includes(ch.id);
      const head = el('div', 'grid-note', 'Outfits für ' + ch.name + (chOwned ? '' : ' – erst die Figur kaufen'));
      grid.append(head);
      for (const sk of ch.skins) {
        const owned = skinOwned(ch.id, sk.id), eq = profile.char === ch.id && profile.skin === sk.id;
        const card = shopCard(smallCanvas(84, 96, c => drawFig(c, 42, 90, 40, { char: ch.id, skin: sk.id, board: profile.board }, { t: 0.4, state: 'idle', shadow: true })),
          sk.name, eq ? '✓ an' : owned && chOwned ? 'anziehen' : !chOwned ? '🔒' : priceTag(sk.price), { eq, owned: owned && chOwned, locked: !chOwned, sel: shopSel && shopSel.type === 'skin' && shopSel.id === sk.id && shopSel.char === ch.id });
        card.onclick = () => {
          if (owned && chOwned) { profile.char = ch.id; profile.skin = sk.id; saveProfile(); shopSel = null; anims.shop = { st: 'wave', until: performance.now() / 1000 + 1.5 }; AU.sfx('swish'); }
          else { shopSel = { type: 'skin', id: sk.id, char: ch.id }; AU.sfx('click'); }
          renderShop();
        };
        grid.append(card);
      }
    } else if (shopTab === 'boards') {
      for (const b of BOARDS) {
        const owned = profile.owned.boards.includes(b.id), eq = profile.board === b.id;
        const cv = smallCanvas(104, 66, c => boardTop(c, 52, 27, 92, b.id, 0.9, { still: true, noTrail: true }));
        if (!owned) cv.style.filter = 'brightness(.92)';   // Bretter in voller Farbe – das Muster ist das Verkaufsargument
        const card = shopCard(cv, b.name, eq ? '✓ aktiv' : owned ? 'auswählen' : priceTag(b.price), { eq, owned, sel: shopSel && shopSel.type === 'board' && shopSel.id === b.id });
        if (!owned) card.append(lockBadge());
        card.onclick = () => {
          if (owned) { profile.board = b.id; saveProfile(); shopSel = null; AU.sfx('swish'); }
          else { shopSel = { type: 'board', id: b.id }; AU.sfx('click'); }
          renderShop();
        };
        grid.append(card);
      }
    } else if (shopTab === 'up') {
      for (const u of UPGRADES) {
        const lv = profile.upgrades[u.id] | 0, max = lv >= 5, price = UP_PRICES[lv];
        const row = el('div', 'up-row');
        row.append(smallCanvas(54, 54, c => itemIcon(c, 27, 27, 46, u.id)));
        const mid = el('div', 'up-mid');
        mid.append(el('b', null, u.name));
        mid.append(el('small', null, 'Dauer ' + (u.base + lv * 2) + ' s' + (max ? ' · Maximum!' : ' → ' + (u.base + lv * 2 + 2) + ' s')));
        const pips = el('div', 'pips'); for (let i = 0; i < 5; i++) pips.append(el('i', i < lv ? 'on' : '')); mid.append(pips);
        row.append(mid);
        const b = el('button', 'mid-btn buy-sm' + (max ? ' maxed' : ''), max ? '✓ Max' : priceTag(price));
        b.disabled = max || profile.coins < price;
        b.onclick = () => {
          if (max || profile.coins < price) return;
          profile.coins -= price; profile.upgrades[u.id] = lv + 1; saveProfile(true); AU.sfx('buy');
          gToast('⚡ ' + u.name + ' jetzt Stufe ' + (lv + 1) + '!', 'good'); renderShop();
        };
        row.append(b);
        grid.append(row);
      }
    } else if (shopTab === 'stock') {
      const row = el('div', 'stock-card');
      row.append(smallCanvas(120, 76, c => boardTop(c, 60, 32, 104, profile.board, 0.9, { still: true, noTrail: true })));
      const mid = el('div', 'up-mid');
      mid.append(el('b', null, STOCK.n + ' Schwebebretter'));
      mid.append(el('small', null, 'Doppelt tippen im Lauf: 30 Sekunden schweben – das Brett fängt einen Zusammenstoß ab.'));
      mid.append(el('div', 'stock-have', 'Dein Vorrat: ' + profile.boardCount));
      row.append(mid);
      const b = el('button', 'big-btn buy', priceTag(STOCK.price, 'Kaufen für '));
      b.disabled = profile.coins < STOCK.price;
      b.onclick = () => {
        if (profile.coins < STOCK.price) return;
        profile.coins -= STOCK.price; profile.boardCount += STOCK.n; saveProfile(true); AU.sfx('buy');
        gToast('📦 +' + STOCK.n + ' Schwebebretter!', 'good'); renderShop();
      };
      grid.append(row, b);
    }
    renderShopInfo();
  }
  function lockBadge() {
    const b = el('span', null, '🔒');
    b.style.cssText = 'position:absolute;top:6px;left:7px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:12px;background:rgba(10,6,34,.62);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.18)';
    return b;
  }
  function shopCard(canvas, name, status, f) {
    const d = el('button', 'shop-item' + (f.eq ? ' eq' : '') + (!f.owned ? ' locked' : '') + (f.sel ? ' sel' : '') + (f.locked ? ' starlock' : ''));
    d.append(canvas, el('div', 'si-name', name), el('span', 'si-st', status));
    return d;
  }
  function renderShopInfo() {
    const buy = $('btnBuy'), hint = $('shHint');
    buy.classList.add('hidden'); hint.textContent = '';
    let name = '', bio = '';
    if (shopTab === 'up') { name = 'Upgrades'; bio = 'Jede Stufe macht das Extra 2 Sekunden länger.'; }
    else if (shopTab === 'stock') { name = 'Brett-Vorrat'; bio = 'Du hast ' + profile.boardCount + ' Schwebebrett' + (profile.boardCount === 1 ? '' : 'er') + '.'; }
    else if (shopTab === 'boards') { const b = VR.Chars && VR.Chars.board ? VR.Chars.board(shopLook().board) : BOARDS[0]; name = b.name; bio = shopSel ? 'Zum Anschauen – gefällt’s dir?' : 'Dein Schwebebrett.'; }
    else { const ch = charById(shopLook().char); name = ch.name; bio = ch.bio || ''; if (shopTab === 'skins') name += ' · ' + (VR.Chars && VR.Chars.skinName ? VR.Chars.skinName(ch.id, shopLook().skin) : ''); }
    $('shName').textContent = name; $('shBio').textContent = bio;
    if (!shopSel) return;
    let price = 0, lockMsg = '';
    if (shopSel.type === 'char') { const ch = charById(shopSel.id); price = ch.price; const need = (ch.unlock && ch.unlock.stars) | 0; if (totalStars() < need) lockMsg = '🔒 Sammle ' + need + ' ⭐ (du hast ' + totalStars() + ')'; }
    if (shopSel.type === 'skin') { const ch = charById(shopSel.char); price = (ch.skins.find(s => s.id === shopSel.id) || {}).price | 0; if (!profile.owned.chars.includes(ch.id)) lockMsg = '🔒 Kauf zuerst ' + ch.name; }
    if (shopSel.type === 'board') price = (BOARDS.find(b => b.id === shopSel.id) || {}).price | 0;
    if (lockMsg) { hint.textContent = lockMsg; return; }
    buy.classList.remove('hidden');
    buy.textContent = ''; buy.append(priceTag(price, 'Kaufen für '));
    buy.disabled = profile.coins < price;
    if (buy.disabled) hint.textContent = 'Noch ' + fmt(price - profile.coins) + ' Münzen sammeln';
  }
  $('btnBuy').onclick = () => {
    const s = shopSel; if (!s) return;
    let price = 0;
    if (s.type === 'char') price = charById(s.id).price;
    if (s.type === 'skin') price = (charById(s.char).skins.find(x => x.id === s.id) || {}).price | 0;
    if (s.type === 'board') price = (BOARDS.find(b => b.id === s.id) || {}).price | 0;
    if (profile.coins < price) return;
    profile.coins -= price;
    if (s.type === 'char') { profile.owned.chars.push(s.id); profile.char = s.id; profile.skin = charById(s.id).skins[0].id; }
    if (s.type === 'skin') { (profile.owned.skins[s.char] = profile.owned.skins[s.char] || []).push(s.id); profile.char = s.char; profile.skin = s.id; }
    if (s.type === 'board') { profile.owned.boards.push(s.id); profile.board = s.id; }
    saveProfile(true); AU.sfx('buy');
    anims.shop = { st: 'cheer', until: performance.now() / 1000 + 1.6 };
    shopSel = null; renderShop();
    gToast('🎉 Gekauft!', 'good');
  };

  // =====================================================================
  // Statistik
  // =====================================================================
  function renderStats() {
    const box = $('statsBody'); box.innerHTML = '';
    const H = history;                                  // alle Einträge (Läufe + Bonus-Spiele) → Trefferquote, Spielzeit, richtig/falsch
    const runsOnly = H.filter(r => r.world !== 'mini'); // nur Läufe → „Läufe“, Diagramm, Bestenliste
    const tot = H.reduce((a, r) => ({ right: a.right + (r.right | 0), wrong: a.wrong + (r.wrong | 0), secs: a.secs + (r.secs | 0) }), { right: 0, wrong: 0, secs: 0 });
    const acc = tot.right + tot.wrong ? Math.round(tot.right / (tot.right + tot.wrong) * 100) : 0;
    const all = allWords();
    const known = all.filter(w => lvl(w) === 3).length, seen = all.filter(w => stats[w.key]).length;
    const days = new Set(H.map(r => new Date(r.d).toDateString())).size;
    const today = H.filter(r => new Date(r.d).toDateString() === new Date().toDateString());
    const mins = s => s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' h';
    const done = Object.values(profile.levels).filter(l => l.stars > 0).length;
    const sec = (title, html) => { const d = el('div', 'card stat-sec'); d.innerHTML = '<h3></h3>' + html; d.querySelector('h3').textContent = title; box.append(d); return d; };
    sec('Überblick', `<div class="kpis three">
      <div><b>${runsOnly.length}</b><span>Läufe</span></div><div><b>${acc} %</b><span>Trefferquote</span></div><div><b>${mins(tot.secs)}</b><span>Spielzeit</span></div>
      <div class="good"><b>${tot.right}</b><span>richtig</span></div><div><b>${tot.wrong}</b><span>falsch</span></div><div><b>${days}</b><span>Übungstage</span></div>
      <div class="good"><b>${known}</b><span>sicher (von ${all.length})</span></div><div><b>${seen}</b><span>schon gesehen</span></div><div><b>${done}/100</b><span>Level · ⭐ ${totalStars()}</span></div></div>
      <div class="legend">Heute: ${today.filter(r => r.world !== 'mini').length} Läufe, ${today.reduce((a, r) => a + (r.right | 0), 0)} richtig, ${mins(today.reduce((a, r) => a + (r.secs | 0), 0))}</div>`);
    // Lernstufen je Richtung (Leitner-Boxen)
    const BOXL = ['neu', 'lernt', '1 Tag', '3 Tage', '1 Woche', 'sicher'];
    const BOXC = ['#5b5f7a', '#ef4b4b', '#f59e0b', '#facc15', '#7ccf4a', '#22b573'];
    let dirHtml = '';
    for (const [k, label] of [['en', 'Englisch → Deutsch (wiedererkennen)'], ['de', 'Deutsch → Englisch (selbst bilden)']]) {
      const cnt = [0, 0, 0, 0, 0, 0];
      for (const w of all) { const st = stats[w.key]; const b = st && st[k] ? st[k].box | 0 : (st ? VR.Quiz.boxOf(stats, w) : 0); cnt[U.clamp(b, 0, 5)]++; }
      const n = all.length || 1;
      dirHtml += `<div class="dir-row"><div class="dir-lbl">${label}</div><div class="stack">${cnt.map((c, i) => c ? `<i style="width:${c / n * 100}%;background:${BOXC[i]}"></i>` : '').join('')}</div>
        <div class="dir-nums">${cnt.map((c, i) => `<span><em style="background:${BOXC[i]}"></em>${c}</span>`).join('')}</div></div>`;
    }
    const now = Date.now();
    const dueN = all.filter(w => { const st = stats[w.key]; if (!st || !(st.r || st.w)) return false; return Math.min(st.de ? st.de.due : 0, st.en ? st.en.due : 0) <= now; }).length;
    sec('Lernstufen je Richtung', dirHtml + `<div class="legend">${BOXL.map((l, i) => `<span class="lg"><em style="background:${BOXC[i]}"></em>${l}</span>`).join(' ')}</div>
      <div class="legend">Heute zum Wiederholen fällig: <b>${dueN}</b> Wörter</div>`);
    const last = runsOnly.slice(-30);
    if (last.length) {
      const mx = Math.max(...last.map(r => r.right + r.wrong), 1);
      const bars = last.map(r => { const q = r.right + r.wrong ? r.right / (r.right + r.wrong) : 0; return `<div class="${q < 0.7 ? 'bad' : ''}" style="height:${Math.max(3, (r.right + r.wrong) / mx * 100)}%"></div>`; }).join('');
      sec('Letzte ' + last.length + ' Läufe', `<div class="runs-chart">${bars}</div><div class="legend">Höhe = beantwortete Wörter · grün = mind. 70 % richtig, orange = darunter</div>`);
    }
    let units = '';
    for (const u of allUnits()) {
      const ws = u.words.map(w => lvl(w));
      const n = ws.length || 1, k = ws.filter(x => x === 3).length, g = ws.filter(x => x === 2).length, b = ws.filter(x => x === 1).length;
      units += `<div class="bar-row"><span class="u-name"></span><span class="b"><i style="width:${k / n * 100}%;background:#22b573"></i><i style="width:${g / n * 100}%;background:#facc15"></i><i style="width:${b / n * 100}%;background:#ef4b4b"></i></span><span>${Math.round(k / n * 100)} %</span></div>`;
    }
    const ud = sec('Fortschritt je Unit', units + '<div class="legend">grün = sicher · gelb = geübt · rot = schwierig · grau = neu</div>');
    [...ud.querySelectorAll('.u-name')].forEach((s, i) => { s.textContent = allUnits()[i].name; });
    const hard = all.map(w => ({ w, st: stats[w.key] })).filter(x => x.st && x.st.w > 0)
      .sort((a, b) => (b.st.w - b.st.r * 0.5) - (a.st.w - a.st.r * 0.5)).slice(0, 12);
    if (hard.length) {
      const d = sec('Schwierigste Wörter', '<div class="mistakes"></div>');
      const m = d.querySelector('.mistakes');
      for (const { w, st } of hard) {
        const r = el('div', 'mistake');
        r.append(el('b', null, w.en), el('span', null, shortDe(w.de) + '  (' + st.r + '✓ ' + st.w + '✗)'));
        const sb = el('button', 'say', '🔈'); sb.onclick = () => { AU.unlock(); speak(w.en); }; r.append(sb);
        m.append(r);
      }
      const btn = el('button', 'big-btn go small', '🎯 Diese Wörter üben');
      btn.onclick = () => { const pool = hard.map(x => x.w); startLevel(nextLevel(), pool.length >= 3 ? pool : pool.concat(all.filter(w => !pool.includes(w)).slice(0, 3))); };
      d.append(btn);
    }
    const best = runsOnly.slice().sort((a, b) => b.score - a.score).slice(0, 5);
    if (best.length) sec('Bestenliste', best.map((r, i) => `<div class="bar-row best"><b>${i + 1}.</b><span>${new Date(r.d).toLocaleDateString('de-DE')} · Level ${r.level} · ${r.right}✓${r.stars ? ' · ' + '⭐'.repeat(r.stars) : ''}</span><b>${fmt(r.score)}</b></div>`).join(''));
  }

  // =====================================================================
  // Wörterliste
  // =====================================================================
  let wordFilter = -1;
  const LV_LBL = ['⚪ neu', '❌ üben', '🟡 geübt', '✅ kann ich'];
  function renderWordFilter() {
    const f = $('wordFilter'); f.innerHTML = '';
    [[-1, 'Alle'], [0, '⚪ Neu'], [1, '❌ Üben'], [2, '🟡 Geübt'], [3, '✅ Sicher']].forEach(([v, l]) => {
      const b = el('button', 'fchip' + (wordFilter === v ? ' on' : ''), l);
      b.onclick = () => { wordFilter = v; renderWords(); };
      f.append(b);
    });
  }
  function boxPips(st) {
    const s = el('span', 'pips2');
    for (const [k, lab] of [['en', 'EN→DE'], ['de', 'DE→EN']]) {
      const b = st && st[k] ? st[k].box | 0 : 0;
      const g = el('span', 'pg'); g.title = lab;
      g.append(el('em', null, k === 'en' ? 'E' : 'D'));
      for (let i = 1; i <= 5; i++) g.append(el('i', i <= b ? 'on b' + b : ''));
      s.append(g);
    }
    return s;
  }
  function renderWords() {
    renderWordFilter();
    const box = $('wordList'); box.innerHTML = '';
    const q = ($('wordSearch').value || '').trim().toLowerCase();
    let total = 0;
    for (const u of allUnits()) {
      const rows = [];
      for (const w of u.words) {
        const L = lvl(w);
        if (wordFilter >= 0 && L !== wordFilter) continue;
        if (q && !(w.en.toLowerCase().includes(q) || w.de.toLowerCase().includes(q))) continue;
        const r = el('div', 'word-row');
        const txt = el('div', 'wr-txt'); txt.append(el('b', null, w.en), el('span', null, w.de));
        const meta = el('div', 'wr-meta'); meta.append(el('span', 'lv lv' + L, LV_LBL[L]), boxPips(stats[keyOf(w)]));
        const sb = el('button', 'say', '🔈'); sb.onclick = () => { AU.unlock(); speak(w.en); };
        r.append(txt, meta, sb); rows.push(r);
      }
      if (!rows.length) continue;
      total += rows.length;
      const h = el('h3', 'unit-head'); h.append(el('b', null, u.name), el('small', null, u.topic + ' · ' + rows.length));
      box.append(h, ...rows);
    }
    if (!total) box.append(el('p', 'muted center', 'Keine Wörter gefunden.'));
  }
  $('wordSearch').addEventListener('input', () => renderWords());

  // =====================================================================
  // Eigene Liste (v2-Logik)
  // =====================================================================
  function renderCustom() {
    const box = $('customList'); box.innerHTML = '';
    if (custom.length) box.append(el('div', 'sec-title', 'Deine Listen'));
    for (const c of custom) {
      const d = el('div', 'card custom-item');
      d.append(el('span', null, c.name + ' (' + c.words.length + ' Wörter)'));
      const del = el('button', 'mid-btn danger', 'Löschen');
      del.onclick = () => ask('Liste „' + c.name + '“ löschen?', 'Löschen', () => {
        custom = custom.filter(x => x !== c); LS.set('custom', custom);
        settings.units = settings.units.filter(x => x !== c.id);
        if (!settings.units.length) settings.units = [allUnits()[0].id];
        saveSettings(); renderCustom();
      });
      d.append(del); box.append(d);
    }
  }
  $('btnImpSave').onclick = () => {
    const text = $('impText').value;
    const words = parseWordList(text);
    // Zeilen, die nicht erkannt wurden (z. B. ohne „|“), merken und im Textfeld lassen
    const bad = String(text).split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#') && !parseWordList(l).length);
    const name = $('impName').value.trim() || 'Meine Liste ' + (custom.length + 1);
    if (words.length < 3) {
      gToast('Bitte mindestens 3 Zeilen im Format „englisch | deutsch“ eingeben.' + (bad.length ? ' (' + bad.length + ' Zeile' + (bad.length > 1 ? 'n' : '') + ' ohne „|“)' : ''), 'bad', 3600);
      return;
    }
    const id = 'c' + Date.now();
    custom.push({ id, name, words }); LS.set('custom', custom);
    settings.units = [id]; saveSettings();
    $('impText').value = bad.join('\n'); $('impName').value = '';
    renderCustom();
    if (bad.length) gToast('✅ ' + words.length + ' Wörter gespeichert – ' + (bad.length === 1 ? '1 Zeile ohne „|“ ist noch im Feld' : bad.length + ' Zeilen ohne „|“ sind noch im Feld') + '. Bitte verbessern!', 'info', 4500);
    else gToast('✅ ' + words.length + ' Wörter gespeichert und ausgewählt.', 'good', 3000);
  };

  // =====================================================================
  // Einstellungen
  // =====================================================================
  function renderSettings() {
    $('setSound').classList.toggle('on', !!settings.sound);
    $('setMusic').classList.toggle('on', !!settings.music);
    segButtons($('setDir'), settings.dir, id => { settings.dir = id; saveSettings(); renderSettings(); });
    $('setDirInfo').textContent = (DIRS.find(d => d.id === settings.dir) || DIRS[0]).info;
    unitChips($('setUnits'), renderSettings);
    vocabStatus();
  }
  $('setSound').onclick = () => { settings.sound = !settings.sound; AU.apply(); saveSettings(); renderSettings(); AU.sfx('click'); };
  $('setMusic').onclick = () => { settings.music = !settings.music; AU.apply(); saveSettings(); renderSettings(); if (settings.music) AU.music(idleWorld()); };
  $('setAll').onclick = e => { e.preventDefault(); settings.units = allUnits().map(u => u.id); saveSettings(); renderSettings(); };
  $('setNone').onclick = e => { e.preventDefault(); settings.units = []; saveSettings(); renderSettings(); };
  $('btnVocab').onclick = () => updateVocab(true);
  if (!VOCAB_URL) $('btnVocab').classList.add('hidden');
  $('btnHelp').onclick = () => { AU.sfx('click'); showPage('scrHelp'); };
  $('btnResetStats').onclick = () => ask('Lernstand wirklich zurücksetzen? Alle Wörter gelten dann wieder als neu.', 'Zurücksetzen', () => {
    for (const k in stats) delete stats[k];
    saveStats(); gToast('Lernstand zurückgesetzt.', 'info');
  });

  // =====================================================================
  // Zum Home-Bildschirm – nur in der Browser-Version (nicht Android-App, nicht Chrome-Erweiterung, nicht schon installiert)
  // =====================================================================
  const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const isStandalone = () => (window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches))
    || window.navigator.standalone === true;
  const canInstall = !isNativeApp && /^https?:$/.test(location.protocol) && !isStandalone();
  let installPrompt = null;   // Android/PC-Chrome: echter Installieren-Dialog
  if (canInstall) $('btnInstall').classList.remove('hidden');
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (canInstall) $('btnInstall').classList.remove('hidden'); });
  window.addEventListener('appinstalled', () => { $('btnInstall').classList.add('hidden'); installPrompt = null; gToast('✅ Installiert! Du findest den Vokabel-Runner jetzt auf deinem Home-Bildschirm.', 'good', 4000); });
  function installSteps() {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (ios) {
      const safari = !/CriOS|FxiOS|EdgiOS/.test(ua);
      return [
        safari ? 'Tippe unten in Safari auf <b>Teilen</b> (Viereck mit Pfeil ⬆️).' : 'Tippe oben auf <b>Teilen</b> (Viereck mit Pfeil ⬆️). Klappt das nicht: Seite in <b>Safari</b> öffnen.',
        'Scrolle etwas nach unten und wähle <b>„Zum Home-Bildschirm“</b>.',
        'Tippe oben rechts auf <b>„Hinzufügen“</b>.',
      ];
    }
    if (/Android/.test(ua)) return [
      'Tippe oben rechts auf das <b>Menü ⋮</b>.',
      'Wähle <b>„Zum Startbildschirm hinzufügen“</b> oder <b>„App installieren“</b>.',
      'Bestätige mit <b>„Installieren“</b> bzw. <b>„Hinzufügen“</b>.',
    ];
    return [
      'Klicke rechts in der Adressleiste auf das <b>Installieren-Symbol</b> (Bildschirm mit Pfeil).',
      'Oder: <b>Menü ⋮ → „Streamen, speichern und teilen“ → „Seite als App installieren“</b>.',
      'Danach startet das Spiel in einem eigenen Fenster.',
    ];
  }
  $('btnInstall').onclick = async () => {
    AU.sfx('click');
    if (installPrompt) {
      const p = installPrompt; installPrompt = null;
      try { await p.prompt(); const r = await p.userChoice; if (r && r.outcome === 'accepted') return; } catch (e) { /* Fallback: Anleitung */ }
    }
    $('installSteps').innerHTML = installSteps().map(s => '<li>' + s + '</li>').join('');
    openModal('scrInstall');
  };
  $('btnInstallOk').onclick = () => { AU.sfx('click'); closeModal('scrInstall'); };

  // =====================================================================
  // System: Hintergrund, Zurück-Taste
  // =====================================================================
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'run' && eng.state === 'run') pauseRun();
    if (!document.hidden && mode !== 'run') updateVocab(false);
    if (document.hidden) saveProfile(true);
  });
  window.addEventListener('pagehide', () => saveProfile(true));
  try {
    const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App && App.addListener) App.addListener('backButton', () => {
      if (page === 'scrStart' && mode === 'menu' && !anyModalOpen()) { if (App.minimizeApp) App.minimizeApp(); return; }
      goBack();
    });
  } catch (e) { /* nur im Browser */ }
  window.addEventListener('keydown', e => { if (e.key === 'Escape') goBack(); else if ((e.key === 'p' || e.key === 'P') && mode === 'run') pauseRun(); });

  // Für Tests (dev/ui.html)
  VR.App = {
    get profile() { return profile; }, get run() { return run; }, eng, showPage, openLevelCard, startLevel, startMini, openDaily,
    onHud, onPrompt, onToast, onLevelDone, onFail, missionEvent, renderMap, get mode() { return mode; }, get mini() { return mini; },
  };

  // Los
  vocabStatus();
  updateVocab(false);
  showPage('scrStart');
  if (dailyCanClaim()) setTimeout(() => { if (page === 'scrStart' && mode === 'menu') openDaily(); }, 900);
})();
