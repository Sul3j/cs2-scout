# 🎯 CS2 Scout

Webowa aplikacja dla trenerów Counter-Strike 2. Pobiera statystyki przeciwników
z agregatora **[csst.at](https://csst.at)** (Steam, Faceit, Leetify, csstats.gg,
scope.gg), analizuje je z pomocą **Claude API** i generuje gotowy **raport PDF**
z taktykami do wysłania zawodnikom.

## Co robi
1. Podajesz nazwę przeciwnej drużyny i do 5 identyfikatorów graczy
   (vanity URL / SteamID / SteamID3 / SteamID64).
2. App pobiera i parsuje statystyki każdego gracza z csst.at.
3. Claude generuje analizę: mocne/słabe strony drużyny, rekomendacje veto map,
   profil i sposób gry przeciw każdemu graczowi oraz plan na mecz.
4. Otrzymujesz raport PDF do pobrania.

## Wymagania
- Node.js 20+ (testowane na 22)
- Klucz API Anthropic (`ANTHROPIC_API_KEY`)

## Uruchomienie lokalne
```bash
npm install                 # instaluje też Chromium dla Puppeteer
cp .env.example .env        # i wpisz swój ANTHROPIC_API_KEY
npm start
```
Otwórz http://localhost:3000

## Logowanie
Aplikacja jest chroniona panelem logowania (jedno konto). Dane ustawiasz w `.env`:
`AUTH_USERNAME` i `AUTH_PASSWORD`. **Przed wystawieniem do internetu ustaw mocne
hasło oraz `SESSION_SECRET`**, a przy HTTPS dodatkowo `COOKIE_SECURE=true`
(i `TRUST_PROXY=1`, jeśli stoisz za reverse proxy). Bez `AUTH_PASSWORD` logowanie
jest zablokowane.

## Konfiguracja (.env)
| Zmienna | Opis | Domyślnie |
|---|---|---|
| `ANTHROPIC_API_KEY` | Klucz API Anthropic (wymagany) | — |
| `PORT` | Port serwera | `3000` |
| `MODEL` | Model Claude (`claude-opus-4-8` lub `claude-sonnet-4-6` dla niższego kosztu) | `claude-opus-4-8` |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | Dane logowania (jedno konto) | `admin` / — |
| `SESSION_SECRET` | Sekret ciasteczka sesji (ustaw na produkcji) | losowy |
| `COOKIE_SECURE` | `true` przy HTTPS | `false` |
| `TRUST_PROXY` | `1` za reverse proxy | — |
| `CACHE_TTL_HOURS` | Cache danych graczy (0 = wyłączony) | `6` |
| `REQUEST_DELAY_MS` | Opóźnienie między żądaniami do csst.at | `350` |

## Wdrożenie (Docker)
```bash
docker build -t cs2-scout .
docker run -p 3000:3000 -e ANTHROPIC_API_KEY=sk-ant-... cs2-scout
```
Aplikacja jest bezstanowa (poza opcjonalnym cache plikowym) — można ją
postawić za dowolnym reverse proxy / na platformie kontenerowej.

## Architektura
```
src/
  server.js    Express: UI + POST /api/report
  browser.js   współdzielona instancja headless Chrome (Puppeteer)
  csstat.js    pobieranie 5 fragmentów na gracza przez headless Chrome (Cloudflare), rate-limit, cache
  parsers.js   HTML (cheerio) -> ustrukturyzowany JSON per źródło
  cache.js     cache plikowy z TTL
  tactics.js   Claude API (prompt caching + structured output) -> taktyki
  report.js    szablon HTML raportu + Puppeteer -> PDF
public/        formularz (index.html, style.css)
```

## Testy parserów (offline)
```bash
npm run test:parsers
```
Sprawdza parsery na zapisanych fragmentach HTML w `test/fixtures/`
(nie wymaga sieci ani klucza API).

## Uwagi
- csst.at jest chronione przez Cloudflare, dlatego dane pobierane są przez
  headless Chrome (Puppeteer) — zwykły fetch HTTP jest blokowany.
- Scraping zależy od struktury HTML csst.at; przy zmianie strony parsery w
  `src/parsers.js` mogą wymagać aktualizacji (są odporne na braki — raport
  powstanie nawet przy częściowych danych).
- Analiza taktyczna jest wsparciem decyzji trenera, nie wyrocznią.
- Szanuj warunki korzystania z csst.at — cache i rate-limit ograniczają
  obciążenie serwisu; nie generuj raportów masowo.
