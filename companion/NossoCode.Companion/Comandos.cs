using System.Text.RegularExpressions;

namespace NossoCode.Companion;

/// <summary>
/// Lista fechada do que o Companion aceita rodar: só o `dotnet`, só os verbos
/// build/run/test/new/sln/add, só opções conhecidas e só caminhos dentro da
/// pasta autorizada. Tudo vai por lista de argumentos (sem shell), então não há
/// como "emendar" outro comando com ; | &amp;&amp; etc.
/// </summary>
public static partial class Comandos
{
    public static readonly string[] Verbos = ["build", "run", "test", "new", "sln", "add"];

    public static readonly string[] ModelosDoNew =
        ["console", "classlib", "webapi", "web", "worker", "xunit", "nunit", "mstest", "sln", "gitignore", "editorconfig"];

    enum Tipo { Marca, Configuracao, Framework, Verbosidade, Caminho, Logger, Filtro, Nome, Versao, Perfil }

    static readonly Dictionary<string, Tipo> Comuns = new()
    {
        ["-c"] = Tipo.Configuracao, ["--configuration"] = Tipo.Configuracao,
        ["-f"] = Tipo.Framework, ["--framework"] = Tipo.Framework,
        ["-v"] = Tipo.Verbosidade, ["--verbosity"] = Tipo.Verbosidade,
        ["--no-restore"] = Tipo.Marca, ["--nologo"] = Tipo.Marca,
    };

    static Dictionary<string, Tipo> Com(Dictionary<string, Tipo> extra)
    {
        var d = new Dictionary<string, Tipo>(Comuns);
        foreach (var (k, v) in extra) d[k] = v;
        return d;
    }

    static readonly Dictionary<string, Dictionary<string, Tipo>> Opcoes = new()
    {
        ["build"] = Com(new() { ["-o"] = Tipo.Caminho, ["--output"] = Tipo.Caminho, ["--no-incremental"] = Tipo.Marca }),
        ["run"] = Com(new() { ["--project"] = Tipo.Caminho, ["--no-build"] = Tipo.Marca,
            ["--launch-profile"] = Tipo.Perfil, ["--no-launch-profile"] = Tipo.Marca }),
        ["test"] = Com(new() { ["--no-build"] = Tipo.Marca, ["--filter"] = Tipo.Filtro, ["-l"] = Tipo.Logger,
            ["--logger"] = Tipo.Logger, ["--results-directory"] = Tipo.Caminho, ["-t"] = Tipo.Marca, ["--list-tests"] = Tipo.Marca }),
        ["new"] = new() { ["-n"] = Tipo.Nome, ["--name"] = Tipo.Nome, ["-o"] = Tipo.Caminho, ["--output"] = Tipo.Caminho,
            ["-f"] = Tipo.Framework, ["--framework"] = Tipo.Framework, ["--use-program-main"] = Tipo.Marca, ["--no-restore"] = Tipo.Marca },
        ["sln"] = new() { ["--in-root"] = Tipo.Marca },
        ["add"] = new() { ["-v"] = Tipo.Versao, ["--version"] = Tipo.Versao, ["--prerelease"] = Tipo.Marca, ["--no-restore"] = Tipo.Marca },
    };

    [GeneratedRegex(@"^net\d+\.\d+(-[a-z]+[\d.]*)?$")] private static partial Regex ReFramework();
    [GeneratedRegex(@"^(trx|console|html)(;[A-Za-z]+=[A-Za-z0-9_.\-]+)*$")] private static partial Regex ReLogger();
    // letras com acento entram: nome de teste em português ("Soma_dá_certo") é comum
    [GeneratedRegex(@"^[\p{L}\p{N}_.=~!&|()\s<>,:\-*+]+$")] private static partial Regex ReFiltro();
    [GeneratedRegex(@"^[A-Za-z0-9_.\-]+$")] private static partial Regex ReNome();
    [GeneratedRegex(@"^[0-9A-Za-z.\-+*]+$")] private static partial Regex ReVersao();
    [GeneratedRegex(@"^[\w .\-]+$")] private static partial Regex RePerfil();
    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_]{0,99}$")] private static partial Regex ReVariavel();

    static readonly string[] Verbosidades = ["q", "quiet", "m", "minimal", "n", "normal", "d", "detailed", "diag", "diagnostic"];

    /// <summary>Variáveis que mudam como o .NET/MSBuild carrega código: ficam de fora.</summary>
    static bool VariavelPerigosa(string nome)
    {
        var n = nome.ToUpperInvariant();
        return n is "PATH" or "DOTNET_STARTUP_HOOKS" or "DOTNET_ADDITIONAL_DEPS" or "DOTNET_SHARED_STORE" or "DOTNET_HOST_PATH"
            || n.StartsWith("DOTNET_ROOT") || n.StartsWith("CORECLR_") || n.StartsWith("COR_") || n.StartsWith("COMPLUS_")
            || n.StartsWith("MSBUILD") || n.StartsWith("NUGET_");
    }

    public sealed record Resultado(string[]? Argumentos, string? Erro)
    {
        public bool Ok => Erro is null;
        /// <summary>Como mostrar para a pessoa: dotnet run --project "Meu App.csproj"</summary>
        public string Texto => "dotnet " + string.Join(' ', (Argumentos ?? []).Select(Aspas));
    }

    public static string Aspas(string a) => a.Length == 0 || a.Any(ch => char.IsWhiteSpace(ch) || ch == '"') ? "\"" + a.Replace("\"", "\\\"") + "\"" : a;

    static Resultado Recusa(string motivo) => new(null, motivo);

    /// <summary>Monta a linha de comando do dotnet ou diz por que recusou.</summary>
    public static Resultado Montar(string raiz, string? verbo, IReadOnlyList<string>? argumentos, IReadOnlyList<string>? argsPrograma = null)
    {
        if (verbo is null || !Verbos.Contains(verbo)) return Recusa($"comando não permitido: \"{verbo}\" (só {string.Join(", ", Verbos)})");
        var args = argumentos ?? [];
        var prog = argsPrograma ?? [];
        if (args.Count > 40 || prog.Count > 100) return Recusa("argumentos demais");
        if (prog.Count > 0 && verbo != "run") return Recusa("argumentos do programa só valem para \"run\"");
        var tabela = Opcoes[verbo];
        var saida = new List<string> { verbo };
        var posicionais = new List<string>();

        for (var i = 0; i < args.Count; i++)
        {
            var a = args[i];
            if (string.IsNullOrEmpty(a) || a.Length > 4000 || a.Any(ch => ch < ' ')) return Recusa("argumento vazio, longo demais ou com caractere de controle");
            if (a.Length > 300 && !(i > 0 && args[i - 1] == "--filter")) return Recusa("argumento longo demais");
            if (a.StartsWith('@')) return Recusa("arquivo de respostas (@arquivo) não é permitido");
            if (a == "--") return Recusa("use \"argumentos do programa\" para passar argumentos ao seu app");
            // "/p:..." e afins (opções do MSBuild no Windows) caem como posicional e são recusadas como caminho absoluto
            if (a.StartsWith('-'))
            {
                var nome = a; string? valor = null;
                var igual = a.IndexOf('=');
                if (igual > 0 && a.StartsWith("--")) { nome = a[..igual]; valor = a[(igual + 1)..]; }
                if (!tabela.TryGetValue(nome, out var tipo)) return Recusa($"opção não permitida em \"dotnet {verbo}\": {nome}");
                saida.Add(nome);
                if (tipo == Tipo.Marca)
                {
                    if (valor is not null) return Recusa($"{nome} não recebe valor");
                    continue;
                }
                if (valor is null)
                {
                    if (i + 1 >= args.Count) return Recusa($"faltou o valor de {nome}");
                    valor = args[++i];
                    // filtro de testes pode juntar muitos nomes ("só os que falharam")
                    var limite = tipo == Tipo.Filtro ? 4000 : 300;
                    if (string.IsNullOrEmpty(valor) || valor.Length > limite || valor.Any(ch => ch < ' ')) return Recusa($"valor inválido para {nome}");
                }
                var erro = ConferirValor(raiz, nome, tipo, valor);
                if (erro is not null) return Recusa(erro);
                saida.Add(valor);
                continue;
            }
            posicionais.Add(a);
            var errPos = ConferirPosicional(raiz, verbo, posicionais, a);
            if (errPos is not null) return Recusa(errPos);
            saida.Add(a);
        }
        if (verbo == "new" && posicionais.Count == 0) return Recusa("diga qual modelo criar (ex.: console)");

        if (prog.Count > 0)
        {
            foreach (var p in prog)
                if (p is null || p.Length > 2000 || p.Contains('\0')) return Recusa("argumento do programa inválido");
            saida.Add("--");
            saida.AddRange(prog);
        }
        return new(saida.ToArray(), null);
    }

    static string? ConferirValor(string raiz, string nome, Tipo tipo, string valor) => tipo switch
    {
        Tipo.Configuracao => valor is "Debug" or "Release" ? null : $"{nome} aceita Debug ou Release",
        Tipo.Framework => ReFramework().IsMatch(valor) ? null : $"framework inválido: {valor}",
        Tipo.Verbosidade => Verbosidades.Contains(valor) ? null : $"verbosidade inválida: {valor}",
        Tipo.Caminho => GuardaDePasta.Resolver(raiz, valor) is null ? $"caminho fora da pasta autorizada: {valor}" : null,
        Tipo.Logger => ReLogger().IsMatch(valor) ? null : $"logger não permitido: {valor}",
        Tipo.Filtro => ReFiltro().IsMatch(valor) ? null : $"filtro com caracteres não permitidos: {valor}",
        Tipo.Nome => ReNome().IsMatch(valor) ? null : $"nome inválido: {valor} (use letras, números, ponto, - e _)",
        Tipo.Versao => ReVersao().IsMatch(valor) ? null : $"versão inválida: {valor}",
        Tipo.Perfil => RePerfil().IsMatch(valor) ? null : $"perfil inválido: {valor}",
        _ => null,
    };

    static readonly string[] SubSln = ["add", "remove", "list"];
    static readonly string[] SubAdd = ["reference", "package"];

    static string? ConferirPosicional(string raiz, string verbo, List<string> anteriores, string a)
    {
        var idx = anteriores.Count - 1;
        switch (verbo)
        {
            case "new":
                if (idx == 0) return ModelosDoNew.Contains(a) ? null : $"modelo não permitido: {a} (permitidos: {string.Join(", ", ModelosDoNew)})";
                return "\"dotnet new\" recebe só o nome do modelo; use -n e -o para o resto";
            case "run":
                return "use --project para escolher o projeto; argumentos do seu app vão em \"argumentos do programa\"";
            case "sln":
                if (SubSln.Contains(a) && !anteriores.Take(idx).Any(SubSln.Contains)) return null;
                return Caminho(raiz, a);
            case "add":
                if (SubAdd.Contains(a) && !anteriores.Take(idx).Any(SubAdd.Contains)) return null;
                var depoisDePackage = idx > 0 && anteriores[idx - 1] == "package";
                if (depoisDePackage) return ReNome().IsMatch(a) ? null : $"nome de pacote inválido: {a}";
                return Caminho(raiz, a);
            default: // build e test: o único posicional é o projeto/solução
                return idx == 0 ? Caminho(raiz, a) : $"argumento não permitido: {a}";
        }
    }

    static string? Caminho(string raiz, string a) =>
        GuardaDePasta.Resolver(raiz, a) is null ? $"caminho fora da pasta autorizada: {a}" : null;

    /// <summary>Confere as variáveis de ambiente pedidas para a execução.</summary>
    public static string? ConferirAmbiente(IReadOnlyDictionary<string, string>? ambiente)
    {
        if (ambiente is null) return null;
        if (ambiente.Count > 50) return "variáveis de ambiente demais";
        foreach (var (k, v) in ambiente)
        {
            if (!ReVariavel().IsMatch(k)) return $"nome de variável inválido: {k}";
            if (VariavelPerigosa(k)) return $"a variável {k} muda como o .NET carrega código e não é permitida";
            if (v is null || v.Length > 4000 || v.Contains('\0')) return $"valor inválido para {k}";
        }
        return null;
    }
}
