// Budowa raportu HTML i konwersja do PDF (Puppeteer).
// Raport: okładka + przegląd drużyny + rekomendacje map + karty graczy
// (statystyki ze źródeł) + plan na mecz.

import { getBrowser } from './browser.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const list = (arr, cls = '') =>
  Array.isArray(arr) && arr.length
    ? `<ul class="${cls}">${arr.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
    : '<p class="muted">brak danych</p>';

/** Renderuje tabelę kluczowych statystyk ze wszystkich źródeł gracza. */
function renderStatsTable(player) {
  const blocks = [];
  for (const [src, data] of Object.entries(player.sources)) {
    if (!data || data.empty || !data.stats || !Object.keys(data.stats).length) {
      blocks.push(
        `<div class="src"><h4>${esc(src)}</h4><p class="muted">brak danych</p></div>`,
      );
      continue;
    }
    const rows = Object.entries(data.stats)
      .map(
        ([k, v]) =>
          `<tr><td class="k">${esc(k)}</td><td class="v">${esc(v)}</td></tr>`,
      )
      .join('');
    let extra = '';
    if (data.premier) extra += `<p class="extra">Premier: <b>${esc(data.premier)}</b></p>`;
    if (data.recent && data.recent.length)
      extra += `<p class="extra">Forma: ${data.recent
        .map((r) => `<span class="form form-${r}">${r}</span>`)
        .join('')}</p>`;
    if (data.maps && data.maps.length)
      extra += `<p class="extra">Mapy: ${data.maps
        .map((m) => `${esc(m.map)}${m.rank != null ? `(${m.rank})` : ''}`)
        .join(', ')}</p>`;
    blocks.push(
      `<div class="src"><h4>${esc(src)}</h4><table>${rows}</table>${extra}</div>`,
    );
  }
  return `<div class="sources">${blocks.join('')}</div>`;
}

/** Karta pojedynczego gracza: dane + analiza taktyczna z AI. */
function renderPlayerCard(player, tactic) {
  const threat = tactic?.threat_level || '—';
  const role = tactic?.role || 'Flex';
  return `
  <section class="player">
    <div class="player-head">
      <div>
        <h3>${esc(player.nick)}</h3>
        <p class="sub">
          <span class="role-badge role-${esc(role)}">${esc(role)}</span>
          zagrożenie: <span class="threat threat-${esc(threat)}">${esc(threat)}</span>
        </p>
        ${tactic?.role_reason ? `<p class="muted small">Rola w drużynie: ${esc(tactic.role_reason)}</p>` : ''}
        ${player.steamid64 ? `<p class="muted small">SteamID64: ${esc(player.steamid64)}</p>` : ''}
      </div>
    </div>
    ${tactic?.profile ? `<p class="profile">${esc(tactic.profile)}</p>` : ''}
    <div class="counter">
      <h4>Jak grać przeciw</h4>
      ${list(tactic?.how_to_counter)}
    </div>
    ${renderStatsTable(player)}
  </section>`;
}

function renderMapRecs(recs) {
  if (!Array.isArray(recs) || !recs.length)
    return '<p class="muted">brak rekomendacji</p>';
  return `<table class="maps">
    <tr><th>Mapa</th><th>Decyzja</th><th>Uzasadnienie</th></tr>
    ${recs
      .map(
        (r) =>
          `<tr><td>${esc(r.map)}</td><td><span class="act act-${esc(
            r.action,
          )}">${esc(r.action)}</span></td><td>${esc(r.reason)}</td></tr>`,
      )
      .join('')}
  </table>`;
}

/** Składa pełny dokument HTML raportu. */
export function renderReportHtml(team, tactics) {
  const date = new Date().toLocaleDateString('pl-PL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const ts = team.team_summary || tactics.team_summary || {};
  const tacticByName = new Map(
    (tactics.players || []).map((p) => [p.name, p]),
  );
  const playerCards = team.players
    .map((p) => {
      // dopasuj taktykę po nicku (najlepsze dopasowanie po zawartości)
      const tactic =
        tacticByName.get(p.nick) ||
        (tactics.players || []).find(
          (t) => t.name && p.nick && t.name.toLowerCase().includes(p.nick.toLowerCase()),
        ) ||
        null;
      return renderPlayerCard(p, tactic);
    })
    .join('');

  return `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><title>Raport: ${esc(team.opponentName)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Segoe UI, Roboto, Arial, sans-serif; color: #1a1a1a; margin: 0; font-size: 12px; }
  .cover { background: linear-gradient(135deg,#0f172a,#1e293b); color:#fff; padding: 60px 48px; }
  .cover h1 { font-size: 30px; margin: 0 0 6px; }
  .cover .opp { font-size: 22px; color:#fbbf24; font-weight: 700; }
  .cover .meta { margin-top: 20px; color:#cbd5e1; font-size: 13px; }
  .page { padding: 28px 40px; }
  h2 { font-size: 18px; border-bottom: 2px solid #0f172a; padding-bottom: 4px; margin-top: 28px; }
  h3 { font-size: 16px; margin: 0; }
  h4 { font-size: 12px; text-transform: uppercase; color:#475569; margin: 12px 0 4px; letter-spacing:.04em; }
  ul { margin: 4px 0; padding-left: 18px; }
  li { margin: 2px 0; }
  .muted { color:#94a3b8; font-style: italic; }
  .small { font-size: 10px; }
  .cols { display:flex; gap: 24px; }
  .cols > div { flex:1; }
  .player { border:1px solid #e2e8f0; border-radius:8px; padding:14px 16px; margin: 14px 0; page-break-inside: avoid; }
  .player-head { display:flex; justify-content: space-between; align-items:flex-start; }
  .sub { margin: 2px 0; color:#334155; }
  .profile { background:#f1f5f9; padding:8px 10px; border-radius:6px; margin: 8px 0; }
  .threat { font-weight:700; text-transform:capitalize; }
  .threat-wysoki { color:#dc2626; } .threat-średni { color:#d97706; } .threat-niski { color:#16a34a; }
  .role-badge { display:inline-block; font-weight:700; font-size:11px; text-transform:uppercase;
    letter-spacing:.04em; padding:2px 8px; border-radius:5px; color:#fff; margin-right:8px; background:#475569; }
  .role-IGL { background:#7c3aed; } .role-Entry { background:#dc2626; } .role-AWP { background:#0891b2; }
  .role-Lurker { background:#ca8a04; } .role-Support { background:#16a34a; } .role-Anchor { background:#2563eb; }
  .role-Flex { background:#64748b; }
  .sources { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
  .src { flex:1 1 30%; min-width: 150px; border:1px solid #eef2f7; border-radius:6px; padding:8px; background:#fafcff; }
  .src h4 { margin:0 0 6px; color:#0f172a; }
  .src table { width:100%; border-collapse: collapse; }
  .src td { padding:1px 0; vertical-align:top; }
  .src td.k { color:#64748b; padding-right:6px; white-space:nowrap; }
  .src td.v { color:#0f172a; font-weight:600; text-align:right; }
  .extra { margin:6px 0 0; font-size:11px; }
  .form { display:inline-block; width:14px; text-align:center; font-weight:700; border-radius:3px; margin-right:2px; color:#fff; }
  .form-W { background:#16a34a; } .form-D { background:#d97706; } .form-L { background:#dc2626; }
  table.maps { width:100%; border-collapse: collapse; margin-top:8px; }
  table.maps th, table.maps td { border:1px solid #e2e8f0; padding:6px 8px; text-align:left; }
  table.maps th { background:#0f172a; color:#fff; }
  .act { font-weight:700; text-transform:uppercase; font-size:10px; padding:2px 6px; border-radius:4px; color:#fff; }
  .act-pick { background:#16a34a; } .act-ban { background:#dc2626; } .act-neutral { background:#64748b; }
  .gameplan li { margin:4px 0; }
  .note { background:#fffbeb; border:1px solid #fde68a; padding:8px 10px; border-radius:6px; font-size:11px; margin-top:10px; }
</style></head>
<body>
  <div class="cover">
    <h1>Raport zwiadowczy — CS2</h1>
    <div class="opp">${esc(team.opponentName)}</div>
    <div class="meta">
      Przygotował: trener · ${esc(date)}<br/>
      Zawodników w raporcie: ${team.players.length}
      ${team.context?.matchFormat ? ` · Format: ${esc(team.context.matchFormat)}` : ''}
    </div>
  </div>

  <div class="page">
    <h2>Przegląd drużyny</h2>
    <p>${esc(ts.overview)}</p>
    ${ts.playstyle ? `<p><b>Styl gry:</b> ${esc(ts.playstyle)}</p>` : ''}
    <div class="cols">
      <div><h4>Mocne strony</h4>${list(ts.strengths)}</div>
      <div><h4>Słabe strony</h4>${list(ts.weaknesses)}</div>
    </div>

    <h2>Rekomendacje map (veto)</h2>
    ${renderMapRecs(tactics.map_recommendations)}

    <h2>Plan na mecz</h2>
    ${list(tactics.overall_gameplan, 'gameplan')}

    <h2>Zawodnicy</h2>
    ${playerCards}

    <p class="note">Dane pochodzą z agregatora csst.at (Steam, Faceit, Leetify,
    csstats.gg, scope.gg) i mogą być niepełne, jeśli profil gracza jest prywatny.
    Analiza taktyczna wygenerowana przez AI — traktuj jako wsparcie decyzji trenera.</p>
  </div>
</body></html>`;
}

/** Renderuje HTML do PDF (Buffer) za pomocą współdzielonej przeglądarki. */
export async function htmlToPdf(html) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0', bottom: '16mm', left: '0', right: '0' },
    });
    return Buffer.from(pdf); // Express.res.send oczekuje Buffer, nie Uint8Array
  } finally {
    await page.close().catch(() => {});
  }
}

/** Pełny pipeline: dane + taktyki -> PDF Buffer. */
export async function buildPdf(team, tactics) {
  const html = renderReportHtml(team, tactics);
  return htmlToPdf(html);
}
