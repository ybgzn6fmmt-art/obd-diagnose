// Inhalte des Bereichs „Codieren“. Hier steht nur, welche Steuergeräte infrage kommen und was tabu ist.
// Gelesen und gesichert wird über coding.js. Das Ändern ist dort gesperrt (WRITE_ENABLED) und hat keinen Knopf.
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

  root.CODINGDATA = { modules, never };
})(window);
