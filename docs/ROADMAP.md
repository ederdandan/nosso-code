# Nosso Code — roteiro e decisões

Decisões de 18/12/2026 (Eder):

- **Monaco + casca própria**, não fork do VS Code: motor confiável da
  comunidade, estrutura nossa (família Nosso PDF/Nossa Arte), ferramenta
  pessoal, custo zero, sem login obrigatório.
- Autocomplete: JS/TS/HTML/CSS/JSON nativo do Monaco; C# e Python leves
  primeiro; motores completos (Roslyn/Pyright em WebAssembly) como teste
  posterior, baixados sob demanda.

## v0.1 — simulador

Validar no aparelho: pasta real no PC (Chrome/Edge), autocomplete JS e C#,
modelos, prévia, temas, celular.

## v0.2 — Git local (implementado no simulador, 18/12/2026)

Painel 🌿 Git funcionando via API do GitHub direto do navegador, sem servidor
nosso e sem proxy: conectar com token fine-grained (sessão por padrão;
"lembrar neste aparelho" opcional; desconectar apaga), listar/buscar
repositórios, escolher branch, clonar (limites: 400 arquivos de texto,
512 KB/arquivo; binários/grandes ficam no repositório, com aviso), alterações
com diff somente leitura, commit seletivo + push pela Git Data API
(blobs → tree → commit → ref sem force), bloqueio quando o remoto avançou,
branch nova, pull request e atualizar (pull) sem sobrescrever alterações
locais. Snapshot base persistido no aparelho, sem token junto. Testes com mock
stateful da API em `tests/run-git-tests.js`; validação com token real é no
aparelho do Eder.

Limites: GitHub primeiro (GitLab/Bitbucket depois); pasta local continua
salvando arquivos reais e o commit completo é no modo repositório; login de um
clique (OAuth) exigiria Worker mínimo — por enquanto, token colado uma vez.

## v0.3 — PWA, plugins declarativos e pacote profissional (18/12/2026)

A partir do teste do Eder no PC (sem opção de instalar, sem aviso de
atualização, plugins não encontrados, sem ícone na aba) e do pedido de
"tudo que o VSCode tem" para uso profissional:

- **PWA instalável**: manifest, ícones próprios, favicon, service worker
  (shell + Monaco em cache runtime, HTML/version.json network-first),
  botão Instalar app e **banner de nova versão** (salva antes, um clique
  direto à última, "Depois" volta a avisar na próxima abertura).
- **Plugins**: painel visível (topo, trilho, Mais, tela inicial), busca no
  Open VSX com selo por tipo, instalar **temas/snippets/ícones** de verdade
  (download .vsix, descompactação no navegador, tema convertido para o
  Monaco, snippets no autocomplete, ícones no explorador), importar .vsix,
  ativar/desativar/remover, persistência. Plugin só-código é recusado com
  explicação. Lista de teste com estado honesto de cada um.
- **Profissional**: paleta de comandos, Ctrl+P fuzzy (com `#classe`,
  `@símbolo`, `:linha`), Problemas, Outline hierárquico de classes/métodos,
  breadcrumbs, voltar/avançar, F12 definição, Shift+F12 referências,
  F2 renomear, formatar, split editor, zen, configurações persistidas.
- **Atalhos**: perfis VS Code e Nosso Code, editor de atalhos com captura,
  conflito e restaurar; paleta mostra o atalho vigente.
- **Tema DOS Tela Verde**: fósforo verde sobre preto, cursor bloco, CRT
  opcional (scanlines, sem flicker, respeita prefers-reduced-motion).
- Matriz honesta de paridade em `docs/PARIDADE-VSCODE.md`.

## v0.3.1 — auditoria de UX aplicada (18/12/2026)

Auditoria crítica de 75 cenários (notas: iniciante 6,5; profissional 8,0;
pouca visão 5,5; celular 6,0) aplicada por inteiro a pedido do Eder:

- **Rede de segurança**: modelo/clone/abrir pasta/pull guardam cópia do
  projeto anterior (nome+data, últimas 3) com Restaurar visível em Arquivos
  e Desfazer no toast; excluir vai para lixeira persistente do projeto.
- **Instalar sempre visível** (sem prompt, abre instruções por navegador;
  instalado mostra estado), **reabrir direto no editor** restaurando
  arquivo/aba, primeira visita honesta sem "continuar/projeto guardado".
- **Celular com teclado**: modo teclado via visualViewport esconde
  topo/abas/breadcrumbs/status e maximiza o editor; alvos ≥44px; status em
  uma linha. **Trilho com rótulos** e **letras da interface P/M/G**.
- **Buscar e substituir** em todos os arquivos (contagem, confirmação,
  desfazer). **Erros em português** (dicionário de diagnósticos do Monaco,
  original como detalhe), erro da prévia com arquivo:linha clicável, commit
  sem mensagem desabilita o botão com dica, token apagado após 401 avisa.
- **Modo simples de verdade** (esconde Git/Plugins/Problemas/Outline/
  Ajustes do trilho, barra do celular, Mais e home; paleta mantém acesso;
  escolha lembrada) e glossário aplicado nos textos.
- Cosméticos: minimapa só em tela larga e arquivo com 50+ linhas, plural
  correto ("1 alteração"), "Salvo" em um lugar só, placeholder curto.
- Suspeitas verificadas: storage cheio agora avisa "NÃO salvou" sem fingir
  (teste com falha forçada); `../`/segmentos vazios/espaços recusados em
  `validPath`; Ctrl+S com preventDefault confirmado.
- Defeito novo achado no playtest: salvar ao sair do editor re-renderizava o
  painel Git e trocava o botão Desconectar no meio do clique (1º clique se
  perdia) — render "suave" não troca o DOM sob foco/dedo e HTML igual não
  re-renderiza.
- Bateria nova `tests/run-v031-tests.js` (48) + auditoria reexecutada
  (`tests/run-audit-v031.js`, 75 cenários adaptados).

## Companion — SDK da máquina (desenho, não implementado)

Pergunta do Eder: compilar/executar .NET com o SDK da máquina a partir do
Nosso Code. Navegador sozinho não executa processo; desenho completo em
[COMPANION.md](COMPANION.md): programinha local (dotnet tool/executável) só
em localhost, pareamento com código/token, pasta autorizada, confirmação
antes de executar, build/run/test/watch com logs em streaming, erros MSBuild
como Problemas clicáveis, parar processo, abrir URL do ASP.NET. Fases:
1) build/run/test, 2) terminal real, 3) depuração netcoredbg/DAP,
4) IntelliSense C# completo via servidor de linguagem local. Sem Companion,
Roslyn WASM limitado no navegador.

## Próxima — motor de extensões e linguagens completas

- Ligar `monaco-vscode-api` e instalar extensões **web** do **Open VSX**
  (nunca o Marketplace da Microsoft, proibido para não-oficiais): Prettier,
  Error Lens, Code Spell Checker, GitLens.
- Roslyn (C#) e Pyright (Python) em WebAssembly sob demanda.
- Terminal web + execução/depuração JS no navegador; tarefas e testes.
- Perfil exportável/importável em arquivo (tema, configurações, atalhos,
  snippets, modelos, lista de plugins) — base da sincronização.

## Login Google opcional (sincronização de perfil)

- Opcional, nunca obrigatório; sem logar, tudo funciona local.
- Sincroniza só o perfil (tema, configurações, snippets, modelos, lista de
  plugins para reinstalar), **não** o código do usuário.
- Caminho: login Google via Supabase (padrão já usado no Sagrada Família e
  no financeiro), um perfil por pessoa, cada um só vê o seu.
- Sair da conta limpa o perfil daquele navegador (PC emprestado).

## Git de dentro do editor (desenho original)

Meta: a pessoa conecta a conta dela (GitHub primeiro) e faz clone, commit e
push sem sair do Nosso Code, **com o app rodando só localmente** (navegador/
aparelho, sem servidor nosso no meio). Isso é viável: o navegador fala direto
com a API do GitHub usando o token da pessoa — listar repositórios, baixar a
árvore de arquivos (o "clone" na prática), editar, ver diff, criar commit de
vários arquivos e atualizar a branch (o "push" na prática), além de branch
nova e pull request. O `git clone` pelo protocolo puro esbarraria em CORS e
pediria um proxy; pela API, o resultado para a pessoa é o mesmo, sem proxy e
sem o token passar por terceiros. A única parte que não é 100% local é o
login de um clique (OAuth), que pede um Worker mínimo para o segredo; com
token colado uma vez, tudo o mais é local.

Caminhos, em ordem de simplicidade:

1. **API do GitHub com token do usuário** (fine-grained, guardado só no
   aparelho): abrir repo, ver alterações (diff), commit de vários arquivos
   e push via API, branch e pull request. Sem servidor nosso. É o caminho
   já mapeado no PrismCode, sempre com resumo/diff e confirmação antes de
   enviar.
2. **Login GitHub de verdade (OAuth)**: exige um Worker mínimo para guardar
   o segredo do OAuth — custo zero no plano gratuito, mas é uma peça a mais
   para manter. Só se o token se mostrar atrito real.
3. **Git completo no navegador** (isomorphic-git): clone/commit/push de
   verdade sobre a pasta local, incluindo histórico offline; esbarra em
   CORS do GitHub e pede um proxy. Avaliar depois, se a API não bastar.

Regras: token nunca sai do aparelho, nunca é compartilhado nem exportado no
perfil sincronizado; toda escrita remota mostra o que vai mudar e pede
confirmação; nada de force-push escondido.

## Depois

- Programar junto (P2P, reaproveitando o motor-salas-p2p).
- Monaco embutido no pacote (hoje CDN + cache do service worker).
