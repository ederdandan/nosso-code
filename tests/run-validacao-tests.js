/* Validação com programas de verdade (Fases 5 a 7 + o que já existia).
   20 cenários, cada um é um projeto pequeno que uma pessoa escreveria:
   - 1 a 8: HTML, CSS e JavaScript na prévia (DOM, eventos, console, erro,
     vários arquivos, async, formulário, canvas);
   - 9 a 20: C# com o .NET da máquina pelo Companion de verdade (console,
     ReadLine, LINQ, exceção, async, argumentos e variáveis, vários arquivos,
     erro de compilação, Minimal API + arquivo .http, painel Requisições,
     solução com classlib + console + xUnit no painel Testes, NuGet e terminal
     dotnet).
   Sem o .NET SDK, os cenários de C# são pulados (os de HTML/JS rodam). */
const { puppeteer, CHROME_PATH, MONACO_LOCAL } = require('./env');
const fs = require('fs'); const path = require('path'); const http = require('http');
const os = require('os'); const net = require('net');
const { spawn, spawnSync } = require('child_process');
const DIR = path.join(__dirname, '..');
const PROJ = path.join(DIR, 'companion', 'NossoCode.Companion');
const DLL = path.join(PROJ, 'bin', 'Debug', 'net8.0', 'NossoCode.Companion.dll');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; failures.push(name + (detail ? ' — ' + String(detail).slice(0, 1500) : '')); console.log('  ✗ FALHOU:', name, String(detail).slice(0, 1500)); }
}
const temDotnet = spawnSync('dotnet', ['--version']).status === 0;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function esperar(cond, ms = 30000, passo = 150) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await cond()) return true; await sleep(passo); }
  return false;
}

/* servidor da página + uma "API pública" sem CORS + um NuGet de mentira (só o índice e a busca) */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
let BASE = '';
const server = http.createServer((q, res) => {
  const url = q.url.split('?')[0];
  if (url === '/api-sem-cors/clima') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'X-Teste': 'sim' }); return res.end(JSON.stringify({ cidade: 'São Paulo', graus: 23 })); }
  if (url === '/nuget/index.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ version: '3.0.0', resources: [{ '@id': BASE + '/nuget/query', '@type': 'SearchQueryService' }, { '@id': BASE + '/nuget/flat/', '@type': 'PackageBaseAddress/3.0.0' }] })); }
  if (url === '/nuget/query') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ totalHits: 1, data: [{ id: 'Newtonsoft.Json', version: '13.0.3', description: 'Json.NET: JSON para .NET', totalDownloads: 5000000000, verified: true }] })); }
  if (url === '/nuget/flat/newtonsoft.json/index.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ versions: ['12.0.3', '13.0.1', '13.0.2-beta3', '13.0.3'] })); }
  const rel = decodeURIComponent(url).replace(/^\//, '') || 'index.html';
  const file = path.join(DIR, rel);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-validacao-'));
let companion, saida = '', browser;

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 1366, height: 860 });
  const pageErrors = [];
  // o cenário 4 tem um erro de propósito dentro da prévia
  page.on('pageerror', e => { if (!/Canceled|naoExiste/.test(e.message)) pageErrors.push(e.message); });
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
  const modalOpen = () => ev(() => document.querySelector('#modalBackdrop').classList.contains('open'));
  const modalTitle = () => ev(() => document.querySelector('#modalTitle').textContent);
  const runLog = () => ev(() => document.querySelector('#runLog').innerText);
  const limparLog = () => ev(() => { document.querySelector('#runLog').innerHTML = ''; });
  await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  await sleep(400);

  /* abre um projeto (como "Modelos de projeto") */
  async function projeto(nome, arquivos) {
    await ev((n, a) => { window.__u = window.__nossoCode.useTemplate(n, a); }, nome, arquivos);
    await esperar(modalOpen, 3000); await ev(() => document.querySelector('#modalOk').click()); await ev(() => window.__u);
    await sleep(200);
  }
  /* prévia: abre/recarrega e devolve o frame */
  async function previa() {
    await ev(() => { document.querySelector('#consoleLog').innerHTML = ''; document.querySelector('#previewPane').classList.add('open'); window.__nossoCode.refreshPreview(); });
    await sleep(900);
    return page.frames().find(f => f.parentFrame() === page.mainFrame());
  }
  const consoleTxt = () => ev(() => document.querySelector('#consoleLog').innerText);
  /* clica OK em qualquer confirmação de comando que aparecer enquanto a ação roda */
  async function comConfirmacao(fn) {
    let fim = false; let confirmou = 0;
    const vigia = (async () => { while (!fim) { if (await modalOpen() && /^(Executar|Criar o projeto)/.test(await modalTitle())) { await ev(() => document.querySelector('#modalOk').click()); confirmou++; } await sleep(150); } })();
    const r = await fn(); fim = true; await vigia; return { r, confirmou };
  }
  const run = (verbo = 'run') => comConfirmacao(() => ev(v => window.__nossoCode.runDotnet(v), verbo)).then(x => x.r);
  const csproj = (nome, web) => ({ path: nome + '.csproj', content: `<Project Sdk="Microsoft.NET.Sdk${web ? '.Web' : ''}">\n  <PropertyGroup>\n    ${web ? '' : '<OutputType>Exe</OutputType>\n    '}<TargetFramework>net8.0</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n    <RollForward>LatestMajor</RollForward>\n  </PropertyGroup>\n</Project>\n` });

  console.log('\n== HTML, CSS e JavaScript na prévia ==');
  // 1
  await projeto('V1', [{ path: 'index.html', content: '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body><h1 id="t">Olá, Nosso Code</h1><p class="sub">Página de teste</p></body></html>' },
    { path: 'style.css', content: 'h1{color:rgb(200, 30, 60);font-size:40px} .sub{display:none}' }]);
  let fr = await previa();
  const v1 = fr && await fr.evaluate(() => ({ t: document.querySelector('#t').textContent, c: getComputedStyle(document.querySelector('#t')).color, sub: getComputedStyle(document.querySelector('.sub')).display }));
  check('1. HTML + CSS: título aparece com a cor e o tamanho do style.css', v1 && v1.t === 'Olá, Nosso Code' && v1.c === 'rgb(200, 30, 60)' && v1.sub === 'none', JSON.stringify(v1));
  // 2
  await projeto('V2', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><button id="b">+1</button><span id="n">0</span><script src="app.js"></script></body></html>' },
    { path: 'app.js', content: 'let n = 0;\ndocument.getElementById("b").addEventListener("click", () => { n++; document.getElementById("n").textContent = n; });\n' }]);
  fr = await previa();
  const v2 = fr && await fr.evaluate(() => { const b = document.querySelector('#b'); b.click(); b.click(); b.click(); return document.querySelector('#n').textContent; });
  check('2. JS: botão com evento de clique conta 3', v2 === '3', v2);
  // 3
  await projeto('V3', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><script>console.log("log ok", 1+1); console.warn("cuidado aqui"); console.error("deu ruim de propósito");</script></body></html>' }]);
  await previa(); await sleep(300);
  const v3 = await consoleTxt();
  check('3. JS: console.log, warn e error chegam no console da prévia', /log ok 2/.test(v3) && /cuidado aqui/.test(v3) && /deu ruim de propósito/.test(v3), v3);
  // 4
  await projeto('V4', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><script src="bug.js"></script></body></html>' },
    { path: 'bug.js', content: 'function soma(a, b) { return a + b; }\nconsole.log("antes do erro");\nnaoExiste.chamar();\n' }]);
  await previa(); await sleep(300);
  const v4 = await consoleTxt();
  check('4. JS: erro de execução aparece no console (não some calado)', /antes do erro/.test(v4) && /naoExiste/.test(v4), v4);
  // 5
  await projeto('V5', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><ul id="l"></ul><script src="util.js"></script><script src="main.js"></script></body></html>' },
    { path: 'util.js', content: 'function dobro(x) { return x * 2; }\nconst nomes = ["Ana", "Bia", "Caio"];\n' },
    { path: 'main.js', content: 'for (const n of nomes) { const li = document.createElement("li"); li.textContent = n + ":" + dobro(n.length); document.getElementById("l").appendChild(li); }\n' }]);
  fr = await previa();
  const v5 = fr && await fr.evaluate(() => [...document.querySelectorAll('li')].map(l => l.textContent).join(','));
  check('5. JS: dois arquivos, o segundo usa função e lista do primeiro', v5 === 'Ana:6,Bia:6,Caio:8', v5);
  // 6
  await projeto('V6', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><p id="s">carregando…</p><script>\nconst espera = ms => new Promise(r => setTimeout(r, ms));\n(async () => { await espera(150); const [a, b] = await Promise.all([espera(50).then(() => 20), Promise.resolve(22)]); document.getElementById("s").textContent = "pronto: " + (a + b); })();\n</script></body></html>' }]);
  fr = await previa(); await sleep(500);
  const v6 = fr && await fr.evaluate(() => document.querySelector('#s').textContent);
  check('6. JS: async/await com setTimeout e Promise.all atualiza a página', v6 === 'pronto: 42', v6);
  // 7
  await projeto('V7', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><form id="f"><input id="email" type="email" required><button>Enviar</button></form><p id="m"></p><script src="form.js"></script></body></html>' },
    { path: 'form.js', content: 'document.getElementById("f").addEventListener("submit", e => {\n  e.preventDefault();\n  const v = document.getElementById("email").value;\n  document.getElementById("m").textContent = /^[^@]+@[^@]+\\.[a-z]{2,}$/i.test(v) ? "ok: " + v : "e-mail inválido";\n});\n' }]);
  fr = await previa();
  const v7 = fr && await fr.evaluate(() => {
    const i = document.querySelector('#email'), f = document.querySelector('#f');
    i.value = 'ana@exemplo'; f.requestSubmit(); const a = document.querySelector('#m').textContent;
    i.value = 'ana@exemplo.com'; f.requestSubmit(); return a + ' | ' + document.querySelector('#m').textContent;
  });
  check('7. JS: formulário valida e-mail (inválido e depois válido)', v7 === ' | ok: ana@exemplo.com' || v7 === 'e-mail inválido | ok: ana@exemplo.com', v7);
  // 8
  await projeto('V8', [{ path: 'index.html', content: '<!DOCTYPE html><html><body><canvas id="c" width="100" height="100"></canvas><script>const x = document.getElementById("c").getContext("2d"); x.fillStyle = "rgb(0, 128, 255)"; x.fillRect(10, 10, 50, 50);</script></body></html>' }]);
  fr = await previa();
  const v8 = fr && await fr.evaluate(() => { const d = document.querySelector('#c').getContext('2d').getImageData(30, 30, 1, 1).data; const f = document.querySelector('#c').getContext('2d').getImageData(80, 80, 1, 1).data; return [...d].join(',') + ' / ' + [...f].join(','); });
  check('8. JS: canvas desenha o retângulo azul no lugar certo', v8 === '0,128,255,255 / 0,0,0,0', v8);
  await ev(() => document.querySelector('#previewPane').classList.remove('open'));

  if (!temDotnet) {
    console.log('  ⚠ .NET SDK não encontrado: cenários 9 a 20 (C#) pulados.');
    check('sem erros de página', pageErrors.length === 0, pageErrors.join(' | '));
    return finish();
  }

  console.log('\n== ligar e parear o Companion ==');
  const build = spawnSync('dotnet', ['build', PROJ, '-nologo', '-v', 'q'], { encoding: 'utf8' });
  check('Companion compila', build.status === 0, (build.stdout + build.stderr).slice(-800));
  if (build.status !== 0) return finish();
  const port = await freePort();
  companion = spawn('dotnet', [DLL, '--porta', String(port), '--dados', dados], { stdio: ['pipe', 'pipe', 'pipe'] });
  companion.stdout.on('data', d => saida += d); companion.stderr.on('data', d => saida += d);
  await esperar(() => /Escutando só em/.test(saida), 20000);
  await ev(p => { window.__nossoCode.setCompPorta(p); return window.__nossoCode.compPing(); }, port);
  await ev(() => { window.__par = window.__nossoCode.compParear(); });
  await esperar(() => /Código de conferência/.test(saida), 8000);
  companion.stdin.write('s\n');
  check('pareado com o Companion 0.2.0', await ev(() => window.__par) === true && /0\.2\.0/.test(saida), saida.slice(0, 300));

  console.log('\n== C# pelo Companion ==');
  // 9
  await projeto('V9', [csproj('Ola'), { path: 'Program.cs', content: 'var nome = "Conceição";\nConsole.WriteLine($"Olá, {nome}! Ação, coração e pão: {nome.Length} letras.");\nConsole.WriteLine(string.Join(",", Enumerable.Range(1, 5).Select(i => i * i)));\n' }]);
  await limparLog();
  let r = await run();
  let log = await runLog();
  check('9. C#: console com interpolação e acentos', r && r.codigo === 0 && /Olá, Conceição! Ação, coração e pão: 9 letras\./.test(log) && /1,4,9,16,25/.test(log), log);
  // 10
  await projeto('V10', [csproj('Soma'), { path: 'Program.cs', content: 'Console.Write("Primeiro número: ");\nvar a = int.Parse(Console.ReadLine()!);\nConsole.Write("Segundo número: ");\nvar b = int.Parse(Console.ReadLine()!);\nConsole.WriteLine($"Soma = {a + b}");\n' }]);
  await limparLog();
  let pr = comConfirmacao(() => ev(() => window.__nossoCode.runDotnet('run')));
  await esperar(async () => /Primeiro número:/.test(await runLog()), 90000);
  await ev(() => window.__nossoCode.enviarEntrada('19'));
  await esperar(async () => /Segundo número:/.test(await runLog()), 20000);
  await ev(() => window.__nossoCode.enviarEntrada('23'));
  r = (await pr).r; log = await runLog();
  check('10. C#: dois Console.ReadLine respondidos pela caixa de entrada', r && r.codigo === 0 && /Soma = 42/.test(log), log);
  // 11
  await projeto('V11', [csproj('Linq'), { path: 'Program.cs', content: [
    'var pessoas = new List<Pessoa> { new("Ana", "SP", 31), new("Bia", "RJ", 25), new("Caio", "SP", 40), new("Davi", "MG", 19) };',
    'foreach (var g in pessoas.GroupBy(p => p.Uf).OrderBy(g => g.Key))',
    '    Console.WriteLine($"{g.Key}: {g.Count()} pessoa(s), média {g.Average(p => p.Idade):0.0}");',
    'var maisVelho = pessoas.MaxBy(p => p.Idade)!;',
    'Console.WriteLine($"Mais velho: {maisVelho.Nome} ({maisVelho.Idade})");',
    'Console.WriteLine(new Pessoa("Ana", "SP", 31) == pessoas[0] ? "record compara por valor" : "erro");',
    'record Pessoa(string Nome, string Uf, int Idade);'].join('\n') }]);
  await limparLog(); r = await run(); log = await runLog();
  check('11. C#: record, LINQ GroupBy/Average/MaxBy', r && r.codigo === 0 && /MG: 1 pessoa\(s\), média 19[,.]0/.test(log) && /SP: 2 pessoa\(s\), média 35[,.]5/.test(log) && /Mais velho: Caio \(40\)/.test(log) && /record compara por valor/.test(log), log);
  // 12
  await projeto('V12', [csproj('Erro'), { path: 'Program.cs', content: 'Console.WriteLine("vai dividir");\nint zero = 0;\nConsole.WriteLine(10 / zero);\n' }]);
  await limparLog(); r = await run(); log = await runLog();
  check('12. C#: exceção não tratada mostra o erro e termina com código diferente de 0', r && r.codigo !== 0 && /vai dividir/.test(log) && /DivideByZeroException/.test(log) && /Terminou com código/.test(log), log);
  // 13
  await projeto('V13', [csproj('Assinc'), { path: 'Program.cs', content: [
    'async Task<int> Baixar(string nome, int ms) { await Task.Delay(ms); Console.WriteLine($"baixou {nome}"); return nome.Length; }',
    'var inicio = DateTime.Now;',
    'var tamanhos = await Task.WhenAll(Baixar("a", 300), Baixar("bb", 300), Baixar("ccc", 300));',
    'var ms = (DateTime.Now - inicio).TotalMilliseconds;',
    'Console.WriteLine($"total {tamanhos.Sum()} em paralelo: {(ms < 850 ? "sim" : "não")}");'].join('\n') }]);
  await limparLog(); r = await run(); log = await runLog();
  check('13. C#: async/await com Task.WhenAll roda em paralelo', r && r.codigo === 0 && /total 6 em paralelo: sim/.test(log) && (log.match(/baixou/g) || []).length === 3, log);
  // 14
  await projeto('V14', [csproj('Config'), { path: 'Program.cs', content: 'Console.WriteLine($"args: {string.Join("|", args)}");\nConsole.WriteLine($"MODO={Environment.GetEnvironmentVariable("MODO")}");\n' }]);
  await ev(() => window.__nossoCode.setRunConfig({ args: 'primeiro\ncom espaço\n--verbose', env: 'MODO=produção' }));
  await limparLog(); r = await run(); log = await runLog();
  check('14. C#: argumentos (com espaço e --) e variável de ambiente pelo ⚙ Configurar', r && r.codigo === 0 && /args: primeiro\|com espaço\|--verbose/.test(log) && /MODO=produção/.test(log), log);
  await ev(() => window.__nossoCode.setRunConfig({ args: '', env: '' }));
  // 15
  await projeto('V15', [csproj('Banco'), { path: 'Program.cs', content: 'using Banco.Modelos;\nvar c = new Conta("Ana");\nc.Depositar(100); c.Sacar(30);\nConsole.WriteLine(c);\ntry { c.Sacar(500); } catch (InvalidOperationException e) { Console.WriteLine("recusado: " + e.Message); }\n' },
    { path: 'Modelos/Conta.cs', content: 'namespace Banco.Modelos;\n\npublic class Conta(string dono)\n{\n    public decimal Saldo { get; private set; }\n    public void Depositar(decimal v) => Saldo += v;\n    public void Sacar(decimal v)\n    {\n        if (v > Saldo) throw new InvalidOperationException("saldo insuficiente");\n        Saldo -= v;\n    }\n    public override string ToString() => $"{dono}: saldo {Saldo}";\n}\n' }]);
  await limparLog(); r = await run(); log = await runLog();
  check('15. C#: classe em outra pasta/arquivo, namespace e exceção tratada', r && r.codigo === 0 && /Ana: saldo 70/.test(log) && /recusado: saldo insuficiente/.test(log), log);
  // 16
  await ev(() => { const N = window.__nossoCode; N.openFile('Modelos/Conta.cs'); N.editor.getModel().setValue(N.editor.getModel().getValue().replace('Saldo -= v;', 'Saldo -= valor;')); });
  r = await run();
  let probs = await ev(() => window.__nossoCode.problems.filter(p => p.source === 'dotnet build'));
  const okErro = r && r.codigo !== 0 && probs.some(p => p.code === 'CS0103' && p.path === 'Modelos/Conta.cs' && p.line === 10);
  await ev(() => { const N = window.__nossoCode; N.editor.getModel().setValue(N.editor.getModel().getValue().replace('Saldo -= valor;', 'Saldo -= v;')); });
  r = await run();
  probs = await ev(() => window.__nossoCode.problems.filter(p => p.source === 'dotnet build'));
  check('16. C#: erro de compilação vira Problema na linha certa e some ao consertar', okErro && r.codigo === 0 && probs.length === 0, JSON.stringify(probs));

  // 17
  console.log('\n== Fase 5: API, arquivo .http e Requisições ==');
  await ev(() => { const N = window.__nossoCode; const t = N.TEMPLATES.find(x => x.id === 'csapi'); window.__u = N.useTemplate(t.name, t.files()); });
  await esperar(modalOpen, 3000); await ev(() => document.querySelector('#modalOk').click()); await ev(() => window.__u);
  check('modelo de API traz MinhaApi.http', !!(await ev(() => window.__nossoCode.contentOf('MinhaApi.http'))));
  const apiPort = await freePort();
  await ev(p => window.__nossoCode.setRunConfig({ env: 'ASPNETCORE_URLS=http://127.0.0.1:' + p }), apiPort);
  const apiRun = comConfirmacao(() => ev(() => window.__nossoCode.runDotnet('run')));
  await esperar(() => ev(() => !!window.__nossoCode.comp.apiUrl), 90000);
  await ev(() => window.__nossoCode.openFile('MinhaApi.http'));
  const lentes = await esperar(() => ev(() => [...document.querySelectorAll('.codelens-decoration a')].filter(a => /Enviar/.test(a.textContent)).length >= 3), 8000);
  check('17a. .http: "▶ Enviar" aparece acima de cada requisição', lentes, await ev(() => document.querySelector('.codelens-decoration') ? document.querySelector('.codelens-decoration').parentElement.innerText : 'nenhuma lente'));
  const lang = await ev(() => window.__nossoCode.editor.getModel().getLanguageId());
  // clique de verdade: o Monaco trata a lente pelo mouse do editor, não pelo evento click do link
  const lente = await page.evaluateHandle(() => [...document.querySelectorAll('.codelens-decoration a')].filter(a => /Enviar/.test(a.textContent)).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || null);
  if (lente.asElement()) await lente.asElement().click();
  await esperar(() => ev(() => !!document.querySelector('#reqStatus')), 15000);
  const st1 = await ev(() => ({ s: (document.querySelector('#reqStatus') || {}).innerText, c: (document.querySelector('#reqCorpoResp') || {}).innerText, painel: document.querySelector('#panel-http').classList.contains('active') }));
  const reqs = await ev(() => window.__nossoCode.analisarHttp(window.__nossoCode.contentOf('MinhaApi.http')).reqs.length);
  const post = await ev(() => window.__nossoCode.enviarHttpDoArquivo('MinhaApi.http', 2));
  const lista = await ev(() => window.__nossoCode.enviarHttpDoArquivo('MinhaApi.http', 0));
  check('17. Minimal API + .http: GET lista (200, JSON formatado), POST cria (201) e a lista cresce',
    lang === 'http' && reqs === 3 && st1.painel && /^200/.test(st1.s) && /via Companion/.test(st1.s) && /"titulo": "Estudar C#"/.test(st1.c) &&
    post.status === 201 && lista.status === 200 && /Testar pelo \.http/.test(lista.corpo), JSON.stringify({ lang, reqs, st1, post: post.status, lista: lista.corpo && lista.corpo.slice(0, 200) }));
  // 18
  await ev(u => { document.querySelector('#reqMetodo').value = 'GET'; document.querySelector('#reqUrl').value = u; document.querySelector('#reqCabecalhos').value = 'Accept: application/json'; document.querySelector('#reqCorpo').value = ''; }, BASE + '/api-sem-cors/clima');
  const semCors = await ev(() => window.__nossoCode.enviarDoPainel());
  await ev(() => { document.querySelector('#reqVars').value = '@id = 2'; document.querySelector('#reqVars').dispatchEvent(new Event('input')); document.querySelector('#reqUrl').value = '{{baseUrl}}/tarefas/{{id}}'; });
  const comVar = await ev(() => window.__nossoCode.enviarDoPainel());
  await ev(() => { document.querySelector('#reqUrl').value = '{{naoDefinida}}/x'; });
  const faltou = await ev(() => window.__nossoCode.enviarDoPainel());
  const hist = await ev(() => document.querySelector('#reqHistorico').innerText);
  // sem Companion, localhost não é chamado direto (o navegador bloquearia no site publicado)
  const semComp = await ev(async u => { const N = window.__nossoCode; const t = N.comp.token, e = N.comp.estado; N.comp.token = null; N.comp.estado = 'desligado'; const r = await N.enviarRequisicao({ metodo: 'GET', url: u, cabecalhos: [] }); N.comp.token = t; N.comp.estado = e; return r; }, 'http://localhost:' + apiPort + '/tarefas');
  check('18. Requisições: API sem CORS pelo Companion, variáveis {{baseUrl}}/{{id}}, aviso de variável faltando, histórico e localhost só com Companion',
    semCors.status === 200 && /São Paulo/.test(semCors.corpo) && semCors.cabecalhos.some(c => /x-teste/i.test(c[0])) &&
    comVar.status === 200 && /Testar a API no Nosso Code/.test(comVar.corpo) &&
    /Variável sem valor: \{\{naoDefinida\}\}/.test(faltou.erro || '') && /api-sem-cors\/clima/.test(hist) && /\{\{baseUrl\}\}\/tarefas\/\{\{id\}\}/.test(hist) &&
    semComp.precisaCompanion === true, JSON.stringify({ semCors: semCors.status, comVar: comVar.status, faltou: faltou.erro, semComp }));
  await ev(() => window.__nossoCode.pararDotnet()); await apiRun;

  // 19
  console.log('\n== Fases 6 e 7: solução com classlib + console + xUnit ==');
  await projeto('V19', [{ path: 'README.md', content: '# Minha solução\n' }]);
  await limparLog();
  const np = async e => (await comConfirmacao(() => ev(x => window.__nossoCode.novoProjetoDotnet(x), e))).r;
  const p1 = await np({ modelo: 'classlib', nome: 'Calculos', solucao: true, solucaoNome: 'Escola', refs: [] });
  check('19a. Novo projeto: classlib Calculos + solução criada', p1 && p1.ok && /\.slnx?$/.test(p1.solucao || '') && !!(await ev(() => window.__nossoCode.contentOf('Calculos/Calculos.csproj'))), JSON.stringify(p1) + (await runLog()).slice(-1500));
  const p2 = await np({ modelo: 'console', nome: 'App', solucao: true, refs: ['Calculos/Calculos.csproj'] });
  const p3 = await np({ modelo: 'xunit', nome: 'Calculos.Tests', solucao: true, refs: ['Calculos/Calculos.csproj'] });
  const slnTxt = await ev(s => window.__nossoCode.contentOf(s), p1.solucao);
  check('19b. console App e testes xUnit criados, na solução e com referência à Calculos',
    p2 && p2.ok && p3 && p3.ok && /App\.csproj/.test(slnTxt) && /Calculos\.Tests\.csproj/.test(slnTxt) &&
    /Calculos\.csproj/.test(await ev(() => window.__nossoCode.contentOf('App/App.csproj'))) && /Calculos\.csproj/.test(await ev(() => window.__nossoCode.contentOf('Calculos.Tests/Calculos.Tests.csproj'))),
    JSON.stringify({ p2, p3, slnTxt }));
  await ev(() => {
    const N = window.__nossoCode;
    const set = (p, c) => { N.openFile(p); N.editor.getModel().setValue(c); };
    set('Calculos/Class1.cs', 'namespace Calculos;\n\npublic static class Matematica\n{\n    public static int Soma(int a, int b) => a + b;\n    public static int Dobro(int x) => x * 3; // bug de propósito\n}\n');
    set('App/Program.cs', 'using Calculos;\nConsole.WriteLine($"2 + 3 = {Matematica.Soma(2, 3)}");\n');
    set('Calculos.Tests/UnitTest1.cs', 'using Calculos;\n\nnamespace Calculos.Tests;\n\npublic class MatematicaTests\n{\n    [Fact]\n    public void Soma_dá_certo() => Assert.Equal(5, Matematica.Soma(2, 3));\n\n    [Fact]\n    public void Dobro_de_4_é_8()\n    {\n        Assert.Equal(8, Matematica.Dobro(4));\n    }\n\n    [Fact(Skip = "ainda não")]\n    public void Pulado() { }\n}\n');
  });
  await ev(() => window.__nossoCode.persist());
  const t1 = (await comConfirmacao(() => ev(() => window.__nossoCode.rodarTestes('todos')))).r;
  const painel = await ev(() => document.querySelector('#testsBody').innerText);
  const c1 = t1 && t1.contagem;
  check('19c. Testes: ✅ 1 · ❌ 1 · ⏭ 1 agrupados por projeto e classe', c1 && c1.passou === 1 && c1.falhou === 1 && c1.pulado === 1 && /Calculos\.Tests/.test(painel) && /MatematicaTests/.test(painel) && /Assert\.Equal\(\) Failure/.test(painel), JSON.stringify(c1) + ' ' + painel.slice(0, 600) + ' ' + (await runLog()).slice(-1500));
  await ev(() => document.querySelector('.tst-pilha').click());
  const posFalha = await ev(() => ({ p: window.__nossoCode.activePath, l: window.__nossoCode.editor.getPosition().lineNumber }));
  await ev(() => [...document.querySelectorAll('.tst-nome')].find(b => /Soma_dá_certo/.test(b.textContent)).click());
  const posOk = await ev(() => ({ p: window.__nossoCode.activePath, l: window.__nossoCode.editor.getPosition().lineNumber }));
  check('19d. tocar na falha salta para UnitTest1.cs:13 e no teste que passou, para o método', posFalha.p === 'Calculos.Tests/UnitTest1.cs' && posFalha.l === 13 && posOk.p === 'Calculos.Tests/UnitTest1.cs' && posOk.l === 8, JSON.stringify({ posFalha, posOk }));
  await ev(() => { const N = window.__nossoCode; N.openFile('Calculos/Class1.cs'); N.editor.getModel().setValue(N.editor.getModel().getValue().replace('x * 3; // bug de propósito', 'x * 2;')); });
  await limparLog();
  const t2 = (await comConfirmacao(() => ev(() => window.__nossoCode.rodarTestes('falharam')))).r;
  const log2 = await runLog();
  const c2 = await ev(() => { const l = window.__nossoCode.testes.lista; return { total: l.length, falhou: l.filter(t => t.resultado === 'falhou').length }; });
  check('19e. "Só os que falharam" roda só o teste quebrado (--filter) e ele passa', t2 && t2.testes.length === 1 && t2.testes[0].resultado === 'passou' && /--filter FullyQualifiedName=Calculos\.Tests\.MatematicaTests\.Dobro_de_4_é_8/.test(log2) && c2.total === 3 && c2.falhou === 0, JSON.stringify({ c2 }) + log2.slice(-800));
  const temBotao = await ev(() => { const i = [...document.querySelectorAll('.tst-item')].find(i => /Soma_dá_certo/.test(i.innerText)); return !!(i && i.querySelector('.tst-rodar')); });
  await limparLog();
  const t3 = (await comConfirmacao(() => ev(() => window.__nossoCode.rodarTestes({ nome: 'Calculos.Tests.MatematicaTests.Soma_dá_certo' })))).r;
  check('19f. "▶ Rodar este" roda um teste só', temBotao && t3 && t3.testes.length === 1 && /--filter FullyQualifiedName=Calculos\.Tests\.MatematicaTests\.Soma_dá_certo/.test(await runLog()) && (await ev(() => window.__nossoCode.testes.lista.length)) === 3, JSON.stringify(t3 && t3.testes));

  // 20
  console.log('\n== Fase 7: NuGet, referência e terminal dotnet ==');
  await ev(u => window.__nossoCode.setNugetIndice(u), BASE + '/nuget/index.json');
  const pk = (await comConfirmacao(async () => {
    await ev(() => { window.__pk = window.__nossoCode.adicionarPacoteNuget(); });
    await esperar(async () => await modalOpen() && /Adicionar pacote NuGet/.test(await modalTitle()), 8000);
    await ev(() => { document.querySelector('#pkProj').value = 'Calculos/Calculos.csproj'; document.querySelector('#pkBusca').value = 'json'; document.querySelector('#pkBuscar').click(); });
    await esperar(() => ev(() => !!document.querySelector('#pkLista input')), 10000);
    await ev(() => { const i = document.querySelector('#pkLista input'); i.checked = true; i.dispatchEvent(new Event('change')); });
    await esperar(() => ev(() => !document.querySelector('#pkVersao').disabled && /13\.0\.3/.test(document.querySelector('#pkVersao').innerText)), 10000);
    const versoes = await ev(() => [...document.querySelector('#pkVersao').options].map(o => o.value).join(','));
    await ev(() => document.querySelector('#modalOk').click());
    return { versoes, r: await ev(() => window.__pk) };
  })).r;
  check('20a. NuGet: busca, lista versões (estáveis primeiro) e "dotnet add package" grava no .csproj',
    pk.versoes.startsWith('13.0.3,13.0.1,12.0.3') && pk.r && pk.r.codigo === 0 && /Newtonsoft\.Json[\s\S]*13\.0\.3/.test(await ev(() => window.__nossoCode.contentOf('Calculos/Calculos.csproj'))), JSON.stringify(pk) + (await runLog()).slice(-800));
  await ev(() => { const N = window.__nossoCode; N.openFile('App/Program.cs'); N.editor.getModel().setValue('using Calculos;\nusing Newtonsoft.Json;\nConsole.WriteLine(JsonConvert.SerializeObject(new { soma = Matematica.Soma(20, 22), dobro = Matematica.Dobro(21) }));\n'); });
  await ev(() => window.__nossoCode.setRunConfig({ projeto: 'App/App.csproj' }));
  await limparLog();
  const rApp = await run();
  check('20b. console App usa a classlib e o pacote NuGet (vem pela referência)', rApp && rApp.codigo === 0 && /\{"soma":42,"dobro":42\}/.test(await runLog()), await runLog());
  await limparLog();
  const recusa = await ev(() => window.__nossoCode.rodarTerminal('dotnet tool install -g algo'));
  const logRecusa = await runLog();
  const term = (await comConfirmacao(() => ev(() => window.__nossoCode.rodarTerminal('dotnet new gitignore')))).r;
  check('20c. terminal dotnet: recusa "tool", roda "new gitignore" e a árvore ganha o .gitignore',
    recusa === null && /roda só comandos dotnet: dotnet build, dotnet run, dotnet test, dotnet new, dotnet sln, dotnet add/.test(logRecusa) && term && term.codigo === 0 && !!(await ev(() => window.__nossoCode.contentOf('.gitignore'))) && /Árvore de arquivos atualizada/.test(await runLog()), logRecusa + (await runLog()).slice(-600));
  const tFinal = (await comConfirmacao(() => ev(() => window.__nossoCode.rodarTestes('todos')))).r;
  check('20d. no fim, a solução inteira compila e os testes passam (2 ✅, 1 ⏭)', tFinal && tFinal.contagem.passou === 2 && tFinal.contagem.falhou === 0, JSON.stringify(tFinal && tFinal.contagem));

  check('Companion registrou repasses e testes no log', /HTTP GET .*api-sem-cors/.test(fs.readFileSync(path.join(dados, 'companion.log'), 'utf8')) && /EXECUTAR dotnet test/.test(fs.readFileSync(path.join(dados, 'companion.log'), 'utf8')));
  check('sem erros de página', pageErrors.length === 0, pageErrors.join(' | '));
  finish();
})().catch(e => { console.error(e); failed++; failures.push(String(e && e.stack || e)); finish(); });

async function finish() {
  try { if (browser) await browser.close(); } catch (e) {}
  if (companion) companion.kill();
  server.close();
  try { fs.rmSync(dados, { recursive: true, force: true }); } catch (e) {}
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
}
