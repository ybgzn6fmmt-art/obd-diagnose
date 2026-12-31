// Steuergeräte des VW-Konzerns (etwa 2004 bis 2010): KWP2000 über das VW-Transportprotokoll TP 2.0.
// Beschreibung: https://jazdw.net/tp20. Zeitverhalten am echten Auto: kyle799/obd2tool, ADR-0024 und F25.
// Dieses Modul liest nur. Was gesendet werden darf, steht in isRead().
(function (root) {
  'use strict';

  const SETUP_ID = 0x200;
  const RX_ID = 0x300;
  const USUAL_TX = 0x740; // darauf wollen die Steuergeräte üblicherweise angesprochen werden
  const GATEWAY = 0x1f; // Adresse im Protokoll, in VCDS ist es Nummer 19
  const PARAMS = [0xa0, 0x0f, 0x8a, 0xff, 0x4a, 0xff];
  const PARAMS_ANSWER = [0xa1, 0x0f, 0x8a, 0xff, 0x4a, 0xff];
  const WAIT = '0C'; // Hörfenster des Adapters, 12 x 4 ms. Länger, und die Bestätigung käme zu spät.
  // Der OBDLink hört auf, sobald genug Nachrichten da sind. Er darf deshalb lange zuhören, ohne dass die Bestätigung
  // zu spät kommt. Am echten Golf (31.12.2026) antwortete das Kombiinstrument erst nach rund 400 ms, und mit kurzen
  // Hörfenstern fiel die Antwort in eine Pause. SHORT und SETUP_WAIT sind ms.
  const LONG_WAIT = 'C8';
  const SHORT = 50; // wenn unklar ist, wie viele Nachrichten kommen
  const LAST = 20;  // nach der letzten Bestätigung, wenn nichts mehr kommen muss
  const SETUP_WAIT = 100;
  const PING_EVERY = 1100; // ms, spätestens so lange nach der letzten kommt die nächste Nachfrage des Steuergeräts (am Golf 1020)
  const PING_LATE = 2000;  // ms ohne gehörte Nachfrage, danach hört _linger() am Stück zu
  const FRAME_TIMEOUT = 2500; // muss über zwei langen Hörfenstern liegen
  const POLLS = 40;
  // Unbestätigte Nachrichten kommen im Abstand von 100 ms dreimal. Bei 150 ms zwischen zwei Nachfragen
  // liegt mindestens eine davon in einem Hörfenster, bei 100 ms könnten alle drei in die Pausen fallen.
  const POLL_EVERY = 150;
  const CLOCK = { now: () => performance.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

  // Wege, dem Adapter Nachrichten ohne Auffüllen auf 8 Byte zu entlocken. Der erste ist am schnellsten.
  // Protokoll B ist der Weg von VAG Blocks, für Adapter, die ATV1 nicht oder nur scheinbar können.
  // Die Wege ohne Antwortzähler sind für Adapter, die sich an der zusätzlichen Ziffer aufhängen.
  // plain: Manche Nachbauten hängen sich an ATV1 auf. Vielleicht senden sie ohne ATV1 von selbst in der richtigen Länge.
  const WAYS = [
    { name: 'ATV1 mit Antwortzähler', own: false, count: true },
    { name: 'ATV1 ohne Antwortzähler', own: false, count: false },
    { name: 'Protokoll B mit Antwortzähler', own: true, count: true },
    { name: 'Protokoll B ohne Antwortzähler', own: true, count: false },
    { name: 'ohne ATV1', own: false, count: false, plain: true },
  ];

  // Für Adapter mit STN-Chip wie den OBDLink CX, nach dem Handbuch des Herstellers (OBDLink FRPM):
  // STP31 ist rohes CAN mit freier Länge, ohne Umformung und ohne automatische Flusskontrolle.
  // Protokoll B mit offenem Durchlassfilter ist der Weg, mit dem Caruspex einen echten Audi erreicht hat.
  const STN_WAYS = [
    { name: 'STN-Chip, rohes CAN', raw: true, count: true, pass: '0200,0600' },
    { name: 'STN-Chip, Protokoll B', own: true, count: true, pass: '000,000' },
    { name: 'STN-Chip, ATV1', own: false, count: true, pass: '0200,0600' },
  ];
  const waysFor = (elm) => (elm.chip ? STN_WAYS : WAYS);

  // Bremsen (ABS und ESP) und Airbag spricht die App nie an, auch nicht zum Lesen. Am echten Golf blinkten danach
  // ABS und ESP im Kombiinstrument, bis die Zündung aus und wieder an war. Die Sperre sitzt in _open(), dem einzigen Weg zu einem Steuergerät.
  const LOCKED = [{ number: 0x03, address: 0x03 }, { number: 0x15, address: 0x05 }];
  const LOCKED_TEXT = 'Bremsen und Airbag spricht die App nicht an. Sonst können ABS und ESP im Kombiinstrument blinken, bis die Zündung aus und wieder an war.';

  const hex = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');
  const isData = (f) => f.data[0] >> 4 < 4;
  const setup = (address) => [address, 0xc0, 0x00, 0x10, 0x00, 0x03, 0x01];

  function isRead(p) {
    const [a, b, c, d] = p;
    if (p.length === 2) return (a === 0x10 && b === 0x89) || (a === 0x1a && [0x91, 0x9a, 0x9b, 0x9f].includes(b)) || a === 0x21;
    return p.length === 4 && a === 0x18 && (b === 0 || b === 2) && c === 0xff && d === 0;
  }

  // Störung auf dem Kanal: ein neuer Versuch auf einem frischen Kanal kann helfen.
  // kind: 'adapter' hängt oder kann den Befehl nicht, 'bus' niemand bestätigt Nachrichten,
  // 'silent' niemand antwortet, 'slow' Bluetooth zu langsam, 'other' alles Übrige.
  class ChannelError extends Error {
    constructor(message, kind = 'other') {
      super(message);
      this.kind = kind;
    }
  }
  // Je weiter hinten, desto weiter ist die Verbindung gekommen, desto mehr sagt der Fehler aus.
  const PROGRESS = ['adapter', 'bus', 'silent', 'slow', 'other'];

  // Das Steuergerät hat geantwortet und lehnt ab.
  class RefusedError extends Error {
    constructor(code) {
      super(REFUSALS[code] || `Das Steuergerät lehnt ab (Grund ${hex([code])}).`);
      this.code = code;
    }
  }
  const REFUSALS = {
    0x11: 'Das Steuergerät kennt diese Abfrage nicht.',
    0x12: 'Diesen Messwertblock gibt es hier nicht.',
    0x22: 'Das Steuergerät lässt die Abfrage gerade nicht zu.',
    0x31: 'Diesen Messwertblock gibt es hier nicht.',
    0x33: 'Das Steuergerät verlangt eine Anmeldung.',
  };

  const text = (bytes) => bytes.filter((b) => b >= 32 && b < 127).map((b) => String.fromCharCode(b)).join('').replace(/\s+/g, ' ').trim();

  function parseIdent(d) {
    return { part: text(d.slice(0, 12)), component: text(d.slice(26)) };
  }

  // d.more: weitere Nachrichten zu derselben Anfrage. Wie die Fehler darauf verteilt sind, ist nicht beschrieben.
  // Deshalb gilt eine Aufteilung nur, wenn Anzahl und Länge genau aufgehen und keine andere etwas anderes ergibt.
  function parseCodes(d) {
    const read = (b) => {
      const codes = [];
      for (let i = 0; i + 2 < b.length; i += 3) codes.push({ code: b[i] * 256 + b[i + 1], status: b[i + 2] });
      return codes;
    };
    const more = (d.more || []).filter((m) => m.length);
    if (!more.length) {
      const codes = read(d.slice(1)).slice(0, d[0]);
      return codes.length === d[0] ? codes : null;
    }
    const own = (list) => (list.every((m) => m.length === 1 + 3 * m[0]) ? list.flatMap((m) => read(m.slice(1))) : null);
    const joined = d.slice(1).concat(...more);
    const listed = d.length === 1 ? own(more) : null;
    const fits = [
      own([d, ...more]), // jede Nachricht mit eigener Anzahl
      joined.length === 3 * d[0] ? read(joined) : null, // Anzahl nur in der ersten
      listed && listed.length === d[0] ? listed : null, // erst nur die Anzahl, dann die ganze Liste
    ].filter(Boolean);
    return fits.length && fits.every((f) => JSON.stringify(f) === JSON.stringify(fits[0])) ? fits[0] : null;
  }

  // Liste des Gateways: Längenbyte (zählt sich mit), dann je vier Byte Nummer, Adresse, unbekannt, Status.
  // Status am echten Golf: 01 ohne, 05 mit gespeicherten Fehlern. Das stimmte bei allen zehn gelesenen Geräten.
  function parseModuleList(d) {
    const list = d.slice(1, d[0]);
    const found = [];
    for (let i = 0; i + 3 < list.length; i += 4) {
      const [number, address, , status] = list.slice(i, i + 4);
      if (status && address !== 0x13 && number) found.push({ number, address, status }); // 0x13: Platzhalter, kein Gerät
    }
    return found;
  }

  class VwBus {
    constructor(elm, clock = CLOCK) {
      this.elm = elm;
      this.clock = clock;
      this.link = 'VW-Protokoll TP 2.0 über CAN';
      this.engineOnly = false;
      this.sentAt = 0;
      this.header = null;
      this.channel = null;
      this.way = waysFor(elm)[0];
      this.naps = elm.naps;
      this.useCount = true;
      this.countRefused = false; // Adapter lehnt den Antwortzähler mit "?" ab
      this.dirty = false; // Adapter war hängen geblieben oder anders eingestellt, erst zurücksetzen
      this.careful = new Set(); // Adressen, bei denen schon Teile verloren gingen
      this.bursts = new Set(); // Adressen, die trotz Bitte um Einzelbestätigung mehrere am Stück schicken
      this.patient = false; // OBDLink: lange zuhören, siehe LONG_WAIT
      this.timeRefused = false; // Adapter lehnt eine eigene Hörzeit je Nachricht mit "?" ab
      this.sizes = new Map(); // Messwerte: aus wie vielen Nachrichten die Antwort auf eine Anfrage besteht
      this.locked = new Set(LOCKED.map((m) => m.address));
      this.queue = Promise.resolve();
    }

    _exclusive(work) {
      const result = this.queue.then(work);
      this.queue = result.catch(() => {});
      return result;
    }

    // ---------- Rohe CAN-Nachrichten ----------

    async _command(cmd, timeout) {
      // Nach langem Stillstand mittendrin, etwa mit gesperrtem iPhone, hat der Adapter Kopf und Protokoll vergessen.
      // Eine Nachricht ans Auto ginge dann an die falsche Stelle. Erst _refresh() stellt ihn neu ein.
      if (this.elm.napping()) {
        this.channel = null;
        throw new ChannelError('Die Pause war zu lang, die Verbindung zum Steuergerät ist abgelaufen.');
      }
      try {
        return (await this.elm.send(cmd, timeout)).toUpperCase();
      } catch (e) {
        if (!e.hang) throw e;
        this.dirty = true;
        this.channel = null;
        throw new ChannelError('Der Adapter hat sich bei einer Nachricht an das Auto aufgehängt.', 'adapter');
      }
    }

    async _at(cmd) { return (await this._command(cmd)).includes('OK'); }

    // Nach einer langen Pause hat der Adapter geschlafen und muss neu eingestellt werden.
    async _refresh() {
      await this.elm.rouse();
      if (this.elm.naps === this.naps) return;
      this.naps = this.elm.naps;
      this.channel = null;
      this.dirty = true;
    }

    async _configure(way) {
      if (this.dirty) await this.elm.reset();
      this.dirty = false;
      this.way = way;
      this.useCount = way.count && !this.countRefused;
      this.patient = !!way.raw && this.useCount && !this.timeRefused;
      this.header = this.filter = null;
      this.ahead = false;
      if (way.raw) {
        if (!(await this._at('STP31'))) return false;
        await this._at('ATV1'); // beides ist bei STP31 schon so gedacht, schadet aber nicht
        await this._at('ATCAF0');
      } else if (way.own) {
        if (!(await this._at('ATPBC001')) || !(await this._at('ATSPB'))) return false;
      } else {
        await this._at('ATSP6');
        // Eine genormte Anfrage zuerst: Damit steht der CAN-Teil, bevor das Format umgestellt wird.
        if (way.plain) await this._command('0100', FRAME_TIMEOUT);
        else if (!(await this._at('ATV1'))) return false;
        await this._at('ATCAF0'); // Protokoll B ist mit C0 schon ohne Umformung eingestellt
      }
      // Teile, die mit 1 beginnen, sehen für den Adapter wie genormte lange Nachrichten aus.
      // Ohne diesen Befehl würde er mitten in die Antwort hinein selbst etwas senden.
      await this._at('ATCFC0');
      await this._at('ATAT0');
      await this._at('ATST' + (this.patient ? LONG_WAIT : WAIT));
      // Ein weiter Filter spart den Filterwechsel zwischen Aufbau und Kanal, also Bluetooth-Zeit.
      this.wide = !way.own && this.useCount && (await this._at('ATCF200')) && (await this._at('ATCM600'));
      // STN-Chips prüfen zusätzlich einen eigenen Durchlassfilter. Der Befehl heißt je nach Firmware anders.
      if (way.pass && !(await this._at('STFAP' + way.pass))) await this._at('STFPA' + way.pass);
      // Den Aufbau kann STPX mit eigenem Kopf senden. Dann steht der Kopf für den Kanal schon vorher,
      // und die eilige Antwort A0 geht eine Bluetooth-Runde früher raus.
      if (way.raw && (await this._at('ATSH' + USUAL_TX.toString(16)))) {
        this.header = USUAL_TX;
        this.ahead = true;
      }
      if (way.plain) {
        // Nur fürs Protokoll: Nimmt das Gateway die Nachricht in der Länge an, die der Adapter daraus macht?
        this.header = SETUP_ID;
        this.filter = SETUP_ID + GATEWAY;
        await this._command('ATSH200');
        await this._command('ATCRA21F');
        await this._command(hex(setup(GATEWAY)), FRAME_TIMEOUT);
      }
      return true;
    }

    async _impatient() {
      this.patient = false;
      this.timeRefused = true;
      await this._command('ATST' + WAIT);
    }

    // count: Nach so vielen Nachrichten hört der Adapter auf. time: eigene Hörzeit in ms, gilt nur mit patient.
    async _raw(id, bytes, count, time) {
      const timed = this.patient && !!time;
      const direct = timed || (this.ahead && id === SETUP_ID);
      if (!direct && this.header !== id) {
        await this._command('ATSH' + id.toString(16).toUpperCase());
        this.header = id;
      }
      // Ohne Antwortzähler würde jede Wiederholung der Aufbauantwort das Hörfenster verlängern, bis das
      // Steuergerät aufgibt. Dann wird sie ausgefiltert, und erst die Antwort auf A0 zeigt, ob jemand da ist.
      const listen = id === SETUP_ID && this.useCount ? SETUP_ID + bytes[0] : RX_ID;
      if (!(this.wide && this.useCount) && this.filter !== listen) {
        await this._command('ATCRA' + listen.toString(16).toUpperCase());
        this.filter = listen;
      }
      this.sentAt = this.clock.now();
      const limit = count && this.useCount ? count : '';
      const reply = await this._command(direct
        ? `STPX${this.header === id ? '' : `H:${id.toString(16).toUpperCase()},`}D:${hex(bytes)}${timed ? ',T:' + time : ''}${limit && ',R:' + limit}`
        : hex(bytes) + limit, FRAME_TIMEOUT);
      if (reply.includes('?')) {
        if (timed) {
          await this._impatient();
          return this._raw(id, bytes, count);
        }
        if (direct) {
          this.ahead = false;
          return this._raw(id, bytes, count);
        }
        if (count && this.useCount) {
          this.useCount = false;
          this.countRefused = true;
          if (this.patient) await this._impatient();
          return this._raw(id, bytes);
        }
        throw new ChannelError('Der Adapter versteht einen nötigen Befehl nicht.', 'adapter');
      }
      if (/CAN ERROR|UNABLE TO CONNECT|BUS ERROR|BUS BUSY/.test(reply)) {
        throw new ChannelError('Keine Verbindung zum Datenbus. Ist die Zündung an und sitzt der Adapter fest?', 'bus');
      }
      return reply.split(/[\r\n]+/).map((l) => l.replace(/[\s\0]/g, ''))
        .filter((l) => /^[0-9A-F]{5,19}$/.test(l) && l.length % 2)
        .map((l) => ({ id: parseInt(l.slice(0, 3), 16), data: l.slice(3).match(/../g).map((b) => parseInt(b, 16)) }))
        .filter((f) => f.id === listen);
    }

    // ---------- Kanal ----------

    // quick: Das Steuergerät darf seine Antwort am Stück schicken. Am echten Golf lief der Motor so lange fehlerfrei
    // und um ein Drittel schneller, für lange und späte Antworten ist die Einzelbestätigung sicherer.
    async _open(address, tries = 3, quick = false) {
      if (this.locked.has(address)) throw new Error(LOCKED_TEXT);
      if (this.channel && this.channel.address === address) return;
      await this._close();
      if (this.dirty) await this._configure(this.way);
      let slow = false;
      for (let i = 0; i < tries; i++) {
        const answer = (await this._raw(SETUP_ID, setup(address), 1, SETUP_WAIT))[0];
        let tx = USUAL_TX;
        if (this.useCount) {
          if (!answer || answer.data.length < 7) continue;
          const d = answer.data;
          if (d[1] !== 0xd0) throw new ChannelError('Das Steuergerät nimmt gerade keine Verbindung an.');
          if ((d[2] | ((d[3] & 15) << 8)) !== RX_ID || d[3] >> 4 || d[5] >> 4) throw new ChannelError('Unerwartete Antwort beim Verbindungsaufbau.');
          tx = d[4] | ((d[5] & 15) << 8);
        }
        // Das Gerät wiederholt seine Antwort nur rund 200 ms lang, bis dahin muss A0 da sein.
        // Das zweite Byte sagt, nach wie vielen Nachrichten es auf unsere Bestätigung warten soll.
        const careful = (this.patient && !quick) || this.careful.has(address);
        const params = (await this._raw(tx, careful ? [0xa0, 1, ...PARAMS.slice(2)] : PARAMS, 0, SHORT)).map((f) => f.data[0]);
        if (params.includes(0xa1)) {
          if (params.lastIndexOf(0xa8) > params.indexOf(0xa1)) throw new ChannelError('Das Steuergerät beendet die Verbindung gleich wieder.');
          // single: Jede Nachricht wird einzeln bestätigt. Der Adapter muss dann nicht auf weitere warten.
          this.channel = { address, tx, send: 0, receive: 0, session: false, early: [], heard: this.clock.now(), asks: false, single: careful && !this.bursts.has(address) };
          return;
        }
        slow = this.useCount;
        await this._hangUp(tx);
      }
      throw slow
        ? new ChannelError('Der Verbindungsaufbau hat zu lange gedauert.', 'slow')
        : new ChannelError('Das Steuergerät antwortet nicht.', 'silent');
    }

    async _close() {
      const c = this.channel;
      this.channel = null;
      // Nach einer langen Pause ist der Kanal längst zu, und der Adapter wäre dafür nicht mehr eingestellt.
      if (c && !this.elm.closed && !this.elm.napping()) await this._hangUp(c.tx).catch(() => {});
    }

    _hangUp(tx) { return this._raw(tx, [0xa8], this.patient && 1, SHORT); }

    // Sendet auf dem offenen Kanal. expect: So viele Nachrichten müssen jetzt noch kommen, darauf wartet der Adapter
    // mit patient lange. Bei 0 hört er nur kurz zu, ob noch etwas kommt.
    _say(bytes, expect, time = SHORT) {
      const c = this.channel;
      return expect && (this.patient || c.single) ? this._raw(c.tx, bytes, expect) : this._raw(c.tx, bytes, 0, time);
    }

    // Sammelt eine vollständige Nachricht ein und bestätigt sie. follows am Ergebnis: Das Steuergerät hat mit dem
    // obersten Bit der Länge eine weitere Nachricht zu derselben Anfrage angekündigt.
    // asks: Vielleicht kommt gar nichts mehr. Dann so oft nachfragen und null statt eines Fehlers liefern.
    async _receive(frames, asks = null) {
      const c = this.channel;
      let data = [];
      let length = null;
      let follows = false;
      let polls = 0;
      let silent = 0;
      const later = [];
      const pending = c.early.concat(frames);
      c.early = [];
      for (;;) {
        while (pending.length) {
          const d = pending.shift().data;
          const kind = d[0] >> 4;
          if (d[0] === 0xa8) {
            this.channel = null;
            throw new ChannelError('Das Steuergerät hat die Verbindung beendet.');
          }
          if (d[0] === 0xa3) {
            // Ist schon ein Teil der Antwort da, eilt dessen Bestätigung mehr. Die Rückfrage beantwortet dann _drain().
            if (this.patient && pending.some(isData)) later.push({ data: d });
            else pending.push(...await this._present(this.patient ? 1 : 0));
            continue;
          }
          if (kind > 3) continue; // Bestätigungen und Antworten auf Verbindungstests
          const seq = d[0] & 15;
          const wantsAck = kind < 2;
          if (kind === 2 && c.single) {
            this.bursts.add(c.address);
            c.single = false;
          }
          const behind = (c.receive - seq) & 15;
          if (behind) {
            if (behind > 8) throw new ChannelError('Ein Teil der Antwort ging verloren.');
            // Wiederholung, weil unsere Bestätigung zu spät kam: noch einmal bestätigen, nicht doppelt zählen.
            if (wantsAck) pending.push(...await this._say([0xb0 | c.receive], this.patient && (!c.single || pending.some(isData)) ? 0 : 1));
            continue;
          }
          c.receive = (c.receive + 1) & 15;
          if (length === null) {
            length = ((d[1] << 8) | d[2]) & 0x7fff;
            follows = d[1] > 0x7f;
            data = d.slice(3);
          } else {
            data.push(...d.slice(1));
          }
          const done = !!(kind & 1);
          if (wantsAck) {
            const goesOn = !done || follows || (data[0] === 0x7f && data[2] === 0x78);
            pending.push(...await this._say([0xb0 | c.receive], this.patient && (!c.single || !goesOn || pending.some(isData)) ? 0 : 1, goesOn ? SHORT : LAST));
          }
          if (done) {
            if (data.length < length) throw new ChannelError('Ein Teil der Antwort ging verloren.');
            c.early = pending.concat(later); // die nächste Nachricht kann schon begonnen haben
            return Object.assign(data.slice(0, length), { follows });
          }
        }
        const calm = this.patient; // hört bei jeder Nachfrage lange zu
        const idle = asks !== null && length === null;
        if (++polls > (idle ? asks : calm ? 8 : POLLS)) {
          if (idle) return null;
          throw new ChannelError('Das Steuergerät hat nicht rechtzeitig geantwortet.');
        }
        // Jede Nachfrage verschiebt die Wiederholung einer verpassten Nachricht um 100 ms. So lange muss der Adapter danach zuhören.
        const early = calm ? 0 : this.sentAt + POLL_EVERY - this.clock.now();
        if (early > 0) await this.clock.sleep(early);
        const heard = await this._say([0xa3], 2); // Antwort auf A3 und eine Nachricht
        silent = heard.length ? 0 : silent + 1;
        if (silent > (calm ? 1 : 3)) throw new ChannelError('Das Steuergerät antwortet nicht mehr.');
        pending.push(...heard);
      }
    }

    // Vor einer neuen Anfrage: Was noch aussteht, gehört zur vorigen. Unbestätigt würde das Steuergerät es wiederholen
    // und die neue Anfrage so lange nicht annehmen.
    async _drain() {
      const c = this.channel;
      for (let i = 0; i < 8 && c.early.length; i++) {
        if (c.early.some(isData) || c.early.some((f) => f.data[0] === 0xa8)) await this._receive([], 0);
        else c.early = c.early.some((f) => f.data[0] === 0xa3) ? await this._present(0, LAST) : [];
      }
      c.early = [];
    }

    // Pause auf dem offenen Kanal. Jede Sekunde fragt das Steuergerät mit A3 nach, ob noch jemand da ist. Der Adapter hört das
    // nur, solange ein Befehl läuft. Beim einfachen Warten blieb die Frage am echten Tacho offen, nach 7 s brach die Verbindung ab.
    // Zwischen zwei Befehlen ist der Adapter kurz taub. Im falschen Takt ginge so eine Frage nach der anderen verloren.
    // Fehlt sie schon zu lange, hört er deshalb am Stück zu, bis sie kommt.
    // room: Länger als so viele ms soll auch das nicht dauern.
    async _linger(ms, room = PING_EVERY) {
      const c = this.channel;
      const start = this.clock.now();
      const overdue = start - c.heard > PING_LATE;
      const end = start + (overdue ? Math.max(ms, Math.min(room, PING_EVERY)) : ms);
      for (;;) {
        await this._drain(); // beantwortet, was schon gekommen ist
        const now = this.clock.now();
        const missing = overdue && c.heard <= start;
        if (this.channel !== c) return;
        if (now >= end || (!missing && now >= start + ms)) {
          if (missing && !c.asks) c.heard = now; // fragt wohl gar nicht nach
          return;
        }
        // Eigene Nachfrage. Ihre Antwort und dazu die Frage des Steuergeräts: Bei zwei Nachrichten meldet der Adapter sich sofort.
        const time = Math.max(SHORT, Math.round(missing ? end - now : Math.min(250, start + ms - now)));
        c.early = await (this.patient ? this._raw(c.tx, [0xa3], 2, time) : this._say([0xa3], 0));
        if (!c.early.length) await this.clock.sleep(SHORT); // antwortet nicht auf die Nachfrage, dann nicht drängeln
      }
    }

    // Antwort auf A3
    _present(expect, time) {
      Object.assign(this.channel, { heard: this.clock.now(), asks: true });
      return this._say(PARAMS_ANSWER, expect, time);
    }

    // Sendet eine Anfrage, bis sie angenommen ist. Kommt sie doppelt an, erkennt das Steuergerät es an der Nummer.
    // count: So viele Nachrichten kommen, wenn das schon bekannt ist.
    async _submit(payload, count = 0) {
      const c = this.channel;
      await this._drain();
      const seq = c.send;
      const next = c.send = (seq + 1) & 15;
      for (let i = 0; ; i++) {
        const frames = await this._say([0x10 | seq, 0, payload.length, ...payload], c.single || !this.patient ? 2 : count); // 2: Bestätigung und eine Nachricht
        const has = (...ops) => frames.some((f) => ops.includes(f.data[0]));
        if (has(0xb0 | next, 0x90 | next, 0xa8)) return frames;
        if (has(0x90 | seq)) { // nicht angenommen, das Steuergerät ist noch mit der vorigen Anfrage beschäftigt
          if (i > 7) throw new ChannelError('Das Steuergerät ist noch beschäftigt.');
          c.early = frames;
          await this._drain();
          await this.clock.sleep(SHORT);
        } else if (!(this.patient && c.single) || frames.some(isData) || i > 1) return frames;
      }
    }

    async _exchange(payload) {
      const c = this.channel;
      const key = hex([c.address, ...payload]);
      const frames = await this._submit(payload, this.sizes.get(key));
      this.sizes.delete(key);
      let message = await this._receive(frames);
      // Kam die Antwort vollständig und ohne Fremdes an, hört der Adapter beim nächsten Mal gleich nach der letzten Nachricht auf.
      const ops = new Set(frames.map((f) => f.data[0]));
      const whole = frames.length > 1 && frames[0].data[0] >> 4 === 0xb && frames.slice(1).every(isData) && ops.size === frames.length;
      if (payload[0] === 0x21 && !c.single && whole && frames.length < 10 && !c.early.length) this.sizes.set(key, frames.length);
      for (let i = 0; i < 20; i++) {
        if (message[0] === payload[0] + 0x40) return this._rest(message);
        if (message[0] === 0x7f && message[2] !== 0x78) throw new RefusedError(message[2]);
        message = await this._receive([]); // 78: Antwort kommt noch
      }
      throw new ChannelError('Das Steuergerät hat nicht rechtzeitig geantwortet.');
    }

    // Holt angekündigte weitere Nachrichten ab, zum Beispiel von Teilgeräten wie dem Wischermotor am Bordnetz.
    // Sie stehen dann in more. Kommt trotz Ankündigung nichts, bleibt es bei dem, was da ist.
    async _rest(first) {
      const answer = Object.assign(first.slice(1), { more: [] });
      let m = first;
      for (let i = 0; i < 16 && m && (m.follows || m[0] === 0x7f); i++) {
        m = await this._receive([], this.patient ? 1 : 5);
        if (m && m[0] === first[0]) answer.more.push(m.slice(1));
      }
      answer.missing = !m;
      return answer;
    }

    async _request(address, payload, session) {
      if (!isRead(payload)) throw new Error('Diese App liest nur, der Befehl ist gesperrt.');
      for (let attempt = 0; ; attempt++) {
        try {
          await this._refresh();
          await this._open(address, 3, payload[0] === 0x21);
          if (session && !this.channel.session) {
            await this._exchange([0x10, 0x89]);
            this.channel.session = true;
          }
          return await this._exchange(payload);
        } catch (e) {
          if (!(e instanceof ChannelError) || this.elm.closed || e.kind === 'silent') throw e;
          if (attempt === (e.kind === 'adapter' ? 1 : 2)) throw e; // jeder Hänger kostet mehrere Sekunden
          if (this.channel) this.careful.add(address);
          await this._close();
        }
      }
    }

    // Manche Geräte antworten erst in einer Diagnosesitzung. Die endet mit dem Kanal von selbst.
    async _read(address, payload) {
      if (payload[0] !== 0x21) this.elm.unsettled(); // nur Messwerte werden im Protokoll gekürzt
      const open = this.channel && this.channel.address === address && this.channel.session;
      try {
        return await this._request(address, payload, open);
      } catch (e) {
        if (!(e instanceof RefusedError) || open) throw e;
        try {
          return await this._request(address, payload, true);
        } catch (second) {
          throw second instanceof RefusedError ? e : second;
        }
      }
    }

    // ---------- Für die Oberfläche ----------

    // Probiert die Wege durch, bis ein Steuergerät antwortet. Sonst sagt kind am Fehler, woran es lag,
    // und hung, ob sich der Adapter dabei irgendwann aufgehängt hat.
    start(onStep = () => {}) {
      return this._exclusive(async () => {
        let problem = new ChannelError('Dieser Adapter kann das VW-Protokoll nicht.', 'adapter');
        let hung = false; // beim vorigen Weg hängen geblieben
        let everHung = false;
        await this._refresh();
        const ways = waysFor(this.elm);
        for (const [i, way] of ways.entries()) {
          if (way.plain ? !everHung && !['adapter', 'bus'].includes(problem.kind) : !way.count && !hung) continue;
          hung = false;
          if (i) this.dirty = true;
          onStep(i ? `Anderer Weg wird probiert, ${i + 1} von ${ways.length} …` : 'Steuergeräte werden angesprochen …');
          this.elm.note(`Weg ${i + 1}: ${way.name}`);
          try {
            if (!(await this._configure(way))) continue;
            for (const address of [GATEWAY, 0x01]) {
              try {
                await this._open(address);
                await this._close();
                return;
              } catch (e) {
                if (!(e instanceof ChannelError) || e.kind === 'adapter' || e.kind === 'bus') throw e;
                problem = this._further(problem, e);
              }
            }
          } catch (e) {
            if (!(e instanceof ChannelError) || this.elm.closed) throw e;
            hung = this.dirty;
            everHung = everHung || hung;
            problem = this._further(problem, e);
          }
        }
        problem.hung = everHung;
        if (problem.kind === 'silent') problem.message = 'Kein Steuergerät antwortet über das VW-Protokoll. Ist die Zündung an?';
        this.dirty = true;
        throw problem;
      });
    }

    _further(a, b) { return PROGRESS.indexOf(b.kind) >= PROGRESS.indexOf(a.kind) ? b : a; }

    // Liefert null, wenn stopped() die Suche beendet hat.
    modules(onStep = () => {}, stopped = () => false) {
      return this._exclusive(async () => {
        onStep('Verbaute Steuergeräte werden abgefragt …');
        let list = [];
        try {
          list = parseModuleList((await this._read(GATEWAY, [0x1a, 0x9f])).slice(1));
        } catch (e) {
          if (this.elm.closed || !(e instanceof ChannelError || e instanceof RefusedError)) throw e;
        }
        await this._close();
        if (list.length) {
          if (!list.some((m) => m.address === GATEWAY)) list.push({ number: 0x19, address: GATEWAY, status: null });
          return this._mark(list.sort((a, b) => a.number - b.number));
        }
        // Ohne Liste jede Adresse anklopfen. Die VCDS-Nummer ist dann nur bei diesen bekannt.
        const known = { 0x01: 0x01, 0x02: 0x02, 0x03: 0x03, 0x1f: 0x19 };
        let broken = 0;
        for (let address = 1; address < 0x80; address++) {
          if (stopped()) return null;
          if (this.locked.has(address)) continue;
          onStep(`Steuergeräte werden gesucht, ${Math.round((address / 0x7f) * 100)} %`);
          try {
            await this._open(address, 1);
            await this._close();
          } catch (e) {
            if (this.elm.closed || !(e instanceof ChannelError)) throw e;
            // Der Datenbus ist weg, etwa weil die Zündung aus ist. Das sagt nichts über dieses Steuergerät.
            if (e.kind === 'bus') {
              if (++broken > 2) throw e;
              address--;
              continue;
            }
            broken = 0;
            if (e.kind === 'silent') continue;
          }
          broken = 0;
          list.push({ number: known[address] || null, address, status: null });
        }
        return this._mark(list.length ? list.concat(LOCKED.map((m) => ({ ...m, status: null }))) : list);
      });
    }

    _isLocked(module) { return this.locked.has(module.address) || LOCKED.some((m) => m.number === module.number); }

    // Nennt das Gateway für Bremsen oder Airbag eine andere Adresse als üblich, ist auch diese gesperrt.
    _mark(list) {
      for (const m of list) if (this._isLocked(m)) this.locked.add(m.address);
      return list.map((m) => ({ ...m, blocked: this._isLocked(m) }));
    }

    readModule(module) {
      return this._exclusive(async () => {
        if (this._isLocked(module)) return { part: '', component: '', codes: null, error: LOCKED_TEXT, blocked: true };
        const result = { part: '', component: '', codes: null, error: null };
        const attempt = async (work) => {
          try {
            return await work();
          } catch (e) {
            if (this.elm.closed || !(e instanceof ChannelError || e instanceof RefusedError)) throw e;
            return e;
          }
        };
        const ident = await attempt(() => this._read(module.address, [0x1a, 0x9b]));
        if (Array.isArray(ident)) Object.assign(result, parseIdent(ident.slice(1)));
        let codes = ident;
        if (!(ident instanceof ChannelError)) {
          codes = await attempt(() => this._read(module.address, [0x18, 0x02, 0xff, 0x00]));
          if (codes instanceof RefusedError) codes = await attempt(() => this._read(module.address, [0x18, 0x00, 0xff, 0x00]));
        }
        if (Array.isArray(codes)) {
          result.codes = parseCodes(codes);
          if (!result.codes) result.error = 'Die Fehlerliste kam unvollständig an.';
        } else {
          result.error = codes.message;
        }
        await this._close();
        return result;
      });
    }

    readBlock(module, number) {
      return this._exclusive(async () => {
        if (this._isLocked(module)) throw new Error(LOCKED_TEXT);
        let d;
        try { d = (await this._read(module.address, [0x21, number])).slice(1); } catch (e) {
          this.elm.unsettled();
          throw e;
        }
        this.elm.settled();
        const fields = [];
        for (let i = 0; i + 2 < d.length; i += 3) fields.push({ id: d[i], a: d[i + 1], b: d[i + 2] });
        return fields;
      });
    }

    release() {
      return this._exclusive(() => {
        this.elm.unsettled();
        return this._close();
      });
    }
  }

  // ---------- Motorsteuergerät über die K-Leitung ----------

  // Für Adapter, die das VW-Protokoll auf dem CAN-Bus nicht schaffen. Der Dieselmotor hängt zusätzlich an der
  // älteren K-Leitung und versteht dort dieselben KWP2000-Abfragen. Er meldet sich als Gerät 10, wir sind F1.
  // Adressen und Startarten: https://github.com/gmenounos/kw1281test/pull/199
  const ENGINE = { number: 0x01, address: 0x01 };
  const LINE_ID = 0x10;
  const LINE_WAYS = [
    { name: 'laufende OBD-Verbindung' },
    { name: 'schneller Start an Adresse 10', protocol: '5', init: 'ATFI' },
    { name: 'langsamer Start an Adresse 01', protocol: '4', address: 'ATIIA01', init: 'ATSI' },
  ];

  // Zeilen mit falscher Länge oder Prüfsumme fallen weg, damit nie halbe Daten angezeigt werden.
  function parseLine(reply) {
    const out = [];
    for (const l of reply.split(/[\r\n]+/)) {
      const line = l.replace(/[\s\0]/g, '');
      if (!/^([0-9A-F]{2}){5,}$/.test(line)) continue;
      const b = line.match(/../g).map((x) => parseInt(x, 16));
      if (b[1] !== 0xf1 || b[2] !== LINE_ID) continue;
      const short = b[0] & 0x3f;
      const start = short ? 3 : 4; // lange Nachrichten haben ein eigenes Längenbyte
      const sum = b.slice(0, -1).reduce((s, x) => s + x, 0) & 255;
      if (b.length === start + (short || b[3]) + 1 && sum === b[b.length - 1]) out.push(b.slice(start, -1));
    }
    return out;
  }

  class EngineLine extends VwBus {
    constructor(elm, clock) {
      super(elm, clock);
      this.link = 'KWP2000 über die K-Leitung, nur Motor';
      this.engineOnly = true;
      this.way = LINE_WAYS[0];
    }

    async _connectLine(way) {
      const { elm } = this;
      this.channel = null;
      if (this.dirty) await elm.reset();
      this.dirty = false;
      if (!way.init && !['4', '5'].includes(elm.online) && (await elm._probe('4')) !== 'ok' && (await elm._probe('5')) !== 'ok') {
        throw new ChannelError('Der Motor antwortet nicht. Ist die Zündung an?', 'silent');
      }
      await this._at('ATAL'); // sonst sind Antworten auf 7 Byte begrenzt
      await this._at('ATST64');
      if (!(await this._at('ATSH8110F1'))) throw new ChannelError('Der Adapter versteht einen nötigen Befehl nicht.', 'adapter');
      await this._at('ATWM8110F13E'); // hält die Verbindung wach, solange nichts gelesen wird
      if (way.init) {
        await elm.quiet();
        await this._at('ATSP' + way.protocol);
        if (way.address) await this._at(way.address);
        const reply = await this._command(way.init, 15000);
        if (!reply.includes('OK') || /ERROR|\?/.test(reply)) throw new ChannelError('Der Motor nimmt auf diesem Weg keine Verbindung an.', 'silent');
        elm.online = way.protocol;
      }
      this.channel = { address: ENGINE.address, session: false };
    }

    async _exchange(payload) {
      const [service, id] = payload;
      for (let i = 0; i < 5; i++) {
        const reply = await this._command(hex(payload), 6000);
        const messages = parseLine(reply);
        const answer = messages.find((m) => m[0] === service + 0x40 && (service === 0x18 || m[1] === id));
        if (answer) return answer.slice(1);
        const refusals = messages.filter((m) => m[0] === 0x7f && m[1] === service);
        const final = refusals.find((m) => m[2] !== 0x78);
        if (final) throw new RefusedError(final[2]);
        if (reply.includes('?')) throw new ChannelError('Der Adapter versteht einen nötigen Befehl nicht.', 'adapter');
        if (!refusals.length) throw new ChannelError('Der Motor hat nicht lesbar geantwortet.', /ERROR/.test(reply) ? 'bus' : 'silent');
        await this.clock.sleep(300); // 78: Antwort dauert noch
      }
      throw new ChannelError('Das Steuergerät hat nicht rechtzeitig geantwortet.');
    }

    async _request(address, payload, session) {
      if (!isRead(payload)) throw new Error('Diese App liest nur, der Befehl ist gesperrt.');
      for (let attempt = 0; ; attempt++) {
        try {
          await this._refresh();
          if (!this.channel) await this._connectLine(this.way);
          if (session && !this.channel.session) {
            await this._exchange([0x10, 0x89]);
            this.channel.session = true;
          }
          return await this._exchange(payload);
        } catch (e) {
          if (!(e instanceof ChannelError) || this.elm.closed || attempt === 2) throw e;
          if (!attempt) continue; // erst nur noch einmal fragen, dann neu verbinden
          this.channel = null;
          this.dirty = true;
        }
      }
    }

    // Messwerte oder Fehlerspeicher, eines davon muss antworten, notfalls in einer Diagnosesitzung.
    async _usable() {
      let problem;
      for (const session of [false, true]) {
        if (session) {
          if (!(problem instanceof RefusedError)) break;
          await this._exchange([0x10, 0x89]);
          this.channel.session = true;
        }
        for (const payload of [[0x21, 0x01], [0x18, 0x02, 0xff, 0x00]]) {
          try {
            await this._exchange(payload);
            return;
          } catch (e) {
            if (!(e instanceof RefusedError) && e.kind !== 'silent') throw e;
            if (!(problem instanceof RefusedError)) problem = e;
          }
        }
      }
      throw problem;
    }

    start(onStep = () => {}) {
      return this._exclusive(async () => {
        let problem;
        for (const [i, way] of LINE_WAYS.entries()) {
          onStep(i ? `Motor: anderer Weg wird probiert, ${i + 1} von ${LINE_WAYS.length} …` : 'Motor wird angesprochen …');
          this.elm.note(`Motor, Weg ${i + 1}: ${way.name}`);
          try {
            if (i) this.dirty = true;
            await this._connectLine(way);
            await this._usable();
            this.way = way;
            return;
          } catch (e) {
            if (!(e instanceof ChannelError || e instanceof RefusedError) || this.elm.closed) throw e;
            problem = e;
          }
        }
        this.channel = null;
        this.dirty = true;
        throw problem;
      });
    }

    async modules() { return [{ ...ENGINE }]; }

    // Die Verbindung bleibt offen, der Adapter hält sie selbst wach.
    async _close() { /* nichts zu tun */ }
  }

  root.VW = { VwBus, EngineLine, isRead, parseIdent, parseCodes, parseModuleList };
})(window);
