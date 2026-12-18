# Nosso Code

*O código é nosso.*

Editor de código no navegador, da família Nosso PDF / Nossa Arte: motor
[Monaco](https://microsoft.github.io/monaco-editor/) (o mesmo do VS Code) com
casca própria — pasta local do PC, modelos de projeto, temas, modo simples
guiado e português. Ferramenta pessoal: ter o próprio editor onde estiver,
sem login obrigatório e sem depender de ferramenta alheia.

## Estado atual

**Simulador v0.1** (`nosso-code-simulador.html`, arquivo único) para validação
antes de virar PWA. Nesta versão o Monaco vem da internet (CDN); na versão
PWA ele será embutido e funcionará offline.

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

Testes: `tests/run-tests.js` (Chromium headless, desktop e celular).

## Roteiro

Ver [docs/ROADMAP.md](docs/ROADMAP.md): plugins do VS Code via Open VSX,
login Google opcional para sincronizar o perfil e integração com Git
(commit/push de dentro do editor).

## Licença

Código próprio sob licença proprietária (ver [LICENSE](LICENSE)). Componentes
de terceiros mantêm suas licenças — o Monaco é MIT, da Microsoft.
