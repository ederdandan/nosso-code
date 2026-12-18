using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Text;

namespace NossoCode.Companion;

/// <summary>
/// Repasse de requisições HTTP (Fase 5): o Nosso Code pede, o Companion chama a
/// API e devolve a resposta. Assim a API da pessoa não precisa liberar CORS e
/// "localhost" funciona de dentro do site publicado.
/// </summary>
public static class Repasse
{
    public sealed record Pedido(string? Metodo, string? Url, string[][]? Cabecalhos, string? Corpo, int? TimeoutMs);

    public sealed record Resposta(int Status, string StatusTexto, List<string[]> Cabecalhos, string? Corpo, string? CorpoBase64,
        long Ms, long Tamanho, bool Cortado, string UrlFinal);

    public static readonly string[] Metodos = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
    public const int LimiteResposta = 10 * 1024 * 1024;
    public const int TimeoutPadraoMs = 30_000, TimeoutMaximoMs = 120_000;

    /// <summary>Cabeçalhos que o próprio HttpClient cuida (mandar à mão quebra a requisição).</summary>
    static readonly HashSet<string> CabecalhosIgnorados = new(StringComparer.OrdinalIgnoreCase)
        { "Host", "Content-Length", "Connection", "Transfer-Encoding", "Keep-Alive", "Upgrade", "Proxy-Connection", "TE", "Trailer" };

    public static bool Local(Uri u) => u.IsLoopback || u.Host is "localhost" or "0.0.0.0" or "[::]";

    /// <summary>Confere o pedido antes de chamar. Devolve o motivo da recusa ou null.</summary>
    public static string? Conferir(Pedido? p, out Uri? uri)
    {
        uri = null;
        if (p is null) return "pedido vazio";
        var metodo = (p.Metodo ?? "GET").ToUpperInvariant();
        if (!Metodos.Contains(metodo)) return $"método não suportado: {p.Metodo} (use {string.Join(", ", Metodos)})";
        if (string.IsNullOrWhiteSpace(p.Url) || p.Url.Length > 8000) return "endereço (URL) vazio ou longo demais";
        if (!Uri.TryCreate(p.Url.Trim(), UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https"))
            return $"endereço inválido: {p.Url} (precisa começar com http:// ou https://)";
        if ((p.Cabecalhos?.Length ?? 0) > 100) return "cabeçalhos demais";
        foreach (var c in p.Cabecalhos ?? [])
        {
            if (c is null || c.Length != 2 || string.IsNullOrWhiteSpace(c[0])) return "cabeçalho inválido";
            if (c[0].Any(ch => ch <= ' ' || ch == ':' || ch > '~')) return $"nome de cabeçalho inválido: {c[0]}";
            if ((c[1] ?? "").Any(ch => ch is '\r' or '\n' or '\0')) return $"valor inválido no cabeçalho {c[0]}";
        }
        if ((p.Corpo?.Length ?? 0) > LimiteResposta) return "corpo grande demais (até 10 MB)";
        // 0.0.0.0 e [::] não são endereços de destino: viram 127.0.0.1
        if (u.Host is "0.0.0.0" or "[::]") u = new UriBuilder(u) { Host = "127.0.0.1" }.Uri;
        uri = u;
        return null;
    }

    /// <summary>Cliente único: sem cookies guardados, segue até 5 redirecionamentos.</summary>
    public static HttpClient NovoCliente() => new(new HttpClientHandler
    {
        AllowAutoRedirect = true,
        MaxAutomaticRedirections = 5,
        UseCookies = false,
        AutomaticDecompression = DecompressionMethods.All,
        // certificado de desenvolvimento (https://localhost) costuma não ser confiável: aceito só na própria máquina
        ServerCertificateCustomValidationCallback = (req, cert, chain, erros) =>
            erros == System.Net.Security.SslPolicyErrors.None || req.RequestUri is { } ru && Local(ru),
    }) { Timeout = Timeout.InfiniteTimeSpan };

    public static async Task<(Resposta? resposta, string? erro)> Enviar(HttpClient http, Pedido p, Uri uri, CancellationToken ct)
    {
        var metodo = new HttpMethod((p.Metodo ?? "GET").ToUpperInvariant());
        using var req = new HttpRequestMessage(metodo, uri);
        if (p.Corpo is not null && metodo != HttpMethod.Get && metodo != HttpMethod.Head)
            req.Content = new ByteArrayContent(Encoding.UTF8.GetBytes(p.Corpo));
        foreach (var c in p.Cabecalhos ?? [])
        {
            var (nome, valor) = (c[0].Trim(), (c[1] ?? "").Trim());
            if (CabecalhosIgnorados.Contains(nome)) continue;
            if (nome.StartsWith("Content-", StringComparison.OrdinalIgnoreCase))
            {
                req.Content ??= new ByteArrayContent([]);
                req.Content.Headers.Remove(nome);
                if (!req.Content.Headers.TryAddWithoutValidation(nome, valor)) return (null, $"cabeçalho inválido: {nome}");
            }
            else if (!req.Headers.TryAddWithoutValidation(nome, valor)) return (null, $"cabeçalho inválido: {nome}");
        }
        if (!req.Headers.Contains("User-Agent")) req.Headers.TryAddWithoutValidation("User-Agent", "NossoCode-Companion/" + Servidor.Versao);

        var timeout = Math.Clamp(p.TimeoutMs ?? TimeoutPadraoMs, 1000, TimeoutMaximoMs);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(timeout);
        var relogio = Stopwatch.StartNew();
        try
        {
            using var resp = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            var cabecalhos = new List<string[]>();
            foreach (var h in resp.Headers) foreach (var v in h.Value) cabecalhos.Add([h.Key, v]);
            foreach (var h in resp.Content.Headers) foreach (var v in h.Value) cabecalhos.Add([h.Key, v]);

            await using var fluxo = await resp.Content.ReadAsStreamAsync(cts.Token);
            using var ms = new MemoryStream();
            var buf = new byte[81920];
            long total = 0; var cortado = false; int n;
            while ((n = await fluxo.ReadAsync(buf, cts.Token)) > 0)
            {
                total += n;
                if (ms.Length + n > LimiteResposta) { ms.Write(buf, 0, (int)(LimiteResposta - ms.Length)); cortado = true; break; }
                ms.Write(buf, 0, n);
            }
            relogio.Stop();
            var bytes = ms.ToArray();
            var (texto, b64) = Texto(bytes, resp.Content.Headers.ContentType);
            return (new Resposta((int)resp.StatusCode, resp.ReasonPhrase ?? "", cabecalhos, texto, b64,
                relogio.ElapsedMilliseconds, total, cortado, resp.RequestMessage?.RequestUri?.ToString() ?? uri.ToString()), null);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return (null, $"a API não respondeu em {timeout / 1000} s");
        }
        catch (HttpRequestException e)
        {
            return (null, Explicar(e, uri));
        }
    }

    /// <summary>Texto (UTF-8 ou o charset informado) quando dá; senão, base64.</summary>
    static (string? texto, string? b64) Texto(byte[] bytes, MediaTypeHeaderValue? tipo)
    {
        if (bytes.Length == 0) return ("", null);
        Encoding? enc = null;
        if (tipo?.CharSet is { Length: > 0 } cs)
            try { enc = Encoding.GetEncoding(cs.Trim('"')); } catch { }
        if (enc is not null && enc is not UTF8Encoding)
            return Array.IndexOf(bytes, (byte)0) < 0 ? (enc.GetString(bytes), null) : (null, Convert.ToBase64String(bytes));
        try
        {
            var t = new UTF8Encoding(false, true).GetString(bytes);
            if (t.Contains('\0')) return (null, Convert.ToBase64String(bytes));
            return (t.Length > 0 && t[0] == '\uFEFF' ? t[1..] : t, null);
        }
        catch (DecoderFallbackException) { return (null, Convert.ToBase64String(bytes)); }
    }

    /// <summary>Erro de rede explicado em português.</summary>
    public static string Explicar(HttpRequestException e, Uri uri)
    {
        var alvo = $"{uri.Host}:{uri.Port}";
        var s = e.InnerException as SocketException ?? e.InnerException?.InnerException as SocketException;
        if (s?.SocketErrorCode == SocketError.ConnectionRefused)
            return Local(uri) ? $"conexão recusada em {alvo}: a sua API está rodando? Toque em ▶ Executar e espere aparecer \"Now listening on\"."
                : $"conexão recusada em {alvo}";
        if (s?.SocketErrorCode is SocketError.HostNotFound or SocketError.TryAgain or SocketError.NoData)
            return $"não achei o endereço {uri.Host} (confira se está escrito certo e se há internet)";
        if (s?.SocketErrorCode == SocketError.TimedOut) return $"{alvo} não respondeu a tempo";
        if (e.InnerException is AuthenticationException a) return $"problema no certificado HTTPS de {uri.Host}: {a.Message}";
        if (e.HttpRequestError == HttpRequestError.SecureConnectionError) return $"não consegui abrir conexão segura (HTTPS) com {alvo}";
        return $"não consegui chamar {alvo}: {e.Message}";
    }
}
