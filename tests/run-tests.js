/* Playtest como usuário final — Nosso Code simulador v0.1
   Desktop 1280 + celular 390, Monaco real via CDN, pasta local com mock. */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const DIR = path.join(__dirname, '..');
const SHOTS = path.join(DIR, 'test-screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; failures.push(name + (detail ? ' — ' + detail : '')); console.log('  ✗ FALHOU:', name, detail); }
}
const MIME = {'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.ico':'image/x-icon','.md':'text/markdown'};
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${server.address().port}/nosso-code-simulador.html`;
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

/* A VM só sai pela proxy com senha, que o Chromium não aceita: interceptamos o CDN
   e servimos os MESMOS arquivos oficiais do Monaco baixados em /tmp. Só o transporte muda. */
async function interceptCdn(page) {
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    const m = u.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
    if (m) {
      const file = path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
      if (fs.existsSync(file)) {
        const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'application/javascript';
        return req.respond({ status: 200, contentType: type, headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(file) });
      }
    }
    req.continue().catch(() => {});
  });
}

  /* O service worker controla a página a partir da 2ª abertura e busca o Monaco
   por conta própria: interceptamos também as requisições dele (CDP Fetch),
   servindo os mesmos arquivos oficiais locais. Só o transporte muda. */
async function interceptServiceWorkerCdn(browser) {
  browser.on('targetcreated', async target => {
    if (target.type() !== 'service_worker') return;
    try {
      const session = await target.createCDPSession();
      await session.send('Fetch.enable', { patterns: [{ urlPattern: '*cdn.jsdelivr.net*' }] });
      session.on('Fetch.requestPaused', async e => {
        const m = e.request.url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
        const file = m && path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
        if (file && fs.existsSync(file)) {
          const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'application/javascript';
          await session.send('Fetch.fulfillRequest', {
            requestId: e.requestId, responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Access-Control-Allow-Origin', value: '*' }],
            body: fs.readFileSync(file).toString('base64'),
          }).catch(() => {});
        } else {
          await session.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {});
        }
      });
    } catch (err) { /* SW sem interceptação: Monaco vem do cache runtime */ }
  });
}

  await interceptServiceWorkerCdn(browser);
  const page = await browser.newPage();
  await interceptCdn(page);
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
  const shot = n => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitMonaco = () => page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  const suggestText = async () => {
    await page.waitForSelector('.suggest-widget.visible', { timeout: 10000 });
    await sleep(600);
    return page.evaluate(() => document.querySelector('.suggest-widget')?.innerText || '');
  };

  console.log('\n== DESKTOP 1280 ==');
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await waitMonaco();
  check('Monaco carregou (CDN)', true);
  check('tela inicial visível', await page.evaluate(() => !document.querySelector('#home').classList.contains('hidden')));
  await shot('01-desktop-inicio');
  await page.click('#homeContinue'); await sleep(700);
  check('editor com Monaco visível', await page.evaluate(() => !!document.querySelector('.monaco-editor')));
  check('workspace de exemplo com 7 arquivos (incl. Conta.cs)', await page.evaluate(() => window.__nossoCode.files.length) === 7);
  await shot('02-desktop-editor');

  // tema persiste
  await page.select('#themeSelect', 'emerald-pro'); await sleep(400);
  check('tema trocou a casca', await page.evaluate(() => document.documentElement.dataset.theme) === 'emerald-pro');
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(400);
  check('tema persiste após recarregar', await page.evaluate(() => document.documentElement.dataset.theme) === 'emerald-pro');
  await page.evaluate(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(500);
  await page.select('#themeSelect', 'dark-studio'); await sleep(300);

  // autocomplete JS de verdade
  await page.evaluate(() => window.__nossoCode.openFile('app.js')); await sleep(600);
  await page.click('.monaco-editor'); await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type('\ndocument.', { delay: 60 });
  const jsSug0 = await suggestText();
  check('autocomplete JS: document. abre IntelliSense', jsSug0.length > 20, jsSug0.slice(0, 80));
  await page.keyboard.type('queryS', { delay: 60 });
  const jsSug = await suggestText();
  check('autocomplete JS: document. sugere querySelector', /querySelector/.test(jsSug), jsSug.slice(0, 120));
  await shot('03-desktop-autocomplete-js');
  await page.keyboard.press('Escape');
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.press('z'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await sleep(800);

  // autocomplete C# leve
  await page.evaluate(() => window.__nossoCode.openFile('Program.cs')); await sleep(600);
  await page.click('.monaco-editor'); await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type('\nConsole.', { delay: 60 });
  const csSug = await suggestText();
  check('autocomplete C#: Console. sugere WriteLine', /WriteLine/.test(csSug), csSug.slice(0, 120));
  await shot('04-desktop-autocomplete-csharp');
  await page.keyboard.press('Escape');
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await sleep(800);

  // criar / renomear / excluir com desfazer
  await page.click('#btnNewFile'); await sleep(400);
  await page.evaluate(() => { document.querySelector('#modalInput').value = 'teste.txt'; });
  await page.click('#modalOk'); await sleep(600);
  check('criar arquivo', await page.evaluate(() => window.__nossoCode.files.some(f => f.path === 'teste.txt')));
  await page.click('#btnRename'); await sleep(400);
  await page.evaluate(() => { document.querySelector('#modalInput').value = 'renomeado.txt'; });
  await page.click('#modalOk'); await sleep(600);
  check('renomear arquivo', await page.evaluate(() => window.__nossoCode.files.some(f => f.path === 'renomeado.txt')));
  await page.click('#btnDelete'); await sleep(500);
  check('excluir arquivo', await page.evaluate(() => !window.__nossoCode.files.some(f => f.path === 'renomeado.txt')));
  await page.evaluate(() => { const b = [...document.querySelectorAll('#toast button')][0]; if (b) b.click(); });
  await sleep(500);
  check('desfazer exclusão', await page.evaluate(() => window.__nossoCode.files.some(f => f.path === 'renomeado.txt')));
  await page.evaluate(() => window.__nossoCode.openFile('renomeado.txt')); await sleep(300);
  await page.click('#btnDelete'); await sleep(800);

  // modelo jogo + prévia + console
  await page.evaluate(() => window.__nossoCode.showPanel('templates')); await sleep(400);
  await shot('05-desktop-modelos');
  await page.evaluate(() => { [...document.querySelectorAll('.tpl-card')].find(c => c.textContent.includes('Jogo')).click(); });
  await sleep(400); await page.click('#modalOk'); await sleep(700);
  check('modelo Jogo aplicado', await page.evaluate(() => window.__nossoCode.files.some(f => f.path === 'jogo.js')));
  await page.click('#btnPreviewTop'); await sleep(1200);
  const frame1 = page.frames().find(f => f !== page.mainFrame());
  check('prévia do jogo renderiza canvas', !!frame1 && await frame1.evaluate(() => !!document.querySelector('canvas')));
  if (frame1) {
    const box = await frame1.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.left + 180, y: r.top + 180 }; });
    const iframeBox = await (await page.$('#previewFrame')).boundingBox();
    await page.mouse.click(iframeBox.x + box.x, iframeBox.y + box.y); await sleep(700);
  }
  check('console captura log do jogo', await page.evaluate(() => document.querySelector('#consoleLog').innerText.includes('ponto!')));
  await shot('06-desktop-previa-jogo');

  // busca e navegação
  await page.evaluate(() => window.__nossoCode.showPanel('search')); await sleep(300);
  await page.type('#searchInput', 'desenhar'); await page.keyboard.press('Enter'); await sleep(600);
  const hits = await page.evaluate(() => document.querySelectorAll('.search-hit').length);
  check('busca encontra resultados', hits >= 2, 'hits=' + hits);
  await page.evaluate(() => document.querySelector('.search-hit').click()); await sleep(600);
  check('busca navega para o arquivo', await page.evaluate(() => window.__nossoCode.activePath) === 'jogo.js');

  // meu modelo: salvar, trocar, reusar
  await page.evaluate(() => window.__nossoCode.showPanel('templates')); await sleep(400);
  await page.evaluate(() => { [...document.querySelectorAll('.tpl-card')].find(c => c.textContent.includes('Salvar projeto atual')).click(); });
  await sleep(400);
  await page.evaluate(() => { document.querySelector('#modalInput').value = 'Meu jogo base'; });
  await page.click('#modalOk'); await sleep(600);
  check('meu modelo salvo e listado', await page.evaluate(() => document.querySelector('#tplList').innerText.includes('Meu jogo base')));
  await page.evaluate(() => { [...document.querySelectorAll('.tpl-card')].find(c => c.textContent.includes('Site simples')).click(); });
  await sleep(400); await page.click('#modalOk'); await sleep(700);
  check('modelo Site aplicado', await page.evaluate(() => window.__nossoCode.files.some(f => f.path === 'app.js')));
  await page.click('#btnPreviewTop'); await sleep(300); // fecha
  await page.click('#btnPreviewTop'); await sleep(1200); // abre de novo e roda
  check('console captura log do site', await page.evaluate(() => document.querySelector('#consoleLog').innerText.includes('site no ar')));
  const frame2 = page.frames().find(f => f !== page.mainFrame());
  check('prévia do site renderiza', !!frame2 && await frame2.evaluate(() => document.body.innerText.includes('Meu site')));
  await page.evaluate(() => window.__nossoCode.showPanel('templates')); await sleep(400);
  await page.evaluate(() => { [...document.querySelectorAll('.my-tpl .icon-btn')].find(b => b.textContent === 'Usar').click(); });
  await sleep(400); await page.click('#modalOk'); await sleep(700);
  check('meu modelo reusado', await page.evaluate(() => window.__nossoCode.files.some(f => f.path === 'jogo.js')));

  // recarregar restaura sem duplicar
  const before = await page.evaluate(() => window.__nossoCode.files.map(f => f.path));
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(500);
  const after = await page.evaluate(() => window.__nossoCode.files.map(f => f.path));
  check('recarregar restaura workspace sem duplicar', JSON.stringify(before) === JSON.stringify(after), before + ' vs ' + after);
  await page.evaluate(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(500);

  // pasta local com mock de handles
  await page.evaluate(() => {
    window.__writes = {};
    /* arquivo falso com estado: File de verdade, lastModified muda a cada gravação */
    const mkFile = (name, content) => {
      let data = content, mtime = 1000;
      return {
        kind: 'file', name,
        getFile: async () => new File([data], name, { lastModified: mtime }),
        createWritable: async () => ({
          write: async t => { data = t; window.__writes[name] = typeof t === 'string' ? t : new TextDecoder().decode(t); },
          close: async () => { mtime++; },
        }),
      };
    };
    const mkDir = (name, entries) => ({ kind: 'directory', name, values: async function* () { for (const e of entries) yield e; } });
    const fake = mkDir('meu-projeto', [
      mkFile('ola.txt', 'Olá da pasta real!'),
      mkDir('src', [mkFile('app.js', 'console.log("da pasta");')]),
      mkDir('node_modules', [mkFile('lixo.js', 'x')]),
      mkFile('foto.png', 'binario'),
    ]);
    Object.defineProperty(window, 'showDirectoryPicker', { value: async () => fake, configurable: true });
  });
  await page.click('#btnOpenFolder2'); await sleep(1200);
  check('pasta (mock) abre em modo pasta', await page.evaluate(() => window.__nossoCode.mode) === 'folder');
  check('pasta (mock) ignora node_modules e imagem', await page.evaluate(() =>
    window.__nossoCode.files.length === 2 && window.__nossoCode.files.some(f => f.path === 'src/app.js')));
  await page.evaluate(() => window.__nossoCode.openFile('ola.txt')); await sleep(500);
  await page.click('.monaco-editor');
  await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type(' Editado!', { delay: 30 }); await sleep(1500);
  check('pasta (mock) salva de volta no arquivo', await page.evaluate(() => (window.__writes['ola.txt'] || '').includes('Editado!')),
    await page.evaluate(() => JSON.stringify(window.__writes)));
  await shot('07-desktop-pasta-mock');

  console.log('\n== CELULAR 390 ==');
  const mobCtx = await browser.createBrowserContext();
  const mob = await mobCtx.newPage();
  await interceptCdn(mob);
  mob.on('console', m => { if (m.type() === 'error') consoleErrors.push('mobile: ' + m.text()); });
  mob.on('pageerror', e => consoleErrors.push('mobile pageerror: ' + e.message));
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mob.goto(URL, { waitUntil: 'domcontentloaded' });
  await mob.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  await sleep(500);
  await mob.screenshot({ path: path.join(SHOTS, '08-celular-inicio.png') });
  await mob.tap('#homeContinue'); await sleep(800);
  check('celular: barra inferior visível', await mob.evaluate(() => getComputedStyle(document.querySelector('#mobileNav')).display !== 'none'));
  check('celular: sem rolagem horizontal', await mob.evaluate(() => document.documentElement.scrollWidth <= 391),
    await mob.evaluate(() => 'scrollWidth=' + document.documentElement.scrollWidth));
  await mob.screenshot({ path: path.join(SHOTS, '09-celular-editor.png') });
  await mob.tap('#mobileNav button[data-view="files"]'); await sleep(600);
  check('celular: arquivos abre', await mob.evaluate(() => document.body.dataset.view) === 'files');
  await mob.screenshot({ path: path.join(SHOTS, '10-celular-arquivos.png') });
  await mob.tap('#mobileNav button[data-view="preview"]'); await sleep(1300);
  check('celular: prévia abre', await mob.evaluate(() => document.body.dataset.view) === 'preview');
  await mob.screenshot({ path: path.join(SHOTS, '11-celular-previa.png') });
  await mob.tap('#mobileNav button[data-view="more"]'); await sleep(500);
  await mob.screenshot({ path: path.join(SHOTS, '12-celular-mais.png') });

  console.log('\n== SEM showDirectoryPicker (celular/Firefox) ==');
  const fbCtx = await browser.createBrowserContext();
  const fb = await fbCtx.newPage();
  await interceptCdn(fb);
  await fb.evaluateOnNewDocument(() => {
    Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true });
  });
  await fb.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await fb.goto(URL, { waitUntil: 'domcontentloaded' });
  await fb.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  await sleep(400);
  check('fallback: dica honesta na tela inicial', await fb.evaluate(() =>
    document.querySelector('#homeFolderHint').textContent.includes('Chrome/Edge do PC')));
  await fb.tap('#homeFolder'); await sleep(700);
  check('fallback: modal explica o limite', await fb.evaluate(() =>
    document.querySelector('#modalBackdrop').classList.contains('open') &&
    document.querySelector('#modalBody').innerText.includes('Chrome ou Edge do PC')));
  await fb.tap('#modalOk'); await sleep(500);
  check('fallback: workspace do aparelho funciona', await fb.evaluate(() => window.__nossoCode.files.length >= 3));
  await fb.screenshot({ path: path.join(SHOTS, '13-celular-sem-pasta.png') });

  const realErrors = consoleErrors.filter(e => !/favicon/.test(e));
  check('sem erros de console', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

  console.log(`\nRESULTADO: ${passed} passaram, ${failed} falharam`);
  if (failures.length) console.log('Falhas:\n- ' + failures.join('\n- '));
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERRO NO HARNESS:', e); process.exit(2); });
