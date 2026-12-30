# OBD Diagnose

Web-App zum Auslesen von Fehlercodes und Messwerten über einen ELM327-Adapter mit Bluetooth Low Energy.

- **VW, Audi, Seat, Škoda (etwa 2004 bis 2010):** alle verbauten Steuergeräte und Messwertblöcke über das VW-Protokoll TP 2.0 mit KWP2000. Dieser Teil liest nur.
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

„Protokoll kopieren“ liefert den Mitschnitt zwischen App, Adapter und Auto. Er kann die Fahrgestellnummer enthalten,
gehört also nicht ungeprüft in öffentliche Foren oder Issues.

## Dateien

- `obd.js`: Bluetooth, ELM327, Standard-OBD2, Demo-Auto
- `vw.js`: VW-Protokoll TP 2.0 und KWP2000, über CAN für alle Steuergeräte, über die K-Leitung für den Motor
- `vwdata.js`: Namen der Steuergeräte, Fehlertexte, Formeln der Messwertblöcke
- `vwsim.js`: nachgebauter Golf 5 für Demo und Tests
- `codes.js`: Beschreibungen genormter Fehlercodes
- `app.js`, `index.html`, `style.css`: Oberfläche

## Grenzen

- Neuere Modelle ab etwa 2010 nutzen meist ein anderes Protokoll (UDS), das die App nicht spricht.
- Die Bedeutung der Messwertfelder hängt vom Steuergerät ab. Die Formeln stammen aus freien Projekten, nicht von VW.
- Kein Codieren, keine Anpassungen, keine Stellglieddiagnose.

## Quellen

Als Nachschlagequellen für das VW-Protokoll, ohne übernommenen Code:

- [jazdw.net/tp20](https://jazdw.net/tp20): Beschreibung von TP 2.0
- [kyle799/obd2tool](https://github.com/kyle799/obd2tool): Erfahrungen mit TP 2.0 über einen ELM327 am echten Auto
- OBDLink Family Reference and Programming Manual (OBDLink FRPM): Befehle und Filter der STN-Chips
- [jazdw/vag-blocks](https://github.com/jazdw/vag-blocks): Steuergeräteliste und Messwertblöcke
- [SenseiIssei/Caruspex, Issue 93](https://github.com/SenseiIssei/Caruspex/issues/93): TP 2.0 über Protokoll B an einem echten Audi
- [gmenounos/kw1281test, Pull Request 199](https://github.com/gmenounos/kw1281test/pull/199): Adressen und Startarten des Motorsteuergeräts EDC16 an der K-Leitung
