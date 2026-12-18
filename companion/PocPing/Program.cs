// Nosso Code Companion — prova de conceito (Fase 1).
// Objetivo: descobrir se a página HTTPS (github.io) e a PWA instalada
// conseguem chamar http://127.0.0.1:47821 no Chrome e no Edge.
// Não executa comando nenhum: só responde GET /ping.

Console.OutputEncoding = System.Text.Encoding.UTF8;

const string Versao = "0.0.1-poc";
const int PortaPadrao = 47821;

var porta = PortaPadrao;
var extras = new List<string>();
for (var i = 0; i < args.Length; i++)
{
    if (args[i] == "--porta" && i + 1 < args.Length && int.TryParse(args[i + 1], out var p)) { porta = p; i++; }
    else if (args[i] == "--origem" && i + 1 < args.Length) { extras.Add(args[i + 1].TrimEnd('/')); i++; }
}

var builder = WebApplication.CreateSlimBuilder();
builder.Logging.ClearProviders();
// Só 127.0.0.1: nunca 0.0.0.0, nunca a rede.
builder.WebHost.UseUrls($"http://127.0.0.1:{porta}");
var app = builder.Build();

// CORS feito à mão, para ficar claro o que é liberado:
// - a origem do Nosso Code publicado;
// - http://127.0.0.1:<qualquer porta> e http://localhost:<qualquer porta> (testes locais);
// - origens extras passadas com --origem (ex.: outro endereço de teste).
bool OrigemPermitida(string? origem)
{
    if (string.IsNullOrEmpty(origem)) return false;
    if (origem == "https://ederdandan.github.io") return true;
    if (extras.Contains(origem)) return true;
    if (Uri.TryCreate(origem, UriKind.Absolute, out var u) && u.Scheme == "http"
        && (u.Host == "127.0.0.1" || u.Host == "localhost") && u.AbsolutePath == "/")
        return true;
    return false;
}

app.Use(async (ctx, next) =>
{
    var req = ctx.Request;
    var origem = req.Headers.Origin.ToString();
    var pnaPedido = req.Headers["Access-Control-Request-Private-Network"].ToString() == "true";
    var lnaPedido = req.Headers["Access-Control-Request-Local-Network"].ToString() == "true";
    var permitida = OrigemPermitida(origem);
    var preflight = HttpMethods.IsOptions(req.Method) && req.Headers.ContainsKey("Access-Control-Request-Method");

    Console.WriteLine($"{DateTime.Now:HH:mm:ss} {req.Method} {req.Path} origem={(origem == "" ? "(nenhuma)" : origem)}"
        + (preflight ? " [preflight]" : "")
        + (pnaPedido ? " [pede rede privada]" : "")
        + (lnaPedido ? " [pede rede local]" : "")
        + (origem != "" && !permitida ? " → RECUSADA" : ""));

    if (origem != "" && !permitida)
    {
        // Sem cabeçalhos CORS: o navegador bloqueia a leitura da resposta.
        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
        await ctx.Response.WriteAsync("origem não autorizada");
        return;
    }
    if (permitida)
    {
        ctx.Response.Headers.AccessControlAllowOrigin = origem;
        ctx.Response.Headers.Vary = "Origin";
    }
    if (preflight)
    {
        ctx.Response.Headers.AccessControlAllowMethods = "GET";
        var pedidos = req.Headers.AccessControlRequestHeaders.ToString();
        if (pedidos != "") ctx.Response.Headers.AccessControlAllowHeaders = pedidos;
        ctx.Response.Headers.AccessControlMaxAge = "60";
        // Private Network Access (Chrome antigo) e Local Network Access (Chrome novo)
        if (pnaPedido) ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
        if (lnaPedido) ctx.Response.Headers["Access-Control-Allow-Local-Network"] = "true";
        ctx.Response.StatusCode = StatusCodes.Status204NoContent;
        return;
    }
    await next();
});

app.MapGet("/ping", () => Results.Json(new PingResposta("nosso-code-companion", Versao, true),
    PingJson.Default.PingResposta));

// Só avisa depois que a porta está de fato aberta.
app.Lifetime.ApplicationStarted.Register(() =>
{
    Console.WriteLine($"Nosso Code Companion (prova de conceito {Versao})");
    Console.WriteLine($"Escutando só em http://127.0.0.1:{porta}  —  teste: http://127.0.0.1:{porta}/ping");
    Console.WriteLine("Não executa nada: só responde /ping. Para encerrar: Ctrl+C.");
});
app.Run();

record PingResposta(string app, string versao, bool provaDeConceito);

[System.Text.Json.Serialization.JsonSerializable(typeof(PingResposta))]
partial class PingJson : System.Text.Json.Serialization.JsonSerializerContext { }
