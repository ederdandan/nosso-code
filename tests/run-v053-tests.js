/* v0.5.3 (Fase 8): Explorador sempre em dia. Pasta falsa em memória:
   o que muda "por fora" aparece após voltar à janela, ↻ Atualizar ou a
   conferência automática; pasta vazia aparece; arquivo aberto sem alteração é
   trocado; com alteração pergunta (conflito); binário e bin/obj aparecem apagados. */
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

  console.log('\n== .gitignore ==');
  const gi = await ev(() => {
    const f = window.__nossoCode.criarFiltroGitignore('# comentário\nbin/\n*.log\n!guardar.log\n/raiz.txt\ndocs/**/*.tmp\nsegredos\n');
    return [f('bin', true), f('src/bin', true), f('bin', false), f('a/b/erro.log', false), f('guardar.log', false), f('raiz.txt', false), f('src/raiz.txt', false), f('docs/a/b/x.tmp', false), f('docs/x.tmp', false), f('segredos', true), f('app.js', false)];
  });
  check('pasta "bin/" em qualquer nível, mas não arquivo chamado bin', gi[0] && gi[1] && !gi[2], JSON.stringify(gi));
  check('*.log ignora, !guardar.log volta', gi[3] && !gi[4], JSON.stringify(gi));
  check('/raiz.txt só na raiz', gi[5] && !gi[6], JSON.stringify(gi));
  check('docs/**/*.tmp em qualquer profundidade', gi[7] && gi[8], JSON.stringify(gi));
  check('nome solto vale para pasta; app.js não é ignorado', gi[9] && !gi[10], JSON.stringify(gi));

  console.log('\n== Nova pasta no projeto do aparelho (fica guardada) ==');
  await ev(() => document.querySelector('#btnNewFolder').click()); await sleep(150);
  check('botão Nova pasta abre o pedido de nome', await modalAberto() && /Nova pasta/.test(await modalTitulo()));
  await responder('docs/vazia');
  check('pasta vazia aparece na árvore (compacta: docs/vazia numa linha)', await temLinha('[data-dir="docs/vazia"]'));
  await sleep(300);
  await abrir();
  check('depois de recarregar a página, a pasta vazia continua', (await nc(() => window.__nossoCode.pastas)).includes('docs/vazia'));
  check('botão ↻ no modo aparelho só explica (não quebra)', await ev(async () => { await window.__nossoCode.atualizarExplorador(); return document.querySelector('#toast').textContent; }).then(t => /já mostra tudo/.test(t)).catch(() => false));

  console.log('\n== abrir a pasta do PC (falsa) ==');
  await ev(PASTA_FALSA);
  await ev(() => {
    const r = window.criarPastaFalsa('MeuApp');
    r.escrever('index.html', '<h1>oi</h1>');
    r.escrever('src/app.js', 'console.log(1)');
    r.mkdir('vazia');
    r.escrever('img/logo.png', new Uint8Array([137, 80, 78, 71, 0, 1]));
    r.escrever('dados', new Uint8Array([1, 0, 2]));
    r.escrever('bin/Debug/app.dll', 'MZ');
    r.escrever('.git/HEAD', 'ref: refs/heads/main');
    r.escrever('.gitignore', 'segredos/\n*.local.json\n');
    r.escrever('segredos/chave.txt', 'x');
    r.escrever('config.local.json', '{}');
    window.__pasta = r;
  });
  check('abre a pasta', await ev(() => window.__nossoCode.loadFolder(window.__pasta)) === true);
  await sleep(300);
  if (await modalAberto()) await responder(null);
  const arqs = await nc(() => window.__nossoCode.files.map(f => f.path).sort());
  check('lê só os arquivos de texto', JSON.stringify(arqs) === JSON.stringify(['.gitignore', 'config.local.json', 'index.html', 'src/app.js']), JSON.stringify(arqs));
  check('pasta vazia aparece', await temLinha('[data-dir="vazia"]'));
  const extras = await nc(() => window.__nossoCode.extrasPasta.map(x => x.tipo + ':' + x.path).sort());
  check('binário (pela extensão e pelo conteúdo), bin e pasta do .gitignore ficam apagados', JSON.stringify(extras) === JSON.stringify(['binario:dados', 'binario:img/logo.png', 'ignorada:segredos', 'pulada:bin']), JSON.stringify(extras));
  check('na árvore com a classe "apagado"', await temLinha('.apagado[data-extra="bin"]') && await temLinha('.apagado[data-extra="dados"]') && await temLinha('.apagado[data-extra="segredos"]'));
  check('.git não aparece', !(await ev(() => [...document.querySelectorAll('#tree .tree-row')].some(r => /^\.git$/.test(r.textContent.trim())))));
  check('arquivo do .gitignore abre, mas apagado', await temLinha('.apagado[data-path="config.local.json"]'));
  await ev(() => document.querySelector('#tree [data-extra="dados"]').click()); await sleep(150);
  check('tocar no apagado explica por quê', await modalAberto() && /não é um arquivo de texto/.test(await ev(() => document.querySelector('#modalBody').textContent)));
  await responder(true);
  const modo = await nc(() => window.__nossoCode.vigiaModo());
  check('vigia ligada (do navegador ou conferência a cada 4 s)', modo === 'vigia' || modo === 'conferencia', modo);

  console.log('\n== mudanças feitas por fora ==');
  await ev(() => { window.__pasta.escrever('Novo/Program.cs', 'class P{}'); window.__pasta.mkdir('teste'); window.dispatchEvent(new Event('focus')); });
  check('ao voltar para a janela: arquivo e pasta novos aparecem', await esperar(async () => (await nc(() => window.__nossoCode.files.some(f => f.path === 'Novo/Program.cs'))) && await temLinha('[data-dir="teste"]')));
  await ev(() => window.__pasta.escrever('outro.txt', 'a'));
  await ev(() => document.querySelector('#btnRefreshTree').click());
  check('botão ↻ Atualizar traz o arquivo novo', await esperar(() => nc(() => window.__nossoCode.files.some(f => f.path === 'outro.txt'))));
  check('↻ avisa o que mudou', await esperar(() => ev(() => /Explorador atualizado: 1 novo/.test(document.querySelector('#toast').textContent))));
  if (modo === 'conferencia') {
    await ev(() => window.__pasta.escrever('auto.md', '# sozinho'));
    check('conferência automática acha o arquivo novo em até ~5 s', await esperar(() => nc(() => window.__nossoCode.files.some(f => f.path === 'auto.md')), 6000));
  }
  await ev(() => window.__pasta.apagar('outro.txt'));
  await ev(() => window.__nossoCode.atualizarExplorador());
  check('apagado por fora some da árvore', !(await nc(() => window.__nossoCode.files.some(f => f.path === 'outro.txt'))));
  const arvoreAntes = await ev(() => document.querySelector('#tree').innerHTML.length);
  const r0 = await ev(() => window.__nossoCode.relerPasta('conferencia').then(r => r && (r.novos.length + r.mudados.length + r.removidos.length)));
  check('releitura sem mudança não mexe em nada', r0 === 0 && arvoreAntes === await ev(() => document.querySelector('#tree').innerHTML.length), String(r0));

  console.log('\n== arquivo aberto ==');
  await ev(() => window.__nossoCode.openFile('index.html'));
  await ev(() => window.__pasta.escrever('index.html', '<h1>de fora</h1>'));
  await ev(() => window.__nossoCode.atualizarExplorador());
  check('aberto e sem alteração: troca sozinho pela versão do disco', await ev(() => window.__nossoCode.editor.getValue()) === '<h1>de fora</h1>' && (await nc(() => window.__nossoCode.dirty)).length === 0);
  await ev(() => window.__nossoCode.openFile('src/app.js'));
  await ev(() => { window.__nossoCode.editor.setValue('console.log("meu")'); window.__pasta.escrever('src/app.js', 'console.log("de fora")'); });
  await ev(() => { window.__nossoCode.relerPasta('botao'); });
  check('com alteração não salva: pergunta (conflito) em vez de trocar', await esperar(async () => await modalAberto() && /mudou fora/.test(await modalTitulo())));
  check('…e não gravou por cima no disco', await ev(() => window.__pasta.ler('src/app.js')) === 'console.log("de fora")');
  await responder(null);
  check('"Usar a do disco" abre a versão de fora', await esperar(async () => await ev(() => window.__nossoCode.editor.getValue()) === 'console.log("de fora")'));

  console.log('\n== Nova pasta na pasta do PC ==');
  await ev(() => document.querySelector('#btnNewFolder').click()); await sleep(150);
  await responder('src/Models');
  check('cria de verdade no disco', await ev(() => window.__pasta.existe('src/Models')));
  check('aparece na árvore', await temLinha('[data-dir="src/Models"]'));

  console.log('\n== limite de arquivos ajustável ==');
  await ev(() => { window.__nossoCode.showPanel('settings'); });
  await ev(() => { const r = window.__nossoCode.COMMANDS.find(c => c.id === 'settings'); r.run(); });
  check('Ajustes têm "Pasta do PC: ler até"', await ev(() => !!document.querySelector('#setFolderMax')));
  check('paleta tem Nova pasta e Atualizar o Explorador', await ev(() => ['newFolder', 'refreshExplorer'].every(id => window.__nossoCode.COMMANDS.some(c => c.id === id))));
  await ev(() => { window.__nossoCode.settings.folderMaxFiles = 100; const r = window.criarPastaFalsa('Grande'); for (let i = 0; i < 120; i++) r.escrever('f' + i + '.txt', 'x'); window.__grande = r; });
  await ev(() => window.__nossoCode.loadFolder(window.__grande)); await sleep(200);
  check('com limite 100, lê 100 e avisa o que ficou de fora', (await nc(() => window.__nossoCode.files.length)) === 100 && await modalAberto() && /limite de 100/.test(await ev(() => document.querySelector('#modalBody').textContent)));
  await responder(true);
  await ev(() => { window.__nossoCode.settings.folderMaxFiles = 400; });

  check('sem erros de página', errs.length === 0, errs.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
