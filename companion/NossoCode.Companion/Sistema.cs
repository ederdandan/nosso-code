using System.Diagnostics;
using System.Text;

namespace NossoCode.Companion;

/// <summary>Coisas que dependem do sistema: seletor de pastas nativo, versão do .NET e iniciar com o computador.</summary>
public static class Sistema
{
    /// <summary>
    /// Abre o seletor de pastas do próprio sistema. O navegador não revela o
    /// caminho real de uma pasta, por isso é o Companion quem pergunta.
    /// Devolve o caminho, null se a pessoa cancelou, ou lança se não há seletor.
    /// </summary>
    public static async Task<string?> EscolherPasta(CancellationToken ct)
    {
        const string titulo = "Nosso Code: escolha a pasta do projeto";
        ProcessStartInfo psi;
        if (OperatingSystem.IsWindows())
        {
            var script = "Add-Type -AssemblyName System.Windows.Forms;" +
                "$d=New-Object System.Windows.Forms.FolderBrowserDialog;" +
                $"$d.Description='{titulo}';$d.ShowNewFolderButton=$true;" +
                "$f=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false};" +
                "if($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK){[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::Write($d.SelectedPath)}";
            psi = new("powershell.exe") { ArgumentList = { "-NoProfile", "-NonInteractive", "-STA", "-Command", script } };
        }
        else if (OperatingSystem.IsMacOS())
            psi = new("osascript") { ArgumentList = { "-e", $"POSIX path of (choose folder with prompt \"{titulo}\")" } };
        else if (Existe("zenity"))
            psi = new("zenity") { ArgumentList = { "--file-selection", "--directory", "--title=" + titulo } };
        else if (Existe("kdialog"))
            psi = new("kdialog") { ArgumentList = { "--getexistingdirectory", Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "--title", titulo } };
        else throw new InvalidOperationException("não achei um seletor de pastas neste sistema (zenity ou kdialog)");

        psi.UseShellExecute = false;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        psi.StandardOutputEncoding = Encoding.UTF8;
        using var p = Process.Start(psi) ?? throw new InvalidOperationException("o seletor de pastas não abriu");
        using var reg = ct.Register(() => { try { p.Kill(true); } catch { } });
        var saida = (await p.StandardOutput.ReadToEndAsync(ct)).Trim();
        await p.WaitForExitAsync(ct);
        if (saida.Length == 0) return null;
        return Directory.Exists(saida) ? GuardaDePasta.Normalizar(saida) : null;
    }

    static bool Existe(string programa) =>
        (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator)
            .Any(d => d.Length > 0 && File.Exists(Path.Combine(d, programa)));

    /// <summary>Versão e lista de SDKs do .NET da máquina.</summary>
    public static (string? versao, string[] sdks) DotnetInfo()
    {
        string? Rodar(string arg)
        {
            try
            {
                var psi = new ProcessStartInfo("dotnet", arg)
                {
                    UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true,
                    // fora de qualquer projeto, para um global.json não mudar a resposta
                    WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                };
                psi.Environment["DOTNET_NOLOGO"] = "1";
                using var p = Process.Start(psi)!;
                var s = p.StandardOutput.ReadToEnd();
                p.WaitForExit(15000);
                return p.ExitCode == 0 ? s.Trim() : null;
            }
            catch { return null; }
        }
        var v = Rodar("--version");
        var sdks = (Rodar("--list-sdks") ?? "").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(l => l.Split(' ')[0]).ToArray();
        return (v, sdks);
    }

    /// <summary>Liga ou desliga "iniciar junto com o computador" (só para a pessoa atual).</summary>
    public static string IniciarComOComputador(bool ligar)
    {
        if (OperatingSystem.IsWindows())
        {
            var pasta = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
            var arq = Path.Combine(pasta, "nosso-code-companion.cmd");
            if (!ligar) { File.Delete(arq); return $"Desligado. Apaguei {arq}."; }
            File.WriteAllText(arq, "@echo off\r\nstart \"Nosso Code Companion\" /min nosso-code-companion\r\n");
            return $"Ligado: o Companion abre minimizado quando você entrar no Windows ({arq}).";
        }
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var exe = Path.Combine(home, ".dotnet", "tools", "nosso-code-companion");
        if (OperatingSystem.IsMacOS())
        {
            var arq = Path.Combine(home, "Library", "LaunchAgents", "br.nossocode.companion.plist");
            if (!ligar) { File.Delete(arq); return $"Desligado. Apaguei {arq}."; }
            Directory.CreateDirectory(Path.GetDirectoryName(arq)!);
            File.WriteAllText(arq, $"""
                <?xml version="1.0" encoding="UTF-8"?>
                <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
                <plist version="1.0"><dict>
                  <key>Label</key><string>br.nossocode.companion</string>
                  <key>ProgramArguments</key><array><string>{exe}</string></array>
                  <key>RunAtLoad</key><true/>
                </dict></plist>
                """);
            return $"Ligado: o Companion abre quando você entrar no Mac ({arq}).";
        }
        var desk = Path.Combine(home, ".config", "autostart", "nosso-code-companion.desktop");
        if (!ligar) { File.Delete(desk); return $"Desligado. Apaguei {desk}."; }
        Directory.CreateDirectory(Path.GetDirectoryName(desk)!);
        File.WriteAllText(desk, $"[Desktop Entry]\nType=Application\nName=Nosso Code Companion\nExec={exe}\nTerminal=true\n");
        return $"Ligado: o Companion abre quando você entrar no sistema ({desk}).";
    }
}
