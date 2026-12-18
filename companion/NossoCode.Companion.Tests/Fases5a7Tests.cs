using NossoCode.Companion;
using Xunit;

namespace NossoCode.Companion.Tests;

/// <summary>Fase 5: o que o repasse de requisições aceita e recusa.</summary>
public class RepasseTests
{
    static Repasse.Pedido P(string url, string metodo = "GET", string[][]? cab = null) => new(metodo, url, cab, null, null);

    [Theory]
    [InlineData("http://localhost:5000/tarefas")]
    [InlineData("https://api.exemplo.com/v1?x=1")]
    [InlineData("http://127.0.0.1:8080")]
    public void Aceita_http_e_https(string url) => Assert.Null(Repasse.Conferir(P(url), out _));

    [Theory]
    [InlineData("file:///C:/Windows/win.ini")]
    [InlineData("ftp://exemplo.com")]
    [InlineData("javascript:alert(1)")]
    [InlineData("/so/um/caminho")]
    [InlineData("")]
    public void Recusa_endereco_que_nao_e_http(string url) => Assert.NotNull(Repasse.Conferir(P(url), out _));

    [Fact]
    public void Recusa_metodo_estranho() => Assert.NotNull(Repasse.Conferir(P("http://localhost", "TRACE"), out _));

    [Fact]
    public void Recusa_quebra_de_linha_no_cabecalho()
    {
        Assert.NotNull(Repasse.Conferir(P("http://localhost", cab: [["X-A", "1\r\nHost: mal"]]), out _));
        Assert.NotNull(Repasse.Conferir(P("http://localhost", cab: [["X A", "1"]]), out _));
        Assert.Null(Repasse.Conferir(P("http://localhost", cab: [["Accept", "application/json"]]), out _));
    }

    [Fact]
    public void Endereco_0_0_0_0_vira_127_0_0_1()
    {
        Assert.Null(Repasse.Conferir(P("http://0.0.0.0:5000/x"), out var u));
        Assert.Equal("127.0.0.1", u!.Host);
        Assert.Equal(5000, u.Port);
    }
}

/// <summary>Fase 6: leitura do relatório TRX (o mesmo para xUnit, NUnit e MSTest).</summary>
public class TrxTests
{
    const string Exemplo = """
        <?xml version="1.0" encoding="utf-8"?>
        <TestRun id="1" name="x" xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010">
          <Results>
            <UnitTestResult testId="a" testName="Calculos.Tests.SomaTests.Soma_dá_certo" outcome="Passed" duration="00:00:00.0123000" />
            <UnitTestResult testId="b" testName="Calculos.Tests.SomaTests.Divide(a: 1, b: 0)" outcome="Failed" duration="00:00:00.0050000">
              <Output>
                <StdOut>log do teste</StdOut>
                <ErrorInfo>
                  <Message>Assert.Equal() Failure: Values differ</Message>
                  <StackTrace>   at Calculos.Tests.SomaTests.Divide(Int32 a, Int32 b) in C:\p\Calculos.Tests\SomaTests.cs:line 14</StackTrace>
                </ErrorInfo>
              </Output>
            </UnitTestResult>
            <UnitTestResult testId="c" testName="Pulado" outcome="NotExecuted" duration="00:00:00" />
          </Results>
          <TestDefinitions>
            <UnitTest id="a" name="Soma_dá_certo" storage="c:\p\calculos.tests\bin\debug\net8.0\Calculos.Tests.dll">
              <TestMethod className="Calculos.Tests.SomaTests" name="Soma_dá_certo" />
            </UnitTest>
            <UnitTest id="b" name="Divide(a: 1, b: 0)" storage="c:\p\calculos.tests\bin\debug\net8.0\Calculos.Tests.dll">
              <TestMethod className="Calculos.Tests.SomaTests, Calculos.Tests" name="Divide" />
            </UnitTest>
            <UnitTest id="c" name="Pulado" storage="/p/Outro.Tests/bin/Debug/net8.0/Outro.Tests.dll">
              <TestMethod className="Outro.Tests.X" name="Pulado" />
            </UnitTest>
          </TestDefinitions>
        </TestRun>
        """;

    [Fact]
    public void Le_resultado_nome_tempo_mensagem_e_pilha()
    {
        var t = Trx.Ler(Exemplo);
        Assert.Equal(3, t.Count);
        var ok = t[0];
        Assert.Equal(("Calculos.Tests", "Calculos.Tests.SomaTests", "Soma_dá_certo", "passou"), (ok.Projeto, ok.Classe, ok.Metodo, ok.Resultado));
        Assert.Equal("Calculos.Tests.SomaTests.Soma_dá_certo", ok.NomeCompleto);
        Assert.Equal(12.3, ok.Ms);
        var falhou = t[1];
        Assert.Equal("falhou", falhou.Resultado);
        Assert.Equal("Calculos.Tests.SomaTests", falhou.Classe);
        Assert.Equal("Divide", falhou.Metodo);
        Assert.Equal("Divide(a: 1, b: 0)", falhou.Nome);
        Assert.Equal("Calculos.Tests.SomaTests.Divide", falhou.NomeCompleto);
        Assert.Contains("Values differ", falhou.Mensagem);
        Assert.Contains("SomaTests.cs:line 14", falhou.Pilha);
        Assert.Equal("log do teste", falhou.Saida);
        Assert.Equal(("pulado", "Outro.Tests"), (t[2].Resultado, t[2].Projeto));
    }
}

/// <summary>Fases 6 e 7: filtro de testes e comandos de montar a solução.</summary>
public class ComandosFases6e7Tests
{
    static readonly string Raiz = Path.Combine(Path.GetTempPath(), "nc-raiz");

    [Fact]
    public void Filtro_aceita_acento_e_muitos_nomes()
    {
        var nomes = string.Join("|", Enumerable.Range(0, 60).Select(i => $"FullyQualifiedName=Calculos.Tests.SomaTests.Caso_número_{i}"));
        Assert.True(nomes.Length > 300);
        Assert.True(Comandos.Montar(Raiz, "test", ["Calculos.slnx", "--filter", nomes]).Ok);
        Assert.True(Comandos.Montar(Raiz, "test", ["--filter", "FullyQualifiedName=A.B.Soma_dá_certo"]).Ok);
    }

    [Fact]
    public void Filtro_continua_recusando_aspas_e_ponto_e_virgula()
    {
        Assert.False(Comandos.Montar(Raiz, "test", ["--filter", "A\";calc"]).Ok);
        Assert.False(Comandos.Montar(Raiz, "test", ["--filter", "A;B"]).Ok);
        Assert.False(Comandos.Montar(Raiz, "test", ["--filter", new string('a', 4001)]).Ok);
    }

    [Fact]
    public void Outros_argumentos_continuam_limitados_a_300()
    {
        Assert.False(Comandos.Montar(Raiz, "build", [new string('a', 301) + ".csproj"]).Ok);
    }

    [Theory]
    [InlineData("new", "classlib", "-n", "Calculos", "-o", "Calculos")]
    [InlineData("new", "xunit", "-n", "Calculos.Tests", "-o", "Calculos.Tests")]
    [InlineData("new", "sln", "-n", "MinhaSolucao")]
    [InlineData("sln", "MinhaSolucao.slnx", "add", "Calculos/Calculos.csproj")]
    [InlineData("add", "App/App.csproj", "reference", "Calculos/Calculos.csproj")]
    [InlineData("add", "App/App.csproj", "package", "Humanizer.Core", "-v", "2.14.1")]
    [InlineData("test", "MinhaSolucao.slnx", "--logger", "trx", "--results-directory", "TestResults/nc-abc123")]
    public void Comandos_do_assistente_passam(string verbo, params string[] args) =>
        Assert.True(Comandos.Montar(Raiz, verbo, args).Ok, Comandos.Montar(Raiz, verbo, args).Erro);

    [Theory]
    [InlineData("add", "App/App.csproj", "reference", "../../fora/Fora.csproj")]
    [InlineData("new", "classlib", "-o", "../fora")]
    [InlineData("test", "--results-directory", "C:/fora")]
    public void Caminhos_para_fora_continuam_recusados(string verbo, params string[] args) =>
        Assert.False(Comandos.Montar(Raiz, verbo, args).Ok);
}

/// <summary>Fase 7: o site relê o projeto depois de "dotnet new/sln/add".</summary>
public sealed class LerProjetoTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "nc-ler-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch { } }

    [Fact]
    public void Le_arquivos_e_pula_bin_obj_e_resultados()
    {
        Directory.CreateDirectory(Path.Combine(dir, "Calculos", "obj"));
        Directory.CreateDirectory(Path.Combine(dir, "Calculos", "bin"));
        Directory.CreateDirectory(Path.Combine(dir, "TestResults", "nc-x"));
        File.WriteAllText(Path.Combine(dir, "Calculos", "Class1.cs"), "namespace Calculos;");
        File.WriteAllText(Path.Combine(dir, "Calculos", "obj", "lixo.json"), "{}");
        File.WriteAllText(Path.Combine(dir, "Calculos", "bin", "Calculos.dll"), "x");
        File.WriteAllText(Path.Combine(dir, "TestResults", "nc-x", "a.trx"), "<x/>");
        File.WriteAllText(Path.Combine(dir, ".nosso-code-arquivos.json"), "[]");
        var json = System.Text.Json.JsonSerializer.Serialize(Servidor.LerProjeto(dir).lido);
        Assert.Contains("Calculos/Class1.cs", json);
        Assert.DoesNotContain("obj", json);
        Assert.DoesNotContain("Calculos.dll", json);
        Assert.DoesNotContain("a.trx", json);
        Assert.DoesNotContain("nosso-code-arquivos", json);
    }
}
