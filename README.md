# OBD Diagnose

Web-App zum Auslesen von Fehlercodes und Istwerten über einen ELM327-Adapter mit Bluetooth Low Energy.

## Auf dem iPhone

Safari unterstützt kein Web Bluetooth. Die Seite muss über HTTPS erreichbar sein und in der App „Bluefy“ geöffnet werden.
Der Adapter muss Bluetooth Low Energy (Bluetooth 4.0 oder neuer) können.

## Ohne Auto testen

`index.html` öffnen und die Demo starten. `tests.html` prüft die Protokoll-Logik.

## Dateien

- `obd.js`: Bluetooth, ELM327, OBD2-Protokoll, Demo-Auto
- `codes.js`: Beschreibungen der Fehlercodes
- `app.js`, `index.html`, `style.css`: Oberfläche

## Grenzen

Nur genormte, abgasrelevante Daten. ABS, Airbag und herstellereigene Messwerte werden nicht gelesen.
