# Paridade profissional com o VS Code — matriz honesta

Pedido do Eder (18/12/2026): "add tudo que o VSCode tem pra podermos usar
realmente como profissional". Esta matriz separa o que **já tem**, o que
**entrou na v0.3**, o que é **próxima etapa** e o que é **limite do navegador
sem servidor** — com a alternativa planejada, sem prometer o impossível.
O Nosso Code roda 100% no aparelho: sem servidor nosso, sem login obrigatório.

Legenda: ✅ já tem · 🆕 v0.3 · 🔜 próxima etapa · ⛔ limite do navegador (com alternativa)

| Recurso do VS Code | Estado | Como é no Nosso Code / alternativa |
|---|---|---|
| Editor Monaco (motor do VS Code) | ✅ | Mesmo motor, casca própria em português |
| Explorador de arquivos | ✅ | Árvore, criar/renomear/excluir com desfazer, ícones de plugin 🆕 |
| Pasta local / workspace | ✅ | Pasta real no Chrome/Edge do PC; no celular, workspace no aparelho |
| Abas, arquivos abertos | ✅ | Com indicador de alteração e salvar sempre |
| Busca e substituição | ✅ | Busca em todos os arquivos (Ctrl+Shift+F); substituir no arquivo pelo Monaco (Ctrl+H) |
| Source Control / Git | ✅ | Clone, diff, commit seletivo, push, branch, PR via API do GitHub, tudo local |
| Extensões | 🆕 parcial | Painel Plugins + Open VSX: temas, snippets e ícones instalam de verdade. 🔜 Motor de extensões web (`monaco-vscode-api`) para plugins com código (Prettier, Error Lens, GitLens…) |
| Marketplace da Microsoft | ⛔ | Termos proíbem para não-oficiais. Alternativa: **Open VSX**, a loja aberta |
| Extensões desktop/nativas e proprietárias (C# Dev Kit, Pylance) | ⛔ | Não rodam no navegador. Alternativa: motores WASM (Roslyn/Pyright) e equivalentes abertos |
| Compilar/executar .NET (SDK da máquina) | 🔜 desenho | Só com o Companion local (fase 1); sem ele, Roslyn WASM limitado no navegador. Ver [COMPANION.md](COMPANION.md) |
| Terminal integrado | ⛔ no navegador | Terminal real (npm, dotnet, git CLI) exige processo no sistema — navegador sozinho não executa processo. Caminho desenhado: **Nosso Code Companion** (programinha local só em localhost, pareamento com token, pasta autorizada) — ver [COMPANION.md](COMPANION.md). Sem ele: 🔜 execução JS na prévia e WebContainers/WASM para Node |
| Depuração (debugger) | ⛔ no navegador | Depurador .NET/nativo não roda na sandbox. 🔜 JS na prévia com breakpoints; .NET via Companion + netcoredbg/DAP (fase 3 do [COMPANION.md](COMPANION.md)) |
| Tarefas (tasks.json) | 🔜 | Depende de execução: Companion fase 1 (build/run/test/watch) e fase 2 (terminal real) |
| Testes (Test Explorer) | 🔜 | `dotnet test` via Companion fase 1; JS no navegador depois |
| Configurações | 🆕 | Fonte, tamanho, tabulação, quebra, minimapa, números de linha, salvar ao sair, CRT, letras da interface P/M/G, modo simples; persistidas |
| Atalhos de teclado | 🆕 | Perfis **VS Code** e **Nosso Code**, editor de atalhos com captura, conflito e restaurar; personalizados persistem |
| Snippets | ✅🆕 | Próprios (C#) e de plugins instalados do Open VSX |
| Temas | ✅🆕 | 8 da família (incl. **DOS Tela Verde** com CRT opcional) + temas de plugins |
| IntelliSense JS/TS/HTML/CSS/JSON | ✅ | Completo, do Monaco |
| IntelliSense C# / Python | ✅ leve | Palavras-chave, APIs comuns, snippets e símbolos do workspace. 🔜 Roslyn/Pyright em WebAssembly sob demanda |
| IntelliSense outras linguagens | ✅ básico | Destaque de sintaxe do Monaco (Java, PHP, Go, Rust…); semântica completa é fase WASM/LSP |
| Formatação | 🆕 | Shift+Alt+F com o formatador do Monaco. Prettier de verdade vem com o motor de extensões |
| Lint / diagnósticos | 🆕 | Painel Problemas com diagnósticos JS/TS/JSON/CSS clicáveis. ESLint etc. via motor de extensões |
| Outline / breadcrumbs | 🆕 | Classes/métodos hierárquicos, trilha arquivo › classe › método, Ctrl+Shift+O, #classe no workspace, voltar/avançar |
| Ir à definição / referências / renomear | 🆕 | F12 e Ctrl+clique por índice de símbolos do workspace (JS/TS e C# leve); Shift+F12 referências; F2 renomear |
| Problemas / Saída (Output) | 🆕 | Problemas + console da prévia (Ctrl+`) |
| Split editor | 🆕 | Dividir editor com o mesmo arquivo/modelo compartilhado |
| Zen mode | 🆕 | Só o código, Esc para sair |
| Multi-cursor | ✅ | Alt+clique, Ctrl+D, Ctrl+Shift+L (Monaco) |
| Refatoração avançada (extract method…) | 🔜 | Depende de motor de linguagem (Roslyn/Pyright/TS completo) |
| Markdown preview | 🔜 | Prévia de HTML já existe; preview de Markdown é etapa curta |
| Emmet | ✅ | Embutido no Monaco para HTML/CSS |
| Sincronização de perfil (Settings Sync) | 🔜 | Login Google opcional via Supabase: tema, configurações, atalhos, snippets, modelos e lista de plugins — nunca o código nem tokens |
| Colaboração (Live Share) | 🔜 | Programar junto via P2P (motor-salas-p2p já existente nos jogos) |
| Remote SSH / Containers / WSL | ⛔ | Exige servidor/agente remoto. Alternativa: Git local + pasta local cobrem o uso pessoal; ponte P2P com o PC é estudo futuro |
| Notebooks (Jupyter) | 🔜 | Exige kernel; Python via Pyodide/WASM é o caminho possível |
| Acessibilidade | ✅ parcial | Alvos ≥44px no celular, foco visível, português, modo simples guiado; leitor de tela do Monaco herdado |
| PWA instalável + offline | 🆕 | Manifest, ícones, service worker, aviso de atualização em um clique direto à última |
| Atualização automática | 🆕 | Banner de nova versão, salva antes, nunca recarrega no meio do trabalho |

## Análise de 18/12/2026 (v0.5.2): o que ainda falta

Relato do Eder: criar uma pasta ou um projeto pela linha de comandos não
aparece no Explorador (só reabrindo a pasta do PC) e não dá para arrastar
arquivo para dentro de uma pasta. O passo a passo para resolver está nas
**Fases 8 a 16** de [PROXIMOS-PASSOS.md](PROXIMOS-PASSOS.md).

### Causa dos dois problemas (no `nosso-code-simulador.html`)

1. **A pasta é lida uma vez só.** `loadFolder()` lê o disco ao abrir a
   pasta. Depois disso, só `recarregarDoDisco()` relê, e apenas depois de
   `dotnet new/sln/add` rodados pelo terminal do próprio Nosso Code ou pelos
   assistentes. O que muda por fora (Windows Terminal, Explorador do Windows,
   Visual Studio, `git` CLI) fica invisível: não há vigia da pasta, botão
   ↻ Atualizar nem releitura ao voltar para a janela.
2. **Pasta vazia nunca aparece.** `renderTree()` monta a árvore a partir dos
   caminhos dos arquivos; pasta sem arquivo não existe para ela. Também não
   há botão **Nova pasta** (só "pasta/arquivo" no Novo arquivo).
3. **Filtros escondem coisas sem avisar.** `walkFolder()` pula `SKIP_DIRS`
   (`bin`, `obj`, `.vs`…), aceita só as extensões de `TEXT_EXTS` (some
   `.editorconfig`, `.png`, `.ico`…), para em 400 arquivos e 8 níveis.
4. **Não existe arrastar e soltar.** Nenhum `dragstart`/`drop` no app: nem
   mover dentro da árvore, nem soltar arquivos vindos do Windows, nem soltar
   uma pasta para abri-la.
5. **Extra:** no modo pasta do PC, **Renomear e Excluir ficam desligados**
   (menu de contexto com `desligado:pasta`, F2/Delete bloqueados).

### O que falta, por área

Legenda: 🌐 dá no navegador · 🔌 precisa do Companion

| Área | Falta | Onde | Fase |
|---|---|---|---|
| Explorador | ↻ Atualizar, releitura ao voltar para a janela, vigia automática (`FileSystemObserver`, com conferência periódica onde não houver) | 🌐 | 8 |
| Explorador | Pastas vazias, Nova pasta, binários visíveis (apagados), respeitar `.gitignore`, limite configurável | 🌐 | 8 |
| Explorador | Renomear, excluir e mover no modo pasta; arrastar e soltar (dentro da árvore, vindo do Windows, pasta na janela); copiar/recortar/colar/duplicar; seleção múltipla | 🌐 | 9 |
| Explorador | Cores do Git (M/U/D) e marca de erro nos arquivos; filtro digitando; pastas compactas; seção Editores abertos; visualizar imagens | 🌐 | 10 |
| Editor | Aba de prévia (itálico), fixar aba, arrastar abas, comparar dois arquivos, prévia de Markdown | 🌐 | 11 |
| Editor | Sticky scroll, cores nos pares de chaves, guias de indentação, mostrar espaços, remover espaços no fim e nova linha final ao salvar, CRLF/LF na barra, `.editorconfig`, zoom da interface | 🌐 | 11 |
| Busca | Filtros incluir/excluir por padrão (`src/**`, `*.cs`) | 🌐 | 11 |
| Histórico | Histórico local por arquivo (Timeline) com comparar e restaurar | 🌐 | 12 |
| Terminal | Vigia da pasta pelo Companion, terminal livre (git, npm, mkdir…), revelar no Explorador do Windows, abrir terminal externo | 🔌 | 13 |
| Git | Git sobre a pasta local (`.git` real): log com gráfico, blame, stash, merge e conflitos | 🔌 | 14 |
| Depuração | Depurador C# (netcoredbg/DAP), `launch.json`, `tasks.json` | 🔌 | 15 |
| Linguagem | IntelliSense C# completo (Roslyn), CodeLens, dicas inline, refatorações, Ctrl+. | 🔌 | 16 |
| Ambiente | Várias pastas num projeto, perfil sincronizado, Live Share P2P, notebooks | 🌐 | depois |

## Fases seguintes para uso profissional

1. **Motor de extensões web** (`monaco-vscode-api` + Open VSX): Prettier,
   Error Lens, Code Spell Checker e GitLens de verdade, com
   instalar/desativar/remover e confirmação por publicador.
2. **Linguagens completas em WASM**: Roslyn (C#) e Pyright (Python) sob
   demanda, com cache no aparelho.
3. **Companion (SDK da máquina)**: programinha local opcional, só em
   localhost com pareamento — build/run/test/watch .NET com logs em
   streaming e erros MSBuild clicáveis, depois terminal real, depuração
   netcoredbg/DAP e IntelliSense C# via servidor de linguagem local.
   Desenho completo em [COMPANION.md](COMPANION.md) (não implementado).
4. **Perfil sincronizado**: login Google opcional (Supabase) levando tema,
   configurações, atalhos personalizados, snippets, modelos e lista de
   plugins entre aparelhos.
5. **Programar junto (P2P)**: salas com o motor-salas-p2p, sem servidor.
