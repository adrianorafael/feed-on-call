/**
 * Dados da demonstração: a empresa fictícia Aurora Alimentos. O histórico sai
 * do próprio motor, então linha do tempo, avisos e relatórios batem entre si.
 */
import { assumir, registrar, resolver } from './alertas';
import { aplicar } from './comandos';
import { RESOLVIDOS_COMUNS } from './conectores/catalogo';
import { sinal } from './conectores/leitura';
import { receber } from './entrada';
import { tique } from './motor';
import { dataDe, local } from './tempo';
import { DIA, HORA, MINUTO, iso, type Aviso, type Contato, type Contexto, type Estado, type Origem, type Papel, type Pessoa, type Servico, type Severidade } from './tipos';

export const EU = 'p-rafael';
const FUSO = 'America/Sao_Paulo';

/** Sequência fixa: a demonstração é a mesma para todo mundo. */
function sorteio(semente: number) {
  let s = semente;
  return () => { s = (s * 1_103_515_245 + 12_345) % 2_147_483_648; return s / 2_147_483_648; };
}

function pessoa(id: string, nome: string, papel: Papel, final: string, extra: Partial<Pessoa> = {}): Pessoa {
  const usuario = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ /g, '.');
  const c: Contato[] = [
    { id: `${id}-voz`, meio: 'voz', valor: `+551190000${final}`, rotulo: 'Celular' },
    { id: `${id}-sms`, meio: 'sms', valor: `+551190000${final}`, rotulo: 'Celular' },
    { id: `${id}-email`, meio: 'email', valor: `${usuario}@aurora.example`, rotulo: 'Trabalho' },
    { id: `${id}-tg`, meio: 'telegram', valor: `7300${final}`, rotulo: 'Telegram' },
  ];
  return {
    id, nome, email: `${usuario}@aurora.example`, papel, fuso: FUSO, ativa: true, contatos: c,
    regrasAlta: [{ aposMin: 0, contatoId: `${id}-tg` }, { aposMin: 0, contatoId: `${id}-sms` }, { aposMin: 2, contatoId: `${id}-voz` }],
    regrasBaixa: [{ aposMin: 0, contatoId: `${id}-tg` }, { aposMin: 10, contatoId: `${id}-email` }],
    silencio: { ativo: false, de: '22:00', ate: '07:00', modo: 'segurar' }, ...extra,
  };
}
const servico = (id: string, nome: string, equipeId: string, descricao: string, extra: Partial<Servico> = {}): Servico => ({
  id, nome, equipeId, descricao, politicaId: null, prioridadePadrao: 'P3', correlacionar: true, manutencoes: [], servicoFeedsm: nome, ...extra,
});
const origem = (id: string, nome: string, conector: string, final: string, criadaEm: string, extra: Partial<Origem> = {}): Origem => ({
  id, nome, conector, final, criadaEm, ativa: true, servicoId: null, mapeamento: null, exigeToken: false, temAssinatura: false, sinalDeVidaMin: null, ultimoSinalEm: iso(Date.parse(criadaEm) + 60 * DIA), recebidos: 0, ...extra,
});

/** O estado antes de qualquer alerta. */
export function cadastroDeExemplo(agora: number): Estado {
  const inicio = dataDe(local(agora, FUSO).dia - 60);
  const criada = iso(agora - 60 * DIA);
  const comercial = [{ dias: [1, 2, 3, 4, 5], de: '08:00', ate: '18:00' }];
  return {
    pessoas: [
      pessoa(EU, 'Rafael Souza', 'administrador', '0101'),
      pessoa('p-juliana', 'Juliana Prado', 'responsavel', '0102'),
      pessoa('p-tiago', 'Tiago Alves', 'responsavel', '0103'),
      pessoa('p-debora', 'Débora Martins', 'responsavel', '0104', { silencio: { ativo: true, de: '22:00', ate: '07:00', modo: 'baixa' } }),
      pessoa('p-lucas', 'Lucas Ferreira', 'responsavel', '0105'),
      pessoa('p-mariana', 'Mariana Costa', 'responsavel', '0106'),
      pessoa('p-bruno', 'Bruno Tavares', 'responsavel', '0107', { contatos: [], regrasAlta: [], regrasBaixa: [] }),
      pessoa('p-carla', 'Carla Mendes', 'observador', '0108'),
    ],
    equipes: [
      { id: 'q-plataforma', nome: 'Plataforma', descricao: 'Pedidos, checkout e portal', politicaId: 'k-critica', grupoFeedsm: 'Infraestrutura', membros: [{ pessoaId: EU, papel: 'gestor' }, { pessoaId: 'p-juliana', papel: 'responsavel' }, { pessoaId: 'p-lucas', papel: 'responsavel' }] },
      { id: 'q-dados', nome: 'Banco de Dados', descricao: 'PostgreSQL, filas e backup', politicaId: 'k-dados', grupoFeedsm: 'Banco de Dados', membros: [{ pessoaId: 'p-debora', papel: 'gestor' }, { pessoaId: 'p-mariana', papel: 'responsavel' }] },
      { id: 'q-redes', nome: 'Redes', descricao: 'VPN, links e firewall', politicaId: 'k-redes', grupoFeedsm: 'Redes', membros: [{ pessoaId: 'p-tiago', papel: 'gestor' }, { pessoaId: 'p-bruno', papel: 'responsavel' }] },
    ],
    escalas: [
      { id: 'e-plataforma', nome: 'Plantão da Plataforma', equipeId: 'q-plataforma', fuso: FUSO, camadas: [
        { id: 'c1', nome: 'Semana', inicio, trocaHora: '09:00', trocaDia: 1, rotacao: 'semanal', cada: 1, participantes: ['p-juliana', EU, 'p-lucas'], restricoes: [] },
        { id: 'c2', nome: 'Horário comercial', inicio, trocaHora: '08:00', trocaDia: 1, rotacao: 'diaria', cada: 1, participantes: ['p-lucas', 'p-juliana'], restricoes: comercial }] },
      { id: 'e-dados', nome: 'Plantão de Banco de Dados', equipeId: 'q-dados', fuso: FUSO, camadas: [{ id: 'c3', nome: 'Semana', inicio, trocaHora: '09:00', trocaDia: 3, rotacao: 'semanal', cada: 1, participantes: ['p-debora', 'p-mariana'], restricoes: [] }] },
      { id: 'e-redes', nome: 'Plantão de Redes', equipeId: 'q-redes', fuso: FUSO, camadas: [{ id: 'c4', nome: 'Dias úteis', inicio, trocaHora: '07:00', trocaDia: 1, rotacao: 'diaria', cada: 1, participantes: ['p-tiago', 'p-bruno'], restricoes: [{ dias: [1, 2, 3, 4, 5], de: '07:00', ate: '22:00' }] }] },
    ],
    substituicoes: [{ id: 's-1', escalaId: 'e-dados', pessoaId: 'p-mariana', de: iso(agora + 20 * HORA), ate: iso(agora + 32 * HORA), motivo: 'Consulta médica', criadaPorId: 'p-debora', criadaEm: iso(agora - DIA) }],
    politicas: [
      { id: 'k-critica', nome: 'Plataforma, 24 horas', descricao: 'Plantão, depois a equipe inteira e o canal', repeticoes: 2, passos: [
        { esperaMin: 0, alvos: [{ tipo: 'escala', id: 'e-plataforma' }] },
        { esperaMin: 5, alvos: [{ tipo: 'escala', id: 'e-plataforma' }, { tipo: 'pessoa', id: EU }] },
        { esperaMin: 10, alvos: [{ tipo: 'equipe', id: 'q-plataforma' }, { tipo: 'canal', id: 'n-slack' }] }] },
      { id: 'k-dados', nome: 'Banco de Dados', descricao: 'Plantão e gestão', repeticoes: 1, passos: [
        { esperaMin: 0, alvos: [{ tipo: 'escala', id: 'e-dados' }] }, { esperaMin: 10, alvos: [{ tipo: 'pessoa', id: 'p-debora' }, { tipo: 'pessoa', id: EU }] }] },
      { id: 'k-redes', nome: 'Redes', descricao: 'Plantão e canal', repeticoes: 1, passos: [
        { esperaMin: 0, alvos: [{ tipo: 'escala', id: 'e-redes' }] }, { esperaMin: 15, alvos: [{ tipo: 'pessoa', id: 'p-tiago' }, { tipo: 'canal', id: 'n-slack' }] }] },
    ],
    servicos: [
      servico('v-checkout', 'Checkout', 'q-plataforma', 'Pagamento e fechamento de compra', { prioridadePadrao: 'P1' }),
      servico('v-pedidos', 'API de Pedidos', 'q-plataforma', 'Entrada de pedidos de loja e aplicativo', { prioridadePadrao: 'P2' }),
      servico('v-portal', 'Portal do Cliente', 'q-plataforma', 'Acompanhamento de entrega'),
      servico('v-banco', 'Banco de Pedidos', 'q-dados', 'PostgreSQL principal e réplica', { prioridadePadrao: 'P1' }),
      servico('v-vpn', 'VPN corporativa', 'q-redes', 'Acesso remoto dos escritórios'),
      servico('v-sap', 'SAP S/4HANA', 'q-dados', 'Faturamento e estoque', { prioridadePadrao: 'P2' }),
    ],
    regras: [
      { id: 'r-hml', nome: 'Homologação não acorda ninguém', ordem: 0, ativa: true, juncao: 'qualquer', condicoes: [{ campo: 'ambiente', chave: '', operador: 'comeca', valor: 'homolog' }, { campo: 'ambiente', chave: '', operador: 'igual', valor: 'staging' }], servicoId: null, equipeId: null, politicaId: null, prioridade: 'P4', silenciar: true, abrirIncidente: false },
      { id: 'r-pagamento', nome: 'Pagamento é sempre crítico', ordem: 1, ativa: true, juncao: 'qualquer', condicoes: [{ campo: 'titulo', chave: '', operador: 'contem', valor: 'pagamento' }, { campo: 'servico', chave: '', operador: 'igual', valor: 'Checkout' }], servicoId: 'v-checkout', equipeId: null, politicaId: null, prioridade: 'P1', silenciar: false, abrirIncidente: true },
      { id: 'r-vpn', nome: 'VPN vai para Redes', ordem: 2, ativa: true, juncao: 'todas', condicoes: [{ campo: 'titulo', chave: '', operador: 'contem', valor: 'vpn' }], servicoId: 'v-vpn', equipeId: null, politicaId: null, prioridade: null, silenciar: false, abrirIncidente: false },
    ],
    origens: [
      origem('o-datadog', 'Datadog produção', 'datadog', 'kQ7d', criada, { exigeToken: true }),
      origem('o-zabbix', 'Zabbix do data center', 'zabbix', 'x2Lp', criada, { sinalDeVidaMin: 30 }),
      origem('o-dynatrace', 'Dynatrace', 'dynatrace', 'vT0a', criada, { exigeToken: true }),
      origem('o-cloudwatch', 'AWS, conta de produção', 'cloudwatch', '9mWe', criada),
      origem('o-grafana', 'Grafana', 'grafana', 'Hs4u', criada, { temAssinatura: true }),
      origem('o-sentry', 'Sentry', 'sentry', 'bN1z', criada, { temAssinatura: true }),
      origem('o-sap', 'SAP Cloud ALM', 'sap-cloud-alm', 'c8Rf', criada, { exigeToken: true, servicoId: 'v-sap' }),
      origem('o-certificados', 'Vigia de certificados', 'generico', 'Jy6o', criada, { mapeamento: { lista: '', titulo: 'alert.name', descricao: '', chave: 'alert.id', severidade: 'alert.severity', situacao: 'alert.status', valoresResolvido: RESOLVIDOS_COMUNS, recurso: 'alert.host', servico: '', link: 'alert.url' } }),
      origem('o-feedsm', 'FeedSM', 'feedsm', 'Wd3k', criada, { temAssinatura: true, servicoId: 'v-vpn' }),
    ],
    canais: [
      { id: 'n-voz', nome: 'Twilio, ligação', meio: 'voz', ativo: true, equipeId: null, config: { conta: 'AC0000demonstracao', de: '+551130000000' }, temSegredo: true, ultimoTeste: { em: iso(agora - 3 * DIA), ok: true, detalhe: 'Aceito pelo provedor' } },
      { id: 'n-sms', nome: 'Twilio, SMS', meio: 'sms', ativo: true, equipeId: null, config: { conta: 'AC0000demonstracao', de: '+551130000000' }, temSegredo: true, ultimoTeste: { em: iso(agora - 3 * DIA), ok: true, detalhe: 'Aceito pelo provedor' } },
      { id: 'n-tg', nome: 'Telegram do plantão', meio: 'telegram', ativo: true, equipeId: null, config: {}, temSegredo: true, ultimoTeste: { em: iso(agora - DIA), ok: true, detalhe: 'Aceito pelo provedor' } },
      { id: 'n-email', nome: 'E-mail', meio: 'email', ativo: true, equipeId: null, config: { de: 'plantao@aurora.example' }, temSegredo: true, ultimoTeste: null }, // scan-secrets:allow
      { id: 'n-slack', nome: 'Slack #plantao', meio: 'slack', ativo: true, equipeId: 'q-plataforma', config: {}, temSegredo: true, ultimoTeste: { em: iso(agora - 9 * DIA), ok: true, detalhe: 'Aceito pelo provedor' } },
    ],
    alertas: [], eventos: [], avisos: [], salas: [], envios: [],
    config: { organizacao: 'Aurora Alimentos', fuso: FUSO, politicaPadraoId: 'k-critica', reabrirEmMin: 15, correlacaoMin: 10, retencaoDias: 180, silencioAte: null, silencioMotivo: '', feedsm: { ativo: true, url: 'https://servicos.aurora.example/api/v1/webhooks/entrada/whk_demonstracao01', prioridades: ['P1'], temCredencial: true, resolverJunto: false } },
    pulso: { ultimoEm: null, avisos: 0, falhas: 0 },
  };
}

type Cena = [origem: string, conector: string, titulo: string, servico: string, recurso: string, severidade: Severidade, descricao: string];
const CENAS: Cena[] = [
  ['o-datadog', 'datadog', 'Latência p95 da API de Pedidos acima de 1,5 s', 'API de Pedidos', 'pedidos-7f9c', 'alta', 'p95 em 1,8 s nos últimos 10 minutos.'],
  ['o-zabbix', 'zabbix', 'Disco do srv-db-02 com 91% de uso', 'Banco de Pedidos', 'srv-db-02', 'media', 'Volume /var/lib/postgresql com 91,2% ocupado.'],
  ['o-cloudwatch', 'cloudwatch', 'CPU do RDS acima de 90%', 'Banco de Pedidos', 'pedidos-prod', 'alta', 'Dois pontos acima de 90,0 em 10 minutos.'],
  ['o-sentry', 'sentry', 'TypeError no cálculo do frete', 'Portal do Cliente', 'portal', 'media', 'frete/total.ts'],
  ['o-grafana', 'grafana', 'Fila de pedidos crescendo há 15 minutos', 'API de Pedidos', 'rabbit-01', 'media', '4.200 mensagens paradas.'],
  ['o-dynatrace', 'dynatrace', 'Falha intermitente no gateway de pagamento', 'Checkout', 'CheckoutService', 'critica', 'Taxa de falha de 6% em CheckoutService.'],
  ['o-zabbix', 'zabbix', 'VPN do escritório de Curitiba sem resposta', 'VPN corporativa', 'fw-cwb-01', 'alta', 'Três pings perdidos.'],
  ['o-sap', 'sap-cloud-alm', 'IDocs parados na fila de saída', 'SAP S/4HANA', 'PRD 100', 'media', '38 IDocs com erro no parceiro de transporte.'],
  ['o-certificados', 'generico', 'Certificado do portal vence em 7 dias', 'Portal do Cliente', 'portal.aurora.example', 'baixa', ''],
];

function contexto(agora: number, atorId: string | null, prefixo: string): Contexto {
  let i = 0;
  let n = Number(prefixo.split(':')[1] ?? 0);
  return { agora, atorId, id: () => `${prefixo}-${++i}`, numero: () => `ALR${String(++n).padStart(7, '0')}` };
}
const chave = (c: Cena, n: number) => sinal({ chave: `${c[1]}:${n}`, titulo: c[2], servico: c[3], recurso: c[4], severidade: c[5], descricao: c[6], ambiente: 'producao', etiquetas: { ambiente: 'producao', regiao: 'sa-east-1' } });

/** Faz de conta que o provedor aceitou. Na demonstração nada sai de verdade. */
export function simularEnvio(e: Estado, agora: number, falhar: (v: Aviso) => string | null = () => null): void {
  for (const v of e.avisos) {
    if (v.situacao !== 'pendente' || Date.parse(v.enviarApos) > agora) continue;
    const erro = falhar(v);
    Object.assign(v, { situacao: erro ? 'falhou' : 'enviado', enviadoEm: iso(agora), erro: erro ?? '' });
  }
  for (const f of e.envios) if (f.situacao === 'pendente' && Date.parse(f.proximaEm) <= agora) {
    f.situacao = 'enviado';
    const a = e.alertas.find((x) => x.id === f.alertaId);
    if (a && !a.incidente) {
      const numero = `INC${String(4_000 + Number(a.numero.slice(3))).padStart(7, '0')}`;
      a.incidente = { numero, url: `https://servicos.aurora.example/incidentes/${numero}` };
    }
  }
}

export function estadoDeExemplo(agora: number): Estado {
  const e = cadastroDeExemplo(agora);
  const r = sorteio(20_261_222);
  let n = 0;
  const passo = (t: number, f: (c: Contexto) => void) => { const c = contexto(t, null, `h${++n}:${e.alertas.length + 101}`); f(c); return c; };
  const correr = (t: number, falhar?: (v: Aviso) => string | null) => passo(t, (c) => { tique(e, c); simularEnvio(e, t, falhar); });
  const plantonista = (t: number, a: { equipeId: string | null }) => {
    const m = e.equipes.find((q) => q.id === a.equipeId)?.membros.filter((x) => x.pessoaId !== 'p-bruno') ?? [];
    return m[Math.floor(r() * m.length)]?.pessoaId ?? EU;
  };

  for (let i = 0; i < 96; i++) {
    const t = agora - 30 * DIA + Math.floor((i + r() * 0.8) * (29.6 * DIA / 96));
    const cena = CENAS[Math.floor(r() * CENAS.length)]!;
    const antes = e.alertas.length;
    passo(t, (c) => receber(e, cena[0], cena[1], [chave(cena, i)], c));
    const a = e.alertas[antes];
    if (!a) continue;
    a.ocorrencias = 1 + Math.floor(r() * r() * 24);
    if (r() < 0.35) passo(t + 2 * MINUTO, (c) => receber(e, cena[0], cena[1], [{ ...chave(cena, 1_000 + i), titulo: `${cena[2]} (réplica)` }], c));
    correr(t + MINUTO, (v) => (r() < 0.05 ? 'O provedor não respondeu em 10 s.' : null));
    const demora = 1 + Math.floor(r() * r() * 26);
    for (let m = 3; m < demora; m += 4) correr(t + m * MINUTO);
    const quem = plantonista(t, a);
    if (r() < 0.9) passo(t + demora * MINUTO, (c) => assumir(e, a, quem, { ...c, atorId: quem }));
    const fim = t + (demora + 6 + Math.floor(r() * r() * 190)) * MINUTO;
    passo(fim, (c) => {
      if (r() < 0.5) resolver(e, a, { ...c, atorId: quem }, 'Resolvido.', true);
      else receber(e, cena[0], cena[1], [{ ...chave(cena, i), situacao: 'resolvido' }, { ...chave(cena, 1_000 + i), situacao: 'resolvido' }], c);
    });
    for (const x of e.alertas) if (x.estado !== 'resolvido') passo(fim + MINUTO, (c) => resolver(e, x, { ...c, atorId: quem }, 'Resolvido.', true));
  }

  // O que está acontecendo agora.
  const agir = (t: number, cmd: Parameters<typeof aplicar>[1], quem: string) => {
    const x = aplicar(e, cmd, { ...contexto(t, quem, `a${++n}:${e.alertas.length + 101}`), atorId: quem });
    if (!x.ok) throw new Error(`Exemplo inválido: ${x.erro}`);
    Object.assign(e, x.estado);
  };
  const chegar = (min: number, o: string, con: string, c: Partial<ReturnType<typeof sinal>> & { chave: string }) => passo(agora - min * MINUTO, (ctx) => receber(e, o, con, [sinal({ ambiente: 'producao', etiquetas: { ambiente: 'producao', regiao: 'sa-east-1' }, ...c })], ctx));
  const numeroDe = (k: string) => e.alertas.find((a) => a.chave === k)!;

  chegar(300, 'o-zabbix', 'zabbix', { chave: 'z:disco', titulo: 'Disco do srv-arquivos-01 com 88% de uso', severidade: 'baixa', servico: 'Banco de Pedidos', recurso: 'srv-arquivos-01', descricao: 'Crescimento de 2% ao dia. A limpeza está marcada para sexta.' });
  correr(agora - 299 * MINUTO);
  agir(agora - 290 * MINUTO, { tipo: 'alerta.adiar', ids: [numeroDe('z:disco').id], minutos: 480 }, 'p-debora');

  chegar(47, 'o-cloudwatch', 'cloudwatch', { chave: 'cw:conexoes', titulo: 'PostgreSQL sem conexões livres', severidade: 'critica', servico: 'Banco de Pedidos', recurso: 'pedidos-prod', descricao: 'Conexões em uso: 498 de 500.\nO alarme disparou depois de dois pontos acima do limite.', link: 'https://sa-east-1.console.aws.amazon.com/cloudwatch/home' });
  const banco = numeroDe('cw:conexoes');
  correr(agora - 46 * MINUTO);
  chegar(45, 'o-zabbix', 'zabbix', { chave: 'z:replica', titulo: 'Réplica de leitura atrasada em 340 s', severidade: 'alta', servico: 'Banco de Pedidos', recurso: 'srv-db-02' });
  chegar(44, 'o-dynatrace', 'dynatrace', { chave: 'dt:pool', titulo: 'Tempo de resposta do banco degradado', severidade: 'alta', servico: 'Banco de Pedidos', recurso: 'pedidos-prod' });
  correr(agora - 43 * MINUTO);
  agir(agora - 42 * MINUTO, { tipo: 'alerta.assumir', ids: [banco.id] }, 'p-debora');
  agir(agora - 40 * MINUTO, { tipo: 'sala.abrir', titulo: 'Banco de Pedidos sem conexões', link: 'https://meet.example.com/plantao-banco', alertaIds: [banco.id] }, 'p-debora');
  const sala = e.salas[0]!;
  agir(agora - 38 * MINUTO, { tipo: 'sala.anotar', id: sala.id, texto: 'Uma versão nova da API de Pedidos entrou às 13h40 sem limite de conexões no pool. Voltando para a anterior.' }, 'p-debora');
  agir(agora - 30 * MINUTO, { tipo: 'alerta.anotar', id: banco.id, texto: 'Derrubei as sessões paradas há mais de 5 minutos. Caiu de 498 para 310.' }, 'p-mariana');
  agir(agora - 21 * MINUTO, { tipo: 'sala.anotar', id: sala.id, texto: 'Versão anterior no ar em 3 de 5 servidores.' }, EU);
  passo(agora - 5 * MINUTO, (c) => { for (let i = 0; i < 6; i++) receber(e, 'o-cloudwatch', 'cloudwatch', [sinal({ chave: 'cw:conexoes', titulo: 'PostgreSQL sem conexões livres' })], c); });

  chegar(26, 'o-sap', 'sap-cloud-alm', { chave: 'sap:idoc', titulo: 'IDocs de nota fiscal parados há 20 minutos', severidade: 'alta', servico: 'SAP S/4HANA', recurso: 'PRD 100', descricao: '112 IDocs com situação 51 no parceiro SEFAZ.' });
  correr(agora - 25 * MINUTO);
  agir(agora - 22 * MINUTO, { tipo: 'alerta.assumir', ids: [numeroDe('sap:idoc').id] }, 'p-mariana');

  chegar(13, 'o-sentry', 'sentry', { chave: 's:frete', titulo: 'TypeError no cálculo do frete', severidade: 'media', servico: 'Portal do Cliente', recurso: 'portal', descricao: 'frete/total.ts em calcularTotal\n214 eventos, 38 usuários.' });
  correr(agora - 12 * MINUTO);
  chegar(7, 'o-datadog', 'datadog', { chave: 'dd:checkout', titulo: 'Pagamento recusado em 12% das compras', severidade: 'critica', servico: 'Checkout', recurso: 'checkout-5d88', descricao: 'Taxa de erro HTTP 502 do gateway de pagamento acima de 5% por 5 minutos.\nInício logo depois da versão 4.18.2.', link: 'https://app.datadoghq.com/monitors/1' });
  for (let m = 7; m > 0; m--) { if (m === 4) passo(agora - m * MINUTO, (c) => { for (let i = 0; i < 8; i++) receber(e, 'o-datadog', 'datadog', [sinal({ chave: 'dd:checkout', titulo: '' })], c); }); correr(agora - m * MINUTO + 20_000); }
  chegar(3, 'o-zabbix', 'zabbix', { chave: 'z:vpn', titulo: 'VPN do escritório de Recife fora do ar', severidade: 'alta', servico: 'VPN corporativa', recurso: 'fw-rec-01', descricao: 'Sem resposta em 5 tentativas.' });
  chegar(2, 'o-grafana', 'grafana', { chave: 'g:hml', titulo: 'Latência alta na homologação', severidade: 'media', servico: 'API de Pedidos', recurso: 'hml-pedidos', ambiente: 'homologacao' });
  correr(agora - MINUTO, (v) => (v.meio === 'voz' ? 'O provedor respondeu 503.' : null));
  for (const o of e.origens) o.ultimoSinalEm = iso(agora - (1 + Math.floor(r() * 25)) * MINUTO);
  registrar(e, contexto(agora - 19 * MINUTO, null, 'f'), banco.id, 'feedsm', `Incidente ${banco.incidente?.numero ?? ''} aberto no FeedSM.`, null);
  e.salas.unshift({
    id: 'sala-antiga', titulo: 'Checkout fora do ar no fim de semana', estado: 'encerrada', link: '', comandanteId: 'p-juliana', criadaEm: iso(agora - 9 * DIA), criadaPorId: 'p-juliana', encerradaEm: iso(agora - 9 * DIA + 2 * HORA),
    notas: [{ id: 'n1', em: iso(agora - 9 * DIA + 10 * MINUTO), autorId: 'p-juliana', texto: 'O certificado do gateway venceu às 2h.' }],
    resumo: 'O checkout ficou 1h48 sem processar cartão. 312 compras foram refeitas pelos clientes.', causa: 'O certificado usado com o gateway venceu e ninguém acompanhava a data.',
    acoes: [{ id: 'x1', texto: 'Criar origem que avisa 30 dias antes do vencimento', responsavelId: EU, prazo: dataDe(local(agora, FUSO).dia - 2), feita: true }, { id: 'x2', texto: 'Renovar o certificado automaticamente', responsavelId: 'p-lucas', prazo: dataDe(local(agora, FUSO).dia + 12), feita: false }],
  });
  // Endereço de sala estável: recarregar a página da sala não pode perdê-la.
  e.salas.forEach((s, i) => { const id = `sala-${i + 1}`; for (const a of e.alertas) if (a.salaId === s.id) a.salaId = id; s.id = id; });
  return e;
}
