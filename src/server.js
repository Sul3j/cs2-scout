// Serwer webowy: logowanie + formularz + endpoint generowania raportu PDF.

import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchTeam } from './csstat.js';
import { generateTactics, MODEL } from './tactics.js';
import { buildPdf } from './report.js';
import { checkCredentials, authConfigured, getSessionSecret } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const app = express();
const PORT = Number(process.env.PORT || 3000);
const COOKIE_SECURE = String(process.env.COOKIE_SECURE || '') === 'true';

if (process.env.TRUST_PROXY) app.set('trust proxy', 1); // za reverse proxy (HTTPS)
app.use(express.json());
app.use(
  session({
    secret: getSessionSecret(),
    name: 'cs2scout.sid',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: COOKIE_SECURE, // ustaw COOKIE_SECURE=true gdy serwujesz przez HTTPS
      maxAge: 1000 * 60 * 60 * 12, // 12h
    },
  }),
);

const safeFile = (s) =>
  String(s || 'raport')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9-_]+/g, '_')
    .slice(0, 60) || 'raport';

// --- Trasy publiczne (bez logowania) ---
app.get('/healthz', (_req, res) =>
  res.json({ ok: true, model: MODEL, auth: authConfigured() }),
);
app.get('/style.css', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'style.css')));
app.get('/login', (req, res) => {
  if (req.session.authed) return res.redirect('/');
  res.sendFile(path.join(PUBLIC_DIR, 'login.html'));
});
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (checkCredentials(username, password)) {
    req.session.authed = true;
    req.session.user = username;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'Błędny login lub hasło.' });
});
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// --- Bramka autoryzacji: wszystko poniżej wymaga zalogowania ---
app.use((req, res, next) => {
  if (req.session.authed) return next();
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Wymagane logowanie.' });
  }
  res.redirect('/login');
});

// --- Trasy chronione ---
app.use(express.static(PUBLIC_DIR));

app.post('/api/report', async (req, res) => {
  try {
    const { opponentName, players = [], context = {} } = req.body || {};
    const ids = (Array.isArray(players) ? players : [])
      .map((p) => (p || '').trim())
      .filter(Boolean);

    if (!ids.length) {
      return res
        .status(400)
        .json({ error: 'Podaj co najmniej jeden identyfikator gracza (vanity/SteamID).' });
    }
    if (ids.length > 5) {
      return res.status(400).json({ error: 'Maksymalnie 5 graczy na raport.' });
    }

    const fetched = await fetchTeam(ids);
    const team = {
      opponentName: (opponentName || 'Przeciwna drużyna').trim(),
      context,
      players: fetched,
    };
    const tactics = await generateTactics(team, context);
    const pdf = await buildPdf(team, tactics);

    const filename = `raport_${safeFile(team.opponentName)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdf);
  } catch (err) {
    console.error('Błąd generowania raportu:', err);
    res
      .status(500)
      .json({ error: err.message || 'Nieoczekiwany błąd podczas generowania raportu.' });
  }
});

app.listen(PORT, () => {
  console.log(`CS2 Scout działa na http://localhost:${PORT} (model: ${MODEL})`);
  if (!authConfigured()) {
    console.warn(
      'UWAGA: brak AUTH_PASSWORD — logowanie zablokowane (nikt się nie zaloguje). ' +
        'Ustaw AUTH_USERNAME/AUTH_PASSWORD w .env.',
    );
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('UWAGA: brak ANTHROPIC_API_KEY — generowanie taktyk nie zadziała.');
  }
});
