# Nosso Code

*O código é nosso.*

Editor de código no navegador, da família Nosso PDF / Nossa Arte: motor
[Monaco](https://microsoft.github.io/monaco-editor/) (o mesmo do VS Code) com
casca própria — pasta local do PC, modelos de projeto, temas, modo simples
guiado e português. Ferramenta pessoal: ter o próprio editor onde estiver,
sem login obrigatório e sem depender de ferramenta alheia.

**No ar:** [ederdandan.github.io/nosso-code](https://ederdandan.github.io/nosso-code/)
— instale como app pelo botão **⬇ Instalar app**, sempre visível no topo
(sem prompt do navegador, ele mostra o caminho), e use offline depois da
primeira visita. Recarregar volta direto ao código, onde você estava.

## Estado atual — v0.3.2 (auditoria técnica aplicada)

- **Modo pasta confiável**: grava *todos* os arquivos editados (antes, só o
  último ia para o disco), não sobrescreve arquivo que outro programa mudou
  (pergunta; a sua versão vai para a lixeira), avisa o que ficou de fora
  (limite de 400 arquivos, maiores que 512 KB) e oferece **reabrir a pasta**
  depois de recarregar.
- **Encoding preservado**: UTF-8 com/sem BOM e Windows-1252/Latin-1 são
  gravados de volta como vieram (na pasta e no commit). Nada de `a��o`.
- **Prévia fiel**: código com `$` (`` `R$${valor}` ``, `"$&"`) roda intacto,
  e todos os `.css`/`.js` locais referenciados pelo `index.html` entram, com
  erro apontando `arquivo:linha` certo.
- **Projeto no IndexedDB** (centenas de MB, migração automática do
  localStorage), cópia de segurança que nunca diz "guardado" sem guardar e
  "Desfazer troca" que volta para o projeto certo.
- Ctrl+S só diz "Salvo" depois de salvar; Esc/botão saem do modo zen; Git
  lista mais de 100 repositórios/branches; IntelliSense offline (worker na
  mesma origem); loader do Monaco com SRI.

### v0.3.1 (auditoria de UX)

- **Não perder trabalho**: trocar de modelo, baixar do GitHub ou abrir pasta
  guarda o projeto anterior como **cópia de segurança** (painel Arquivos 🛟,
  restaurar com um toque); arquivo excluído vai para a **lixeira do projeto**.
- **Modo simples** 🌱: esconde Git/Plugins/Problemas para quem está
  começando, escolha lembrada, editor completo a um toque (menu Mais, tela
  inicial ou paleta). Textos sem jargão: chave de acesso (token), ramificação
  (branch), salvar no GitHub (commit), ver diferenças (diff)…
- **Buscar e substituir** em todos os arquivos, com contagem, confirmação e
  desfazer. **Erros em português** no painel Problemas e erro da prévia com
  arquivo:linha clicável.
- **Celular**: modo teclado maximiza o editor, alvos de toque ≥44px, status
  em uma linha. **Trilho com rótulos** e **letras da interface** P/M/G.
- Primeira visita honesta ("Começar com o exemplo"), minimapa só em arquivo
  longo/tela larga, storage cheio avisa "NÃO salvou" em vez de fingir.

- **PWA instalável**: manifest, ícones próprios (</>), service worker com
  cache do app e do Monaco, favicon na aba, **aviso de nova versão** com
  atualizar em um clique direto à última (salvando o trabalho antes).
- **Profissional**: paleta de comandos (Ctrl+Shift+P), abertura rápida
  (Ctrl+P, com `#classe` no workspace inteiro e `@símbolo` no arquivo),
  painel Problemas, Outline de classes/métodos com breadcrumbs clicáveis,
  voltar/avançar (Alt+←/→), ir à definição (F12/Ctrl+clique), referências
  (Shift+F12), renomear símbolo (F2), formatar (Shift+Alt+F), split editor,
  modo zen e configurações persistidas.
- **Atalhos do seu jeito**: perfil **VS Code** ou **Nosso Code**, editor de
  atalhos com captura de combinação, detecção de conflito e restaurar
  padrões. A paleta mostra o atalho vigente de cada comando.
- **Plugins** (🔌): busca no **Open VSX** e instala de verdade **temas,
  atalhos de código prontos (snippets) e ícones** (ex.: Dracula, Material
  Icon Theme), ou importe um arquivo de plugin (`.vsix`). Plugins com código
  (Prettier, GitLens…) aguardam o motor de extensões web — próxima etapa,
  sem fingir.
- **Temas**: 8 da família, incluindo **DOS Tela Verde** (fósforo verde sobre
  preto, cursor bloco, efeito CRT opcional), mais temas de plugins.
- **Git local (GitHub)**: conectar com chave de acesso (token fine-grained,
  só neste aparelho), baixar o projeto (clonar), ver diferenças, salvar no
  GitHub (commit seletivo + push pela API, sem servidor nosso, sem force),
  ramificação (branch) e pedir revisão (pull request). Commit sem mensagem
  nem libera o botão; chave inválida avisa que foi apagada.
- Pasta local real no Chrome/Edge do PC, modelos de projeto e meus modelos,
  prévia ao vivo com console, autocomplete completo JS/TS/HTML/CSS/JSON e
  leve de C#/Python.

O que falta para paridade total com o VS Code — e o que é limite do navegador
sem servidor (terminal real, depurador nativo, extensões desktop, Remote) —
está mapeado com alternativas em
[docs/PARIDADE-VSCODE.md](docs/PARIDADE-VSCODE.md).

Testes (Chrome/Edge headless, desktop e celular) — `npm install` e
`npm test` (roda tudo; também no GitHub Actions a cada push/PR):
`tests/run-tests.js` (35), `tests/run-git-tests.js` (43),
`tests/run-pwa-plugins-tests.js` (72), `tests/run-v031-tests.js` (48),
`tests/run-v032-tests.js` (41, a auditoria técnica) e
`tests/run-audit-v031.js` (os 75 cenários da auditoria de UX). O Chrome é
achado sozinho (ou `CHROME_PATH`); o Monaco vem do `node_modules`.

Nova versão: `node tools/versao.js 0.3.3 "notas"` troca a versão no app, no
service worker, no `version.json` e no `package.json` de uma vez.

## Roteiro

Ver [docs/ROADMAP.md](docs/ROADMAP.md). Próximas fases: motor de extensões
web, Roslyn/Pyright em WebAssembly, perfil sincronizado com login Google
opcional, programar junto via P2P e o **Nosso Code Companion** — programinha
local opcional para compilar/executar/depurar com o SDK da máquina (ex.:
.NET), desenhado em [docs/COMPANION.md](docs/COMPANION.md) (não
implementado: navegador sozinho não executa processo).

## Licença

Código próprio sob licença proprietária (ver [LICENSE](LICENSE)). Componentes
de terceiros mantêm suas licenças — o Monaco é MIT, da Microsoft.
