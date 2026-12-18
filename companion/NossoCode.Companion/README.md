# Nosso Code Companion

Programinha local e opcional que deixa o **Nosso Code** (editor de código no
navegador) compilar, executar e testar C# com o **.NET SDK da sua máquina**.

```
dotnet tool install -g nosso-code-companion
nosso-code-companion
```

Depois, no Nosso Code: **Mais → Rodar C# com o .NET da sua máquina** e siga o
passo a passo.

## Segurança

- Escuta **só em 127.0.0.1**: nada fica exposto na rede.
- Cada navegador **pareia uma vez**: o terminal mostra um código de
  conferência e você responde `s` ou `n`. O Companion guarda só o hash do
  token.
- Só trabalha nas **pastas que você autorizou** (seletor de pastas do
  sistema ou `--pasta`) e na própria pasta de trabalho.
- Só roda **comandos `dotnet` conhecidos**: `build`, `run`, `test`, `new`,
  `sln`, `add`, com opções de uma lista fechada. Sem shell.
- **Repasse de requisições** (painel Requisições e arquivos `.http` do
  Nosso Code): o Companion chama a sua API e devolve a resposta, então a API
  não precisa liberar CORS e `localhost` funciona. Só `http`/`https`, até
  10 MB de resposta, 2 minutos no máximo.
- Registra tudo em `companion.log` (Windows: `%LOCALAPPDATA%\NossoCode`).
- `nosso-code-companion revoke` apaga todos os pareamentos.

## Opções

```
nosso-code-companion --pasta "C:\projetos"     já autoriza uma pasta
nosso-code-companion --porta 47822             outra porta (se a 47821 estiver ocupada)
nosso-code-companion revoke                    apaga os pareamentos
nosso-code-companion iniciar-com-o-computador ligar|desligar
```

Requer .NET 8 ou mais novo.
