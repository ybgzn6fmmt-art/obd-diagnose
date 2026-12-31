// Oberfläche des Bereichs „Codieren“: liest die Codierungen, zeigt je Funktion den Zustand und was sich ändern würde.
// Ändern kann man hier nur die beiden Korrekturen (RELEASED in coding.js). Für alles andere gibt es absichtlich keinen Knopf.
(function (root) {
  'use strict';

  const STATES = { an: 'An', aus: 'Aus', teilweise: 'Teilweise an' };

  // env verbindet die Ansicht mit app.js:
  //   session()  → { bus, demo, scanning }, bus ist null ohne Verbindung
  //   exclusive(fn), getModules(bus, onStep, stopped), moduleName(module), copyText(text, button), errorText(e)
  root.CODINGVIEW = function (env) {
    const { LIST, CHANCES, TOPICS, look, place } = root.CODINGFUNCTIONS;
    const { fixState, formatBackup, unfinished, CodingBus } = root.CODING;
    const wanted = root.CODINGDATA.modules.map((m) => m.number);
    const FIXES = root.CODINGDATA.fixes.map((f) => ({ ...f, ...root.CODING.RELEASED.find((r) => r.id === f.id) }));
    const $ = (id) => document.getElementById(id);

    let readings = new Map(); // bleibt nach dem Trennen sichtbar, bis neu verbunden wird
    let taken = null; // { date, demo }
    let job = null; // Lesen oder Korrigieren, immer nur eines. Beim Korrigieren: { f, started, fixed, wrote, stop }
    let problem = '';
    let connection = 0; // zählt mit, damit Verspätetes nicht beim nächsten Auto landet

    // Meldungen je Korrektur. stale: erst neu lesen, dann wieder schreiben.
    // open: Es ist unklar oder falsch, was im Steuergerät steht: { state, text, backup, copy }. Bleibt am Auto über das Trennen hinaus.
    const quiet = () => ({ message: '', problem: '', note: '', stale: false });
    const blank = () => Object.fromEntries(FIXES.map((f) => [f.id, { ...quiet(), open: null }]));
    const notes = { car: blank(), demo: blank() };
    const noteOf = (f) => notes[env.session().demo ? 'demo' : 'car'][f.id];
    // Beim letzten Mal ging die Seite zu, während geschrieben wurde. Dazu warnt beim Öffnen schon extras.js.
    for (const kept of unfinished()) {
      const f = FIXES.find((x) => x.number === kept.number);
      if (f) notes.car[f.id].open = { state: 'unknown', text: 'Die App wurde geschlossen, während sie hier etwas geschrieben hat.', backup: kept, copy: formatBackup(kept) };
    }

    function el(tag, text, cls) {
      const e = document.createElement(tag);
      if (text != null) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    }
    const box = (tag, cls, ...content) => { const e = el(tag, null, cls); e.append(...content); return e; };

    function button(text, onclick, cls = '') {
      const b = el('button', text, ('wide ' + cls).trim());
      b.onclick = onclick;
      return b;
    }

    const step = (text) => { $('coding-status').textContent = text; };
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const readable = (c) => !!c && c.kind !== 'none';
    const WAIT = 'Die Steuergeräte werden gerade ausgelesen. Danach geht es hier weiter.';

    // ---------- Lesen ----------

    async function read() {
      const { bus, demo, scanning } = env.session();
      if (!bus || bus.engineOnly || job) return;
      const current = {};
      job = current;
      problem = '';
      const active = () => job === current && env.session().bus === bus;
      const say = (text) => { if (active()) step(text); };
      buttons();
      say(scanning ? WAIT : 'Steuergeräte werden gesucht …');
      const fresh = new Map();
      try {
        await env.exclusive(async () => {
          if (!active()) return;
          const found = (await env.getModules(bus, say)).filter((m) => wanted.includes(m.number));
          const coder = new CodingBus(bus);
          for (let i = 0; i < found.length && active(); i++) {
            say(`${env.moduleName(found[i])} wird gelesen, ${i + 1} von ${found.length}`);
            let c;
            try {
              c = await coder.read(found[i]);
            } catch (e) {
              c = { number: found[i].number, kind: 'none', text: '', bytes: [], part: '', component: '', error: env.errorText(e) };
            }
            fresh.set(found[i].number, { ...c, date: new Date() });
          }
          if (active() && !fresh.size) problem = 'Es hat kein passendes Steuergerät geantwortet. Ist die Zündung an?';
        });
      } catch (e) {
        problem = env.errorText(e);
      }
      if (!active()) return; // getrennt oder neu verbunden: halb Gelesenes zählt nicht
      job = null;
      if (fresh.size) {
        readings = fresh;
        taken = { date: new Date(), demo };
        FIXES.forEach(settle);
      }
      draw();
    }

    function backup() {
      return [
        ...(taken.demo ? ['DEMO, alle Werte sind erfunden\n'] : []),
        ...[...readings.values()].filter(readable).map((c) => formatBackup(c, c.date)),
      ].join('\n');
    }

    // ---------- Korrekturen: Gerüst ----------

    const run = { title: el('h3'), step: el('p', null, 'step'), hint: el('p', 'Lass die Zündung an und die App offen.', 'soft'), note: el('p', null, 'soft'), stop: button('Abbrechen', cancel, 'danger') };
    run.step.setAttribute('role', 'status');
    const panel = Object.assign(box('div', 'note', ...Object.values(run)), { id: 'coding-run', hidden: true });
    const cards = box('div', 'fn-group');
    const dialog = Object.assign(el('dialog'), { id: 'coding-ask' });
    $('coding-fixes').replaceChildren(el('h3', 'Korrekturen'), el('p', 'Beides ist freiwillig und nur dafür da, dass der Fehlercode wegbleibt. Funktioniert alles, musst du hier nichts tun. Mach nie beides auf einmal.'), panel, cards, dialog);

    // Liefert true nur nach dem Tippen auf den bestätigenden Knopf.
    function ask(title, texts, yes) {
      if (dialog.open) return Promise.resolve(false);
      return new Promise((resolve) => {
        const answer = (value) => () => { dialog.close(); resolve(value); };
        dialog.replaceChildren(el('h2', title), ...texts.map((t) => el('p', t)), button(yes, answer(true), 'danger'), Object.assign(button('Abbrechen', answer(false)), { autofocus: true }));
        // Auch von außen geschlossen heißt Nein. Der Browser meldet das Schließen verspätet, dann kann schon die nächste Frage offen sein.
        dialog.onclose = () => { if (!dialog.open) resolve(false); };
        dialog.showModal();
      });
    }
    const closeAsk = () => { if (dialog.open) dialog.close(); };

    // ---------- Korrekturen: Ablauf ----------

    const NOTHING = 'Abgebrochen. Es wurde nichts geändert.';
    const DIFFERENT = 'Es steht etwas anderes im Steuergerät als gewollt. Stelle die Sicherung wieder her.';
    const SEND_LOG = 'Kopiere unter „Adapter“ das Protokoll und schick es, dann lässt sich der Grund suchen.';
    const HINTS = {
      unknown: 'Verbinde dich neu, wenn die Verbindung weg ist, und lies dann zuerst die Einstellungen neu. Vorher schreibt die App hier nichts mehr.',
      different: 'Die Sicherung enthält, was vor der Änderung im Steuergerät stand.',
    };

    // Ein Schreibvorgang. work(coder, module, current, say) schreibt, done(Ergebnis) liefert den Text danach.
    async function start(f, title, work, done) {
      const { bus, demo, scanning } = env.session();
      if (!bus || bus.engineOnly || job) return;
      const current = { f, started: false, fixed: false, wrote: false, stop: false };
      const s = noteOf(f);
      const before = readings.get(f.number);
      const mine = connection;
      const say = (text) => { if (job === current && !current.stop) run.step.textContent = text; };
      job = current;
      Object.assign(s, quiet());
      run.title.textContent = title;
      run.step.textContent = run.note.textContent = '';
      run.stop.hidden = run.stop.disabled = false;
      draw();
      say(scanning ? WAIT : 'Wird vorbereitet …');
      panel.scrollIntoView({ block: 'center' });
      try {
        await env.exclusive(async () => {
          if (job !== current || env.session().bus !== bus) return;
          current.started = true;
          const engine = demo ? new root.WORKSHOP.WorkBus(bus) : null;
          if (engine) {
            engine.demoEngine('off');
            s.note = run.note.textContent = 'In der Demo hat die App dafür kurz den Motor ausgeschaltet.';
          }
          try {
            const module = (await env.getModules(bus, say, () => current.stop)).find((m) => m.number === f.number && m.address === f.address);
            if (!module && !current.stop) throw new Error(`${env.moduleName(f)} hat sich nicht gemeldet. Ist die Zündung an?`);
            const result = current.stop ? { stopped: true } : await work(coderFor(bus, demo), module, current, say);
            if (mine !== connection) return;
            if (result.after) readings.set(f.number, { ...result.after, date: new Date() });
            if (!result.stopped) s.open = null;
            s.message = result.stopped ? NOTHING : done(result);
          } finally {
            if (engine) engine.demoEngine('normal');
          }
        });
      } catch (e) {
        failed(e, { f, s, before, current, late: mine !== connection });
      }
      const visible = job === current && !$('view-coding').hidden;
      if (job === current) job = null;
      if (job) return;
      draw();
      if (visible) cards.querySelector(`[data-id="${f.id}"]`).scrollIntoView({ block: 'start' });
    }

    // Die Sicherungen der Demo gehören nicht zu denen vom Auto, die Teilenummern sind dieselben.
    function coderFor(bus, demo) {
      let kept = '';
      return new CodingBus(bus, demo ? { store: { load: () => kept, save: (all) => { kept = all; } } } : {});
    }

    function failed(e, { f, s, before, current, late }) {
      const text = env.errorText(e);
      // Ohne Angabe gilt: Ab dem ersten Schreiben ist es unklar.
      const state = e.state || (current.wrote ? 'unknown' : 'nothing');
      if (state === 'nothing') {
        if (late) return;
        if (current.stop && !current.wrote) s.message = NOTHING;
        // Mit Sicherung heißt: Es wurde geschrieben, das Steuergerät hat es aber nicht angenommen.
        else Object.assign(s, { problem: !e.backup ? text : [text, current.fixed ? '' : 'Das war erst der Probelauf.', SEND_LOG].filter(Boolean).join(' '), stale: true });
        return;
      }
      // Scheitert das Wiederherstellen, bleibt die erste Sicherung die richtige.
      const old = s.open ? s.open.backup : e.backup || before;
      s.open = { state, text, backup: old, copy: s.open ? s.open.copy : formatBackup(old) };
      if (!late) readings.set(f.number, e.after ? { ...e.after, date: new Date() } : { ...before, kind: 'none', bytes: [], text: '', error: 'Unklar, was gerade gespeichert ist. Lies die Einstellungen neu.' });
      if ($('view-coding').hidden) alarm(f, s.open);
    }

    // Diese Ansicht ist zu, meist weil die Verbindung weg ist. Die Meldung muss trotzdem zu sehen sein.
    function alarm(f, open) {
      const d = box('dialog', '', el('h2', f.title), el('p', open.text), el('p', HINTS[open.state]), el('p', 'Du findest das unter „Extras“, „Codieren“ wieder.'), button('Verstanden', () => d.close()));
      d.dataset.keep = ''; // app.js schließt sonst beim Trennen alle Fenster
      d.onclose = () => d.remove();
      document.body.append(d);
      d.showModal();
    }

    // Neu gelesen: Weicht höchstens die eine Einstellung von der Sicherung ab, ist wieder klar, was gespeichert ist.
    function settle(f) {
      const s = noteOf(f);
      const c = readings.get(f.number);
      if (!readable(c)) return;
      Object.assign(s, quiet());
      if (!s.open || s.open.backup.part !== c.part) return;
      const old = s.open.backup.bytes;
      const fine = old.length === c.bytes.length && old.every((b, i) => ((b ^ c.bytes[i]) & ~(i === f.byte ? 1 << f.bit : 0)) === 0);
      if (fine) {
        s.open = null;
        s.message = `Neu gelesen: ${fixState(f.id, c).on ? 'Angemeldet.' : `Abgemeldet. ${f.next}`}`;
      } else Object.assign(s.open, { state: 'different', text: DIFFERENT });
    }

    const CAR = 'Vorher: Zündung an, Motor aus, am besten ein Ladegerät anschließen. Es dauert etwa eine halbe Minute. Lass die App so lange offen.';

    async function change(f, on) {
      const yes = await ask(on ? `${f.subject} wieder anmelden?` : `${f.title}?`, [
        ...(on ? f.on : f.off), on ? 'Du kannst es danach wieder abmelden.' : 'Das lässt sich hier jederzeit zurückstellen.', CAR,
      ], on ? 'Wieder anmelden' : f.title);
      if (!yes) return;
      const word = on ? 'wieder angemeldet' : 'abgemeldet';
      const steps = { read: 'Einstellung wird gelesen …', trial: 'Probelauf: Die Einstellung wird unverändert zurückgeschrieben …', change: `${f.subject} wird ${word} …` };
      const order = Object.keys(steps);
      start(f, on ? `${f.subject} wieder anmelden` : f.title, (coder, module, current, say) => coder.fix(module, f.id, on, {
        stopped: () => current.stop,
        onStep: (name) => {
          if (name !== 'read') current.wrote = true;
          if (name === 'change') current.fixed = run.stop.hidden = true; // ab hier läuft es zu Ende
          say(`Schritt ${order.indexOf(name) + 1} von ${order.length}. ${steps[name]}`);
        },
      }), (result) => {
        if (!result.changed) return `Es war schon ${on ? 'angemeldet' : 'abgemeldet'}. Die App hat nichts geändert.`;
        return on ? `Wieder angemeldet und nachgelesen. Es ist wie vorher, auch der Fehler ${f.code} kann wiederkommen.` : `Abgemeldet und nachgelesen. ${f.next}`;
      });
    }

    async function restore(f) {
      const old = noteOf(f).open.backup;
      if (!(await ask('Sicherung wiederherstellen?', ['Die App schreibt zurück, was vor der Änderung im Steuergerät stand.', CAR], 'Sicherung wiederherstellen'))) return;
      start(f, 'Sicherung wiederherstellen', (coder, module, current, say) => {
        const { bus } = coder;
        current.wrote = current.fixed = run.stop.hidden = true;
        say('Die Sicherung wird zurückgeschrieben …');
        bus.elm.unsettled(); // hier zählt jede Zeile im Protokoll
        const result = coder.restore(module, old);
        // Solange darf die Verbindung nicht getrennt werden. fix() merkt sich das selbst, restore() nicht.
        const end = () => { if (bus.working === mine) bus.working = null; };
        const mine = bus.working = result.then(end, end);
        return result;
      }, () => 'Wiederhergestellt und nachgelesen. Es ist alles wie vor der Änderung.');
    }

    // Beendet, was gerade läuft oder wartet. Im letzten Schritt fragt coding.js nur noch einmal nach, unmittelbar bevor
    // es schreibt. Danach läuft es zu Ende, sonst wäre unklar, was im Auto steht.
    function cancel() {
      if (!job || !job.f) return;
      job.stop = true;
      if (job.fixed) return;
      if (job.started) {
        run.step.textContent = 'Wird beendet …';
        run.stop.disabled = true;
        return;
      }
      noteOf(job.f).message = NOTHING;
      job = null;
      draw();
    }

    // ---------- Korrekturen: Anzeigen ----------

    const item = (name, ...content) => box('div', '', el('dt', name), box('dd', '', ...content));
    const link = (name, url) => box('p', '', Object.assign(el('a', name), { href: url, target: '_blank', rel: 'noopener noreferrer' }));

    // Kurz für die Zeile, lang für die Karte
    function fixText(f, open) {
      const { bus } = env.session();
      const c = readings.get(f.number);
      const seen = fixState(f.id, c);
      if (open) return open.state === 'unknown' ? ['Unklar', 'Unklar, was gerade gespeichert ist.'] : ['Falsch', 'Es steht etwas anderes im Steuergerät als gewollt.'];
      if (seen && !seen.fits) return ['Passt nicht', `Passt nicht zu deinem Steuergerät. Freigegeben ist nur ${f.unit}.`];
      if (seen) return seen.on ? ['Angemeldet', 'Angemeldet'] : ['Abgemeldet', 'Abgemeldet'];
      if (c) return ['Unbekannt', c.error];
      if (readings.size) return ['Unbekannt', `${env.moduleName(f)} hat sich nicht gemeldet.`];
      if (!bus) return ['', 'Noch nicht gelesen. Verbinde dich mit dem Auto oder starte die Demo.'];
      return ['', bus.engineOnly ? 'Dein Adapter erreicht nur den Motor.' : 'Noch nicht gelesen. Tippe oben auf „Einstellungen lesen“.'];
    }

    function fixActions(f, s) {
      const { bus } = env.session();
      const seen = fixState(f.id, readings.get(f.number));
      const lines = [[s.open && s.open.text, 'bad'], [s.open && HINTS[s.open.state], ''], [s.problem, 'bad'], [s.message, 'done'], [s.note, 'soft'], [seen && seen.on && seen.blocked && f.blocked, 'warn']];
      const out = lines.filter(([t]) => t).map(([t, cls]) => el('p', t, cls));
      if (bus && !bus.engineOnly) {
        if (s.stale || (s.open && (s.open.state === 'unknown' || !seen))) out.push(button('Einstellungen neu lesen', read, 'main'));
        else if (s.open) out.push(button('Sicherung wiederherstellen', () => restore(f), 'danger'));
        else if (seen && seen.on === false) out.push(button('Wieder anmelden', () => change(f, true)));
        else if (seen && seen.on && !seen.blocked) out.push(button(f.title, () => change(f, false), 'danger'));
      }
      if (s.open) out.push(button('Sicherung kopieren', (e) => env.copyText(s.open.copy, e.currentTarget)));
      return out;
    }

    function fixCard(f, open) {
      const s = noteOf(f);
      const [badge, text] = fixText(f, s.open);
      const lines = (...list) => list.map((t) => el('p', t));
      const row = box('details', 'fn',
        box('summary', '', box('span', 'fn-title', el('b', f.title), el('span', `Fehlercode ${f.code}`, 'soft')), el('span', badge, 'fn-state' + (s.open ? ' bad' : badge === 'Angemeldet' ? ' on' : ''))),
        box('dl', '', item('Wofür', ...lines(f.purpose)), item('Jetzt', ...lines(text)), item('Voraussetzung', ...lines(...f.needs)),
          item('Vorher', ...lines('Zündung an, Motor aus.', 'Batterie mindestens 12,5 V, am besten mit Ladegerät.', 'Lass die App offen, bis sie fertig ist.'))),
        box('div', 'action', ...fixActions(f, s)),
        box('dl', '', item('Risiko', ...lines(f.level, f.risk)), ...(f.info.length ? [item('Gut zu wissen', ...lines(...f.info))] : []), item('Quelle', link(f.sourceName, f.source))));
      row.dataset.id = f.id;
      row.open = open;
      return row;
    }

    // ---------- Anzeigen ----------

    function buttons() {
      const { bus } = env.session();
      $('coding-read').hidden = !bus || !!bus.engineOnly;
      $('coding-read').disabled = !!job;
      $('coding-read').textContent = readings.size ? 'Einstellungen neu lesen' : 'Einstellungen lesen';
      $('coding-copy').hidden = !!job || ![...readings.values()].some(readable);
      for (const b of cards.querySelectorAll('button')) b.disabled = !!job;
    }

    function status() {
      const { bus } = env.session();
      if (problem) return problem;
      if (readings.size) {
        const seen = LIST.map((f) => look(f, readings)).filter((s) => s.state);
        const open = seen.filter((s) => !s.sure).length;
        return `Gelesen am ${taken.date.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}. `
          + `${count(seen.length, 'Einstellung', 'Einstellungen')} von ${LIST.length} erkannt${open ? `, davon ${open} ungeprüft` : ''}.`;
      }
      if (!bus) return 'Verbinde dich mit dem Auto, dann zeigt die App, was jetzt eingestellt ist.';
      if (bus.engineOnly) return 'Dein Adapter erreicht nur den Motor. Die Einstellungen stehen in anderen Steuergeräten.';
      return 'Tippe auf „Einstellungen lesen“, dann zeigt die App, was jetzt eingestellt ist. Dabei wird nichts verändert.';
    }

    const unsure = (s) => el('p', s, 'warn');

    function details(f, seen) {
      const list = el('dl');
      const several = seen.parts.length > 1;
      for (const p of seen.parts) {
        const unit = env.moduleName({ number: p.number });
        const name = several ? `Jetzt, ${unit}` : 'Jetzt';
        if (p.state) list.append(item(name, el('p', STATES[p.state])));
        else if (p.why) list.append(item(name, el('p', p.why)));
        if (p.change) list.append(item(p.change.on ? 'Einschalten' : 'Ausschalten', el('p', p.change.text)));
        else if (p.state) list.append(item('Umschalten', el('p', 'Nichts zu tun, es ist schon richtig eingestellt.')));
      }
      if (f.needs) list.append(item('Voraussetzung', el('p', f.needs)));
      list.append(item('Risiko', el('p', f.risk === 'gering' ? 'Gering' : 'Mittel', f.risk === 'gering' ? '' : 'warn')));
      if (f.note) list.append(item('Gut zu wissen', el('p', f.note)));

      const where = seen.parts.flatMap((p) => {
        const unit = env.moduleName({ number: p.number });
        const spots = p.spot ? [p.spot] : f.spots.filter((s) => s.number === p.number);
        const differ = new Set(spots.map(place)).size > 1;
        const texts = [...new Set(spots.map((s) => `${unit}: ${place(s)}${differ ? ` bei ${s.lengths.join(', ')} Byte` : ''}`))];
        const lines = (texts.length ? texts : [unit]).map((t) => el('p', t));
        if (several && spots.length && !spots.some((s) => s.sure)) lines.push(unsure('Hier ungeprüft: Keine Quelle nennt diese Stelle für genau dieses Steuergerät.'));
        else if (several && !p.spot && spots.length) lines.push(el('p', 'Belegt nur für 1K0 959 701 AC. Ob dein Auto das hat, zeigt das Lesen.', 'soft'));
        return lines;
      });
      if (f.channel) where.push(el('p', `Anpassungskanal ${f.channel}`));
      if (!several && !seen.sure) {
        where.push(unsure(f.spots.some((s) => s.sure) ? 'Ungeprüft: Die Quellen beschreiben ein anderes Steuergerät als deines.'
          : 'Ungeprüft: Keine Quelle nennt eine Stelle für genau dieses Steuergerät.'));
      } else if (!several && !seen.state) where.push(el('p', 'Belegt für 3C0 937 049 E und AE. Ob dein Auto eines davon hat, zeigt das Lesen.', 'soft'));
      list.append(item('Stelle', ...where), item('Quellen', ...f.sources.map((s) => link(s.name, s.url))));
      return list;
    }

    function functionRow(f, open) {
      const seen = look(f, readings);
      const row = el('details', null, 'fn');
      row.dataset.id = f.id;
      row.open = open;
      const head = el('summary');
      const title = el('span', null, 'fn-title');
      title.append(el('b', f.name), el('span', CHANCES[f.chance], 'soft'));
      if (!seen.sure) title.append(el('span', 'Ungeprüft', 'warn'));
      const state = seen.state ? STATES[seen.state] : readings.size ? 'Unbekannt' : '';
      head.append(title, el('span', state, 'fn-state' + (seen.state === 'an' ? ' on' : '')));
      row.append(head, details(f, seen));
      return row;
    }

    function unitCard(number) {
      const c = readings.get(number);
      const card = el('article', null, 'module');
      const head = el('div', null, 'head');
      const ok = readable(c);
      head.append(el('h3', env.moduleName({ number })), el('span', !c ? 'Nicht gefunden' : ok ? 'Gelesen' : 'Nicht lesbar', !c || ok ? 'soft' : 'warn'));
      card.append(head);
      if (c) card.append(el('p', [c.part, c.component].filter(Boolean).join(', '), 'soft'));
      if (ok) card.append(el('p', c.text, 'coding-text'));
      else if (c) card.append(el('p', c.error));
      return card;
    }

    function draw() {
      const opened = (list) => new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.id));
      const open = opened($('coding-functions'));
      const openFixes = opened(cards);
      panel.hidden = !job || !job.f;
      cards.replaceChildren(...FIXES.map((f) => fixCard(f, openFixes.has(f.id))));
      buttons();
      if (!job) step(status());
      $('coding-status').classList.toggle('bad', !!problem && !job);
      $('coding-functions').replaceChildren(...TOPICS.flatMap((topic) => {
        const group = el('div', null, 'fn-group');
        group.append(...LIST.filter((f) => f.topic === topic).map((f) => functionRow(f, open.has(f.id))));
        return [el('h3', topic), group];
      }));
      $('coding-units-title').hidden = !readings.size;
      $('coding-units').replaceChildren(...(readings.size ? wanted.map(unitCard) : []));
      $('coding-never').replaceChildren(...root.CODINGDATA.never.map((text) => el('li', text)));
    }

    $('coding-read').onclick = read;
    $('coding-copy').onclick = (e) => env.copyText(backup(), e.currentTarget);

    // ---------- Von außen ----------

    // Andere Ansicht geöffnet. Lesen läuft weiter, eine Korrektur endet, solange sie noch nichts geändert hat.
    function leave() {
      closeAsk();
      cancel();
    }

    // Verbindung weg: Ein laufendes Lesen zählt nicht, fertig Gelesenes bleibt. Eine laufende Korrektur meldet sich selbst.
    function stop() {
      leave();
      job = null;
    }

    // Nach neuem Verbinden: Das kann ein anderes Auto sein. Was am Auto unklar blieb, bleibt mit seiner Sicherung stehen.
    function reset() {
      stop();
      connection++;
      readings = new Map();
      taken = null;
      problem = '';
      notes.demo = blank();
      for (const s of Object.values(notes.car)) Object.assign(s, quiet());
    }

    // iPhone gesperrt oder App gewechselt
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

    return { draw, reset, stop, leave, read, backup };
  };
})(window);
