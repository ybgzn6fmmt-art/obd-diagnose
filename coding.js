// Codierung der Komfort-Steuergeräte lesen, sichern und ändern. Ändern geht nur im Simulator, am Auto nur das aus RELEASED.
// Was belegt ist und was nicht, steht mit allen Quellen in CODIEREN.md.
(function (root) {
  'use strict';

  // Bleibt false, bis die Korrekturen aus RELEASED am echten Auto sauber geklappt haben und der Nutzer mehr freigibt.
  // Absichtlich kein Schalter in der Oberfläche.
  const WRITE_ENABLED = false;

  // Nur diese Steuergeräte werden hier überhaupt angesprochen, auch zum Lesen.
  // Nie aufnehmen: Motor 01, Bremsen 03, Airbag 15, Wegfahrsperre 25, Lenkung 44.
  const READABLE = [0x08, 0x09, 0x17, 0x19, 0x42, 0x46, 0x52, 0x69];

  // Enge Erlaubnisliste für das Schreiben: genau ein Bit je Eintrag, nur für die genannte Teilenummer
  // und nur, wenn die Codierung genau so lang ist wie in der Quelle.
  // Bewusst nicht dabei: Leaving Home (00.5), das ohne Lichtsensor auch am Tag schaltet, und alles, was in CODIEREN.md gesperrt ist.
  const POWER_UNITS = [
    { part: /^3C0937049E$/, length: 21, source: 'https://vagcode.info/en/components/7756fed0e8d08ce7ea9b8c9e3d94ad63.html' },
    { part: /^3C0937049AE$/, length: 23, source: 'https://vagcode.info/en/components/7a623dba48c5f5a10722ca9922cefa0d.html' },
  ];
  const WRITE_LIST = POWER_UNITS.flatMap((unit) => [
    { id: 'komfortblinken', byte: 2, bit: 1 },
    { id: 'heckwischer-rueckwaerts-intervall', byte: 2, bit: 0 },
    { id: 'heckwischer-rueckwaerts-dauer', byte: 1, bit: 7 },
    { id: 'traenenwischen-hinten', byte: 3, bit: 5 },
    { id: 'coming-home', byte: 0, bit: 7 },
  ].map((bit) => ({ number: 0x09, kind: 'long', ...unit, ...bit })));

  // Einzeln freigegeben, auch solange WRITE_ENABLED false ist: je Eintrag genau ein Bit in genau diesem Steuergerät.
  // Vom Nutzer am 31.12.2026 verlangt. In seiner gelesenen Codierung ist beides angemeldet. Sein Golf hat kein Xenon,
  // und das Radio ist nachgerüstet. Abmelden passt nur ohne Scheinwerferreinigung, bei ihm ist vermutlich nur die Düse defekt. Busadressen wie vom Gateway in diesem Golf genannt.
  // never: Ist eines dieser Bits gesetzt, wird nicht abgemeldet. Beide stehen für Xenon, dann ist die Reinigung Pflicht.
  const RELEASED = [
    { id: 'scheinwerferreinigung', number: 0x09, address: 0x20, kind: 'long', length: 21, part: /^3C0937049E$/, byte: 1, bit: 1, never: [{ byte: 0, bit: 1 }, { byte: 3, bit: 4 }], source: POWER_UNITS[0].source },
    { id: 'radio', number: 0x19, address: 0x1f, kind: 'long', length: 8, part: /^1K0907530K$/, byte: 3, bit: 6, never: [], source: 'https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_CAN-Gateway' },
  ];

  const MIN_VOLTS = 12.5; // Grenze, die VW für das Beschreiben von Steuergeräten nennt. Meist braucht es dafür ein Ladegerät.
  const RESTART = 3000; // ms, manche Steuergeräte starten nach dem Codieren neu
  const RESENDS = 3;
  // ms, so lange hört der OBDLink höchstens auf die Bestätigung eines Teils. Mit eigener Hörzeit geht der Teil als STPX
  // hinaus. In dieser Form ist die Zahl der Antworten ein eigenes Feld und nicht eine Ziffer hinter acht vollen Bytes.
  const PART_WAIT = 800;

  const hex = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');
  const bytesOf = (s) => (s.match(/../g) || []).map((b) => parseInt(b, 16));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const text = (bytes) => bytes.map((b) => b & 0x7f).filter((b) => b >= 32 && b < 127).map((b) => String.fromCharCode(b)).join('').replace(/\s+/g, ' ').trim();

  // ---------- Antworten zerlegen ----------

  const SHORT = 0x03;
  const LONG = 0x10;

  // Name des Steuergeräts. Manche Geräte nennen darin die Fahrgestellnummer, auch abgeschnitten. Die gehört in keine
  // Sicherung, deshalb wird sie vor dem Kürzen auf 20 Zeichen ersetzt.
  function nameOf(bytes) {
    const all = bytes.map((b) => ((b & 0x7f) >= 32 && (b & 0x7f) < 127 ? String.fromCharCode(b & 0x7f) : ' ')).join('');
    return all.replace(/WVW[A-Z0-9]*|[A-HJ-NPR-Z0-9]{17}/g, (vin) => '***'.padEnd(vin.length)).slice(0, 20).replace(/\s+/g, ' ').trim();
  }

  // Antwort auf 1A 9B ohne 5A 9B: Teilenummer 12, Softwarestand 4, Art 1, kurze Codierung 3, Werkstattkennung 6, Name 20
  function parseIdent(d) {
    if (d.length < 26) return null;
    return {
      part: text(d.slice(0, 12)), software: text(d.slice(12, 16)), component: nameOf(d.slice(26)),
      type: d[16], short: d.slice(17, 20), workshop: d.slice(20, 26), version: d.slice(12, 16),
    };
  }

  // Antwort auf 1A 9A ohne 5A 9A: Werkstattkennung 6, Softwarestand 4, Art 1, Länge 1 (zählt sich mit), Codierung, FF
  function parseLong(d) {
    if (d[10] !== LONG || d[11] < 2 || d.length < 11 + d[11]) return null;
    return { workshop: d.slice(0, 6), version: d.slice(6, 10), bytes: d.slice(12, 11 + d[11]), tail: d.slice(11 + d[11]) };
  }

  const EMPTY = { kind: 'none', text: '', bytes: [], part: '', software: '', component: '', error: null };

  // Beide Antworten zusammen. long ist die Antwort auf 1A 9A und wird nur gebraucht, wenn ident eine lange Codierung ankündigt.
  function parseCoding(ident, long) {
    const id = parseIdent(ident);
    const unknown = { ...EMPTY, error: 'Das Steuergerät liefert keine Codierung in einem bekannten Aufbau.' };
    if (!id) return unknown;
    const { part, software, component, workshop, version } = id;
    const base = { ...EMPTY, part, software, component, workshop, version };
    if (id.type === SHORT) return { ...base, kind: 'short', bytes: id.short, tail: [], text: show('short', id.short) };
    const found = id.type === LONG && long ? parseLong(long) : null;
    return found ? { ...base, ...found, kind: 'long', text: show('long', found.bytes) } : { ...unknown, part, software, component };
  }

  const show = (kind, bytes) => (kind === 'short' ? String(bytes.reduce((n, b) => n * 256 + b, 0)).padStart(7, '0') : hex(bytes));

  // Anfrage zum Schreiben. Alles außer der Codierung bleibt, wie es das Steuergerät selbst geliefert hat.
  function writeRequest(now, bytes) {
    const head = [0x3b, 0x9a, ...now.workshop, ...now.version];
    return now.kind === 'short' ? [...head, SHORT, ...bytes] : [...head, LONG, bytes.length + 1, ...bytes, ...now.tail];
  }

  // ---------- Sicherung als Text ----------

  const TITLE = 'OBD Diagnose, Sicherung einer Codierung';

  function checksum(s) {
    let crc = 0xffff;
    for (let i = 0; i < s.length; i++) {
      crc ^= s.charCodeAt(i) << 8;
      for (let k = 0; k < 8; k++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
    return hex([crc >> 8, crc & 255]);
  }

  function formatBackup(c, date = new Date()) {
    const lines = [
      TITLE, `Steuergerät: ${hex([c.number])}`, `Teilenummer: ${c.part}`, `Software: ${c.software}`, `Bauteil: ${c.component}`,
      `Datum: ${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`, `Codierung ${c.kind === 'short' ? 'kurz' : 'lang'}: ${c.text}`,
      `Werkstattkennung der letzten Codierung: ${hex(c.workshop)}`,
    ];
    return [...lines, `Prüfsumme: ${checksum(lines.join('\n'))}`].join('\n') + '\n';
  }

  // Liefert alle unbeschädigten Sicherungen aus einem Text, auch wenn drumherum etwas anderes steht.
  function parseBackup(source) {
    const found = [];
    const all = source.split(/\r?\n/).map((l) => l.trim());
    all.forEach((line, start) => {
      if (line !== TITLE) return;
      const lines = all.slice(start, start + 8);
      const sum = /^Prüfsumme: ([0-9A-F]{4})$/.exec(all[start + 8] || '');
      if (!sum || sum[1] !== checksum(lines.join('\n'))) return;
      const value = (i) => lines[i].slice(lines[i].indexOf(':') + 1).trim();
      const kind = lines[6].startsWith('Codierung kurz:') ? 'short' : 'long';
      const number = kind === 'short' ? Number(value(6)) : 0;
      found.push({
        number: parseInt(value(1), 16), part: value(2), software: value(3), component: value(4), date: value(5), kind, text: value(6),
        bytes: kind === 'short' ? [(number >> 16) & 255, (number >> 8) & 255, number & 255] : bytesOf(value(6)), workshop: bytesOf(value(7)),
      });
    });
    return found;
  }

  // Sicherungen werden nur angehängt, nie überschrieben: Die erste enthält den Zustand vor jeder Änderung.
  const KEY = 'obd-codierungen';
  const STORE = {
    load: () => root.localStorage.getItem(KEY) || '',
    save: (all) => root.localStorage.setItem(KEY, all),
  };

  // ---------- Erlaubnisse ----------

  const matches = (r, c) => r.number === c.number && r.kind === c.kind && r.length === c.bytes.length && r.part.test(c.part.replace(/\s/g, ''))
    && (r.address === undefined || r.address === c.address);
  const isSet = (bytes, { byte, bit }) => ((bytes[byte] >> bit) & 1) === 1;

  // Würde etwas abgemeldet, das wegen Xenon bleiben muss?
  const forbidden = (now, bytes) => RELEASED.some((r) => matches(r, now) && isSet(now.bytes, r) && !isSet(bytes, r) && r.never.some((b) => isSet(now.bytes, b)));

  // Für die Anzeige einer Korrektur aus RELEASED. reading: Ergebnis von CodingBus.read()
  // null: nicht gelesen. fits: passt zu genau diesem Steuergerät. on: ist angemeldet. blocked: darf nicht abgemeldet werden
  function fixState(id, reading) {
    if (!reading || reading.kind === 'none') return null;
    const rule = RELEASED.find((r) => r.id === id);
    if (!rule || !matches(rule, reading)) return { fits: false, on: null, blocked: false };
    return { fits: true, on: isSet(reading.bytes, rule), blocked: rule.never.some((b) => isSet(reading.bytes, b)) };
  }

  // Darf aus der gelesenen Codierung diese neue werden? Nur Bits aus der Erlaubnisliste dürfen sich unterscheiden.
  function changeAllowed(now, bytes, list = WRITE_LIST) {
    if (bytes.length !== now.bytes.length || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) return false;
    const rules = list.filter((r) => matches(r, now));
    return bytes.every((b, i) => {
      const mask = rules.filter((r) => r.byte === i).reduce((m, r) => m | (1 << r.bit), 0);
      return ((b ^ now.bytes[i]) & ~mask) === 0;
    });
  }

  // state: 'nothing' nichts geändert, 'unknown' unklar, 'different' etwas anderes als gewollt steht jetzt drin
  class CodingError extends Error {
    constructor(message, state = 'nothing', more = {}) {
      super(message);
      Object.assign(this, { state }, more);
    }
  }

  // Am echten Auto begonnen und noch nicht sauber nachgelesen: je Steuergerät der Stand vor dem Schreiben. Steht nur
  // etwas anderes drin als gewollt, darf genau dieser Stand zurück. Dauerhaft gespeichert, falls das iPhone die Seite
  // mittendrin schließt. Nie aus der Demo.
  const OPEN_KEY = 'obd-codierung-offen';
  function unfinished() {
    try { return JSON.parse(root.localStorage.getItem(OPEN_KEY)) || []; } catch (e) { return []; }
  }
  function setUnfinished(list) {
    try {
      if (list.length) root.localStorage.setItem(OPEN_KEY, JSON.stringify(list));
      else root.localStorage.removeItem(OPEN_KEY);
    } catch (e) { /* begin() prüft selbst, ob es geklappt hat */ }
  }
  const rescueFor = (now) => unfinished().find((k) => ['number', 'address', 'part', 'software', 'component', 'kind'].every((x) => k[x] === now[x]));
  const isRescue = (now, bytes) => { const kept = rescueFor(now); return !!kept && same(kept.bytes, bytes); };
  function begin(now) {
    if (rescueFor(now)) return true;
    const { number, address, part, software, component, kind, bytes, text: code, workshop } = now;
    setUnfinished([...unfinished().filter((k) => k.number !== number), { number, address, part, software, component, kind, bytes, text: code, workshop }]);
    return !!rescueFor(now);
  }
  // Neu gelesen: Höchstens das eine freigegebene Bit ist anders als davor. Dann ist nichts mehr offen.
  function settle(now) {
    const kept = now.kind !== 'none' && rescueFor(now);
    if (kept && changeAllowed({ ...now, bytes: kept.bytes }, now.bytes, RELEASED)) setUnfinished(unfinished().filter((k) => k.number !== now.number));
  }

  // Fehler aus vw.js: Ablehnungen tragen code, Störungen auf dem Kanal tragen kind. Auch Bluetooth-Fehler des Browsers
  // haben eine Zahl in code, sind aber keine Antwort des Steuergeräts.
  const isRefusal = (e) => typeof e.code === 'number' && !(e instanceof root.DOMException);
  const isChannel = (e) => typeof e.kind === 'string';

  // ---------- Bausteine, die auch workshop.js benutzt. Die Sperren sitzen bei den Aufrufern. ----------

  async function openSession(bus, address) {
    await bus._refresh(); // nach langem Stillstand hat der Adapter seine Einstellungen verloren
    await bus._open(address);
    if (bus.channel.session) return;
    try {
      await bus._exchange([0x10, 0x89]);
    } catch (e) {
      if (!isRefusal(e)) throw e; // manche Geräte antworten auch ohne Diagnosesitzung
    }
    bus.channel.session = true;
  }

  // Drehzahl aus Messwertblock 1 des Motors, Feldart 1. null: nicht lesbar
  async function engineSpeed(bus) {
    let fields;
    try {
      fields = (await bus._read(0x01, [0x21, 0x01])).slice(1);
    } catch (e) {
      if (bus.elm.closed || !(isRefusal(e) || isChannel(e))) throw e;
      return null;
    }
    for (let i = 0; i + 2 < fields.length; i += 3) if (fields[i] === 1) return (fields[i + 1] * fields[i + 2]) / 5;
    return null;
  }

  // Nachricht senden, auch eine lange: Jeder Teil wird einzeln bestätigt, erst dann kommt der nächste. Fehlt am Ende
  // ein Teil, ist die Nachricht unvollständig, und das Steuergerät führt sie nicht aus.
  async function sendConfirmed(bus, payload, tries) {
    const c = bus.channel;
    await bus._drain();
    const body = [payload.length >> 8, payload.length & 255, ...payload];
    let frames = [];
    for (let i = 0; i < body.length; i += 7) {
      const last = i + 7 >= body.length;
      const seq = c.send;
      c.send = (c.send + 1) & 15;
      frames = await sendPart(bus, [(last ? 0x10 : 0x00) | seq, ...body.slice(i, i + 7)], c.send, last, tries);
    }
    let message = await bus._receive(frames);
    for (let i = 0; i < 20; i++) {
      if (message[0] === payload[0] + 0x40) return message.slice(1);
      if (message[0] === 0x7f && message[2] !== 0x78) throw Object.assign(new Error('Das Steuergerät lehnt ab.'), { code: message[2] });
      message = await bus._receive([]); // 78: Antwort kommt noch
    }
    throw new Error('Das Steuergerät hat nicht rechtzeitig geantwortet.');
  }

  // Wiederholt denselben Teil mit derselben Nummer, bis er bestätigt ist. Doppelte erkennt das Steuergerät an der Nummer.
  async function sendPart(bus, frame, next, last, tries = RESENDS) {
    const c = bus.channel;
    let waits = 0;
    for (let i = 0; i < tries; i++) {
      const frames = await (last ? bus._say(frame, c.single ? 2 : 0) : bus._raw(c.tx, frame, 1, PART_WAIT));
      if (frames.some((f) => f.data[0] === 0xa8)) {
        bus.channel = null;
        break;
      }
      // 9x heißt: angekommen, aber noch nicht bereit. Vor dem letzten Teil wird dann abgebrochen, die Nachricht bleibt unvollständig.
      const busy = frames.some((f) => f.data[0] === (0x90 | next));
      if (busy && !last) break;
      const arrived = busy || frames.some((f) => f.data[0] === (0xb0 | next)) || (last && frames.some((f) => f.data[0] >> 4 < 4));
      if (arrived) return frames;
      // Nicht angenommen, das Steuergerät ist noch mit der vorigen Anfrage beschäftigt. Das zählt nicht als Versuch.
      if (frames.some((f) => f.data[0] === (0x90 | (frame[0] & 15))) && waits++ < 25) {
        i--;
        await bus.clock.sleep(100);
      }
    }
    throw Object.assign(new Error('Ein Teil der Nachricht wurde nicht bestätigt.'), { kind: 'other' });
  }

  class CodingBus {
    // bus: verbundener VW.VwBus. store und rules sind nur für Tests austauschbar.
    constructor(bus, { store = STORE, rules = [...WRITE_LIST, ...RELEASED] } = {}) {
      this.bus = bus;
      this.store = store;
      this.rules = rules;
      this.ticket = null; // die eine Nachricht, die gerade trotz Sperre hinausdarf
    }

    // Solange WRITE_ENABLED false ist, ist der Schreibweg nur für den Simulator ganz offen, am Auto dazu das aus RELEASED.
    get writable() { return WRITE_ENABLED || (!!root.GolfSim && this.bus.elm.transport instanceof root.GolfSim); }

    permits({ number, address }) { return this.writable || RELEASED.some((r) => r.number === number && r.address === address); }

    // ---------- Lesen ----------

    // kind: 'short', 'long' oder 'none'. Bei 'none' sagt error, warum nichts angezeigt werden kann.
    read(module) {
      return this.bus._exclusive(async () => {
        try {
          const now = await this._read(module);
          if (!this.writable) settle(now);
          return now;
        } finally {
          await this.bus._close();
        }
      });
    }

    async _read(module) {
      const { bus } = this;
      const { number, address } = module;
      const none = (error, more = {}) => ({ ...EMPTY, ...more, number, address, kind: 'none', error });
      if (bus.engineOnly) return none('Dafür braucht es einen Adapter, der alle Steuergeräte erreicht.');
      if (!READABLE.includes(module.number)) return none('Dieses Steuergerät gehört nicht zum Codieren.');
      let ident;
      const ask = async (id) => {
        const answer = await bus._read(module.address, [0x1a, id]);
        if (answer[0] !== id) throw Object.assign(new Error('Das Steuergerät hat etwas anderes geantwortet als gefragt.'), { kind: 'other' });
        return answer.slice(1);
      };
      try {
        ident = await ask(0x9b);
        const long = ident[16] === LONG ? await ask(0x9a) : null;
        return { ...parseCoding(ident, long), number, address };
      } catch (e) {
        if (bus.elm.closed || !(isRefusal(e) || isChannel(e))) throw e;
        if (!ident) return none(e.message);
        const { part, software, component } = parseCoding(ident);
        return none(isRefusal(e) ? 'Das Steuergerät gibt seine Codierung auf diesem Weg nicht heraus.' : e.message, { part, software, component });
      }
    }

    // ---------- Ändern, am Auto nur das aus RELEASED ----------

    // changes: { Kennung aus der Erlaubnisliste: true oder false }
    change(module, changes) { return this._guarded(module, (now) => this._changed(now, changes)); }

    // Neue Codierung mit diesen Änderungen. Wirft, wenn etwas davon nicht erlaubt ist.
    _changed(now, changes) {
      const bytes = now.bytes.slice();
      for (const [id, on] of Object.entries(changes)) {
        const rule = this.rules.find((r) => r.id === id && matches(r, now));
        if (!rule) throw new CodingError('Diese Funktion ist für dein Steuergerät nicht freigegeben.');
        bytes[rule.byte] = !!on === !rule.inverted ? bytes[rule.byte] | (1 << rule.bit) : bytes[rule.byte] & ~(1 << rule.bit);
      }
      if (!changeAllowed(now, bytes, this.rules)) throw new CodingError('Die Änderung würde mehr verändern als erlaubt.');
      this._checkReleased(now, bytes);
      return bytes;
    }

    // Letzte Prüfung vor dem Schreiben, egal woher die neue Codierung kommt.
    _checkReleased(now, bytes) {
      if (!this.writable && isRescue(now, bytes)) return;
      if (forbidden(now, bytes)) throw new CodingError('Im Bordnetz ist Xenon angemeldet. Dann ist die Scheinwerferreinigung Pflicht, und die App meldet sie nicht ab.');
      if (this.writable) return;
      if (!RELEASED.some((r) => matches(r, now))) throw new CodingError('Für genau dieses Steuergerät ist am Auto nichts freigegeben.');
      if (!changeAllowed(now, bytes, RELEASED)) throw new CodingError('Diese Einstellung ist am Auto noch gesperrt.');
    }

    // Eine Korrektur aus RELEASED für die Oberfläche. Zuerst wird die Codierung unverändert zurückgeschrieben. Lehnt das
    // Steuergerät schon das ab, bleibt alles, wie es war. Erst danach ändert sich das eine Bit.
    // onStep bekommt 'read', 'trial' und 'change'. stopped wird gefragt, bevor sich etwas ändert.
    // Ergebnis: { changed, stopped, before, after, backup }
    fix(module, id, on, { onStep = () => {}, stopped = () => false } = {}) {
      const { bus } = this;
      const work = async () => {
        if (!RELEASED.some((r) => r.id === id)) throw new CodingError('Diese Korrektur gibt es nicht.');
        if (!this.permits(module)) throw new CodingError('Das Schreiben ist abgeschaltet. Für dieses Steuergerät ist am Auto nichts freigegeben.');
        onStep('read');
        const now = await this.read(module);
        if (now.kind === 'none') throw new CodingError(now.error);
        const none = { changed: false, stopped: false, before: now, after: now, backup: null };
        if (same(this._changed(now, { [id]: on }), now.bytes)) return none;
        if (stopped()) return { ...none, stopped: true };
        onStep('trial');
        const { backup } = await this.probe(module);
        if (stopped()) return { ...none, stopped: true, backup };
        onStep('change');
        return { stopped: false, ...await this._guarded(module, (car) => this._changed(car, { [id]: on }), { stopped }) };
      };
      if (bus.working) return Promise.reject(new CodingError('Es läuft gerade noch etwas anderes. Warte, bis es fertig ist.'));
      bus.elm.unsettled(); // hier zählt jede Zeile im Protokoll
      // Alles, was beim Schreiben schiefgeht, trägt state. Ohne state ist beim Lesen davor etwas passiert.
      const result = Promise.resolve().then(work).catch((e) => {
        throw e instanceof CodingError ? e : new CodingError(`${bus.elm.closed ? 'Die Verbindung zum Adapter ist abgebrochen.' : e.message} Es ist nichts geändert.`);
      });
      // Solange etwas läuft, darf die Verbindung nicht getrennt werden, wie in workshop.js.
      const end = () => { if (bus.working === mine) bus.working = null; };
      const mine = bus.working = result.then(end, end);
      return result;
    }

    // Schreibt eine Sicherung zurück. Sie muss von genau diesem Steuergerät stammen.
    restore(module, backup) {
      return this._guarded(module, (now) => {
        const fits = ['number', 'part', 'software', 'component', 'kind'].every((k) => backup[k] === now[k]) && backup.bytes.length === now.bytes.length;
        if (!fits) throw new CodingError('Die Sicherung passt nicht zu diesem Steuergerät.');
        return backup.bytes.slice();
      });
    }

    // Erster Test am Auto: schreibt die gelesene Codierung unverändert zurück. Geht etwas schief, bleibt alles, wie es war.
    probe(module) { return this._guarded(module, (now) => now.bytes.slice(), { always: true }); }

    // always: auch schreiben, wenn sich nichts ändert. stopped wird unmittelbar vor dem Schreiben noch einmal gefragt.
    _guarded(module, plan, options = {}) {
      return this.bus._exclusive(async () => {
        if (!this.permits(module)) throw new CodingError('Das Schreiben ist abgeschaltet. Für dieses Steuergerät ist am Auto nichts freigegeben.');
        try {
          return await this._write(module, plan, options);
        } finally {
          this.ticket = null;
          if (!this.bus.elm.closed) await this.bus._close();
        }
      });
    }

    async _write(module, plan, { always = false, stopped = () => false }) {
      const { bus } = this;
      await this._checkCar();
      const now = await this._read(module);
      if (now.kind === 'none') throw new CodingError(now.error);
      // Zweimal lesen: Auf einer falsch übertragenen Codierung darf keine Änderung aufbauen.
      await bus._close();
      const again = await this._read(module);
      // Verglichen wird alles, was mit hinausgeht, nicht nur die Codierung selbst.
      if (again.kind !== now.kind || again.part !== now.part || !['bytes', 'workshop', 'version', 'tail'].every((k) => same(again[k], now[k]))) throw new CodingError('Zweimal gelesen, zwei verschiedene Ergebnisse. Es ist nichts geändert.');
      if (now.tail.length > 1) throw new CodingError('Hinter der Codierung steht etwas Unbekanntes. Es ist nichts geändert.');
      const bytes = plan(now);
      this._checkReleased(now, bytes);
      // Laut Quelle hat das oberste Bit im kurzen Schreibbefehl eine andere Bedeutung (Anmeldung).
      if (now.kind === 'short' && bytes[0] & 0x80) throw new CodingError('Diese Codierung ist zu groß, um sie sicher zu schreiben.');
      const changed = !same(bytes, now.bytes);
      if (!changed && !always) return { changed, before: now, after: now, backup: null };
      await this._checkVolts(); // seit der ersten Messung sind Sekunden vergangen
      if (stopped()) return { changed: false, stopped: true, before: now, after: now, backup: null };
      const backup = this._save(now);
      if (!this.writable && !begin(now)) throw new CodingError('Die Sicherung ließ sich nicht speichern. Es ist nichts geändert.');

      let problem = null;
      try {
        await openSession(bus, module.address);
        const request = writeRequest(now, bytes);
        this.ticket = hex(request);
        const answer = await this._send(request);
        if (answer[0] !== 0x9a) problem = new Error('Das Steuergerät hat unerwartet geantwortet.');
      } catch (e) {
        if (bus.elm.closed) throw new CodingError('Die Verbindung ist beim Schreiben abgebrochen. Verbinde neu und lies die Codierung zuerst wieder aus.', 'unknown', { backup });
        problem = e;
      }

      // Was wirklich gespeichert ist, zeigt nur neues Lesen. Es wird nie von selbst ein zweites Mal geschrieben.
      let after = null;
      for (let i = 0; i < 3 && !(after && after.kind !== 'none'); i++) {
        await bus._close();
        await bus.clock.sleep(RESTART);
        try {
          after = await this._read(module);
        } catch (e) {
          if (bus.elm.closed) break; // sonst noch einmal versuchen
        }
      }
      if (!after || after.kind === 'none') throw new CodingError('Unklar, ob die Codierung gespeichert ist: Das Steuergerät ließ sich danach nicht lesen.', 'unknown', { backup });
      if (!this.writable) settle(after);
      if (same(after.bytes, bytes) && (changed || !problem)) return { changed, before: now, after, backup };
      if (same(after.bytes, now.bytes)) {
        throw new CodingError(problem && isRefusal(problem) ? `Das Steuergerät hat die Änderung abgelehnt (Grund ${hex([problem.code])}). Es ist alles wie vorher.` : 'Die Änderung wurde nicht übernommen. Es ist alles wie vorher.', 'nothing', { backup });
      }
      throw new CodingError('Es steht etwas anderes im Steuergerät als gewollt. Stelle die Sicherung wieder her.', 'different', { backup, after });
    }

    async _checkCar() {
      const { bus } = this;
      await bus._refresh();
      await bus._close();
      await this._checkVolts();
      const rpm = await engineSpeed(bus);
      if (rpm === null) throw new CodingError('Die Drehzahl lässt sich nicht lesen. Ohne diese Prüfung wird nichts geschrieben.');
      if (rpm > 0) throw new CodingError('Der Motor läuft. Schalte ihn aus und lass die Zündung an.');
      await bus._close();
    }

    async _checkVolts() {
      const volts = await this.bus.elm.voltage();
      if (volts == null) throw new CodingError('Die Spannung lässt sich nicht messen. Ohne diese Prüfung wird nichts geschrieben.');
      if (volts < MIN_VOLTS) throw new CodingError(`Die Batterie ist mit ${volts.toLocaleString('de-DE')} V zu schwach zum Codieren. Schließe ein Ladegerät an.`);
    }

    _save(now) {
      const entry = formatBackup(now);
      let kept = false;
      try {
        const old = this.store.load();
        this.store.save(old + (old ? '\n' : '') + entry);
        const last = parseBackup(this.store.load()).pop();
        kept = !!last && last.part === now.part && last.number === now.number && last.kind === now.kind && same(last.bytes, now.bytes);
      } catch (e) { /* zum Beispiel kein Speicherplatz */ }
      if (!kept) throw new CodingError('Die Sicherung ließ sich nicht speichern. Es ist nichts geändert.');
      return parseBackup(entry)[0];
    }

    async _send(payload) {
      const open = this.writable || this.ticket === hex(payload);
      this.ticket = null; // gilt nur für ein Mal
      if (!open || payload[0] !== 0x3b || payload[1] !== 0x9a) throw new Error('Dieser Befehl ist hier gesperrt.');
      return sendConfirmed(this.bus, payload);
    }
  }

  root.CODING = { WRITE_ENABLED, READABLE, WRITE_LIST, RELEASED, fixState, unfinished, isRefusal, CodingBus, CodingError, parseCoding, parseIdent, parseLong, formatBackup, parseBackup, writeRequest, changeAllowed, openSession, engineSpeed, sendConfirmed };
})(window);
