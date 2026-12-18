/* Playtest v0.3.1 — correções da auditoria de UX (18/12/2026).
   Desktop 1280 + celular 390, Monaco real (arquivos oficiais locais via interceptação). */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const DIR = path.join(__dirname, '..');
const SHOTS = path.join(DIR, 'test-screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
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

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${server.address().port}/nosso-code-simulador.html`;
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  // SW busca o Monaco por conta própria: interceptar também as requisições dele
  browser.on('targetcreated', async target => {
    if (target.type() !== 'service_worker') return;
    try {
      const session = await target.createCDPSession();
      await session.send('Fetch.enable', { patterns: [{ urlPattern: '*cdn.jsdelivr.net*' }] });
      session.on('Fetch.requestPaused', async e => {
        const m = e.request.url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
        const file = m && path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
        if (file && fs.existsSync(file)) {
          const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'application/javascript';
          await session.send('Fetch.fulfillRequest', {
            requestId: e.requestId, responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Access-Control-Allow-Origin', value: '*' }],
            body: fs.readFileSync(file).toString('base64'),
          }).catch(() => {});
        } else {
          await session.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {});
        }
      });
    } catch (err) { /* Monaco vem do cache runtime */ }
  });
  const page = await browser.newPage();
  await interceptCdn(page);
  const consoleErrors = [];
  page.on('pageerror', e => { consoleErrors.push('pageerror: ' + e.message); console.log('  [pageerror]', e.message); });
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const shot = n => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitMonaco = () => page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });

  console.log('\n== primeira visita honesta + instalar visível ==');
  await page.setViewport({ width: 1280, height: 800 });
  // simula navegador SEM prompt de instalação (o headless oferece; aqui queremos o caminho das instruções)
  await page.evaluateOnNewDocument(() => {
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); e.stopImmediatePropagation(); });
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await waitMonaco(); await sleep(500);
  const VER = JSON.parse(fs.readFileSync(path.join(DIR, 'version.json'), 'utf8')).version;
  check('selo da versão = version.json', await ev(() => document.querySelector('#versionBadge').textContent) === 'v' + VER);
  check('home visível na primeira visita', await ev(() => !document.querySelector('#home').classList.contains('hidden')));
  check('primeira visita: "Começar com o exemplo"', await ev(() =>
    document.querySelector('#homeContinueTitle').textContent.includes('Começar com o exemplo')));
  check('primeira visita: sem "guardado neste aparelho"', await ev(() =>
    !document.querySelector('#homeContinueHint').textContent.includes('guardado')));
  check('botão Instalar VISÍVEL sem prompt do Chrome', await ev(() => {
    const b = document.querySelector('#btnInstall');
    return b.offsetParent !== null && b.textContent.includes('Instalar app') && !b.disabled;
  }));
  await shot('41-primeira-visita-instalar');
  await page.click('#btnInstall'); await sleep(500);
  check('instalar sem prompt abre instruções por navegador', await ev(() =>
    document.querySelector('#modalBackdrop').classList.contains('open') &&
    document.querySelector('#modalBody').innerText.includes('Instalar')));
  await page.click('#modalCancel').catch(() => page.click('#modalOk')); await sleep(300);

  console.log('\n== trilho com rótulos ==');
  const labels = await ev(() => [...document.querySelectorAll('#rail .rail-label')].map(e => e.textContent));
  check('trilho tem rótulos de texto', ['Arquivos','Buscar','Modelos','Git','Plugins','Classes','Erros','Ajustes','Prévia','Ajuda']
    .every(l => labels.includes(l)), labels.join(','));

  console.log('\n== editar e reabrir direto no editor ==');
  await page.click('#homeContinue'); await sleep(600);
  await ev(() => window.__nossoCode.openFile('app.js')); await sleep(500);
  await page.click('.monaco-editor');
  await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type('\n// marcador-v031\n', { delay: 15 }); await sleep(1100);
  check('salvou com horário (um lugar só)', await ev(() =>
    document.querySelector('#saveStatus').textContent.includes('Salvo') &&
    getComputedStyle(document.querySelector('#statusSaved')).display === 'none'));
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(600);
  check('recarregar volta DIRETO ao editor (sem home)', await ev(() =>
    document.querySelector('#home').classList.contains('hidden')));
  check('reabriu no arquivo onde estava (app.js)', await ev(() => window.__nossoCode.activePath) === 'app.js');
  check('edição continua lá', await ev(() => window.__nossoCode.contentOf('app.js').includes('marcador-v031')));
  await shot('42-reabriu-no-editor');
  await page.click('#btnHome'); await sleep(400);
  check('Início volta à tela inicial; agora é "Continuar"', await ev(() =>
    !document.querySelector('#home').classList.contains('hidden') &&
    document.querySelector('#homeContinueTitle').textContent.includes('Continuar')));
  await ev(() => document.querySelector('#homeContinue').click()); await sleep(400);

  console.log('\n== rede de segurança: modelo guarda projeto anterior ==');
  await ev(() => window.__nossoCode.showPanel('templates')); await sleep(400);
  await ev(() => [...document.querySelectorAll('.tpl-card')].find(b => b.textContent.includes('Jogo')).click());
  await sleep(400);
  check('confirmação promete cópia de segurança', await ev(() =>
    document.querySelector('#modalBody').innerText.includes('cópia de segurança')));
  await page.click('#modalOk'); await sleep(700);
  check('modelo aplicado (jogo.js)', await ev(() => window.__nossoCode.files.some(f => f.path === 'jogo.js')));
  check('backup do projeto anterior guardado', await ev(() =>
    window.__nossoCode.backups.length >= 1 &&
    window.__nossoCode.backups[0].files.some(f => f.path === 'Program.cs')));
  await ev(() => window.__nossoCode.showPanel('files')); await sleep(400);
  check('"Restaurar" visível no painel Arquivos', await ev(() =>
    document.querySelector('#safetyBox').innerText.includes('Cópia de segurança') &&
    !!document.querySelector('[data-restore-backup="0"]')));
  await shot('43-copia-de-seguranca');
  await ev(() => document.querySelector('[data-restore-backup="0"]').click()); await sleep(400);
  await page.click('#modalOk'); await sleep(700);
  check('restaurar traz o projeto anterior com a edição', await ev(() =>
    window.__nossoCode.files.some(f => f.path === 'Program.cs') &&
    window.__nossoCode.contentOf('app.js').includes('marcador-v031')));

  console.log('\n== excluir vai para a lixeira e volta ==');
  await ev(() => window.__nossoCode.openFile('dados.json')); await sleep(400);
  await page.click('#btnDelete'); await sleep(600);
  check('excluído some da árvore e entra na lixeira', await ev(() =>
    !window.__nossoCode.files.some(f => f.path === 'dados.json') &&
    window.__nossoCode.trash.some(t => t.path === 'dados.json')));
  check('lixeira visível com Restaurar', await ev(() =>
    document.querySelector('#safetyBox').innerText.includes('Lixeira')));
  await sleep(6500); // toast some; lixeira continua (desfazer robusto)
  check('lixeira continua depois do toast sumir', await ev(() =>
    window.__nossoCode.trash.some(t => t.path === 'dados.json')));
  await ev(() => document.querySelector('[data-restore-trash]').click()); await sleep(600);
  check('restaurar da lixeira traz o arquivo', await ev(() =>
    window.__nossoCode.files.some(f => f.path === 'dados.json')));

  console.log('\n== busca com substituir ==');
  await ev(() => window.__nossoCode.showPanel('search')); await sleep(300);
  await page.type('#searchInput', 'Pessoa'); await sleep(500);
  check('contagem de ocorrências (plural certo)', await ev(() =>
    /ocorrências em \d+ arquivo/.test(document.querySelector('#replaceCount').textContent)),
    await ev(() => document.querySelector('#replaceCount').textContent));
  await page.type('#replaceInput', 'Cliente');
  await shot('46-busca-substituir');
  await page.click('#btnReplaceAll'); await sleep(400);
  check('substituir pede confirmação com contagem', await ev(() =>
    document.querySelector('#modalBody').innerText.includes('ocorrências')));
  await page.click('#modalOk'); await sleep(800);
  check('substituiu em todos (Program.cs virou Cliente)', await ev(() =>
    window.__nossoCode.contentOf('Program.cs').includes('class Cliente') &&
    !window.__nossoCode.contentOf('Program.cs').includes('Pessoa')));
  await ev(() => document.querySelector('#toast button').click()); await sleep(700);
  check('desfazer da substituição funciona', await ev(() =>
    window.__nossoCode.contentOf('Program.cs').includes('class Pessoa')));

  console.log('\n== erros em português ==');
  const translations = await ev(() => [
    window.__nossoCode.translateProblem('Expression expected.').text,
    window.__nossoCode.translateProblem("Cannot find name 'foo'.").text,
    window.__nossoCode.translateProblem("'}' expected.").text,
    window.__nossoCode.translateProblem('Mensagem desconhecida xyz').text,
  ]);
  check('dicionário traduz diagnósticos comuns', translations[0].includes('Faltou uma expressão') &&
    translations[1].includes('Não achei o nome') && translations[2].includes('Faltou fechar') &&
    translations[3] === 'Mensagem desconhecida xyz', translations.join(' | '));
  const originalApp = await ev(() => window.__nossoCode.contentOf('app.js'));
  await ev(() => { window.__nossoCode.openFile('app.js'); });
  await sleep(400);
  await ev(() => window.__nossoCode.editor.setValue('const x = ;\n'));
  await sleep(1200);
  await ev(() => window.__nossoCode.showPanel('problems')); await sleep(500);
  check('painel Problemas em português', await ev(() =>
    document.querySelector('#problemsBody').innerText.includes('Faltou uma expressão')),
    await ev(() => document.querySelector('#problemsBody').innerText.slice(0, 200)));
  await ev(() => document.querySelector('.problem-row').click()); await sleep(500);
  check('problema clicável vai à linha', await ev(() =>
    window.__nossoCode.activePath === 'app.js' &&
    window.__nossoCode.editor.getPosition().lineNumber === 1));
  await ev((orig) => window.__nossoCode.editor.setValue(orig), originalApp); await sleep(900);

  console.log('\n== erro da prévia clicável ==');
  await ev(() => window.__nossoCode.editor.setValue('funcaoQueNaoExiste();\n'));
  await sleep(900);
  await ev(() => window.__nossoCode.refreshPreview());
  await page.waitForFunction(() => !!document.querySelector('#consoleLog .console-link'), { timeout: 8000 }).catch(() => {});
  check('erro da prévia vira link app.js:linha', await ev(() => {
    const b = document.querySelector('#consoleLog .console-link');
    return !!b && /app\.js:1/.test(b.textContent);
  }), await ev(() => document.querySelector('#consoleLog').innerText.slice(0, 200)));
  await ev((orig) => window.__nossoCode.editor.setValue(orig), originalApp); await sleep(900);

  console.log('\n== suspeitas S-2 (../) e S-3 (Ctrl+S) ==');
  const paths = await ev(() => [
    window.__nossoCode.validPath('../x.js'),
    window.__nossoCode.validPath('pasta//a.js'),
    window.__nossoCode.validPath('   '),
    window.__nossoCode.validPath('a/../b.js'),
    window.__nossoCode.validPath('novo-arquivo.js'),
  ]);
  check('validPath recusa ../, pasta vazia e espaços', paths.slice(0, 4).every(p => !!p) && paths[4] === null,
    JSON.stringify(paths));
  check('Ctrl+S não abre "salvar página" (preventDefault)', await ev(() => {
    const e = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    return document.body.dispatchEvent(e) === false;
  }));

  console.log('\n== suspeita S-1: storage cheio avisa e não finge ==');
  await ev(() => {
    if (!window.__origPut) window.__origPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) {
      if (k === 'nosso-code-workspace-v1') throw new DOMException('quota', 'QuotaExceededError');
      return window.__origPut.call(this, v, k);
    };
  });
  await page.click('.monaco-editor');
  await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type('// sem-espaco\n', { delay: 10 }); await sleep(1300);
  check('storage cheio: status diz NÃO salvou', await ev(() =>
    document.querySelector('#saveStatus').textContent.includes('NÃO salvou')),
    await ev(() => document.querySelector('#saveStatus').textContent));
  await ev(() => { IDBObjectStore.prototype.put = window.__origPut; });
  await page.keyboard.type('// voltou\n', { delay: 10 }); await sleep(1300);
  check('com espaço de novo, salva', await ev(() =>
    document.querySelector('#saveStatus').textContent.includes('Salvo')));

  console.log('\n== fonte da interface + modo simples ==');
  await ev(() => window.__nossoCode.showPanel('settings')); await sleep(500);
  const fontBefore = await ev(() => parseFloat(getComputedStyle(document.querySelector('#statusbar')).fontSize));
  await page.select('#setUiScale', 'g'); await sleep(400);
  const fontAfter = await ev(() => parseFloat(getComputedStyle(document.querySelector('#statusbar')).fontSize));
  check('letras da interface grandes aumentam a fonte', fontAfter > fontBefore, fontBefore + ' -> ' + fontAfter);
  await page.click('#setSimple'); await sleep(600);
  check('modo simples esconde Git/Plugins do trilho e do topo', await ev(() =>
    document.body.classList.contains('simple') &&
    document.querySelector('#rail [data-panel="git"]').offsetParent === null &&
    document.querySelector('#btnPluginsTop').offsetParent === null &&
    document.querySelector('#rail [data-panel="files"]').offsetParent !== null));
  await shot('45-modo-simples');
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(600);
  check('modo simples e letras grandes persistem', await ev(() =>
    document.body.classList.contains('simple') && document.body.dataset.ui === 'g'));
  await page.keyboard.down('Control'); await page.keyboard.down('Shift');
  await page.keyboard.press('KeyP'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
  await sleep(500);
  await page.type('#paletteInput', 'Modo simples'); await sleep(500);
  await page.keyboard.press('Enter'); await sleep(600);
  check('paleta desliga o modo simples (editor completo a um toque)', await ev(() =>
    !document.body.classList.contains('simple')));
  await ev(() => window.__nossoCode.showPanel('settings')); await sleep(400);
  await page.select('#setUiScale', 'm'); await sleep(300);

  console.log('\n== minimapa: PC sim, tela estreita não ==');
  check('minimapa desligado em arquivo curto (sem mancha)', await ev(() => {
    const m = document.querySelector('.monaco-editor .minimap');
    return !m || m.offsetWidth === 0;
  }));
  await ev(() => window.__nossoCode.editor.setValue('// linha\n'.repeat(90)));
  await sleep(900);
  await ev(() => { window.__nossoCode.openFile('Program.cs'); window.__nossoCode.openFile('app.js'); });
  await sleep(800);
  check('minimapa aparece em arquivo longo no PC', await ev(() => {
    const m = document.querySelector('.monaco-editor .minimap');
    return !!m && m.offsetWidth > 0;
  }));
  await ev(() => window.__nossoCode.openFile('Program.cs'));
  await sleep(600);
  check('minimapa some de novo em arquivo curto', await ev(() => {
    const m = document.querySelector('.monaco-editor .minimap');
    return !m || m.offsetWidth === 0;
  }));

  console.log('\n== CELULAR 390: alvos, teclado, sem rolagem ==');
  const mobCtx = browser.createBrowserContext ? await browser.createBrowserContext()
    : await browser.createIncognitoBrowserContext();
  const mob = await mobCtx.newPage();
  await interceptCdn(mob);
  const mev = (fn, ...a) => mob.evaluate(fn, ...a);
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mob.goto(URL, { waitUntil: 'domcontentloaded' });
  await mob.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  await sleep(500);
  await mob.tap('#homeContinue'); await sleep(700);
  check('celular sem rolagem horizontal', await mev(() =>
    document.documentElement.scrollWidth <= 391));
  const targets = await mev(() => {
    const vis = el => el && el.offsetParent !== null;
    const h = sel => { const el = document.querySelector(sel); return vis(el) ? el.getBoundingClientRect().height : -1; };
    return { hbtn: h('#btnInstall'), tabClose: h('.tab .close'), nav: h('#mobileNav button'),
             breadcrumb: h('#breadcrumbs button') };
  });
  check('alvos de toque ≥44px no celular', targets.hbtn >= 44 && targets.tabClose >= 44 &&
    targets.nav >= 44 && targets.breadcrumb >= 44, JSON.stringify(targets));
  check('minimapa desligado no celular', await mev(() => {
    const m = document.querySelector('.monaco-editor .minimap');
    return !m || m.offsetWidth === 0;
  }));
  check('status em uma linha no celular', await mev(() =>
    document.querySelector('#statusbar').getBoundingClientRect().height <= 40));
  // teclado virtual simulado: viewport encolhe
  await mob.setViewport({ width: 390, height: 420, isMobile: true, hasTouch: true });
  await sleep(700);
  check('modo teclado: topo/abas/status escondem, editor maximiza', await mev(() => {
    const ed = document.querySelector('#editorWrap').getBoundingClientRect();
    return document.body.classList.contains('kb-open') &&
      getComputedStyle(document.querySelector('header')).display === 'none' &&
      getComputedStyle(document.querySelector('#statusbar')).display === 'none' &&
      ed.height > 300;
  }), await mev(() => document.querySelector('#editorWrap').getBoundingClientRect().height + 'px'));
  await mob.screenshot({ path: path.join(SHOTS, '44-celular-teclado.png') });
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await sleep(700);
  check('teclado fechou: interface volta', await mev(() =>
    !document.body.classList.contains('kb-open') &&
    getComputedStyle(document.querySelector('header')).display !== 'none'));
  check('celular: modo simples esconde Git da barra inferior', await mev(() => {
    window.__nossoCode.setSimpleMode(true, false);
    const git = document.querySelector('#mobileNav [data-view="git"]');
    const files = document.querySelector('#mobileNav [data-view="files"]');
    const r = git.offsetParent === null && files.offsetParent !== null;
    window.__nossoCode.setSimpleMode(false, false);
    return r;
  }));

  const realErrors = consoleErrors.filter(e => !/Canceled: Canceled|funcaoQueNaoExiste/.test(e));
  check('zero pageerrors (fora Canceled do Monaco e erro do código da prévia)', realErrors.length === 0, realErrors.join(' | '));
  console.log(`\n== RESULTADO v0.3.1: ${passed} passaram, ${failed} falharam ==`);
  if (failures.length) console.log('Falhas:\n- ' + failures.join('\n- '));
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERRO FATAL', e); process.exit(2); });
