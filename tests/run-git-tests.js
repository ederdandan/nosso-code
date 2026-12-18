/* Playtest Git local — Nosso Code v0.2
   Mock stateful da api.github.com via interceptação; nenhum token real,
   nenhuma escrita real no GitHub. Monaco real servido de /tmp (mesmos
   arquivos oficiais do CDN; só o transporte muda por causa da proxy da VM). */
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
const TOKEN = 'token-falso-de-teste-123456';

/* ---------- mock stateful do GitHub ---------- */
function makeMock() {
  const state = {
    offline: false,
    calls: [],
    heads: { main: 'commit-base-1', dev: 'commit-base-1' },
    commits: { 'commit-base-1': { tree: 'tree-base-1', parents: [] } },
    trees: {
      'tree-base-1': {
        'index.html': { content: '<h1>Projeto teste</h1>\n', mode: '100644' },
        'app.js': { content: 'console.log("ola");\n', mode: '100644' },
        'style.css': { content: 'body { color: red; }\n', mode: '100644' },
        'README.md': { content: '# Projeto teste\n', mode: '100644' },
        'foto.png': { content: 'PNG-BINARIO', mode: '100644' },
        'src/util.js': { content: 'export const x = 1;\n', mode: '100644' },
      },
    },
    blobs: {},
    prs: [],
    seq: 1,
  };
  const b64 = s => Buffer.from(s, 'utf8').toString('base64');
  const unb64 = s => Buffer.from(s, 'base64').toString('utf8');
  function handle(method, url, body, auth) {
    const u = new URL(url);
    const p = u.pathname;
    state.calls.push(method + ' ' + p);
    if (auth !== 'Bearer ' + TOKEN)
      return { status: 401, json: { message: 'Bad credentials' } };
    if (method === 'GET' && p === '/user')
      return { status: 200, json: { login: 'eder-teste', avatar_url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', html_url: 'https://github.com/eder-teste' } };
    if (method === 'GET' && p === '/user/repos')
      return { status: 200, json: [
        { id: 1, name: 'projeto-teste', full_name: 'eder-teste/projeto-teste', private: true, default_branch: 'main', html_url: 'https://github.com/eder-teste/projeto-teste', updated_at: '2026-12-18T00:00:00Z' },
        { id: 2, name: 'site-publico', full_name: 'eder-teste/site-publico', private: false, default_branch: 'main', html_url: 'https://github.com/eder-teste/site-publico', updated_at: '2026-12-17T00:00:00Z' },
      ] };
    const repo = '/repos/eder-teste/projeto-teste';
    if (method === 'GET' && p === repo + '/branches')
      return { status: 200, json: Object.keys(state.heads).map(name => ({ name })) };
    let m;
    if (method === 'GET' && (m = p.match(new RegExp('^' + repo + '/git/ref/heads/(.+)$')))) {
      const branch = decodeURIComponent(m[1]);
      if (!state.heads[branch]) return { status: 404, json: { message: 'Not Found' } };
      return { status: 200, json: { ref: 'refs/heads/' + branch, object: { sha: state.heads[branch], type: 'commit' } } };
    }
    if (method === 'GET' && (m = p.match(new RegExp('^' + repo + '/git/commits/(.+)$')))) {
      const c = state.commits[m[1]];
      if (!c) return { status: 404, json: { message: 'Not Found' } };
      return { status: 200, json: { sha: m[1], tree: { sha: c.tree } } };
    }
    if (method === 'GET' && (m = p.match(new RegExp('^' + repo + '/git/trees/(.+)$')))) {
      const t = state.trees[m[1]];
      if (!t) return { status: 404, json: { message: 'Not Found' } };
      return { status: 200, json: { sha: m[1], truncated: false, tree: Object.entries(t).map(([path, f]) => ({
        path, mode: f.mode, type: 'blob', sha: 'blob-' + Buffer.from(path).toString('hex'), size: Buffer.byteLength(f.content),
      })) } };
    }
    if (method === 'GET' && (m = p.match(new RegExp('^' + repo + '/git/blobs/(.+)$')))) {
      const sha = m[1];
      if (state.blobs[sha] !== undefined)
        return { status: 200, json: { content: b64(state.blobs[sha]), encoding: 'base64' } };
      for (const t of Object.values(state.trees))
        for (const [path, f] of Object.entries(t))
          if ('blob-' + Buffer.from(path).toString('hex') === sha)
            return { status: 200, json: { content: b64(f.content), encoding: 'base64' } };
      return { status: 404, json: { message: 'Not Found' } };
    }
    if (method === 'POST' && p === repo + '/git/blobs') {
      const sha = 'blob-novo-' + (state.seq++);
      state.blobs[sha] = unb64(body.content);
      return { status: 201, json: { sha } };
    }
    if (method === 'POST' && p === repo + '/git/trees') {
      const base = state.trees[body.base_tree];
      if (!base) return { status: 422, json: { message: 'base_tree invalido' } };
      const next = JSON.parse(JSON.stringify(base));
      for (const e of body.tree) {
        if (e.sha === null) delete next[e.path];
        else next[e.path] = { content: state.blobs[e.sha], mode: e.mode };
      }
      const sha = 'tree-nova-' + (state.seq++);
      state.trees[sha] = next;
      return { status: 201, json: { sha } };
    }
    if (method === 'POST' && p === repo + '/git/commits') {
      const sha = 'commit-novo-' + (state.seq++);
      state.commits[sha] = { tree: body.tree, parents: body.parents, message: body.message };
      return { status: 201, json: { sha, html_url: 'https://github.com/eder-teste/projeto-teste/commit/' + sha } };
    }
    if (method === 'PATCH' && (m = p.match(new RegExp('^' + repo + '/git/refs/heads/(.+)$')))) {
      const branch = decodeURIComponent(m[1]);
      const commit = state.commits[body.sha];
      if (!commit || commit.parents[0] !== state.heads[branch])
        return { status: 422, json: { message: 'Update is not a fast forward' } };
      state.heads[branch] = body.sha;
      return { status: 200, json: { ref: 'refs/heads/' + branch, object: { sha: body.sha } } };
    }
    if (method === 'POST' && p === repo + '/git/refs') {
      const branch = body.ref.replace('refs/heads/', '');
      if (state.heads[branch]) return { status: 422, json: { message: 'Reference already exists' } };
      state.heads[branch] = body.sha;
      return { status: 201, json: { ref: body.ref, object: { sha: body.sha } } };
    }
    if (method === 'POST' && p === repo + '/pulls') {
      const pr = { number: state.prs.length + 1, title: body.title, head: body.head, base: body.base,
        html_url: 'https://github.com/eder-teste/projeto-teste/pull/' + (state.prs.length + 1) };
      state.prs.push(pr);
      return { status: 201, json: pr };
    }
    return { status: 404, json: { message: 'Not Found (mock): ' + method + ' ' + p } };
  }
  return { state, handle };
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${server.address().port}/nosso-code-simulador.html`;
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const mock = makeMock();
  async function intercept(page) {
    await page.setRequestInterception(true);
    page.on('request', req => {
      const u = req.url();
      const m = u.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
      if (m) {
        const file = path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
        if (fs.existsSync(file)) {
          const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'application/javascript';
          return req.respond({ status: 200, contentType: type, headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(file) });
        }
      }
      if (u.startsWith('https://api.github.com/')) {
        const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type,accept,x-github-api-version', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS' };
        if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors, body: '' });
        if (mock.state.offline) return req.abort('internetdisconnected').catch(() => {});
        let body = null;
        try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch (e) {}
        const r = mock.handle(req.method(), u, body, req.headers()['authorization'] || '');
        return req.respond({ status: r.status, contentType: 'application/json', headers: cors, body: JSON.stringify(r.json) });
      }
      req.continue().catch(() => {});
    });
  }

  /* O service worker controla a página a partir da 2ª abertura e busca o Monaco
   por conta própria: interceptamos também as requisições dele (CDP Fetch),
   servindo os mesmos arquivos oficiais locais. Só o transporte muda. */
async function interceptServiceWorkerCdn(browser) {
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
    } catch (err) { /* SW sem interceptação: Monaco vem do cache runtime */ }
  });
}

  await interceptServiceWorkerCdn(browser);
  const page = await browser.newPage();
  await intercept(page);
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
  const shot = n => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitMonaco = () => page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  const gitText = () => page.evaluate(() => document.querySelector('#gitBody').innerText);

  console.log('\n== GIT DESKTOP ==');
  await page.setViewport({ width: 1280, height: 850 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await waitMonaco();
  const VERSAO_CURTA = 'v' + require('../version.json').version.split('.').slice(0, 2).join('.');
  check('versão visível (version.json)', await page.evaluate(v => document.querySelector('.badge').textContent.includes(v), VERSAO_CURTA));
  await page.click('#homeGit'); await sleep(600);
  check('painel Git abre pela tela inicial', await page.evaluate(() => document.querySelector('#panel-git').classList.contains('active')));
  check('instruções de token em português', (await gitText()).includes('fine-grained'));
  await shot('14-desktop-git-conectar');

  // token inválido
  await page.type('#gitToken', 'token-errado-qualquer');
  await page.click('#btnGitConnect'); await sleep(900);
  check('token inválido mostra erro em português', (await gitText()).includes('inválida ou expirada') && (await gitText()).includes('apagamos a chave'));
  check('token inválido não fica guardado', await page.evaluate(() =>
    !sessionStorage.getItem('nosso-code-git-token-session') && !localStorage.getItem('nosso-code-git-token-remember')));

  // conectar válido (só sessão)
  await page.evaluate(() => { document.querySelector('#gitToken').value = ''; });
  await page.type('#gitToken', TOKEN);
  await page.click('#btnGitConnect'); await sleep(1200);
  check('conecta e mostra usuário', (await gitText()).includes('eder-teste'));
  check('token fora do localStorage por padrão', await page.evaluate(() =>
    !localStorage.getItem('nosso-code-git-token-remember') &&
    !!sessionStorage.getItem('nosso-code-git-token-session')));
  check('lista repositórios com selo privado/público', await page.evaluate(() => {
    const t = document.querySelector('#gitBody').innerText;
    return t.includes('projeto-teste') && t.includes('privado') && t.includes('público');
  }));
  await page.type('#gitRepoSearch', 'projeto'); await sleep(400);
  check('busca filtra repositórios', await page.evaluate(() =>
    document.querySelectorAll('.repo-item').length === 1));
  await page.evaluate(() => document.querySelector('.repo-item').click()); await sleep(900);
  check('branches carregam', await page.evaluate(() =>
    [...document.querySelectorAll('#gitBranchSelect option')].map(o => o.value).join(',') === 'main,dev'));
  await shot('15-desktop-git-repos');

  // clonar
  await page.click('#btnGitClone'); await sleep(500);
  check('clone pede confirmação', await page.evaluate(() =>
    document.querySelector('#modalBackdrop').classList.contains('open')));
  await page.click('#modalOk'); await sleep(1600);
  check('clone traz arquivos de texto', await page.evaluate(() =>
    window.__nossoCode.mode === 'git' && window.__nossoCode.files.length === 5 &&
    window.__nossoCode.files.some(f => f.path === 'src/util.js')));
  check('binário não clonado, com aviso honesto', await page.evaluate(() =>
    !window.__nossoCode.files.some(f => f.path === 'foto.png')) &&
    (await gitText()).includes('não editável'));
  check('snapshot base guardado sem token', await page.evaluate(() => {
    const raw = JSON.stringify(window.__nossoCode.storeGet('nosso-code-git-v1') || '');
    return raw.includes('commit-base-1') && !raw.includes('token-falso');
  }));
  await shot('16-desktop-git-clonado');

  // editar 2, criar 1, excluir 1
  await page.evaluate(() => window.__nossoCode.openFile('app.js')); await sleep(500);
  await page.click('.monaco-editor');
  await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type('console.log("editado");\n', { delay: 20 }); await sleep(900);
  await page.evaluate(() => window.__nossoCode.openFile('style.css')); await sleep(500);
  await page.click('.monaco-editor');
  await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
  await page.keyboard.type('h1 { color: blue; }\n', { delay: 20 }); await sleep(900);
  await page.evaluate(() => window.__nossoCode.showPanel('files')); await sleep(300);
  await page.click('#btnNewFile'); await sleep(400);
  await page.evaluate(() => { document.querySelector('#modalInput').value = 'novo.txt'; });
  await page.click('#modalOk'); await sleep(700);
  await page.evaluate(() => window.__nossoCode.openFile('README.md')); await sleep(400);
  await page.click('#btnDelete'); await sleep(700);
  await page.evaluate(() => window.__nossoCode.showPanel('git')); await sleep(600);
  const changes = await page.evaluate(() => window.__nossoCode.git.changes);
  check('alterações detectadas (2 M, 1 N, 1 D)', JSON.stringify(changes) ===
    JSON.stringify(['M app.js', 'D README.md', 'N novo.txt', 'M style.css'].sort((a, b) => a.slice(2).localeCompare(b.slice(2)))),
    JSON.stringify(changes));
  check('contador de alterações atualizado após excluir', await page.evaluate(() =>
    document.querySelector('#saveStatus').textContent.includes('4 alterações')),
    await page.evaluate(() => document.querySelector('#saveStatus').textContent));
  await shot('17-desktop-git-alteracoes');

  // diff
  await page.evaluate(() => document.querySelector('[data-diff="app.js"]').click()); await sleep(1000);
  check('diff abre com Monaco', await page.evaluate(() =>
    document.querySelector('#diffBackdrop').classList.contains('open') &&
    !!document.querySelector('#diffEditor .monaco-diff-editor, #diffEditor .monaco-editor')));
  await shot('18-desktop-git-diff');
  await page.click('#btnCloseDiff'); await sleep(400);

  // desmarcar style.css e commitar o resto
  await page.evaluate(() => document.querySelector('[data-change="style.css"]').click()); await sleep(500);
  check('commit sem mensagem: botão desativado com dica (v0.3.1)', await page.evaluate(() =>
    document.querySelector('#btnGitCommit').disabled &&
    document.querySelector('#gitCommitHint').innerText.includes('mensagem')));
  await page.type('#gitCommitMsg', 'Edita app, cria novo e remove README'); await sleep(300);
  check('com mensagem, botão libera', await page.evaluate(() =>
    !document.querySelector('#btnGitCommit').disabled));
  await page.click('#btnGitCommit'); await sleep(600);
  check('confirmação mostra repo, branch e arquivos', await page.evaluate(() => {
    const t = document.querySelector('#modalBody').innerText;
    return t.includes('eder-teste/projeto-teste') && t.includes('main') && t.includes('app.js') && !t.includes('style.css');
  }));
  await shot('19-desktop-git-confirmacao');
  await page.click('#modalOk'); await sleep(1800);
  const headMain = mock.state.heads.main;
  const treeMain = mock.state.trees[mock.state.commits[headMain].tree];
  check('commit+push: remoto atualizado (app/novo/README)', headMain !== 'commit-base-1' &&
    treeMain['app.js'].content.includes('editado') && !!treeMain['novo.txt'] && !treeMain['README.md']);
  check('commit seletivo: style.css NÃO foi enviado', treeMain['style.css'].content === 'body { color: red; }\n');
  check('chamadas blobs/tree/commit/ref aconteceram', ['POST /repos/eder-teste/projeto-teste/git/blobs',
    'POST /repos/eder-teste/projeto-teste/git/trees', 'POST /repos/eder-teste/projeto-teste/git/commits',
    'PATCH /repos/eder-teste/projeto-teste/git/refs/heads/main'].every(c => mock.state.calls.includes(c)),
    mock.state.calls.join(' | '));
  check('sucesso mostra link do commit', await page.evaluate(() =>
    !!document.querySelector('#gitNotice a') && document.querySelector('#gitNotice').innerText.includes('Salvo no GitHub')));
  check('restou só style.css como alteração', JSON.stringify(await page.evaluate(() => window.__nossoCode.git.changes)) === JSON.stringify(['M style.css']));
  await shot('20-desktop-git-commitado');

  // remoto avança por fora -> commit bloqueado
  const extTree = 'tree-externa-1';
  mock.state.trees[extTree] = JSON.parse(JSON.stringify(treeMain));
  mock.state.trees[extTree]['index.html'] = { content: '<h1>Mudou por fora</h1>\n', mode: '100644' };
  mock.state.commits['commit-externo-1'] = { tree: extTree, parents: [headMain] };
  mock.state.heads.main = 'commit-externo-1';
  await page.type('#gitCommitMsg', 'Tenta enviar style');
  await page.click('#btnGitCommit'); await sleep(500);
  await page.click('#modalOk'); await sleep(1400);
  check('remoto avançado bloqueia o envio', await page.evaluate(() =>
    document.querySelector('#modalBackdrop').classList.contains('open') &&
    document.querySelector('#modalBody').innerText.includes('não enviou')));
  check('nada foi sobrescrito no remoto', mock.state.heads.main === 'commit-externo-1');
  await page.click('#modalOk'); await sleep(500);

  // pull com alteração local não sobrescreve
  await page.click('#btnGitPull'); await sleep(1200);
  check('pull com alteração local avisa e não sobrescreve', await page.evaluate(() =>
    document.querySelector('#modalBackdrop').classList.contains('open') &&
    document.querySelector('#modalBody').innerText.includes('não atualizou') &&
    window.__nossoCode.contentOf('index.html').includes('Projeto teste')));
  await page.click('#modalOk'); await sleep(500);

  // branch nova + commit nela + PR
  await page.type('#gitNewBranch', 'teste-eder');
  await page.click('#btnGitCreateBranch'); await sleep(1200);
  check('branch nova criada e ativa', mock.state.heads['teste-eder'] === headMain &&
    await page.evaluate(() => window.__nossoCode.git.branch) === 'teste-eder');
  await page.evaluate(() => { document.querySelector('#gitCommitMsg').value = ''; });
  await page.type('#gitCommitMsg', 'Style azul na branch de teste');
  await page.click('#btnGitCommit'); await sleep(500);
  await page.click('#modalOk'); await sleep(1800);
  const headBranch = mock.state.heads['teste-eder'];
  check('commit na branch nova enviado', headBranch !== headMain &&
    mock.state.trees[mock.state.commits[headBranch].tree]['style.css'].content.includes('blue'));
  check('sem alterações depois do commit', (await page.evaluate(() => window.__nossoCode.git.changes)).length === 0);
  await page.evaluate(() => { document.querySelector('#gitPrTitle').value = ''; });
  await page.type('#gitPrTitle', 'Style azul');
  await page.type('#gitPrBody', 'Teste do Nosso Code');
  await page.click('#btnGitCreatePR'); await sleep(1200);
  check('pull request aberto', mock.state.prs.length === 1 && mock.state.prs[0].head === 'teste-eder' &&
    mock.state.prs[0].base === 'main' && (await gitText()).includes('Pedido de revisão aberto'));
  await shot('21-desktop-git-pr');

  // recarregar restaura workspace Git
  await page.reload({ waitUntil: 'domcontentloaded' }); await waitMonaco(); await sleep(1500);
  check('recarregar restaura repo/branch/base', await page.evaluate(() => {
    const g = window.__nossoCode.git;
    return g.repo === 'eder-teste/projeto-teste' && g.branch === 'teste-eder' && g.changes.length === 0;
  }));
  check('reconecta com token da sessão', await page.evaluate(() => window.__nossoCode.git.connected));
  await page.evaluate(() => { if (!document.querySelector('#home').classList.contains('hidden')) document.querySelector('#homeContinue').click(); }); await sleep(400);
  await page.evaluate(() => window.__nossoCode.showPanel('git')); await sleep(600);

  // desconectar apaga token
  await page.click('#btnGitDisconnect'); await sleep(600);
  check('desconectar apaga token dos dois lugares', await page.evaluate(() =>
    !sessionStorage.getItem('nosso-code-git-token-session') &&
    !localStorage.getItem('nosso-code-git-token-remember')),
    await page.evaluate(() => JSON.stringify({connected: window.__nossoCode.git.connected,
      btn: !!document.querySelector('#btnGitDisconnect'),
      panel: document.querySelector('#panel-git').className,
      home: document.querySelector('#home').className})));
  check('token nunca apareceu na tela', !(await page.evaluate(() => document.body.innerText)).includes(TOKEN));

  // offline
  mock.state.offline = true;
  await page.type('#gitToken', TOKEN);
  await page.click('#btnGitConnect'); await sleep(1200);
  check('offline mostra erro em português', (await gitText()).includes('Sem conexão com o GitHub'));
  mock.state.offline = false;

  console.log('\n== GIT CELULAR 390 ==');
  const mobCtx = await browser.createBrowserContext();
  const mob = await mobCtx.newPage();
  await intercept(mob);
  mob.on('console', m => { if (m.type() === 'error') consoleErrors.push('mobile: ' + m.text()); });
  mob.on('pageerror', e => consoleErrors.push('mobile pageerror: ' + e.message));
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mob.goto(URL, { waitUntil: 'domcontentloaded' });
  await mob.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 40000 });
  await sleep(500);
  await mob.tap('#homeGit'); await sleep(700);
  check('celular: painel Git abre', await mob.evaluate(() => document.body.dataset.view) === 'git');
  check('celular: sem rolagem horizontal no Git', await mob.evaluate(() => document.documentElement.scrollWidth <= 391),
    await mob.evaluate(() => 'scrollWidth=' + document.documentElement.scrollWidth));
  check('celular: botão conectar com alvo ≥44px', await mob.evaluate(() =>
    document.querySelector('#btnGitConnect').getBoundingClientRect().height >= 44));
  await mob.screenshot({ path: path.join(SHOTS, '22-celular-git.png') });
  await mob.tap('#mobileNav button[data-view="more"]'); await sleep(500);
  check('celular: Git também está no Mais', await mob.evaluate(() =>
    document.querySelector('#moreGit').innerText.includes('Git local')));
  await mob.tap('#moreGit'); await sleep(600);
  check('celular: Mais leva ao painel Git', await mob.evaluate(() => document.body.dataset.view) === 'git');

  // 401 e offline são provocados de propósito neste teste; o navegador registra o fetch falho
  const realErrors = consoleErrors.filter(e => !/favicon|401 \(Unauthorized\)|ERR_INTERNET_DISCONNECTED/.test(e));
  check('sem erros de console', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

  console.log(`\nRESULTADO GIT: ${passed} passaram, ${failed} falharam`);
  if (failures.length) console.log('Falhas:\n- ' + failures.join('\n- '));
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERRO NO HARNESS:', e); process.exit(2); });
