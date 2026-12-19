/* v0.6.2: barra de cima fina, logo e nome no menu lateral, abrir e fechar a
   barra lateral e trilho no estilo do VS Code. */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const DIR = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; failures.push(name + (detail ? ' — ' + detail : '')); console.log('  ✗ FALHOU:', name, detail); }
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((q, res) => {
  const rel = decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html';
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

(async () => {

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 1366, height: 860 });
  const errs = []; page.on('pageerror', e => { if (!/Canceled/.test(e.message)) errs.push(e.message); });
  await page.setRequestInterception(true);
  page.on('request', q => {
    const m = q.url().match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
    if (m) {
      const file = path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
      if (fs.existsSync(file)) return q.respond({ status: 200, contentType: file.endsWith('.css') ? 'text/css' : 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(file) });
    }
    q.continue().catch(() => {});
  });
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const abrir = async () => {
    await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
    await ev(() => window.__nossoCode.hideHome()); await sleep(300);
  };
  await abrir();
  const { PASTA_FALSA } = require('./pasta-falsa');
  const nc = (fn, ...a) => ev(fn, ...a);
  const modalAberto = () => ev(() => document.querySelector('#modalBackdrop').classList.contains('open'));
  const modalTitulo = () => ev(() => document.querySelector('#modalTitle').textContent);
  const responder = async (valor) => {
    await ev(v => { if (v !== null && v !== true) document.querySelector('#modalInput').value = v; document.querySelector(v === null ? '#modalCancel' : '#modalOk').click(); }, valor);
    await sleep(150);
  };
  const temLinha = sel => ev(s => !!document.querySelector('#tree ' + s), sel);
  const esperar = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
  const disco = () => ev(() => window.__pasta.lista());
  const arqs = () => nc(() => window.__nossoCode.files.map(f => f.path).sort());
  const linha = sel => `#tree ${sel}`;
  /* arrastar com DragEvent sintético: dragstart na origem, dragover e drop no destino */
  const arrastar = (origem, destino, ctrl) => ev((o, d, c) => {
    const dt = new DataTransfer();
    const a = document.querySelector(o), b = d ? document.querySelector(d) : document.querySelector('#tree');
    a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ctrlKey: !!c }));
    const marcado = d ? b.classList.contains('alvo-soltar') : document.querySelector('#tree').classList.contains('alvo-raiz');
    b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ctrlKey: !!c }));
    a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    return marcado;
  }, origem, destino, ctrl);
  const tecla = (sel, key, mods = {}) => ev((s, k, m) => {
    const r = document.querySelector(s); r.focus();
    r.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, m)));
  }, sel, key, mods);
  const clicar = (sel, mods = {}) => ev((s, m) => document.querySelector(s).dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, m))), sel, mods);
  const desfazerToast = () => ev(() => { const b = [...document.querySelectorAll('#toast button')].find(x => /Desfazer/.test(x.textContent)); if (b) { b.click(); return true; } return false; });
  const menu = async (sel, rotulo) => {
    await ev(s => { const r = document.querySelector(s); const b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.x + 20, clientY: b.y + 5 })); }, sel);
    await sleep(100);
    return ev(t => { const b = [...document.querySelectorAll('#ctxMenu button')].find(x => x.textContent.startsWith(t)); if (b && !b.disabled) { b.click(); return true; } return false; }, rotulo);
  };

  const alt = sel => ev(s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : -1; }, sel);
  const ladoVisivel = () => ev(() => getComputedStyle(document.querySelector('#sidebar')).display !== 'none');
  const teclaCtrl = (key, extra = {}) => ev((k, x) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, ctrlKey: true, bubbles: true, cancelable: true }, x))), key, extra);
  await ev(() => { window.__nossoCode.useTemplate('T', [{ path: 'app.js', content: 'let x = 1;\n' }, { path: 'b.js', content: 'b' }]); });
  await sleep(150); await responder(true); await sleep(400);
  await ev(() => window.__nossoCode.openFile('app.js')); await sleep(200);

  console.log('\n== barra de cima fina ==');
  check('topo com no máximo 40 px', await alt('header') <= 40, await alt('header') + 'px');
  check('trilha do editor fina no PC (≤ 30 px)', await alt('#breadcrumbs') <= 30, await alt('#breadcrumbs') + 'px');
  check('abas finas no PC (≤ 36 px)', await alt('#tabs .tab') <= 36, await alt('#tabs .tab') + 'px');
  check('sem Início, Abrir pasta, Tema e Ajuda no topo', await ev(() => !document.querySelector('header #btnHome, header #btnFolderTop, header #themeSelect, header #btnHelpTop, header #btnPluginsTop')));
  check('centro de comandos mostra o nome do projeto', await ev(() => document.querySelector('#cmdCenterTxt').textContent === document.querySelector('#wsName').textContent && document.querySelector('#cmdCenterTxt').textContent.length > 0));
  await ev(() => document.querySelector('#cmdCenter').click()); await sleep(250);
  check('centro de comandos abre a busca de arquivos (Ctrl+P)', await ev(() => document.querySelector('#paletteBackdrop').classList.contains('open')));
  await page.keyboard.press('Escape'); await sleep(150);
  await ev(() => document.querySelector('#railConsole').click()); await sleep(100);
  check('botão de Mensagens abre o painel e fica aceso', await ev(() => document.querySelector('#consolePane').classList.contains('open') && document.querySelector('#railConsole').getAttribute('aria-pressed') === 'true'));
  await ev(() => document.querySelector('#railConsole').click()); await sleep(100);

  console.log('\n== logo e nome no menu lateral ==');
  check('logo no alto do trilho (toque = Tela inicial)', await ev(() => { const b = document.querySelector('#rail #btnHome'); return !!b && !!b.querySelector('.logo-mark') && document.querySelector('#rail').firstElementChild === b; }));
  check('nome e versão no alto da barra lateral', await ev(() => { const f = document.querySelector('#sidebar #sideBrand'); return f && /Nosso Code/.test(f.textContent) && f.contains(document.querySelector('#versionBadge')) && document.querySelector('#versionBadge').offsetParent !== null; }));
  check('"Salvo ✓" foi para a barra de status', await ev(() => document.querySelector('#statusbar').contains(document.querySelector('#saveStatus'))));
  check('.NET ganhou ícone próprio (C#), diferente de Ajustes', await ev(() => document.querySelector('#rail [data-panel="dotnet"]').textContent.includes('C#')));
  check('Ajuda e Ajustes no pé do trilho, visíveis', await ev(() => { const r = document.querySelector('#rail'), h = document.querySelector('#btnHelpTop'), a = document.querySelector('#rail [data-panel="settings"]'); const rb = r.getBoundingClientRect().bottom; return r.lastElementChild === a && a.getBoundingClientRect().bottom <= rb + 1 && h.getBoundingClientRect().bottom <= rb; }));

  console.log('\n== abrir e fechar a barra lateral ==');
  const larguraEditor = () => ev(() => Math.round(document.querySelector('#editorWrap').getBoundingClientRect().width));
  const w0 = await larguraEditor();
  await ev(() => document.querySelector('#btnToggleSidebar').click()); await sleep(250);
  check('botão do topo fecha a barra lateral', !(await ladoVisivel()) && await ev(() => document.querySelector('#btnToggleSidebar').getAttribute('aria-pressed') === 'false'));
  check('o editor ganha o espaço', await larguraEditor() > w0 + 150, w0 + ' -> ' + await larguraEditor());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  await ev(() => window.__nossoCode.hideHome()); await sleep(300);
  check('fechada continua fechada depois de recarregar', !(await ladoVisivel()));
  await teclaCtrl('b');
  check('Ctrl+B abre de novo', await ladoVisivel());
  await ev(() => document.querySelector('#rail [data-panel="files"]').click());
  await ev(() => document.querySelector('#rail [data-panel="files"]').click()); await sleep(100);
  check('clicar no ícone do painel já aberto fecha (como no VS Code)', !(await ladoVisivel()));
  await ev(() => document.querySelector('#rail [data-panel="search"]').click()); await sleep(100);
  check('clicar em outro ícone abre direto naquele painel', await ladoVisivel() && await ev(() => document.querySelector('#panel-search').classList.contains('active')));
  await ev(() => document.querySelector('#btnSideClose').click()); await sleep(100);
  check('botão « da barra lateral fecha', !(await ladoVisivel()));
  await ev(() => document.querySelector('#statusProblems').click()); await sleep(100);
  check('ir para um painel por outro caminho (Problemas na barra de status) reabre', await ladoVisivel() && await ev(() => document.querySelector('#panel-problems').classList.contains('active')));
  const r = await ev(() => { const b = document.querySelector('#sidebarResizer').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  await page.mouse.move(r.x, r.y); await page.mouse.down(); await page.mouse.move(r.x - 120, r.y, { steps: 4 }); await page.mouse.move(60, r.y, { steps: 6 }); await page.mouse.up(); await sleep(250);
  check('arrastar a borda até quase fechar fecha a barra', !(await ladoVisivel()));
  await teclaCtrl('b'); await sleep(150);
  check('e volta com a largura de antes', await ev(() => Math.round(document.querySelector('#sidebar').getBoundingClientRect().width)) >= 200);

  console.log('\n== trilho ==');
  await ev(() => document.querySelector('#rail [data-panel="settings"]').click()); await sleep(250);
  check('Tema agora fica nos Ajustes e funciona', await ev(() => {
    const s = document.querySelector('#panel-settings #themeSelect'); if (!s || s.offsetParent === null) return false;
    const o = [...s.options].find(o => o.value !== s.value); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true }));
    return localStorage.getItem('nosso-code-theme') === o.value;
  }));
  await ev(() => { const c = document.querySelector('#setRailIcons'); c.checked = true; c.dispatchEvent(new Event('change')); }); await sleep(150);
  check('opção "só ícones" deixa o trilho estreito', await ev(() => document.body.classList.contains('rail-icones') && document.querySelector('#rail').getBoundingClientRect().width <= 50));
  await ev(() => { const c = document.querySelector('#setRailIcons'); c.checked = false; c.dispatchEvent(new Event('change')); }); await sleep(100);
  await ev(() => { window.__nossoCode.openFile('app.js'); window.__nossoCode.editor.setValue('let = ;\nconst y = ;\n'); });
  check('contador de problemas aparece no ícone Erros', await esperar(() => ev(() => { const s = document.querySelector('#seloErros'); return !s.hidden && Number(s.textContent) >= 1 && s.classList.contains('erro'); }), 5000));
  await ev(() => window.__nossoCode.editor.setValue('let x = 1;\n'));
  check('some quando não há problema', await esperar(() => ev(() => document.querySelector('#seloErros').hidden), 5000));
  check('Git sem mudanças: sem contador', await ev(() => document.querySelector('#seloGit').hidden));

  console.log('\n== celular ==');
  await page.setViewport({ width: 400, height: 860, isMobile: true, hasTouch: true }); await sleep(600);
  check('topo numa linha só (≤ 60 px)', await alt('header') <= 60, await alt('header') + 'px');
  check('no celular o topo tem logo e nome', await ev(() => document.querySelector('header .logo').offsetParent !== null));
  check('sem rolagem para o lado', await ev(() => document.documentElement.scrollWidth <= 401));
  check('alvos de toque do topo ≥ 44 px', await ev(() => [...document.querySelectorAll('header button')].filter(b => b.offsetParent !== null).every(b => b.getBoundingClientRect().height >= 44)));
  await page.setViewport({ width: 1366, height: 860 }); await sleep(300);

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
