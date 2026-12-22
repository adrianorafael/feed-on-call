# Feed on-call

Recebe alertas de qualquer ferramenta de observabilidade, descobre quem está de plantão e avisa até alguém assumir. Trabalha junto com o FeedSM e funciona sozinho.

- **Entrada:** Zabbix, Dynatrace, Datadog, Grafana, Prometheus, New Relic, CloudWatch, Azure, Google Cloud, Sentry, Elastic, AppDynamics, Splunk, SAP Cloud ALM, OpenTelemetry, PagerDuty Events API v2 e qualquer outra que mande JSON por HTTP.
- **Plantão:** escalas com camadas, substituições e buracos à vista.
- **Escalonamento:** passos com tempo, repetição e prévia de quem seria avisado.
- **Avisos:** ligação, SMS, WhatsApp, Telegram, e-mail, push, Slack, Teams e webhook.
- **Resposta:** assumir pelo link do aviso, sala de crise e pós-incidente.
- **FeedSM:** abre e resolve incidentes, e mostra o número do INC no alerta.

## Ver funcionando

Precisa de Node 22.18 ou 24.3 em diante. Não precisa de banco nem de credencial.

```bash
npm ci
git config core.hooksPath .githooks
npm run dev
```

Abra http://localhost:3000. A demonstração usa uma empresa fictícia, guarda tudo no navegador e recomeça ao recarregar.

## Instalar de verdade

1. Crie um projeto no Supabase e aplique `supabase/migrations`, na ordem. Depois dê senha ao papel `oncall_app`, como explica [Banco de dados](docs/banco-de-dados.md#instalar).
2. No Supabase, mude o e-mail de login para mostrar `{{ .Token }}`. O padrão manda só um link, e o app pede o código.
3. Copie `.env.example` para `.env.local`, preencha e use `FEEDONCALL_MODO=instalacao`.
4. Crie o primeiro administrador: `node --env-file=.env.local scripts/primeiro-administrador.mjs "Nome" email`.
5. Publique. O `vercel.json` já agenda o motor a cada minuto. Fora da Vercel, chame `POST /api/interno/tique` com `Authorization: Bearer <CRON_SECRET>` a cada minuto.
6. Em Integrações, crie a primeira origem, mande o exemplo e confira o aviso chegando.

Só confie no plantão depois do passo 6 com um telefone de verdade.

## Comandos

| Comando | O que faz |
|---|---|
| `npm test` | Regras, entrada, assinaturas, motor e envios |
| `npm run test:banco` | Migrações do zero, RLS e concorrência num Postgres local temporário |
| `npm run test:instalacao` | A instalação de ponta a ponta, com banco, login, três papéis e motor, sem serviço externo |
| `npm run build && npm run test:telas` | Todas as telas em 1280 e 360 px, claro e escuro, com a CSP bloqueando |
| `npm run lint` e `npm run typecheck` | Camadas e tipos |
| `npm run scan` | Segredo, SQL montado à mão, linguagem e documentação |

## Documentação

| Documento | Para quê |
|---|---|
| [Especificação](specs/0001-feed-on-call.md) | O que o produto faz e o que ficou fora |
| [Design system](docs/design-system.md) | O que vem do FeedSM e o que o plantão acrescenta |
| [Integrações](docs/integracoes.md) | Ligar ferramentas, avisos e o FeedSM |
| [Arquitetura](docs/arquitetura.md) | Camadas, caminho de um alerta e limites |
| [API](docs/api.md) | Entrada, respostas e motor |
| [Banco de dados](docs/banco-de-dados.md) | Papéis, tabelas, RLS e instalação |
| [Segurança](docs/seguranca.md) | Segredos, permissões e o que fazer se vazar |
| [Manutenção](docs/manutencao.md) | Onde mudar e como diagnosticar |
| [Roteiro de testes](qa/roteiro-de-testes.md) | O que é automático e o que só se confere à mão |
