# Próximos passos: Companion, C# e paridade com o VS Code

Roteiro de trabalho em fases. Para avançar, numa conversa nova, peça:

> Faça a **Fase N** do `docs/PROXIMOS-PASSOS.md`.

Ao terminar uma fase, marque `[x]` no status dela e anote o que ficou
decidido em **Decisões tomadas**, logo abaixo. Isso mantém este arquivo como
a fonte da verdade entre as conversas.

- **Fases 0 a 7:** Companion e execução de C# (feitas, com testes manuais
  pendentes nas Fases 1 e 3).
- **Fases 8 a 16:** paridade com o VS Code, começando pelo Explorador (8 a 12
  feitas na v0.6.1, com teste manual pendente). O
  diagnóstico que deu origem a elas está em
  [`PARIDADE-VSCODE.md`](PARIDADE-VSCODE.md), seção **Análise de
  18/12/2026**. As Fases 8 a 12 rodam só no navegador; da 13 em diante
  precisam do Companion.

---

## Contexto para quem chega agora

- **Nosso Code** é um editor de código no navegador (PWA), feito com o Monaco
  (o motor do VS Code). App principal: `nosso-code-simulador.html`, arquivo
  único. Publicado em `ederdandan.github.io/nosso-code`.
- **Versão atual: v0.6.3** (Fases 8 a 12 + barra de cima, menu superior e barra lateral no estilo do VS Code). Companion
  0.2.0. O projeto do usuário fica no IndexedDB e o modo pasta usa a
  File System Access API.
- **Hoje o app executa:** HTML, CSS e JS, na prévia (iframe isolado) com
  console; **C#** (console, API ASP.NET, testes, criar projetos) pelo
  Companion, com o .NET da máquina; requisições REST pelo painel e por
  arquivos `.http`. **Python e o resto:** só edição, com autocomplete leve.
- **Objetivo destas fases:** rodar C# com o **.NET SDK da máquina** da
  pessoa (console, API REST, testes, classlib/solution/referências) por meio
  do **Nosso Code Companion**. É um programinha local, opcional, que escuta
  só em `localhost`. O desenho completo está em
  [`COMPANION.md`](COMPANION.md).
- **Por que o Companion é necessário:** página web, mesmo instalada como PWA,
  não executa processo do sistema. Sem o Companion não há `dotnet`.

### Regras do projeto (valem em todas as fases)

- Interface, textos, comentários e commits em **português do Brasil**, sem
  jargão: quando um termo técnico aparecer, ele vem explicado (ex.: "salvar no
  GitHub (commit)").
- **Sem fingir:** nada aparece como pronto antes de funcionar. Limite é
  explicado com honestidade.
- **Segurança do Companion:** só `127.0.0.1`, pareamento com token, pasta
  autorizada, comandos de uma lista conhecida, confirmação antes de executar,
  log local. Nenhum código sai da máquina.
- **Testes:** `npm install` uma vez e depois `npm test` (Chrome/Edge headless;
  o Monaco vem do `node_modules`). Cada fase entrega a própria suíte em
  `tests/` e entra no `tests/run-all.js`. O CI roda em
  `.github/workflows/testes.yml`.
- **Versão:** `node tools/versao.js X.Y.Z "notas"` troca a versão em todos os
  arquivos. Suba a versão a cada fase publicada (o aviso de atualização da
  PWA depende disso).
- O dono do projeto aceita commit e push direto na `main` quando pede. Mesmo
  assim, confirme antes de cada push.

### Decisões tomadas

- 18/12/2026: o Companion é uma **dotnet tool em C#** (`dotnet tool install -g
  nosso-code-companion`), porque o público já tem o SDK.
- 18/12/2026: o assistente passo a passo só é publicado **junto** com o
  Companion funcionando. Antes disso, só um card honesto "em construção".
- 18/12/2026: escopo do C# = console, API REST (ASP.NET), testes e
  classlib/solution/referências/NuGet. Depuração e IntelliSense completo ficam
  para depois.
- 18/12/2026 (Fase 0, v0.3.3): o card "em construção" (`#homeCsharp`, item
  `#moreCsharp`, função `showCsharpSoon()`) aparece também no **modo
  simples**, porque é aviso e não recurso avançado. A explicação tem um botão
  só (**Entendi**; `showModal` ganhou `noCancel`). Projeto "só C#" = tem
  `.cs/.csproj/.sln/.cshtml/.razor` e nenhum `.html`
  (`isCsharpOnlyProject()`); nele a ▶ Prévia explica o limite e mostra o aviso
  **Saber mais**. A Fase 3 troca esse card pelo assistente. Testes:
  `tests/run-v033-tests.js`.
- 18/12/2026 (Fase 1, v0.3.4, parte automática): caminho escolhido =
  **conexão direta** da página/PWA com `http://127.0.0.1:47821`, liberada
  pela permissão de rede local do navegador. Evidência (Chrome 159 e Edge
  159, headless, `tests/run-companion-poc-tests.js`):
  - página em `http://127.0.0.1:<porta>` (servidor dos testes) → conecta sem
    pedir nada (origem local não precisa de permissão);
  - página em `https://ederdandan.github.io` **sem** permissão → bloqueada.
    Console: `Access to fetch at 'http://127.0.0.1:47821/ping' from origin
    'https://ederdandan.github.io' has been blocked by CORS policy:
    Permission was denied for this request to access the \`loopback\`
    address space.` Depois disso, `navigator.permissions.query({name:
    "loopback-network"})` = `denied`;
  - mesma página **com** a permissão `loopback-network` concedida → conecta
    (HTTP 200 em ~10 ms), e o Chrome nem manda preflight.
  - Consequências: (1) antes de chamar, o site lê o estado da permissão
    `loopback-network` (`prompt`/`granted`/`denied`) e explica o pedido em
    português (Fase 3, passo 5); com `denied`, ensina a liberar pelo cadeado
    ao lado do endereço; (2) a permissão vale para a origem
    `ederdandan.github.io` inteira (todos os sites do dono no Pages), então o
    token de pareamento é obrigatório; (3) o Companion continua respondendo
    ao preflight antigo (`Access-Control-Allow-Private-Network`) e ao novo
    (`Access-Control-Allow-Local-Network`) para navegadores de versões
    diferentes.
  - **Plano B** (se o teste manual mostrar bloqueio sem saída na PWA): o
    Companion serve a própria interface do Nosso Code em
    `http://127.0.0.1:47821/` (origem local, que não precisa de permissão,
    como o primeiro cenário acima provou) e o site/PWA mostra o botão "Abrir
    o Nosso Code pelo Companion"; ou o Companion abre o navegador já nesse
    endereço e pareado. Custo: outra origem = outro armazenamento (IndexedDB
    e tokens não são os mesmos do github.io).

- 18/12/2026 (Fases 2 a 4, v0.4.0):
  - **Companion** = `companion/NossoCode.Companion` (dotnet tool
    `nosso-code-companion`, versão 0.1.0, protocolo 1, `net8.0` com
    `RollForward=LatestMajor`; SDK mínimo **.NET 8**). Projeto Web SDK com
    `IsPackable=true` (o Web SDK desliga o empacotamento por padrão).
    `dotnet pack` gera `companion/pacote/nosso-code-companion.0.1.0.nupkg`
    (fora do Git). Instalação testada com `--add-source`.
  - **Publicação no nuget.org sem chave guardada ("Trusted Publishing"):**
    política `nosso-code-companion-push` criada pelo dono (dono `EderSsilva`,
    repositório `ederdandan/nosso-code`, arquivo `publicar-companion.yml`, sem
    environment, escopo Push). O workflow
    `.github/workflows/publicar-companion.yml` só roda à mão (Actions → Run
    workflow), testa, empacota e publica com chave temporária
    (`NuGet/login@v1`). Versão nova = subir `<Version>` no `.csproj` antes.
  - **Ainda não publicado no nuget.org** (falta rodar o workflow).
    Constante `COMPANION_NUGET_PUBLICADO=false` no app: enquanto for false, o
    passo 3 ensina `git clone` + `dotnet pack` + `dotnet tool install -g
    nosso-code-companion --add-source nosso-code/companion/pacote`. Ao
    publicar, trocar para true.
  - **Canal de mensagens = fetch com resposta em fluxo (NDJSON) + POST**, não
    WebSocket: o caminho do `fetch` para 127.0.0.1 é o que a Fase 1 provou com
    a permissão de rede local, e o `fetch` manda o token no cabeçalho
    `Authorization` (WebSocket e EventSource não mandam cabeçalho). Eventos:
    `inicio`, `saida` (`out`/`err`, em pedaços, não por linha, para o
    "Digite:" aparecer antes do ReadLine), `fim`. Entrada e parar:
    `POST /processos/{id}/entrada|parar`. Fechar a conexão (aba fechada,
    recarregar) mata o processo e os filhos.
  - **Pareamento:** `POST /parear` → código `000-000` no terminal e no site;
    a pessoa responde `s`/`n` no terminal; `GET /parear/{id}` entrega o token
    **uma vez** e só para a mesma origem. Um pedido por vez (o segundo leva
    409), válido por 3 minutos. Companion guarda só o SHA-256 do token
    (`%LOCALAPPDATA%\NossoCode\companion.json`), compara em tempo constante e
    relê o arquivo quando ele muda, então `revoke` vale sem reiniciar.
    No site: token na sessão por padrão, "lembrar neste aparelho" opcional
    (mesma regra do token do GitHub). Sem token, `/ping` só diz app, versão,
    protocolo e `pareado:false`.
  - **Proteções extras:** checagem do cabeçalho `Host` (só `127.0.0.1:porta`
    e `localhost:porta`, contra DNS rebinding); CORS como na Fase 1; corpo até
    100 MB.
  - **Pasta autorizada:** `POST /pasta/escolher` abre o seletor nativo
    (Windows: `FolderBrowserDialog` via PowerShell; Mac: `osascript`; Linux:
    `zenity`/`kdialog`), ou `--pasta` no terminal. Modo pasta: o site salva
    tudo (`persist()`) e `POST /pasta/conferir` acha, entre as autorizadas (e
    subpastas com o mesmo nome, até 3 níveis), a que tem ≥ 90% dos mesmos
    arquivos. Modo aparelho/Git: `POST /projetos/sincronizar` copia para
    `projetos/<nome>`, regrava só o que mudou e apaga só o que ele mesmo tinha
    copiado (`bin/` e `obj/` ficam).
  - **Lista de comandos:** só `dotnet build|run|test|new|sln|add`, opções de
    uma tabela por verbo, caminhos sempre dentro da raiz, sem `@arquivo`,
    sem `-p:`/`/p:`, `dotnet new` só com modelos conhecidos, argumentos do app
    só depois de `--` no `run`. Variáveis de ambiente que carregam código
    (`DOTNET_STARTUP_HOOKS`, `MSBUILD*`, `CORECLR_*`, `PATH`...) são recusadas.
    Sem shell (`ArgumentList`).
  - **Confirmação do comando exato fica no site**, na primeira vez de cada
    comando por pasta ("não perguntar de novo" marcado por padrão), porque o
    Companion pode estar minimizado ou iniciado com o computador. O terminal
    mostra cada comando executado e o `companion.log` registra tudo,
    inclusive as recusas.
  - **Iniciar com o computador:** `nosso-code-companion
    iniciar-com-o-computador ligar|desligar` (Windows: `.cmd` na pasta
    Inicializar, abre minimizado; Mac: LaunchAgent; Linux: autostart).
  - **Passo a passo** = painel lateral **⚙ .NET** (`#panel-dotnet`), que
    substitui o card "em construção". Procura sozinho a cada 2 s com o painel
    aberto; com a permissão `loopback-network` ainda em `prompt`, só procura
    depois que a pessoa toca em **Procurar o Companion** (o passo 5 explica o
    pedido do navegador antes). Status na barra: "Companion: conectado /
    ligado, falta parear / desligado · Como ligar".
  - **▶ Executar:** sem `.csproj` no modo aparelho, usa um `Programa.csproj`
    temporário só na pasta de trabalho; no modo pasta, oferece criar um. TFM
    dos `.csproj` criados = major do `dotnet --version` da máquina (mínimo
    `net8.0`), com `RollForward=LatestMajor`. Mais de um `.csproj`: pergunta e
    lembra (projetos de teste ficam fora do Executar). Erros do MSBuild
    (`arquivo(l,c): error CSxxxx: msg`) viram marcadores do Monaco com origem
    `dotnet build`, sem repetidos; Problemas mostra "Erro de compilação
    CSxxxx:" + a mensagem (traduzida quando vem em inglês; num SDK em pt-BR o
    compilador já responde em português). "Abrir Swagger" só aparece se o
    projeto usa Swashbuckle/NSwag ("Abrir OpenAPI" com
    Microsoft.AspNetCore.OpenApi): nada de botão que dá 404.
  - Testes: `companion/NossoCode.Companion.Tests` (xUnit, 89),
    `tests/run-companion-tests.js` (82, de ponta a ponta com o Companion de
    verdade) e `tests/run-painel-dotnet-tests.js` (44, painel sem Companion;
    substitui `run-v033-tests.js`). CI: job `companion` com `dotnet test` e
    `dotnet pack`.

- 18/12/2026 (Fases 5 a 7, v0.5.0, Companion 0.2.0, protocolo continua 1):
  - **Versão mínima do Companion no site = 0.2.0** (`COMPANION_VERSAO_MIN`):
    o passo 3 manda atualizar quem tem o 0.1.0.
  - **Repasse HTTP** = `POST /http` no Companion (`Repasse.cs`, `HttpClient`
    sem cookies, até 5 redirecionamentos, resposta até 10 MB, tempo máximo
    2 min, só `http`/`https`, cabeçalho com quebra de linha recusado,
    `0.0.0.0` vira `127.0.0.1`; certificado inválido só é aceito para
    endereço local, por causa do certificado de desenvolvimento). Cada
    chamada vai para o terminal e o `companion.log` (método, URL, status,
    sem corpo). No site: pareado → sempre pelo Companion; sem Companion,
    `localhost` é recusado com explicação e API externa vai por `fetch` com
    aviso de CORS se falhar.
  - **Variáveis**: `@nome = valor` (painel, por projeto, e no arquivo
    `.http`), `{{nome}}`, `{{$guid}}`, `{{$timestamp}}`. `{{baseUrl}}` sem
    definição = API rodando (ou a última que rodou). Corpo que começa com
    `{`/`[` ganha `Content-Type: application/json` se faltar.
  - **`.http`**: linguagem `http` no Monaco + CodeLens "▶ Enviar"
    (`monaco.editor.registerCommand`). Requisições separadas por `###`.
    O modelo "API REST C#" ganhou `MinhaApi.http`.
  - **Testes**: `dotnet test <alvo> --logger trx --results-directory
    TestResults/nc-<id>`; `POST /testes/resultados` lê os `.trx` (`Trx.cs`)
    e apaga a pasta. Alvo = a `.sln`/`.slnx` da raiz se ela citar todos os
    projetos de teste; senão, cada projeto de teste. "Rodar este"/"só os que
    falharam" = `--filter FullyQualifiedName=A|FullyQualifiedName=B` (filtro
    aceita acentos e até 4000 caracteres; acima de 3900 roda todos). A
    confirmação lembra "dotnet test <alvo>", não o filtro. MSTest.Sdk conta
    como projeto de teste.
  - **Reler o disco**: modo pasta relê com `walkFolder`; aparelho/Git usa
    `POST /projetos/ler` (sem bin/obj/.git/TestResults, arquivo até 1 MB,
    até 3000). Depois de ler, o Companion grava o manifesto da pasta de
    trabalho com tudo o que existe: o que o `dotnet new` criou passa a ser
    "do site" (se apagar no site, a próxima cópia apaga lá). `TestResults`
    entrou nas pastas ignoradas do modo pasta.
  - **Novo projeto .NET**: `dotnet new <modelo> -n X -o X`, `dotnet new sln`
    (o SDK 10 cria `.slnx`; o 8 cria `.sln`, os dois funcionam), `dotnet sln
    add`, `dotnet add reference`, com uma confirmação só mostrando a lista
    exata de comandos. Avisa quando há `.csproj` na raiz (ele enxerga as
    subpastas).
  - **NuGet**: busca e versões pelo Companion (sem CORS), lendo o índice
    `api.nuget.org/v3/index.json` (SearchQueryService e PackageBaseAddress).
    Versões estáveis primeiro.
  - **Terminal dotnet**: linha na Saída do .NET (aparece quando nada está
    rodando), aspas juntam palavras, histórico com ↑/↓, `--` separa os
    argumentos do programa. Verbo fora da lista é recusado no site e no
    Companion.
  - **Prévia**: o iframe ganhou `allow-forms` (achado na validação: sem ele,
    `<form>` não dispara `submit`).
  - Testes: xUnit 115 (+26), `tests/run-validacao-tests.js` (20 cenários,
    34 verificações) no `npm test`.

- 18/12/2026 (Fases 8 e 9, v0.5.4; as duas saíram juntas):
  - **Vigia da pasta:** `FileSystemObserver` quando o navegador tem e aceita
    o handle; senão, conferência a cada 4 s com a janela visível
    (`vigiaModo()` diz qual está valendo). Também relê ao voltar para a janela
    (no mínimo 2 s entre leituras) e no **↻ Atualizar** (cabeçalho, menu de
    contexto e paleta). A releitura (`relerPasta`) entra na **mesma fila das
    gravações** (`enfileirarGravacao`), então nunca lê no meio de um
    salvamento. Arquivo com a mesma data no disco não é lido de novo
    (`skipped.reuso`).
  - Arquivo aberto **sem** alteração é trocado pela versão do disco em
    silêncio; **com** alteração não salva, abre o aviso de conflito que já
    existia (`askFolderConflict`). `aplicarDoDisco` nunca mais sobrescreve
    texto não salvo.
  - **Nada some sem avisar:** binário (pela extensão ou por ter byte zero),
    arquivo acima de 512 KB, ilegível, pastas geradas (`SKIP_DIRS`) e pastas
    do `.gitignore` da raiz aparecem **apagados** (`extrasPasta`); tocar
    explica. Arquivo que o `.gitignore` ignora abre normalmente, só apagado.
    `.git` não aparece (como no VS Code). O `.gitignore` aceita `*`, `**`,
    `?`, `[...]`, `!`, `/` no começo e no fim (`criarFiltroGitignore`).
  - **Pastas vazias** aparecem (`pastas`); fora do modo pasta ficam guardadas
    no projeto (`snap.pastas`). **Nova pasta** no cabeçalho, no menu e na
    paleta. Abrir uma pasta vazia do PC agora funciona.
  - Limite de arquivos lidos da pasta nos Ajustes (400/1000/2000/5000,
    `folderMaxFiles`).
  - **Mexer em arquivos em todos os modos**, inclusive pasta do PC:
    renomear (arquivo e pasta, aceita mudar de pasta), mover, excluir,
    copiar/recortar/colar (Ctrl+C/X/V com a árvore em foco), duplicar,
    "Mover para…". Mover usa `handle.move()`; se falhar e nada tiver mudado,
    copia e apaga. Renomear só maiúscula/minúscula passa por nome provisório
    (no Windows é o mesmo arquivo). Nome repetido: pergunta "Substituir" ou
    "Pular esses"; o substituído vai para a lixeira. Copiar com nome
    repetido vira "nome (cópia).ext", "(cópia 2)"…
  - **Excluir na pasta do PC** pede confirmação; os de texto vão para a
    lixeira do projeto (agora até 60 itens, `LIXEIRA_MAX`) e uma cópia de
    tudo, binários inclusive, fica na memória (até 50 MB) para o
    **Desfazer**. Fora da pasta do PC, excluir um arquivo só continua sem
    pergunta (com Desfazer); pasta ou vários itens perguntam.
  - Fora da pasta do PC, mover ou excluir arquivos **não apaga a pasta**
    deles (fica vazia, como no VS Code).
  - **Arrastar** com mouse/caneta (`pointer:fine`); destaque da pasta de
    destino; pasta recolhida abre depois de 600 ms em cima; Ctrl ao soltar =
    copiar; soltar no vazio = raiz. **Seleção múltipla** com Ctrl+clique e
    Shift+clique. No celular, **segurar o dedo** abre o menu (com "Mover
    para…").
  - **Soltar do Windows** na árvore: `getAsFileSystemHandle()` (pastas
    inteiras, sem `bin`/`obj`/`node_modules`/`.git`), senão
    `webkitGetAsEntry()`, senão o `File`. Fora da pasta do PC só entra texto.
    **Soltar uma pasta fora da árvore** oferece abrir como projeto; arquivos
    soltos fora da árvore vão para a raiz.
  - Com a árvore em foco, F2, Delete, Ctrl+C/X/V, Enter e setas são dela: o
    atalho global (F2 = renomear símbolo) não rouba mais.
  - Testes: `tests/run-v053-tests.js` (34) e `tests/run-v054-tests.js` (44),
    com a pasta falsa em memória `tests/pasta-falsa.js` (serve para as
    próximas fases).

- 18/12/2026 (Fases 10, 11 e 12, v0.6.1; as três saíram juntas):
  - **Cores do Git na pasta do PC sem Companion:** o app lê o `.git/index`
    (versões 2 e 3) e compara o SHA-1 do blob de cada arquivo de texto: M =
    diferente do que está preparado no Git, U = fora do index (menos o que o
    `.gitignore` ignora). CRLF no disco com LF no Git (core.autocrlf) não
    conta. Index versão 4, arquivo excluído (D) e status completo ficam para
    o Git pelo Companion (Fase 14). No modo Git, as cores vêm da base do
    GitHub (`computeGitChanges`). Pastas herdam a cor.
  - **Problemas na árvore:** número de erros/avisos ao lado do nome (vermelho
    / amarelo), e a pasta ganha um ●. Atualiza junto com os marcadores do
    Monaco.
  - **Filtro digitando** com a árvore em foco (marca o trecho achado; Esc ou
    × limpa). **Pastas compactas** ligadas por padrão (Ajustes:
    `compactFolders`). **Editores abertos** recolhível no topo do Explorador,
    lembrado no aparelho.
  - **Imagens** (png, jpg, gif, svg, ico, webp, bmp, avif) abrem numa aba
    própria com tamanho em pixels, só na pasta do PC (é onde os bytes estão).
    SVG é mostrado em `<img>`, então script dentro dele não roda.
  - **Aba de prévia** (Ajustes: `previewTabs`): um clique no Explorador abre
    em itálico e o próximo troca; dois cliques, editar ou fixar tornam a aba
    normal. **Fixar** (📌, ficam à esquerda; o × vira 📌 e desafixa),
    **arrastar abas** para reordenar ou para o editor (abre dividido), botão
    do meio fecha, menu de contexto da aba (fechar outras/à direita, abrir
    ao lado, comparar, revelar).
  - **Comparar dois arquivos** usa o mesmo diff do Git (`mostrarDiff`). Achado
    no caminho: o diff descartava os modelos antes de trocar e o Monaco dava
    erro na segunda vez; agora descarta depois.
  - **Prévia de Markdown** ao lado (Ctrl+Shift+V e Ctrl+K V), com conversor
    próprio: o texto é escapado antes, link só `http(s)`, `mailto`, âncora ou
    relativo, imagem só `http(s)`. Nada de HTML do arquivo entra na página.
  - **Ajustes novos** ligados ao Monaco: rolagem fixa, cores nos pares, guias
    de indentação, mostrar espaços; **ao salvar com Ctrl+S** (não no salvar
    automático): tirar espaços do fim (menos em `.md`) e garantir linha
    final. O **`.editorconfig` da raiz** manda na indentação (ao abrir) e em
    `end_of_line`, `trim_trailing_whitespace` e `insert_final_newline` (ao
    salvar).
  - **Barra de status:** botão LF/CRLF (troca o fim de linha) e a codificação
    clicável (UTF-8, UTF-8 com BOM, Windows-1252).
  - **Zoom** (Ctrl+= / Ctrl+- / Ctrl+0) = letras da interface (`--ui-scale`)
    e do editor, de 70% a 160%, guardado nos Ajustes. Não usa `zoom` do CSS
    para não desalinhar o cursor do Monaco.
  - **Busca:** Aa (maiúsculas), palavra inteira (com letras acentuadas), regex
    (no substituir, `$1` funciona), "incluir" e "excluir" com glob, separados
    por vírgula (`src/**`, `*.cs`, `testes/`).
  - **Linha do tempo:** banco próprio no IndexedDB (`nosso-code-historico`),
    para não mexer na versão do banco principal. Guarda a cada salvamento,
    junta salvamentos com menos de 30 s, 50 versões por arquivo, 2000 no
    total / 30 MB. Separada por projeto (aparelho, Git, pasta). Comparar e
    Restaurar (desfaz com Ctrl+Z; a versão de antes fica guardada se ainda
    não estava). No modo Git, botão para ver os commits do arquivo no GitHub
    e comparar.
  - Testes: `run-v055-tests.js` (21), `run-v060-tests.js` (31) e
    `run-v061-tests.js` (13).
  - **Fases 13 a 16 ficaram para conversas próprias:** precisam do Companion
    (ConPTY + xterm.js, `git` da máquina, netcoredbg/DAP, Roslyn) e de teste
    no PC. Não cabe fazer às pressas sem fingir que funciona.

- 19/12/2026 (v0.6.2, fora das fases: barra de cima e menu lateral):
  - **Pente fino:** o topo tinha 57 px no PC e 3 linhas (~145 px) no
    celular, com botões repetidos (Prévia, Plugins e Ajuda já estavam no
    trilho) e o seletor de tema em espaço nobre. Abas (48 px) e trilha do
    editor (52 px) usavam a altura de toque também com mouse. O trilho tinha
    dois ícones ⚙ (.NET e Ajustes), botões de ligar/desligar misturados com
    painéis e nenhum jeito visível de fechar a barra lateral.
  - **Barra de título fina** (38 px): ☐ mostrar/ocultar a barra lateral,
    centro de comandos com o nome do projeto (abre o Ctrl+P), ▶ Executar,
    ▶ Prévia, ⬇ Instalar e o botão do painel de Mensagens. Início, Abrir
    pasta, Tema, Plugins e Ajuda saíram do topo.
  - **Logo no alto do trilho** (toque = Tela inicial) e faixa **"Nosso Code
    + versão"** no alto da barra lateral, com « para fechar. "Salvo ✓" foi
    para a barra de status, como no VS Code.
  - **Fechar/abrir a barra lateral:** botão do topo, «, Ctrl+B, clicar no
    ícone do painel já aberto ou arrastar a borda até quase zero (volta com
    a largura de antes). Fica lembrado no aparelho. Abrir um painel por
    outro caminho reabre a barra.
  - **Trilho:** ordem do VS Code (Arquivos, Buscar, Git, .NET, Testes, API,
    Plugins, Classes, Erros, Modelos; Ajuda e Ajustes no pé), ícone "C#"
    para o .NET, contadores em Git e Erros (vermelho quando há erro) e opção
    "só ícones" nos Ajustes. Prévia e Mensagens saíram do trilho (estão no
    topo). O **Tema** foi para os Ajustes ("Aparência").
  - **Faixas finas só com mouse** (`pointer:fine`): abas com 35 px e trilha
    com 24 px. No toque continuam com 44 px. O editor começa 62 px mais
    acima no notebook. No celular o topo virou uma linha só.
  - Testes: `run-v062-tests.js` (32). Três testes antigos ajustados porque
    procuravam botões que saíram do topo.

- 19/12/2026 (v0.6.3, análise de usabilidade comparada com o VS Code):
  - **Problemas achados:** o trilho mostrava C#, Testes e API em qualquer
    projeto (num site, três ícones sem uso); a Prévia aparecia num projeto
    só de C#, onde não há site para mostrar; Modelos, Classes, Erros e Ajuda
    ocupavam o trilho, mas o VS Code deixa a barra de atividades só para
    painéis de trabalho (Estrutura fica no Explorador, Problemas no painel
    de baixo e na barra de status, Ajuda e novos projetos no menu); não havia
    menu, então várias ações só existiam na paleta ou no "Mais" do celular; o
    ▶ Executar demorava até 2 s para aparecer depois de abrir um projeto C#;
    "Instalar app" competia em destaque (roxo) com Executar e Prévia.
  - **Menu superior** (Arquivo, Editar, Ver, Ir, Executar, Ajuda), com os
    mesmos comandos e atalhos da paleta. Passar o mouse troca de menu,
    clicar de novo fecha, Esc fecha, ← → e ↓ funcionam no teclado. O que não
    vale para o projeto aparece apagado (ex.: "Executar C#" num site). No
    modo simples, Git, Plugins e Problemas somem do menu também. No celular
    o menu não aparece: o "Mais" já faz esse papel.
  - **Trilho = barra de atividades do VS Code:** Arquivos, Buscar, Git,
    Plugins e Ajustes sempre; **C#** só em projeto C#; **Testes** só com um
    .csproj de testes (xUnit, NUnit, MSTest); **API** só com `.http`/`.rest`
    ou projeto `Microsoft.NET.Sdk.Web`. Tudo continua no menu Ver/Executar,
    para quem quer começar do zero (ex.: testar uma API pública num site).
  - **Prévia** some do topo e da barra do celular num projeto só de C#.
    **Executar** acompanha na hora. **Instalar** virou botão discreto.
  - Fica para depois (anotado, não feito): juntar Mensagens, Saída do .NET e
    Problemas num painel de baixo com abas, como no VS Code. Isso combina com
    o terminal da Fase 13.
  - Testes: `run-v063-tests.js` (20). Ajustados: auditoria (Modelos e Ajuda
    agora pelo menu), rótulos do trilho (v0.3.1) e o pé do trilho (v0.6.2).

---

## Fase 0: card honesto "em construção"

Status: [x] (v0.3.3)

**Objetivo:** avisar no site que rodar C# vem aí, sem prometer o que ainda
não existe.

Entregas:
- Card na tela inicial e item no menu **Mais**: "Rodar C# com o .NET da sua
  máquina — em construção".
- Ao tocar: modal ou página curta explicando o que o recurso vai fazer
  (console, API, testes, criar projetos), que vai exigir instalar o Companion
  uma vez, e que funciona só no PC com Chrome/Edge.
- Ao tocar ▶ Prévia num projeto só C#: explicar que a prévia é para
  HTML/CSS/JS e apontar para o card.
- Testes do card e versão 0.3.3.

**Pronto quando:** o card aparece, o texto é claro e nada sugere que já
funciona.

---

## Fase 1: prova de conceito do acesso a `localhost`

Status: [~] parte automática feita (v0.3.4). Falta o teste manual no PC do
dono, depois de publicar (lista abaixo).

Como fazer o teste manual:
1. Na pasta do repositório: `dotnet run --project companion/PocPing`
   (precisa do .NET 8 ou mais novo; deixe o terminal aberto e olhe o log).
2. Abra `https://ederdandan.github.io/nosso-code/companion-teste.html` e
   toque em **Testar conexão**. Anote se o navegador pediu permissão, o texto
   exato do pedido (captura de tela) e o resultado. Toque em **Copiar
   relatório** e cole aqui.
3. Repita no Edge.
4. Na PWA instalada: paleta de comandos (Ctrl+Shift+P) → "Diagnóstico:
   testar conexão com o Companion". Anote se o pedido aparece na janela do
   app e o resultado.
5. Teste negar: negue a permissão uma vez, veja a mensagem, e anote como
   liberar de novo (cadeado → Configurações do site).

Registro do teste manual:
- [ ] Chrome, aba normal:
- [ ] Edge, aba normal:
- [ ] PWA instalada (Chrome ou Edge):
- [x] servidor local `http://127.0.0.1` dos testes: conecta sem pedir
  permissão (automático, `npm run test:companion`).
- [ ] permissão: texto do pedido e onde aparece:
- [ ] negar e liberar de novo:

O que já existe:
- `companion/PocPing/`: programa de teste em C# (.NET 8, Kestrel,
  `RollForward` para rodar também no 9/10). Só `127.0.0.1`, só `GET /ping`,
  CORS só para `https://ederdandan.github.io` e `http://127.0.0.1:*` /
  `http://localhost:*` (testes), mais origens extras com `--origem`. Porta
  com `--porta`. Responde aos dois preflights (PNA e LNA). Escreve no
  terminal cada chamada e a origem, e marca as recusadas.
- `companion-teste.html`: página de teste com o relatório (navegador,
  contexto seguro, PWA ou aba, estado das permissões antes/depois, resposta
  ou erro exato).
- Comando escondido na paleta: "Diagnóstico: testar conexão com o Companion
  (prova de conceito)" (`companionPingTest()`), para testar dentro da PWA.
- `tests/run-companion-poc-tests.js` (19 verificações; é pulada sem o .NET
  SDK). O runner do GitHub (`ubuntu-latest`) já traz o .NET.

**Objetivo:** confirmar, antes de construir tudo, que a página HTTPS
(`github.io`) e a PWA instalada conseguem falar com `http://127.0.0.1:47821`
no Chrome e no Edge do PC, por causa das regras de rede local do Chrome
(Private Network Access / Local Network Access).

Entregas:
- `companion/` no repositório: um servidorzinho mínimo em C# (.NET 8,
  Kestrel), bind só em `127.0.0.1:47821`, com `GET /ping`. Ele responde ao
  preflight com `Access-Control-Allow-Private-Network: true` e com CORS só
  para a origem do Nosso Code (e `http://127.0.0.1:*` para os testes).
- Página de teste (ou botão escondido no app) que chama `/ping` e mostra o
  resultado e o erro exato.
- Teste manual no PC do dono:
  - aba normal no Chrome;
  - aba normal no Edge;
  - PWA instalada;
  - servidor local `http://127.0.0.1` dos testes;
  - registro de qual permissão o navegador pede e como ela aparece.
- Plano B documentado, se bloquear: o Companion serve a interface em
  `http://127.0.0.1` e o site abre por lá; ou o Companion abre o navegador já
  pareado.

**Pronto quando:** está decidido, com evidência (capturas e mensagens), qual
caminho de conexão funciona. Registrar em **Decisões tomadas**.

---

## Fase 2: Companion base (sem executar nada ainda)

Status: [x] (v0.4.0). Instala com um comando a partir do pacote local
(`--add-source`); falta rodar o workflow de publicação no nuget.org (veja
Decisões).

**Objetivo:** o programa local seguro, instalável e pareável.

Entregas:
- Projeto `companion/NossoCode.Companion` empacotado como **dotnet tool**
  (`PackAsTool`, comando `nosso-code-companion`). O SDK mínimo suportado
  fica definido aqui (sugestão: .NET 8).
- **Pareamento:**
  - o terminal mostra "Permitir o Nosso Code neste navegador? (s/n)" e um
    código de conferência;
  - o site mostra o mesmo código;
  - depois de aprovado, o Companion devolve um token. O Companion guarda só o
    hash do token; o Nosso Code guarda o token no aparelho, com a mesma regra
    do token do GitHub.
- **Pasta autorizada:** o Companion abre o seletor de pastas nativo do
  sistema (o navegador não revela o caminho real de uma pasta). Caminho fora
  da pasta autorizada = recusa.
- **Sincronizar arquivos:**
  - **modo pasta:** salvar tudo antes de executar (`persist()`) e o Companion
    usa a mesma pasta no disco. Conferir se é a mesma pasta comparando os
    nomes dos arquivos;
  - **modo aparelho/Git (projeto no IndexedDB):** o Nosso Code envia os
    arquivos para uma pasta de trabalho do Companion
    (ex.: `%LOCALAPPDATA%/NossoCode/projetos/<nome>`).
- **Canal de mensagens:** WebSocket (ou SSE + POST) autenticado por token,
  para saída em tempo real.
- **Comandos permitidos** só por lista (build/run/test/new/sln/add), com
  confirmação do comando exato na primeira vez de cada um.
- Log local do que foi executado. `nosso-code-companion revoke` apaga os
  pareamentos.
- Opcional: atalho `nosso-code-companion://` registrado pela tool, para o site
  ter o botão **Abrir o Companion**.
- Testes em C# (xUnit) do Companion: token, pasta autorizada, lista de
  comandos, CORS. O CI ganha um job com `dotnet test`.

**Pronto quando:** instala com um comando, pareia, recusa sem token e
recusa fora da pasta. Nenhum comando arbitrário passa.

---

## Fase 3: assistente passo a passo no site

Status: [~] feito e testado no automático (v0.4.0). Falta o teste manual no
PC do dono, partindo do zero, no site publicado:
1. Instalar pelo passo 3 (do código-fonte, enquanto não está no NuGet).
2. Ligar, ver o pedido de permissão do navegador (anotar o texto exato).
3. Parear conferindo o código, rodar o "Olá, mundo".
4. Abrir uma pasta do PC e escolher a mesma pasta pelo Companion (seletor
   nativo: conferir se ele aparece na frente do navegador).
5. Testar `iniciar-com-o-computador ligar`, reiniciar e ver se conecta.
Isso também fecha o teste manual da Fase 1.

**Objetivo:** levar a pessoa do zero até "✓ Tudo pronto" sem ler
documentação. Substitui o card da Fase 0.

Passos do assistente (cada um se confere sozinho quando dá):
1. Conferir o aparelho: sistema (Windows/Mac/Linux) e navegador. No celular,
   no Firefox ou no Safari, explicar o limite.
2. Conferir o .NET: botão Copiar com `dotnet --version`. Sem .NET, link
   oficial de download já para o sistema da pessoa.
3. Instalar: botão Copiar com `dotnet tool install -g nosso-code-companion`,
   e como abrir o terminal no sistema detectado.
4. Ligar: `nosso-code-companion`. O site procura sozinho a cada 2 s e mostra
   "Procurando…" até "✓ Encontrei".
5. Permissão do navegador: explicar antes de o Chrome pedir.
6. Parear: conferir o código e digitar s no terminal.
7. Escolher a pasta do projeto (seletor nativo).
8. Teste final: rodar um "Olá, mundo" em C# e mostrar "✓ Tudo pronto".

Também entram:
- **Diagnóstico com solução pronta** para os problemas comuns: porta ocupada,
  permissão negada, .NET antigo, Companion desatualizado (o `/ping` informa a
  versão).
- Estado no topo/status: "Companion: conectado / desligado [Como ligar]".
- Opção de iniciar o Companion junto com o computador.

**Pronto quando:** uma pessoa sem ajuda chega ao "Olá, mundo" rodando, no
PC do dono, partindo do zero.

---

## Fase 4: executar (console e API)

Status: [x] (v0.4.0, provado em `tests/run-companion-tests.js`: console com
ReadLine, Minimal API com Abrir API, Parar derruba processo e filhos, erro
clicável em Problemas).

Entregas:
- Botão **▶ Executar** (e F5/Ctrl+F5) para projeto/arquivo C#. Escolhe o
  `.csproj` se houver mais de um.
- **Console:** `dotnet run` com saída em tempo real no painel **Saída**,
  caixa de **entrada** para o `Console.ReadLine()`, botão **Parar** (encerra o
  processo e os filhos).
- **Erros do compilador (MSBuild)** viram itens do painel Problemas,
  clicáveis (arquivo:linha:coluna), com o cabeçalho em português e a mensagem
  original.
- **API ASP.NET:** detectar `Now listening on: http://localhost:5xxx` e
  oferecer **Abrir API** / **Abrir Swagger**.
- Configuração por projeto: argumentos e variáveis de ambiente (equivalente
  simples ao `launch.json`).
- Modelos novos em **Modelos de projeto**: "Console C# (executável)" e "API
  REST C# (Minimal API)".

**Pronto quando:** console com ReadLine e uma Minimal API rodam, param e
mostram erro clicável.

---

## Fase 5: painel de requisições REST

Status: [x] (v0.5.0; validado em `tests/run-validacao-tests.js`, cenários 17
e 18: Minimal API pelo `.http` e pelo painel, API sem CORS, variáveis)

Entregas:
- Painel **Requisições**: método, URL, cabeçalhos, corpo JSON; resposta com
  status, tempo, cabeçalhos e corpo formatado.
- Arquivos **`.http`** do projeto (formato do VS Code/Visual Studio), com
  "▶ Enviar" acima de cada requisição.
- **Repasse pelo Companion** (sem exigir CORS na API da pessoa): o Nosso Code
  pede ao Companion, que chama a API. Para `localhost`, sempre pelo
  Companion. Para APIs externas, pelo Companion quando disponível; sem ele,
  `fetch` direto com aviso de CORS.
- Histórico das últimas requisições e variáveis (`@baseUrl`).

**Pronto quando:** dá para testar a Minimal API da Fase 4 e uma API pública
pelo painel e pelo `.http`.

---

## Fase 6: testes (`dotnet test`)

Status: [x] (v0.5.0; cenário 19: xUnit com teste passando, falhando e
pulado, salto para a linha, só os que falharam e rodar este. NUnit e MSTest
usam o mesmo relatório TRX, mas só o xUnit foi testado de ponta a ponta)

Entregas:
- Painel **Testes**: roda `dotnet test --logger trx` e lê o resultado.
- Lista com ✅/❌/⏭ e tempo, agrupada por projeto e classe. Clicar num teste
  que falhou mostra a mensagem e a pilha e salta para a linha.
- Botões **Rodar todos**, **Só os que falharam** e **Rodar este**
  (`--filter`).
- Funciona com xUnit, NUnit e MSTest.

**Pronto quando:** um projeto xUnit com testes passando e falhando aparece
certo e navegável.

---

## Fase 7: criar projetos e linha de comando `dotnet`

Status: [x] (v0.5.0; cenários 19 e 20: classlib + console + xUnit numa
solução, referências, Newtonsoft.Json pelo NuGet e testes rodando. A busca
no nuget.org de verdade ainda precisa do teste manual; o automático usa um
índice de mentira)

Entregas:
- Assistente **Novo projeto .NET**: console, classlib, webapi, teste
  (xUnit/NUnit/MSTest). Cria ou atualiza a `.sln` e liga as referências.
- Ações rápidas: **Adicionar referência** entre projetos e **Adicionar pacote
  NuGet** (busca no nuget.org, escolhe a versão).
- **Terminal restrito a `dotnet`**, na pasta do projeto: a pessoa digita
  `dotnet new classlib -n X`, `dotnet sln add`, `dotnet add reference`,
  `dotnet add package` etc. A tela mostra o comando e pede confirmação; a
  saída aparece em tempo real.
- Depois de cada comando, a árvore de arquivos do Nosso Code se atualiza com
  o que mudou no disco.

**Pronto quando:** dá para montar, só pelo Nosso Code, uma solução com
classlib + console + testes ligados e um pacote NuGet, e rodar os testes.

---

## Fase 8: Explorador sempre em dia

Status: [x] (saiu junto com a Fase 9, na v0.5.4; teste manual no PC pendente)

**Objetivo:** o que muda na pasta por fora (Windows Terminal, Explorador do
Windows, Visual Studio, `git`) aparece no Nosso Code sem reabrir a pasta.
Resolve o relato "criei pasta/projeto pela linha de comandos e não apareceu".

Entregas:
- Botão **↻ Atualizar** no cabeçalho do Explorador (ao lado de Recolher) e
  item no menu de contexto e na paleta. Usa `recarregarDoDisco()`.
- **Releitura ao voltar para a janela** (`focus`/`visibilitychange`), com
  intervalo mínimo para não reler a cada clique.
- **Vigia automática** com `FileSystemObserver` (Chrome/Edge) sobre
  `folderDirHandle`. Onde não existir: conferência leve a cada poucos
  segundos só com a janela visível (compara nomes e `lastModified`, sem ler
  conteúdo à toa).
- Arquivo **aberto e sem alteração** que mudou no disco: troca sozinho pela
  versão do disco (como o VS Code). Com alteração não salva: mantém o aviso de
  conflito que já existe (`askFolderConflict`).
- **Pastas vazias** aparecem: `walkFolder()` devolve também a lista de pastas
  e `renderTree()` passa a desenhar pastas sem arquivo.
- Botão **Nova pasta** (ícone no cabeçalho e no menu de contexto); no modo
  pasta cria de verdade com `getDirectoryHandle({create:true})`, nos outros
  modos guarda a pasta no projeto.
- **Nada some sem avisar:** binários e extensões fora de `TEXT_EXTS`
  aparecem apagados na árvore (abrir explica que não é texto); pastas
  puladas (`bin`, `obj`…) aparecem recolhidas e apagadas com a explicação;
  respeitar o `.gitignore` da raiz; limite de 400 arquivos ajustável nos
  Ajustes, com o aviso atual.

Testes: suíte nova `tests/run-v053-tests.js` com pasta falsa em memória
(criar arquivo e pasta "por fora" → aparece após foco/↻/vigia; pasta vazia
aparece; arquivo aberto sem alteração é trocado; com alteração pede
conflito; binário aparece apagado).

**Pronto quando:** no PC, com a pasta aberta, `mkdir teste` e
`dotnet new console -n X` rodados no Windows Terminal aparecem no
Explorador em poucos segundos, sem reabrir nada.

---

## Fase 9: mexer em arquivos na pasta do PC e arrastar e soltar

Status: [x] (v0.5.4; teste manual no PC pendente)

**Objetivo:** fazer no Explorador tudo o que se faz no do VS Code com
arquivos, inclusive na pasta real do PC.

Entregas:
- **Renomear, excluir e mover no modo pasta** (hoje desligados). Mover e
  renomear com `handle.move()` quando houver; senão, copiar e apagar o
  original. Excluir manda uma cópia para a lixeira do projeto antes de
  `removeEntry()`, com Desfazer. Vale para arquivo **e pasta** (renomear
  pasta atualiza abas e caminhos de tudo dentro).
- **Arrastar dentro da árvore**: arquivo ou pasta solto sobre uma pasta (ou
  na raiz) é movido, com destaque da pasta de destino, abertura automática
  de pasta recolhida após segurar em cima e confirmação ao mover para fora
  da pasta atual se houver arquivo com o mesmo nome.
- **Soltar arquivos e pastas vindos do Windows** na árvore: gravados na pasta
  onde soltou (`DataTransferItem.getAsFileSystemHandle()`; em modo
  aparelho/Git, lidos como texto). Pergunta antes de substituir.
- **Soltar uma pasta na janela** (fora da árvore): oferece abri-la como
  projeto, como o VS Code.
- **Copiar, recortar, colar e duplicar** (Ctrl+C/X/V na árvore, menu de
  contexto), com "(cópia)" no nome quando já existir.
- **Seleção múltipla** (Ctrl+clique, Shift+clique) para mover, excluir e
  copiar vários de uma vez.
- No celular: segurar o dedo abre o menu "Mover para…" (arrastar com o dedo
  não é confiável).

Testes: `tests/run-v054-tests.js` (renomear/mover/excluir no modo pasta com
handles falsos, arrastar com `DragEvent` sintético, soltar arquivo externo,
colar com nome repetido, desfazer exclusão).

**Pronto quando:** na pasta real do PC dá para arrastar um `.cs` de uma
pasta para outra, arrastar um arquivo do Explorador do Windows para dentro
de uma pasta do projeto, renomear e excluir com Desfazer, e o disco
confere.

---

## Fase 10: Explorador completo

Status: [x] (saiu na v0.6.1, junto com as Fases 11 e 12; teste manual pendente)

Entregas:
- **Cores do Git** na árvore (M modificado, U novo, D excluído), herdando na
  pasta, nos modos Git e pasta.
- **Marca de erro/aviso** nos arquivos e pastas com Problemas.
- **Filtro digitando** com a árvore em foco (como o VS Code).
- **Pastas compactas** (`src/app/models` numa linha quando só têm uma
  subpasta), com opção nos Ajustes.
- Seção **Editores abertos** no topo do Explorador (recolhível).
- **Visualizar imagens** (png, jpg, gif, svg, ico, webp) numa aba própria.

**Pronto quando:** num projeto Git, os arquivos alterados aparecem
coloridos, os com erro marcados, e uma imagem abre ao clicar.

---

## Fase 11: editor no nível do VS Code

Status: [x] (v0.6.1; teste manual pendente)

Entregas:
- **Aba de prévia**: um clique abre em itálico e é substituída pelo próximo;
  dois cliques ou editar fixa. **Fixar aba** (📌) e **arrastar abas** para
  reordenar ou mandar para o outro lado da divisão.
- **Comparar dois arquivos** (menu de contexto "Selecionar para comparar" /
  "Comparar com o selecionado"), com o diff do Monaco.
- **Prévia de Markdown** ao lado (Ctrl+Shift+V e Ctrl+K V).
- Opções novas nos Ajustes, ligadas ao Monaco: rolagem fixa do cabeçalho
  (sticky scroll), cores nos pares de chaves, guias de indentação, mostrar
  espaços, remover espaços no fim da linha e garantir linha final ao salvar.
- **Fim de linha CRLF/LF** e codificação na barra de status, clicáveis para
  trocar; ler o `.editorconfig` (indentação, fim de linha, linha final).
- **Zoom da interface** (Ctrl + / Ctrl − / Ctrl 0).
- **Busca em todos os arquivos com filtros** "incluir" e "excluir"
  (`src/**`, `*.cs`) e uso de expressão regular, maiúsculas e palavra
  inteira, como no VS Code.

**Pronto quando:** cada item acima funciona no PC e o celular continua
utilizável (abas e opções novas não quebram o modo teclado).

---

## Fase 12: histórico local do arquivo (Timeline)

Status: [x] (v0.6.1; teste manual pendente)

Entregas:
- A cada salvamento, guardar uma versão do arquivo no IndexedDB (limite por
  arquivo e total, com limpeza das mais velhas).
- Seção **Linha do tempo** no Explorador / menu de contexto "Ver histórico":
  lista de versões com data, **comparar** com a atual e **restaurar**.
- Também mostra os commits do Git do arquivo quando houver.

**Pronto quando:** dá para voltar um arquivo para como estava há uma hora,
sem Git.

---

## Fase 13: Companion 0.3: vigia da pasta e terminal livre

Status: [ ] (Companion 0.3.0, protocolo 2)

**Objetivo:** fechar o buraco "linha de comandos" de vez: qualquer comando, e
o Companion avisando o app quando o disco muda.

Entregas:
- **Vigia da pasta** no Companion (`FileSystemWatcher`) com eventos em
  streaming para o app, que relê só o que mudou. Funciona também fora do
  Chrome/Edge e no modo projeto do Companion.
- **Terminal livre**: PTY real (ConPTY no Windows) com xterm.js no painel
  de baixo, várias abas de terminal, na pasta autorizada. Segurança: só
  dentro da pasta autorizada, confirmação ao abrir o primeiro terminal da
  sessão, log local; continua só em `127.0.0.1` com token.
- **Revelar no Explorador do Windows** e **Abrir no terminal externo** no
  menu de contexto.
- Atualizar `docs/COMPANION.md` (riscos do terminal livre) e o assistente.

Testes: xUnit do Companion (vigia, PTY, recusa fora da pasta) e suíte
`tests/run-companion-terminal-tests.js`.

**Pronto quando:** no terminal do Nosso Code, `git status`, `npm init -y` e
`mkdir x` funcionam, e a árvore mostra o resultado sozinha.

---

## Fase 14: Git na pasta local

Status: [ ] (depende da Fase 13)

Entregas:
- No modo pasta com `.git`, o painel Git usa o `git` da máquina pelo
  Companion (sem token do GitHub): status, diff, commit, push/pull, branch.
- **Histórico com gráfico**, **blame** na linha (texto apagado no fim da
  linha), **stash**, **merge** com resolução de conflito no editor
  (aceitar atual / recebida / ambas).

**Pronto quando:** dá para trabalhar num repositório clonado no PC só pelo
Nosso Code, incluindo resolver um conflito de merge.

---

## Fase 15: depurador C#

Status: [ ] (depende da Fase 13)

Entregas:
- netcoredbg via Companion falando DAP: pontos de parada (clique na margem),
  F5/F10/F11/Shift+F11, variáveis, pilha de chamadas, observação, console
  de depuração.
- `launch.json` e `tasks.json` lidos de `.vscode/` (subconjunto) para
  configurar o que roda.

**Pronto quando:** dá para parar num ponto de parada de uma API ASP.NET,
ver as variáveis e seguir passo a passo.

---

## Fase 16: linguagem C# completa

Status: [ ] (depende da Fase 13)

Entregas:
- Servidor de linguagem Roslyn pelo Companion: autocomplete semântico,
  erros enquanto digita, ir à definição/referências de verdade.
- **CodeLens** ("3 referências", "rodar teste"), **dicas inline** de
  parâmetros e tipos, **ações rápidas** (Ctrl+.: usings, gerar método,
  extrair método, renomear de verdade).

**Pronto quando:** num projeto real, o autocomplete C# conhece as classes do
projeto e dos pacotes NuGet, e Ctrl+. sugere o `using` que falta.

---

## Depois (sem ordem definida)

- Várias pastas no mesmo projeto (multi-root).
- Perfil exportável e sincronizado; programar junto (P2P); notebooks.
- Sem instalar nada: C# de estudo em WebAssembly, Python via Pyodide,
  TypeScript convertido para JS antes da prévia.
- Dívidas técnicas da auditoria:
  - dividir o `nosso-code-simulador.html` em arquivos JS;
  - domínio próprio, porque em `github.io` o armazenamento é dividido com os
    outros sites do mesmo dono e o token "lembrado" fica exposto a eles;
  - CSP compatível com a prévia.
