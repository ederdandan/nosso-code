/* Playtest v0.3 — PWA instalável, atualização, plugins (Open VSX mock),
   pacote profissional, navegação entre classes, atalhos e tema DOS.
   Desktop 1280 + celular 390, Monaco real (arquivos oficiais locais). */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http'); const zlib = require('zlib');
const DIR = path.join(__dirname, '..');
const SHOTS = path.join(DIR, 'test-screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; failures.push(name + (detail ? ' — ' + detail : '')); console.log('  ✗ FALHOU:', name, detail); }
}

/* ---------- fixtures .vsix (zip de verdade) ---------- */
function makeZip(files) {
  const chunks = [], central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const comp = zlib.deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, comp);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(8, 10); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}
const THEME_VSIX = makeZip({
  'extension/package.json': JSON.stringify({
    name: 'tema-teste', publisher: 'teste', displayName: 'Tema Teste Roxo', version: '1.0.0',
    description: 'Tema e snippets de teste',
    contributes: {
      themes: [{ label: 'Roxo Teste', uiTheme: 'vs-dark', path: './themes/roxo.json' }],
      snippets: [{ language: 'javascript', path: './snippets/js.json' }],
      iconThemes: [{ id: 'icones-teste', label: 'Ícones Teste', path: './icons.json' }]
    }
  }),
  'extension/themes/roxo.json': JSON.stringify({
    colors: { 'editor.background': '#1a0b2e', 'editor.foreground': '#e9d5ff', 'editorCursor.foreground': '#c084fc' },
    tokenColors: [
      { scope: 'comment', settings: { foreground: '#7e57c2', fontStyle: 'italic' } },
      { scope: 'string', settings: { foreground: '#fbbf24' } },
      { scope: ['keyword', 'storage'], settings: { foreground: '#c084fc' } }
    ]
  }),
  'extension/snippets/js.json': JSON.stringify({
    'Console nosso': { prefix: 'nossoLog', body: ['console.log("nosso:", $1);$0'], description: 'log do Nosso Code' }
  }),
  'extension/icons.json': JSON.stringify({
    iconDefinitions: { js: { iconPath: './icons/js.svg' }, file: { iconPath: './icons/file.svg' } },
    file: 'file', fileExtensions: { js: 'js' }, fileNames: {}
  }),
  'extension/icons/js.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#f7df1e"/><text x="2" y="12" font-size="8">JS</text></svg>',
  'extension/icons/file.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#888"/></svg>'
});
const CODE_VSIX = makeZip({
  'extension/package.json': JSON.stringify({
    name: 'so-codigo', publisher: 'teste', displayName: 'Só Código', version: '1.0.0',
    main: './out/main.js', contributes: { commands: [{ command: 'x.y', title: 'X' }] }
  }),
  'extension/out/main.js': 'exports.activate=()=>{}'
});
fs.writeFileSync(path.join(require('os').tmpdir(), 'tema-teste.vsix'), THEME_VSIX);
fs.writeFileSync(path.join(require('os').tmpdir(), 'so-codigo.vsix'), CODE_VSIX);
fs.writeFileSync(path.join(require('os').tmpdir(), 'invalido.vsix'), Buffer.from('isto nao e zip'));

/* ---------- servidor estático + version.json dinâmico ---------- */
let serverVersion = '0.3.1';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/markdown' };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/version.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ version: serverVersion }));
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

async function interceptAll(page) {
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
    if (u.startsWith('https://open-vsx.org/api/-/search')) {
      return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ extensions: [{
          namespace: 'teste', name: 'tema-teste', displayName: 'Tema Teste Roxo', version: '1.0.0',
          description: 'Tema e snippets de teste', downloadCount: 1234,
          files: { download: 'https://open-vsx.org/api/teste/tema-teste/1.0.0/file/teste.tema-teste-1.0.0.vsix' }
        }] }) });
    }
    if (/open-vsx\.org\/api\/teste\/tema-teste$/.test(u)) {
      return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ categories: ['Themes', 'Snippets'] }) });
    }
    if (u.includes('.vsix')) {
      return req.respond({ status: 200, contentType: 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: THEME_VSIX });
    }
    req.continue().catch(() => {});
  });
}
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
        } else await session.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {});
      });
    } catch (err) {}
  });
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const URL = BASE + '/nosso-code-simulador.html';
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  await interceptServiceWorkerCdn(browser);
  const page = await browser.newPage();
  await interceptAll(page);
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
  const shot = n => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitMonaco = () => page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  const ev = fn => page.evaluate(fn);

  console.log('\n== PWA: manifest, ícones, favicon ==');
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.webmanifest'), 'utf8'));
  check('manifest: nome/short_name/standalone', manifest.short_name === 'Nosso Code' && manifest.display === 'standalone');
  check('manifest: start_url e scope relativos', manifest.start_url.includes('nosso-code-simulador') && manifest.scope === './');
  for (const icon of manifest.icons) {
    const buf = fs.readFileSync(path.join(DIR, icon.src));
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    check('ícone ' + icon.src + ' ' + icon.sizes, (w + 'x' + h) === icon.sizes, w + 'x' + h);
  }
  check('favicon.ico e apple-touch existem', fs.existsSync(path.join(DIR, 'favicon.ico')) && fs.existsSync(path.join(DIR, 'apple-touch-icon.png')));

  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await waitMonaco(); await sleep(600);
  const VERSAO_CURTA = 'v' + require('../version.json').version.split('.').slice(0, 2).join('.');
  check('versão visível (version.json)', await page.evaluate(v => document.querySelector('#versionBadge').textContent.includes(v), VERSAO_CURTA));
  check('favicon ligado na página', await ev(() => !!document.querySelector('link[rel="icon"][href="favicon.ico"]')));
  check('manifest ligado na página', await ev(() => !!document.querySelector('link[rel="manifest"]')));
  check('botão Plugins visível no trilho', await ev(() => { const b = document.querySelector('#btnPluginsTop'); return b && b.offsetParent !== null; }));
  await page.click('#homeContinue'); await sleep(500);

  console.log('\n== service worker + offline ==');
  const swState = await ev(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? { scope: reg.scope, active: !!reg.active, installing: !!reg.installing, waiting: !!reg.waiting } : null;
  });
  check('service worker registrado', !!swState, JSON.stringify(swState));
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(800);
  check('SW controlando após recarregar', await ev(() => !!navigator.serviceWorker.controller));
  await ev(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(400);
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await sleep(2500);
  const offlineOk = await ev(() => !!document.querySelector('#home') && !!window.__nossoCode);
  check('offline: app abre do cache (shell)', offlineOk);
  const offlineMonaco = await ev(() => !!(window.__nossoCode && window.__nossoCode.monacoReady));
  check('offline: Monaco veio do cache runtime', offlineMonaco);
  await page.setOfflineMode(false);
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(500);
  await ev(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(400);

  console.log('\n== instalar (mock do prompt) ==');
  await ev(() => {
    window.__installPrompted = false;
    const e = new Event('beforeinstallprompt');
    e.prompt = () => { window.__installPrompted = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await sleep(300);
  check('botão Instalar aparece com o prompt', await ev(() => document.querySelector('#btnInstall').classList.contains('show')));
  await shot('32-botao-instalar');
  await page.click('#btnInstall'); await sleep(400);
  check('clicar chama o prompt de instalação', await ev(() => window.__installPrompted === true));

  console.log('\n== atualização ==');
  serverVersion = '9.9.9';
  await ev(() => window.__nossoCode.checkForUpdates(true));
  await sleep(500);
  check('banner de nova versão aparece (pulando versões)', await ev(() => document.querySelector('#updateBanner').classList.contains('show')
    && document.querySelector('#updateVersion').textContent.includes('9.9.9')));
  await shot('31-banner-atualizacao');
  await page.click('#btnUpdateLater'); await sleep(300);
  check('"Depois" esconde o banner', await ev(() => !document.querySelector('#updateBanner').classList.contains('show')));
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco();
  await page.waitForFunction(() => document.querySelector('#updateBanner').classList.contains('show'), { timeout: 12000 }).catch(() => {});
  check('banner volta na próxima abertura', await ev(() => document.querySelector('#updateBanner').classList.contains('show')));
  await ev(() => document.querySelector('#homeContinue').click()); await sleep(300);
  await ev(() => { window.__nossoCode.openFile('app.js'); });
  serverVersion = '0.3.1';
  const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
  await page.click('#btnUpdateNow');
  await nav; await waitMonaco(); await sleep(900);
  check('"Atualizar agora" recarrega na última e some o banner',
    await ev(() => !document.querySelector('#updateBanner').classList.contains('show')));
  await ev(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(400);
  const latest = await ev(() => window.__nossoCode.checkForUpdates(true));
  check('já na última: conferência diz que não há nova', latest.updated === false, JSON.stringify(latest));

  console.log('\n== navegação entre classes ==');
  await ev(() => window.__nossoCode.openFile('Program.cs'));
  await sleep(400);
  const syms = await ev(() => window.__nossoCode.symbolsOfFile('Program.cs').map(s => s.kind + ':' + s.name + (s.parent ? '@' + s.parent : '')));
  check('outline extrai classe Pessoa e métodos', syms.includes('class:Pessoa') && syms.some(s => s.startsWith('method:Apresentar@Pessoa')), syms.join(','));
  const contaSyms = await ev(() => window.__nossoCode.symbolsOfFile('Conta.cs').map(s => s.kind + ':' + s.name));
  check('segunda classe Conta com métodos', contaSyms.includes('class:Conta') && contaSyms.some(s => s.includes('Depositar')), contaSyms.join(','));
  await ev(() => { window.__nossoCode.showPanel('outline'); });
  await sleep(300);
  check('painel Estrutura lista classes/métodos', await ev(() => {
    const t = document.querySelector('#outlineBody').innerText;
    return t.includes('Pessoa') && t.includes('Apresentar');
  }));
  await shot('25-outline-breadcrumb');
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#outlineBody .outline-row')];
    rows.find(r => r.innerText.includes('Apresentar')).click();
  });
  await sleep(400);
  const cursorAfterOutline = await ev(() => window.__nossoCode.editor.getPosition().lineNumber);
  check('clique no outline salta para o método', cursorAfterOutline > 20, 'linha ' + cursorAfterOutline);
  check('breadcrumb mostra arquivo › classe › método', await ev(() => {
    const t = document.querySelector('#breadcrumbs').innerText;
    return t.includes('Program.cs') && t.includes('Pessoa') && t.includes('Apresentar');
  }), await ev(() => document.querySelector('#breadcrumbs').innerText));

  // Ctrl+Shift+O
  await page.keyboard.down('Control'); await page.keyboard.down('Shift');
  await page.keyboard.press('KeyO');
  await page.keyboard.up('Shift'); await page.keyboard.up('Control');
  await sleep(400);
  check('Ctrl+Shift+O abre seletor de símbolos', await ev(() => document.querySelector('#paletteBackdrop').classList.contains('open')
    && document.querySelector('#paletteList').innerText.includes('Pessoa')));
  await page.type('#paletteInput', 'Apres');
  await sleep(300);
  await page.keyboard.press('Enter'); await sleep(400);
  check('Ctrl+Shift+O filtra e salta', await ev(() => window.__nossoCode.editor.getPosition().lineNumber) > 20);

  // Ctrl+P #Conta
  await page.keyboard.down('Control'); await page.keyboard.press('KeyP'); await page.keyboard.up('Control');
  await sleep(400);
  await page.type('#paletteInput', '#Conta');
  await sleep(400);
  check('Ctrl+P # busca classe no workspace', await ev(() => document.querySelector('#paletteList').innerText.includes('Conta.cs')));
  await shot('24-ctrlp-classe');
  await page.keyboard.press('Enter'); await sleep(500);
  check('Enter abre outro arquivo na classe', await ev(() => window.__nossoCode.activePath) === 'Conta.cs'
    && await ev(() => window.__nossoCode.editor.getPosition().lineNumber) <= 5);
  // voltar
  await page.keyboard.down('Alt'); await page.keyboard.press('ArrowLeft'); await page.keyboard.up('Alt');
  await sleep(500);
  check('Alt+← volta para Program.cs', await ev(() => window.__nossoCode.activePath) === 'Program.cs', await ev(() => window.__nossoCode.activePath + ' hist=' + JSON.stringify(window.__nossoCode.navHistory)));
  await page.keyboard.down('Alt'); await page.keyboard.press('ArrowRight'); await page.keyboard.up('Alt');
  await sleep(500);
  check('Alt+→ avança para Conta.cs', await ev(() => window.__nossoCode.activePath) === 'Conta.cs');

  // F12 definição
  await ev(() => {
    window.__nossoCode.openFile('Program.cs');
    const ed = window.__nossoCode.editor;
    const model = ed.getModel();
    const text = model.getValue().split('\n');
    const ln = text.findIndex(l => l.includes('new Conta')) + 1;
    ed.setPosition({ lineNumber: ln, column: text[ln - 1].indexOf('Conta') + 2 });
    ed.focus();
  });
  await sleep(300);
  await page.keyboard.press('F12');
  await sleep(600);
  check('F12 em uso de classe salta à definição', await ev(() => window.__nossoCode.activePath) === 'Conta.cs');

  console.log('\n== paleta, Ctrl+P, problemas, configurações ==');
  await page.keyboard.down('Control'); await page.keyboard.down('Shift');
  await page.keyboard.press('KeyP');
  await page.keyboard.up('Shift'); await page.keyboard.up('Control');
  await sleep(400);
  check('Ctrl+Shift+P abre paleta com comandos e atalhos', await ev(() => {
    const t = document.querySelector('#paletteList').innerText;
    return t.includes('Abrir arquivo') && t.includes('Ctrl+P');
  }));
  await shot('23-paleta-comandos');
  await page.keyboard.press('Escape'); await sleep(200);
  await page.keyboard.down('Control'); await page.keyboard.press('KeyP'); await page.keyboard.up('Control');
  await sleep(300);
  await page.type('#paletteInput', 'conta');
  await sleep(300);
  await page.keyboard.press('Enter'); await sleep(500);
  check('Ctrl+P fuzzy abre Conta.cs', await ev(() => window.__nossoCode.activePath) === 'Conta.cs');

  // problemas
  await ev(() => {
    window.__nossoCode.openFile('app.js');
    window.__nossoCode.editor.setValue('const x = ;\nconsole.log(y);\n');
  });
  await sleep(1800);
  const probs = await ev(() => window.__nossoCode.problems.length);
  check('painel Problemas recebe diagnósticos', probs >= 1, 'problemas=' + probs);
  await ev(() => window.__nossoCode.showPanel('problems'));
  await sleep(300);
  await shot('26-problemas');
  await ev(() => {
    window.__nossoCode.openFile('app.js');
    window.__nossoCode.editor.setValue('console.log("ok");\n');
  });
  await sleep(1200);

  // formatar + comentar + mover linha + Ctrl+D + Ctrl+G
  await ev(() => {
    window.__nossoCode.openFile('app.js');
    const ed = window.__nossoCode.editor;
    ed.setValue('const a={x:1,y:2};\nconst b=2;\nconst b2=2;\n');
    ed.setPosition({ lineNumber: 1, column: 1 }); ed.focus();
  });
  await page.keyboard.down('Shift'); await page.keyboard.down('Alt');
  await page.keyboard.press('KeyF');
  await page.keyboard.up('Alt'); await page.keyboard.up('Shift');
  await sleep(700);
  check('Shift+Alt+F formata o documento', await ev(() => window.__nossoCode.contentOf('app.js').includes('x: 1')));
  await ev(() => { const ed = window.__nossoCode.editor; ed.setPosition({ lineNumber: 1, column: 1 }); ed.focus(); });
  await page.keyboard.down('Control'); await page.keyboard.press('Slash'); await page.keyboard.up('Control');
  await sleep(400);
  check('Ctrl+/ comenta a linha', await ev(() => window.__nossoCode.contentOf('app.js').split('\n')[0].trim().startsWith('//')), await ev(() => window.__nossoCode.contentOf('app.js').split('\n')[0] + ' foco=' + document.activeElement.className));
  await page.keyboard.down('Control'); await page.keyboard.press('Slash'); await page.keyboard.up('Control');
  await sleep(300);
  const beforeMove = await ev(() => window.__nossoCode.contentOf('app.js').split('\n')[0]);
  await ev(() => { const ed = window.__nossoCode.editor; ed.setPosition({ lineNumber: 2, column: 1 }); ed.focus(); });
  await page.keyboard.down('Alt'); await page.keyboard.press('ArrowUp'); await page.keyboard.up('Alt');
  await sleep(400);
  check('Alt+↑ move a linha', await ev(() => window.__nossoCode.contentOf('app.js').split('\n')[0]) !== beforeMove);
  await ev(() => {
    const ed = window.__nossoCode.editor;
    ed.setValue('const alvo = 1;\nconsole.log(alvo);\nconsole.log(alvo);\n');
    ed.setPosition({ lineNumber: 1, column: 8 }); ed.focus();
  });
  await page.keyboard.down('Control'); await page.keyboard.press('KeyD'); await page.keyboard.press('KeyD'); await page.keyboard.up('Control');
  await sleep(400);
  check('Ctrl+D seleciona próxima ocorrência', await ev(() => window.__nossoCode.editor.getSelections().length) >= 2);
  await page.keyboard.down('Control'); await page.keyboard.press('KeyG'); await page.keyboard.up('Control');
  await sleep(300);
  await page.type('#paletteInput', '2');
  await page.keyboard.press('Enter'); await sleep(400);
  check('Ctrl+G vai para a linha', await ev(() => window.__nossoCode.editor.getPosition().lineNumber) === 2);

  // split + zen
  await ev(() => window.__nossoCode.toggleSplit());
  await sleep(600);
  check('split editor abre segundo editor', await ev(() => window.__nossoCode.splitOpen
    && document.querySelectorAll('.monaco-editor').length >= 2));
  await ev(() => window.__nossoCode.toggleSplit());
  await ev(() => window.__nossoCode.toggleZen());
  await sleep(300);
  check('modo zen esconde a casca', await ev(() => document.body.classList.contains('zen')
    && getComputedStyle(document.querySelector('#rail')).display === 'none'));
  await page.keyboard.press('Escape'); await sleep(200);
  await ev(() => { if (document.body.classList.contains('zen')) window.__nossoCode.toggleZen(); });

  // configurações persistem
  await ev(() => window.__nossoCode.showPanel('settings'));
  await sleep(300);
  await page.evaluate(() => {
    const el = document.querySelector('#setFontSize');
    el.value = '17'; el.dispatchEvent(new Event('change'));
  });
  await sleep(300);
  check('configuração de fonte aplica', await ev(() => window.__nossoCode.settings.fontSize) === 17);
  await shot('27-configuracoes-atalhos');

  console.log('\n== atalhos: perfis, personalizar, conflito ==');
  const gitComboVs = await ev(() => window.__nossoCode.effectiveCombo(window.__nossoCode.COMMANDS.find(c => c.id === 'git')));
  check('perfil VS Code: Git é Ctrl+Shift+G', gitComboVs === 'ctrl+shift+g', gitComboVs);
  await ev(() => window.__nossoCode.setKeybindProfile('nosso', false));
  const gitComboNc = await ev(() => window.__nossoCode.effectiveCombo(window.__nossoCode.COMMANDS.find(c => c.id === 'git')));
  check('perfil Nosso Code muda o atalho vigente', gitComboNc === 'alt+g', gitComboNc);
  await ev(() => window.__nossoCode.setKeybindProfile('vscode', false));
  await ev(() => window.__nossoCode.showPanel('settings'));
  await sleep(300);
  await page.evaluate(() => document.querySelector('[data-kb-change="preview"]').click());
  await sleep(300);
  await page.keyboard.down('Control'); await page.keyboard.down('Alt');
  await page.keyboard.press('KeyV');
  await page.keyboard.up('Alt'); await page.keyboard.up('Control');
  await sleep(500);
  check('atalho personalizado capturado e salvo', await ev(() =>
    window.__nossoCode.keybinds.custom.preview) === 'ctrl+alt+v');
  await page.keyboard.down('Control'); await page.keyboard.down('Alt');
  await page.keyboard.press('KeyV');
  await page.keyboard.up('Alt'); await page.keyboard.up('Control');
  await sleep(600);
  check('atalho personalizado executa o comando (prévia)', await ev(() =>
    document.querySelector('#previewPane').classList.contains('open')), await ev(() => document.activeElement.tagName + '/' + (document.activeElement.id||'')));
  await page.evaluate(() => document.querySelector('#btnClosePreview').click());
  // conflito
  await ev(() => window.__nossoCode.showPanel('settings'));
  await sleep(300);
  await page.evaluate(() => document.querySelector('[data-kb-change="home"]').click());
  await sleep(200);
  await page.keyboard.down('Control'); await page.keyboard.down('Alt');
  await page.keyboard.press('KeyV');
  await page.keyboard.up('Alt'); await page.keyboard.up('Control');
  await sleep(500);
  check('conflito de atalho é detectado', await ev(() =>
    document.querySelector('#modalBackdrop').classList.contains('open')
    && document.querySelector('#modalBody').innerText.includes('Prévia')));
  await page.click('#modalCancel'); await sleep(300);
  await page.evaluate(() => document.querySelector('[data-kb-reset="preview"]').click());
  await sleep(300);
  check('restaurar volta ao padrão', await ev(() =>
    !window.__nossoCode.keybinds.custom.preview));

  console.log('\n== plugins (Open VSX mock + .vsix) ==');
  await page.click('#btnPluginsTop'); await sleep(400);
  check('painel Plugins visível com lista de teste', await ev(() => {
    const t = document.querySelector('#pluginsBody').innerText;
    return t.includes('Prettier') && t.includes('aguarda motor de extensões') && t.includes('Dracula');
  }));
  await page.type('#plugSearch', 'dracula');
  await page.click('#btnPlugSearch');
  await sleep(900);
  check('busca Open VSX mostra resultado com selo', await ev(() => {
    const t = document.querySelector('#pluginsBody').innerText;
    return t.includes('Tema Teste Roxo') && t.includes('instala agora');
  }));
  await shot('28-plugins');
  await page.evaluate(() => document.querySelector('[data-plug-install]').click());
  await sleep(500);
  check('instalar pede confirmação com publicador', await ev(() =>
    document.querySelector('#modalBody').innerText.includes('teste')));
  await page.click('#modalOk');
  await sleep(1200);
  check('tema de plugin instalado e aplicado', await ev(() =>
    window.__nossoCode.plugins.length === 1
    && (document.documentElement.getAttribute('data-plugin-theme') || '').includes('tema-teste')));
  check('tema de plugin entra no seletor', await ev(() =>
    [...document.querySelectorAll('#themeSelect option')].some(o => o.value.startsWith('plugin:'))));
  check('ícones de plugin no explorador', await ev(() => {
    window.__nossoCode.showPanel('files');
    return !!document.querySelector('#tree .tree-ico');
  }));
  // snippet no autocomplete
  await ev(() => {
    window.__nossoCode.openFile('app.js');
    const ed = window.__nossoCode.editor;
    ed.setValue('nosso');
    ed.setPosition({ lineNumber: 1, column: 6 }); ed.focus();
    ed.trigger('test', 'editor.action.triggerSuggest', {});
  });
  await page.waitForSelector('.suggest-widget.visible', { timeout: 10000 }).catch(() => {});
  await sleep(700);
  check('snippet de plugin aparece no autocomplete', await ev(() =>
    (document.querySelector('.suggest-widget') || {}).innerText?.includes('nossoLog') || false),
    await ev(() => (document.querySelector('.suggest-widget') || {}).innerText || 'sem sugestões'));
  await page.keyboard.press('Escape');
  // desativar / remover
  await ev(() => window.__nossoCode.showPanel('plugins'));
  await sleep(300);
  await page.evaluate(() => { const cb = document.querySelector('[data-plug-toggle]'); cb.checked = false; cb.dispatchEvent(new Event('change')); });
  await sleep(500);
  check('desativar plugin volta ao tema da família', await ev(() =>
    !document.documentElement.getAttribute('data-plugin-theme')), await ev(() => { let err=''; try { window.__nossoCode.refreshPluginEffects(); } catch(e) { err = e.message; } return document.documentElement.getAttribute('data-plugin-theme') + ' enabled=' + window.__nossoCode.plugins.map(p=>p.enabled) + ' err=' + err; }));
  await page.evaluate(() => { const cb = document.querySelector('[data-plug-toggle]'); cb.checked = true; cb.dispatchEvent(new Event('change')); });
  await sleep(400);
  // persiste ao reabrir
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(700);
  check('plugin persiste ao reabrir', await ev(() => window.__nossoCode.plugins.length) === 1);
  check('configuração persiste ao reabrir', await ev(() => window.__nossoCode.settings.fontSize) === 17);
  await ev(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(400);
  await ev(() => window.__nossoCode.showPanel('plugins'));
  await sleep(300);
  await page.evaluate(() => document.querySelector('[data-plug-remove]').click());
  await sleep(400);
  await page.click('#modalOk'); await sleep(500);
  check('remover plugin em um toque', await ev(() => window.__nossoCode.plugins.length) === 0);

  // importar .vsix só-código e inválido
  const fileInput = await page.$('#plugFile');
  await fileInput.uploadFile(path.join(require('os').tmpdir(), 'so-codigo.vsix'));
  await sleep(500);
  await page.click('#modalOk'); await sleep(800);
  check('plugin só-código recusado com explicação', await ev(() =>
    document.querySelector('#pluginsBody').innerText.includes('motor de extensões')));
  const fileInput2 = await page.$('#plugFile');
  await fileInput2.uploadFile(path.join(require('os').tmpdir(), 'invalido.vsix'));
  await sleep(500);
  await page.click('#modalOk'); await sleep(800);
  check('.vsix inválido recusado sem quebrar', await ev(() =>
    document.querySelector('#pluginsBody').innerText.includes('inválido')));

  console.log('\n== tema DOS Tela Verde ==');
  await ev(() => window.__nossoCode.applyTheme('dos-tela-verde', true));
  await sleep(600);
  const dos = await ev(() => {
    const cs = getComputedStyle(document.body);
    return { theme: document.documentElement.getAttribute('data-theme'), color: cs.color,
      bg: cs.backgroundColor, font: cs.fontFamily,
      crt: getComputedStyle(document.querySelector('#crtOverlay')).display,
      meta: document.querySelector('meta[name="theme-color"]').getAttribute('content') };
  });
  check('DOS: casca preta, texto verde fósforo, mono', dos.theme === 'dos-tela-verde'
    && dos.color === 'rgb(51, 255, 102)' && dos.bg === 'rgb(0, 0, 0)' && /Consolas|Courier|mono/i.test(dos.font),
    JSON.stringify(dos));
  check('DOS: CRT ligado e theme-color preto', dos.crt === 'block' && dos.meta === '#000000');
  // contraste #33ff66 sobre preto
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const contrast = (lum([51, 255, 102]) + 0.05) / (lum([0, 0, 0]) + 0.05);
  check('DOS: contraste texto principal ≥ 4,5', contrast >= 4.5, contrast.toFixed(2));
  await ev(() => { window.__nossoCode.openFile('Program.cs'); window.__nossoCode.showPanel('outline'); });
  await sleep(500);
  await shot('29-dos-desktop');
  await ev(() => window.__nossoCode.showPanel('settings'));
  await sleep(300);
  await page.evaluate(() => { const cb = document.querySelector('#setCrt'); cb.checked = false; cb.dispatchEvent(new Event('change')); });
  await sleep(300);
  check('DOS: CRT desliga nas configurações', await ev(() =>
    getComputedStyle(document.querySelector('#crtOverlay')).display === 'none'));
  await page.evaluate(() => { const cb = document.querySelector('#setCrt'); cb.checked = true; cb.dispatchEvent(new Event('change')); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(700);
  check('DOS: tema persiste ao reabrir', await ev(() =>
    document.documentElement.getAttribute('data-theme')) === 'dos-tela-verde');
  await ev(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(400);

  console.log('\n== celular 390 ==');
  const mob = await browser.newPage();
  await interceptAll(mob);
  mob.on('console', m => { if (m.type() === 'error') consoleErrors.push('mobile: ' + m.text()); });
  mob.on('pageerror', e => consoleErrors.push('mobile pageerror: ' + e.message));
  await mob.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true });
  await mob.goto(URL, { waitUntil: 'domcontentloaded' });
  await mob.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  await sleep(600);
  await mob.evaluate(() => window.__nossoCode.hideHome());
  await mob.evaluate(() => { window.__nossoCode.showPanel('plugins'); window.__nossoCode.setMobileView('plugins'); });
  await sleep(500);
  check('celular: painel Plugins abre sem rolagem horizontal', await mob.evaluate(() =>
    document.body.dataset.view === 'plugins' && document.documentElement.scrollWidth <= 391));
  check('celular: botões de plugin com alvo ≥44px', await mob.evaluate(() => {
    const b = document.querySelector('#btnPlugSearch');
    return b && b.getBoundingClientRect().height >= 44;
  }));
  await mob.evaluate(() => { window.__nossoCode.openFile('Program.cs'); window.__nossoCode.setMobileView('editor'); });
  await sleep(600);
  await mob.screenshot({ path: path.join(SHOTS, '30-dos-celular.png') });
  check('celular: DOS legível sem rolagem horizontal', await mob.evaluate(() =>
    document.documentElement.scrollWidth <= 391));

  const realErrors = consoleErrors.filter(e => !/favicon|ERR_INTERNET_DISCONNECTED|Canceled: Canceled/.test(e));
  check('sem erros de console', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

  console.log(`\nRESULTADO v0.3: ${passed} passaram, ${failed} falharam`);
  if (failures.length) console.log('Falhas:\n- ' + failures.join('\n- '));
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERRO NO HARNESS:', e); process.exit(2); });
