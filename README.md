# OBD Diagnose

Web-App zum Auslesen von Fehlercodes und Messwerten über einen ELM327-Adapter mit Bluetooth Low Energy.

- **VW, Audi, Seat, Škoda (etwa 2004 bis 2010):** die verbauten Steuergeräte und Messwertblöcke über das VW-Protokoll TP 2.0 mit KWP2000, außer Bremsen und Airbag. Dieser Teil liest nur, bis auf wenige einzeln freigegebene Ausnahmen, siehe „Grenzen“.
- **Andere Autos:** Fehlercodes und Istwerte des Motors über Standard-OBD2. Hier lassen sich Fehlercodes auch löschen.

## Auf dem iPhone

Safari unterstützt kein Web Bluetooth. Die Seite muss über HTTPS erreichbar sein und in der App „Bluefy“ geöffnet werden.
Der Adapter muss Bluetooth Low Energy (Bluetooth 4.0 oder neuer) können.

Verschlüsselte Adapter wie der OBDLink CX verlangen beim ersten Mal eine Kopplung. Sie geht nur in den ersten 5 Minuten nach dem Einstecken. Die App wartet, bis sie auf dem iPhone bestätigt ist.

Der OBDLink CX hat einen STN-Chip. Die App erkennt ihn und nutzt dann eigene Befehle des Herstellers: rohes CAN mit freier Länge, eigene Filter und eine schnellere Antwort beim Verbindungsaufbau. Nach 10 Minuten ohne Befehl schläft der Adapter ein, die App weckt ihn und stellt ihn neu ein.

Solange die App verbunden ist, bleibt der Bildschirm an. Sperrt sich das iPhone, bricht die Bluetooth-Verbindung ab.

## Ohne Auto testen

Fahrzeugtyp auswählen und die Demo starten. Für VW antwortet ein nachgebauter Golf 5, alle Werte sind erfunden.
Die Dateien `tests*.html` prüfen die Protokoll-Logik.

## Wenn etwas nicht klappt

Erreicht die App die Steuergeräte nicht, prüft sie Spannung, CAN-Bus und K-Leitung, nennt die vermutliche Ursache und den nächsten Schritt.
Antwortet wenigstens der Motor, geht es mit „Nur den Motor lesen“ ohne neues Verbinden weiter: zuerst mit den VW-Abfragen über die K-Leitung (Fehlercodes und Messwertblöcke), sonst über Standard-OBD2.

Viele günstige Adapter mit der Kennung „ELM327 v1.5“ können die kurzen Nachrichten des VW-Protokolls nicht senden. Sie bestätigen die nötigen Befehle mit OK und hängen sich dann auf oder melden „CAN ERROR“. Die App probiert dafür mehrere Wege durch.

„Protokoll kopieren“ liefert den Mitschnitt mit Uhrzeiten: jeden Befehl und jede Antwort zwischen App, Adapter und Auto, jeden Tipp, jede Meldung und jeden Programmfehler, dazu Browser, Version und was gerade zu sehen war.
Die letzten 10 Verbindungen bleiben im Browser gespeichert, auch nach dem Neuladen, und stehen auf der Startseite bereit. Wird ein Protokoll sehr lang, bleiben Anfang und Ende erhalten. Laufende Messwerte stehen nach 10 fehlerfreien Runden nur noch als Stichprobe darin, bis etwas schiefgeht.
„Hier stimmt etwas nicht“ markiert im Protokoll die Stelle, an der etwas aufgefallen ist.

Das Protokoll verlässt das Gerät nur, wenn man es selbst kopiert oder teilt. Es kann die Fahrgestellnummer enthalten,
gehört also nicht ungeprüft in öffentliche Foren oder Issues.

## Dateien

- `journal.js`: Protokoll über alle Verbindungen, gespeichert im Browser
- `obd.js`: Bluetooth, ELM327, Standard-OBD2, Demo-Auto
- `vw.js`: VW-Protokoll TP 2.0 und KWP2000, über CAN für alle Steuergeräte außer Bremsen und Airbag, über die K-Leitung für den Motor
- `vwdata.js`: Namen der Steuergeräte, Fehlertexte, Formeln der Messwertblöcke
- `guides.js`: Fehlersuche zu Fehlercodes: Bedeutung, Ursachen, Schritte, mit Quellen
- `vwtargets.js`: Namen und Sollwerte der Messwertfelder, mit Quellen
- `vwsim.js`: nachgebauter Golf 5 für Demo und Tests
- `coding.js`: Codierung der Komfort-Steuergeräte lesen, sichern und ändern. Am echten Auto gehen nur die zwei Korrekturen in `RELEASED`, alles andere nur gegen den Simulator
- `codingfunctions.js`, `codingview.js`, `CODIEREN.md`: Bereich Codieren mit Rechercheergebnissen und offenen Punkten
- `extras.js`: Schalter für die Zusatzbereiche Turbo und Motor, Codieren, Service und Stellgliedtest. Alle sind sichtbar, am echten Auto lesen sie nur, bis auf die Ausnahmen unter „Grenzen“
- `turbo.js`, `turboview.js`: Ladedruck und Motorwerte live, Messung mit Ergebnis. Nur Lesen
- `workshop.js`: einziger Weg für Service und Stellgliedtest, etwas am Auto zu verändern oder zu bewegen. Am echten Auto gesperrt, bis auf das, was dort in `RELEASED` steht. Merkt sich, wenn beim Schließen der Seite noch etwas lief, und warnt beim nächsten Öffnen
- `service.js`, `serviceview.js`, `SERVICE.md`: Bereich Service
- `actuators.js`, `actuatorview.js`, `STELLGLIEDTEST.md`: Bereich Stellgliedtest
- `codes.js`: Beschreibungen genormter Fehlercodes
- `app.js`, `index.html`, `style.css`: Oberfläche

## Grenzen

- Bremsen (ABS/ESP) und Airbag spricht die App ab Version 11 gar nicht mehr an, auch nicht lesend. Am echten Golf 5 blinkten nach dem Auslesen ABS und ESP im Kombiinstrument, bis die Zündung aus und wieder an war. Die App zeigt für beide nur, ob das Gateway dort Fehler meldet.
- Nur im Stand auslesen, nicht während der Fahrt.
- Neuere Modelle ab etwa 2010 nutzen meist ein anderes Protokoll (UDS), das die App nicht spricht.
- Die Bedeutung der Messwertfelder hängt vom Steuergerät ab. Formeln, Namen und Sollwerte stammen aus freien Quellen, nicht von VW. Sollwerte gibt es nur dort, wo eine Quelle sie nennt: für den Motor, die Lenkhilfe und die Klimaanlage. Welche das ist, steht in `vwtargets.js`.
- Im VW-Modus geht am echten Auto nur das, was einzeln freigegeben ist. Alles andere, was etwas verändert oder bewegt, läuft nur gegen den nachgebauten Golf. Freigegeben sind:
  - ab Version 12 das Löschen von Fehlercodes bei Klima, Bordnetz, Kombiinstrument, Gateway, Türen vorn, Komfortsystem, Anhänger und Einparkhilfe. Beim Anhänger hat es am 31.12.2026 am Auto geklappt.
  - ab Version 13 zwei Korrekturen unter „Codieren“: Scheinwerferreinigung abmelden (nur Bordnetz 3C0937049E) und altes Radio abmelden (nur Gateway 1K0907530K). Beides lässt sich zurückstellen und ist am Auto noch nicht getestet.
  - ab Version 13 der Stellgliedtest am Kombiinstrument. Am 31.12.2026 bewegte sich am Auto die Drehzahlnadel, dann brach die Verbindung ab. Version 14 behebt das, ist aber am Auto noch nicht getestet.

## Quellen

Als Nachschlagequellen für das VW-Protokoll, ohne übernommenen Code:

- [jazdw.net/tp20](https://jazdw.net/tp20): Beschreibung von TP 2.0
- [kyle799/obd2tool](https://github.com/kyle799/obd2tool): Erfahrungen mit TP 2.0 über einen ELM327 am echten Auto
- OBDLink Family Reference and Programming Manual (OBDLink FRPM): Befehle und Filter der STN-Chips
- [jazdw/vag-blocks](https://github.com/jazdw/vag-blocks): Steuergeräteliste und Messwertblöcke
- [SenseiIssei/Caruspex, Issue 93](https://github.com/SenseiIssei/Caruspex/issues/93): TP 2.0 über Protokoll B an einem echten Audi
- [gmenounos/kw1281test, Pull Request 199](https://github.com/gmenounos/kw1281test/pull/199): Adressen und Startarten des Motorsteuergeräts EDC16 an der K-Leitung
