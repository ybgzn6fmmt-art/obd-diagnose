// Oberfläche des Bereichs „Turbo und Motor“: Werte live, Verlauf von verlangtem und gemessenem Ladedruck, Messung mit Ergebnis.
// Es wird nur gelesen.
(function (root) {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';

  // env: wie in codingview.js
  root.TURBOVIEW = function (env) {
    const T = root.TURBO;
    const $ = (id) => document.getElementById(id);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    let run = 0; // jede neue Ansicht beendet den alten Durchlauf nach dessen laufender Abfrage
    let now = {};
    let trail = []; // letzte Werte für den Verlauf
    let record = null; // läuft gerade: { points, date, demo }
    let result = null; // letzte Messung, bleibt nach dem Trennen sichtbar, bis neu verbunden wird
    let problem = '';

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

    // ---------- Gerüst ----------

    const status = el('p', '', 'note');
    status.setAttribute('role', 'status');
    const again = button('Erneut lesen', () => live());
    const chart = document.createElementNS(SVG, 'svg');
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', 'Verlauf des Ladedrucks, verlangt und gemessen');
    const key = box('p', 'turbo-key', el('span', 'Gemessen', 'is'), el('span', 'Verlangt', 'want'));
    const toggle = button('', () => (record ? finish() : begin()), 'main');
    const outcome = el('div');
    const tiles = el('div', null, 'tiles');
    const parts = T.VALUES.map((v) => {
      const value = el('span', '–');
      tiles.append(box('div', 'tile', el('div', v.name, 'name'), box('div', 'num', value, ' ', el('small', v.unit))));
      return { ...v, value };
    });
    $('turbo').replaceChildren(
      status, again, key, chart, toggle,
      el('p', 'Fahren und bedienen nie gleichzeitig: Die Messung startet und beendet der Beifahrer. Nur auf freier Strecke und im erlaubten Tempo.', 'hint'),
      outcome, el('h3', 'Werte jetzt'), tiles,
      el('p', 'Die Umgebungsluft hat schon etwa 1000 mbar. 2000 mbar bedeuten also rund 1 bar Ladedruck. Die Bedeutung der Werte stammt von verwandten Motoren und ist an deinem Auto nicht geprüft.', 'hint'),
    );

    // ---------- Zeichnen ----------

    const line = (points, cls) => {
      const p = document.createElementNS(SVG, 'polyline');
      p.setAttribute('class', cls);
      p.setAttribute('points', points.map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' '));
      return p;
    };

    function drawChart(points) {
      const W = chart.clientWidth;
      const H = 190;
      const L = 46;
      const B = 24;
      if (!W) return;
      chart.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const all = points.flatMap((p) => [p.target, p.actual]);
      const lo = Math.floor(Math.min(900, ...all) / 500) * 500;
      const hi = Math.max(1500, Math.ceil(Math.max(1500, ...all) / 500) * 500);
      const t0 = points.length ? points[0].t : 0;
      const span = Math.max(10000, points.length ? points.at(-1).t - t0 : 0);
      const x = (t) => L + ((t - t0) / span) * (W - L - 6);
      const y = (v) => H - B - ((v - lo) / (hi - lo)) * (H - B - 10);
      const text = (s, at, up, anchor) => {
        const e = document.createElementNS(SVG, 'text');
        e.textContent = s;
        e.setAttribute('x', at);
        e.setAttribute('y', up);
        e.setAttribute('text-anchor', anchor);
        return e;
      };
      const marks = [];
      for (let v = lo; v <= hi; v += 500) marks.push(line([[L, y(v)], [W - 6, y(v)]], 'grid'), text(String(v), L - 6, y(v) + 4, 'end'));
      marks.push(text('mbar', L, H - 5, 'start'), text(`${Math.round(span / 1000)} s`, W - 6, H - 5, 'end'));
      chart.replaceChildren(...marks, line(points.map((p) => [x(p.t), y(p.target)]), 'want'), line(points.map((p) => [x(p.t), y(p.actual)]), 'is'));
    }

    function drawValues() {
      for (const p of parts) p.value.textContent = now[p.key] == null ? '–' : T.num(now[p.key], p.digits);
    }

    function drawOutcome() {
      if (!result) { outcome.replaceChildren(); return; }
      const v = T.verdict(T.analyse(result.points));
      const copy = button('Messung kopieren', () => env.copyText(T.report(result.points, result.date, result.demo), copy));
      outcome.replaceChildren(box('div', 'note', el('h3', v.title, v.bad ? 'bad' : ''), ...v.lines.map((t) => el('p', t)), copy));
    }

    // Nach einer Messung bleibt ihr Verlauf stehen, bis man die nächste startet.
    const shown = () => (record ? record.points : result ? result.points : trail);

    function update(text) {
      const connected = !!env.session().bus;
      const left = record ? Math.max(0, Math.ceil(T.SECONDS - (performance.now() - record.start) / 1000)) : 0;
      const message = problem || (record ? `Messung läuft, noch ${left} Sekunden.` : text || (connected ? '' : 'Verbinde dich zuerst mit dem Auto oder starte die Demo.'));
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
      status.classList.toggle('bad', !!problem);
      again.hidden = !problem || !connected;
      toggle.hidden = !connected || !!problem;
      toggle.disabled = !record && now.actual == null;
      toggle.textContent = record ? 'Messung beenden' : result ? 'Neue Messung starten' : 'Messung starten';
      drawValues();
      drawChart(shown());
    }

    // ---------- Messung ----------

    function begin() {
      result = null;
      record = { points: [], start: performance.now(), date: new Date(), demo: env.session().demo };
      drawOutcome();
      update();
    }

    function finish() {
      if (!record) return;
      result = record;
      record = null;
      trail = [];
      drawOutcome();
      update();
    }

    // ---------- Lesen ----------

    async function live() {
      const { bus, scanning } = env.session();
      const mine = ++run;
      const active = () => mine === run && env.session().bus === bus;
      problem = '';
      now = {};
      trail = [];
      if (!bus) { update(); return; }
      update(scanning ? 'Die Steuergeräte werden gerade ausgelesen. Die Werte starten danach.' : 'Werte werden gelesen …');
      try {
        await env.exclusive(async () => {
          if (!active()) return;
          const found = await env.getModules(bus, (text) => { if (active()) update(text); }, () => !active());
          if (!active()) return;
          const module = found.find((m) => m.number === T.ENGINE);
          if (!module) throw new Error('Das Motorsteuergerät antwortet nicht. Ist die Zündung an?');
          try {
            await loop(bus, module, active);
          } finally {
            try { await bus.release(); } catch (e) { /* Verbindung ist schon weg */ }
          }
        });
      } catch (e) {
        if (!active()) return;
        finish();
        problem = env.errorText(e);
        update();
      }
    }

    async function loop(bus, module, active) {
      const missing = new Set(); // Blöcke, die dieser Motor nicht oder anders liefert
      let turn = 0;
      let failed = 0;
      while (active()) {
        if (document.hidden) {
          finish(); // Im Hintergrund hält das iPhone die Seite an, die Messung hätte eine Lücke.
          try { await bus.release(); } catch (e) { /* öffnet sich beim nächsten Lesen neu */ }
          while (document.hidden && active()) await sleep(300);
          continue;
        }
        // Während der Messung nur den Ladedruck lesen, so kommen die meisten Werte zusammen.
        const others = T.OTHERS.filter((b) => !missing.has(b));
        const block = record || !others.length || turn % 2 === 0 ? T.BOOST : others[(turn >> 1) % others.length];
        turn++;
        let fields;
        try {
          fields = await bus.readBlock(module, block);
          failed = 0;
        } catch (e) {
          if (!active()) return;
          const refused = typeof e.code === 'number';
          if (refused && block !== T.BOOST) { missing.add(block); continue; }
          if (refused) throw new Error('Dein Motor liefert den Block mit dem Ladedruck nicht.');
          if (bus.elm.closed || ++failed > 2) throw e;
          await sleep(200);
          continue;
        }
        if (!active()) return;
        const values = T.parse(block, fields);
        if (!values && block === T.BOOST) throw new Error(T.STRANGE);
        if (!values) { missing.add(block); continue; }
        Object.assign(now, values);
        if (block === T.BOOST) {
          const point = { ...values, t: performance.now() };
          if (record) {
            record.points.push(point);
            if (point.t - record.start >= T.SECONDS * 1000) finish();
          } else {
            trail = trail.filter((p) => point.t - p.t < 30000);
            trail.push(point);
          }
        }
        update();
        await sleep(10);
      }
    }

    const resize = new ResizeObserver(() => drawChart(shown()));
    resize.observe(chart);

    return {
      draw: () => { drawOutcome(); live(); },
      reset: () => { run++; record = result = null; now = {}; trail = []; problem = ''; drawOutcome(); },
      stop: () => { run++; finish(); },
      leave: () => { run++; finish(); },
    };
  };
})(window);
