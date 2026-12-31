# Codieren und Service am Golf 5 1.9 TDI

Stand 31.12.2026. Auto: Golf 5 (1K), 1.9 TDI BXF, Pumpe-Düse, Motorsteuergerät EDC16U34, Modelljahr 2007, Schaltgetriebe, Anhängerkupplung ab Werk.

**Alles hier stammt aus Quellen im Netz.** Am Auto geprüft ist nur das Lesen und Sichern der Codierungen und einmal das Löschen von Fehlercodes, beides am 31.12.2026. **Geändert wurde am Auto noch keine Codierung.** „Belegt“ heißt: steht so in der Quelle. „Vermutet“ heißt: daraus geschlossen. Keine Rechtsberatung.

## Kurz gesagt

**Geht voraussichtlich:** Türen beim Anfahren verriegeln, beim Schlüsselabziehen entriegeln, zuerst nur die Fahrertür öffnen, Blinken beim Schließen, Heckwischer beim Rückwärtsfahren, Nachwischen hinten, Licht nach dem Aussteigen.

**Ist vermutlich schon an:** dreimal blinken bei kurzem Antippen, Fenster per Fernbedienung.

**Geht nur mit passender Ausstattung oder nach Prüfung:** Licht beim Aufschließen, Fenster schließen bei Regen, Dauerfahrlicht, zweites Nebelschlusslicht.

**Am 31.12.2026 aus der App entfernt, weil es an diesem Auto nicht geht:** Nebelscheinwerfer als Abbiegelicht (braucht ein neueres Bordnetz mit 30 Byte), Spiegel elektrisch anklappen (braucht ein Türsteuergerät ab Modelljahr 2008), Zeigertest (kann der Tacho dieser Jahre nicht), Notbremsblinken (hängt am Bremsen-Steuergerät, das die App nie anspricht), Anhängerkupplung (war nur ein Hinweis, zu ändern gibt es dort nichts).

**Verbaut, ausgelesen am 31.12.2026:** Bordnetz 09 mit 3C0 937 049 E, Tacho 17 mit 1K0 920 863 B, Gateway 19 mit 1K0 907 530 K, Fahrertür 42 mit 1K0 959 701 N, Komfortsystem 46 mit 1K0 959 433 AJ, Anhänger 69 mit 1K0 907 383. Davon hängt ab, wo eine Einstellung liegt.

**Am Auto gehen seit Version 13 genau zwei Korrekturen**, siehe nächster Abschnitt. Alle anderen Codierungen bleiben am Auto gesperrt und lassen sich nur im Simulator ändern. Dafür sorgen in `coding.js` die Konstante `WRITE_ENABLED` (steht auf `false`) und die Liste `RELEASED`.

## Die zwei freigegebenen Korrekturen

Sie stehen in der App unter „Extras“, „Codieren“, „Korrekturen“. **Am Auto ist noch keine davon getestet.**

| | Scheinwerferreinigung abmelden | Altes Radio abmelden |
| --- | --- | --- |
| Behebt vermutlich | 00924, Relais für Scheinwerferreinigung J39 | 01305, Datenbus Infotainment |
| Warum | Im Bordnetz ist eine Scheinwerferreinigung angemeldet. Passt nur, wenn das Auto keine hat und kein Xenon. In diesem Golf ist vermutlich nur die Düse defekt, dann bleibt sie angemeldet | Im Gateway ist noch das Radio ab Werk angemeldet. Das Nachrüstradio antwortet nicht wie ein Radio von VW |
| Steuergerät | Bordnetz 09, nur 3C0 937 049 E mit 21 Byte | Gateway 19, nur 1K0 907 530 K mit 8 Byte |
| Busadresse in diesem Golf | 20 | 1F |
| Stelle | Byte 1, Bit 1, von 1 auf 0 | Byte 3, Bit 6, von 1 auf 0 |
| Quelle für die Stelle | [vagcode.info][e] | [Ross-Tech][gw], Tabelle für Index F bis K, dort „[56] Radio (analog)“ |
| Zurück | „Wieder anmelden“ | „Wieder anmelden“ |

- **Passt etwas nicht, geht nichts hinaus:** Teilenummer, Länge der Codierung und Busadresse müssen genau stimmen. Die Busadressen hat das Gateway in diesem Golf am 31.12.2026 genannt.
- **Xenon sperrt das Abmelden.** Mit Xenon ist die Scheinwerferreinigung Pflicht ([§ 50 StVZO][stvzo]). Ist im Bordnetz Byte 0 Bit 1 oder Byte 3 Bit 4 gesetzt, meldet die App sie nicht ab. Für das Anmelden gilt diese Sperre nicht.
- 1K0 907 530 K gehört laut Ross-Tech zu Index F bis K. Ab Index L liegt das Radio an einer anderen Stelle, deshalb gilt die Korrektur nur für K.
- **Unsicher beim Radio:** Dass der Fehler danach wegbleibt, ist nicht belegt. Im [OBDeleven-Forum][obd11] wird bei einem Jetta von 2009 dazu geraten, eine Bestätigung steht dort nicht. Ross-Tech nennt nur die Stelle und sagt nichts zu Nachrüstradios. Ob danach Radio und Lenkradtasten noch gehen, muss man ausprobieren.

**So läuft eine Korrektur ab** (`fix()` in `coding.js`):

1. Codierung lesen. Steht die Stelle schon richtig, passiert nichts.
2. Prüfen: Batterie mit mindestens 12,5 V, Motor aus. Lässt sich eines davon nicht messen, wird nichts geschrieben.
3. Zweimal lesen und alles vergleichen, was später mit hinausgeht, auch Werkstattkennung und Softwarestand. Ist etwas verschieden oder steht hinter der Codierung mehr als ein Byte, wird nichts geschrieben. Danach die Spannung noch einmal messen.
4. Codierung im Browser sichern. Klappt das nicht, wird nichts geschrieben. Sicherungen werden nur angehängt, nie überschrieben.
5. **Probelauf:** Die Codierung wird unverändert zurückgeschrieben, nach 3 Sekunden wird nachgelesen. Lehnt das Steuergerät schon das ab, ist hier Schluss, und alles bleibt, wie es war.
6. **Änderung:** Schritte 2 bis 4 noch einmal, dann wird genau ein Bit geändert, nach 3 Sekunden wieder nachgelesen und verglichen.

Den Schreibbefehl wiederholt die App nie von selbst. Nur ein Teil der Nachricht, den das Steuergerät nicht bestätigt hat, geht noch einmal hinaus, mit derselben Nummer, damit es ihn als Wiederholung erkennt. Bleibt der Ausgang unklar, sagt die App das. Dann zuerst neu lesen.

- **Etwas anderes gespeichert als gewollt:** Dann darf auch am Auto genau der Stand von davor zurück, sonst nichts. Dieser Stand bleibt im Browser gemerkt (`obd-codierung-offen`), bis neu gelesen und alles in Ordnung ist. Schließt das iPhone die Seite mittendrin, warnt die App beim nächsten Öffnen.
- **App verlassen oder iPhone gesperrt:** Bis unmittelbar vor dem Schreibbefehl bricht die App ab, danach läuft es zu Ende.
- **Offen, zeigt erst das Auto:** Die Quelle belegt den Schreibbefehl nur für ein Gateway im Golf 6. Ob dieses Bordnetz ihn annimmt, ist nicht belegt. Ein Golf 6 lehnte eine Werkstattkennung aus lauter Nullen ab. Die App schickt die zurück, die im Steuergerät steht. Lehnt es schon den Probelauf ab, steht der Grund im Protokoll.
- **00924 bleibt trotzdem:** In zwei Foren war Sicherung 36 die Ursache, auch bei einem Auto ohne Düsen.

## Was die App nie ändert

Airbag und Gurtstraffer, Bremsen mit ABS und ESP, Lenkung, Einstellungen im Motorsteuergerät, Abgasreinigung, Wegfahrsperre und Schlüssel, Kilometerstand, Zugangsschutz. Außerdem nicht: Gurtwarnung ausschalten, Tagfahrlicht über Nebelscheinwerfer oder gedimmtes Abblendlicht, Blinker als Standlicht, Hupton beim Schließen einschalten, Einklemmschutz ausschalten, freie Eingabe von Codierungen, Codierungen aus anderen Autos.

## Service-Funktionen

| Funktion | Ergebnis | Belegt durch |
| --- | --- | --- |
| Service zurückstellen | Geht auch ohne App: Zündung aus, Taste „0.0“ rechts am Tacho halten, Zündung an, loslassen, dann Taste „min“ links drücken. Mit Diagnose: Kombiinstrument, Kanal 2 auf 0. Ob dafür ein Zugangscode nötig ist, sagt die Quelle nicht eindeutig | [GIGA][giga] (nur diese Quelle nennt die Tasten), [Ross-Tech][ic], [vag-coding.net][oil] |
| Fehlercodes löschen | Befehl belegt (`14 FF 00`). Am 31.12.2026 am Auto einmal geklappt, beim Anhängersteuergerät | [ecu-werkbank][ewb] |
| Injektoren codieren | Keine der gelesenen Seiten nennt das für den 1.9 TDI Pumpe-Düse. Die Codierseite zum BXF enthält nur Ausstattung. Vermutlich also nicht nötig, aber nicht bewiesen: Zwei Forenseiten dazu ließen sich nicht öffnen | [VIS4VAG BXF][vis] |
| Injektoren prüfen | Geht durch reines Lesen: Messwertblock 13 zeigt die Mengenabweichung je Zylinder im Leerlauf, möglichst nahe 0. Die Blocknummer stammt aus einer Passat-Anleitung, für EDC16U34 nicht bestätigt | [Anleitung PD-TDI][pd], [VIS4VAG BXF][vis] |
| Kraftstoffpumpe nach Filter- oder Injektorwechsel laufen lassen | Belegt für Pumpe-Düse allgemein: Zündung an, Motor aus, mindestens 11,5 V, Gruppe 35 falls vorhanden, 30 Sekunden, nach Injektorwechsel mindestens dreimal | [Ross-Tech][pump] |
| Abgasrückführung, Ladedruck, Glühkerzen prüfen | Als Prüfungen für den BXF aufgeführt, Gruppennummern in der Quelle verdeckt | [VIS4VAG BXF][vis] |
| Klappen der Klimaanlage neu einlernen | Klima, Grundeinstellung Gruppe 1, 20 bis 40 Sekunden. Nur nach Tausch von Stellmotor oder Klimagerät | [Climatic][cl1], [Climatronic][cl2] |
| Bremsen zurückstellen | Nicht nötig: Der Golf 5 steht nicht in der Liste der Autos mit elektrischer Handbremse. Der Kolben hinten wird mit Werkzeug zurückgedreht (Fachwissen, nicht aus der Quelle) | [Ross-Tech][epb] |
| Partikelfilter | Der BXF hat ab Werk keinen, Belege in `SERVICE.md` | |

Der Stand dieser Tabelle ist der vom ersten Nachlesen. Was eingebaut ist, mit neueren Belegen, steht in `SERVICE.md` und `STELLGLIEDTEST.md`.

## Funktionen je Steuergerät

Alle 29 Funktionen mit Stelle, Voraussetzung, Risiko und Quelle stehen in `codingfunctions.js`. Der Bereich „Codieren“ zeigt je Funktion, was jetzt eingestellt ist und was sich ändern würde. Ändern kann er davon nichts, das geht nur bei den zwei Korrekturen oben.

**Ungeprüft** steht überall, wo keine Quelle die Stelle für genau diese Teilenummer nennt. Belegt sind nur 09 mit E und AE und die Fahrertür 1K0 959 701 AC. Dieser Golf hat in der Fahrertür 1K0 959 701 N, dort ist also auch die Fahrertür ungeprüft. Komfortsystem, Beifahrertür und alles in Anpassungskanälen bleiben ungeprüft. Bei einer unbekannten Teilenummer oder Länge zeigt die App „Unbekannt“ statt zu raten.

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
- In 09 nie ändern: Byte 0 Bit 1 und Byte 3 Bit 4 (Xenon), Byte 1 Bit 2, Byte 2 Bit 3, Byte 3 Bit 0, Byte 17 Bit 3, dazu Byte 7 bis 16 und Byte 20.
- Reine Komfortfunktionen berühren die Betriebserlaubnis vermutlich nicht. Ein Urteil dazu war nicht zu finden. Bei allem mit Licht vorher TÜV oder DEKRA fragen.

## Technik

- **Lesen (belegt):** `1A 9B` liefert Teilenummer, Software, Art und kurze Codierung. Steht als Art `10`, folgt `1A 9A` mit der langen Codierung. [ecu-werkbank][ewb], [SpeckMobil][spk], [kw1281test][kw]
- **Schreiben (belegt, am Golf 6):** `3B 9A` mit Werkstattkennung, Softwarestand und Codierung, Antwort `7B 9A`. Am Golf 5 nicht belegt, deshalb der Probelauf vor jeder Korrektur.
- **Anpassungskanäle:** Ablauf bekannt (`31 B8/B9/BA/BB 01 03`, Ende `32 B8 01 03`), aber nicht eingebaut, auch nicht zum Lesen.
- **Adapter:** Mit dem OBDLink CX hat an diesem Golf das Lesen und das Löschen eines Fehlercodes geklappt. Zum Schreiben einer Codierung reicht er vermutlich auch. Der ELM327-Nachbau ist dafür ungeeignet.
- **Bricht die Verbindung beim Senden ab,** ist die Nachricht unvollständig und das Steuergerät tut vermutlich nichts. Fehlt nur die Antwort, ist der Ausgang unklar: nie noch einmal schreiben, erst neu lesen.
- **Dateien:** `coding.js` liest, sichert und schreibt, `codingfunctions.js` deutet die Codierung, `codingview.js` zeigt sie an. Getestet wird mit `tests-coding.html` und `tests-fixes.html`, nur gegen den Simulator.
- **Erlaubnislisten in `coding.js`:** `RELEASED` gilt am Auto und enthält nur die zwei Korrekturen. `WRITE_LIST` enthält fünf Bits im Bordnetz, nur für die zwei Teilenummern, die ihre Quelle nennt, und gilt bisher nur im Simulator.

## Erster Test am Auto

Erledigt am 31.12.2026: Steuergeräte ausgelesen (ohne Bremsen und Airbag), Codierungen gelesen und gesichert, einmal Fehlercodes gelöscht.

Die zwei Korrekturen sind freiwillig, der Nutzer braucht sie derzeit nicht. Falls doch, eine nach der anderen:

1. Die Sicherung der Codierungen auch außerhalb des Telefons ablegen.
2. Ladegerät anschließen, mindestens 12,5 V. Zündung an, Motor aus, Handbremse an. iPhone nicht sperren, App nicht wechseln.
3. Mit „Scheinwerferreinigung abmelden“ anfangen, aber nur, wenn das Auto wirklich keine hat.
4. Danach Zündung aus und an, neu verbinden, Codierung und alle Fehlerspeicher neu lesen. 01042 heißt nicht codiert, 01044 falsch codiert. Licht, Blinker und Wischer rundum prüfen.
5. 00924 unter „Service“ löschen, Zündung aus und an, neu auslesen. Bleibt der Code weg, hat die Korrektur geholfen.
6. Erst wenn das sauber war: „Altes Radio abmelden“, dann genauso prüfen, hier mit 01305. Dazu Radio und Lenkradtasten ausprobieren.
7. Stimmt etwas nicht: „Wieder anmelden“, nichts weiter versuchen. Geht das nicht, hilft die Sicherung einer Werkstatt.

`WRITE_ENABLED` bleibt aus. Weitere Einstellungen kommen einzeln in `RELEASED`, wenn der Nutzer sie freigibt.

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
[gw]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_%281K%29_CAN-Gateway
[obd11]: https://forum.obdeleven.com/thread/11218/after-market-radio-installation
[stvzo]: https://www.gesetze-im-internet.de/stvzo_2012/__50.html
