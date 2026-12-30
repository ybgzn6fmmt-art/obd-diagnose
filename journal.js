// Protokoll über alle Verbindungen hinweg. Es liegt im Speicher des Browsers und übersteht Neuladen und Abstürze.
// Nichts davon verlässt das Gerät, bis der Nutzer es selbst kopiert oder teilt.
(function (root) {
  'use strict';

  const PREFIX = 'obd-log:';
  const LINES = 120;   // Zeilen je Paket. Gespeichert wird immer nur das letzte Paket, das geht schnell.
  const HEAD = 12;     // So viele Pakete vom Anfang bleiben immer, dort steht der Verbindungsaufbau,
  const TAIL = 28;     // und so viele vom Ende, dort steht der Fehler. Dazwischen fällt das älteste weg.
  const SECTIONS = 10; // So viele Verbindungen bleiben gespeichert.
  const COPY = 700000; // Zeichen, mehr verträgt die Zwischenablage nicht sicher

  const pad = (n, length = 2) => String(n).padStart(length, '0');
  const clock = (at) => { const d = new Date(at); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };

  function create(storage, { now = Date.now, later = (fn) => setTimeout(fn, 1000) } = {}) {
    const mine = new Map(); // Abschnitte seit dem Öffnen der Seite
    let current = null;
    let waiting = false;

    const guard = (work, otherwise = null) => { try { return work(); } catch (e) { return otherwise; } };
    const keyOf = (id, n) => `${PREFIX}${id}:${pad(n, 5)}`;
    const keys = () => guard(() => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k && k.startsWith(PREFIX)).sort(), []);
    const idOf = (key) => Number(key.split(':')[1]);
    const stored = () => [...new Set(keys().map(idOf))].sort((a, b) => a - b);
    const forget = (id) => { for (const k of keys()) if (idOf(k) === id) guard(() => storage.removeItem(k)); };

    function open(demo, used) {
      const id = Math.max(now(), current ? current.id + 1 : 0);
      current = { id, demo, used, packs: new Map([[0, []]]), last: 0, saved: false };
      mine.set(id, current);
      const extra = [...mine.keys()].slice(0, -SECTIONS);
      for (const old of extra) mine.delete(old);
    }

    function save() {
      const s = current;
      if (!s || s.demo || !s.used) return;
      if (!s.saved) {
        s.saved = true;
        for (const old of stored().filter((id) => id !== s.id).slice(0, -(SECTIONS - 1))) forget(old);
        for (const n of s.packs.keys()) if (n !== s.last) write(s, n);
      }
      write(s, s.last);
    }

    // Ist der Speicher voll, weichen die ältesten Verbindungen.
    function write(s, n) {
      for (;;) {
        try {
          storage.setItem(keyOf(s.id, n), s.packs.get(n).join('\n'));
          return;
        } catch (e) {
          const old = stored().find((id) => id !== s.id);
          if (old === undefined) return; // dann nur im Arbeitsspeicher
          forget(old);
        }
      }
    }

    function drop(s, n) {
      if (n < HEAD || !s.packs.delete(n)) return;
      guard(() => storage.removeItem(keyOf(s.id, n)));
    }

    function add(text, at = now()) {
      const s = current;
      for (const line of String(text).split('\n')) {
        const pack = s.packs.get(s.last);
        pack.push(`${clock(at)} ${line}`);
        if (pack.length < LINES) continue;
        save();
        s.packs.set(++s.last, []);
        drop(s, s.last - TAIL);
      }
      if (waiting) return;
      waiting = true;
      later(() => { waiting = false; save(); });
    }

    // Vor der ersten Verbindung sammelt der Abschnitt schon mit, zum Beispiel, was der Browser kann.
    function begin(title, demo = false) {
      if (current.used || demo) open(demo, true);
      current.used = true;
      add(`===== ${title}`);
    }

    function sectionText(id, packs) {
      const lines = [`########## ${new Date(id).toLocaleString('de-DE')}`];
      let next = 0;
      for (const [n, text] of [...packs].sort((a, b) => a[0] - b[0])) {
        if (n > next) lines.push(`[${(n - next) * LINES} Zeilen aus der Mitte fehlen, dafür war kein Platz]`);
        if (text) lines.push(text);
        next = n + 1;
      }
      return lines.join('\n');
    }

    // Die neueste Verbindung steht oben, damit beim Kürzen nur alte wegfallen.
    function text(demo = false) {
      save();
      const own = (s) => sectionText(s.id, [...s.packs].map(([n, lines]) => [n, lines.join('\n')]));
      if (demo) return own(current);
      const real = new Map(stored().map((id) => [id, () => sectionText(id, keys().filter((k) => idOf(k) === id).map((k) => [Number(k.split(':')[2]), guard(() => storage.getItem(k), '')]))]));
      for (const s of mine.values()) if (!s.demo && (s.used || s === current)) real.set(s.id, () => own(s));
      const out = [];
      let size = 0;
      for (const id of [...real.keys()].sort((a, b) => b - a)) {
        const part = real.get(id)();
        if (out.length && size + part.length > COPY) { out.push('[Ältere Verbindungen fehlen, der Text wäre zu lang]'); break; }
        out.push(part);
        size += part.length;
      }
      return out.join('\n\n');
    }

    // Gibt es ein Protokoll von einer echten Verbindung?
    const has = () => stored().length > 0 || [...mine.values()].some((s) => s.used && !s.demo);

    function clear() {
      for (const id of stored()) forget(id);
      mine.clear();
      open(false, false);
    }

    open(false, false);
    return { add, begin, text, has, clear, save };
  }

  let storage = null;
  try { storage = root.localStorage; } catch (e) { /* gesperrt, dann nur im Arbeitsspeicher */ }
  root.JOURNAL = Object.assign(create(storage || { length: 0, key: () => null, getItem: () => null, removeItem() {}, setItem() { throw new Error('Kein Speicher'); } }), { create, LINES, HEAD, TAIL, SECTIONS });
})(window);
