// Oberfläche des Bereichs „Service“. Lesen geht am Auto. Alles, was etwas verändert, geht nur über WorkBus in workshop.js,
// und solange WorkBus.permits es nicht freigibt, gibt es hier dafür nicht einmal einen Knopf.
(function (root) {
  'use strict';

  // env: wie in codingview.js
  root.SERVICEVIEW = function (env) {
    const S = root.SERVICE;
    const { WorkBus, RULES, RELEASED, NEVER, WORK_ENABLED } = root.WORKSHOP;
    const $ = (id) => document.getElementById(id);
    const RADIO = 0x56; // Nachrüstradio, am Auto hat es nicht geantwortet
    const fresh = () => Object.fromEntries(S.FUNCTIONS.map((f) => [f.id, { message: '', problem: '', note: '', cleared: [] }]));

    let state = fresh(); // Ergebnisse je Funktion, bleiben nach dem Trennen sichtbar, bis neu verbunden wird
    let job = null; // läuft oder wartet gerade: { f, fixed, started, control }
    let alarm = null; // { demo }: Ein Vorgang wurde nicht sauber beendet
    let switched = null; // WorkBus, über den der Motor der Demo umgeschaltet wurde

    function el(tag, text, cls) {
      const e = document.createElement(tag);
      if (text != null) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    }
    const box = (tag, cls, ...content) => { const e = el(tag, null, cls); e.append(...content); return e; };
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    function button(text, onclick, cls = '') {
      const b = el('button', text, ('wide ' + cls).trim());
      b.onclick = onclick;
      return b;
    }

    // ---------- Gerüst ----------

    const intro = box('div', 'note');
    const ALARM = ['Schalte jetzt die Zündung aus', 'Der letzte Vorgang im Bereich Service wurde nicht sauber beendet. Im Auto kann noch etwas laufen.'];
    const warning = box('div', 'note', el('h3', ALARM[0], 'bad'), el('p', ALARM[1]),
      button('Zündung war aus, Hinweis schließen', () => { alarm = null; draw(); }));
    warning.setAttribute('role', 'alert');
    const run = { title: el('h3'), step: el('p'), left: el('p', null, 'left'), bar: el('progress'), hint: el('p', null, 'soft'), demo: el('p', null, 'soft'), stop: button('', cancel, 'danger stop') };
    run.step.setAttribute('role', 'status');
    run.bar.setAttribute('aria-label', 'Fortschritt');
    const panel = box('div', 'note', ...Object.values(run));
    const list = el('div');
    const legend = el('p', '„Ungeprüft“ heißt: Keine Quelle belegt es für genau dein Steuergerät.', 'hint');
    const dialog = el('dialog');
    Object.assign(panel, { id: 'service-run' });
    Object.assign(list, { id: 'service-list' });
    Object.assign(warning, { id: 'service-alarm' });
    Object.assign(dialog, { id: 'service-ask' });
    $('service').replaceChildren(warning, intro, panel, list, legend, dialog);

    // ---------- Ablauf ----------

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

    function demoEngine(worker, engine, s) {
      if (!env.session().demo || !engine) return;
      worker.demoEngine(engine);
      switched = worker;
      s.note = engine === 'idle' ? 'Den Motor der Demo hat die App dafür in den Leerlauf geschaltet.' : 'Den Motor der Demo hat die App dafür ausgeschaltet.';
      run.demo.textContent = s.note;
    }
    function engineNormal() {
      if (switched) switched.demoEngine('normal');
      switched = null;
    }

    // Ist diese Ansicht nicht offen oder schließt sie sich gleich, etwa beim Trennen, kommt die Warnung zusätzlich als Fenster.
    function showAlarm() {
      if (!alarm || alarm.shown) return;
      alarm.shown = true;
      const d = box('dialog', '', el('h2', ALARM[0]), el('p', ALARM[1]), button('Verstanden', () => d.close()));
      d.dataset.keep = ''; // app.js schließt sonst beim Trennen alle Fenster
      d.onclose = () => d.remove();
      document.body.append(d);
      d.showModal();
    }
    function checkClean(result, demo) {
      if (result.clean !== false || alarm) return result;
      alarm = { demo, shown: false };
      if ($('view-service').hidden) showAlarm();
      return result;
    }

    // Ein Vorgang am Bus. engine: Motor der Demo dafür umschalten. fixed: Hat er begonnen, lässt er sich nicht mehr abbrechen.
    async function start(f, { engine, stop = 'Abbrechen', hint = '', fixed = false }, work) {
      const { bus, demo, scanning } = env.session();
      if (!bus || job) return;
      const current = { f, fixed, started: false, control: { stop: false } };
      const s = state[f.id];
      job = current;
      const mine = () => job === current;
      const say = (text) => { if (mine() && !current.control.stop && run.step.textContent !== text) run.step.textContent = text; };
      const progress = (part, left = '') => {
        if (!mine()) return;
        run.bar.value = part;
        if (run.left.textContent !== left) run.left.textContent = left;
        run.left.hidden = !left;
      };
      s.message = s.problem = s.note = '';
      run.title.textContent = f.name;
      run.hint.textContent = hint;
      run.demo.textContent = run.left.textContent = '';
      run.stop.textContent = stop;
      run.stop.disabled = run.stop.hidden = false;
      run.bar.removeAttribute('value');
      run.left.hidden = true;
      say(scanning ? 'Die Steuergeräte werden gerade ausgelesen. Danach geht es hier weiter.' : 'Wird vorbereitet …');
      draw();
      try {
        await env.exclusive(async () => {
          if (!mine() || env.session().bus !== bus) return;
          current.started = true;
          run.stop.hidden = fixed;
          const worker = new WorkBus(bus);
          demoEngine(worker, engine, s);
          await work({ s, bus, demo, worker, control: current.control, say, progress });
        });
      } catch (e) {
        checkClean(e, demo);
        // Wer selbst abbricht, braucht keine Fehlermeldung, außer es ist unklar, was im Auto passiert ist.
        // Was sich nicht abbrechen lässt, nennt immer seinen Grund.
        if (current.control.stop && !fixed && e.state !== 'unknown') s.message = 'Abgebrochen.';
        else s.problem = [env.errorText(e), e.state === 'unknown' ? f.unknown : ''].filter(Boolean).join(' ');
      }
      if (current.left && (mine() || !job)) engineNormal();
      if (!mine() && (job || !current.started)) return;
      const visible = mine() && !$('view-service').hidden;
      job = null;
      draw();
      if (visible) (alarm ? warning : list.querySelector(`[data-id="${f.id}"]`)).scrollIntoView({ block: 'start' });
    }

    // Beendet, was gerade läuft oder wartet. Löschen und Speichern laufen zu Ende, sonst wäre unklar, was im Auto steht.
    function cancel() {
      if (!job) return;
      job.control.stop = true;
      if (!job.started) {
        state[job.f.id].message = 'Abgebrochen.';
        job = null;
        draw();
      } else if (!job.fixed) {
        run.step.textContent = 'Wird beendet …';
        run.stop.disabled = true;
      }
    }

    async function findModule(bus, number, say, control) {
      const module = (await env.getModules(bus, say, () => control.stop)).find((m) => m.number === number);
      if (!module) throw new Error(`${env.moduleName({ number })} hat sich nicht gemeldet. Ist die Zündung an?`);
      return module;
    }

    // ---------- Injektoren ----------

    const checkInjectors = (f) => start(f, { engine: 'idle', hint: 'Lass den Motor im Leerlauf laufen und die App offen.' }, async ({ s, bus, demo, control, say, progress }) => {
      const module = await findModule(bus, S.ENGINE, say, control);
      const result = await S.measure(bus, module, {
        active: () => !control.stop,
        onStep: (done, rounds) => { say(`Messung ${done + 1} von ${rounds}`); progress(done / rounds); },
      });
      if (result) s.result = { ...result, date: new Date(), demo };
      else s.message = 'Abgebrochen.';
    });

    const LEVELS = { ok: 'good', watch: 'warn', bad: 'bad', unknown: 'soft' };

    function injectorBody(f, s) {
      const out = [];
      if (env.session().bus) out.push(button(s.result ? 'Injektoren neu prüfen' : 'Injektoren prüfen', () => checkInjectors(f), 'main'));
      else if (!s.result) out.push(el('p', 'Verbinde dich mit dem Auto oder starte die Demo.'));
      if (!s.result) return out;
      const r = s.result;
      const { level, text } = S.verdict(r);
      return [
        ...out,
        el('p', text, level === 'bad' ? 'bad' : ''),
        el('p', `${S.stamp(r.date)}${r.demo ? ', Demo' : ''}. ${S.conditions(r)}.`, 'soft'),
        box('ul', 'rows', ...r.cylinders.map((c, i) => box('li', '', box('div', 'head', el('b', `Zylinder ${i + 1}`), el('b', S.cylinderWord(r, c), LEVELS[c.level])), ...S.valueLines(c).map((l) => el('p', l, 'soft'))))),
        el('p', S.LIMITS, 'soft'),
        ...S.reasonLines(r.reasons).map((t) => el('p', t, 'warn')),
        el('p', 'Blocknummern und Grenzen stammen von verwandten Motoren, nicht von deinem.', 'warn'),
        button('Ergebnis kopieren', (e) => env.copyText(S.injectorReport(r, r.date, r.demo), e.currentTarget)),
      ];
    }

    // ---------- Fehlercodes ----------

    const findUnits = (f) => start(f, {}, async ({ s, bus, worker, control, say }) => {
      if (bus.engineOnly) throw new Error('Dafür braucht es einen Adapter, der alle Steuergeräte erreicht.');
      const units = (await env.getModules(bus, say, () => control.stop)).filter((m) => RULES.clear.includes(m.number) && worker.permits('clear', m) && !NEVER.includes(m.number) && m.number !== RADIO);
      if (!units.length) throw new Error('Es hat kein passendes Steuergerät geantwortet. Ist die Zündung an?');
      s.units = units;
      s.module = s.units[0];
      s.codes = null;
    });

    const readCodes = (f) => start(f, {}, async ({ s, bus, say }) => {
      s.codes = null;
      say(`${env.moduleName(s.module)} wird gelesen …`);
      const res = await bus.readModule(s.module);
      if (!res.codes) throw new Error(res.error || 'Das Steuergerät hat nicht geantwortet.');
      s.codes = res.codes;
      for (const r of s.cleared) if (r.number === s.module.number) r.unclear = false;
    });

    async function clearCodes(f, s) {
      const name = env.moduleName(s.module);
      const yes = await ask('Fehlercodes löschen?', [
        `${name}: ${count(s.codes.length, 'Code wird', 'Codes werden')} gelöscht. Das lässt sich nicht zurückholen.`,
        ...(s.module.number === S.ENGINE ? ['Auch die Selbsttests der Abgasanlage beginnen von vorn. Lösche nicht kurz vor der Abgasuntersuchung.'] : []),
        'Zündung an, Motor aus.',
      ], `Codes löschen: ${name}`);
      if (!yes) return;
      start(f, { engine: 'off', fixed: true, hint: 'Lass die Zündung an und die App offen.' }, async ({ s: now, demo, worker, say }) => {
        say(`${name}: Codes werden gelöscht …`);
        const record = { number: now.module.number, codes: now.codes, date: new Date(), demo };
        now.codes = null;
        let done;
        try {
          done = await worker.clearCodes(now.module);
        } catch (e) {
          if (e.state === 'unknown') {
            now.cleared.push({ ...record, unclear: true });
            env.onCleared(now.module, null);
          } else now.codes = record.codes; // nichts passiert, die Liste gilt noch
          throw e;
        }
        now.codes = done.after;
        env.onCleared(now.module, done.after);
        if (!done.before.length) { now.message = 'Es war kein Code mehr gespeichert.'; return; }
        now.cleared.push({ ...record, codes: done.before });
        now.message = done.after.length
          ? `Gelöscht. ${count(done.after.length, 'Code ist', 'Codes sind')} sofort wieder da, dort besteht die Ursache noch.`
          : done.partial ? 'Gelöscht. Ein Teil der neuen Liste kam aber nicht an.' : 'Gelöscht. Es steht kein Code mehr im Steuergerät.';
        now.message += ' Schalte die Zündung aus und wieder ein und lies dann noch einmal.';
      });
    }

    function codesBody(f, s) {
      if (!env.session().bus) return [el('p', 'Verbinde dich mit dem Auto oder starte die Demo.')];
      if (!s.units) return [button('Steuergeräte suchen', () => findUnits(f), 'main')];
      const select = el('select');
      select.id = 'service-unit';
      select.append(...s.units.map((m, i) => { const o = el('option', env.moduleName(m)); o.value = String(i); return o; }));
      select.value = String(s.units.indexOf(s.module));
      select.onchange = () => { Object.assign(s, { module: s.units[Number(select.value)], codes: null, message: '', problem: '', note: '' }); draw(); };
      const label = el('label', 'Steuergerät');
      label.htmlFor = select.id;
      const out = [label, select, button(s.codes ? 'Codes neu lesen' : 'Codes lesen', () => readCodes(f), s.codes ? '' : 'main')];
      if (!s.codes) return out;
      if (!s.codes.length) return [...out, el('p', `${env.moduleName(s.module)}: Kein Fehlercode gespeichert.`)];
      const rows = s.codes.map((c) => {
        const x = S.explain(s.module.number, c);
        const line = box('p', 'soft', x.type ? x.type + ', ' : '', el('span', x.state, x.sporadic ? '' : 'bad'));
        return box('li', '', el('b', x.code), el('p', x.text), line, root.GUIDES.details(s.module.number, c, s.codes));
      });
      return [...out, box('ul', 'rows', ...rows), button(`Codes löschen: ${env.moduleName(s.module)}`, () => clearCodes(f, s), 'danger')];
    }

    // Bleibt auch nach dem Trennen, damit die gelöschten Codes nicht verloren sind.
    const clearedCopy = (s) => (s.cleared.length ? [button('Gelöschte Codes kopieren', (e) => env.copyText(S.codesReport(s.cleared), e.currentTarget))] : []);

    // ---------- Service ----------

    // Jeder Wert dauert einige Sekunden. Deshalb zuerst nur die verständlichen, mit more auch die übrigen.
    const readService = (f, more = false) => start(f, { engine: 'off', hint: 'Lass die Zündung an und die App offen.' }, async ({ s, bus, demo, worker, control, say, progress }) => {
      const module = await findModule(bus, S.DASH, say, control);
      const values = new Map(more ? s.values : []);
      const channels = S.CHANNELS.filter((c) => !c.show === more);
      for (const [i, c] of channels.entries()) {
        if (control.stop) { s.message = 'Abgebrochen.'; return; }
        say(`Wert ${i + 1} von ${channels.length} wird gelesen`);
        progress(i / channels.length);
        try {
          values.set(c.channel, checkClean(await worker.readChannel(module, c.channel), demo).value);
        } catch (e) {
          // Ohne „Service fällig“ geht nichts. Die anderen sind nur zur Ansicht und dürfen fehlen.
          if (c.channel === 2 || e.clean === false || e.state === 'unknown') throw e;
          values.set(c.channel, null);
        }
      }
      Object.assign(s, { values, module });
    });

    async function resetService(f, s) {
      const yes = await ask('Service zurückstellen?', ['Jetzt steht im Tacho: Service fällig, Ja. Die App stellt das auf Nein.', 'Mach das nur, wenn der Service wirklich gemacht ist.', 'Zündung an, Motor aus.'], 'Service zurückstellen');
      if (!yes) return;
      start(f, { engine: 'off', fixed: true, hint: 'Lass die Zündung an und die App offen.' }, async ({ s: now, demo, worker, say }) => {
        say('Service wird zurückgestellt …');
        now.values = null;
        const done = checkClean(await worker.writeChannel(now.module, 2, 0), demo);
        now.values = new Map([[2, done.after]]);
        now.message = done.changed ? 'Zurückgestellt und nachgelesen. Schalte die Zündung 30 Sekunden aus und lies den Stand dann neu.' : 'Es war schon zurückgestellt. Die App hat nichts geändert.';
      });
    }

    function serviceBody(f, s) {
      const out = [button(s.values ? 'Stand neu lesen' : 'Stand lesen', () => readService(f), s.values ? '' : 'main')];
      if (!s.values) return out;
      const due = s.values.get(2);
      const table = (channels) => box('dl', 'values', ...channels.filter((c) => s.values.has(c.channel)).map((c) => box('div', '', el('dt', c.name), el('dd', S.channelText(c, s.values.get(c.channel))))));
      out.push(table(S.CHANNELS.filter((c) => c.show)));
      if (due === 1) out.push(button('Service zurückstellen', () => resetService(f, s), 'danger'));
      else if (!due) out.push(el('p', 'Im Tacho ist kein Service fällig. Es gibt nichts zurückzustellen.'));
      else out.push(el('p', 'Diesen Stand kennt die App nicht. Sie ändert ihn deshalb nicht.', 'warn'));
      const others = S.CHANNELS.filter((c) => !c.show);
      if (others.some((c) => s.values.has(c.channel))) out.push(table(others), el('p', 'Die Einheit dieser Werte ist nicht sicher bekannt, deshalb steht nur die Zahl da.', 'soft'));
      else out.push(button('Weitere Werte lesen', () => readService(f, true)));
      return out;
    }

    // ---------- Pumpe und Klappen ----------

    async function runBasic(f) {
      if (!(await ask(`${f.name}?`, [...f.ask, 'Zündung an, Motor aus.'], f.button))) return;
      const limit = RULES.basic[f.number][f.group];
      start(f, { engine: 'off', stop: f.stop, hint: f.running }, async ({ s, bus, demo, worker, control, say, progress }) => {
        const module = await findModule(bus, f.number, say, control);
        const done = checkClean(await worker.basic(module, f.group, {
          control,
          onState: ({ left }) => {
            say('Läuft. Lass die Zündung an und die App offen.');
            progress(1 - left / limit, `Noch ${count(Math.ceil(left), 'Sekunde', 'Sekunden')}`);
          },
        }), demo);
        if (done.clean === false) { // kein „Fertig“, solange noch etwas laufen kann
          s.problem = 'Die App konnte den Vorgang nicht sicher beenden.';
          return;
        }
        if (done.reason === 'time') s.runs = (s.runs || 0) + 1;
        s.message = done.reason === 'time' ? `${f.done}${s.runs > 1 ? ` Das war Lauf ${s.runs}.` : ''}` : 'Angehalten.';
      });
    }

    const basicBody = (f) => [button(f.button, () => runBasic(f), 'main')];

    // ---------- Anzeigen ----------

    const BODIES = { injektoren: injectorBody, codes: codesBody, service: serviceBody, pumpe: basicBody, klappen: basicBody };

    // Ohne f: Ist am Auto noch irgendetwas gesperrt?
    function locked(f) {
      const { bus } = env.session();
      if (f && f.id === 'codes' && RELEASED.clear) return false; // welche Steuergeräte, entscheidet findUnits
      return bus ? !new WorkBus(bus).allowed : !WORK_ENABLED;
    }

    const item = (name, ...content) => box('div', '', el('dt', name), box('dd', '', ...content));

    function details(f, s) {
      const top = el('dl');
      if (f.needs.length) top.append(item('Vorher', ...f.needs.map((t) => el('p', t))));
      const action = el('div', null, 'action');
      if (f.changes && locked(f)) action.append(box('div', 'locked', el('b', 'Am Auto noch gesperrt', 'warn'), el('p', 'Das kommt erst dran, wenn die zwei Korrekturen unter „Codieren“ und der Stellgliedtest am Tacho an deinem Auto geklappt haben. In der Demo kannst du es schon ausprobieren.')));
      else if (BODIES[f.id]) {
        const content = BODIES[f.id](f, s);
        if (f.changes && alarm) for (const b of content) if (b.localName === 'button') b.disabled = true;
        action.append(...content);
      }
      action.prepend(...[[s.problem, 'bad'], [s.message, 'done'], [s.note, 'soft']].filter(([t]) => t).map(([t, cls]) => el('p', t, cls)));
      action.append(...clearedCopy(s));
      const more = el('dl');
      if (f.steps.length) more.append(item(f.stepsTitle, box('ol', '', ...f.steps.map((t) => el('li', t)))));
      if (f.info.length) more.append(item('Gut zu wissen', ...f.info.map((t) => el('p', t))));
      more.append(item('Quellen', ...f.sources.map(({ name, url }) => box('p', '', Object.assign(el('a', name), { href: url, target: '_blank', rel: 'noopener noreferrer' })))));
      return [top, action, more].filter((e) => e.childNodes.length);
    }

    function functionRow(f, open) {
      const title = box('span', 'fn-title', el('b', f.name), el('span', f.text, 'soft'));
      if (!f.sure) title.append(el('span', 'Ungeprüft', 'warn'));
      const badge = f.changes ? (locked(f) ? 'Gesperrt' : '') : f.id === 'injektoren' ? 'Nur Lesen' : '';
      const row = box('details', 'fn', box('summary', '', title, el('span', badge, 'fn-state')), ...details(f, state[f.id]));
      row.dataset.id = f.id;
      row.open = open;
      return row;
    }

    function draw() {
      warning.hidden = !alarm;
      panel.hidden = !job;
      intro.hidden = list.hidden = legend.hidden = !!job;
      intro.replaceChildren(...(locked()
        ? [el('h3', 'Das geht an deinem Auto'), el('p', '„Injektoren prüfen“ liest nur. „Fehlercodes löschen“ geht bei einigen Steuergeräten. Zurückstellen, Pumpe und Klappen sind noch gesperrt und laufen bisher nur in der Demo.')]
        : [el('h3', 'Demo'), el('p', 'Hier kannst du alles ausprobieren. An deinem Auto gehen vorerst nur „Injektoren prüfen“ und „Fehlercodes löschen“.')]));
      if (job) return;
      const open = new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.id));
      list.replaceChildren(...S.TOPICS.flatMap((topic) => [
        el('h3', topic), box('div', 'fn-group', ...S.FUNCTIONS.filter((f) => f.topic === topic).map((f) => functionRow(f, open.has(f.id)))),
      ]));
    }

    // ---------- Von außen ----------

    // Andere Ansicht geöffnet
    function leave() {
      closeAsk();
      cancel();
      // Löschen und Speichern laufen zu Ende. Würde der Motor der Demo jetzt anspringen, bräche das ab.
      if (job && job.fixed) job.left = true;
      else engineNormal();
    }

    // Verbindung weg. Ein laufender Vorgang endet danach von selbst mit einem Fehler und warnt, wenn noch etwas laufen kann.
    function stop() {
      leave();
      job = null;
      showAlarm();
    }

    // Neu verbunden, das kann ein anderes Auto sein. Der Warnhinweis bleibt, bis der Nutzer ihn schließt.
    // Am Auto gelöschte Codes bleiben kopierbar, denn nach einem Abbruch beim Löschen muss man neu verbinden.
    function reset() {
      stop();
      const cleared = state.codes.cleared.filter((r) => !r.demo);
      state = fresh();
      state.codes.cleared = cleared;
      const open = cleared.find((r) => r.unclear);
      if (open) state.codes.problem = `Beim Löschen in „${env.moduleName(open)}“ gab es zuletzt eine Störung. Lies die Codes dort neu aus.`;
      if (alarm && alarm.demo) alarm = null;
    }

    // iPhone gesperrt oder App gewechselt
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

    return { draw, reset, stop, leave };
  };
})(window);
