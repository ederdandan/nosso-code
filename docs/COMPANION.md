# Nosso Code Companion — desenho

Pergunta do Eder (18/12/2026): dá para usar o **.NET SDK da máquina** para
compilar e executar app .NET a partir do Nosso Code?

**Resposta curta: sim — com um programinha local instalado uma vez.** O
navegador sozinho **não executa processo nenhum** (é a sandbox dele: página
web não roda `dotnet`, `npm` nem qualquer comando do sistema). Sem o
Companion, o máximo no navegador é o **Roslyn em WebAssembly** (IntelliSense
C# completo e até compilar código de estudo dentro da aba), mas sem SDK da
máquina, sem NuGet de verdade, sem rodar o app ASP.NET e sem depurar o
processo real. O Companion é a ponte: o Nosso Code continua no navegador; quem
executa é um programa da própria pessoa, na própria máquina.

Este documento é o **desenho**. Desde a v0.4.0 a base está implementada
(`companion/NossoCode.Companion`): pareamento, pasta autorizada, lista de
comandos, executar console/API com saída em tempo real. O andamento fase a
fase fica em [PROXIMOS-PASSOS.md](PROXIMOS-PASSOS.md); onde a implementação
mudou o desenho, vale o que está registrado lá em "Decisões tomadas".

## O que é

- Um executável pequeno, instalado **uma vez** na máquina da pessoa:
  - como **dotnet tool** (`dotnet tool install -g nosso-code-companion`), para
    quem já tem o SDK — caminho natural para o público .NET; ou
  - executável avulso (Windows/macOS/Linux) para quem não tem .NET.
- Ele sobe um servidorzinho **só em `localhost`** (127.0.0.1, porta própria,
  ex.: 47821) e fica esperando o Nosso Code chamar. Nada é exposto na rede:
  outro aparelho na mesma rede **não** alcança.
- O Nosso Code (a aba/PWA) detecta o Companion, pede **pareamento** uma vez e
  passa a oferecer: compilar, executar, testar, terminal e, nas fases
  seguintes, depuração e IntelliSense completo — tudo com o SDK **da máquina**
  (`dotnet --list-sdks` mostra o que há; o Companion usa o SDK instalado,
  não baixa outro).

## Pareamento e permissões do navegador

1. A pessoa roda `nosso-code-companion` (ou ele já está rodando como serviço
   do usuário). O terminal dele mostra um **código de pareamento** curto
   (ex.: `482-913`), válido por poucos minutos.
2. No Nosso Code, painel **▶ Executar** → "Conectar ao Companion" → digitar o
   código. O Companion devolve um **token** que fica guardado **só naquele
   navegador/aparelho** (mesma regra do token do GitHub: nunca sincroniza,
   nunca exporta, desconectar apaga).
3. **Permissão de rede local do Chrome**: página HTTPS chamando `localhost`
   passa pelas regras de *Private Network Access* do Chrome. Na prática:
   - `http://127.0.0.1` é tratado como contexto seguro (secure context), então
     não é "conteúdo misto" comum;
   - o Companion precisa responder ao *preflight* de rede privada
     (`Access-Control-Allow-Private-Network: true`) e ao CORS só para a origem
     do Nosso Code;
   - versões recentes do Chrome podem pedir **permissão de acesso à rede
     local** para o site — a pessoa aprova uma vez, e o Nosso Code explica em
     português por que está pedindo, antes de pedir.
   - Se o navegador bloquear (Firefox/Safari têm regras próprias), o painel
     mostra o motivo e o caminho manual, sem fingir que conectou.
   - **Resultado da prova de conceito (Fase 1, Chrome/Edge 159):** quem
     decide hoje é a **permissão "loopback-network"** (*Local Network Access*,
     o sucessor do *Private Network Access*). Sem ela, o Chrome bloqueia com
     "Permission was denied for this request to access the `loopback`
     address space"; com ela, o `GET /ping` passa direto, sem nem mandar
     preflight. A permissão é **por origem**: vale para
     `https://ederdandan.github.io` inteiro, ou seja, para todos os sites do
     dono no GitHub Pages. Por isso o token de pareamento (Fase 2) é
     obrigatório, e o domínio próprio ganha mais um motivo.
4. Pareamento é **por navegador**: outro navegador/PC pede código novo.
   Revogar: `nosso-code-companion revoke` ou apagar o token no Nosso Code.

## Segurança (regras do desenho)

- **Só localhost**: bind em `127.0.0.1`, nunca `0.0.0.0`. Sem túnel, sem
  nuvem, sem conta.
- **Token obrigatório** em toda chamada (header), gerado no pareamento,
  guardado com hash no Companion. Sem token, nem `ping` detalhado responde.
- **Pasta autorizada**: o Companion só trabalha dentro da pasta que a pessoa
  autorizar no pareamento (ou por projeto, com confirmação). Caminho fora
  dela = recusa. É o mesmo espírito da pasta local: o Nosso Code nunca apaga
  nem executa fora do que foi autorizado.
- **Confirmação antes de executar**: a primeira execução de cada comando
  mostra exatamente o que vai rodar (`dotnet run --project ...`) e pede
  confirmação; a pessoa pode lembrar a escolha por projeto. Nada executa
  escondido — nem plugin, nem modelo, nem link.
- **Comandos de uma lista conhecida** nas fases 1–2 (build/run/test/watch e,
  depois, terminal com a pessoa digitando). O Companion não é um "execute
  qualquer coisa que a página mandar" genérico sem a pessoa ver.
- **Logs locais**: o Companion registra o que executou (arquivo local da
  pessoa), para auditar depois.
- **Desligar é fácil**: fechar o Companion corta tudo; o Nosso Code volta ao
  modo só-navegador sem perder trabalho.

## Experiência no Nosso Code

Painel **▶ Executar** (e comandos na paleta, ex.: Ctrl+Shift+B compilar,
F5 executar/depurar quando a fase 3 chegar):

- **Compilar** (`dotnet build`): saída em streaming no painel **Saída**,
  linha a linha, com cores; **erros e avisos do MSBuild viram Problemas
  clicáveis** (arquivo:linha:coluna → salta no editor), traduzindo o cabeçalho
  em português e mantendo a mensagem original do compilador.
- **Executar** (`dotnet run`): processo roda com log em streaming; botão
  **Parar** encerra o processo (e os filhos). Se for ASP.NET, o Companion lê
  a URL que o app anuncia (`Now listening on: http://localhost:5xxx`) e o
  Nosso Code oferece **Abrir o app** — em nova aba ou na prévia, conforme a
  pessoa escolher. Variáveis de ambiente e argumentos ficam numa tela de
  configuração por projeto (equivalente honesto ao `launch.json`, em
  português).
- **Testes** (`dotnet test`): lista de testes com passou/falhou, clique no
  falho mostra a mensagem e salta para o teste.
- **Watch** (`dotnet watch run`): recompila ao salvar, com o mesmo streaming;
  parar encerra tudo.
- Sem Companion conectado, o painel explica o que ele é, como instalar em um
  comando e o que continua funcionando sem ele (editor, prévia web, Git,
  autocomplete leve e, no futuro, Roslyn WASM limitado).

## Fases

1. **Build / Run / Test / Watch** — o essencial para trabalhar com .NET de
   verdade: pareamento, pasta autorizada, streaming de logs, Problemas
   clicáveis a partir do MSBuild, parar processo, abrir a URL do ASP.NET.
2. **Terminal real** — terminal integrado (PTY no Companion, xterm.js no
   navegador): `dotnet`, `git`, `npm` e o que a pessoa digitar, na pasta do
   projeto. É a fase que destrava tarefas (`tasks.json` equivalente).
3. **Depuração via DAP** — usar o **netcoredbg** (depurador .NET aberto, fala
   Debug Adapter Protocol) atrás do Companion: breakpoints no Monaco,
   passo a passo, variáveis, pilha de chamadas. Sem depender do depurador
   proprietário da Microsoft.
4. **IntelliSense C# completo via servidor de linguagem local** — o Companion
   hospeda um servidor de linguagem C# (Roslyn como Language Server) e o
   Nosso Code fala LSP com ele: autocomplete semântico, diagnósticos reais do
   projeto com NuGet, refatorações. É o teto de qualidade; o Roslyn WASM no
   navegador continua sendo a alternativa sem instalar nada, limitada.

Cada fase só entra com o desenho de segurança acima intacto e validação no
aparelho do Eder (PC com o SDK dele) antes de anunciar.

## O que o Companion NÃO é

- Não é servidor nosso nem nuvem: nenhum código da pessoa sai da máquina.
- Não substitui o modo só-navegador: sem instalar nada, o Nosso Code segue
  completo para web e estudo; o Companion é opcional, como o login.
- Não promete paridade com o Visual Studio: promete o fluxo real de
  compilar/executar/depurar com o SDK da máquina, em português e sem conta.

## Alternativas consideradas

- **Só Roslyn WASM no navegador**: zero instalação, IntelliSense e compilação
  de estudo na aba; mas sem SDK/NuGet/processo real — complemento, não
  substituto.
- **WebContainers/WASM para Node**: resolve Node no navegador, não .NET da
  máquina.
- **Servidor remoto nosso**: custo, conta e código da pessoa fora da máquina —
  contra a filosofia da ferramenta pessoal. Recusado.
