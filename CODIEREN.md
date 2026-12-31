# Codieren und Service am Golf 5 1.9 TDI

Stand 30.12.2026. Auto: Golf 5 (1K), 1.9 TDI BXF, Pumpe-Düse, Motorsteuergerät EDC16U34, Modelljahr 2007, Schaltgetriebe, Anhängerkupplung ab Werk.

**Alles hier stammt aus Quellen im Netz. Am Auto ist nichts davon geprüft.** „Belegt“ heißt: steht so in der Quelle. „Vermutet“ heißt: daraus geschlossen. Keine Rechtsberatung.

## Kurz gesagt

**Geht voraussichtlich:** Türen beim Anfahren verriegeln, beim Schlüsselabziehen entriegeln, zuerst nur die Fahrertür öffnen, Blinken beim Schließen, Heckwischer beim Rückwärtsfahren, Nachwischen hinten, Licht nach dem Aussteigen.

**Ist vermutlich schon an:** dreimal blinken bei kurzem Antippen, Fenster per Fernbedienung.

**Geht nur mit passender Ausstattung oder nach Prüfung:** Licht beim Aufschließen, Fenster schließen bei Regen, Dauerfahrlicht, zweites Nebelschlusslicht.

**Am 31.12.2026 aus der App entfernt, weil es an diesem Auto nicht geht:** Nebelscheinwerfer als Abbiegelicht (braucht ein neueres Bordnetz mit 30 Byte), Spiegel elektrisch anklappen (braucht ein Türsteuergerät ab Modelljahr 2008), Zeigertest (kann der Tacho dieser Jahre nicht), Notbremsblinken (hängt am Bremsen-Steuergerät, das die App nie anspricht), Anhängerkupplung (war nur ein Hinweis, zu ändern gibt es dort nichts).

**Unklar:** welche Steuergeräte genau verbaut sind. Davon hängt ab, wo eine Einstellung liegt. Erst das Auslesen zeigt es.

**Das Schreiben ist abgeschaltet**, bis das Auslesen am echten Auto sauber geklappt hat. Der Schalter ist die Konstante `WRITE_ENABLED` in `coding.js`.

## Was die App nie ändert

Airbag und Gurtstraffer, Bremsen mit ABS und ESP, Lenkung, Einstellungen im Motorsteuergerät, Abgasreinigung, Wegfahrsperre und Schlüssel, Kilometerstand, Zugangsschutz. Außerdem nicht: Gurtwarnung ausschalten, Tagfahrlicht über Nebelscheinwerfer oder gedimmtes Abblendlicht, Blinker als Standlicht, Hupton beim Schließen einschalten, Einklemmschutz ausschalten, freie Eingabe von Codierungen, Codierungen aus anderen Autos.

## Service-Funktionen

| Funktion | Ergebnis | Belegt durch |
| --- | --- | --- |
| Service zurückstellen | Geht auch ohne App: Zündung aus, Taste „0.0“ rechts am Tacho halten, Zündung an, loslassen, dann Taste „min“ links drücken. Mit Diagnose: Kombiinstrument, Kanal 2 auf 0. Ob dafür ein Zugangscode nötig ist, sagt die Quelle nicht eindeutig | [GIGA][giga] (nur diese Quelle nennt die Tasten), [Ross-Tech][ic], [vag-coding.net][oil] |
| Fehlercodes löschen | Befehl belegt (`14 FF 00`). In den gelesenen Quellen steht kein Test am echten Auto | [ecu-werkbank][ewb] |
| Injektoren codieren | Keine der gelesenen Seiten nennt das für den 1.9 TDI Pumpe-Düse. Die Codierseite zum BXF enthält nur Ausstattung. Vermutlich also nicht nötig, aber nicht bewiesen: Zwei Forenseiten dazu ließen sich nicht öffnen | [VIS4VAG BXF][vis] |
| Injektoren prüfen | Geht durch reines Lesen: Messwertblock 13 zeigt die Mengenabweichung je Zylinder im Leerlauf, möglichst nahe 0. Die Blocknummer stammt aus einer Passat-Anleitung, für EDC16U34 nicht bestätigt | [Anleitung PD-TDI][pd], [VIS4VAG BXF][vis] |
| Kraftstoffpumpe nach Filter- oder Injektorwechsel laufen lassen | Belegt für Pumpe-Düse allgemein: Zündung an, Motor aus, mindestens 11,5 V, Gruppe 35 falls vorhanden, 30 Sekunden, nach Injektorwechsel mindestens dreimal | [Ross-Tech][pump] |
| Abgasrückführung, Ladedruck, Glühkerzen prüfen | Als Prüfungen für den BXF aufgeführt, Gruppennummern in der Quelle verdeckt | [VIS4VAG BXF][vis] |
| Klappen der Klimaanlage neu einlernen | Klima, Grundeinstellung Gruppe 1, 20 bis 40 Sekunden. Nur nach Tausch von Stellmotor oder Klimagerät | [Climatic][cl1], [Climatronic][cl2] |
| Bremsen zurückstellen | Nicht nötig: Der Golf 5 steht nicht in der Liste der Autos mit elektrischer Handbremse. Der Kolben hinten wird mit Werkzeug zurückgedreht (Fachwissen, nicht aus der Quelle) | [Ross-Tech][epb] |
| Partikelfilter | Der BXF hat ab Werk keinen, Belege in `SERVICE.md` | |

Der Stand dieser Tabelle ist der vom ersten Nachlesen. Was eingebaut ist, mit neueren Belegen, steht in `SERVICE.md` und `STELLGLIEDTEST.md`.

## Funktionen je Steuergerät

Alle 29 Funktionen mit Stelle, Voraussetzung, Risiko und Quelle stehen in `codingfunctions.js`. Der Bereich „Codieren“ zeigt je Funktion, was jetzt eingestellt ist und was sich ändern würde. Ändern kann er nichts.

**Ungeprüft** steht überall, wo keine Quelle die Stelle für genau diese Teilenummer nennt. Belegt sind nur 09 mit E und AE und die Fahrertür 1K0 959 701 AC. Komfortsystem, Beifahrertür und alles in Anpassungskanälen bleiben ungeprüft. Bei einer unbekannten Teilenummer oder Länge zeigt die App „Unbekannt“ statt zu raten.

Die wichtigsten Funktionen:

| Steuergerät | Funktion | Stelle | Risiko | Quelle |
| --- | --- | --- | --- | --- |
| 09 Bordnetz | Dreimal blinken | Byte 2, Bit 1 | gering | [E][e], [AE][ae] |
| 09 | Heckwischer rückwärts, vorn Intervall | Byte 2, Bit 0 | gering | [E][e], [AE][ae] |
| 09 | Heckwischer rückwärts, vorn Dauer | Byte 1, Bit 7 | gering | [E][e], [AE][ae] |
| 09 | Nachwischen hinten | Byte 3, Bit 5 | gering | [E][e], [AE][ae] |
| 09 | Licht nach dem Aussteigen | Byte 0, Bit 7, Dauer Kanal 1 | gering | [E][e], [AE][ae] |
| 46 Komfort | Verriegeln beim Anfahren | Kanal 4 | gering | [Ross-Tech][cc] |
| 46 | Entriegeln beim Schlüsselabziehen | Kanal 5 | gering | [Ross-Tech][cc] |
| 46 | Zuerst nur die Fahrertür | Kanal 3 | gering | [Ross-Tech][cc] |
| 46 | Fenster schließen mit kurzem Druck | Byte 3 oder 6, Bit 6 | mittel, Einklemmen | [vag-coding.net][touch] |
| 42 und 52 Türen | Licht in der Tür | Wert 64 | gering, nur mit Leuchte | [Ross-Tech][door] |

- Bytes zählen von links, Bits von rechts, beide ab 0.
- Die Stellen in 09 gelten nur für 3C0 937 049 E (21 Byte) und AE (23 Byte). Die Quellseite zu E zeigt einen Passat, das Steuergerät ist dasselbe.
- In 46 liegt dieselbe Funktion je nach Gerät (12 bis 14 oder 19 Byte) an anderer Stelle. Deshalb dort zuerst die Kanäle.
- In 09 nie ändern: Byte 1 Bit 2, Byte 2 Bit 3, Byte 3 Bit 0, Byte 17 Bit 3, dazu Byte 7 bis 16 und Byte 20.
- Reine Komfortfunktionen berühren die Betriebserlaubnis vermutlich nicht. Ein Urteil dazu war nicht zu finden. Bei allem mit Licht vorher TÜV oder DEKRA fragen.

## Technik

- **Lesen (belegt):** `1A 9B` liefert Teilenummer, Software, Art und kurze Codierung. Steht als Art `10`, folgt `1A 9A` mit der langen Codierung. [ecu-werkbank][ewb], [SpeckMobil][spk], [kw1281test][kw]
- **Schreiben (belegt, am Golf 6):** `3B 9A` mit Werkstattkennung, Softwarestand und Codierung, Antwort `7B 9A`. Am Golf 5 nicht belegt.
- **Anpassungskanäle:** Ablauf bekannt (`31 B8/B9/BA/BB 01 03`, Ende `32 B8 01 03`), aber nicht eingebaut, auch nicht zum Lesen.
- **Adapter:** Der OBDLink CX reicht vermutlich. Ein Bericht über genau CX, iPhone und Golf 5 war nicht zu finden. Der ELM327-Nachbau ist zum Schreiben ungeeignet.
- **Bricht die Verbindung beim Senden ab,** ist die Nachricht unvollständig und das Steuergerät tut vermutlich nichts. Fehlt nur die Antwort, ist der Ausgang unklar: nie noch einmal schreiben, erst neu lesen.
- **Dateien:** `coding.js` liest und sichert, `codingfunctions.js` deutet die Codierung, `codingview.js` zeigt sie an. Getestet wird mit `tests-coding.html`, nur gegen den Simulator.
- **Erlaubnisliste:** `WRITE_LIST` in `coding.js` enthält nur fünf Bits im Bordnetz, und nur für die zwei Teilenummern, die ihre Quelle nennt.

## Erster Test am Auto

1. Adapter mit der OBDLink-App aktualisieren.
2. Die Steuergeräte auslesen (ohne Bremsen und Airbag), mehrmals, jedes Mal mit gleichem Ergebnis.
3. Alle Codierungen sichern und die Sicherung auch außerhalb des Telefons ablegen.
4. Teilenummern und Längen mit dieser Datei vergleichen. Passt etwas nicht, nichts ändern.
5. Ladegerät anschließen, mindestens 12,5 V. Zündung an, Motor aus, Handbremse an. iPhone nicht sperren, App nicht wechseln.
6. Erst jetzt darf `WRITE_ENABLED` im Code umgestellt werden.
7. Zuerst mit `probe()` die **unveränderte** Codierung in ein unkritisches Steuergerät zurückschreiben, zum Beispiel eine Tür.
8. Neu verbinden, zurücklesen, Fehlerspeicher prüfen. 01042 heißt nicht codiert, 01044 falsch codiert.
9. Danach ein einziges Bit ändern, wieder zurücklesen, Fehlerspeicher und Licht rundum prüfen.
10. Stimmt etwas nicht: Sicherung zurückspielen, nichts weiter versuchen.

[giga]: https://www.giga.de/artikel/volkswagen-golf-5-so-koennt-ihr-den-service-zuruecksetzen/
[ic]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_%281K%29_Instrument_Cluster
[oil]: https://www.vag-coding.net/vw/golf-5-1k/golf-5-1k-oil-change-interval-reset/
[ewb]: https://github.com/dflow81/ecu-werkbank/blob/main/src/kwp.rs
[spk]: https://github.com/Boromatic/SpeckMobil/blob/master/kwp2000.cpp
[kw]: https://github.com/gmenounos/kw1281test/blob/8dc96d2c521ddc0b397d6770df4404a0c8d16299/Tester.Kwp2000Diag.cs
[vis]: https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/
[pd]: https://sites.google.com/site/1810martin/vcds-and-pd-tdi-engine-health-check
[pump]: https://wiki.ross-tech.com/wiki/index.php/Fuel_Pump_Basic_Settings_for_PD,_PPD,_and_CR_TDI_Engines
[cl1]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_%281K%29_Climatic
[cl2]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_%281K%29_Climatronic
[epb]: https://wiki.ross-tech.com/wiki/index.php/Working_on_the_Electro-Mechanical_Parking_Brake_%28EPB%29
[cc]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_%281K%29_Comfort_System
[door]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_%281K%29_Door_Electronics_Driver
[touch]: https://www.vag-coding.net/vw/golf-5-1k/golf-5-1k-one-touch-window-closing/
[e]: https://vagcode.info/en/components/7756fed0e8d08ce7ea9b8c9e3d94ad63.html
[ae]: https://vagcode.info/en/components/7a623dba48c5f5a10722ca9922cefa0d.html
