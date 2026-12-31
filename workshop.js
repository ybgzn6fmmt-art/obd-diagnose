// Alles, was am Auto etwas verändert oder bewegt, außer dem Codieren: Stellgliedtest, Grundeinstellung,
// Anpassung und Fehlercodes löschen. Service und Stellgliedtest benutzen nur diese Datei und senden selbst nichts.
// Herkunft der Befehle und was daran unsicher ist: SERVICE.md und STELLGLIEDTEST.md.
(function (root) {
  'use strict';

  const { openSession, engineSpeed, sendConfirmed, parseIdent, isRefusal } = root.CODING;

  // Bleibt false, bis das Auslesen am echten Auto sauber geklappt hat und der Nutzer es freigibt.
  // Absichtlich kein Schalter in der Oberfläche.
  const WORK_ENABLED = false;

  // Einzeln freigegeben, auch solange WORK_ENABLED false ist: nur diese Steuergeräte und nur Befehle in dieser Form.
  // clear: vom Nutzer am 31.12.2026 verlangt, nachdem sich alle hier am Auto sauber lesen ließen. Ohne Motor, weil dann
  // die Selbsttests der Abgasanlage von vorn beginnen, und ohne Lenkradelektronik, weil sie zur Lenkung gehört.
  // units: Nummer und Busadresse, wie das Gateway im Golf sie am 31.12.2026 genannt hat. Nur wenn beides passt, geht etwas hinaus.
  const RELEASED = {
    clear: { units: { 0x08: 0x2c, 0x09: 0x20, 0x17: 0x07, 0x19: 0x1f, 0x42: 0x22, 0x46: 0x21, 0x52: 0x23, 0x69: 0x43, 0x76: 0x2d }, shape: /^14FF00$/ },
    // test: nur der Tacho, dort bewegt sich nur etwas hinter Glas. Vereinbart war das für die Zeit, wenn Löschen am Auto
    // geklappt hat, das war am 31.12.2026.
    test: { units: { 0x17: 0x07 }, shape: /^(31B[89A]|32B8)0102$/ },
  };

  // Bremsen, Airbag, Wegfahrsperre und Lenkung kommen in keiner Liste vor, auch nicht zum Löschen.
  const NEVER = [0x03, 0x15, 0x25, 0x44];

  // Erlaubt ist nur, was hier steht. Die Nummern sind die der Werkstatt, wie das Gateway sie nennt.
  const RULES = {
    clear: [0x01, 0x08, 0x09, 0x16, 0x17, 0x19, 0x42, 0x46, 0x52, 0x56, 0x62, 0x69, 0x72, 0x76],
    test: [0x01, 0x08, 0x09, 0x17, 0x42, 0x46, 0x52, 0x56, 0x69, 0x76],
    basic: { 0x01: { 35: 30 }, 0x08: { 1: 60 } }, // Gruppe: längste Laufzeit in Sekunden
    channels: { 0x17: [2, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49] }, // nur lesen
    adapt: { 0x17: { 2: [0] } }, // Kanal: erlaubte Werte zum Speichern
  };

  // Aufbau der erlaubten Befehle. Alles andere wird nicht gesendet, egal wer es aufruft.
  const SHAPES = [
    /^14FF00$/,
    /^31B[89A]0102$/, /^32B80102$/, // Stellgliedtest
    /^31B[89A]00..$/, /^32B800..$/, // Grundeinstellung
    /^31B[8A]0103$/, /^31B90103(..){1,2}$/, /^31BB0103(..){8}$/, /^32B80103$/, // Anpassung
  ];

  const TEST = [0x01, 0x02];
  const ADAPT = [0x01, 0x03];
  const TEST_END = 1195; // Mit dieser Bauteilnummer meldet das Steuergerät das Ende des Stellgliedtests.
  const MIN_VOLTS = 11.5;
  const POLL = 300; // ms zwischen zwei Abfragen. bus._linger() hält dabei die Verbindung zum Steuergerät offen.
  const PATIENCE = 5; // So oft fragt der Stellgliedtest nach, wenn das Steuergerät auf dem offenen Kanal schweigt.
  const HOLD = 30000; // ms ohne Tippen, dann beendet die App den Stellgliedtest von selbst
  const MOST_STEPS = 200;

  // Merker für den Fall, dass die Seite verschwindet, während am Auto etwas läuft. Beim nächsten Öffnen warnt extras.js.
  const MARK = 'obd-vorgang-offen';
  const store = (work) => { try { return work(root.localStorage); } catch (e) { return null; } };
  const leftover = () => store((s) => s.getItem(MARK)) === '1';
  const setLeftover = (on) => store((s) => (on ? s.setItem(MARK, '1') : s.removeItem(MARK)));

  const hex = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');

  // state: 'nothing' nichts verändert, 'unknown' unklar. clean false: Es kann noch etwas laufen.
  class WorkError extends Error {
    constructor(message, more = {}) {
      super(message);
      Object.assign(this, { state: 'nothing', clean: true }, more);
    }
  }

  const NOT_OFFERED = 'Dieses Steuergerät bietet das nicht an.';
  const NOT_NOW = 'Das Steuergerät lässt das gerade nicht zu. Schalte die Zündung aus und wieder an und versuche es noch einmal.';
  const REFUSALS = {
    0x11: NOT_OFFERED, 0x12: NOT_OFFERED, 0x31: NOT_OFFERED, 0x22: NOT_NOW, 0x24: NOT_NOW, 0x80: NOT_NOW,
    0x33: 'Das Steuergerät verlangt dafür eine Anmeldung. Die bietet die App nicht an.',
  };
  const LOST = 'Die Verbindung zum Steuergerät ist abgebrochen. Damit war der Vorgang beendet.';
  const refusalText = (code) => REFUSALS[code] || `Das Steuergerät lehnt ab (Grund ${hex([code])}).`;

  // Satz aus dem Stellgliedtest: Status 03 hi lo FF nennt das Bauteil, 02 Formel a b ist eine Rückmeldung als Messwert.
  // Am Golf 6 ist der Status 03, der Tacho im Golf 5 meldete 09, bevor der erste Schritt das Bauteil einschaltete.
  function parseTest(d) {
    if (d.length < 4) return null;
    if (d[0] === 0x02) return { value: { id: d[1], a: d[2], b: d[3] } };
    return d[1] === 0x03 ? { code: d[2] * 256 + d[3], waits: d[0] === 0x09 } : null;
  }

  // Satz aus der Anpassung: Status, 03, Wert in zwei Byte. 81 noch kein Ergebnis, 82 Ergebnis, 05 gespeichert
  function parseChannel(d) {
    const known = (d[0] === 0x82 || d[0] === 0x05) && d[1] === 0x03 && d.length >= 4;
    return { ready: known, saved: known && d[0] === 0x05, value: known ? d[2] * 256 + d[3] : null };
  }

  function parseFields(d) {
    const fields = [];
    for (let i = 0; i + 2 < d.length; i += 3) fields.push({ id: d[i], a: d[i + 1], b: d[i + 2] });
    return fields;
  }

  class WorkBus {
    constructor(bus, rules = RULES) {
      this.bus = bus;
      this.rules = rules;
      this.released = null; // Form der Befehle, die gerade trotz Sperre hinausdürfen
      this.sent = false; // Ging in diesem Vorgang schon etwas hinaus, das nicht nur liest?
    }

    get _simulated() { return !!root.GolfSim && this.bus.elm.transport instanceof root.GolfSim; }

    // Solange WORK_ENABLED false ist, geht hier nur der Simulator durch, am Auto dazu das aus RELEASED.
    get allowed() { return WORK_ENABLED || this._simulated; }

    // what: Art des Vorgangs, wie in RULES
    permits(what, { number, address }) { return this.allowed || (number != null && !!RELEASED[what] && RELEASED[what].units[number] === address); }

    // Nur in der Demo: Motor 'off', 'idle' (Leerlauf) oder 'normal' (wechselnde Drehzahl). Am echten Auto passiert nichts.
    demoEngine(state) {
      if (this._simulated) Object.assign(this.bus.elm.transport.opt, { running: state !== 'off', idle: state === 'idle' });
    }

    // ---------- Gemeinsamer Rahmen ----------

    // bus.working ist gesetzt, solange etwas läuft. Vorher darf die Verbindung nicht getrennt werden.
    _run(what, module, offered, work) {
      const { bus } = this;
      bus.elm.unsettled(); // hier zählt jede Zeile im Protokoll
      const result = this._guarded(what, module, offered, work);
      // Löschen läuft nicht weiter, und in der Demo gibt es nach dem Neuladen kein Auto mehr.
      const watch = what !== 'clear' && this.permits(what, module) && !this._simulated;
      // Lief beim vorigen Mal vielleicht noch etwas weiter, räumt nur ein wirklich beendeter Vorgang den Merker weg.
      const before = watch && leftover();
      if (watch) setLeftover(true);
      const end = (clean, finished) => {
        if (watch && clean !== false && (!before || finished)) setLeftover(false);
        if (bus.working === mine) bus.working = null;
      };
      const mine = bus.working = result.then((r) => end(r.clean, this.sent), (e) => end(e.clean, false));
      return result;
    }

    _guarded(what, module, offered, work) {
      return this.bus._exclusive(async () => {
        const { bus } = this;
        if (bus.engineOnly) throw new WorkError('Dafür braucht es einen Adapter, der alle Steuergeräte erreicht.');
        if (!this.permits(what, module)) throw new WorkError('Das ist am Auto noch gesperrt.');
        if (!offered || NEVER.includes(module.number)) throw new WorkError('Das bietet die App für dieses Steuergerät nicht an.');
        try {
          this.sent = false;
          this.released = this.allowed ? null : RELEASED[what].shape;
          await this._check();
          await openSession(bus, module.address);
          return await work(module.address);
        } catch (e) {
          if (e instanceof WorkError) throw e;
          if (isRefusal(e)) throw new WorkError(refusalText(e.code), { code: e.code, clean: e.clean !== false });
          const text = bus.elm.closed ? 'Die Verbindung zum Adapter ist abgebrochen.' : e.message;
          if (!this.sent) throw new WorkError(`${text} Es wurde nichts verändert.`);
          throw new WorkError(text, { state: 'unknown', clean: e.clean !== false });
        } finally {
          this.released = null;
          if (!bus.elm.closed) await bus._close();
        }
      });
    }

    async _check() {
      const { bus } = this;
      await bus._refresh();
      await bus._close();
      const volts = await bus.elm.voltage();
      if (volts == null) throw new WorkError('Die Spannung lässt sich nicht messen. Ohne diese Prüfung startet die App nichts.');
      if (volts < MIN_VOLTS) throw new WorkError(`Die Batterie ist mit ${volts.toLocaleString('de-DE')} V zu schwach. Schließe ein Ladegerät an.`);
      const speed = await engineSpeed(bus);
      if (speed === null) throw new WorkError('Die Drehzahl lässt sich nicht lesen. Ohne diese Prüfung startet die App nichts.');
      if (speed > 0) throw new WorkError('Der Motor läuft. Schalte ihn aus und lass die Zündung an.');
      await bus._close();
    }

    // Einziger Weg nach draußen. Wiederholt wird nur, wenn das Steuergerät „beschäftigt“ sagt, dann hat es nichts getan.
    // tries: So oft geht dieselbe Nachricht hinaus, wenn keine Bestätigung kommt. Ausgeführt wird sie trotzdem nur einmal.
    async _ask(payload, tries) {
      const command = hex(payload);
      if (!(this.allowed || (this.released && this.released.test(command))) || !SHAPES.some((s) => s.test(command))) throw new WorkError('Dieser Befehl ist gesperrt.');
      for (let i = 0; ; i++) {
        this.sent = true;
        try {
          return await sendConfirmed(this.bus, payload, tries);
        } catch (e) {
          if (!isRefusal(e) || e.code !== 0x21 || i === 5) throw e;
          await this.bus.clock.sleep(200);
        }
      }
    }

    // Stand abfragen. Das verändert nichts und darf deshalb auf einem frischen Kanal wiederholt werden.
    // Der Tacho am echten Auto hatte die Funktion dann aber beendet und lehnte mit Grund 22 ab.
    async _state(address, id, tries) {
      for (let i = 0; ; i++) {
        try {
          await openSession(this.bus, address);
          return await this._ask([0x31, 0xba, ...id], tries);
        } catch (e) {
          if (isRefusal(e) && this.bus.channel !== this.line) throw new WorkError(LOST, { lost: true });
          if (this.bus.elm.closed || isRefusal(e) || e instanceof WorkError || i === 3) throw e;
          await this._reopen(address);
        }
      }
    }

    // Warten, ohne dass das Steuergerät auflegt. Tut es das doch, merkt es die nächste Abfrage.
    async _pause(ms, room) {
      try {
        if (this.bus.channel) await this.bus._linger(ms, room);
      } catch (e) {
        if (this.bus.elm.closed || typeof e.kind !== 'string') throw e;
      }
    }

    // Nach einer Störung: ab jetzt jede Nachricht einzeln bestätigen lassen
    async _reopen(address) {
      this.bus.careful.add(address);
      await this.bus._close();
    }

    // Startet eine Funktion im Steuergerät und beendet sie immer wieder, auch nach einem Fehler.
    // Dass sie beim Abbruch von selbst endet, ist nirgends belegt.
    async _routine(address, id, body) {
      try {
        await this._ask([0x31, 0xb8, ...id]);
      } catch (e) {
        if (!isRefusal(e) && !(e instanceof WorkError)) e.clean = await this._stop(address, id); // vielleicht doch angelaufen
        throw e;
      }
      this.line = this.bus.channel; // Nur auf diesem Kanal läuft die Funktion sicher.
      let result;
      try {
        result = await body();
      } catch (e) {
        e.clean = await this._stop(address, id);
        throw e;
      }
      const stopped = await this._stop(address, id);
      return { ...result, clean: stopped || result.reason === 'end' };
    }

    async _stop(address, id) {
      const { bus } = this;
      for (let i = 0; i < 3 && !bus.elm.closed; i++) {
        try {
          await openSession(bus, address);
          await this._ask([0x32, 0xb8, ...id]);
          return true;
        } catch (e) {
          if (bus.elm.closed || isRefusal(e)) break;
          await this._reopen(address);
        }
      }
      return false;
    }

    // Für alles, was nach einer Änderung kommt. Eine Ablehnung heißt dann nicht mehr, dass nichts verändert wurde.
    async _after(text, work) {
      try {
        return await work();
      } catch (e) {
        const lost = this.bus.elm.closed ? ' Die Verbindung zum Adapter ist abgebrochen.' : '';
        throw new WorkError(e instanceof WorkError ? e.message : text + lost, { state: 'unknown', clean: e.clean !== false });
      }
    }

    // ---------- Fehlercodes löschen ----------

    // Liest die Codes vorher und nachher. Lassen sie sich vorher nicht lesen, wird nichts gelöscht.
    clearCodes(module) {
      return this._run('clear', module, this.rules.clear.includes(module.number), async (address) => {
        // Manche Steuergeräte kennen nur 18 00, wie beim Auslesen in vw.js
        let partial = false; // eine angekündigte weitere Nachricht kam nicht
        const read = async () => {
          let answer;
          try { answer = await this.bus._read(address, [0x18, 0x02, 0xff, 0x00]); } catch (e) {
            if (!isRefusal(e)) throw e;
            answer = await this.bus._read(address, [0x18, 0x00, 0xff, 0x00]);
          }
          partial = !!answer.missing;
          return root.VW.parseCodes(answer);
        };
        const before = await read();
        if (!before) throw new WorkError('Die Fehlerliste kam unvollständig an. Es wurde nichts gelöscht.');
        if (!before.length) return { before, after: before };
        await openSession(this.bus, address);
        await this._ask([0x14, 0xff, 0x00]);
        const incomplete = 'Das Löschen ist bestätigt, aber die neue Fehlerliste ließ sich nicht lesen.';
        const after = await this._after(incomplete, read);
        if (!after) throw new WorkError(incomplete, { state: 'unknown' });
        return { before, after, partial };
      });
    }

    // ---------- Stellgliedtest ----------

    // control: { next, stop } setzt die Oberfläche. onState({ code, waits, value, steps }) kommt nach jeder Abfrage.
    // waits: Das Steuergerät hat das Bauteil genannt, aber noch nicht eingeschaltet.
    // Ob ein Schritt schon das nächste Bauteil bringt oder erst einschaltet, ist je nach Quelle verschieden. Deshalb
    // zeigt die App immer das Bauteil, das das Steuergerät gerade selbst nennt.
    // Ergebnis: { reason: 'end' | 'stop' | 'time' | 'refused' | 'lost', parts, clean }
    test(module, { control, onState = () => {} }) {
      return this._run('test', module, this.rules.test.includes(module.number), async (address) => control.stop ? { reason: 'stop', parts: [], clean: true } : this._routine(address, TEST, async () => {
        const { clock } = this.bus;
        const parts = [];
        let now = { code: null, waits: false, value: null, steps: 0 };
        let since = clock.now();
        for (;;) {
          let record;
          try {
            record = parseTest((await this._state(address, TEST, PATIENCE)).slice(3));
          } catch (e) {
            if (e.lost) return { reason: 'lost', parts };
            throw e;
          }
          if (record && record.code === TEST_END) return { reason: 'end', parts };
          if (record && record.code != null) {
            if (record.code !== now.code) {
              now = { ...now, code: record.code, value: null };
              parts.push(record.code);
            }
            now = { ...now, waits: record.waits };
          }
          if (record && record.value) now = { ...now, waits: false, value: record.value };
          onState(now);
          if (control.stop) return { reason: 'stop', parts };
          if (clock.now() - since > HOLD || now.steps >= MOST_STEPS) return { reason: 'time', parts };
          if (control.next) {
            control.next = false;
            try {
              await this._ask([0x31, 0xb9, ...TEST], PATIENCE);
            } catch (e) {
              if (isRefusal(e)) return { reason: 'refused', parts };
              if (this.bus.elm.closed || e instanceof WorkError) throw e;
              await this._reopen(address); // Kam der Schritt an? Die nächste Abfrage zeigt, welches Bauteil jetzt dran ist.
            }
            now = { ...now, steps: now.steps + 1 };
            since = clock.now();
            continue;
          }
          await this._pause(POLL);
        }
      }));
    }

    // ---------- Grundeinstellung ----------

    // Läuft höchstens so lange, wie in RULES erlaubt. onState({ fields, left }) kommt nach jeder Abfrage, left in Sekunden.
    // Ergebnis: { reason: 'time' | 'stop', fields, clean }
    basic(module, group, { control, onState = () => {} }) {
      const limit = (this.rules.basic[module.number] || {})[group];
      return this._run('basic', module, !!limit, async (address) => control.stop ? { reason: 'stop', fields: [], clean: true } : this._routine(address, [0x00, group], async () => {
        const { clock } = this.bus;
        const read = async () => parseFields((await this._state(address, [0x00, group])).slice(4)); // davor ein Status, Bedeutung unbekannt
        let fields = await read();
        if (control.stop) return { reason: 'stop', fields };
        const start = clock.now();
        await this._ask([0x31, 0xb9, 0x00, group]);
        for (;;) {
          fields = await read();
          const left = Math.max(0, limit - (clock.now() - start) / 1000);
          onState({ fields, left });
          if (control.stop) return { reason: 'stop', fields };
          if (!left) return { reason: 'time', fields };
          await this._pause(Math.min(POLL, left * 1000), left * 1000);
        }
      }));
    }

    // ---------- Anpassung ----------

    readChannel(module, channel) {
      const offered = (this.rules.channels[module.number] || []).includes(channel);
      return this._run('channels', module, offered, (address) => this._channel(address, channel));
    }

    // Speichert nur Werte aus RULES und liest danach neu. Ergebnis: { changed, before, after, clean }
    writeChannel(module, channel, value) {
      const values = (this.rules.adapt[module.number] || {})[channel] || [];
      return this._run('adapt', module, values.includes(value), async (address) => {
        const ident = parseIdent((await this.bus._read(address, [0x1a, 0x9b])).slice(1));
        if (!ident) throw new WorkError('Das Steuergerät nennt keine Werkstattkennung. Es wurde nichts gespeichert.');
        const pair = [value >> 8, value & 255];
        await openSession(this.bus, address);
        const done = await this._channel(address, channel, async (before) => {
          if (before === value) return { changed: false };
          await this._ask([0x31, 0xb9, ...ADAPT, ...pair]);
          if ((await this._result(address)).value !== value) throw new WorkError('Das Steuergerät übernimmt den Wert nicht. Es wurde nichts gespeichert.');
          await this._ask([0x31, 0xbb, ...ADAPT, ...pair, ...ident.workshop]);
          const unclear = 'Unklar, ob der Wert gespeichert ist.';
          if (!(await this._after(unclear, () => this._result(address, true))).saved) throw new WorkError(unclear, { state: 'unknown' });
          return { changed: true };
        });
        if (!done.changed) return { changed: false, before: done.value, after: done.value, clean: done.clean };
        const check = await this._after('Der Wert ist gespeichert, ließ sich aber nicht nachlesen.', () => this._channel(address, channel));
        if (check.value !== value) throw new WorkError('Beim Nachlesen stand ein anderer Wert im Steuergerät.', { state: 'unknown' });
        return { changed: true, before: done.value, after: check.value, clean: done.clean && check.clean };
      });
    }

    // Nach jedem Kanal wird beendet, sonst lehnt das Steuergerät den nächsten ab.
    async _channel(address, channel, then = async () => ({})) {
      await openSession(this.bus, address);
      return this._routine(address, ADAPT, async () => {
        await this._ask([0x31, 0xb9, ...ADAPT, channel]);
        const { value } = await this._result(address);
        if (value === null) throw new WorkError('Das Steuergerät liefert für diesen Kanal keinen Wert.');
        return { value, ...(await then(value)) };
      });
    }

    async _result(address, saved = false) {
      let result = { ready: false, saved: false, value: null };
      for (let i = 0; i < 20; i++) {
        result = parseChannel((await this._state(address, ADAPT)).slice(3));
        if (saved ? result.saved : result.ready) break;
        await this._pause(100);
      }
      return result;
    }
  }

  root.WORKSHOP = { leftover, setLeftover, WORK_ENABLED, RELEASED, NEVER, RULES, SHAPES, TEST_END, WorkBus, WorkError, parseTest, parseChannel, parseFields };
})(window);
