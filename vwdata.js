// Namen, Fehlertexte und Messwert-Umrechnung für VW-Steuergeräte (KWP2000).
// Grundsatz: Ist eine Bedeutung nicht gesichert, steht nur die Nummer da, kein geratener Text.
(function (root) {
  'use strict';

  const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');

  // Schlüssel sind die Adressen, wie Werkstatt-Tester sie anzeigen (hexadezimal geschrieben).
  const MODULES = {
    0x01: 'Motor', 0x02: 'Getriebe', 0x03: 'Bremsen (ABS/ESP)', 0x05: 'Zugang und Startberechtigung',
    0x06: 'Beifahrersitz', 0x07: 'Anzeige- und Bedieneinheit', 0x08: 'Klimaanlage und Heizung', 0x09: 'Bordnetz',
    0x10: 'Einparkhilfe 2', 0x11: 'Motor 2', 0x13: 'Abstandsregelung', 0x14: 'Fahrwerk', 0x15: 'Airbag',
    0x16: 'Lenkradelektronik', 0x17: 'Kombiinstrument', 0x18: 'Standheizung', 0x19: 'Diagnose-Gateway',
    0x20: 'Fernlichtassistent', 0x22: 'Allradantrieb', 0x25: 'Wegfahrsperre', 0x26: 'Verdeck',
    0x29: 'Scheinwerfer links', 0x31: 'Diagnose-Interface', 0x34: 'Niveauregelung', 0x35: 'Zentralverriegelung',
    0x36: 'Fahrersitz', 0x37: 'Navigation', 0x39: 'Scheinwerfer rechts', 0x42: 'Tür Fahrerseite',
    0x44: 'Lenkhilfe', 0x45: 'Innenraumüberwachung', 0x46: 'Komfortsystem', 0x47: 'Soundsystem',
    0x52: 'Tür Beifahrerseite', 0x53: 'Parkbremse', 0x55: 'Leuchtweitenregelung', 0x56: 'Radio',
    0x57: 'TV-Empfänger', 0x61: 'Batterieregelung', 0x62: 'Tür hinten links', 0x65: 'Reifendruckkontrolle',
    0x67: 'Sprachbedienung', 0x68: 'Scheibenwischer', 0x69: 'Anhänger', 0x72: 'Tür hinten rechts',
    0x75: 'Telematik', 0x76: 'Einparkhilfe', 0x77: 'Telefon',
  };

  // ---------- Fehlercodes ----------

  // Fünfstellige VW-Nummern. Nummer und Bedeutung sind jeweils mit einer veröffentlichten Liste abgeglichen.
  const FAULTS = {
    '00003': 'Steuergerät',
    '00281': 'Geschwindigkeitsgeber G68',
    '00283': 'Raddrehzahlsensor vorn links G47',
    '00285': 'Raddrehzahlsensor vorn rechts G45',
    '00287': 'Raddrehzahlsensor hinten rechts G44',
    '00290': 'Raddrehzahlsensor hinten links G46',
    '00301': 'ABS-Rückförderpumpe V39',
    '00302': 'Relais für ABS-Magnetventile J106',
    '00381': 'Datenbus Kombiinstrument',
    '00446': 'Funktion eingeschränkt wegen Unterspannung',
    '00447': 'Funktion eingeschränkt wegen Überspannung',
    '00457': 'Bordnetzsteuergerät J519',
    '00463': 'Steuergerät für digitales Soundpaket J525',
    '00465': 'Steuergerät für Telefon/Telematik J526',
    '00466': 'Steuergerät für Lenksäulenelektronik J527',
    '00469': 'Datenbus Infotainment läuft im Eindrahtbetrieb',
    '00470': 'Datenbus Komfort läuft im Eindrahtbetrieb',
    '00473': 'Steuergerät für elektrische Parkbremse J540',
    '00474': 'Steuergerät für Wegfahrsperre',
    '00493': 'ESP-Sensoreinheit G419',
    '00495': 'ESP-Sensoreinheit: Versorgungsspannung',
    '00522': 'Kühlmitteltemperaturgeber G62',
    '00526': 'Bremslichtschalter F',
    '00532': 'Versorgungsspannung',
    '00562': 'Geber für Ölstand und Öltemperatur G266',
    '00566': 'Lenkhilfe: Betrieb',
    '00572': 'Geber für Lenkposition G268',
    '00573': 'Geber für Lenkmoment G269',
    '00588': 'Airbagzünder Fahrerseite N95',
    '00589': 'Airbagzünder 1 Beifahrerseite N131',
    '00590': 'Airbagzünder 2 Beifahrerseite N132',
    '00591': 'Gurtschalter Fahrerseite E24',
    '00592': 'Gurtschalter Beifahrerseite E25',
    '00595': 'Crashdaten gespeichert',
    '00603': 'Stellmotor für Fußraum-/Defrostklappe V85',
    '00604': 'Potentiometer G113 im Stellmotor für Staudruckklappe V71',
    '00625': 'Geschwindigkeitssignal',
    '00654': 'Zünder Gurtstraffer Fahrerseite N153',
    '00655': 'Zünder Gurtstraffer Beifahrerseite N154',
    '00656': 'Sitzbelegungssensor Beifahrerseite G128',
    '00668': 'Bordspannung Klemme 30',
    '00716': 'Stellmotor für Umluftklappe V113',
    '00756': 'Geber für Ausströmtemperatur links G150',
    '00757': 'Geber für Ausströmtemperatur rechts G151',
    '00761': 'Im Motorsteuergerät sind Fehler gespeichert',
    '00766': 'Geber für Ausströmtemperatur G152',
    '00771': 'Tankgeber G',
    '00772': 'Öldruckschalter F22',
    '00778': 'Lenkwinkelgeber G85',
    '00779': 'Außentemperaturfühler G17',
    '00787': 'Temperaturfühler Frischluftansaugkanal G89',
    '00792': 'Druckschalter Klimaanlage F129',
    '00797': 'Fotosensor für Sonneneinstrahlung G107',
    '00809': 'Bremskraftverstärker für ESP',
    '00816': 'Geber für Lenkhilfe G250',
    '00818': 'Geber für Ausströmtemperatur am Verdampfer G263',
    '00819': 'Hochdruckgeber Klimaanlage G65',
    '00849': 'S-Kontakt am Zündanlassschalter D',
    '00886': 'Blinkerschalter E2',
    '00888': 'Schalter für Wischer-Intervallbetrieb E22',
    '00890': 'Taster für beheizbare Heckscheibe E230',
    '00896': 'Schließeinheit Heckklappe F256',
    '00898': 'Ansteuerung Klimakompressor',
    '00901': 'Rückfahrleuchten',
    '00906': 'Signalhorn H1',
    '00907': 'Eingriff des Lastmanagements (Verbraucher abgeschaltet)',
    '00912': 'Fensterheberschalter vorn links E40',
    '00913': 'Fensterheberschalter vorn rechts, in der Fahrertür E81',
    '00914': 'Fensterheberschalter hinten links, in der Fahrertür E53',
    '00915': 'Fensterheberschalter hinten rechts, in der Fahrertür E55',
    '00919': 'Heckwischermotor V12',
    '00920': 'Beheizbare Außenspiegel',
    '00928': 'Schließeinheit Tür Fahrerseite F220',
    '00929': 'Schließeinheit Tür Beifahrerseite F221',
    '00930': 'Schließeinheit Tür hinten links F222',
    '00931': 'Schließeinheit Tür hinten rechts F223',
    '00932': 'Fensterhebermotor Fahrerseite V147',
    '00933': 'Fensterhebermotor Beifahrerseite V148',
    '00934': 'Fensterhebermotor hinten links V26',
    '00935': 'Fensterhebermotor hinten rechts V27',
    '00936': 'Fensterheberschalter Beifahrerseite E107',
    '00937': 'Fensterheberschalter hinten links E52',
    '00938': 'Fensterheberschalter hinten rechts E54',
    '00943': 'Beheizbarer Außenspiegel Fahrerseite Z4',
    '00944': 'Beheizbarer Außenspiegel Beifahrerseite Z5',
    '00946': 'Innenleuchte W',
    '00947': 'Schalter für Heckklappen-Fernentriegelung E188',
    '00955': 'Schlüssel 1',
    '00956': 'Schlüssel 2',
    '00957': 'Schlüssel 3',
    '00958': 'Schlüssel 4',
    '00967': 'Blinker links',
    '00968': 'Blinker rechts',
    '00975': 'Beheizbare Heckscheibe Z1',
    '00978': 'Abblendlicht links M29',
    '00979': 'Abblendlicht rechts M31',
    '00984': 'Schlusslicht links M4',
    '00985': 'Schlusslicht rechts M2',
    '00987': 'Bremslicht links M9',
    '00988': 'Bremslicht rechts M10',
    '01024': 'Regensensor G213',
    '01034': 'Fensterheber Fahrerseite: Überhitzungsschutz aktiv',
    '01035': 'Fensterheber Beifahrerseite: Überhitzungsschutz aktiv',
    '01036': 'Fensterheber hinten links: Überhitzungsschutz aktiv',
    '01037': 'Fensterheber hinten rechts: Überhitzungsschutz aktiv',
    '01038': 'Zentralverriegelung: Überhitzungsschutz aktiv',
    '01039': 'Geber für Kühlmitteltemperaturanzeige G2',
    '01042': 'Steuergerät nicht codiert',
    '01044': 'Steuergerät falsch codiert',
    '01087': 'Grundeinstellung nicht durchgeführt',
    '01114': 'Schalter für Handbremskontrolle F9',
    '01128': 'Lesespule der Wegfahrsperre D2',
    '01130': 'ABS-Betrieb',
    '01131': 'Ansteuerung der Blinker',
    '01134': 'Alarmhorn H12',
    '01135': 'Sensoren der Innenraumüberwachung',
    '01169': 'Türkontaktschalter Fahrerseite F2',
    '01176': 'Schlüssel',
    '01179': 'Schlüssel falsch programmiert',
    '01200': 'Versorgungsspannung ABS-Ventile',
    '01201': 'Versorgungsspannung ABS-Pumpe',
    '01206': 'Signal für die Dauer „Zündung aus“',
    '01211': 'Zünder Gurtstraffer hinten Fahrerseite N196',
    '01212': 'Zünder Gurtstraffer hinten Beifahrerseite N197',
    '01214': 'Crashdaten für Gurtstraffer gespeichert',
    '01217': 'Zünder Seitenairbag vorn Fahrerseite N199',
    '01218': 'Zünder Seitenairbag vorn Beifahrerseite N200',
    '01219': 'Zünder Seitenairbag hinten Fahrerseite N201',
    '01220': 'Zünder Seitenairbag hinten Beifahrerseite N202',
    '01221': 'Crashsensor Seitenairbag Fahrerseite G179',
    '01222': 'Crashsensor Seitenairbag Beifahrerseite G180',
    '01228': 'Schlüsselschalter für Beifahrerairbag-Abschaltung E224',
    '01271': 'Stellmotor für Temperaturklappe V68',
    '01272': 'Stellmotor für Zentralklappe V70',
    '01273': 'Frischluftgebläse V2',
    '01274': 'Stellmotor für Staudruckklappe V71',
    '01276': 'ABS-Hydraulikpumpe V64',
    '01280': 'Beifahrerairbag ist abgeschaltet',
    '01281': 'Fahrerairbag ist abgeschaltet',
    '01284': 'Seitenairbag Fahrerseite ist abgeschaltet',
    '01285': 'Seitenairbag Beifahrerseite ist abgeschaltet',
    '01286': 'Gurtstraffer Fahrerseite ist abgeschaltet',
    '01287': 'Gurtstraffer Beifahrerseite ist abgeschaltet',
    '01288': 'Versorgungsspannung Klemme 30',
    '01289': 'Versorgungsspannung Klemme 15',
    '01296': 'Geber für Ausströmtemperatur Mitte G191',
    '01297': 'Geber für Ausströmtemperatur Fußraum G192',
    '01299': 'Diagnose-Interface für Datenbus (Gateway)',
    '01300': 'Steuergerät für Navigation J401',
    '01303': 'Sende- und Empfangsgerät für Telefon',
    '01304': 'Radio',
    '01305': 'Datenbus Infotainment',
    '01309': 'Steuergerät für Lenkhilfe',
    '01312': 'Datenbus Antrieb',
    '01314': 'Motorsteuergerät',
    '01315': 'Getriebesteuergerät',
    '01316': 'Bremsensteuergerät (ABS)',
    '01317': 'Steuergerät im Kombiinstrument J285',
    '01320': 'Steuergerät für Klimaanlage',
    '01321': 'Airbagsteuergerät J234',
    '01324': 'Steuergerät für Allradantrieb J492',
    '01325': 'Steuergerät für Reifendrucküberwachung',
    '01328': 'Datenbus Komfort',
    '01330': 'Zentralsteuergerät für Komfortsystem J393',
    '01331': 'Türsteuergerät Fahrerseite J386',
    '01332': 'Türsteuergerät Beifahrerseite J387',
    '01333': 'Türsteuergerät hinten links J388',
    '01334': 'Türsteuergerät hinten rechts J389',
    '01336': 'Datenbus Komfort',
    '01423': 'Geber für Querbeschleunigung G200',
    '01424': 'Geber für Drehrate G202',
    '01435': 'Geber 1 für Bremsdruck G201',
    '01486': 'Systemfunktionstest aktiviert',
    '01542': 'Geber für Drehrate G202',
    '01578': 'Kontrolllampe „Beifahrerairbag aus“ K145',
    '01656': 'Crashsignal',
    '01809': 'Stellmotor für Temperaturklappe links V158',
    '01810': 'Stellmotor für Temperaturklappe rechts V159',
    '65535': 'Interner Speicherfehler im Steuergerät (vor einem Tausch erst Spannung und Masse prüfen)',
  };

  const sae = (code) => 'PCBU'[code >> 14] + ((code >> 12) & 3) + (code & 0xfff).toString(16).toUpperCase().padStart(3, '0');

  // describeCode liefert bei unbekannten Codes einen Ersatzsatz, der hier nicht als Bedeutung gelten soll.
  function saeText(code) {
    const text = root.describeCode ? root.describeCode(code) : null;
    return text && !/herstellereigener Code|keine Beschreibung/.test(text) ? text : null;
  }

  function describe(number, code) {
    const decimal = String(code).padStart(5, '0');
    const engineLike = number === 0x01 || number === 0x02 || number === 0x11;
    if (!engineLike || code === 0xffff) return { code: decimal, text: FAULTS[decimal] || null };

    let shown = null;
    if (code < 0x4000 || code >= 0xc000) {
      shown = sae(code); // Bereich 0xC000 aufwärts sind genormte Datenbus-Codes (U)
    } else if (code < 0x5000) {
      // Alte VW-Zählung: 16384 + 1024 je Tausenderstelle + die letzten drei Stellen, dezimal
      const rest = code - 0x4000;
      if (rest % 1024 < 1000) shown = 'P' + (rest >> 10) + String(rest % 1024).padStart(3, '0');
    }
    return shown ? { code: shown, text: saeText(shown) } : { code: decimal, text: null };
  }

  const FAULT_TYPES = [
    '', 'oberer Grenzwert überschritten', 'unterer Grenzwert unterschritten', 'mechanischer Fehler',
    'kein Signal/keine Kommunikation', 'Grundeinstellung oder Anpassung fehlt oder ist falsch',
    'Kurzschluss nach Plus', 'Kurzschluss nach Masse', 'unplausibles Signal',
    'Unterbrechung oder Kurzschluss nach Masse', 'Unterbrechung oder Kurzschluss nach Plus', 'Unterbrechung',
    'elektrischer Fehler im Stromkreis', 'Fehlerspeicher des betroffenen Steuergeräts auslesen', 'defekt', '',
  ];

  function faultType(status) {
    return { text: FAULT_TYPES[status & 15], sporadic: ((status >> 5) & 3) === 1 };
  }

  // ---------- Messwertblöcke ----------

  // Jedes Feld besteht aus Formelnummer und zwei Bytes a, b. Die Tabelle ist von der Community ermittelt,
  // nicht vom Hersteller veröffentlicht. Wo Quellen sich widersprechen, gilt die Mehrheit, bei Gleichstand der Rohwert.
  const word = (a, b) => a * 256 + b;
  const signed = (a, b) => (a > 127 ? word(a, b) - 65536 : word(a, b));
  const F = (unit, digits, calc) => ({ unit, digits, calc });
  const T = (text) => ({ text });

  const FORMULAS = {
    1: F('U/min', 0, (a, b) => (a * b) / 5),
    2: F('%', 1, (a, b) => a * b * 0.002),
    3: F('°', 1, (a, b) => a * b * 0.002),
    4: F('° vor OT', 2, (a, b) => a * (127 - b) * 0.01),
    5: F('°C', 1, (a, b) => a * (b - 100) * 0.1),
    6: F('V', 2, (a, b) => a * b * 0.001),
    7: F('km/h', 0, (a, b) => a * b * 0.01),
    8: F('', 1, (a, b) => a * b * 0.1),
    9: F('°', 1, (a, b) => a * (b - 127) * 0.02),
    10: T((a, b) => (b ? 'warm' : 'kalt')),
    11: F('', 3, (a, b) => 1 + a * (b - 128) * 0.0001),
    12: F('Ω', 3, (a, b) => a * b * 0.001),
    13: F('mm', 3, (a, b) => a * (b - 127) * 0.001),
    14: F('bar', 2, (a, b) => a * b * 0.005),
    15: F('ms', 2, (a, b) => a * b * 0.01),
    16: T((a, b) => (a & b).toString(2).padStart(8, '0')), // a gibt an, welche Bits in b benutzt werden
    17: T((a, b) => ascii(a, b)),
    18: F('mbar', 0, (a, b) => a * b * 0.04),
    19: F('l', 1, (a, b) => a * b * 0.01),
    20: F('%', 1, (a, b) => (a * (b - 128)) / 128),
    21: F('V', 2, (a, b) => a * b * 0.001),
    22: F('ms', 2, (a, b) => a * b * 0.001),
    23: F('%', 1, (a, b) => (a * b) / 256),
    24: F('A', 2, (a, b) => a * b * 0.001),
    25: F('g/s', 1, (a, b) => b * 1.421 + a / 182),
    26: F('°C', 0, (a, b) => b - a),
    27: F('° vor OT', 2, (a, b) => a * (b - 128) * 0.01),
    28: F('', 0, (a, b) => b - a),
    29: T((a, b) => (b < a ? 'Kennfeld 1' : 'Kennfeld 2')),
    30: F('° KW', 1, (a, b) => (a * b) / 12),
    31: F('', 2, (a, b) => (a * b) / 2560),
    32: F('', 0, (a, b) => (b > 128 ? b - 256 : b)),
    33: F('%', 1, (a, b) => (100 * b) / (a || 1)),
    34: F('', 2, (a, b) => a * (b - 128) * 0.01),
    35: F('l/h', 2, (a, b) => a * b * 0.01),
    36: F('km', 0, (a, b) => word(a, b) * 10),
    38: F('° KW', 2, (a, b) => a * (b - 128) * 0.001),
    39: F('mg/Hub', 1, (a, b) => (a * b) / 256),
    40: F('A', 1, (a, b) => a * 25.5 + b * 0.1 - 400),
    41: F('Ah', 0, (a, b) => a * 255 + b),
    42: F('kW', 1, (a, b) => a * 25.5 + b * 0.1 - 400),
    43: F('V', 1, (a, b) => a * 25.5 + b * 0.1),
    44: T((a, b) => `${String(a).padStart(2, '0')}:${String(b).padStart(2, '0')}`),
    47: F('ms', 0, (a, b) => a * (b - 128)),
    48: F('', 0, (a, b) => a * 255 + b),
    49: F('mg/Hub', 0, (a, b) => a * b * 0.025),
    50: F('mbar', 0, (a, b) => ((b - 128) * 100) / (a || 1)),
    51: F('mg/Hub', 2, (a, b) => (a * (b - 128)) / 255),
    52: F('Nm', 1, (a, b) => a * (b - 50) * 0.02),
    53: F('g/s', 1, (a, b) => (b - 128) * 1.4222 + a * 0.006),
    54: F('', 0, word),
    55: F('s', 2, (a, b) => a * b * 0.005),
    56: F('', 0, word),
    57: F('', 0, (a, b) => word(a, b) + 65536),
    58: F('1/s', 1, (a, b) => (b > 127 ? b - 256 : b) * 1.023),
    59: F('', 3, (a, b) => word(a, b) / 32768),
    60: F('s', 2, (a, b) => word(a, b) * 0.01),
    61: F('', 2, (a, b) => (b - 128) / (a || 1)),
    62: F('s', 1, (a, b) => a * b * 0.256),
    63: T((a, b) => ascii(a, b)),
    64: F('Ω', 0, (a, b) => a + b),
    65: F('mm', 2, (a, b) => a * (b - 127) * 0.01),
    66: F('V', 2, (a, b) => (a * b) / 511.12),
    67: F('°', 0, (a, b) => signed(a, b) * 2.5),
    68: F('°/s', 1, (a, b) => signed(a, b) * 0.1358),
    69: F('bar', 1, (a, b) => signed(a, b) * 0.3255),
    70: F('m/s²', 2, (a, b) => signed(a, b) * 0.192),
    71: F('cm', 0, (a, b) => a * b),
    72: F('V', 2, (a, b) => (a * 255 + b * (211 - a)) / 4080),
    73: F('Ω', 2, (a, b) => a * b * 0.01),
    74: F('Monate', 1, (a, b) => a * b * 0.1),
    75: F('', 0, word),
    76: F('kΩ', 0, (a, b) => a * 255 + b),
    77: F('V', 2, (a, b) => a / 16 + b / 68),
    78: F('1/s', 1, (a, b) => (b > 127 ? b - 256 : b) * 1.819),
    79: F('', 0, (a, b) => b),
    80: F('kΩ', 2, (a, b) => word(a, b) * 0.01),
    81: F('°', 2, (a, b) => signed(a, b) * 0.04375),
    82: F('m/s²', 2, (a, b) => signed(a, b) * 0.00981),
    83: F('bar', 2, (a, b) => signed(a, b) * 0.01),
  };

  function ascii(a, b) {
    return [a, b].map((c) => (c > 31 && c < 127 ? String.fromCharCode(c) : ' ')).join('').trim() || '–';
  }

  function blockValue(id, a, b) {
    const f = FORMULAS[id];
    if (!f) return { text: `Rohwert ${id}: ${hex(a)} ${hex(b)}`, unit: '', number: null };
    if (f.text) return { text: f.text(a, b), unit: '', number: null };
    const factor = 10 ** f.digits;
    const number = f.calc(a, b);
    const rounded = Math.round(number * factor) / factor + 0; // + 0 macht aus -0 eine 0
    return {
      text: rounded.toLocaleString('de-DE', { minimumFractionDigits: f.digits, maximumFractionDigits: f.digits }),
      unit: f.unit,
      number,
    };
  }

  // Belegung nach der Beschreibung eines verwandten Pumpe-Düse-TDI mit EDC16.
  const engineBlocks = [
    { block: 1, title: 'Einspritzmenge und Grunddaten' },
    { block: 3, title: 'Abgasrückführung und Luftmasse' },
    { block: 4, title: 'Pumpe-Düse-Einspritzung' },
    { block: 7, title: 'Temperaturen' },
    { block: 10, title: 'Luftmasse, Luftdruck, Ladedruck, Gaspedal' },
    { block: 11, title: 'Ladedruckregelung' },
    { block: 13, title: 'Laufruhe der Zylinder' },
    { block: 15, title: 'Verbrauch und Drehmoment' },
  ];

  root.VWDATA = {
    moduleName: (number) => MODULES[number] || 'Steuergerät ' + hex(number),
    describe, faultType, blockValue, engineBlocks,
  };
})(window);
