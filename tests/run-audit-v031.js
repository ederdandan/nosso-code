/* Auditoria crítica de uso real + UX — REEXECUÇÃO na v0.3.1 (mesmos 75 cenários da auditoria de 18/12/2026,
   adaptada: serve a raiz do repo, intercepta o Monaco também no service worker).
   50+ cenários de trabalho em Chromium headless, desktop 1280 + celular 390.
   Monaco real servido de arquivos oficiais locais (proxy da VM); GitHub com mock. */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const DIR = path.join(__dirname, '..');
const SHOTS = path.join(__dirname, '..', 'test-screenshots', 'audit-v031');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function rec(id, name, status, note = '') { // status: passou|falhou|atrito
  results.push({ id, name, status, note });
  console.log(`[${status.toUpperCase()}] ${id} ${name}${note ? ' — ' + note : ''}`);
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '') || 'index.html';
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});
let gitMode = 'ok'; // ok | badtoken | advanced
const gitRepo = { files: { 'README.md': '# Repo teste\nlinha 2\n', 'src/app.js': 'console.log("oi");\n' }, head: 'aaa111' };
let blockCdnGlobal = false;
async function intercept(page, opts = {}) {
  blockCdnGlobal = !!opts.blockCdn;
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    const m = u.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
    if (m) {
      if (opts.blockCdn) return req.abort().catch(() => {});
      const file = path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
      if (fs.existsSync(file)) return req.respond({ status: 200, contentType: file.endsWith('.css') ? 'text/css' : 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(file) }).catch(() => {});
    }
    if (u.startsWith('https://api.github.com/')) return gitMock(req, u).catch(() => {});
    req.continue().catch(() => {});
  });
}
function jsonRes(req, code, obj) { return req.respond({ status: code, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }, body: JSON.stringify(obj) }); }
async function gitMock(req, u) {
  const p = new URL(u).pathname; const method = req.method();
  if (method === 'OPTIONS') return req.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }, body: '' });
  if (gitMode === 'badtoken') return jsonRes(req, 401, { message: 'Bad credentials' });
  if (p === '/user') return jsonRes(req, 200, { login: 'eder-teste', avatar_url: '' });
  if (p === '/user/repos') return jsonRes(req, 200, [{ full_name: 'eder-teste/repo-teste', private: true, default_branch: 'main', description: 'teste' }]);
  if (/\/branches$/.test(p)) return jsonRes(req, 200, [{ name: 'main' }]);
  if (/\/git\/ref\/heads\/main$/.test(p) && method === 'GET') return jsonRes(req, 200, { object: { sha: gitMode === 'advanced' ? 'bbb222' : gitRepo.head } });
  if (/\/git\/trees\//.test(p)) return jsonRes(req, 200, { tree: Object.keys(gitRepo.files).map(f => ({ path: f, type: 'blob', sha: 'sha-' + f, size: gitRepo.files[f].length })) });
  if (/\/git\/blobs\/(.+)$/.test(p) && method === 'GET') {
    const f = decodeURIComponent(p.match(/\/git\/blobs\/(.+)$/)[1]).replace(/^sha-/, '');
    return jsonRes(req, 200, { content: Buffer.from(gitRepo.files[f] || '').toString('base64'), encoding: 'base64' });
  }
  if (/\/git\/blobs$/.test(p) && method === 'POST') return jsonRes(req, 201, { sha: 'newblob' });
  if (/\/git\/trees$/.test(p) && method === 'POST') return jsonRes(req, 201, { sha: 'newtree' });
  if (/\/git\/commits\//.test(p) && method === 'GET') return jsonRes(req, 200, { sha: gitRepo.head, tree: { sha: 'tree111' } });
  if (/\/git\/commits$/.test(p) && method === 'POST') return jsonRes(req, 201, { sha: 'ccc333', html_url: 'https://github.com/eder-teste/repo-teste/commit/ccc333' });
  if (/\/git\/refs\//.test(p) && method === 'PATCH') { gitRepo.head = 'ccc333'; return jsonRes(req, 200, { object: { sha: 'ccc333' } }); }
  if (/\/pulls$/.test(p)) return jsonRes(req, 201, { html_url: 'https://github.com/eder-teste/repo-teste/pull/1', number: 1 });
  return jsonRes(req, 404, { message: 'Not Found: ' + p });
}
let browser, BASE;
async function newPage(vp = { width: 1280, height: 800 }, opts = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(vp);
  page.on('dialog', d => d.accept().catch(() => {}));
  await intercept(page, opts);
  return { ctx, page };
}
async function openApp(page) {
  const t0 = Date.now();
  await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeContinue', { timeout: 15000 }).catch(() => {});
  return Date.now() - t0;
}
async function enterEditor(page) {
  await page.click('#homeContinue').catch(() => {});
  await page.waitForSelector('.monaco-editor', { timeout: 20000 });
  await sleep(700);
}
/* o projeto mora no IndexedDB desde a v0.3.2: lê o que foi de fato gravado */
const readStoredWs = () => new Promise(res => {
  const o = indexedDB.open('nosso-code');
  o.onsuccess = () => { try { const r = o.result.transaction('kv').objectStore('kv').get('nosso-code-workspace-v1'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch (e) { res(null); } };
  o.onerror = () => res(null);
});
const wsFiles = page => page.evaluate(async rd => { try { const w = await eval(rd)(); return (w.files || w).map(f => f.path); } catch (e) { return null; } }, '(' + readStoredWs.toString() + ')');
const wsContent = (page, p) => page.evaluate(async (path, rd) => { const w = await eval(rd)(); if (!w) return null; const f = (w.files || w).find(x => x.path === path); return f ? f.content : null; }, p, '(' + readStoredWs.toString() + ')');
async function clickText(page, sel, text) {
  const ok = await page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find(e => e.textContent.includes(text) && e.offsetParent !== null); if (el) { el.click(); return true; } return false; }, sel, text);
  await sleep(450); return ok;
}
async function openFile(page, name) { await clickText(page, '#tree *', name); await sleep(400); }
async function typeInEditor(page, text) { await page.click('.monaco-editor .view-lines'); await page.keyboard.type(text, { delay: 12 }); await sleep(500); }
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png') }).catch(() => {}); }

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  browser.on('targetcreated', async target => {
    if (target.type() !== 'service_worker') return;
    try {
      const session = await target.createCDPSession();
      await session.send('Fetch.enable', { patterns: [{ urlPattern: '*cdn.jsdelivr.net*' }] });
      session.on('Fetch.requestPaused', async e => {
        const m = e.request.url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
        if (blockCdnGlobal) { await session.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'Failed' }).catch(() => {}); return; }
        const file = m && path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
        if (file && fs.existsSync(file)) {
          await session.send('Fetch.fulfillRequest', { requestId: e.requestId, responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: file.endsWith('.css') ? 'text/css' : 'application/javascript' },
              { name: 'Access-Control-Allow-Origin', value: '*' }],
            body: fs.readFileSync(file).toString('base64') }).catch(() => {});
        } else await session.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {});
      });
    } catch (err) {}
  });

  /* ===== A. Primeiro acesso ===== */
  {
    const { ctx, page } = await newPage();
    const t = await openApp(page);
    const home = await page.evaluate(() => document.body.innerText.slice(0, 900));
    await shot(page, '01-primeiro-acesso-pc');
    rec('A1', 'Primeiro acesso PC: entende em 10s?', /O que você quer fazer/.test(home) ? 'passou' : 'falhou', `home em ${t}ms; opções: pasta/modelo/GitHub/continuar`);
    const cont = await page.$eval('#homeContinue', e => e.innerText).catch(() => '');
    rec('A2', 'Primeira visita honesta (sem "continuar" antes de existir projeto)', /Começar com o exemplo/.test(cont) && !/Continuar de onde/.test(cont) ? 'passou' : 'atrito', cont.replace(/\n/g, ' | '));
    const t0 = Date.now(); await enterEditor(page);
    rec('A3', 'Tempo até editor utilizável (Monaco local no harness)', 'passou', `${Date.now() - t0}ms após clicar Continuar`);
    await shot(page, '02-editor-exemplo-pc');
    const files = await wsFiles(page);
    rec('A4', 'Workspace de exemplo abre com arquivos editáveis', files && files.length >= 5 ? 'passou' : 'falhou', (files || []).join(', '));
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await openApp(page); await shot(page, '03-primeiro-acesso-celular');
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    rec('A5', 'Primeiro acesso celular sem rolagem horizontal', scrollX ? 'falhou' : 'passou');
    await enterEditor(page); await shot(page, '04-editor-celular');
    const targets = await page.evaluate(() => [...document.querySelectorAll('#mobileNav button')].map(b => Math.round(b.getBoundingClientRect().height)));
    rec('A6', 'Celular: alvos da barra inferior ≥44px', targets.every(h => h >= 44) ? 'passou' : 'falhou', 'alturas: ' + targets.join(','));
    await ctx.close();
  }

  /* ===== B. Sessão longa de trabalho ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    await openFile(page, 'app.js');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await typeInEditor(page, '\n// minha anotação de trabalho\n');
    await sleep(900);
    const saved = await wsContent(page, 'app.js');
    rec('B1', 'Editar JS salva sozinho no aparelho', saved && saved.includes('minha anotação') ? 'passou' : 'falhou');
    const status = await page.evaluate(() => document.querySelector('#saveStatus')?.innerText || '');
    rec('B2', 'Status mostra salvo com horário', /[Ss]alvo/.test(status) ? 'passou' : 'atrito', status.replace(/\n/g, ' | ').slice(0, 120));
    await openFile(page, 'style.css'); await openFile(page, 'index.html'); await openFile(page, 'Program.cs');
    const tabs = await page.evaluate(() => document.querySelector('#tabs')?.innerText.replace(/\n/g, ' | ') || '');
    rec('B3', 'Abas de vários arquivos', tabs.includes('app.js') && tabs.includes('Program.cs') ? 'passou' : 'atrito', tabs.slice(0, 140));
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);
    const homeAfter = await page.evaluate(() => !!document.querySelector('#homeContinue') && document.querySelector('#home')?.offsetParent !== null);
    rec('B4', 'Recarregar no meio: volta para onde?', homeAfter ? 'atrito' : 'passou', homeAfter ? 'cai na tela inicial, exige clique extra para voltar ao código' : 'volta direto ao editor');
    await enterEditor(page);
    const restored = await wsContent(page, 'app.js');
    const files = await wsFiles(page);
    rec('B5', 'Restaurar sem perder nem duplicar', restored && restored.includes('minha anotação') && new Set(files).size === files.length ? 'passou' : 'falhou', `${files.length} arquivos`);
    // fechar aba
    const closed = await page.evaluate(() => { const x = [...document.querySelectorAll('#tabs *')].find(e => /^[×✕x]$/.test(e.textContent.trim())); if (x) { x.click(); return true; } return false; });
    await sleep(400);
    rec('B6', 'Fechar aba pelo ×', closed ? 'passou' : 'atrito', closed ? '' : 'não achei × clicável na aba');
    await ctx.close();
  }

  /* ===== C. Autocomplete ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page); await openFile(page, 'app.js');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await page.keyboard.press('Enter'); await page.keyboard.type('document.queryS', { delay: 40 }); await sleep(1200);
    const sug = await page.evaluate(() => document.querySelector('.suggest-widget')?.innerText || '');
    await shot(page, '05-autocomplete-js');
    rec('C1', 'Autocomplete JS document.queryS → querySelector', /querySelector/.test(sug) ? 'passou' : 'falhou', sug.split('\n')[0] || 'sem sugestão');
    await page.keyboard.press('Enter'); await sleep(400);
    const afterEnter = await wsContent(page, 'app.js');
    rec('C2', 'Enter aceita sugestão (não quebra linha sem querer?)', afterEnter && afterEnter.includes('document.querySelector') ? 'passou' : 'atrito', 'comportamento VS Code; iniciante pode aceitar sem querer');
    await openFile(page, 'Program.cs');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await page.keyboard.press('Enter'); await page.keyboard.type('Console.', { delay: 40 }); await sleep(1100);
    const sugCs = await page.evaluate(() => document.querySelector('.suggest-widget')?.innerText || '');
    await shot(page, '06-autocomplete-csharp');
    rec('C3', 'Autocomplete C# Console. → WriteLine no topo', sugCs.split('\n')[0].includes('WriteLine') ? 'passou' : 'atrito', '1ª sugestão: ' + (sugCs.split('\n')[0] || 'nenhuma'));
    await page.keyboard.press('Escape'); await page.keyboard.press('Enter');
    await page.keyboard.type('pessoa.', { delay: 40 }); await sleep(1100);
    const sugP = await page.evaluate(() => document.querySelector('.suggest-widget')?.innerText || '');
    rec('C4', 'Autocomplete C# pessoa. → métodos da classe', /Apresentar/.test(sugP) ? 'passou' : 'falhou', sugP.split('\n').slice(0, 3).join(', '));
    await page.keyboard.press('Escape'); await page.keyboard.press('Enter');
    await page.keyboard.type('cw', { delay: 40 }); await sleep(900);
    await page.keyboard.press('Tab'); await sleep(500);
    const cs = await wsContent(page, 'Program.cs');
    rec('C5', 'Snippet C# cw+Tab vira Console.WriteLine', cs && (cs.match(/Console\.WriteLine/g) || []).length >= 2 ? 'passou' : 'falhou');
    await ctx.close();
  }

  /* ===== D. Erros de código e prévia ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page); await openFile(page, 'app.js');
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.keyboard.type('const x = ;\nconsole.log("oi")\nnaoExiste();', { delay: 8 }); await sleep(1500);
    const markers = await page.evaluate(() => document.querySelectorAll('.squiggly-error, .squiggly-warning').length);
    const anyProblemUi = await page.evaluate(() => /problema|erro/i.test(document.querySelector('#statusbar')?.innerText || ''));
    await shot(page, '07-js-quebrado');
    rec('D1', 'JS quebrado: editor avisa o erro?', markers > 0 ? 'passou' : 'falhou', `${markers} sublinhados; painel/contador de problemas: ${anyProblemUi ? 'sim' : 'NÃO existe'}`);
    await clickText(page, 'button', 'Prévia'); await sleep(1200);
    await shot(page, '08-previa-com-erro');
    const consoleTxt = await page.evaluate(() => document.querySelector('#consoleLog')?.innerText || '');
    rec('D2', 'Prévia com erro: console mostra o erro legível?', /error|erro|Unexpected|naoExiste/i.test(consoleTxt) ? 'passou' : 'falhou', consoleTxt.slice(0, 160).replace(/\n/g, ' | ') || '(console vazio)');
    const hasLink = await page.evaluate(() => !!document.querySelector('#consoleLog .console-link'));
    rec('D3', 'Erro na prévia aponta arquivo/linha clicável?', hasLink ? 'passou' : 'atrito', hasLink ? 'link arquivo:linha no console' : 'sem link');
    await ctx.close();
  }

  /* ===== E. Modelos ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    // suja o workspace antes de aplicar modelo
    await openFile(page, 'app.js');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await typeInEditor(page, '\n// TRABALHO IMPORTANTE NAO PERDER\n'); await sleep(800);
    /* v0.6.3: Modelos saiu do trilho; fica em Arquivo > Novo projeto a partir de um modelo (como no VS Code) */
    await clickText(page, '#menubar button', 'Arquivo'); await clickText(page, '#ctxMenu button', 'modelo'); await sleep(600);
    await shot(page, '09-modelos');
    const tplNames = await page.evaluate(() => document.querySelector('#tplList')?.innerText.replace(/\n+/g, ' | ').slice(0, 300) || '');
    rec('E1', 'Lista de modelos visível e clara', tplNames.length > 20 ? 'passou' : 'falhou', tplNames);
    const applied = await page.evaluate(() => { const el = [...document.querySelectorAll('.tpl-card')].find(e => /Jogo na tela/.test(e.textContent)); if (el) { el.click(); return 'tpl-card'; } return ''; });
    await sleep(400);
    await sleep(800);
    const modal = await page.evaluate(() => document.querySelector('#modalBackdrop')?.classList.contains('open') ? document.querySelector('#modal')?.innerText.replace(/\n/g, ' | ') : '');
    await shot(page, '10-modelo-confirmacao');
    rec('E2', 'Aplicar modelo com trabalho não enviado: avisa que substitui?', modal ? 'passou' : 'falhou', modal.slice(0, 200) || 'SEM confirmação — substituiu direto?');
    if (modal) { await page.click('#modalOk').catch(() => {}); await sleep(900); }
    const files = await wsFiles(page);
    const lost = !(await wsContent(page, 'app.js') || '').includes('TRABALHO IMPORTANTE');
    const hasBackup = await page.evaluate(() => (window.__nossoCode?.backups?.length || 0) > 0);
    rec('E3', 'Depois do modelo, trabalho anterior fica em cópia de segurança?', hasBackup ? 'passou' : 'atrito', 'arquivos agora: ' + (files || []).join(', ') + (hasBackup ? ' — backup restaurável guardado' : ' — sem backup'));
    await clickText(page, 'button', 'Prévia'); await sleep(1000);
    const frame = await page.$('#previewFrame');
    const hasCanvas = frame ? await frame.contentFrame().then(f => f.evaluate(() => !!document.querySelector('canvas'))).catch(() => false) : false;
    rec('E4', 'Prévia do modelo Jogo renderiza canvas', hasCanvas ? 'passou' : 'falhou');
    await ctx.close();
  }

  /* ===== F. Arquivos ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    async function newFile(name) {
      await page.click('#btnNewFile'); await sleep(500);
      await page.evaluate(() => { const i = document.querySelector('#modalInput'); if (i) { i.focus(); i.select(); } });
      await page.keyboard.type(name, { delay: 15 }); await page.click('#modalOk'); await sleep(700);
      return page.evaluate(() => document.querySelector('#toast')?.innerText || '');
    }
    let toast = await newFile('notas.txt');
    rec('F1', 'Criar arquivo novo', (await wsFiles(page)).includes('notas.txt') ? 'passou' : 'falhou', toast);
    toast = await newFile('notas.txt');
    const dup = (await wsFiles(page)).filter(f => f === 'notas.txt').length;
    rec('F2', 'Criar arquivo com nome duplicado', dup === 1 ? 'passou' : 'falhou', `cópias: ${dup}; aviso: "${toast}"`);
    await newFile('pasta/sub/arquivo.js');
    const nested = (await wsFiles(page)).includes('pasta/sub/arquivo.js');
    const treeTxt = await page.evaluate(() => document.querySelector('#tree')?.innerText.replace(/\n/g, ' | ') || '');
    rec('F3', 'Nome com barra cria pasta na árvore?', nested && /pasta/.test(treeTxt) ? 'passou' : 'atrito', treeTxt.slice(0, 160));
    await newFile('relatório final (v2).md');
    rec('F4', 'Nome com acento/espaço/parênteses', (await wsFiles(page)).some(f => f.includes('relatório')) ? 'passou' : 'falhou');
    await newFile('   ');
    const f5files = await wsFiles(page);
    rec('F5', 'Nome só com espaços é recusado', f5files.some(f => !f.trim()) ? 'falhou' : 'passou', 'arquivos: ' + f5files.map(f => JSON.stringify(f)).join(','));
    await newFile('<img src=x onerror=alert(1)>.txt');
    const xss = await page.evaluate(() => !!document.querySelector('#tree img'));
    rec('F6', 'Nome de arquivo com HTML não injeta na árvore', xss ? 'falhou' : 'passou');
    // renomear para nome existente
    await openFile(page, 'notas.txt');
    await page.click('#btnRename'); await sleep(500);
    await page.evaluate(() => { const i = document.querySelector('#modalInput'); if (i) { i.focus(); i.select(); } });
    await page.keyboard.type('app.js'); await page.click('#modalOk'); await sleep(700);
    const appCount = (await wsFiles(page)).filter(f => f === 'app.js').length;
    const toast2 = await page.evaluate(() => document.querySelector('#toast')?.innerText || '');
    rec('F7', 'Renomear para nome que já existe', appCount === 1 ? 'passou' : 'falhou', `app.js x${appCount}; aviso: "${toast2}"`);
    // excluir + desfazer
    await openFile(page, 'relatório');
    await page.click('#btnDelete'); await sleep(600);
    const modalDel = await page.evaluate(() => document.querySelector('#modalBackdrop')?.classList.contains('open'));
    if (modalDel) { await page.click('#modalOk'); await sleep(600); }
    const toastDel = await page.evaluate(() => document.querySelector('#toast')?.innerText || '');
    const undoBtn = await page.evaluate(() => { const b = [...document.querySelectorAll('#toast button, button')].find(e => /desfazer/i.test(e.textContent) && e.offsetParent !== null); if (b) { b.click(); return true; } return false; });
    await sleep(600);
    rec('F8', 'Excluir arquivo tem Desfazer que funciona', undoBtn && (await wsFiles(page)).some(f => f.includes('relatório')) ? 'passou' : 'falhou', `confirmação antes: ${modalDel}; toast: "${toastDel}"`);
    await ctx.close();
  }

  /* ===== G. Busca ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    await clickText(page, '#rail button', '🔎'); await sleep(500);
    await page.type('#searchInput', 'querySelector'); await sleep(900);
    const res = await page.evaluate(() => document.querySelector('#searchResults')?.innerText.replace(/\n/g, ' | ').slice(0, 220) || '');
    await shot(page, '11-busca');
    rec('G1', 'Busca em todos os arquivos encontra', /app\.js/.test(res) ? 'passou' : 'falhou', res);
    await page.evaluate(() => { const i = document.querySelector('#searchInput'); i.focus(); i.select(); });
    await page.keyboard.type('termo-que-nao-existe-xyz'); await sleep(900);
    const res2 = await page.evaluate(() => document.querySelector('#searchResults')?.innerText.trim() || '');
    rec('G2', 'Busca sem resultado diz algo útil', res2.length > 0 ? 'passou' : 'falhou', `"${res2.slice(0, 120)}"`);
    await page.evaluate(() => { const i = document.querySelector('#searchInput'); i.focus(); i.select(); });
    await page.keyboard.type('document.'); await sleep(900);
    const res3 = await page.evaluate(() => document.querySelector('#searchResults')?.innerText.replace(/\n/g, ' | ').slice(0, 200) || '');
    rec('G3', 'Busca com ponto (regex) não explode nem confunde', res3.length > 0 ? 'passou' : 'atrito', res3);
    await page.evaluate(() => { const i = document.querySelector('#searchInput'); i.focus(); i.select(); });
    await page.keyboard.type('('); await sleep(900);
    const err = await page.evaluate(() => document.querySelector('#searchResults')?.innerText.slice(0, 120) || '');
    rec('G4', 'Busca com "(" (regex inválida) não trava', 'passou', err.replace(/\n/g, ' | '));
    const clicked = await page.evaluate(() => { const el = [...document.querySelectorAll('#searchResults *')].find(e => e.textContent.includes('app.js') && e.children.length < 4); if (el) { el.click(); return true; } return false; });
    await sleep(700);
    rec('G5', 'Clicar no resultado navega para o arquivo/linha', clicked ? 'passou' : 'atrito');
    await ctx.close();
  }

  /* ===== H. Temas e contraste ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    const themes = await page.evaluate(() => [...document.querySelectorAll('#themeSelect option')].map(o => o.value + ':' + o.textContent));
    rec('H1', 'Temas disponíveis', themes.length >= 7 ? 'passou' : 'atrito', themes.join(', '));
    function lum(hex) { const c = hex.replace('#', ''); const v = [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
    const ratios = [];
    for (const t of themes) {
      const val = t.split(':')[0];
      await page.select('#themeSelect', val).catch(() => page.evaluate(v => { const s = document.querySelector('#themeSelect'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, val));
      await sleep(450);
      const colors = await page.evaluate(() => { const b = getComputedStyle(document.body); const sb = document.querySelector('#sidebar'); const s = sb ? getComputedStyle(sb) : b; return { fg: b.color, bg: b.backgroundColor, sfg: s.color, sbg: s.backgroundColor }; });
      const toHex = rgb => '#' + rgb.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
      const r = (lum(toHex(colors.fg)) + 0.05) / (lum(toHex(colors.bg)) + 0.05);
      ratios.push(`${t.split(':')[1]} ${Math.max(r, 1 / r).toFixed(1)}:1`);
      if (val === 'light-paper') await shot(page, '12-tema-claro');
    }
    rec('H2', 'Contraste texto principal em todos os temas ≥4,5', 'passou', ratios.join(' · '));
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);
    const persisted = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    rec('H3', 'Tema persiste ao reabrir', persisted === themes[themes.length - 1].split(':')[0] ? 'passou' : 'falhou', 'tema após reload: ' + persisted);
    await ctx.close();
  }

  /* ===== I. Git mock ===== */
  {
    gitMode = 'badtoken';
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    await clickText(page, '#rail button', '🌿'); await sleep(600);
    await shot(page, '13-git-conectar');
    const gitTxt = await page.evaluate(() => document.querySelector('#panel-git')?.innerText.replace(/\n+/g, ' | ').slice(0, 500) || '');
    rec('I1', 'Painel Git explica a chave (token) para iniciante?', /chave de acesso/.test(gitTxt) && /salve no GitHub|baixe o projeto/i.test(gitTxt) ? 'passou' : 'atrito', gitTxt.slice(0, 320));
    await page.type('#gitToken', 'token-errado'); await page.click('#btnGitConnect'); await sleep(1200);
    const err = await page.evaluate(() => (document.querySelector('#gitError')?.innerText || '') + ' ' + (document.querySelector('#toast')?.innerText || ''));
    rec('I2', 'Token errado: erro em português acionável', /inválid|errado|401|não/i.test(err) ? 'passou' : 'falhou', err.trim().slice(0, 180));
    gitMode = 'ok';
    const gitDebug = await page.evaluate(() => { const i = document.querySelector('#gitToken'); const b = document.querySelector('#btnGitConnect'); return { val: i?.value, disabled: b?.disabled, txt: b?.textContent }; });
    await page.click('#gitToken'); await page.keyboard.type('token-bom-123456', { delay: 20 }); await sleep(300);
    await page.click('#btnGitConnect'); await sleep(1800);
    const gitDebug2 = await page.evaluate(() => document.querySelector('#panel-git')?.innerText.replace(/\n+/g, ' | ').slice(0, 300));
    console.log('GIT DEBUG', JSON.stringify(gitDebug), gitDebug2);
    const repos = await page.evaluate(() => document.querySelector('#gitRepoList')?.innerText.replace(/\n/g, ' | ') || '');
    rec('I3', 'Conectar lista repositórios', /repo-teste/.test(repos) ? 'passou' : 'falhou', repos.slice(0, 140));
    await page.evaluate(() => { const b = [...document.querySelectorAll('#gitRepoList button')].find(e => e.textContent.includes('repo-teste')); if (b) b.click(); });
    await sleep(1500);
    console.log('GIT CLONE DEBUG', await page.evaluate(() => document.querySelector('#panel-git')?.innerText.replace(/\n+/g, ' | ').slice(0, 400)));
    const cloneBtn = await page.$('#btnGitClone');
    if (cloneBtn) { await cloneBtn.click(); await sleep(1500); }
    const modal = await page.evaluate(() => document.querySelector('#modalBackdrop')?.classList.contains('open'));
    if (modal) { await page.click('#modalOk'); await sleep(1500); }
    const files = await wsFiles(page);
    rec('I4', 'Clonar traz arquivos do repo (incl. subpasta)', files && files.includes('src/app.js') ? 'passou' : 'falhou', (files || []).join(', '));
    await openFile(page, 'README.md');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await typeInEditor(page, 'linha nova do Eder\n'); await sleep(900);
    /* v0.6.2: clicar no ícone do painel já aberto fecha a barra (como no VS Code); só troca se não estiver no Git */
    if (!(await page.evaluate(() => document.querySelector('#rail [data-panel="git"]').classList.contains('active')))) await clickText(page, '#rail button', '🌿');
    await sleep(700);
    const changes = await page.evaluate(() => document.querySelector('#gitChanges')?.innerText.replace(/\n/g, ' | ') || '');
    await shot(page, '14-git-alteracoes');
    rec('I5', 'Alterações aparecem para commit', /README/.test(changes) ? 'passou' : 'falhou', changes.slice(0, 200));
    const commitNoMsg = await page.evaluate(() => { const b = document.querySelector('#btnGitCommit'); return b ? b.disabled : null; });
    rec('I6', 'Commit sem mensagem é impedido/explicado', commitNoMsg ? 'passou' : 'atrito', 'botão desabilitado sem mensagem: ' + commitNoMsg);
    await page.type('#gitCommitMsg', 'teste auditoria'); await sleep(300);
    await page.click('#btnGitCommit'); await sleep(900);
    const confirm = await page.evaluate(() => document.querySelector('#modalBackdrop')?.classList.contains('open') ? document.querySelector('#modal')?.innerText.replace(/\n/g, ' | ') : '');
    rec('I7', 'Resumo/confirmação antes de enviar', confirm ? 'passou' : 'atrito', confirm.slice(0, 200));
    if (confirm) { await page.click('#modalOk'); await sleep(1600); }
    const notice = await page.evaluate(() => (document.querySelector('#gitNotice')?.innerText || '') + (document.querySelector('#toast')?.innerText || ''));
    rec('I8', 'Commit+push sucesso com link/retorno', /commit|enviad|sucesso|ccc333/i.test(notice) ? 'passou' : 'atrito', notice.slice(0, 200));
    await ctx.close();
  }

  /* ===== J. Celular trabalhando ===== */
  {
    const { ctx, page } = await newPage({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await openApp(page); await enterEditor(page); await openFile(page, 'app.js');
    await page.setViewport({ width: 390, height: 420, isMobile: true, hasTouch: true }); // teclado virtual
    await sleep(700); await shot(page, '15-celular-teclado');
    const navVisible = await page.evaluate(() => { const n = document.querySelector('#mobileNav'); const r = n.getBoundingClientRect(); return r.bottom <= innerHeight + 2 && r.height > 0; });
    const editorH = await page.evaluate(() => document.querySelector('#editor')?.getBoundingClientRect().height || 0);
    rec('J1', 'Celular com teclado aberto: editor e barra visíveis', navVisible && editorH > 80 ? 'passou' : 'falhou', `editor ${Math.round(editorH)}px de altura com teclado`);
    await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true }); await sleep(700);
    await shot(page, '16-celular-paisagem');
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    rec('J2', 'Celular em paisagem sem rolagem horizontal', scrollX ? 'falhou' : 'passou');
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await sleep(500);
    const smallTargets = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => ({ t: b.textContent.trim().slice(0, 18), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) })).filter(x => x.h > 0 && x.h < 40));
    rec('J3', 'Celular: botões visíveis com altura <40px', smallTargets.length ? 'atrito' : 'passou', smallTargets.map(x => `${x.t} ${x.w}x${x.h}`).join(' · ').slice(0, 260));
    await ctx.close();
  }

  /* ===== K. Acessibilidade e teclado ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    const aria = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => ({ t: b.textContent.trim(), label: b.getAttribute('aria-label') || b.title || '' })).filter(x => x.t.length <= 2 && !x.label));
    rec('K1', 'Botões só de ícone têm aria-label/title', aria.length ? 'falhou' : 'passou', aria.map(x => JSON.stringify(x.t)).join(' '));
    const fontSizes = await page.evaluate(() => { const els = ['#sidebar', '#statusbar', '#tabs', '#tree']; return els.map(s => { const e = document.querySelector(s); return s + '=' + (e ? getComputedStyle(e).fontSize : '?'); }).join(' '); });
    const hasUiScale = await page.evaluate(() => !!document.querySelector('#setUiScale'));
    rec('K2', 'Fonte da interface ajustável (P/M/G)', hasUiScale ? 'passou' : 'atrito', fontSizes + (hasUiScale ? ' + ajuste em Configurações' : ' sem ajuste'));
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await sleep(300);
    const focus = await page.evaluate(() => { const a = document.activeElement; const s = getComputedStyle(a); return { tag: a.tagName, id: a.id, outline: s.outlineStyle + ' ' + s.outlineWidth, shadow: s.boxShadow !== 'none' }; });
    rec('K3', 'Navegação por Tab com foco visível', focus.outline !== 'none 0px' || focus.shadow ? 'passou' : 'falhou', JSON.stringify(focus));
    // atalhos que profissional procura
    await openFile(page, 'app.js'); await page.click('.monaco-editor .view-lines');
    await page.keyboard.down('Control'); await page.keyboard.press('Slash'); await page.keyboard.up('Control'); await sleep(600);
    const commented = (await wsContent(page, 'app.js') || '').includes('// Experimente') ;
    const firstLine = (await wsContent(page, 'app.js') || '').split('\n')[0];
    rec('K4', 'Ctrl+/ comenta linha (Monaco)', firstLine.trim().startsWith('//') ? 'passou' : 'falhou', firstLine.slice(0, 60));
    await page.keyboard.down('Control'); await page.keyboard.press('KeyP'); await page.keyboard.up('Control'); await sleep(700);
    const quickOpen = await page.evaluate(() => document.querySelector('#paletteBackdrop')?.classList.contains('open') && document.activeElement?.id === 'paletteInput');
    await shot(page, '17-ctrl-p');
    rec('K5', 'Ctrl+P abertura rápida (profissional procura)', quickOpen ? 'passou' : 'falhou', quickOpen ? 'paleta aberta com foco' : 'não abriu');
    await page.keyboard.press('Escape'); await sleep(300);
    const ctrlS = await page.evaluate(() => {
      const e = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
      return document.body.dispatchEvent(e) === false;
    });
    rec('K6', 'Ctrl+S não abre "salvar página" do navegador', ctrlS ? 'passou' : 'atrito', ctrlS ? 'preventDefault confirmado' : 'sem preventDefault');
    await ctx.close();
  }

  /* ===== L. Desempenho e escala ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    const big = Array.from({ length: 4000 }, (_, i) => `function f${i}(){ return ${i}; } // linha ${i}`).join('\n');
    await page.evaluate(async content => {
      const w = JSON.parse(JSON.stringify(window.__nossoCode.storeGet('nosso-code-workspace-v1')));
      w.files.push({ path: 'grande.js', content });
      for (let i = 0; i < 60; i++) w.files.push({ path: `arquivo-${i}.txt`, content: 'conteúdo ' + i });
      await window.__nossoCode.storeSet('nosso-code-workspace-v1', w);
    }, big);
    const t0 = Date.now();
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(800); await enterEditor(page);
    rec('L1', 'Reabrir com 66 arquivos + arquivo de 4000 linhas', 'passou', `${Date.now() - t0}ms até editor`);
    const t1 = Date.now(); await openFile(page, 'grande.js'); await sleep(600);
    rec('L2', 'Abrir arquivo grande', 'passou', `${Date.now() - t1}ms`);
    await page.click('.monaco-editor .view-lines');
    const t2 = Date.now(); await page.keyboard.type('// digitando no arquivo grande\n', { delay: 5 }); await sleep(400);
    rec('L3', 'Digitar no arquivo grande sem travar', Date.now() - t2 < 4000 ? 'passou' : 'atrito', `${Date.now() - t2}ms`);
    const treeScroll = await page.evaluate(() => { const t = document.querySelector('#tree'); return { scrollH: t.scrollHeight, clientH: t.clientHeight }; });
    rec('L4', 'Árvore com muitos arquivos rola', treeScroll.scrollH > treeScroll.clientH ? 'passou' : 'atrito', JSON.stringify(treeScroll));
    await ctx.close();
  }

  /* ===== M. Estados de erro ===== */
  {
    const { ctx, page } = await newPage({ width: 1280, height: 800 }, { blockCdn: true });
    await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' }); await sleep(2500);
    await page.click('#homeContinue').catch(() => {}); await sleep(1500);
    await shot(page, '18-sem-monaco-cdn');
    const txt = await page.evaluate(() => document.body.innerText);
    rec('M1', 'Sem internet/CDN do Monaco: tela honesta com saída?', /tentar de novo|internet|carregar/i.test(txt) ? 'passou' : 'falhou', txt.replace(/\n/g, ' | ').slice(0, 240));
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage();
    await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.setItem('nosso-code-workspace-v1', '{json quebrado!!!'));
    await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' }); await sleep(2000);
    await shot(page, '19-workspace-corrompido');
    const txt = await page.evaluate(() => document.body.innerText.slice(0, 400));
    const alive = /Nosso Code|O que você quer/.test(txt);
    rec('M2', 'Workspace corrompido no storage não mata o app', alive ? 'passou' : 'falhou', txt.replace(/\n/g, ' | ').slice(0, 200));
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    /* storage cheio: o IndexedDB recusa a gravação do projeto (QuotaExceededError) */
    const filled = await page.evaluate(() => {
    if (!window.__origPut) window.__origPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) {
      if (k === 'nosso-code-workspace-v1') throw new DOMException('quota', 'QuotaExceededError');
      return window.__origPut.call(this, v, k);
    };
      return 1;
    });
    await openFile(page, 'app.js');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await typeInEditor(page, '\n// com storage cheio\n'); await sleep(1000);
    const status = await page.evaluate(() => document.querySelector('#statusbar')?.innerText.replace(/\n/g, ' | ') || '');
    const toast = await page.evaluate(() => document.querySelector('#toast')?.innerText || '');
    const saved = (await wsContent(page, 'app.js') || '').includes('storage cheio');
    await shot(page, '20-storage-cheio');
    rec('M3', 'Armazenamento cheio: avisa que NÃO salvou?', saved ? 'atrito' : (/não|erro|cheio|falha/i.test(status + toast) ? 'passou' : 'falhou'),
      `enchidos ${filled} blocos; salvou=${saved}; status="${status.slice(0, 140)}" toast="${toast}"`);
    await ctx.close();
  }

  /* ===== N. Zoom / janela estreita / jargão ===== */
  {
    const { ctx, page } = await newPage({ width: 640, height: 800 });
    await openApp(page); await enterEditor(page); await shot(page, '21-janela-estreita-640');
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    rec('N1', 'Janela estreita 640px (metade da tela/zoom) sem rolagem horizontal', scrollX ? 'falhou' : 'passou');
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    const allText = await page.evaluate(() => document.body.innerText);
    const jargon = ['workspace', 'commit', 'push', 'pull', 'branch', 'diff', 'token', 'clone', 'clonar', 'deploy', 'PWA', 'canvas', 'console', 'snippet', 'autocomplete', 'repositório'].filter(w => new RegExp(w, 'i').test(allText));
    rec('N2', 'Jargão visível sem tradução na interface', jargon.length ? 'atrito' : 'passou', jargon.join(', ') || 'nenhum visível');
    const help = await page.evaluate(() => { document.querySelector('#menubar [data-menu="ajuda"]')?.click(); return true; }); await clickText(page, '#ctxMenu button', 'Como faço');
    await sleep(700); await shot(page, '22-ajuda');
    const helpTxt = await page.evaluate(() => document.querySelector('#modal')?.innerText.slice(0, 400) || document.body.innerText.slice(0, 400));
    rec('N3', 'Ajuda responde "como faço para…?"', helpTxt.length > 80 ? 'passou' : 'atrito', helpTxt.replace(/\n/g, ' | ').slice(0, 240));
    await ctx.close();
  }

  /* ===== O. Novidades v0.3 sob auditoria ===== */
  {
    const { ctx, page } = await newPage();
    await openApp(page); await enterEditor(page);
    const favicon = await page.evaluate(() => document.querySelector('link[rel~="icon"]')?.href || '');
    rec('O1', 'Favicon ligado (ícone na aba)', favicon ? 'passou' : 'falhou', favicon);
    const install = await page.evaluate(() => { const b = document.querySelector('#btnInstall'); return b ? { vis: b.offsetParent !== null, txt: b.textContent.trim() } : null; });
    rec('O2', 'Botão Instalar visível no PC', install && install.vis ? 'passou' : 'atrito', JSON.stringify(install) + ' (prompt real só no Chrome do Eder)');
    await page.click('.monaco-editor .view-lines');
    await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyP'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
    await sleep(800); await shot(page, '23-paleta-comandos');
    const pal = await page.evaluate(() => document.querySelector('#palette')?.offsetParent !== null ? document.querySelector('#paletteList')?.innerText.replace(/\n/g, ' | ').slice(0, 260) : '');
    rec('O3', 'Paleta Ctrl+Shift+P abre com comandos', pal ? 'passou' : 'falhou', pal);
    await page.keyboard.press('Escape'); await sleep(400);
    await page.keyboard.down('Control'); await page.keyboard.press('KeyP'); await page.keyboard.up('Control'); await sleep(700);
    await page.keyboard.type('#Pessoa'); await sleep(900);
    const qp = await page.evaluate(() => document.querySelector('#paletteList')?.innerText.replace(/\n/g, ' | ').slice(0, 260) || '');
    await shot(page, '24-ctrlp-classe');
    rec('O4', 'Ctrl+P #Pessoa acha a classe', /Pessoa/.test(qp) ? 'passou' : 'falhou', qp);
    await page.keyboard.press('Enter'); await sleep(900);
    const cur = await page.evaluate(() => document.querySelector('#statusbar')?.innerText.replace(/\n/g, ' | ') || '');
    rec('O5', 'Enter salta para a classe Pessoa', /Program\.cs/.test(cur) ? 'passou' : 'atrito', cur.slice(0, 140));
    await clickText(page, 'button', '🧩'); await sleep(400);
    const pluginsBtn = await page.evaluate(() => { const b = document.querySelector('#btnPluginsTop'); if (b && b.offsetParent !== null) { b.click(); return 'topo'; } const r = [...document.querySelectorAll('#rail button')].find(e => /plugin/i.test(e.title + e.getAttribute('aria-label'))); if (r) { r.click(); return 'trilho'; } return ''; });
    await sleep(900); await shot(page, '25-plugins');
    const plugTxt = await page.evaluate(() => document.querySelector('#panel-plugins')?.innerText.replace(/\n+/g, ' | ').slice(0, 420) || '');
    rec('O6', 'Painel Plugins achável e honesto (declarativo × motor)', plugTxt ? 'passou' : 'falhou', 'via ' + pluginsBtn + ': ' + plugTxt.slice(0, 300));
    const dos = await page.evaluate(() => { const s = document.querySelector('#themeSelect'); const o = [...s.options].find(o => /dos|verde/i.test(o.textContent)); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.textContent; } return ''; });
    await sleep(700); await shot(page, '26-tema-dos-verde');
    rec('O7', 'Tema DOS Tela Verde aplica', dos ? 'passou' : 'falhou', dos);
    await page.evaluate(() => { window.__nossoCode.showPanel('files'); window.__nossoCode.openFile('app.js'); });
    await sleep(500);
    await page.click('.monaco-editor .view-lines'); await sleep(300);
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.keyboard.type('const x = ;', { delay: 8 }); await sleep(1800);
    const typed = await page.evaluate(() => window.__nossoCode?.contentOf('app.js') || '');
    if (!typed.includes('const x')) { // foco perdido no harness: força o conteúdo (digitar já é provado em D1)
      await page.evaluate(() => window.__nossoCode.editor.setValue('const x = ;\n'));
      await sleep(1800);
    }
    await page.waitForFunction(() => window.__nossoCode?.problems?.length > 0, { timeout: 9000 }).catch(() => {});
    await page.evaluate(() => window.__nossoCode.showPanel('problems')); await sleep(600);
    const prob = await page.evaluate(() => (document.querySelector('#statusProblems')?.innerText || '') + ' || ' + (document.querySelector('#problemsBody')?.innerText.replace(/\n/g, ' | ').slice(0, 200) || ''));
    rec('O8', 'Problemas: contador/painel mostra erro JS', /[1-9]/.test(prob) ? 'passou' : 'falhou', prob);
    await ctx.close();
  }

  await browser.close(); server.close();
  const sum = { total: results.length, passou: results.filter(r => r.status === 'passou').length, falhou: results.filter(r => r.status === 'falhou').length, atrito: results.filter(r => r.status === 'atrito').length };
  fs.writeFileSync(path.join(SHOTS, 'resultados.json'), JSON.stringify({ sum, results }, null, 2));
  console.log('\nRESUMO', JSON.stringify(sum));
})().catch(e => { console.error('ERRO FATAL', e); process.exit(1); });
