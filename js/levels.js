// Vokabel-Runner v3 – Level: 100 Level-Definitionen, deterministischer Streckenbau, Spielbarkeits-Prüfung.
//
//   VR.Levels.list                 → 100 LevelDefs (siehe DESIGN.md §6)
//   VR.Levels.get(n)               → LevelDef n (1..100)
//   VR.Levels.build(def)           → { length, objects, sections }   (immer gleich für dieselbe def)
//   VR.Levels.validate(def[, b])   → { ok, errors, warnings, stats, path }
//   VR.Levels.stats(def[, b])      → Kennzahlen (Länge, Dauer, Anzahl je Typ, Muster)
//   VR.Levels.speedAt(def, length, wz) → Lauftempo an Stelle wz (linear start→end über die Strecke)
//   VR.Levels.PATTERNS             → Bibliothek der Abschnitts-Muster [{id, name}]
//
// Hinweise für die Engine:
//  • Tempo: speedAt() – linear von def.speed[0] (wz=0) bis def.speed[1] (wz=length).
//  • Fahrende Züge (speed > 0): `wz` ist die Startposition der Zugfront (vor dem Losfahren).
//    Die Engine bewegt ihn erst, sobald z = wz − dist ≤ VR.Levels.MOVE_TRIGGER (60) ist (vorher steht er sichtbar da),
//    danach wz −= speed·dt. So trifft der Zug den Spieler genau an der geplanten Stelle.
//  • hint: `wz` = Stelle, an der der Hinweis erscheint (≈ 1,6 s vor dem Hindernis), `at` = wz des Hindernisses.
//  • Raketenrucksack: Himmels-Tore liegen 2–7 s nach der Aufnahme; das nächste Boden-Tor kommt
//    frühestens 9,5 s danach (bei Rucksack-Upgrades sollte die Engine den Flug vor einem Boden-Tor beenden).
'use strict';
(function () {
  const C = VR.C, U = VR.util;
  const TH = C.TRAIN_H, RL = C.RAMP_LEN, G = C.GRAVITY, FAR = C.FAR;
  const LANES = [-1, 0, 1];
  const GATE_FREE = 12;          // DESIGN: ±12 frei um jedes Tor
  const MOVE_TRIGGER = 60;       // fahrende Züge setzen sich in Bewegung, wenn sie 60 Einheiten vor dem Spieler sind
  const STEP = 0.25;             // Raster der Spielbarkeits-Simulation
  const V_MARGIN = 1.05;         // Simulation rechnet 5 % schneller (Sicherheitsreserve)
  const GAP_ACT = 1.0;           // nach Sprung/Rollen: nächste Aktion frühestens nach 1,0 s
  const GAP_LANE = 0.9;          // nach Spurwechsel: Reaktionszeit 0,9 s
  const MIN_JR = 1.1;            // Sprung-/Roll-Hindernisse in einer Spur mindestens 1,1 s auseinander
  const JET_MIN = 8;             // Grunddauer Raketenrucksack (s)
  const r2 = x => Math.round(x * 100) / 100;
  const r1 = x => Math.round(x * 10) / 10;

  // ---------------------------------------------------------------------------------------------
  // Welten & Texte
  // ---------------------------------------------------------------------------------------------
  const WORLD_IDS = ['track', 'school', 'munich', 'london', 'newyork', 'beach', 'ship', 'dubai', 'underwater', 'castle', 'moon', 'space'];
  const WORLD_SIZE = [8, 8, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9];
  const MINI = ['rain', 'odd', 'swipe', 'memory', 'pop', 'spell', 'hoops', 'sentence'];

  // [Name, Twist-Text, Schwerpunkt-Muster, Boss-Modus]
  const TEXT = [
    // 1 Tartanbahn
    ['Aufwärmrunde', 'Spring über die niedrigen Hürden und roll unter den hohen Stangen durch!', ['hurdles', 'duck']],
    ['Seitenwechsel', 'Neu: Wände! Wisch zur Seite und lauf an ihnen vorbei.', ['wall', 'slalom']],
    ['Materialwagen', 'Auf der Bahn stehen Wagen. Such dir die freie Spur!', ['parade', 'hurdles']],
    ['Dach-Premiere', 'Lauf die Rampe hoch und renn oben über die Wagen!', ['roofrun', 'rampchoice', 'roofrun']],
    ['Glücksbringer', 'Erste Extras! Schnapp dir den Münz-Magneten und die Doppelpunkte.', ['magnetmile', 'coinarc']],
    ['Sprungschuh-Training', 'Mit den Sprungschuhen hüpfst du sogar auf die Wagen!', ['springfield', 'hilo']],
    ['Startschuss nach oben', 'Der Raketenrucksack trägt dich in die Luft – dort oben warten Himmels-Tore!', ['roofrun', 'parade']],
    ['Hürden-Meisterschaft', 'Boss-Lauf: Hürden ohne Ende und ein Tor mehr. Halte den Rhythmus!', ['hoprhythm', 'rollrhythm', 'hilo', 'crossing'], 'rhythm'],
    // 2 Schule
    ['Busschleife', 'Achtung: Manche Schulbusse fahren dir entgegen!', ['oncoming', 'parade']],
    ['Pausenklingel', 'Schnell über den Schulhof – viele Busse, viele Dächer.', ['parade', 'roofrun']],
    ['Turnhallen-Parcours', 'Kreuz und quer: hüpfen, rollen, ausweichen.', ['crossing', 'double']],
    ['Dach-Hüpfer', 'Neu: Lücken zwischen den Bussen. Spring von Dach zu Dach!', ['roofhop', 'roofrun']],
    ['Klassenfahrt', 'Busse links, Busse rechts – nimm die Mitte!', ['narrow', 'tunnel']],
    ['Mensa-Rennen', 'Münzen wie Nachtisch: Sammle so viele, wie du kannst!', ['coinrain', 'coinarc', 'magnetmile']],
    ['Busbahnhof', 'Ein ganzer Busbahnhof! Finde deinen Weg über die Dächer.', ['station', 'stairs']],
    ['Zeugnistag', 'Boss-Lauf: Gegenverkehr ohne Pause – zeig, was du gelernt hast!', ['oncoming', 'overtake', 'roofhop'], 'moving'],
    // 3 München
    ['Trambahn-Takt', 'Die blau-weißen Trambahnen kommen im Takt.', ['parade', 'oncoming']],
    ['Brezel-Bögen', 'Folge den Münzbögen über die Sperren.', ['coinarc', 'hurdles']],
    ['Alpenblick', 'Hoch hinaus: Von den Trambahn-Dächern siehst du die Berge!', ['roofrun', 'roofswap']],
    ['Zangengriff', 'Neu: die Zug-Zange! Nur über das Dach kommst du sicher durch.', ['pincer', 'overtake']],
    ['Marktplatz-Slalom', 'Viele Stände, enge Gassen – schlängel dich durch!', ['slalom', 'zigzag', 'wall']],
    ['Hoch und tief', 'Hoch, tief, hoch, tief – bleib im Rhythmus!', ['hilo', 'rollrhythm']],
    ['Isar-Brücke', 'Wechsle auf der Brücke von Dach zu Dach.', ['roofswap', 'stairs']],
    ['Turmuhr-Tempo', 'Boss-Lauf: Nur über die Dächer – unten ist alles zugestellt!', ['station', 'stairs', 'roofhop', 'roofrun'], 'roofs'],
    // 4 London
    ['Doppeldecker-Parade', 'Rote Doppeldecker, so weit du sehen kannst!', ['parade', 'roofrun']],
    ['Nebelgasse', 'Roll durch die Gassen unter den Stangen hindurch.', ['duck', 'tunnel']],
    ['Uhrturm-Treppe', 'Kletter die Bus-Treppe hoch bis aufs letzte Dach.', ['stairs', 'roofswap']],
    ['Regenschirm-Rennen', 'Hüpf von Dach zu Dach, bevor der Regen kommt!', ['roofhop', 'roofswap']],
    ['Brückenrennen', 'Auf der Brücke kommen dir Busse entgegen!', ['oncoming', 'overtake']],
    ['Wachwechsel', 'Links, rechts, links – die Wände wechseln ständig.', ['seesaw', 'wall']],
    ['Museumsnacht', 'Zwischen den Bussen versteckt sich eine Schatzkiste.', ['treasure', 'narrow']],
    ['Themse-Tornado', 'Boss-Lauf: Tor-Kette! Zwei Tore mehr und kaum Pausen.', ['crossing', 'parade', 'oncoming'], 'gateChain'],
    // 5 New York
    ['Sonnenuntergangs-Sprint', 'Die U-Bahn-Wagen glänzen im Abendlicht.', ['parade', 'coinarc']],
    ['Wolkenkratzer-Hüpfer', 'Hoch über der Straße von Wagen zu Wagen!', ['roofhop', 'stairs']],
    ['Rushhour', 'Gegenverkehr in mehreren Spuren gleichzeitig!', ['oncoming', 'pincer']],
    ['Straßen-Slalom', 'Die Sperren tanzen Slalom – tanz mit!', ['slalom', 'seesaw']],
    ['Park-Picknick', 'Kurze Pause im Park: Münzen sammeln!', ['coinrain', 'magnetmile', 'breather']],
    ['Hochbahn', 'Der Bahnhof ist riesig – oben geht es am schnellsten.', ['station', 'roofswap']],
    ['Brücken-Blitz', 'Schnell, schneller, Brücken-Blitz!', ['crossing', 'double']],
    ['Lichter der Großstadt', 'Boss-Lauf: Alles fährt! Fast jeder Wagen kommt dir entgegen.', ['oncoming', 'overtake', 'pincer'], 'moving'],
    // 6 Strand
    ['Sandburg-Start', 'Eiswagen am Strand – lauf geschickt um sie herum.', ['parade', 'hurdles']],
    ['Muschelsammler', 'Die Münzen liegen wie Muscheln in Bögen.', ['coinarc', 'zigzag']],
    ['Wellenreiter', 'Rauf, runter, rauf – reite über die Dächer wie über Wellen!', ['roofhop', 'roofrun']],
    ['Eis-Express', 'Die Eiswagen haben es eilig!', ['oncoming', 'overtake']],
    ['Palmen-Parcours', 'Roll unter den Palmenwedeln hindurch!', ['duck', 'rollrhythm']],
    ['Strandkorb-Labyrinth', 'Finde die Lücke in den Strandkorb-Reihen.', ['wall', 'double', 'seesaw']],
    ['Leuchtturm-Blick', 'Mit dem Raketenrucksack hoch über den Strand!', ['springfield', 'roofrun']],
    ['Sturmflut', 'Boss-Lauf: Keine Zeitlupe, kein Ausruhen – nur du und die Flut!', ['crossing', 'oncoming', 'roofhop', 'wall'], 'noSlow'],
    // 7 Kreuzfahrtschiff
    ['Leinen los!', 'Auf dem Deck stehen Container – such dir die freie Bahn.', ['parade', 'coinarc']],
    ['Containerberg', 'Die Container stapeln sich zur Treppe.', ['stairs', 'station']],
    ['Reling-Rennen', 'Zwischen den Containern wird es eng!', ['narrow', 'tunnel']],
    ['Ladebaum-Limbo', 'Duck dich unter den Ladebäumen hindurch!', ['duck', 'hilo']],
    ['Kapitänsrunde', 'Der Kapitän will Tempo sehen!', ['crossing', 'double']],
    ['Gepäckband', 'Das Gepäck rollt dir entgegen!', ['oncoming', 'pincer']],
    ['Schatz an Bord', 'Irgendwo zwischen den Containern liegt eine Kiste.', ['treasure', 'magnetmile']],
    ['Kapitäns-Prüfung', 'Boss-Lauf: Nur über die Dächer – das Deck ist voll!', ['station', 'stairs', 'roofrun', 'roofswap'], 'roofs'],
    // 8 Dubai
    ['Wüstenwind', 'Die Einschienenbahn gleitet lautlos auf dich zu.', ['oncoming', 'parade']],
    ['Glasturm-Sprint', 'Spiegelnde Türme, spiegelglatte Dächer!', ['roofrun', 'roofhop']],
    ['Dünen-Hüpfer', 'Sprung, Sprung, Sprung – wie über Sanddünen!', ['hoprhythm', 'coinarc']],
    ['Goldmarkt', 'Hier glänzt alles – sammle die Goldmünzen!', ['coinrain', 'magnetmile', 'treasure']],
    ['Wolkenspringer', 'Mit dem Raketenrucksack hoch zu den Himmels-Toren!', ['roofswap', 'springfield']],
    ['Monorail-Zange', 'Zug-Zange im Doppelpack!', ['pincer', 'overtake']],
    ['Oasen-Labyrinth', 'Wände, Wände, Wände – finde die Lücke!', ['wall', 'seesaw', 'slalom']],
    ['Fata Morgana', 'Boss-Lauf: Tor-Kette in der Wüste – zwei Tore mehr!', ['crossing', 'station', 'oncoming'], 'gateChain'],
    // 9 Unterwasser
    ['Abtauchen', 'Setz die Taucherbrille auf – die U-Boote warten!', ['parade', 'duck']],
    ['Korallen-Kurven', 'Schlängel dich durch die Korallen.', ['slalom', 'zigzag']],
    ['Blasen-Bögen', 'Folge den Blasenbögen über die Sperren.', ['coinarc', 'hurdles']],
    ['Tiefsee-Tunnel', 'Ein langer Tunnel – rollen, rollen, rollen!', ['tunnel', 'rollrhythm']],
    ['U-Boot-Treppe', 'Kletter über die U-Boote nach oben.', ['stairs', 'roofswap']],
    ['Strömung', 'Die Strömung treibt dir U-Boote entgegen!', ['oncoming', 'pincer']],
    ['Perlentaucher', 'Tief unten liegt eine Schatzkiste voller Perlen.', ['treasure', 'magnetmile']],
    ['Fischschwarm', 'Ein ganzer Schwarm – such die Lücke!', ['crossing', 'double', 'seesaw']],
    ['Riff-Wächter', 'Boss-Lauf: Alles fährt! Die U-Boote kommen von vorn.', ['oncoming', 'overtake', 'pincer'], 'moving'],
    // 10 Zauberschloss
    ['Kerzenschein', 'Die Kutschen sind verzaubert – sie fahren von allein!', ['oncoming', 'parade']],
    ['Turmzimmer', 'Hoch hinauf auf die Kutschendächer!', ['roofrun', 'stairs']],
    ['Zauberspruch-Slalom', 'Die Sperren erscheinen wie von Zauberhand.', ['slalom', 'seesaw']],
    ['Schwebende Stufen', 'Spring von Dach zu Dach – die Kutschen stehen dicht an dicht.', ['roofhop', 'roofswap']],
    ['Burggraben', 'Hüpf im Takt über die Graben-Sperren.', ['hoprhythm', 'hilo']],
    ['Geheimgang', 'Ein dunkler Gang – roll unter den Balken durch!', ['tunnel', 'narrow']],
    ['Sternschnuppen-Flug', 'Flieg mit dem Raketenrucksack zu den Sternen!', ['springfield', 'roofrun']],
    ['Spiegelsaal', 'Alles sieht gleich aus – pass gut auf!', ['crossing', 'double', 'wall']],
    ['Mitternachts-Duell', 'Boss-Lauf: Nur über die Dächer – der Burghof ist voll!', ['station', 'stairs', 'roofhop', 'roofswap'], 'roofs'],
    // 11 Mond
    ['Mondlandung', 'Die Mondfahrzeuge rollen durch den Staub.', ['parade', 'oncoming']],
    ['Kraterkante', 'Spring über die Kraterränder!', ['hurdles', 'hoprhythm']],
    ['Erdaufgang', 'Lauf über die Dächer und sieh die Erde aufgehen.', ['roofrun', 'roofswap']],
    ['Antennenwald', 'Duck dich unter den Antennen durch!', ['duck', 'rollrhythm']],
    ['Mondbasis', 'Ein ganzer Mond-Bahnhof!', ['station', 'stairs']],
    ['Sternenstaub', 'Sammle den glitzernden Sternenstaub!', ['coinrain', 'magnetmile', 'coinarc']],
    ['Rover-Rallye', 'Die Rover haben es eilig – Gegenverkehr!', ['oncoming', 'overtake', 'pincer']],
    ['Mondfinsternis', 'Im Dunkeln wird es eng – Kreuzungen überall!', ['crossing', 'double', 'narrow']],
    ['Krater-König', 'Boss-Lauf: Keine Zeitlupe und Tempo bis zum Schluss!', ['crossing', 'roofhop', 'pincer', 'seesaw'], 'noSlow'],
    // 12 Weltraumstation
    ['Andockmanöver', 'Fracht-Kapseln überall – dock geschickt an!', ['parade', 'roofrun']],
    ['Neon-Tunnel', 'Roll durch den leuchtenden Tunnel.', ['tunnel', 'duck']],
    ['Schwerelos', 'Flieg mit dem Raketenrucksack durch die Himmels-Tore!', ['roofhop', 'stairs']],
    ['Ringplanet', 'Kreuz und quer um den Ringplaneten.', ['seesaw', 'slalom', 'zigzag']],
    ['Frachtraum', 'Ein Bahnhof voller Kapseln!', ['station', 'treasure']],
    ['Kometenschweif', 'Kapseln rasen dir entgegen wie Kometen!', ['oncoming', 'pincer']],
    ['Sternentor', 'Hoch, tief, seitwärts – alles auf einmal!', ['crossing', 'hilo', 'double']],
    ['Countdown', 'Fast geschafft! Noch einmal alles geben.', ['roofswap', 'stairs', 'overtake']],
    ['Großes Finale', 'Das letzte Level! Alles, was du kannst – und 14 Tore.', ['station', 'pincer', 'crossing', 'roofhop'], 'final'],
  ];

  // ---------------------------------------------------------------------------------------------
  // Level-Definitionen
  // ---------------------------------------------------------------------------------------------
  const ROCKET_LEVELS = new Set([7, 47, 61, 80, 94]);   // Twist-Text nennt den Raketenrucksack

  function skyGatesFor(n, boss) {
    if (n < 7) return 0;
    if (ROCKET_LEVELS.has(n)) return n < 40 ? 1 : n < 75 ? 2 : 3;
    if (boss === 'final') return 3;
    if (boss) return 0;
    if (n >= 10 && n % 4 === 2) return Math.min(3, 1 + Math.floor(n / 40));
    return 0;
  }

  function featuresFor(n, sky) {
    const f = ['low', 'high'];
    if (n >= 2) f.push('full');
    if (n >= 3) f.push('trains');
    if (n >= 4) f.push('ramps');
    if (n >= 5) f.push('items', 'coinsArc');
    if (n >= 6) f.push('springs');
    if (n >= 9) f.push('moving');
    if (n >= 12) f.push('roofjump');
    if (n >= 15) f.push('station');
    if (n >= 20) f.push('pincer');
    if (sky > 0) f.push('jetpack');
    if (n <= 4) f.push('hints');
    return f;
  }

  function itemsFor(n, boss, sky) {
    if (n < 5) return {};
    const w = { magnet: 3, x2: 2, heart: n < 30 ? 2 : 1 };
    if (n >= 6) { w.shield = 2; w.joker = 1; w.springs = 1; }   // Joker selten: höchstens einer pro Level (ITEM_CAP)
    if (n >= 8) w.slowmo = 1;
    if (n >= 10) w.chest = 1;
    if (n >= 12) w.board = 1;
    if (n >= 40) w.shield = 3;
    if (boss === 'noSlow') delete w.slowmo;
    if (sky > 0) w.jetpack = 1;   // nur Info: der Rucksack kommt über den Abschnitt „Raketenstart“
    return w;
  }

  function makeDefs() {
    const list = [];
    let n = 0;
    WORLD_IDS.forEach((wid, wi) => {
      const cnt = WORLD_SIZE[wi];
      for (let k = 0; k < cnt; k++) {
        n++;
        const [name, twist, focus, boss] = TEXT[n - 1];
        const p = (n - 1) / 99, wf = cnt > 1 ? k / (cnt - 1) : 0, wob = n > 4 ? wf - 0.5 : 0;
        const ease = Math.pow(p, 0.95);
        let s0 = 9 + 10 * ease + 0.35 * wob, s1 = 10 + 14 * ease + 0.5 * wob;
        if (boss) { s0 += 0.3; s1 += 0.5; }
        if (boss === 'noSlow') { s0 += 0.3; s1 += 0.3; }
        if (n === 1) { s0 = 9; s1 = 10; }
        if (n === 100) { s0 = 19; s1 = 24; }
        let gates = n <= 4 ? [5, 5, 6, 6][n - 1] : Math.round(6 + 8 * p);
        if (boss) gates += boss === 'gateChain' ? 2 : 1;
        if (n === 100) gates = 14;
        gates = Math.min(14, gates);
        let density = n <= 4 ? 0.1 + 0.04 * (n - 1) : 0.2 + 0.74 * Math.pow(p, 0.9) + 0.07 * wob + (boss ? 0.05 : 0);
        density = U.clamp(r2(density), 0.1, 0.97);
        let gateGap = U.lerp(9.5, 7.0, p);
        if (boss === 'gateChain') gateGap = Math.max(6.5, gateGap * 0.82);
        const sky = skyGatesFor(n, boss);
        list.push({
          num: n, world: wid, worldIndex: wi, name, twist,
          gates, speed: [r1(Math.min(s0, 19)), r1(Math.min(s1, 24))], density,
          features: featuresFor(n, sky), items: itemsFor(n, boss, sky),
          skyGates: sky, miniGame: MINI[(k + (n - 1 - k) + 3 * wi) % 8], boss: !!boss, bossMode: boss || null,
          focus: focus.slice(), gateGap: r2(gateGap), seed: U.hash('VR3-Level-' + n),
        });
      }
    });
    return list;
  }

  // ---------------------------------------------------------------------------------------------
  // Tempo
  // ---------------------------------------------------------------------------------------------
  function speedAt(def, length, wz) {
    const k = length > 0 ? U.clamp(wz / length, 0, 1) : 0;
    return def.speed[0] + (def.speed[1] - def.speed[0]) * k;
  }

  function styleOf(world) {
    const W = (VR.Worlds || []).find && (VR.Worlds || []).find(w => w && w.id === world);
    return (W && W.trainStyle) || world;
  }

  // ---------------------------------------------------------------------------------------------
  // Muster-Kontext: sammelt Objekte eines Abschnitts
  // ---------------------------------------------------------------------------------------------
  class Ctx {
    constructor(B, z, v) {
      this.B = B; this.r = B.r; this.z = z; this.v = v; this.d = B.def.density;
      this.lvl = B.def.num; this.mode = B.mode; this.objs = []; this.room = Infinity;
    }
    has(f) { return this.B.feats.has(f); }
    T(s) { return s * this.v; }
    rnd(a, b) { return a + this.r() * (b - a); }
    rint(a, b) { return Math.floor(a + this.r() * (b - a + 1)); }
    chance(p) { return this.r() < p; }
    pick(a) { return a[Math.floor(this.r() * a.length)]; }
    shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    lerpD(a, b) { return U.lerp(a, b, this.d); }
    // Reihenzahl an den verfügbaren Platz anpassen (sp: Reihenabstand, over: fester Anteil des Musters)
    fit(n, sp, over, min) { return Math.max(min, Math.min(n, Math.floor((this.room - over) / sp) + 1)); }
    lane() { return this.pick(LANES); }
    others(l) { return LANES.filter(x => x !== l); }
    adj(l) { return LANES.filter(x => Math.abs(x - l) === 1); }
    add(o) { o.wz = r2(o.wz); this.objs.push(o); return o; }
    low(l, z) { return this.add({ type: 'low', lane: l, wz: z }); }
    high(l, z) { return this.add({ type: 'high', lane: l, wz: z }); }
    full(l, z) { return this.add({ type: 'full', lane: l, wz: z }); }
    train(l, z, len) {
      len = U.clamp(Math.round(len * 2) / 2, 8, 24);
      return this.add({ type: 'train', lane: l, wz: z, len, speed: 0, style: this.B.style, cars: Math.max(1, Math.round(len / 7)) });
    }
    rampTrain(l, z, len) {
      const rz = r2(z);
      this.add({ type: 'ramp', lane: l, wz: rz, len: RL });
      return this.train(l, rz + RL, len);
    }
    // Zugkette ohne Lücke von a bis b (Dach durchgehend begehbar); withRamp: Rampe ab a
    span(l, a, b, withRamp) {
      let cur = a;
      if (withRamp) { this.add({ type: 'ramp', lane: l, wz: r2(a), len: RL }); cur = r2(a) + RL; }
      const tot = Math.max(8, b - cur), k = Math.ceil(tot / 24), len = Math.max(8, Math.round(tot / k * 2) / 2);
      const out = [];
      for (let j = 0; j < k; j++) { const t = this.train(l, cur, len); out.push(t); cur = t.wz + t.len; }
      return out;
    }
    // fahrender Zug, der den Spieler an Stelle M trifft (Front)
    moving(l, M, len, s) {
      s = r1(U.clamp(s, 3, 11));
      len = U.clamp(Math.round(len * 2) / 2, 8, 24);
      const wz0 = M + s * MOVE_TRIGGER / (this.v + s);
      return this.add({ type: 'train', lane: l, wz: wz0, len, speed: s, style: this.B.style, cars: Math.max(1, Math.round(len / 7)) });
    }
    coin(l, z, y = 0.9) { return this.add({ type: 'coin', lane: l, wz: z, y: r2(y) }); }
    coins(l, z0, z1, y = 0.9, step = 2.6) { for (let z = z0; z <= z1 + 0.01; z += step) this.coin(l, z, y); }
    arc(l, zc, y0 = 0.9, h = 1.7) {
      const half = Math.max(3.2, this.v * 0.3);
      for (let k = -2; k <= 2; k++) this.coin(l, zc + k * half / 2, y0 + h * (1 - (k / 2) * (k / 2)));
    }
    rampCoins(l, rz) { for (const dz of [0.8, 2.3, 3.8]) this.coin(l, rz + dz, 0.9 + TH * dz / RL); }
    roofCoins(t, a, b) { this.coins(t.lane, a != null ? a : t.wz + 1.5, b != null ? b : t.wz + t.len - 1.2, TH + 0.9); }
    item(kind, l, z, y = 1.0) { return inFlight(this.B, z, this.v) ? null : this.add({ type: 'item', lane: l, wz: z, kind, y }); }
    randomItem(l, z, y) {
      if (inFlight(this.B, z, this.v)) return null;   // unter dem Raketenflug käme man nicht heran
      const k = pickItemKind(this.B, this);
      return k ? this.item(k, l, z, y) : null;
    }
    hint(need, at, text, icon) {
      if (this.lvl > 4) return;
      this.add({ type: 'hint', lane: 0, wz: at - this.T(1.6), at: r2(at), text, icon, need });
    }
    // Ende des Abschnitts (inkl. Landefläche hinter Dächern und Fahrweg fahrender Züge)
    extent() {
      let e = this.z;
      for (const o of this.objs) {
        let x;
        if (o.type === 'train') {
          if (o.speed) { const m = this.meet(o); x = m.M + m.lb + this.T(0.6); }
          else x = o.wz + o.len + this.T(0.6);
        }
        else if (o.type === 'ramp') x = o.wz + RL;
        else if (o.type === 'hint' || o.type === 'skygate') continue;
        else x = o.wz + 0.6;
        if (x > e) e = x;
      }
      return e;
    }
    // Treffpunkt M und Blocklänge lb (in Spieler-Koordinaten) eines fahrenden Zugs
    meet(o) { const s = o.speed, v = this.v; return { M: o.wz - s * MOVE_TRIGGER / (v + s), lb: o.len * v / (v + s) }; }
    // Ende inkl. kompletter Fahrwege (die Spur muss bis dahin leer bleiben)
    hardEnd() { let e = this.extent(); for (const o of this.objs) if (o.type === 'train' && o.speed) e = Math.max(e, o.wz + o.len + 1); return e; }
    // Münzen/Items entfernen, die in einem Hindernis stecken würden
    finalize() {
      const obst = this.objs.filter(o => isObstacle(o.type));
      const vm = () => this.v;
      this.objs = this.objs.filter(o => {
        if (o.type !== 'coin' && o.type !== 'item') return true;
        return !pickupConflict(o, obst, vm);
      });
    }
  }

  // Höchstzahl je Item-Art pro Level (Joker nur einmal: sonst leuchtet die Lösung an zu vielen Toren)
  const ITEM_CAP = { joker: 1, chest: 1, board: 1, heart: 2, shield: 2, slowmo: 2, springs: 3, x2: 3, magnet: 3 };
  // Ziel-Anzahl zufälliger Items pro Level (ohne Raketenrucksack): steigt von 4 auf 8
  function itemTarget(def) { return def.num < 5 ? 0 : Math.round(U.lerp(4, 8, (def.num - 1) / 99)); }
  // Items im Level (bereits übernommen + im gerade gebauten Abschnitt P)
  function itemCounts(B, P) {
    const c = Object.assign({}, B.items);
    if (P) for (const o of P.objs) if (o.type === 'item' && o.kind !== 'jetpack') { c[o.kind] = (c[o.kind] || 0) + 1; c._all = (c._all || 0) + 1; }
    return c;
  }
  // liegt z unter dem Raketenrucksack-Flug? (dort fliegt der Spieler über Boden-Items hinweg)
  function inFlight(B, z, v) { return B.jet.some(jp => z >= jp - 2 && z <= jp + v * (JET_MIN + 2)); }
  // Item-Art nach Gewicht ziehen; P: aktueller Abschnitt (optional). null = keins mehr (Obergrenze erreicht)
  function pickItemKind(B, P) {
    const w = B.def.items || {}, c = itemCounts(B, P);
    if ((c._all || 0) >= itemTarget(B.def) + 2) return null;
    const ok = k => k !== 'jetpack' && w[k] > 0 && (c[k] || 0) < (ITEM_CAP[k] || 3) && !(k === 'joker' && B.noJoker);
    let tot = 0;
    for (const k in w) if (ok(k)) tot += w[k];
    if (!tot) return null;
    let x = B.r() * tot;
    for (const k in w) {
      if (!ok(k)) continue;
      x -= w[k];
      if (x <= 0) return k;
    }
    return null;
  }

  const isObstacle = t => t === 'train' || t === 'ramp' || t === 'low' || t === 'high' || t === 'full';

  // Münze/Item steckt in einem Hindernis? (obst: Hindernisse, vMove(z): Spielertempo für fahrende Züge)
  function pickupConflict(o, obst, vMove) {
    const y = o.y != null ? o.y : 0.9;
    for (const b of obst) {
      if (b.lane !== o.lane) continue;
      const dz = o.wz - b.wz;
      switch (b.type) {
        case 'train':
          if (b.speed) {
            const sw = sweepOf(b, vMove);
            if (o.wz >= sw[0] - 1 && o.wz <= sw[1] + 1 && y < C.JET_Y - 1) return 'Fahrweg';
          } else if (dz >= -0.4 && dz <= b.len + 0.4 && y < TH + 0.4) return 'Zug';
          break;
        case 'ramp':
          if (dz >= -0.2 && dz <= RL + 0.2 && y < TH * U.clamp(dz / RL, 0, 1) + 0.35) return 'Rampe';
          break;
        case 'low': if (Math.abs(dz) < 0.9 && y < 1.5) return 'Hürde'; break;
        case 'high': if (Math.abs(dz) < 0.9 && y > 0.95 && y < 3.0) return 'Stange'; break;
        case 'full': if (Math.abs(dz) < 0.9 && y < 2.9) return 'Wand'; break;
      }
    }
    return null;
  }

  // Fahrweg eines fahrenden Zugs in Spieler-Koordinaten: [frühester Treffpunkt, Startposition + Länge]
  function sweepOf(t, vMove) {
    const v = vMove(t.wz), s = t.speed;
    return [t.wz - s * MOVE_TRIGGER / (v + s), t.wz + t.len];
  }

  // ---------------------------------------------------------------------------------------------
  // Abschnitts-Muster (Bibliothek)
  // ---------------------------------------------------------------------------------------------
  // need: benötigte features · min: ab Level · w: Grundgewicht · fn(P) legt Objekte ab P.z an
  const PATTERNS = [
    { id: 'hurdles', name: 'Hürdenlauf', need: ['low'], min: 1, w: 3, fn(P) {
      const n = P.rint(2 + Math.round(P.d), 2 + Math.round(3.4 * P.d)), sp = P.T(P.lerpD(1.75, 1.2));
      let z = P.z + P.T(0.3), cl = P.lane();
      for (let i = 0; i < n; i++, z += sp) {
        if (P.has('full') && P.chance(0.45)) {
          const f = P.lane();
          for (const l of LANES) l === f ? P.full(l, z) : P.low(l, z);
          if (cl === f) cl = P.pick(P.adj(f));
        } else for (const l of LANES) P.low(l, z);
        P.arc(cl, z);
      }
    } },
    { id: 'duck', name: 'Duck-Gasse', need: ['high'], min: 1, w: 3, fn(P) {
      const n = P.rint(2 + Math.round(P.d), 2 + Math.round(3.4 * P.d)), sp = P.T(P.lerpD(1.75, 1.2));
      let z = P.z + P.T(0.3), cl = P.lane();
      for (let i = 0; i < n; i++, z += sp) {
        if (P.has('full') && P.chance(0.45)) {
          const f = P.lane();
          for (const l of LANES) l === f ? P.full(l, z) : P.high(l, z);
          if (cl === f) cl = P.pick(P.adj(f));
        } else for (const l of LANES) P.high(l, z);
        P.coins(cl, z - 2.6, z + 2.6, 0.55);
      }
    } },
    { id: 'hilo', name: 'Hoch-Tief', need: ['low', 'high'], min: 2, w: 2, fn(P) {
      const n = P.rint(3, 3 + Math.round(2 * P.d)), sp = P.T(P.lerpD(1.7, 1.2));
      let z = P.z + P.T(0.3), up = P.chance(0.5);
      const cl = P.lane();
      for (let i = 0; i < n; i++, z += sp, up = !up) {
        for (const l of LANES) up ? P.low(l, z) : P.high(l, z);
        if (up) P.arc(cl, z); else P.coins(cl, z - 2.6, z + 2.6, 0.55);
      }
    } },
    { id: 'wall', name: 'Mauer mit Lücke', need: ['full'], min: 2, w: 3, fn(P) {
      const sp = P.T(P.lerpD(1.6, 1.05)), n = P.fit(P.rint(2 + Math.round(2 * P.d), 3 + Math.round(4 * P.d)), sp, P.T(0.5), 2);
      let z = P.z + P.T(0.3), g = P.lane(), prevExtra = true, prevG = null;
      for (let i = 0; i < n; i++, z += sp) {
        if (i > 0 && P.chance(P.lerpD(0.6, 0.95))) {
          const far = sp >= P.T(1.4);
          g = P.pick(LANES.filter(l => l !== g && (far || Math.abs(l - g) === 1)));
        }
        for (const l of P.others(g)) P.full(l, z);
        const extra = P.d > 0.45 && P.has('low') && g === prevG && !prevExtra && sp >= P.T(1.1) && P.chance(0.4);
        if (extra) { if (P.chance(0.5)) { P.low(g, z); P.arc(g, z); } else { P.high(g, z); P.coins(g, z - 2.6, z + 2.6, 0.55); } }
        else P.coins(g, z - sp * 0.45, z + 1, 0.9);
        prevExtra = extra; prevG = g;
      }
    } },
    { id: 'slalom', name: 'Slalom', need: ['full'], min: 2, w: 2, fn(P) {
      const sp = P.T(P.lerpD(1.45, 1.0)), n = P.fit(P.rint(4 + Math.round(2 * P.d), 5 + Math.round(4 * P.d)), sp, P.T(0.5), 3);
      const snake = [-1, 0, 1, 0];
      let o = P.rint(0, 3), z = P.z + P.T(0.3);
      for (let i = 0; i < n; i++, z += sp, o++) {
        const g = snake[o % 4];
        for (const l of P.others(g)) P.full(l, z);
        P.coins(g, z - sp * 0.4, z + 1, 0.9);
      }
    } },
    { id: 'seesaw', name: 'Wechselbad', need: ['full'], min: 5, w: 2, fn(P) {
      const sp = P.T(P.lerpD(1.85, 1.35)), n = P.fit(P.rint(3 + Math.round(P.d), 3 + Math.round(3 * P.d)), sp, P.T(0.5), 2);
      let g = P.pick([-1, 1]), z = P.z + P.T(0.3);
      for (let i = 0; i < n; i++, z += sp, g = -g) {
        for (const l of P.others(g)) P.full(l, z);
        P.coins(g, z - sp * 0.35, z + 1, 0.9);
      }
    } },
    { id: 'zigzag', name: 'Zickzack-Münzen', need: ['full'], min: 3, w: 1.5, fn(P) {
      const n = P.rint(4, 6), seg = P.T(P.lerpD(1.35, 1.0));
      let l = P.lane(), z = P.z + P.T(0.3);
      for (let i = 0; i < n; i++) {
        const prev = l;
        l = P.pick(P.adj(l));
        if (i > 0) P.full(prev, z + seg * 0.5);
        P.coins(l, z, z + seg - 1, 0.9, 2.2);
        z += seg;
      }
    } },
    { id: 'crossing', name: 'Kreuzung', need: ['low', 'high', 'full'], min: 4, w: 2, fn(P) {
      const n = P.rint(2 + Math.round(P.d), 2 + Math.round(3.5 * P.d)), sp = P.T(P.lerpD(2.0, 1.65));
      let z = P.z + P.T(0.3);
      for (let i = 0; i < n; i++, z += sp) {
        const t = P.shuffle(['low', 'high', 'full']);
        LANES.forEach((l, j) => {
          P[t[j]](l, z);
          if (t[j] === 'low') P.arc(l, z);
          if (t[j] === 'high') P.coins(l, z - 2.6, z + 2.6, 0.55);
        });
      }
    } },
    { id: 'double', name: 'Doppelsperre', need: ['low', 'high', 'full'], min: 5, w: 1.5, fn(P) {
      const z1 = P.z + P.T(0.3), z2 = z1 + P.T(P.lerpD(1.7, 1.45)), z3 = z2 + P.T(P.lerpD(1.75, 1.45));
      for (const l of LANES) P.low(l, z1);
      const g = P.lane();
      for (const l of P.others(g)) { P.full(l, z2); P.full(l, z3); }
      P.high(g, z3);
      P.arc(g, z1);
      P.coins(g, z2 - 3, z2 + 2, 0.9);
      P.coins(g, z3 - 2.6, z3 + 2.6, 0.55);
    } },
    { id: 'tunnel', name: 'Sperren-Tunnel', need: ['high', 'trains'], min: 6, w: 1.5, fn(P) {
      const c = P.lane(), sp = P.T(P.lerpD(1.5, 1.15)), n = P.fit(P.rint(3 + Math.round(P.d), 3 + Math.round(3 * P.d)), sp, P.T(2.7), 2);
      const a = P.z + P.T(0.3), first = a + P.T(1.0), b = first + (n - 1) * sp + P.T(0.7);
      for (const l of P.others(c)) P.span(l, a, b, false);
      for (let i = 0; i < n; i++) { const z = first + i * sp; P.high(c, z); P.coins(c, z - 2.6, z + 2.6, 0.55); }
    } },
    { id: 'narrow', name: 'Engpass', need: ['trains', 'low', 'high'], min: 6, w: 1.5, fn(P) {
      const sp = P.T(P.lerpD(1.6, 1.2)), n = P.fit(P.rint(3 + Math.round(P.d), 4 + Math.round(2 * P.d)), sp, P.T(2.7), 2);
      const a = P.z + P.T(0.3), first = a + P.T(1.0), b = first + (n - 1) * sp + P.T(0.7);
      const rampSide = P.has('ramps') && P.d > 0.45 && P.chance(0.5) ? P.pick([-1, 1]) : 0;
      for (const l of [-1, 1]) {
        const tr = P.span(l, a, b, l === rampSide);
        if (l === rampSide) { P.rampCoins(l, a); for (const t of tr) P.roofCoins(t); }
      }
      let up = P.chance(0.5);
      for (let i = 0; i < n; i++, up = !up) {
        const z = first + i * sp;
        if (up) { P.low(0, z); P.arc(0, z); } else { P.high(0, z); P.coins(0, z - 2.6, z + 2.6, 0.55); }
      }
    } },
    { id: 'parade', name: 'Zug-Parade', need: ['trains'], min: 3, w: 3, fn(P) {
      const nb = P.rint(1, 1 + Math.round(2 * P.d));
      let z = P.z + P.T(0.2), f = P.lane();
      for (let b = 0; b < nb; b++) {
        if (b > 0) f = P.chance(0.7) ? P.pick(P.adj(f)) : P.pick(P.others(f));
        const len = P.rnd(10, 14 + 9 * P.d);
        let end = z, roof = false;
        const mv = P.has('moving') && P.chance(P.mode === 'moving' ? 0.7 : 0.2) ? P.pick(P.others(f)) : null;
        for (const l of P.others(f)) {
          const off = P.d > 0.3 ? P.T(P.rnd(0, 0.45)) : 0;
          let t;
          if (l === mv) { t = P.moving(l, z + off + P.T(0.4), P.rnd(10, 16), P.rnd(4, 6) + 3 * P.d); end = Math.max(end, z + off + P.T(0.4) + t.len * 0.7); continue; }
          if (P.has('ramps') && P.chance(0.28)) { t = P.rampTrain(l, z + off, len); P.rampCoins(l, z + off); P.roofCoins(t); roof = true; }
          else t = P.train(l, z + off, len);
          end = Math.max(end, t.wz + t.len);
        }
        if (P.d > 0.4) {
          for (let bz = z + P.T(0.7); bz < end - 3; bz += P.T(P.lerpD(1.8, 1.25))) {
            if (P.chance(0.75)) { if (P.chance(0.5)) { P.low(f, bz); P.arc(f, bz); } else { P.high(f, bz); P.coins(f, bz - 2.6, bz + 2.6, 0.55); } }
          }
        } else P.coins(f, z - 2, end, 0.9);
        if (mv != null) break;   // Fahrweg des entgegenkommenden Zugs bleibt frei
        z = end + P.T(roof ? 1.35 : P.lerpD(1.3, 1.0));
      }
    } },
    { id: 'stairs', name: 'Zug-Treppe', need: ['ramps'], min: 6, w: 2, fn(P) {
      const a = P.pick([-1, 1]), m = 0, c = -a, z0 = P.z + P.T(0.2);
      const A = P.rampTrain(a, z0, P.rnd(10, 13));
      const bS = A.wz + Math.min(P.T(0.55), A.len * 0.4);
      const B = P.train(m, bS, Math.min(24, A.wz + A.len + P.T(P.lerpD(1.1, 0.9)) - bS));
      const cS = B.wz + Math.min(P.T(0.55), B.len * 0.4);
      const Cc = P.train(c, cS, Math.min(24, B.wz + B.len + P.T(1.0) - cS));
      P.rampCoins(a, z0);
      P.roofCoins(A, A.wz + 1, A.wz + A.len - 2);
      P.roofCoins(B, A.wz + A.len - 1, B.wz + B.len - 2);
      P.roofCoins(Cc, B.wz + B.len - 1, Cc.wz + Cc.len - 1.2);
      if (P.d > 0.4) P.full(a, A.wz + A.len + P.T(0.5));
    } },
    { id: 'roofrun', name: 'Dachlauf', need: ['ramps'], min: 4, w: 3, fn(P) {
      const a = P.lane(), z0 = P.z + P.T(0.2);
      const total = P.T(P.rnd(1.8, 2.6));
      const tr = P.span(a, z0, z0 + RL + total, true);
      const end = tr[tr.length - 1].wz + tr[tr.length - 1].len;
      P.rampCoins(a, z0);
      for (const t of tr) P.roofCoins(t);
      if (P.mode === 'roofs') {
        for (const l of P.others(a)) P.span(l, z0 + RL + P.T(0.15), end + P.T(0.3), false);
      } else {
        const sp = P.T(P.lerpD(1.7, 1.2));
        const ot = P.others(a);
        for (let z = z0 + RL + P.T(0.4); z < end - 2; z += sp) {
          const [x, y] = P.shuffle(ot);
          P.full(x, z);
          if (P.d > 0.25 && P.chance(0.8)) P[P.pick(['low', 'high'])](y, z);
        }
      }
    } },
    { id: 'roofhop', name: 'Dach-Hüpfer', need: ['ramps', 'roofjump'], min: 12, w: 2, fn(P) {
      const a = P.lane(), z0 = P.z + P.T(0.2);
      let cur = P.rampTrain(a, z0, P.rnd(10, 14));
      P.rampCoins(a, z0); P.roofCoins(cur);
      const k = P.rint(2, 2 + Math.round(1.5 * P.d));
      for (let j = 0; j < k; j++) {
        const g = Math.max(2.5, P.T(P.rnd(0.24, 0.3)));
        const nx = P.train(a, cur.wz + cur.len + g, P.rnd(9, 14));
        P.arc(a, cur.wz + cur.len + g / 2, TH + 0.9, 1.2);
        P.roofCoins(nx, nx.wz + 2.5);
        cur = nx;
      }
      const end = cur.wz + cur.len;
      const ot = P.shuffle(P.others(a));
      // eine Nachbarspur bleibt am Boden frei (mit Hürden), die andere wird zugestellt
      const free = Math.abs(ot[0] - a) === 1 ? ot[0] : ot[1], block = free === ot[0] ? ot[1] : ot[0];
      if (P.mode === 'roofs') P.span(free, z0 + RL + P.T(0.2), end, false);
      else for (let z = z0 + RL + P.T(0.6); z < end - 3; z += P.T(1.5)) P[P.pick(['low', 'high'])](free, z);
      P.span(block, z0 + RL + P.T(0.1), end + P.T(0.2), false);
    } },
    { id: 'roofswap', name: 'Dach-Wechsel', need: ['ramps'], min: 8, w: 2, fn(P) {
      const a = P.lane(), b = P.pick(P.adj(a)), c = LANES.find(l => l !== a && l !== b), z0 = P.z + P.T(0.2);
      const A = P.rampTrain(a, z0, P.rnd(14, 20));
      const bS = A.wz + Math.min(P.T(0.8), A.len * 0.45);
      const B = P.train(b, bS, Math.min(24, A.wz + A.len + P.T(1.2) - bS));
      P.rampCoins(a, z0);
      P.roofCoins(A, A.wz + 1, A.wz + A.len - 2);
      P.roofCoins(B, A.wz + A.len - 0.5);
      if (P.d > 0.35) P.full(a, A.wz + A.len + P.T(0.5));
      if (P.has('trains') && P.chance(0.5)) P.span(c, z0 + RL + P.T(0.2), B.wz + B.len, false);
      else for (let z = z0 + RL + P.T(0.4); z < B.wz + B.len; z += P.T(1.3)) P.full(c, z);
    } },
    { id: 'rampchoice', name: 'Rampen-Wahl', need: ['ramps', 'full'], min: 4, w: 2, fn(P) {
      const z0 = P.z + P.T(0.2), len = P.rnd(12, 18);
      const L = P.rampTrain(-1, z0, len), R = P.rampTrain(1, z0, len);
      P.rampCoins(-1, z0); P.rampCoins(1, z0);
      P.roofCoins(P.chance(0.5) ? L : R);
      for (let z = L.wz + P.T(0.1); z < L.wz + L.len; z += P.T(1.1)) P.full(0, z);
    } },
    { id: 'station', name: 'Bahnhof', need: ['ramps', 'station'], min: 15, w: 2, fn(P) {
      const ord = P.shuffle(LANES), z0 = P.z + P.T(0.2);
      const A = P.rampTrain(ord[0], z0, P.rnd(12, 18));
      P.rampCoins(ord[0], z0); P.roofCoins(A);
      for (let i = 1; i < 3; i++) {
        const l = ord[i];
        const t1 = P.train(l, A.wz + P.T(P.rnd(0.3, 1.1)), P.rnd(12, 20));
        if (P.chance(0.5)) {
          const t2 = P.train(l, t1.wz + t1.len + Math.max(2.5, P.T(P.rnd(0.24, 0.3))), P.rnd(8, 14));
          P.roofCoins(t2);
        } else {
          const rz = t1.wz + t1.len + P.T(0.6);
          P.rampTrain(l, rz, P.rnd(8, 14));
        }
      }
      if (P.chance(0.5)) P.train(ord[0], A.wz + A.len + Math.max(2.5, P.T(0.26)), P.rnd(8, 12));
    } },
    { id: 'oncoming', name: 'Gegenverkehr', need: ['moving'], min: 9, w: 3, fn(P) {
      const kmin = P.mode === 'moving' || P.B.def.focus[0] === 'oncoming' ? 2 : 1;
      const k = Math.min(3, P.rint(kmin, Math.max(kmin, 1 + Math.round(2 * P.d) + (P.mode === 'moving' ? 1 : 0))));
      const lanes = P.shuffle(LANES).slice(0, k);
      let M = P.z + P.T(0.9);
      for (const l of lanes) {
        P.moving(l, M, P.rnd(10, 16), P.rnd(4, 5.5) + 5 * P.d);
        M += P.T(P.lerpD(1.8, 1.2));
      }
      const safe = LANES.filter(l => !lanes.includes(l));
      if (safe.length) P.coins(safe[0], P.z + P.T(0.5), M, 0.9);
    } },
    { id: 'overtake', name: 'Überholspur', need: ['moving', 'ramps'], min: 10, w: 2, fn(P) {
      const a = P.lane(), b = P.pick(P.adj(a)), c = LANES.find(l => l !== a && l !== b), z0 = P.z + P.T(0.2);
      const A = P.rampTrain(a, z0, P.rnd(16, 22));
      P.rampCoins(a, z0); P.roofCoins(A);
      P.moving(b, A.wz + P.T(P.rnd(0.4, 1.0)), P.rnd(12, 18), P.rnd(4, 6) + 4 * P.d);
      for (let z = z0 + P.T(0.8); z < A.wz + A.len; z += P.T(P.lerpD(1.6, 1.2))) P[P.pick(['low', 'high', 'full'])](c, z);
    } },
    { id: 'pincer', name: 'Zug-Zange', need: ['moving', 'ramps', 'pincer'], min: 20, w: 1.5, fn(P) {
      const a = P.pick([-1, 1]), z0 = P.z + P.T(0.3);
      const A = P.rampTrain(a, z0, P.rnd(18, 22));
      P.rampCoins(a, z0); P.roofCoins(A);
      const M = A.wz + P.T(P.rnd(0.7, 1.0));
      P.moving(0, M, P.rnd(12, 16), P.rnd(4, 6) + 3 * P.d);
      P.span(-a, A.wz + P.T(0.15), A.wz + A.len + P.T(0.2), false);
    } },
    { id: 'coinarc', name: 'Münzbögen', need: ['low', 'coinsArc'], min: 5, w: 2, fn(P) {
      const k = P.rint(2, 4);
      let z = P.z + P.T(0.4), l = P.lane();
      for (let i = 0; i < k; i++, z += P.T(1.3)) {
        P.low(l, z); P.arc(l, z, 0.9, 2.0);
        l = P.pick(P.adj(l));
      }
    } },
    { id: 'coinrain', name: 'Münzregen', need: [], min: 1, w: 1.2, fn(P) {
      const len = P.T(P.rnd(2.4, 3.4)), ph = P.rnd(0, 6.28), a = P.z + P.T(0.2);
      for (let z = a; z < a + len; z += 2.4) P.coin(Math.round(Math.sin(ph + (z - a) / P.T(0.9))), z, 0.9);
      if (P.has('items') && P.chance(0.5)) P.randomItem(Math.round(Math.sin(ph + len / P.T(0.9))), a + len + 2);
    } },
    { id: 'breather', name: 'Verschnaufpause', need: [], min: 1, w: 0.8, fn(P) {
      const l = P.lane(), a = P.z + P.T(0.2), b = a + P.T(P.rnd(1.4, 2.0));
      P.coins(l, a, b, 0.9);
      if (P.has('items')) P.randomItem(l, b + 2.6);
    } },
    { id: 'treasure', name: 'Schatzgasse', need: ['trains', 'items'], min: 8, w: 1.2, fn(P) {
      const a = P.z + P.T(0.3), b = a + P.T(P.rnd(2.0, 2.6)), mid = (a + b) / 2;
      const withRamp = P.has('ramps') && P.d > 0.5;
      for (const l of [-1, 1]) {
        const tr = P.span(l, a, b, withRamp && l === 1);
        if (withRamp && l === 1) { P.rampCoins(l, a); for (const t of tr) P.roofCoins(t); }
      }
      const kind = P.B.def.items.chest && !(itemCounts(P.B, P).chest >= ITEM_CAP.chest) ? 'chest' : pickItemKind(P.B, P);
      if (kind) P.item(kind, 0, mid);
      if (P.has('low')) { P.low(0, mid - P.T(1.2)); P.arc(0, mid - P.T(1.2)); }
      if (P.d > 0.5 && P.has('high')) P.high(0, mid + P.T(1.2));
      P.coins(0, a, mid - P.T(1.2) - 4, 0.9);
    } },
    { id: 'springfield', name: 'Sprungschuh-Feld', need: ['springs', 'trains'], min: 6, w: 1.5, fn(P) {
      const l0 = P.lane();
      P.coins(l0, P.z + 1, P.z + P.T(0.3) - 2, 0.9);
      if (P.B.def.items.springs || P.has('springs')) P.item('springs', l0, P.z + P.T(0.3));
      let z = P.z + P.T(1.5), f = P.lane();
      for (let b = 0; b < 2; b++) {
        const len = P.rnd(10, 14);
        let end = z;
        for (const l of P.others(f)) { const t = P.train(l, z, len); P.roofCoins(t, t.wz + 2.5); end = Math.max(end, t.wz + t.len); }
        P.coins(f, z, end, 0.9);
        z = end + P.T(1.3);
        f = P.pick(P.others(f));
      }
    } },
    { id: 'magnetmile', name: 'Magnet-Meile', need: ['items'], min: 5, w: 1.3, fn(P) {
      const l0 = P.lane(), z0 = P.z + P.T(0.3);
      P.item(P.B.def.items.magnet ? 'magnet' : (pickItemKind(P.B, P) || 'magnet'), l0, z0);
      const a = z0 + P.T(0.6), b = a + P.T(P.rnd(2.4, 3.2));
      const bars = [];
      if (P.has('low')) for (let z = a + P.T(0.8); z < b - 2; z += P.T(1.4)) { const l = P.lane(); P.low(l, z); bars.push(l); }
      for (const l of LANES) P.coins(l, a, b, 0.9, 3.0);
    } },
    { id: 'hoprhythm', name: 'Hüpf-Rhythmus', need: ['low'], min: 3, w: 1.5, fn(P) {
      const sp = P.T(P.lerpD(1.5, 1.15)), n = P.fit(P.rint(4, 5 + Math.round(2 * P.d)), sp, P.T(0.5), 3), cl = P.lane();
      let z = P.z + P.T(0.3);
      for (let i = 0; i < n; i++, z += sp) { for (const l of LANES) P.low(l, z); P.arc(cl, z); }
    } },
    { id: 'rollrhythm', name: 'Roll-Rhythmus', need: ['high'], min: 3, w: 1.5, fn(P) {
      const sp = P.T(P.lerpD(1.5, 1.15)), n = P.fit(P.rint(4, 5 + Math.round(2 * P.d)), sp, P.T(0.5), 3), cl = P.lane();
      let z = P.z + P.T(0.3);
      for (let i = 0; i < n; i++, z += sp) { for (const l of LANES) P.high(l, z); P.coins(cl, z - 2.6, z + 2.6, 0.55); }
    } },
    // kurze Füll-Muster (passen in Restlücken vor einem Tor)
    { id: 'singlerow', name: 'Einzel-Reihe', need: ['low', 'high'], min: 2, w: 0.8, fn(P) {
      const n = P.rint(1, 1 + Math.round(P.d)), sp = P.T(P.lerpD(1.95, 1.65));
      let z = P.z + P.T(0.25);
      for (let i = 0; i < n; i++, z += sp) {
        const kinds = P.has('full') ? ['low', 'high', 'full'] : ['low', 'high'];
        const open = P.lane();
        for (const l of LANES) {
          const k = l === open ? P.pick(['low', 'high']) : P.pick(kinds);
          P[k](l, z);
          if (k === 'low') P.arc(l, z); else if (k === 'high') P.coins(l, z - 2.6, z + 2.6, 0.55);
        }
      }
    } },
    { id: 'trainpair', name: 'Wagen-Paar', need: ['trains'], min: 3, w: 0.8, fn(P) {
      const f = P.lane(), z = P.z + P.T(0.25), len = P.rnd(8, 10 + 4 * P.d);
      for (const l of P.others(f)) P.train(l, z + (P.d > 0.4 ? P.T(P.rnd(0, 0.3)) : 0), len);
      if (P.d > 0.45) { P.low(f, z + len * 0.5); P.arc(f, z + len * 0.5); } else P.coins(f, z, z + len, 0.9);
    } },
    { id: 'quickroof', name: 'Kurz-Dach', need: ['ramps'], min: 4, w: 0.8, fn(P) {
      const a = P.lane(), z = P.z + P.T(0.2);
      const t = P.rampTrain(a, z, P.rnd(8, 11));
      P.rampCoins(a, z); P.roofCoins(t);
      for (const l of P.others(a)) if (P.chance(0.5 + 0.4 * P.d)) P[P.pick(P.has('full') ? ['low', 'high', 'full'] : ['low', 'high'])](l, t.wz + P.T(0.2));
    } },
  ];
  const PAT = {};
  for (const p of PATTERNS) PAT[p.id] = p;

  // Tutorial-Einstiege (nur L1–4, mit Hinweisen)
  const INTRO = {
    jump(P) {
      const z = P.z + P.T(1.9);
      for (const l of LANES) P.low(l, z);
      P.arc(0, z, 0.9, 1.8);
      P.hint('jump', z, 'Wisch nach oben – spring über die Hürde!', '⬆️');
    },
    roll(P) {
      const z = P.z + P.T(1.9);
      for (const l of LANES) P.high(l, z);
      P.coins(0, z - 5, z + 3, 0.55);
      P.hint('roll', z, 'Wisch nach unten – roll unter der Stange durch!', '⬇️');
    },
    wall(P) {
      const z = P.z + P.T(1.9);
      P.full(0, z);
      P.coins(-1, z - 8, z + 3); P.coins(1, z - 8, z + 3);
      P.hint('lane', z, 'Eine Wand! Wisch zur Seite und lauf vorbei.', '↔️');
    },
    train(P) {
      const z = P.z + P.T(1.9);
      const t = P.train(0, z, 12);
      P.coins(-1, z - 6, t.wz + t.len, 0.9);
      P.hint('lane', z, 'Da steht ein Wagen! Wisch zur Seite.', '↔️');
    },
    ramp(P) {
      const rz = P.z + P.T(1.9);
      const A = P.rampTrain(-1, rz, 16);
      P.train(0, A.wz, 16); P.train(1, A.wz, 16);
      P.coins(-1, rz - 8, rz - 1.5, 0.9);
      P.rampCoins(-1, rz); P.roofCoins(A);
      P.hint('left', rz, 'Wisch nach links zur Rampe – rauf aufs Dach!', '⬅️');
    },
  };
  const INTRO_BY_LEVEL = { 1: ['jump', 'roll'], 2: ['wall'], 3: ['train'], 4: ['ramp'] };

  // ---------------------------------------------------------------------------------------------
  // Streckenbau
  // ---------------------------------------------------------------------------------------------
  function patternWeight(B, p) {
    const def = B.def;
    if (def.num < p.min) return 0;
    for (const f of p.need) if (!B.feats.has(f)) return 0;
    let w = p.w;
    if (p.id === 'coinrain' || p.id === 'breather') w *= 1 - 0.85 * def.density;
    if (def.focus.includes(p.id)) w *= def.boss ? 5 : 3.5;
    if (B.mode === 'moving' && /^(oncoming|overtake|pincer)$/.test(p.id)) w *= 3;
    if (B.mode === 'roofs' && /^(stairs|station|roofrun|roofhop|roofswap|rampchoice)$/.test(p.id)) w *= 3;
    const last = B.used.slice(-3);
    if (last[last.length - 1] === p.id) w *= 0.05;
    else if (last.includes(p.id)) w *= 0.35;
    return w;
  }

  function choose(B, z, limit, v) {
    const cands = PATTERNS.map(p => ({ p, w: patternWeight(B, p) })).filter(c => c.w > 0);
    for (let tries = 0; tries < 9 && cands.length; tries++) {
      let tot = 0;
      for (const c of cands) tot += c.w;
      let x = B.r() * tot, idx = 0;
      for (; idx < cands.length - 1; idx++) { x -= cands[idx].w; if (x <= 0) break; }
      const c = cands.splice(idx, 1)[0];
      const P = tryPattern(B, c.p.fn, c.p, z, limit, v);
      if (P) return P;
    }
    // Restlücke: kurze Füll-Muster (in zufälliger Reihenfolge), zuletzt eine Verschnaufpause
    const shorts = ['singlerow', 'trainpair', 'quickroof'].filter(id => patternWeight(B, PAT[id]) > 0);
    for (let i = shorts.length - 1; i > 0; i--) { const j = Math.floor(B.r() * (i + 1)); const t = shorts[i]; shorts[i] = shorts[j]; shorts[j] = t; }
    for (const id of shorts) { const P = tryPattern(B, PAT[id].fn, PAT[id], z, limit, v); if (P) return P; }
    return tryPattern(B, PAT.breather.fn, PAT.breather, z, limit, v) || null;
  }

  function tryPattern(B, fn, pat, z, limit, v) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const P = new Ctx(B, z, v);
      P.pat = pat; P.room = limit - z;
      fn(P);
      P.finalize();
      if (!P.objs.length) return null;
      const end = P.extent();
      if (end > limit || P.hardEnd() > B.hardLimit) continue;
      if (B.res.some(r => P.objs.some(o => o.lane === r.lane && o.type !== 'hint' && o.wz + (o.len || 0) >= r.a && o.wz <= r.b))) continue;
      if (!localOK(B, P, end)) continue;
      P.end = end; P.pat = pat;
      return P;
    }
    return null;
  }

  // Prüft einen einzelnen Abschnitt: keine Konflikte, aus JEDER Spur heraus schaffbar, keine Dachfallen.
  // Die Prüfung beginnt beim vorherigen Abschnitt, damit auch die Nahtstelle zwischen zwei Mustern geprüft ist.
  function localOK(B, P, end) {
    const vm = () => P.v;
    if (objectErrors(P.objs, vm, true).length) return false;
    const prev = B.sections.length ? B.sections[B.sections.length - 1] : null;
    const z0 = prev && prev.z1 > P.z - P.T(4) ? Math.min(P.z - P.T(1.0), prev.z0 - P.T(1.0)) : P.z - P.T(1.0);
    const z1 = end + P.T(1.0);
    const ctx = B.objs.filter(o => isObstacle(o.type) && o.wz + (o.len || 0) + 1 >= z0 && o.wz <= z1);
    const all = ctx.length ? ctx.concat(P.objs) : P.objs;
    for (const f of [V_MARGIN, 0.6]) {
      const S = solve(all, z0, z1, () => P.v * f, vm, { startAll: true });
      if (!S.reached) return false;
      for (let li = 0; li < 3; li++) if (!S.alive(0, li)) return false;
      // jede Spur, in der man vor dem Abschnitt sein kann, muss weiterführen (keine Sackgasse an der Nahtstelle)
      const ie = S.cell(P.z - P.T(0.8));
      for (let li = 0; li < 3; li++) if (S.reachable(ie, li) && !S.alive(ie, li)) return false;
      if (S.roofTraps().length) return false;
    }
    return true;
  }

  function countItem(B, o) {
    if (o.type !== 'item' || o.kind === 'jetpack') return;
    B.items[o.kind] = (B.items[o.kind] || 0) + 1; B.items._all = (B.items._all || 0) + 1;
  }

  function commit(B, P) {
    for (const o of P.objs) {
      B.objs.push(o); countItem(B, o);
      if (o.type === 'train' && o.speed) B.res.push({ lane: o.lane, a: P.meet(o).M - 2, b: o.wz + o.len + 2 });
    }
    B.used.push(P.pat ? P.pat.id : 'intro');
    B.sections.push({ id: P.pat ? P.pat.id : 'intro', name: P.pat ? P.pat.name : 'Einführung', z0: r2(P.z), z1: r2(P.end) });
  }

  function build(def) {
    const B = { def, r: U.seeded(def.seed), objs: [], sections: [], used: [], mode: def.bossMode || null, style: styleOf(def.world), feats: new Set(def.features), jet: [], focusQ: [], focusTries: 0, res: [], hardLimit: 0, items: { _all: 0 }, noJoker: false };
    B.focusQ = def.focus.filter(id => PAT[id] && def.num >= PAT[id].min && PAT[id].need.every(f => B.feats.has(f)));
    const s0 = def.speed[0], s1 = def.speed[1];
    // Zeitplan in Sekunden
    const intro = def.num <= 4 ? 3.0 : 2.4;
    const jetIdx = def.skyGates > 0 ? Math.max(1, Math.floor(def.gates / 2)) : -1;
    const spans = [];
    // Raketen-Abschnitt: Platz für alle Himmels-Tore (Engine fragt sie im Abstand von 3,4 s, 3 Tore → ~11 s Flug)
    const jetSpan = 13.5 + Math.max(0, def.skyGates - 2) * 2.0;
    for (let k = 0; k <= def.gates; k++) spans.push(k === jetIdx ? Math.max(def.gateGap, jetSpan) : k === def.gates ? Math.max(5, def.gateGap * 0.75) : def.gateGap);
    const total = intro + spans.reduce((a, b) => a + b, 0);
    const L = Math.abs(s1 - s0) < 1e-6 ? total * s0 : total * (s1 - s0) / Math.log(s1 / s0);
    const kk = (s1 - s0) / L;
    const zOf = t => Math.abs(kk) < 1e-9 ? s0 * t : s0 / kk * (Math.exp(kk * t) - 1);
    const length = Math.round(L);
    const vAt = z => speedAt(def, length, z);
    const gz = [];
    let t = intro;
    for (let k = 0; k < def.gates; k++) { t += spans[k]; gz.push(Math.round(zOf(t))); }
    const pre = z => Math.max(GATE_FREE + 2, vAt(z) * 0.95);   // vor dem Tor: Zeit, die Antwort-Spur zu wählen
    const post = z => GATE_FREE + 2 + vAt(z) * 0.25;
    const intros = (INTRO_BY_LEVEL[def.num] || []).slice();

    const target = itemTarget(def);
    for (let k = 0; k <= def.gates; k++) {
      // Joker nicht direkt vor dem Raketenrucksack (seine Ladungen gingen an die Himmels-Tore) und nicht nach dem vorletzten Tor
      B.noJoker = k === jetIdx - 1 || k === jetIdx || k >= def.gates - 1;
      const a = k === 0 ? zOf(intro) : gz[k - 1] + post(gz[k - 1]);
      const b = k < def.gates ? gz[k] - pre(gz[k]) : length - vAt(length) * 1.2;
      const v = vAt(b);
      B.hardLimit = k < def.gates ? gz[k] - GATE_FREE - 1.5 : length - 4;
      let z = a;
      if (k === jetIdx) z = placeRocket(B, z, v);
      if (k === 0) {
        while (intros.length) {
          const fn = INTRO[intros.shift()];
          const P = tryPattern(B, fn, null, z, b, v);
          if (!P) break;
          commit(B, P);
          z = P.end + v * 1.6;
        }
      }
      let guard = 0;
      while (b - z > v * 1.2 && guard++ < 80) {
        // Schwerpunkt-Muster aus dem Twist-Text kommen garantiert (früh im Level) vor
        let P = null;
        if (B.focusQ.length) {
          const fp = PAT[B.focusQ[0]];
          P = tryPattern(B, fp.fn, fp, z, b, v);
          if (P || B.focusTries++ > 6) { B.focusQ.shift(); B.focusTries = 0; }
        }
        if (!P) P = choose(B, z, b, v);
        if (!P) break;
        commit(B, P);
        const gap = v * U.lerp(1.5, 0.75, def.density);
        if (B.feats.has('items') && gap > 7) {
          // Item-Wahrscheinlichkeit nach Soll: hinter dem anteiligen Ziel → häufiger, über dem Ziel → seltener
          const n = B.items._all, due = target * U.clamp(P.end / length, 0, 1);
          let pr = U.lerp(0.22, 0.4, def.density);
          if (n >= target + 2) pr = 0;
          else if (n >= target) pr *= 0.35;
          else if (n < due - 0.5) pr = 0.8;
          if (B.r() < pr && !inFlight(B, P.end + gap * 0.5, v)) {
            const kind = pickItemKind(B);
            const iz = r2(P.end + gap * 0.5), free = LANES.filter(l => !B.res.some(r => r.lane === l && iz >= r.a && iz <= r.b));
            if (kind && free.length) { const o = { type: 'item', lane: free[Math.floor(B.r() * free.length)], wz: iz, kind, y: 1.0 }; B.objs.push(o); countItem(B, o); }
          }
        }
        z = P.end + gap;
      }
    }
    B.noJoker = false;
    if (B.feats.has('items')) fillItems(B, gz, length, vAt, jetIdx);
    for (const g of gz) B.objs.push({ type: 'gate', lane: 0, wz: g });
    B.objs.push({ type: 'finish', lane: 0, wz: length });
    const order = { hint: 0, gate: 1, skygate: 1, ramp: 2, train: 3, low: 4, high: 4, full: 4, item: 5, coin: 6, finish: 7 };
    B.objs.sort((p, q) => p.wz - q.wz || (order[p.type] - order[q.type]) || p.lane - q.lane);
    return { length, objects: B.objs, sections: B.sections };
  }

  // Fehlende Items nachsetzen: in freie Lücken zwischen Abschnitten, möglichst weit weg von vorhandenen Items
  function fillItems(B, gz, length, vAt, jetIdx) {
    const target = itemTarget(B.def);
    if (B.items._all >= target) return;
    const obst = B.objs.filter(o => isObstacle(o.type));
    const blocked = [];   // Tor-Zonen, Raketen-Flug, Start und Ziel
    for (const g of gz) blocked.push([g - GATE_FREE + 3, g + GATE_FREE - 3]);
    for (const jp of B.jet) blocked.push([jp - 4, jp + vAt(jp) * (JET_MIN + 2)]);
    blocked.push([-1e9, vAt(0) * 2.5], [length - vAt(length) * 1.5, 1e9]);
    // Kandidaten: Lücken zwischen aufeinanderfolgenden Abschnitten sowie die Ränder der Tor-Freizonen
    const secs = B.sections.slice().sort((p, q) => p.z0 - q.z0);
    const cands = [];
    for (let i = 0; i + 1 < secs.length; i++) {
      const a = secs[i].z1, b = secs[i + 1].z0;
      if (b - a >= 5) cands.push(r2((a + b) / 2));
    }
    for (const g of gz) cands.push(r2(g + GATE_FREE - 2.5), r2(g - GATE_FREE + 2.5));
    // Joker: nicht zwischen dem Tor vor dem Rucksack und dem Rucksack, nicht nach dem vorletzten Tor (beide Ladungen sollen an Boden-Tore gehen)
    const jokerBad = z => z > gz[gz.length - 2] || (jetIdx > 0 && z > gz[jetIdx - 1] - GATE_FREE - 1 && z < gz[jetIdx]) ||
      (jetIdx > 0 && z > (jetIdx >= 2 ? gz[jetIdx - 2] : 0) && z < gz[jetIdx - 1]);
    let guard = 0;
    while (B.items._all < target && cands.length && guard++ < 60) {
      // Kandidat mit dem größten Abstand zum nächsten Item
      let best = -1, bd = -1;
      const its = B.objs.filter(o => o.type === 'item');
      for (let i = 0; i < cands.length; i++) {
        const z = cands[i];
        if (blocked.some(r => z >= r[0] && z <= r[1])) continue;
        let d = 1e9;
        for (const it of its) d = Math.min(d, Math.abs(it.wz - z));
        if (d < 8) continue;
        d += B.r() * 4;
        if (d > bd) { bd = d; best = i; }
      }
      if (best < 0) break;
      const z = cands.splice(best, 1)[0];
      const o = { type: 'item', lane: 0, wz: z, kind: null, y: 1.0 };
      const free = LANES.filter(l => {
        if (B.res.some(r => r.lane === l && z >= r.a - 1 && z <= r.b + 1)) return false;
        o.lane = l;
        return !pickupConflict(o, obst, vAt) && !obst.some(b => b.lane === l && z >= b.wz - 2.5 && z <= b.wz + (b.len || (b.type === 'ramp' ? RL : 0)) + 2.5);
      });
      if (!free.length) continue;
      B.noJoker = jokerBad(z);
      const kind = pickItemKind(B);
      B.noJoker = false;
      if (!kind) continue;
      o.kind = kind; o.lane = free[Math.floor(B.r() * free.length)];
      B.objs.push(o); countItem(B, o);
    }
  }

  // Raketenrucksack-Abschnitt: Rucksack am Boden, dann Himmels-Tore und Münzband auf JET_Y
  function placeRocket(B, z, v) {
    const T = s => s * v;
    const jp = r2(z + T(0.6));
    for (let c = z + 1; c < jp - 2; c += 2.6) B.objs.push({ type: 'coin', lane: 0, wz: r2(c), y: 0.9 });
    B.objs.push({ type: 'item', lane: 0, wz: jp, kind: 'jetpack', y: 1.0 });
    const times = { 1: [4.0], 2: [3.0, 5.8], 3: [2.2, 4.4, 6.6] }[Math.min(3, B.def.skyGates)];
    const sg = times.map(tt => r2(jp + T(tt)));
    for (const s of sg) B.objs.push({ type: 'skygate', lane: 0, wz: s, y: C.JET_Y });
    const ph = B.r() * 6.28;
    for (let c = jp + T(1.0); c < jp + T(7.4); c += 3) {
      if (sg.some(s => Math.abs(s - c) < T(0.45))) continue;
      B.objs.push({ type: 'coin', lane: Math.round(Math.sin(ph + (c - jp) / T(1.1))), wz: r2(c), y: C.JET_Y });
    }
    B.jet.push(jp);
    return jp + T(1.0);
  }

  // ---------------------------------------------------------------------------------------------
  // Spielbarkeits-Simulation
  // ---------------------------------------------------------------------------------------------
  // Raster über [z0, z1] in STEP-Schritten, Zustand = (Zelle, Spur). Höhe ergibt sich aus der Standfläche.
  // nf = frühester Ort, ab dem die nächste Aktion erlaubt ist (Reaktionszeit). Vorwärts: kleinstes nf.
  // Rückwärts: Lm = größtes nf, mit dem das Ende noch erreichbar ist → nf > Lm heißt „Sackgasse“.
  function solve(objs, z0, z1, vPhys, vMove, opt = {}) {
    const N = Math.max(3, Math.ceil((z1 - z0) / STEP) + 1);
    const zc = i => z0 + i * STEP;
    const surf = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    const bar = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)];
    const ev = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)];
    const cellLo = z => Math.max(0, Math.ceil((z - z0) / STEP - 1e-6));
    const cellHi = z => Math.min(N - 1, Math.floor((z - z0) / STEP + 1e-6));
    const markEv = (li, z) => { const i = Math.round((z - z0) / STEP); if (i >= 0 && i < N) ev[li][i] = 1; };
    const fronts = [];
    for (const o of objs) {
      if (o.lane == null || !isObstacle(o.type)) continue;
      const li = o.lane + 1;
      if (o.type === 'train') {
        if (!o.speed) {
          for (let i = cellLo(o.wz), e = cellHi(o.wz + o.len); i <= e; i++) surf[li][i] = Math.max(surf[li][i], TH);
          markEv(li, o.wz); markEv(li, o.wz + o.len);
          fronts.push({ li, z: o.wz });
        } else {
          const v = vMove(o.wz), s = o.speed;
          const mFar = o.wz - s * MOVE_TRIGGER / (v + s), mNear = o.wz - s * 0.75 * MOVE_TRIGGER / (v + s);
          const lb = o.len * v / (v + s);
          for (let i = cellLo(mFar - 0.6), e = cellHi(mNear + lb + 0.6); i <= e; i++) { bar[li][i] |= 8; ev[li][i] = 1; }
        }
      } else if (o.type === 'ramp') {
        for (let i = cellLo(o.wz), e = cellHi(o.wz + RL); i <= e; i++) surf[li][i] = Math.max(surf[li][i], TH * U.clamp((zc(i) - o.wz) / RL, 0, 1));
        markEv(li, o.wz);
      } else {
        const bit = o.type === 'low' ? 1 : o.type === 'high' ? 2 : 4;
        for (let i = cellLo(o.wz - 0.6), e = cellHi(o.wz + 0.6); i <= e; i++) { bar[li][i] |= bit; ev[li][i] = 1; }
      }
    }
    // nächste Stelle, an der Springen (Hürde, Dachkante) bzw. Rollen (Stange) etwas nützt
    const nxJ = [], nxR = [];
    for (let li = 0; li < 3; li++) {
      const J = new Int32Array(N + 1), Rr = new Int32Array(N + 1);
      J[N] = Rr[N] = 1e9;
      for (let i = N - 1; i >= 0; i--) {
        const edge = i + 1 < N && surf[li][i] > TH - 0.01 && surf[li][i + 1] < TH - 0.35;
        J[i] = (bar[li][i] & 1) || edge ? i : J[i + 1];
        Rr[i] = (bar[li][i] & 2) ? i : Rr[i + 1];
      }
      nxJ.push(J); nxR.push(Rr);
    }
    const jumpMemo = new Int32Array(N * 3).fill(-2), rollMemo = new Int32Array(N * 3).fill(-2);

    const hitBar = (b, y, hb) => ((b & 8) && y < TH + 0.8) || ((b & 4) && y < C.FULL_BARRIER_H) || ((b & 1) && y < C.LOW_BARRIER_H) ||
      ((b & 2) && y < C.HIGH_BARRIER_Y1 && y + hb > C.HIGH_BARRIER_Y0);
    const hit = (li, j, y, hb) => surf[li][j] > y + 0.35 || (bar[li][j] !== 0 && hitBar(bar[li][j], y, hb));
    // Präfixsummen „Zelle blockiert“ für Bodenhöhe und Dachhöhe → Spurwechsel-Prüfung in O(1)
    const pg = [], pr = [];
    for (let li = 0; li < 3; li++) {
      const g = new Int32Array(N + 1), r = new Int32Array(N + 1);
      for (let i = 0; i < N; i++) { g[i + 1] = g[i] + (hit(li, i, 0, C.PLAYER_H) ? 1 : 0); r[i + 1] = r[i] + (hit(li, i, TH, C.PLAYER_H) ? 1 : 0); }
      pg.push(g); pr.push(r);
    }
    function fly(li, i, y, vy, v) {
      const dt = STEP / v;
      for (let j = i + 1; j < N; j++) {
        const py = y;
        vy -= G * dt; y += vy * dt;
        const s = surf[li][j];
        if (y <= s) return py >= s - 0.45 ? j : -1;
        if (bar[li][j] && hitBar(bar[li][j], y, C.PLAYER_H)) return -1;
      }
      return N - 1;
    }
    // Übergänge: cb(k, l2, mode, val) · mode 0: nf bleibt · 1: nf = max(nf, val) · 2: Aktion (nur wenn nf ≤ z), nf = val
    const vc = new Float32Array(N);
    for (let i = 0; i < N; i++) vc[i] = vPhys(zc(i));
    function trans(i, li, actions, cb) {
      const z = zc(i), v = vc[i], y = surf[li][i];
      const s1 = surf[li][i + 1];
      if (s1 < y - 0.35) { const k = fly(li, i, y, 0, v); if (k >= 0) cb(k, li, 1, zc(k), 'fall'); }
      else if (s1 <= y + 0.35 && !hit(li, i + 1, s1, C.PLAYER_H)) cb(i + 1, li, 0, 0, 'run');
      if (!actions) return;
      const t3 = i * 3 + li;
      if ((nxJ[li][i] - i) * STEP <= v * 0.75) {
        if (jumpMemo[t3] === -2) jumpMemo[t3] = fly(li, i, y, C.JUMP_V, v);
        const k = jumpMemo[t3];
        if (k >= 0) cb(k, li, 2, z + v * GAP_ACT, 'jump');
      }
      if ((nxR[li][i] - i) * STEP <= v * 0.75) {
        if (rollMemo[t3] === -2) {
          const rc = Math.max(1, Math.round(v * 0.7 / STEP));
          let ok = true, yy = y;
          const e = Math.min(N - 1, i + rc);
          for (let j = i + 1; j <= e; j++) {
            const s = surf[li][j];
            if (Math.abs(s - yy) > 0.35) { ok = false; break; }
            yy = s;
            if (hit(li, j, yy, C.ROLL_H)) { ok = false; break; }
          }
          rollMemo[t3] = ok ? e : -1;
        }
        if (rollMemo[t3] >= 0) cb(rollMemo[t3], li, 2, z + v * GAP_ACT, 'roll');
      }
      for (const dl of [-1, 1, -2, 2]) {
        const l2 = li + dl;
        if (l2 < 0 || l2 > 2) continue;
        const c = Math.max(1, Math.ceil(v * (Math.abs(dl) === 1 ? 0.15 : 0.32) / STEP));
        const e = Math.min(N - 1, i + c), lo = Math.min(li, l2), hi = Math.max(li, l2);
        let ok = true;
        if (y === 0 || y === TH) {
          const pf = y === 0 ? pg : pr;
          for (let m = lo; m <= hi; m++) if (pf[m][e + 1] !== pf[m][i + 1]) { ok = false; break; }
        } else for (let j = i + 1; j <= e && ok; j++) for (let m = lo; m <= hi; m++) if (hit(m, j, y, C.PLAYER_H)) { ok = false; break; }
        if (!ok) continue;
        const y2 = surf[l2][e];
        if (y2 < y - 0.35) { const k = fly(l2, e, y, 0, v); if (k >= 0) cb(k, l2, 2, Math.max(z + v * GAP_LANE, zc(k)), 'lane'); }
        else cb(e, l2, 2, z + v * GAP_LANE, 'lane');
      }
    }
    const nf = new Float64Array(N * 3).fill(Infinity), par = new Int32Array(N * 3).fill(-1), act = new Array(N * 3);
    const starts = opt.startAll ? [0, 1, 2] : [opt.startLane != null ? opt.startLane + 1 : 1];
    for (const li of starts) nf[li] = z0;
    // gemeinsame Rückruf-Funktionen (keine Closure je Zustand → wenig Speicher-Müll)
    let cur = 0, from = 0, cz = 0, best = 0;
    const fwd = (k, l2, mode, val, a) => {
      const nv = mode === 0 ? cur : mode === 1 ? (cur > val ? cur : val) : val;
      const t = k * 3 + l2;
      if (nv < nf[t]) { nf[t] = nv; par[t] = from; act[t] = a; }
    };
    for (let i = 0; i < N - 1; i++) {
      for (let li = 0; li < 3; li++) {
        cur = nf[i * 3 + li];
        if (cur === Infinity) continue;
        cz = zc(i); from = i * 3 + li;
        trans(i, li, cur <= cz + 1e-6, fwd);
      }
    }
    const Lm = new Float64Array(N * 3).fill(-Infinity);
    for (let li = 0; li < 3; li++) Lm[(N - 1) * 3 + li] = Infinity;
    const bwd = (k, l2, mode, val) => {
      const L = Lm[k * 3 + l2];
      if (L === -Infinity) return;
      const c = mode === 0 ? L : mode === 1 ? (val <= L ? L : -Infinity) : (val <= L ? cz : -Infinity);
      if (c > best) best = c;
    };
    for (let i = N - 2; i >= 0; i--) {
      cz = zc(i);
      for (let li = 0; li < 3; li++) { best = -Infinity; trans(i, li, true, bwd); Lm[i * 3 + li] = best; }
    }
    const reachable = (i, li) => nf[i * 3 + li] < Infinity;
    const alive = (i, li) => nf[i * 3 + li] < Infinity && nf[i * 3 + li] <= Lm[i * 3 + li] + 1e-6;
    let reached = false;
    for (let li = 0; li < 3; li++) if (reachable(N - 1, li)) reached = true;
    return {
      N, z0, zc, surf, nf, Lm, reached, reachable, alive,
      cell: z => Math.round((z - z0) / STEP),
      // Dachfallen: oben angekommen (Zugfront auf dem Dach erreichbar), aber von dort keine Rettung mehr
      roofTraps() {
        const out = [];
        for (const f of fronts) {
          const i = Math.round((f.z - z0) / STEP) + 1;
          if (i < 0 || i >= N) continue;
          if (reachable(i, f.li) && !alive(i, f.li)) out.push(f.z);
        }
        return out;
      },
      path() {
        let best = -1;
        for (let li = 0; li < 3; li++) if (reachable(N - 1, li) && (best < 0 || nf[(N - 1) * 3 + li] < nf[(N - 1) * 3 + best])) best = li;
        if (best < 0) return [];
        const out = [];
        let t = (N - 1) * 3 + best;
        while (t >= 0) {
          const i = Math.floor(t / 3), li = t % 3;
          out.push({ z: r2(zc(i)), lane: li - 1, y: surf[li][i], act: act[t] || 'start' });
          t = par[t];
        }
        return out.reverse();
      },
      deadCount() {
        let n = 0;
        for (let t = 0; t < N * 3; t++) if (nf[t] < Infinity && nf[t] > Lm[t] + 1e-6) n++;
        return n;
      },
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Objekt-Prüfungen (Schema, Überlappungen, Rampen-Regel, Münzen, Fahrwege, Sprung-Abstände)
  // ---------------------------------------------------------------------------------------------
  function objectErrors(objs, vMove, quick) {
    const err = [];
    const lanes = { '-1': [], '0': [], '1': [] };
    const say = (o, msg) => { err.push(msg + ' (' + o.type + ' Spur ' + o.lane + ' bei ' + r1(o.wz) + ')'); };
    for (const o of objs) {
      if (!LANES.includes(o.lane)) { say(o, 'ungültige Spur'); if (quick) return err; continue; }
      if (!(typeof o.wz === 'number' && isFinite(o.wz))) { say(o, 'ungültige Position'); continue; }
      lanes[o.lane].push(o);
      if (o.type === 'train') {
        if (!(o.len >= 8 && o.len <= 24)) say(o, 'Zuglänge außerhalb 8–24');
        if (!(o.speed >= 0)) say(o, 'ungültiges Zugtempo');
        if (!(o.cars >= 1)) say(o, 'Wagenanzahl fehlt');
      }
    }
    for (const l of LANES) {
      const arr = lanes[l].slice().sort((a, b) => a.wz - b.wz);
      const statics = [], movers = [], bars = [], picks = [], obst = [];
      for (const o of arr) {
        if (o.type === 'train') { (o.speed ? movers : statics).push(o); obst.push(o); }
        else if (o.type === 'ramp') { statics.push(o); obst.push(o); }
        else if (o.type === 'low' || o.type === 'high' || o.type === 'full') { bars.push(o); obst.push(o); }
        else if (o.type === 'coin' || o.type === 'item') picks.push(o);
      }
      // Rampe direkt vor stehendem Zug
      for (const r of statics) if (r.type === 'ramp') {
        if (!statics.some(t => t.type === 'train' && Math.abs(t.wz - (r.wz + RL)) < 0.02)) say(r, 'Rampe ohne stehenden Zug direkt dahinter');
      }
      // keine Überlappung von Zügen/Rampen
      const iv = statics.map(o => ({ o, a: o.wz, b: o.wz + (o.type === 'ramp' ? RL : o.len) })).sort((p, q) => p.a - q.a);
      for (let i = 1; i < iv.length; i++) if (iv[i].a < iv[i - 1].b - 0.02) say(iv[i].o, 'überlappt mit ' + iv[i - 1].o.type);
      // Sperren nicht in/an Zügen und Rampen, nicht zu dicht
      for (const b of bars) {
        for (const s of iv) if (b.wz > s.a - 0.7 && b.wz < s.b + 0.7) { say(b, 'Sperre steckt in ' + s.o.type); break; }
      }
      for (let i = 1; i < bars.length; i++) if (bars[i].wz - bars[i - 1].wz < 1.5) say(bars[i], 'Sperren zu dicht');
      // Sprung-/Roll-Hindernisse in einer Spur ≥ 1,1 s auseinander
      const jr = bars.filter(b => b.type !== 'full');
      for (let i = 1; i < jr.length; i++) {
        const dt = (jr[i].wz - jr[i - 1].wz) / vMove(jr[i].wz);
        if (dt < MIN_JR - 0.005) say(jr[i], 'Sprung/Rollen zu eng (' + dt.toFixed(2) + ' s)');
      }
      // Fahrwege fahrender Züge frei
      for (const m of movers) {
        const [a, b] = sweepOf(m, vMove);
        for (const o of arr) {
          if (o === m || o.type === 'hint' || o.type === 'gate' || o.type === 'finish' || o.type === 'skygate') continue;
          if ((o.type === 'coin' || o.type === 'item') && (o.y || 0) >= C.JET_Y - 1) continue;
          const oa = o.wz, ob = o.wz + (o.type === 'train' ? o.len : o.type === 'ramp' ? RL : 0);
          if (ob >= a - 1 && oa <= b + 1) { say(o, 'liegt im Fahrweg eines fahrenden Zugs'); break; }
        }
      }
      // Münzen & Items nicht in Hindernissen
      for (const p of picks) { const c = pickupConflict(p, obst, vMove); if (c) say(p, (p.type === 'coin' ? 'Münze' : 'Item') + ' steckt in ' + c); }
      if (quick && err.length) return err;
    }
    return err;
  }

  // ---------------------------------------------------------------------------------------------
  // validate(def): komplette Prüfung eines gebauten Levels
  // ---------------------------------------------------------------------------------------------
  function validate(def, built) {
    const b = built || build(def);
    const errors = [], warnings = [];
    const L = b.length, objs = b.objects;
    const vAt = z => speedAt(def, L, z);
    const of = t => objs.filter(o => o.type === t);
    const gates = of('gate').sort((p, q) => p.wz - q.wz), sky = of('skygate'), fin = of('finish'), hints = of('hint');
    const jets = objs.filter(o => o.type === 'item' && o.kind === 'jetpack');

    for (const e of objectErrors(objs, vAt, false)) errors.push(e);
    for (const o of objs) if (o.wz < 0 || o.wz > L + 0.01) errors.push(o.type + ' außerhalb der Strecke (' + r1(o.wz) + ')');
    if (fin.length !== 1 || Math.abs(fin[0].wz - L) > 0.01) errors.push('Ziel fehlt oder liegt nicht am Streckenende');
    if (gates.length !== def.gates) errors.push('Tor-Anzahl ' + gates.length + ' statt ' + def.gates);
    if (sky.length !== def.skyGates) errors.push('Himmels-Tore ' + sky.length + ' statt ' + def.skyGates);
    // Tor-Freizonen und Abstände
    const blockers = objs.filter(o => isObstacle(o.type));
    for (let gi = 0; gi < gates.length; gi++) {
      const g = gates[gi];
      for (const o of blockers) {
        let a = o.wz, e = o.wz + (o.type === 'train' ? o.len : o.type === 'ramp' ? RL : 0);
        if (o.type === 'train' && o.speed) [a, e] = sweepOf(o, vAt);
        if (e >= g.wz - GATE_FREE && a <= g.wz + GATE_FREE) { errors.push('Tor bei ' + r1(g.wz) + ': ' + o.type + ' in der Freizone'); break; }
      }
      if (gi > 0) {
        const dt = (g.wz - gates[gi - 1].wz) / vAt(g.wz);
        if (dt < 6.4) errors.push('Tore zu dicht (' + dt.toFixed(1) + ' s) bei ' + r1(g.wz));
      }
      if (gi === 0 && g.wz / vAt(g.wz) < 6) errors.push('erstes Tor zu früh');
    }
    // Raketenrucksack
    for (const s of sky) {
      const j = jets.find(jp => s.wz >= jp.wz + vAt(jp.wz) * 1.5 && s.wz <= jp.wz + vAt(jp.wz) * 7.2);
      if (!j) errors.push('Himmels-Tor bei ' + r1(s.wz) + ' außerhalb eines Rucksack-Flugs');
      if (Math.abs((s.y || 0) - C.JET_Y) > 0.01) errors.push('Himmels-Tor nicht auf JET_Y');
    }
    for (const j of jets) {
      const v = vAt(j.wz);
      for (const g of gates) if (g.wz >= j.wz - 2 && g.wz <= j.wz + v * (JET_MIN + 1.5)) errors.push('Boden-Tor bei ' + r1(g.wz) + ' während des Rucksack-Flugs');
    }
    for (const c of objs) if (c.type === 'coin' && c.y >= C.JET_Y - 1) {
      if (!jets.some(j => c.wz >= j.wz && c.wz <= j.wz + vAt(j.wz) * JET_MIN)) errors.push('Himmels-Münze ohne Rucksack bei ' + r1(c.wz));
    }
    // Hinweise
    if (hints.length && def.num > 4) errors.push('Hinweise nur in Level 1–4');
    for (const h of hints) {
      if (!['jump', 'roll', 'left', 'right', 'lane'].includes(h.need)) errors.push('Hinweis mit ungültigem need');
      if (!h.text || !h.icon) errors.push('Hinweis ohne Text/Icon');
    }
    // Spielbarkeit: normales Tempo (+5 %) und Zeitlupe (×0,6)
    let path = [], dead = 0;
    for (const f of [V_MARGIN, 0.6]) {
      const tag = f < 1 ? ' (Zeitlupe)' : '';
      const S = solve(objs, 0, L, z => vAt(z) * f, vAt, { startLane: 0 });
      if (!S.reached) {
        let far = 0;
        for (let i = 0; i < S.N; i++) for (let li = 0; li < 3; li++) if (S.reachable(i, li)) far = i;
        errors.push('Ziel nicht erreichbar' + tag + ' – Sackgasse ab ' + r1(S.zc(far)));
        continue;
      }
      for (const g of gates) {
        const i = S.cell(g.wz);
        for (let li = 0; li < 3; li++) {
          if (!S.reachable(i, li) || S.surf[li][i] > 0.01) errors.push('Tor bei ' + r1(g.wz) + ': Spur ' + (li - 1) + ' nicht erreichbar' + tag);
          else if (!S.alive(i, li)) errors.push('Tor bei ' + r1(g.wz) + ': Spur ' + (li - 1) + ' führt in eine Sackgasse' + tag);
        }
      }
      for (const z of S.roofTraps()) errors.push('Dachfalle bei ' + r1(z) + tag);
      if (f === V_MARGIN) {
        path = S.path(); dead = S.deadCount();
        for (const it of objs) if (it.type === 'item') {
          const i = S.cell(it.wz), li = it.lane + 1, w = Math.ceil(vAt(it.wz) * 0.25 / STEP);
          let ok = false;
          for (let j = Math.max(0, i - w); j <= Math.min(S.N - 1, i + w) && !ok; j++) {
            if (S.reachable(j, li) && S.surf[li][j] <= it.y - 0.4 && S.surf[li][j] >= it.y - 2.2) ok = true;
          }
          if (!ok) errors.push('Item ' + it.kind + ' bei ' + r1(it.wz) + ' nicht erreichbar');
        }
      }
    }
    if (def.num <= 4 && !hints.length) warnings.push('Tutorial-Level ohne Hinweise');
    return { ok: errors.length === 0, errors, warnings, stats: stats(def, b), path, deadStates: dead };
  }

  // ---------------------------------------------------------------------------------------------
  // Statistik
  // ---------------------------------------------------------------------------------------------
  function stats(def, built) {
    const b = built || build(def);
    const L = b.length;
    let dur = 0;
    for (let z = 0; z < L; z += 1) dur += 1 / speedAt(def, L, z + 0.5);
    const counts = { train: 0, moving: 0, ramp: 0, low: 0, high: 0, full: 0, coin: 0, item: 0, gate: 0, skygate: 0, hint: 0 };
    const items = {};
    for (const o of b.objects) {
      if (o.type === 'train') counts[o.speed ? 'moving' : 'train']++;
      else if (counts[o.type] != null) counts[o.type]++;
      if (o.type === 'item') items[o.kind] = (items[o.kind] || 0) + 1;
    }
    const patterns = {};
    for (const s of b.sections) patterns[s.id] = (patterns[s.id] || 0) + 1;
    return { num: def.num, world: def.world, length: L, duration: Math.round(dur), speed: def.speed.slice(), density: def.density, counts, items, patterns, sections: b.sections.length };
  }

  const LIST = makeDefs();

  VR.Levels = {
    list: LIST,
    get: n => LIST[U.clamp(Math.round(n) || 1, 1, LIST.length) - 1],
    build, validate, stats, speedAt,
    PATTERNS: PATTERNS.map(p => ({ id: p.id, name: p.name, min: p.min })).concat([{ id: 'rocket', name: 'Raketenstart', min: 7 }]),
    WORLDS: WORLD_IDS.map((id, i) => {
      const from = WORLD_SIZE.slice(0, i).reduce((a, b) => a + b, 0) + 1;
      return { id, from, to: from + WORLD_SIZE[i] - 1 };
    }),
    worldOf: n => (LIST[U.clamp(n, 1, 100) - 1] || LIST[0]).world,
    MOVE_TRIGGER, GATE_FREE,
    _solve: solve,   // für Testseiten
  };
})();
