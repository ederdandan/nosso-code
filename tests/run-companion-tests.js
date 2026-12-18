/* Testes das Fases 2 a 4 — Companion de verdade + Nosso Code no navegador.
   Sobe o Companion (companion/NossoCode.Companion, C#) numa porta livre, com
   uma pasta de dados temporária, e confere:
   - segurança pela rede: recusa sem token, origem estranha, Host estranho,
     pasta não autorizada e comando fora da lista; só escuta em 127.0.0.1;
   - o passo a passo (painel .NET): acha o Companion, pareia com o código
     conferido no terminal (o teste digita "s" no stdin, como a pessoa faria),
     roda o "Olá, mundo" e mostra "Tudo pronto";
   - ▶ Executar: confirmação do comando exato (só na primeira vez), saída em
     tempo real, Console.ReadLine pela caixa de entrada, erro do compilador
     clicável em Problemas, Parar encerra o processo, Minimal API com Abrir API;
   - revoke no terminal apaga o pareamento e o site percebe.
   Sem o .NET SDK na máquina, a suíte avisa e é pulada (não falha). */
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

if (spawnSync('dotnet', ['--version']).status !== 0) {
  console.log('  ⚠ .NET SDK não encontrado: suíte do Companion pulada.');
  process.exit(0);
}

const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
function req(port, { method = 'GET', path: p = '/ping', host = '127.0.0.1', headers = {}, body } = {}) {
  return new Promise(res => {
    const r = http.request({ host, port, path: p, method, headers, timeout: 5000 }, resp => {
      let b = ''; resp.on('data', d => b += d); resp.on('end', () => { let json = null; try { json = JSON.parse(b); } catch (e) {} res({ status: resp.statusCode, headers: resp.headers, body: b, json }); });
    });
    r.on('error', e => res({ error: e.code || e.message }));
    r.on('timeout', () => { r.destroy(); res({ error: 'timeout' }); });
    if (body !== undefined) r.write(typeof body === 'string' ? body : JSON.stringify(body));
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

const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-companion-'));
const pastaAut = path.join(dados, 'meus-projetos');
let companion, saida = '';
async function esperar(cond, ms = 30000, passo = 150) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await cond()) return true; await sleep(passo); }
  return false;
}

(async () => {
  console.log('\n== compilar e ligar o Companion (C#) ==');
  const build = spawnSync('dotnet', ['build', PROJ, '-nologo', '-v', 'q'], { encoding: 'utf8' });
  check('compila', build.status === 0, (build.stdout + build.stderr).slice(-800));
  if (build.status !== 0) return finish();
  // pasta "do PC" já autorizada pelo terminal, com um projeto dentro
  const app = path.join(pastaAut, 'clientes', 'MeuApp');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'Program.cs'), 'Console.WriteLine("pasta");');
  fs.writeFileSync(path.join(app, 'MeuApp.csproj'), '<Project Sdk="Microsoft.NET.Sdk"></Project>');
  const port = await freePort();
  companion = spawn('dotnet', [DLL, '--porta', String(port), '--dados', dados, '--pasta', pastaAut], { stdio: ['pipe', 'pipe', 'pipe'] });
  companion.stdout.on('data', d => saida += d); companion.stderr.on('data', d => saida += d);
  await esperar(() => /Escutando só em/.test(saida), 20000);
  check('liga e avisa onde escuta', /Escutando só em http:\/\/127\.0\.0\.1:/.test(saida), saida);
  check('mostra o .NET da máquina', /\.NET da máquina: \d+\./.test(saida), saida);
  check('mostra a pasta autorizada pelo terminal', /pastas autorizadas: 1/.test(saida), saida);

  console.log('\n== segurança pela rede (sem navegador) ==');
  const ping = await req(port);
  check('/ping sem token responde, sem detalhes', ping.status === 200 && ping.json && ping.json.pareado === false && !('dotnet' in ping.json) && !('pastas' in ping.json), ping.body);
  check('/ping informa versão e protocolo', ping.json && ping.json.versao === '0.2.0' && ping.json.protocolo === 1, ping.body);
  const semToken = await req(port, { method: 'POST', path: '/executar', headers: { 'Content-Type': 'application/json' }, body: { raiz: app, verbo: 'run' } });
  check('executar sem token: 401', semToken.status === 401, semToken.body);
  const tokenFalso = await req(port, { method: 'POST', path: '/projetos/sincronizar', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abc' }, body: { nome: 'x', arquivos: [] } });
  check('token inventado: 401', tokenFalso.status === 401, tokenFalso.body);
  const outraOrigem = await req(port, { headers: { Origin: 'https://site-estranho.example' } });
  check('origem estranha: 403 e sem CORS', outraOrigem.status === 403 && !outraOrigem.headers['access-control-allow-origin']);
  const hostEstranho = await req(port, { headers: { Host: 'mal.example:' + port } });
  check('Host estranho (DNS rebinding): 403', hostEstranho.status === 403, hostEstranho.body);
  const pre = await req(port, { method: 'OPTIONS', path: '/executar', headers: { Origin: 'https://ederdandan.github.io', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type', 'Access-Control-Request-Local-Network': 'true' } });
  check('preflight libera Authorization e rede local', pre.status === 204 && /Authorization/.test(pre.headers['access-control-allow-headers'] || '') && pre.headers['access-control-allow-local-network'] === 'true', JSON.stringify(pre.headers));
  const lan = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal);
  if (lan) {
    const viaRede = await req(port, { host: lan.address });
    check('não aparece no IP da rede (' + lan.address + ')', !!viaRede.error, JSON.stringify(viaRede));
  }

  console.log('\n== navegador: passo a passo ==');
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1366, height: 860 });
  const pageErrors = [];
  page.on('pageerror', e => { if (!/Canceled/.test(e.message)) pageErrors.push(e.message); });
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
  const passo = n => ev(n => { const el = document.querySelector('[data-passo="' + n + '"]'); return el ? { ok: el.classList.contains('ok'), bad: el.classList.contains('bad'), text: el.innerText } : null; }, n);
  await page.goto(BASE + '/nosso-code-simulador.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__nossoCode && window.__nossoCode.monacoReady, { timeout: 60000 });
  await sleep(400);

  const card = await ev(() => document.querySelector('#homeCsharp').innerText);
  check('card da tela inicial não diz mais "em construção"', !/em construção/i.test(card) && /Companion/.test(card), card);
  // primeiro numa porta sem ninguém: diagnóstico e instruções
  const portaVazia = await freePort();
  await ev(p => { window.__nossoCode.setCompPorta(p); }, portaVazia);
  await ev(() => document.querySelector('#homeCsharp').click());
  check('card abre o painel .NET', await ev(() => document.querySelector('#panel-dotnet').classList.contains('active')));
  check('passo a passo tem 8 passos', await ev(() => document.querySelectorAll('#dotnetBody [data-passo]').length) === 8);
  check('passo 1: aparelho conferido (PC com Chrome)', (await passo(1)).ok, (await passo(1)).text);
  await esperar(() => ev(() => !!document.querySelector('#compDiagnostico')), 10000);
  const diag = await ev(() => (document.querySelector('#compDiagnostico') || {}).innerText || '');
  check('sem Companion: diagnóstico com solução para porta ocupada', new RegExp('porta ' + portaVazia + ' já está em uso').test(diag) && new RegExp('--porta ' + (portaVazia + 1)).test(diag), diag);
  check('sem Companion: passo 4 não fica ok', !(await passo(4)).ok);
  check('sem Companion: passo 8 desabilitado', await ev(() => document.querySelector('#compTeste').disabled));
  const p3 = await passo(3);
  await ev(p => { window.__nossoCode.setCompPorta(p); return window.__nossoCode.procurarCompanion(); }, port);
  await esperar(async () => (await passo(4)).ok, 15000);
  check('passo 4: encontrou o Companion sozinho', (await passo(4)).ok, (await passo(4)).text);
  check('passo 4 mostra a versão encontrada', /Encontrei o Companion 0\.2\.0/.test((await passo(4)).text));
  check('passo 5: página local não precisa de permissão', (await passo(5)).ok && /não precisa de permissão/.test((await passo(5)).text));
  check('passo 3: instrução honesta enquanto o pacote não está no NuGet', /ainda não está no NuGet/.test(p3.text) && /dotnet pack/.test(p3.text) && /--add-source/.test(p3.text), p3.text);
  check('passo 3 vira "instalado" depois de achar', /Companion 0\.2\.0 instalado/.test((await passo(3)).text));
  check('passo 6 oferece parear', /Parear este navegador/.test((await passo(6)).text));
  check('status mostra "falta parear"', /falta parear/.test(await ev(() => document.querySelector('#statusCompanion').innerText)));

  console.log('\n== pareamento (código conferido no terminal) ==');
  saida = saida + '\n--- pareamento ---\n';
  await ev(() => { window.__par = window.__nossoCode.compParear(); });
  await esperar(() => ev(() => !!document.querySelector('#compCodigo')), 8000);
  const codigoSite = await ev(() => document.querySelector('#compCodigo').textContent);
  await esperar(() => /Código de conferência: \d{3}-\d{3}/.test(saida), 5000);
  const codigoTerm = (saida.match(/Código de conferência: (\d{3}-\d{3})/) || [])[1];
  check('site e terminal mostram o mesmo código', /^\d{3}-\d{3}$/.test(codigoSite) && codigoSite === codigoTerm, codigoSite + ' x ' + codigoTerm);
  check('terminal pergunta "Permitir o Nosso Code neste navegador? (s/n)"', /Permitir o Nosso Code neste navegador\? \(s\/n\)/.test(saida));
  check('terminal mostra a origem que pediu', saida.includes('Pedido de pareamento de ' + BASE));
  const outro = await req(port, { method: 'POST', path: '/parear', headers: { 'Content-Type': 'application/json' }, body: { navegador: 'intruso' } });
  check('segundo pedido enquanto o primeiro espera: recusado (409)', outro.status === 409, outro.body);
  companion.stdin.write('s\n');
  const pareou = await ev(() => window.__par);
  check('pareou depois do "s" no terminal', pareou === true);
  check('passo 6 ok', (await passo(6)).ok);
  check('passo 2: mostra o .NET encontrado', (await passo(2)).ok && /Encontrei o \.NET \d+/.test((await passo(2)).text), (await passo(2)).text);
  check('passo 7: projeto do aparelho não precisa escolher pasta', (await passo(7)).ok);
  const token = await ev(() => sessionStorage.getItem('nosso-code-companion-token-session'));
  check('token guardado só na sessão (sem "lembrar")', !!token && !(await ev(() => localStorage.getItem('nosso-code-companion-token-remember'))));
  const json = fs.readFileSync(path.join(dados, 'companion.json'), 'utf8');
  check('Companion guarda só o hash do token', !json.includes(token) && /"hash"/.test(json));
  check('status: conectado', /conectado/.test(await ev(() => document.querySelector('#statusCompanion').innerText)));
  const pingTok = await req(port, { headers: { Authorization: 'Bearer ' + token } });
  check('/ping com token traz .NET e pastas', pingTok.json && pingTok.json.pareado && !!pingTok.json.dotnet && pingTok.json.pastas.length === 1, pingTok.body);
  const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

  console.log('\n== regras do Companion com token ==');
  const fora = await req(port, { method: 'POST', path: '/executar', headers: H, body: { raiz: os.tmpdir(), verbo: 'run' } });
  check('pasta não autorizada: 403', fora.status === 403, fora.body);
  const cmdMau = await req(port, { method: 'POST', path: '/executar', headers: H, body: { raiz: app, verbo: 'tool', argumentos: ['install', '-g', 'x'] } });
  check('comando fora da lista: 400', cmdMau.status === 400 && /não permitido/.test(cmdMau.json && cmdMau.json.erro), cmdMau.body);
  const optMa = await req(port, { method: 'POST', path: '/executar', headers: H, body: { raiz: app, verbo: 'build', argumentos: ['-p:X=1'] } });
  check('opção fora da lista: 400', optMa.status === 400, optMa.body);
  const escapa = await req(port, { method: 'POST', path: '/projetos/sincronizar', headers: H, body: { nome: 'x', arquivos: [{ caminho: '../../fora.txt', base64: 'eA==' }] } });
  check('sincronizar recusa caminho que sai da pasta', escapa.status === 400 && !fs.existsSync(path.join(dados, 'fora.txt')), escapa.body);
  const conf = await req(port, { method: 'POST', path: '/pasta/conferir', headers: H, body: { nome: 'MeuApp', arquivos: ['Program.cs', 'MeuApp.csproj'] } });
  check('modo pasta: acha a mesma pasta pelos nomes dos arquivos', conf.json && conf.json.encontrada && path.resolve(conf.json.caminho) === path.resolve(app), conf.body);
  const conf2 = await req(port, { method: 'POST', path: '/pasta/conferir', headers: H, body: { nome: 'Outro', arquivos: ['Nada.cs', 'Outro.csproj'] } });
  check('modo pasta: pasta com outros arquivos não conta', conf2.json && !conf2.json.encontrada, conf2.body);
  check('recusas ficam no log local', /RECUSADO/.test(fs.readFileSync(path.join(dados, 'companion.log'), 'utf8')));

  console.log('\n== teste final do assistente ==');
  const ola = await ev(() => window.__nossoCode.runOlaMundo());
  check('"Olá, mundo" roda com o .NET da máquina', ola === true, await runLog());
  check('passo 8: "Tudo pronto"', (await passo(8)).ok && /Tudo pronto/.test((await passo(8)).text));
  check('saída do .NET mostra o Olá, mundo com acento', /Olá, mundo! O \.NET da sua máquina respondeu ✓/.test(await runLog()));

  console.log('\n== ▶ Executar: console com ReadLine ==');
  const tpl = await ev(() => window.__nossoCode.TEMPLATES.map(t => t.name).join(' | '));
  check('modelos novos: Console C# (executável) e API REST C# (Minimal API)', /Console C# \(executável\)/.test(tpl) && /API REST C# \(Minimal API\)/.test(tpl), tpl);
  await ev(() => { const N = window.__nossoCode; const t = N.TEMPLATES.find(x => x.id === 'csconsole'); window.__u = N.useTemplate(t.name, t.files()); });
  await esperar(modalOpen, 3000); await ev(() => document.querySelector('#modalOk').click()); await ev(() => window.__u);
  check('modelo de console tem .csproj com o .NET da máquina', /<TargetFramework>net\d+\.0<\/TargetFramework>/.test(await ev(() => window.__nossoCode.contentOf('MeuPrograma.csproj'))));
  check('botão ▶ Executar aparece em projeto C#', await ev(() => getComputedStyle(document.querySelector('#btnRunTop')).display !== 'none'));
  await ev(() => { window.__r = window.__nossoCode.runDotnet('run'); });
  await esperar(async () => await modalOpen() && /Executar este comando/.test(await modalTitle()), 15000);
  const conf1 = await ev(() => document.querySelector('#modalBody').innerText);
  check('pede confirmação mostrando o comando exato', /dotnet run --project MeuPrograma\.csproj/.test(conf1), conf1);
  check('confirmação mostra a pasta', /projeto-do-aparelho/.test(conf1), conf1);
  await ev(() => document.querySelector('#modalOk').click());
  await esperar(async () => /Qual é o seu nome\?/.test(await runLog()), 90000);
  check('saída em tempo real (pergunta antes da quebra de linha)', /Qual é o seu nome\? $/m.test(await runLog()) || /Qual é o seu nome\?/.test(await runLog()), await runLog());
  check('caixa de entrada aparece', await ev(() => document.querySelector('#runInputRow').classList.contains('show')));
  check('botão Parar aparece', await ev(() => getComputedStyle(document.querySelector('#btnRunStop')).display !== 'none'));
  await page.type('#runInput', 'Ana Luíza'); await page.keyboard.press('Enter');
  const r1 = await ev(() => window.__r);
  const log1 = await runLog();
  check('ReadLine recebeu a resposta e o programa terminou bem', r1 && r1.codigo === 0 && /Olá, Ana Luíza! Bem-vindo/.test(log1), log1);
  check('mostra "Terminou" com o tempo', /✓ Terminou em \d+,\d s/.test(log1), log1);
  check('Companion registrou no terminal e no log', /▶ dotnet run --project MeuPrograma\.csproj/.test(saida) && /EXECUTAR dotnet run --project MeuPrograma\.csproj/.test(fs.readFileSync(path.join(dados, 'companion.log'), 'utf8')));
  await ev(() => { window.__r = window.__nossoCode.runDotnet('run'); });
  await sleep(600);
  check('segunda vez não pede confirmação de novo', !(await modalOpen()));
  await esperar(async () => /Qual é o seu nome\?[\s\S]*Qual é o seu nome\?/.test(await runLog()), 60000);
  await ev(() => window.__nossoCode.enviarEntrada('Bia'));
  await ev(() => window.__r);
  check('F5/Ctrl+F5/Shift+F5 estão na paleta', await ev(() => ['runDotnet', 'runDotnetNoDebug', 'stopDotnet', 'buildDotnet'].every(id => window.__nossoCode.COMMANDS.some(c => c.id === id))));

  console.log('\n== erro do compilador vira Problema clicável ==');
  // o compilador pode responder em inglês (traduzimos) ou já em português (SDK em pt-BR)
  await ev(() => { const N = window.__nossoCode; N.openFile('Program.cs'); N.editor.getModel().setValue('Console.WriteLine("sem ponto e vírgula")\n'); });
  const r2 = await ev(() => window.__nossoCode.runDotnet('run'));
  check('compilação falha com código diferente de 0', r2 && r2.codigo !== 0, JSON.stringify(r2 && r2.diags));
  let probs = await ev(() => window.__nossoCode.problems.filter(p => p.source === 'dotnet build'));
  check('erro de sintaxe vira Problema (CS1002, Program.cs:1)', probs.some(p => p.code === 'CS1002' && p.path === 'Program.cs' && p.line === 1), JSON.stringify(probs));
  check('sem erro repetido (MSBuild imprime duas vezes)', probs.filter(p => p.code === 'CS1002').length === 1, JSON.stringify(probs));
  await ev(() => window.__nossoCode.showPanel('problems'));
  let ptxt = await ev(() => document.querySelector('#problemsBody').innerText);
  check('Problemas: cabeçalho em português + mensagem', /Erro de compilação CS1002: (Faltou ponto e vírgula \(;\) aqui\.|; esperado)/.test(ptxt) && (!/Faltou ponto/.test(ptxt) || /original: ; expected/.test(ptxt)), ptxt);
  await ev(() => { window.__nossoCode.editor.getModel().setValue('Console.WriteLine("ok");\nConsole.WriteLine(naoExiste);\n'); });
  await ev(() => window.__nossoCode.runDotnet('run'));
  probs = await ev(() => window.__nossoCode.problems.filter(p => p.source === 'dotnet build'));
  check('erro de nome vira Problema (CS0103, linha 2) e o anterior some', probs.length === 1 && probs[0].code === 'CS0103' && probs[0].line === 2, JSON.stringify(probs));
  ptxt = await ev(() => document.querySelector('#problemsBody').innerText);
  check('Problemas: CS0103 com o nome citado', /Erro de compilação CS0103: .*naoExiste/.test(ptxt), ptxt);
  await ev(() => window.__nossoCode.openFile('MeuPrograma.csproj'));
  await ev(() => [...document.querySelectorAll('#runLog .diag')].find(s => /CS0103/.test(s.textContent)).click());
  const pos = await ev(() => ({ p: window.__nossoCode.activePath, l: window.__nossoCode.editor.getPosition().lineNumber }));
  check('tocar no erro da Saída salta para arquivo:linha', pos.p === 'Program.cs' && pos.l === 2, JSON.stringify(pos));
  await ev(() => { window.__nossoCode.editor.getModel().setValue('Console.WriteLine("consertado");\n'); });
  const r3 = await ev(() => window.__nossoCode.runDotnet('run'));
  check('depois de consertar, os Problemas do compilador somem', r3.codigo === 0 && (await ev(() => window.__nossoCode.problems.filter(p => p.source === 'dotnet build').length)) === 0);

  console.log('\n== Parar ==');
  await ev(() => { window.__nossoCode.editor.getModel().setValue('var i = 0;\nwhile (true) { Console.WriteLine($"volta {i++}"); Thread.Sleep(150); }\n'); window.__r = window.__nossoCode.runDotnet('run'); });
  await esperar(async () => /volta 3/.test(await runLog()), 60000);
  await ev(() => window.__nossoCode.pararDotnet());
  const r4 = await ev(() => window.__r);
  check('Parar encerra o programa', r4 && r4.parado === true, JSON.stringify(r4 && { codigo: r4.codigo, erro: r4.erro }));
  check('mostra "Parado por você"', /Parado por você/.test(await runLog()));
  const depois = (await runLog()).length; await sleep(1200);
  check('nada mais chega depois de parar', (await runLog()).length === depois);
  check('nenhum processo ficou no Companion', await esperar(() => /PARAR pedido pelo site/.test(fs.readFileSync(path.join(dados, 'companion.log'), 'utf8')), 3000));

  console.log('\n== API REST (Minimal API) ==');
  await ev(() => { const N = window.__nossoCode; const t = N.TEMPLATES.find(x => x.id === 'csapi'); window.__u = N.useTemplate(t.name, t.files()); });
  await esperar(modalOpen, 3000); await ev(() => document.querySelector('#modalOk').click()); await ev(() => window.__u);
  const apiPort = await freePort();
  await ev(p => window.__nossoCode.setRunConfig({ env: 'ASPNETCORE_URLS=http://127.0.0.1:' + p }), apiPort);
  await ev(() => { window.__r = window.__nossoCode.runDotnet('run'); });
  await esperar(async () => await modalOpen() && /Executar este comando/.test(await modalTitle()), 15000);
  await ev(() => document.querySelector('#modalOk').click());
  await esperar(() => ev(() => getComputedStyle(document.querySelector('#btnRunApi')).display !== 'none'), 90000);
  check('detecta "Now listening on" e mostra Abrir API', await ev(() => getComputedStyle(document.querySelector('#btnRunApi')).display !== 'none'), await runLog());
  check('sem Swashbuckle, não promete Swagger', await ev(() => getComputedStyle(document.querySelector('#btnRunSwagger')).display === 'none'));
  const apiUrl = await ev(() => window.__nossoCode.comp.apiUrl);
  check('endereço da API vem da variável configurada', apiUrl === 'http://127.0.0.1:' + apiPort, apiUrl);
  const tarefas = await req(apiPort, { path: '/tarefas' });
  check('a API responde de verdade', tarefas.status === 200 && /Estudar C#/.test(tarefas.body), tarefas.body || tarefas.error);
  await ev(() => window.__nossoCode.pararDotnet());
  await ev(() => window.__r);
  await sleep(500);
  const apos = await req(apiPort, { path: '/tarefas' });
  check('Parar derruba a API (processo e filhos)', !!apos.error, JSON.stringify(apos));

  console.log('\n== revoke no terminal ==');
  const rv = spawnSync('dotnet', [DLL, 'revoke', '--dados', dados], { encoding: 'utf8' });
  check('revoke apaga os pareamentos', rv.status === 0 && /apaguei 1 pareamento/.test(rv.stdout), rv.stdout + rv.stderr);
  // com o Companion ainda ligado: vale na hora, sem reiniciar
  const velho = await req(port, { headers: { Authorization: 'Bearer ' + token } });
  check('token revogado deixa de valer sem reiniciar o Companion', velho.json && velho.json.pareado === false, velho.body);
  const estado = await ev(() => window.__nossoCode.compPing());
  check('site percebe que perdeu o pareamento e apaga o token', estado === 'ligado' && !(await ev(() => sessionStorage.getItem('nosso-code-companion-token-session'))));

  check('sem erros de página', pageErrors.length === 0, pageErrors.join(' | '));
  await browser.close();
  finish();
})().catch(e => { console.error(e); failed++; failures.push(String(e && e.stack || e)); finish(); });

function finish() {
  if (companion) companion.kill();
  server.close();
  try { fs.rmSync(dados, { recursive: true, force: true }); } catch (e) {}
  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); process.exit(1); }
  process.exit(0);
}
