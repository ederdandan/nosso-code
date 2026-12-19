/* v0.5.4 (Fase 9): mexer em arquivos na pasta do PC e arrastar e soltar.
   Pasta falsa em memória (tests/pasta-falsa.js): renomear, mover, excluir com
   Desfazer, arrastar com DragEvent sintético, soltar arquivo de fora, colar
   com nome repetido, seleção múltipla e toque longo. */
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

  await ev(PASTA_FALSA);
  await ev(() => {
    const r = window.criarPastaFalsa('Projeto');
    r.escrever('src/a.cs', 'class A{}');
    r.escrever('src/b.cs', 'class B{}');
    r.escrever('docs/leia.md', '# leia');
    r.escrever('img/logo.png', new Uint8Array([137, 80, 78, 71, 0, 9, 9]));
    r.mkdir('dest');
    r.escrever('x.txt', 'raiz');
    r.escrever('dest/x.txt', 'antigo');
    window.__pasta = r;
  });
  await ev(() => window.__nossoCode.loadFolder(window.__pasta)); await sleep(300);
  if (await modalAberto()) await responder(null);

  console.log('\n== modo pasta: renomear ==');
  await ev(() => window.__nossoCode.openFile('src/a.cs'));
  check('Renomear e Excluir ligados na pasta do PC', await ev(() => !document.querySelector('#btnRename').disabled && !document.querySelector('#btnDelete').disabled));
  await ev(() => document.querySelector('#btnRename').click()); await sleep(150);
  await responder('src/Alfa.cs'); await sleep(300);
  let d = await disco();
  check('arquivo renomeado no disco', d.includes('src/Alfa.cs') && !d.includes('src/a.cs'), d.join(','));
  check('aba e arquivo aberto seguem o nome novo', await nc(() => window.__nossoCode.activePath) === 'src/Alfa.cs' && await ev(() => document.querySelector('#tabs').textContent.includes('Alfa.cs')));
  await clicar(linha('[data-dir="docs"]'));
  await tecla(linha('[data-dir="docs"]'), 'F2'); await sleep(150);
  check('F2 numa pasta pede o nome novo dela', /Renomear pasta/.test(await modalTitulo()));
  await responder('documentos'); await sleep(300);
  d = await disco();
  check('pasta renomeada no disco, com o que tinha dentro', d.includes('documentos/leia.md') && !d.includes('docs/'), d.join(','));
  check('arquivos dela seguem o caminho novo', (await arqs()).includes('documentos/leia.md'));

  console.log('\n== arrastar dentro da árvore ==');
  const marcou = await arrastar(linha('[data-path="src/b.cs"]'), linha('[data-dir="dest"]'));
  check('pasta de destino fica destacada', marcou);
  await sleep(400);
  d = await disco();
  check('arquivo arrastado para a pasta: movido no disco', d.includes('dest/b.cs') && !d.includes('src/b.cs'), d.join(','));
  await ev(() => { window.__pasta.filhos.get('img').move = undefined; }); // navegador sem move() para pasta: copia e apaga
  await arrastar(linha('[data-dir="img"]'), linha('[data-dir="dest"]')); await sleep(400);
  d = await disco();
  const png = await ev(async () => { const h = await (await (await window.__pasta.getDirectoryHandle('dest')).getDirectoryHandle('img')).getFileHandle('logo.png'); return [...new Uint8Array(await (await h.getFile()).arrayBuffer())].join(','); }).catch(() => '');
  check('pasta com binário movida mesmo sem move() (copia e apaga), bytes intactos', d.includes('dest/img/logo.png') && !d.includes('img/') && png === '137,80,78,71,0,9,9', d.join(',') + ' | ' + png);
  await ev(() => window.__nossoCode.loadFolder(window.__pasta)); await sleep(200); if (await modalAberto()) await responder(null);
  await ev(() => document.querySelector('#btnCollapseAll').click());
  check('recolhida, dest some da vista', !(await temLinha('[data-path="dest/b.cs"]')));
  const dt0 = await ev(() => {
    const dt = new DataTransfer(); window.__dt = dt;
    document.querySelector('#tree [data-path="x.txt"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    document.querySelector('#tree [data-dir="dest"]').dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  });
  await sleep(800);
  check('segurar em cima de pasta recolhida abre a pasta', dt0 && await temLinha('[data-path="dest/b.cs"]'));
  await ev(() => document.querySelector('#tree [data-dir="dest"]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })));
  await sleep(200);
  check('mesmo nome no destino: pergunta antes', await modalAberto() && /mesmo nome/.test(await modalTitulo()));
  await responder(null); await sleep(200);
  check('"Pular esses" não mexe em nada', await ev(() => window.__pasta.ler('dest/x.txt')) === 'antigo' && await ev(() => window.__pasta.existe('x.txt')));
  await arrastar(linha('[data-path="x.txt"]'), linha('[data-dir="dest"]')); await sleep(200);
  await responder(true); await sleep(400);
  check('"Substituir" troca e o antigo vai para a lixeira', await ev(() => window.__pasta.ler('dest/x.txt')) === 'raiz' && !(await ev(() => window.__pasta.existe('x.txt'))) && await ev(() => window.__nossoCode.trash.some(t => t.path === 'dest/x.txt' && t.content === 'antigo')));
  await arrastar(linha('[data-path="dest/b.cs"]'), null); await sleep(400);
  check('soltar no vazio da árvore move para a raiz', await ev(() => window.__pasta.existe('b.cs')));

  console.log('\n== excluir com Desfazer (pasta do PC) ==');
  await ev(() => window.__nossoCode.openFile('src/Alfa.cs'));
  await ev(() => document.querySelector('#btnDelete').click()); await sleep(150);
  check('pede confirmação (apaga de verdade no disco)', await modalAberto() && /Excluir/.test(await modalTitulo()) && /pasta do PC/.test(await ev(() => document.querySelector('#modalBody').textContent)));
  await responder(true); await sleep(400);
  check('arquivo some do disco e vai para a lixeira', !(await ev(() => window.__pasta.existe('src/Alfa.cs'))) && await ev(() => window.__nossoCode.trash.some(t => t.path === 'src/Alfa.cs')));
  check('Desfazer volta o arquivo no disco', await desfazerToast() && await esperar(() => ev(() => window.__pasta.ler('src/Alfa.cs') === 'class A{}')));
  check('…e no Explorador', await esperar(() => nc(() => window.__nossoCode.files.some(f => f.path === 'src/Alfa.cs'))));
  await ev(() => { window.__nossoCode.excluirItens(['dest/img']); }); await sleep(150);
  await responder(true); await sleep(400);
  check('excluir pasta com binário', !(await ev(() => window.__pasta.existe('dest/img'))));
  await desfazerToast(); await sleep(500);
  const png2 = await ev(() => window.__pasta.existe('dest/img/logo.png'));
  check('Desfazer traz a pasta e o binário de volta', png2);

  console.log('\n== copiar, recortar, colar e duplicar ==');
  await clicar(linha('[data-path="src/Alfa.cs"]'));
  await tecla(linha('[data-path="src/Alfa.cs"]'), 'c', { ctrlKey: true });
  await clicar(linha('[data-dir="dest"]'));
  await tecla(linha('[data-dir="dest"]'), 'v', { ctrlKey: true }); await sleep(400);
  check('Ctrl+C e Ctrl+V copiam para a pasta', await ev(() => window.__pasta.ler('dest/Alfa.cs')) === 'class A{}' && await ev(() => window.__pasta.existe('src/Alfa.cs')));
  await tecla(linha('[data-dir="dest"]'), 'v', { ctrlKey: true }); await sleep(400);
  check('colar de novo: "(cópia)" no nome', await ev(() => window.__pasta.existe('dest/Alfa (cópia).cs')));
  check('Duplicar pelo menu de contexto', await menu(linha('[data-path="src/Alfa.cs"]'), 'Duplicar') && await esperar(() => ev(() => window.__pasta.existe('src/Alfa (cópia).cs'))));
  await clicar(linha('[data-path="b.cs"]'));
  await tecla(linha('[data-path="b.cs"]'), 'x', { ctrlKey: true });
  check('recortado aparece marcado', await temLinha('.recortado[data-path="b.cs"]'));
  await clicar(linha('[data-dir="src"]'));
  await tecla(linha('[data-dir="src"]'), 'v', { ctrlKey: true }); await sleep(400);
  check('Ctrl+X e Ctrl+V movem', await ev(() => window.__pasta.existe('src/b.cs') && !window.__pasta.existe('b.cs')));

  console.log('\n== seleção múltipla ==');
  await clicar(linha('[data-path="src/Alfa.cs"]'));
  await clicar(linha('[data-path="src/b.cs"]'), { ctrlKey: true });
  check('Ctrl+clique soma à seleção', JSON.stringify((await nc(() => window.__nossoCode.selecao)).sort()) === JSON.stringify(['src/Alfa.cs', 'src/b.cs']) && await temLinha('.selecionado[data-path="src/b.cs"]'));
  await arrastar(linha('[data-path="src/b.cs"]'), linha('[data-dir="documentos"]')); await sleep(500);
  check('arrastar a seleção move os dois', await ev(() => window.__pasta.existe('documentos/Alfa.cs') && window.__pasta.existe('documentos/b.cs') && !window.__pasta.existe('src/b.cs')));
  await clicar(linha('[data-path="documentos/Alfa.cs"]'));
  await clicar(linha('[data-path="documentos/leia.md"]'), { shiftKey: true });
  const sel3 = await nc(() => window.__nossoCode.selecao);
  check('Shift+clique seleciona o intervalo', sel3.length === 3, JSON.stringify(sel3));
  await tecla(linha('[data-path="documentos/leia.md"]'), 'Delete'); await sleep(150);
  check('Delete com seleção: pergunta pelos 3', /Excluir 3 itens/.test(await modalTitulo()));
  await responder(true); await sleep(400);
  check('os 3 somem do disco', await ev(() => !window.__pasta.existe('documentos/Alfa.cs') && !window.__pasta.existe('documentos/b.cs') && !window.__pasta.existe('documentos/leia.md')));

  console.log('\n== soltar arquivo vindo do Windows ==');
  const soltar = (sel, nome, texto) => ev((s, n, t) => {
    const dt = new DataTransfer(); dt.items.add(new File([t], n, { type: 'text/plain' }));
    const b = s ? document.querySelector(s) : document.querySelector('#tree');
    b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, sel, nome, texto);
  await soltar(linha('[data-dir="dest"]'), 'externo.txt', 'de fora');
  check('arquivo solto na pasta é gravado nela', await esperar(() => ev(() => window.__pasta.ler('dest/externo.txt') === 'de fora')));
  await soltar(linha('[data-dir="dest"]'), 'externo.txt', 'de fora 2'); await sleep(300);
  check('mesmo nome: pergunta antes de substituir', await modalAberto() && /Substituir/.test(await modalTitulo()));
  await responder(true);
  check('substitui depois do sim', await esperar(() => ev(() => window.__pasta.ler('dest/externo.txt') === 'de fora 2')));

  console.log('\n== soltar uma pasta na janela ==');
  await ev(() => { const r = window.criarPastaFalsa('OutraPasta'); r.escrever('oi.txt', 'oi'); window.__outra = r; window.__nossoCode.oferecerAbrirPasta('OutraPasta', Promise.resolve(r)); });
  await sleep(200);
  check('oferece abrir como projeto', await modalAberto() && /Abrir a pasta/.test(await modalTitulo()));
  await responder(true); await sleep(500);
  check('abre a pasta solta', await nc(() => window.__nossoCode.files.map(f => f.path).join()) === 'oi.txt');

  console.log('\n== projeto do aparelho (sem pasta do PC) ==');
  await ev(() => { window.__nossoCode.useTemplate('Teste', [{ path: 'index.html', content: '<p>a</p>' }, { path: 'js/app.js', content: '1' }]); });
  await sleep(150); await responder(true); await sleep(400);
  await ev(() => window.__nossoCode.moverItens(['js/app.js'], '')); await sleep(300);
  check('mover arquivo', (await arqs()).join() === 'app.js,index.html');
  await ev(() => window.__nossoCode.copiarItens(['app.js'], '')); await sleep(300);
  check('duplicar com "(cópia)"', (await arqs()).includes('app (cópia).js'));
  await ev(() => { window.__nossoCode.renomearItem('js'); }); await sleep(150);
  await responder('scripts'); await sleep(300);
  check('renomear pasta vazia', (await nc(() => window.__nossoCode.pastas)).includes('scripts'));
  await ev(() => window.__nossoCode.moverItens(['app.js', 'app (cópia).js'], 'scripts')); await sleep(300);
  await ev(() => { window.__nossoCode.excluirItens(['scripts']); }); await sleep(150);
  await responder(true); await sleep(300);
  check('excluir pasta', (await arqs()).join() === 'index.html');
  await desfazerToast(); await sleep(400);
  check('Desfazer traz a pasta com os arquivos', (await arqs()).join() === 'index.html,scripts/app (cópia).js,scripts/app.js', (await arqs()).join());

  console.log('\n== celular: segurar o dedo ==');
  await ev(() => { const r = document.querySelector('#tree [data-path="index.html"]'); const b = r.getBoundingClientRect(); r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: b.x + 20, clientY: b.y + 5 })); });
  await sleep(750);
  check('abre o menu com "Mover para…"', await ev(() => document.querySelector('#ctxMenu').classList.contains('open') && [...document.querySelectorAll('#ctxMenu button')].some(b => b.textContent.startsWith('Mover para'))));
  await ev(() => { [...document.querySelectorAll('#ctxMenu button')].find(b => b.textContent.startsWith('Mover para')).click(); }); await sleep(100);
  await ev(() => { [...document.querySelectorAll('#ctxMenu button')].find(b => b.textContent.includes('scripts')).click(); }); await sleep(400);
  check('"Mover para…" → pasta move o arquivo', (await arqs()).includes('scripts/index.html'));

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
