(function () {
  'use strict';
  const { Elm, DemoTransport, connectBle, bleLog, errorText, PIDS } = window.OBD;
  const { JOURNAL } = window;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const STORE = 'obd-istwerte';
  const STORE_MODE = 'obd-fahrzeug';
  const VIEWS = ['start', 'codes', 'live', 'car', 'modules', 'blocks', 'extras', 'turbo', 'coding', 'service', 'actuators', 'adapter'];
  const ENGINE = 0x01;
  const GEARBOX = 0x02;
  const AIRBAG = 0x15;
  const RADIO = 0x56;
  const VERSION = 13;

  let elm = null;
  let connecting = null; // Adapter, mit dem gerade erst das Auto gesucht wird
  let held = null; // verbunden, aber der VW-Modus klappt nicht: die Karte mit der Ursache ist offen
  let aborted = false; // Suche vom Nutzer abgebrochen

  let demo = false;
  let mode = 'vw';

  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  const row = (name, value) => { const d = el('div'); d.append(el('dt', name), el('dd', value)); return d; };
  const remember = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* nur nicht gemerkt */ } };
  const recall = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };

  // card: { title, text, steps, engine: Motor lesbar, log: Protokoll anbieten, calm: noch kein Fehler }
  function showError(card) {
    if (card) JOURNAL.add(`Meldung: ${[card.title, card.text, ...(card.steps || [])].filter(Boolean).join(' / ')}`);
    $('error').hidden = !card;
    const { title = '', text = '', steps = [], engine = false, log = false, calm = false } = card || {};
    $('error-title').textContent = title;
    $('error-title').hidden = !title;
    $('error-text').textContent = text;
    $('error-text').classList.toggle('bad', !title && !calm);
    $('error-steps').replaceChildren(...steps.map((s) => el('li', s)));
    $('error-steps').hidden = !steps.length;
    $('engine-box').hidden = !engine;
    $('faillog').hidden = !log;
    logBox();
    if (card && !calm) $('error').scrollIntoView({ block: 'nearest' });
  }

  async function showHelp() {
    $('help').hidden = false;
    let state = 'unbekannt';
    try { state = (await navigator.bluetooth.getAvailability()) ? 'bereit' : 'aus oder nicht erlaubt'; } catch (e) { /* bleibt unbekannt */ }
    $('diag').textContent = `Bluetooth: ${state}. Browser: ${navigator.userAgent}`;
    JOURNAL.add(`Hilfe zur leeren Liste gezeigt, Bluetooth: ${state}`);
  }

  let view = 'start';

  function show(name) {
    if (!['start', 'extras'].includes(view)) JOURNAL.add(`Zuletzt zu sehen: ${screenText()}`);
    view = name;
    JOURNAL.add(`Ansicht: ${name}`);
    for (const v of VIEWS) $('view-' + v).hidden = v !== name;
    $('trouble').hidden = !elm || name === 'start';
    $('mark-box').hidden = true;
    $('tabs').hidden = !elm || name === 'start'; // die Extras lassen sich auch ohne Auto ansehen
    $('disconnect').hidden = !(connecting || elm || held);
    for (const b of $('tabs').children) {
      b.hidden = b.dataset.mode !== mode || (b.dataset.view === 'extras' && !extras.areas.length);
      if (b.dataset.view === (extras.find(name) ? 'extras' : name)) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    extras.leave();
    pollRun++;
    blockRun++;
    if (name === 'start') $('last-report').hidden = !results.length;
    if (name === 'live') poll(pollRun);
    if (name === 'car') loadCar();
    if (name === 'blocks') startBlocks();
    if (name === 'extras') $('extras-back').hidden = !!elm;
    if (extras.find(name)) extras.find(name).ui.draw();
    if (name === 'adapter') loadAdapter();
  }

  // ---------- Kopieren ----------

  async function copyText(text, button) {
    try {
      await navigator.clipboard.writeText(text);
      const label = button.dataset.label || (button.dataset.label = button.textContent);
      button.textContent = 'Kopiert';
      clearTimeout(button.timer);
      button.timer = setTimeout(() => { button.textContent = label; }, 2000);
    } catch (e) {
      $('copytext').value = text;
      $('copybox').showModal();
      $('copytext').focus();
      $('copytext').setSelectionRange(0, text.length);
    }
  }

  // ---------- Protokoll ----------

  const canShare = (() => {
    try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }); } catch (e) { return false; }
  })();

  // Was gerade auf dem Bildschirm steht, in einer Zeile
  function screenText() {
    const box = $('view-' + view);
    let text = box.innerText || '';
    // Von Auswahllisten nur den gewählten Eintrag
    for (const s of box.querySelectorAll('select')) if (s.innerText) text = text.replace(s.innerText, () => (s.selectedOptions[0] ? `[${s.selectedOptions[0].textContent}]` : ''));
    return text.replace(/\s*\n\s*/g, ' | ').trim().slice(0, 4000);
  }

  // Was der Browser kann. Steht vor jeder Verbindung.
  function environment() {
    const has = (x) => (x ? 'ja' : 'nein');
    return [
      `OBD Diagnose, Version ${VERSION}, ${new Date().toLocaleString('de-DE')}`,
      `Browser: ${navigator.userAgent}`,
      `Bildschirm ${window.innerWidth} x ${window.innerHeight}, Bluetooth ${has(navigator.bluetooth)}, Bildschirmsperre ${has(navigator.wakeLock)}, Teilen ${has(canShare)}, online ${has(navigator.onLine)}`,
    ].join('\n');
  }

  function trouble(where, e) {
    const extra = ['name', 'kind', 'code', 'state', 'hung', 'hang', 'clean'].filter((k) => e && e[k] !== undefined).map((k) => `${k}=${e[k]}`).join(', ');
    const stack = e && e.stack ? String(e.stack).split('\n').slice(0, 6).map((l) => l.trim()).join(' < ') : '';
    JOURNAL.add(`FEHLER bei ${where}: ${errorText(e)}${extra ? ` (${extra})` : ''}${stack ? ` [${stack}]` : ''}`);
  }

  // Zurückgehaltene Zeilen gehören mit hinein, bevor das Protokoll gelesen oder die Seite verlassen wird.
  function flushLog() {
    const car = connecting || elm || held;
    if (car) car.unsettled();
    JOURNAL.save();
  }

  // Der Kasten auf der Startseite meint immer die echten Verbindungen, auch wenn zuletzt die Demo lief.
  function logText(button) {
    const invented = demo && !button.closest('#old-log');
    flushLog();
    const parts = [environment(), `Zustand: ${$('state').textContent}, Ansicht: ${view}${invented ? ', DEMO mit erfundenen Werten' : ''}`];
    if (results.length && scanInfo && scanInfo.demo === invented) parts.push('', report());
    parts.push('', JOURNAL.text(invented));
    return parts.join('\n');
  }

  function shareLog(button) {
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const name = `obd-protokoll-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.txt`;
    const text = logText(button);
    navigator.share({ files: [new File([text], name, { type: 'text/plain' })] }).catch((e) => {
      if (e && e.name === 'AbortError') return; // selbst geschlossen
      trouble('Teilen', e);
      copyText(text, button);
    });
  }

  // Auf der Startseite steht das gespeicherte Protokoll bereit, auch nach dem Neuladen.
  function logBox() { $('old-log').hidden = !JOURNAL.has() || !$('faillog').hidden; }

  // ---------- Verbinden ----------

  const setState = (text) => {
    if ($('state').textContent !== text) JOURNAL.add(`Status: ${text}`);
    $('state').textContent = text;
  };

  function buttons(working) {
    $('connect').disabled = working || !navigator.bluetooth;
    $('connect').textContent = held ? 'Erneut versuchen' : 'Verbinden';
    $('demo').disabled = $('mode').disabled = $('engine-only').disabled = $('open-extras').disabled = working;
    $('disconnect').textContent = working ? 'Abbrechen' : 'Trennen';
    $('disconnect').hidden = !(connecting || elm || held);
    stayAwake(working || !!elm || !!held);
  }

  // Sperrt sich das iPhone, hält iOS die Seite an und die Bluetooth-Verbindung bricht ab.
  // Der erste Aufruf muss direkt beim Tippen auf „Verbinden“ kommen, sonst lehnt der Browser ihn ab.
  let awake = null;
  function stayAwake(on) {
    if (on === !!awake) return;
    if (!on) {
      awake.then((lock) => lock && lock.release()).catch(() => {});
      awake = null;
      return;
    }
    awake = (async () => {
      const lock = await navigator.wakeLock.request('screen');
      JOURNAL.add('Bildschirm bleibt an');
      return lock;
    })().catch((e) => {
      JOURNAL.add(`Bildschirm lässt sich nicht anhalten: ${errorText(e)}`);
      // Eigene Funktion von Bluefy als Ersatz. Was false bedeutet, ist nicht beschrieben, laut den meisten Projekten: anlassen.
      try { navigator.bluetooth.setScreenDimEnabled(false); } catch (e) { /* dann geht der Bildschirm wie gewohnt aus */ }
      return null;
    });
  }

  // Im Hintergrund erlischt die Sperre von selbst.
  document.addEventListener('visibilitychange', () => {
    JOURNAL.add(document.hidden ? 'App im Hintergrund' : 'App wieder vorn');
    if (document.hidden) flushLog();
    if (document.hidden || !awake) return;
    stayAwake(false);
    stayAwake(true);
  });

  // Ab hier ist der Adapter verbunden und die Suche nach dem Auto läuft, abbrechbar.
  function begin(car) {
    held = null;
    car.onclose = null;
    connecting = car;
    aborted = false;
    buttons(true);
    window.scrollTo(0, 0);
  }

  // Das Auto wurde nicht vollständig erreicht, der Adapter bleibt aber für einen neuen Versuch verbunden.
  function hold(car) {
    connecting = null;
    held = car;
    car.onclose = () => {
      held = null;
      setState('Nicht verbunden');
      $('engine-box').hidden = true;
      buttons(false);
    };
  }

  function ready(car) {
    if (car.closed) throw new Error(LOST);
    connecting = null;
    elm = car;
    elm.onclose = lostConnection;
    showError(null);
    setState(demo ? 'Demo mit erfundenen Werten' : 'Verbunden');
  }

  async function connect(getTransport, isDemo) {
    if (held && demo !== isDemo) held.close();
    let car = held;
    mode = $('mode').querySelector('input:checked').value;
    readOnly = false;
    if (car) JOURNAL.add('===== Erneuter Versuch');
    else JOURNAL.begin(`${isDemo ? 'DEMO' : 'Verbinden'}, Modus ${mode}`, isDemo);
    JOURNAL.add(environment());
    showError(null);
    $('help').hidden = true;
    buttons(true);
    // Öffnet der Browser die Liste gar nicht, käme sonst nie eine Rückmeldung.
    const helpTimer = isDemo || car ? 0 : setTimeout(showHelp, 8000);
    try {
      if (!car) {
        demo = isDemo;
        // Ab der Auswahl passt die Hilfe zur leeren Liste nicht mehr, das Koppeln darf dauern.
        car = new Elm(await getTransport(() => { clearTimeout(helpTimer); $('help').hidden = true; }));
        car.onnote = JOURNAL.add;
      }
      begin(car);
      setState('Adapter wird vorbereitet …');
      await car.reset();
      setState('Auto wird gesucht …');
      if (mode === 'vw') await enterVw(car);
      else {
        await car.connectObd(setState);
        await enterObd(car);
      }
    } catch (e) {
      failed(car, e);
    } finally {
      clearTimeout(helpTimer);
      buttons(false);
    }
  }

  async function enterVw(car) {
    const newBus = new window.VW.VwBus(car);
    try {
      await newBus.start(setState);
    } catch (e) {
      if (car.closed) throw e;
      trouble('VW-Verbindung', e);
      await explain(car, e);
      return;
    }
    enterModules(car, newBus);
  }

  function enterModules(car, newBus) {
    ready(car);
    bus = newBus;
    chain = Promise.resolve();
    resetModules();
    show('modules');
  }

  async function enterObd(car) {
    const supported = await car.supportedPids();
    ready(car);
    available = PIDS.filter((p) => supported.has(p.pid));
    loadChoice();
    history = {};
    buildPicker();
    buildTiles();
    show('codes');
    readCodes();
  }

  // Ohne neues Verbinden vom VW-Modus zum Motor. Die gemerkte Auswahl auf der Startseite bleibt.
  async function engineOnly() {
    const car = held;
    if (!car) return;
    begin(car);
    setState('Motor wird gelesen …');
    try {
      if (await enterLine(car)) return;
      mode = 'obd';
      readOnly = true;
      await enterObd(car);
    } catch (e) {
      if (car.closed) failed(car, e);
      else {
        hold(car);
        setState('Adapter verbunden, Motor antwortet nicht');
        showError({ title: 'Der Motor antwortet gerade nicht', text: errorText(e), steps: [IGNITION, 'Tippe dann noch einmal auf „Nur den Motor lesen“.'], engine: true, log: true });
      }
    } finally {
      buttons(false);
    }
  }

  // VW-Fehlercodes und Messwertblöcke des Motors über die K-Leitung. Klappt das nicht, bleibt Standard-OBD2.
  async function enterLine(car) {
    if (!['4', '5'].includes(car.protocol)) return false;
    const line = new window.VW.EngineLine(car);
    try {
      await line.start(setState);
    } catch (e) {
      if (car.closed) throw e;
      car.note('Motor nur über Standard-OBD2: ' + errorText(e));
      setState('Motor wird über Standard-OBD2 gelesen …');
      if (!(await car.resume())) throw new Error('Der Motor hat zuletzt nicht mehr geantwortet.');
      return false;
    }
    mode = 'vw';
    enterModules(car, line);
    return true;
  }

  function failed(car, e) {
    const cancelled = car && aborted;
    if (!cancelled) trouble('Verbinden', e);
    const gone = car && car.closed;
    connecting = elm = bus = null;
    if (car) car.close();
    setState('Nicht verbunden');
    showError(cancelled ? null : { text: errorText(e), steps: gone ? RESTART : [], log: !!car || bleLog.length > 0 });
    if (e && e.noDevice) showHelp();
  }

  function lostConnection(reason) {
    JOURNAL.add(`Verbindung beendet: ${reason}`);
    elm = null;
    bus = null;
    scan = null;
    extras.stop();
    scanUi(false);
    setState('Nicht verbunden');
    for (const d of document.querySelectorAll('dialog[open]:not([data-keep])')) d.close(); // die Warnung „Zündung aus“ bleibt
    show('start');
    showError({ text: reason, log: true });
    buttons(false);
  }

  async function disconnect() {
    const car = connecting || elm || held;
    if (!car) return;
    // Läuft im Auto noch etwas, etwa ein Stellgliedtest, muss die App es beenden, solange sie verbunden ist.
    if (car === elm && bus && bus.working) {
      extras.leave();
      $('disconnect').disabled = true;
      setState('Der laufende Vorgang wird beendet …');
      await Promise.race([bus.working, sleep(30000)]); // meist unter einer Sekunde, Speichern dauert länger
      $('disconnect').disabled = false;
      if (car !== elm) return; // Verbindung ist inzwischen von selbst abgebrochen
    }
    const keepCard = car === held; // Ursache und Protokoll bleiben lesbar
    aborted = !!connecting;
    connecting = null;
    car.close();
    if (!keepCard) showError(null);
  }

  // ---------- Ursache suchen, wenn der VW-Modus nicht klappt ----------

  const LOST = 'Verbindung zum Adapter getrennt.';
  const IGNITION = 'Schalte die Zündung ganz ein, bis die Lampen im Kombiinstrument leuchten. Nur das Radio reicht nicht. Der Motor kann aus bleiben.';
  const PLUG = 'Drück den Adapter fest in die Buchse.';
  const RETRY = 'Tippe auf „Erneut versuchen“.';
  const SEND_LOG = 'Klappt es wieder nicht, kopiere das Protokoll. Darin steht, wo es hängt.';
  const RESTART = ['Zieh den Adapter ab, warte 10 Sekunden und steck ihn wieder fest ein.', IGNITION, 'Tippe auf „Verbinden“.'];

  async function explain(car, problem) {
    setState('Ich prüfe, woran es liegt …');
    showError({ text: 'Die Steuergeräte sind nicht erreichbar. Ich prüfe, woran es liegt …', calm: true });
    const check = await car.diagnose(setState);
    if (car.closed) throw new Error(LOST);
    const engine = check.can === 'ok' || check.kline === 'ok';
    const found = verdict(problem, check, engine, car.chip);
    car.note(`Prüfung: ${volts(check.voltage)}, CAN ${check.can}, K-Leitung ${check.kline}, Art ${problem.kind || 'unbekannt'}${problem.hung ? ' nach Hänger' : ''}, Meldung: ${errorText(problem)}`);
    car.note(`Vermutung: ${found.title}`);
    hold(car);
    setState(engine ? 'Adapter verbunden, nur Motor erreichbar' : 'Adapter verbunden, Auto antwortet nicht');
    showError({ ...found, engine, log: true });
  }

  function verdict({ kind, hung }, { voltage, can, kline }, engine, chip) {
    const weak = voltage != null && voltage < 11;
    const weakStep = weak && engine ? [`Der Adapter misst nur ${volts(voltage)}. Eine schwache Batterie kann die Verbindung stören.`] : [];

    // Zu langsam heißt: Ein Steuergerät hat geantwortet, die Zündung ist also an.
    if (kind === 'slow') {
      return {
        title: 'Bluetooth war zu langsam',
        text: 'Das Auto antwortet. Für das VW-Protokoll muss jede Antwort aber in etwa einer Zehntelsekunde ankommen, und das hat nicht geklappt.',
        steps: ['Halte das iPhone nah an den Adapter und schließe andere Apps, die Bluetooth nutzen.', RETRY, ...weakStep,
          'Bleibt es dabei, ist vermutlich der Adapter zu langsam für die übrigen Steuergeräte.'],
      };
    }
    if (engine && (kind === 'adapter' || can === 'hang' || hung)) {
      if (chip) {
        return {
          title: 'Die übrigen Steuergeräte sind nicht erreichbar',
          text: 'Der Motor antwortet, die Zündung ist also an. Dein Adapter ist für das VW-Protokoll gebaut, trotzdem hat es nicht geklappt. Du brauchst deshalb keinen anderen.',
          steps: ['Zieh den Adapter ab, warte 10 Sekunden, steck ihn wieder fest ein und verbinde neu.', ...weakStep, SEND_LOG],
        };
      }
      return {
        title: 'Dein Adapter kann das VW-Protokoll wohl nicht',
        text: `Der Motor antwortet, die Zündung ist also an. ${can === 'hang'
          ? 'Auf dem CAN-Bus, über den die übrigen Steuergeräte laufen, hängt sich der Adapter aber auf.'
          : 'Sobald die App die übrigen Steuergeräte anspricht, macht der Adapter aber nicht mit.'} Für die übrigen Steuergeräte brauchst du vermutlich einen anderen Adapter.`,
        steps: ['Den Motor kannst du schon jetzt auslesen.', 'Kopiere das Protokoll und lass es prüfen, bevor du etwas kaufst.', ...weakStep],
      };
    }
    if (engine && (can === 'error' || (kind === 'bus' && can !== 'ok'))) {
      return {
        title: 'Auf dem CAN-Bus antwortet niemand',
        text: 'Der Motor antwortet, die übrigen Steuergeräte sind aber nicht erreichbar. Vermutlich hat der Adapter schlechten Kontakt in der Buchse, oder sein CAN-Teil funktioniert nicht.',
        steps: [PLUG, RETRY, ...weakStep, SEND_LOG],
      };
    }
    if (engine) {
      return {
        title: 'Die übrigen Steuergeräte antworten nicht',
        text: 'Der Motor antwortet, über das VW-Protokoll meldet sich aber niemand. Vielleicht nutzt dein Auto ein neueres Protokoll, das ist bei Modellen ab etwa 2010 üblich. Es kann auch am Adapter liegen.',
        steps: ['Prüfe, ob die Lampen im Kombiinstrument leuchten.', RETRY, ...weakStep, SEND_LOG],
      };
    }
    if (weak) {
      return {
        title: 'Am Adapter kommt zu wenig Spannung an',
        text: `Der Adapter misst nur ${volts(voltage)}, normal sind etwa 12 V oder mehr. Vermutlich ist die Batterie schwach, oder der Adapter hat schlechten Kontakt.`,
        steps: [PLUG, 'Lass die Batterie prüfen oder lade sie.', IGNITION, RETRY],
      };
    }
    if (voltage == null) {
      return {
        title: 'Das Auto antwortet nicht',
        text: 'Auch die Spannung konnte der Adapter nicht messen. Vermutlich sitzt er nicht richtig in der Buchse, oder die Zündung ist aus.',
        steps: [PLUG, IGNITION, RETRY, SEND_LOG],
      };
    }
    if (voltage >= 13.2) {
      return {
        title: 'Das Auto antwortet nicht',
        text: `Der Adapter misst ${volts(voltage)}, der Motor läuft also vermutlich. Trotzdem antwortet kein Steuergerät. Wahrscheinlich liegt es am Adapter oder am Kontakt in der Buchse.`,
        steps: ['Zieh den Adapter ab, warte 10 Sekunden und steck ihn wieder fest ein.', 'Verbinde ihn dann neu.', SEND_LOG],
      };
    }
    return {
      title: 'Das Auto antwortet nicht',
      text: `Der Adapter hat Strom (${volts(voltage)}), aber kein Steuergerät antwortet. Wahrscheinlich ist die Zündung aus.${can === 'hang' || kline === 'hang'
        ? ' Der Adapter hat sich dabei aufgehängt, vermutlich weil niemand geantwortet hat.' : ''}`,
      steps: [IGNITION, PLUG, RETRY, SEND_LOG],
    };
  }

  // ---------- Kacheln mit Verlauf ----------

  function makeTile(name, unit) {
    const tile = el('div', null, 'tile');
    const num = el('div', null, 'num');
    num.append(el('span', '–'), ' ', el('small', unit));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 59 30');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'polyline'));
    tile.append(el('div', name, 'name'), num, svg, el('div', '', 'range'));
    return tile;
  }

  // Minimum und Maximum werden als fertiger Text gemerkt, so passen die Nachkommastellen immer.
  function addPoint(h, v, text) {
    if (!h.points) Object.assign(h, { points: [], min: v, max: v, minText: text, maxText: text });
    h.last = text;
    if (v < h.min) { h.min = v; h.minText = text; }
    if (v > h.max) { h.max = v; h.maxText = text; }
    h.points.push(v);
    if (h.points.length > 60) h.points.shift();
  }

  function drawTile(tile, h, text, step) {
    tile.querySelector('.num span').textContent = text;
    if (!h || !h.points) return;
    const lo = Math.min(...h.points);
    // Mindestspanne, damit Messrauschen nicht wie ein großer Ausschlag aussieht
    const span = Math.max(Math.max(...h.points) - lo, Math.abs(lo) * 0.05, step);
    tile.querySelector('polyline').setAttribute('points',
      h.points.map((x, i) => `${i + 60 - h.points.length},${(28 - ((x - lo) / span) * 26).toFixed(1)}`).join(' '));
    tile.querySelector('.range').textContent = `min ${h.minText}  max ${h.maxText}`;
  }

  // ---------- Standard-OBD2: Fehlercodes ----------

  let available = [];
  let chosen = new Set();
  let history = {};
  let pollRun = 0;
  let readOnly = false; // aus dem VW-Modus gekommen: Dort heißt es, dass nur gelesen wird. Dann gibt es auch kein Löschen.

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
      $('clear').hidden = readOnly || !((stored && stored.length) || (pending && pending.length));
    } catch (e) {
      trouble('Fehlercodes lesen', e);
      out.replaceChildren(el('p', errorText(e), 'note bad'));
    } finally {
      $('reload').disabled = false;
    }
  }

  async function clearCodes() {
    $('ask').close();
    const car = elm;
    if (!car || readOnly) return;
    $('clear').disabled = true;
    try {
      const rpm = available.find((p) => p.pid === 0x0c);
      const speed = demo ? 0 : rpm ? await car.value(rpm) : null;
      if (speed !== 0) {
        await readCodes(speed == null
          ? 'Nicht gelöscht: Die Drehzahl lässt sich gerade nicht lesen. Ohne sie weiß die App nicht, ob der Motor aus ist.'
          : 'Nicht gelöscht: Der Motor läuft. Schalte ihn aus, lass die Zündung an und versuche es erneut.');
        return;
      }
      const ok = await car.clearDtcs();
      await readCodes(ok ? 'Das Auto hat das Löschen bestätigt.' : 'Das Auto hat das Löschen nicht bestätigt.');
    } catch (e) {
      trouble('Fehlercodes löschen', e);
      $('codes').prepend(el('p', errorText(e), 'note bad'));
    } finally {
      $('clear').disabled = false;
    }
  }

  // ---------- Standard-OBD2: Istwerte ----------

  function loadChoice() {
    let saved = null;
    try { saved = JSON.parse(recall(STORE)); } catch (e) { /* Standardauswahl */ }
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
        remember(STORE, JSON.stringify([...chosen]));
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
      const tile = makeTile(p.name, p.unit);
      tile.id = 'pid-' + p.pid;
      return tile;
    }));
    if (!list.length) $('tiles').append(el('p', 'Tippe auf Auswählen und wähle mindestens einen Wert.'));
    for (const p of list) if (history[p.pid]) draw(p, history[p.pid].last);
  }

  function draw(p, text) {
    const tile = $('pid-' + p.pid);
    if (tile) drawTile(tile, history[p.pid], text, 10 ** -p.digits);
  }

  // Alle paar Sekunden steht im Protokoll auch, was die App aus den Rohdaten gemacht hat.
  let shownAt = 0;
  function logShown(name, box) {
    if (Date.now() - shownAt < 5000) return;
    shownAt = Date.now();
    JOURNAL.add(`Angezeigt, ${name}: ${[...box.querySelectorAll('.tile:not([hidden])')].map((t) => `${t.querySelector('.name').textContent} ${t.querySelector('.num').textContent}`).join(' | ')}`);
  }

  async function poll(run) {
    shownAt = 0;
    while (run === pollRun && elm) {
      const list = available.filter((p) => chosen.has(p.pid));
      if (!list.length || document.hidden) { await sleep(300); continue; }
      for (const p of list) {
        if (run !== pollRun || !elm) return;
        if (!chosen.has(p.pid)) continue;
        try {
          const v = await elm.value(p);
          if (v != null) addPoint(history[p.pid] || (history[p.pid] = {}), v, format(p, v));
          draw(p, v == null ? '–' : format(p, v));
        } catch (e) {
          trouble(p.name, e);
          draw(p, '–'); // einzelner Lesefehler, Verbindungsabbruch läuft über onclose
          await sleep(200);
        }
      }
      logShown('Istwerte', $('tiles'));
    }
  }

  // ---------- Standard-OBD2: Fahrzeug ----------

  const volts = (v) => (v == null ? 'Nicht verfügbar' : v.toLocaleString('de-DE') + ' V');

  async function loadCar() {
    const car = elm;
    const box = $('car');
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
        row('Spannung am Adapter', volts(volt)),
        row('Protokoll', names[car.protocol] || 'Unbekannt'),
        row('Verfügbare Istwerte in dieser App', String(available.length)),
      );
    } catch (e) {
      trouble('Fahrzeugdaten', e);
      box.replaceChildren(row('Fehler', errorText(e)));
    }
  }

  // ---------- VW: immer nur ein Vorgang am Bus ----------

  // Zwischen zwei Nachrichten an ein Steuergerät darf nichts anderes gesendet werden.
  // Auslesen, Messwerte und Spannungsabfrage laufen deshalb streng nacheinander.
  let bus = null;
  let chain = Promise.resolve();

  function exclusive(fn) {
    const result = chain.then(fn);
    chain = result.catch(() => {});
    return result;
  }

  let moduleList = null;

  async function getModules(current, onStep, stopped) {
    if (!moduleList) {
      const found = await current.modules(onStep, stopped);
      if (current !== bus || !found) return [];
      if (!found.some((m) => !m.blocked)) return []; // nicht merken, sonst bliebe die Liste leer, bis man neu verbindet
      moduleList = found;
      JOURNAL.add(`Gefunden: ${found.map((m) => `${moduleName(m)} (Bus ${hex2(m.address)}${m.status == null ? '' : `, Status ${hex2(m.status)}`}${m.blocked ? ', gesperrt' : ''})`).join(', ')}`);
    }
    return moduleList;
  }

  // Ohne Verzeichnis des Gateways ist oft nur die Busadresse bekannt, nicht die übliche Nummer.
  const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
  const moduleName = (m) => (m.number == null ? `Steuergerät mit Busadresse ${hex2(m.address)}` : window.VWDATA.moduleName(m.number));
  const address = (m) => (m.number == null ? '' : `Adresse ${hex2(m.number)}`);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // ---------- VW: Steuergeräte ----------

  let scan = null; // läuft gerade: { stop }
  let results = []; // { module, res }, bleibt nach dem Trennen für den Bericht erhalten
  let scanInfo = null;

  function resetModules() {
    moduleList = null;
    results = [];
    scanInfo = null;
    selection = { module: null, block: 1 };
    blockHistory = [];
    extras.reset();
    $('modules').replaceChildren();
    $('scan').textContent = bus.engineOnly ? 'Motor auslesen' : 'Steuergeräte auslesen';
    $('scan-intro').textContent = bus.engineOnly
      ? 'Dein Adapter erreicht nur den Motor. Die App liest dort die VW-Fehlercodes, unter „Messwerte“ findest du Ladedruck, Luftmasse und mehr. Lies die Fehler nur im Stand aus. Es wird nur gelesen, nichts gelöscht oder verändert.'
      : 'Lies nur im Stand aus, nicht während der Fahrt. Die App fragt die verbauten Steuergeräte nacheinander nach gespeicherten Fehlern, nur Bremsen und Airbag nicht. Das kann einige Minuten dauern, lass die App so lange offen. Es wird nur gelesen, nichts gelöscht oder verändert.';
    $('scan-intro').hidden = false;
    $('scan-summary').hidden = $('copy-report').hidden = $('no-gearbox').hidden = true;
  }

  function scanUi(running) {
    $('scan').hidden = running;
    $('scan-progress').hidden = !running;
    $('scan-stop').disabled = false;
    $('scan-bar').removeAttribute('value');
  }

  async function runScan() {
    const current = bus;
    if (!current || scan) return;
    const job = { stop: false };
    scan = job;
    const step = (text) => {
      if (scan !== job || job.stop) return;
      if (!text.includes('%')) JOURNAL.add(`Auslesen: ${text}`);
      $('scan-step').textContent = text;
    };
    results = [];
    scanInfo = { date: new Date(), demo, total: 0, stopped: false };
    $('modules').replaceChildren();
    $('scan-intro').hidden = $('scan-summary').hidden = $('copy-report').hidden = $('no-gearbox').hidden = true;
    scanUi(true);
    step('Steuergeräte werden gesucht …');
    let failure = null;
    try {
      await exclusive(async () => {
        const all = await getModules(current, step, () => job.stop || scan !== job);
        const list = all.filter((m) => !m.blocked);
        scanInfo.total = list.length;
        const readOne = async (m) => {
          let res;
          try {
            res = await current.readModule(m);
          } catch (e) {
            trouble(moduleName(m), e);
            res = { part: '', component: '', codes: null, error: errorText(e) };
          }
          JOURNAL.add(`Ergebnis ${moduleName(m)}, Bus ${hex2(m.address)}: ${partLine(m, res)}; ${res.codes ? `${res.codes.length} Fehler ${res.codes.map((c) => `${c.code}/${hex2(c.status)}`).join(' ')}` : unreadText(m, res)}`);
          if (scan !== job) return; // Verbindung weg: der letzte Versuch zählt nicht als Ergebnis
          const card = moduleCard(m, res);
          results.push({ module: m, res, card });
          $('modules').append(card);
        };
        for (let i = 0; i < list.length && !job.stop && scan === job; i++) {
          step(`${moduleName(list[i])} wird gelesen, ${i + 1} von ${list.length}`);
          $('scan-bar').value = i / list.length;
          await readOne(list[i]);
        }
        // Gesperrte Geräte kosten keine Zeit. Sie stehen auch nach einem Abbruch da, sonst wirkten sie wie geprüft.
        for (const m of all) if (m.blocked && scan === job) await readOne(m);
      });
    } catch (e) {
      trouble('Auslesen', e);
      failure = errorText(e);
    }
    if (scan !== job) return;
    scan = null;
    const asked = results.filter(({ res }) => !res.blocked);
    scanInfo.stopped = job.stop && (!scanInfo.total || asked.length < scanInfo.total);
    scanUi(false);
    $('scan').textContent = 'Neu auslesen';
    if (failure) {
      moduleList = null;
      $('modules').replaceChildren(el('p', failure, 'note bad'));
      return;
    }
    const rank = ({ module, res }) => (res.codes ? (res.codes.length ? 0 : 2) : res.blocked && module.status !== FAULTY ? 3 : 1);
    results = results.map((r, i) => [r, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([r]) => r);
    showResults();
    $('scan-summary').hidden = false;
    $('copy-report').hidden = !results.length;
    $('no-gearbox').hidden = current.engineOnly || scanInfo.stopped || !asked.length || results.some(({ module }) => module.number === GEARBOX);
  }

  function showResults() {
    $('modules').replaceChildren(...results.map((r) => r.card)); // dieselben Karten, damit Aufgeklapptes offen bleibt
    $('scan-summary').textContent = summary();
  }

  // Im Bereich „Service“ wurden Codes gelöscht. Karte und Bericht zeigen sonst weiter den alten Stand.
  // codes: neu gelesene Codes, null wenn unklar ist, was jetzt im Steuergerät steht
  function onCleared(module, codes) {
    if (!codes && !bus) showError({ text: `Beim Löschen in „${moduleName(module)}“ ging die Verbindung verloren. Verbinde dich neu und lies dort noch einmal aus.`, log: true });
    const entry = results.find((r) => r.module.number === module.number && r.module.address === module.address);
    if (!entry || scan) return;
    const time = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    entry.res = { ...entry.res, codes, error: codes ? '' : 'Unklar, ob gelöscht wurde. Lies neu aus.', note: codes ? `Gelöscht und neu gelesen um ${time} Uhr.` : '' };
    entry.card = moduleCard(module, entry.res);
    showResults();
  }

  function summary() {
    const asked = results.filter(({ res }) => !res.blocked);
    const read = asked.filter(({ res }) => res.codes);
    const faulty = read.filter(({ res }) => res.codes.length);
    const total = faulty.reduce((n, { res }) => n + res.codes.length, 0);
    const lost = asked.length - read.length;
    const names = (list) => list.map(({ module }) => module).sort((a, b) => a.number - b.number).map(moduleName).join(', ').replace(/, ([^,]*)$/, ' und $1');
    const blocked = results.filter(({ res }) => res.blocked);
    const reported = results.filter(({ module, res }) => !res.codes && module.status === FAULTY);
    const parts = [];
    if (scanInfo.stopped && !scanInfo.total) parts.push('Suche abgebrochen.');
    else if (scanInfo.stopped) parts.push(`Abgebrochen nach ${asked.length} von ${scanInfo.total} Steuergeräten.`);
    if (!asked.length && !scanInfo.stopped) parts.push('Es hat kein Steuergerät geantwortet. Ist die Zündung an?');
    if (total) parts.push(`${count(total, 'Fehler', 'Fehler')} in ${count(faulty.length, 'Steuergerät', 'Steuergeräten')}.`);
    else if (read.length) parts.push(read.length === 1 ? 'Keine Fehler im gelesenen Steuergerät.' : `Keine Fehler in den ${read.length} gelesenen Steuergeräten.`);
    if (lost) parts.push(`${count(lost, 'Steuergerät war', 'Steuergeräte waren')} nicht lesbar, dort können trotzdem Fehler gespeichert sein.`);
    if (blocked.length) parts.push(`Nicht geprüft: ${names(blocked)}.`);
    if (reported.length) parts.push(`Laut Gateway sind Fehler gespeichert in: ${names(reported)}.`);
    return parts.join(' ');
  }

  const NO_TEXT = 'Keine Beschreibung in der App. Suche nach dem Code zusammen mit VW.';
  const reason = (res) => res.error || 'Das Steuergerät hat nicht geantwortet.';
  // Status im Verzeichnis des Gateways. Am echten Golf stimmte er bei allen Steuergeräten, die sich lesen ließen.
  const FAULTY = 5;
  const GATEWAY_SAYS = { 1: 'Laut Gateway ist dort kein Fehler gespeichert.', [FAULTY]: 'Laut Gateway sind dort Fehler gespeichert.' };
  // Was es zu einem nicht gelesenen Steuergerät zu sagen gibt
  const unread = (m, res) => [
    res.blocked ? 'Nicht angesprochen' : 'Nicht lesbar', reason(res), GATEWAY_SAYS[m.status],
    m.number === RADIO && 'Ein Nachrüstradio beantwortet diese Abfrage meist nicht.',
  ].filter(Boolean);
  const unreadText = (m, res) => { const [title, ...notes] = unread(m, res); return `${title}: ${notes.join(' ')}`; };
  // Manche Kombiinstrumente nennen im Gerätenamen die Fahrgestellnummer und die Nummer der Wegfahrsperre.
  // Beides gehört nicht in einen Bericht, den man weitergibt.
  const withoutIds = (x) => String(x || '').replace(/[A-HJ-NPR-Z0-9]{13}\d{4}|[A-Z]{2}[A-Z0-9]\dZ\d[A-Z]\d{7}/g, '').replace(/\s+/g, ' ').trim();
  const partLine = (m, res) => [address(m), res.part, res.component].map(withoutIds).filter(Boolean).join(', ');

  function fault(m, c) {
    const d = window.VWDATA.describe(m.number, c.code);
    const type = window.VWDATA.faultType(c.status);
    return { code: d.code, text: d.text || NO_TEXT, type: type.text, state: type.sporadic ? 'sporadisch' : 'momentan vorhanden', sporadic: type.sporadic };
  }

  function moduleCard(m, res) {
    const card = el('article', null, 'module');
    const head = el('div', null, 'head');
    const faults = res.codes || [];
    const [title, ...notes] = res.codes ? [] : unread(m, res);
    const status = title ? el('span', title, res.blocked ? 'soft' : 'warn')
      : faults.length ? el('span', count(faults.length, 'Fehler', 'Fehler'), 'bad') : el('span', 'Keine Fehler', 'soft');
    head.append(el('h3', moduleName(m)), status);
    card.append(head, el('p', partLine(m, res), 'soft'));
    card.append(...notes.map((n) => el('p', n)));
    if (res.note) card.append(el('p', res.note));
    if (m.number === AIRBAG && m.status === FAULTY) card.append(el('p', 'Arbeiten am Airbag gehören in eine Fachwerkstatt.', 'warn'));
    if (faults.length) {
      const ul = el('ul');
      for (const c of faults) {
        const f = fault(m, c);
        const li = el('li');
        const body = el('div');
        const line = el('p', null, 'soft');
        if (f.type) line.append(f.type + ', ');
        line.append(el('span', f.state, f.sporadic ? '' : 'bad'));
        body.append(el('p', f.text), line, window.GUIDES.details(m.number, c, faults));
        li.append(el('b', f.code), body);
        ul.append(li);
      }
      card.append(ul);
    }
    return card;
  }

  function report() {
    const lines = ['OBD Diagnose: Fehlerbericht', scanInfo.date.toLocaleString('de-DE')];
    if (scanInfo.demo) lines.push('DEMO, alle Werte sind erfunden');
    lines.push(summary(), '');
    for (const { module, res } of results) {
      lines.push(moduleName(module), '  ' + partLine(module, res));
      if (res.note) lines.push('  ' + res.note);
      if (!res.codes) lines.push('  ' + unreadText(module, res));
      else if (!res.codes.length) lines.push('  Keine Fehler');
      else {
        for (const c of res.codes) {
          const f = fault(module, c);
          lines.push(`  ${f.code}: ${f.text}`, `    ${f.type ? f.type + ', ' : ''}${f.state}`);
          const h = window.GUIDES.help(module.number, c, res.codes);
          if (h.own) lines.push(`    Mögliche Ursachen: ${h.causes.map((x) => x.replace(/\.$/, '')).join('; ')}`);
        }
      }
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  // ---------- VW: Messwerte ----------

  let selection = { module: null, block: 1 };
  let blockHistory = [];
  let blockRun = 0;

  function blockNote(text, bad) {
    if (text && text !== $('block-note').textContent && !text.includes('%')) JOURNAL.add(`Messwerte: ${text}`);
    $('block-note').textContent = text || '';
    $('block-note').hidden = !text;
    $('block-note').classList.toggle('bad', !!bad);
    if (!bad) $('block-retry').hidden = true;
  }

  function resetBlockTiles() {
    blockHistory = [];
    $('block-tiles').replaceChildren(...[1, 2, 3, 4].map((n) => makeTile('Feld ' + n, '')));
  }

  function showSelection() {
    const engine = !!selection.module && selection.module.number === ENGINE;
    const known = window.VWDATA.engineBlocks.some((b) => b.block === selection.block);
    $('block-number').value = selection.block;
    $('block-prev').disabled = selection.block <= 1;
    $('block-next').disabled = selection.block >= 255;
    $('block-quick-row').hidden = !engine;
    $('block-quick').value = known ? String(selection.block) : '';
  }

  // Jede Änderung startet das Lesen neu. Der alte Durchlauf endet nach seiner laufenden Abfrage.
  function select(change) {
    selection = { ...selection, ...change };
    selection.block = Math.min(255, Math.max(1, Math.round(selection.block) || 1));
    showSelection();
    startBlocks();
  }

  function buildModuleSelect(list) {
    const box = $('block-module');
    const usable = list.filter((m) => !m.blocked);
    box.replaceChildren(...usable.map((m) => {
      const o = el('option', moduleName(m));
      o.value = String(list.indexOf(m)); // Platz in der ganzen Liste, auch mit gesperrten Geräten
      return o;
    }));
    box.disabled = !usable.length;
    if (!selection.module && usable.length) {
      const module = usable.find((m) => m.number === ENGINE) || usable[0];
      const first = window.VWDATA.engineBlocks[0];
      selection = { module, block: module.number === ENGINE && first ? first.block : 1 };
    }
    box.value = String(list.indexOf(selection.module));
    showSelection();
  }

  async function startBlocks() {
    const run = ++blockRun;
    const current = bus;
    shownAt = 0;
    if (!current) return;
    const active = () => run === blockRun && current === bus;
    resetBlockTiles();
    if (moduleList) buildModuleSelect(moduleList);
    blockNote(scan ? 'Die Steuergeräte werden gerade ausgelesen. Die Messwerte starten danach.' : 'Werte werden gelesen …');
    try {
      await exclusive(async () => {
        if (!active()) return;
        blockNote('Werte werden gelesen …');
        if (!moduleList) {
          await getModules(current, (text) => { if (active()) blockNote(text); });
          if (!active()) return;
          buildModuleSelect(moduleList || []);
          if (!selection.module) throw new Error('Es hat kein Steuergerät geantwortet. Ist die Zündung an?');
          blockNote('Werte werden gelesen …');
        }
        try {
          await readBlocks(current, active);
        } finally {
          try { await current.release(); } catch (e) { /* Verbindung ist schon weg */ }
        }
      });
    } catch (e) {
      if (!active()) return;
      trouble('Messwerte', e);
      blockNote(errorText(e), true);
      $('block-retry').hidden = false;
    }
  }

  async function readBlocks(current, active) {
    const { module, block } = selection;
    let failed = 0;
    while (active()) {
      if (document.hidden) {
        try { await current.release(); } catch (e) { /* öffnet sich beim nächsten Lesen neu */ }
        while (document.hidden && active()) await sleep(300);
        continue;
      }
      let fields;
      try {
        fields = await current.readBlock(module, block);
        failed = 0;
      } catch (e) {
        // Lief der Block schon, war es vielleicht nur eine verlorene Nachricht.
        if (!blockHistory.length || ++failed > 2) throw e;
        trouble(`Block ${block}, wird wiederholt`, e);
        await sleep(300);
        continue;
      }
      if (!active()) return;
      blockNote(fields.length ? '' : 'Dieser Block enthält keine Werte.');
      drawBlock(fields);
      await sleep(10);
    }
  }

  function drawBlock(fields) {
    const box = $('block-tiles');
    while (box.children.length > Math.max(fields.length, 1)) box.lastChild.remove();
    fields.forEach((f, i) => {
      const v = window.VWDATA.blockValue(f.id, f.a, f.b);
      const tile = box.children[i] || box.appendChild(makeTile('Feld ' + (i + 1), ''));
      const h = blockHistory[i] || (blockHistory[i] = {});
      const numeric = typeof v.number === 'number' && Number.isFinite(v.number);
      const text = String(v.text);
      // Manche Steuergeräte schicken acht Felder, die hinteren leer.
      h.used = h.used || i < 4 || !(['', '–'].includes(text.trim()) || (f.id === 37 && !f.a && !f.b));
      tile.hidden = !h.used;
      if (numeric) addPoint(h, v.number, text);
      tile.classList.toggle('text', !numeric);
      tile.classList.toggle('long', text.length > 7);
      tile.querySelector('small').textContent = v.unit || '';
      nameTile(tile, i, v.unit || '');
      drawTile(tile, numeric ? h : null, text, 10 ** -(text.split(',')[1] || '').length);
    });
    logShown(`${moduleName(selection.module)}, Block ${selection.block}`, box);
  }

  // ---------- VW: zuschaltbare Bereiche ----------

  const extras = window.EXTRAS.start({
    session: () => ({ bus, demo, scanning: !!scan }), exclusive, getModules, moduleName, copyText, onCleared,
    errorText: (e) => { trouble(`Bereich ${view}`, e); return errorText(e); }, // steht damit auch im Protokoll
  });

  // Die Extras zeichnen sich selbst. Was dort zu sehen ist, kommt alle paar Sekunden ins Protokoll, wenn es sich ändert.
  let seen = '';
  setInterval(() => {
    if (!elm || document.hidden || !extras.find(view)) return;
    const text = screenText();
    if (text !== seen) JOURNAL.add(`Zu sehen: ${text}`);
    seen = text;
  }, 5000);
  $('open-extras').hidden = !extras.areas.length;
  $('extras-list').append(...extras.areas.map((a) => {
    const b = el('button', null, 'area');
    b.append(el('b', a.title), el('span', a.text, 'soft'));
    b.onclick = () => show(a.id);
    return b;
  }));

  // Name und Sollwerte, soweit belegt. Die Einheit kennt die App erst mit der ersten Antwort.
  function nameTile(tile, index, unit) {
    if (tile.dataset.unit === unit) return;
    tile.dataset.unit = unit;
    const info = window.VWTARGETS.find(selection.module.number, selection.block, index, unit);
    tile.querySelector('.name').textContent = info ? info.name : 'Feld ' + (index + 1);
    for (const old of tile.querySelectorAll('.target')) old.remove();
    for (const t of info ? info.targets : []) {
      const line = el('div', null, 'target');
      line.append(el('span', `Soll, ${t.when}`), el('b', t.text));
      if (!t.own) line.append(el('span', 'Von einem verwandten Auto'));
      tile.append(line);
    }
  }

  // ---------- VW: Adapter ----------

  async function loadAdapter() {
    const car = elm;
    const { link } = bus;
    const box = $('adapter');
    const fill = (volt) => box.replaceChildren(
      row('Spannung am Adapter', volt),
      row('Chip im Adapter', car.chip || 'Kein OBDLink-Chip erkannt'),
      row('Verbindung', link),
      row('Gefundene Steuergeräte', moduleList ? String(moduleList.length) : 'Noch nicht gesucht'),
    );
    fill(scan ? 'Wird nach dem Auslesen gemessen' : 'Wird gemessen …');
    try {
      const volt = await exclusive(() => (car === elm && !$('view-adapter').hidden ? car.voltage() : null));
      if (car === elm) fill(volts(volt));
    } catch (e) {
      if (car === elm) fill(errorText(e));
    }
  }

  // ---------- Bedienung ----------

  for (const radio of $('mode').querySelectorAll('input')) {
    if (recall(STORE_MODE) === radio.value) radio.checked = true;
    radio.onchange = () => remember(STORE_MODE, radio.value);
  }
  $('nobt').hidden = !!navigator.bluetooth;
  $('connect').disabled = !navigator.bluetooth;
  $('connect').onclick = () => connect((chosen) => connectBle(setState, { chosen }), false);
  $('demo').onclick = () => connect(async () => (mode === 'vw' ? new window.GolfSim({ stn: true, workshop: extras.areas.length > 0, writable: extras.areas.length > 0, volts: 12.8 }) : new DemoTransport()), true);
  $('disconnect').onclick = disconnect;
  $('engine-only').onclick = engineOnly;
  $('open-extras').onclick = () => show('extras');
  $('extras-back').onclick = () => show('start');
  for (const b of document.querySelectorAll('.area-back')) b.onclick = () => show('extras');
  $('reload').onclick = () => readCodes();
  $('clear').onclick = () => $('ask').showModal();
  $('ask-yes').onclick = clearCodes;
  $('ask-no').onclick = () => $('ask').close();
  $('choose').onclick = () => {
    $('picker').hidden = !$('picker').hidden;
    $('choose').textContent = $('picker').hidden ? 'Auswählen' : 'Fertig';
  };
  for (const b of $('tabs').children) b.onclick = () => show(b.dataset.view);

  $('scan').onclick = runScan;
  $('scan-stop').onclick = () => {
    if (!scan) return;
    $('scan-step').textContent = 'Wird nach dieser Abfrage beendet …';
    $('scan-stop').disabled = true;
    scan.stop = true;
  };
  $('copy-report').onclick = (e) => copyText(report(), e.currentTarget);
  $('last-report').onclick = (e) => copyText(report(), e.currentTarget);
  for (const b of document.querySelectorAll('.copy-log')) b.onclick = () => copyText(logText(b), b);
  for (const b of document.querySelectorAll('.share-log')) {
    b.hidden = !canShare;
    b.onclick = () => shareLog(b);
  }
  $('clear-log').onclick = () => { JOURNAL.clear(); logBox(); };
  $('mark').onclick = () => {
    JOURNAL.add(`##### VOM NUTZER MARKIERT: Hier stimmt etwas nicht. Zu sehen: ${screenText()}`);
    flushLog();
    $('mark-box').hidden = false;
    $('mark-box').scrollIntoView({ block: 'nearest' });
  };

  // Jeder Tipp und jeder unerwartete Fehler kommt ins Protokoll.
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button, a, summary, label');
    if (b) JOURNAL.add(`Getippt: ${(b.getAttribute('aria-label') || b.textContent).replace(/\s+/g, ' ').trim().slice(0, 80)}`);
  }, true);
  document.addEventListener('change', (e) => {
    const t = e.target;
    JOURNAL.add(`Gewählt: ${t.id || t.name || t.type} = ${t.selectedOptions ? t.selectedOptions[0] && t.selectedOptions[0].textContent : t.type === 'checkbox' ? t.checked : t.value}`);
  }, true);
  window.addEventListener('error', (e) => trouble(`Programm ${String(e.filename || '').split('/').pop()}:${e.lineno || 0}`, e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => trouble('Programm', e.reason));
  window.addEventListener('pagehide', () => { JOURNAL.add('Seite geschlossen'); flushLog(); });
  bleLog.onnote = JOURNAL.add;
  JOURNAL.add('Seite geöffnet');
  logBox();
  $('copyclose').onclick = () => $('copybox').close();

  $('block-quick').append(...[{ block: '', title: 'Eigene Blocknummer' }, ...window.VWDATA.engineBlocks].map((b) => {
    const o = el('option', b.block ? `${b.block}: ${b.title}` : b.title);
    o.value = String(b.block);
    return o;
  }));
  $('block-quick').onchange = (e) => { if (e.target.value) select({ block: Number(e.target.value) }); };
  $('block-module').onchange = (e) => select({ module: moduleList[Number(e.target.value)], block: 1 });
  $('block-number').onchange = (e) => select({ block: Number(e.target.value) });
  $('block-prev').onclick = () => select({ block: selection.block - 1 });
  $('block-next').onclick = () => select({ block: selection.block + 1 });
  $('block-retry').onclick = () => startBlocks();
})();
