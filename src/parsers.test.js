// Offline test parserów na zapisanych fragmentach csst.at (test/fixtures/).
// Nie wymaga sieci ani klucza API. Uruchom: npm run test:parsers

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFragment } from './parsers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fx = (name) =>
  readFileSync(path.join(__dirname, '..', 'test', 'fixtures', name), 'utf8');

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}`);
  }
}

console.log('STEAM');
const steam = parseFragment('steam', fx('frag_steam.html'));
check('steamid64 wykryty', steam.steamid64 === '76561198074762801');
check('nick wykryty', !!steam.nick);
check('statystyki niepuste', Object.keys(steam.stats).length > 0);
check('Playtime obecny', !!steam.stats['Playtime']);
check('tabela broni sparsowana', steam.weapons.length > 0 && !!steam.weapons[0].kills);

console.log('FACEIT (zakładka CS2)');
const faceit = parseFragment('faceit', fx('frag_faceit.html'));
check('ELO obecne', !!faceit.stats['ELO']);
check('wybrano CS2 (ELO=1440)', faceit.stats['ELO'].startsWith('1440'));
check('KD obecne', !!faceit.stats['KD']);
check('forma Recent niepusta', faceit.recent.length > 0);

console.log('LEETIFY');
const leetify = parseFragment('leetify', fx('frag_leetify.html'));
check('Aim obecny', !!leetify.stats['Aim']);
check('Preaim obecny', !!leetify.stats['Preaim']);
check('rangi map wykryte', leetify.maps.length > 0);

console.log('CSSTATS.GG');
const css = parseFragment('csstatsgg', fx('frag_csstatsgg.html'));
check('Rating obecny', !!css.stats['Rating']);
check('Premier wykryty', !!css.premier && /^\d+$/.test(css.premier));
check('rangi map wykryte', css.maps.length > 0);

console.log('SCOPE.GG');
const scope = parseFragment('scopegg', fx('frag_scopegg.html'));
check('statystyki niepuste', Object.keys(scope.stats).length > 0);

console.log(`\nWynik: ${passed} OK, ${failed} błędów`);
process.exit(failed ? 1 : 0);
