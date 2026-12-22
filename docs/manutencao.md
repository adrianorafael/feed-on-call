# Manutenção

## Onde mudar

| Quero | Mudo |
|---|---|
| Nova ferramenta de entrada | `lib/dominio/conectores/catalogo.ts` |
| Novo meio de aviso | `lib/dominio/tipos.ts`, `lib/servidor/envio.ts`, `components/ui.tsx` |
| Texto dos avisos | `lib/dominio/mensagens.ts` |
| Quem pode o quê | `impedimento` em `lib/dominio/comandos.ts` e as políticas do banco, juntos |
| Tempo de tentativa e de retomada | constantes de `lib/dominio/motor.ts` |
| Empresa da demonstração | `lib/dominio/exemplo.ts` |

## Rotina

- **Todo mês:** mande um alerta de teste P1 e confira se ele chega ao telefone de quem está de plantão.
- **Todo mês:** olhe os períodos sem ninguém em Escalas.
- **Antes de atualizar o Next ou o Supabase:** leia o guia da versão e rode todos os testes.
- **A cada mudança no design do FeedSM:** siga a última seção do [design system](design-system.md).

## Diagnóstico

| Sintoma | Confira |
|---|---|
| "O motor de avisos está parado" | Se o agendamento chama `/api/interno/tique` e se o `CRON_SECRET` é o mesmo |
| Ferramenta recebe 404 | O endereço da origem. Se foi trocado, o antigo para na hora |
| Ferramenta recebe 401 | O token ou o segredo de assinatura, e o relógio do servidor dela |
| Alerta chegou e ninguém foi avisado | A aba Avisos do alerta. Depois: silêncio, manutenção, buraco na escala e contatos da pessoa |
| Incidente sem número do INC | Se o webhook de saída do FeedSM aponta para a origem FeedSM |
| Código de acesso não chega | Se a pessoa está ativa e se o modelo de e-mail mostra `{{ .Token }}` |

## Dívida conhecida

- O estado aberto é lido inteiro a cada gravação, uma por vez. Medido aqui com 10 mil alertas: perto de 0,8 s por gravação.
- A troca da chave de cifra não é gradual.
- Relatórios cobrem os mil alertas mais recentes. A tela avisa quando isso corta o período.
