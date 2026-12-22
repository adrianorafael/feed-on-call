# 0001. Feed on-call: plantão e resposta a alertas

| | |
| --- | --- |
| Estado | Aprovada pelo pedido de planejar e implementar |
| Data | 2026-12-22 |
| Versão alvo | 0.1.0 |
| Nível de segurança | N3: dados pessoais de terceiros (telefone, horário de trabalho) e credenciais de outros sistemas |
| Origem | Reescrita do Command Center for Dynatrace 2.6.1, sem a plataforma Dynatrace |

## 1. Problema

Um alerta só serve se chegar à pessoa certa, no horário certo, e se alguém disser "é meu". O Command Center resolve isso dentro da Dynatrace, com o design dela, os dados dela e o login dela. Quem usa Zabbix, Datadog ou CloudWatch fica de fora, e quem usa o FeedSM precisa copiar o alerta para o incidente à mão.

O Feed on-call é o mesmo trabalho como produto próprio: recebe alerta de qualquer ferramenta de observabilidade, aciona o plantão e conversa com o FeedSM.

## 2. Referências de produto

| Produto | O que trazemos | Onde fica |
| --- | --- | --- |
| Command Center | Escalas em camadas, simulação de escalonamento, checagem de prontidão da equipe | Escalas, Escalonamento, Equipes |
| PagerDuty | Events API v2 como formato aceito, urgência alta e baixa, pós-incidente | Entrada, Meu plantão, Salas de crise |
| VictorOps (Splunk On-Call) | Linha do tempo única do alerta, assumir o plantão de alguém com um clique | Alerta, Escalas |
| Opsgenie | Sinal de vida: a falta de notícia da ferramenta também é alerta | Integrações |
| Moogsoft | Correlação: vários alertas do mesmo problema viram um acionamento só | Serviços e roteamento, Alerta |

## 3. Quem usa

| Papel | Faz |
| --- | --- |
| Responsável | Recebe o aviso, assume, adia, resolve, anota, troca o próprio plantão |
| Gestor da equipe | Tudo o que o responsável faz, mais escalas e membros da própria equipe |
| Administrador | Tudo, inclusive integrações, políticas, serviços e configurações |
| Observador | Só leitura |

## 4. Vocabulário

| Termo | Significado |
| --- | --- |
| Alerta | O registro criado a partir de um ou mais sinais. Número `ALR0000123` |
| Sinal | Uma chamada recebida de uma ferramenta |
| Origem | Uma ferramenta cadastrada, com endereço e credencial próprios |
| Assumir | Dizer que o alerta é seu. Para o escalonamento |
| Ciclo | Uma volta do escalonamento, do disparo até alguém assumir |
| Escala | Quem está de plantão, em camadas |
| Política | Quem é avisado, em que ordem e com que espera |

Prioridades iguais às do FeedSM: P1 Crítica, P2 Alta, P3 Média, P4 Baixa.

| Feed on-call | FeedSM |
| --- | --- |
| disparado | novo |
| em_atendimento | em_atendimento |
| adiado | em_espera |
| resolvido | resolvido |

## 5. Requisitos

### 5.1 Entrada (RF-E)

- **RF-E01.** Cada origem tem um endereço próprio, `POST /api/v1/entrada/{identificador}`. O identificador tem 32 bytes aleatórios, aparece uma vez e o banco guarda só o resumo SHA-256.
- **RF-E02.** Conectores de catálogo: Zabbix, Dynatrace, Datadog, Grafana, Prometheus Alertmanager, Elastic (Kibana), Sentry, AppDynamics, AWS CloudWatch, Azure Monitor (inclui Application Insights), Google Cloud Monitoring, New Relic, Splunk, SAP Cloud ALM, OpenTelemetry (OTLP/HTTP JSON), Events API v2 e webhook do FeedSM.
- **RF-E02a.** O sufixo `/encerrar` no endereço força a resolução, para ferramenta que não consegue mudar o corpo. A resposta traz `externalId` e `externalNumber`, exigidos pelo SAP Cloud ALM.
- **RF-E03.** Ferramenta fora do catálogo entra pelo formato próprio (JSON documentado) ou pelo mapeador: a pessoa cola uma amostra e diz de que campo sai cada informação. O conector genérico tenta adivinhar o mapeamento.
- **RF-E04.** Todo conector converte para um único formato interno. Nada depois da entrada sabe de que ferramenta veio o sinal.
- **RF-E05.** Credencial extra quando a ferramenta permite: token no cabeçalho, assinatura HMAC (Sentry, Grafana, FeedSM) ou assinatura do SNS (CloudWatch).
- **RF-E06.** A mesma chave de deduplicação num alerta aberto soma ocorrência. Num alerta resolvido há pouco (padrão 15 min), reabre em ciclo novo. Senão, cria.
- **RF-E07.** Aviso de resolução da ferramenta resolve o alerta. Falta de aviso nunca resolve.
- **RF-E08.** Sinal de vida: a origem pode ter um prazo. Sem notícia dentro dele, o Feed on-call abre um alerta próprio, e resolve quando a ferramenta volta.
- **RF-E09.** Corpo acima de 1 MB, JSON inválido e credencial errada são recusados sem dizer mais do que o necessário. Até 200 sinais por chamada e 300 chamadas por minuto por origem.

### 5.2 Roteamento e correlação (RF-R)

- **RF-R01.** Regras em ordem, a primeira que casa vence. Condições sobre título, descrição, recurso, serviço, ambiente, severidade, ferramenta, origem e etiquetas.
- **RF-R02.** A regra pode definir serviço, equipe, política, prioridade, silenciar e abrir incidente no FeedSM.
- **RF-R03.** Prioridade: regra, depois a informada pela ferramenta, depois a severidade, depois o padrão do serviço, quando a ferramenta não diz a gravidade. A mesma chave que volta mais grave sobe a prioridade; ela nunca desce sozinha.
- **RF-R04.** Expressão regular com repetição aninhada é recusada no cadastro, e o texto comparado tem no máximo 2.000 caracteres.
- **RF-R05.** Correlação: alerta novo do mesmo serviço, dentro da janela configurada (padrão 10 min), entra como relacionado do que já está aberto e não aciona ninguém de novo. Se for mais grave que o principal, aciona mesmo assim, inclusive quando fica mais grave depois.
- **RF-R06.** O testador mostra que regra casa, que serviço, equipe, política e prioridade resultam.

### 5.3 Plantão (RF-P)

- **RF-P01.** Escala em camadas. Rotação diária, semanal ou a cada N horas, com hora de troca, fuso e restrição por dia e horário. A camada de cima vence.
- **RF-P02.** Substituição vence toda camada. Entre duas, vale a mais recente.
- **RF-P03.** Mudança de horário de verão respeita a hora local da troca.
- **RF-P04.** "Assumir plantão" cria uma substituição por 1, 4, 8 ou 12 horas.
- **RF-P05.** Pessoa desativada não conta como cobertura. Buraco na escala aparece na linha do plantão e na prontidão da equipe.

### 5.4 Escalonamento e avisos (RF-A)

- **RF-A01.** Política com até 10 passos, espera entre eles, repetição de até 5 vezes. Alvos: escala, pessoa, equipe ou canal.
- **RF-A02.** Quem está de plantão é decidido no instante do passo, não no do alerta.
- **RF-A03.** Cada pessoa define a própria sequência de contatos para urgência alta (P1 e P2) e baixa (P3 e P4). Sem sequência, vale todo contato na hora.
- **RF-A04.** Horário de silêncio por pessoa: segura ou usa a sequência de urgência baixa. P1 nunca espera. Se a prioridade sobe e ninguém assumiu, o escalonamento recomeça.
- **RF-A05.** Cada aviso tem chave única (alerta, ciclo, passo, pessoa, meio, tentativa). Rodar o motor duas vezes não avisa duas vezes.
- **RF-A06.** Falha repete até 3 vezes. Aviso preso há mais de 3 minutos conta como falha.
- **RF-A07.** Meios: SMS, voz e WhatsApp (Twilio), Telegram, e-mail (Resend), push (IFTTT), Slack, Teams e webhook.
- **RF-A08.** O aviso traz um link assinado para assumir sem login. O link abre uma página; só o botão assume. Vale 24 horas e só para aquele alerta, ciclo e pessoa.
- **RF-A09.** Manutenção do serviço e silêncio geral param o relógio do escalonamento, que continua de onde parou. Vale o mesmo se o motor ficar mais de 10 minutos sem rodar. "Escalar agora" e "Reabrir" avisam mesmo em silêncio.

### 5.5 Resposta (RF-S)

- **RF-S01.** Assumir, resolver, adiar, escalar agora, chamar pessoa, mudar prioridade, anotar, reabrir. Em lote: assumir e resolver.
- **RF-S02.** Tudo entra na linha do tempo com autor e hora. Nada sai dela.
- **RF-S03.** Sala de crise: link da reunião, comandante, alertas, anotações, encerramento e pós-incidente com ações.

### 5.6 FeedSM (RF-F)

- **RF-F01.** Saída pelo webhook de entrada do FeedSM, payload genérico versão 1, `status` `disparado` e `resolvido`, `chave_deduplicacao` `feed-on-call:<número>`.
- **RF-F02.** Impacto e urgência saem da prioridade pela matriz RN-300: P1 alto/alta, P2 alto/media, P3 medio/media, P4 baixo/baixa.
- **RF-F03.** O que dispara o envio: prioridade escolhida nas configurações, regra de roteamento ou botão no alerta.
- **RF-F04.** Entrada pelo webhook de saída do FeedSM, com `X-FeedSM-Assinatura` conferida e recusa de relógio com mais de 5 minutos.
- **RF-F05.** Falha no FeedSM nunca atrasa o plantão: fila própria, com novas tentativas.
- **RF-F06.** Alerta originado no FeedSM não volta para o FeedSM. Alerta reaberto manda um disparo novo, e o FeedSM reabre o incidente ou cria outro.

### 5.7 Telas (RF-T)

Agora, Alertas, Alerta, Salas de crise, Escalas, Equipes, Escalonamento, Serviços e roteamento, Integrações, Relatórios, Configurações, Meu plantão, Ajuda, Entrar e Responder. Cada uma funciona em 1280 e 360 px, claro e escuro, só pelo teclado.

### 5.8 Modos

- **Demonstração.** Sem banco e sem credencial. Os dados vivem no navegador e a faixa no topo diz isso. Nenhum aviso sai de verdade.
- **Instalação.** Postgres com RLS, login por código no e-mail, motor a cada minuto.

As duas usam as mesmas regras em `lib/dominio`.

## 6. Fora da 0.1.0

Aplicativo de celular, confirmação por resposta de SMS, status page pública, importação de escalas do PagerDuty e do Opsgenie, SSO SAML e OTLP em protobuf.

## 7. Aceite

1. Um corpo de exemplo de cada conector vira alerta e, depois, resolvido.
2. Alerta P1 sem dono passa pelos três passos da política na hora certa. Assumir para tudo.
3. Rodar o motor duas vezes no mesmo minuto cria os mesmos avisos.
4. Responsável não lê telefone de outro responsável, nem pela API do banco.
5. Token errado, corpo grande e assinatura velha são recusados.
6. As telas não têm rolagem horizontal em 360 px e a CSP não registra violação.
