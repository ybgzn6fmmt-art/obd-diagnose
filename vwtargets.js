// Namen und Sollwerte der Messwertfelder. Hier wird nichts gesendet.
// Alles stammt aus Quellen im Netz, am Auto ist nichts geprüft. Fehlt ein Sollwert, nennt ihn keine gefundene Quelle
// oder die Quellen widersprechen sich.
//
// Motor: VCDS-Beschreibung 03G-906-016-BKC von Ross-Tech. Sie nennt die Motoren AVQ, BJB, BKC, BRU, BXE und BXF und gilt
// gemeinsam für 90 bis 105 PS. Gelesen in zwei Foren:
//   https://forum.octaviaclub.pl/forum/octavia-ii-octavia-ii-fl-octavia-ii-tour-1z/problemy-i-usterki-elektryka-i-elektronika-aa/48426-opis-blok%C3%B3w-pomiarowych-sterownika-silnika-1-9-bkc
//   https://vwts.ru/forum/topic/79868/page-9
// Gegengeprüft mit den Leerlaufwerten eines BKC ohne bekannte Fehler:
//   https://sites.google.com/site/1810martin/vcds-data-log-engine
// Leerlauf nach 2 Minuten, von BKC und BLS:
//   https://community.dieselschrauber.org/viewtopic.php?t=31627
//   https://community.dieselschrauber.org/viewtopic.php?t=28814
//   https://community.dieselschrauber.org/viewtopic.php?t=20994
// Ladedruck bei 90 PS: https://www.vag-coding.net/tutorials-information/vcds-turbo-pressure-control/
//
// Bremsen und Lenkung, Golf 5:
//   https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_Brake_Electronics_(MK60)
//   https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_Brake_Electronics_(MK60EC1)
//   https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_Steering_Assist
//   https://pastebin.com/15fZqDCY
// Klimaanlage, verwandte Autos. Die Belegung war nur im Suchauszug lesbar:
//   https://www.vwvortex.com/threads/climatronic-issues-on-2006-jetta-2-0t-rare-%C4%B00-code.5975070/
//   https://workshop-manuals.com/audi/a3_mk2/heating_ventilation_air_conditioning_system/heating_and_air_conditioning/air_conditioner/checking_cooling_output_of_air_conditioner/
//   https://forums.ross-tech.com/index.php?threads/633/
(function (root) {
  'use strict';

  // when: Bedingung, ohne die der Sollwert nicht gilt. text: Sollwert.
  // own: Die Quelle nennt den Motor BXF oder den Golf 5. Sonst steht dabei, dass der Wert von einem verwandten Auto stammt.
  const want = (when, text, own = false) => ({ when, text, own });
  const bxf = (when, text) => want(when, text, true);
  const golf = bxf;
  // unit muss zu dem passen, was das Steuergerät liefert. Sonst steht dort bei diesem Auto etwas anderes. Mehrere sind möglich.
  const field = (name, unit, ...targets) => ({ name, unit, targets });
  const each = (name, unit, ...targets) => [1, 2, 3, 4].map((n) => field(`${name}, Zylinder ${n}`, unit, ...targets));

  const IDLE = 'Leerlauf';
  const FULL = 'Vollgas bei 3.000 Umdrehungen';
  const COLD = 'Motor ganz kalt';
  // Nach etwa 2 Minuten Leerlauf schließt das Steuergerät die Abgasrückführung. Dann strömt mehr Frischluft ein, das ist kein Fehler.
  const FRESH = 'Leerlauf, kurz nach dem Gasgeben';
  const LONG = 'Leerlauf seit über 2 Minuten';

  // Die Beschreibung nennt 860 bis 940. Ein BKC ohne bekannte Fehler lief mit 819.
  const SPEED = field('Motordrehzahl', 'U/min', bxf('Leerlauf, Motor warm', 'Etwa 820 bis 940'));
  const COOLANT = field('Kühlmittel', '°C', bxf('Motor warm', '80 bis 110'));
  const AMOUNT = field('Einspritzmenge', 'mg/Hub', bxf(IDLE, '3 bis 9'), bxf(FULL, '38 bis 50'));
  const BOOST = field('Ladedruck, Istwert', 'mbar', bxf(IDLE, '900 bis 1.150'), bxf(FULL, '1.850 bis 2.400, bei 90 PS eher bis 2.250'));
  const AIR = field('Luftmasse, Istwert', 'mg/Hub', bxf(FRESH, '180 bis 300'), want(LONG, 'Etwa 430 bis 500'), bxf(FULL, '800 bis 1.100'));
  const AIR_TARGET = field('Luftmasse, Vorgabe', 'mg/Hub', bxf(IDLE, '200 bis 280'), bxf(FULL, '800 bis 950'));
  const PEDAL = field('Gaspedal', '%', bxf('Nicht getreten', '0'), bxf('Ganz getreten', '99 bis 100'));
  const WISH = field('Drehmoment, vom Fahrer gewünscht', 'Nm', bxf(IDLE, '-5 bis 0'), bxf(FULL, '240 bis 420'));
  const LIMIT = (name) => field(name, 'Nm', bxf(IDLE, '100 bis 200'), bxf(FULL, '200 bis 320'));
  const VOLTAGE = field('Bordspannung', 'V', bxf('Motor läuft', '13 bis 15'));
  const LENGTH = (full) => field('Einspritzdauer', '° KW', bxf(IDLE, '3 bis 9'), bxf(FULL, full));

  // Steuergerät → Block → Felder 1 bis 4, null: Bedeutung nicht belegt
  const MODULES = {
    0x01: {
      1: [SPEED, AMOUNT, LENGTH('17 bis 26'), COOLANT],
      2: [SPEED, PEDAL, null, COOLANT],
      3: [SPEED, AIR_TARGET, AIR, field('Ansteuerung der Abgasrückführung', '%', bxf(FRESH, '20 bis 70'), want(LONG, 'Etwa 95 bis 100'), bxf(FULL, '90 bis 100'))],
      4: [SPEED, field('Einspritzbeginn', '° vor OT', bxf(IDLE, '-2 bis 4'), bxf(FULL, '13 bis 25')), LENGTH('19 bis 26'),
        field('Stellung der Nockenwelle', ['', '° KW'], bxf('Immer', '-6 bis 6, gut nahe 0'))],
      5: [SPEED, field('Menge beim letzten Start', 'mg/Hub', bxf('Immer', '7 bis 19')), null, COOLANT],
      7: [field('Kraftstoff', '°C', bxf(COLD, 'Etwa wie die Außenluft')), null,
        field('Ansaugluft', '°C', bxf(COLD, 'Etwa wie die Außenluft')), field('Kühlmittel', '°C', bxf(COLD, 'Etwa wie die Außenluft'), bxf('Motor warm', '80 bis 110'))],
      8: [SPEED, WISH, LIMIT('Drehmoment, Obergrenze'), LIMIT('Drehmoment, Grenze gegen Ruß')],
      10: [AIR, field('Luftdruck der Umgebung', 'mbar', bxf('Immer', '900 bis 1.100')), BOOST, PEDAL],
      11: [SPEED, field('Ladedruck, Vorgabe', 'mbar', bxf(IDLE, '900 bis 1.150'), bxf(FULL, '1.900 bis 2.200')), BOOST,
        field('Ansteuerung des Turboladers', '%', bxf(IDLE, '40 bis 90'), bxf(FULL, '20 bis 80'))],
      12: [null, field('Vorglühzeit', 's'), VOLTAGE, COOLANT],
      13: each('Ausgleich der Menge', 'mg/Hub', bxf('Leerlauf, Motor warm', '-2,8 bis 2,8')),
      15: [SPEED, field('Drehmoment des Motors', 'Nm', bxf(IDLE, '25 bis 60')), field('Verbrauch', 'l/h', want(IDLE, '0,2 bis 1,5')), WISH],
      16: [field('Last der Lichtmaschine', '%', bxf('Motor läuft', '5 bis 95')), null, null, VOLTAGE],
      18: each('Zustand der Pumpe-Düse-Einheit', '', bxf('Immer', '0')),
      23: each('Schaltzeit der Pumpe-Düse-Einheit', ['', 'ms'], bxf(IDLE, '-150 bis 150, besser unter 100')),
      28: [field('Gaspedal, Geber 1', 'V', bxf('Nicht getreten', '0,60 bis 0,91'), bxf('Ganz getreten', '3,80 bis 4,94')),
        field('Gaspedal, Geber 2', 'V', bxf('Nicht getreten', '0,30 bis 0,45'), bxf('Ganz getreten', '1,90 bis 2,58')), null, PEDAL],
      51: [SPEED, field('Drehzahl der Nockenwelle', 'U/min', bxf('Motor läuft', 'Halbe Motordrehzahl, höchstens 50 Abstand')), null, null],
      62: [field('Kühlmittel am Motor', '°C', bxf('Motor warm', 'Mindestens 75')), field('Kühlmittel am Kühler', '°C'),
        field('Außenluft', '°C', bxf('Immer', '-30 bis 50')), field('Ansaugluft', '°C', bxf('Immer', '5 bis 80'))],
      63: [field('Druck in der Klimaanlage', 'bar', bxf('Klima aus', '0 bis 8'), bxf('Klima an', '5 bis 30')),
        field('Last des Klimakompressors', 'Nm', bxf('Klima aus', '0'), bxf('Klima an', '2 bis 10')), null, null],
      64: [COOLANT, field('Kühlmittel am Kühler', '°C'), field('Lüfter 1', '%', bxf('Lüfter aus', '8 bis 9'), bxf('Lüfter an', '10 bis 100')), null],
      90: [SPEED, AMOUNT, AIR_TARGET, null],
    },
    // Bremsen: nur mit ESP. Gibt es ein anderes Steuergerät, passt die Einheit nicht und die App zeigt nichts an.
    0x03: {
      1: ['vorn links', 'vorn rechts', 'hinten links', 'hinten rechts'].map((side) => field('Rad ' + side, 'km/h', golf('Auto steht', '0'))),
      4: [field('Lenkwinkel', '°', golf('Räder gerade, Auto steht', '-4,5 bis 4,5, besser unter 1,5')),
        field('Querbeschleunigung', 'm/s²', golf('Auto steht', '-1,5 bis 1,5')), field('Drehrate', '°/s', golf('Auto steht', '-3,5 bis 3,5')), null],
      5: [field('Bremsdruck', 'bar', golf('Bremse nicht getreten', '-8 bis 8')), null, null, null],
      6: [field('Längsbeschleunigung', 'm/s²', golf('Auto steht', '-1,5 bis 1,5')), null, null, null],
    },
    // Klimaanlage: Belegung von einem Jetta 5 mit Climatronic, Sollwerte vom Audi A3 8P
    0x08: {
      2: [field('Strom am Kompressor, Istwert', 'A', want('Klima aus', '0'), want('Klima an', 'Mindestens 0,3')), field('Strom am Kompressor, Vorgabe', 'A', want('Klima aus', '0')), null, null],
      3: [field('Druck in der Klimaanlage', 'bar', want('Klima aus, 20 °C draußen', 'Mindestens 5'), want('Klima an, bis 25 °C draußen', 'Meist bis 16')), null, null, null],
      6: [field('Temperatur nach dem Verdampfer', '°C', want('Klima kühlt seit 5 Minuten', 'Etwa 2 bis 5')), null, null, null],
    },
    0x44: {
      7: [field('Lenkwinkel', '°', golf('Lenkrad gerade, Motor läuft', '-1,5 bis 1,5')), null, null, null],
    },
  };

  // Liefert { name, targets } oder null, wenn nichts belegt ist oder die Einheit nicht passt.
  function find(module, block, index, unit) {
    const f = ((MODULES[module] || {})[block] || [])[index];
    return f && [].concat(f.unit).includes(unit) ? f : null;
  }

  root.VWTARGETS = { MODULES, find, want, field };
})(window);
