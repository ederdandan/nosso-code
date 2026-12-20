/* v0.6.3: menu superior como o do VS Code e trilho/botões que aparecem
   conforme o projeto (C#, testes, API, site). */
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

  const vis = sel => ev(s => { const e = document.querySelector(s); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none'; }, sel);
  const projeto = async arqs => { await ev(a => { window.__nossoCode.useTemplate('P', a); }, arqs); await sleep(150); await responder(true); await sleep(400); };
  const abrirMenu = nome => ev(n => document.querySelector('#menubar [data-menu="' + n + '"]').click(), nome);
  const itens = () => ev(() => [...document.querySelectorAll('#ctxMenu.open button')].map(b => (b.disabled ? '(x)' : '') + b.textContent));
  const clicarItem = txt => ev(t => [...document.querySelectorAll('#ctxMenu.open button')].find(b => b.textContent.includes(t)).click(), txt);

  console.log('\n== menu superior ==');
  await projeto([{ path: 'index.html', content: '<h1>oi</h1>' }, { path: 'app.js', content: 'let x = 1;\n' }]);
  check('menu com Arquivo, Editar, Ver, Ir, Executar e Ajuda', JSON.stringify(await ev(() => [...document.querySelectorAll('#menubar button')].map(b => b.textContent))) === '["Arquivo","Editar","Ver","Ir","Executar","Ajuda"]');
  await abrirMenu('arquivo'); await sleep(100);
  let l = await itens();
  check('Arquivo abre com os itens e o atalho ao lado', l.some(t => /^Novo arquivoCtrl\+Alt\+N$/.test(t)) && l.some(t => /Abrir pasta do PC/.test(t)) && l.some(t => /modelo/.test(t)), l.join(' | '));
  await ev(() => document.querySelector('#menubar [data-menu="editar"]').dispatchEvent(new MouseEvent('mouseenter')));
  l = await itens();
  check('passar o mouse em outro menu troca (como no VS Code)', l.some(t => /^Desfazer/.test(t)) && await ev(() => document.querySelector('#menubar [data-menu="editar"]').classList.contains('aberto')));
  await ev(() => { const b = document.querySelector('#menubar [data-menu="editar"]'); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); b.click(); });
  check('clicar de novo no menu aberto fecha', !(await ev(() => document.querySelector('#ctxMenu').classList.contains('open'))));
  await abrirMenu('ver'); await sleep(80); await clicarItem('Estrutura do arquivo'); await sleep(200);
  check('Ver > Estrutura abre o painel de classes', await ev(() => document.querySelector('#panel-outline').classList.contains('active')));
  await abrirMenu('arquivo'); await sleep(80); await clicarItem('modelo'); await sleep(200);
  check('Arquivo > Novo projeto a partir de um modelo abre os Modelos', await ev(() => document.querySelector('#panel-templates').classList.contains('active')));
  await abrirMenu('ajuda'); await sleep(80); await clicarItem('Como faço'); await sleep(300);
  check('Ajuda > Como faço para… abre a ajuda', await ev(() => document.querySelector('#modalBackdrop').classList.contains('open')));
  await ev(() => document.querySelector('#modalOk').click()); await sleep(150);
  await abrirMenu('ver'); await sleep(80); await clicarItem('Barra lateral'); await sleep(150);
  check('Ver > Barra lateral fecha a barra', await ev(() => document.body.classList.contains('hide-sidebar')));
  await abrirMenu('ver'); await sleep(80); await clicarItem('Barra lateral'); await sleep(150);
  await abrirMenu('arquivo'); await sleep(80); await page.keyboard.press('Escape'); await sleep(80);
  check('Esc fecha o menu', !(await ev(() => document.querySelector('#ctxMenu').classList.contains('open'))));
  await ev(() => document.querySelector('#menubar [data-menu="arquivo"]').focus());
  await page.keyboard.press('ArrowDown'); await sleep(80);
  check('teclado: ↓ abre o menu em foco', (await itens()).some(t => /Novo arquivo/.test(t)));
  await page.keyboard.press('Escape');

  console.log('\n== trilho só com o essencial ==');
  const trilho = await ev(() => [...document.querySelectorAll('#rail button')].filter(b => b.offsetParent !== null).map(b => (b.querySelector('.rail-label') || {}).textContent || b.id));
  check('trilho como a barra de atividades do VS Code', JSON.stringify(trilho) === '["btnHome","Arquivos","Buscar","Git","Plugins","Ajustes"]', JSON.stringify(trilho));

  console.log('\n== o que aparece depende do projeto ==');
  check('site (HTML/JS): Prévia sim; Executar, C#, Testes e API não', await vis('#btnPreviewTop') && !(await vis('#btnRunTop')) && !(await vis('#rail [data-panel="dotnet"]')) && !(await vis('#rail [data-panel="tests"]')) && !(await vis('#rail [data-panel="http"]')));
  await abrirMenu('executar'); await sleep(80); l = await itens(); await page.keyboard.press('Escape');
  check('no site, "Executar C#" fica apagado no menu (e Testar API continua disponível)', l.some(t => /^\(x\)Executar C#/.test(t)) && l.some(t => /^Testar API/.test(t)), l.join(' | '));
  await projeto([{ path: 'Program.cs', content: 'Console.WriteLine("oi");\n' }, { path: 'App.csproj', content: '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType></PropertyGroup></Project>' }]);
  check('C# de console: C# e Executar sim; Prévia, Testes e API não', await vis('#rail [data-panel="dotnet"]') && await vis('#btnRunTop') && !(await vis('#btnPreviewTop')) && !(await vis('#rail [data-panel="tests"]')) && !(await vis('#rail [data-panel="http"]')));
  await abrirMenu('ver'); await sleep(80); l = await itens(); await page.keyboard.press('Escape');
  check('no C#, a Prévia do site fica apagada no menu Ver', l.some(t => /^\(x\)Prévia ao vivo do site/.test(t)), l.join(' | '));
  await projeto([{ path: 'Api/Program.cs', content: 'var app = WebApplication.Create();\n' }, { path: 'Api/Api.csproj', content: '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>' }, { path: 'Testes/Testes.csproj', content: '<Project Sdk="Microsoft.NET.Sdk"><ItemGroup><PackageReference Include="xunit" Version="2.9.0" /></ItemGroup></Project>' }]);
  check('API + testes: aparecem API e Testes no trilho', await vis('#rail [data-panel="http"]') && await vis('#rail [data-panel="tests"]'));
  await projeto([{ path: 'index.html', content: '<h1>oi</h1>' }, { path: 'chamadas.http', content: 'GET https://exemplo.com\n' }]);
  check('arquivo .http também mostra API', await vis('#rail [data-panel="http"]') && !(await vis('#rail [data-panel="dotnet"]')));
  await ev(() => window.__nossoCode.setSimpleMode(true, false)); await sleep(100);
  await abrirMenu('ver'); await sleep(80); l = await itens(); await page.keyboard.press('Escape');
  check('modo simples: menu Ver sem Git, Plugins e Problemas', !l.some(t => /Git|Plugins|Problemas/.test(t)), l.join(' | '));
  await ev(() => window.__nossoCode.setSimpleMode(false, false));

  console.log('\n== celular ==');
  await page.setViewport({ width: 400, height: 860, isMobile: true, hasTouch: true }); await sleep(500);
  check('no celular o menu superior some (o "Mais" faz esse papel)', !(await vis('#menubar')) && await vis('#mobileNav'));
  await page.setViewport({ width: 1366, height: 860 }); await sleep(300);

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
