using NossoCode.Companion;
using Xunit;

namespace NossoCode.Companion.Tests;

public class TokensTests
{
    [Fact]
    public void Token_novo_e_longo_e_unico()
    {
        var a = Tokens.Novo(); var b = Tokens.Novo();
        Assert.NotEqual(a, b);
        Assert.True(a.Length >= 40);
        Assert.Matches("^[A-Za-z0-9_-]+$", a);
    }

    [Fact]
    public void Guarda_so_o_hash_e_confere()
    {
        var t = Tokens.Novo();
        var h = Tokens.Hash(t);
        Assert.DoesNotContain(t, h);
        Assert.True(Tokens.Confere(t, [h]));
        Assert.False(Tokens.Confere(t + "x", [h]));
        Assert.False(Tokens.Confere("", [h]));
        Assert.False(Tokens.Confere(null, [h]));
        Assert.False(Tokens.Confere(t, []));
    }

    [Fact]
    public void Codigo_de_conferencia_tem_formato_000_000()
    {
        for (var i = 0; i < 50; i++) Assert.Matches(@"^\d{3}-\d{3}$", Tokens.CodigoDeConferencia());
    }
}

public class OrigensTests
{
    readonly Origens o = new(47821, ["https://outro.exemplo"]);

    [Theory]
    [InlineData("https://ederdandan.github.io")]
    [InlineData("http://127.0.0.1:5555")]
    [InlineData("http://localhost:8080")]
    [InlineData("https://outro.exemplo")]
    public void Libera_as_origens_conhecidas(string origem) => Assert.True(o.Permitida(origem));

    [Theory]
    [InlineData("https://ederdandan.github.io.mal.com")]
    [InlineData("https://mal.com")]
    [InlineData("http://ederdandan.github.io")]
    [InlineData("https://127.0.0.1:5555")]
    [InlineData("http://127.0.0.1.mal.com:80")]
    [InlineData("http://127.0.0.1:5555/caminho")]
    [InlineData("null")]
    [InlineData("")]
    [InlineData(null)]
    public void Recusa_origem_estranha(string? origem) => Assert.False(o.Permitida(origem));

    [Theory]
    [InlineData("127.0.0.1:47821", true)]
    [InlineData("localhost:47821", true)]
    [InlineData("127.0.0.1:47822", false)]
    [InlineData("mal.com:47821", false)]
    [InlineData("127.0.0.1", false)]
    [InlineData(null, false)]
    public void So_aceita_o_proprio_endereco_contra_dns_rebinding(string? host, bool ok) => Assert.Equal(ok, o.HostPermitido(host));
}

public class GuardaDePastaTests
{
    static readonly string Raiz = Path.Combine(Path.GetTempPath(), "nc-guarda", "projeto");

    [Theory]
    [InlineData("Program.cs")]
    [InlineData("src/App/App.csproj")]
    [InlineData("src\\App\\App.csproj")]
    [InlineData("pasta com espaço/arquivo ção.cs")]
    public void Aceita_caminho_dentro(string rel)
    {
        var r = GuardaDePasta.Resolver(Raiz, rel);
        Assert.NotNull(r);
        Assert.StartsWith(Raiz, r);
    }

    [Theory]
    [InlineData("../fora.cs")]
    [InlineData("src/../../fora.cs")]
    [InlineData("..")]
    [InlineData("/etc/passwd")]
    [InlineData("\\\\servidor\\c$\\x")]
    [InlineData("C:\\Windows\\win.ini")]
    [InlineData("C:x")]
    [InlineData("a\0b")]
    [InlineData("a\nb")]
    [InlineData("")]
    [InlineData("   ")]
    public void Recusa_caminho_fora(string rel) => Assert.Null(GuardaDePasta.Resolver(Raiz, rel));

    [Fact]
    public void Pasta_com_nome_parecido_nao_conta_como_dentro()
    {
        Assert.False(GuardaDePasta.Dentro(Raiz, Raiz + "-irmao"));
        Assert.True(GuardaDePasta.Dentro(Raiz, Path.Combine(Raiz, "sub")));
        Assert.True(GuardaDePasta.Dentro(Raiz, Raiz));
    }

    [Theory]
    [InlineData("Meu Projeto!", "Meu-Projeto")]
    [InlineData("../../x", "x")]
    [InlineData("", "projeto")]
    [InlineData("ação", "ação")]
    public void Nome_de_pasta_seguro(string nome, string esperado) => Assert.Equal(esperado, GuardaDePasta.NomeDePasta(nome));
}

public class ComandosTests
{
    static readonly string Raiz = Path.Combine(Path.GetTempPath(), "nc-cmd", "projeto");

    [Fact]
    public void Run_com_projeto_e_argumentos_do_programa()
    {
        var r = Comandos.Montar(Raiz, "run", ["--project", "App/App.csproj"], ["--nome", "Eder & cia; calc"]);
        Assert.True(r.Ok, r.Erro);
        Assert.Equal(["run", "--project", "App/App.csproj", "--", "--nome", "Eder & cia; calc"], r.Argumentos!);
    }

    [Theory]
    [InlineData("rm")]
    [InlineData("exec")]
    [InlineData("tool")]
    [InlineData("nuget")]
    [InlineData("msbuild")]
    [InlineData("run; calc")]
    [InlineData("")]
    [InlineData(null)]
    public void Recusa_verbo_fora_da_lista(string? verbo) => Assert.False(Comandos.Montar(Raiz, verbo, []).Ok);

    [Theory]
    [InlineData("run", "--project", "../fora/App.csproj")]
    [InlineData("run", "--project", "C:\\fora\\App.csproj")]
    [InlineData("build", "/p:Configuration=Release")]
    [InlineData("build", "-p:X=Y")]
    [InlineData("build", "--property:X=Y")]
    [InlineData("build", "@respostas.rsp")]
    [InlineData("run", "--")]
    [InlineData("run", "App.csproj")]
    [InlineData("test", "--logger", "trx;LogFileName=../../fora.trx")]
    [InlineData("test", "--filter", "Nome`calc`")]
    [InlineData("new", "--install", "pacote")]
    [InlineData("new", "maligno")]
    [InlineData("build", "-c", "Mal")]
    [InlineData("add", "package", "x;calc")]
    [InlineData("test", "--results-directory", "/tmp")]
    public void Recusa_opcao_ou_caminho_perigoso(params string[] args)
    {
        var r = Comandos.Montar(Raiz, args[0], args[1..]);
        Assert.False(r.Ok, string.Join(' ', args));
        Assert.NotNull(r.Erro);
    }

    [Theory]
    [InlineData("build")]
    [InlineData("build", "App.sln", "-c", "Release")]
    [InlineData("test", "--logger", "trx;LogFileName=resultado.trx", "--filter", "FullyQualifiedName~Conta")]
    [InlineData("test", "Testes/Testes.csproj", "--no-build")]
    [InlineData("new", "console", "-n", "MeuApp", "-o", "MeuApp")]
    [InlineData("new", "xunit", "--name", "Testes", "--framework", "net8.0")]
    [InlineData("sln", "add", "MeuApp/MeuApp.csproj")]
    [InlineData("sln", "App.sln", "add", "src/Lib/Lib.csproj")]
    [InlineData("add", "Testes/Testes.csproj", "reference", "Lib/Lib.csproj")]
    [InlineData("add", "package", "Newtonsoft.Json", "--version", "13.0.3")]
    [InlineData("run", "--project", "Api/Api.csproj", "--launch-profile", "http")]
    [InlineData("run", "--configuration=Release")]
    public void Aceita_os_comandos_do_dia_a_dia(params string[] args)
    {
        var r = Comandos.Montar(Raiz, args[0], args[1..]);
        Assert.True(r.Ok, r.Erro);
    }

    [Fact]
    public void Argumentos_do_programa_so_no_run()
    {
        Assert.False(Comandos.Montar(Raiz, "build", [], ["x"]).Ok);
    }

    [Fact]
    public void Texto_mostra_o_comando_exato_com_aspas()
    {
        var r = Comandos.Montar(Raiz, "run", ["--project", "Meu App/Meu App.csproj"]);
        Assert.Equal("dotnet run --project \"Meu App/Meu App.csproj\"", r.Texto);
    }

    [Fact]
    public void Ambiente_recusa_variaveis_que_carregam_codigo()
    {
        Assert.Null(Comandos.ConferirAmbiente(new Dictionary<string, string> { ["ASPNETCORE_ENVIRONMENT"] = "Development", ["MINHA_CHAVE"] = "1" }));
        Assert.NotNull(Comandos.ConferirAmbiente(new Dictionary<string, string> { ["DOTNET_STARTUP_HOOKS"] = "x.dll" }));
        Assert.NotNull(Comandos.ConferirAmbiente(new Dictionary<string, string> { ["MSBuildExtensionsPath"] = "x" }));
        Assert.NotNull(Comandos.ConferirAmbiente(new Dictionary<string, string> { ["PATH"] = "x" }));
        Assert.NotNull(Comandos.ConferirAmbiente(new Dictionary<string, string> { ["A B"] = "x" }));
    }
}
