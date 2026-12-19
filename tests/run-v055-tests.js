/* v0.5.5 (Fase 10): Explorador completo. Cores do Git (lendo o .git/index da
   pasta), marcas de Problemas, filtro digitando, pastas compactas, Editores
   abertos e visualizador de imagens. */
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
  const linha = sel => `#tree ${sel}`;
  const clicar = (sel, mods = {}) => ev((s, m) => document.querySelector(s).dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, m))), sel, mods);
  const crypto = require('crypto');
  /* .git/index versão 2 de verdade: entradas com o SHA-1 do blob de cada arquivo */
  const blobSha = txt => { const b = Buffer.from(txt, 'utf8'); return crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + b.length + '\0'), b])).digest(); };
  const montarIndice = ents => {
    const partes = [];
    const cab = Buffer.alloc(12); cab.write('DIRC', 0); cab.writeUInt32BE(2, 4); cab.writeUInt32BE(ents.length, 8); partes.push(cab);
    for (const [nome, txt] of ents.sort((a, b) => a[0] < b[0] ? -1 : 1)) {
      const nb = Buffer.from(nome, 'utf8');
      const tam = Math.floor((62 + nb.length + 8) / 8) * 8;
      const e = Buffer.alloc(tam);
      blobSha(txt).copy(e, 40); e.writeUInt16BE(Math.min(nb.length, 0xfff), 60); nb.copy(e, 62);
      partes.push(e);
    }
    return [...Buffer.concat(partes)];
  };
  const PNG1 = [...Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')];
  const indice = montarIndice([['igual.txt', 'mesmo'], ['muda.txt', 'antes'], ['src/app.js', 'let a=1;'], ['crlf.txt', 'linha1\nlinha2\n']]);

  console.log('\n== cores do Git na pasta do PC (lendo .git/index) ==');
  await ev(PASTA_FALSA);
  await ev((idx, png) => {
    const r = window.criarPastaFalsa('ComGit');
    r.escrever('igual.txt', 'mesmo'); r.escrever('muda.txt', 'depois'); r.escrever('novo.txt', 'x');
    r.escrever('src/app.js', 'let a=2;'); r.escrever('crlf.txt', 'linha1\r\nlinha2\r\n');
    r.escrever('img/ponto.png', new Uint8Array(png));
    r.escrever('.git/index', new Uint8Array(idx));
    window.__pasta = r;
  }, indice, PNG1);
  await ev(() => window.__nossoCode.loadFolder(window.__pasta)); await sleep(300);
  if (await modalAberto()) await responder(null);
  check('lê o .git/index e acha M e U', await esperar(async () => JSON.stringify((await nc(() => window.__nossoCode.gitPasta)).sort()) === JSON.stringify([['muda.txt', 'M'], ['novo.txt', 'U'], ['src/app.js', 'M']])), JSON.stringify(await nc(() => window.__nossoCode.gitPasta)));
  check('modificado amarelo, novo verde (com a letra)', await temLinha('.git-m[data-path="muda.txt"]') && await temLinha('.git-u[data-path="novo.txt"]') && await ev(() => document.querySelector('#tree [data-path="muda.txt"] .deco').textContent === 'M'));
  check('igual e CRLF-só-no-disco não contam como mudança', !(await temLinha('.git-m[data-path="igual.txt"]')) && !(await temLinha('.git-m[data-path="crlf.txt"]')));
  check('pasta herda a cor', await temLinha('.git-m[data-dir="src"]'));
  await ev(() => { window.__nossoCode.openFile('muda.txt'); window.__nossoCode.editor.setValue('antes'); });
  check('voltar o texto ao do Git tira a marca', await esperar(async () => !(await temLinha('.git-m[data-path="muda.txt"]'))));

  console.log('\n== imagem ==');
  check('imagem não aparece apagada', await temLinha('[data-extra="img/ponto.png"]:not(.apagado)'));
  await clicar(linha('[data-extra="img/ponto.png"]'));
  check('clicar abre a imagem numa aba', await esperar(() => ev(() => !document.querySelector('#imgViewer').hidden && document.querySelector('#imgView').naturalWidth === 1)) && await ev(() => document.querySelector('#tabs .tab.active').textContent.includes('ponto.png')));
  check('a barra mostra o tamanho em pixels', /1 × 1 px/.test(await ev(() => document.querySelector('#imgInfo').textContent)));
  await ev(() => window.__nossoCode.openFile('igual.txt'));
  check('abrir um texto esconde a imagem', await ev(() => document.querySelector('#imgViewer').hidden));
  await ev(() => window.__nossoCode.openFile('img/ponto.png'));
  check('a aba da imagem volta a mostrar a imagem', await esperar(() => ev(() => !document.querySelector('#imgViewer').hidden)));
  await ev(() => { [...document.querySelectorAll('#tabs .tab')].find(t => t.textContent.includes('ponto.png')).querySelector('.close').click(); });
  check('fechar a aba fecha o visualizador', await ev(() => document.querySelector('#imgViewer').hidden && window.__nossoCode.imagemAtiva === null));

  console.log('\n== filtro digitando ==');
  await ev(() => document.querySelector('#tree').focus());
  for (const k of ['m', 'u', 'd']) await ev(k => document.querySelector('#tree').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })), k);
  check('digitar filtra a árvore', await ev(() => !document.querySelector('#treeFiltro').hidden && [...document.querySelectorAll('#tree .tree-row[data-path]')].map(r => r.dataset.path).join() === 'muda.txt'));
  check('o trecho achado fica marcado', await ev(() => document.querySelector('#tree [data-path="muda.txt"] mark').textContent === 'mud'));
  await ev(() => document.querySelector('#tree').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  check('Esc limpa o filtro', await ev(() => document.querySelector('#treeFiltro').hidden && document.querySelectorAll('#tree .tree-row[data-path]').length >= 5));

  console.log('\n== editores abertos ==');
  await ev(() => document.querySelector('#expOpenToggle').click());
  check('seção abre e lista as abas', await ev(() => getComputedStyle(document.querySelector('#openEditors')).display !== 'none' && document.querySelectorAll('#openEditors .aberto-item').length === document.querySelectorAll('#tabs .tab').length));
  await ev(() => { const it = [...document.querySelectorAll('#openEditors .aberto-item')].find(i => i.textContent.includes('muda.txt')); it.querySelector('.aberto-fechar').click(); });
  check('× fecha a aba', await ev(() => ![...document.querySelectorAll('#tabs .tab')].some(t => t.textContent.includes('muda.txt'))));
  await ev(() => document.querySelector('#expOpenToggle').click());

  console.log('\n== problemas e pastas compactas (projeto do aparelho) ==');
  await ev(() => { window.__nossoCode.useTemplate('T', [{ path: 'a/b/c/ruim.js', content: 'let = ;' }, { path: 'index.html', content: '<p>x</p>' }]); });
  await sleep(150); await responder(true); await sleep(400);
  check('pastas compactas: a/b/c numa linha', await temLinha('[data-dir="a/b/c"]') && !(await temLinha('[data-dir="a"]')) && await ev(() => document.querySelector('#tree [data-dir="a/b/c"]').textContent.includes('a/b/c')));
  await ev(() => window.__nossoCode.openFile('a/b/c/ruim.js'));
  check('arquivo com erro fica vermelho, com o número', await esperar(() => ev(() => { const r = document.querySelector('#tree [data-path="a/b/c/ruim.js"]'); return r && r.classList.contains('tem-erro') && /^\d+$/.test(r.querySelector('.deco').textContent); }), 8000));
  check('a pasta dele também', await temLinha('.tem-erro[data-dir="a/b/c"]'));
  await ev(() => { window.__nossoCode.settings.compactFolders = false; window.__nossoCode.showPanel('files'); window.__nossoCode.decorarArvore(); window.__nossoCode.ligarFiltroArvore(''); });
  check('desligado nos Ajustes: uma pasta por linha', await temLinha('[data-dir="a"]') && await temLinha('[data-dir="a/b"]'));
  await ev(() => { window.__nossoCode.settings.compactFolders = true; });

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
