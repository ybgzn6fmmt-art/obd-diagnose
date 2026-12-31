// Zusatzbereiche: jeder hat hier seinen eigenen Schalter. Ohne Schalter ist die App ein reines Lesegerät.
// Der Schalter macht einen Bereich nur sichtbar. Ob er am Auto etwas verändern darf, regeln die Sperren
// WRITE_ENABLED in coding.js und WORK_ENABLED in workshop.js. Einzelne Ausnahmen stehen in RELEASED in workshop.js,
// seit Version 12 das Löschen von Fehlercodes.
(function (root) {
  'use strict';

  const AREAS = [
    { id: 'turbo', on: true, view: 'TURBOVIEW', title: 'Turbo und Motor', text: 'Ladedruck, Einspritzmenge und Luftmasse live, mit Messung.' }, // liest nur
    { id: 'coding', on: true, view: 'CODINGVIEW', title: 'Codieren', text: 'Zeigt, welche Komfort-Einstellungen gerade gelten.' },
    { id: 'service', on: true, view: 'SERVICEVIEW', title: 'Service', text: 'Injektoren prüfen, Fehlercodes löschen, Service zurückstellen.' },
    { id: 'actuators', on: true, view: 'ACTUATORVIEW', title: 'Stellgliedtest', text: 'Bauteile einzeln ansteuern und hören oder sehen, ob sie arbeiten.' },
  ];

  // Auf dem eigenen PC sind alle Bereiche als Vorschau zu sehen. Mit ?ohne-extras sieht es aus wie im Netz.
  function visible(areas, { hostname, search }) {
    const preview = ['localhost', '127.0.0.1'].includes(hostname) && !search.includes('ohne-extras');
    return areas.filter((a) => (a.on || preview) && root[a.view]);
  }

  // Beim letzten Mal wurde die Seite geschlossen oder neu geladen, während am Auto etwas lief.
  function warnLeftover() {
    if (!root.WORKSHOP || !root.WORKSHOP.leftover()) return;
    const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const d = document.createElement('dialog');
    const ok = make('button', 'Zündung war aus');
    ok.className = 'main';
    ok.onclick = () => { root.WORKSHOP.setLeftover(false); d.close(); };
    d.dataset.keep = '';
    d.append(make('h2', 'Schalte die Zündung aus'), make('p', 'Die App wurde beim letzten Mal geschlossen, während im Auto noch etwas lief. Es kann noch laufen, zum Beispiel eine Pumpe oder ein Lüfter.'), ok);
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
  }

  // Jede Ansicht liefert draw(), reset(), stop() und, wenn sie beim Verlassen aufräumen muss, leave().
  function start(env) {
    warnLeftover();
    const areas = visible(AREAS, root.location).map((a) => ({ ...a, ui: root[a.view](env) }));
    const each = (what) => { for (const a of areas) if (a.ui[what]) a.ui[what](); };
    return {
      areas,
      find: (id) => areas.find((a) => a.id === id),
      reset: () => each('reset'), // neu verbunden, das kann ein anderes Auto sein
      stop: () => each('stop'), // Verbindung weg
      leave: () => each('leave'), // andere Ansicht geöffnet
    };
  }

  root.EXTRAS = { AREAS, visible, start };
})(window);
