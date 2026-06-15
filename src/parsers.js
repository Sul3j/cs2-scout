// Parsowanie fragmentów HTML z csst.at na ustrukturyzowany JSON.
//
// csst.at renderuje każdą statystykę w powtarzalnym wzorcu:
//   <div> <p class="text-xs uppercase">ETYKIETA</p> <p|span ...>WARTOŚĆ</p> </div>
// Dzięki temu większość danych pobieramy generycznym ekstraktorem label->value.
// Dodatkowo wyłuskujemy: steamid64, nick, tabelę broni (steam) i rangi map.
//
// Parser jest odporny na braki: jeśli źródło zwróci pusty/zmieniony fragment,
// zwracamy to, co się udało, a brakujące pola pozostają null/puste.

import { load } from 'cheerio';

/** Czyści tekst: usuwa nadmiarowe białe znaki i encje. */
function clean(text) {
  return (text || '')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generyczny ekstraktor par etykieta->wartość w obrębie zakresu $scope.
 * Dla każdego <p class="text-xs"> bierze tekst rodzica i odejmuje etykietę.
 * Pomija pola, które są jeszcze w trakcie ładowania (spinner htmx).
 */
function extractLabelValues($, scope) {
  const out = {};
  $(scope)
    .find('p.text-xs')
    .each((_, el) => {
      const $label = $(el);
      const label = clean($label.text());
      if (!label) return;
      const $container = $label.parent();
      if ($container.find('.loading').length) return; // wartość jeszcze się ładuje
      let value = clean($container.text());
      // odetnij etykietę z początku tekstu kontenera
      if (value.startsWith(label)) value = clean(value.slice(label.length));
      if (value) out[label] = value;
    });
  return out;
}

/** Pierwszy "duży" nick (link w nagłówku karty źródła). */
function extractNick($, scope) {
  const candidates = $(scope).find('p.text-xl a, a.text-xl, p.text-xl');
  for (const el of candidates.toArray()) {
    const t = clean($(el).text());
    if (t) return t;
  }
  return null;
}

/** STEAM: steamid64, friendcode, czas gry, broń + celność. */
export function parseSteam(html) {
  const $ = load(html);
  const scope = $('.steam').first();
  const stats = extractLabelValues($, scope.length ? scope : $.root());
  const steamid64 =
    clean($('.steamid64 p.text-white').first().text()) ||
    (html.match(/7656119\d{10}/) || [])[0] ||
    null;

  // Tabela broni: wiersze Weapon (ikony), Kills, Accuracy
  const weapons = [];
  const $table = $('table').first();
  if ($table.length) {
    const rows = {};
    $table.find('tr').each((_, tr) => {
      const head = clean($(tr).find('th').first().text()).toLowerCase();
      const cells = $(tr)
        .find('td')
        .toArray()
        .map((td) => {
          const span = $(td).find('span').first();
          const img = $(td).find('img').first();
          return clean(span.text()) || clean(img.attr('alt')) || null;
        });
      if (head) rows[head] = cells;
    });
    const names = (rows['weapon'] || []).map((_, i) => i);
    const kills = rows['kills'] || [];
    const acc = rows['accuracy'] || [];
    // ikony broni mają puste alt -> użyj kolejności; dane liczbowe są kluczowe
    const count = Math.max(kills.length, acc.length);
    for (let i = 0; i < count; i++) {
      weapons.push({ kills: kills[i] || null, accuracy: acc[i] || null });
    }
  }

  return {
    source: 'steam',
    nick: extractNick($, scope.length ? scope : $.root()),
    steamid64,
    stats,
    weapons,
  };
}

/** FACEIT: preferuje zakładkę CS2 (atrybut checked), w razie braku ostatnią. */
export function parseFaceit(html) {
  const $ = load(html);
  const root = $('.faceit').first();
  // Znajdź panel cs2: input[checked] -> następny div[role=tabpanel]
  let $panel = null;
  const $checked = $('input[checked]').first();
  if ($checked.length) {
    const next = $checked.nextAll('div[role="tabpanel"]').first();
    if (next.length) $panel = next;
  }
  if (!$panel || !$panel.length) {
    $panel = $('div[role="tabpanel"]').last();
  }
  const scope = $panel && $panel.length ? $panel : root.length ? root : $.root();
  const stats = extractLabelValues($, scope);

  // Ostatnie wyniki (W/D/L) z sekcji "Recent"
  const recent = [];
  $(scope)
    .find('span')
    .each((_, el) => {
      const cls = $(el).attr('class') || '';
      const t = clean($(el).text());
      if (/text-green/.test(cls) && t === 'W') recent.push('W');
      else if (/text-yellow/.test(cls) && t === 'D') recent.push('D');
      else if (/text-red/.test(cls) && t === 'L') recent.push('L');
    });

  return {
    source: 'faceit',
    nick: extractNick($, root.length ? root : $.root()),
    stats,
    recent,
  };
}

/** LEETIFY: aim/utility/clutch/preaim + rangi map (z ikon). */
export function parseLeetify(html) {
  const $ = load(html);
  const scope = $('.leetify').first();
  const stats = extractLabelValues($, scope.length ? scope : $.root());
  const maps = extractMapRanks($);
  return {
    source: 'leetify',
    nick: extractNick($, scope.length ? scope : $.root()),
    stats,
    maps,
  };
}

/** CSSTATS.GG: rating/KPR/ADR + ranga Premier + rangi map. */
export function parseCsstatsgg(html) {
  const $ = load(html);
  const scope = $('.csstatsgg').first();
  const stats = extractLabelValues($, scope.length ? scope : $.root());
  const maps = extractMapRanks($);
  // Premier rating: "cs2rating" z połączonych spanów (np. 15 ,986 -> 15986)
  let premier = null;
  const $rating = $('.cs2rating').first();
  if ($rating.length) {
    const num = clean($rating.text()).replace(/[^\d]/g, '');
    if (num) premier = num;
  }
  return {
    source: 'csstatsgg',
    nick: extractNick($, scope.length ? scope : $.root()),
    stats,
    premier,
    maps,
  };
}

/** SCOPE.GG: utility usage, accuracy, ogólne. */
export function parseScopegg(html) {
  const $ = load(html);
  const scope = $('.scopegg').first();
  const stats = extractLabelValues($, scope.length ? scope : $.root());
  return {
    source: 'scopegg',
    nick: extractNick($, scope.length ? scope : $.root()),
    stats,
  };
}

/**
 * Wyłuskuje rangi per-mapa z sekcji rankingowych:
 * <img map_icon ... title="de_nuke"> sąsiaduje z <img skillgroupN.svg>.
 */
function extractMapRanks($) {
  const maps = [];
  $('img[src*="map_icon"]').each((_, el) => {
    const $img = $(el);
    const map = clean($img.attr('title') || $img.attr('alt') || '');
    if (!map || !/^de_/.test(map)) return;
    // znajdź najbliższą ikonę skillgroup po tym elemencie
    const $sg = $img.nextAll('img[src*="skillgroup"]').first();
    let rank = null;
    if ($sg.length) {
      const m = ($sg.attr('src') || '').match(/skillgroup(\d+)/);
      if (m) rank = Number(m[1]);
    }
    maps.push({ map: map.replace(/^de_/, ''), rank });
  });
  return maps;
}

const PARSERS = {
  steam: parseSteam,
  faceit: parseFaceit,
  leetify: parseLeetify,
  csstatsgg: parseCsstatsgg,
  scopegg: parseScopegg,
};

/** Parsuje pojedynczy fragment danego źródła; zwraca obiekt z flagą błędu. */
export function parseFragment(source, html) {
  const fn = PARSERS[source];
  if (!fn) return { source, error: 'nieznane źródło' };
  try {
    const parsed = fn(html);
    const hasData =
      (parsed.stats && Object.keys(parsed.stats).length > 0) ||
      parsed.steamid64;
    return { ...parsed, empty: !hasData };
  } catch (err) {
    return { source, error: err.message, empty: true };
  }
}
