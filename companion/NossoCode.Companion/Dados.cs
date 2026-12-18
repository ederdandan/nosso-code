using System.Text.Json;
using System.Text.Json.Serialization;

namespace NossoCode.Companion;

public sealed class Pareamento
{
    public string Hash { get; set; } = "";
    public string Origem { get; set; } = "";
    public string Navegador { get; set; } = "";
    public DateTime CriadoEm { get; set; }
}

public sealed class Estado
{
    public List<Pareamento> Pareamentos { get; set; } = [];
    public List<string> Pastas { get; set; } = [];
}

/// <summary>
/// O que o Companion guarda no disco, só na máquina da pessoa:
/// companion.json (hash dos tokens e pastas autorizadas), companion.log
/// (o que foi executado) e projetos/ (cópias dos projetos guardados no navegador).
/// </summary>
public sealed class Dados
{
    static readonly JsonSerializerOptions Json = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
    readonly object trava = new();
    public string Pasta { get; }
    public string Projetos => Path.Combine(Pasta, "projetos");
    string ArquivoEstado => Path.Combine(Pasta, "companion.json");
    public string ArquivoLog => Path.Combine(Pasta, "companion.log");
    Estado estado;
    DateTime lidoEm;
    /// <summary>
    /// Estado atual. Se outro processo mudou o arquivo (ex.: "nosso-code-companion
    /// revoke" com o Companion ligado), relê na hora: revogar vale sem reiniciar.
    /// </summary>
    public Estado Estado
    {
        get
        {
            lock (trava)
            {
                var t = File.Exists(ArquivoEstado) ? File.GetLastWriteTimeUtc(ArquivoEstado) : DateTime.MinValue;
                if (t != lidoEm) { estado = Ler(); lidoEm = t; }
                return estado;
            }
        }
    }

    public Dados(string pasta)
    {
        Pasta = Path.GetFullPath(pasta);
        Directory.CreateDirectory(Projetos);
        estado = Ler();
        lidoEm = File.Exists(ArquivoEstado) ? File.GetLastWriteTimeUtc(ArquivoEstado) : DateTime.MinValue;
    }

    public static string PastaPadrao() =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.Create), "NossoCode");

    Estado Ler()
    {
        try { return File.Exists(ArquivoEstado) ? JsonSerializer.Deserialize<Estado>(File.ReadAllText(ArquivoEstado), Json) ?? new() : new(); }
        catch { return new(); }
    }

    public void Salvar()
    {
        lock (trava)
        {
            var tmp = ArquivoEstado + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(estado, Json));
            File.Move(tmp, ArquivoEstado, true);
            lidoEm = File.GetLastWriteTimeUtc(ArquivoEstado);
        }
    }

    public void Log(string linha)
    {
        lock (trava)
        {
            try { File.AppendAllText(ArquivoLog, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {linha}{Environment.NewLine}"); }
            catch { /* log nunca derruba o Companion */ }
        }
    }

    public bool TokenValido(string? token)
    {
        lock (trava) return Tokens.Confere(token, Estado.Pareamentos.Select(p => p.Hash).ToList());
    }

    public void AdicionarPareamento(string token, string origem, string navegador)
    {
        lock (trava) Estado.Pareamentos.Add(new() { Hash = Tokens.Hash(token), Origem = origem, Navegador = navegador, CriadoEm = DateTime.Now });
        Salvar();
    }

    public void RemoverToken(string token)
    {
        var h = Tokens.Hash(token);
        lock (trava) Estado.Pareamentos.RemoveAll(p => p.Hash == h);
        Salvar();
    }

    public int RevogarTudo()
    {
        int n;
        lock (trava) { n = Estado.Pareamentos.Count; Estado.Pareamentos.Clear(); }
        Salvar();
        return n;
    }

    public void AutorizarPasta(string caminho)
    {
        var c = GuardaDePasta.Normalizar(caminho);
        lock (trava)
        {
            if (Estado.Pastas.Any(p => GuardaDePasta.Dentro(p, c) && GuardaDePasta.Dentro(c, p))) return;
            Estado.Pastas.Add(c);
        }
        Salvar();
    }

    public List<string> Pastas() { lock (trava) return [.. Estado.Pastas]; }

    /// <summary>A raiz pedida está autorizada? (pasta escolhida pela pessoa ou pasta de trabalho do Companion)</summary>
    public bool RaizAutorizada(string? raiz)
    {
        if (string.IsNullOrWhiteSpace(raiz) || !Path.IsPathRooted(raiz)) return false;
        if (GuardaDePasta.Dentro(Projetos, raiz) && !string.Equals(GuardaDePasta.Normalizar(raiz), GuardaDePasta.Normalizar(Projetos), StringComparison.OrdinalIgnoreCase))
            return Directory.Exists(raiz);
        return Pastas().Any(p => GuardaDePasta.Dentro(p, raiz)) && Directory.Exists(raiz);
    }
}
