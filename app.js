(function () {
  'use strict';
  const { Elm, DemoTransport, connectBle, errorText, PIDS } = window.OBD;
  const $ = (id) => document.getElementById(id);
  const STORE = 'obd-istwerte';

  let elm = null;
  let demo = false;
  let view = 'start';
  let available = [];
  let chosen = new Set();
  let history = {};
  let pollRun = 0;

  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  function showError(message) {
    $('error').textContent = message || '';
    $('error').hidden = !message;
  }

  async function showHelp() {
    $('help').hidden = false;
    let state = 'unbekannt';
    try { state = (await navigator.bluetooth.getAvailability()) ? 'bereit' : 'aus oder nicht erlaubt'; } catch (e) { /* bleibt unbekannt */ }
    $('diag').textContent = `Bluetooth: ${state}. Browser: ${navigator.userAgent}`;
  }

  function show(name) {
    view = name;
    for (const v of ['start', 'codes', 'live', 'car']) $('view-' + v).hidden = v !== name;
    $('tabs').hidden = $('disconnect').hidden = name === 'start';
    for (const b of $('tabs').children) {
      if (b.dataset.view === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    pollRun++;
    if (name === 'live') poll(pollRun);
    if (name === 'car') loadCar();
  }

  // ---------- Verbinden ----------

  async function connect(getTransport, isDemo) {
    showError('');
    $('help').hidden = true;
    $('connect').disabled = $('demo').disabled = true;
    let current = null;
    // Öffnet der Browser die Liste gar nicht, käme sonst nie eine Rückmeldung.
    const helpTimer = isDemo ? 0 : setTimeout(showHelp, 8000);
    try {
      const transport = await getTransport();
      clearTimeout(helpTimer);
      $('help').hidden = true;
      current = new Elm(transport);
      $('state').textContent = 'Auto wird gesucht …';
      await current.init();
      const supported = await current.supportedPids();
      available = PIDS.filter((p) => supported.has(p.pid));
      loadChoice();
      history = {};
      demo = isDemo;
      elm = current;
      elm.onclose = (reason) => {
        elm = null;
        $('state').textContent = 'Nicht verbunden';
        if ($('ask').open) $('ask').close();
        show('start');
        showError(reason);
      };
      if (elm.closed) throw new Error('Verbindung zum Adapter getrennt.');
      $('state').textContent = demo ? 'Demo mit erfundenen Werten' : 'Verbunden';
      buildPicker();
      buildTiles();
      show('codes');
      readCodes();
    } catch (e) {
      elm = null;
      if (current) current.close();
      $('state').textContent = 'Nicht verbunden';
      showError(errorText(e));
      if (e && e.noDevice) showHelp();
    } finally {
      clearTimeout(helpTimer);
      $('connect').disabled = $('demo').disabled = false;
    }
  }

  // ---------- Fehlercodes ----------

  function codeList(title, codes, cls, emptyText) {
    const box = document.createDocumentFragment();
    box.append(el('h3', title));
    if (!codes || !codes.length) { box.append(el('p', emptyText)); return box; }
    const ul = el('ul', null, cls);
    for (const code of codes) {
      const li = el('li');
      li.append(el('b', code), el('span', window.describeCode(code)));
      ul.append(li);
    }
    box.append(ul);
    return box;
  }

  async function readCodes(notice) {
    const car = elm;
    if (!car) return;
    const out = $('codes');
    $('reload').disabled = true;
    $('clear').hidden = true;
    out.replaceChildren(el('p', 'Fehlerspeicher wird ausgelesen …'));
    try {
      const status = await car.status();
      const stored = await car.dtcs(3);
      const pending = await car.dtcs(7);
      const permanent = await car.dtcs(10);
      out.replaceChildren();
      if (notice) out.append(el('p', notice, 'note'));
      if (status) out.append(el('p', status.mil ? 'Motorkontrollleuchte: an' : 'Motorkontrollleuchte: aus', status.mil ? 'bad' : ''));
      out.append(codeList('Gespeichert', stored, '', stored ? 'Keine Fehler im Motorsteuergerät gespeichert.' : 'Keine Antwort vom Auto. Bitte neu auslesen.'));
      out.append(codeList('Vorläufig', pending, 'pending', pending ? 'Keine vorläufigen Fehler.' : 'Dein Auto liefert diese Angabe nicht.'));
      if (permanent && permanent.length) out.append(codeList('Dauerhaft', permanent, '', ''));
      out.append(el('p', 'Ausgelesen werden die genormten, abgasrelevanten Fehler. ABS, Airbag und Komfortsysteme gehören nicht dazu.', 'hint'));
      $('clear').hidden = !((stored && stored.length) || (pending && pending.length));
    } catch (e) {
      out.replaceChildren(el('p', e.message, 'note bad'));
    } finally {
      $('reload').disabled = false;
    }
  }

  async function clearCodes() {
    $('ask').close();
    const car = elm;
    if (!car) return;
    $('clear').disabled = true;
    try {
      const rpm = available.find((p) => p.pid === 0x0c);
      if (!demo && rpm && (await car.value(rpm)) > 0) {
        await readCodes('Nicht gelöscht: Der Motor läuft. Schalte ihn aus, lass die Zündung an und versuche es erneut.');
        return;
      }
      const ok = await car.clearDtcs();
      await readCodes(ok ? 'Das Auto hat das Löschen bestätigt.' : 'Das Auto hat das Löschen nicht bestätigt.');
    } catch (e) {
      $('codes').prepend(el('p', e.message, 'note bad'));
    } finally {
      $('clear').disabled = false;
    }
  }

  // ---------- Istwerte ----------

  function loadChoice() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) { /* Standardauswahl */ }
    chosen = new Set(Array.isArray(saved) ? saved : PIDS.filter((p) => p.std).map((p) => p.pid));
  }

  function buildPicker() {
    $('picker').replaceChildren(...available.map((p) => {
      const label = el('label');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = chosen.has(p.pid);
      box.onchange = () => {
        if (box.checked) chosen.add(p.pid); else chosen.delete(p.pid);
        try { localStorage.setItem(STORE, JSON.stringify([...chosen])); } catch (e) { /* nur nicht gemerkt */ }
        buildTiles();
      };
      label.append(box, el('span', p.name));
      return label;
    }));
  }

  const format = (p, v) => v.toLocaleString('de-DE', { minimumFractionDigits: p.digits, maximumFractionDigits: p.digits });

  function buildTiles() {
    const list = available.filter((p) => chosen.has(p.pid));
    $('tiles').replaceChildren(...list.map((p) => {
      const tile = el('div', null, 'tile');
      tile.id = 'pid-' + p.pid;
      const num = el('div', null, 'num');
      num.append(el('span', '–'), ' ', el('small', p.unit));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 59 30');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'polyline'));
      tile.append(el('div', p.name, 'name'), num, svg, el('div', '', 'range'));
      return tile;
    }));
    if (!list.length) $('tiles').append(el('p', 'Tippe auf Auswählen und wähle mindestens einen Wert.'));
    for (const p of list) if (history[p.pid]) draw(p, history[p.pid].last);
  }

  function record(p, v) {
    const h = history[p.pid] || (history[p.pid] = { points: [], min: v, max: v });
    h.last = v;
    h.min = Math.min(h.min, v);
    h.max = Math.max(h.max, v);
    h.points.push(v);
    if (h.points.length > 60) h.points.shift();
  }

  function draw(p, v) {
    const tile = $('pid-' + p.pid);
    if (!tile) return;
    tile.querySelector('.num span').textContent = v == null ? '–' : format(p, v);
    const h = history[p.pid];
    if (!h) return;
    const lo = Math.min(...h.points);
    // Mindestspanne, damit Messrauschen nicht wie ein großer Ausschlag aussieht
    const span = Math.max(Math.max(...h.points) - lo, Math.abs(lo) * 0.05, 10 ** -p.digits);
    tile.querySelector('polyline').setAttribute('points',
      h.points.map((x, i) => `${i + 60 - h.points.length},${(28 - ((x - lo) / span) * 26).toFixed(1)}`).join(' '));
    tile.querySelector('.range').textContent = `min ${format(p, h.min)}  max ${format(p, h.max)}`;
  }

  async function poll(run) {
    while (run === pollRun && elm) {
      const list = available.filter((p) => chosen.has(p.pid));
      if (!list.length || document.hidden) { await new Promise((r) => setTimeout(r, 300)); continue; }
      for (const p of list) {
        if (run !== pollRun || !elm) return;
        if (!chosen.has(p.pid)) continue;
        try {
          const v = await elm.value(p);
          if (v != null) record(p, v);
          draw(p, v);
        } catch (e) {
          draw(p, null); // einzelner Lesefehler, Verbindungsabbruch läuft über onclose
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    }
  }

  // ---------- Fahrzeug ----------

  async function loadCar() {
    const car = elm;
    const box = $('car');
    const row = (name, value) => { const d = el('div'); d.append(el('dt', name), el('dd', value)); return d; };
    box.replaceChildren(row('Status', 'Wird gelesen …'));
    try {
      const vin = await car.vin();
      const volt = await car.voltage();
      const names = {
        1: 'J1850 PWM', 2: 'J1850 VPW', 3: 'ISO 9141-2', 4: 'KWP2000', 5: 'KWP2000',
        6: 'CAN 11 Bit, 500 kbit/s', 7: 'CAN 29 Bit, 500 kbit/s', 8: 'CAN 11 Bit, 250 kbit/s', 9: 'CAN 29 Bit, 250 kbit/s',
      };
      box.replaceChildren(
        row('Fahrgestellnummer', vin || 'Vom Auto nicht geliefert'),
        row('Spannung am Adapter', volt == null ? 'Nicht verfügbar' : volt.toLocaleString('de-DE') + ' V'),
        row('Protokoll', names[car.protocol] || 'Unbekannt'),
        row('Verfügbare Istwerte in dieser App', String(available.length)),
      );
    } catch (e) {
      box.replaceChildren(row('Fehler', e.message));
    }
  }

  // ---------- Bedienung ----------

  $('nobt').hidden = !!navigator.bluetooth;
  $('connect').disabled = !navigator.bluetooth;
  $('connect').onclick = () => connect(() => connectBle((t) => { $('state').textContent = t; }), false)
    .finally(() => { $('connect').disabled = !navigator.bluetooth; });
  $('demo').onclick = () => connect(async () => new DemoTransport(), true)
    .finally(() => { $('connect').disabled = !navigator.bluetooth; });
  $('disconnect').onclick = () => {
    const car = elm;
    if (!car) return;
    car.close();
    showError('');
  };
  $('reload').onclick = () => readCodes();
  $('clear').onclick = () => $('ask').showModal();
  $('ask-yes').onclick = clearCodes;
  $('ask-no').onclick = () => $('ask').close();
  $('choose').onclick = () => {
    $('picker').hidden = !$('picker').hidden;
    $('choose').textContent = $('picker').hidden ? 'Auswählen' : 'Fertig';
  };
  for (const b of $('tabs').children) b.onclick = () => show(b.dataset.view);
})();
