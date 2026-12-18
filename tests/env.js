/* Ambiente dos testes: sem caminhos fixos de uma máquina só.
   CHROME_PATH  — executável do Chrome/Chromium/Edge (padrão: procura nos lugares comuns)
   MONACO_LOCAL — pasta "min" do pacote monaco-editor@0.52.2 para rodar sem rede
                  (opcional; sem ela o Monaco vem do CDN normalmente) */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const CHROME_PATH = CANDIDATES.find(p => { try { return fs.existsSync(p); } catch (e) { return false; } });
if (!CHROME_PATH) { console.error('Chrome não encontrado: defina CHROME_PATH.'); process.exit(2); }

const MONACO_LOCAL = process.env.MONACO_LOCAL || path.join(__dirname, '..', 'node_modules', 'monaco-editor', 'min');

module.exports = { puppeteer, CHROME_PATH, MONACO_LOCAL };
