using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Threading.Channels;

namespace NossoCode.Companion;

/// <summary>Um evento da execução, enviado ao site linha a linha (NDJSON).</summary>
public sealed record Evento(string Tipo, string? Texto = null, string? Fluxo = null, int? Codigo = null, string? Id = null,
    string? Comando = null, string? Raiz = null, long? Ms = null);

/// <summary>Processos `dotnet` em andamento: saída em tempo real, entrada e parar.</summary>
public sealed class Processos
{
    readonly ConcurrentDictionary<string, Execucao> ativos = new();

    public sealed class Execucao(Process processo)
    {
        public Process Processo { get; } = processo;
        public Channel<Evento> Eventos { get; } = Channel.CreateUnbounded<Evento>();
        public void Parar()
        {
            try { if (!Processo.HasExited) Processo.Kill(entireProcessTree: true); } catch { }
        }
    }

    public Execucao? Buscar(string id) => ativos.TryGetValue(id, out var e) ? e : null;
    public int Ativos => ativos.Count;

    /// <summary>Inicia `dotnet &lt;argumentos&gt;` na raiz e devolve o canal de eventos.</summary>
    public (string id, Execucao exec) Iniciar(string raiz, string[] argumentos, IReadOnlyDictionary<string, string>? ambiente)
    {
        var psi = new ProcessStartInfo("dotnet")
        {
            WorkingDirectory = raiz,
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            StandardInputEncoding = new UTF8Encoding(false),
        };
        foreach (var a in argumentos) psi.ArgumentList.Add(a);
        psi.Environment["DOTNET_NOLOGO"] = "1";
        psi.Environment["DOTNET_CLI_TELEMETRY_OPTOUT"] = "1";
        // saída do MSBuild e do app em UTF-8, para acentos chegarem certos
        psi.Environment["DOTNET_CLI_FORCE_UTF8_ENCODING"] = "1";
        if (ambiente is not null) foreach (var (k, v) in ambiente) psi.Environment[k] = v;

        var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
        var id = Tokens.Novo()[..12];
        var exec = new Execucao(p);
        var inicio = Stopwatch.StartNew();
        p.Start();
        ativos[id] = exec;
        var leituras = Task.WhenAll(Ler(p.StandardOutput, "out", exec), Ler(p.StandardError, "err", exec));
        _ = Task.Run(async () =>
        {
            await p.WaitForExitAsync();
            await leituras;
            exec.Eventos.Writer.TryWrite(new Evento("fim", Codigo: p.ExitCode, Ms: inicio.ElapsedMilliseconds));
            exec.Eventos.Writer.TryComplete();
            ativos.TryRemove(id, out _);
            p.Dispose();
        });
        return (id, exec);
    }

    /// <summary>
    /// Lê em pedaços (não por linha): assim "Digite seu nome: " aparece antes
    /// do Console.ReadLine, sem esperar a quebra de linha.
    /// </summary>
    static async Task Ler(StreamReader leitor, string fluxo, Execucao exec)
    {
        var buf = new char[4096];
        int n;
        try
        {
            while ((n = await leitor.ReadAsync(buf, 0, buf.Length)) > 0)
                exec.Eventos.Writer.TryWrite(new Evento("saida", new string(buf, 0, n), fluxo));
        }
        catch { /* processo encerrado no meio da leitura */ }
    }

    public void PararTodos()
    {
        foreach (var e in ativos.Values) e.Parar();
    }
}
