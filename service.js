// Der Bereich „Service“: Texte, Messung der Injektoren und ihre Bewertung.
// Hier wird nur gelesen. Alles, was etwas verändert, läuft in serviceview.js über WorkBus aus workshop.js.
// Alles stammt aus Quellen im Netz, am Auto ist nichts geprüft. Belege und Lücken: SERVICE.md.
(function (root) {
  'use strict';

  const { blockValue, describe, faultType, moduleName } = root.VWDATA;

  const ENGINE = 0x01;
  const CLIMATE = 0x08;
  const DASH = 0x17;

  // ---------- Quellen ----------

  const RT = 'https://wiki.ross-tech.com/wiki/index.php/';
  const VIS = 'https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/';
  const BOOK = 'https://www.vwmanual.ru/en/golf/5/';
  const source = (name, url) => ({ name, url });
  const LOG = source('Messung am 1.9 TDI BKC', 'https://sites.google.com/site/1810martin/how-to-log-all-engine-measuring-block-data-in-one-go');
  const DIETRICH = source('Werkstatt-Blog zu Pumpe-Düse', 'https://kfz-dietrich.com/blog/pumpe-duese-einspritzung-werkstatt/');
  const LABEL = source('Beschreibung zum 2.0 TDI BKD/AZV', 'https://vwts.ru/forum/119809.html');
  const PRIMING = source('Ross-Tech, Kraftstoffpumpe', RT + 'Fuel_Pump_Basic_Settings_for_PD,_PPD,_and_CR_TDI_Engines');
  const DASHBOARD = source('Ross-Tech, Kombiinstrument Golf 5', RT + 'VW_Golf_(1K)_Instrument_Cluster');
  const MANUAL = source('VW-Anleitung zum 1.9 TDI', 'https://www.slideshare.net/slideshow/4-cylinder-diesel-engine-19-l-engine/100313230');

  // ---------- Funktionen ----------

  const CHECK = 'Prüfen';
  const RESET = 'Löschen und zurückstellen';
  const MOVE = 'Bauteile laufen lassen';
  const GUIDE = 'Ohne App';

  // changes: verändert etwas und ist deshalb am Auto gesperrt.
  // sure: Eine Quelle nennt es für den Golf 5 oder genau diesen Motor. steps: Anleitung, stepsTitle: Überschrift dazu
  const FUNCTIONS = [
    {
      id: 'injektoren', topic: CHECK, name: 'Injektoren prüfen', text: 'Zeigt, ob alle vier Zylinder gleich gut arbeiten.',
      needs: ['Motor warm gefahren und im Leerlauf, Gang raus, Handbremse an.', 'Klimaanlage, Licht und Heckscheibe aus.', 'Nur im Freien, Abgase sind giftig.'],
      info: [
        'Der Motor gleicht im Leerlauf aus, wenn ein Zylinder schwächer ist als die anderen. Plus heißt: Dieser Zylinder bekommt mehr Kraftstoff, weil er zu schwach ist.',
        'Die Schaltzeit zeigt, wie weit das Ventil im Injektor von der erwarteten Zeit abweicht.',
        'Zylinder 1 sitzt auf der Seite des Zahnriemens.',
        'Ungeprüft: Die Blocknummern und die Grenzen stammen von verwandten Motoren, nicht von deinem BXF.',
      ],
      sources: [LOG, DIETRICH, LABEL, source('VIS4VAG, Prüfungen am BXF', VIS)],
    },
    {
      id: 'codes', topic: RESET, name: 'Fehlercodes löschen', text: 'Löscht alle Codes in einem Steuergerät.', changes: true,
      needs: ['Zündung an, Motor aus.', 'Die Ursache ist behoben.'],
      info: [
        'Löschen repariert nichts. Besteht die Ursache weiter, kommt der Code wieder.',
        'Beim Motor beginnen auch die Selbsttests der Abgasanlage von vorn, Prüfbereitschaften genannt. Im Alltag dauert es zwei bis drei Tage, bis sie wieder fertig sind. Lösche deshalb nicht kurz vor der Abgasuntersuchung.',
        'Bremsen, Airbag, Wegfahrsperre und Lenkung bietet die App nicht an. Diese Fehler sollen sichtbar bleiben.',
      ],
      unknown: 'Lies die Codes neu aus, dann siehst du, ob gelöscht wurde.',
      sources: [source('Ross-Tech, Fehlercodes', 'https://mail.register.ross-tech.com/vcds/tour/dtc_screen.php'), source('Ross-Tech, Prüfbereitschaften', 'https://mail.register.ross-tech.com/vcds/tour/readiness.php'),
        source('ecu-werkbank, Löschbefehl', 'https://github.com/dflow81/ecu-werkbank'), source('VW-Selbststudium 315', 'https://www.vag-technique.fr/ext_files/ssp/vw/SSP_315_European_On-Board_Diagnosis.PDF')],
    },
    {
      id: 'service', topic: RESET, name: 'Service zurückstellen', text: 'Schaltet die Service-Anzeige im Tacho aus.', changes: true, sure: true,
      needs: ['Zündung an, Motor aus.', 'Der Service ist wirklich gemacht.'],
      info: [
        'Die App ändert nur einen Wert: „Service fällig“ von Ja auf Nein. Die übrigen Werte zeigt sie nur an. Strecke und Zeit rechnet sie nach Ross-Tech um.',
        'Ob der Tacho Strecke und Zeit danach selbst auf 0 setzt, ist für den Golf 5 nicht belegt.',
        'Verlangt der Tacho einen Zugangscode, bricht die App ab.',
      ],
      unknown: 'Lies den Stand neu aus.',
      sources: [DASHBOARD, source('vag-coding.net', 'https://www.vag-coding.net/vw/golf-5-1k/golf-5-1k-oil-change-interval-reset/'), source('VCDS-Wiki', 'https://wiki-online.vcds.de/de/Dokumentation/%C3%96l_Inspektion_Intervall')],
    },
    {
      id: 'pumpe', topic: MOVE, name: 'Kraftstoffpumpe entlüften', text: 'Lässt die Pumpe laufen, damit die Luft aus der Leitung kommt.', changes: true,
      number: ENGINE, group: 35,
      needs: ['Zündung an, Motor aus.', 'Genug Kraftstoff im Tank.', 'Batterie mit mindestens 11,5 V.', 'Filter und Leitungen sind wieder dicht angeschlossen.'],
      button: 'Pumpe starten', stop: 'Pumpe anhalten', done: 'Fertig. Die Pumpe ist wieder aus.',
      ask: ['Die Kraftstoffpumpe läuft 30 Sekunden und geht dann aus. Du kannst sie vorher anhalten.', 'Ist alles dicht angeschlossen? Sonst läuft Kraftstoff aus.'],
      running: 'Meist hörst du die Pumpe hinten im Auto surren.',
      info: ['Nach einem Filterwechsel reicht ein Lauf. Nach dem Tausch von Injektoren sind es mindestens drei.', 'Ungeprüft: Die Nummer 35 stammt von einem Jetta mit verwandtem Motor.'],
      stepsTitle: 'Ohne App',
      steps: ['Schalte die Zündung zweimal ein und wieder aus.', 'Starte den Motor.', 'Halte ihn etwa 10 Sekunden lang bei 2000 Umdrehungen.', 'Sieh nach, ob alles dicht ist.'],
      sources: [PRIMING, source('IDParts, Filter am Jetta', 'https://idpartsblog.com/2014/06/13/prime-a-tdis-fuel-filter-with-vcds/'), source('IDParts, ohne Gerät', 'https://idpartsblog.com/2014/08/05/how-to-replace-fuel-filter-brmcbeacjaa/'),
        source('VIS4VAG, Entlüften am BXF', VIS + 'bleeding-of-fuel-system')],
    },
    {
      id: 'klappen', topic: MOVE, name: 'Klappen der Klimaanlage einlernen', text: 'Nur nach dem Tausch von Stellmotor oder Klimagerät nötig.', changes: true, sure: true,
      number: CLIMATE, group: 1,
      needs: ['Zündung an, Motor aus.', 'Stelle an der Klimaanlage so lange nichts um.'],
      button: 'Einlernen starten', stop: 'Einlernen anhalten', done: 'Die Zeit ist um. Lies danach die Fehlercodes der Klimaanlage aus. Steht dort nichts zu den Klappen, hat es vermutlich geklappt.',
      ask: ['Die Klappen in der Lüftung bewegen sich. Nach 60 Sekunden beendet die App das Einlernen. Du kannst es vorher anhalten.', 'Das ist nur nach dem Tausch von Stellmotor oder Klimagerät nötig.'],
      running: 'In der Lüftung kann es leise klicken oder surren.',
      info: ['Je nach Klimaanlage dauert es laut Quelle etwa 20 oder 40 Sekunden. Die App wartet 60 Sekunden.'],
      sources: [source('Ross-Tech, Climatic', RT + 'VW_Golf_(1K)_Climatic'), source('Ross-Tech, Climatronic', RT + 'VW_Golf_(1K)_Climatronic')],
    },

    {
      id: 'fenster', topic: GUIDE, name: 'Fensterheber anlernen', text: 'Wenn die Fenster nicht mehr von selbst ganz zugehen, zum Beispiel nach dem Abklemmen der Batterie.', sure: true,
      steps: ['Schließe alle Türen und schalte die Zündung ein.', 'Öffne das Fenster ganz und schließe es wieder ganz.', 'Halte den Schalter dann noch mindestens 1 Sekunde in Richtung „zu“.', 'Mach alles noch ein zweites Mal.'],
      info: ['Halte Finger und Gegenstände vom Fenster fern.', 'Zweiter Weg aus einem Forum: Fenster zu, dann den Schlüssel im Türschloss länger als 2 Sekunden in Richtung „zu“ halten. Bei einem Nutzer hat das nicht geklappt.'],
      sources: [source('Reparaturbuch Golf 5', BOOK + 'electrics/power/akkumulyatornaya-batareya-snyatie-i-ustanovka'), source('Golf-5-Forum', 'https://www.mk5golfgti.co.uk/forum/index.php/topic,131793.0.html')],
    },
    {
      id: 'tasten', topic: GUIDE, name: 'Service mit den Tasten am Tacho zurückstellen', text: 'Die Quellen widersprechen sich.',
      steps: ['Schalte die Zündung aus.', 'Halte die Taste „0.0“ und schalte dabei die Zündung ein.', 'Lass „0.0“ los.', 'Drück einmal kurz die Taste „min“.'],
      info: [
        'Zwei Quellen nennen diesen Weg für den Golf 5.',
        'Eine dritte beschreibt es anders: Zündung an, „0.0“ drücken, „Service“ wählen, dann „min“ halten.',
        'Ein Reparaturbuch sagt, dass es mit den Tasten gar nicht geht. Vermutlich hängt es vom Tacho ab.',
        'Bei verwandten Autos stellt dieser Weg auf feste Abstände um, also alle 15.000 km oder einmal im Jahr. Hat dein Golf LongLife-Service, gilt der flexible Abstand dann nicht mehr.',
      ],
      sources: [source('GIGA', 'https://www.giga.de/artikel/volkswagen-golf-5-so-koennt-ihr-den-service-zuruecksetzen/'), source('ScegliAuto, erster Weg', 'https://www.scegliauto.com/en/video/volkswagen/tutorial/44956/'),
        source('ScegliAuto, anderer Weg', 'https://www.scegliauto.com/de/video/volkswagen/tutorial/156367/'), source('Reparaturbuch Golf 5', BOOK + 'main/service/tehnicheskoe-obsluzhivanie-obschie-svedeniya'),
        source('Handbuch Seat Altea', 'https://www.manualslib.com/manual/1148596/Seat-Altea.html?page=51')],
    },
    {
      id: 'tausch', topic: GUIDE, name: 'Injektoren nach einem Tausch anlernen', text: 'Vermutlich nicht nötig.',
      stepsTitle: 'Was nach dem Tausch zu tun ist',
      steps: ['Das Spiel der Injektoren mechanisch einstellen. Das gehört in eine Werkstatt.', 'Die Kraftstoffpumpe mindestens dreimal laufen lassen.', 'Die Fehlercodes im Motor löschen.', 'Den Motor warm fahren und hier die Injektoren prüfen.'],
      info: ['Unter den Prüfungen für deinen Motor BXF ist kein Anlernen von Injektoren. Beim 2.0 TDI mit 125 kW steht es in derselben Liste.', 'Eine Bestätigung von VW war nicht zu finden.'],
      sources: [source('VIS4VAG, Prüfungen am BXF', VIS), source('VIS4VAG, Anlernen am 2.0 TDI', 'https://diagnostics.vis4vag.com/en/engines/diesel/2-0-125kw-tdi-pd-bmn-bmr-buy-buz/adaptation-of-injection-valve-after-replacement'), MANUAL],
    },
    {
      id: 'bremse', topic: GUIDE, name: 'Hintere Bremse', text: 'Zurückstellen ist nicht nötig.', sure: true,
      info: ['Dein Golf hat keine elektrische Handbremse. Nach dem Wechsel der Beläge muss deshalb nichts zurückgestellt werden.', 'Der Kolben hinten wird mit einem Rückstellwerkzeug zurückgedreht.', 'Bist du unsicher, lass die Bremse in einer Werkstatt machen.'],
      sources: [source('Ross-Tech, Autos mit elektrischer Handbremse', RT + 'Working_on_the_Electro-Mechanical_Parking_Brake_(EPB)')],
    },
    {
      id: 'filter', topic: GUIDE, name: 'Partikelfilter', text: 'Ab Werk vermutlich keiner eingebaut.', sure: true,
      info: ['Die Anleitung von VW führt deinen Motor BXF ohne Partikelfilter. Mit Filter heißt er BXJ.', 'Ein Teilehändler führt trotzdem einen Filter für den BXF. Das könnte eine Nachrüstung sein.', 'Sicher zeigen es die Fahrzeugpapiere und ein Blick auf den Auspuff.'],
      sources: [MANUAL, source('Teilehändler', 'https://www.der-ersatzteile-profi.de/artikel/russpartikelfilter-a4945538')],
    },
  ].map((f) => ({ changes: false, sure: false, needs: [], steps: [], stepsTitle: 'So geht es', unknown: '', ...f }));

  // ---------- Kanäle im Kombiinstrument ----------

  // show nur, wo eine Quelle zum Golf 5 die Einheit nennt und keine andere widerspricht. Sonst steht der nackte Wert da.
  const CHANNELS = [
    { channel: 2, name: 'Service fällig', show: (n) => ['Nein', 'Ja'][n] },
    { channel: 40, name: 'Strecke seit dem letzten Service', show: (n) => `Etwa ${(n * 100).toLocaleString('de-DE')} km` },
    { channel: 41, name: 'Zeit seit dem letzten Service', show: (n) => (n === 1 ? '1 Tag' : `${n} Tage`) },
    { channel: 42, name: 'Kleinste Strecke bis zum Service' },
    { channel: 43, name: 'Größte Strecke bis zum Service' },
    { channel: 44, name: 'Längste Zeit bis zum Service' },
    { channel: 45, name: 'Ölqualität' },
    { channel: 46, name: 'Gesamtverbrauch' },
    { channel: 47, name: 'Rußeintrag' },
    { channel: 48, name: 'Thermische Belastung' },
    { channel: 49, name: 'Kürzeste Zeit bis zum Service' },
  ];
  const channelText = (c, value) => (value == null ? 'Unbekannt' : (c.show && c.show(value)) || `Wert ${value}`);

  // ---------- Injektoren messen ----------

  // ids: Feldarten, bei denen der Wert eindeutig ist. ok und limit gelten für den Betrag, auch genau auf der Grenze.
  const AMOUNT = { block: 13, name: 'Kraftstoffmenge', ids: [51], ok: 1.5, limit: 2.8 }; // mg je Hub
  const TIMING = { block: 23, name: 'Schaltzeit', ids: [28, 47], ok: 30, limit: 100 }; // µs
  const CONDITION = { block: 18, name: 'Zustand', ids: [48, 54, 56, 75, 79] }; // Summe aus FAULTS
  const SPECS = [AMOUNT, TIMING, CONDITION];
  const FAULTS = {
    2: 'Ansteuerung beim Start gestört', 4: 'Menge zu klein oder Injektor defekt', 8: 'Strom zu hoch', 16: 'Schaltzeit außerhalb des Bereichs',
    32: 'zu wenige Messwerte', 64: 'Umrechnungsfehler', 128: 'Schaltzeit nicht messbar',
  };
  const FEW = 32; // „zu wenige Messwerte“ ist kein Defekt
  const IDLE = [700, 1000]; // U/min
  const WARM = 80; // °C, erst ab hier gelten die Grenzen
  const BALANCE = 1; // mg. Die Regelung verteilt nur um, die vier Werte heben sich also fast auf.
  const ROUNDS = 30;

  const STRANGE = 'Die Antwort passt nicht zu dem, was verwandte Motoren liefern.';
  const number = (f) => blockValue(f.id, f.a, f.b).number;
  const isRefusal = (e) => typeof e.code === 'number';

  // Vier Zahlen, für jeden Zylinder eine, oder null. Faktor 0 hieße: Das Feld kann nur 0 anzeigen.
  function valuesOf(spec, fields) {
    const fits = fields.length === 4 && fields.every((f) => spec.ids.includes(f.id) && (f.a || ![47, 51].includes(f.id)));
    const values = fits ? fields.map(number) : null;
    return values && spec === CONDITION && values.some((v) => v & ~254) ? null : values;
  }

  const celsius = (f) => (f && [5, 26].includes(f.id) ? number(f) : null);

  async function engineState(read) {
    let fields = [];
    try { fields = await read(1); } catch (e) { if (!isRefusal(e)) throw e; }
    const speed = fields.find((f) => f.id === 1);
    if (!speed) throw new Error('Die Drehzahl lässt sich nicht lesen. Ohne sie prüft die App nichts.');
    let temperature = celsius(fields[3]);
    if (temperature === null) {
      try { temperature = celsius((await read(7))[3]); } catch (e) { if (!isRefusal(e)) throw e; }
    }
    return { speed: number(speed), temperature };
  }

  function idleProblem(speed) {
    if (!speed) return 'Der Motor läuft nicht. Starte ihn, lass ihn im Leerlauf laufen und prüfe noch einmal.';
    return speed < IDLE[0] || speed > IDLE[1] ? `Der Motor läuft mit ${Math.round(speed)} Umdrehungen nicht im Leerlauf. Nimm den Fuß vom Gas und prüfe noch einmal.` : '';
  }

  // Liest alle Blöcke mehrmals. Liefert null, wenn active() vorher false wird.
  async function measure(bus, module, { active = () => true, onStep = () => {}, rounds = ROUNDS } = {}) {
    const rows = { 13: [], 23: [], 18: [] };
    const why = {};
    const raw = {};
    let engine = null;
    let done = 0;
    const read = async (block) => {
      for (let i = 0; ; i++) {
        try {
          return await bus.readBlock(module, block);
        } catch (e) {
          if (isRefusal(e) || bus.elm.closed || i === 2) throw e;
        }
      }
    };
    try {
      for (let tries = 0; done < rounds; tries++) {
        if (!active()) return null;
        onStep(done, rounds);
        const now = await engineState(read);
        const problem = idleProblem(now.speed);
        // Kurz am Gas: Diese Runde zählt nicht. Steht der Motor oder bleibt es dabei, ist Schluss.
        if (problem && (!done || !now.speed || tries > rounds * 2)) throw new Error(problem);
        if (problem) continue;
        engine = now;
        for (const spec of SPECS) {
          if (why[spec.block]) continue;
          if (!active()) return null;
          try {
            const fields = await read(spec.block);
            raw[spec.block] = fields;
            const values = valuesOf(spec, fields);
            if (values) rows[spec.block].push(values); else why[spec.block] = STRANGE;
          } catch (e) {
            if (!isRefusal(e)) throw e;
            why[spec.block] = e.message;
          }
        }
        done++;
        if (SPECS.every((s) => why[s.block])) break;
      }
    } finally {
      try { await bus.release(); } catch (e) { /* Verbindung ist schon weg */ }
    }
    return { ...judge({ rows, why, temperature: engine.temperature }), speed: engine.speed, rounds: done, raw };
  }

  // ---------- Injektoren bewerten ----------

  const WORDS = { ok: 'Unauffällig', watch: 'Beobachten', bad: 'Auffällig', unknown: 'Unbekannt' };
  const grade = (value, spec) => (Math.abs(value) <= spec.ok ? 'ok' : Math.abs(value) <= spec.limit ? 'watch' : 'bad');
  const CYLINDERS = [0, 1, 2, 3];

  // rows: je Block die gelesenen Viererreihen, why: je Block der Grund, warum er nichts aussagt
  function judge({ rows, why = {}, temperature }) {
    const reasons = { ...why };
    const columns = (spec) => (reasons[spec.block] || !rows[spec.block].length ? null : CYLINDERS.map((i) => rows[spec.block].map((r) => r[i])));
    const means = (spec) => {
      const c = columns(spec);
      return c && c.map((v) => Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100);
    };
    const amounts = means(AMOUNT);
    if (amounts && rows[13].every((r) => r.every((v) => !v))) reasons[13] = 'Alle vier Werte stehen genau auf 0. Der Ausgleich arbeitet gerade nicht.';
    else if (amounts && Math.abs(amounts.reduce((a, b) => a + b, 0)) > BALANCE) {
      const high = amounts.map((v, i) => (Math.abs(v) > AMOUNT.limit ? i + 1 : 0)).filter(Boolean);
      reasons[13] = `Die vier Werte heben sich nicht auf: ${amounts.map((v) => signed(v, 2)).join(' / ')}. Vermutlich steht hier bei deinem Motor etwas anderes.${high.length ? ` Zylinder ${high.join(', ')} läge über der Grenze. Miss noch einmal und zeig die Werte im Zweifel einer Werkstatt.` : ''}`;
    }
    const timings = means(TIMING);
    const conditions = columns(CONDITION);
    const warm = temperature != null && temperature >= WARM;

    const cylinders = CYLINDERS.map((i) => {
      const amount = reasons[13] || !amounts ? null : amounts[i];
      const timing = timings && timings[i];
      const sum = conditions && conditions[i].reduce((a, b) => a | b, 0);
      const faults = conditions && Object.keys(FAULTS).filter((bit) => sum & bit).map((bit) => FAULTS[bit]);
      const defect = conditions && sum & ~FEW;
      const levels = [amount === null ? 'unknown' : grade(amount, AMOUNT), timing === null ? 'ok' : grade(timing, TIMING), defect ? 'bad' : 'ok'];
      const level = warm ? ['bad', 'unknown', 'watch', 'ok'].find((l) => levels.includes(l)) : 'unknown';
      return { amount, timing, faults, level };
    });
    return { cylinders, reasons, temperature, warm };
  }

  // Ergebnis in Worten
  function verdict({ cylinders, reasons, temperature, warm }) {
    const which = (level) => cylinders.map((c, i) => (c.level === level ? i + 1 : 0)).filter(Boolean).join(', ');
    if (temperature == null) return { level: 'unknown', text: 'Die Temperatur des Motors ließ sich nicht lesen. Ohne sie bewertet die App die Werte nicht.' };
    if (!warm) return { level: 'unknown', text: `Der Motor ist erst ${Math.round(temperature)} °C warm. Kalt weichen die Werte stärker ab, deshalb bewertet die App sie erst ab ${WARM} °C. Fahr ihn warm und prüfe noch einmal.` };
    if (which('bad')) return { level: 'bad', text: `Auffällig: Zylinder ${which('bad')}. Das muss nicht am Injektor liegen. Auch Nockenwelle, Dichtung oder Kompression können der Grund sein. Zeig die Werte einer Werkstatt, bevor du Teile kaufst.` };
    if (which('unknown')) return { level: 'unknown', text: 'Die App kann deine Injektoren nicht bewerten. Der Grund steht unten.' };
    if (which('watch')) return { level: 'watch', text: `Größere Abweichung: Zylinder ${which('watch')}. Das liegt noch unter der Grenze. Prüfe später noch einmal und vergleiche.` };
    const missing = [TIMING, CONDITION].filter((s) => reasons[s.block]).map((s) => s.name);
    return { level: 'ok', text: missing.length ? `Die Kraftstoffmengen aller vier Zylinder sind unauffällig. Nicht geprüft: ${missing.join(' und ')}.` : 'Alle vier Zylinder sind unauffällig.' };
  }

  const signed = (n, digits) => (n > 0 ? '+' : '') + n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const LIMITS = `Normal sind Abweichungen bis ${AMOUNT.ok.toLocaleString('de-DE')} mg und ${TIMING.ok} µs, die Grenze liegt bei ${AMOUNT.limit.toLocaleString('de-DE')} mg und ${TIMING.limit} µs.`;
  const cylinderWord = (r, c) => (r.warm ? WORDS[c.level] : 'Nicht bewertet');

  // Werte eines Zylinders als Zeilen
  function valueLines({ amount, timing, faults }) {
    return [
      `Kraftstoffmenge: ${amount === null ? 'Unbekannt' : `${signed(amount, 2)} mg je Hub`}`,
      `Schaltzeit: ${timing === null ? 'Unbekannt' : `${signed(timing, 0)} µs`}`,
      `Zustand: ${!faults ? 'Unbekannt' : faults.join(', ') || 'Kein Fehler gemeldet'}`,
    ];
  }
  const reasonLines = (reasons) => SPECS.filter((s) => reasons[s.block]).map((s) => `${s.name}, Block ${s.block}: ${reasons[s.block]}`);
  const conditions = (r) => `Motor ${r.temperature == null ? 'mit unbekannter Temperatur' : `${Math.round(r.temperature)} °C warm`}, ${Math.round(r.speed)} Umdrehungen, ${r.rounds} ${r.rounds === 1 ? 'Messung' : 'Messungen'}`;

  // ---------- Texte zum Kopieren ----------

  const stamp = (date) => date.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  const heading = (title, date, demo) => [`OBD Diagnose: ${title}`, stamp(date), ...(demo ? ['DEMO, alle Werte sind erfunden'] : [])];
  const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');

  function injectorReport(r, date, demo) {
    return [
      ...heading('Injektoren', date, demo), conditions(r), verdict(r).text, LIMITS,
      ...r.cylinders.flatMap((c, i) => [`Zylinder ${i + 1}: ${cylinderWord(r, c)}`, ...valueLines(c).map((l) => '  ' + l)]),
      ...reasonLines(r.reasons), 'Blocknummern und Grenzen stammen von verwandten Motoren.',
      ...Object.entries(r.raw).map(([block, fields]) => `Letzte Antwort Block ${block}: ${fields.map((f) => [f.id, f.a, f.b].map(hex).join(' ')).join(', ')}`),
    ].join('\n') + '\n';
  }

  function explain(number, c) {
    const d = describe(number, c.code);
    const type = faultType(c.status);
    return { code: d.code, text: d.text || 'Keine Beschreibung in der App. Suche nach dem Code zusammen mit VW.', type: type.text, state: type.sporadic ? 'sporadisch' : 'momentan vorhanden', sporadic: type.sporadic };
  }

  // cleared: [{ number, codes, date, demo }]
  function codesReport(cleared) {
    return cleared.map(({ number, codes, date, demo }) => [
      ...heading('Fehlercodes vor dem Löschen', date, demo), moduleName(number),
      ...codes.map((c) => explain(number, c)).map((x) => `  ${x.code}: ${x.text}, ${x.type ? x.type + ', ' : ''}${x.state}`),
    ].join('\n') + '\n').join('\n');
  }

  root.SERVICE = {
    ENGINE, DASH, FUNCTIONS, TOPICS: [CHECK, RESET, MOVE, GUIDE], CHANNELS, WORDS, AMOUNT, TIMING, CONDITION, channelText,
    LIMITS, valuesOf, grade, judge, measure, verdict, cylinderWord, valueLines, reasonLines, conditions, injectorReport, explain, codesReport, stamp,
  };
})(window);
