// Inhalte des Bereichs „Codieren“: welche Steuergeräte infrage kommen, was tabu ist und die Texte der Korrekturen.
// Gelesen, gesichert und geändert wird über coding.js. Am Auto gehen dort nur die beiden Korrekturen (RELEASED),
// alles andere ist gesperrt (WRITE_ENABLED) und hat keinen Knopf.
(function (root) {
  'use strict';

  // Welche Einstellung dort wirklich möglich ist, hängt von Teilenummer und Ausstattung ab und wird noch geprüft.
  const modules = [
    { number: 0x09, topics: 'Außenlicht, Blinker, Scheibenwischer' },
    { number: 0x46, topics: 'Zentralverriegelung, Fenster über die Fernbedienung' },
    { number: 0x42, topics: 'Fensterheber und Außenspiegel' },
    { number: 0x52, topics: 'Fensterheber und Außenspiegel' },
    { number: 0x17, topics: 'Anzeigen und Hinweise' },
    { number: 0x08, topics: 'Verhalten der Klimaanlage' },
    { number: 0x19, topics: 'Liste der verbauten Steuergeräte, wichtig beim Nachrüsten' },
    { number: 0x69, topics: 'Anhängerkupplung' },
  ];

  const never = [
    'Airbag und Gurtstraffer', 'Bremsen, ABS und ESP', 'Lenkung', 'Motorsteuergerät und Abgasreinigung',
    'Wegfahrsperre und Schlüssel', 'Kilometerstand',
  ];

  // Kennung wie in RELEASED in coding.js, dort stehen auch Steuergerät, Stelle und Quelle.
  // off und on: was die Rückfrage vor dem Abmelden und vor dem Wiederanmelden sagt. next: was nach dem Abmelden zu tun ist
  // Die Fehlersuche in guides.js nennt title wörtlich.
  const RADIO_RISK = 'Danach kann es sein, dass dein Radio nicht mehr angeht oder die Lenkradtasten nicht mehr gehen. Dann melde es mit „Wieder anmelden“ wieder an.';
  const fixes = [
    {
      id: 'scheinwerferreinigung', title: 'Scheinwerferreinigung abmelden', subject: 'Scheinwerferreinigung', code: '00924', unit: '3C0 937 049 E mit 21 Byte Codierung',
      purpose: 'Für den Fehler 00924 im Bordnetz. Nur sinnvoll, wenn dein Golf gar keine Scheinwerferreinigung hat. Ist nur die Düse kaputt, lass sie angemeldet.',
      needs: ['Unter den Scheinwerfern sind keine Spritzdüsen.', 'Dein Golf hat kein Xenon.'],
      off: ['Die App stellt im Bordnetz eine einzige Einstellung um. Danach rechnet es nicht mehr mit einer Scheinwerferreinigung.', 'Mach das nur ohne Spritzdüsen unter den Scheinwerfern und ohne Xenon.'],
      on: ['Die App stellt die eine Einstellung im Bordnetz zurück. Danach rechnet es wieder mit einer Scheinwerferreinigung.'],
      next: 'Lösche jetzt den Fehler 00924 unter „Extras“, „Service“, schalte die Zündung aus und wieder ein und lies neu aus.',
      blocked: 'Im Bordnetz ist Xenon angemeldet. Dann ist die Scheinwerferreinigung Pflicht, und die App meldet sie nicht ab.',
      level: 'Gering', risk: 'Es ändert sich nur diese eine Einstellung. An deinem Auto ist das noch nicht erprobt.', info: [], sourceName: 'vagcode.info, 3C0 937 049 E',
    },
    {
      id: 'radio', title: 'Altes Radio abmelden', subject: 'Das alte Radio', code: '01305', unit: '1K0 907 530 K mit 8 Byte Codierung',
      purpose: 'Für den Fehler 01305 im Diagnose-Gateway. Es wartet auf das Radio von VW, das nicht mehr eingebaut ist.',
      needs: ['Ein Nachrüstradio ist eingebaut, nicht mehr das Radio von VW.'],
      off: ['Die App stellt im Diagnose-Gateway eine einzige Einstellung um. Danach wartet es nicht mehr auf das Radio von VW.', RADIO_RISK, 'Mach das nur mit einem Nachrüstradio. Ob der Fehler 01305 dadurch verschwindet, ist nicht sicher.'],
      on: ['Die App stellt die eine Einstellung im Diagnose-Gateway zurück. Danach wartet es wieder auf das Radio von VW.'],
      next: 'Prüfe zuerst, ob Radio und Lenkradtasten noch gehen. Wenn nicht, tippe hier auf „Wieder anmelden“. Wenn ja, lösche den Fehler 01305 unter „Extras“, „Service“, schalte die Zündung aus und wieder ein und lies neu aus.',
      blocked: '',
      level: 'Mittel', risk: `${RADIO_RISK} An deinem Auto ist das noch nicht erprobt.`,
      info: ['Prüfe danach gleich, ob Radio und Lenkradtasten noch gehen.', 'Ein Nutzer berichtet, dass sein Radio danach keinen Strom mehr hatte.', 'Ob der Fehler 01305 dadurch verschwindet, ist nicht sicher.'], sourceName: 'Ross-Tech, Gateway im Golf 5',
    },
  ];

  root.CODINGDATA = { modules, never, fixes };
})(window);
