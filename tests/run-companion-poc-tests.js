/* Testes da Fase 1 — prova de conceito do acesso a localhost.
   Sobe o programa de teste do Companion (companion/PocPing, C#) numa porta
   livre e confere:
   - o /ping responde, recusa origem estranha e responde ao preflight;
   - só escuta em 127.0.0.1 (não aparece no IP da rede);
   - a página companion-teste.html conecta vinda de http://127.0.0.1;
   - a mesma página "vinda" de https://ederdandan.github.io é bloqueada pelo
     Chrome sem a permissão de rede local e conecta com ela;
   - o comando escondido do app (paleta) conecta.
   Sem o .NET SDK na máquina, a suíte avisa e é pulada (não falha). */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const os = require('os'); const net = require('net');
const { spawn, spawnSync } = require('child_process');
const DIR = path.join(__dirname, '..');
const PROJ = path.join(DIR, 'companion', 'PocPing');
const GITHUB = 'https://ederdandan.github.io';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; failures.push(name + (detail ? ' — ' + detail : '')); console.log('  ✗ FALHOU:', name, detail); }
}

if (spawnSync('dotnet', ['--version']).status !== 0) {
  console.log('  ⚠ .NET SDK não encontrado: suíte do Companion pulada.');
  process.exit(0);
}

const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
function req(port, { method = 'GET', host = '127.0.0.1', headers = {} } = {}) {
  return new Promise(res => {
    const r = http.request({ host, port, path: '/ping', method, headers, timeout: 3000 }, resp => {
      let body = ''; resp.on('data', d => body += d); resp.on('end', () => res({ status: resp.statusCode, headers: resp.headers, body }));
    });
    r.on('error', e => res({ error: e.code || e.message }));
    r.on('timeout', () => { r.destroy(); res({ error: 'timeout' }); });
    r.end();
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((q, res) => {
  const rel = decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html';
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

let companion;
(async () => {
  console.log('\n== compilar e ligar o programa de teste (C#) ==');
  const build = spawnSync('dotnet', ['build', PROJ, '-nologo', '-v', 'q'], { encoding: 'utf8' });
  check('compila', build.status === 0, (build.stdout + build.stderr).slice(-800));
  if (build.status !== 0) return finish();
  const port = await freePort();
  companion = spawn('dotnet', [path.join(PROJ, 'bin', 'Debug', 'net8.0', 'PocPing.dll'), '--porta', String(port)]);
  let saida = ''; companion.stdout.on('data', d => saida += d); companion.stderr.on('data', d => saida += d);
  for (let i = 0; i < 60 && !/Escutando/.test(saida); i++) await sleep(250);
  check('liga e avisa onde escuta', /Escutando só em http:\/\/127\.0\.0\.1:/.test(saida), saida);

  console.log('\n== /ping direto ==');
  const p = await req(port);
  let j = {}; try { j = JSON.parse(p.body); } catch (e) {}
  check('GET /ping responde 200', p.status === 200, JSON.stringify(p));
  check('identifica o app e a versão', j.app === 'nosso-code-companion' && /poc/.test(j.versao || ''), p.body);
  const bad = await req(port, { headers: { Origin: 'https://site-estranho.example' } });
  check('origem estranha é recusada (403)', bad.status === 403);
  check('origem estranha não recebe CORS', !bad.headers['access-control-allow-origin']);
  const okOrigin = await req(port, { headers: { Origin: GITHUB } });
  check('origem do Nosso Code recebe CORS', okOrigin.headers['access-control-allow-origin'] === GITHUB);
  const local = await req(port, { headers: { Origin: 'http://127.0.0.1:5555' } });
  check('origem http://127.0.0.1 (testes) recebe CORS', local.headers['access-control-allow-origin'] === 'http://127.0.0.1:5555');
  const pre = await req(port, { method: 'OPTIONS', headers: { Origin: GITHUB, 'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Private-Network': 'true', 'Access-Control-Request-Local-Network': 'true' } });
  check('preflight responde 204', pre.status === 204);
  check('preflight libera rede privada (PNA)', pre.headers['access-control-allow-private-network'] === 'true');
  check('preflight libera rede local (LNA)', pre.headers['access-control-allow-local-network'] === 'true');
  const lan = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal);
  if (lan) {
    const viaRede = await req(port, { host: lan.address });
    check('não aparece no IP da rede (' + lan.address + ')', !!viaRede.error, JSON.stringify(viaRede));
  } else console.log('  (sem IP de rede para conferir)');

  console.log('\n== navegador ==');
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const html = fs.readFileSync(path.join(DIR, 'companion-teste.html'));
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  console.log('  ' + await browser.version());
  async function rodarPagina(url, conceder) {
    const ctx = await browser.createBrowserContext();
    if (conceder) {
      const cdp = await browser.target().createCDPSession();
      for (const name of ['local-network-access', 'local-network', 'loopback-network'])
        await cdp.send('Browser.setPermission', { origin: GITHUB, browserContextId: ctx.id, permission: { name }, setting: 'granted' }).catch(() => {});
    }
    const page = await ctx.newPage(); const cons = [];
    page.on('console', m => cons.push(m.text()));
    if (url.startsWith(GITHUB)) {
      await page.setRequestInterception(true);
      page.on('request', q => q.url().startsWith(GITHUB) ? q.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: html }) : q.continue());
    }
    await page.goto(url + `?auto&porta=${port}`);
    await page.waitForFunction(() => window.__resultadoTeste, { timeout: 40000 }).catch(() => {});
    const r = await page.evaluate(() => window.__resultadoTeste);
    await ctx.close();
    return { ...(r || {}), console: cons.join('\n') };
  }
  const a = await rodarPagina(BASE + '/companion-teste.html');
  check('página de teste em http://127.0.0.1 conecta', a.status === 'ok', a.relatorio);
  const b = await rodarPagina(GITHUB + '/nosso-code/companion-teste.html', false);
  check('vinda do github.io SEM permissão: bloqueada', b.status === 'erro', b.relatorio);
  check('o bloqueio cita o endereço "loopback" (Local Network Access)', /loopback/.test(b.console), b.console);
  const c = await rodarPagina(GITHUB + '/nosso-code/companion-teste.html', true);
  check('vinda do github.io COM permissão: conecta', c.status === 'ok', c.relatorio);

  console.log('\n== comando escondido no app ==');
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setRequestInterception(true);
  page.on('request', q => {
    const m = q.url().match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@0\.52\.2\/min\/(.+)$/);
    if (m) {
      const file = path.join(MONACO_LOCAL, decodeURIComponent(m[1].split('?')[0]));
      if (fs.existsSync(file)) return q.respond({ status: 200, contentType: file.endsWith('.css') ? 'text/css' : 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(file) });
    }
    q.continue().catch(() => {});
  });
  await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyP');
  await page.keyboard.up('Shift'); await page.keyboard.up('Control'); await sleep(200);
  await page.keyboard.type('companion'); await sleep(200);
  const lista = await page.evaluate(() => document.querySelector('#paletteList').innerText);
  check('paleta encontra "Diagnóstico: testar conexão com o Companion"', /testar conexão com o Companion/i.test(lista), lista);
  await page.keyboard.press('Escape');
  const r = await page.evaluate(p => window.__nossoCode.companionPingTest(p), port);
  check('comando do app conecta', r.ok, r.report);
  const modal = await page.evaluate(() => document.querySelector('#modalTitle').textContent + '\n' + document.querySelector('#modalBody').innerText);
  check('mostra que respondeu e que nada foi executado', /respondeu/.test(modal) && /Nada foi executado/.test(modal), modal);
  await browser.close();
  finish();
})().catch(e => { console.error(e); failed++; failures.push(String(e)); finish(); });

function finish() {
  if (companion) companion.kill();
  server.close();
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
}
