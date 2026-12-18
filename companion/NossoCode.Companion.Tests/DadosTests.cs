using NossoCode.Companion;
using Xunit;

namespace NossoCode.Companion.Tests;

sealed class RelogioFalso : TimeProvider
{
    public DateTimeOffset Agora { get; set; } = DateTimeOffset.UtcNow;
    public override DateTimeOffset GetUtcNow() => Agora;
}

public sealed class DadosTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "nc-dados-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch { } }

    [Fact]
    public void Pareamento_aprovado_entrega_o_token_uma_vez_e_guarda_so_o_hash()
    {
        var dados = new Dados(dir);
        var pedidos = new PedidosDePareamento(dados);
        var (p, erro) = pedidos.Criar("https://ederdandan.github.io", "Chrome 159");
        Assert.Null(erro);
        Assert.Equal(("esperando", (string?)null), pedidos.Consultar(p!.Id, "https://ederdandan.github.io"));
        Assert.True(pedidos.Responder(true));
        var (sit, token) = pedidos.Consultar(p.Id, "https://ederdandan.github.io");
        Assert.Equal("aprovado", sit);
        Assert.NotNull(token);
        Assert.Equal("desconhecido", pedidos.Consultar(p.Id, "https://ederdandan.github.io").Item1);
        Assert.True(dados.TokenValido(token));
        var json = File.ReadAllText(Path.Combine(dir, "companion.json"));
        Assert.DoesNotContain(token!, json);
        // outra instância lê do disco
        Assert.True(new Dados(dir).TokenValido(token));
    }

    [Fact]
    public void Outra_origem_nao_recebe_o_token()
    {
        var pedidos = new PedidosDePareamento(new Dados(dir));
        var (p, _) = pedidos.Criar("https://ederdandan.github.io", "Chrome");
        pedidos.Responder(true);
        Assert.Equal(("desconhecido", (string?)null), pedidos.Consultar(p!.Id, "http://127.0.0.1:9999"));
    }

    [Fact]
    public void Um_pedido_por_vez_recusado_e_expirado()
    {
        var relogio = new RelogioFalso();
        var dados = new Dados(dir);
        var pedidos = new PedidosDePareamento(dados, relogio);
        var (p, _) = pedidos.Criar("o", "n");
        Assert.NotNull(pedidos.Criar("o", "n").erro);
        Assert.True(pedidos.Responder(false));
        Assert.Equal("recusado", pedidos.Consultar(p!.Id, "o").Item1);
        Assert.Empty(dados.Estado.Pareamentos);

        var (p2, _) = pedidos.Criar("o", "n");
        relogio.Agora += PedidosDePareamento.Validade + TimeSpan.FromSeconds(1);
        Assert.False(pedidos.Responder(true));
        Assert.Equal("expirado", pedidos.Consultar(p2!.Id, "o").Item1);
        Assert.Empty(dados.Estado.Pareamentos);
    }

    [Fact]
    public void Revogar_apaga_todos_os_pareamentos()
    {
        var dados = new Dados(dir);
        var t = Tokens.Novo();
        dados.AdicionarPareamento(t, "o", "n");
        Assert.True(dados.TokenValido(t));
        Assert.Equal(1, dados.RevogarTudo());
        Assert.False(new Dados(dir).TokenValido(t));
    }

    [Fact]
    public void So_raizes_autorizadas()
    {
        var dados = new Dados(dir);
        var autorizada = Directory.CreateDirectory(Path.Combine(dir, "meus", "projeto")).FullName;
        var sub = Directory.CreateDirectory(Path.Combine(autorizada, "src")).FullName;
        var vizinha = Directory.CreateDirectory(Path.Combine(dir, "meus", "projeto-vizinho")).FullName;
        var trabalho = Directory.CreateDirectory(Path.Combine(dados.Projetos, "app")).FullName;
        Assert.False(dados.RaizAutorizada(autorizada));
        dados.AutorizarPasta(autorizada);
        Assert.True(dados.RaizAutorizada(autorizada));
        Assert.True(dados.RaizAutorizada(sub));
        Assert.False(dados.RaizAutorizada(vizinha));
        Assert.True(dados.RaizAutorizada(trabalho));
        Assert.False(dados.RaizAutorizada(dados.Projetos));
        Assert.False(dados.RaizAutorizada(dir));
        Assert.False(dados.RaizAutorizada("relativo/pasta"));
        Assert.False(dados.RaizAutorizada(Path.Combine(autorizada, "nao-existe")));
    }

    [Fact]
    public void Sincronizar_grava_so_o_que_mudou_e_apaga_so_o_que_copiou()
    {
        var pasta = Path.Combine(dir, "projetos", "app");
        static Servidor.ArquivoEnviado A(string c, string t) => new(c, Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(t)));
        var r1 = Servidor.Sincronizar(pasta, [A("Program.cs", "Console.WriteLine(1);"), A("lib/Conta.cs", "class Conta{}")]);
        Assert.Null(r1.erro);
        Assert.Equal(2, r1.gravados);
        Directory.CreateDirectory(Path.Combine(pasta, "bin"));
        File.WriteAllText(Path.Combine(pasta, "bin", "app.dll"), "x");
        var r2 = Servidor.Sincronizar(pasta, [A("Program.cs", "Console.WriteLine(2);")]);
        Assert.Equal((1, 0, 1), (r2.gravados, r2.iguais, r2.apagados));
        Assert.False(File.Exists(Path.Combine(pasta, "lib", "Conta.cs")));
        Assert.True(File.Exists(Path.Combine(pasta, "bin", "app.dll")));
        var r3 = Servidor.Sincronizar(pasta, [A("Program.cs", "Console.WriteLine(2);")]);
        Assert.Equal((0, 1, 0), (r3.gravados, r3.iguais, r3.apagados));
        Assert.NotNull(Servidor.Sincronizar(pasta, [A("../fora.cs", "x")]).erro);
        Assert.False(File.Exists(Path.Combine(dir, "projetos", "fora.cs")));
    }

    [Fact]
    public void Conferir_acha_a_pasta_com_os_mesmos_arquivos()
    {
        var raiz = Directory.CreateDirectory(Path.Combine(dir, "codigo")).FullName;
        var app = Directory.CreateDirectory(Path.Combine(raiz, "clientes", "MeuApp")).FullName;
        File.WriteAllText(Path.Combine(app, "Program.cs"), "");
        File.WriteAllText(Path.Combine(app, "MeuApp.csproj"), "");
        var m = Servidor.ConferirPastas([raiz], "MeuApp", ["Program.cs", "MeuApp.csproj"]);
        Assert.NotNull(m);
        Assert.Equal(app, m.Value.caminho);
        Assert.Equal(2, m.Value.ok);
        var nada = Servidor.ConferirPastas([raiz], "Outro", ["Program.cs"]);
        Assert.Equal(0, nada!.Value.ok);
    }
}

public sealed class RevogarComCompanionLigadoTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "nc-revogar-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch { } }

    [Fact]
    public void Revogar_por_outro_processo_vale_na_hora()
    {
        var ligado = new Dados(dir);
        var t = Tokens.Novo();
        ligado.AdicionarPareamento(t, "o", "n");
        Assert.True(ligado.TokenValido(t));
        Thread.Sleep(30); // garante outro horário de gravação no arquivo
        new Dados(dir).RevogarTudo(); // como "nosso-code-companion revoke" em outra janela
        Assert.False(ligado.TokenValido(t));
    }
}
