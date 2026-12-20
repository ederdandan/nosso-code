/* Roda tudo em sequência: versão consistente + todas as suítes.
   Sai com erro se qualquer uma falhar. */
const { spawnSync } = require('child_process');
const path = require('path');
const steps = [
  ['versão consistente', ['tools/versao.js']],
  ['básico', ['tests/run-tests.js']],
  ['Git', ['tests/run-git-tests.js']],
  ['PWA e plugins', ['tests/run-pwa-plugins-tests.js']],
  ['v0.3.1', ['tests/run-v031-tests.js']],
  ['v0.3.2', ['tests/run-v032-tests.js']],
  ['painel .NET (passo a passo, sem Companion)', ['tests/run-painel-dotnet-tests.js']],
  ['Companion: conexão local (Fase 1)', ['tests/run-companion-poc-tests.js']],
  ['Companion: testes em C# (xUnit)', ['tests/run-companion-xunit.js']],
  ['Companion: executar C# de ponta a ponta (Fases 2 a 4)', ['tests/run-companion-tests.js']],
  ['validação: 20 programas em HTML, JS e C# (Fases 5 a 7)', ['tests/run-validacao-tests.js']],
  ['v0.5.1: barra lateral e cache do Monaco', ['tests/run-v051-tests.js']],
  ['v0.5.3: Explorador sempre em dia (Fase 8)', ['tests/run-v053-tests.js']],
  ['v0.5.4: mexer em arquivos e arrastar e soltar (Fase 9)', ['tests/run-v054-tests.js']],
  ['v0.5.5: Explorador completo (Fase 10)', ['tests/run-v055-tests.js']],
  ['v0.6.0: editor no nível do VS Code (Fase 11)', ['tests/run-v060-tests.js']],
  ['v0.6.1: histórico local do arquivo (Fase 12)', ['tests/run-v061-tests.js']],
  ['v0.6.2: barra de cima fina e barra lateral no estilo do VS Code', ['tests/run-v062-tests.js']],
  ['v0.6.3: menu superior e trilho conforme o projeto', ['tests/run-v063-tests.js']],
  ['auditoria de UX', ['tests/run-audit-v031.js']],
];
const only = process.argv.slice(2);
let bad = [];
for (const [name, args] of steps) {
  if (only.length && !only.some(o => name.includes(o) || args[0].includes(o))) continue;
  console.log(`\n######## ${name} ########`);
  const r = spawnSync(process.execPath, args, { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
  if (r.status !== 0) bad.push(name);
}
console.log(bad.length ? `\nFALHARAM: ${bad.join(', ')}` : '\nTudo passou ✓');
process.exit(bad.length ? 1 : 0);
