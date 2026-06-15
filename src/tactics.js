// Generowanie analizy taktycznej przez Claude API (Anthropic SDK).
//
// csst.at dostarcza tylko surowe statystyki — taktyki tworzy Claude na ich
// podstawie. Statyczny "framework taktyczny" trzymamy w system promcie z
// prompt cachingiem (cache_control: ephemeral), a zmienne dane drużyny
// przekazujemy w wiadomości użytkownika. Wynik wymuszamy jako JSON przez
// output_config.format (structured outputs).

import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.MODEL || 'claude-opus-4-8';

// Statyczny prefiks systemowy — identyczny między raportami => cache hit.
const SYSTEM_FRAMEWORK = `Jesteś doświadczonym analitykiem i trenerem taktycznym Counter-Strike 2 (CS2).
Twoim zadaniem jest przygotować zwięzłą, konkretną analizę przeciwnej drużyny
na podstawie surowych statystyk graczy zebranych z agregatora csst.at
(źródła: Steam, Faceit, Leetify, csstats.gg, scope.gg).

Zasady:
- Odpowiadasz WYŁĄCZNIE po polsku, językiem zrozumiałym dla zawodników.
- Opierasz się tylko na dostarczonych danych. Jeśli danych brakuje, jawnie to
  zaznaczasz i nie zmyślasz liczb.
- Taktyki muszą być konkretne i wykonalne (np. "wymuszaj pojedynki na bliski
  dystans przeciw graczowi z niskim HS% i wysokim preaim", "banuj mapę X, gdzie
  cały skład ma wysokie rangi", "graczowi-AWP odcinaj długie linie smoke'ami").

Interpretacja metryk:
- HS% — celność w głowę; niski HS% sugeruje grę na spray/wymianę.
- KD, ADR, Rating, KPR — ogólna skuteczność fragowa i wpływ na rundę.
- Leetify: Aim, Utility, Position, Clutch, Opening, Preaim (kąt celowania, niższy
  = lepszy mechanicznie), Time to DMG (czas reakcji).
- ELO/ranga Faceit, Premier (csstats.gg), rangi per-mapa — poziom i mocne mapy.
- Utility (smoke/flash/HE), Opening duels — styl: entry, support, lurk, AWP.
- Ostatnia forma (Recent W/D/L) — aktualna dyspozycja.

Na podstawie metryk przypisz każdemu graczowi DOKŁADNIE JEDNĄ standaryzowaną
rolę drużynową z listy:
- "IGL" — lider/strateg (często niższe statystyki fragowe, stabilna gra, anchor).
- "Entry" — entry fragger, otwiera rundy (wysokie Opening, dużo pierwszych pojedynków).
- "AWP" — główny snajper (dużo zabójstw z AWP w statystykach broni).
- "Lurker" — gra solo z dala od drużyny, łapie rotacje, dużo clutchy.
- "Support" — gra pod kolegów, wysoki Utility (smoke/flash), mniej fragów.
- "Anchor" — defensywny gracz trzymający bombsite.
- "Flex" — uniwersalny/hybrydowy, gdy danych brak lub gracz łączy role.
Dobierz rolę na podstawie: Opening/Entry (Leetify), użycia utility (Utility, smoke,
flash), broni (AWP w tabeli broni), clutchy i ogólnego profilu. Jeśli nie da się
jednoznacznie określić, użyj "Flex". Dodatkowo nadaj poziom zagrożenia.
Rekomendacje map opieraj na rangach per-mapa całego składu (pick = nasza
przewaga, ban = ich mocna mapa).`;

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    team_summary: {
      type: 'object',
      additionalProperties: false,
      properties: {
        overview: { type: 'string' },
        playstyle: { type: 'string' },
        strengths: { type: 'array', items: { type: 'string' } },
        weaknesses: { type: 'array', items: { type: 'string' } },
      },
      required: ['overview', 'playstyle', 'strengths', 'weaknesses'],
    },
    map_recommendations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          map: { type: 'string' },
          action: { type: 'string', enum: ['pick', 'ban', 'neutral'] },
          reason: { type: 'string' },
        },
        required: ['map', 'action', 'reason'],
      },
    },
    players: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string' },
          role: {
            type: 'string',
            enum: ['IGL', 'Entry', 'AWP', 'Lurker', 'Support', 'Anchor', 'Flex'],
          },
          role_reason: { type: 'string' },
          threat_level: { type: 'string', enum: ['niski', 'średni', 'wysoki'] },
          profile: { type: 'string' },
          how_to_counter: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'name',
          'role',
          'role_reason',
          'threat_level',
          'profile',
          'how_to_counter',
        ],
      },
    },
    overall_gameplan: { type: 'array', items: { type: 'string' } },
  },
  required: ['team_summary', 'map_recommendations', 'players', 'overall_gameplan'],
};

/** Buduje zwięzły, czytelny dla modelu opis danych drużyny. */
function buildTeamPayload(team, context) {
  const players = team.players.map((p) => ({
    nick: p.nick,
    steamid64: p.steamid64,
    brak_danych_ze: p.missing,
    dane: Object.fromEntries(
      Object.entries(p.sources).map(([src, v]) => [
        src,
        {
          stats: v.stats || {},
          ...(v.recent ? { recent: v.recent } : {}),
          ...(v.premier ? { premier: v.premier } : {}),
          ...(v.maps && v.maps.length ? { maps: v.maps } : {}),
          ...(v.weapons && v.weapons.length ? { weapons: v.weapons } : {}),
        },
      ]),
    ),
  }));
  return {
    przeciwnik: team.opponentName || 'Nieznana drużyna',
    kontekst_meczu: context || {},
    zawodnicy: players,
  };
}

/**
 * Generuje analizę taktyczną. Zwraca obiekt zgodny z OUTPUT_SCHEMA.
 * Wymaga ANTHROPIC_API_KEY w środowisku.
 */
export async function generateTactics(team, context = {}) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'Brak ANTHROPIC_API_KEY — ustaw klucz API Anthropic w zmiennych środowiskowych (.env).',
    );
  }
  const client = new Anthropic();
  const payload = buildTeamPayload(team, context);

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
    },
    system: [
      {
        type: 'text',
        text: SYSTEM_FRAMEWORK,
        cache_control: { type: 'ephemeral' }, // cache statycznej części
      },
    ],
    messages: [
      {
        role: 'user',
        content:
          'Przygotuj analizę taktyczną przeciwnej drużyny na podstawie poniższych ' +
          'danych (JSON). Zwróć wynik zgodny z wymaganym schematem.\n\n' +
          JSON.stringify(payload, null, 2),
      },
    ],
  });

  const textBlock = response.content.find((b) => b.type === 'text');
  if (!textBlock) throw new Error('Model nie zwrócił treści analizy.');
  return JSON.parse(textBlock.text);
}

export { MODEL };
