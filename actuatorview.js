// Oberfläche des Bereichs „Stellgliedtest“: Bereich wählen, Bauteile ansehen, Warnungen bestätigen, Test, Ergebnis.
// Gesendet wird nur über WorkBus in workshop.js. Dort sitzt auch die Sperre für das echte Auto.
(function (root) {
  'use strict';

  // env verbindet die Ansicht mit app.js:
  //   session()  → { bus, demo, scanning }, bus ist null ohne Verbindung
  //   exclusive(fn), getModules(bus, onStep, stopped), moduleName(module), copyText(text, button), errorText(e)
  root.ACTUATORVIEW = function (env) {
    const { BEFORE, WARNING, ANSWERS, UNCLEAR, NO_FAULT, identify, track, valueText, readable, ending, report } = root.ACTUATORS;
    const { WorkBus, RULES, RELEASED } = root.WORKSHOP;
    const areas = root.ACTUATORS.AREAS.filter((a) => RULES.test.includes(a.number));
    const box = document.getElementById('actuators');

    let page = 'list'; // list, area, ask, run, done
    let area = null;
    let found = null; // gefundene Steuergeräte, null: noch nicht gesucht
    let seeking = null; // { text }
    let problem = '';
    let job = null; // laufender Test: { control, run, live, started, taps, steps }
    let runs = []; // alle Ergebnisse seit dem Verbinden
    let demoWork = null; // hat den Motor der Demo ausgeschaltet

    function el(tag, text, cls) {
      const e = document.createElement(tag);
      if (text != null) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    }

    function button(text, cls, onclick) {
      const b = el('button', text, cls);
      b.onclick = onclick;
      return b;
    }

    function wrap(tag, cls, ...content) {
      const e = el(tag, null, cls);
      e.append(...content);
      return e;
    }

    const list = (items) => wrap('ul', null, ...items.map((t) => el('li', t)));
    const title = (a) => env.moduleName({ number: a.number });
    const isFound = (a) => !!found && found.some((m) => m.number === a.number);

    function go(next) {
      page = next;
      render();
      if (box.offsetParent) root.scrollTo(0, 0); // nicht, wenn schon eine andere Ansicht offen ist
    }

    // ---------- Was gerade möglich ist ----------

    const LOCKED = ['Am Auto noch gesperrt', 'Am Auto geht zuerst nur der Tacho. Dieser Bereich kommt dran, wenn das sauber geklappt hat. In der Demo kannst du ihn schon ausprobieren.'];

    // Am Auto sind nur einzelne Bereiche freigegeben, siehe RELEASED in workshop.js. Vor der Suche ist die Busadresse
    // noch nicht bekannt, danach muss sie auch passen.
    function isOpen(a) {
      const { bus } = env.session();
      if (!bus) return false;
      const work = new WorkBus(bus);
      const module = found && found.find((m) => m.number === a.number);
      return module ? work.permits('test', module) : work.allowed || (!!RELEASED.test && a.number in RELEASED.test.units);
    }

    // Liefert, warum gar kein Test möglich ist, oder null.
    function blocked() {
      const { bus } = env.session();
      if (!bus) return ['Nur zum Ansehen', 'Du bist mit keinem Auto verbunden. In der Demo kannst du den Test ausprobieren.'];
      if (!areas.some(isOpen)) return LOCKED;
      if (bus.engineOnly) return ['Dein Adapter erreicht nur den Motor', 'Für den Test braucht es einen Adapter, der alle Steuergeräte erreicht.'];
      return null;
    }

    const notice = ([head, text]) => wrap('div', 'note', el('h3', head), el('p', text));

    async function search() {
      const { bus, scanning } = env.session();
      if (blocked() || found || seeking) return;
      const mine = seeking = { text: scanning ? 'Die Steuergeräte werden gerade ausgelesen. Danach geht es hier weiter.' : 'Steuergeräte werden gesucht …' };
      const active = () => seeking === mine && env.session().bus === bus;
      problem = '';
      let units = [];
      try {
        await env.exclusive(async () => {
          if (active()) units = await env.getModules(bus, (text) => { mine.text = text; if (active()) render(); }, () => !active());
        });
      } catch (e) {
        if (active()) problem = env.errorText(e);
      }
      if (!active()) return;
      seeking = null;
      if (units.length) found = units;
      else problem = problem || 'Es hat kein Steuergerät geantwortet. Ist die Zündung an?';
      render();
    }

    // ---------- Test ----------

    async function start() {
      const { bus, demo, scanning } = env.session();
      if (job || blocked() || !isFound(area) || !isOpen(area)) return;
      if (scanning) {
        problem = 'Die App liest gerade die Steuergeräte aus. Warte, bis sie fertig ist, und tippe dann noch einmal.';
        render();
        return;
      }
      problem = '';
      const module = found.find((m) => m.number === area.number);
      const run = { area, date: new Date(), demo, part: '', entries: [], reason: '', cause: '', message: '', clean: true };
      const current = job = { control: { next: false, stop: false }, run, live: null, started: false, taps: 0, steps: 0 };
      const { control } = current;
      go('run');
      try {
        await env.exclusive(async () => {
          if (control.stop) return;
          const work = new WorkBus(bus);
          demoWork = work;
          work.demoEngine('off'); // am echten Auto passiert dabei nichts
          run.part = (await bus.readModule(module)).part; // nur gelesen, damit das Ergebnis zuzuordnen ist
          const onState = (s) => {
            current.started = true;
            current.steps = s.steps;
            track(run.entries, s);
            showLive();
          };
          const done = await work.test(module, { control, onState });
          run.reason = done.reason;
          run.clean = done.clean;
        });
        run.reason = run.reason || 'stop';
      } catch (e) {
        run.clean = e.clean !== false;
        // Wer vor dem Start abbricht, soll keine Meldung aus den Prüfungen davor sehen.
        const early = control.stop && !current.started && e.state === 'nothing' && run.clean;
        run.reason = early ? 'stop' : 'error';
        if (typeof e.code === 'number') run.code = e.code;
        run.message = env.errorText(e) + (e.code ? ' Das heißt nicht, dass etwas kaputt ist.' : '');
      }
      if (!run.clean) alarm();
      if (job !== current) return; // inzwischen neu verbunden
      job = null;
      runs.push(run);
      go('done');
    }

    function next() {
      if (!job || !job.started || job.control.stop || job.steps < job.taps) return;
      const entry = job.run.entries[job.run.entries.length - 1];
      if (entry) entry.taps++;
      job.taps++;
      job.control.next = true;
      showLive();
    }

    function halt(cause) {
      if (!job || job.control.stop) return;
      job.control.stop = true;
      job.run.cause = cause;
      showLive();
    }

    // Auch zu sehen, wenn die Verbindung weg ist und die App schon wieder die Startseite zeigt.
    function alarm() {
      const d = document.createElement('dialog');
      d.dataset.keep = ''; // app.js schließt sonst beim Trennen alle Fenster
      d.append(el('h2', 'Schalte die Zündung aus'), el('p', UNCLEAR), button('Verstanden', 'main', () => d.close()));
      d.onclose = () => d.remove();
      document.body.append(d);
      d.showModal();
    }

    // ---------- Seiten ----------

    function heading(text) {
      return wrap('div', 'row', el('h3', text), button('Alle Bereiche', 'quiet', () => go('list')));
    }

    function listPage() {
      const stop = blocked();
      const nodes = [el('p', 'Der Test schaltet Bauteile nacheinander ein. Du hörst oder siehst, ob sie arbeiten.')];
      if (stop) nodes.push(notice(stop));
      else if (seeking) nodes.push(el('p', seeking.text, 'note'));
      else if (problem) nodes.push(el('p', problem, 'note bad'), button('Noch einmal suchen', 'act-wide', draw));
      if (!stop && !areas.every(isOpen)) nodes.push(notice(['Am Auto geht zuerst nur der Tacho', 'Dort bewegt sich nur etwas hinter Glas. Die anderen Bereiche kommen dran, wenn das sauber geklappt hat. In der Demo kannst du schon alle ausprobieren.']));
      nodes.push(...areas.map((a) => {
        const b = button(null, 'area', () => { area = a; go('area'); });
        b.append(el('b', title(a)), el('span', a.about, 'soft'));
        if (a.confirm) b.append(el('span', 'Höchste Warnstufe, Einklemmgefahr', 'warn'));
        if (!stop && !isOpen(a)) b.append(el('span', 'Am Auto noch gesperrt', 'soft'));
        else if (found) b.append(el('span', isFound(a) ? 'Gefunden' : 'In deinem Auto nicht gefunden', isFound(a) ? 'act-found' : 'soft'));
        return b;
      }));
      if (runs.length) nodes.push(button(runs.length > 1 ? `Alle ${runs.length} Ergebnisse kopieren` : 'Ergebnis kopieren', 'act-wide', (e) => env.copyText(runs.map(report).join('\n'), e.currentTarget)));
      nodes.push(el('h3', 'Was die App nie ansteuert'), el('p', 'Airbag, Bremsen mit ABS, Lenkung und Wegfahrsperre. Ein Fehler dort kann dich verletzen, oder das Auto springt nicht mehr an.'));
      return nodes;
    }

    function partRow(p, open) {
      const row = el('details', null, 'fn');
      row.dataset.name = p.name;
      row.open = open;
      const facts = el('dl');
      const fact = (name, ...content) => facts.append(wrap('div', null, el('dt', name), wrap('dd', null, ...content)));
      fact('Woran du merkst, dass es geht', el('p', p.look));
      if (p.care) fact('Vorsicht', el('p', p.care, 'warn'));
      if (p.needs) fact('Voraussetzung', el('p', p.needs));
      if (p.note) fact('Gut zu wissen', el('p', p.note));
      fact('Quellen', ...(p.sources.length ? p.sources.map((s) => {
        const a = el('a', s.name);
        a.href = s.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        return wrap('p', null, a);
      }) : [el('p', 'Keine Quelle nennt dieses Bauteil in einem solchen Test.')]));
      row.append(wrap('summary', null, wrap('span', 'fn-title', el('b', p.name), el('span', p.proof.text, p.proof.sure ? 'soft' : 'warn')), el('span', '', 'fn-state')), facts);
      return row;
    }

    function areaPage() {
      const opened = new Set([...box.querySelectorAll('details[open]')].map((d) => d.dataset.name));
      const stop = blocked();
      const nodes = [heading(title(area))];
      if (stop || !isOpen(area)) nodes.push(notice(stop || LOCKED));
      else if (seeking || problem) nodes.push(el('p', problem || seeking.text, problem ? 'note bad' : 'note'));
      else if (!isFound(area)) nodes.push(notice(['Nicht gefunden', 'Dieses Steuergerät hat sich in deinem Auto nicht gemeldet.']));
      else nodes.push(button('Test vorbereiten', 'main act-wide', () => go('ask')));
      if (area.note) nodes.push(el('p', area.note));
      nodes.push(
        el('h3', 'Was drankommen kann'),
        wrap('div', 'fn-group', ...area.parts.map((p) => partRow(p, opened.has(p.name)))),
        el('p', '„Ungeprüft“ heißt: Keine Quelle nennt das Bauteil in einem solchen Test. Was wirklich drankommt, entscheidet dein Steuergerät.', 'hint'),
      );
      return nodes;
    }

    function askPage() {
      const begin = button('Test jetzt starten', 'main act-wide', start);
      const nodes = [heading(title(area))];
      if (problem) nodes.push(el('p', problem, 'note bad'));
      nodes.push(
        wrap('div', 'note act-danger', el('h3', area.confirm ? 'Höchste Warnstufe' : 'Vorsicht'), list([WARNING, ...area.warnings])),
        el('h3', 'Bevor du startest'), list([...BEFORE, ...area.before]),
      );
      if (env.session().demo) nodes.push(el('p', 'Demo: Der Motor der Demo wird dafür ausgeschaltet.', 'soft'));
      if (area.confirm) {
        const tick = el('input');
        tick.type = 'checkbox';
        tick.onchange = () => { begin.disabled = !tick.checked; };
        begin.disabled = true;
        nodes.push(wrap('label', 'note act-confirm', tick, el('span', area.confirm)));
      }
      nodes.push(begin, button('Abbrechen', 'act-wide', () => go('area')));
      return nodes;
    }

    function runPage() {
      const live = job.live = {
        name: el('p', '', 'act-name'), number: el('p', '', 'soft'), look: el('p'), value: el('p'), phase: el('p', '', 'soft'),
        next: button('Weiter', 'main', next), stop: button('Stopp', 'act-stop', () => halt('user')),
        answers: ANSWERS.map((text) => button(text, '', () => {
          const entry = job && job.run.entries[job.run.entries.length - 1];
          if (entry) entry.answer = entry.answer === text ? '' : text;
          showLive();
        })),
      };
      live.question = wrap('div', null, el('h3', 'Hast du etwas bemerkt?'), wrap('div', 'act-answers', ...live.answers), el('p', `Du musst nichts antippen. ${NO_FAULT}`, 'hint'));
      const nodes = [el('h3', title(area))];
      if (area.watch) nodes.push(el('p', area.watch, 'warn act-watch'));
      live.name.setAttribute('role', 'status');
      nodes.push(wrap('div', 'note', el('p', 'Das Steuergerät nennt gerade', 'soft'), live.name, live.number, live.look, live.value, live.phase), live.question);
      if (job.run.demo) nodes.push(el('p', 'Demo: Der Motor der Demo ist dafür ausgeschaltet.', 'soft'));
      nodes.push(wrap('div', 'act-bar', live.next, live.stop, el('p', 'Tippst du 30 Sekunden lang nicht auf „Weiter“, beendet die App den Test.', 'soft')));
      return nodes;
    }

    // Kommt mehrmals in der Sekunde. Knöpfe bleiben dieselben, sonst ginge ein Tippen verloren.
    function showLive() {
      if (!job || !job.live) return;
      const { live, run, control, started } = job;
      const entry = run.entries[run.entries.length - 1];
      const known = entry && identify(area, entry.code);
      const set = (node, text) => {
        if (node.textContent !== text) node.textContent = text;
        node.hidden = !text;
      };
      set(live.name, known ? known.name || 'Name unbekannt' : started ? 'Noch kein Bauteil' : 'Noch nichts, der Test wird vorbereitet');
      set(live.number, known ? `Nummer ${known.number}${known.p ? `, als Fehlercode ${known.p}` : ''}` : '');
      set(live.look, !known ? '' : known.part ? `Achte darauf: ${known.part.look}` : 'Achte auf Geräusche, Licht und Bewegung.');
      set(live.value, entry && readable(entry.value) ? `Rückmeldung: ${valueText(entry.value)}` : '');
      set(live.phase, control.stop ? 'Der Test wird beendet …'
        : !started ? 'Die App prüft zuerst, ob der Motor aus ist und die Batterie genug Spannung hat.'
          : job.steps < job.taps ? 'Das Steuergerät schaltet weiter …'
            : !entry ? 'Tippe auf „Weiter“.'
              : entry.waits ? 'Es ist noch nicht eingeschaltet. Tippe auf „Weiter“ und achte darauf, was passiert.'
                : entry.value && entry.taps ? 'Es ist eingeschaltet. „Weiter“ geht zum nächsten Bauteil.'
                  : !entry.taps ? 'Vielleicht arbeitet es schon. Wenn nicht, tippe auf „Weiter“. Das schaltet es ein oder geht zum nächsten Bauteil.'
                    : 'Nach „Weiter“ kam kein neuer Name. Vermutlich ist dieses Bauteil jetzt eingeschaltet.');
      live.next.disabled = !started || control.stop || job.steps < job.taps;
      live.stop.disabled = control.stop;
      live.question.hidden = !entry;
      for (const b of live.answers) b.setAttribute('aria-pressed', String(!!entry && entry.answer === b.textContent));
    }

    function donePage() {
      const run = runs[runs.length - 1];
      const nodes = [heading(`Ergebnis: ${title(run.area)}`)];
      if (!run.clean) nodes.push(wrap('div', 'note act-danger', el('h3', 'Schalte die Zündung aus'), el('p', UNCLEAR)));
      nodes.push(el('p', ending(run), run.reason === 'error' ? 'note bad' : 'note'));
      if (run.demo) nodes.push(el('p', 'DEMO, alle Werte sind erfunden', 'warn'));
      if (run.entries.length) {
        const rows = run.entries.map((e) => {
          const { number, p, name } = identify(run.area, e.code);
          const more = [p && `Fehlercode ${p}`, e.answer || 'Keine Antwort', readable(e.value) && `Rückmeldung ${valueText(e.value)}`].filter(Boolean).join(', ');
          return wrap('li', null, el('b', number), wrap('div', null, el('p', name || 'Name unbekannt'), el('p', more, 'soft')));
        });
        nodes.push(wrap('div', 'module', el('p', run.part ? `Teilenummer ${run.part}` : 'Teilenummer unbekannt', 'soft'), wrap('ul', null, ...rows)));
        nodes.push(el('p', `${NO_FAULT} Die Namen stammen aus Listen für Fehlercodes. Ob dein Golf im Test dieselben Nummern benutzt, ist ungeprüft.`, 'hint'));
      } else nodes.push(el('p', 'Das Steuergerät hat kein Bauteil genannt.'));
      nodes.push(
        button('Ergebnis kopieren', 'main act-wide', (e) => env.copyText(report(run), e.currentTarget)),
        button('Anderen Bereich wählen', 'act-wide', () => go('list')),
        el('p', 'Kopiere das Ergebnis, bevor du neu verbindest, danach ist es weg. Ein zweiter Durchlauf geht oft erst, wenn die Zündung etwa 20 Sekunden aus war.', 'hint'),
      );
      return nodes;
    }

    const PAGES = { list: listPage, area: areaPage, ask: askPage, run: runPage, done: donePage };

    function render() {
      box.replaceChildren(...PAGES[page]());
      showLive();
    }

    function draw() {
      search();
      render();
    }

    // ---------- Von app.js gerufen ----------

    // Andere Ansicht geöffnet. Danach muss alles neu bestätigt werden.
    function leave() {
      halt('leave');
      seeking = null;
      problem = '';
      if (page === 'ask') page = 'area';
      if (demoWork) demoWork.demoEngine('normal');
      demoWork = null;
    }

    // Verbindung weg. Ein laufender Test endet von selbst mit einem Fehler, das Ergebnis bleibt sichtbar.
    function stop() {
      leave();
      found = null;
    }

    // Neu verbunden, das kann ein anderes Auto sein.
    function reset() {
      stop();
      job = null;
      runs = [];
      page = 'list';
    }

    document.addEventListener('visibilitychange', () => { if (document.hidden) halt('hidden'); });

    return { draw, reset, stop, leave };
  };
})(window);
