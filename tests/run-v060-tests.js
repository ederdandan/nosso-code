/* v0.6.0 (Fase 11): editor no nível do VS Code. Aba de prévia, fixar e
   arrastar abas, comparar arquivos, prévia de Markdown, opções do Monaco,
   ao salvar, .editorconfig, fim de linha/codificação, zoom e busca com filtros. */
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

  const abas = () => ev(() => [...document.querySelectorAll('#tabs .tab')].map(t => t.dataset.path));
  await ev(() => { window.__nossoCode.useTemplate('T', [
    { path: 'a.js', content: 'let Nome = 1; // nome2\n' }, { path: 'b.js', content: 'const nome = 2;\n' },
    { path: 'c.md', content: '# Título\n\n**negrito** e [perigo](javascript:alert(1)) e [ok](https://exemplo.com) <script>x()</script>\n\n- [x] feito\n- [ ] falta\n\n| a | b |\n|---|---|\n| 1 | 2 |\n' },
    { path: 'd.txt', content: 'x' }]); });
  await sleep(150); await responder(true); await sleep(400);
  await ev(() => { document.querySelectorAll('#tabs .tab .close').forEach(b => b.click()); });

  console.log('\n== aba de prévia ==');
  await clicar(linha('[data-path="a.js"]'));
  check('um clique abre em itálico (prévia)', await nc(() => window.__nossoCode.abaPrevia) === 'a.js' && await ev(() => document.querySelector('#tabs .tab.previa').dataset.path === 'a.js'));
  await clicar(linha('[data-path="b.js"]'));
  check('o próximo clique troca a aba de prévia', JSON.stringify(await abas()) === '["b.js"]', JSON.stringify(await abas()));
  await ev(() => document.querySelector('#tree [data-path="b.js"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await clicar(linha('[data-path="c.md"]'));
  check('dois cliques fixam: a próxima abre ao lado', JSON.stringify(await abas()) === '["b.js","c.md"]', JSON.stringify(await abas()));
  await ev(() => window.__nossoCode.editor.setValue(window.__nossoCode.editor.getValue() + '\n'));
  check('editar também fixa', await nc(() => window.__nossoCode.abaPrevia) === null && !(await ev(() => !!document.querySelector('#tabs .tab.previa'))));

  console.log('\n== fixar e arrastar abas ==');
  await ev(() => window.__nossoCode.openFile('d.txt'));
  await ev(() => window.__nossoCode.alternarFixada('d.txt'));
  check('fixada vai para a esquerda com 📌', (await abas())[0] === 'd.txt' && await ev(() => document.querySelector('#tabs .tab.fixada .close').textContent === '📌'));
  await ev(() => {
    const dt = new DataTransfer(), t = p => document.querySelector('#tabs .tab[data-path="' + p + '"]');
    t('c.md').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    t('b.js').dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    t('b.js').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  check('arrastar uma aba sobre outra reordena', JSON.stringify(await abas()) === '["d.txt","c.md","b.js"]', JSON.stringify(await abas()));
  await ev(() => {
    const dt = new DataTransfer();
    document.querySelector('#tabs .tab[data-path="b.js"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    document.querySelector('#editorSplit').dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    document.querySelector('#editorSplit').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await sleep(200);
  check('soltar a aba no editor abre ao lado (dividido)', await nc(() => window.__nossoCode.splitOpen) && /b\.js/.test(await ev(() => document.querySelector('#splitTitle').textContent)));
  await ev(() => window.__nossoCode.toggleSplit());

  console.log('\n== comparar dois arquivos ==');
  await ev(() => { window.__nossoCode.selecionarParaComparar('a.js'); window.__nossoCode.compararCom('b.js'); });
  await sleep(300);
  check('abre o diff lado a lado', await ev(() => document.querySelector('#diffBackdrop').classList.contains('open') && /a\.js.*↔.*b\.js/.test(document.querySelector('#diffTitle').textContent)));
  await ev(() => document.querySelector('#btnCloseDiff').click());
  check('menu de contexto da árvore tem "Comparar com"', await menu(linha('[data-path="d.txt"]'), 'Comparar com') && await esperar(() => ev(() => document.querySelector('#diffBackdrop').classList.contains('open'))));
  await ev(() => document.querySelector('#btnCloseDiff').click());

  console.log('\n== prévia de Markdown ==');
  await ev(() => window.__nossoCode.openFile('c.md'));
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
  await sleep(200);
  const md = await ev(() => { const c = document.querySelector('#mdPreviewCorpo'); return { aberto: document.querySelector('#mdPreview').classList.contains('open'), h1: (c.querySelector('h1') || {}).textContent, forte: !!c.querySelector('strong'), js: [...c.querySelectorAll('a')].some(a => /javascript/i.test(a.getAttribute('href'))), ok: !!c.querySelector('a[href="https://exemplo.com"]'), script: !!c.querySelector('script'), tarefa: !!c.querySelector('input[type=checkbox][checked]'), tabela: !!c.querySelector('table td') }; });
  check('Ctrl+Shift+V abre a prévia ao lado', md.aberto && md.h1 === 'Título' && md.forte && md.tabela && md.tarefa, JSON.stringify(md));
  check('prévia segura: sem link javascript: e sem <script>', !md.js && md.ok && !md.script, JSON.stringify(md));
  await ev(() => window.__nossoCode.editor.setValue('# Mudou'));
  check('acompanha o que se digita', await esperar(() => ev(() => (document.querySelector('#mdPreviewCorpo h1') || {}).textContent === 'Mudou')));
  await ev(() => document.querySelector('#mdFechar').click());

  console.log('\n== opções do editor e ao salvar ==');
  await ev(() => { window.__nossoCode.COMMANDS.find(c => c.id === 'settings').run(); });
  await ev(() => { const c = document.querySelector('#setSticky'); c.checked = false; c.dispatchEvent(new Event('change')); });
  check('rolagem fixa desliga no Monaco', await ev(() => window.__nossoCode.editor.getOption(monaco.editor.EditorOption.stickyScroll).enabled === false));
  await ev(() => { const c = document.querySelector('#setWhitespace'); c.checked = true; c.dispatchEvent(new Event('change')); });
  check('mostrar espaços liga no Monaco', await ev(() => window.__nossoCode.editor.getOption(monaco.editor.EditorOption.renderWhitespace) === 'all'));
  await ev(() => { const s = window.__nossoCode.settings; s.trimTrailing = true; s.finalNewline = true; window.__nossoCode.openFile('a.js'); window.__nossoCode.editor.setValue('a  \nb\t'); });
  await ev(() => window.__nossoCode.COMMANDS.find(c => c.id === 'save').run()); await sleep(300);
  check('Ctrl+S tira espaços do fim e garante linha final', await ev(() => window.__nossoCode.contentOf('a.js')) === 'a\nb\n', JSON.stringify(await ev(() => window.__nossoCode.contentOf('a.js'))));
  await ev(() => { const s = window.__nossoCode.settings; s.trimTrailing = false; s.finalNewline = false; });

  console.log('\n== .editorconfig, fim de linha e codificação ==');
  await ev(() => { window.__nossoCode.useTemplate('E', [{ path: '.editorconfig', content: 'root = true\n[*]\nindent_style = tab\nindent_size = 4\n[*.{md,txt}]\nend_of_line = crlf\ninsert_final_newline = true\n' }, { path: 'x.js', content: 'a\n' }, { path: 'y.md', content: 'oi' }]); });
  await sleep(150); await responder(true); await sleep(300);
  const ec = await ev(() => window.__nossoCode.regrasEditorconfig('docs/y.md'));
  check('lê o .editorconfig por seção', ec.indent_style === 'tab' && ec.indent_size === '4' && ec.end_of_line === 'crlf' && !(await ev(() => window.__nossoCode.regrasEditorconfig('x.js').end_of_line)), JSON.stringify(ec));
  await ev(() => window.__nossoCode.openFile('x.js'));
  check('indentação do .editorconfig vale no editor', await ev(() => { const o = window.__nossoCode.editor.getModel().getOptions(); return o.insertSpaces === false && o.tabSize === 4; }));
  await ev(() => window.__nossoCode.openFile('y.md'));
  await ev(() => window.__nossoCode.COMMANDS.find(c => c.id === 'save').run()); await sleep(300);
  check('ao salvar: CRLF e linha final do .editorconfig', await ev(() => window.__nossoCode.contentOf('y.md')) === 'oi\r\n', JSON.stringify(await ev(() => window.__nossoCode.contentOf('y.md'))));
  check('barra de status mostra CRLF', await ev(() => !document.querySelector('#statusEol').hidden && document.querySelector('#statusEol').textContent === 'CRLF'));
  await ev(() => document.querySelector('#statusEol').click()); await sleep(80);
  await ev(() => [...document.querySelectorAll('#ctxMenu button')].find(b => b.textContent.startsWith('LF')).click()); await sleep(100);
  check('tocar troca para LF', await ev(() => window.__nossoCode.editor.getModel().getEOL() === '\n' && document.querySelector('#statusEol').textContent === 'LF'));
  await ev(() => document.querySelector('#statusLang').click()); await sleep(80);
  await ev(() => [...document.querySelectorAll('#ctxMenu button')].find(b => b.textContent === 'UTF-8 com BOM').click()); await sleep(100);
  check('tocar na codificação troca (UTF-8 com BOM)', /UTF-8 com BOM/.test(await ev(() => document.querySelector('#statusLang').textContent)));

  console.log('\n== zoom ==');
  const tecla2 = (key, extra = {}) => ev((k, x) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, ctrlKey: true, bubbles: true, cancelable: true }, x))), key, extra);
  await tecla2('=');
  check('Ctrl+= aumenta editor e interface', await ev(() => window.__nossoCode.editor.getOption(monaco.editor.EditorOption.fontSize)) === 15 && await ev(() => document.body.style.getPropertyValue('--ui-scale') === '1.1'));
  await tecla2('-'); await tecla2('-');
  check('Ctrl+- diminui', await ev(() => window.__nossoCode.settings.zoom) === -1);
  await tecla2('0');
  check('Ctrl+0 volta ao normal', await ev(() => window.__nossoCode.settings.zoom === 0 && window.__nossoCode.editor.getOption(monaco.editor.EditorOption.fontSize) === 14));

  console.log('\n== busca com filtros ==');
  await ev(() => { window.__nossoCode.useTemplate('B', [{ path: 'src/a.js', content: 'let Nome = 1;\nnome2\n' }, { path: 'b.js', content: 'nome\n' }, { path: 'c.cs', content: 'class Nome {}\n' }]); });
  await sleep(150); await responder(true); await sleep(300);
  const conta = q => ev(q => window.__nossoCode.countOccurrences(q).total, q);
  check('sem opções: ignora maiúsculas', await conta('nome') === 4);
  await ev(() => document.querySelector('#buscaCaixa').click());
  check('Aa: diferencia maiúsculas', await conta('nome') === 2);
  await ev(() => { document.querySelector('#buscaCaixa').click(); document.querySelector('#buscaPalavra').click(); });
  check('palavra inteira não pega "nome2"', await conta('nome') === 3);
  await ev(() => { document.querySelector('#buscaPalavra').click(); document.querySelector('#buscaRegex').click(); });
  check('regex funciona', await conta('n.me\\d') === 1);
  await ev(() => document.querySelector('#buscaRegex').click());
  await ev(() => { document.querySelector('#buscaIncluir').value = '*.js'; document.querySelector('#buscaExcluir').value = 'src/'; });
  check('incluir *.js e excluir src/', await conta('nome') === 1);
  await ev(() => { window.__nossoCode.showPanel('search'); const i = document.querySelector('#searchInput'); i.value = 'nome'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  check('a lista de resultados respeita os filtros', await ev(() => [...document.querySelectorAll('#searchResults .search-hit')].map(b => b.textContent).join('|')).then(t => /^b\.js:1/.test(t) && !/src\/a\.js/.test(t)));
  await ev(() => { document.querySelector('#buscaIncluir').value = ''; document.querySelector('#buscaExcluir').value = ''; });

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
