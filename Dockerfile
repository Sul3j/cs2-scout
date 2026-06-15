# CS2 Scout — obraz produkcyjny z Chromium dla Puppeteer.
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PUPPETEER_CACHE_DIR=/app/.puppeteer

# Zależności systemowe wymagane przez Chromium (Puppeteer).
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-liberation fonts-noto-color-emoji \
    libasound2 libatk-bridge2.0-0 libatk1.0-0 libc6 libcairo2 libcups2 \
    libdbus-1-3 libexpat1 libfontconfig1 libgbm1 libglib2.0-0 libgtk-3-0 \
    libnspr4 libnss3 libpango-1.0-0 libx11-6 libxcb1 libxcomposite1 \
    libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2 wget \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json* ./
# Instalacja zależności + pobranie Chromium do PUPPETEER_CACHE_DIR
RUN npm install --omit=dev && npx puppeteer browsers install chrome

COPY . .

EXPOSE 3000
CMD ["node", "src/server.js"]
