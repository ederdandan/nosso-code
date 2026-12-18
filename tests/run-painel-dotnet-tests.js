/* Testes do painel .NET sem o Companion ligado (Fase 3 substitui o card da Fase 0).
   Conferem que o card leva ao passo a passo, que o texto é honesto (nada diz
   que funciona sem instalar o Companion), que no celular o limite é explicado
   e que a prévia de um projeto só C# aponta para o ▶ Executar.
   Não precisa do .NET: nada aqui conecta de verdade. */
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

  /* porta onde ninguém escuta: o Companion "não está ligado" */
  await ev(() => window.__nossoCode.setCompPorta(1));
  await ev(() => window.__nossoCode.setCompPorta(47999));

  console.log('\n== card na tela inicial ==');
  check('card C# aparece na tela inicial', await visible('#homeCsharp'));
  const cardText = await ev(() => document.querySelector('#homeCsharp').innerText);
  check('card não diz mais "em construção"', !/em construção/i.test(cardText), cardText);
  check('card avisa que precisa instalar o Companion', /Companion/.test(cardText) && /instalar/i.test(cardText), cardText);
  check('card não promete o que não existe', !PROMETE.test(cardText), cardText);
  check('sem projeto C#, o ▶ Executar fica escondido', await ev(() => { const N = window.__nossoCode; N.files.length = 0; N.files.push({ path: 'index.html', content: '<h1>oi</h1>' }); return true; }) && (await sleep(1300), !(await visible('#btnRunTop'))));

  await ev(() => document.querySelector('#homeCsharp').click()); await sleep(300);
  check('tocar no card abre o painel .NET', await ev(() => document.querySelector('#panel-dotnet').classList.contains('active')));
  const body = await ev(() => document.querySelector('#dotnetBody').innerText);
  check('explica por que precisa do Companion', /não executa programas/.test(body) && /127\.0\.0\.1/.test(body), body);
  check('8 passos', await ev(() => document.querySelectorAll('#dotnetBody [data-passo]').length) === 8);
  for (const t of ['Conferir o aparelho', '.NET instalado', 'Instalar o Companion', 'Ligar o Companion', 'Permissão do navegador', 'Parear', 'Pasta do projeto', 'Teste final'])
    check('passo "' + t + '"', body.includes(t));
  check('passo 2 ensina conferir o .NET com Copiar', /dotnet --version/.test(body) && await ev(() => !!document.querySelector('[data-copiar="dotnet --version"]')));
  check('passo 2 tem link oficial do .NET', await ev(() => !!document.querySelector('#dotnetBody a[href^="https://dotnet.microsoft.com/"]')));
  check('passo 3 honesto: pacote ainda não está no NuGet', /ainda não está no NuGet/.test(body) && /--add-source/.test(body), body);
  check('passo 3 explica como abrir o terminal no Windows', /tecla Windows/.test(body) || /Cmd\+Espaço|Ctrl\+Alt\+T/.test(body));
  check('passo 4 mostra o comando para ligar', /nosso-code-companion/.test(body));
  check('opção de iniciar junto com o computador', /iniciar-com-o-computador ligar/.test(body));
  check('passo 6 pede ligar antes de parear', /Primeiro ligue o Companion/.test(body));
  check('teste final desabilitado sem Companion', await ev(() => document.querySelector('#compTeste').disabled));
  check('painel não promete o que não existe', !PROMETE.test(body), body.match(PROMETE)?.[0]);
  await ev(() => window.__nossoCode.procurarCompanion());
  await sleep(300);
  const diag = await ev(() => (document.querySelector('#compDiagnostico') || {}).innerText || '');
  check('não achou: diagnóstico com solução pronta', /Não encontrei o Companion/.test(diag) && /--porta 48000/.test(diag), diag);
  check('status bar: "desligado · Como ligar"', /desligado · Como ligar/.test(await ev(() => document.querySelector('#statusCompanion').innerText)));

  console.log('\n== item no menu Mais ==');
  await ev(() => window.__nossoCode.showPanel('more')); await sleep(200);
  check('item C# aparece no Mais', await visible('#moreCsharp'));
  check('item do Mais não diz "em construção"', !/em construção/i.test(await ev(() => document.querySelector('#moreCsharp').innerText)));
  await ev(() => document.querySelector('#moreCsharp').click()); await sleep(200);
  check('item do Mais abre o painel .NET', await ev(() => document.querySelector('#panel-dotnet').classList.contains('active')));

  console.log('\n== modo simples ==');
  await ev(() => document.body.classList.add('simple'));
  check('rodar C# continua no modo simples', await ev(() => !document.querySelector('#moreCsharp').hasAttribute('data-simple-hide') && !document.querySelector('#homeCsharp').hasAttribute('data-simple-hide')));
  await ev(() => document.body.classList.remove('simple'));

  console.log('\n== prévia e ▶ Executar em projeto só C# ==');
  await ev(() => {
    const N = window.__nossoCode;
    N.files.length = 0;
    N.files.push({ path: 'Program.cs', content: 'Console.WriteLine("Olá");' }, { path: 'App.csproj', content: '<Project Sdk="Microsoft.NET.Sdk"></Project>' });
  });
  await sleep(1300);
  check('botão ▶ Executar aparece em projeto C#', await visible('#btnRunTop'));
  check('status do Companion aparece em projeto C#', await visible('#statusCompanion'));
  check('detecta projeto só C#', await ev(() => window.__nossoCode.isCsharpOnlyProject()));
  await ev(() => window.__nossoCode.refreshPreview()); await sleep(200);
  const prev = await ev(() => document.querySelector('#previewFrame').srcdoc);
  check('prévia explica que é para HTML/CSS/JS', /HTML, CSS e JavaScript/.test(prev));
  check('prévia aponta para o ▶ Executar e o Companion', /Executar/.test(prev) && /Companion/.test(prev));
  const t = await ev(() => document.querySelector('#toast').innerText);
  check('aviso com botão "Executar"', /Executar/.test(t), t);
  await ev(() => { window.__run = window.__nossoCode.runDotnet('run'); });
  const r = await ev(() => window.__run);
  check('▶ Executar sem Companion não finge: leva ao passo a passo', r === null && await ev(() => document.querySelector('#panel-dotnet').classList.contains('active')));
  check('e avisa que o Companion não está ligado', /não está ligado/.test(await ev(() => document.querySelector('#toast').innerText)));
  check('F5 não recarrega a página (é Executar)', await ev(() => { const e = new KeyboardEvent('keydown', { key: 'F5', bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; }));
  await ev(() => { window.__nossoCode.files.push({ path: 'index.html', content: '<h1>oi</h1>' }); });
  check('projeto com HTML não é "só C#"', !(await ev(() => window.__nossoCode.isCsharpOnlyProject())));
  await ev(() => window.__nossoCode.refreshPreview()); await sleep(200);
  check('prévia normal quando há HTML', /<h1>oi<\/h1>/.test(await ev(() => document.querySelector('#previewFrame').srcdoc)));

  console.log('\n== celular ==');
  const mob = await ev(() => {
    const ua = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgentData', { value: { brands: [{ brand: 'Google Chrome', version: '159' }], mobile: true }, configurable: true });
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 14) Chrome/159.0 Mobile Safari/537.36', configurable: true });
    window.__nossoCode.renderDotnet();
    const el = document.querySelector('[data-passo="1"]');
    return { bad: el.classList.contains('bad'), text: el.innerText };
  });
  check('no celular o passo 1 explica o limite', mob.bad && /celular/.test(mob.text) && /PC/.test(mob.text), mob.text);

  check('sem erros de página', pageErrors.length === 0, pageErrors.join(' | '));
  await browser.close(); server.close();
  console.log(`\n== RESULTADO painel .NET: ${passed} passaram, ${failed} falharam ==`);
  if (failures.length) console.log(failures.map(f => '  - ' + f).join('\n'));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
