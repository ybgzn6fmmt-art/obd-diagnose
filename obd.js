// OBD2-Logik: Verbindung zum ELM327, Protokoll und Umrechnung. Keine Oberfläche.
(function (root) {
  'use strict';

  const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
  const toBytes = (s) => (s.match(/../g) || []).map((b) => parseInt(b, 16));

  // ---------- Antworten zerlegen ----------

  const ERRORS = [
    ['UNABLE TO CONNECT', 'Keine Verbindung zum Auto. Ist die Zündung an?'],
    ['BUS INIT', 'Keine Verbindung zum Auto. Ist die Zündung an?'],
    ['CAN ERROR', 'Fehler auf dem Datenbus. Sitzt der Adapter fest?'],
    ['BUS ERROR', 'Fehler auf dem Datenbus. Sitzt der Adapter fest?'],
    ['BUFFER FULL', 'Der Adapter kommt nicht hinterher. Bitte erneut versuchen.'],
    ['LV RESET', 'Die Spannung am Adapter ist eingebrochen. Bitte neu verbinden.'],
  ];

  function findError(raw) {
    const text = raw.toUpperCase();
    if (/BUS INIT: ?(\.*)OK/.test(text)) return null;
    const hit = ERRORS.find(([key]) => text.includes(key));
    return hit ? hit[1] : null;
  }

  // Liefert je Steuergerät vollständige Nachrichten. Setzt eingeschaltete Header (ATH1) voraus.
  // Protokoll 6/8: CAN mit 11 Bit, 7/9: CAN mit 29 Bit, 1 bis 5: ältere Protokolle.
  function parseMessages(raw, protocol) {
    const lines = raw.toUpperCase().split(/[\r\n]+/)
      .map((l) => l.replace(/SEARCHING\.*|BUS INIT: ?\.*OK|[\s\0]/g, ''))
      .filter((l) => /^[0-9A-F]{4,}$/.test(l));
    const out = [];

    if (!'6789'.includes(protocol)) {
      for (const line of lines) {
        const b = toBytes(line);
        if (b.length >= 5) out.push({ ecu: hex(b[2]), data: b.slice(3, -1) });
      }
      return out;
    }

    const headLen = protocol === '6' || protocol === '8' ? 3 : 8;
    const open = {};
    for (const line of lines) {
      const ecu = line.slice(0, headLen);
      const b = toBytes(line.slice(headLen));
      if (!b.length) continue;
      const type = b[0] >> 4;
      if (type === 0) {
        const len = b[0] & 15;
        if (len && b.length > len) out.push({ ecu, data: b.slice(1, 1 + len) });
      } else if (type === 1) {
        open[ecu] = { len: ((b[0] & 15) << 8) | b[1], data: b.slice(2), next: 1 };
      } else if (type === 2 && open[ecu]) {
        const m = open[ecu];
        if ((b[0] & 15) !== m.next) { delete open[ecu]; continue; }
        m.next = (m.next + 1) & 15;
        m.data.push(...b.slice(1));
        if (m.data.length >= m.len) {
          out.push({ ecu, data: m.data.slice(0, m.len) });
          delete open[ecu];
        }
      }
    }
    return out;
  }

  function decodeDtc(a, b) {
    return 'PCBU'[a >> 6] + ((a >> 4) & 3) + (a & 15).toString(16).toUpperCase() + hex(b);
  }

  function parseDtcs(messages, mode, protocol) {
    const answers = messages.filter((m) => m.data[0] === mode + 0x40);
    if (!answers.length) return null; // keine Antwort ist nicht dasselbe wie "kein Fehler"
    const codes = new Set();
    for (const { data } of answers) {
      const start = '6789'.includes(protocol) ? 2 : 1; // CAN schickt zuerst die Anzahl
      for (let i = start; i + 1 < data.length; i += 2) {
        if (data[i] || data[i + 1]) codes.add(decodeDtc(data[i], data[i + 1]));
      }
    }
    return [...codes];
  }

  function parseVin(messages, protocol) {
    const parts = messages.filter((m) => m.data[0] === 0x49 && m.data[1] === 2);
    if (!parts.length) return null;
    const first = parts.filter((m) => m.ecu === parts[0].ecu);
    const bytes = '6789'.includes(protocol)
      ? first[0].data.slice(3)
      : first.sort((x, y) => x.data[2] - y.data[2]).flatMap((m) => m.data.slice(3));
    const vin = bytes.filter((c) => c > 32 && c < 127).map((c) => String.fromCharCode(c)).join('');
    return vin.length === 17 ? vin : null;
  }

  // ---------- Istwerte ----------

  const word = (d) => d[0] * 256 + d[1];
  const pct = (d) => (d[0] * 100) / 255;
  const temp = (d) => d[0] - 40;
  const trim = (d) => (d[0] * 100) / 128 - 100;
  const P = (pid, name, unit, len, digits, calc, std) => ({ pid, name, unit, len, digits, calc, std: !!std });

  const PIDS = [
    P(0x0c, 'Drehzahl', 'U/min', 2, 0, (d) => word(d) / 4, true),
    P(0x0d, 'Geschwindigkeit', 'km/h', 1, 0, (d) => d[0], true),
    P(0x05, 'Kühlmittel', '°C', 1, 0, temp, true),
    P(0x5c, 'Motoröl', '°C', 1, 0, temp, true),
    P(0x04, 'Motorlast', '%', 1, 0, pct, true),
    P(0x0b, 'Saugrohrdruck (absolut)', 'mbar', 1, 0, (d) => d[0] * 10, true),
    P(0x33, 'Luftdruck', 'mbar', 1, 0, (d) => d[0] * 10),
    P(0x10, 'Luftmasse', 'g/s', 2, 1, (d) => word(d) / 100, true),
    P(0x0f, 'Ansaugluft', '°C', 1, 0, temp, true),
    P(0x46, 'Außentemperatur', '°C', 1, 0, temp),
    P(0x11, 'Drosselklappe', '%', 1, 0, pct),
    P(0x49, 'Gaspedal', '%', 1, 0, pct),
    P(0x0e, 'Zündwinkel vor OT', '°', 1, 1, (d) => d[0] / 2 - 64),
    P(0x06, 'Gemisch kurzfristig, Bank 1', '%', 1, 1, trim),
    P(0x07, 'Gemisch langfristig, Bank 1', '%', 1, 1, trim),
    P(0x08, 'Gemisch kurzfristig, Bank 2', '%', 1, 1, trim),
    P(0x09, 'Gemisch langfristig, Bank 2', '%', 1, 1, trim),
    P(0x14, 'Lambdasonde 1, Bank 1', 'V', 2, 2, (d) => d[0] / 200),
    P(0x15, 'Lambdasonde 2, Bank 1', 'V', 2, 2, (d) => d[0] / 200),
    P(0x0a, 'Kraftstoffdruck', 'bar', 1, 2, (d) => (d[0] * 3) / 100),
    P(0x23, 'Raildruck', 'bar', 2, 0, (d) => word(d) / 10),
    P(0x5e, 'Verbrauch', 'l/h', 2, 1, (d) => word(d) / 20),
    P(0x2f, 'Tankinhalt', '%', 1, 0, pct),
    P(0x2c, 'AGR Sollwert', '%', 1, 0, pct),
    P(0x3c, 'Katalysator, Bank 1', '°C', 2, 0, (d) => word(d) / 10 - 40),
    P(0x42, 'Spannung Steuergerät', 'V', 2, 1, (d) => word(d) / 1000, true),
    P(0x1f, 'Laufzeit seit Start', 'min', 2, 0, (d) => word(d) / 60),
    P(0x21, 'Strecke mit Motorleuchte', 'km', 2, 0, word),
    P(0x31, 'Strecke seit Löschen', 'km', 2, 0, word),
  ];

  // ---------- ELM327 ----------

  const BASICS = ['ATE0', 'ATL0', 'ATS0', 'ATH1'];
  const CLOCK = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
  // OBDLink-Adapter schlafen nach 10 Minuten ohne Befehl ein. Der nächste Befehl weckt sie nur, geht dabei
  // verloren, und alle Einstellungen sind weg. Deshalb wird nach einer langen Pause erst geweckt.
  const NAP = 9 * 60000;
  // So lange hält ein Steuergerät die K-Leitung nach der letzten Nachricht offen. Vorher nimmt es keinen neuen Start an.
  const LINE_QUIET = 5500;

  class Elm {
    constructor(transport) {
      this.transport = transport;
      this.protocol = '6';
      this.buffer = '';
      this.pending = null;
      this.queue = Promise.resolve();
      this.closed = false;
      this.onclose = null;
      this.fresh = false; // direkt nach reset() ohne weitere Befehle
      this.online = null; // Nummer des Protokolls, über das gerade ein Steuergerät antwortet
      this.lineEnd = -Infinity; // wann die letzte Verbindung über die K-Leitung endete
      this.clock = transport.clock || CLOCK;
      this.chip = undefined; // Kennung eines STN-Chips, wie er in OBDLink-Adaptern steckt, sonst null
      this.lastUsed = this.clock.now();
      this.naps = 0; // so oft hat der Adapter seine Einstellungen im Schlaf verloren
      this.timeScale = 1; // Tests verkürzen damit alle Wartezeiten
      this.log = [];
      this.onnote = null; // bekommt jede Zeile des Protokolls mit ihrer Uhrzeit
      this.held = null; // beim gleichmäßigen Lesen: die letzten Zeilen, die nur bei einem Fehler ins Protokoll kommen
      this.left = 0;
      this.rounds = 0;
      this.started = Date.now();
      transport.ondata = (text) => this._receive(text);
      transport.onclose = () => this._closed('Verbindung zum Adapter getrennt.');
    }

    _receive(text) {
      this.buffer += text;
      const end = this.buffer.indexOf('>');
      if (end < 0) return;
      const reply = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      if (this.pending) this.pending.resolve(reply);
    }

    _closed(reason) {
      if (this.closed) return;
      this.closed = true;
      this.note('Ende: ' + reason);
      if (this.pending) this.pending.reject(new Error(reason));
      if (this.onclose) this.onclose(reason);
    }

    close(reason = 'Verbindung beendet.') {
      this._closed(reason);
      this.transport.close();
    }

    _note(line) {
      if (/^[!~#]|^<.*(ERROR|STOPPED|FULL|UNABLE|\?)/.test(line)) this.unsettled();
      if (this.held) this.held.push([line, Date.now()]);
      else this._log(line);
    }

    _log(line, at = Date.now()) {
      this.log.push(`${((at - this.started) / 1000).toFixed(2)} ${line}`);
      if (this.log.length > 6000) this.log.splice(2000, 1000); // der Verbindungsaufbau am Anfang bleibt
      if (this.onnote) this.onnote(line, at);
    }

    // Messwerte laufen viele Male je Sekunde ein. Nach 10 fehlerfreien Runden kommen nur noch Stichproben ins Protokoll.
    // Geht etwas schief, stehen die letzten 80 Zeilen davor vollständig da.
    settled() {
      if (++this.rounds <= 10) return;
      if (!this.held) {
        this._log('# Läuft gleichmäßig, ab hier nur Stichproben');
        this.held = [];
        return;
      }
      const sample = this.rounds % 50 === 0;
      const extra = this.held.length - (sample ? 8 : 80);
      if (extra > 0) {
        this.held.splice(0, extra);
        this.left += extra;
      }
      if (!sample) return;
      this._spill();
      this.held = [];
    }

    _spill() {
      if (this.left) this._log(`# ${this.left} Zeilen ohne Auffälligkeit ausgelassen`);
      for (const [line, at] of this.held) this._log(line, at);
      this.held = null;
      this.left = 0;
    }

    // Ein Fehler oder etwas Neues: ab hier wieder alles aufzeichnen.
    unsettled() {
      if (this.held) this._spill();
      this.rounds = 0;
    }

    note(text) { this._note('# ' + text); }

    logText() { return this.log.join('\n'); }

    // Schickt Zeichen und wartet auf das ">". Liefert null, wenn es ausbleibt.
    async _ask(text, ms) {
      if (this.closed) throw new Error('Keine Verbindung zum Adapter.');
      const show = (reply) => reply.replace(/[\r\n]+/g, ' | ').replace(/\0/g, '').trim();
      this.buffer = '';
      if (/^AT(Z|PC|SP.)\r/.test(text)) {
        if (['3', '4', '5'].includes(this.online)) this.lineEnd = this.clock.now();
        this.online = null;
      }
      this._note('> ' + (text.trim() || 'Leerzeichen'));
      let timer;
      try {
        const reply = await new Promise((resolve, reject) => {
          this.pending = { resolve, reject };
          timer = setTimeout(() => resolve(null), ms * this.timeScale);
          Promise.resolve(this.transport.write(text)).catch(reject);
        });
        if (reply !== null) this._note('< ' + show(reply));
        else this._note(`~ keine Eingabebereitschaft nach ${ms / 1000} s${this.buffer.trim() ? ', bis dahin: ' + show(this.buffer) : ''}`);
        return reply;
      } catch (e) {
        this._note('! ' + errorText(e));
        throw e;
      } finally {
        clearTimeout(timer);
        this.pending = null;
      }
    }

    // Einfache Adapter bleiben bei manchen CAN-Nachrichten hängen. Jedes Zeichen bricht eine laufende Abfrage ab.
    // Ein Leerzeichen richtet dabei am wenigsten an, ein Zeilenende allein würde den letzten Befehl wiederholen.
    async _wake() {
      for (const [text, ms] of [[' ', 1000], ['ATI\r', 1500], ['ATZ\r', 5000]]) {
        if ((await this._ask(text, ms)) === null) continue;
        // Kam das erste Zeichen als Abbruch an, wird der Rest noch als eigener Befehl beantwortet.
        await new Promise((r) => setTimeout(r, 250 * this.timeScale));
        if (text === 'ATZ\r') for (const cmd of BASICS) await this._ask(cmd + '\r', 2000);
        return;
      }
      const reason = 'Der Adapter antwortet nicht mehr. Zieh ihn kurz ab, steck ihn wieder ein und verbinde neu.';
      this.close(reason);
      throw new Error(reason);
    }

    // Immer nur ein Befehl gleichzeitig, sonst bricht der ELM327 den vorigen ab.
    // Hängt der Adapter, trägt der Fehler hang = true. Die Verbindung bleibt dann benutzbar.
    send(cmd, timeout = 6000) {
      const run = async () => {
        if (this.napping()) await this._rouse();
        this.fresh = false;
        const reply = await this._ask(cmd + '\r', timeout);
        this.lastUsed = this.clock.now();
        if (reply !== null) return reply;
        await this._wake();
        const e = new Error('Der Adapter hat sich bei einer Abfrage aufgehängt.');
        e.hang = true;
        throw e;
      };
      const result = this.queue.then(run);
      this.queue = result.catch(() => {});
      return result;
    }

    async query(cmd, timeout) {
      const raw = await this.send(cmd, timeout);
      const error = findError(raw);
      if (error) throw new Error(error);
      return parseMessages(raw, this.protocol);
    }

    // STN-Chips lassen sich ohne Neustart auf Werkseinstellung bringen. Das geht schneller,
    // und die Bluetooth-Verbindung ist dabei sicher nicht in Gefahr.
    async reset() {
      if (this.chip === undefined) await this._findChip();
      if (this.chip) await this.send('ATPC');
      if (!this.chip || !/OK/i.test(await this.send('ATD'))) await this.send('ATZ', 8000);
      for (const cmd of BASICS) await this.send(cmd);
      this.fresh = true;
    }

    async _findChip() {
      this.chip = null;
      try {
        const found = /STN\d+[^\r\n>]*/i.exec(await this.send('STI', 2000));
        if (found) this.chip = found[0].trim().toUpperCase();
      } catch (e) {
        if (!e.hang) throw e;
      }
    }

    napping() { return !!this.chip && !this.closed && this.clock.now() - this.lastUsed > NAP; }

    async _rouse() {
      this.note('Lange Pause, der Adapter wird geweckt');
      this.lastUsed = this.clock.now();
      this.naps++;
      await this._wake();
      for (const cmd of [...BASICS, 'ATSP' + this.protocol]) await this._ask(cmd + '\r', 2000);
    }

    // Weckt den Adapter, falls er schläft. Für Aufrufer, die danach selbst neu einstellen.
    rouse() {
      const result = this.queue.then(() => (this.napping() ? this._rouse() : null));
      this.queue = result.catch(() => {});
      return result;
    }

    async quiet() {
      const wait = this.lineEnd + LINE_QUIET - this.clock.now();
      if (wait > 0) await this.clock.sleep(wait);
    }

    // Fragt ein einzelnes Protokoll nach genormtem OBD2.
    async _probe(number) {
      await this.send('ATPC');
      if (number !== '6') await this.quiet();
      await this.send('ATSP' + number);
      let raw;
      try {
        raw = await this.send('0100', number === '6' ? 5000 : 15000); // die K-Leitung braucht zum Aufwachen Sekunden
      } catch (e) {
        if (!e.hang) throw e;
        return 'hang';
      }
      if (parseMessages(raw, number).some((m) => m.data[0] === 0x41)) {
        this.protocol = this.online = number;
        return 'ok';
      }
      return !findError(raw) && /NO DATA/i.test(raw) ? 'silent' : 'error';
    }

    // Zurück zu Standard-OBD2 über das Protokoll, das zuletzt geantwortet hat.
    async resume() {
      await this.reset();
      return (await this._probe(this.protocol)) === 'ok';
    }

    // Nur fürs Protokoll: Daran lässt sich erkennen, welcher Chip im Adapter steckt.
    async _identify() {
      for (const cmd of ['AT@1', this.chip ? 'STDI' : 'ATPPS']) {
        try {
          await this.send(cmd, 2000);
        } catch (e) {
          if (!e.hang) throw e;
        }
      }
    }

    // Grenzt ein, warum das Auto nicht antwortet. Bei 'ok' ist Standard-OBD2 danach fertig eingestellt.
    async diagnose(onStep = () => {}) {
      onStep('Adapter wird geprüft …');
      await this.reset();
      await this._identify();
      const result = { voltage: await this.voltage(), can: 'silent', kline: 'silent' };
      onStep('CAN-Bus wird geprüft …');
      result.can = await this._probe('6');
      if (result.can === 'ok') return result;
      onStep('K-Leitung zum Motor wird geprüft …');
      for (const number of ['4', '5', '3']) {
        result.kline = await this._probe(number);
        if (result.kline === 'ok') break;
      }
      return result;
    }

    // Viele Adapter übersehen bei der automatischen Suche die älteren Protokolle über die K-Leitung,
    // zum Beispiel beim Golf 5 1.9 TDI mit 90 PS. Deshalb danach jedes einzeln.
    async connectObd(onStep = () => {}) {
      const tries = [
        ['0', 'Protokoll wird gesucht'], ['4', 'KWP2000, langsamer Start'], ['5', 'KWP2000, schneller Start'],
        ['3', 'ISO 9141-2'], ['6', 'CAN'],
      ];
      if (!this.fresh) await this.reset(); // Filter und Kopfdaten vom VW-Protokoll würden stören
      let unreadable = false;
      for (const [number, name] of tries) {
        onStep(`${name} …`);
        await this.send('ATPC');
        if (number !== '6') await this.quiet();
        await this.send('ATSP' + number);
        let raw;
        try {
          raw = await this.send('0100', number === '0' ? 45000 : 15000);
        } catch (e) {
          if (!e.hang) throw e;
          continue; // das nächste Protokoll kann trotzdem gehen
        }
        if (findError(raw) || /NO DATA/i.test(raw)) continue;
        const dpn = (await this.send('ATDPN')).toUpperCase().replace(/[^0-9A-F]/g, '');
        this.protocol = number === '0' ? dpn.slice(-1) || '6' : number;
        if (parseMessages(raw, this.protocol).some((m) => m.data[0] === 0x41)) {
          this.online = this.protocol;
          return;
        }
        unreadable = true;
      }
      throw new Error(unreadable
        ? 'Das Auto hat geantwortet, aber die Antwort war nicht lesbar. Bitte erneut verbinden.'
        : 'Das Auto antwortet nicht über Standard-OBD2. Ist die Zündung an? Einfache Adapter können die älteren Protokolle oft nicht.');
    }

    async init() {
      await this.reset();
      await this.connectObd();
    }

    async pid(pid) {
      const messages = (await this.query('01' + hex(pid)))
        .filter((m) => m.data[0] === 0x41 && m.data[1] === pid)
        .sort((a, b) => (a.ecu < b.ecu ? -1 : 1)); // Motorsteuergerät hat die niedrigste Adresse
      return messages.map((m) => m.data.slice(2));
    }

    async supportedPids() {
      const found = new Set();
      for (let base = 0; base <= 0x40; base += 0x20) {
        const answers = await this.pid(base);
        for (const d of answers) {
          for (let i = 0; i < 32; i++) if ((d[i >> 3] >> (7 - (i & 7))) & 1) found.add(base + i + 1);
        }
        if (!found.has(base + 0x20)) break;
      }
      return found;
    }

    async value(def) {
      let d;
      try { d = (await this.pid(def.pid)).find((x) => x.length >= def.len); } catch (e) {
        this.unsettled();
        throw e;
      }
      this.settled();
      return d ? def.calc(d) : null;
    }

    async status() {
      const answers = (await this.pid(1)).filter((d) => d.length >= 4);
      return answers.length ? { mil: answers.some((d) => d[0] & 0x80) } : null;
    }

    async dtcs(mode) {
      return parseDtcs(await this.query(hex(mode), 12000), mode, this.protocol);
    }

    async clearDtcs() {
      const answers = await this.query('04', 12000);
      return answers.some((m) => m.data[0] === 0x44);
    }

    async vin() { return parseVin(await this.query('0902', 12000), this.protocol); }

    async voltage() {
      const m = (await this.send('ATRV')).match(/\d+(\.\d+)?/);
      return m ? parseFloat(m[0]) : null;
    }
  }

  // ---------- Bluetooth Low Energy ----------

  // Immer die volle Schreibweise: Bluefy verweigert die ganze Gerätesuche bei Kurzformen wie 0xfff0.
  const SERVICES = [
    '0000fff0-0000-1000-8000-00805f9b34fb',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
    '000018f0-0000-1000-8000-00805f9b34fb',
    '0000ae00-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  ];

  // Bluefy nennt genormte Kennungen kurz, zum Beispiel „FFF0“. Zum Vergleichen immer die volle Schreibweise.
  function fullUuid(uuid) {
    const text = String(uuid).toLowerCase();
    const short = /^(?:0x)?([0-9a-f]{4}|[0-9a-f]{8})$/.exec(text);
    return short ? short[1].padStart(8, '0') + '-0000-1000-8000-00805f9b34fb' : text;
  }

  // Über diesen Dienst bekommt der Chip im OBDLink CX neue Firmware (SUOTA von Dialog). Dorthin darf nie etwas gehen.
  // Seine Merkmale zum Schreiben stehen so im Protokoll vom 31.12.2026.
  const UPDATE_SERVICE = fullUuid('fef5');
  const UPDATE_CHARS = [
    '8082caa8-41a6-4021-91c6-56f9b954cc34',
    '724249f0-5ec3-4b5f-8804-42345af08651',
    '9d84b9a3-000c-49d8-9183-855b673fda31',
    '457871e8-d516-4ca1-9116-57d0b17b9cb2',
  ];
  // Dazu die genormten Dienste 1800 bis 18FF wie Gerätename und Batterie, außer sie stehen oben als OBD-Kanal.
  const untouchable = (uuid) => {
    const full = fullUuid(uuid);
    return full === UPDATE_SERVICE || (/^000018..-0000-1000-8000-00805f9b34fb$/.test(full) && !SERVICES.includes(full));
  };

  class BleTransport {
    constructor(device, input, output) {
      this.device = device;
      this.output = output;
      const decoder = new TextDecoder();
      this._data = (e) => this.ondata && this.ondata(decoder.decode(e.target.value));
      this._gone = () => this.onclose && this.onclose();
      this.input = input;
      input.addEventListener('characteristicvaluechanged', this._data);
      device.addEventListener('gattserverdisconnected', this._gone);
      this.writing = Promise.resolve();
    }

    // Die Antwort kann eintreffen, bevor das Schreiben bestätigt ist. Ein zweiter Schreibzugriff würde dann abgelehnt.
    write(text) {
      const result = this.writing.then(() => this._write(text));
      this.writing = result.catch(() => {});
      return result;
    }

    async _write(text) {
      const bytes = new TextEncoder().encode(text);
      const c = this.output;
      for (let i = 0; i < bytes.length; i += 20) {
        const part = bytes.slice(i, i + 20);
        if (c.properties.write && c.writeValueWithResponse) await c.writeValueWithResponse(part);
        else if (!c.properties.write && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(part);
        else await c.writeValue(part);
      }
    }

    release() {
      this.input.removeEventListener('characteristicvaluechanged', this._data);
      this.device.removeEventListener('gattserverdisconnected', this._gone);
    }

    close() {
      this.release();
      if (this.device.gatt.connected) this.device.gatt.disconnect();
    }
  }

  // Adapter nutzen verschiedene Kanäle. Es wird der genommen, der auf ATI antwortet.
  async function answers(transport) {
    return new Promise((resolve) => {
      let text = '';
      const done = (result) => { clearTimeout(timer); resolve(result); };
      let timer = setTimeout(() => done(text ? 'nur Teile: ' + text.trim() : 'stumm'), 2500);
      // Frisch geweckte Adapter melden sich erst mit ihrer Begrüßung. Kurz warten, damit nichts davon nachkommt.
      transport.ondata = (t) => {
        text += t;
        if (!text.includes('>')) return;
        clearTimeout(timer);
        timer = setTimeout(() => done('ok'), 200);
      };
      transport.onclose = () => done('getrennt');
      transport.write('ATI\r').catch((e) => done('abgelehnt: ' + errorText(e)));
    });
  }

  // Manche Browser melden Fehler ohne Text oder nur als Zeichenkette.
  function errorText(e) {
    if (typeof e === 'string' && e) return e;
    return (e && (e.message || e.name)) || 'keine Angabe vom Browser';
  }

  async function findServices(server) {
    try {
      const all = await server.getPrimaryServices();
      if (all.length) return all;
    } catch (e) { /* dann einzeln fragen */ }
    const found = [];
    for (const uuid of SERVICES) {
      try { found.push(await server.getPrimaryService(uuid)); } catch (e) { /* hat der Adapter nicht */ }
    }
    return found;
  }

  // Mitschnitt des letzten Verbindungsaufbaus, für den Fall, dass schon das Verbinden scheitert
  const bleLog = [];

  // iOS kennt beim Verbinden keine Zeitgrenze, ohne eigene würde die App ewig warten.
  function within(promise, ms, text) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(text)), ms); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }

  // Sucht den Kanal, der antwortet. refused: Der Adapter hat Zugriffe abgelehnt, vielleicht fehlt noch die Kopplung.
  // locked: Er hat ausdrücklich gesagt, dass sie fehlt.
  async function findChannel(device, note, limit) {
    const LATE = 'Der Adapter hat nicht rechtzeitig geantwortet.';
    const server = await within(device.gatt.connect(), limit, LATE); // kehrt sofort zurück, wenn die Verbindung noch steht
    const services = await within(findServices(server), limit, LATE);
    let refused = false;
    let locked = false;
    const refuse = (text) => {
      refused = true;
      locked = locked || /auth|encr|pair|kopp/i.test(text);
    };
    for (const s of services) if (untouchable(s.uuid)) note(`Dienst ${s.uuid}: übersprungen, kein OBD-Kanal`);
    const usable = services.filter((s) => !untouchable(s.uuid));
    // Bekannte OBD-Kanäle zuerst, damit kein fremder Dienst des Adapters Befehle abbekommt.
    const rank = (s) => { const i = SERVICES.indexOf(fullUuid(s.uuid)); return i < 0 ? SERVICES.length : i; };
    for (const service of usable.sort((a, b) => rank(a) - rank(b))) {
      let chars;
      try {
        chars = await within(service.getCharacteristics(), limit, LATE);
      } catch (e) {
        if (!device.gatt.connected || errorText(e) === LATE) throw e;
        note(`Dienst ${service.uuid || '?'} nicht lesbar: ${errorText(e)}`);
        continue;
      }
      if (chars.some((c) => UPDATE_CHARS.includes(fullUuid(c.uuid)))) {
        note(`Dienst ${service.uuid || '?'}: übersprungen, nimmt neue Firmware an`);
        continue;
      }
      const inputs = chars.filter((c) => c.properties.notify || c.properties.indicate);
      const outputs = chars.filter((c) => c.properties.write || c.properties.writeWithoutResponse);
      note(`Dienst ${service.uuid || '?'}: empfangen ${inputs.map((c) => c.uuid || '?').join(', ') || '-'}, senden ${outputs.map((c) => c.uuid || '?').join(', ') || '-'}`);
      for (const input of inputs) {
        try {
          await within(input.startNotifications(), limit, LATE); // wartet, solange die Frage nach der Kopplung offen ist
        } catch (e) {
          refuse(errorText(e));
          note(`Empfang ${input.uuid || '?'} abgelehnt: ${errorText(e)}`);
          continue;
        }
        for (const output of outputs) {
          const transport = new BleTransport(device, input, output);
          const result = await answers(transport);
          note(`ATI an ${output.uuid || '?'}: ${result}`);
          if (result === 'ok') note(`Senden ${output.properties.write ? 'mit' : 'ohne'} Bestätigung, Empfang über ${input.uuid || '?'}`);
          if (result === 'ok') return { transport };
          transport.release();
          if (result.startsWith('abgelehnt')) refuse(result);
        }
      }
    }
    return { refused, locked, empty: !usable.length };
  }

  // chosen wird gerufen, sobald in der Liste ein Gerät ausgewählt ist.
  async function connectBle(onStep, { pause = 2000, limit = 30000, chosen = () => {} } = {}) {
    if (!navigator.bluetooth) throw new Error('Dieser Browser kann kein Bluetooth.');
    bleLog.length = 0;
    const started = Date.now();
    const note = (text) => {
      if (text.startsWith('Dienst') && bleLog.some((l) => l.endsWith(text))) return; // bei jedem Durchgang gleich
      bleLog.push(`${((Date.now() - started) / 1000).toFixed(2)} # Bluetooth: ${text}`);
      if (bleLog.onnote) bleLog.onnote(`# Bluetooth: ${text}`);
    };
    onStep('Adapter in der Liste auswählen …');
    let device;
    try {
      device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    } catch (e) {
      const error = new Error(e && e.name === 'NotFoundError'
        ? 'Es wurde kein Adapter ausgewählt.'
        : 'Die Geräteliste konnte nicht geöffnet werden: ' + errorText(e));
      error.noDevice = true;
      throw error;
    }
    chosen();
    // Verschlüsselte Adapter wie der OBDLink CX lehnen alles ab, bis die Kopplung auf dem iPhone bestätigt ist.
    // Danach klappt derselbe Zugriff, manchmal erst nach einer kurzen Trennung. Deshalb mehrere Durchgänge.
    const secure = /obdlink/i.test(device.name || '');
    let passes = secure ? 20 : 5;
    const until = Date.now() + 180000;
    const PAIR = 'Fragt das iPhone nach einer Kopplung, tippe auf „Koppeln“ …';
    note(`Gerät „${device.name || 'ohne Namen'}“`);
    try {
      onStep(secure ? 'Adapter wird verbunden. ' + PAIR : 'Adapter wird verbunden …');
      let refused = false;
      for (let pass = 1; pass <= passes && Date.now() < until; pass++) {
        if (pass > 1) {
          onStep(secure || refused ? 'Adapter wartet auf die Kopplung. ' + PAIR : 'Adapter wird noch einmal verbunden …');
          await new Promise((r) => setTimeout(r, pause));
        }
        let found;
        try {
          found = await findChannel(device, note, limit);
        } catch (e) {
          note(`Durchgang ${pass} abgebrochen: ${errorText(e)}`);
          try { device.gatt.disconnect(); } catch (x) { /* war schon getrennt */ } // beendet auch einen hängenden Versuch
          if (!secure && !refused && pass === 3) throw e;
          continue;
        }
        if (found.locked) passes = 20;
        if (found.transport) return found.transport;
        if (found.empty && !secure) {
          throw new Error(`„${device.name || 'Gerät ohne Namen'}“ hat keinen bekannten OBD-Kanal. War es der richtige Eintrag in der Liste?`);
        }
        refused = refused || !!found.refused;
        if (!secure && !refused) throw new Error('Dieses Gerät antwortet nicht wie ein ELM327-Adapter.');
      }
      throw new Error('Der Adapter hat die Verbindung nicht freigegeben. Zieh ihn ab, steck ihn wieder ein, verbinde in den ersten 5 Minuten neu und bestätige die Kopplung.');
    } catch (e) {
      if (device.gatt.connected) device.gatt.disconnect();
      throw e;
    }
  }

  // ---------- Demo-Auto: antwortet mit denselben Rohdaten wie ein echter Adapter ----------

  class DemoTransport {
    constructor() {
      this.start = Date.now();
      this.stored = [0x02, 0x99, 0x01, 0x71];
      this.waiting = [0x04, 0x20];
    }

    write(text) {
      const reply = this._reply(text.trim());
      setTimeout(() => {
        if (!this.ondata) return;
        const all = reply + '\r\r>';
        for (let i = 0; i < all.length; i += 20) this.ondata(all.slice(i, i + 20));
      }, 35);
      return Promise.resolve();
    }

    close() { this.ondata = null; }

    _frames(ecu, data) {
      const line = (b) => ecu + b.map(hex).join('');
      const pad = (b) => b.concat(Array(8 - b.length).fill(0));
      if (data.length < 8) return line(pad([data.length, ...data]));
      const out = [line([0x10 | (data.length >> 8), data.length & 255, ...data.slice(0, 6)])];
      for (let i = 6, n = 1; i < data.length; i += 7, n++) out.push(line(pad([0x20 | (n & 15), ...data.slice(i, i + 7)])));
      return out.join('\r');
    }

    _reply(cmd) {
      if (cmd === 'ATZ' || cmd === 'ATI') return 'ELM327 v1.5';
      if (cmd === 'ATDPN') return 'A6';
      if (cmd === 'ATRV') return '14.1V';
      if (cmd.startsWith('AT')) return 'OK';
      if (cmd === '04') { this.stored = []; this.waiting = []; return this._frames('7E8', [0x44]); }
      if (cmd === '03') {
        return this._frames('7E8', [0x43, this.stored.length / 2, ...this.stored]) + '\r' + this._frames('7E9', [0x43, 0]);
      }
      if (cmd === '07') return this._frames('7E8', [0x47, this.waiting.length / 2, ...this.waiting]);
      if (cmd === '0A') return 'NO DATA';
      if (cmd === '0902') {
        return this._frames('7E8', [0x49, 2, 1, ...[...'WVWZZZDEM0ZZ00001'].map((c) => c.charCodeAt(0))]);
      }
      const pid = parseInt(cmd.slice(2), 16);
      const d = this._pid(pid);
      return cmd.startsWith('01') && d ? this._frames('7E8', [0x41, pid, ...d]) : 'NO DATA';
    }

    _pid(pid) {
      const t = (Date.now() - this.start) / 1000;
      const gas = Math.max(0, Math.sin(t / 3)) ** 2;
      const w = (n) => [Math.floor(n / 256) & 255, Math.floor(n) & 255];
      const values = {
        0x01: [this.stored.length ? 0x80 | (this.stored.length / 2) : 0, 7, 0xe5, 0],
        0x04: [50 + gas * 170], 0x05: [40 + Math.min(90, 72 + t / 4)], 0x06: [134 + 4 * Math.sin(t)], 0x07: [150],
        0x0b: [34 + gas * 130], 0x0c: w((820 + gas * 2600 + 12 * Math.sin(t * 5)) * 4), 0x0d: [gas * 88],
        0x0e: [148 + gas * 30], 0x0f: [40 + 24], 0x10: w((3.2 + gas * 62) * 100), 0x11: [36 + gas * 160],
        0x1f: w(t + 600), 0x21: w(143), 0x2f: [158], 0x31: w(1204), 0x33: [98], 0x42: w(14080 + 60 * Math.sin(t)),
        0x46: [40 + 11], 0x49: [38 + gas * 170], 0x5c: [40 + Math.min(96, 64 + t / 5)], 0x5e: w((0.9 + gas * 17) * 20),
      };
      if (pid % 0x20 === 0) {
        const bits = [0, 0, 0, 0];
        for (let i = 1; i <= 32; i++) {
          if (values[pid + i] || (i === 32 && pid < 0x40)) bits[(i - 1) >> 3] |= 128 >> ((i - 1) & 7);
        }
        return bits;
      }
      return values[pid] && values[pid].map(Math.floor);
    }
  }

  root.OBD = { Elm, DemoTransport, connectBle, bleLog, errorText, SERVICES, PIDS, parseMessages, parseDtcs, parseVin, decodeDtc, findError };
})(window);
