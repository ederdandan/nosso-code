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

## Próxima — plugins do VS Code

- Ligar `monaco-vscode-api` e instalar extensões **web** do **Open VSX**
  (nunca o Marketplace da Microsoft, proibido para não-oficiais).
- Conjunto de teste (plugins mais usados): Prettier, Material Icon Theme,
  Error Lens, Code Spell Checker, GitLens e um tema popular
  (One Dark Pro/Dracula).
- Critérios: instalar de dentro do app, funcionar no workspace, desligar/
  remover em um toque, persistir ao reabrir, continuar leve no celular.
- Segurança: mostrar publicador, confirmar antes de instalar, nada escondido.
- Perfil exportável/importável em arquivo (tema, configurações, snippets,
  modelos, lista de plugins) — base da sincronização.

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

- PWA instalável e offline (Monaco embutido), aviso de atualização em um
  clique, versão visível — padrão da família.
- Roslyn (C#) e Pyright (Python) em WebAssembly sob demanda.
- Programar junto (P2P, reaproveitando o motor-salas-p2p).
