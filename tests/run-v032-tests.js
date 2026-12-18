/* Testes v0.3.2 — auditoria técnica: cada bug corrigido tem um teste que
   falhava antes. Desktop 1280, Monaco real (CDN ou MONACO_LOCAL). */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const DIR = path.join(__dirname, '..');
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
async function interceptCdn(page) {
  await page.setRequestInterception(true);
  page.on('request', req => {
    const m = req.url().match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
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

/* pasta falsa com estado: File de verdade, bytes gravados guardados, mtime muda */
function installFakeFolder(page, spec) {
  return page.evaluate(spec => {
    window.__disk = {};
    const mkFile = (name, bytes) => {
      const st = { data: new Uint8Array(bytes), mtime: 1000 };
      window.__disk[name] = st;
      return {
        kind: 'file', name,
        getFile: async () => new File([st.data], name, { lastModified: st.mtime }),
        createWritable: async () => ({
          write: async t => { st.data = typeof t === 'string' ? new TextEncoder().encode(t) : new Uint8Array(t); },
          close: async () => { st.mtime++; },
        }),
      };
    };
    const mkDir = (name, entries) => ({ kind: 'directory', name, values: async function* () { for (const e of entries) yield e; } });
    const entries = spec.files.map(f => mkFile(f.name, f.bytes));
    for (let i = 0; i < (spec.extra || 0); i++) entries.push(mkFile('extra-' + i + '.txt', [120]));
    const fake = mkDir(spec.dir, entries);
    Object.defineProperty(window, 'showDirectoryPicker', { value: async () => fake, configurable: true });
  }, spec);
}
const bytesOf = s => [...Buffer.from(s, 'utf8')];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const URL = BASE + '/nosso-code-simulador.html';
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await interceptCdn(page);
  const pageErrors = [];
  /* "Canceled" é ruído conhecido do Monaco; naoExiste é o erro proposital do código da prévia */
  page.on('pageerror', e => { if (!/Canceled|naoExiste/.test(e.message)) pageErrors.push(e.message); });
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const waitMonaco = () => page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  const toastText = () => ev(() => document.querySelector('#toast').innerText);
  const modalOpen = () => ev(() => document.querySelector('#modalBackdrop').classList.contains('open'));
  const modalTitle = () => ev(() => document.querySelector('#modalTitle').textContent);
  const setModel = (p, v) => ev((p, v) => {
    window.__nossoCode.openFile(p);
    const m = monaco.editor.getModels().find(x => decodeURIComponent(x.uri.path) === '/workspace/' + p);
    m.setValue(v);
  }, p, v);

  /* ---------- migração localStorage -> IndexedDB ---------- */
  console.log('\n== armazenamento: migração para IndexedDB ==');
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE + '/version.json');
  await ev(() => {
    localStorage.setItem('nosso-code-workspace-v1', JSON.stringify({ files: [{ path: 'migrado.txt', content: 'veio do localStorage' }], openTabs: ['migrado.txt'], activePath: 'migrado.txt' }));
    localStorage.setItem('nosso-code-ui-v1', JSON.stringify({ started: true, edited: true }));
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await waitMonaco(); await sleep(600);
  check('projeto antigo do localStorage aparece', await ev(() => window.__nossoCode.files.some(f => f.path === 'migrado.txt')));
  check('migração tira o projeto do localStorage', await ev(() => localStorage.getItem('nosso-code-workspace-v1') === null));
  check('IndexedDB ativo', await ev(() => window.__nossoCode.storeReady()));
  const ver = JSON.parse(fs.readFileSync(path.join(DIR, 'version.json'), 'utf8')).version;
  check('versão única: selo = version.json', await ev(() => document.querySelector('#versionBadge').textContent) === 'v' + ver);

  /* ---------- encoding ---------- */
  console.log('\n== encoding preservado ==');
  const enc = await ev(() => {
    const N = window.__nossoCode;
    const latin = N.decodeBytes(new Uint8Array([0x61, 0xE7, 0xE3, 0x6F])); // "açao" em Windows-1252
    const latinBack = Array.from(N.encodeFile({ path: 'x', content: latin.content, encoding: latin.encoding }));
    const bom = N.decodeBytes(new Uint8Array([0xEF, 0xBB, 0xBF, 0x41]));
    const bomBack = Array.from(N.encodeFile({ path: 'y', content: bom.content, bom: bom.bom }));
    const f = { path: 'z.txt', content: 'é 🎉', encoding: 'windows-1252' };
    const emojiBytes = Array.from(N.encodeFile(f));
    return { latin, latinBack, bom, bomBack, emojiEnc: f.encoding || 'utf-8', emojiBytes };
  });
  check('Latin-1 lido sem �', enc.latin.content === 'a\u00e7\u00e3o' && enc.latin.encoding === 'windows-1252', JSON.stringify(enc.latin));
  check('Latin-1 gravado com os mesmos bytes', JSON.stringify(enc.latinBack) === JSON.stringify([0x61, 0xE7, 0xE3, 0x6F]), JSON.stringify(enc.latinBack));
  check('BOM detectado e fora do texto', enc.bom.content === 'A' && enc.bom.bom === true);
  check('BOM preservado ao gravar', JSON.stringify(enc.bomBack) === JSON.stringify([0xEF, 0xBB, 0xBF, 0x41]));
  check('caractere fora do Windows-1252 vira UTF-8 (sem perder)', enc.emojiEnc === 'utf-8' && enc.emojiBytes.length > 4);

  /* ---------- prévia ---------- */
  console.log('\n== prévia ==');
  await ev(() => document.querySelector('#homeTemplates') && window.__nossoCode.hideHome());
  await ev(() => {
    const N = window.__nossoCode;
    N.files.length = 0;
    N.files.push(
      { path: 'index.html', content: '<!DOCTYPE html><html><head><link rel="stylesheet" href="css/tema.css"></head><body><h1>x</h1><script src="./js/util.js"></script><script src="js/erro.js"></script></body></html>' },
      { path: 'css/tema.css', content: 'h1{color:rgb(1, 2, 3)}' },
      { path: 'js/util.js', content: 'const preco = `R$${10}`; const amp = "$&"; const dd = "$$";\nconsole.log("util", preco, amp, dd);' },
      { path: 'js/erro.js', content: '// linha 1\n// linha 2\nnaoExiste();' },
    );
  });
  const doc = await ev(() => window.__nossoCode.buildPreview());
  check('prévia mantém "R$${10}", "$&" e "$$" intactos', doc.includes('`R$${10}`') && doc.includes('"$&"') && doc.includes('"$$"'));
  check('prévia embute CSS de outra pasta', doc.includes('rgb(1, 2, 3)'));
  check('prévia embute vários JS locais', doc.includes('console.log("util"') && doc.includes('naoExiste();'));
  await ev(() => { document.querySelector('#consoleLog').innerHTML = ''; window.__nossoCode.refreshPreview(); });
  await sleep(1500);
  const log = await ev(() => document.querySelector('#consoleLog').innerText);
  check('console da prévia mostra o log com $ intacto', log.includes('util R$10 $& $$'), log.slice(0, 300));
  check('erro aponta arquivo:linha certos (js/erro.js:3)', log.includes('js/erro.js:3'), log.slice(0, 300));
  check('link do erro é clicável', await ev(() => !!document.querySelector('#consoleLog .console-link')));
  await ev(() => window.postMessage({ __nossoCodeConsole: true, kind: 'log', text: 'MENSAGEM-FALSA' }, '*'));
  await sleep(300);
  check('mensagem de fora da prévia é ignorada', !(await ev(() => document.querySelector('#consoleLog').innerText)).includes('MENSAGEM-FALSA'));

  /* ---------- substituir com $ ---------- */
  console.log('\n== substituir em todos com $ ==');
  await ev(() => {
    window.__nossoCode.files.push({ path: 'preco.txt', content: 'valor: DOLAR' });
    window.__nossoCode.showPanel('search');
    document.querySelector('#searchInput').value = 'DOLAR';
    document.querySelector('#replaceInput').value = 'US$$ e $&';
  });
  await ev(() => document.querySelector('#btnReplaceAll').click()); await sleep(400);
  await ev(() => document.querySelector('#modalOk').click()); await sleep(800);
  check('substituto com "$$" e "$&" entra literal', await ev(() => window.__nossoCode.contentOf('preco.txt')) === 'valor: US$$ e $&',
    await ev(() => window.__nossoCode.contentOf('preco.txt')));

  /* ---------- modo pasta: grava TODOS os editados ---------- */
  console.log('\n== modo pasta ==');
  await installFakeFolder(page, { dir: 'pasta-teste', files: [
    { name: 'a.txt', bytes: bytesOf('arquivo A') },
    { name: 'b.txt', bytes: bytesOf('arquivo B') },
    { name: 'latin.txt', bytes: [0x61, 0xE7, 0xE3, 0x6F] },
    { name: 'bom.cs', bytes: [0xEF, 0xBB, 0xBF, ...bytesOf('class X {}')] },
  ] });
  await ev(() => document.querySelector('#btnOpenFolder2').click());
  await sleep(1500);
  if (await modalOpen()) { await ev(() => document.querySelector('#modalOk').click()); await sleep(400); }
  check('pasta aberta', await ev(() => window.__nossoCode.mode) === 'folder');
  await ev(() => ['a.txt', 'b.txt', 'latin.txt', 'bom.cs'].forEach(p => window.__nossoCode.openFile(p)));
  await sleep(300);
  await setModel('a.txt', 'A editado');
  await setModel('b.txt', 'B editado');
  await sleep(1800);
  const disk = await ev(() => Object.fromEntries(Object.entries(window.__disk).map(([k, v]) => [k, Array.from(v.data)])));
  const dtext = k => Buffer.from(disk[k]).toString('utf8');
  check('edição rápida em 2 arquivos grava OS DOIS no disco', dtext('a.txt') === 'A editado' && dtext('b.txt') === 'B editado',
    dtext('a.txt') + ' | ' + dtext('b.txt'));
  await setModel('latin.txt', 'ação!');
  await setModel('bom.cs', 'class Y {}');
  await sleep(1800);
  const disk2 = await ev(() => Object.fromEntries(Object.entries(window.__disk).map(([k, v]) => [k, Array.from(v.data)])));
  check('arquivo Latin-1 continua Latin-1 no disco', JSON.stringify(disk2['latin.txt']) === JSON.stringify([0x61, 0xE7, 0xE3, 0x6F, 0x21]), JSON.stringify(disk2['latin.txt']));
  check('arquivo com BOM continua com BOM', JSON.stringify(disk2['bom.cs'].slice(0, 3)) === JSON.stringify([0xEF, 0xBB, 0xBF]) &&
    Buffer.from(disk2['bom.cs'].slice(3)).toString() === 'class Y {}');
  check('barra de status mostra o encoding', (await ev(() => document.querySelector('#statusLang').textContent)).includes('UTF-8 com BOM'));

  // conflito: outro programa mexeu no arquivo
  await ev(() => { const st = window.__disk['a.txt']; st.data = new TextEncoder().encode('mudado lá fora'); st.mtime += 50; });
  await setModel('a.txt', 'minha versão');
  await sleep(1500);
  check('conflito: não grava por cima e pergunta', await modalOpen() && /mudou fora/i.test(await modalTitle()),
    await modalTitle());
  check('conflito: disco intacto enquanto pergunta', await ev(() => new TextDecoder().decode(window.__disk['a.txt'].data)) === 'mudado lá fora');
  await ev(() => document.querySelector('#modalCancel').click()); await sleep(800);
  check('“usar a do disco” abre a versão do disco', await ev(() => window.__nossoCode.contentOf('a.txt')) === 'mudado lá fora');
  check('“usar a do disco” guarda a minha na lixeira', await ev(() => window.__nossoCode.trash.some(t => t.path === 'a.txt' && t.content === 'minha versão')));

  // Ctrl+S honesto: só diz "Salvo" se salvou
  await ev(() => { window.__disk['b.txt'].mtime += 9; });
  await setModel('b.txt', 'outra');
  await ev(() => window.__nossoCode.saveNow()); await sleep(600);
  check('Ctrl+S com falha não mostra "Salvo"', !/^Salvo/.test(await toastText()), await toastText());
  await ev(() => document.querySelector('#modalOk').click()); await sleep(1000);
  check('“gravar a minha versão” grava por cima', await ev(() => new TextDecoder().decode(window.__disk['b.txt'].data)) === 'outra');

  // pasta grande: avisa o que ficou de fora
  await installFakeFolder(page, { dir: 'pasta-grande', files: [{ name: 'um.txt', bytes: bytesOf('1') }], extra: 405 });
  await ev(() => document.querySelector('#btnOpenFolder2').click());
  await sleep(3000);
  check('pasta com mais de 400 arquivos avisa o limite', await modalOpen() && /nem tudo/i.test(await modalTitle()), await modalTitle());
  await ev(() => document.querySelector('#modalOk').click()); await sleep(300);

  // recarregar: oferece reabrir a pasta
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(600);
  check('ao recarregar, oferece reabrir a pasta', await ev(() => {
    const b = document.querySelector('#homeReopenFolder');
    return !document.querySelector('#home').classList.contains('hidden') && b && b.style.display !== 'none' && b.textContent.includes('pasta-grande');
  }));
  await ev(() => document.querySelector('#homeContinue').click()); await sleep(500);

  /* ---------- cópia de segurança honesta ---------- */
  console.log('\n== cópia de segurança ==');
  await ev(() => { window.__nossoCode.files.push({ path: 'marcador.txt', content: 'projeto que não pode sumir' }); });
  await ev(() => window.__nossoCode.persist()); await sleep(300);
  await ev(() => { window.__nossoCode.showPanel('templates'); document.querySelector('.tpl-card').click(); });
  await sleep(400); await ev(() => document.querySelector('#modalOk').click()); await sleep(1200);
  check('trocou para o modelo', await ev(() => !window.__nossoCode.files.some(f => f.path === 'marcador.txt')));
  // outra cópia entra no meio: o "Desfazer" tem que voltar para a CERTA
  await ev(() => { window.__nossoCode.backupProject('cópia intrusa'); }); await sleep(500);
  await ev(() => { const b = document.querySelector('#toast button'); if (b) b.click(); }); await sleep(500);
  await ev(() => document.querySelector('#modalOk').click()); await sleep(1200);
  check('“Desfazer troca” restaura o projeto certo', await ev(() => window.__nossoCode.files.some(f => f.path === 'marcador.txt')));
  // sem espaço para a cópia: pergunta antes de substituir
  await ev(() => {
    if (!window.__origPut) window.__origPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) {
      if (k === 'nosso-code-backup-v1') throw new DOMException('quota', 'QuotaExceededError');
      return window.__origPut.call(this, v, k);
    };
  });
  await ev(() => { window.__nossoCode.showPanel('templates'); document.querySelector('.tpl-card').click(); });
  await sleep(400); await ev(() => document.querySelector('#modalOk').click()); await sleep(1200);
  check('sem espaço para cópia: avisa antes de substituir', await modalOpen() && /Não consegui guardar a cópia/.test(await modalTitle()), await modalTitle());
  await ev(() => document.querySelector('#modalCancel').click()); await sleep(500);
  check('cancelar mantém o projeto', await ev(() => window.__nossoCode.files.some(f => f.path === 'marcador.txt')));
  await ev(() => { IDBObjectStore.prototype.put = window.__origPut; });

  /* ---------- editor: zen, abas, divisão ---------- */
  console.log('\n== editor ==');
  await ev(() => window.__nossoCode.toggleZen()); await sleep(200);
  check('zen mostra botão de saída', await ev(() => getComputedStyle(document.querySelector('#zenExit')).display !== 'none'));
  await ev(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('Escape'); await sleep(300);
  check('Esc sai do modo zen', !(await ev(() => document.body.classList.contains('zen'))));
  await ev(() => window.__nossoCode.toggleZen());
  await ev(() => document.querySelector('#zenExit').click()); await sleep(200);
  check('botão ✕ sai do modo zen', !(await ev(() => document.body.classList.contains('zen'))));

  await ev(() => window.__nossoCode.openFile('marcador.txt')); await sleep(200);
  await ev(() => window.__nossoCode.toggleSplit()); await sleep(400);
  check('editor dividido abriu', await ev(() => window.__nossoCode.splitOpen));
  await ev(() => { window.__nossoCode.restoreBackupById(window.__nossoCode.backups[0].id); }); await sleep(400);
  await ev(() => document.querySelector('#modalOk').click()); await sleep(1500);
  check('trocar de projeto fecha a divisão (sem modelo descartado)', !(await ev(() => window.__nossoCode.splitOpen)));

  await ev(() => { document.querySelectorAll('#tabs .tab .close').forEach(b => b.click()); });
  await sleep(300);
  await ev(() => { while (document.querySelector('#tabs .tab .close')) document.querySelector('#tabs .tab .close').click(); });
  await sleep(300);
  check('fechar a última aba solta o arquivo do editor', await ev(() => window.__nossoCode.editor.getModel() === null));

  check('sem erros de página', pageErrors.length === 0, pageErrors.join(' | '));

  await browser.close(); server.close();
  console.log(`\n== RESULTADO v0.3.2: ${passed} passaram, ${failed} falharam ==`);
  if (failures.length) console.log(failures.map(f => '  - ' + f).join('\n'));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
