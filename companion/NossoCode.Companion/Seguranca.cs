using System.Security.Cryptography;
using System.Text;

namespace NossoCode.Companion;

/// <summary>Quem pode falar com o Companion (CORS) e por qual endereço (Host).</summary>
public sealed class Origens
{
    public const string NossoCodePublicado = "https://ederdandan.github.io";
    readonly HashSet<string> extras;
    readonly int porta;

    public Origens(int porta, IEnumerable<string>? extras = null)
    {
        this.porta = porta;
        this.extras = new HashSet<string>((extras ?? []).Select(e => e.TrimEnd('/')), StringComparer.Ordinal);
    }

    /// <summary>
    /// Origens liberadas: o Nosso Code publicado, páginas servidas da própria
    /// máquina (http://127.0.0.1:* e http://localhost:*, usadas nos testes e no
    /// plano B) e as passadas com --origem.
    /// </summary>
    public bool Permitida(string? origem)
    {
        if (string.IsNullOrEmpty(origem)) return false;
        if (origem == NossoCodePublicado) return true;
        if (extras.Contains(origem)) return true;
        return Uri.TryCreate(origem, UriKind.Absolute, out var u) && u.Scheme == "http"
            && (u.Host == "127.0.0.1" || u.Host == "localhost") && u.AbsolutePath == "/"
            && origem == $"http://{u.Authority}";
    }

    /// <summary>
    /// Proteção contra "DNS rebinding": um site estranho que aponte o próprio
    /// nome para 127.0.0.1 chega aqui com outro Host. Só aceitamos os nossos.
    /// </summary>
    public bool HostPermitido(string? host) =>
        host == $"127.0.0.1:{porta}" || host == $"localhost:{porta}";
}

/// <summary>Tokens de pareamento: o Companion guarda só o hash (SHA-256).</summary>
public static class Tokens
{
    public static string Novo() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    /// <summary>Compara em tempo constante, para não vazar nada pelo tempo de resposta.</summary>
    public static bool Confere(string? token, IEnumerable<string> hashes)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 200) return false;
        var h = Encoding.ASCII.GetBytes(Hash(token));
        var ok = false;
        foreach (var guardado in hashes)
            ok |= CryptographicOperations.FixedTimeEquals(h, Encoding.ASCII.GetBytes(guardado));
        return ok;
    }

    /// <summary>Código curto que aparece no terminal e no site, para conferir que é o mesmo pedido.</summary>
    public static string CodigoDeConferencia()
    {
        var n = RandomNumberGenerator.GetInt32(0, 1_000_000);
        return $"{n / 1000:000}-{n % 1000:000}";
    }
}

/// <summary>Garante que todo caminho fica dentro de uma pasta autorizada.</summary>
public static class GuardaDePasta
{
    static readonly StringComparison Cmp = OperatingSystem.IsWindows() || OperatingSystem.IsMacOS()
        ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

    public static string Normalizar(string caminho) =>
        Path.TrimEndingDirectorySeparator(Path.GetFullPath(caminho));

    /// <summary>true se <paramref name="caminho"/> é a própria raiz ou está dentro dela.</summary>
    public static bool Dentro(string raiz, string caminho)
    {
        var r = Normalizar(raiz);
        var c = Normalizar(caminho);
        return string.Equals(r, c, Cmp) || c.StartsWith(r + Path.DirectorySeparatorChar, Cmp);
    }

    /// <summary>
    /// Resolve um caminho relativo (como o Nosso Code mostra: "src/Program.cs")
    /// dentro da raiz. Recusa caminho absoluto, unidade (C:), "..", caracteres de
    /// controle e qualquer coisa que termine fora da raiz.
    /// </summary>
    public static string? Resolver(string raiz, string relativo)
    {
        if (string.IsNullOrWhiteSpace(relativo) || relativo.Length > 400) return null;
        if (relativo.Any(ch => ch < ' ' || ch == '\0')) return null;
        var rel = relativo.Replace('\\', '/');
        if (rel.StartsWith('/') || Path.IsPathRooted(relativo) || rel.Contains(':')) return null;
        if (rel.Split('/').Any(p => p == "..")) return null;
        var completo = Path.GetFullPath(Path.Combine(raiz, rel.Replace('/', Path.DirectorySeparatorChar)));
        return Dentro(raiz, completo) ? completo : null;
    }

    /// <summary>Nome seguro de pasta de trabalho a partir do nome do projeto.</summary>
    public static string NomeDePasta(string nome)
    {
        var limpo = new string((nome ?? "").Select(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' or '.' ? ch : '-').ToArray())
            .Trim('-', '.');
        if (limpo.Length > 60) limpo = limpo[..60];
        return limpo.Length == 0 ? "projeto" : limpo;
    }
}
