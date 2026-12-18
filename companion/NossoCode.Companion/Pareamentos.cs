namespace NossoCode.Companion;

/// <summary>
/// Pedido de pareamento: o site pede, o terminal mostra o código de
/// conferência e a pessoa responde s/n. Um pedido por vez, válido por 3 minutos.
/// </summary>
public sealed class PedidosDePareamento(Dados dados, TimeProvider? relogio = null)
{
    public static readonly TimeSpan Validade = TimeSpan.FromMinutes(3);
    readonly TimeProvider tempo = relogio ?? TimeProvider.System;
    readonly object trava = new();
    Pedido? atual;

    public sealed class Pedido
    {
        public required string Id { get; init; }
        public required string Codigo { get; init; }
        public required string Origem { get; init; }
        public required string Navegador { get; init; }
        public required DateTimeOffset Expira { get; init; }
        public string Situacao { get; set; } = "esperando";
        public string? Token { get; set; }
    }

    /// <summary>Avisado quando um pedido novo precisa de resposta no terminal.</summary>
    public event Action<Pedido>? NovoPedido;

    public Pedido? Pendente
    {
        get { lock (trava) return atual is { Situacao: "esperando" } && atual.Expira > tempo.GetUtcNow() ? atual : null; }
    }

    public (Pedido? pedido, string? erro) Criar(string origem, string navegador)
    {
        Pedido p;
        lock (trava)
        {
            if (Pendente is not null) return (null, "já existe um pedido esperando resposta no terminal do Companion");
            p = new Pedido
            {
                Id = Tokens.Novo()[..16], Codigo = Tokens.CodigoDeConferencia(),
                Origem = origem, Navegador = navegador.Length > 80 ? navegador[..80] : navegador,
                Expira = tempo.GetUtcNow() + Validade,
            };
            atual = p;
        }
        NovoPedido?.Invoke(p);
        return (p, null);
    }

    /// <summary>Resposta digitada no terminal. Devolve false se não havia pedido.</summary>
    public bool Responder(bool permitir)
    {
        lock (trava)
        {
            var p = Pendente;
            if (p is null) return false;
            if (permitir)
            {
                p.Token = Tokens.Novo();
                dados.AdicionarPareamento(p.Token, p.Origem, p.Navegador);
                p.Situacao = "aprovado";
                dados.Log($"PAREAMENTO aprovado origem={p.Origem} navegador={p.Navegador}");
            }
            else
            {
                p.Situacao = "recusado";
                dados.Log($"PAREAMENTO recusado origem={p.Origem}");
            }
            return true;
        }
    }

    /// <summary>
    /// O site pergunta como está o pedido. O token é entregue uma única vez e
    /// só para a mesma origem que pediu.
    /// </summary>
    public (string situacao, string? token) Consultar(string id, string origem)
    {
        lock (trava)
        {
            if (atual is null || atual.Id != id || atual.Origem != origem) return ("desconhecido", null);
            if (atual.Situacao == "esperando" && atual.Expira <= tempo.GetUtcNow()) { atual = null; return ("expirado", null); }
            if (atual.Situacao == "aprovado")
            {
                var t = atual.Token; atual = null;
                return ("aprovado", t);
            }
            if (atual.Situacao == "recusado") { atual = null; return ("recusado", null); }
            return ("esperando", null);
        }
    }
}
