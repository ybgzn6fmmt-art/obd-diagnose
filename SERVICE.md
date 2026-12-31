# Service am Golf 5 1.9 TDI

Stand 31.12.2026. Auto: Golf 5 (1K), 1.9 TDI BXF, Pumpe-Düse, Motorsteuergerät EDC16U34, Modelljahr 2007, Schaltgetriebe.

**Alles hier stammt aus Quellen im Netz.** Am Auto geprüft ist bisher nur das Löschen, und das einmal: Am 31.12.2026 hat die App beim Anhängersteuergerät gelöscht und neu gelesen. Der Code 16347 war sofort wieder da, weil die Ursache noch besteht. Am echten Auto gehen „Injektoren prüfen“ und seit Version 12 „Fehlercodes löschen“, das aber nur bei den Steuergeräten in `RELEASED` (`workshop.js`), also ohne Motor und Lenkradelektronik. Dort steht zu jeder Nummer auch die Busadresse, die das Gateway in diesem Golf genannt hat. Passt sie nicht, wird nichts gesendet. In einem anderen Auto kann das Löschen deshalb gesperrt bleiben. Service zurückstellen, Pumpe und Klappen sind dort gesperrt (`WORK_ENABLED`) und laufen bisher nur in der Demo. Sie kommen erst dran, wenn die zwei Korrekturen unter „Codieren“ (`CODIEREN.md`) und der Stellgliedtest am Tacho (`STELLGLIEDTEST.md`) am Auto geklappt haben.

## Was drin ist

- **Injektoren prüfen:** 30 Messungen im Leerlauf, Mittelwert und Einordnung je Zylinder. Unter 80 °C zeigt die App die Werte, bewertet sie aber nicht.
- **Fehlercodes löschen:** ein Steuergerät wählen, Codes lesen, bestätigen, löschen. Danach steht da, was noch gespeichert ist. Die gelöschten Codes lassen sich kopieren. Nicht angeboten werden Bremsen, Airbag, Wegfahrsperre und Lenkung.
- **Service zurückstellen:** Tacho, Kanal 2 von 1 auf 0. Die Kanäle 40 bis 49 werden nur angezeigt.
- **Kraftstoffpumpe entlüften:** Motor, Gruppe 35, 30 Sekunden, mit Restzeit und Stopp.
- **Klappen der Klimaanlage einlernen:** Klima 08, Gruppe 1, 60 Sekunden, mit Restzeit und Stopp.
- **Ohne App:** Fensterheber, Tasten am Tacho.
- **Am 31.12.2026 entfernt:** Injektoren nach einem Tausch anlernen (gibt es beim BXF laut Quelle nicht), hintere Bremse (nichts zurückzustellen, und die App spricht die Bremsen nie an), Partikelfilter (hat der BXF ab Werk nicht). Beim Löschen von Fehlercodes fehlt jetzt das Radio, weil ein Nachrüstradio drin ist, das nicht antwortet.

Pumpe und Klappen werden auch beendet, wenn man die Ansicht verlässt, trennt oder das iPhone sperrt. Löschen und Zurückstellen laufen immer zu Ende. Endet ein Vorgang nicht sauber, sagt die App, dass die Zündung aus muss, auch auf der Startseite.

**Dateien:** `service.js` enthält Texte, Messung und Bewertung, `serviceview.js` die Oberfläche. Beide senden selbst nichts Veränderndes, das macht nur `workshop.js`. Getestet wird mit `tests-service.html`, nur gegen den Simulator.

## Belege

| Funktion | Belegt | Unsicher |
| --- | --- | --- |
| Injektoren, Block 13 (Menge) | Aufbau und Einheit am [1.9 TDI BKC][log]. Normal bis 1,5 mg, Grenze 2,8 mg: [Werkstatt-Blog][dietrich], [2.0 TDI][label] | Nummer und Grenzen für den BXF |
| Injektoren, Block 23 (Schaltzeit) | Einheit µs für den [BXF][visdev], Nummer am [BKC][log]. Normal bis 30 µs, Grenze 100 µs: [Werkstatt-Blog][dietrich] | Andere Quellen nennen 150 oder 250 µs. Beim Vorzeichen widersprechen sie sich, deshalb zählt nur der Betrag |
| Injektoren, Block 18 (Zustand) | Fehlerarten für den [BXF][visvalve], Nummer und Bedeutung am [2.0 TDI][label] | Nummer für den BXF |
| Fehlercodes löschen | Ablauf bei [Ross-Tech][dtc], Prüfbereitschaften im [VW-Heft 315][ssp] | Der Befehl `14 FF 00` stammt aus [ecu-werkbank][ewb]. Am Auto hat ihn bisher nur das Anhängersteuergerät angenommen. Für dieses Motorsteuergerät ist er nicht belegt |
| Service, Kanal 2 | Golf 5: [Ross-Tech][ic], [vag-coding.net][oil] | Ob Strecke und Zeit (40, 41) von selbst auf 0 gehen und ob ein Zugangscode nötig ist |
| Kanäle 40 bis 49 | Bedeutung am Golf 5: [Ross-Tech][ic] | Einheiten ab Kanal 42. Bei 42 und 43 nennen Quellen je nach Tacho 100 oder 1000 km. Die App zeigt dort nur die Zahl |
| Pumpe, Gruppe 35 | [Ross-Tech][pump] für Pumpe-Düse, [IDParts][idp] am Jetta. Dass es die Funktion beim BXF gibt: [VIS4VAG][visbleed] | Nummer für den BXF |
| Klappen, Gruppe 1 | Golf 5: [Climatic][cl1], [Climatronic][cl2] | Ob es von selbst endet. Die App wartet 60 Sekunden und beendet es dann |
| Fensterheber | [Reparaturbuch Golf 5][batt] | Der Weg über das Türschloss stammt aus einem [Forum][mk5] |
| Tasten am Tacho | [GIGA][giga] und [ScegliAuto][sceg1] nennen denselben Weg | [ScegliAuto][sceg2] beschreibt auch einen anderen, das [Reparaturbuch][buch] sagt, es geht gar nicht |
| Injektoren anlernen | Fehlt in der Liste für den [BXF][vis], steht beim [2.0 TDI mit 125 kW][visbmn] | Eine Aussage von VW fehlt |
| Partikelfilter | BXF ohne, BXJ mit Filter: [VW-Anleitung][vw19] | Ein [Teilehändler][teile] führt trotzdem einen für den BXF |

**Eigene Annahmen ohne Quelle:** Leerlauf heißt 700 bis 1000 Umdrehungen. Die 80 °C gelten für alle drei Blöcke, belegt sind sie nur für die Menge. Die vier Mengen müssen sich bis auf 1 mg aufheben, sonst steht „Unbekannt“ da. Zylinder 1 sitzt auf der Seite des Zahnriemens.

## Am Auto zuerst prüfen

1. **Injektoren prüfen**, warm und im Leerlauf. Das geht schon jetzt. Stehen in Block 13 vier kleine Werte, die sich fast aufheben, passt die Nummer. Das Ergebnis kopieren, darin stehen auch die rohen Antworten.
2. Die Steuergeräte auslesen (ohne Bremsen und Airbag), mehrmals mit gleichem Ergebnis. Am 31.12.2026 mit Version 11 einmal vollständig geklappt. `WORK_ENABLED` bleibt trotzdem aus, bis die zwei Korrekturen und der Tacho-Test geklappt haben.
3. **Service**, sobald freigegeben: Stand lesen und mit dem Tacho vergleichen. Kanäle 2, 40 und 41 vor und nach dem Zurückstellen notieren. Steht Kanal 2 schon auf 0, bietet die App nichts an.
4. **Fehlercodes:** beim Anhänger einmal geklappt. Als Nächstes Bordnetz mit 00924, nachdem die Scheinwerferreinigung abgemeldet ist. Codes, die „momentan vorhanden“ sind, kommen meist sofort wieder, solange die Ursache besteht.
5. **Pumpe**, sobald freigegeben: hören, ob sie läuft und ob „Pumpe anhalten“ sie wirklich anhält. Danach das Gleiche mit gesperrtem iPhone.
6. **Klappen:** nur nach einem Tausch.

[log]: https://sites.google.com/site/1810martin/how-to-log-all-engine-measuring-block-data-in-one-go
[dietrich]: https://kfz-dietrich.com/blog/pumpe-duese-einspritzung-werkstatt/
[label]: https://vwts.ru/forum/119809.html
[vis]: https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/
[visdev]: https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/test-of-pump-nozzle-injection-deviation
[visvalve]: https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/test-of-pump-injector-valves
[visbleed]: https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/bleeding-of-fuel-system
[visbmn]: https://diagnostics.vis4vag.com/en/engines/diesel/2-0-125kw-tdi-pd-bmn-bmr-buy-buz/adaptation-of-injection-valve-after-replacement
[dtc]: https://mail.register.ross-tech.com/vcds/tour/dtc_screen.php
[ssp]: https://www.vag-technique.fr/ext_files/ssp/vw/SSP_315_European_On-Board_Diagnosis.PDF
[ewb]: https://github.com/dflow81/ecu-werkbank
[ic]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_Instrument_Cluster
[oil]: https://www.vag-coding.net/vw/golf-5-1k/golf-5-1k-oil-change-interval-reset/
[pump]: https://wiki.ross-tech.com/wiki/index.php/Fuel_Pump_Basic_Settings_for_PD,_PPD,_and_CR_TDI_Engines
[idp]: https://idpartsblog.com/2014/06/13/prime-a-tdis-fuel-filter-with-vcds/
[cl1]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_Climatic
[cl2]: https://wiki.ross-tech.com/wiki/index.php/VW_Golf_(1K)_Climatronic
[batt]: https://www.vwmanual.ru/en/golf/5/electrics/power/akkumulyatornaya-batareya-snyatie-i-ustanovka
[mk5]: https://www.mk5golfgti.co.uk/forum/index.php/topic,131793.0.html
[giga]: https://www.giga.de/artikel/volkswagen-golf-5-so-koennt-ihr-den-service-zuruecksetzen/
[sceg1]: https://www.scegliauto.com/en/video/volkswagen/tutorial/44956/
[sceg2]: https://www.scegliauto.com/de/video/volkswagen/tutorial/156367/
[buch]: https://www.vwmanual.ru/en/golf/5/main/service/tehnicheskoe-obsluzhivanie-obschie-svedeniya
[vw19]: https://www.slideshare.net/slideshow/4-cylinder-diesel-engine-19-l-engine/100313230
[teile]: https://www.der-ersatzteile-profi.de/artikel/russpartikelfilter-a4945538
