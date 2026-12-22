import { describe, expect, it } from 'vitest';
import { aplicar } from '@/lib/dominio/comandos';
import { CATALOGO, normalizar, porMapeamento, sugerirMapeamento } from '@/lib/dominio/conectores/catalogo';
import { sinal } from '@/lib/dominio/conectores/leitura';
import { receber } from '@/lib/dominio/entrada';
import { pessoaDaCamada, plantaoEm, trechos } from '@/lib/dominio/escalas';
import { acionamentos } from '@/lib/dominio/escalonamento';
import { EU, cadastroDeExemplo, estadoDeExemplo, simularEnvio } from '@/lib/dominio/exemplo';
import { corpoParaFeedsm } from '@/lib/dominio/feedsm';
import { relatorio } from '@/lib/dominio/metricas';
import { contatosNoTempo, tique } from '@/lib/dominio/motor';
import { expressaoSegura, rotear } from '@/lib/dominio/roteamento';
import { instante, local, naJanela } from '@/lib/dominio/tempo';
import { HORA, MINUTO, iso, type Camada, type Contexto, type Estado } from '@/lib/dominio/tipos';

const AGORA = Date.parse('2026-12-22T15:00:00Z'); // terça, 12h em São Paulo
const SP = 'America/Sao_Paulo';
let n = 0;
const ctx = (agora = AGORA, atorId: string | null = null): Contexto => ({ agora, atorId, id: () => `id${++n}`, numero: () => `ALR${String(++n).padStart(7, '0')}` });
/** Cadastro sem sinal de vida, para o relógio do teste poder andar. */
const base = () => { const e = cadastroDeExemplo(AGORA); e.origens.forEach((o) => { o.sinalDeVidaMin = null; }); return e; };
const mandar = (e: Estado, k: string, extra: Partial<Parameters<typeof sinal>[0]> = {}, t = AGORA) => receber(e, 'o-datadog', 'datadog', [sinal({ chave: k, titulo: `Alerta ${k}`, severidade: 'critica', servico: 'Checkout', ...extra })], ctx(t));
const correr = (e: Estado, t: number) => { tique(e, ctx(t)); simularEnvio(e, t); };
const camada = (x: Partial<Camada>): Camada => ({ id: 'c', nome: 'c', inicio: '2026-12-01', trocaHora: '09:00', trocaDia: 1, rotacao: 'diaria', cada: 1, participantes: ['a', 'b', 'c'], restricoes: [], ...x });

describe('conectores', () => {
  it.each(CATALOGO.map((c) => [c.id, c] as const))('%s dispara e resolve com a mesma chave', (_, c) => {
    const [d] = normalizar(c.id, c.exemplos.disparado, null);
    const [r] = normalizar(c.id, c.exemplos.resolvido, null);
    expect(d?.situacao).toBe('disparado');
    expect(r?.situacao).toBe('resolvido');
    expect(r?.chave).toBe(d?.chave);
    expect(d!.titulo.length).toBeGreaterThan(5);
    expect(d!.titulo).not.toBe('Alerta sem título');
  });
  it.each(CATALOGO.map((c) => c.id))('%s não quebra com lixo', (id) => {
    for (const lixo of [null, 1, 'x', [], {}, { alerts: 'x' }, { data: null }, { resourceLogs: [null] }, { Message: '{' }, [[null]]]) expect(() => normalizar(id, lixo, null)).not.toThrow();
  });
  it('link que não é http some', () => {
    expect(normalizar('proprio', { titulo: 'abc', link: 'javascript:alert(1)' }, null)[0]!.link).toBe('');
  });
  it('sugere mapeamento e lê caminhos sem subir no protótipo', () => {
    const m = sugerirMapeamento({ alerts: [{ name: 'Disco cheio', host: 'a', id: '7', state: 'firing', severity: 'high' }] });
    expect(m).toMatchObject({ lista: 'alerts', titulo: 'name', recurso: 'host', chave: 'id', situacao: 'state', severidade: 'severity' });
    expect(porMapeamento({ x: 1 }, { ...m, lista: '', titulo: '__proto__.toString' })).toHaveLength(0);
  });
});

describe('tempo e escalas', () => {
  it('converte hora local nos dois lados do horário de verão', () => {
    const ny = 'America/New_York';
    expect(iso(instante(Date.parse('2026-03-07') / 864e5, 540, ny))).toBe('2026-03-07T14:00:00.000Z');
    expect(iso(instante(Date.parse('2026-03-09') / 864e5, 540, ny))).toBe('2026-03-09T13:00:00.000Z');
    expect(local(instante(Date.parse('2026-03-08') / 864e5, 150, ny), ny).minuto).toBe(210); // 2h30 não existe: 3h30
  });
  it('janela que cruza a meia-noite pertence ao dia em que começa', () => {
    const l = (s: string) => local(Date.parse(s), SP);
    expect(naJanela(l('2026-12-23T04:00:00Z'), '22:00', '07:00', [2])).toBe(true);
    expect(naJanela(l('2026-12-23T04:00:00Z'), '22:00', '07:00', [3])).toBe(false);
    expect(naJanela(l('2026-12-22T10:00:00Z'), '22:00', '07:00')).toBe(false);
  });
  it('diária troca na hora certa', () => {
    const c = camada({});
    expect(pessoaDaCamada(c, Date.parse('2026-12-01T11:59:00Z'), SP)).toBeNull();
    expect(pessoaDaCamada(c, Date.parse('2026-12-01T12:00:00Z'), SP)).toBe('a');
    expect(pessoaDaCamada(c, Date.parse('2026-12-02T11:59:00Z'), SP)).toBe('a');
    expect(pessoaDaCamada(c, Date.parse('2026-12-02T12:00:00Z'), SP)).toBe('b');
  });
  it('semanal: o primeiro turno cobre até a troca seguinte', () => {
    const c = camada({ rotacao: 'semanal', trocaDia: 1 }); // 1/12/2026 é terça
    expect(pessoaDaCamada(c, Date.parse('2026-12-03T12:00:00Z'), SP)).toBe('a');
    expect(pessoaDaCamada(c, Date.parse('2026-12-08T12:00:00Z'), SP)).toBe('a');
    expect(pessoaDaCamada(c, Date.parse('2026-12-14T12:00:00Z'), SP)).toBe('b');
  });
  it('por horas', () => {
    const c = camada({ rotacao: 'horas', cada: 12 });
    expect(pessoaDaCamada(c, Date.parse('2026-12-02T00:00:00Z'), SP)).toBe('b');
  });
  it('substituição vence camada, e os trechos cortam no minuto', () => {
    const e = cadastroDeExemplo(AGORA);
    const k = e.escalas[1]!;
    const de = AGORA + 7 * MINUTO;
    e.substituicoes = [{ id: 's', escalaId: k.id, pessoaId: EU, de: iso(de), ate: iso(de + HORA), motivo: '', criadaPorId: EU, criadaEm: iso(AGORA) }];
    expect(plantaoEm(k, e, de)?.pessoaId).toBe(EU);
    const t = trechos(k, e, AGORA, AGORA + 3 * HORA);
    expect(t.map((x) => x.de)).toEqual([AGORA, de, de + HORA]);
  });
  it('trechos acham a troca exata em qualquer minuto', () => {
    const k = { id: 'x', nome: 'x', equipeId: 'q', fuso: SP, camadas: [camada({ trocaHora: '09:17' })] };
    const t = trechos(k, { substituicoes: [], pessoas: [] }, Date.parse('2026-12-05T00:00:00Z'), Date.parse('2026-12-06T00:00:00Z'));
    expect(iso(t[1]!.de)).toBe('2026-12-05T12:17:00.000Z');
  });
});

describe('roteamento', () => {
  it('a primeira regra que casa vence', () => {
    const e = cadastroDeExemplo(AGORA);
    const d = rotear(e, sinal({ chave: 'x', titulo: 'Pagamento fora', ambiente: 'homologacao', severidade: 'baixa' }), 'datadog', 'o-datadog');
    expect(d.regra?.id).toBe('r-hml');
    expect(d.silenciar).toBe(true);
  });
  it('recusa expressão que pode travar o motor', () => {
    for (const x of ['(a+)+$', '(a|a)*', '((ab)*c+)*', '(?=a)', '(', '(a{1,9})+', 'a?'.repeat(24), '.*a.*a.*b', '(a|a)'.repeat(4), 'a{0,200}b{0,200}c{0,200}', '(?<n>a)\\k<n>', '(a?){50}']) expect(expressaoSegura(x), x).not.toBeNull();
    const pior = `${'a'.repeat(300)}`;
    const t = performance.now();
    for (const x of ['.*a.*b', '.*.*a?a?a?b', '(a|a)(a|a)(a|a).*.*b']) { expect(expressaoSegura(x), x).toBeNull(); new RegExp(x, 'iu').test(pior); }
    expect(performance.now() - t).toBeLessThan(2_000);
    for (const x of ['^srv-db-\\d+$', '(web|api)-[0-9]+', '[(+]a+', 'timeout|refused', '^(prod|hml)-.*-db\\d{2}$', '(?:erro)? 5\\d\\d']) expect(expressaoSegura(x), x).toBeNull();
  });
});

describe('entrada', () => {
  it('repete, resolve, reabre na janela e cria depois dela', () => {
    const e = base();
    expect(mandar(e, 'k').criados).toBe(1);
    expect(mandar(e, 'k').repetidos).toBe(1);
    expect(mandar(e, 'k', { situacao: 'resolvido' }, AGORA + MINUTO).resolvidos).toBe(1);
    expect(mandar(e, 'k', {}, AGORA + 5 * MINUTO).reabertos).toBe(1);
    expect(e.alertas[0]!.ciclo).toBe(2);
    mandar(e, 'k', { situacao: 'resolvido' }, AGORA + 6 * MINUTO);
    expect(mandar(e, 'k', {}, AGORA + 60 * MINUTO).criados).toBe(1);
  });
  it('correlaciona o mesmo serviço e não aciona de novo', () => {
    const e = base();
    mandar(e, 'a'); mandar(e, 'b', {}, AGORA + MINUTO);
    expect(e.alertas[1]!.principalId).toBe(e.alertas[0]!.id);
    correr(e, AGORA + MINUTO);
    expect(e.avisos.every((v) => v.alertaId === e.alertas[0]!.id)).toBe(true);
  });
  it('mais grave que o principal tem acionamento próprio', () => {
    const e = base();
    mandar(e, 'a', { servico: 'Banco de Pedidos', severidade: 'media' }); mandar(e, 'b', { servico: 'Banco de Pedidos' });
    expect(e.alertas[1]!.principalId).toBeNull();
  });
  it('principal resolvido pela ferramenta promove o relacionado', () => {
    const e = base();
    mandar(e, 'a'); mandar(e, 'b'); mandar(e, 'a', { situacao: 'resolvido' }, AGORA + MINUTO);
    expect(e.alertas[1]).toMatchObject({ principalId: null, estado: 'disparado', ciclo: 2 });
  });
  it('origem calada abre alerta e o próximo sinal resolve', () => {
    const e = cadastroDeExemplo(AGORA);
    const z = e.origens.find((o) => o.id === 'o-zabbix')!;
    z.ultimoSinalEm = iso(AGORA - 31 * MINUTO);
    correr(e, AGORA); correr(e, AGORA + MINUTO);
    const a = e.alertas.filter((x) => x.conector === 'sinal-de-vida');
    expect(a).toHaveLength(1);
    receber(e, z.id, 'zabbix', [], ctx(AGORA + 2 * MINUTO));
    expect(a[0]!.estado).toBe('resolvido');
  });
  it('incidente aberto por nós volta como vínculo, não como alerta', () => {
    const e = base();
    mandar(e, 'a');
    const a = e.alertas[0]!;
    const corpo = corpoParaFeedsm(e, a, 'disparado', 'https://plantao.example');
    expect(corpo).toMatchObject({ versao: '1', status: 'disparado', impacto: 'alto', urgencia: 'alta', servico_afetado: 'Checkout', grupo: 'Infraestrutura' });
    const s = normalizar('feedsm', { id_evento: '1', tipo: 'incidente.criado', dados: { numero: 'INC0009999', titulo: corpo.titulo, prioridade: 'P1', url: 'https://x.example/INC0009999' } }, null);
    receber(e, 'o-feedsm', 'feedsm', s, ctx());
    expect(e.alertas).toHaveLength(1);
    expect(a.incidente?.numero).toBe('INC0009999');
  });
});

describe('motor', () => {
  it('segue os passos, não repete e para quando alguém assume', () => {
    const e = base();
    e.regras = []; mandar(e, 'a');
    correr(e, AGORA);
    const um = e.avisos.length;
    expect(um).toBeGreaterThan(0);
    correr(e, AGORA); tique(e, ctx());
    expect(e.avisos).toHaveLength(um);
    correr(e, AGORA + 5 * MINUTO);
    expect(e.avisos.some((v) => v.ordinal === 1 && v.pessoaId === EU)).toBe(true);
    const r = aplicar(e, { tipo: 'alerta.assumir', ids: [e.alertas[0]!.id] }, ctx(AGORA + 6 * MINUTO, EU));
    if (!r.ok) throw new Error(r.erro);
    const total = r.estado.avisos.length;
    correr(r.estado, AGORA + 40 * MINUTO);
    expect(r.estado.avisos).toHaveLength(total);
  });
  it('marca esgotado uma vez e a política repete o número pedido', () => {
    const e = base();
    mandar(e, 'a');
    const p = e.politicas[0]!;
    expect(acionamentos(p).map((x) => x.minuto)).toEqual([0, 5, 15, 25, 30, 40, 50, 55, 65]);
    for (let m = 0; m <= 90; m++) correr(e, AGORA + m * MINUTO);
    expect(e.eventos.filter((x) => x.tipo === 'esgotado')).toHaveLength(1);
    expect(e.eventos.filter((x) => x.tipo === 'passo')).toHaveLength(9);
  });
  it('manutenção pausa e devolve o tempo', () => {
    const e = base();
    mandar(e, 'a'); correr(e, AGORA);
    e.servicos[0]!.manutencoes = [{ id: 'm', de: iso(AGORA + 2 * MINUTO), ate: iso(AGORA + 32 * MINUTO), motivo: '' }];
    for (let m = 1; m <= 36; m++) correr(e, AGORA + m * MINUTO);
    expect(e.eventos.filter((x) => x.tipo === 'passo')).toHaveLength(2);
    expect(e.eventos.find((x) => x.tipo === 'passo' && x.texto.startsWith('Passo 2'))!.em).toBe(iso(AGORA + 35 * MINUTO));
  });
  it('falha tenta três vezes e avisa na linha do tempo', () => {
    const e = base();
    mandar(e, 'a');
    for (let m = 0; m < 12; m++) { tique(e, ctx(AGORA + m * MINUTO)); simularEnvio(e, AGORA + m * MINUTO, (v) => (v.meio === 'sms' ? 'sem crédito' : null)); }
    const sms = e.avisos.filter((v) => v.meio === 'sms' && v.ordinal === 0);
    expect(sms.map((v) => v.tentativa)).toEqual([1, 2, 3]);
    expect(e.eventos.some((x) => x.tipo === 'aviso_falhou')).toBe(true);
  });
  it('silêncio segura o que não é P1', () => {
    const p = { ...base().pessoas[0]!, silencio: { ativo: true, de: '22:00', ate: '07:00', modo: 'segurar' as const } };
    const noite = Date.parse('2026-12-23T04:00:00Z');
    expect(contatosNoTempo(p, 'P1', noite)[0]!.em).toBe(noite);
    expect(iso(contatosNoTempo(p, 'P2', noite)[0]!.em)).toBe('2026-12-23T10:00:00.000Z');
  });
  it('adiado volta em ciclo novo', () => {
    const e = base();
    mandar(e, 'a');
    const r = aplicar(e, { tipo: 'alerta.adiar', ids: [e.alertas[0]!.id], minutos: 30 }, ctx(AGORA, EU));
    if (!r.ok) throw new Error(r.erro);
    correr(r.estado, AGORA + 29 * MINUTO);
    expect(r.estado.avisos).toHaveLength(0);
    correr(r.estado, AGORA + 30 * MINUTO);
    expect(r.estado.alertas[0]).toMatchObject({ estado: 'disparado', ciclo: 2 });
    expect(r.estado.avisos.length).toBeGreaterThan(0);
  });
});

describe('comandos', () => {
  const tentar = (e: Estado, quem: string, c: unknown) => aplicar(e, c, ctx(AGORA, quem));
  it('respeita os papéis', () => {
    const e = base();
    mandar(e, 'a');
    const id = e.alertas[0]!.id;
    expect(tentar(e, 'p-carla', { tipo: 'alerta.assumir', ids: [id] }).ok).toBe(false);
    expect(tentar(e, 'p-lucas', { tipo: 'alerta.assumir', ids: [id] }).ok).toBe(true);
    expect(tentar(e, 'p-lucas', { tipo: 'excluir', colecao: 'canal', id: 'n-voz' }).ok).toBe(false);
    expect(tentar(e, 'p-lucas', { tipo: 'plantao.assumir', escalaId: 'e-dados', horas: 4 }).ok).toBe(false);
    expect(tentar(e, 'p-debora', { tipo: 'escala.salvar', dados: { ...e.escalas[0]! } }).ok).toBe(false);
    expect(tentar(e, 'p-debora', { tipo: 'escala.salvar', dados: { ...e.escalas[0]!, equipeId: 'q-dados' } }).ok).toBe(false);
    expect(tentar(e, 'inexistente', { tipo: 'alerta.assumir', ids: [id] }).ok).toBe(false);
  });
  it('não apaga o que está em uso nem o último administrador', () => {
    const e = base();
    expect(tentar(e, EU, { tipo: 'excluir', colecao: 'escala', id: 'e-plataforma' })).toMatchObject({ ok: false, erro: expect.stringContaining('política Plataforma') });
    const { id, nome, email, fuso } = e.pessoas[0]!;
    expect(tentar(e, EU, { tipo: 'pessoa.salvar', dados: { id, nome, email, fuso, papel: 'responsavel', ativa: true } }).ok).toBe(false);
  });
  it('resolver o principal leva os relacionados', () => {
    const e = base();
    mandar(e, 'a'); mandar(e, 'b');
    const r = tentar(e, EU, { tipo: 'alerta.resolver', ids: [e.alertas[0]!.id], nota: '' });
    expect(r.ok && r.estado.alertas.every((a) => a.estado === 'resolvido')).toBe(true);
    expect(e.alertas[0]!.estado).toBe('disparado'); // o original não muda
  });
  it('escalar agora adianta o próximo passo', () => {
    const e = base();
    mandar(e, 'a'); correr(e, AGORA);
    const r = tentar(e, EU, { tipo: 'alerta.escalar', id: e.alertas[0]!.id });
    if (!r.ok) throw new Error(r.erro);
    correr(r.estado, AGORA);
    expect(r.estado.avisos.some((v) => v.ordinal === 1)).toBe(true);
  });
});

it('o exemplo é coerente e o relatório fecha', () => {
  const e = estadoDeExemplo(AGORA);
  expect(new Set(e.eventos.map((x) => x.id)).size).toBe(e.eventos.length);
  expect(new Set(e.avisos.map((x) => x.id)).size).toBe(e.avisos.length);
  expect(new Set(e.alertas.map((x) => x.numero)).size).toBe(e.alertas.length);
  expect(e.alertas.filter((a) => a.estado === 'disparado').length).toBeGreaterThan(2);
  const r = relatorio(e, AGORA, 30, null);
  expect(r.porDia.flatMap((d) => d.valores).reduce((a, b) => a + b, 0)).toBe(r.total);
  expect(r.reducao).toBeGreaterThan(0.2);
});

it('reabrir é recusado quando o mesmo problema já está aberto', () => {
  const agora = Date.UTC(2026, 11, 22, 15);
  const e = estadoDeExemplo(agora);
  const vivo = e.alertas.find((a) => a.estado === 'disparado' && a.origemId)!;
  e.alertas.push({ ...vivo, id: 'antigo', numero: 'ALR0009999', estado: 'resolvido' });
  const r = aplicar(e, { tipo: 'alerta.reabrir', id: 'antigo' }, { agora, atorId: EU, id: () => crypto.randomUUID(), numero: () => 'ALR0010000' });
  expect(r).toMatchObject({ ok: false, erro: expect.stringContaining(vivo.numero) });
});

describe('um cadastro ruim não para o plantão dos outros', () => {
  const emAndamento = (mexer: (e: Estado) => void) => { const e = base(); mexer(e); mandar(e, 'k'); correr(e, AGORA); return e; };
  const quem = () => { const e = emAndamento(() => {}); return e.pessoas.find((p) => p.id === e.avisos[0]!.pessoaId)!.id; };
  it('regra repetida gera um aviso só, e o formulário recusa', () => {
    const p = quem();
    const e = emAndamento((x) => { const q = x.pessoas.find((y) => y.id === p)!; const c = q.contatos[0]!.id; q.regrasAlta = [{ aposMin: 0, contatoId: c }, { aposMin: 0, contatoId: c }]; });
    expect(new Set(e.avisos.map((v) => v.id)).size).toBe(e.avisos.length);
    const eu = e.pessoas.find((x) => x.id === EU)!;
    const r = { aposMin: 0, contatoId: eu.contatos[0]!.id };
    const { contatos, silencio, fuso } = eu;
    expect(aplicar(e, { tipo: 'perfil.salvar', pessoaId: EU, dados: { contatos, silencio, fuso, regrasAlta: [r, r], regrasBaixa: [] } }, ctx(AGORA, EU)).ok).toBe(false);
  });
  it('o mesmo contato pode ser chamado de novo cinco minutos depois', () => {
    const p = quem();
    const e = emAndamento((x) => { const q = x.pessoas.find((y) => y.id === p)!; const c = q.contatos[0]!.id; q.regrasAlta = [{ aposMin: 0, contatoId: c }, { aposMin: 2, contatoId: c }]; });
    correr(e, AGORA + 2 * MINUTO);
    expect(e.avisos.filter((v) => v.pessoaId === p && v.tentativa === 1)).toHaveLength(2);
  });
  it('contato com o mesmo id do colega não cala o colega', () => {
    const e = base();
    const [a, b] = e.pessoas.filter((p) => p.ativa && p.contatos.length > 0);
    b!.contatos = a!.contatos.map((c) => ({ ...c }));
    b!.regrasAlta = a!.regrasAlta.map((r) => ({ ...r }));
    e.politicas.forEach((x) => { x.passos = [{ esperaMin: 0, alvos: [{ tipo: 'pessoa', id: a!.id }, { tipo: 'pessoa', id: b!.id }] }]; });
    mandar(e, 'k'); tique(e, ctx());
    expect(e.avisos.some((v) => v.situacao === 'cancelado')).toBe(false);
    expect(new Set(e.avisos.map((v) => v.pessoaId)).size).toBe(2);
  });
  it('chamar a mesma pessoa em seguida é recusado', () => {
    const e = base(); mandar(e, 'k');
    const alvo = e.pessoas.find((p) => p.id !== EU && p.ativa && p.contatos.length)!.id;
    const c = { tipo: 'alerta.chamar', id: e.alertas[0]!.id, pessoaId: alvo };
    const r = aplicar(e, c, ctx(AGORA, EU));
    expect(r.ok && aplicar(r.estado, c, ctx(AGORA + MINUTO, EU)).ok).toBe(false);
    expect(r.ok && aplicar(r.estado, c, ctx(AGORA + 6 * MINUTO, EU)).ok).toBe(true);
  });
  it('trocar o servidor do FeedSM solta o token guardado', () => {
    const e = base(); e.config.feedsm.temCredencial = true;
    const { organizacao, fuso, politicaPadraoId, reabrirEmMin, correlacaoMin, retencaoDias, feedsm: { ativo, prioridades, resolverJunto } } = e.config;
    const r = aplicar(e, { tipo: 'config.salvar', dados: { organizacao, fuso, politicaPadraoId, reabrirEmMin, correlacaoMin, retencaoDias, feedsm: { ativo, prioridades, resolverJunto, url: 'https://outro.example/x' } } }, ctx(AGORA, EU));
    expect(r.ok && r.estado.config.feedsm.temCredencial).toBe(false);
  });
});
