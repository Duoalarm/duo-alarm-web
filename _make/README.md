# Rezervační systém Duo alarm

Zákazník zadá adresu místa zakázky, vybere **jeden časový slot**, vyplní kontakt a odešle rezervaci. Systém spočítá dojezd z výchozího místa (**Lužany 135, 507 06 Lužany**), zapíše do **hlavního firemního Google Kalendáře** (info@duoalarm.cz) blok „rezerva + cesta + práce + cesta + rezerva“ a pošle zákazníkovi potvrzovací e-mail s tlačítkem **Přidat do Google Kalendáře**. Kopie notifikace jde na info@duoalarm.cz.

```
Web (GitHub Pages)                      Make (organizace Duo alarm, eu1)
┌──────────────────────┐   GET          ┌──────────────────────────────────────────────┐
│ 1. adresa            │ ─────────────▶ │ Rezervace · volné sloty                      │
│ 2. týdenní kalendář  │ ◀───────────── │ webhook → Mapy.com geokód → trasa →           │
│    (výběr 1 slotu)   │   JSON sloty   │ Free/Busy (firemní+osobní)  → Code → JSON    │
│ 3. kontakt + GDPR    │   POST         ├──────────────────────────────────────────────┤
│ 4. potvrzení         │ ─────────────▶ │ Rezervace · vytvoření                         │
└──────────────────────┘ ◀───────────── │ webhook → kontrola → geokód → trasa → Free/Busy│
                           JSON výsledek│ → Code (znovu ověří volno) → událost ve       │
                                        │ firemním kalendáři → e-mail zákazníkovi → info@│
                                        └──────────────────────────────────────────────┘
```

## Kde co je

| Co | Kde |
|---|---|
| Widget (frontend) | `js/rezervace.js`, `css/rezervace.css` |
| **Adresy webhooků** | `js/rezervace-config.js` (jediné místo) |
| Testovací stránka | `rezervace-test.html` (generuje `build.js`, noindex, mimo sitemap) |
| Vývojová stránka bez Make | `_make/widget-harness.html?mock=1` (jen lokálně přes `node server.js`) |
| Logika v Make (zdroj) | `_make/core.js` + `_make/entry-slots.js`, `entry-validate.js`, `entry-book.js` |
| Sestavený kód pro Make | `_make/out/*.js` (`node _make/build-make-code.js`) |

Složka `_make/` se na GitHub Pages nepublikuje (Jekyll ignoruje složky začínající podtržítkem).

### Make

| Scénář | ID | Webhook |
|---|---|---|
| Rezervace · volné sloty | 9248568 | `https://hook.eu1.make.com/gdk0bwezsiquspzra9blv1qaqpyurqdt` |
| Rezervace · vytvoření | 9248618 | `https://hook.eu1.make.com/1way5mnta2dbue3umfb7f1wonsnf37l4` |

Kalendář: **hlavní (primární) kalendář účtu info@duoalarm.cz** – v modulech je jako ID kalendáře `primary`. Do něj se zapisují rezervace. Obsazenost se čte z něj **a navíc z osobního kalendáře `elektro.janlinka@gmail.com`** (2. položka v modulech Free/Busy 9248568:4 a 9248618:7). Osobní kalendář je nasdílený s info@duoalarm.cz jako **„Zobrazit podrobnosti akcí“** (jen čtení) – „jen volno/obsazenost“ nestačí, protože pak nejde číst seznam akcí (Google vrací `404/notFound`).

**Celodenní akce blokují celý den.** Google je zakládá jako „Volno“, takže je Free/Busy nevrací. Oba scénáře proto navíc čtou seznam akcí přes *Google Calendar → Make an API call* (`GET /v3/calendars/primary/events` a `/v3/calendars/elektro.janlinka@gmail.com/events`, moduly 9248568:27/29 a 9248618:43/45) a kód (`allDayBusy` v `core.js`) vyřadí každý den s celodenní akcí. Když čtení selže, chybový handler *Resume* nechá scénář běžet jen s Free/Busy. Dřívější samostatný kalendář „Rezervace“ (`c_8e34c3b4…@group.calendar.google.com`) se už nepoužívá a jde smazat.

Připojení v Make: Google Kalendář (info@duoalarm.cz, id 14060523), Gmail (info@duoalarm.cz, id 14061096), HTTP API klíč „Mapy.com 2“ (id 14061028).

Poznámka pro úpravy v Make: časy událostí se do modulu *Create an Event* předávají přes `parseDate(…; "YYYY-MM-DDTHH:mm:ssZ")`, protože text z modulu Code Make jako datum nepřijme. Pole „All Day Event“ a „Google Meet“ musí být vyplněná (`false`).

## Nasazení

1. **Make:** oba scénáře jsou založené a zapnuté v organizaci Duo alarm. Při přesunu jinam: v Make otevři scénář → `…` → *Export blueprint* a v cílovém účtu *Create new scenario → Import blueprint*. Pak u modulů vyber připojení (Google Kalendář, Gmail, HTTP API klíč) a zkontroluj ID kalendáře.
2. **Web:** spusť `node build.js` (vygeneruje `rezervace-test.html`), commitni a pushni do `Duoalarm/duo-alarm-web`. GitHub Pages web nasadí sám.
3. **Otestuj** na `https://www.duoalarm.cz/rezervace-test` jednu rezervaci a testovací událost pak smaž z firemního kalendáře.

### Vložení do formulářů na webu

Kamkoli na stránku:

```html
<link rel="stylesheet" href="css/rezervace.css">   <!-- do <head> -->
<div data-rezervace></div>
<script src="js/rezervace-config.js"></script>
<script src="js/rezervace.js" defer></script>
```

V `build.js` se to dělá přes `extraHead` a vložení `<div data-rezervace>` do těla stránky (vzor: stránka `rezervace-test.html`).

## Kde měnit parametry

| Parametr | Kde |
|---|---|
| Pracovní doba, délka slotu, počet slotů, horizont 30 dní, zaokrouhlení dojezdu, povolené domény (CORS), text o dopravě, kontakty v e-mailu | `_make/core.js` → objekt `CFG` |
| Texty a vzhled e-mailu zákazníkovi a notifikace | `_make/entry-book.js` |
| Svátky | `_make/core.js` → `holidays()` (pevné svátky + Velký pátek a Velikonoční pondělí se počítají samy) |
| Výchozí adresa (souřadnice odjezdu) | Make, modul „Mapy.com – trasa z Lužan 135“, parametr `start` (`15.46991,50.42977` = Lužany 135, okres Jičín). Stejné souřadnice jsou v geokódovacích modulech jako `preferNear` (při nejasné adrese se upřednostní výsledky v okolí). Text adresy pro popis události: `CFG.base` v `_make/core.js`. |
| Časová rezerva (15 min před i po) | `_make/core.js` → `CFG.bufferMin` |
| Navýšení času z Map (+10 %) | `_make/core.js` → `CFG.travelFactor` |
| Kraje, kam jezdíme (Královéhradecký, Liberecký) | `_make/core.js` → `CFG.serviceRegions` (text hlášky `OUT_OF_AREA`) |
| Výpočet trasy s dopravou | HTTP moduly trasy (9248568:3, 9248618:6) → `routeType` |
| Kalendář | Make, moduly Free/Busy a „Událost ve firemním kalendáři“ (ID `primary`) |
| Adresy webhooků, telefon na webu, odkaz na GDPR | `js/rezervace-config.js` |

**Po úpravě `_make/*.js`:** spusť `node _make/build-make-code.js` a obsah `_make/out/slots.js` vlož do modulu „Výpočet volných slotů“, `out/validate.js` do „Kontrola vstupu“ a `out/book.js` do „Ověření volna + příprava události a e-mailů“. Změna pracovní doby nebo počtu slotů se musí vložit do **všech tří** modulů. Počet slotů změň i v `js/rezervace-config.js` (`pick`).

## Jak to počítá

- **Okno rezervací:** od následujícího pracovního dne do +30 dní. Víkendy a státní svátky ČR jsou vyloučené.
- **Sloty:** celé hodiny v pracovní době (Po–Čt 8–17, Pá 8–18).
- **Dojezd:** Mapy.com, trasa autem z Lužan 135 na adresu **s aktuální dopravou** (`routeType=car_fast_traffic` v HTTP modulech trasy). Čas z Map se navyšuje o **10 %** (`CFG.travelFactor` – dodávka, parkování, doprava v čase návštěvy), pak se zaokrouhlí nahoru na 15 min (minimum 15 min) a připočítává se **před i po** práci. Příklad (ověřeno 17. 12.): Hradec Králové → 45 min, Jičín → 30 min, Choceň → 90 min, Praha → 120 min.
- **Časová rezerva:** k dojezdu se přidává **15 min navíc před i po** návštěvě (konzultace = 1 h). Mezi dvěma rezervacemi je tak vždy aspoň cesta + 15 min.
- **Jen Královéhradecký a Liberecký kraj:** kraj se bere z geokódování Mapy.com (`regionalStructure`, v Make vstup `regions`). Adresa jinde dostane místo termínů hlášku „Na tuto adresu bohužel nejezdíme…“ s telefonem (HTTP 422, `code: out_of_area`). Totéž hlídá i scénář vytvoření, takže rezervaci mimo kraje nejde odeslat ani obejitím widgetu.
- **Kontrola adresy:** widget po načtení slotů ukáže „Našli jsme: …“, tedy adresu, kterou skutečně našel geokodér, aby zákazník poznal záměnu (např. Jičín × Nový Jičín).
- **Celý blok (rezerva + cesta + práce + cesta + rezerva) se musí vejít do pracovní doby** a nesmí se překrývat s žádnou událostí ve firemním kalendáři. Při dojezdu 30–45 min je proto první slot v 9:00 (blok od 8:15, resp. 8:00), při dojezdu 90 min v 10:00.
- **Jeden slot:** zákazník vybírá jeden termín. Klik na jiný čas původní výběr nahradí. (Kód umí i víc slotů: `CFG.slotsToPick` + `pick` v `js/rezervace-config.js`.)
- **Odkaz do kalendáře zákazníka:** e-mail i potvrzovací obrazovka mají tlačítko „Přidat do Google Kalendáře“ (předvyplněná událost jen na čas návštěvy, bez cesty a rezervy).
- **Ochrana proti dvojí rezervaci:** scénář „vytvoření“ těsně před zápisem znovu načte kalendář a ověří, že sloty jsou pořád volné. Když ne, web zákazníkovi řekne proč, znovu načte sloty a nechá ho vybrat jiný termín.
- **Spam:** skryté pole `website` (honeypot). Když ho bot vyplní, dostane „úspěch“, ale nic se neuloží ani neodešle.
- **Událost ve firemním kalendáři:** název „Jméno – adresa“, začátek = slot − dojezd − 15 min, konec = konec slotu + dojezd + 15 min. V popisu je kontakt, poznámka, čas příjezdu, dojezd v min a km z Lužan, rezerva a nejpozdější čas odjezdu.

### Chybové stavy

| Situace | Co vidí zákazník | Co se stane v Make |
|---|---|---|
| Chybí nebo je špatně údaj | konkrétní hláška (400) | nic dalšího se nespustí |
| Adresa nenalezena | „Adresu se nepodařilo najít…“ (422) | error handler na modulu trasy |
| Mapy.com nebo Kalendář nefunguje | „Služba teď nefunguje, zkuste později / zavolejte“ (500) | error handler, běh se označí varováním |
| Termín mezitím obsadil někdo jiný | hláška + nové načtení slotů (409) | nic se nezapíše |
| Událost se nepodaří zapsat | „Rezervaci se nepodařilo dokončit, ozveme se“ (500) | **alert e-mail na info@duoalarm.cz** se všemi údaji zákazníka |
| 2. událost se nepodaří zapsat | normální potvrzení | alert e-mail na info@ s údaji pro ruční zápis |
| Potvrzovací e-mail neodejde | normální potvrzení | běh pokračuje (Resume), notifikace na info@ se pošle |

Kódy 502/503 se nepoužívají, protože Cloudflare před Make je přepíše vlastní stránkou a odpověď s CORS by se ztratila.

## Připojení Google účtu v Make

1. Make → *Connections* → *Add* → **Google Calendar** → přihlásit se jako **info@duoalarm.cz** a povolit přístup ke kalendáři.
   (Starší připojení „Duo alarm sheet“ má jen oprávnění pro Sheets, na kalendář nestačí.)
2. Pro e-maily se používá připojení **Gmail** (jiný typ připojení než Kalendář).
3. Ve scénářích u modulů *Get Free/Busy*, *Create an Event* a *Send an email* vyber příslušné připojení.
4. Google občas připojení zneplatní (změna hesla, odebrání přístupu). Pak scénář skončí chybou a Make pošle upozornění. Stačí v *Connections* dát **Reauthorize**.

## Mapy.com API klíč

- Získáš ho na **developer.mapy.com**: registrace → nový projekt → *API klíče* → vytvořit. Bezplatný tarif na tenhle objem bohatě stačí.
- V Make je uložený jako **HTTP → API key** připojení „Mapy.com 2“ (id 14061028): umístění **In the query string**, název parametru `apikey`, **Allowed service origins `https://api.mapy.com`**. Bez správného origin Make klíč k dotazu nepřidá a Mapy.com vrátí „Unauthorized“. Ve scénáři se klíč nikde nevypisuje.
- Výměna klíče: Make → Credentials → „Mapy.com 2“ → upravit klíč. Scénáře není potřeba měnit.
- **Proč Mapy.com:** nejlépe geokódují české adresy, jedno API umí geokódování i trasu autem a nechtějí platební kartu. Google Maps vyžaduje billing účet s kartou, OpenRouteService hůř hledá české adresy a veřejný OSRM se nesmí používat v produkci.

### Druhý klíč – našeptávač adres na webu

- Našeptávač volá Mapy.com **přímo z prohlížeče** (rychlé, bez kreditů Make), takže jeho klíč je vidět ve zdrojáku webu. Proto je to **samostatný klíč**, ne ten z Make.
- Na developer.mapy.com založ v projektu nový klíč (např. „web – našeptávač“) a v jeho nastavení ho **omez na domény** `duoalarm.cz`, `www.duoalarm.cz`, `duoalarm.github.io` a na testování `localhost`.
- Klíč vlož do `js/rezervace-config.js` → `suggestKey: "…"`. Prázdný = widget funguje jako dřív, jen bez našeptávání.
- Našeptávač ukazuje jen adresy v krajích z `regions` (tamtéž). Ostatní schová a napíše, že tam online rezervaci nenabízíme. Výběr celé adresy s číslem rovnou načte termíny; u ulice nebo obce nechá kurzor v poli na doplnění čísla. Ovládání i klávesami ↑ ↓ Enter Esc.
- Vyzkoušení bez klíče: `http://localhost:8077/_make/widget-harness.html?suggestmock=1&mock=1` (vymyšlené návrhy i sloty).

## Spotřeba operací v Make

| Akce | Moduly | Operace (≈) |
|---|---|---|
| Načtení slotů (1× na zadanou adresu, týdny se listují v prohlížeči) | webhook, geokód, trasa, Free/Busy, Code, odpověď | **6** |
| Rezervace | webhook, kontrola, geokód, trasa, Free/Busy, Code, událost, 2× Gmail, odpověď | **10** |
| **Jedna dokončená rezervace celkem** | | **≈ 17–20** |

Moduly Make Code se navíc účtují podle doby běhu, u tohoto kódu jde o zlomky sekundy. Sloty si prohlížeč 5 minut pamatuje, takže návrat z kroku „Kontakt“ nic nestojí.

- **Bezplatný plán Make (1 000 operací/měsíc):** ≈ 50 rezervací měsíčně, pokud by nic jiného neběželo. Organizace Duo alarm ale už provozuje tři scénáře pro formuláře a každé otevření kalendáře bez dokončení stojí 6 operací. Prakticky tedy spíš 20–30 rezervací měsíčně.
- **Aktuální tarif Duo alarm – Core (10 000 operací/měsíc):** ≈ 500 rezervací měsíčně, což je víc než dost.

**Naměřeno při testu 17. 12. 2026:** načtení slotů = 6 operací / 7 kreditů. Rezervace (1 slot, 1 událost) = 10 operací / 12 kreditů. Jedna dokončená rezervace tedy stojí **≈ 19 kreditů**. Make Code se účtuje o kredit navíc. Na tarifu Core (10 000 kreditů/měsíc) to vychází na ~500 rezervací měsíčně.

## Údržba

- Make → scénář → *History*: každý běh, včetně varování z error handlerů.
- Když Make scénář po opakovaných chybách vypne, web zákazníkovi ukáže „Rezervační systém teď neodpovídá… zavolejte nám“. Scénář pak stačí v Make znovu zapnout.
