// Stellgliedtest: Bereiche, Bauteile und was die vom Steuergerät gemeldeten Nummern bedeuten.
// Hier wird nichts gesendet. Alles stammt aus Quellen im Netz, am Auto ist nichts geprüft. Belege: STELLGLIEDTEST.md.
(function (root) {
  'use strict';

  // ---------- Quellen ----------

  const source = (name, url) => ({ name, url });
  const MANUAL = 'https://workshop-manuals.com/';
  const GOLF = MANUAL + 'volkswagen/golf-mk5/';
  const vis = (page) => source('vis4vag, Motor BXF', 'https://diagnostics.vis4vag.com/en/engines/diesel/1-9-66kw-tdi-pd-bru-bxf/' + page);
  const NUMBERS = source('kw1281test, Nummern für Diesel', 'https://github.com/gmenounos/kw1281test');
  const OCTAVIA = source('Werkstatthandbuch Octavia 1', MANUAL + 'skoda/octavia-mk1/drive_unit/1.9_l/74_kw_(tdi)_engine_fuel_injection_and_glow_plug_system/self_diagnosis_v.a.g_inspection_service/self-diagnosis_i/actuator_diagnosis/');
  const BXE = source('Passat-Forum, 1.9 TDI BXE', 'https://forum.vw-passat.pl/topic/52969-prosz%C4%99-o-analiz%C4%99-egr-19-tdi-bxe/');
  const JETTA = source('Ross-Tech-Forum, Jetta 2006', 'https://forums.ross-tech.com/index.php?threads/14411/');
  const HEATER = source('Werkstatthandbuch Golf 5, Heizung', GOLF + 'heating_ventilation_air_conditioning_system/heating_air_conditioning/heating/dismantling_and_assembling_heater_unit/assembly_overview__heater_unit/');
  const PASSAT_AIR = source('Werkstatthandbuch Passat B3', MANUAL + 'volkswagen/passat-b3/heating_ventilation_air_conditioning_system/heating_air_conditioner/self_diagnosis_v.a.g_inspection_service/self_diagnosis_of_climatronic/final_control_diagnosis/');
  const LEON = source('Werkstatthandbuch Seat Leon 2', MANUAL + 'seat/leon-mk2/heating_and_air_conditioning/heating_and_air_conditioning/air_conditioner/air_conditioning_components/');
  const COOLING = source('Motor-Talk, Golf 5', 'https://www.motor-talk.de/forum/klimaanlage-ohne-funktion-t5685782.html?page=5');
  const LIGHTS = source('Schlagzeilenkäfer, Golf 5', 'https://schlagzeilenkaefer.blogspot.com/2022/02/golf-v-fehlersuche-in-der.html');
  const WIPER = source('Fabucar, Golf 5', 'https://www.fabucar.app/de/post/scheibenwischer-LGXrXrfU');
  const GOLF6 = source('Werkstatthandbuch Golf 6', MANUAL + 'volkswagen/golf-mk6/vehicle_electrics/electrical_system/wiring/control_units/onboard_supply_control_unitj519/onboard_supply_control_unitj519_final_control_diagnosis/');
  const TOURAN = source('vwtourande.com, Touran ab 2010', 'https://www.vwtourande.com/stellglieddiagnose_bordnetzsteuerger_auml_t_j519_-1642.html');
  const TACHO = source('VCDS-Forum, Golf 5', 'https://forum.vcdspro.de/index.php?/topic/3036-stellglieddiagnose-funktioniert-nicht/');
  const TT = source('tt-eifel.de, Audi TT', 'https://tt-eifel.de/index.php/diagnose/stellglieddiagnose');
  const GONG = source('Bolidenforum, Golf 5', 'https://www.bolidenforum.de/forum/kfz-technik-allgemein/software-und-diagnose/vcds/4831483-vcds-golf-5-tacho-summer-testen-moeglich');
  const HORN = source('VWvortex, Golf 5', 'https://www.vwvortex.com/threads/alarm-horn-checking-golf-mkv.7881730/');
  const LOCKS = source('Motor-Talk, Golf 5', 'https://www.motor-talk.de/forum/fahrertuer-verriegelt-nicht-per-zv-t3043965.html?page=1');
  const SSP193 = source('VW-Schulungsheft 193', 'https://www.volkspage.net/technik/ssp/ssp/SSP_193.PDF');
  const TRUNK = source('VWvortex, Jetta 2010', 'https://forums.vwvortex.com/showthread.php?6966005-2010-Jetta-TDI-Trunk-Release-Switch-Issue');
  const FUEL_FLAP = source('Motor-Talk, Tankklappe', 'https://www.motor-talk.de/forum/tankklappe-laesst-sich-nicht-oeffnen-t6350067.html?page=3');
  const COMFORT_UNIT = source('Werkstatthandbuch Golf 5, Komfortsystem', GOLF + 'vehicle_electrics/electrical_system/wiring/control_units/convenience_system_central_control_unitj393/');
  const WINDOW = source('meinGolf.de, Fenster fährt verkehrt herum', 'https://www.meingolf.de/thread/221128-t%C3%BCrsteuerger%C3%A4t-vom-passat-3c-fensterheber-richtung-verdreht/');
  const DOOR = source('Fabucar, Golf 5 1.9 TDI', 'https://app.fabucar.de/beitraege/ae2584f1-f6f4-46ba-936e-3a985f447484/trsteuergert-identifizieren-vw-golf-5-1k1-19-tdi--vw-golf-v-');
  const RADIO = source('Dieselschrauber, Golf 5 mit RCD 300', 'https://community.dieselschrauber.org/viewtopic.php?t=6961');
  const TOUAREG = source('Touareg-Freunde, Touareg 2007', 'https://www.touareg-freunde.de/forum/thread/26136-dynaudio-soundsytem-10-kanal-tieftonlautsprecherlautsprecher-defekt/');
  const TRAILER = source('vwtourande.com, Touran ab 2010', 'https://www.vwtourande.com/stellglieddiagnose_steuerger_auml_t_f_uuml_r_anh_auml_ngererkennung_j345_-1650.html');
  const PARKING = source('Werkstatthandbuch Golf 5, Einparkhilfe', GOLF + 'vehicle_electrics/electrical_system/lights_lamps_switches_outside/parking_aid/final_control_diagnosis/');
  const PASSAT_PARKING = source('Schaltplan Passat B6', 'https://passatworld.ru/othr/bz/b6ds/b6_94-11.pdf');

  // ---------- Bauteile ----------

  // Belegstand: Nennt eine Quelle dieses Bauteil in einem Stellgliedtest, und für welches Auto?
  const golf = { sure: true, text: 'Für Golf 5 belegt' };
  const related = (car) => ({ sure: false, text: `Nur verwandtes Auto: ${car}` });
  const open = { sure: false, text: 'Ungeprüft' };

  // look: woran du merkst, dass es geht. codes: Nummern, unter denen es sich melden kann, fünfstellig oder als P-Code.
  const part = (name, proof, look, sources, more = {}) => ({ name, proof, look, sources, codes: [], care: '', needs: '', note: '', ...more });

  const EXCERPT = 'Die Quelle war nur als Suchauszug lesbar.';
  const CLIMATRONIC = 'Nur mit automatischer Klimaanlage (Climatronic)';
  const FLAP = 'Surren hinter dem Armaturenbrett. Vielleicht kommt die Luft woanders heraus.';
  const FLAP_NOTE = 'Verbaut ist es im Golf 5. Im Test belegt ist es nur bei einem alten Passat.';
  const OLD_PASSAT = related('Passat der 90er Jahre');
  const G6 = related('Golf 6 und Touran');
  const BODY = [GOLF6, TOURAN];
  const FUEL = 'Die Kraftstoffanlage muss geschlossen sein. An einer offenen Leitung besteht Brandgefahr.';
  const NO_GUARD = 'Einklemmgefahr. Ob der Einklemmschutz im Test arbeitet, ist nicht belegt.';
  const flap = (name, codes, needs = '', note = FLAP_NOTE) => part(name, OLD_PASSAT, FLAP, [PASSAT_AIR, LEON], { codes, needs, note, care: 'Eine klemmende Klappe kann knacken.' });
  const lamp = (name, codes = [], more = {}) => part(name, G6, 'Die Lampe leuchtet.', BODY, { codes, ...more });

  const ENGINE_PARTS = [
    part('Abgasrückführung, Ventil N18', golf, 'Leises Klicken am Motor, oft kaum zu hören.', [vis('test-of-exhaust-recirculation-valve'), NUMBERS], { codes: ['01265', 'P0403'], care: 'Bei laufendem Motor kann er ausgehen. Der Test startet deshalb nur bei stehendem Motor.' }),
    part('Ladedruck, Ventil N75', golf, 'Klicken am Motor. Vielleicht bewegt sich die Stange am Turbolader.', [vis('test-of-filling-pressure-control-valve'), NUMBERS], { codes: ['01262'], note: 'Bei stehendem Motor fehlt der Unterdruck. Bewegt sich die Stange nicht, kann das Ventil trotzdem gut sein.' }),
    part('Saugrohrklappe V157', golf, 'Der kleine Motor der Klappe summt kurz.', [vis('test-of-valve-engine-in-the-intake-v157'), BXE, NUMBERS], { codes: ['P3100', 'P3101', 'P3103'], care: 'Bei laufendem Motor geht er dabei aus. Der Test startet deshalb nur bei stehendem Motor.' }),
    part('Kühler der Abgasrückführung, Ventil N345', golf, 'Klicken am Motor, vermutlich lauter als bei den anderen Ventilen.', [vis('test-of-radiator-valves')], { codes: ['P1495'], note: 'Die Quelle sagt nur „Kühlerventil“. Dass N345 gemeint ist, ist geschlossen.' }),
    part('Kühlerlüfter', golf, 'Der Lüfter läuft an und wieder aus.', [vis('test-of-radiator-fan-control-unit'), JETTA, NUMBERS], { codes: ['P0480', '02534'], care: 'Verletzungsgefahr. Der Lüfter startet ohne Vorwarnung.', needs: 'Klimaanlage aus, Motor nicht heiß', note: 'Ein Jetta von 2006 lehnte diesen Punkt ab. Das ist kein Defekt.' }),
    part('Vorglühen', golf, 'Kaum zu merken. Vielleicht klickt ein Relais, oder das Innenlicht wird kurz dunkler.', [vis('test-of-heating-glow-unit'), NUMBERS], { codes: ['01266'], care: 'Braucht viel Strom und belastet die Batterie.' }),
    part('Kraftstoffpumpe', golf, 'Die Pumpe summt hinten am Tank.', [vis('test-activation-of-fuel-pump-and-control-relay')], { codes: ['01259'], care: FUEL }),
    ...[['kleine', 'J359', '01193'], ['große', 'J360', '01194']].map(([step, relay, code]) => part(`Zuheizer, ${step} Stufe, Relais ${relay}`, related('Octavia 1 und Fabia 1'), 'Ein Relais klickt.', [OCTAVIA, HEATER, NUMBERS], { codes: [code], care: 'Braucht viel Strom.', note: 'Im Modelljahr 2007 wurde umgestellt. Je nach Fahrgestellnummer hängt der Zuheizer am Motorsteuergerät oder an einem eigenen.' })),
    part('Vorglühlampe', related('Octavia 1 und Fabia 1'), 'Die gelbe Lampe im Tacho blinkt.', [OCTAVIA]),
  ];

  const CLIMATE_PARTS = [
    flap('Temperaturklappe V68', ['01271'], 'Nur mit einfacher Klimaanlage (Climatic)'),
    flap('Temperaturklappe links V158', ['01809'], CLIMATRONIC),
    flap('Temperaturklappe rechts V159', ['01810'], CLIMATRONIC),
    flap('Umluftklappe V113', ['00716']),
    flap('Zentralklappe V70', ['01272'], CLIMATRONIC),
    flap('Defrostklappe V107', ['00710'], CLIMATRONIC),
    flap('Staudruckklappe V71', ['01274'], CLIMATRONIC, 'Bis Ende April 2007 verbaut, danach sitzt dort ein anderer Motor (V425).'),
    part('Gebläse V2', OLD_PASSAT, 'Das Gebläse läuft in mehreren Stufen.', [PASSAT_AIR, LEON], { codes: ['01273'], needs: CLIMATRONIC, care: 'Belastet die Batterie.', note: FLAP_NOTE }),
    part('Kompressor, Ventil N280', golf, 'Leises Klicken am Kompressor, oft kaum zu hören.', [COOLING], { codes: ['01232'], note: EXCERPT }),
  ];

  const POWER_PARTS = [
    part('Scheibenwischer vorn', golf, 'Die Wischer laufen.', [LIGHTS, WIPER], { codes: ['00153'], needs: 'Motorhaube zu, sonst laufen sie nicht', care: 'Finger weg von den Wischern. Mach die Scheibe vorher nass.' }),
    part('Waschpumpe', golf, 'Es summt, und Wasser kommt auf die Scheibe.', [LIGHTS], { needs: 'Wasser im Behälter', note: 'Die Quelle beschreibt sie nur zusammen mit den Wischern.' }),
    part('Außenlicht', golf, 'Lampen rund um das Auto leuchten.', [LIGHTS], { note: 'Welche Lampen beim Golf 5 drankommen, nennt die Quelle nicht.' }),
    lamp('Standlicht und Schlusslicht', ['01494', '01498', '02394', '02395', '00984', '00985']),
    lamp('Abblendlicht und Fernlicht', ['00978', '00979', '01495', '01499'], { care: 'Das blendet. Sieh nicht direkt hinein.' }),
    lamp('Nebelscheinwerfer', [], { needs: 'Nebelscheinwerfer' }),
    lamp('Nebelschlusslicht', [], { note: 'Je nach Auto leuchtet nur eine Seite.' }),
    lamp('Rückfahrlicht', ['00901'], { note: 'Die Einparkhilfe kann dabei anspringen.' }),
    lamp('Bremslicht', ['00987', '00988']),
    lamp('Blinker', ['00967', '00968', '01131']),
    lamp('Kennzeichenlicht'),
    lamp('Innenlicht', ['00946', '01701']),
    lamp('Licht im Fußraum', [], { needs: 'Fußraumlampen' }),
    part('Licht von Schaltern und Tacho', G6, 'Die Beleuchtung wird heller oder dunkler.', BODY, { codes: ['01064'], needs: 'Dunkle Umgebung' }),
    part('Hupe', G6, 'Die Hupe tönt.', BODY, { codes: ['00906'], care: 'Laut. Warne Leute, die am Auto stehen.' }),
    part('Heckscheibenheizung', G6, 'Nichts zu hören. Die Scheibe wird langsam warm.', BODY, { codes: ['00975'], care: 'Braucht viel Strom.' }),
    part('Kraftstoffpumpe', G6, 'Ein Relais klickt, und die Pumpe summt hinten am Tank.', BODY, { codes: ['01259'], care: FUEL }),
    part('Scheinwerferreinigung', G6, 'Die Düsen fahren aus und spritzen.', BODY, { needs: 'Scheinwerferreinigung', care: 'Wasserstrahl. Finger weg von den Düsen.' }),
    part('Heckwischer', open, 'Der Wischer hinten läuft.', [], { codes: ['00919'], care: 'Finger weg vom Wischer.' }),
  ];

  const DASH_PARTS = [
    part('Zeiger', golf, 'Die Zeiger fahren aus und bleiben kurz stehen.', [TACHO, TT]),
    part('Kontrolllampen', golf, 'Die Lampen im Tacho leuchten.', [TACHO], { note: 'Nicht jede Lampe kommt dran. Fehlt eine, ist sie nicht gleich kaputt.' }),
    part('Gong', golf, 'Ein Ton in Abständen.', [GONG, TT], { note: EXCERPT }),
    part('Gurtwarnlampe', related('Audi TT'), 'Die Lampe leuchtet.', [TT]),
    part('Anzeige in der Mitte', related('Audi TT'), 'Alle Punkte der Anzeige sind an.', [TT]),
    part('Beleuchtung', related('Audi TT'), 'Das Licht im Tacho wird langsam heller oder dunkler.', [TT]),
  ];

  const COMFORT_PARTS = [
    part('Fensterheber', open, 'Ein Fenster fährt.', [COMFORT_UNIT, WINDOW], { codes: ['00932', '00933', '00934', '00935', '02111'], care: NO_GUARD, note: 'Das Komfortsystem ist für die Fenster zuständig. Ob sein Test sie bewegt, nennt keine Quelle.' }),
    part('Schiebedach', related('älteres Komfortsystem'), 'Das Dach fährt zu.', [SSP193], { needs: 'Schiebedach', care: NO_GUARD }),
    part('Alarmhorn H12', golf, 'Ein lauter Dauerton.', [HORN, SSP193], { codes: ['01134'], needs: 'Alarmanlage', care: 'Sehr laut. Halte Abstand zum Horn.', note: EXCERPT }),
    part('Zentralverriegelung', golf, 'Die Schlösser klacken.', [LOCKS], { codes: ['01553'], care: 'Die Türen können zugehen. Behalte den Schlüssel in der Hand.', note: `${EXCERPT} Bei diesem Auto tat sich nichts.` }),
    part('Schloss der Heckklappe', related('Jetta 2010'), 'Das Schloss klickt.', [TRUNK], { codes: ['01699'], care: 'Die Klappe kann aufspringen.', note: EXCERPT }),
    part('Tankklappe', related('Modell nicht genannt'), 'Die Verriegelung klickt.', [FUEL_FLAP], { codes: ['00332', '01357'], note: EXCERPT }),
    part('Warnblinker', related('älteres Komfortsystem'), 'Die Blinker leuchten dauernd.', [SSP193]),
    part('Innenlicht', related('älteres Komfortsystem'), 'Das Innenlicht leuchtet.', [SSP193], { codes: ['00946', '01701'] }),
    part('Lampe der Verriegelung in der Tür', related('älteres Komfortsystem'), 'Die kleine Lampe leuchtet.', [SSP193]),
  ];

  const doorParts = (left) => [
    part('Fensterheber', golf, 'Das Fenster fährt.', [WINDOW, DOOR], { codes: [left ? '00932' : '00933', '02111'], care: `${NO_GUARD} Die Richtung kann vertauscht sein.` }),
    part('Blinker im Spiegel', golf, 'Der Blinker im Spiegel leuchtet oder blinkt.', [DOOR], { codes: left ? [] : ['00110'] }),
    part('Spiegelglas verstellen', golf, 'Das Glas bewegt sich und summt.', [DOOR], { care: 'Finger weg vom Glas.' }),
    part('Türschloss', golf, 'Das Schloss klackt.', [DOOR], { codes: left ? [] : ['01553'], care: 'Die Tür kann zugehen. Behalte den Schlüssel in der Hand.' }),
    part('Spiegelheizung', open, 'Das Glas wird langsam warm.', [], { codes: ['00920', left ? '00943' : '00944'] }),
    part('Spiegel anklappen', open, 'Der Spiegel klappt an.', [], { needs: 'Anklappbare Spiegel', care: 'Finger weg vom Spiegel.' }),
    part('Licht in der Tür', open, 'Eine Lampe in der Tür leuchtet.', [], { codes: left ? ['00120'] : [] }),
  ];

  // ---------- Bereiche ----------

  // before: Voraussetzungen, warnings: Warnungen vor dem Start, watch: bleibt während des Tests stehen
  // confirm: höchste Warnstufe, muss vor dem Start angehakt werden
  const WINDOWS = [
    'Ein Fenster kann von selbst zufahren. Kopf, Arme und Gegenstände müssen aus jedem Fenster heraus sein.',
    'Die Richtung kann vertauscht sein. Bei einem Golf 5 fuhr das Fenster hoch statt runter.',
    'Ob der Einklemmschutz im Test arbeitet, ist nicht belegt. Rechne damit, dass er fehlt.',
    'Die Türen können sich verriegeln. Behalte den Schlüssel in der Hand.',
  ];
  const ALONE = 'Kinder und Tiere sind weder im Auto noch in der Nähe.';
  const door = (number, left) => ({
    number, about: 'Fenster, Spiegel, Schloss', before: [ALONE], warnings: [...WINDOWS, 'Der Spiegel kann sich bewegen. Finger weg davon.'],
    confirm: 'Alle Fenster sind frei, niemand greift hinein, und ich habe den Schlüssel in der Hand.',
    watch: 'Niemand greift in ein Fenster. Behalte den Schlüssel in der Hand.', parts: doorParts(left),
  });

  const AREAS = [
    {
      number: 0x01, about: 'Ventile, Klappen, Lüfter, Vorglühen, Kraftstoffpumpe',
      before: ['Die Kraftstoffanlage ist geschlossen. Kein Schlauch und kein Filter ist offen.', 'Die Klimaanlage ist aus.'],
      warnings: ['Der Kühlerlüfter kann plötzlich anlaufen. Hände, Haare und Kleidung weg davon, auch wenn er steht.', 'Die Kraftstoffpumpe kann anlaufen. An einer offenen Leitung besteht Brandgefahr.', 'Das Vorglühen braucht viel Strom und belastet die Batterie.'],
      watch: 'Hände weg vom Kühlerlüfter.', parts: ENGINE_PARTS,
      note: 'Dass es diese Bauteile im Test gibt, steht in einer fremden Datenbank zu deinem Motor. In welcher Reihenfolge sie kommen, ist nicht bekannt.',
    },
    {
      number: 0x08, about: 'Klappen, Gebläse, Kompressor', before: ['Gebläse und Klimaanlage sind aus.'],
      warnings: ['Das Gebläse kann anlaufen.', 'Eine klemmende Klappe kann knacken.'], parts: CLIMATE_PARTS,
      note: 'Dass ein Golf 5 mit 1.9 TDI diesen Test hat, ist belegt. Welche Bauteile drankommen, hängt von deiner Klimaanlage ab.',
    },
    {
      number: 0x09, about: 'Licht rundum, Wischer, Hupe',
      before: ['Die Motorhaube ist zu. Sonst laufen die Wischer nicht.', 'Die Scheibe ist nass, und im Behälter ist Wasser.', 'Die Kraftstoffanlage ist geschlossen.'],
      warnings: ['Die Wischer können plötzlich loslaufen. Finger weg von den Wischern.', 'Die Hupe kann tönen.', 'Die Scheinwerfer blenden. Sieh nicht direkt hinein.', 'Die Kraftstoffpumpe kann anlaufen. An einer offenen Leitung besteht Brandgefahr.'],
      watch: 'Finger weg von den Wischern. Die Motorhaube bleibt zu.', parts: POWER_PARTS,
      note: 'Vollständige Listen gibt es nur für Golf 6 und Touran. Beim Golf 5 kann manches fehlen.',
    },
    {
      number: 0x17, about: 'Zeiger, Lampen und Ton im Tacho', before: [], warnings: ['Ein Ton kann kommen.'], parts: DASH_PARTS,
      note: 'Bei einem Golf 5 brach dieser Test mit einem anderen Programm ab, obwohl der Tacho in Ordnung war.',
    },
    {
      number: 0x46, about: 'Fenster, Schiebedach, Schlösser, Alarmhorn', before: [ALONE],
      warnings: ['Das Schiebedach kann von selbst zufahren.', ...WINDOWS, 'Die Heckklappe kann aufspringen.', 'Das Alarmhorn ist sehr laut.'],
      confirm: 'Alle Fenster und das Schiebedach sind frei, niemand greift hinein, und ich habe den Schlüssel in der Hand.',
      watch: 'Niemand greift in ein Fenster oder ins Schiebedach. Behalte den Schlüssel in der Hand.', parts: COMFORT_PARTS,
    },
    door(0x42, true),
    door(0x52, false),
    {
      number: 0x56, about: 'Lautsprecher einzeln', before: ['Das Radio ist ab Werk eingebaut.'],
      warnings: ['Beende den Test mit „Stopp“ oder lass ihn bis zum Ende laufen. Beim Radio RCD 300 ließ sich nach einem abgebrochenen Test die Lautstärke nicht mehr ändern. Ein neuer Test bis zum Ende hat geholfen.'],
      watch: 'Zieh den Adapter nicht ab, solange der Test läuft.',
      parts: [part('Lautsprecher', related('Touareg 2007'), 'Ein leiser Brummton, ein Lautsprecher nach dem anderen.', [RADIO, TOUAREG], { codes: ['00852', '00870', '00871'], note: 'Dass das Radio RCD 300 im Golf 5 einen Test hat, ist belegt. Die einzelnen Lautsprecher nur beim Touareg.' })],
    },
    {
      number: 0x69, about: 'Lampen am Anhänger', before: ['An der Steckdose hängt ein Anhänger oder ein Prüfgerät mit mindestens 5 Watt. LED-Lampen reichen vermutlich nicht.'],
      warnings: ['Lehnt das Steuergerät eine Lampe ab, heißt das nicht, dass sie kaputt ist.'],
      parts: [part('Lampen am Anhänger', related('Touran ab 2010'), 'Eine Lampe am Anhänger oder Prüfgerät leuchtet.', [TRAILER], { needs: 'Anhänger oder Prüfgerät an der Steckdose' })],
    },
    {
      number: 0x76, about: 'Piepser und Lampe', before: [], warnings: ['Es piept, vielleicht laut.'],
      parts: [
        part('Piepser hinten', related('Passat B6'), 'Ein Piepton von hinten.', [PARKING, PASSAT_PARKING], { codes: ['01543'] }),
        part('Piepser vorn', related('Passat B6'), 'Ein Piepton von vorn.', [PARKING, PASSAT_PARKING], { needs: 'Einparkhilfe vorn' }),
        part('Lampe im Taster', related('Passat B6'), 'Die Lampe im Taster leuchtet.', [PARKING, PASSAT_PARKING], { needs: 'Taster für die Einparkhilfe' }),
      ],
      note: 'Dass der Golf 5 diesen Test hat, ist belegt. Die Bauteile nennt nur eine Quelle zum Passat.',
    },
  ].map((a) => ({ watch: '', confirm: '', note: '', ...a }));

  const BEFORE = [
    'Das Auto steht. Der Gang ist raus, die Handbremse ist angezogen.',
    'Die Zündung ist an, der Motor ist aus. Beides und die Batterie prüft die App noch einmal selbst.',
    'Die App bleibt offen und verbunden. Sperrst du das iPhone oder wechselst du die App, beendet sie den Test. Nach dem Trennen kann sie nichts mehr beenden.',
  ];
  const WARNING = 'Das Steuergerät bestimmt die Reihenfolge. Es kann ungefragt etwas losfahren, leuchten oder laut werden.';

  // ---------- Was das Steuergerät meldet ----------

  // Der Motor meldet teils P-Codes als Hexzahl (0x3103 ist P3103), teils in der alten VW-Zählung ab 16384,
  // teils fünfstellige VW-Nummern. P-Codes jener Jahre bestehen nur aus den Ziffern 0 bis 9, daran erkennt man sie.
  function pCode(code) {
    const digits = code.toString(16).padStart(4, '0');
    if (/^[0-3]\d{3}$/.test(digits)) return 'P' + digits;
    const old = code >= 0x4000 && code < 0x5000 ? root.VWDATA.describe(0x01, code).code : '';
    return old[0] === 'P' ? old : '';
  }

  // name ist null, wenn die Bedeutung nicht belegt ist. Geraten wird nichts.
  function identify(area, code) {
    const number = String(code).padStart(5, '0');
    const p = area.number === 0x01 ? pCode(code) : '';
    const known = area.parts.find((x) => x.codes.includes(p || number)) || null;
    const text = p ? null : root.VWDATA.describe(null, code).text;
    return { number, p, name: text || (known && known.name), part: known };
  }

  const ANSWERS = ['Hat reagiert', 'Nichts bemerkt', 'Unsicher'];

  // Ein Eintrag je gemeldetem Bauteil. s ist der Stand aus WorkBus.test.
  function track(entries, s) {
    if (s.code != null && (!entries.length || entries[entries.length - 1].code !== s.code)) entries.push({ code: s.code, value: null, taps: 0, answer: '' });
    if (entries.length && s.value) entries[entries.length - 1].value = s.value;
  }

  function valueText({ id, a, b }) {
    const v = root.VWDATA.blockValue(id, a, b);
    return [v.text, v.unit].filter(Boolean).join(' ');
  }

  // run: { area, date, demo, part, entries, reason, cause, message, clean }
  const CAUSES = {
    user: 'Du hast den Test beendet.',
    leave: 'Der Test wurde beendet, weil du den Bereich verlassen hast.',
    hidden: 'Der Test wurde beendet, weil die App nicht mehr im Vordergrund war.',
  };
  const ENDINGS = {
    end: 'Das Steuergerät ist mit allen Bauteilen durch.',
    time: 'Die App hat den Test beendet, weil 30 Sekunden lang niemand auf „Weiter“ getippt hat.',
    refused: 'Das Steuergerät hat „Weiter“ abgelehnt. Damit ist der Test zu Ende. Das heißt nicht, dass etwas kaputt ist.',
  };
  const ending = (run) => ENDINGS[run.reason] || (run.reason === 'stop' ? CAUSES[run.cause] : run.message);

  const UNCLEAR = 'Die App konnte den Test nicht sicher beenden. Es kann noch etwas laufen, zum Beispiel ein Motor oder Lüfter.';
  const NO_FAULT = '„Nichts bemerkt“ heißt nicht, dass ein Bauteil kaputt ist. Manche sind kaum zu hören.';

  function report(run) {
    const { area, entries } = run;
    const unit = [root.VWDATA.moduleName(area.number), `Adresse ${area.number.toString(16).padStart(2, '0')}`, run.part ? `Teilenummer ${run.part}` : 'Teilenummer unbekannt'];
    const lines = ['OBD Diagnose: Stellgliedtest', run.date.toLocaleString('de-DE')];
    if (run.demo) lines.push('DEMO, alle Werte sind erfunden');
    lines.push(`Steuergerät: ${unit.join(', ')}`, `Ende: ${ending(run)}`);
    if (!run.clean) lines.push(`Schalte die Zündung aus. ${UNCLEAR}`);
    lines.push('');
    entries.forEach((e, i) => {
      const { number, p, name } = identify(area, e.code);
      lines.push(`${i + 1}. ${number}${p ? ` (${p})` : ''}: ${name || 'Name unbekannt'}`);
      lines.push(`   ${[e.answer || 'Keine Antwort', e.value && `Rückmeldung ${valueText(e.value)}`, `„Weiter“ getippt: ${e.taps}`].filter(Boolean).join(', ')}`);
    });
    if (!entries.length) lines.push('Das Steuergerät hat kein Bauteil genannt.');
    if (entries.some((e) => e.answer === ANSWERS[1])) lines.push('', NO_FAULT);
    return lines.join('\n') + '\n';
  }

  root.ACTUATORS = { AREAS, BEFORE, WARNING, ANSWERS, UNCLEAR, NO_FAULT, identify, track, valueText, ending, report };
})(window);
