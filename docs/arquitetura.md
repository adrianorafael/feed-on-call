# Arquitetura

## Visão geral

Um app Next.js e um Postgres (Supabase). As regras de plantão ficam em `lib/dominio`, em funções puras: estado, comando e hora entram, estado novo sai. A demonstração roda essas funções no navegador. A instalação roda as mesmas no servidor, dentro de uma transação. O motivo está no [ADR 0001](decisoes/0001-dominio-unico-e-dois-modos.md).

```mermaid
flowchart LR
  F[Ferramentas] -->|POST| E[api/v1/entrada]
  E --> D[lib/dominio]
  T[Telas] -->|Server Actions| D
  A[Agendador, 1 min] --> M[api/interno/tique] --> D
  D <--> B[(Postgres com RLS)]
  M -->|avisos| P[Twilio, Telegram, Resend, Slack, Teams]
  M -->|incidentes| S[FeedSM]
  S -->|webhook assinado| E
```

## Onde cada parte vive

| Pasta | Responsabilidade | Pode importar |
|---|---|---|
| `lib/dominio` | Regras, sem rede, banco nem relógio | só ela mesma e zod |
| `lib/dados` | Postgres: carregar, travar, gravar a diferença | domínio, env |
| `lib/servidor` | Sessão, ações, entrada, motor, envio | tudo em `lib` |
| `lib/seguranca` | Cifra, assinatura, anti-SSRF, CSP | nada do app |
| `components` | Peças de interface e o provedor de estado | domínio |
| `telas` | Uma por rota | componentes e domínio |
| `app` | Rotas: finas, só ligam | o resto |

O lint barra `lib/dominio` de importar framework, banco ou ambiente.

## O caminho de um alerta

1. A ferramenta faz POST no endereço da origem. O servidor confere token ou assinatura, tamanho e limite.
2. O conector converte o corpo em sinais num formato único.
3. O domínio decide: repetição soma ocorrência, "resolvido" fecha, novo passa pelas regras e pela correlação.
4. O motor, a cada minuto, calcula os passos devidos e grava os avisos. A chave única do aviso impede repetir.
5. Fora da transação, manda os avisos. Depois grava o resultado. Falha tenta de novo, até três vezes.
6. Quem recebe abre o link assinado e assume. O escalonamento para.

## Decisões

[0001](decisoes/0001-dominio-unico-e-dois-modos.md) domínio único e dois modos. [0002](decisoes/0002-identidade-do-feedsm.md) identidade do FeedSM. [0003](decisoes/0003-entrada-agnostica.md) entrada agnóstica.

## Limites conhecidos

- O agendador bate a cada minuto. Um aviso pode sair até um minuto depois da hora.
- Cada escrita carrega o estado aberto e trava as demais. Serve a uma organização com alguns milhares de alertas por mês. Acima disso, o primeiro passo é carregar só o alerta tocado.
- Uma instalação atende uma organização.
