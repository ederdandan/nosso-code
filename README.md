# Nosso Code

*O código é nosso.*

Editor de código no navegador, da família Nosso PDF / Nossa Arte: motor
[Monaco](https://microsoft.github.io/monaco-editor/) (o mesmo do VS Code) com
casca própria — pasta local do PC, modelos de projeto, temas, modo simples
guiado e português. Ferramenta pessoal: ter o próprio editor onde estiver,
sem login obrigatório e sem depender de ferramenta alheia.

## Estado atual

**Simulador v0.2** (`nosso-code-simulador.html`, arquivo único) para validação
antes de virar PWA, no ar em
[ederdandan.github.io/nosso-code](https://ederdandan.github.io/nosso-code/).
Nesta versão o Monaco vem da internet (CDN); na versão PWA ele será embutido
e funcionará offline.

O que o simulador já faz:

- Tela inicial guiada: abrir pasta do PC, começar de um modelo ou continuar
- Workspace editável com explorador, abas, criar/renomear/excluir (com desfazer),
  salvar sempre no aparelho e restaurar ao reabrir
- Pasta local real no Chrome/Edge do PC (`showDirectoryPicker`), salvando de
  volta nos arquivos; no celular, workspace guardado no aparelho
- Autocomplete completo de JavaScript/TypeScript/HTML/CSS/JSON (Monaco) e
  autocomplete leve de C# e Python (APIs comuns, snippets e símbolos do
  workspace)
- Modelos de projeto (site, PWA, jogo no canvas, console C#) e meus modelos
- Prévia ao vivo com console capturado, busca em todos os arquivos, 7 temas
- **Git local (GitHub)**: conectar com token fine-grained (só neste aparelho),
  listar repositórios, clonar, ver alterações e diff, commit seletivo + push
  pela API do GitHub direto do navegador (sem servidor nosso, sem force),
  branch nova, pull request e atualizar (pull) sem sobrescrever nada

Testes: `tests/run-tests.js` (regressão) e `tests/run-git-tests.js` (Git com
mock stateful da API do GitHub), Chromium headless desktop e celular.

## Roteiro

Ver [docs/ROADMAP.md](docs/ROADMAP.md): Git local implementado na v0.2;
plugins do VS Code via Open VSX e login Google opcional são os próximos.

## Licença

Código próprio sob licença proprietária (ver [LICENSE](LICENSE)). Componentes
de terceiros mantêm suas licenças — o Monaco é MIT, da Microsoft.
