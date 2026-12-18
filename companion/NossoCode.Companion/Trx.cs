using System.Globalization;
using System.Xml.Linq;

namespace NossoCode.Companion;

/// <summary>Um teste lido do relatório do "dotnet test" (Fase 6).</summary>
public sealed record ResultadoDeTeste(string Projeto, string Classe, string Metodo, string Nome, string NomeCompleto,
    string Resultado, double Ms, string? Mensagem, string? Pilha, string? Saida);

/// <summary>
/// Lê o relatório TRX que o "dotnet test --logger trx" grava. O formato é o
/// mesmo para xUnit, NUnit e MSTest (é o relatório do VSTest).
/// </summary>
public static class Trx
{
    static readonly XNamespace Ns = "http://microsoft.com/schemas/VisualStudio/TeamTest/2010";

    public static List<ResultadoDeTeste> Ler(string xml)
    {
        var doc = XDocument.Parse(xml);
        var ns = doc.Root?.Name.Namespace ?? Ns;
        var definicoes = doc.Descendants(ns + "UnitTest").ToDictionary(
            u => (string?)u.Attribute("id") ?? "",
            u => (storage: (string?)u.Attribute("storage") ?? "", metodo: u.Element(ns + "TestMethod")));
        var lista = new List<ResultadoDeTeste>();
        foreach (var r in doc.Descendants(ns + "UnitTestResult"))
        {
            var testId = (string?)r.Attribute("testId") ?? "";
            definicoes.TryGetValue(testId, out var def);
            var classe = ((string?)def.metodo?.Attribute("className") ?? "").Split(',')[0].Trim();
            var metodo = (string?)def.metodo?.Attribute("name") ?? "";
            var nomeExibido = (string?)r.Attribute("testName") ?? metodo;
            var p = metodo.IndexOf('(');
            if (p > 0) metodo = metodo[..p];
            // xUnit às vezes põe "Classe.Metodo" no name: fica só o método
            if (classe.Length > 0 && metodo.StartsWith(classe + ".", StringComparison.Ordinal)) metodo = metodo[(classe.Length + 1)..];
            if (classe.Length == 0)
            {
                var semArgs = nomeExibido.Split('(')[0];
                var ponto = semArgs.LastIndexOf('.');
                if (ponto > 0) { classe = semArgs[..ponto]; metodo = semArgs[(ponto + 1)..]; }
                else metodo = semArgs;
            }
            if (classe.Length > 0 && nomeExibido.StartsWith(classe + ".", StringComparison.Ordinal)) nomeExibido = nomeExibido[(classe.Length + 1)..];
            var saida = r.Element(ns + "Output");
            var erro = saida?.Element(ns + "ErrorInfo");
            var storage = def.storage;
            var projeto = storage.Length > 0 ? Path.GetFileNameWithoutExtension(storage.Replace('\\', '/').Split('/')[^1]) : "testes";
            lista.Add(new ResultadoDeTeste(
                projeto, classe, metodo, nomeExibido, classe.Length > 0 ? classe + "." + metodo : metodo,
                Situacao((string?)r.Attribute("outcome")),
                Duracao((string?)r.Attribute("duration")),
                Limpo(erro?.Element(ns + "Message")?.Value),
                Limpo(erro?.Element(ns + "StackTrace")?.Value),
                Limpo(saida?.Element(ns + "StdOut")?.Value)));
        }
        return lista;
    }

    /// <summary>passou / falhou / pulado, do jeito que o site mostra (✅ ❌ ⏭).</summary>
    static string Situacao(string? outcome) => outcome switch
    {
        "Passed" or "PassedButRunAborted" => "passou",
        "NotExecuted" or "Inconclusive" or "Pending" or "Disconnected" or "NotRunnable" => "pulado",
        _ => "falhou",
    };

    static double Duracao(string? d) =>
        TimeSpan.TryParse(d, CultureInfo.InvariantCulture, out var t) ? Math.Round(t.TotalMilliseconds, 1) : 0;

    static string? Limpo(string? t)
    {
        if (string.IsNullOrWhiteSpace(t)) return null;
        t = t.Trim();
        return t.Length > 20000 ? t[..20000] + "…" : t;
    }
}
