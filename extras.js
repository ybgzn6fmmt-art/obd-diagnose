// Zusatzbereiche: jeder hat hier seinen eigenen Schalter. Ohne Schalter ist die App ein reines Lesegerät.
// Der Schalter macht einen Bereich nur sichtbar. Ob er am Auto etwas verändern darf, regeln die Sperren
// WRITE_ENABLED in coding.js und WORK_ENABLED in workshop.js. Einzelne Ausnahmen stehen dort jeweils in RELEASED:
// seit Version 12 das Löschen von Fehlercodes, seit Version 13 der Stellgliedtest am Tacho und zwei Korrekturen beim Codieren.
(function (root) {
  'use strict';

  const AREAS = [
    { id: 'turbo', on: true, view: 'TURBOVIEW', title: 'Turbo und Motor', text: 'Ladedruck, Einspritzmenge und Luftmasse live, mit Messung.' }, // liest nur
    { id: 'coding', on: true, view: 'CODINGVIEW', title: 'Codieren', text: 'Komfort-Einstellungen ansehen, Scheinwerferreinigung und altes Radio abmelden.' },
    { id: 'service', on: true, view: 'SERVICEVIEW', title: 'Service', text: 'Injektoren prüfen, Fehlercodes löschen, Service zurückstellen.' },
    { id: 'actuators', on: true, view: 'ACTUATORVIEW', title: 'Stellgliedtest', text: 'Bauteile einzeln ansteuern und hören oder sehen, ob sie arbeiten.' },
  ];

  // Auf dem eigenen PC sind alle Bereiche als Vorschau zu sehen. Mit ?ohne-extras sieht es aus wie im Netz.
  function visible(areas, { hostname, search }) {
    const preview = ['localhost', '127.0.0.1'].includes(hostname) && !search.includes('ohne-extras');
    return areas.filter((a) => (a.on || preview) && root[a.view]);
  }

  function warn(title, text, button, done = () => {}) {
    const make = (tag, t) => Object.assign(document.createElement(tag), { textContent: t });
    const d = document.createElement('dialog');
    const ok = make('button', button);
    ok.className = 'main';
    ok.onclick = () => { done(); d.close(); };
    d.dataset.keep = '';
    d.append(make('h2', title), make('p', text), ok);
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
  }

  // Beim letzten Mal wurde die Seite geschlossen oder neu geladen, während am Auto etwas lief.
  function warnLeftover() {
    // Der Hinweis zum Codieren kommt wieder, bis die Einstellung neu gelesen und in Ordnung ist.
    if (root.CODING && root.CODING.unfinished().length) {
      warn('Einstellung prüfen', 'Die App wurde beim letzten Mal geschlossen, während sie eine Einstellung in dein Auto geschrieben hat. Verbinde dich, öffne „Extras“, „Codieren“ und lies die Einstellungen neu. Dort liegt auch die Sicherung.', 'Verstanden');
    }
    if (root.WORKSHOP && root.WORKSHOP.leftover()) {
      warn('Schalte die Zündung aus', 'Die App wurde beim letzten Mal geschlossen, während im Auto noch etwas lief. Es kann noch laufen, zum Beispiel eine Pumpe oder ein Lüfter.', 'Zündung war aus', () => root.WORKSHOP.setLeftover(false));
    }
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
