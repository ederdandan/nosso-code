// Nosso Code Companion: ponte local entre o Nosso Code (navegador) e o .NET da máquina.
// Regras: só 127.0.0.1, token de pareamento em toda chamada, só pastas autorizadas,
// só comandos `dotnet` de uma lista conhecida, log local de tudo que executou.
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using NossoCode.Companion;

try { Console.OutputEncoding = Encoding.UTF8; Console.InputEncoding = Encoding.UTF8; } catch { }

var opcoes = Opcoes.Ler(args);
if (opcoes.Erro is not null) { Console.Error.WriteLine(opcoes.Erro); Console.Error.WriteLine("Ajuda: nosso-code-companion --ajuda"); return 1; }
if (opcoes.Ajuda) { Console.WriteLine(Opcoes.TextoDeAjuda); return 0; }
if (opcoes.MostrarVersao) { Console.WriteLine(Servidor.Versao); return 0; }

var dados = new Dados(opcoes.Dados ?? Dados.PastaPadrao());
switch (opcoes.Subcomando)
{
    case "revoke":
        var n = dados.RevogarTudo();
        dados.Log($"REVOGAR {n} pareamento(s) apagado(s) pelo terminal");
        Console.WriteLine(n == 0 ? "Não havia nenhum navegador pareado." : $"Pronto: apaguei {n} pareamento(s). Cada navegador vai precisar parear de novo.");
        return 0;
    case "iniciar-com-o-computador":
        try { Console.WriteLine(Sistema.IniciarComOComputador(opcoes.Ligar)); return 0; }
        catch (Exception e) { Console.Error.WriteLine("Não consegui: " + e.Message); return 1; }
}
foreach (var p in opcoes.Pastas)
{
    if (!Directory.Exists(p)) { Console.Error.WriteLine($"A pasta não existe: {p}"); return 1; }
    dados.AutorizarPasta(p);
    dados.Log($"PASTA autorizada pelo terminal: {GuardaDePasta.Normalizar(p)}");
}
return await Servidor.Rodar(opcoes, dados);

sealed class Opcoes
{
    public int Porta { get; set; } = Servidor.PortaPadrao;
    public string? Dados { get; set; }
    public List<string> Origens { get; } = [];
    public List<string> Pastas { get; } = [];
    public string? Subcomando { get; set; }
    public bool Ligar { get; set; } = true;
    public bool Ajuda { get; set; }
    public bool MostrarVersao { get; set; }
    public string? Erro { get; set; }

    public const string TextoDeAjuda = """
        Nosso Code Companion: roda o .NET da sua máquina para o Nosso Code.

        Uso:
          nosso-code-companion                       liga e fica esperando o Nosso Code
          nosso-code-companion --pasta "C:\projetos" já autoriza uma pasta
          nosso-code-companion --porta 47822         usa outra porta (se a 47821 estiver ocupada)
          nosso-code-companion revoke                apaga todos os pareamentos (navegadores)
          nosso-code-companion iniciar-com-o-computador ligar|desligar
          nosso-code-companion --versao

        Segurança: só escuta em 127.0.0.1 (nada fica exposto na rede), cada
        navegador pareia uma vez (você confirma aqui no terminal), só trabalha
        nas pastas autorizadas e só roda comandos dotnet conhecidos
        (build, run, test, new, sln, add). Também repassa as requisições do
        painel Requisições do Nosso Code para a sua API (sem precisar de CORS).
        Tudo fica registrado no companion.log.
        """;

    public static Opcoes Ler(string[] args)
    {
        var o = new Opcoes();
        for (var i = 0; i < args.Length; i++)
        {
            string? Valor() => i + 1 < args.Length ? args[++i] : null;
            switch (args[i])
            {
                case "--porta":
                    if (!int.TryParse(Valor(), out var porta) || porta is < 1024 or > 65535) o.Erro = "Porta inválida (use um número entre 1024 e 65535).";
                    else o.Porta = porta;
                    break;
                case "--dados": o.Dados = Valor(); break;
                case "--origem": if (Valor() is { } v) o.Origens.Add(v); break;
                case "--pasta": if (Valor() is { } pa) o.Pastas.Add(pa); break;
                case "--ajuda" or "--help" or "-h" or "ajuda": o.Ajuda = true; break;
                case "--versao" or "--version": o.MostrarVersao = true; break;
                case "revoke" or "revogar": o.Subcomando = "revoke"; break;
                case "iniciar-com-o-computador":
                    o.Subcomando = "iniciar-com-o-computador";
                    var acao = Valor();
                    if (acao is not ("ligar" or "desligar")) o.Erro = "Use: nosso-code-companion iniciar-com-o-computador ligar (ou desligar)";
                    o.Ligar = acao == "ligar";
                    break;
                default: o.Erro = $"Não entendi: {args[i]}"; break;
            }
        }
        return o;
    }
}

static partial class Servidor
{
    public const string Versao = "0.2.0";
    public const int Protocolo = 1;
    public const int PortaPadrao = 47821;

    static readonly JsonSerializerOptions JsonEventos = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    internal record PedidoPareamento(string? Navegador);
    internal record PedidoConferir(string? Nome, string[]? Arquivos);
    internal record ArquivoEnviado(string Caminho, string Base64);
    internal record PedidoSincronizar(string? Nome, ArquivoEnviado[]? Arquivos);
    internal record PedidoExecutar(string? Raiz, string? Verbo, string[]? Argumentos, string[]? ArgsPrograma, Dictionary<string, string>? Ambiente);
    internal record PedidoEntrada(string? Texto, bool Fechar);
    internal record PedidoRaiz(string? Raiz);
    internal record PedidoResultados(string? Raiz, string? Pasta);

    public static async Task<int> Rodar(Opcoes opcoes, Dados dados)
    {
        var origens = new Origens(opcoes.Porta, opcoes.Origens);
        dadosAtuais = dados;
        var pedidos = new PedidosDePareamento(dados);
        var processos = new Processos();
        var (dotnetVersao, sdks) = Sistema.DotnetInfo();
        var seletor = new SemaphoreSlim(1, 1);
        using var http = Repasse.NovoCliente();

        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders();
        // Só 127.0.0.1: nunca 0.0.0.0, nunca a rede.
        builder.WebHost.UseUrls($"http://127.0.0.1:{opcoes.Porta}");
        builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = 100 * 1024 * 1024);
        var app = builder.Build();

        string? TokenDe(HttpContext ctx)
        {
            var h = ctx.Request.Headers.Authorization.ToString();
            return h.StartsWith("Bearer ", StringComparison.Ordinal) ? h[7..].Trim() : null;
        }

        app.Use(async (ctx, next) =>
        {
            var req = ctx.Request;
            if (!origens.HostPermitido(req.Host.Value))
            {
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                await ctx.Response.WriteAsync("endereço não autorizado");
                return;
            }
            var origem = req.Headers.Origin.ToString();
            var permitida = origens.Permitida(origem);
            if (origem != "" && !permitida)
            {
                Console.WriteLine($"{DateTime.Now:HH:mm:ss} recusei uma chamada de {origem} (origem desconhecida)");
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                await ctx.Response.WriteAsync("origem não autorizada");
                return;
            }
            if (permitida)
            {
                ctx.Response.Headers.AccessControlAllowOrigin = origem;
                ctx.Response.Headers.Vary = "Origin";
            }
            if (HttpMethods.IsOptions(req.Method) && req.Headers.ContainsKey("Access-Control-Request-Method"))
            {
                ctx.Response.Headers.AccessControlAllowMethods = "GET, POST, DELETE";
                ctx.Response.Headers.AccessControlAllowHeaders = "Authorization, Content-Type";
                ctx.Response.Headers.AccessControlMaxAge = "600";
                // Private Network Access (Chrome antigo) e Local Network Access (Chrome novo)
                if (req.Headers["Access-Control-Request-Private-Network"] == "true") ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
                if (req.Headers["Access-Control-Request-Local-Network"] == "true") ctx.Response.Headers["Access-Control-Allow-Local-Network"] = "true";
                ctx.Response.StatusCode = StatusCodes.Status204NoContent;
                return;
            }
            var livre = req.Path == "/ping" || req.Path.StartsWithSegments("/parear") && !HttpMethods.IsDelete(req.Method);
            if (!livre && !dados.TokenValido(TokenDe(ctx)))
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await ctx.Response.WriteAsJsonAsync(new { erro = "sem pareamento: pareie este navegador primeiro" });
                return;
            }
            await next();
        });

        app.MapGet("/ping", (HttpContext ctx) =>
        {
            var pareado = dados.TokenValido(TokenDe(ctx));
            if (!pareado) return Results.Json(new { app = "nosso-code-companion", versao = Versao, protocolo = Protocolo, pareado });
            return Results.Json(new
            {
                app = "nosso-code-companion", versao = Versao, protocolo = Protocolo, pareado,
                dotnet = dotnetVersao, sdks, sistema = Environment.OSVersion.Platform.ToString(),
                pastaDeTrabalho = dados.Projetos, pastas = dados.Pastas(),
            });
        });

        app.MapPost("/parear", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<PedidoPareamento>(ctx);
            var origem = ctx.Request.Headers.Origin.ToString();
            if (origem == "") origem = "(sem origem: programa local)";
            var (p, erro) = pedidos.Criar(origem, corpo?.Navegador ?? "navegador");
            if (p is null) return Results.Json(new { erro }, statusCode: StatusCodes.Status409Conflict);
            return Results.Json(new { id = p.Id, codigo = p.Codigo, validadeSegundos = (int)PedidosDePareamento.Validade.TotalSeconds });
        });

        app.MapGet("/parear/{id}", (string id, HttpContext ctx) =>
        {
            var origem = ctx.Request.Headers.Origin.ToString();
            if (origem == "") origem = "(sem origem: programa local)";
            var (situacao, token) = pedidos.Consultar(id, origem);
            if (situacao == "aprovado") Console.WriteLine("✓ Pareado. O Nosso Code já pode usar o .NET desta máquina.");
            return Results.Json(new { situacao, token });
        });

        app.MapDelete("/parear", (HttpContext ctx) =>
        {
            dados.RemoverToken(TokenDe(ctx)!);
            dados.Log("DESPAREAR pelo site");
            Console.WriteLine("Um navegador se desconectou (pareamento apagado).");
            return Results.Json(new { ok = true });
        });

        app.MapPost("/pasta/escolher", async (HttpContext ctx) =>
        {
            if (!await seletor.WaitAsync(0)) return Results.Json(new { erro = "o seletor de pastas já está aberto" }, statusCode: 409);
            try
            {
                Console.WriteLine("O Nosso Code pediu uma pasta: abri o seletor de pastas (pode estar atrás do navegador).");
                var caminho = await Sistema.EscolherPasta(ctx.RequestAborted);
                if (caminho is null) return Results.Json(new { cancelado = true });
                dados.AutorizarPasta(caminho);
                dados.Log($"PASTA autorizada pelo seletor: {caminho}");
                Console.WriteLine($"✓ Pasta autorizada: {caminho}");
                return Results.Json(new { caminho });
            }
            catch (Exception e) { return Results.Json(new { erro = e.Message }, statusCode: 501); }
            finally { seletor.Release(); }
        });

        app.MapPost("/pasta/conferir", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<PedidoConferir>(ctx);
            var arquivos = (corpo?.Arquivos ?? []).Take(5000).ToArray();
            if (arquivos.Length == 0) return Results.Json(new { erro = "mande a lista de arquivos" }, statusCode: 400);
            var melhor = ConferirPastas(dados.Pastas(), corpo!.Nome ?? "", arquivos);
            if (melhor is null) return Results.Json(new { encontrada = false, total = arquivos.Length });
            var (caminho, ok, faltando) = melhor.Value;
            var encontrada = ok >= Math.Max(1, (int)Math.Ceiling(arquivos.Length * 0.9));
            return Results.Json(new { encontrada, caminho = encontrada ? caminho : null, conferidos = ok, total = arquivos.Length, faltando = faltando.Take(5) });
        });

        app.MapPost("/projetos/sincronizar", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<PedidoSincronizar>(ctx);
            if (corpo?.Arquivos is null || corpo.Arquivos.Length > 3000) return Results.Json(new { erro = "lista de arquivos ausente ou grande demais" }, statusCode: 400);
            var pasta = Path.Combine(dados.Projetos, GuardaDePasta.NomeDePasta(corpo.Nome ?? ""));
            try
            {
                var r = Sincronizar(pasta, corpo.Arquivos);
                if (r.erro is not null) return Results.Json(new { erro = r.erro }, statusCode: 400);
                return Results.Json(new { caminho = pasta, gravados = r.gravados, iguais = r.iguais, apagados = r.apagados });
            }
            catch (Exception e) { return Results.Json(new { erro = "não consegui gravar: " + e.Message }, statusCode: 500); }
        });

        app.MapPost("/executar", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<PedidoExecutar>(ctx);
            var raiz = corpo?.Raiz is { } rz && Path.IsPathRooted(rz) ? GuardaDePasta.Normalizar(rz) : null;
            if (raiz is null || !dados.RaizAutorizada(raiz))
            {
                dados.Log($"RECUSADO pasta não autorizada: {corpo?.Raiz}");
                ctx.Response.StatusCode = 403;
                await ctx.Response.WriteAsJsonAsync(new { erro = "pasta não autorizada: escolha a pasta no Nosso Code primeiro" });
                return;
            }
            var cmd = Comandos.Montar(raiz, corpo!.Verbo, corpo.Argumentos, corpo.ArgsPrograma);
            var erroAmb = Comandos.ConferirAmbiente(corpo.Ambiente);
            if (!cmd.Ok || erroAmb is not null)
            {
                dados.Log($"RECUSADO {corpo.Verbo} {string.Join(' ', corpo.Argumentos ?? [])}: {cmd.Erro ?? erroAmb}");
                Console.WriteLine($"{DateTime.Now:HH:mm:ss} recusei um comando: {cmd.Erro ?? erroAmb}");
                ctx.Response.StatusCode = 400;
                await ctx.Response.WriteAsJsonAsync(new { erro = cmd.Erro ?? erroAmb });
                return;
            }
            var (id, exec) = processos.Iniciar(raiz, cmd.Argumentos!, corpo.Ambiente);
            Console.WriteLine($"{DateTime.Now:HH:mm:ss} ▶ {cmd.Texto}   (em {raiz})");
            dados.Log($"EXECUTAR {cmd.Texto} pasta={raiz} origem={ctx.Request.Headers.Origin}");

            ctx.Response.ContentType = "application/x-ndjson; charset=utf-8";
            ctx.Response.Headers.CacheControl = "no-store";
            ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
            async Task Enviar(Evento ev)
            {
                await ctx.Response.WriteAsync(JsonSerializer.Serialize(ev, JsonEventos) + "\n");
                await ctx.Response.Body.FlushAsync();
            }
            try
            {
                await Enviar(new Evento("inicio", Id: id, Comando: cmd.Texto, Raiz: raiz));
                await foreach (var ev in exec.Eventos.Reader.ReadAllAsync(ctx.RequestAborted))
                {
                    await Enviar(ev);
                    if (ev.Tipo == "fim")
                    {
                        Console.WriteLine($"{DateTime.Now:HH:mm:ss} ■ terminou com código {ev.Codigo} ({cmd.Texto})");
                        dados.Log($"FIM codigo={ev.Codigo} ms={ev.Ms} {cmd.Texto}");
                    }
                }
            }
            catch (OperationCanceledException)
            {
                // o site fechou a conexão (aba fechada, Parar, recarregou): não deixar processo órfão
                exec.Parar();
                dados.Log($"PARADO (conexão fechada) {cmd.Texto}");
            }
        });

        // Fase 5: repasse de requisições (painel Requisições e arquivos .http)
        app.MapPost("/http", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<Repasse.Pedido>(ctx);
            var erro = Repasse.Conferir(corpo, out var uri);
            if (erro is not null) return Results.Json(new { erro }, statusCode: 400);
            var metodo = (corpo!.Metodo ?? "GET").ToUpperInvariant();
            var (resp, falha) = await Repasse.Enviar(http, corpo, uri!, ctx.RequestAborted);
            Console.WriteLine($"{DateTime.Now:HH:mm:ss} ⇄ {metodo} {uri} → {(resp is null ? "falhou" : resp.Status.ToString())}");
            dados.Log($"HTTP {metodo} {uri} {(resp is null ? "erro: " + falha : resp.Status + " ms=" + resp.Ms)}");
            if (resp is null) return Results.Json(new { erro = falha }, statusCode: 502);
            return Results.Json(resp, JsonEventos);
        });

        // Fase 6: lê o relatório TRX do "dotnet test" e apaga a pasta temporária
        app.MapPost("/testes/resultados", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<PedidoResultados>(ctx);
            var raiz = RaizPedida(corpo?.Raiz);
            if (raiz is null) return Results.Json(new { erro = "pasta não autorizada" }, statusCode: 403);
            var rel = (corpo!.Pasta ?? "").Replace('\\', '/');
            if (!PastaDeResultados().IsMatch(rel)) return Results.Json(new { erro = "pasta de resultados inválida" }, statusCode: 400);
            var pasta = GuardaDePasta.Resolver(raiz, rel);
            if (pasta is null) return Results.Json(new { erro = "pasta de resultados inválida" }, statusCode: 400);
            if (!Directory.Exists(pasta)) return Results.Json(new { testes = Array.Empty<ResultadoDeTeste>(), arquivos = 0 });
            var testes = new List<ResultadoDeTeste>();
            var arquivos = 0; var erros = new List<string>();
            foreach (var trx in Directory.EnumerateFiles(pasta, "*.trx", SearchOption.AllDirectories).Take(50))
            {
                try { testes.AddRange(Trx.Ler(await File.ReadAllTextAsync(trx))); arquivos++; }
                catch (Exception e) { erros.Add(Path.GetFileName(trx) + ": " + e.Message); }
            }
            try { Directory.Delete(pasta, true); } catch { /* fica para a próxima */ }
            try { var tr = Path.GetDirectoryName(pasta)!; if (!Directory.EnumerateFileSystemEntries(tr).Any()) Directory.Delete(tr); } catch { }
            return Results.Json(new { testes, arquivos, erros }, JsonEventos);
        });

        // Fase 7: depois de "dotnet new/sln/add", o site relê o que mudou no disco
        app.MapPost("/projetos/ler", async (HttpContext ctx) =>
        {
            var corpo = await LerJson<PedidoRaiz>(ctx);
            var raiz = RaizPedida(corpo?.Raiz);
            if (raiz is null) return Results.Json(new { erro = "pasta não autorizada" }, statusCode: 403);
            var (lido, todos) = LerProjeto(raiz);
            // pasta de trabalho (projeto do aparelho): o que o "dotnet new" criou agora é do site.
            // Assim, se a pessoa apagar no site, a próxima cópia apaga aqui também.
            if (GuardaDePasta.Dentro(dados.Projetos, raiz))
                try { File.WriteAllText(Path.Combine(raiz, Manifesto), JsonSerializer.Serialize(todos.Order().ToArray())); } catch { }
            return Results.Json(lido, JsonEventos);
        });

        app.MapPost("/processos/{id}/entrada", async (string id, HttpContext ctx) =>
        {
            var exec = processos.Buscar(id);
            if (exec is null) return Results.Json(new { erro = "esse processo já terminou" }, statusCode: 404);
            var corpo = await LerJson<PedidoEntrada>(ctx);
            try
            {
                if (corpo?.Texto is { } t) { await exec.Processo.StandardInput.WriteAsync(t); await exec.Processo.StandardInput.FlushAsync(); }
                if (corpo?.Fechar == true) exec.Processo.StandardInput.Close();
            }
            catch (Exception e) { return Results.Json(new { erro = "não consegui enviar: " + e.Message }, statusCode: 409); }
            return Results.Json(new { ok = true });
        });

        app.MapPost("/processos/{id}/parar", (string id) =>
        {
            var exec = processos.Buscar(id);
            if (exec is null) return Results.Json(new { erro = "esse processo já terminou" }, statusCode: 404);
            exec.Parar();
            dados.Log($"PARAR pedido pelo site id={id}");
            return Results.Json(new { ok = true });
        });

        pedidos.NovoPedido += p =>
        {
            Console.WriteLine();
            Console.WriteLine("──────────────────────────────────────────────");
            Console.WriteLine($" Pedido de pareamento de {p.Origem}");
            Console.WriteLine($" Navegador: {p.Navegador}");
            Console.WriteLine($" Código de conferência: {p.Codigo}   (deve ser o mesmo que aparece no Nosso Code)");
            Console.WriteLine(" Permitir o Nosso Code neste navegador? (s/n)");
            Console.WriteLine("──────────────────────────────────────────────");
        };
        var leitor = new Thread(() =>
        {
            while (Console.In.ReadLine() is { } linha)
            {
                var r = linha.Trim().ToLowerInvariant();
                if (r is "s" or "sim" or "y" or "n" or "nao" or "não" or "no")
                {
                    var sim = r is "s" or "sim" or "y";
                    if (pedidos.Responder(sim)) Console.WriteLine(sim ? "✓ Permitido. Volte ao Nosso Code." : "✗ Recusado. Nada foi liberado.");
                    else Console.WriteLine("Não há pedido de pareamento esperando resposta.");
                }
                else if (r.Length > 0) Console.WriteLine("Aqui só respondo s ou n aos pedidos de pareamento. Para encerrar: Ctrl+C.");
            }
        }) { IsBackground = true, Name = "terminal" };

        app.Lifetime.ApplicationStarted.Register(() =>
        {
            Console.WriteLine($"Nosso Code Companion {Versao}");
            Console.WriteLine($"Escutando só em http://127.0.0.1:{opcoes.Porta} (nada fica exposto na rede)");
            Console.WriteLine($".NET da máquina: {dotnetVersao ?? "NÃO ENCONTRADO (instale o .NET SDK)"}");
            Console.WriteLine($"Navegadores pareados: {dados.Estado.Pareamentos.Count} · pastas autorizadas: {dados.Pastas().Count}");
            Console.WriteLine($"Dados e log: {dados.Pasta}");
            Console.WriteLine("Deixe esta janela aberta enquanto usa o Nosso Code. Para encerrar: Ctrl+C.");
            dados.Log($"LIGADO versao={Versao} porta={opcoes.Porta} dotnet={dotnetVersao}");
            leitor.Start();
        });
        app.Lifetime.ApplicationStopping.Register(processos.PararTodos);

        try { await app.RunAsync(); return 0; }
        catch (IOException e) when (e.Message.Contains("address already in use", StringComparison.OrdinalIgnoreCase) || e.InnerException is System.Net.Sockets.SocketException)
        {
            Console.Error.WriteLine($"A porta {opcoes.Porta} já está em uso. Talvez o Companion já esteja aberto em outra janela.");
            Console.Error.WriteLine($"Para usar outra porta: nosso-code-companion --porta {opcoes.Porta + 1}   (e informe a mesma porta no Nosso Code)");
            return 2;
        }
    }

    static Dados? dadosAtuais;
    /// <summary>Raiz absoluta e autorizada, ou null.</summary>
    static string? RaizPedida(string? raiz)
    {
        if (raiz is null || !Path.IsPathRooted(raiz)) return null;
        var r = GuardaDePasta.Normalizar(raiz);
        return dadosAtuais!.RaizAutorizada(r) ? r : null;
    }

    [System.Text.RegularExpressions.GeneratedRegex(@"^TestResults/nc-[A-Za-z0-9_-]{1,40}$")]
    private static partial System.Text.RegularExpressions.Regex PastaDeResultados();

    public const int LerMaxArquivos = 3000, LerMaxBytes = 1024 * 1024;

    /// <summary>
    /// Arquivos do projeto (sem bin/, obj/, .git/, TestResults/...): conteúdo dos
    /// pequenos e a lista de todos, para o site saber o que sumiu.
    /// </summary>
    internal static (object lido, List<string> todos) LerProjeto(string raiz)
    {
        var arquivos = new List<object>();
        var todos = new List<string>();
        var cortado = false;
        void Andar(string pasta, int nivel)
        {
            if (nivel > 10) return;
            IEnumerable<string> itens;
            try { itens = Directory.EnumerateFiles(pasta); } catch { return; }
            foreach (var f in itens)
            {
                if (todos.Count >= LerMaxArquivos) { cortado = true; return; }
                var rel = Path.GetRelativePath(raiz, f).Replace('\\', '/');
                if (rel == Manifesto) continue;
                todos.Add(rel);
                try
                {
                    var info = new FileInfo(f);
                    if (info.Length <= LerMaxBytes) arquivos.Add(new { caminho = rel, base64 = Convert.ToBase64String(File.ReadAllBytes(f)) });
                }
                catch { }
            }
            try
            {
                foreach (var d in Directory.EnumerateDirectories(pasta))
                {
                    var n = Path.GetFileName(d);
                    if (PastasIgnoradas.Contains(n) || n.Equals("TestResults", StringComparison.OrdinalIgnoreCase)) continue;
                    if ((File.GetAttributes(d) & FileAttributes.ReparsePoint) != 0) continue; // atalhos para fora ficam de fora
                    Andar(d, nivel + 1);
                }
            }
            catch { }
        }
        Andar(raiz, 0);
        return (new { arquivos, todos, cortado }, todos);
    }

    static async Task<T?> LerJson<T>(HttpContext ctx) where T : class
    {
        try { return await ctx.Request.ReadFromJsonAsync<T>(); }
        catch { return null; }
    }

    static readonly HashSet<string> PastasIgnoradas = new(StringComparer.OrdinalIgnoreCase) { "bin", "obj", "node_modules", ".git", ".vs", ".idea" };

    /// <summary>
    /// Procura, entre as pastas autorizadas (e subpastas com o mesmo nome do
    /// projeto, até 3 níveis), a que tem os mesmos arquivos que o navegador abriu.
    /// </summary>
    internal static (string caminho, int ok, List<string> faltando)? ConferirPastas(IEnumerable<string> autorizadas, string nome, string[] arquivos)
    {
        var candidatas = new List<string>();
        foreach (var a in autorizadas.Where(Directory.Exists))
        {
            candidatas.Add(a);
            if (nome.Length > 0) Procurar(a, nome, 0, candidatas);
        }
        (string caminho, int ok, List<string> faltando)? melhor = null;
        foreach (var c in candidatas.Distinct())
        {
            var faltando = new List<string>();
            var ok = 0;
            foreach (var arq in arquivos)
            {
                var completo = GuardaDePasta.Resolver(c, arq);
                if (completo is not null && File.Exists(completo)) ok++; else faltando.Add(arq);
            }
            if (melhor is null || ok > melhor.Value.ok) melhor = (c, ok, faltando);
        }
        return melhor;
    }

    static void Procurar(string pasta, string nome, int nivel, List<string> achadas)
    {
        if (nivel >= 3) return;
        IEnumerable<string> subs;
        try { subs = Directory.EnumerateDirectories(pasta); } catch { return; }
        foreach (var s in subs)
        {
            var n = Path.GetFileName(s);
            if (PastasIgnoradas.Contains(n)) continue;
            if (string.Equals(n, nome, StringComparison.OrdinalIgnoreCase)) achadas.Add(s);
            Procurar(s, nome, nivel + 1, achadas);
        }
    }

    const string Manifesto = ".nosso-code-arquivos.json";

    /// <summary>
    /// Copia o projeto do navegador para a pasta de trabalho. Só regrava o que
    /// mudou (para o build incremental continuar rápido) e apaga só o que ele
    /// mesmo tinha copiado antes (bin/ e obj/ ficam).
    /// </summary>
    internal static (string? erro, int gravados, int iguais, int apagados) Sincronizar(string pasta, ArquivoEnviado[] arquivos)
    {
        Directory.CreateDirectory(pasta);
        var destinos = new List<(string rel, string completo, byte[] bytes)>();
        foreach (var a in arquivos)
        {
            var completo = GuardaDePasta.Resolver(pasta, a.Caminho ?? "");
            if (completo is null || a.Caminho!.Replace('\\', '/') == Manifesto) return ($"caminho inválido: {a.Caminho}", 0, 0, 0);
            byte[] bytes;
            try { bytes = Convert.FromBase64String(a.Base64 ?? ""); } catch { return ($"conteúdo inválido em {a.Caminho}", 0, 0, 0); }
            destinos.Add((a.Caminho.Replace('\\', '/'), completo, bytes));
        }
        int gravados = 0, iguais = 0, apagados = 0;
        foreach (var (_, completo, bytes) in destinos)
        {
            if (File.Exists(completo) && File.ReadAllBytes(completo).AsSpan().SequenceEqual(bytes)) { iguais++; continue; }
            Directory.CreateDirectory(Path.GetDirectoryName(completo)!);
            File.WriteAllBytes(completo, bytes);
            gravados++;
        }
        var manifesto = Path.Combine(pasta, Manifesto);
        var novos = destinos.Select(d => d.rel).ToHashSet(StringComparer.Ordinal);
        if (File.Exists(manifesto))
        {
            string[] antigos;
            try { antigos = JsonSerializer.Deserialize<string[]>(File.ReadAllText(manifesto)) ?? []; } catch { antigos = []; }
            foreach (var rel in antigos.Where(r => !novos.Contains(r)))
            {
                var completo = GuardaDePasta.Resolver(pasta, rel);
                if (completo is not null && File.Exists(completo)) { File.Delete(completo); apagados++; }
            }
        }
        File.WriteAllText(manifesto, JsonSerializer.Serialize(novos.Order().ToArray()));
        return (null, gravados, iguais, apagados);
    }
}
