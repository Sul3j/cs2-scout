// Prosty cache plikowy z TTL — żeby nie obciążać csst.at przy powtórnych raportach.
// Klucz -> plik JSON w katalogu .cache. Wpisy starsze niż TTL są ignorowane.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, '..', '.cache');
const TTL_MS = Number(process.env.CACHE_TTL_HOURS || 6) * 60 * 60 * 1000;

function keyToFile(key) {
  const hash = createHash('sha1').update(key).digest('hex');
  return path.join(CACHE_DIR, `${hash}.json`);
}

export async function cacheGet(key) {
  if (TTL_MS <= 0) return null;
  try {
    const raw = await readFile(keyToFile(key), 'utf8');
    const { ts, value } = JSON.parse(raw);
    if (Date.now() - ts > TTL_MS) return null;
    return value;
  } catch {
    return null;
  }
}

export async function cacheSet(key, value) {
  if (TTL_MS <= 0) return;
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(keyToFile(key), JSON.stringify({ ts: Date.now(), value }), 'utf8');
  } catch {
    // cache jest opcjonalny — błąd zapisu ignorujemy
  }
}
