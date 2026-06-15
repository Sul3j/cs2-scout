// Współdzielona instancja headless Chrome (Puppeteer).
// Używana zarówno do scrapingu csst.at (Cloudflare wymaga prawdziwej
// przeglądarki), jak i do renderowania PDF. Jedna instancja na proces.

import puppeteer from 'puppeteer';

let browserPromise = null;

export async function getBrowser() {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
      ],
    });
    // jeśli launch się nie powiedzie, pozwól na ponowną próbę
    browserPromise.catch(() => {
      browserPromise = null;
    });
  }
  return browserPromise;
}

export async function closeBrowser() {
  if (browserPromise) {
    try {
      const b = await browserPromise;
      await b.close();
    } catch {
      /* ignore */
    }
    browserPromise = null;
  }
}
