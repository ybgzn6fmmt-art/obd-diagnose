// Simulierter Golf 5 (Schaltwagen) hinter einem ELM327-Adapter. Nur zum Testen und für die Demo.
//
// Grundlage sind die öffentliche TP-2.0-Beschreibung (jazdw.net/tp20) und ein dokumentierter
// Fahrzeugtest eines anderen Projekts. Codierungen und Fehler sind erfunden, die Teilenummern auch, außer bei Bordnetz,
// Gateway, Komfort und Türen.
//
// Der Datenbus läuft als Ereignisliste mit eigener Uhr. Mit { virtual: true } wartet der Simulator
// nicht wirklich, die Zeitfenster auf dem Bus stimmen aber trotzdem.
(function (root) {
  'use strict';

  const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');
  const hexes = (bytes) => bytes.map((b) => hex(b)).join('');
  const toBytes = (s) => (s.match(/../g) || []).map((b) => parseInt(b, 16));
  const chars = (s) => [...s].map((c) => c.charCodeAt(0));
  // Zeitangabe in TP 2.0: die obersten zwei Bits sind die Einheit, der Rest zählt.
  const timing = (b) => (b & 0x3f) * [0.1, 1, 10, 100][b >> 6];

  const SETUP_REPEAT = 20;   // ms zwischen den Wiederholungen der Aufbauantwort
  const SETUP_REPEATS = 10;  // danach gibt das Steuergerät auf
  const ACK_REPEATS = 2;     // unbestätigter Frame wird so oft wiederholt, dann A8
  const PARAMS = [0x0f, 0x8a, 0xff, 0x4a, 0xff];
  const DEMO_VIN = 'WVWZZZ1KDEMO00001';

  // Dienste, die etwas verändern oder Zugriff verlangen. Ein reines Lesegerät sendet keinen davon.
  const CHANGING = new Set([0x04, 0x11, 0x14, 0x27, 0x28, 0x2c, 0x2e, 0x2f, 0x30, 0x31, 0x34, 0x35, 0x36, 0x37, 0x3b, 0x3d, 0x85]);

  // number: Nummer wie in der Werkstatt, addr: logische Adresse auf dem Bus (absichtlich oft anders).
  // session: verlangt erst 10 89. late: antwortet hinter dem Gateway verzögert.
  // topbit: setzt das oberste Bit der Länge. noIdent: lehnt 1A mit "nicht unterstützt" ab.
  // coding: Codierung in Bytes, long: sie wird mit 1A 9A gelesen, hidden: das Steuergerät lehnt 1A 9A ab.
  // Die Werte sind erfunden. Bordnetz, Gateway, Komfort und Türen tragen echte Teilenummern, damit „Codieren“ und die Korrekturen in der Demo etwas erkennen.
  // wrong: angemeldet, aber nicht verbaut. Solange dieses Bit der Codierung gesetzt ist, ist der Fehlercode vorhanden.
  const MODULES = [
    { number: 0x01, addr: 0x01, part: '1K0DEMO906AA', text: 'DEMO MOTOR 1,9l TDI', dtcs: [[0x0299, 0x20], [0x0401, 0x60]], blocks: true },
    { number: 0x03, addr: 0x03, part: '1K0DEMO907AB', text: 'DEMO BREMSEN ABS', dtcs: [] },
    { number: 0x08, addr: 0x08, part: '1K0DEMO907AC', text: 'DEMO KLIMAANLAGE', dtcs: [[787, 0x62], [792, 0x24]], late: true, topbit: true, long: true, hidden: true },
    { number: 0x09, addr: 0x20, part: '3C0937049E', text: 'DEMO ZENTRALELEKTRIK', dtcs: [[924, 0x69], [985, 0x24]], session: true, late: true, long: true, coding: '85820A2300041500001400001400000000097F075C', wrong: { byte: 1, bit: 1, code: 924, status: 0x69 } },
    { number: 0x15, addr: 0x05, part: '1K0DEMO909AE', text: 'DEMO AIRBAG', dtcs: [[588, 0x24]], session: true },
    { number: 0x17, addr: 0x07, part: '1K0DEMO920AF', text: 'DEMO KOMBIINSTRUMENT', dtcs: [[1314, 0x24]], session: true, coding: '000B0C' },
    { number: 0x19, addr: 0x1f, part: '1K0907530K', text: 'DEMO GATEWAY', dtcs: [[1305, 0x64]], gateway: true, long: true, coding: '3D0F034007000000', wrong: { byte: 3, bit: 6, code: 1305, status: 0x64 } },
    { number: 0x42, addr: 0x22, part: '1K0959701AC', text: 'DEMO TUER FAHRER', dtcs: [[928, 0x60]], late: true, coding: '0000B4' },
    { number: 0x44, addr: 0x09, part: '1K0DEMO909AJ', text: 'DEMO LENKHILFE', dtcs: [[778, 0x25]] },
    { number: 0x46, addr: 0x21, part: '1K0959433AK', text: 'DEMO KOMFORTSYSTEM', dtcs: [], session: true, late: true, long: true, coding: '100008002400840C004F01001000' },
    { number: 0x52, addr: 0x23, part: '1K0959702AC', text: 'DEMO TUER BEIFAHRER', dtcs: [[929, 0x24]], late: true, coding: '0001B4' },
    { number: 0x56, addr: 0x56, part: '1K0DEMO035AM', text: 'DEMO RADIO', dtcs: [], late: true, noIdent: true },
  ];

  // Für Stellgliedtest, Grundeinstellung und Anpassung, nur mit { workshop: true }. Reihenfolge und Werte sind erfunden.
  // parts: Bauteilnummer und, wenn vorhanden, eine Rückmeldung (Formel, a, b). groups: Felder nach dem Einschalten.
  const WORK = {
    0x01: { parts: [[1265], [1262], [0x3103], [1266]], groups: { 35: [[6, 100, 120], [47, 1, 128], [37, 0, 0], [37, 0, 0]] } },
    0x08: { parts: [[1809, [23, 100, 128]], [716, [23, 100, 200]], [1272], [1273]], groups: { 1: [[37, 0, 1], [37, 0, 0], [37, 0, 0], [37, 0, 0]] } },
    0x09: { parts: [[153], [1259], [1500]] },
    0x17: { parts: [[662, [37, 0, 0]], [663, [37, 0, 0]], [664], [666]], channels: { 2: 1, 40: 118, 41: 212, 42: 150, 43: 150, 44: 365, 45: 1, 46: 0, 47: 0, 48: 0, 49: 0 } },
    0x42: { parts: [[2188, [33, 100, 100]], [1482]] },
    0x46: { parts: [[1134]] },
  };
  const END = [0x03, 0x03, 0x04, 0xab, 0xff];

  // Nur mit { golf: true }: Eigenheiten aus dem Protokoll vom echten Golf 5 am 31.12.2026.
  // tx: Jedes Steuergerät will auf einer eigenen CAN-Kennung angesprochen werden. think: ms bis zur Antwort.
  // sub: Teilgerät, das nach dem Hauptgerät mit einer eigenen Nachricht antwortet, wait: ms bis dahin.
  const GOLF = {
    0x03: { tx: 0x790, think: 60 }, 0x08: { tx: 0x33d }, 0x09: { tx: 0x339, sub: 'DEMO WISCHER', wait: 350 }, 0x15: { tx: 0x768, think: 150 },
    0x17: { tx: 0x751, think: 350 }, 0x19: { tx: 0x32e }, 0x42: { tx: 0x310 }, 0x44: { tx: 0x7a8 }, 0x46: { tx: 0x328, sub: 'DEMO SIGNALHORN', wait: 20 }, 0x52: { tx: 0x312 },
  };
  const PING = 1000; // ms, so oft fragen die Steuergeräte dort von sich aus nach, ob noch jemand da ist
  // Der Tacho war nach knapp 7 Sekunden ohne eine Antwort darauf still, ohne sich zu verabschieden.
  // Die Zahl ist daraus geschlossen. Für die anderen Steuergeräte gilt sie hier nur aus Vorsicht.
  const MOST_MISSED = 6;

  // Nur im Verzeichnis des Gateways: nicht verbaut (Status 0), nicht erreichbar, und die Eigenheit,
  // dass die Nummern 00 und 04 mit der Adresse 13 gemeldet werden, obwohl es sie nicht gibt.
  const LISTED_ONLY = [[0x00, 0x13, 0x01], [0x04, 0x13, 0x01], [0x02, 0x02, 0x00], [0x16, 0x2c, 0x00], [0x76, 0x2a, 0x18]];

  const WORKSHOP = [0x01, 0x81, 0xc8, 0xf6, 0x30, 0x39]; // erfundene Werkstatt 12345, Importeur 123, Gerät 12345
  const SOFTWARE = '0001';

  // ---------- Ein Steuergerät mit TP 2.0 und KWP2000 ----------

  class Module {
    constructor(sim, def) {
      const { parts = [], groups = {}, channels = {} } = WORK[def.number] || {};
      Object.assign(this, def, { coding: toBytes(def.coding || '000000'), parts, groups, channels: { ...channels }, routine: null, finished: false });
      this.sim = sim;
      this.ch = null;
      this.tx = 0x740;
      this.think = 14;
      if (sim.opt.golf) Object.assign(this, { topbit: false }, GOLF[def.number]);
    }

    _after(ms, fn) {
      const ch = this.ch;
      return this.sim._schedule(ms, () => { if (this.ch === ch) fn(); });
    }

    _send(data) { this.sim._toTester(this.ch.id, data); }

    _close(notify) {
      if (notify) this._send([0xa8]);
      this.ch = null;
    }

    setup(d) {
      const ch = this.ch = { state: 'setup', id: d[4] | ((d[5] & 15) << 8) };
      let sent = 0;
      const tick = () => {
        if (ch.state !== 'setup') return;
        if (sent > SETUP_REPEATS) { this.sim.stats.setupExpired++; this.ch = null; return; }
        this.sim._toTester(0x200 + this.addr, [0x00, 0xd0, d[4], d[5], this.tx & 255, this.tx >> 8, 0x01]);
        sent++;
        this._after(SETUP_REPEAT, tick);
      };
      this._after(this.late ? 28 : 12, tick);
    }

    receive(d) {
      const ch = this.ch;
      if (!ch) return;
      const op = d[0];
      if (op === 0xa8 && d.length === 1) { this._after(3, () => this._close(true)); return; }
      if (op === 0xa0 && d.length === 6) {
        if (ch.state === 'setup') {
          Object.assign(ch, {
            state: 'open', rxSeq: 0, txSeq: 0, block: Math.min(15, Math.max(1, d[1])), t1: timing(d[2]) || 100, gap: timing(d[4]),
            input: [], out: [], sending: null, session: false, due: 0, missed: 0,
          });
          if (this.sim.opt.golf) ch.ping = this._after(PING, () => this._ping());
        }
        this._after(4, () => this._send([0xa1, ...PARAMS]));
        this._idle();
        return;
      }
      if (ch.state !== 'open') return;
      this._idle();
      if (op === 0xa3 && d.length === 1) {
        this._after(3, () => this._send([0xa1, ...PARAMS]));
        const m = ch.sending;
        if (this.sim.opt.golf && m && m.waiting >= 0) { // Die Wartezeit auf die Bestätigung beginnt neu, die Wiederholung kommt später
          m.timer.dead = true;
          m.timer = this._after(ch.t1, m.again);
        }
        return;
      }
      if (op === 0xa1) { ch.missed = 0; return; }
      if (op === 0xa4 && d.length === 1) { ch.input = []; return; }
      const kind = op >> 4;
      if (kind === 0xb || kind === 0x9) this._ack(kind, op & 15);
      else if (kind <= 3) this._data(kind, op & 15, d.slice(1));
    }

    // Bleibt die Antwort einmal aus, fragte der Motor am echten Auto einfach eine Sekunde später wieder.
    _ping() {
      if (this.ch.missed++ >= MOST_MISSED) {
        this.sim.stats.unheard++;
        this._close(false);
        return;
      }
      this._send([0xa3]);
      this.ch.ping = this._after(PING, () => this._ping());
    }

    // Ohne Verkehr schließt das Steuergerät den Kanal.
    _idle() {
      const ch = this.ch;
      if (ch.idle) ch.idle.dead = true;
      ch.idle = this._after(this.sim.opt.idleClose, () => { this.sim.stats.idleClosed++; this._close(true); });
    }

    // Frame vom Tester
    _data(kind, seq, bytes) {
      const ch = this.ch;
      const wantsAck = !(kind & 2);
      const ack = () => this._after(2, () => this._send([0xb0 | ch.rxSeq]));
      if (seq !== ch.rxSeq) {
        if (seq !== ((ch.rxSeq - 1) & 15)) this.sim.stats.sequenceErrors++;
        if (wantsAck) ack(); // nennt den erwarteten Frame
        return;
      }
      if (ch.due || (this.sub && ch.sending)) { // Es ist selbst noch nicht fertig: nicht angenommen, später noch einmal
        this.sim.stats.busy++;
        this._after(2, () => this._send([0x90 | ch.rxSeq]));
        return;
      }
      ch.rxSeq = (ch.rxSeq + 1) & 15;
      ch.input.push(...bytes);
      if (wantsAck) ack();
      if (!(kind & 1)) return;
      const length = (ch.input[0] << 8) | ch.input[1];
      const request = ch.input.slice(2, 2 + length);
      const complete = ch.input.length - 2 >= length && length > 0;
      ch.input = [];
      if (!complete) { this.sim.stats.badLength++; return; }
      this.sim.requests.push({ module: this.number, request: request.map((b) => hex(b)).join(' ') });
      const think = request[0] === 0x31 || request[0] === 0x32 ? 14 : this.think; // im Stellgliedtest antwortete der echte Tacho sofort
      const slow = this.sim.opt.pending.includes(this.number) && (request[0] === 0x18 || request[0] === 0x1a);
      if (slow) this._after(22, () => this._queue([0x7f, request[0], 0x78]));
      if (this.sim.opt.golf && this.sim.opt.pingFirst && ch.ping) {
        ch.ping.dead = true;
        this._after(think - 2, () => this._ping());
      }
      this._after(slow ? 380 : think, () => {
        const parts = this._parts(this._answer(request));
        ch.due = parts.length - 1;
        this._queue(parts[0], ch.due > 0);
        parts.slice(1).forEach((p, i) => this._after(this.wait * (i + 1), () => {
          ch.due--;
          this._queue(p, ch.due > 0 || this.sim.opt.openEnd);
        }));
      });
    }

    // Mit Teilgerät kommen Kennung und Fehlerliste in mehreren Nachrichten. So waren die ersten beiden der Fehlerliste
    // am echten Auto zu sehen (58 01, dann 58), der Rest ist angenommen.
    _parts(answer) {
      if (!this.sub || (answer[0] !== 0x5a && answer[0] !== 0x58) || (answer[0] === 0x5a && answer[1] !== 0x9b)) return [answer];
      if (answer[0] === 0x5a) return [answer, [0x5a, 0x9b, ...chars(' '.repeat(26) + this.sub)]];
      return [[0x58, answer[1]], [0x58], ...(answer[1] ? [[0x58, ...answer.slice(2)]] : [])];
    }

    // Eigene Nachricht senden: Länge voran, Bestätigung nach jedem Block und am Ende
    // more: Oberstes Bit der Länge, es kommt noch eine Nachricht zu derselben Anfrage.
    _queue(payload, more = false) {
      this.ch.out.push([payload, more]);
      this._next();
    }

    _next() {
      const ch = this.ch;
      if (ch.sending || !ch.out.length) return;
      const [payload, more] = ch.out.shift();
      const body = [(payload.length >> 8) | (this.topbit || more ? 0x80 : 0), payload.length & 255, ...payload];
      const chunks = [];
      for (let i = 0; i < body.length; i += 7) chunks.push(body.slice(i, i + 7));
      ch.sending = { chunks, base: ch.txSeq, waiting: -1, timer: null };
      this._frame(0, 0);
    }

    _frame(k, tries) {
      const ch = this.ch;
      const m = ch.sending;
      const last = k === m.chunks.length - 1;
      const wantsAck = last || (k + 1) % ch.block === 0;
      this._send([((wantsAck ? 0 : 2) | (last ? 1 : 0)) << 4 | ((m.base + k) & 15), ...m.chunks[k]]);
      if (tries) this.sim.stats.repeats++;
      if (!wantsAck) {
        m.timer = this._after(ch.gap, () => this._frame(k + 1, 0));
        return;
      }
      m.waiting = k;
      m.again = () => {
        if (tries < ACK_REPEATS) this._frame(k, tries + 1);
        else { this.sim.stats.closedByModule++; this._close(true); }
      };
      m.timer = this._after(ch.t1, m.again);
    }

    _ack(kind, seq) {
      const ch = this.ch;
      const m = ch.sending;
      if (!m || m.waiting < 0) return;
      const k = m.waiting;
      if (seq === ((m.base + k + 1) & 15)) {
        m.timer.dead = true;
        if (kind === 0x9) return; // bestätigt, aber nicht bereit: auf Bx warten
        m.waiting = -1;
        if (k === m.chunks.length - 1) {
          ch.txSeq = (m.base + m.chunks.length) & 15;
          ch.sending = null;
          this._after(4, () => this._next());
        } else {
          m.timer = this._after(ch.gap, () => this._frame(k + 1, 0));
        }
        return;
      }
      // Bestätigung nennt einen früheren Frame desselben Blocks: ab dort noch einmal
      const back = (m.base + k + 1 - seq) & 15;
      if (back <= k % ch.block + 1) {
        m.timer.dead = true;
        m.waiting = -1;
        m.timer = this._after(ch.gap, () => this._frame(k + 1 - back, 1));
      }
    }

    // ---------- KWP2000 ----------

    _answer(q) {
      const [sid, p] = q;
      const refuse = (code) => [0x7f, sid, code];
      if (sid === 0x3b && p === 0x9a && this.sim.opt.writable) return this._write(q) || refuse(0x31);
      if (this.sim.opt.workshop && [0x14, 0x31, 0x32].includes(sid)) {
        const answer = this.ch.session ? this._work(q) : 0x80;
        return typeof answer === 'number' ? refuse(answer) : answer;
      }
      if (CHANGING.has(sid) || (sid === 0x10 && p !== 0x89)) {
        this.sim.forbidden.push({ module: this.number, request: q.map((b) => hex(b)).join(' ') });
        return refuse(0x11);
      }
      if (sid === 0x10) {
        this.ch.session = true;
        if (this.sim.opt.golf && this.routine) this.routine.over = true;
        return [0x50, 0x89];
      }
      if (sid !== 0x1a && sid !== 0x18 && sid !== 0x21) return refuse(0x11);
      if (sid === 0x1a && this.noIdent) return refuse(0x11);
      if (sid === 0x1a && p === 0x9f && this.gateway) return this.sim.opt.gatewayList ? this._list() : refuse(0x12);
      if (this.session && !this.ch.session) return refuse(0x80);
      if (sid === 0x1a) {
        if (p === 0x9b) return [0x5a, 0x9b, ...chars(this.part.padEnd(12).slice(0, 12) + SOFTWARE), ...(this.long ? [0x10, 0, 0, 0] : [3, ...this.coding]), ...WORKSHOP, ...chars(this.text.padEnd(24))];
        if (p === 0x9a && this.long && !this.hidden) return [0x5a, 0x9a, ...this._codingRecord(this.coding)];
        if (p === 0x91) return [0x5a, 0x91, this.part.length + 1, ...chars(this.part), 0xff];
        return refuse(0x12);
      }
      if (sid === 0x18) {
        if (q.length !== 4 || p !== 0x02 || q[2] !== 0xff || q[3] !== 0x00) return refuse(0x12);
        return [0x58, this.dtcs.length, ...this.dtcs.flatMap(([code, status]) => [code >> 8, code & 255, status])];
      }
      const fields = this.blocks && q.length === 2 && this.sim._block(p);
      return fields ? [0x61, p, ...fields.flat()] : refuse(0x12);
    }

    _codingRecord(coding) {
      return [...WORKSHOP, ...chars(SOFTWARE), ...(this.long ? [0x10, coding.length + 1, ...coding, 0xff] : [3, ...coding])];
    }

    // Codierung schreiben, nur mit { writable: true }. Alles um die Codierung herum muss stimmen, sonst wird abgelehnt.
    _write(q) {
      const start = this.long ? 14 : 13;
      const coding = q.slice(start, start + this.coding.length);
      if (this.noIdent || this.hidden || !this.ch.session || hexes([0x3b, 0x9a, ...this._codingRecord(coding)]) !== hexes(q)) return null;
      this.sim.written.push({ module: this.number, coding: hexes(coding) });
      this.coding = coding;
      if (this.wrong) this._recheck(this.wrong);
      return [0x7b, 0x9a];
    }

    // Nach dem Codieren: Abgemeldet wird der Code sporadisch und lässt sich löschen, angemeldet ist er sofort wieder vorhanden.
    _recheck({ byte, bit, code, status }) {
      const on = (this.coding[byte] >> bit) & 1;
      const others = this.dtcs.filter(([c]) => c !== code);
      if (on) this.dtcs = [[code, status], ...others];
      else if (others.length < this.dtcs.length) this.dtcs = [[code, (status & 0x9f) | 0x20], ...others];
    }

    // Dienste 14, 31 und 32. Liefert die Antwort oder den Ablehnungsgrund als Zahl.
    // Eine laufende Funktion endet mit 32 B8. Mit { golf: true } endet sie auch mit einer neuen Sitzung (over): So war es am
    // echten Tacho, der danach 31 BA mit Grund 22 ablehnte und 32 B8 trotzdem annahm.
    _work(q) {
      const { sim } = this;
      const [sid, step, f1, f2, ...data] = q;
      if (sid === 0x14) {
        if (q.length !== 3 || step !== 0xff || f1 !== 0) return 0x12;
        this.dtcs = this.dtcs.filter(([, status]) => ((status >> 5) & 3) !== 1); // was noch vorhanden ist, kommt sofort wieder
        sim.work.push({ module: this.number, did: 'gelöscht' });
        return [0x54, 0xff, 0x00];
      }
      const kind = f1 === 0x01 ? { 2: 'test', 3: 'adapt' }[f2] : f1 === 0x00 ? 'basic' : null;
      const has = { test: this.parts.length, adapt: Object.keys(this.channels).length, basic: this.groups[f2] }[kind];
      if (!has) return 0x12;
      const r = this.routine;
      const same = r && r.f1 === f1 && r.f2 === f2;
      const ok = (...rest) => [sid + 0x40, step, f1, f2, ...rest];
      if (sid === 0x32) {
        if (step !== 0xb8 || !same) return 0x22;
        this.routine = null;
        sim.work.push({ module: this.number, did: 'beendet', kind, ms: Math.round(sim.time - r.at) });
        return ok(0x62);
      }
      if (step === 0xb8) {
        if (r || (sim.opt.running && kind !== 'adapt') || (kind === 'test' && sim.opt.testOnce && this.finished)) return 0x22;
        this.routine = { kind, f1, f2, at: sim.time, on: false, i: 0, channel: null, value: null, asked: 0, saved: false };
        if (kind === 'test') this.finished = true;
        sim.work.push({ module: this.number, did: 'gestartet', kind });
        return ok();
      }
      if (!same || r.over) return 0x22;
      if (step === 0xba) return ok(...this._workState(r));
      if (step === 0xb9) return this._workStep(r, data) || ok();
      if (step === 0xbb && kind === 'adapt' && data.length === 8) {
        if (r.value === null || data[0] * 256 + data[1] !== r.value || !data.slice(2).some(Boolean)) return 0x22;
        this.channels[r.channel] = r.value;
        r.saved = true;
        r.asked = 0;
        sim.adapted.push({ module: this.number, channel: r.channel, value: r.value });
        return ok();
      }
      return 0x12;
    }

    // Weiterschalten, Kanal wählen, Wert testen oder einschalten. Liefert einen Ablehnungsgrund oder nichts.
    _workStep(r, data) {
      if (r.kind === 'test') {
        if (r.i >= this.parts.length) return 0x22;
        // testSteps 2: erst einschalten, dann weiter. 1: jeder Schritt bringt gleich das nächste Bauteil.
        if (this.sim.opt.testSteps === 2 && !r.on) r.on = true;
        else {
          r.i++;
          r.on = this.sim.opt.testSteps === 1 && r.i < this.parts.length;
        }
        return 0;
      }
      if (r.kind === 'basic') { r.on = true; return 0; }
      if (data.length === 1 && r.channel === null) {
        if (!(data[0] in this.channels)) return 0x31;
        r.channel = data[0];
      } else if (data.length === 2 && r.channel !== null) r.value = data[0] * 256 + data[1];
      else return 0x22;
      r.asked = 0;
      return 0;
    }

    _workState(r) {
      if (r.kind === 'test') {
        const part = this.parts[r.i];
        if (!part) return END;
        const [code, back] = part;
        if (r.named !== r.i && this.sim.opt.testSteps === 1) { // läuft schon, nennt aber zuerst seinen Namen
          r.named = r.i;
          return [0x03, 0x03, code >> 8, code & 255, 0xff];
        }
        // Der echte Tacho nannte sein Bauteil mit Status 09, solange es noch nicht eingeschaltet war.
        return r.on && back ? [0x02, ...back] : [this.number === 0x17 && !r.on ? 0x09 : 0x03, 0x03, code >> 8, code & 255, 0xff];
      }
      if (r.kind === 'basic') return [r.on ? 0x06 : 0x04, ...this.groups[r.f2].flat()];
      if (r.channel === null || r.asked++ < 1) return [0x81]; // das Ergebnis dauert einen Moment
      const value = r.value === null ? this.channels[r.channel] : r.value;
      return [r.saved ? 0x05 : 0x82, 0x03, value >> 8, value & 255, 0xff];
    }

    _list() {
      const entries = this.sim.modules.map((m) => [m.number, m.addr, 0x00, m.dtcs.length ? 0x05 : 0x01]);
      const all = entries.concat(LISTED_ONLY.map(([n, a, s]) => [n, a, 0x00, s])).sort((x, y) => x[0] - y[0]).flat();
      return [0x5a, 0x9f, all.length + 1, ...all, 5, 0, 0, 0, 0, 0xff];
    }
  }

  // ---------- Adapter ----------

  class GolfSim {
    constructor(options) {
      this.opt = Object.assign({
        latency: 30,        // ms je Richtung über Bluetooth
        kline: 'slow',      // genormtes OBD über die K-Leitung. 'slow': nur mit ATSP4, 'fast': nur mit ATSP5, 'none': gar nicht
        obdCan: false,      // true: genormtes OBD antwortet auch über CAN, mit ATSP6 und ATCAF1
        engineKwp: 'obd',   // VW-Abfragen an den Motor über die K-Leitung: 'obd' nach dem genormten Start, 'fast' nur mit ATFI an 10,
                            // 'slow' nur mit ATSI an 01, 'none' gar nicht
        engineSession: false, // true: der Motor verlangt dafür erst 10 89
        atv1: true,         // false: Adapter kennt ATV1 nicht, nur ATPBC001 + ATSPB
        pb: true,           // false: Adapter sagt zu ATPBC001 OK, sendet dann aber mit falscher Geschwindigkeit
        pad: true,          // false: Adapter füllt ohne ATV1 nicht auf 8 Byte auf, solange ATCAF0 gilt
        vw: true,           // false: auf dem CAN-Bus antwortet niemand
        ignition: true,
        volts: 12.4,        // Spannung am Adapter bei Zündung an, bei Zündung aus sind es immer 12.1
        drop: 0,           // Wahrscheinlichkeit, dass ein Frame verloren geht
        seed: 1,            // damit Verluste wiederholbar sind
        pending: [0x15, 0x46], // diese Module melden sich erst mit "Antwort folgt"
        gatewayList: true,  // false: Verzeichnis wird verweigert, es muss gesucht werden
        idleClose: 2000,    // ms ohne Verkehr, bis ein Steuergerät den Kanal schließt
        virtual: false,     // true: nicht wirklich warten
        workshop: false,    // true: Stellgliedtest, Grundeinstellung, Anpassung und Löschen gehen. Für Demo und Tests
        testSteps: 2,       // Schritte je Bauteil im Stellgliedtest, die Quellen widersprechen sich
        testOnce: false,    // true: nach einem Durchlauf erst wieder nach Zündung aus und an
        writable: false,    // true: Codierungen lassen sich mit 3B 9A ändern. Für Tests und die Demo
        running: true,      // false: Zündung an, Motor aus
        idle: false,        // true: Motor bleibt im Leerlauf
        many: false,        // true: 40 Fehler in der Zentralelektrik, für lange Antworten
        // Adapter, der sich bei einer CAN-Anfrage aufhängt und kein '>' mehr schickt:
        // 'count': mit Antwortzähler, 'v1': solange ATV1 gilt (ATSPB geht), 'can': immer, 'noack': wenn niemand bestätigt
        hang: null,
        wake: 'char',       // 'char': jedes Zeichen bricht ab, 'reset': erst ATZ hilft, 'never': nur Abziehen hilft
        partial: false,     // true: schon empfangene Zeilen kommen vor dem Hänger noch an
        // Adapter mit STN-Chip wie der OBDLink CX: ST-Befehle, strenge Filter, schläft nach 10 Minuten ein.
        stn: false,
        golf: false,        // true: Eigenheiten vom echten Golf, siehe GOLF
        pingFirst: false,   // true: das Steuergerät fragt vor jeder Antwort nach, der ungünstigste Fall
        openEnd: false,     // true: auch die letzte Nachricht eines Steuergeräts mit Teilgerät kündigt noch eine an
        refuse: null,       // Muster für Befehle, die dieser Adapter mit "?" ablehnt
      }, options);
      this.modules = MODULES.map((def) => new Module(this, def));
      if (this.opt.many) this.modules.find((m) => m.number === 0x09).dtcs = Array.from({ length: 40 }, (_, i) => [1490 + i, i % 3 ? 0x24 : 0x6a]);
      this.forbidden = [];  // jede Anfrage, die etwas verändert hätte
      this.written = [];    // jede geschriebene Codierung, nur mit writable
      this.work = [];       // was mit workshop gestartet, beendet und gelöscht wurde
      this.adapted = [];    // jeder gespeicherte Kanal, nur mit workshop
      this.requests = [];   // jede vollständige KWP2000-Anfrage
      this.touched = [];    // jede Adresse, an die ein Verbindungsaufbau ging
      this.frames = [];     // Busmitschnitt, begrenzt
      this.commands = [];   // Befehle an den Adapter, begrenzt
      this.stats = { repeats: 0, closedByModule: 0, idleClosed: 0, setupExpired: 0, sequenceErrors: 0, badLength: 0, unclosed: 0, busy: 0, stopped: 0, missed: 0, unheard: 0, hangs: 0, woken: 0, naps: 0, flow: 0, padded: 0 };
      this.lastInput = 0;
      this.time = 0;        // Uhr des Busses
      this.events = [];
      this.listen = null;
      this.input = '';
      this.last = '';
      this.job = null;
      this.closed = false;
      this.start = performance.now();
      this.virtualNow = 0;
      this.obd = { stored: [0x02, 0x99], waiting: [0x04, 0x01] };
      this._reset();
    }

    // Steuergeräte, in denen gerade noch etwas läuft. Muss am Ende jedes Vorgangs leer sein.
    get busy() { return this.modules.filter((m) => m.routine).map((m) => m.number); }

    // ---------- Schnittstelle wie BleTransport ----------

    write(text) {
      if (this.closed) return Promise.reject(new Error('Simulator ist geschlossen.'));
      if (this.opt.virtual) this._input(text);
      else setTimeout(() => this._input(text), this.opt.latency);
      return Promise.resolve();
    }

    close() {
      this.closed = true;
      this.ondata = null;
      if (this.job) this.job.dead = true;
    }

    // Adapter wird abgezogen
    unplug() {
      this.close();
      if (this.onclose) this.onclose();
    }

    // Für Wartezeiten der App, damit sie auch mit virtueller Uhr zählen
    get clock() {
      return {
        now: () => this._now(),
        sleep: (ms) => (this.opt.virtual ? Promise.resolve(void (this.virtualNow += ms)) : new Promise((r) => setTimeout(r, ms))),
      };
    }

    _now() { return this.opt.virtual ? this.virtualNow : performance.now() - this.start; }

    _later(ms, fn) {
      const job = { dead: false };
      const run = () => { if (!job.dead) fn(); };
      if (this.opt.virtual) {
        // setTimeout wird in Hintergrund-Tabs stark gebremst, MessageChannel nicht
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => { port1.close(); run(); };
        port2.postMessage(0);
      } else setTimeout(run, ms);
      return job;
    }

    _input(text) {
      if (this.closed) return;
      const idle = this._now() - this.lastInput;
      this.lastInput = this._now();
      if (this.opt.stn && idle > 600000) {
        // Das erste Zeichen weckt nur, dann startet der Chip neu und meldet sich mit seiner Begrüßung.
        this.stats.naps++;
        this._reset();
        this.input = '';
        this._deliver('ELM327 v1.4b', this._now() + 20);
        return;
      }
      if (this.job && this.job.hung) {
        if (this.opt.wake === 'never') return;
        if (this.opt.wake === 'reset') {
          this.input += text;
          const lines = this.input.toUpperCase().split('\r').slice(0, -1);
          if (!lines.some((l) => l.replace(/[\s\0]/g, '') === 'ATZ')) return;
          text = 'ATZ\r';
        }
        this.job = null;
        this.input = '';
        this.stats.woken++;
        if (this.opt.wake !== 'reset') {
          this._deliver('STOPPED', Math.max(this._now(), this.time));
          return;
        }
      }
      if (this.job) {
        // Jedes Zeichen während einer laufenden Abfrage bricht sie ab.
        this.job.dead = true;
        this.job = null;
        this.input = '';
        this.stats.stopped++;
        this._deliver('STOPPED', this._now());
        return;
      }
      this.input += text;
      const end = this.input.indexOf('\r');
      if (end < 0) return;
      const line = this.input.slice(0, end).replace(/[\s\0]/g, '').toUpperCase();
      this.input = '';
      const arrival = this.opt.virtual ? this.virtualNow + this.opt.latency + 1 : this._now();
      const cmd = line || this.last;
      this.last = cmd;
      this.commands.push(cmd);
      if (this.commands.length > 5000) this.commands.shift();
      this._runUntil(arrival);
      const echo = this.echo ? line + '\r' : '';
      const { text: reply, done, hang } = this._execute(cmd, Math.max(arrival, this.time));
      if (hang) this._hang(echo + reply, done);
      else this._deliver(echo + reply, done);
    }

    _deliver(reply, done) {
      this.job = this._later(done - this._now() + this.opt.latency, () => {
        this.job = null;
        this.virtualNow = Math.max(this.virtualNow, done + this.opt.latency);
        this._emit(reply ? reply + '\r\r>' : '\r>');
      });
    }

    // Kein Prompt, keine geplante Antwort: Der Adapter bleibt beschäftigt, bis ihn etwas weckt.
    _hang(reply, done) {
      this.stats.hangs++;
      this.job = { dead: false, hung: true };
      if (reply) this._later(done - this._now() + this.opt.latency, () => this._emit(reply));
    }

    _emit(text) {
      const out = text.replace(/\r/g, this.linefeed ? '\r\n' : '\r');
      for (let i = 0; i < out.length && this.ondata; i += 20) this.ondata(out.slice(i, i + 20));
    }

    // ---------- Bus ----------

    _schedule(ms, fn) {
      const ev = { t: this.time + ms, fn, dead: false };
      let i = this.events.length;
      while (i && this.events[i - 1].t > ev.t) i--;
      this.events.splice(i, 0, ev);
      return ev;
    }

    _step() {
      const ev = this.events.shift();
      this.time = Math.max(this.time, ev.t);
      if (!ev.dead) ev.fn();
    }

    _runUntil(t) {
      while (this.events.length && this.events[0].t <= t) this._step();
      this.time = Math.max(this.time, t);
    }

    _lost() {
      this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
      return this.seed / 0x7fffffff < this.opt.drop;
    }

    _record(dir, id, data, note) {
      this.frames.push(`${this.time.toFixed(0)} ${dir} ${hex(id, 3)} ${data.map((b) => hex(b)).join(' ')}${note ? ' ' + note : ''}`);
      if (this.frames.length > 5000) this.frames.shift();
    }

    _accepts(id) {
      const standard = id >= 0x7e8 && id <= 0x7ef;
      if (this.opt.stn && !standard && !this.pass.some(([p, m]) => (id & m) === (p & m))) return false;
      if (this.cra) return hex(id, 3).split('').every((c, i) => this.cra[i] === 'X' || this.cra[i] === c);
      if (this.cf != null || this.cm != null) {
        const mask = this.cm == null ? 0x7ff : this.cm;
        return (id & mask) === ((this.cf || 0) & mask);
      }
      return standard;
    }

    _toTester(id, data) {
      const w = this.listen;
      if (this.opt.drop && this._lost()) { this._record('<-', id, data, 'verloren'); return; }
      if (!w || !this._accepts(id)) {
        this.stats.missed++;
        this._record('<-', id, data, w ? 'gefiltert' : 'niemand hört zu');
        return;
      }
      this._record('<-', id, data);
      // Automatische Flusskontrolle: Der Adapter hält das für eine lange genormte Nachricht und sendet dazwischen.
      if (this.cfc && this.protocol === '6' && !this.raw && id < 0x700 && data[0] >> 4 === 1) this.stats.flow++;
      w.lines.push(this._line(hex(id, 3), data));
      w.deadline = this.time + w.window; // das Fenster beginnt mit jedem Frame neu
      if (w.count && w.lines.length >= w.count) w.full = true;
    }

    _toCar(id, data) {
      if (this.opt.drop && this._lost()) { this._record('->', id, data, 'verloren'); return; }
      this._record('->', id, data);
      if (id === 0x200) {
        // Eine auf 8 Byte aufgefüllte Anfrage wird ignoriert.
        if (data.length !== 7 || data[1] !== 0xc0 || data[6] !== 0x01) return;
        this.touched.push(data[0]);
        const module = this.modules.find((m) => m.addr === data[0]);
        if (!module) return;
        for (const m of this.modules) {
          if (m.ch && m !== module) { this.stats.unclosed++; m.ch = null; }
        }
        module.setup(data);
      } else {
        const module = this.modules.find((m) => m.ch && m.tx === id);
        if (module) module.receive(data);
      }
    }

    _line(header, bytes) {
      const parts = bytes.map((b) => hex(b));
      if (this.headers) parts.unshift(...(this.dlc && header.length === 3 ? [header, String(bytes.length)] : [header]));
      return parts.join(this.spaces ? ' ' : '');
    }

    // ---------- AT-Befehle ----------

    _reset() {
      this.seed = this.seed || this.opt.seed;
      this._dropLine();
      Object.assign(this, {
        long: false, iia: 0x33,
        echo: true, linefeed: false, spaces: true, headers: false, dlc: false, responses: true,
        protocol: '0', auto: true, connected: false, adaptive: 1, st: 0x32, caf: true, variable: false,
        header: null, cra: null, cf: null, cm: null, pb: [0xe0, 0x04],
        raw: false, cfc: true, pass: [],
      });
    }

    // Neues Protokoll: Laut Handbuch überschreibt STP den CAN-Filter, nach ATSP bleibt ein selbst gesetzter bestehen.
    // Ob Durchlassfilter und Länge erhalten bleiben, steht dort nicht. Hier gehen sie verloren, das ist der strengere Fall.
    _preset(raw) {
      this.raw = raw;
      if (this.opt.stn) Object.assign(this, { variable: raw, pass: [] }, raw && { cra: null, cf: null, cm: null });
      this._dropLine();
    }

    // ST-Befehle nach dem Handbuch des Herstellers, nur was die App braucht
    _st(c, t) {
      const say = (text) => { this._runUntil(t + 3); return { text, done: this.time }; };
      let m;
      if (c === 'I') return say('STN2310 v5.10.3');
      if (c === 'DI') return say('OBDLink CX r1.0');
      if (c === 'P31') {
        this.protocol = '6';
        this.auto = false;
        this._preset(true);
        return say('OK');
      }
      if ((m = /^F(?:AP|PA)([0-9A-F]{3,4}),([0-9A-F]{3,4})$/.exec(c))) {
        this.pass.push([parseInt(m[1], 16), parseInt(m[2], 16)]);
        return say('OK');
      }
      if ((m = /^PX(?:H:([0-9A-F]{3}),)?D:((?:[0-9A-F]{2})+)(?:,T:(\d+))?(?:,R:([1-9]))?$/.exec(c))) {
        const { header } = this;
        this.header = m[1] || header;
        this.once = Number(m[3]) || 0; // eigene Hörzeit in ms, nur für diese Nachricht
        const result = this._request(m[2] + (m[4] || ''), t);
        this.header = header;
        this.once = 0;
        return result;
      }
      return say('?');
    }

    _execute(cmd, t) {
      if (this.opt.refuse && this.opt.refuse.test(cmd)) return { text: '?', done: t + 3 };
      if (this.opt.stn && cmd.startsWith('ST')) return this._st(cmd.slice(2), t);
      if (cmd.startsWith('AT')) {
        const [text, ms] = this._at(cmd.slice(2));
        this._runUntil(t + ms);
        return { text, done: this.time };
      }
      if (!/^[0-9A-F]+$/.test(cmd)) return { text: '?', done: t + 2 };
      return this._request(cmd, t);
    }

    _at(c) {
      const ok = ['OK', 3];
      const unknown = ['?', 3];
      let m;
      const version = this.opt.stn ? 'ELM327 v1.4b' : 'ELM327 v1.5';
      if (c === 'Z' || c === 'WS') { this._reset(); return ['\r\r' + version, c === 'Z' ? 900 : 60]; }
      if (c === 'D') { const e = this.echo; this._reset(); this.echo = e; return ok; }
      if (c === 'I') return [version, 3];
      if (c === '@1') return ['OBDII to RS232 Interpreter', 3];
      if (c === 'RV') return [(this.opt.ignition ? this.opt.volts : 12.1).toFixed(1) + 'V', 5];
      if ((m = /^([ELSHDR])([01])$/.exec(c))) {
        this[{ E: 'echo', L: 'linefeed', S: 'spaces', H: 'headers', D: 'dlc', R: 'responses' }[m[1]]] = m[2] === '1';
        return ok;
      }
      if ((m = /^AT([012])$/.exec(c))) { this.adaptive = +m[1]; return ok; }
      if ((m = /^ST([0-9A-F]{1,2})$/.exec(c))) { this.st = parseInt(m[1], 16) || 0x32; return ok; }
      if ((m = /^CAF([01])$/.exec(c))) { this.caf = m[1] === '1'; return ok; }
      if ((m = /^V([01])$/.exec(c))) {
        if (!this.opt.atv1) return unknown;
        this.variable = m[1] === '1';
        return ok;
      }
      if ((m = /^(?:SP|TP)(A?)([0-9A-C])$/.exec(c)) || (m = /^(?:SP|TP)()(A)$/.exec(c))) {
        this.protocol = m[2];
        this.auto = m[2] === '0' || m[1] === 'A';
        this._preset(false);
        return ok;
      }
      if ((m = /^CFC([01])$/.exec(c))) { this.cfc = m[1] === '1'; return ok; }
      if (c === 'FI' || c === 'SI') {
        if (c === 'FI' ? this.protocol !== '5' : !'34'.includes(this.protocol)) return unknown;
        const [text, ms] = this._startLine();
        return [text.trim(), ms];
      }
      if ((m = /^IIA([0-9A-F]{2})$/.exec(c))) { this.iia = parseInt(m[1], 16); return ok; }
      if (c === 'AL' || c === 'NL') { this.long = c === 'AL'; return ok; }
      if (c === 'DPN') return [(this.auto ? 'A' : '') + this.protocol, 3];
      if (c === 'DP') return [(this.auto ? 'AUTO' : 'PROTOCOL ' + this.protocol), 3];
      if (c === 'PC') { this._dropLine(); return ok; }
      if ((m = /^PB([0-9A-F]{2})([0-9A-F]{2})$/.exec(c))) { this.pb = [parseInt(m[1], 16), parseInt(m[2], 16)]; return ok; }
      if ((m = /^SH([0-9A-F]{3}|[0-9A-F]{6})$/.exec(c))) { this.header = m[1]; return ok; }
      if ((m = /^CRA([0-9A-FX]{3})?$/.exec(c))) { this.cra = m[1] || null; if (!m[1]) this.cf = this.cm = null; return ok; }
      if (c === 'AR') { this.cra = this.cf = this.cm = null; return ok; }
      if ((m = /^C([FM])([0-9A-F]{3})$/.exec(c))) { this[m[1] === 'F' ? 'cf' : 'cm'] = parseInt(m[2], 16); return ok; }
      if (/^(KW[01]|BI|FE|M[01]|IB(10|96)|S[WI][0-9A-F]{0,2}|WM[0-9A-F]*|FCS[MHD][0-9A-F]*|CP[0-9A-F]{2})$/.test(c)) return ok;
      return unknown;
    }

    // ---------- Anfragen ans Auto ----------

    _request(cmd, t) {
      const count = cmd.length % 2 ? parseInt(cmd.slice(-1), 16) : 0;
      const data = toBytes(cmd.slice(0, cmd.length - (cmd.length % 2)));
      const wait = (text, ms) => { this._runUntil(t + ms); return { text, done: this.time }; };
      const p = this.protocol;
      if (!data.length) return wait('?', 2);
      if (p === '0') return wait('SEARCHING...\rUNABLE TO CONNECT', 6000);
      if (p === '3' || p === '4' || p === '5') return this._klineRequest(data, count, t, wait);
      if ('6789ABC'.includes(p) && this._hangs(cmd)) return this._hungRequest(data, t, wait);
      if (p === '6' || p === 'B') return this._canRequest(data, count, t, wait);
      if (p === '7') return wait(this.opt.ignition ? 'NO DATA' : 'CAN ERROR', this.st * 4.096);
      if (p === '8' || p === '9' || p === 'A' || p === 'C') return wait('CAN ERROR', 120);
      return wait('NO DATA', this.st * 4.096);
    }

    _hangs(cmd) {
      switch (this.opt.hang) {
        case 'count': return cmd.length % 2 === 1;
        case 'v1': return this.variable && this.protocol !== 'B';
        case 'can': return true;
        case 'noack': return !this.opt.ignition || !(this.opt.vw || this.opt.obdCan);
        default: return false;
      }
    }

    // Die Anfrage geht noch auf den Bus, der Adapter findet danach aber kein Ende.
    _hungRequest(data, t, wait) {
      const sent = this.protocol === '6' || this.protocol === 'B';
      const r = sent ? this._canRequest(data, 0, t, wait) : { text: '', done: t };
      if (r.text === '?') return r; // wurde gar nicht gesendet
      return { text: this.opt.partial && r.lines ? r.lines.map((l) => l + '\r').join('') : '', done: r.done, hang: true };
    }

    _canRequest(data, count, t, wait) {
      const user = this.protocol === 'B';
      if (user && (!this.opt.pb || this.pb[1] !== 0x01 || !(this.pb[0] & 0x80))) return wait('CAN ERROR', 120);
      if (!this.opt.ignition) return wait('CAN ERROR', 120);
      const format = !this.raw && (user ? (this.pb[0] & 15) === 1 && this.caf : this.caf);
      if (data.length > (format ? 7 : 8)) return wait('?', 2);
      const variable = user ? !!(this.pb[0] & 0x40) || this.variable : this.variable || (!this.opt.pad && !this.caf);
      const frame = format ? [data.length, ...data] : data.slice();
      while (!variable && frame.length < 8) frame.push(0);

      this._runUntil(t + 1);
      // Mit angepasster Wartezeit hört der Adapter kürzer zu als mit ATST eingestellt.
      const full = this.once || this.st * 4.096;
      const window = this.adaptive ? Math.min(full, 24) : full;
      const w = { lines: [], window, deadline: this.time + window, count, full: false };
      const header = parseInt((this.header || '7DF').slice(-3), 16) & 0x7ff;
      if (this.responses) this.listen = w;
      if (this.opt.vw) this._toCar(header, frame);
      if (!format && frame.length > data.length) this.stats.padded++;
      const obd = this.opt.obdCan && !user && !this.raw && this.caf && (header === 0x7df || header === 0x7e0);
      if (obd) this._obdOnCan(data).forEach((f, k) => this._schedule(12 + 8 * k, () => this._toTester(0x7e8, f)));
      if (!this.responses) return { text: '', done: this.time };
      while (!w.full && this.events.length && this.events[0].t <= w.deadline) this._step();
      this.listen = null;
      if (!w.full) this._runUntil(w.deadline);
      return { text: w.lines.length ? w.lines.join('\r') : 'NO DATA', done: this.time, lines: w.lines };
    }

    // Genormtes OBD2 über CAN: Einzelnachricht oder Folge nach ISO 15765-2, immer 8 Byte lang
    _obdOnCan(q) {
      const [mode, pid] = q;
      const codes = { 0x03: this.obd.stored, 0x07: this.obd.waiting }[mode];
      const vin = mode === 0x09 && pid === 0x02;
      const answer = codes ? [mode + 0x40, codes.length / 2, ...codes]
        : vin ? [0x49, 0x02, 0x01, ...chars(DEMO_VIN)] : this._obd(q)[0];
      if (!answer) return [];
      const pad = (b) => b.concat(Array(8 - b.length).fill(0));
      if (answer.length < 8) return [pad([answer.length, ...answer])];
      const frames = [[0x10 | (answer.length >> 8), answer.length & 255, ...answer.slice(0, 6)]];
      for (let i = 6, n = 1; i < answer.length; i += 7, n++) frames.push(pad([0x20 | (n & 15), ...answer.slice(i, i + 7)]));
      return frames;
    }

    // Ohne Verkehr hält das Steuergerät die Sitzung noch 5 Sekunden offen und nimmt so lange keinen neuen Start an.
    _dropLine() {
      if (this.connected) this.lineOpen = this.time + 5000;
      this.connected = false;
    }

    _startLine() {
      const slow = this.protocol !== '5';
      const own = slow ? this.iia === 0x01 : this._toEngine(); // Start gezielt am Motorsteuergerät statt genormt
      const speed = { 4: 'slow', 5: 'fast' }[this.protocol];
      const works = this.opt.ignition && speed && (own ? this.opt.engineKwp : this.opt.kline) === speed && !(this.time < this.lineOpen);
      if (works) {
        this.connected = true;
        this.lineKind = own ? speed : 'obd';
        this.lineSession = { session: false };
      }
      return [`BUS INIT: ${slow ? '...' : ''}${works ? 'OK' : 'ERROR'}\r`, slow ? 2600 : 400];
    }

    _toEngine() { return /^8.10F1$/.test(this.header || ''); }

    // VW-Abfrage direkt an das Motorsteuergerät
    _engineKwp(data) {
      if (this.lineKind !== this.opt.engineKwp) return [];
      const engine = this.modules.find((m) => m.number === 0x01);
      this.requests.push({ module: 'K-Leitung', request: data.map((b) => hex(b)).join(' ') });
      if (this.opt.engineSession && data[0] !== 0x10 && !this.lineSession.session) return [[0x7f, data[0], 0x80]];
      const channel = engine.ch;
      engine.ch = this.lineSession;
      const answer = engine._answer(data);
      engine.ch = channel;
      return [answer];
    }

    _klineRequest(data, count, t, wait) {
      let prefix = '';
      let ms = 0;
      if (!this.connected) {
        [prefix, ms] = this._startLine();
        if (!this.connected) return wait(prefix.trim(), ms);
      }
      // Ein für den CAN-Bus gesetzter Kopf gilt weiter, bis er zurückgesetzt wird.
      const messages = this._toEngine() ? this._engineKwp(data) : !this.header || /^C.33F1$/.test(this.header) ? this._obd(data) : [];
      const shown = count ? messages.slice(0, count) : messages;
      const lines = shown.map((d) => {
        if (!this.headers) return this._line('', d);
        const all = d.length < 64 ? [0x80 | d.length, 0xf1, 0x10, ...d] : [0x80, 0xf1, 0x10, d.length, ...d];
        all.push(all.reduce((s, b) => s + b, 0) & 255);
        return all.slice(0, this.long ? all.length : 11).map((b) => hex(b)).join(this.spaces ? ' ' : '');
      });
      ms += 70 + 35 * shown.length + (count && shown.length === count ? 0 : this.adaptive ? 60 : this.st * 4.096);
      return wait(prefix + (lines.length ? lines.join('\r') : 'NO DATA'), ms);
    }

    // Genormtes OBD2 über die K-Leitung
    _obd(q) {
      const [mode, pid] = q;
      const pack = (sid, codes) => [[sid, ...codes, 0, 0, 0, 0, 0, 0].slice(0, 7)];
      if (mode === 0x03) return pack(0x43, this.obd.stored);
      if (mode === 0x07) return pack(0x47, this.obd.waiting);
      if (mode === 0x04) {
        this.forbidden.push({ module: 'OBD', request: '04' });
        this.obd = { stored: [], waiting: [] };
        return [[0x44]];
      }
      if (mode === 0x09 && pid === 0x02) {
        const vin = [0, 0, 0, ...chars(DEMO_VIN)];
        return [0, 1, 2, 3, 4].map((i) => [0x49, 0x02, i + 1, ...vin.slice(i * 4, i * 4 + 4)]);
      }
      if (mode !== 0x01) return [];
      const v = this._engine();
      const word = (n) => [(n >> 8) & 255, n & 255].map(Math.floor);
      const pids = {
        0x01: [this.obd.stored.length ? 0x81 : 0, 0, 0, 0], 0x04: [v.load * 2.55], 0x05: [v.coolant + 40], 0x0b: [v.boost / 10],
        0x0c: word(Math.round(v.rpm * 4)), 0x0d: [0], 0x0f: [21 + 40], 0x10: word(Math.round(v.air * v.rpm / 30000 * 100)), 0x1c: [6],
      };
      if (pid === 0x00) {
        const bits = [0, 0, 0, 0];
        for (const k of Object.keys(pids)) bits[(k - 1) >> 3] |= 128 >> ((k - 1) & 7);
        return [[0x41, 0x00, ...bits]];
      }
      return pids[pid] ? [[0x41, pid, ...pids[pid].map((b) => Math.max(0, Math.min(255, Math.floor(b))))]] : [];
    }

    // ---------- Motorwerte ----------

    _engine() {
      const t = this.time / 1000;
      const gas = this.opt.running && !this.opt.idle ? Math.max(0, Math.sin(t / 3)) ** 2 : 0;
      return {
        rpm: this.opt.running ? 840 + gas * 1500 + 8 * Math.sin(t * 5) : 0, load: 18 + gas * 60, coolant: this.opt.idle ? 88 : Math.min(90, 60 + t / 5),
        boostTarget: 1010 + gas * 900, boost: 1005 + gas * 780, fuel: 5 + gas * 25, air: 260 + gas * 420, airTarget: 270 + gas * 430, egr: 60 - gas * 50, t,
      };
    }

    // Messwertblöcke des Motors: je Feld Formelnummer, a, b
    _block(n) {
      const v = this._engine();
      const byte = (x) => Math.max(0, Math.min(255, Math.round(x)));
      const rpm = [1, 60, byte(v.rpm / 12)];                      // a*b/5
      const mbar = (x) => [18, 250, byte(x / 10)];                // a*b*0,04
      const air = (x) => [49, 160, byte(x / 4)];                  // a*b/40
      const percent = (x) => [23, 100, byte((x * 256) / 100)];    // a*b/256
      const balance = (x) => [51, 10, byte(128 + (x * 255) / 10)]; // a*(b-128)/255
      return {
        1: [rpm, [39, 100, byte((v.fuel * 256) / 100)], [30, 12, byte(4 + v.fuel / 4)], [26, 50, byte(50 + v.coolant)]],
        3: [rpm, air(v.airTarget), air(v.air), percent(v.egr)],
        4: [rpm, [27, 100, byte(126 + v.fuel / 8)], [30, 12, byte(4 + v.fuel / 4)], [34, 10, 133]],
        7: [[26, 50, 62], [26, 50, 61], [26, 50, 71], [26, 50, byte(50 + v.coolant)]],
        11: [rpm, mbar(v.boostTarget), mbar(v.boost), percent(35 + v.load / 3)],
        13: [balance(0.2 * Math.sin(v.t)), balance(-0.3), balance(0.4 + 0.1 * Math.sin(v.t * 2)), balance(-0.25)],
        17: [[16, 255, 0], [16, 255, 0], [16, 255, 4], [16, 255, 0]],
        18: [[54, 0, 0], [54, 0, 0], [54, 0, 0], [54, 0, 0]],
        23: [[28, 100, 112], [28, 100, 91], [28, 100, 104], [28, 100, 126]],
      }[n];
    }
  }

  root.GolfSim = GolfSim;
})(window);
