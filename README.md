# Nosso Code

*O código é nosso.*

Editor de código no navegador, da família Nosso PDF / Nossa Arte: motor
[Monaco](https://microsoft.github.io/monaco-editor/) (o mesmo do VS Code) com
casca própria — pasta local do PC, modelos de projeto, temas, modo simples
guiado e português. Ferramenta pessoal: ter o próprio editor onde estiver,
sem login obrigatório e sem depender de ferramenta alheia.

**No ar:** [ederdandan.github.io/nosso-code](https://ederdandan.github.io/nosso-code/)
— instale como app pelo botão **Instalar app** (ou pelo ícone na barra de
endereço do Chrome/Edge) e use offline depois da primeira visita.

## Estado atual — v0.3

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
  snippets e ícones** (ex.: Dracula, Material Icon Theme), ou importe um
  arquivo `.vsix`. Plugins com código (Prettier, GitLens…) aguardam o motor
  de extensões web — próxima etapa, sem fingir.
- **Temas**: 8 da família, incluindo **DOS Tela Verde** (fósforo verde sobre
  preto, cursor bloco, efeito CRT opcional), mais temas de plugins.
- **Git local (GitHub)**: conectar com token fine-grained (só neste aparelho),
  clonar, diff, commit seletivo + push pela API do GitHub direto do
  navegador (sem servidor nosso, sem force), branch e pull request.
- Pasta local real no Chrome/Edge do PC, modelos de projeto e meus modelos,
  prévia ao vivo com console, autocomplete completo JS/TS/HTML/CSS/JSON e
  leve de C#/Python.

O que falta para paridade total com o VS Code — e o que é limite do navegador
sem servidor (terminal real, depurador nativo, extensões desktop, Remote) —
está mapeado com alternativas em
[docs/PARIDADE-VSCODE.md](docs/PARIDADE-VSCODE.md).

Testes (Chromium headless, desktop e celular):
`tests/run-tests.js`, `tests/run-git-tests.js` e
`tests/run-pwa-plugins-tests.js`.

## Roteiro

Ver [docs/ROADMAP.md](docs/ROADMAP.md). Próximas fases: motor de extensões
web, Roslyn/Pyright em WebAssembly, terminal web, perfil sincronizado com
login Google opcional e programar junto via P2P.

## Licença

Código próprio sob licença proprietária (ver [LICENSE](LICENSE)). Componentes
de terceiros mantêm suas licenças — o Monaco é MIT, da Microsoft.
