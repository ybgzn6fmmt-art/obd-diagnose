# Stellgliedtest am Golf 5 1.9 TDI

Stand 31.12.2026. Auto: Golf 5 (1K), 1.9 TDI BXF, Pumpe-Düse, Motorsteuergerät EDC16U34, Modelljahr 2007, Schaltgetriebe, Anhängerkupplung ab Werk.

**Fast alles hier stammt aus Quellen im Netz. Am Auto gesehen ist nur, was im nächsten Abschnitt steht.**

**Am echten Auto ist seit Version 13 nur der Test am Tacho freigegeben.** Dort bewegt sich nur etwas hinter Glas. Voraussetzung war, dass das Löschen von Fehlercodes am Auto geklappt hat, das war am 31.12.2026. Alle anderen Bereiche bleiben dort gesperrt (`WORK_ENABLED` in `workshop.js`) und laufen nur in der Demo.

Was `RELEASED.test` in `workshop.js` am Auto erlaubt:

- nur das Kombiinstrument, Nummer 17, und nur unter der Busadresse 07, die das Gateway in diesem Golf genannt hat
- nur die vier Befehle Start, Stand, Weiter und Ende (`31 B8`, `31 BA`, `31 B9` und `32 B8`, jeweils mit `01 02`)
- nur mit mindestens 11,5 V und bei ausgeschaltetem Motor, das prüft die App vor jedem Start

## Erster Test am Auto, 31.12.2026

Zweimal mit Version 13 am Kombiinstrument 1K0 920 863 B. Beide Male bewegte sich die Drehzahlnadel, danach brach der Test ab. Was das Protokoll zeigt:

| Schritt | Antwort | Bedeutung |
| --- | --- | --- |
| Start `31 B8 01 02` | `71 B8 01 02` | angenommen |
| Stand `31 BA 01 02` | `71 BA 01 02 09 03 02 96 FF` | Bauteil 00662, Drehzahlmesser. Der Status ist 09, am Golf 6 war es 03 |
| Weiter `31 B9 01 02` | `71 B9 01 02` | angenommen, die Nadel fährt |
| Stand | `71 BA 01 02 02 25 00 00` | Rückmeldung 37 mit 0 und 0. Bedeutung unbekannt |
| rund 6,7 Sekunden nach dem Öffnen der Verbindung | keine | Das Steuergerät schweigt |
| neue Verbindung mit `10 89`, dann Stand | `7F 31 22` | Der Test war schon zu Ende |
| Ende `32 B8 01 02` | `72 B8 01 02 62` | trotzdem angenommen |

- **Fehler 1 in Version 13:** Die App kannte nur Status 03 und nannte deshalb kein Bauteil.
- **Fehler 2:** Das Kombiinstrument fragt etwa jede Sekunde mit `A3` nach, ob noch jemand da ist. Der Adapter hört das nur, solange ein Befehl läuft. In den Pausen zwischen zwei Abfragen war er taub, die Frage blieb jedes Mal offen. Das ist die wahrscheinlichste Ursache für den Abbruch. Bewiesen ist sie erst, wenn der Test mit Version 14 am Auto länger als 7 Sekunden läuft.
- **Ab Version 14** hört die App in den Pausen zu und antwortet (`_linger` in `vw.js`). Bricht die Verbindung trotzdem ab, sagt sie das auch so und behält die schon genannten Bauteile.
- **Name zu 00662:** Eine [Liste der Fehlercodes][liste] nennt 00661 bis 00666 als Temperaturanzeige, Drehzahlgeber, Tacho, Tankanzeige, Gurtwarnlampe und Summer. Dazu passt die Nadel, die sich bewegt hat, und im [VCDS-Forum][tacho] stand beim gleichen Kombiinstrument „Drehzahlmesser“. Auch dort brach der Test danach ab, das Gerät von VW lief durch.
- Die Batterie hatte bei eingeschalteter Zündung 11,9 V, später 11,6 V. Unter 11,5 V startet die App nicht.

## Was drin ist

- Neun Bereiche: Motor 01, Klima 08, Bordnetz 09, Tacho 17, Komfort 46, Türen 42 und 52, Anhänger 69, Einparkhilfe 76. Starten lässt sich nur, was das Auto wirklich meldet, am echten Auto vorerst nur der Tacho.
- Am 31.12.2026 entfernt: Radio 56 (Nachrüstradio, antwortet nicht), Temperaturklappe V68 (nur bei Climatic, dieses Auto hat laut Auslesen eine Climatronic), Spiegel anklappen (braucht laut Ross-Tech ein Türsteuergerät ab Modelljahr 2008).
- Je Bereich die Bauteile, die drankommen können: woran du merkst, dass es geht, Vorsicht, Voraussetzung, Belegstand, Quellen. Das geht auch ohne Auto.
- Vor dem Start eine Seite mit Warnungen. Bei Komfort und Türen muss zusätzlich ein Haken gesetzt werden.
- Im Test: das Bauteil, das das Steuergerät selbst nennt, „Weiter“, „Stopp“ und drei freiwillige Antworten. Beendet wird auch beim Verlassen, bei gesperrtem iPhone und nach 30 Sekunden ohne „Weiter“.
- Danach eine Liste zum Kopieren. Sie enthält Nummern, Namen, Antworten, Rückmeldung und wie oft „Weiter“ getippt wurde.
- Nie dabei: Airbag, Bremsen mit ABS, Lenkung, Wegfahrsperre.

**Dateien:** `actuators.js` enthält Bauteile, Nummern und den Bericht, `actuatorview.js` die Oberfläche. Beide senden selbst nichts, das macht nur `workshop.js`. Getestet wird mit `tests-actuators.html`, nur gegen den Simulator.

## Was belegt ist

| Punkt | Beleg |
| --- | --- |
| Befehle: Start `31 B8 01 02`, Stand `31 BA 01 02`, Weiter `31 B9 01 02`, Ende `32 B8 01 02` | [ecu-werkbank][ewb] (Tür eines Golf 6), [kw1281test][kw]. Am Tacho des Golf 5 am 31.12.2026 alle vier angenommen |
| Das Steuergerät bestimmt die Reihenfolge und meldet das Bauteil als Fehlercode-Nummer, 01195 heißt Ende | [Ross-Tech][rt], [ecu-werkbank][ewb] |
| Motor BXF: Abgasrückführung, Ladedruck, Saugrohrklappe, Kühlerventil, Kühlerlüfter, Vorglühen, Kraftstoffpumpe | [vis4vag][vis], eine fremde Datenbank |
| Klima: Der Golf 5 1.9 TDI hat den Test | [meinGolf.de][klima] |
| Bordnetz: Licht und Wischer beim Golf 5 | [Schlagzeilenkäfer][licht], [Fabucar][wischer] |
| Tacho: Zeiger und Lampen beim Golf 5 | [VCDS-Forum][tacho] |
| Türen: Fenster, Spiegel, Blinker, Schloss beim Golf 5 | [Fabucar][tuer], [meinGolf.de][fenster] |
| Die Einparkhilfe hat beim Golf 5 einen Test | [Werkstatthandbuch][park] |

Die Quellen zu jedem einzelnen Bauteil stehen in `actuators.js` und in der App.

## Was unsicher ist

- **Reihenfolge und Nummern im Test** sind bis auf den Drehzahlmesser (00662, kam als Erstes) für kein Steuergerät dieses Autos belegt. Die Namen stammen aus Listen für Fehlercodes. Fehlt ein Beleg, zeigt die App die Nummer und „Name unbekannt“.
- **Nummern beim Motor:** teils P-Code als Hexzahl (12547 = 0x3103 = P3103), teils fünfstellig (01262). Die App liest eine Zahl als P-Code, wenn ihre Hexform nur aus den Ziffern 0 bis 9 besteht. Diese Regel ist selbst abgeleitet. Sie passt auf alle gefundenen Nummern.
- **„Weiter“:** Eine Quelle braucht zwei Schritte je Bauteil (einschalten, weiter), eine andere einen. Beim Drehzahlmesser schaltete das erste „Weiter“ ein, das zweite ist noch nicht ausprobiert. Die App nennt deshalb immer das zuletzt gemeldete Bauteil und sagt dazu, ob nach dem Tippen ein neuer Name kam.
- **Einklemmschutz** im Test: nichts gefunden. Die Fensterrichtung war bei einem Golf 5 vertauscht.
- **Ende bei Abbruch:** Beim Tacho war der Test nach dem Abriss und einer neuen Sitzung vorbei. Für die anderen Steuergeräte ist das nicht belegt. Die App sagt dann, dass die Zündung aus muss.
- **01237 (Abstellventil N109)** steht in einer Sammelliste für Diesel, ist hier aber ohne Namen. Das Ventil gehört laut Recherche zu älteren Motoren.
- **Komfort, Anhänger, Einparkhilfe:** Einzelne Bauteile sind meist nur an verwandten Autos belegt.

## Am Auto zuerst prüfen

1. Erledigt am 31.12.2026: Steuergeräte ausgelesen (ohne Bremsen und Airbag), einmal Fehlercodes gelöscht.
2. Mit dem **Tacho** weitermachen, nur er ist freigegeben. Batterie vorher laden. Zündung an, Motor aus. Bei jedem Bauteil ruhig 10 Sekunden warten: Läuft der Test weiter, ist die Ursache oben bestätigt.
3. Prüfen, ob „Stopp“ den Test wirklich beendet. Danach das Gleiche mit gesperrtem iPhone.
4. Schauen, ob das Bauteil schon beim ersten Anzeigen arbeitet oder erst nach „Weiter“. Die Zahl hinter „Weiter getippt“ im Ergebnis zeigt es.
5. Das Ergebnis kopieren. Es schließt die Lücke bei Nummern und Reihenfolge.
6. Erst nach einer weiteren Freigabe: Klima, dann Motor bei geschlossener Kraftstoffanlage. Bordnetz mit nasser Scheibe.
7. Türen und Komfort zuletzt, zu zweit und mit dem Schlüssel in der Hand.
8. Nach jedem Test den Fehlerspeicher lesen. Lehnt ein zweiter Durchlauf ab: Zündung etwa 20 Sekunden aus.

[liste]: https://www.vag-hub.com/vw-audi-seat-skoda-dtc/
[ewb]: https://github.com/dflow81/ecu-werkbank
[kw]: https://github.com/gmenounos/kw1281test
[rt]: https://www.ross-tech.com/vcds-lite/manual/output.html
[vis]: https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/
[klima]: https://www.meingolf.de/thread/218071-klimaanlage-umluftklappe/
[licht]: https://schlagzeilenkaefer.blogspot.com/2022/02/golf-v-fehlersuche-in-der.html
[wischer]: https://www.fabucar.app/de/post/scheibenwischer-LGXrXrfU
[tacho]: https://forum.vcdspro.de/index.php?/topic/3036-stellglieddiagnose-funktioniert-nicht/
[tuer]: https://app.fabucar.de/beitraege/ae2584f1-f6f4-46ba-936e-3a985f447484/trsteuergert-identifizieren-vw-golf-5-1k1-19-tdi--vw-golf-v-
[fenster]: https://www.meingolf.de/thread/221128-t%C3%BCrsteuerger%C3%A4t-vom-passat-3c-fensterheber-richtung-verdreht/
[park]: https://workshop-manuals.com/volkswagen/golf-mk5/vehicle_electrics/electrical_system/lights_lamps_switches_outside/parking_aid/final_control_diagnosis/
