// Prosta autoryzacja: jedno konto, dane z ENV, sesja w ciasteczku.
// Porównanie loginu i hasła w stałym czasie (ochrona przed timing-attack).

import { timingSafeEqual, randomBytes } from 'node:crypto';

const AUTH_USERNAME = process.env.AUTH_USERNAME || 'admin';
const AUTH_PASSWORD = process.env.AUTH_PASSWORD || '';

/** Stałoczasowe porównanie dwóch ciągów. */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) {
    // wyrównaj długość, by nie zdradzać jej czasem porównania
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

/** Sprawdza poświadczenia logowania. */
export function checkCredentials(username, password) {
  if (!AUTH_PASSWORD) return false; // brak skonfigurowanego hasła = logowanie zablokowane
  const okUser = safeEqual(username || '', AUTH_USERNAME);
  const okPass = safeEqual(password || '', AUTH_PASSWORD);
  return okUser && okPass;
}

/** Czy autoryzacja jest skonfigurowana (jest hasło). */
export const authConfigured = () => Boolean(AUTH_PASSWORD);

/** Sekret sesji: z ENV lub losowy na czas życia procesu (z ostrzeżeniem). */
export function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  console.warn(
    'UWAGA: brak SESSION_SECRET — używam losowego (sesje wygasną po restarcie). ' +
      'Ustaw SESSION_SECRET w .env na produkcji.',
  );
  return randomBytes(32).toString('hex');
}

export { AUTH_USERNAME };
