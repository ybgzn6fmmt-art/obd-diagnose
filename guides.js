// Fehlersuche: Was ein Code bedeutet, woran es liegen kann und wie man der Reihe nach sucht.
// Ausführlich nur für Codes, zu denen es Quellen gibt. Für alle anderen gilt die Anleitung nach Fehlerart,
// und dort steht dabei, dass sie allgemein ist.
(function (root) {
  'use strict';

  const source = (name, url) => ({ name, url });
  const RT = 'https://wiki.ross-tech.com/wiki/index.php/';
  const MIRROR = source('Werkstatt-Blog zu Außenspiegeln', 'https://kfz-dietrich.com/blog/autospiegel-defekt-elektrisch-werkstatt/');
  const LIST = source('vag-hub.com, Liste der Codes', 'https://www.vag-hub.com/vw-audi-seat-skoda-dtc/');

  const LOOM = 'Kabelbruch in der Gummitülle zwischen Tür und Karosserie. Das ist beim Golf 5 häufig.';
  const LOOK = 'Schalte die Zündung aus. Zieh die Gummitülle zwischen Fahrertür und Karosserie ab und such nach gebrochenen Kabeln.';
  const MOVE = 'Schalte die Zündung aus. Öffne und schließe die Fahrertür zwei oder drei Mal, dann lies neu aus. Ändert sich der Fehler, spricht das für einen Kabelbruch. Riecht es verbrannt, hör auf und fahr in eine Werkstatt.';
  const YELLOW = 'Lass gelbe Stecker in Ruhe, die gehören zum Airbag.';
  const DOOR = 'In der Tür sitzt ein Sensor für den Airbag. Zieh den Stecker zwischen Tür und Karosserie nicht ab und lass gelbe Stecker in Ruhe. Leuchtet die Airbag-Lampe, fahr in eine Werkstatt.';
  const AGAIN = 'Lösche den Fehler danach unter „Extras“, „Service“ und lies neu aus. Bleibt er weg, ist es repariert.';
  const RETRY = 'Lösche den Fehler unter „Extras“, „Service“. Schalte die Zündung aus und wieder ein und lies neu aus.';
  // Für Steuergeräte, bei denen die App am Auto nicht löschen darf
  const INSTEAD = {
    [AGAIN]: 'Schalte die Zündung aus und wieder ein und lies neu aus. Löschen kann die App den Fehler bei diesem Steuergerät nicht.',
    [RETRY]: 'Schalte die Zündung aus und wieder ein und lies neu aus.',
  };

  // only: gilt nur für dieses Steuergerät. together: Zusatz, wenn dieser andere Code auch gespeichert ist
  const CODES = {
    '00943': {
      means: 'Die Heizung im linken Außenspiegel hat einen Fehler im Stromkreis. Fürs Fahren ist das nicht gefährlich, das Glas kann aber beschlagen oder vereisen.',
      causes: [LOOM, 'Stecker am Spiegelglas ab, feucht oder angelaufen', 'Heizung hinter dem Glas durchgebrannt', 'Ersatzglas ohne Heizung eingebaut'],
      steps: [
        'Lass den Motor laufen, aber draußen und nicht in der Garage. Schalte die Spiegelheizung ein und warte einige Minuten. Wird das linke Glas warm wie das rechte? Über etwa 20 Grad heizt der Spiegel vermutlich nicht.',
        MOVE, LOOK,
        'Schalte die Zündung aus, nimm das Spiegelglas ab und prüfe die beiden Stecker auf Rost und Wasser.',
        'Zieh beide Stecker vom Glas ab und miss den Widerstand am kalten Glas. Etwa 2 bis 3 Ohm sind ein grober Richtwert, nicht von VW. Zeigt das Messgerät keinen Durchgang, brauchst du ein neues Glas.',
        AGAIN,
      ],
      care: DOOR, together: { '00109': 'Der Blinker im selben Spiegel meldet auch einen Fehler. Such deshalb zuerst dort, wo beide Kabel zusammen laufen: in der Gummitülle und am Stecker des Spiegels.' },
      sources: [source('Ross-Tech, 00943', RT + '00943'), MIRROR],
    },
    '00109': {
      means: 'Der Blinker im linken Außenspiegel hat einen Fehler im Stromkreis.',
      causes: [LOOM, 'Wasser im Spiegel oder angelaufener Stecker', 'Blinker im Spiegel defekt'],
      steps: [
        'Schalte den Warnblinker ein. Blinkt der linke Spiegel wie der rechte?',
        MOVE, LOOK,
        'Schalte die Zündung aus. Nimm zuerst das Spiegelglas ab, dann Gehäuse und Blende. Prüfe den Stecker am Blinker auf Wasser und Rost.',
        'Ist alles trocken und heil, tausche den ganzen Blinker. Er hat LEDs, einzelne Lampen gibt es nicht.',
        AGAIN,
      ],
      care: DOOR, together: { '00943': 'Die Heizung im selben Spiegel meldet auch einen Fehler. Such deshalb zuerst dort, wo beide Kabel zusammen laufen: in der Gummitülle und am Stecker des Spiegels.' },
      sources: [LIST, MIRROR],
    },
    '00924': {
      means: 'Das Bordnetz meldet einen Fehler am Relais für die Scheinwerferreinigung. Mit normalen Scheinwerfern ist das fürs Fahren unwichtig.',
      causes: ['Im Bordnetz ist eine Scheinwerferreinigung angemeldet, dein Golf hat aber keine.', 'Relais J39 fehlt, sitzt locker oder ist defekt', 'Kabel zum Relais beschädigt'],
      steps: [
        'Sieh vorn an der Stoßstange nach: Sitzen unter den Scheinwerfern Düsen oder kleine Klappen?',
        'Keine Düsen: Dann ist vermutlich nur die Einstellung falsch, und du musst nichts reparieren. Öffne „Extras“, „Codieren“. Bietet dir die App dort unter „Korrekturen“ den Punkt „Scheinwerferreinigung abmelden“ an, tippe darauf. Am Auto ist das noch nicht getestet. Mach dann mit dem letzten Schritt weiter.',
        'Mit Düsen: Fülle das Wischwasser auf und schalte das Abblendlicht ein. Zieh den Hebel fünf Mal für je zwei Sekunden. Vorn spritzt es nur bei jedem fünften Mal.',
        'Spritzt nichts, oder bleibt der Fehler auch nach dem Abmelden? Schalte die Zündung aus und prüfe Sicherung 36 mit 20 Ampere. Das Relais J39 sitzt links unter dem Armaturenbrett, Aufdruck 53. Daneben kann ein gleiches Relais für etwas anderes sitzen, zieh deshalb nichts auf Verdacht.',
        RETRY,
      ],
      care: 'Hat dein Golf Xenon, ist die Scheinwerferreinigung Pflicht. Lass sie dann reparieren und nicht abmelden.',
      sources: [source('vagcode.info, Bordnetz 3C0 937 049 E', 'https://vagcode.info/en/components/7756fed0e8d08ce7ea9b8c9e3d94ad63.html'), LIST,
        source('meinGOLF.de, Relais der Scheinwerferreinigung', 'https://www.meingolf.de/thread/96862-wo-sitzt-das-relais-f%C3%BCr-die-scheinwerferwaschanlage/'),
        source('autogenius.info, Sicherungen und Relais', 'https://www.autogenius.info/volkswagen-golf-mk5-1k-2003-2009-fuse-box-diagram/'), source('§ 50 StVZO, Xenon', 'https://www.gesetze-im-internet.de/stvzo_2012/__50.html')],
    },
    '01305': {
      means: 'Das Gateway meldet ein Problem auf der Datenleitung für Radio und Zubehör.',
      causes: ['Ein Nachrüstradio ist eingebaut und antwortet nicht wie ein Radio von VW. Dann ist der Eintrag vermutlich harmlos.', 'Anderes Zubehör an dieser Leitung stört, zum Beispiel eine Zusatzanzeige', 'Canbus-Adapter vom Radio nicht richtig angeschlossen', 'Datenleitungen zum Radio haben einen Kurzschluss'],
      steps: [
        'Prüfe, ob das Radio normal läuft und mit der Zündung ausgeht. Wenn ja, musst du nichts reparieren.',
        'Wenn nicht, sieh hinter dem Radio nach, ob der Canbus-Adapter fest steckt.',
        'Mit einem Nachrüstradio kommt der Eintrag vermutlich wieder, solange das alte Radio noch angemeldet ist. Öffne „Extras“, „Codieren“. Bietet dir die App dort unter „Korrekturen“ den Punkt „Altes Radio abmelden“ an, kannst du darauf tippen. In einem Forum wird dazu geraten, an deinem Golf ist es noch nicht getestet. Danach kann es sein, dass das Radio nicht mehr angeht.',
        RETRY,
        'Prüfe nach dem Abmelden, ob Radio und Lenkradtasten noch gehen. Wenn nicht, tippe an derselben Stelle auf „Wieder anmelden“.',
      ],
      care: 'Ist die Batterie öfter leer, lass den Ruhestrom messen. Ein Radio, das nicht ganz ausgeht, kann der Grund sein.',
      sources: [source('VW R Owners Club, 01305 durch eine Zusatzanzeige', 'https://www.vwroc.com/forums/topic/11752-01305-databus-for-infotainment/'), source('OBDeleven-Forum, Nachrüstradio', 'https://forum.obdeleven.com/thread/11218/after-market-radio-installation'),
        source('Ross-Tech, Gateway im Golf 5', RT + 'VW_Golf_(1K)_CAN-Gateway')],
    },
    16347: {
      means: 'Das Steuergerät meldet einen Fehler in seinem eigenen Speicher.',
      causes: ['Zu wenig Spannung, zum Beispiel durch eine schwache Batterie. Belegt ist das nur bei der Einparkhilfe.', 'Steuergerät defekt', 'Falsche Software im Steuergerät'],
      steps: [
        'Lass die Batterie prüfen und lade sie voll.', RETRY,
        'Steht der Fehler wieder da, ist vermutlich das Steuergerät selbst defekt. Manche Firmen reparieren den Speicher, das kann billiger sein als ein neues.',
      ],
      only: { 0x69: { step: 'Prüfe mit einem Anhänger oder Prüfgerät, ob an der Steckdose Blinker, Bremslicht, Rücklicht und Nebelschlussleuchte gehen.', care: 'Fahr mit Anhänger nur, wenn dort alle Lampen gehen. Zu genau deinem Anhängersteuergerät hat die App keine Quelle.' } },
      sources: [source('Ross-Tech, 16347', RT + '16347'), source('Reparaturfirma zu 16347 an der Einparkhilfe', 'https://dias-automotive-engineering.com/reparaturservice-fuer-pdc-steuergeraet-einparkhilfe-fehler-16347-eeprom-defekt/')],
    },
  };

  // ---------- Allgemein, nach Fehlerart ----------

  const CIRCUIT = {
    causes: ['Stecker locker, feucht oder angelaufen', 'Kabel gebrochen oder durchgescheuert', 'Bauteil defekt', 'Sicherung durchgebrannt'],
    steps: ['Prüfe, ob das genannte Bauteil arbeitet.', 'Prüfe die Sicherung dazu.', 'Schalte die Zündung aus und sieh dir Stecker und Kabel am Bauteil an.', 'Ist dort alles heil, prüfe oder tausche das Bauteil.', AGAIN],
    care: YELLOW,
  };
  const VALUE = {
    causes: ['Sensor defekt oder verschmutzt', 'Stecker oder Kabel zum Sensor beschädigt', 'Das überwachte Teil arbeitet wirklich nicht richtig'],
    steps: ['Sieh dir unter „Messwerte“ an, ob der Wert zu dem passt, was du am Auto siehst.', 'Schalte die Zündung aus und prüfe Stecker und Kabel am Sensor.', 'Prüfe das Teil selbst, bevor du den Sensor tauschst.', AGAIN],
  };
  const SILENT = {
    causes: ['Das genannte Teil hat keinen Strom', 'Kabel oder Stecker dorthin unterbrochen', 'Das Teil ist defekt oder nicht mehr eingebaut'],
    steps: ['Prüfe, ob das genannte Teil arbeitet. Ist es ein Steuergerät, sieh in der Liste nach, ob es sich auslesen lässt.', 'Prüfe seine Sicherung.', 'Schalte die Zündung aus und prüfe seinen Stecker auf festen Sitz, Rost und Wasser.', AGAIN],
  };
  const SETUP = {
    causes: ['Nach einem Teiletausch wurde etwas nicht angelernt', 'Die Batterie war abgeklemmt oder leer', 'Falsche Einstellung im Steuergerät'],
    steps: ['Überlege, ob zuletzt ein Teil getauscht oder die Batterie abgeklemmt wurde.', 'Für Fensterheber und Lüftungsklappen findest du unter „Extras“, „Service“ mehr zum Anlernen.', 'Alles andere muss meist eine Werkstatt anlernen.'],
  };
  const OTHER = {
    causes: ['Der eigentliche Fehler steht in einem anderen Steuergerät'],
    steps: ['Lies das genannte Steuergerät aus und behebe zuerst die Fehler dort.', AGAIN],
  };
  const BROKEN = {
    causes: ['Zu wenig Spannung, zum Beispiel durch eine schwache Batterie', 'Bauteil defekt'],
    steps: ['Lass zuerst die Batterie prüfen.', RETRY, 'Steht der Fehler wieder da, muss das Bauteil vermutlich getauscht werden.'],
  };
  const UNKNOWN = {
    causes: ['Stecker oder Kabel beschädigt', 'Bauteil defekt', 'Zu wenig Spannung im Auto'],
    steps: ['Notiere, wann der Fehler auftritt.', 'Prüfe Sicherung, Stecker und Kabel am genannten Bauteil, Zündung dabei aus.', AGAIN],
  };
  // Reihenfolge wie FAULT_TYPES in vwdata.js
  const TYPES = [UNKNOWN, VALUE, VALUE, VALUE, SILENT, SETUP, CIRCUIT, CIRCUIT, VALUE, CIRCUIT, CIRCUIT, CIRCUIT, CIRCUIT, OTHER, BROKEN, UNKNOWN];
  const SPORADIC = 'Der Fehler war da, ist es gerade aber nicht. Oft ist das ein Wackelkontakt oder kurz zu wenig Spannung. Beobachte, ob er wiederkommt.';
  const GENERAL = 'Allgemeine Hinweise zu dieser Fehlerart. Zu genau diesem Code hat die App keine eigene Anleitung.';

  const decimal = (c) => String(c.code).padStart(5, '0');
  // Der Motor zählt seine Codes anders, dort bedeuten dieselben Nummern etwas anderes.
  const engineLike = (number) => [0x01, 0x02, 0x11].includes(number);

  const clearable = (number) => !!root.WORKSHOP && number in root.WORKSHOP.RELEASED.clear.units;

  // c: { code, status }, all: alle Codes aus demselben Steuergerät
  // Ergebnis: { own, means, causes, steps, care, sources }
  function help(number, c, all = []) {
    const g = engineLike(number) ? null : CODES[decimal(c)];
    const { sporadic } = root.VWDATA.faultType(c.status);
    const fit = (steps) => (clearable(number) ? steps : steps.map((s) => INSTEAD[s] || s));
    if (!g) {
      const type = TYPES[c.status & 15];
      return { own: false, means: [GENERAL, sporadic && SPORADIC].filter(Boolean), care: '', sources: [], ...type, steps: fit(type.steps) };
    }
    const extra = (g.only || {})[number] || {};
    const joined = all.filter((x) => x !== c).map((x) => (g.together || {})[decimal(x)]).filter(Boolean);
    return {
      own: true, means: [g.means, ...joined, sporadic && SPORADIC].filter(Boolean), causes: g.causes,
      steps: fit(extra.step ? [extra.step, ...g.steps] : g.steps), care: [g.care, extra.care].filter(Boolean).join(' '), sources: g.sources,
    };
  }

  // Zum Aufklappen unter einem Fehler
  function details(number, c, all) {
    const h = help(number, c, all);
    const make = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
    const list = (tag, items) => { const e = make(tag); e.append(...items.map((t) => make('li', t))); return e; };
    const box = make('details', '', 'guide');
    box.append(make('summary', 'Fehlersuche'), ...h.means.map((t) => make('p', t)), make('h4', 'Mögliche Ursachen'), list('ul', h.causes));
    if (h.care) box.append(make('p', h.care, 'warn')); // vor den Schritten, damit man es rechtzeitig liest
    box.append(make('h4', 'So gehst du vor'), list('ol', h.steps));
    if (h.sources.length) {
      const p = make('p', 'Quellen', 'soft sources');
      p.append(...h.sources.map(({ name, url }) => Object.assign(make('a', name), { href: url, target: '_blank', rel: 'noopener noreferrer' })));
      box.append(p);
    }
    return box;
  }

  root.GUIDES = { CODES, TYPES, help, details };
})(window);
