/* Roda os testes em C# do Companion (xUnit): token, pasta autorizada, lista
   de comandos, CORS/Host e pareamento. Sem o .NET SDK, avisa e pula. */
const { spawnSync } = require('child_process');
const path = require('path');
if (process.env.PULAR_XUNIT === '1') { console.log('  (pulado: o CI roda os testes em C# num job próprio)'); process.exit(0); }
if (spawnSync('dotnet', ['--version']).status !== 0) {
  console.log('  ⚠ .NET SDK não encontrado: testes em C# do Companion pulados.');
  process.exit(0);
}
const r = spawnSync('dotnet', ['test', path.join(__dirname, '..', 'companion', 'NossoCode.Companion.Tests'), '-nologo'], { stdio: 'inherit' });
process.exit(r.status === 0 ? 0 : 1);
