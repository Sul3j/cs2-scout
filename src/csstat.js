// Pobieranie danych zawodników z csst.at.
//
// csst.at jest za Cloudflare (interaktywny challenge "Just a moment"), który
// blokuje zwykłe żądania HTTP (np. fetch z Node). Dlatego pobieramy dane przez
// prawdziwą przeglądarkę headless (Puppeteer): jedna nawigacja na profil
// rozwiązuje challenge i ustawia ciasteczko cf_clearance, po czym pobieramy
// wszystkie 5 fragmentów (Steam, Faceit, Leetify, csstats.gg, scope.gg)
// żądaniami fetch w kontekście strony (z ciasteczkiem). Wynik cache'ujemy.

import { cacheGet, cacheSet } from './cache.js';
import { parseFragment } from './parsers.js';
import { getBrowser } from './browser.js';

const BASE = 'https://csst.at';
const SOURCES = ['steam', 'faceit', 'leetify', 'csstatsgg', 'scopegg'];
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REQUEST_DELAY_MS = Number(process.env.REQUEST_DELAY_MS || 350);
const CF_TIMEOUT_MS = Number(process.env.CF_TIMEOUT_MS || 25000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Czeka aż zniknie strona challenge Cloudflare ("Just a moment..."). */
async function waitForCloudflare(page) {
  const deadline = Date.now() + CF_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const title = await page.title().catch(() => '');
    if (title && !/just a moment|attention required/i.test(title)) return true;
    await sleep(1000);
  }
  return false;
}

/**
 * Pobiera wszystkie fragmenty dla gracza przez headless Chrome.
 * Zwraca mapę: { source: { status, html } }.
 */
async function fetchFragmentsViaBrowser(identifier) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  const results = {};
  try {
    await page.setUserAgent(UA);
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });

    // 1) Nawigacja na profil — rozwiązuje challenge Cloudflare i ustawia cookie.
    await page
      .goto(`${BASE}/profile/${encodeURIComponent(identifier)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      })
      .catch(() => {});
    await waitForCloudflare(page);
    await sleep(800); // ustabilizowanie po przejściu challenge'a

    // 2) Pobranie każdego fragmentu fetch-em w kontekście strony (z cookie).
    for (const source of SOURCES) {
      const url = `${BASE}/${encodeURIComponent(identifier)}/${source}`;
      const r = await page
        .evaluate(async (u) => {
          try {
            const resp = await fetch(u, { headers: { Accept: 'text/html' } });
            return { status: resp.status, html: resp.ok ? await resp.text() : null };
          } catch (e) {
            return { status: 0, html: null, error: String(e) };
          }
        }, url)
        .catch((e) => ({ status: 0, html: null, error: String(e) }));
      results[source] = r;
      await sleep(REQUEST_DELAY_MS);
    }
  } finally {
    await page.close().catch(() => {});
  }
  return results;
}

/**
 * Pobiera i parsuje wszystkie źródła dla jednego gracza.
 * Zwraca: { input, nick, steamid64, sources: {...}, missing: [...] }
 */
export async function fetchPlayer(identifier) {
  const id = identifier.trim();
  const cacheKey = `player:${id.toLowerCase()}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const fragments = await fetchFragmentsViaBrowser(id);
  const sources = {};
  const missing = [];

  for (const source of SOURCES) {
    const frag = fragments[source];
    if (!frag || frag.html == null) {
      missing.push(source);
      sources[source] = { source, empty: true, error: 'brak odpowiedzi' };
    } else {
      sources[source] = parseFragment(source, frag.html);
      if (sources[source].empty) missing.push(source);
    }
  }

  const nick =
    sources.faceit?.nick ||
    sources.steam?.nick ||
    sources.leetify?.nick ||
    sources.csstatsgg?.nick ||
    id;
  const steamid64 = sources.steam?.steamid64 || null;

  const player = { input: id, nick, steamid64, sources, missing };
  // Cache'uj tylko, gdy cokolwiek się udało pobrać.
  if (missing.length < SOURCES.length) await cacheSet(cacheKey, player);
  return player;
}

/** Pobiera cały skład (do 5 graczy) sekwencyjnie. */
export async function fetchTeam(identifiers) {
  const players = [];
  for (const id of identifiers) {
    if (!id || !id.trim()) continue;
    players.push(await fetchPlayer(id));
  }
  return players;
}

export { SOURCES };
