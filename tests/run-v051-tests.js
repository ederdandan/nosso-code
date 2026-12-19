/* v0.5.1: barra lateral com largura livre e editor que volta a abrir quando
   o cache do Monaco estava estragado. */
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
  console.log('\n== service worker: cache do Monaco ==');
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  check('cache novo (runtime-v2) e o antigo é apagado na ativação', /nosso-code-runtime-v2/.test(sw) && /k\.startsWith\("nosso-code-runtime-"\) && k !== RUNTIME_CACHE/.test(sw));
  check('Monaco pedido em modo CORS e só resposta ok vai para o cache', /mode: "cors"/.test(sw) && /if \(res && res\.ok\) cache\.put/.test(sw) && !/res\.type === "opaque"/.test(sw));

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

  console.log('\n== barra lateral com largura livre ==');
  const larg = () => ev(() => Math.round(document.querySelector('#sidebar').getBoundingClientRect().width));
  const edLarg = () => ev(() => window.__nossoCode.editor.getLayoutInfo().width);
  check('começa com 264 px', await larg() === 264, await larg());
  const ed0 = await edLarg();
  const box = await (await page.$('#sidebarResizer')).boundingBox();
  check('alça de arrastar fica na borda da barra', box && Math.abs(box.x + box.width / 2 - (66 + 264)) <= 4, JSON.stringify(box));
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.down(); await page.mouse.move(box.x + 180, box.y + 200, { steps: 8 }); await page.mouse.up();
  await sleep(300);
  const w1 = await larg();
  check('arrastar 177 px para a direita alarga a barra', Math.abs(w1 - 441) <= 3, w1);
  check('o editor encolhe junto (sem ficar por baixo)', (await edLarg()) < ed0 - 150, `${ed0} → ${await edLarg()}`);
  await page.mouse.move(box.x + 177 + 3, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 177 + 3 - 291, box.y + 200, { steps: 5 }); await page.mouse.up(); await sleep(200);
  check('não fica menor que 180 px', await larg() === 180, await larg());
  /* v0.6.2: arrastar até quase zero fecha a barra; Ctrl+B volta com a largura de antes */
  const bx = await page.$eval('#sidebarResizer', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 200 }; });
  await page.mouse.move(bx.x, bx.y); await page.mouse.down(); await page.mouse.move(0, bx.y, { steps: 5 }); await page.mouse.up(); await sleep(200);
  check('arrastar até quase zero fecha a barra', await page.evaluate(() => document.body.classList.contains('hide-sidebar')));
  await page.evaluate(() => window.__nossoCode.COMMANDS.find(c => c.id === 'toggleSidebar').run()); await sleep(200);
  check('reabre com a largura de antes', await larg() === 180, await larg());
  const b2 = await (await page.$('#sidebarResizer')).boundingBox();
  await page.mouse.move(b2.x + 3, b2.y + 200); await page.mouse.down(); await page.mouse.move(1360, b2.y + 200, { steps: 5 }); await page.mouse.up(); await sleep(200);
  check('não passa de 70% da janela (o editor continua visível)', await larg() <= Math.round(1366 * 0.7) && await larg() >= 900, await larg());
  await ev(() => { const r = document.querySelector('#sidebarResizer'); r.focus(); });
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  check('teclado: Home volta ao padrão e → alarga 16 px', await larg() === 296, await larg());
  await page.keyboard.down('Shift'); await page.keyboard.press('ArrowLeft'); await page.keyboard.up('Shift');
  check('Shift+← estreita 60 px', await larg() === 236, await larg());
  await abrir();
  check('tamanho fica lembrado depois de recarregar', await larg() === 236, await larg());
  const b3 = await (await page.$('#sidebarResizer')).boundingBox();
  await page.mouse.click(b3.x + 3, b3.y + 200, { clickCount: 2 }); await sleep(200);
  check('duplo clique volta aos 264 px', await larg() === 264, await larg());
  await ev(() => document.body.classList.add('hide-sidebar'));
  check('barra escondida (Ctrl+B): a alça some junto', await ev(() => getComputedStyle(document.querySelector('#sidebarResizer')).display === 'none'));
  await ev(() => document.body.classList.remove('hide-sidebar'));
  await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true }); await sleep(300);
  check('no celular não há alça (a barra ocupa a tela toda)', await ev(() => getComputedStyle(document.querySelector('#sidebarResizer')).display === 'none'));
  await page.setViewport({ width: 1366, height: 860 }); await sleep(200);

  console.log('\n== Explorador no estilo do VS Code ==');
  await ev(() => window.__nossoCode.hideHome()); await sleep(200);
  await ev(() => { const n = window.__nossoCode; n.files.push({ path: 'src/app/util.js', content: '' }, { path: 'src/z.cs', content: '' }, { path: 'Leia.md', content: '' }); renderTree(); });
  const expl = await ev(() => ({ titulo: document.querySelector('#panel-files h2').textContent, botoesTexto: [...document.querySelectorAll('#panel-files .tool-btn')].length, linhas: [...document.querySelectorAll('#tree .tree-row')].map(r => r.textContent.trim()), alt: document.querySelector('#tree .tree-row').getBoundingClientRect().height, safety: getComputedStyle(document.querySelector('#expSafety')).display }));
  check('título "Explorador" e ações como ícones (sem botões de texto)', /explorador/i.test(expl.titulo) && expl.botoesTexto === 0, JSON.stringify(expl.titulo));
  check('pastas antes dos arquivos, sem emoji de pasta', expl.linhas[0] === 'src' && !expl.linhas.join('').includes('📁'), expl.linhas.join(' | '));
  check('linhas compactas (22 px, como no VS Code)', expl.alt <= 24, expl.alt);
  check('sem cópia nem lixeira, a seção do pé nem aparece', expl.safety === 'none');
  await ev(() => document.querySelector('#btnCollapseAll').click());
  check('"Recolher todas as pastas" fecha tudo', await ev(() => !document.querySelector('#tree .tree-row[data-path="src/z.cs"]')));
  await ev(() => window.__nossoCode.openFile('src/app/util.js'));
  check('abrir um arquivo revela a pasta dele na árvore', await ev(() => !!document.querySelector('#tree .tree-row.active[data-path="src/app/util.js"]')));
  const linhaZ = await page.$('#tree .tree-row[data-dir="src"]'); const bz = await linhaZ.boundingBox();
  await page.mouse.click(bz.x + 40, bz.y + 8, { button: 'right' }); await sleep(150);
  check('botão direito na pasta abre menu com "Novo arquivo nesta pasta"', await ev(() => document.querySelector('#ctxMenu.open') && document.querySelector('#ctxMenu').innerText.includes('Novo arquivo nesta pasta')));
  await page.keyboard.press('Escape');
  check('Esc fecha o menu', await ev(() => !document.querySelector('#ctxMenu.open')));

  console.log('\n== painéis de baixo com altura livre ==');
  await ev(() => document.querySelector('#consolePane').classList.add('open')); await sleep(200);
  const alt = () => ev(() => Math.round(document.querySelector('#consolePane').getBoundingClientRect().height));
  const a0 = await alt(); const rz = await (await page.$('#consolePane .pane-resizer')).boundingBox();
  await page.mouse.move(rz.x + 200, rz.y + 4); await page.mouse.down(); await page.mouse.move(rz.x + 200, rz.y - 150, { steps: 8 }); await page.mouse.up(); await sleep(250);
  check('puxar a borda do console para cima aumenta a altura', Math.abs((await alt()) - (a0 + 154)) <= 4, `${a0} → ${await alt()}`);
  await page.mouse.move(rz.x + 200, rz.y - 146); await page.mouse.down(); await page.mouse.move(rz.x + 200, 10, { steps: 6 }); await page.mouse.up(); await sleep(200);
  check('não engole o editor (para antes do topo)', await ev(() => window.__nossoCode.editor.getLayoutInfo().height >= 60), await ev(() => window.__nossoCode.editor.getLayoutInfo().height));
  const rz2 = await (await page.$('#consolePane .pane-resizer')).boundingBox();
  await page.mouse.click(rz2.x + 200, rz2.y + 4, { clickCount: 2 }); await sleep(200);
  check('duplo clique volta à altura padrão', await alt() === 190, await alt());
  await ev(() => document.querySelector('#consolePane').classList.remove('open'));
  await ev(() => { window.__nossoCode.abrirTerminal(); }); await sleep(200);
  check('Saída do .NET também tem alça de altura', await ev(() => !!document.querySelector('#runPane .pane-resizer')));
  const term = await ev(() => ({ prefixo: document.querySelector('#termPrompt').textContent, botao: !!document.querySelector('#btnTermRun'), dentro: !!document.querySelector('#runBody #termRow') }));
  check('terminal fica dentro da saída, com prompt (sem rodapé "dotnet" nem botão Rodar)', term.dentro && !term.botao && term.prefixo.endsWith('>') && term.prefixo !== 'dotnet', JSON.stringify(term));
  await ev(() => document.querySelector('#runPane').classList.remove('open'));

  console.log('\n== editor que não carregou ==');
  check('"Tentar de novo" tem ação própria (apaga só o cache do Monaco)', await ev(() => !!document.querySelector('#btnFallbackRetry') && !document.querySelector('#btnFallbackRetry').getAttribute('onclick')));
  await ev(() => { document.querySelector('#editorFallback').style.display = 'flex'; });
  const projetoAntes = await ev(() => window.__nossoCode.files.length);
  await ev(async () => { const c = await caches.open('nosso-code-runtime-v1'); await c.put('/teste-velho', new Response('x')); });
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), ev(() => document.querySelector('#btnFallbackRetry').click())]);
  await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  check('apaga o cache velho do Monaco e recarrega', !(await ev(async () => (await caches.keys()).includes('nosso-code-runtime-v1'))));
  check('o projeto continua lá', await ev(() => window.__nossoCode.files.length) === projetoAntes);
  check('editor abre e o aviso fica escondido', await ev(() => getComputedStyle(document.querySelector('#editorFallback')).display === 'none'));
  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
