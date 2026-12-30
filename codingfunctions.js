// Die Funktionen im Bereich „Codieren“ und was die gelesene Codierung über sie sagt.
// Hier wird nichts geschrieben und nichts freigeschaltet. Was geschrieben werden dürfte, steht allein in WRITE_LIST in coding.js.
// Alles stammt aus Quellen im Netz, am Auto ist nichts geprüft.
(function (root) {
  'use strict';

  // ---------- Quellen ----------

  const RT = 'https://wiki.ross-tech.com/wiki/index.php/';
  const VC = 'https://www.vag-coding.net/vw/golf-5-1k/golf-5-1k-';
  const ross = (page) => ({ name: 'Ross-Tech', url: RT + page });
  const vag = (page) => ({ name: 'vag-coding.net', url: VC + page + '/' });
  const E = { name: 'vagcode.info, 3C0 937 049 E', url: 'https://vagcode.info/en/components/7756fed0e8d08ce7ea9b8c9e3d94ad63.html' };
  const AE = { name: 'vagcode.info, 3C0 937 049 AE', url: 'https://vagcode.info/en/components/7a623dba48c5f5a10722ca9922cefa0d.html' };
  const OPEN = { name: 'OpenOBD (Archiv)', url: 'https://web.archive.org/web/20081223132547/http://de.openobd.org/vw/golf_1k.htm' };
  const SEAT = { name: 'SeatCupra-Forum', url: 'https://www.seatcupra.net/forums/threads/remote-window-closure-opening-with-vag-com.93787/' };
  const TDI = { name: 'TDIClub-Forum', url: 'http://www.forums.tdiclub.com/showthread.php?t=420508' };
  const POWER = ross('VW_Golf_(1K)_Central_Electronics');
  const COMFORT = ross('VW_Golf_(1K)_Comfort_System');
  const DOOR = ross('VW_Golf_(1K)_Door_Electronics_Driver');
  const CLUSTER = ross('VW_Golf_(1K)_Instrument_Cluster');

  // ---------- Stellen in der Codierung ----------

  // Bytes zählen von links, Bits von rechts, beide ab 0. on: Wert, bei dem die Funktion an ist.
  const at = (byte, bit, on = 1) => ({ byte, bit, on });
  // Voraussetzung: Steht das Bit falsch, ist die Funktion aus. Beim Ausschalten bleibt es, wie es ist.
  const need = (byte, bit, on) => ({ byte, bit, on, need: true });
  // Kurze Codierungen sind eine Zahl aus addierten Zweierpotenzen in 3 Byte.
  const value = (n) => { const i = Math.log2(n); return at(2 - (i >> 3), i & 7); };

  // sure: Eine Quelle nennt die Stelle für genau diese Teilenummer. Sonst gilt die Funktion als ungeprüft.
  const power = (...bits) => [
    { number: 0x09, kind: 'long', part: /^3C0937049E$/, lengths: [21], sure: true, bits },
    { number: 0x09, kind: 'long', part: /^3C0937049AE$/, lengths: [23], sure: true, bits },
  ];
  const comfort = (short, long) => [
    ...(short ? [{ number: 0x46, kind: 'long', part: /^1K0959433/, lengths: [12, 13, 14], sure: false, bits: short }] : []),
    { number: 0x46, kind: 'long', part: /^1K0959433/, lengths: [19], sure: false, bits: long },
  ];
  // Ross-Tech nennt bei der Fahrertür als Beispiel nur den Buchstaben AC.
  const doors = (n, sure = true) => [
    ...(sure ? [{ number: 0x42, kind: 'short', part: /^1K0959701AC$/, lengths: [3], sure: true, bits: [value(n)] }] : []),
    { number: 0x42, kind: 'short', part: /^1K0959701/, lengths: [3], sure: false, bits: [value(n)] },
    { number: 0x52, kind: 'short', part: /^1K0959702/, lengths: [3], sure: false, bits: [value(n)] },
  ];

  // ---------- Funktionen ----------

  const LIGHT = 'Licht und Blinker';
  const GLASS = 'Wischer und Scheiben';
  const DOORS = 'Türen, Fenster und Spiegel';
  const DISPLAY = 'Anzeigen';
  const RETROFIT = 'Nachrüsten und Anhänger';

  const CHANCES = {
    ja: 'Geht voraussichtlich', an: 'Vermutlich schon an', ausstattung: 'Nur mit passender Ausstattung',
    pruefen: 'Erst prüfen, dann ändern', offen: 'Noch unklar', nein: 'Geht hier wohl nicht',
  };

  const CODE = 'Laut Ross-Tech verlangt das Kombiinstrument für Anpassungen einen Zugangscode.';
  const ASK = 'Vorher bei TÜV oder DEKRA fragen.';

  // id, number (Steuergerät), topic, name, chance, spots (Stellen), channel (Anpassungskanal), needs, risk, note, sources
  // keep: Ist die Funktion an, bietet die App das Zurückstellen nicht an.
  const LIST = [
    { id: 'komfortblinken', number: 0x09, topic: LIGHT, name: 'Dreimal blinken bei kurzem Antippen', chance: 'an', spots: power(at(2, 1)), risk: 'gering', note: 'Nur an oder aus. Die Anzahl lässt sich beim Golf 5 laut Ross-Tech nicht ändern.', sources: [E, AE, OPEN] },
    { id: 'coming-home', number: 0x09, topic: LIGHT, name: 'Licht leuchtet nach dem Aussteigen nach', chance: 'ja', spots: power(at(0, 7)), risk: 'gering', note: 'In einem Golf brachte das Ausschalten einen Warnton und brennendes Standlicht, bis es wieder an war.', sources: [E, AE, OPEN] },
    { id: 'coming-home-dauer', number: 0x09, topic: LIGHT, name: 'Dauer des Nachleuchtens', chance: 'ja', channel: '1', needs: 'Nachleuchten eingeschaltet', risk: 'gering', note: 'Der mögliche Bereich ist je nach Version verschieden.', sources: [POWER, OPEN] },
    { id: 'leaving-home', number: 0x09, topic: LIGHT, name: 'Licht geht beim Aufschließen an', chance: 'ausstattung', spots: power(at(0, 5)), needs: 'Licht- und Regensensor', risk: 'gering', note: 'Ohne Sensor geht das Licht laut einer Quelle auch am Tag an. Die Dauer steht in Kanal 2.', sources: [E, AE, vag('activate-leaving-home-without-light-sensor')] },
    { id: 'nebel-aus-bei-fernlicht', number: 0x09, topic: LIGHT, name: 'Nebelscheinwerfer gehen bei Fernlicht aus', chance: 'ausstattung', spots: power(at(17, 5)), needs: 'Nebelscheinwerfer', risk: 'gering', sources: [E, AE, OPEN] },
    { id: 'rueckfahrlicht-heckklappe', number: 0x09, topic: LIGHT, name: 'Rückfahrlicht bleibt bei offener Heckklappe aus', chance: 'ja', spots: power(at(3, 3)), risk: 'gering', sources: [E, AE, OPEN] },
    { id: 'fussraum-helligkeit', number: 0x09, topic: LIGHT, name: 'Helligkeit der Fußraumlampen', chance: 'ausstattung', channel: '5', needs: 'Fußraumlampen', risk: 'gering', sources: [POWER, OPEN] },
    { id: 'tuerlicht', number: 0x42, topic: LIGHT, name: 'Licht in der Tür beim Aussteigen', chance: 'ausstattung', spots: doors(64), needs: 'Eingebaute Leuchte', risk: 'gering', sources: [DOOR, vag('activate-lower-door-lights-retrofit')] },
    { id: 'led-kennzeichen', number: 0x09, topic: LIGHT, name: 'Keine Ausfallmeldung bei LED-Kennzeichenlicht', chance: 'pruefen', spots: power(at(18, 0, 0)), needs: 'Zugelassene LED-Lampen', risk: 'gering', note: 'Ein echter Ausfall wird dann nicht mehr gemeldet.', sources: [E, AE, vag('deactivate-burnt-out-bulb-display')] },
    { id: 'dauerfahrlicht', number: 0x09, topic: LIGHT, name: 'Dauerfahrlicht mit allen Leuchten', chance: 'pruefen', spots: power(at(0, 3), need(0, 4, 0)), risk: 'gering', note: ASK + ' Die Variante, bei der das Auto hinten dunkel bleibt, bietet die App nicht an.', sources: [E, AE, OPEN] },
    { id: 'notbremsblinken', number: 0x09, topic: LIGHT, name: 'Bremslicht blinkt bei Vollbremsung', chance: 'pruefen', spots: power(at(17, 0)), needs: 'Passendes Bremsen-Steuergerät', risk: 'gering', note: ASK, sources: [E, AE, OPEN] },
    { id: 'nebelschluss-zwei', number: 0x09, topic: LIGHT, name: 'Zweites Nebelschlusslicht', chance: 'pruefen', spots: power(at(3, 1, 0), at(4, 4)), needs: 'Zweite Lampe mit Kabel, Buchstabe F auf dem Glas', risk: 'mittel', note: 'Ohne passende Leuchte nicht zulässig, dazu kommt ein Fehlereintrag.', sources: [E, AE, OPEN] },
    { id: 'abbiegelicht', number: 0x09, topic: LIGHT, name: 'Nebelscheinwerfer als Abbiegelicht', chance: 'nein', needs: 'Neueres Bordnetz mit 30 Byte', risk: 'mittel', note: 'Den Bordnetz-Steuergeräten von 2007 fehlt die nötige Stelle. Erlaubt nur mit Buchstabe K auf dem Glas.', sources: [vag('corner-lights-activation'), AE] },

    { id: 'heckwischer-rueckwaerts-intervall', number: 0x09, topic: GLASS, name: 'Heckwischer wischt rückwärts mit, wenn vorn Intervall läuft', chance: 'ja', spots: power(at(2, 0)), needs: 'Heckwischer', risk: 'gering', sources: [E, AE, vag('disable-rear-wiper-when-reversing')] },
    { id: 'heckwischer-rueckwaerts-dauer', number: 0x09, topic: GLASS, name: 'Heckwischer wischt rückwärts mit, wenn vorn dauernd gewischt wird', chance: 'ja', spots: power(at(1, 7)), needs: 'Heckwischer', risk: 'gering', sources: [E, AE, OPEN] },
    { id: 'traenenwischen-hinten', number: 0x09, topic: GLASS, name: 'Hinten nach dem Waschen noch einmal nachwischen', chance: 'ja', spots: power(at(3, 5)), needs: 'Heckwischer', risk: 'gering', sources: [E, AE] },
    { id: 'heizzeit', number: 0x09, topic: GLASS, name: 'Heizzeit von Heckscheibe und Spiegeln', chance: 'ja', channel: '3', risk: 'gering', note: 'Längere Zeiten belasten die Batterie.', sources: [POWER] },

    { id: 'verriegeln-beim-anfahren', number: 0x46, topic: DOORS, name: 'Türen verriegeln beim Anfahren', chance: 'ja', channel: '4', spots: comfort([at(0, 4)], [at(0, 4)]), risk: 'gering', note: 'Verriegelt ab 15 km/h. Im Notfall sind die Türen dann von außen zu. Eine Quelle vertauscht diese Stelle mit der fürs Entriegeln.', sources: [COMFORT, vag('automatic-door-locks')] },
    { id: 'entriegeln-schluessel', number: 0x46, topic: DOORS, name: 'Türen entriegeln beim Abziehen des Schlüssels', chance: 'ja', channel: '5', spots: comfort([at(0, 3)], [at(0, 3)]), risk: 'gering', note: 'Zusammen mit dem Verriegeln beim Anfahren gedacht. Eine Quelle vertauscht die beiden Stellen.', sources: [COMFORT, vag('automatic-door-unlocking')] },
    { id: 'nur-fahrertuer', number: 0x46, topic: DOORS, name: 'Beim ersten Druck nur die Fahrertür öffnen', chance: 'ja', channel: '3', spots: comfort([at(0, 0)], [at(0, 0)]), risk: 'gering', sources: [COMFORT, vag('selective-door-unlocking')] },
    { id: 'blinken-schliessen', number: 0x46, topic: DOORS, name: 'Blinken beim Auf- und Zuschließen', chance: 'ja', channel: '7 und 10', spots: comfort([at(6, 2), at(7, 2)], [at(10, 2), at(11, 2)]), risk: 'gering', note: 'Die Kanäle gibt es nicht in jeder Version.', sources: [COMFORT, OPEN] },
    { id: 'hupton-aus', number: 0x46, topic: DOORS, name: 'Ohne Hupton auf- und zuschließen', chance: 'ja', channel: '7 und 10', spots: comfort([at(6, 3, 0), at(7, 3, 0)], [at(10, 3, 0), at(11, 3, 0)]), keep: true, risk: 'gering', note: 'Einen Hupton einschalten bietet die App nicht an, weil Hupen dafür im Verkehr nicht erlaubt ist.', sources: [COMFORT, OPEN] },
    { id: 'fenster-funk-auf', number: 0x46, topic: DOORS, name: 'Fenster per Fernbedienung öffnen', chance: 'an', spots: comfort([at(4, 2), need(3, 5, 0)], [at(7, 2), need(6, 5, 0)]), needs: 'Elektrische Fensterheber', risk: 'gering', note: 'Taste gedrückt halten. In allen gefundenen Beispielen schon an.', sources: [OPEN, SEAT] },
    { id: 'fenster-funk-zu', number: 0x46, topic: DOORS, name: 'Fenster per Fernbedienung schließen', chance: 'an', spots: comfort([at(4, 5), need(3, 5, 0)], [at(7, 5), need(6, 5, 0)]), needs: 'Elektrische Fensterheber', risk: 'gering', note: 'Taste gedrückt halten, nur mit Blick auf das Auto benutzen.', sources: [OPEN, SEAT] },
    { id: 'fenster-kurzer-druck', number: 0x46, topic: DOORS, name: 'Fenster schließen mit kurzem Druck', chance: 'pruefen', spots: comfort([at(3, 6)], [at(6, 6)]), needs: 'Geprüfter Einklemmschutz an jedem Fenster', risk: 'mittel', note: 'Die Fenster schließen dann ohne Aufsicht.', sources: [OPEN, vag('one-touch-window-closing')] },
    { id: 'regenschliessen', number: 0x46, topic: DOORS, name: 'Fenster schließen bei Regen', chance: 'ausstattung', spots: comfort(null, [at(9, 1), need(9, 2, 0)]), needs: 'Licht- und Regensensor, geprüfter Einklemmschutz', risk: 'mittel', note: 'Der Sensor selbst muss auch umgestellt werden, das zeigt die App nicht an.', sources: [ross('VW_Golf_(1K)_Rain/Light_Sensor'), vag('automatic-closing-of-windows-and-roof-in-case-of-rain')] },
    { id: 'spiegel-absenken', number: 0x46, topic: DOORS, name: 'Beifahrerspiegel senkt sich beim Rückwärtsfahren', chance: 'offen', spots: comfort([at(9, 7)], [at(14, 7)]), needs: 'Je nach Quelle Sitz mit Speicher oder Spiegelpaket ab Modelljahr 2007', risk: 'gering', note: 'Im selben Byte steht die Ausstattung der Türen und Fenster.', sources: [OPEN] },
    { id: 'fenster-automatik', number: 0x42, topic: DOORS, name: 'Fenster ganz auf und zu mit einem Druck', chance: 'an', spots: doors(16), risk: 'gering', note: 'Der Einklemmschutz muss an bleiben.', sources: [DOOR, OPEN] },
    { id: 'spiegel-anklappen', number: 0x42, topic: DOORS, name: 'Spiegel elektrisch anklappen', chance: 'nein', spots: doors(4096, false), needs: 'Anklappbare Spiegel und Türsteuergerät ab Modelljahr 2008', risk: 'gering', sources: [DOOR] },

    { id: 'verbrauchsanzeige', number: 0x17, topic: DISPLAY, name: 'Verbrauchsanzeige genauer einstellen', chance: 'offen', channel: '3', needs: 'Bordcomputer', risk: 'gering', note: CODE, sources: [CLUSTER, vag('correction-of-odb-consumption-display')] },
    { id: 'sprache', number: 0x17, topic: DISPLAY, name: 'Sprache der Anzeige', chance: 'offen', channel: '4', needs: 'Anzeige mit Text', risk: 'gering', note: CODE, sources: [CLUSTER, vag('change-odb-language')] },
    { id: 'zeigertest', number: 0x17, topic: DISPLAY, name: 'Zeiger schlagen beim Einschalten der Zündung aus', chance: 'nein', risk: 'gering', note: 'Die Kombiinstrumente dieser Jahre können es laut Forum nicht.', sources: [TDI] },

    { id: 'verbauliste', number: 0x19, topic: RETROFIT, name: 'Nachgerüstetes Steuergerät anmelden', chance: 'offen', needs: 'Nur nach einem Umbau', risk: 'mittel', note: 'Falsch gesetzt fehlen Steuergeräte und es gibt Fehlereinträge. Die App liest diese Liste nur.', sources: [ross('VW_Golf_(1K)_CAN-Gateway'), OPEN] },
    { id: 'anhaenger', number: 0x69, topic: RETROFIT, name: 'Anhängerkupplung', chance: 'nein', risk: 'gering', note: 'Ab Werk eingerichtet. Hier steht nur das Land, zu gewinnen gibt es nichts.', sources: [ross('VW_Golf_(1K)_Trailer')] },
  ].map((f) => ({ needs: '', note: '', channel: '', spots: [], keep: false, ...f }));

  // ---------- Was die gelesene Codierung sagt ----------

  const hex = (b) => b.toString(16).toUpperCase().padStart(2, '0');
  const decimal = (bytes) => String(bytes.reduce((n, b) => n * 256 + b, 0)).padStart(7, '0');
  const numbers = (f) => (f.spots.length ? [...new Set(f.spots.map((s) => s.number))] : [f.number]);
  const fits = (s, c) => s.number === c.number && s.kind === c.kind && s.lengths.includes(c.bytes.length) && s.part.test(c.part.replace(/\s/g, ''));
  const isOn = (bytes, b) => ((bytes[b.byte] >> b.bit) & 1) === b.on;

  function stateOf(spot, bytes) {
    if (!spot.bits.every((b) => !b.need || isOn(bytes, b))) return 'aus';
    const own = spot.bits.filter((b) => !b.need);
    const count = own.filter((b) => isOn(bytes, b)).length;
    return count === own.length ? 'an' : count ? 'teilweise' : 'aus';
  }

  // Codierung nach dem Umschalten. Nur die Bits dieser Funktion ändern sich.
  function switched(spot, bytes, on) {
    const next = bytes.slice();
    for (const b of spot.bits) {
      if (b.need && !on) continue;
      const bit = on ? b.on : 1 - b.on;
      next[b.byte] = bit ? next[b.byte] | (1 << b.bit) : next[b.byte] & ~(1 << b.bit);
    }
    return next;
  }

  function difference(kind, before, after) {
    if (kind === 'short') return `Die Codierung ${decimal(before)} würde zu ${decimal(after)}.`;
    const bytes = before.map((b, i) => (b === after[i] ? '' : `Byte ${i} von ${hex(b)} auf ${hex(after[i])}`)).filter(Boolean);
    return `Es würde sich ändern: ${bytes.join(', ')}. Alles andere bleibt gleich.`;
  }

  function lookAt(f, number, c) {
    const none = (why, sure = false) => ({ number, state: null, sure, why, spot: null, change: null });
    if (!f.spots.length) return none(f.channel ? 'Steht in einem Anpassungskanal, den die App noch nicht lesen kann.' : 'Dafür ist keine Stelle in der Codierung bekannt.');
    if (!c) return none('', f.spots.some((s) => s.number === number && s.sure));
    if (c.kind === 'none') return none(c.error || 'Das Steuergerät ließ sich nicht lesen.', f.spots.some((s) => s.number === number && s.sure));
    const spot = f.spots.find((s) => fits(s, c));
    if (!spot) return none(`Für das Steuergerät ${c.part} mit ${c.bytes.length} Byte Codierung ist die Stelle nicht bekannt.`);
    const state = stateOf(spot, c.bytes);
    const offered = f.chance !== 'nein' && !(f.keep && state === 'an');
    const on = state !== 'an';
    const bytes = offered ? switched(spot, c.bytes, on) : null;
    return { number, state, sure: spot.sure, why: '', spot, change: bytes && { on, bytes, text: difference(c.kind, c.bytes, bytes) } };
  }

  // readings: Map von der Nummer des Steuergeräts auf das Ergebnis von CodingBus.read()
  // state: 'an', 'aus', 'teilweise' oder null für unbekannt. sure: jede beteiligte Stelle ist für die gelesene Teilenummer belegt.
  function look(f, readings = new Map()) {
    const parts = numbers(f).map((n) => lookAt(f, n, readings.get(n)));
    const known = parts.filter((p) => p.state);
    const state = !known.length ? null : known.every((p) => p.state === known[0].state) ? known[0].state : 'teilweise';
    return { state, sure: known.length ? known.every((p) => p.sure) : parts.some((p) => p.sure), parts };
  }

  // Die Stelle in Worten
  function place(spot) {
    if (spot.kind === 'short') return `Wert ${spot.bits.reduce((n, b) => n + 2 ** (8 * (2 - b.byte) + b.bit), 0)}`;
    return spot.bits.map((b) => `Byte ${b.byte} Bit ${b.bit}`).join(' und ');
  }

  root.CODINGFUNCTIONS = { LIST, CHANCES, TOPICS: [LIGHT, GLASS, DOORS, DISPLAY, RETROFIT], look, place };
})(window);
