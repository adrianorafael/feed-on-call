# API

Todas as rotas abaixo só existem na instalação. Na demonstração, respondem 404.

| Rota | Quem chama | Credencial |
| --- | --- | --- |
| `POST /api/v1/entrada/{identificador}` | Ferramentas de observabilidade e FeedSM | Endereço secreto, mais token ou assinatura |
| `GET /api/v1/entrada/{identificador}` | Quem configura, para conferir o endereço | Endereço secreto |
| `POST /api/interno/tique` | Agendador, a cada minuto | `Authorization: Bearer <CRON_SECRET>` |
| `GET /api/saude` | Monitor externo | Nenhuma |

## Entrada de alertas

### Credencial

Cada origem tem um endereço próprio, que só aparece uma vez. Se a origem exige token, ele vai em um destes lugares:

- `Authorization: Bearer <token>`
- `X-OnCall-Token: <token>`
- `Authorization: Basic`, com qualquer usuário e o token como senha (SAP Cloud ALM)
- `routing_key` no corpo, só na Events API v2

Algumas ferramentas assinam a chamada:

| Ferramenta | Como conferimos |
| --- | --- |
| Sentry | `Sentry-Hook-Signature`, HMAC-SHA256 do corpo. Chamada sem assinatura é recusada, e sem segredo guardado também, a não ser que a origem exija token |
| Grafana | `X-Grafana-Alerting-Signature`. Para assinar também a hora, use o nome `X-Grafana-Alerting-Timestamp` no ponto de contato. Sem assinatura, vale o token |
| FeedSM | `X-FeedSM-Assinatura` e `X-FeedSM-Timestamp`. Sempre obrigatória |
| CloudWatch | Assinatura RSA do SNS, versão 1 ou 2. O primeiro tópico inscrito é confirmado sozinho e vira o único aceito; para trocar de tópico, gere outro endereço. Mensagem com mais de 2 horas é recusada |

Hora com mais de 5 minutos de diferença é recusada.

### Sufixos do endereço

| Sufixo | Efeito |
| --- | --- |
| `/encerrar` | Trata todo sinal do corpo como resolvido |
| `/v1/logs` | Igual ao endereço puro. É o caminho do OTLP |
| `/v2/enqueue` | Igual ao endereço puro. É o caminho da Events API v2 |

### Corpo

JSON de até 1 MB, também depois de descompactar. `Content-Encoding: gzip` é aceito e protobuf não. Os primeiros 200 sinais são tratados e a resposta diz quantos ficaram de fora em `cortados`.

Formato próprio:

```json
{
  "situacao": "disparado",
  "chave": "disco-srv-01",
  "titulo": "Disco com 95% de uso",
  "severidade": "critica",
  "servico": "ERP",
  "recurso": "srv-01"
}
```

Para resolver, repita a `chave` com `"situacao": "resolvido"`. O modelo de cada ferramenta aparece na tela Integrações.

### Resposta

```json
{
  "recebidos": 1,
  "criados": 1,
  "repetidos": 0,
  "reabertos": 0,
  "resolvidos": 0,
  "ignorados": 0,
  "alertas": ["ALR0000123"],
  "externalId": "0b6c1a52-7f0d-4a55-9d0b-0f6a3a1f2c11",
  "externalNumber": "ALR0000123"
}
```

`externalId` e `externalNumber` são do primeiro alerta da chamada, como o SAP Cloud ALM espera. Corpo aceito em que nenhum sinal foi reconhecido devolve `recebidos: 0` e um `aviso`. OpenTelemetry recebe `{}` e a Events API v2 recebe 202 com `status`, `message` e `dedup_key`.

| Código | Motivo | Tentar de novo? |
| --- | --- | --- |
| 200, 202 | Gravado | Não |
| 400 | JSON inválido | Não |
| 401 | Credencial recusada | Não |
| 404 | Endereço desconhecido, desligado ou trocado | Não |
| 413 | Mais de 1 MB | Não |
| 415 | Protobuf | Não |
| 429 | Mais de 300 chamadas em um minuto nesta origem | Sim, depois de `Retry-After` |
| 502 | A AWS não confirmou a inscrição do tópico | Sim |
| 503 | Não deu para gravar | Sim |

Repetir a mesma chamada soma uma ocorrência ao alerta aberto e não cria outro. No FeedSM e no CloudWatch, um disparo mais antigo do que a resolução já recebida é ignorado.

## Motor

`POST /api/interno/tique` decide quem avisar, envia e grava o resultado. Devolve só contagens: `{"avisos": 2, "falhas": 0, "feedsm": 1}`. Pode rodar duas vezes no mesmo minuto sem avisar em dobro. A entrada de um alerta também aciona o motor logo depois da resposta. O agendador cobre o resto.

Para rodar à mão, com o segredo numa variável do terminal:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://SEU-ENDERECO/api/interno/tique
```

## Saída para o FeedSM

Webhook genérico versão 1, com `Authorization: Bearer`. Se falhar, tenta de novo em 1, 5, 15, 60 e 240 minutos. Depois disso, a linha do tempo do alerta registra a desistência e o botão de abrir incidente volta a funcionar. A resolução espera o disparo do mesmo alerta ser entregue.

## Canal webhook

O canal do tipo webhook manda um POST com `versao`, `id`, `titulo`, `link` e `dados`. Com o segredo de assinatura preenchido, vão também `x-oncall-timestamp` e `x-oncall-assinatura: v1=<hex>`, o HMAC-SHA256 de `v1:<timestamp>:<corpo>`.

## Saúde

`GET /api/saude` responde 200 com `{"situacao": "ok"}` ou 503 com `{"situacao": "indisponivel"}` quando o banco não responde. Se o motor passa de 5 minutos sem rodar, responde 503 com `{"situacao": "motor_parado"}`: ninguém está sendo avisado. Aponte seu monitor para cá, e faça-o avisar por fora do Feed on-call.
