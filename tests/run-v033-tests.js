/* Testes v0.3.3 — Fase 0 do Companion: card honesto "em construção".
   Conferem que o card aparece, explica o recurso e NADA sugere que já funciona. */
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
/* frases que dariam a entender que já funciona */
const PROMETE = /já (funciona|está pronto|disponível)|clique para rodar|pronto para usar/i;

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const URL = BASE + '/nosso-code-simulador.html';
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await interceptCdn(page);
  const pageErrors = [];
  page.on('pageerror', e => { if (!/Canceled/.test(e.message)) pageErrors.push(e.message); });
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const modalOpen = () => ev(() => document.querySelector('#modalBackdrop').classList.contains('open'));
  const visible = sel => ev(s => { const el = document.querySelector(s); return !!el && el.offsetParent !== null; }, sel);

  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  await sleep(500);

  console.log('\n== card na tela inicial ==');
  check('card C# aparece na tela inicial', await visible('#homeCsharp'));
  const cardText = await ev(() => document.querySelector('#homeCsharp').innerText);
  check('card diz "em construção"', /em construção/i.test(cardText), cardText);
  check('card diz que ainda não funciona', /ainda não funciona/i.test(cardText), cardText);
  check('card não promete o que não existe', !PROMETE.test(cardText), cardText);

  await ev(() => document.querySelector('#homeCsharp').click()); await sleep(200);
  check('tocar no card abre a explicação', await modalOpen());
  const body = await ev(() => document.querySelector('#modalTitle').textContent + '\n' + document.querySelector('#modalBody').innerText);
  check('título diz "em construção"', /em construção/i.test(body));
  check('explica que ainda não funciona', /ainda não funciona/i.test(body));
  check('cita console', /console/i.test(body));
  check('cita API', /API/.test(body));
  check('cita testes', /testes/i.test(body));
  check('cita criar projetos', /criar projetos/i.test(body));
  check('exige instalar o Companion uma vez', /instalar uma vez/i.test(body) && /Companion/.test(body));
  check('só no PC com Chrome/Edge', /PC/.test(body) && /Chrome/.test(body) && /Edge/.test(body));
  check('diz que no celular não vai funcionar', /celular/i.test(body));
  check('explicação não promete o que não existe', !PROMETE.test(body), body.match(PROMETE)?.[0]);
  check('só um botão (Entendi), sem "Confirmar" enganoso', await ev(() =>
    getComputedStyle(document.querySelector('#modalCancel')).display === 'none' && document.querySelector('#modalOk').textContent === 'Entendi'));
  await ev(() => document.querySelector('#modalOk').click()); await sleep(200);
  check('Entendi fecha', !(await modalOpen()));
  await ev(() => { window.__nossoCode.showCsharpSoon(); }); await sleep(100);
  await page.keyboard.press('Escape'); await sleep(200);
  check('Esc fecha', !(await modalOpen()));
  await ev(() => document.querySelector('#homeHelp').click()); await sleep(200);
  check('outros modais voltam a ter o segundo botão', await ev(() => getComputedStyle(document.querySelector('#modalCancel')).display !== 'none'));
  await ev(() => document.querySelector('#modalCancel').click()); await sleep(200);

  console.log('\n== item no menu Mais ==');
  await ev(() => window.__nossoCode.hideHome());
  await ev(() => window.__nossoCode.showPanel('more')); await sleep(200);
  check('item C# aparece no Mais', await visible('#moreCsharp'));
  const moreText = await ev(() => document.querySelector('#moreCsharp').innerText);
  check('item do Mais diz "em construção"', /em construção/i.test(moreText), moreText);
  await ev(() => document.querySelector('#moreCsharp').click()); await sleep(200);
  check('item do Mais abre a mesma explicação', await modalOpen() && /em construção/i.test(await ev(() => document.querySelector('#modalTitle').textContent)));
  await ev(() => document.querySelector('#modalOk').click()); await sleep(200);

  console.log('\n== modo simples ==');
  await ev(() => document.body.classList.add('simple'));
  check('card continua no modo simples (é aviso, não recurso avançado)', await ev(() => !document.querySelector('#moreCsharp').hasAttribute('data-simple-hide') && !document.querySelector('#homeCsharp').hasAttribute('data-simple-hide')));
  await ev(() => document.body.classList.remove('simple'));

  console.log('\n== prévia em projeto só C# ==');
  await ev(() => {
    const N = window.__nossoCode;
    N.files.length = 0;
    N.files.push({ path: 'Program.cs', content: 'Console.WriteLine("Olá");' }, { path: 'App.csproj', content: '<Project Sdk="Microsoft.NET.Sdk"></Project>' });
  });
  check('detecta projeto só C#', await ev(() => window.__nossoCode.isCsharpOnlyProject()));
  await ev(() => window.__nossoCode.refreshPreview()); await sleep(200);
  const prev = await ev(() => document.querySelector('#previewFrame').srcdoc);
  check('prévia explica que é para HTML/CSS/JS', /HTML, CSS e JavaScript/.test(prev));
  check('prévia aponta para o card', /Rodar C# com o .NET da sua máquina/.test(prev));
  check('prévia diz que ainda não está pronto', /Ainda não está pronto/i.test(prev));
  check('prévia não promete o que não existe', !PROMETE.test(prev));
  const t = await ev(() => document.querySelector('#toast').innerText);
  check('aviso com "Saber mais"', /Saber mais/.test(t) && /em construção/i.test(t), t);
  await ev(() => [...document.querySelectorAll('#toast button')].find(b => /Saber mais/.test(b.textContent)).click()); await sleep(200);
  check('"Saber mais" abre a explicação', await modalOpen());
  await ev(() => document.querySelector('#modalOk').click()); await sleep(200);

  await ev(() => { window.__nossoCode.files.push({ path: 'index.html', content: '<h1>oi</h1>' }); });
  check('projeto com HTML não é "só C#"', !(await ev(() => window.__nossoCode.isCsharpOnlyProject())));
  await ev(() => window.__nossoCode.refreshPreview()); await sleep(200);
  check('prévia normal quando há HTML', /<h1>oi<\/h1>/.test(await ev(() => document.querySelector('#previewFrame').srcdoc)));
  await ev(() => { const N = window.__nossoCode; N.files.length = 0; N.files.push({ path: 'notas.txt', content: 'x' }); N.refreshPreview(); });
  check('projeto sem HTML e sem C# mantém o aviso antigo', /Sem index.html/.test(await ev(() => document.querySelector('#previewFrame').srcdoc)));

  check('sem erros de página', pageErrors.length === 0, pageErrors.join(' | '));
  await browser.close(); server.close();
  console.log(`\n== RESULTADO v0.3.3: ${passed} passaram, ${failed} falharam ==`);
  if (failures.length) console.log(failures.map(f => '  - ' + f).join('\n'));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
