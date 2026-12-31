# Stellgliedtest am Golf 5 1.9 TDI

Stand 31.12.2026. Auto: Golf 5 (1K), 1.9 TDI BXF, Pumpe-Düse, Motorsteuergerät EDC16U34, Modelljahr 2007, Schaltgetriebe, Anhängerkupplung ab Werk.

**Alles hier stammt aus Quellen im Netz. Am Auto ist nichts davon geprüft.**

**Am echten Auto ist seit Version 13 nur der Test am Tacho freigegeben.** Dort bewegt sich nur etwas hinter Glas. Voraussetzung war, dass das Löschen von Fehlercodes am Auto geklappt hat, das war am 31.12.2026. Am Auto ausprobiert ist der Test noch nicht. Alle anderen Bereiche bleiben dort gesperrt (`WORK_ENABLED` in `workshop.js`) und laufen nur in der Demo.

Was `RELEASED.test` in `workshop.js` am Auto erlaubt:

- nur das Kombiinstrument, Nummer 17, und nur unter der Busadresse 07, die das Gateway in diesem Golf genannt hat
- nur die vier Befehle Start, Stand, Weiter und Ende (`31 B8`, `31 BA`, `31 B9` und `32 B8`, jeweils mit `01 02`)
- nur mit mindestens 11,5 V und bei ausgeschaltetem Motor, das prüft die App vor jedem Start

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
| Befehle: Start `31 B8 01 02`, Stand `31 BA 01 02`, Weiter `31 B9 01 02`, Ende `32 B8 01 02` | [ecu-werkbank][ewb] (Tür eines Golf 6), [kw1281test][kw]. Am Golf 5 nicht |
| Das Steuergerät bestimmt die Reihenfolge und meldet das Bauteil als Fehlercode-Nummer, 01195 heißt Ende | [Ross-Tech][rt], [ecu-werkbank][ewb] |
| Motor BXF: Abgasrückführung, Ladedruck, Saugrohrklappe, Kühlerventil, Kühlerlüfter, Vorglühen, Kraftstoffpumpe | [vis4vag][vis], eine fremde Datenbank |
| Klima: Der Golf 5 1.9 TDI hat den Test | [meinGolf.de][klima] |
| Bordnetz: Licht und Wischer beim Golf 5 | [Schlagzeilenkäfer][licht], [Fabucar][wischer] |
| Tacho: Zeiger und Lampen beim Golf 5 | [VCDS-Forum][tacho] |
| Türen: Fenster, Spiegel, Blinker, Schloss beim Golf 5 | [Fabucar][tuer], [meinGolf.de][fenster] |
| Die Einparkhilfe hat beim Golf 5 einen Test | [Werkstatthandbuch][park] |

Die Quellen zu jedem einzelnen Bauteil stehen in `actuators.js` und in der App.

## Was unsicher ist

- **Reihenfolge und Nummern im Test** sind für kein Steuergerät dieses Autos belegt. Die Namen stammen aus Listen für Fehlercodes. Fehlt ein Beleg, zeigt die App die Nummer und „Name unbekannt“.
- **Nummern beim Motor:** teils P-Code als Hexzahl (12547 = 0x3103 = P3103), teils fünfstellig (01262). Die App liest eine Zahl als P-Code, wenn ihre Hexform nur aus den Ziffern 0 bis 9 besteht. Diese Regel ist selbst abgeleitet. Sie passt auf alle gefundenen Nummern.
- **„Weiter“:** Eine Quelle braucht zwei Schritte je Bauteil (einschalten, weiter), eine andere einen. Die App nennt deshalb immer das zuletzt gemeldete Bauteil und sagt dazu, ob nach dem Tippen ein neuer Name kam.
- **Einklemmschutz** im Test: nichts gefunden. Die Fensterrichtung war bei einem Golf 5 vertauscht.
- **Ende bei Abbruch:** Dass ein Test beim Trennen von selbst endet, ist nicht belegt. Die App sagt dann, dass die Zündung aus muss.
- **01237 (Abstellventil N109)** steht in einer Sammelliste für Diesel, ist hier aber ohne Namen. Das Ventil gehört laut Recherche zu älteren Motoren.
- **Komfort, Anhänger, Einparkhilfe:** Einzelne Bauteile sind meist nur an verwandten Autos belegt.

## Am Auto zuerst prüfen

1. Erledigt am 31.12.2026: Steuergeräte ausgelesen (ohne Bremsen und Airbag), einmal Fehlercodes gelöscht.
2. Mit dem **Tacho** anfangen, nur er ist freigegeben. Zündung an, Motor aus.
3. Prüfen, ob „Stopp“ den Test wirklich beendet. Danach das Gleiche mit gesperrtem iPhone.
4. Schauen, ob das Bauteil schon beim ersten Anzeigen arbeitet oder erst nach „Weiter“. Die Zahl hinter „Weiter getippt“ im Ergebnis zeigt es.
5. Das Ergebnis kopieren. Es schließt die Lücke bei Nummern und Reihenfolge.
6. Erst nach einer weiteren Freigabe: Klima, dann Motor bei geschlossener Kraftstoffanlage. Bordnetz mit nasser Scheibe.
7. Türen und Komfort zuletzt, zu zweit und mit dem Schlüssel in der Hand.
8. Nach jedem Test den Fehlerspeicher lesen. Lehnt ein zweiter Durchlauf ab: Zündung etwa 20 Sekunden aus.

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
