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
  const FRAME_TIMEOUT = 2500; // eine gesunde Antwort braucht weit unter einer Sekunde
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

  const hex = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');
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

  function parseCodes(d) {
    const codes = [];
    for (let i = 1; i + 2 < d.length && codes.length < d[0]; i += 3) codes.push({ code: d[i] * 256 + d[i + 1], status: d[i + 2] });
    return codes.length === d[0] ? codes : null;
  }

  // Liste des Gateways: Längenbyte (zählt sich mit), dann je vier Byte Nummer, Adresse, unbekannt, Status.
  function parseModuleList(d) {
    const list = d.slice(1, d[0]);
    const found = [];
    for (let i = 0; i + 3 < list.length; i += 4) {
      const [number, address, , status] = list.slice(i, i + 4);
      if (status && address !== 0x13 && number) found.push({ number, address }); // 0x13: Platzhalter, kein Gerät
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
      this.bursts = false; // Steuergerät schickt trotz Bitte um Einzelbestätigung mehrere am Stück
      this.queue = Promise.resolve();
    }

    _exclusive(work) {
      const result = this.queue.then(work);
      this.queue = result.catch(() => {});
      return result;
    }

    // ---------- Rohe CAN-Nachrichten ----------

    async _command(cmd, timeout) {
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
      await this._at('ATST' + WAIT);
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

    async _raw(id, bytes, count) {
      const direct = this.ahead && id === SETUP_ID;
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
        ? `STPXH:${id.toString(16).toUpperCase()},D:${hex(bytes)}${limit && ',R:' + limit}`
        : hex(bytes) + limit, FRAME_TIMEOUT);
      if (reply.includes('?')) {
        if (direct) {
          this.ahead = false;
          return this._raw(id, bytes, count);
        }
        if (count && this.useCount) {
          this.useCount = false;
          this.countRefused = true;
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

    async _open(address, tries = 3) {
      if (this.channel && this.channel.address === address) return;
      await this._close();
      if (this.dirty) await this._configure(this.way);
      let slow = false;
      for (let i = 0; i < tries; i++) {
        const answer = (await this._raw(SETUP_ID, setup(address), 1))[0];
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
        const careful = this.careful.has(address);
        const params = await this._raw(tx, careful ? [0xa0, 1, ...PARAMS.slice(2)] : PARAMS);
        if (params.some((f) => f.data[0] === 0xa1)) {
          // single: Jede Nachricht wird einzeln bestätigt. Der Adapter muss dann nicht auf weitere warten.
          this.channel = { address, tx, send: 0, receive: 0, session: false, single: careful && !this.bursts };
          return;
        }
        slow = this.useCount;
        await this._raw(tx, [0xa8]);
      }
      throw slow
        ? new ChannelError('Der Verbindungsaufbau hat zu lange gedauert.', 'slow')
        : new ChannelError('Das Steuergerät antwortet nicht.', 'silent');
    }

    async _close() {
      const c = this.channel;
      this.channel = null;
      // Nach einer langen Pause ist der Kanal längst zu, und der Adapter wäre dafür nicht mehr eingestellt.
      if (c && !this.elm.closed && !this.elm.napping()) await this._raw(c.tx, [0xa8]).catch(() => {});
    }

    // Sammelt eine vollständige Nachricht ein und bestätigt sie.
    async _receive(frames) {
      const c = this.channel;
      let data = [];
      let length = null;
      let polls = 0;
      let silent = 0;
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
          if (d[0] === 0xa3) { pending.push(...await this._raw(c.tx, PARAMS_ANSWER)); continue; }
          if (kind > 3) continue; // Bestätigungen und Antworten auf Verbindungstests
          const seq = d[0] & 15;
          const wantsAck = kind < 2;
          if (kind === 2 && c.single) {
            this.bursts = true;
            c.single = false;
          }
          const behind = (c.receive - seq) & 15;
          if (behind) {
            if (behind > 8) throw new ChannelError('Ein Teil der Antwort ging verloren.');
            // Wiederholung, weil unsere Bestätigung zu spät kam: noch einmal bestätigen, nicht doppelt zählen.
            if (wantsAck) pending.push(...await this._raw(c.tx, [0xb0 | c.receive], c.single && 1));
            continue;
          }
          c.receive = (c.receive + 1) & 15;
          if (length === null) {
            length = ((d[1] << 8) | d[2]) & 0x7fff;
            data = d.slice(3);
          } else {
            data.push(...d.slice(1));
          }
          if (wantsAck) pending.push(...await this._raw(c.tx, [0xb0 | c.receive], c.single && 1));
          if (kind & 1) {
            if (data.length < length) throw new ChannelError('Ein Teil der Antwort ging verloren.');
            c.early = pending; // die nächste Nachricht kann schon begonnen haben
            return data.slice(0, length);
          }
        }
        if (++polls > POLLS) throw new ChannelError('Das Steuergerät hat nicht rechtzeitig geantwortet.');
        const early = this.sentAt + POLL_EVERY - this.clock.now();
        if (early > 0) await this.clock.sleep(early);
        const heard = await this._raw(c.tx, [0xa3], c.single && 2); // Antwort auf A3 und eine Nachricht
        silent = heard.length ? 0 : silent + 1;
        if (silent > 3) throw new ChannelError('Das Steuergerät antwortet nicht mehr.');
        pending.push(...heard);
      }
    }

    async _exchange(payload) {
      const c = this.channel;
      c.early = [];
      const frame = [0x10 | c.send, 0, payload.length, ...payload];
      c.send = (c.send + 1) & 15;
      let message = await this._receive(await this._raw(c.tx, frame, c.single && 2)); // Bestätigung und eine Nachricht
      for (let i = 0; i < 20; i++) {
        if (message[0] === payload[0] + 0x40) return message.slice(1);
        if (message[0] === 0x7f && message[2] !== 0x78) throw new RefusedError(message[2]);
        message = await this._receive([]); // 78: Antwort kommt noch
      }
      throw new ChannelError('Das Steuergerät hat nicht rechtzeitig geantwortet.');
    }

    async _request(address, payload, session) {
      if (!isRead(payload)) throw new Error('Diese App liest nur, der Befehl ist gesperrt.');
      for (let attempt = 0; ; attempt++) {
        try {
          await this._refresh();
          await this._open(address);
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
          if (!list.some((m) => m.address === GATEWAY)) list.push({ number: 0x19, address: GATEWAY });
          return list.sort((a, b) => a.number - b.number);
        }
        // Ohne Liste jede Adresse anklopfen. Die VCDS-Nummer ist dann nur bei diesen bekannt.
        const known = { 0x01: 0x01, 0x02: 0x02, 0x03: 0x03, 0x1f: 0x19 };
        let broken = 0;
        for (let address = 1; address < 0x80; address++) {
          if (stopped()) return null;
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
          list.push({ number: known[address] || null, address });
        }
        return list;
      });
    }

    readModule(module) {
      return this._exclusive(async () => {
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
