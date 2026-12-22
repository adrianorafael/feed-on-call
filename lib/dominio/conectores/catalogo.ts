/**
 * Catálogo de conectores (RF-E02 a RF-E04). Cada um converte o corpo da
 * ferramenta para `Sinal`. Ferramenta nova é um item aqui, com exemplo, e o
 * teste do catálogo confere o par disparado e resolvido.
 *
 * `conferencia` diz o que foi lido na documentação oficial em 2026-12-22.
 */
import type { Mapeamento, Prioridade, Sinal } from '../tipos';
import { PRIORIDADES } from '../tipos';
import { caminho, data, etiquetas, link, lista, objeto, primeiro, severidadeDita, sinal, texto, type Objeto } from './leitura';

export type Conector = {
  id: string; nome: string; grupo: 'Monitoramento' | 'Nuvem' | 'Aplicação e logs' | 'Padrões abertos' | 'Outros';
  resumo: string;
  /** Como a ferramenta prova quem é, além do endereço secreto. */
  credencial: 'cabecalho' | 'assinatura' | 'sns' | 'endereco';
  passos: string[]; modelo: string | null; rotuloDoModelo?: string; doc: string; conferencia: string;
  exemplos: { disparado: unknown; resolvido: unknown };
  normalizar: (corpo: unknown, mapeamento: Mapeamento | null) => Sinal[];
};

const json = (v: unknown) => JSON.stringify(v, null, 2);
const prioridade = (v: unknown): Prioridade | null => {
  const p = texto(v).toUpperCase();
  return (PRIORIDADES as readonly string[]).includes(p) ? (p as Prioridade) : p === 'P5' ? 'P4' : null;
};
const situacao = (resolvido: boolean) => (resolvido ? 'resolvido' : 'disparado');

/** Alertmanager e Grafana mandam a mesma lista `alerts`. */
function deAlertmanager(corpo: unknown, prefixo: string): Sinal[] {
  const c = objeto(corpo);
  return lista(c.alerts).map((x) => {
    const a = objeto(x);
    const l = objeto(a.labels);
    const n = objeto(a.annotations);
    return sinal({
      situacao: situacao(primeiro(a.status, c.status) === 'resolved'),
      chave: `${prefixo}:${primeiro(a.fingerprint, json(l))}`,
      titulo: primeiro(n.summary, n.title, l.alertname, c.title), descricao: primeiro(n.description, n.message, c.message),
      severidade: severidadeDita(primeiro(l.severity, l.priority)), prioridade: prioridade(l.priority),
      recurso: primeiro(l.instance, l.host, l.pod, l.node), servico: primeiro(l.service, l.app, l.job), ambiente: primeiro(l.env, l.environment, l.cluster),
      link: link(a.panelURL, a.dashboardURL, a.generatorURL, c.externalURL), ocorridoEm: data(a.startsAt), etiquetas: etiquetas(l),
    });
  });
}

const FORMATO_PROPRIO = {
  situacao: 'disparado', chave: 'srv-db-01:disco', titulo: 'Disco acima de 95% em srv-db-01', descricao: 'Volume /var/lib com 96,4% ocupado.',
  severidade: 'alta', recurso: 'srv-db-01', servico: 'Banco de Pedidos', ambiente: 'producao',
  link: 'https://monitoramento.exemplo.com/host/srv-db-01', etiquetas: { regiao: 'sul' },
};

function deProprio(corpo: unknown): Sinal[] {
  const itens = Array.isArray(corpo) ? corpo : lista(objeto(corpo).sinais).length ? lista(objeto(corpo).sinais) : [corpo];
  return itens.map(objeto).filter((o) => texto(o.titulo) || texto(o.chave)).map((o) => sinal({
    situacao: situacao(/^(resolvido|resolved|ok)$/i.test(texto(o.situacao))), chave: primeiro(o.chave, `${texto(o.recurso)}:${texto(o.titulo)}`),
    titulo: texto(o.titulo), descricao: texto(o.descricao), severidade: severidadeDita(o.severidade), prioridade: prioridade(o.prioridade),
    recurso: texto(o.recurso), servico: texto(o.servico), ambiente: texto(o.ambiente), link: link(o.link), ocorridoEm: data(o.ocorrido_em), etiquetas: etiquetas(o.etiquetas),
  }));
}

const atributos = (v: unknown): Record<string, string> => {
  const saida: Objeto = {};
  for (const x of lista(v)) { const o = objeto(x); const k = texto(o.key); if (k) saida[k] = primeiro(...Object.values(objeto(o.value))); }
  return etiquetas(saida);
};

/** Candidatos de cada campo para adivinhar um JSON desconhecido (RF-E03). */
const PALPITES: Record<Exclude<keyof Mapeamento, 'lista' | 'valoresResolvido'>, RegExp> = {
  titulo: /(^|\.)(title|titulo|summary|subject|alert_?name|event_?name|rule_?name|name|message)$/i,
  descricao: /(^|\.)(description|descricao|details?|body|text|message|reason)$/i,
  chave: /(^|\.)(dedup_?key|fingerprint|incident_?id|alert_?id|problem_?id|event_?id|issue_?id|key|id)$/i,
  severidade: /(^|\.)(severity|severidade|priority|level|criticality)$/i,
  situacao: /(^|\.)(status|state|situacao|action|event_?type|transition)$/i,
  recurso: /(^|\.)(host(name)?|instance|resource|node|server|entity|device|source)$/i,
  servico: /(^|\.)(service(_?name)?|servico|application|app|project|component)$/i,
  link: /(^|\.)(url|link|permalink|web_?url|href|alert_?url)$/i,
};
function achatar(v: unknown, base: string, saida: [string, string][], fundo: number): void {
  if (fundo > 6 || saida.length > 300) return;
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) achatar(x, base ? `${base}.${k}` : k, saida, fundo + 1);
  else if (texto(v)) saida.push([base, texto(v)]);
}

export const RESOLVIDOS_COMUNS = 'resolved, resolvido, ok, closed, recovered, recovery, up, normal, inactive, 0';
/** Sugere um mapeamento a partir de uma amostra. */
export function sugerirMapeamento(amostra: unknown): Mapeamento {
  const raiz = objeto(amostra);
  const nomeDaLista = Array.isArray(amostra) ? '' : Object.keys(raiz).find((k) => /^(alerts?|events?|incidents?|problems?|items|records)$/i.test(k) && typeof lista(raiz[k])[0] === 'object') ?? '';
  const item = Array.isArray(amostra) ? amostra[0] : nomeDaLista ? lista(raiz[nomeDaLista])[0] : amostra;
  const campos: [string, string][] = [];
  achatar(item, '', campos, 0);
  const achar = (r: RegExp) => {
    const nomes = r.source.match(/\(([^()]*(?:\([^()]*\)\??[^()]*)*)\)\$$/)?.[1]?.split('|') ?? [];
    const casam = campos.filter(([c]) => r.test(c));
    const nota = (c: string) => { const u = c.split('.').at(-1)!; const i = nomes.findIndex((n) => new RegExp(`^(${n})$`, 'i').test(u)); return (i < 0 ? 99 : i) * 10 + c.split('.').length; };
    return casam.sort((a, b) => nota(a[0]) - nota(b[0]))[0]?.[0] ?? '';
  };
  return {
    lista: nomeDaLista, titulo: achar(PALPITES.titulo), descricao: achar(PALPITES.descricao), chave: achar(PALPITES.chave), severidade: achar(PALPITES.severidade),
    situacao: achar(PALPITES.situacao), valoresResolvido: RESOLVIDOS_COMUNS, recurso: achar(PALPITES.recurso), servico: achar(PALPITES.servico),
    link: campos.find(([c, v]) => PALPITES.link.test(c) && link(v))?.[0] ?? '',
  };
}

export function porMapeamento(corpo: unknown, m: Mapeamento): Sinal[] {
  const alvo = m.lista ? caminho(corpo, m.lista) : corpo;
  const resolvidos = m.valoresResolvido.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  return (Array.isArray(alvo) ? alvo : [alvo]).filter((x) => x && typeof x === 'object').map((x) => {
    const v = (c: string) => (c ? texto(caminho(x, c)) : '');
    const titulo = v(m.titulo);
    return sinal({
      situacao: situacao(m.situacao !== '' && resolvidos.includes(v(m.situacao).toLowerCase())), chave: v(m.chave) || `${v(m.recurso)}:${titulo}`,
      titulo, descricao: v(m.descricao), severidade: severidadeDita(v(m.severidade)), prioridade: prioridade(v(m.severidade)),
      recurso: v(m.recurso), servico: v(m.servico), link: link(v(m.link)),
    });
  }).filter((s) => s.titulo !== 'Alerta sem título' || s.chave !== ':');
}

const am = (status: string) => ({
  version: '4', status, receiver: 'feed-on-call', groupKey: '{}:{alertname="LatenciaAlta"}', externalURL: 'https://alertmanager.exemplo.com',
  alerts: [{
    status, fingerprint: 'c6eadffa33fcdf37', startsAt: '2026-12-22T12:00:00Z', endsAt: '0001-01-01T00:00:00Z', generatorURL: 'https://prometheus.exemplo.com/graph',
    labels: { alertname: 'LatenciaAlta', severity: 'critical', service: 'API de Pedidos', instance: 'pedidos-7f9c', env: 'producao' },
    annotations: { summary: 'Latência p99 acima de 2 s na API de Pedidos', description: 'p99 em 2,8 s nos últimos 10 minutos.' },
  }],
});
const zabbix = (valor: string) => ({
  evento_id: '482193', valor, atualizacao: '0', titulo: 'PostgreSQL sem conexões livres', severidade: '5', recurso: 'srv-db-01',
  detalhe: 'Conexões em uso: 498 de 500', url: 'https://zabbix.exemplo.com/tr_events.php?triggerid=18311&eventid=482193', etiquetas: '[{"tag":"servico","value":"Banco de Pedidos"}]',
});
const datadog = (transicao: string) => ({
  titulo: '[Triggered] Erros 5xx no checkout', transicao, chave: '1719283746551', prioridade: 'P1', tipo: 'error', texto: 'Taxa de erro em 7,2%',
  link: 'https://app.datadoghq.com/event/event?id=1', host: 'ip-10-0-4-21', etiquetas: 'service:Checkout,env:producao', data: '1782129600000',
});
const dynatrace = (estado: string) => ({
  estado, pid: '-5822417721459324127', id: 'P-24127', titulo: 'Aumento da taxa de falha', impacto: 'SERVICE', entidade: 'CheckoutService',
  detalhes: 'Taxa de falha de 12% em CheckoutService', etiquetas: 'app:Checkout, env:producao', url: 'https://abc12345.live.dynatrace.com',
});
const sns = (estado: string) => ({
  Type: 'Notification', MessageId: '22b80b92-fdea-4c2c-8f9d-bdfb0c7bf324', TopicArn: 'arn:aws:sns:sa-east-1:123456789012:plantao', Subject: `${estado}: "rds-cpu-alta"`, Timestamp: '2026-12-22T12:00:00.000Z',
  SignatureVersion: '2', Signature: '', SigningCertURL: 'https://sns.sa-east-1.amazonaws.com/SimpleNotificationService.pem',
  Message: JSON.stringify({
    AlarmName: 'rds-cpu-alta', AlarmDescription: 'CPU do RDS acima de 90% por 10 minutos', NewStateValue: estado, NewStateReason: 'Threshold Crossed: 2 datapoints were greater than 90.0',
    StateChangeTime: '2026-12-22T12:00:00.000+0000', Region: 'South America (Sao Paulo)', AlarmArn: 'arn:aws:cloudwatch:sa-east-1:123456789012:alarm:rds-cpu-alta',
    Trigger: { MetricName: 'CPUUtilization', Namespace: 'AWS/RDS', Dimensions: [{ name: 'DBInstanceIdentifier', value: 'pedidos-prod' }] },
  }),
});
const azure = (condicao: string) => ({
  schemaId: 'azureMonitorCommonAlertSchema',
  data: {
    essentials: {
      alertId: '/subscriptions/0000/providers/Microsoft.AlertsManagement/alerts/b9569717', alertRule: 'Falhas no Portal do Cliente', severity: 'Sev1', signalType: 'Metric', monitorCondition: condicao,
      monitoringService: 'Application Insights', alertTargetIDs: ['/subscriptions/0000/resourcegroups/portal/providers/microsoft.insights/components/portal-ai'], configurationItems: ['portal-ai'],
      originAlertId: 'b9569717', firedDateTime: '2026-12-22T12:00:00.3713213Z', description: 'Mais de 5% das requisições com falha',
    }, alertContext: {}, customProperties: { servico: 'Portal do Cliente' },
  },
});
const gcp = (state: string) => ({
  version: '1.2',
  incident: {
    incident_id: '0.opqiw61fsv7p', url: 'https://console.cloud.google.com/monitoring/alerting/incidents/0.opqiw61fsv7p', started_at: 1782129600, ended_at: state === 'closed' ? 1782130200 : null, state,
    summary: 'CPU de gke-cluster-1 acima do limite de 0,9, com valor 0,97.', severity: 'Critical', resource_display_name: 'gke-cluster-1', policy_name: 'CPU do cluster', condition_name: 'CPU acima de 90%', policy_user_labels: { servico: 'API de Pedidos' },
  },
});
const sentry = (action: string) => ({
  action, actor: { id: 'sentry', type: 'application' }, installation: { uuid: '7a485448' },
  data: { issue: { id: '4412', title: 'TypeError: preço indefinido', culprit: 'carrinho/total.ts', level: 'error', status: action === 'resolved' ? 'resolved' : 'unresolved', web_url: 'https://exemplo.sentry.io/issues/4412/', project: { slug: 'checkout', name: 'Checkout' }, lastSeen: '2026-12-22T12:00:00Z' } },
});
const elastic = (situ: string) => ({ situacao: situ, regra_id: 'a1b2', regra: 'Falhas de login acima do normal', alerta_id: 'srv-auth-02', grupo: 'custom_threshold.fired', motivo: 'Contagem de falhas em 412, acima de 100', url: 'https://kibana.exemplo.com/app/observability/alerts/rules/a1b2', data: '2026-12-22T12:00:00Z', severidade: 'alta', servico: 'Autenticação' });
const appd = (tipo: string) => ({ tipo, titulo: 'Tempo de resposta normal violado', severidade: 'ERROR', incidente_id: '88213', aplicacao: 'Portal do Cliente', entidade: 'nó web-03', resumo: 'Tempo médio de 4.120 ms', link: 'https://exemplo.saas.appdynamics.com/controller/#/location=APP_INCIDENT_DETAIL' });
const newrelic = (state: string) => ({ issueId: 'b7f1c0', titulo: 'Apdex abaixo de 0,7 no Portal', estado: state, prioridade: 'CRITICAL', link: 'https://radar-api.service.newrelic.com/accounts/1/issues/b7f1c0', entidades: 'Portal do Cliente', criadoEm: '1782129600000' });
const splunk = (s: string) => ({ sid: 'scheduler_admin_search_1', search_name: 'Erros de pagamento por minuto', app: 'search', owner: 'plantao', results_link: 'https://splunk.exemplo.com/app/search/@go?sid=scheduler', result: { host: 'pay-02', service: 'Pagamentos', severity: 'high', status: s, count: '87' } });
const otlp = (nome: string) => ({
  resourceLogs: [{
    resource: { attributes: [{ key: 'service.name', value: { stringValue: 'Checkout' } }, { key: 'host.name', value: { stringValue: 'checkout-5d' } }, { key: 'deployment.environment.name', value: { stringValue: 'producao' } }] },
    scopeLogs: [{ logRecords: [{ timeUnixNano: '1782129600000000000', severityNumber: nome === 'resolvido' ? 9 : 21, severityText: nome === 'resolvido' ? 'INFO' : 'FATAL', body: { stringValue: 'Conexão com o gateway de pagamento recusada' }, attributes: [{ key: 'alert.key', value: { stringValue: 'gateway-recusado' } }, { key: 'alert.status', value: { stringValue: nome } }] }] }],
  }],
});
const pd = (acao: string) => ({ routing_key: 'nao-usado', event_action: acao, dedup_key: 'fila-pedidos', payload: { summary: 'Fila de pedidos com 12 mil mensagens paradas', source: 'rabbit-01', severity: 'critical', component: 'Fila de Pedidos', group: 'producao', custom_details: { fila: 'pedidos' } }, links: [{ href: 'https://rabbit.exemplo.com', text: 'Painel' }] });
const feedsm = (tipo: string) => ({ id_evento: 'evt_9f2a', tipo, ocorrido_em: '2026-12-22T12:00:00Z', instalacao: 'servicos.exemplo.com', dados: { numero: 'INC0004512', titulo: 'VPN não conecta para o time de Vendas', estado: tipo.endsWith('criado') ? 'novo' : 'resolvido', prioridade: 'P2', grupo: 'Service Desk N1', url: 'https://servicos.exemplo.com/incidentes/INC0004512' } });
const generico = (status: string) => ({ alert: { name: 'Certificado TLS vence em 3 dias', id: 'tls-portal', status, severity: 'warning', host: 'portal.exemplo.com', url: 'https://painel.exemplo.com/tls' } });

const sap = (evento: string) => ({ evento, id: '6f3c9a10', titulo: 'IDocs com erro no parceiro de transporte', severidade: 'CRITICAL', servico: 'SAP S/4HANA', categoria: 'Integration Monitoring', recurso: 'PRD 100', descricao: '38 IDocs com situação 51', url: 'https://exemplo.eu10.alm.cloud.sap/', inicio: '2026-12-22T12:00:00Z' });

const MODELO_ZABBIX = `// Administração > Tipos de mídia > Criar > Webhook
// Parâmetros: endereco, evento_id={EVENT.ID}, valor={EVENT.VALUE}, atualizacao={EVENT.UPDATE.STATUS},
// titulo={EVENT.NAME}, severidade={EVENT.NSEVERITY}, recurso={HOST.NAME}, detalhe={EVENT.OPDATA},
// url={TRIGGER.URL}, etiquetas={EVENT.TAGSJSON}
var p = JSON.parse(value);
var endereco = p.endereco;
delete p.endereco;
var req = new HttpRequest();
req.addHeader('Content-Type: application/json');
var resposta = req.post(endereco, JSON.stringify(p));
if (req.getStatus() < 200 || req.getStatus() > 299) { throw 'Feed on-call respondeu ' + req.getStatus(); }
return resposta;`;

export const CATALOGO: readonly Conector[] = [
  {
    id: 'zabbix', nome: 'Zabbix', grupo: 'Monitoramento', resumo: 'Tipo de mídia webhook, com recuperação automática', credencial: 'endereco',
    passos: ['No Zabbix, crie um tipo de mídia Webhook e cole o script ao lado.', 'Crie os parâmetros listados no topo do script. Em `endereco`, cole o endereço desta origem.', 'Associe a mídia a um usuário e crie uma ação de gatilho com operação e operação de recuperação.'],
    modelo: MODELO_ZABBIX, rotuloDoModelo: 'Script do tipo de mídia', doc: 'https://www.zabbix.com/documentation/current/en/manual/config/notifications/media/webhook', conferencia: 'Macros e objeto HttpRequest conferidos na documentação.',
    exemplos: { disparado: zabbix('1'), resolvido: zabbix('0') },
    normalizar: (corpo) => {
      const c = objeto(corpo);
      if (texto(c.atualizacao) === '1') return [];
      let tags: unknown = c.etiquetas;
      if (typeof tags === 'string') try { tags = JSON.parse(tags); } catch { tags = {}; }
      const e = etiquetas(tags);
      return texto(c.evento_id) ? [sinal({ situacao: situacao(texto(c.valor) === '0'), chave: `zabbix:${texto(c.evento_id)}`, titulo: texto(c.titulo), descricao: texto(c.detalhe), severidade: severidadeDita(c.severidade), recurso: texto(c.recurso), servico: primeiro(e.servico, e.service), ambiente: primeiro(e.ambiente, e.env), link: link(c.url), etiquetas: e })] : [];
    },
  },
  {
    id: 'dynatrace', nome: 'Dynatrace', grupo: 'Monitoramento', resumo: 'Notificação de problema por webhook', credencial: 'cabecalho',
    passos: ['Em Settings, abra a integração de notificação de problemas do tipo webhook personalizado.', 'Cole o endereço desta origem e o modelo de corpo ao lado.', 'Acrescente o cabeçalho com o token e deixe ligado o aviso de problema encerrado.'],
    modelo: json({ estado: '{State}', pid: '{PID}', id: '{ProblemID}', titulo: '{ProblemTitle}', impacto: '{ProblemImpact}', entidade: '{ImpactedEntity}', etiquetas: '{Tags}', url: 'https://SEU-AMBIENTE.live.dynatrace.com' }), rotuloDoModelo: 'Corpo personalizado', doc: 'https://docs.dynatrace.com/docs/analyze-explore-automate/notifications-and-alerting/problem-notifications/webhook-integration', conferencia: 'Marcadores conferidos. A documentação só mostra o estado OPEN; tratamos RESOLVED e CLOSED como fim.',
    exemplos: { disparado: dynatrace('OPEN'), resolvido: dynatrace('RESOLVED') },
    normalizar: (corpo) => {
      const c = objeto(corpo);
      const e = etiquetas(c.etiquetas);
      const id = primeiro(c.pid, c.PID, c.id, c.ProblemID);
      const impacto = primeiro(c.impacto, c.ProblemImpact).toUpperCase();
      return id ? [sinal({ situacao: situacao(/^(RESOLVED|CLOSED)$/i.test(primeiro(c.estado, c.State))), chave: `dynatrace:${id}`, titulo: primeiro(c.titulo, c.ProblemTitle), descricao: primeiro(c.detalhes, c.id, c.ProblemID), severidade: impacto === 'APPLICATION' || impacto === 'ENVIRONMENT' ? 'critica' : impacto === 'SERVICE' ? 'alta' : 'media', recurso: primeiro(c.entidade, c.ImpactedEntity), servico: primeiro(e.servico, e.service, e.app), ambiente: primeiro(e.ambiente, e.env), link: link(c.url), etiquetas: e })] : [];
    },
  },
  {
    id: 'datadog', nome: 'Datadog', grupo: 'Monitoramento', resumo: 'Integração Webhooks, com ciclo do monitor', credencial: 'cabecalho',
    passos: ['Em Integrations, abra Webhooks e crie um webhook com o endereço desta origem.', 'Cole o modelo no campo Payload e o token em Custom Headers.', 'Cite `@webhook-nome` na mensagem do monitor, também na recuperação.'],
    modelo: json({ titulo: '$ALERT_TITLE', transicao: '$ALERT_TRANSITION', chave: '$ALERT_CYCLE_KEY', prioridade: '$ALERT_PRIORITY', tipo: '$ALERT_TYPE', texto: '$TEXT_ONLY_MSG', link: '$LINK', host: '$HOSTNAME', etiquetas: '$TAGS', data: '$DATE' }), rotuloDoModelo: 'Payload', doc: 'https://docs.datadoghq.com/integrations/webhooks/', conferencia: 'Variáveis e transições conferidas na documentação.',
    exemplos: { disparado: datadog('Triggered'), resolvido: datadog('Recovered') },
    normalizar: (corpo) => {
      const c = objeto(corpo);
      const e = etiquetas(c.etiquetas);
      return texto(c.chave) ? [sinal({ situacao: situacao(/^recovered$/i.test(texto(c.transicao))), chave: `datadog:${texto(c.chave)}`, titulo: texto(c.titulo).replace(/^\[[^\]]*\]\s*/, ''), descricao: texto(c.texto), severidade: severidadeDita(primeiro(c.tipo, c.prioridade)), prioridade: prioridade(c.prioridade), recurso: primeiro(c.host, e.host), servico: primeiro(e.service, e.servico), ambiente: primeiro(e.env, e.ambiente), link: link(c.link), ocorridoEm: data(c.data), etiquetas: e })] : [];
    },
  },
  {
    id: 'grafana', nome: 'Grafana', grupo: 'Monitoramento', resumo: 'Ponto de contato webhook do Grafana Alerting', credencial: 'assinatura',
    passos: ['Em Alerting, crie um ponto de contato do tipo Webhook com o endereço desta origem.', 'Preencha Authorization Header com o token, ou ligue a assinatura HMAC. Para assinar também a hora, use `X-Grafana-Alerting-Timestamp` como cabeçalho de hora.', 'Use o rótulo `severity` na regra: critical, warning ou info.'],
    modelo: null, doc: 'https://grafana.com/docs/grafana/latest/alerting/configure-notifications/manage-contact-points/integrations/webhook-notifier/', conferencia: 'Corpo e assinatura HMAC-SHA256 conferidos na documentação.',
    exemplos: { disparado: { ...am('firing'), version: '1', title: '[FIRING:1] LatenciaAlta', state: 'alerting' }, resolvido: { ...am('resolved'), version: '1', title: '[RESOLVED] LatenciaAlta', state: 'ok' } },
    normalizar: (c) => deAlertmanager(c, 'grafana'),
  },
  {
    id: 'alertmanager', nome: 'Prometheus Alertmanager', grupo: 'Monitoramento', resumo: 'webhook_config, versão 4', credencial: 'cabecalho',
    passos: ['Acrescente o receptor ao alertmanager.yml com o trecho ao lado.', 'Aponte a rota desejada para `feed-on-call` e recarregue a configuração.'],
    modelo: `receivers:\n  - name: feed-on-call\n    webhook_configs:\n      - url: ENDERECO_DA_ORIGEM\n        send_resolved: true\n        http_config:\n          authorization:\n            type: Bearer\n            credentials: TOKEN_DA_ORIGEM`, rotuloDoModelo: 'alertmanager.yml', doc: 'https://prometheus.io/docs/alerting/latest/configuration/', conferencia: 'Corpo versão 4 conferido na documentação.',
    exemplos: { disparado: am('firing'), resolvido: am('resolved') },
    normalizar: (c) => deAlertmanager(c, 'am'),
  },
  {
    id: 'sap-cloud-alm', nome: 'SAP Cloud ALM', grupo: 'Monitoramento', resumo: 'Situações de evento por webhook e assinatura', credencial: 'cabecalho',
    passos: ['No BTP, crie um destino HTTP com o endereço desta origem e autenticação Basic: usuário `feed-on-call`, senha igual ao token. O Cloud ALM não aceita destino sem autenticação.', 'No Cloud ALM, em External API Management, crie um webhook para o destino, com External Resource Type igual a Incident.', 'Crie um mapeamento Payload based com o modelo ao lado e uma assinatura para o recurso Event Situation, com CREATED, UPDATED e CLOSED. Só o CLOSED usa o caminho `/encerrar`.', 'Confira na lista de propriedades do Cloud ALM os nomes entre `#{ }` antes de ligar.'],
    modelo: json({ structure: { request: { id: '#{id}', titulo: '#{eventName}', severidade: '#{severity}', servico: '#{serviceName}', categoria: '#{category}', descricao: '#{description}', url: '#{url}', inicio: '#{timestamp}' }, response: { externalId: '#{externalId}', externalNumber: '#{externalNumber}' } }, eventTypeMapping: { operationMappings: [{ eventType: 'CREATED', operation: 'POST', path: '', responseRoot: '' }, { eventType: 'UPDATED', operation: 'POST', path: '', responseRoot: '' }, { eventType: 'CLOSED', operation: 'POST', path: '/encerrar', responseRoot: '' }] } }), rotuloDoModelo: 'Mapping rules', doc: 'https://support.sap.com/en/alm/sap-cloud-alm/operations/expert-portal/intelligent-event-processing/integration-ticket-systems.html', conferencia: 'Tipos de evento, resposta e autenticação conferidos. Os nomes das propriedades do evento precisam ser conferidos no seu ambiente.',
    exemplos: { disparado: sap('CREATED'), resolvido: sap('CLOSED') },
    normalizar: (corpo) => { const c = objeto(corpo); const id = primeiro(c.id, c.eventSituationId); return id ? [sinal({ situacao: situacao(/^(CLOSED|CONFIRMED|RESOLVED|encerrado)$/i.test(primeiro(c.evento, c.eventType, c.status))), chave: `sap:${id}`, titulo: primeiro(c.titulo, c.eventName, c.name), descricao: primeiro(c.descricao, c.description), severidade: severidadeDita(primeiro(c.severidade, c.severity, c.rating)), recurso: primeiro(c.recurso, c.managedObjectName, c.servico), servico: primeiro(c.servico, c.serviceName), link: link(c.url), ocorridoEm: data(primeiro(c.inicio, c.timestamp)), etiquetas: etiquetas({ categoria: primeiro(c.categoria, c.category) }) })] : []; },
  },
  {
    id: 'newrelic', nome: 'New Relic', grupo: 'Monitoramento', resumo: 'Destino webhook de um workflow', credencial: 'cabecalho',
    passos: ['Crie um destino Webhook com o endereço desta origem e autenticação Bearer com o token.', 'No workflow, cole o modelo ao lado e mantenha o aviso de fechamento.'],
    modelo: json({ issueId: '{{issueId}}', titulo: '{{issueTitle}}', estado: '{{state}}', prioridade: '{{priority}}', link: '{{issuePageUrl}}', entidades: '{{entitiesData.names}}', criadoEm: '{{createdAt}}' }), rotuloDoModelo: 'Payload', doc: 'https://docs.newrelic.com/docs/alerts/get-notified/custom-variables-alert-event-workflows/', conferencia: 'Variáveis, estados e prioridades conferidos na documentação.',
    exemplos: { disparado: newrelic('ACTIVATED'), resolvido: newrelic('CLOSED') },
    normalizar: (corpo) => { const c = objeto(corpo); return texto(c.issueId) ? [sinal({ situacao: situacao(texto(c.estado).toUpperCase() === 'CLOSED'), chave: `newrelic:${texto(c.issueId)}`, titulo: texto(c.titulo), severidade: severidadeDita(c.prioridade), recurso: texto(c.entidades), servico: texto(c.entidades), link: link(c.link), ocorridoEm: data(c.criadoEm) })] : []; },
  },
  {
    id: 'cloudwatch', nome: 'AWS CloudWatch', grupo: 'Nuvem', resumo: 'Alarmes por um tópico SNS assinado', credencial: 'sns',
    passos: ['Crie um tópico SNS com SignatureVersion 2 e uma assinatura HTTPS com o endereço desta origem.', 'O Feed on-call confirma a assinatura sozinho. O primeiro tópico confirmado é o único aceito.', 'No alarme, use o tópico nas ações de ALARM e de OK.'],
    modelo: null, doc: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Notify_Users_Alarm_Changes.html', conferencia: 'Corpo do alarme, campos do SNS e ordem da assinatura conferidos na documentação.',
    exemplos: { disparado: sns('ALARM'), resolvido: sns('OK') },
    normalizar: (corpo) => {
      const envelope = objeto(corpo);
      let m: Objeto = envelope;
      if (typeof envelope.Message === 'string') try { m = objeto(JSON.parse(envelope.Message)); } catch { return []; }
      const estado = texto(m.NewStateValue);
      if (!texto(m.AlarmName) || estado === 'INSUFFICIENT_DATA') return [];
      const gatilho = objeto(m.Trigger);
      const dim = etiquetas(gatilho.Dimensions);
      const arn = texto(m.AlarmArn);
      const regiao = arn.split(':')[3] ?? '';
      return [sinal({ situacao: situacao(estado === 'OK'), chave: `cloudwatch:${arn || texto(m.AlarmName)}`, titulo: primeiro(m.AlarmDescription, m.AlarmName), descricao: texto(m.NewStateReason), severidade: 'alta', recurso: Object.values(dim)[0] ?? texto(m.AlarmName), ambiente: regiao, link: /^[a-z0-9-]+$/.test(regiao) ? `https://${regiao}.console.aws.amazon.com/cloudwatch/home?region=${regiao}#alarmsV2:alarm/${encodeURIComponent(texto(m.AlarmName))}` : '', ocorridoEm: data(texto(m.StateChangeTime).replace(/\+0000$/, 'Z')), etiquetas: { ...dim, ...etiquetas({ metrica: gatilho.MetricName, namespace: gatilho.Namespace, alarme: m.AlarmName }) } })];
    },
  },
  {
    id: 'azure', nome: 'Azure Monitor e Application Insights', grupo: 'Nuvem', resumo: 'Esquema comum de alertas em grupo de ação', credencial: 'endereco',
    passos: ['No grupo de ação, acrescente uma ação Webhook com o endereço desta origem.', 'Ligue "Habilitar o esquema de alerta comum".', 'Para definir o serviço, use a propriedade personalizada `servico` na regra.'],
    modelo: null, doc: 'https://learn.microsoft.com/en-us/azure/azure-monitor/alerts/alerts-common-schema', conferencia: 'Esquema, condição e severidades conferidos na documentação.',
    exemplos: { disparado: azure('Fired'), resolvido: azure('Resolved') },
    normalizar: (corpo) => {
      const d = objeto(objeto(corpo).data);
      const e = objeto(d.essentials);
      const p = etiquetas(d.customProperties);
      return texto(e.alertId) ? [sinal({ situacao: situacao(texto(e.monitorCondition) === 'Resolved'), chave: `azure:${texto(e.alertId)}`, titulo: texto(e.alertRule), descricao: texto(e.description), severidade: severidadeDita(e.severity), recurso: primeiro(lista(e.configurationItems)[0], lista(e.alertTargetIDs)[0]), servico: primeiro(p.servico, p.service), ambiente: primeiro(p.ambiente, p.env), link: link(e.investigationLink, `https://portal.azure.com/#view/Microsoft_Azure_Monitoring_Alerts/AlertDetails.ReactView/alertId/${encodeURIComponent(texto(e.alertId))}`), ocorridoEm: data(e.firedDateTime), etiquetas: { ...p, ...etiquetas({ servicoDeMonitoramento: e.monitoringService, sinal: e.signalType }) } })] : [];
    },
  },
  {
    id: 'gcp', nome: 'Google Cloud Monitoring', grupo: 'Nuvem', resumo: 'Canal de notificação webhook, esquema 1.2', credencial: 'endereco',
    passos: ['Em Alerting, edite os canais de notificação e crie um Webhook com o endereço desta origem.', 'Associe o canal à política de alerta. Para definir o serviço, use o rótulo `servico` na política.'],
    modelo: null, doc: 'https://docs.cloud.google.com/monitoring/support/notification-options', conferencia: 'Esquema 1.2 conferido na documentação.',
    exemplos: { disparado: gcp('open'), resolvido: gcp('closed') },
    normalizar: (corpo) => { const i = objeto(objeto(corpo).incident); const r = etiquetas(i.policy_user_labels, objeto(i.resource).labels); return texto(i.incident_id) ? [sinal({ situacao: situacao(texto(i.state) === 'closed'), chave: `gcp:${texto(i.incident_id)}`, titulo: primeiro(i.condition_name, i.policy_name), descricao: texto(i.summary), severidade: texto(i.severity).toLowerCase() === 'no severity' ? 'media' : severidadeDita(i.severity), recurso: primeiro(i.resource_display_name, i.resource_id), servico: primeiro(r.servico, r.service), link: link(i.url), ocorridoEm: data(i.started_at), etiquetas: r })] : []; },
  },
  {
    id: 'sentry', nome: 'Sentry', grupo: 'Aplicação e logs', resumo: 'Integração interna com assinatura', credencial: 'assinatura',
    passos: ['Em Settings, crie uma Internal Integration com o endereço desta origem em Webhook URL.', 'Ligue o recurso Issue e, para regras, a ação de alerta.', 'Cole aqui o Client Secret da integração. O Sentry assina cada chamada com ele.'],
    modelo: null, doc: 'https://docs.sentry.io/organization/integrations/integration-platform/webhooks/', conferencia: 'Corpos de issue, event_alert e metric_alert e a assinatura conferidos na documentação.',
    exemplos: { disparado: sentry('created'), resolvido: sentry('resolved') },
    normalizar: (corpo) => {
      const c = objeto(corpo);
      const d = objeto(c.data);
      const acao = texto(c.action);
      if (d.metric_alert) {
        const m = objeto(d.metric_alert);
        return [sinal({ situacao: situacao(acao === 'resolved'), chave: `sentry:metrica:${texto(m.id)}`, titulo: primeiro(d.description_title, m.title), descricao: texto(d.description_text), severidade: acao === 'critical' ? 'critica' : 'media', link: link(d.web_url), ocorridoEm: data(m.date_started) })];
      }
      if (d.event) {
        const e = objeto(d.event);
        return [sinal({ chave: `sentry:${texto(e.issue_id)}`, titulo: texto(e.title), descricao: texto(d.triggered_rule), severidade: severidadeDita(e.level), link: link(e.web_url), ocorridoEm: data(e.datetime), etiquetas: etiquetas(e.tags) })];
      }
      const i = objeto(d.issue);
      if (!texto(i.id) || !['created', 'unresolved', 'resolved', 'archived'].includes(acao)) return [];
      const projeto = objeto(i.project);
      return [sinal({ situacao: situacao(acao === 'resolved' || acao === 'archived'), chave: `sentry:${texto(i.id)}`, titulo: texto(i.title), descricao: texto(i.culprit), severidade: severidadeDita(i.level), servico: primeiro(projeto.name, projeto.slug), recurso: texto(projeto.slug), link: link(i.web_url, i.permalink), ocorridoEm: data(i.lastSeen) })];
    },
  },
  {
    id: 'elastic', nome: 'Elastic (Kibana)', grupo: 'Aplicação e logs', resumo: 'Conector Webhook em regras do Kibana', credencial: 'cabecalho',
    passos: ['Crie um conector Webhook com o endereço desta origem e o token em um cabeçalho secreto.', 'Na regra, crie a ação do disparo com o modelo ao lado e outra igual no grupo Recovered, com `situacao` igual a `resolvido`.'],
    modelo: json({ situacao: 'disparado', regra_id: '{{rule.id}}', regra: '{{rule.name}}', alerta_id: '{{alert.id}}', grupo: '{{alert.actionGroup}}', motivo: '{{context.reason}}', url: '{{{rule.url}}}', data: '{{date}}', severidade: 'alta', servico: '' }), rotuloDoModelo: 'Corpo da ação', doc: 'https://www.elastic.co/docs/explore-analyze/alerting/alerts/rule-action-variables', conferencia: 'Variáveis conferidas. `context.reason` depende do tipo da regra.',
    exemplos: { disparado: elastic('disparado'), resolvido: elastic('resolvido') },
    normalizar: (corpo) => { const c = objeto(corpo); return texto(c.regra_id) ? [sinal({ situacao: situacao(/^(resolvido|recovered)$/i.test(primeiro(c.situacao, c.grupo))), chave: `elastic:${texto(c.regra_id)}:${texto(c.alerta_id)}`, titulo: texto(c.regra), descricao: texto(c.motivo), severidade: severidadeDita(c.severidade), recurso: texto(c.alerta_id), servico: texto(c.servico), link: link(c.url), ocorridoEm: data(c.data) })] : []; },
  },
  {
    id: 'appdynamics', nome: 'AppDynamics', grupo: 'Aplicação e logs', resumo: 'Modelo de requisição HTTP em uma política', credencial: 'cabecalho',
    passos: ['Em Alert & Respond, crie um HTTP Request Template com POST para o endereço desta origem.', 'Cole o modelo ao lado como Payload em application/json e o token em Custom Request Headers.', 'Use o modelo como ação da política, também no encerramento da violação.'],
    modelo: json({ tipo: '${latestEvent.eventType}', titulo: '${latestEvent.displayName}', severidade: '${latestEvent.severity}', incidente_id: '${latestEvent.incident.id}', aplicacao: '${latestEvent.application.name}', entidade: '${latestEvent.node.name}', resumo: '${latestEvent.summaryMessage}', link: '${latestEvent.deepLink}' }), rotuloDoModelo: 'Payload', doc: 'https://docs.appdynamics.com/', conferencia: 'Variáveis a conferir no seu controlador: a página oficial não abriu durante a construção.',
    exemplos: { disparado: appd('POLICY_OPEN_CRITICAL'), resolvido: appd('POLICY_CLOSE_CRITICAL') },
    normalizar: (corpo) => { const c = objeto(corpo); const tipo = texto(c.tipo).toUpperCase(); return primeiro(c.incidente_id, c.titulo) ? [sinal({ situacao: situacao(/^POLICY_(CLOSE|CANCELED)/.test(tipo)), chave: `appdynamics:${primeiro(c.incidente_id, `${texto(c.aplicacao)}:${texto(c.titulo)}`)}`, titulo: texto(c.titulo), descricao: texto(c.resumo), severidade: tipo.includes('CRITICAL') ? 'critica' : tipo.includes('WARNING') ? 'media' : severidadeDita(c.severidade), recurso: texto(c.entidade), servico: texto(c.aplicacao), link: link(c.link) })] : []; },
  },
  {
    id: 'splunk', nome: 'Splunk', grupo: 'Aplicação e logs', resumo: 'Ação de alerta webhook', credencial: 'endereco',
    passos: ['No alerta salvo, acrescente a ação Webhook com o endereço desta origem.', 'Devolva na busca os campos `host`, `service` e `severity`. Para resolver sozinho, crie um segundo alerta com `status=resolved` e o mesmo nome.'],
    modelo: null, doc: 'https://help.splunk.com/', conferencia: 'Corpo a conferir no seu ambiente: a página oficial não abriu durante a construção.',
    exemplos: { disparado: splunk('triggered'), resolvido: splunk('resolved') },
    normalizar: (corpo) => { const c = objeto(corpo); const r = objeto(c.result); return texto(c.search_name) ? [sinal({ situacao: situacao(/^(resolved|ok)$/i.test(texto(r.status))), chave: `splunk:${texto(c.search_name)}:${texto(r.host)}`, titulo: texto(c.search_name), descricao: Object.entries(etiquetas(r)).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k}: ${v}`).join('\n'), severidade: severidadeDita(r.severity), recurso: texto(r.host), servico: texto(r.service), link: link(c.results_link), ocorridoEm: data(r._time), etiquetas: etiquetas({ app: c.app }) })] : []; },
  },
  {
    id: 'opentelemetry', nome: 'OpenTelemetry', grupo: 'Padrões abertos', resumo: 'Logs OTLP em JSON, de ERROR para cima', credencial: 'cabecalho',
    passos: ['No Collector, acrescente o exportador ao lado com o endereço desta origem.', 'Filtre antes de exportar: cada registro ERROR ou FATAL vira sinal.', 'Para resolver, emita um registro com os atributos `alert.key` igual e `alert.status` igual a `resolvido`.'],
    modelo: `exporters:\n  otlphttp/feed_on_call:\n    logs_endpoint: ENDERECO_DA_ORIGEM/v1/logs\n    encoding: json\n    headers:\n      authorization: Bearer TOKEN_DA_ORIGEM`, rotuloDoModelo: 'Configuração do Collector', doc: 'https://opentelemetry.io/docs/specs/otlp/', conferencia: 'Transporte, resposta e faixas de severidade conferidos. Protobuf não é aceito.',
    exemplos: { disparado: otlp('disparado'), resolvido: otlp('resolvido') },
    normalizar: (corpo) => lista(objeto(corpo).resourceLogs).flatMap((x) => {
      const r = objeto(x);
      const recurso = atributos(objeto(r.resource).attributes);
      return lista(r.scopeLogs).flatMap((s) => lista(objeto(s).logRecords)).flatMap((y) => {
        const l = objeto(y);
        const a = atributos(l.attributes);
        const n = Number(l.severityNumber) || 0;
        const resolvido = /^(resolvido|resolved|ok)$/i.test(a['alert.status'] ?? '');
        if (n < 17 && !resolvido) return [];
        const corpoDoLog = objeto(l.body);
        const mensagem = primeiro(corpoDoLog.stringValue, a['exception.message'], l.eventName, 'Registro de erro');
        const servico = recurso['service.name'] ?? '';
        return [sinal({ situacao: situacao(resolvido), chave: `otel:${servico}:${a['alert.key'] ?? primeiro(l.eventName, a['exception.type'], mensagem.replace(/\d+/g, '#').slice(0, 120))}`, titulo: mensagem, descricao: a['exception.stacktrace'] ?? '', severidade: n >= 21 ? 'critica' : 'alta', recurso: primeiro(recurso['host.name'], recurso['k8s.pod.name'], recurso['service.instance.id']), servico, ambiente: primeiro(recurso['deployment.environment.name'], recurso['deployment.environment']), ocorridoEm: data(primeiro(l.timeUnixNano, l.observedTimeUnixNano)), etiquetas: { ...recurso, ...a } })];
      });
    }),
  },
  {
    id: 'events-v2', nome: 'Events API v2', grupo: 'Padrões abertos', resumo: 'O formato do PagerDuty, que muita ferramenta já sabe enviar', credencial: 'cabecalho',
    passos: ['Na ferramenta que já fala com o PagerDuty, troque o endereço do serviço pelo desta origem.', 'Mande `event_action` com trigger e resolve, sempre com o mesmo `dedup_key`.'],
    modelo: json(pd('trigger')), rotuloDoModelo: 'Exemplo de corpo', doc: 'https://docs.pagerduty.com/developer/send-alert-event', conferencia: 'Campos obrigatórios e ações conferidos na documentação. O acknowledge é aceito e ignorado.',
    exemplos: { disparado: pd('trigger'), resolvido: pd('resolve') },
    normalizar: (corpo) => { const c = objeto(corpo); const p = objeto(c.payload); const acao = texto(c.event_action); return acao === 'trigger' || acao === 'resolve' ? [sinal({ situacao: situacao(acao === 'resolve'), chave: `pd:${primeiro(c.dedup_key, `${texto(p.source)}:${texto(p.summary)}`)}`, titulo: texto(p.summary), severidade: severidadeDita(p.severity), recurso: texto(p.source), servico: texto(p.component), ambiente: texto(p.group), link: link(objeto(lista(c.links)[0]).href, c.client_url), ocorridoEm: data(p.timestamp), etiquetas: etiquetas(p.custom_details, { classe: p.class }) })] : []; },
  },
  {
    id: 'feedsm', nome: 'FeedSM', grupo: 'Outros', resumo: 'Incidentes do FeedSM que precisam de plantão', credencial: 'assinatura',
    passos: ['No FeedSM, em Administração e Integrações, crie um webhook de saída com o endereço desta origem.', 'Marque os eventos incidente.criado, incidente.resolvido e incidente.fechado.', 'Cole aqui o segredo que o FeedSM mostrar. Ele começa com `whsec_`.'],
    modelo: null, doc: '', conferencia: 'Contrato conferido no código do FeedSM 0.22.0.',
    exemplos: { disparado: feedsm('incidente.criado'), resolvido: feedsm('incidente.resolvido') },
    normalizar: (corpo) => { const c = objeto(corpo); const d = objeto(c.dados); const tipo = texto(c.tipo); return /^INC\d{7,12}$/.test(texto(d.numero)) && /^incidente\.(criado|resolvido|fechado)$/.test(tipo) ? [sinal({ situacao: situacao(tipo !== 'incidente.criado'), chave: `feedsm:${texto(d.numero)}`, titulo: texto(d.titulo), prioridade: prioridade(d.prioridade), severidade: severidadeDita(d.prioridade), recurso: texto(d.numero), link: link(d.url), ocorridoEm: data(c.ocorrido_em), etiquetas: etiquetas({ grupo: d.grupo, incidente: d.numero }) })] : []; },
  },
  {
    id: 'proprio', nome: 'Formato do Feed on-call', grupo: 'Outros', resumo: 'JSON simples, para scripts e sistemas internos', credencial: 'cabecalho',
    passos: ['Mande um POST com o corpo ao lado.', 'Repita com a mesma `chave` e `situacao` igual a `resolvido` quando o problema acabar.'],
    modelo: json(FORMATO_PROPRIO), rotuloDoModelo: 'Corpo', doc: '', conferencia: 'Formato definido por nós.',
    exemplos: { disparado: FORMATO_PROPRIO, resolvido: { ...FORMATO_PROPRIO, situacao: 'resolvido' } },
    normalizar: deProprio,
  },
  {
    id: 'generico', nome: 'Outra ferramenta', grupo: 'Outros', resumo: 'Qualquer JSON: cole uma amostra e ligue os campos', credencial: 'cabecalho',
    passos: ['Cole uma amostra do que a ferramenta envia. Sugerimos os campos e você confere.', 'Teste com um disparo e com uma resolução antes de ligar.'],
    modelo: null, doc: '', conferencia: 'Depende da sua amostra.',
    exemplos: { disparado: generico('firing'), resolvido: generico('resolved') },
    normalizar: (corpo, m) => porMapeamento(corpo, m ?? sugerirMapeamento(corpo)),
  },
];

export const conector = (id: string): Conector => CATALOGO.find((c) => c.id === id) ?? CATALOGO.at(-1)!;
export const nomeDoConector = (id: string) => (id === 'manual' ? 'Aberto à mão' : id === 'sinal-de-vida' ? 'Sinal de vida' : conector(id).nome);

/** Teto por chamada (RF-E09). Quem chama avisa quando cortou. */
export const MAXIMO_DE_SINAIS = 200;
export function normalizar(id: string, corpo: unknown, m: Mapeamento | null): Sinal[] {
  return conector(id).normalizar(corpo, m).slice(0, MAXIMO_DE_SINAIS);
}
