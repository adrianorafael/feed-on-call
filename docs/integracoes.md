# Integrações

## Entrada: ferramentas de observabilidade

Qualquer ferramenta que faça um POST com JSON serve. As da tabela já vêm com conector. As demais usam o conector genérico: cole um corpo de exemplo e o app sugere o mapeamento.

| Ferramenta | Como manda | Conferência |
|---|---|---|
| Zabbix, Dynatrace, Datadog, Grafana, Prometheus Alertmanager, New Relic, Elastic | Webhook com o modelo que a tela mostra | formato da documentação oficial |
| AWS CloudWatch | Assinatura SNS, com confirmação automática | assinatura e formato da documentação oficial |
| Azure Monitor e Application Insights | Action group com esquema comum | formato da documentação oficial |
| Google Cloud Monitoring | Canal de webhook | formato da documentação oficial |
| Sentry | Integração interna, com assinatura | formato da documentação oficial |
| OpenTelemetry | OTLP/HTTP em JSON, em `/v1/logs` | formato da documentação oficial |
| PagerDuty Events API v2 | Quem já manda ao PagerDuty troca só o endereço | formato da documentação oficial |
| SAP Cloud ALM | Webhook com destino Basic no BTP | parcial: faltam os nomes das propriedades do evento |
| AppDynamics, Splunk | Webhook com modelo | **não conferido**: a documentação não abriu |

Nenhum conector foi testado contra a ferramenta de verdade. O que os testes cobrem é o formato de cada exemplo.

### Conectar uma ferramenta

1. Em **Integrações**, escolha a ferramenta e dê um nome à origem.
2. Copie o endereço e o token. Eles aparecem uma vez só. Se perder, gere outros.
3. Siga os passos da tela.
4. Mande um exemplo e confira o alerta. Depois, mande o resolvido.
5. Ligue o **sinal de vida** se a ferramenta manda batimento: a falta dele abre um alerta.

### SAP Cloud ALM

Do lado do SAP:

1. **BTP.** Crie um destino do tipo HTTP, proxy Internet, com a URL da origem e autenticação Basic. O usuário é `feed-on-call` e a senha é o token. O SAP não aceita destino sem autenticação.
2. **Webhook.** Em Administration, External API Management, crie um webhook para esse destino com External Resource Type "Incident".
3. **Mapeamento.** Crie um mapeamento "Payload based" e cole o modelo da tela.
4. **Assinatura.** Ligue CREATED, UPDATED e CLOSED ao recurso Event Situation. CLOSED usa o caminho `/encerrar`.

A resposta traz `externalId` e `externalNumber`, que o SAP exige. Os nomes entre `#{ }` no modelo são uma sugestão: confira na lista de propriedades do seu ambiente antes de ligar.

## Saída: avisos

Ligação, SMS e WhatsApp (Twilio), Telegram, e-mail (Resend), push (IFTTT), Slack, Microsoft Teams e webhook. Cada canal guarda o próprio segredo, cifrado. Use **Testar** depois de salvar.

## FeedSM

O Feed on-call abre e resolve incidentes no FeedSM pelos webhooks que o FeedSM já tem. Não é preciso mudar nada lá.

**Do Feed on-call para o FeedSM**

1. No FeedSM, crie um webhook de entrada genérico, versão 1.
2. Em Integrações, FeedSM, informe o endereço dele e o token.
3. Escolha as prioridades que abrem incidente. O padrão é só P1.

| Prioridade | Impacto | Urgência |
|---|---|---|
| P1 | alto | alta |
| P2 | alto | média |
| P3 | médio | média |
| P4 | baixo | baixa |

**Do FeedSM para o Feed on-call**

O FeedSM responde ao pedido sem dizer o número do incidente. Para o `INC` aparecer no alerta, crie no FeedSM um webhook de saída para `incidente.criado`, apontando para o endereço que a tela mostra, e salve aqui o segredo de assinatura.

Falha no FeedSM nunca atrasa o plantão: o pedido vai para uma fila própria e tenta de novo.

## Vindo de outra ferramenta de plantão

| Você usava | Aqui se chama |
|---|---|
| PagerDuty: service, escalation policy, Events API v2 | serviço, política, conector PagerDuty Events API v2 |
| Opsgenie: heartbeat, routing rule | sinal de vida, regra de roteamento |
| Splunk On-Call (VictorOps): timeline, take on-call | linha do tempo, assumir plantão |
| Moogsoft: situation | alerta principal com relacionados |
