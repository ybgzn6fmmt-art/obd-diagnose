// Der Bereich „Turbo und Motor“: Messwertblöcke mit Namen statt „Feld 1 bis 4“ und die Auswertung einer Messung.
// Hier wird nur gelesen. Am Auto ist nichts geprüft.
// Belegung der Blöcke nach Beschreibungen verwandter Pumpe-Düse-Motoren mit EDC16:
//   https://sites.google.com/site/1810martin/vcds-and-pd-tdi-engine-health-check
//   https://forums.tdiclub.com/index.php?threads/vcds-measure-group-11.409745/
(function (root) {
  'use strict';

  const { blockValue } = root.VWDATA;

  const ENGINE = 0x01;
  const BOOST = 11;
  const OTHERS = [1, 3];

  // Je Feld: Name und erwartete Einheit. Passt die Einheit nicht, steht dort bei diesem Motor etwas anderes.
  const LAYOUT = {
    1: [['rpm', 'U/min'], ['fuel', 'mg/Hub'], null, ['coolant', '°C']],
    3: [['rpm', 'U/min'], ['airTarget', 'mg/Hub'], ['air', 'mg/Hub'], ['egr', '%']],
    11: [['rpm', 'U/min'], ['target', 'mbar'], ['actual', 'mbar'], ['duty', '%']],
  };

  const VALUES = [
    { key: 'actual', name: 'Ladedruck jetzt', unit: 'mbar', digits: 0 },
    { key: 'target', name: 'Ladedruck verlangt', unit: 'mbar', digits: 0 },
    { key: 'rpm', name: 'Drehzahl', unit: 'U/min', digits: 0 },
    { key: 'duty', name: 'Ansteuerung Turbolader', unit: '%', digits: 0 },
    { key: 'fuel', name: 'Einspritzmenge', unit: 'mg/Hub', digits: 1 },
    { key: 'coolant', name: 'Kühlmittel', unit: '°C', digits: 0 },
    { key: 'air', name: 'Luftmasse jetzt', unit: 'mg/Hub', digits: 0 },
    { key: 'airTarget', name: 'Luftmasse verlangt', unit: 'mg/Hub', digits: 0 },
    { key: 'egr', name: 'Ansteuerung Abgasrückführung', unit: '%', digits: 0 },
  ];

  const STRANGE = 'Die Antwort passt nicht zu dem, was verwandte Motoren liefern. Die App zeigt deshalb nichts an, statt zu raten. Unter „Messwerte“ siehst du Block 11 ohne Deutung.';

  // Liefert die benannten Werte oder null, wenn die Einheiten nicht passen.
  function parse(block, fields) {
    const out = {};
    for (const [i, want] of LAYOUT[block].entries()) {
      if (!want) continue;
      const f = fields[i];
      const v = f && blockValue(f.id, f.a, f.b);
      if (!v || v.unit !== want[1] || !Number.isFinite(v.number)) return null;
      out[want[0]] = v.number;
    }
    return out;
  }

  // ---------- Messung auswerten ----------

  const SECONDS = 60; // so lange läuft eine Messung höchstens
  const LOAD = 300; // mbar über der Umgebungsluft: ab hier zählt es als angeforderter Ladedruck
  const STEADY = 100; // mbar: So wenig darf sich das Soll in den letzten 2 Sekunden geändert haben
  const HOLD = 2000; // ms
  const FLAT = 0.3; // Kommt weniger als dieser Teil des verlangten Anstiegs an, bleibt der Druck praktisch aus

  // points: [{ t in ms, rpm, target, actual, duty }]
  function analyse(points) {
    if (points.length < 10) return { kind: 'few', count: points.length };
    // Beginnt die Messung schon unter Ladedruck, ist der kleinste Wert nicht die Umgebungsluft. Mehr als 1050 mbar hat sie nie.
    const ambient = Math.min(1050, ...points.map((p) => p.actual));
    const load = points.filter((p) => p.target >= ambient + LOAD);
    const best = (list, value) => list.reduce((a, b) => (value(b) > value(a) ? b : a));
    const peak = best(points, (p) => p.actual);
    const base = { count: points.length, seconds: (points.at(-1).t - points[0].t) / 1000, ambient, peak };
    if (load.length < 5) return { ...base, kind: 'noload' };
    const wanted = best(load, (p) => p.target).target;
    // Der Turbo braucht Zeit. Fehlender Druck zählt deshalb nur, wenn das Soll schon 2 Sekunden gehalten wird.
    const steady = load.filter((p) => {
      const before = points.filter((q) => q.t <= p.t && q.t >= p.t - HOLD);
      return p.t - points[0].t >= HOLD && before.every((q) => Math.abs(q.target - p.target) <= STEADY);
    });
    const missing = steady.length ? Math.max(0, ...steady.map((p) => p.target - p.actual)) : null;
    const over = Math.max(0, ...load.map((p) => p.actual - p.target));
    const kind = peak.actual - ambient < FLAT * (wanted - ambient) ? 'flat' : 'follows';
    return { ...base, kind, wanted, missing, over };
  }

  const num = (n, digits = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

  // Ergebnis in Worten: { title, lines }
  function verdict(r) {
    if (r.kind === 'few') return { title: 'Zu kurz gemessen', lines: ['Die Messung hat zu wenige Werte. Lass sie ein paar Sekunden länger laufen.'] };
    const peak = `Höchster Ladedruck: ${num(r.peak.actual)} mbar bei ${num(r.peak.rpm)} Umdrehungen.`;
    if (r.kind === 'noload') return { title: 'Kaum Ladedruck verlangt', lines: [peak, 'Der Motor hat kaum Ladedruck angefordert, darüber lässt sich nichts sagen. Miss noch einmal beim kräftigen Beschleunigen in einem hohen Gang.'] };
    const wanted = `Höchstens verlangt: ${num(r.wanted)} mbar.`;
    if (r.kind === 'flat') {
      return { title: 'Es kommt kaum Ladedruck an', bad: true, lines: [peak, wanted, 'Der Motor verlangt Druck, aber er steigt fast nicht. Lass Ladeluftschläuche, Unterdruckschläuche und den Turbolader prüfen.'] };
    }
    return {
      title: 'Der Ladedruck steigt mit',
      lines: [
        peak, wanted,
        r.missing === null ? 'Der verlangte Druck wurde nie 2 Sekunden lang gehalten. Ob auf Dauer etwas fehlt, zeigt diese Messung nicht.' : `Bei gehaltenem Druck fehlten höchstens ${num(r.missing)} mbar.`,
        `Darüber lag er höchstens ${num(r.over)} mbar. Ein kurzes Überschwingen ist laut Quelle normal.`,
        'Eine feste Grenze für die Abweichung war nicht zu finden, deshalb bewertet die App sie nicht. Vergleiche lieber zwei Messungen unter gleichen Bedingungen.',
      ],
    };
  }

  function report(points, date, demo) {
    const v = verdict(analyse(points));
    const start = points.length ? points[0].t : 0;
    return [
      'OBD Diagnose: Ladedruck', date.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }), ...(demo ? ['DEMO, alle Werte sind erfunden'] : []),
      v.title, ...v.lines, '', 'Sekunden;Drehzahl;Verlangt mbar;Gemessen mbar;Ansteuerung %',
      ...points.map((p) => [num((p.t - start) / 1000, 1), Math.round(p.rpm), Math.round(p.target), Math.round(p.actual), Math.round(p.duty)].join(';')),
    ].join('\n') + '\n';
  }

  root.TURBO = { ENGINE, BOOST, OTHERS, VALUES, STRANGE, SECONDS, parse, analyse, verdict, report, num };
})(window);
