// Oberfläche des Bereichs „Codieren“: liest die Codierungen, zeigt je Funktion den Zustand und was sich ändern würde.
// Ändern kann man hier nichts. Es gibt absichtlich keinen Knopf dafür.
(function (root) {
  'use strict';

  const STATES = { an: 'An', aus: 'Aus', teilweise: 'Teilweise an' };

  // env verbindet die Ansicht mit app.js:
  //   session()  → { bus, demo, scanning }, bus ist null ohne Verbindung
  //   exclusive(fn), getModules(bus, onStep), moduleName(module), copyText(text, button), errorText(e)
  root.CODINGVIEW = function (env) {
    const { LIST, CHANCES, TOPICS, look, place } = root.CODINGFUNCTIONS;
    const wanted = root.CODINGDATA.modules.map((m) => m.number);
    const $ = (id) => document.getElementById(id);

    let readings = new Map(); // bleibt nach dem Trennen sichtbar, bis neu verbunden wird
    let taken = null; // { date, demo }
    let job = null;
    let problem = '';

    function el(tag, text, cls) {
      const e = document.createElement(tag);
      if (text != null) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    }

    const step = (text) => { $('coding-status').textContent = text; };
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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
      say(scanning ? 'Die Steuergeräte werden gerade ausgelesen. Danach geht es hier weiter.' : 'Steuergeräte werden gesucht …');
      const fresh = new Map();
      try {
        await env.exclusive(async () => {
          if (!active()) return;
          const found = (await env.getModules(bus, say)).filter((m) => wanted.includes(m.number));
          const coder = new root.CODING.CodingBus(bus);
          for (let i = 0; i < found.length && active(); i++) {
            say(`${env.moduleName(found[i])} wird gelesen, ${i + 1} von ${found.length}`);
            let c;
            try {
              c = await coder.read(found[i]);
            } catch (e) {
              c = { number: found[i].number, kind: 'none', text: '', bytes: [], part: '', component: '', error: env.errorText(e) };
            }
            fresh.set(found[i].number, c);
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
      }
      draw();
    }

    function backup() {
      const saved = [...readings.values()].filter((c) => c.kind !== 'none');
      return [
        ...(taken.demo ? ['DEMO, alle Werte sind erfunden\n'] : []),
        ...saved.map((c) => root.CODING.formatBackup(c, taken.date)),
      ].join('\n');
    }

    // ---------- Anzeigen ----------

    function buttons() {
      const { bus } = env.session();
      $('coding-read').hidden = !bus || !!bus.engineOnly;
      $('coding-read').disabled = !!job;
      $('coding-read').textContent = readings.size ? 'Einstellungen neu lesen' : 'Einstellungen lesen';
      $('coding-copy').hidden = !!job || ![...readings.values()].some((c) => c.kind !== 'none');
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

    const item = (name, ...content) => {
      const d = el('div');
      const dd = el('dd');
      dd.append(...content);
      d.append(el('dt', name), dd);
      return d;
    };

    const unsure = (s) => el('p', s, 'warn');

    function details(f, seen) {
      const box = el('dl');
      const several = seen.parts.length > 1;
      for (const p of seen.parts) {
        const unit = env.moduleName({ number: p.number });
        const name = several ? `Jetzt, ${unit}` : 'Jetzt';
        if (p.state) box.append(item(name, el('p', STATES[p.state])));
        else if (p.why) box.append(item(name, el('p', p.why)));
        if (p.change) box.append(item(p.change.on ? 'Einschalten' : 'Ausschalten', el('p', p.change.text)));
        else if (p.state) box.append(item('Umschalten', el('p', f.chance === 'nein' ? 'Bietet die App nicht an.' : 'Nichts zu tun, es ist schon richtig eingestellt.')));
      }
      if (f.needs) box.append(item('Voraussetzung', el('p', f.needs)));
      box.append(item('Risiko', el('p', f.risk === 'gering' ? 'Gering' : 'Mittel', f.risk === 'gering' ? '' : 'warn')));
      if (f.note) box.append(item('Gut zu wissen', el('p', f.note)));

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
      box.append(item('Stelle', ...where));

      box.append(item('Quellen', ...f.sources.map((s) => {
        const p = el('p');
        const a = el('a', s.name);
        a.href = s.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        p.append(a);
        return p;
      })));
      return box;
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
      const read = c && c.kind !== 'none';
      head.append(el('h3', env.moduleName({ number })), el('span', !c ? 'Nicht gefunden' : read ? 'Gelesen' : 'Nicht lesbar', !c || read ? 'soft' : 'warn'));
      card.append(head);
      if (c) card.append(el('p', [c.part, c.component].filter(Boolean).join(', '), 'soft'));
      if (read) card.append(el('p', c.text, 'coding-text'));
      else if (c) card.append(el('p', c.error));
      return card;
    }

    function draw() {
      const open = new Set([...document.querySelectorAll('#coding-functions details[open]')].map((d) => d.dataset.id));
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

    // Nach neuem Verbinden: Das kann ein anderes Auto sein.
    function reset() {
      readings = new Map();
      taken = job = null;
      problem = '';
    }

    // Verbindung weg: Ein laufendes Lesen zählt nicht, fertig Gelesenes bleibt.
    function stop() { job = null; }

    return { draw, reset, stop, read, backup };
  };
})(window);
