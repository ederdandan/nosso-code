/* v0.6.1 (Fase 12): histórico local do arquivo (Linha do tempo), sem Git. */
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

  const versoes = p => ev(async p => (await window.__nossoCode.versoesDoArquivo(p)).map(v => v.motivo + ':' + v.content), p);
  const salvarCom = async (texto) => { await ev(t => window.__nossoCode.editor.setValue(t), texto); await ev(() => window.__nossoCode.COMMANDS.find(c => c.id === 'save').run()); await sleep(250); await ev(() => window.__nossoCode.registrarHistorico([])); };
  await ev(() => { window.__nossoCode.useTemplate('H', [{ path: 'a.txt', content: 'v0' }, { path: 'b.txt', content: 'b' }]); });
  await sleep(150); await responder(true); await sleep(400);
  await ev(() => { window.__nossoCode.HIST.juntar = 0; window.__nossoCode.openFile('a.txt'); });

  console.log('\n== guardar versões ao salvar ==');
  await salvarCom('v1'); await salvarCom('v2');
  let v = await versoes('a.txt');
  check('cada salvamento vira uma versão (a mais nova primeiro)', v.slice(0, 2).join() === 'salvo:v2,salvo:v1', v.join());
  await salvarCom('v2');
  check('salvar sem mudar não repete', (await versoes('a.txt')).length === v.length);
  await ev(() => { window.__nossoCode.HIST.juntar = 60000; });
  await salvarCom('v3'); await salvarCom('v4');
  v = await versoes('a.txt');
  check('salvamentos seguidos (< 30 s) viram uma versão só', v[0] === 'salvo:v4' && !v.includes('salvo:v3'), v.join());
  check('o outro arquivo tem a própria lista', (await versoes('b.txt')).every(x => !/v\d/.test(x)));

  console.log('\n== Linha do tempo no Explorador ==');
  await ev(() => window.__nossoCode.verHistorico('a.txt'));
  check('abre a seção com as versões', await esperar(() => ev(() => document.querySelector('#expTimeline').open && document.querySelectorAll('#timelineBox .tl-lista li').length >= 2)));
  await ev(() => document.querySelector('#timelineBox [data-tl-comparar]').click()); await sleep(300);
  check('Comparar abre o diff com a versão atual', await ev(() => document.querySelector('#diffBackdrop').classList.contains('open') && /agora/.test(document.querySelector('#diffTitle').textContent)));
  await ev(() => document.querySelector('#btnCloseDiff').click());
  await ev(() => { const b = [...document.querySelectorAll('#timelineBox [data-tl-restaurar]')]; b[b.length - 1].click(); }); // a mais velha
  check('Restaurar volta o arquivo para a versão escolhida', await esperar(() => ev(() => window.__nossoCode.contentOf('a.txt') === 'v1')));
  check('a versão de antes continua na linha do tempo (sem repetir)', (await versoes('a.txt')).filter(x => /:v4$/.test(x)).length === 1);
  await ev(() => { window.__nossoCode.editor.focus(); window.__nossoCode.editor.trigger('t', 'undo', null); });
  check('Ctrl+Z desfaz a restauração', await esperar(() => ev(() => window.__nossoCode.contentOf('a.txt') === 'v4')));
  check('menu de contexto da árvore tem "Ver histórico"', await menu(linha('[data-path="b.txt"]'), 'Ver histórico') && /b\.txt/.test(await ev(() => document.querySelector('#expTimelineSum').textContent)));

  console.log('\n== limites ==');
  await ev(() => { const H = window.__nossoCode.HIST; H.juntar = 0; H.porArquivo = 3; window.__nossoCode.openFile('a.txt'); });
  for (const t of ['x1', 'x2', 'x3', 'x4']) await salvarCom(t);
  v = await versoes('a.txt');
  check('passa do limite por arquivo: saem as mais velhas', v.length === 3 && v[0] === 'salvo:x4', v.join());

  console.log('\n== pasta do PC ==');
  await ev(PASTA_FALSA);
  await ev(() => { const r = window.criarPastaFalsa('P'); r.escrever('a.txt', 'disco'); window.__pasta = r; });
  await ev(() => window.__nossoCode.loadFolder(window.__pasta)); await sleep(300);
  if (await modalAberto()) await responder(null);
  await ev(() => window.__nossoCode.openFile('a.txt'));
  await salvarCom('na pasta');
  v = await versoes('a.txt');
  check('na pasta do PC também guarda (lista separada do projeto do aparelho)', v.length === 1 && v[0] === 'salvo:na pasta', v.join());

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
