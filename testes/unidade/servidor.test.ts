import { execFileSync } from 'node:child_process';
import { createHmac, createSign, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request as https, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ator, Dados, OrigemAutenticavel } from '@/lib/dados/contrato';
import { CATALOGO } from '@/lib/dominio/conectores/catalogo';
import { EU, cadastroDeExemplo } from '@/lib/dominio/exemplo';
import { MINUTO, type Contexto, type Estado, type Meio } from '@/lib/dominio/tipos';
import { linha } from '@/lib/registro';
import { cifrar, decifrar } from '@/lib/seguranca/cifra';
import { assinarConvite, lerConvite } from '@/lib/seguranca/link-assinado';
import { pedir as sair, type Pedido, type RespostaExterna } from '@/lib/seguranca/saida';
import { resumo, segredoNovo } from '@/lib/seguranca/segredo';
import { enderecoDoSns, textoAssinado } from '@/lib/seguranca/sns';
import { caminhoSeguro } from '@/lib/servidor/caminho';
import { executarComando, gerarCredenciais, guardarCredencialDoFeedsm, guardarSegredoDoCanal, testarCanal, type AtorPessoa } from '@/lib/servidor/comandar';
import { receberChamada, verificarEndereco } from '@/lib/servidor/entrada';
import { montar } from '@/lib/servidor/envio';
import { entrarComCodigo, pedirCodigo, type DepsDoLogin } from '@/lib/servidor/login';
import { rodarMotor, type DepsDoMotor } from '@/lib/servidor/motor';
import { responderAlerta, verConvite } from '@/lib/servidor/responder';

const T0 = Date.parse('2026-12-22T15:00:00Z');
const chave = randomBytes(32);
const LINKS = 'segredo-de-teste-com-mais-de-32-caracteres';
const URL_BASE = 'https://oncall.teste.example';

/** Persistência em memória: cópia do estado por transação, como o banco. */
class Memoria implements Dados {
  agora = T0;
  n = 0;
  origens = new Map<string, OrigemAutenticavel>();
  segredos = new Map<string, string>();
  feedsm: string | null = null;
  usos = new Map<string, number>();
  usuarios = new Map<string, string>();
  quebrar = false;
  constructor(public estado: Estado) {}
  async carregar() { return structuredClone(this.estado); }
  async transacionar<R>(ator: Ator, f: (e: Estado, c: Contexto) => { estado: Estado | null; resultado: R }): Promise<R> {
    if (this.quebrar) throw new Error('banco fora');
    const r = f(structuredClone(this.estado), { agora: this.agora, atorId: ator.tipo === 'pessoa' ? ator.pessoaId : null, id: () => crypto.randomUUID(), numero: () => `ALR${String(++this.n).padStart(7, '0')}` });
    if (r.estado) this.estado = structuredClone(r.estado);
    return r.resultado;
  }
  async vincularPessoa(u: string) { return this.usuarios.get(u) ?? null; }
  async emailAtivo(email: string) { return this.estado.pessoas.some((p) => p.ativa && p.email === email); }
  async origemPorIdentificador(h: string) { return this.origens.get(h) ?? null; }
  async gravarCredenciaisDaOrigem(_: Ator, id: string, c: { identificadorHash: string; tokenHash: string; assinaturaCifrada: string | null; final: string }) {
    for (const [k, v] of this.origens) if (v.id === id) this.origens.delete(k);
    const o = this.estado.origens.find((x) => x.id === id)!;
    o.final = c.final;
    this.origens.set(c.identificadorHash, { id, conector: o.conector, ativa: true, exigeToken: o.exigeToken, tokenHash: c.tokenHash, assinaturaCifrada: c.assinaturaCifrada, topico: null });
  }
  async segredoDoCanal(id: string) { return this.segredos.get(id) ?? null; }
  async gravarSegredoDoCanal(_: Ator, id: string, c: string) { this.segredos.set(id, c); }
  async credencialDoFeedsm() { return this.feedsm; }
  async gravarCredencialDoFeedsm(_: Ator, c: string) { this.feedsm = c; }
  async dentroDoLimite(k: string, max: number) { const n = (this.usos.get(k) ?? 0) + 1; this.usos.set(k, n); return n <= max; }
  async primeiraVez() { return true; }
  async gravarAssinaturaDaOrigem() {}
  async ultimoTique() { return null; }
  async fixarTopicoDaOrigem(id: string, topico: string) { const o = [...this.origens.values()].find((x) => x.id === id)!; o.topico ??= topico; return o.topico === topico; }
}

let m: Memoria;
beforeEach(() => {
  const e = cadastroDeExemplo(T0);
  for (const o of e.origens) o.sinalDeVidaMin = null;
  e.config.feedsm.ativo = false;
  m = new Memoria(e);
  for (const n of ['info', 'warn', 'error'] as const) vi.spyOn(console, n).mockImplementation(() => {});
});

const criarOrigem = (conector: string, extra: Partial<OrigemAutenticavel> = {}) => {
  const id = `o-${conector}`;
  m.estado.origens.push({ id, nome: conector, conector, ativa: true, servicoId: null, mapeamento: null, exigeToken: extra.exigeToken ?? true, temAssinatura: false, final: '', sinalDeVidaMin: null, ultimoSinalEm: null, recebidos: 0, criadaEm: new Date(T0).toISOString() });
  const identificador = segredoNovo();
  const token = segredoNovo();
  m.origens.set(resumo(identificador), { id, conector, ativa: true, exigeToken: true, tokenHash: resumo(token), assinaturaCifrada: null, topico: null, ...extra });
  return { id, identificador, token };
};
const post = (corpo: unknown, h: Record<string, string> = {}) => new Request('https://x.example/', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: typeof corpo === 'string' || corpo instanceof Uint8Array ? (corpo as BodyInit) : JSON.stringify(corpo) });
const chamar = (o: { identificador: string }, req: Request, resto = '', pedir?: (u: string) => Promise<RespostaExterna>) => receberChamada(req, o.identificador, resto, { dados: m, chave, agora: () => m.agora, ...(pedir ? { pedir } : {}) });
const exemplo = (id: string) => CATALOGO.find((c) => c.id === id)!.exemplos;

describe('entrada', () => {
  it('aceita Bearer, X-OnCall-Token e senha Basic, e recusa o resto', async () => {
    const o = criarOrigem('proprio');
    const corpo = exemplo('proprio').disparado;
    for (const h of [{ authorization: `Bearer ${o.token}` }, { 'x-oncall-token': o.token }, { authorization: `Basic ${Buffer.from(`feed-on-call:${o.token}`).toString('base64')}` }] as Record<string, string>[]) expect((await chamar(o, post(corpo, h))).status).toBe(200);
    const antes = m.estado.alertas.length;
    for (const h of [{}, { authorization: 'Bearer errado' }, { authorization: `Basic ${Buffer.from('sem-senha').toString('base64')}` }] as Record<string, string>[]) expect((await chamar(o, post(corpo, h))).status).toBe(401);
    expect(m.estado.alertas.length).toBe(antes);
  });
  it('responde o mesmo 404 para endereço malformado, desconhecido, desligado e sufixo estranho', async () => {
    const o = criarOrigem('proprio');
    const off = criarOrigem('zabbix', { ativa: false });
    const rs = await Promise.all([chamar({ identificador: 'x' }, post({})), chamar({ identificador: segredoNovo() }, post({})), chamar(off, post({})), chamar(o, post({}), 'v9')]);
    expect(new Set(await Promise.all(rs.map((r) => r.text()))).size).toBe(1);
    expect(rs.every((r) => r.status === 404)).toBe(true);
  });
  it('GET confere o endereço sem contar sinal', async () => {
    const o = criarOrigem('proprio');
    expect((await verificarEndereco(o.identificador, '', { dados: m })).status).toBe(200);
    expect(m.estado.origens.find((x) => x.id === o.id)!.recebidos).toBe(0);
  });
  it.each(CATALOGO.filter((c) => !['cloudwatch', 'feedsm'].includes(c.id)).map((c) => c.id))('%s: dispara e resolve pela porta', async (id) => {
    const o = criarOrigem(id);
    const h = { authorization: `Bearer ${o.token}` };
    const a = await chamar(o, post(exemplo(id).disparado, h));
    expect([200, 202]).toContain(a.status);
    const alerta = m.estado.alertas.find((x) => x.origemId === o.id)!;
    expect(alerta.estado).toBe('disparado');
    m.agora += MINUTO;
    await chamar(o, post(exemplo(id).resolvido, h));
    expect(m.estado.alertas.find((x) => x.id === alerta.id)!.estado).toBe('resolvido');
  });
  it('SAP: devolve externalId e externalNumber, e /encerrar resolve o mesmo corpo', async () => {
    const o = criarOrigem('sap-cloud-alm');
    const h = { authorization: `Bearer ${o.token}` };
    const r = (await (await chamar(o, post(exemplo('sap-cloud-alm').disparado, h))).json()) as Record<string, unknown>;
    expect(r).toMatchObject({ externalNumber: 'ALR0000001', externalId: m.estado.alertas[0]!.id, alertas: ['ALR0000001'], criados: 1 });
    const f = (await (await chamar(o, post(exemplo('sap-cloud-alm').disparado, h), 'encerrar')).json()) as Record<string, unknown>;
    expect(f).toMatchObject({ externalNumber: 'ALR0000001', resolvidos: 1 });
  });
  it('OTLP: responde {} e recusa protobuf; gzip entra', async () => {
    const o = criarOrigem('opentelemetry');
    const h = { authorization: `Bearer ${o.token}` };
    const r = await chamar(o, post(gzipSync(JSON.stringify(exemplo('opentelemetry').disparado)), { ...h, 'content-encoding': 'gzip' }), 'v1/logs');
    expect([r.status, await r.text()]).toEqual([200, '{}']);
    expect(m.estado.alertas).toHaveLength(1);
    expect((await chamar(o, post('x', { ...h, 'content-type': 'application/x-protobuf' }), 'v1/logs')).status).toBe(415);
  });
  it('Events v2: 202 e aceita o token em routing_key', async () => {
    const o = criarOrigem('events-v2');
    const r = await chamar(o, post({ ...(exemplo('events-v2').disparado as object), routing_key: o.token }), 'v2/enqueue');
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ status: 'success', message: 'Event processed', dedup_key: 'fila-pedidos' });
  });
  it('recusa corpo grande, bomba de gzip e JSON inválido', async () => {
    const o = criarOrigem('proprio');
    const h = { authorization: `Bearer ${o.token}` };
    const grande = 'x'.repeat(1024 * 1024 + 1);
    expect((await chamar(o, post(grande, h))).status).toBe(413);
    expect((await chamar(o, post(gzipSync('0'.repeat(20 * 1024 * 1024)), { ...h, 'content-encoding': 'gzip' }))).status).toBe(413);
    expect((await chamar(o, post('{', h))).status).toBe(400);
  });
  it('corta em 200 sinais e diz quantos cortou', async () => {
    const o = criarOrigem('alertmanager');
    const alerts = Array.from({ length: 230 }, (_, i) => ({ status: 'firing', fingerprint: `f${i}`, labels: { alertname: `A${i}` } }));
    const r = (await (await chamar(o, post({ status: 'firing', alerts }, { authorization: `Bearer ${o.token}` }))).json()) as { criados: number; cortados: number };
    expect([r.criados, r.cortados]).toEqual([200, 30]);
  });
  it('limita a 300 por minuto e pede para tentar de novo quando o banco cai', async () => {
    const o = criarOrigem('proprio');
    m.quebrar = true;
    expect((await chamar(o, post(exemplo('proprio').disparado, { authorization: `Bearer ${o.token}` }))).status).toBe(503);
    m.usos.set(`entrada:${o.id}`, 300);
    const r = await chamar(o, post({}, { authorization: `Bearer ${o.token}` }));
    expect([r.status, r.headers.get('retry-after')]).toEqual([429, '60']);
  });
  it('quem só tem o endereço não gasta o limite da ferramenta', async () => {
    const o = criarOrigem('proprio');
    for (let i = 0; i < 310; i++) { await verificarEndereco(o.identificador, '', { dados: m }); await chamar(o, post({}, { 'x-forwarded-for': '203.0.113.9' })); }
    expect((await chamar(o, post(exemplo('proprio').disparado, { authorization: `Bearer ${o.token}`, 'x-forwarded-for': '198.51.100.4' }))).status).toBe(200);
  });
  it('texto com NUL ou emoji no corte não impede a gravação', async () => {
    const o = criarOrigem('proprio');
    await chamar(o, post({ titulo: `${'a'.repeat(199)}😀 fim`, descricao: 'x\u0000y\ud83d', chave: 'k' }, { authorization: `Bearer ${o.token}` }));
    const a = m.estado.alertas[0]!;
    expect(a.titulo).toBe('a'.repeat(199));
    expect(a.descricao).toBe('xy\ufffd');
  });
  it('Sentry sem segredo guardado é recusado', async () => {
    expect((await chamar(criarOrigem('sentry', { exigeToken: false }), post(exemplo('sentry').disparado))).status).toBe(401);
  });
});

const hmac = (s: string, v: string) => createHmac('sha256', s).update(v).digest('hex');
const comSegredo = (id: string, segredo: string) => criarOrigem(id, { assinaturaCifrada: cifrar(segredo, `origem:o-${id}`, chave) });

describe('assinaturas', () => {
  it('Sentry: certa passa; errada ou ausente não, nem com token', async () => {
    const o = comSegredo('sentry', 'cliente-secreto');
    const c = JSON.stringify(exemplo('sentry').disparado);
    expect((await chamar(o, post(c, { 'sentry-hook-signature': hmac('cliente-secreto', c) }))).status).toBe(200);
    expect((await chamar(o, post(`${c} `, { 'sentry-hook-signature': hmac('cliente-secreto', c) }))).status).toBe(401);
    expect((await chamar(o, post(c, { authorization: `Bearer ${o.token}` }))).status).toBe(401);
  });
  it('Grafana: com e sem hora, recusa hora velha e aceita token quando não assina', async () => {
    const o = comSegredo('grafana', 'segredo-grafana');
    const c = JSON.stringify(exemplo('grafana').disparado);
    const t = (ms: number) => String(Math.floor(ms / 1_000));
    const com = (hora: string) => ({ 'x-grafana-alerting-signature': hmac('segredo-grafana', `${hora}:${c}`), 'x-grafana-alerting-timestamp': hora });
    expect((await chamar(o, post(c, { 'x-grafana-alerting-signature': hmac('segredo-grafana', c) }))).status).toBe(200);
    expect((await chamar(o, post(c, com(t(T0))))).status).toBe(200);
    expect((await chamar(o, post(c, com(t(T0 - 6 * MINUTO))))).status).toBe(401);
    expect((await chamar(o, post(c, { 'x-grafana-alerting-signature': com(t(T0))['x-grafana-alerting-signature'] }))).status).toBe(401);
    expect((await chamar(o, post(c, { authorization: `Bearer ${o.token}` }))).status).toBe(200);
  });
  it('FeedSM: exige assinatura, aceita duas na troca, grava o incidente e ignora reentrega atrasada', async () => {
    const sem = criarOrigem('feedsm', { exigeToken: false });
    expect((await chamar(sem, post(exemplo('feedsm').disparado))).status).toBe(401);
    m.estado.origens.pop(); m.origens.clear();

    const p = criarOrigem('proprio');
    await chamar(p, post(exemplo('proprio').disparado, { authorization: `Bearer ${p.token}` }));
    m.estado.alertas[0]!.enviadoAoFeedsm = true;
    const o = comSegredo('feedsm', 'whsec_teste');
    const mandar = (tipo: string, numero: string, titulo: string, em = T0) => {
      const c = JSON.stringify({ id_evento: 'e', tipo, ocorrido_em: new Date(em).toISOString(), dados: { numero, titulo, prioridade: 'P2', url: `https://sm.example/incidentes/${numero}` } });
      const t = String(m.agora / 1_000);
      return chamar(o, post(c, { 'x-feedsm-timestamp': t, 'x-feedsm-assinatura': `v1=${'0'.repeat(64)},v1=${hmac('whsec_teste', `v1:${t}:${c}`)}` }));
    };
    expect((await mandar('incidente.criado', 'INC0000009', 'ALR0000001 Nosso')).status).toBe(200);
    expect(m.estado.alertas[0]!.incidente).toEqual({ numero: 'INC0000009', url: 'https://sm.example/incidentes/INC0000009' });
    expect(m.estado.alertas).toHaveLength(1);

    // Citar o alerta não fecha nem esconde nada.
    m.estado.config.feedsm.resolverJunto = true;
    await mandar('incidente.criado', 'INC0000077', 'ALR0000001 Outro assunto');
    await mandar('incidente.criado', 'INC0000078', 'Caiu de novo, ver ALR0000001 ');
    expect(m.estado.alertas).toHaveLength(3);
    await mandar('incidente.resolvido', 'INC0000077', 'ALR0000001 Outro assunto');
    expect(m.estado.alertas[0]!.estado).not.toBe('resolvido');

    await mandar('incidente.criado', 'INC0000010', 'VPN fora');
    m.agora += MINUTO;
    await mandar('incidente.resolvido', 'INC0000010', 'VPN fora', m.agora);
    await mandar('incidente.criado', 'INC0000010', 'VPN fora');
    expect(m.estado.alertas.find((a) => a.recurso === 'INC0000010')!.estado).toBe('resolvido');
  });
});

let pasta: string, certificado: string, privada: string;
beforeAll(() => {
  pasta = mkdtempSync(join(tmpdir(), 'oncall-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '3', '-subj', '/CN=sns.us-east-1.amazonaws.com', '-addext', 'subjectAltName=DNS:sns.us-east-1.amazonaws.com', '-keyout', join(pasta, 'k'), '-out', join(pasta, 'c')], { stdio: 'ignore' });
  [certificado, privada] = [readFileSync(join(pasta, 'c'), 'utf8'), readFileSync(join(pasta, 'k'), 'utf8')];
});
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

describe('SNS', () => {
  const CERT = 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-teste.pem';
  const T = 'arn:aws:sns:us-east-1:1:t';
  const assinado = (x: Record<string, unknown>, v = '2') => { const c = { MessageId: 'm', Timestamp: new Date().toISOString(), ...x, TopicArn: x.topico ?? T, SignatureVersion: v, SigningCertURL: CERT }; return { ...c, Signature: createSign(v === '2' ? 'RSA-SHA256' : 'RSA-SHA1').update(textoAssinado(c)).sign(privada, 'base64') }; };
  it('confere a assinatura 1 e 2, guarda o certificado e recusa mudança', async () => {
    const o = criarOrigem('cloudwatch', { topico: T });
    m.agora = Date.now();
    const pedir = vi.fn(async (): Promise<RespostaExterna> => ({ ok: true, status: 200, corpo: certificado }));
    const base = { ...(exemplo('cloudwatch').disparado as Record<string, unknown>), Timestamp: new Date().toISOString() };
    for (const v of ['1', '2']) expect((await chamar(o, post(assinado({ ...base, Type: 'Notification' }, v), { 'content-type': 'text/plain; charset=UTF-8' }), '', pedir)).status).toBe(200);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(m.estado.alertas).toHaveLength(1);
    expect((await chamar(o, post({ ...assinado({ ...base, Type: 'Notification' }), Message: '{}' }), '', pedir)).status).toBe(401);
    const fora = { ...assinado({ ...base, Type: 'Notification' }), SigningCertURL: 'https://sns.us-east-1.amazonaws.com.atacante.example/c.pem' };
    expect((await chamar(o, post(fora), '', pedir)).status).toBe(401);
    expect(pedir).toHaveBeenCalledTimes(1);
  });
  it('confirma a inscrição só no endereço da AWS', async () => {
    const o = criarOrigem('cloudwatch');
    m.agora = Date.now();
    const vistos: string[] = [];
    const pedir = async (u: string): Promise<RespostaExterna> => { vistos.push(u); return { ok: true, status: 200, corpo: certificado }; };
    const s = (SubscribeURL: string) => assinado({ Type: 'SubscriptionConfirmation', Message: 'x', Token: 't', SubscribeURL });
    expect((await chamar(o, post(s('https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription')), '', pedir)).status).toBe(200);
    expect((await chamar(o, post(s('https://interno.example/')), '', pedir)).status).toBe(502);
    // Outra conta da AWS também assina certo: só o tópico confirmado passa, e mensagem velha não.
    const aviso = { ...(exemplo('cloudwatch').disparado as Record<string, unknown>), Type: 'Notification', Timestamp: new Date().toISOString() };
    expect((await chamar(o, post(assinado(aviso)), '', pedir)).status).toBe(200);
    expect((await chamar(o, post(assinado({ ...aviso, topico: 'arn:aws:sns:us-east-1:9:x' })), '', pedir)).status).toBe(401);
    expect((await chamar(o, post(assinado({ ...aviso, Timestamp: '2020-01-01T00:00:00Z' })), '', pedir)).status).toBe(401);
    expect((await chamar(criarOrigem('cloudwatch'), post(assinado(aviso)), '', pedir)).status).toBe(401);
    expect(vistos.some((u) => u.includes('interno'))).toBe(false);
    expect(enderecoDoSns('https://sns.us-east-1.amazonaws.com:8443/')).toBeNull();
  });
});

describe('saída', () => {
  let servidor: Server, porta: number;
  beforeAll(async () => {
    servidor = createServer({ key: privada, cert: certificado }, (q, r) => {
      if (q.url === '/lento') return;
      if (q.url === '/vai') { r.writeHead(302, { location: 'https://127.0.0.1/' }); r.end(); return; }
      if (q.url === '/grande') { r.end('x'.repeat(200_000)); return; }
      let c = ''; q.on('data', (b) => { c += b; }); q.on('end', () => r.end(`${q.method} ${c}`));
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    porta = (servidor.address() as AddressInfo).port;
  });
  afterAll(() => { servidor.closeAllConnections(); servidor.close(); });
  const HOST = 'https://sns.us-east-1.amazonaws.com';
  const usar = (url: string, p?: Pedido, ips = ['93.184.215.14'], tempoMs = 2_000) => {
    let fixado = '';
    const r = sair(url, p, { porta, tempoMs, resolver: async () => ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })), transporte: (o, cb) => {
      o.lookup!('x', { all: false }, (_e, a) => { fixado = a as string; });
      return https({ ...o, ca: certificado, lookup: (_h, op, cb2) => (op.all ? cb2(null, [{ address: '127.0.0.1', family: 4 }]) : cb2(null, '127.0.0.1', 4)) }, cb);
    } });
    return r.then((x) => ({ r: x, fixado }));
  };
  it('manda ao endereço conferido e não segue redirecionamento', async () => {
    const x = await usar(`${HOST}/a`, { metodo: 'POST', corpo: 'olá' });
    expect(x).toEqual({ r: { ok: true, status: 200, corpo: 'POST olá' }, fixado: '93.184.215.14' });
    expect((await usar(`${HOST}/vai`)).r).toMatchObject({ ok: true, status: 302 });
  });
  it('desiste por tempo e por tamanho', async () => {
    expect((await usar(`${HOST}/lento`, {}, undefined, 200)).r).toEqual({ ok: false, falha: 'tempo' });
    expect((await usar(`${HOST}/grande`)).r).toEqual({ ok: false, falha: 'resposta_grande' });
  });
  it.each([['10.0.0.1'], ['169.254.169.254'], ['::ffff:127.0.0.1'], ['93.184.215.14', '192.168.0.1']])('recusa nome que resolve para %s', async (...ips) => { // scan-secrets:allow
    expect((await usar(`${HOST}/a`, {}, ips)).r).toEqual({ ok: false, falha: 'destino_nao_publico' });
  });
  it.each(['http://a.example/', 'https://a.example:8443/', 'https://u:p@a.example/', 'nada'])('recusa %s', async (u) => { expect(await sair(u)).toEqual({ ok: false, falha: 'endereco' }); }); // scan-secrets:allow
  it.each(['https://127.0.0.1/', 'https://[::1]/', 'https://2130706433/'])('recusa IP interno %s', async (u) => { expect(await sair(u)).toEqual({ ok: false, falha: 'destino_nao_publico' }); });
});

const guardar = (meio: Meio, segredos: Record<string, string>) => { const c = m.estado.canais.find((x) => x.meio === meio)!; m.segredos.set(c.id, cifrar(JSON.stringify(segredos), `canal:${c.id}`, chave)); };
const TELEGRAM = `123456789:${'a'.repeat(35)}`;
type Chamada = { url: string; p: Pedido };
function falso(responder: (c: Chamada) => RespostaExterna | Promise<RespostaExterna> = () => ({ ok: true, status: 200, corpo: '{}' })) {
  const chamadas: Chamada[] = [];
  return { chamadas, pedir: async (url: string, p: Pedido = {}) => { chamadas.push({ url, p }); return responder({ url, p }); } };
}
const deps = (pedir: DepsDoMotor['pedir']): DepsDoMotor => ({ dados: m, chave, segredoDosLinks: LINKS, urlBase: URL_BASE, pedir: pedir! });
const ator: AtorPessoa = { tipo: 'pessoa', usuarioId: 'u', pessoaId: EU };
const cmd = (pedir?: DepsDoMotor['pedir'], quem = ator) => ({ dados: m, ator: quem, chave, urlBase: URL_BASE, ...(pedir ? { pedir } : {}) });
const abrirP1 = async () => { const r = await executarComando({ tipo: 'alerta.criar', titulo: 'Checkout fora do ar', descricao: '', servicoId: m.estado.servicos[0]!.id, equipeId: null, prioridade: 'P1' }, cmd()); expect(r.ok).toBe(true); return m.estado.alertas.at(-1)!; };
const credenciar = () => { guardar('voz', { token: 't-voz' }); guardar('sms', { token: 't-sms' }); guardar('telegram', { token: TELEGRAM }); guardar('email', { chave: 'c-email' }); guardar('slack', { url: 'https://hooks.slack.com/services/T/B/x' }); };

describe('motor', () => {
  it('avisa quem está de plantão, com link que vale para a pessoa, e não repete', async () => {
    credenciar();
    const a = await abrirP1();
    const f = falso();
    const r = await rodarMotor(deps(f.pedir));
    expect(r.avisos).toBeGreaterThan(0);
    expect(r.falhas).toBe(0);
    const avisos = m.estado.avisos.filter((v) => v.alertaId === a.id && v.situacao === 'enviado');
    expect(avisos).toHaveLength(f.chamadas.length);
    const token = f.chamadas.map((c) => new RegExp(`${URL_BASE}/responder/([\\w.~-]+)`).exec(decodeURIComponent(c.p.corpo!))?.[1]).find(Boolean)!;
    expect(lerConvite(token, m.agora, LINKS)).toMatchObject({ alertaId: a.id, ciclo: 1 });
    await rodarMotor(deps(f.pedir));
    expect(f.chamadas).toHaveLength(r.avisos);
  });
  it('marca "enviando" antes de enviar, e dois motores juntos não avisam em dobro', async () => {
    credenciar();
    await abrirP1();
    const f = falso(() => { expect(m.estado.avisos.some((v) => v.situacao === 'enviando')).toBe(true); return { ok: true, status: 200, corpo: '' }; });
    const [x, y] = await Promise.all([rodarMotor(deps(f.pedir)), rodarMotor(deps(f.pedir))]);
    expect(f.chamadas).toHaveLength(x.avisos + y.avisos);
    expect(new Set(m.estado.avisos.map((v) => v.id)).size).toBe(m.estado.avisos.length);
    expect(Math.min(x.avisos, y.avisos)).toBe(0);
  });
  it('falha vira nova tentativa, com erro sem segredo', async () => {
    credenciar();
    await abrirP1();
    const f = falso(() => ({ ok: true, status: 400, corpo: '{"code":21211,"message":"To +5511 invalido token t-sms"}' }));
    await rodarMotor(deps(f.pedir));
    const erros = m.estado.avisos.filter((v) => v.situacao === 'falhou').map((v) => v.erro);
    expect(erros.length).toBeGreaterThan(0);
    expect(erros.join()).not.toMatch(/t-sms|\+55|aaaa/);
    const antes = f.chamadas.length;
    m.agora += 2 * MINUTO;
    await rodarMotor(deps(f.pedir));
    m.agora += 2 * MINUTO;
    await rodarMotor(deps(f.pedir));
    expect(f.chamadas.length).toBeGreaterThan(antes);
    expect(m.estado.avisos.some((v) => v.tentativa === 2)).toBe(true);
  });
  it('retoma aviso preso depois de queda no meio', async () => {
    credenciar();
    await abrirP1();
    const f = falso(() => { m.quebrar = true; return { ok: true, status: 200, corpo: '' }; });
    await expect(rodarMotor(deps(f.pedir))).rejects.toThrow();
    m.quebrar = false;
    expect(m.estado.avisos.some((v) => v.situacao === 'enviando')).toBe(true);
    m.agora += 4 * MINUTO;
    await rodarMotor(deps(falso().pedir));
    m.agora += 2 * MINUTO;
    await rodarMotor(deps(falso().pedir));
    expect(m.estado.avisos.some((v) => v.tentativa === 2 && v.situacao === 'enviado')).toBe(true);
  });
  it('canal sem credencial falha com frase útil', async () => {
    await abrirP1();
    await rodarMotor(deps(falso().pedir));
    expect(m.estado.avisos.find((v) => v.situacao === 'falhou')!.erro).toBe('O canal está sem credencial.');
  });
  it('FeedSM: envia, espera na falha, desiste no fim e não atrasa o aviso', async () => {
    credenciar();
    m.estado.config.feedsm = { ...m.estado.config.feedsm, ativo: true, prioridades: ['P1'], url: 'https://sm.example/api/v1/webhooks/entrada/whk_x' };
    m.feedsm = cifrar('token-do-feedsm', 'feedsm', chave);
    const a = await abrirP1();
    let status = 503;
    const f = falso(({ url }) => ({ ok: true, status: url.includes('sm.example') ? status : 200, corpo: '' }));
    const r = await rodarMotor(deps(f.pedir));
    expect(r).toMatchObject({ feedsm: 1, falhas: 0 });
    const c = f.chamadas.find((x) => x.url.includes('sm.example'))!;
    expect(c.p.cabecalhos!.authorization).toBe('Bearer token-do-feedsm');
    expect(JSON.parse(c.p.corpo!)).toMatchObject({ versao: '1', status: 'disparado', impacto: 'alto', urgencia: 'alta', chave_deduplicacao: `feed-on-call:${a.numero}` });
    expect(m.estado.envios[0]).toMatchObject({ situacao: 'pendente', tentativas: 1, erro: 'O FeedSM recusou (HTTP 503).' });
    await executarComando({ tipo: 'alerta.resolver', ids: [a.id], nota: '' }, cmd());
    status = 202;
    m.agora += 2 * MINUTO;
    await rodarMotor(deps(f.pedir));
    expect(m.estado.envios.map((v) => v.situacao)).toEqual(['enviado', 'pendente']);
    await rodarMotor(deps(f.pedir));
    expect(m.estado.envios.map((v) => v.situacao)).toEqual(['enviado', 'enviado']);

    status = 401;
    const b = await abrirP1();
    for (let i = 0; i < 6; i++) { await rodarMotor(deps(f.pedir)); m.agora += 241 * MINUTO; }
    expect(m.estado.envios.at(-1)).toMatchObject({ alertaId: b.id, situacao: 'falhou', tentativas: 6 });
    expect(m.estado.alertas.find((x) => x.id === b.id)!.enviadoAoFeedsm).toBe(false);
  });
});

describe('pedidos aos provedores', () => {
  const mensagem = { titulo: 'P1 <Teste> & "aspas"', curta: 'curta', falada: 'fala <b>', linhas: [['Alerta', 'ALR1']] as [string, string][], link: 'https://l.example/x', textoDoLink: 'Ver' };
  const um = (meio: Meio, segredos: Record<string, string>, config: Record<string, string> = {}, destino = '+5511900000000') => { const r = montar({ id: 'i', meio, destino, config, segredos, mensagem }); if ('erro' in r) throw new Error(r.erro); return r; };
  const conta = { conta: 'AC00000000000', de: '+15550000000' };
  it('Twilio: SMS, WhatsApp com modelo e voz com TwiML escapado', () => {
    const s = um('sms', { token: 't' }, conta);
    expect(s.url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC00000000000/Messages.json');
    expect(Object.fromEntries(new URLSearchParams(s.pedido.corpo))).toEqual({ To: '+5511900000000', From: '+15550000000', Body: 'curta' });
    const w = new URLSearchParams(um('whatsapp', { token: 't' }, { ...conta, modelo: 'HX1' }).pedido.corpo);
    expect([w.get('To'), w.get('ContentSid'), w.get('Body')]).toEqual(['whatsapp:+5511900000000', 'HX1', null]);
    const v = um('voz', { token: 't' }, conta);
    expect(v.url).toContain('/Calls.json');
    expect(new URLSearchParams(v.pedido.corpo).get('Twiml')).toContain('fala &#60;b&#62;');
  });
  it('Telegram, Resend, IFTTT, Slack e Teams', () => {
    expect(JSON.parse(um('telegram', { token: TELEGRAM }, {}, '12345').pedido.corpo!)).toMatchObject({ chat_id: '12345', text: 'curta' });
    expect(um('email', { chave: 'k' }, { de: 'a@b.example' }, 'x@y.example').pedido.cabecalhos).toMatchObject({ authorization: 'Bearer k', 'idempotency-key': 'i' }); // scan-secrets:allow
    expect(um('push', { chave: 'k/..' }).url).toBe('https://maker.ifttt.com/trigger/feed_on_call/with/key/k%2F..');
    expect(JSON.parse(um('slack', { url: 'https://hooks.slack.com/services/x' }).pedido.corpo!).text).toBe('P1 &lt;Teste&gt; &amp; "aspas"');
    expect(JSON.parse(um('teams', { url: 'https://x.webhook.office.com/y' }).pedido.corpo!).attachments[0].contentType).toBe('application/vnd.microsoft.card.adaptive');
  });
  it('recusa endereço de Slack e Teams de outro dono, e assina o webhook', () => {
    expect(() => um('slack', { url: 'https://hooks.slack.com.atacante.example/' })).toThrow();
    expect(() => um('teams', { url: 'https://webhook.office.com.atacante.example/' })).toThrow();
    const w = um('webhook', { url: 'https://d.example/', assinatura: 's' }).pedido;
    expect(w.cabecalhos!['x-oncall-assinatura']).toBe(`v1=${hmac('s', `v1:${w.cabecalhos!['x-oncall-timestamp']}:${w.corpo}`)}`);
  });
});

describe('responder pelo link', () => {
  const token = (a: { id: string; ciclo: number }, pessoaId = EU) => assinarConvite({ alertaId: a.id, ciclo: a.ciclo, pessoaId }, m.agora, LINKS);
  const d = () => ({ dados: m, segredo: LINKS, agora: m.agora });
  it('ver não muda nada; assumir e resolver mudam em nome da pessoa', async () => {
    const a = await abrirP1();
    const antes = JSON.stringify(m.estado);
    expect(await verConvite(token(a), d())).toMatchObject({ velho: false, meu: false, alerta: { numero: a.numero } });
    expect(JSON.stringify(m.estado)).toBe(antes);
    expect((await responderAlerta(token(a), 'assumir', d())).ok).toBe(true);
    expect(m.estado.alertas.at(-1)).toMatchObject({ estado: 'em_atendimento', responsavelId: EU });
    expect((await responderAlerta(token(a), 'resolver', d())).ok).toBe(true);
    expect(m.estado.alertas.at(-1)!.estado).toBe('resolvido');
  });
  it('recusa assinatura mexida, prazo vencido, ciclo antigo, observador e pessoa inativa', async () => {
    const a = await abrirP1();
    const t = token(a);
    expect(lerConvite(`${t.slice(0, -1)}${t.endsWith('A') ? 'B' : 'A'}`, m.agora, LINKS)).toBeNull();
    expect(lerConvite(t, m.agora, 'outro-segredo')).toBeNull();
    expect(lerConvite(t, m.agora + 24 * 60 * MINUTO, LINKS)).toBeNull();
    expect((await responderAlerta(token({ id: a.id, ciclo: 9 }), 'assumir', d())).ok).toBe(false);
    m.estado.pessoas.find((p) => p.id === EU)!.papel = 'observador';
    expect((await responderAlerta(t, 'assumir', d())).ok).toBe(false);
    m.estado.pessoas.find((p) => p.id === EU)!.ativa = false;
    expect(await verConvite(t, d())).toBeNull();
    expect(m.estado.alertas.at(-1)!.estado).toBe('disparado');
  });
  it('o link com UUID cabe num SMS', () => { expect(assinarConvite({ alertaId: crypto.randomUUID(), ciclo: 1, pessoaId: crypto.randomUUID() }, T0, LINKS).length).toBeLessThan(80); });
});

describe('credenciais e testes', () => {
  beforeEach(() => { m.estado.pessoas.find((p) => p.id === EU)!.papel = 'administrador'; });
  it('gera endereço e token, guarda só o resumo, e a chamada passa', async () => {
    const id = m.estado.origens.find((o) => o.exigeToken)!.id;
    const r = await gerarCredenciais(id, undefined, cmd());
    const { endereco, token } = (r as { segredos: { endereco: string; token: string } }).segredos;
    const identificador = endereco.split('/').at(-1)!;
    expect(JSON.stringify([...m.origens])).not.toContain(identificador);
    expect(JSON.stringify([...m.origens])).not.toContain(token);
    expect((await receberChamada(post({}, { authorization: `Bearer ${token}` }), identificador, '', { dados: m, chave })).status).toBe(200);
  });
  it('colar o segredo da assinatura não troca o endereço quando a persistência permite', async () => {
    const o = criarOrigem('sentry');
    m.estado.origens.at(-1)!.final = 'abcd';
    const gravar = vi.fn(async () => {});
    m.gravarAssinaturaDaOrigem = gravar;
    const r = await gerarCredenciais(o.id, 'segredo-do-sentry', cmd());
    expect(r).toMatchObject({ ok: true });
    expect((r as { segredos: object }).segredos).not.toHaveProperty('endereco');
    expect(gravar).toHaveBeenCalledOnce();
  });
  it('só administrador mexe em credencial', async () => {
    m.estado.pessoas.find((p) => p.id === EU)!.papel = 'responsavel';
    const canal = m.estado.canais[0]!.id;
    const rs = await Promise.all([gerarCredenciais(m.estado.origens[0]!.id, undefined, cmd()), guardarSegredoDoCanal(canal, { token: 'x' }, cmd()), testarCanal(canal, '+5511900000000', cmd()), guardarCredencialDoFeedsm('t'.repeat(43), cmd())]);
    expect(rs.every((r) => !r.ok)).toBe(true);
    expect(m.segredos.size).toBe(0);
  });
  it('guarda cifrado, testa e grava o resultado', async () => {
    const canal = m.estado.canais.find((c) => c.meio === 'telegram')!.id;
    expect(await guardarSegredoDoCanal(canal, { token: TELEGRAM }, cmd())).toEqual({ ok: true });
    expect(m.segredos.get(canal)).not.toContain('aaaa');
    const f = falso(({ p }) => { expect(p.corpo).toContain('Teste do Feed on-call'); return { ok: true, status: 403, corpo: '' }; });
    expect(await testarCanal(canal, '123456', cmd(f.pedir))).toEqual({ ok: false, erro: 'Telegram recusou (HTTP 403).' });
    expect(m.estado.canais.find((c) => c.id === canal)!.ultimoTeste).toMatchObject({ ok: false });
    expect((await testarCanal(canal, 'não é número', cmd(f.pedir))).ok).toBe(false);
  });
  it('cifra amarrada ao dono e à chave', () => {
    const c = cifrar('x', 'canal:1', chave);
    expect(decifrar(c, 'canal:1', chave)).toBe('x');
    expect(decifrar(c, 'canal:2', chave)).toBeNull();
    expect(decifrar(c, 'canal:1', randomBytes(32))).toBeNull();
  });
});

describe('entrar', () => {
  const montarLogin = () => {
    const enviados: string[] = []; const pendentes: (() => Promise<void>)[] = [];
    const d: DepsDoLogin = { dados: m, ip: '203.0.113.9', depois: (f) => pendentes.push(f), enviarCodigo: async (e) => { enviados.push(e); }, conferirCodigo: async (_e, c) => (c === '123456' ? 'u1' : null), desfazer: vi.fn(async () => {}) };
    return { d, enviados, rodar: () => Promise.all(pendentes.map((f) => f())) };
  };
  it('responde igual para quem existe e quem não existe, e só manda a quem existe', async () => {
    const l = montarLogin();
    const existe = m.estado.pessoas[0]!.email;
    const a = await pedirCodigo(existe, l.d);
    const b = await pedirCodigo('ninguem@fora.example', l.d); // scan-secrets:allow
    expect({ ...a, email: '' }).toEqual({ ...b, email: '' });
    expect(l.enviados).toEqual([]);
    await l.rodar();
    expect(l.enviados).toEqual([existe]);
  });
  it('limita tentativas de código e sai quando a conta não tem pessoa', async () => {
    const l = montarLogin();
    expect((await entrarComCodigo('a@b.example', '123 456', l.d))!.erro).toMatch(/errado/); // scan-secrets:allow
    expect(l.d.desfazer).toHaveBeenCalledOnce();
    m.usuarios.set('u1', EU);
    expect(await entrarComCodigo('a@b.example', '123456', l.d)).toBeNull(); // scan-secrets:allow
    for (let i = 0; i < 9; i++) await entrarComCodigo('a@b.example', '000000', l.d); // scan-secrets:allow
    expect((await entrarComCodigo('a@b.example', '123456', l.d))!.erro).toMatch(/Muitas/); // scan-secrets:allow
  });
  it.each(['//fora.example', '/\\fora.example', 'https://fora.example', '/a\n', '/entrar?volta=/', '/x/..//fora.example', null])('volta insegura vira início: %s', (v) => { expect(caminhoSeguro(v)).toBe('/'); });
  it('volta segura fica', () => { expect(caminhoSeguro('/alertas?ver=meus')).toBe('/alertas?ver=meus'); });
});

it('o registro esconde campo sensível', () => { expect(linha('erro', 'x', { token: 'abc', codigo: 'E1' })).toMatch(/\[oculto\].*E1/); });

describe('demonstração', () => {
  it('as rotas de API respondem 404 sem ambiente', async () => {
    const entrada = await import('@/app/api/v1/entrada/[identificador]/[[...resto]]/route');
    const c = { params: Promise.resolve({ identificador: 'x' }) };
    const { POST } = await import('@/app/api/interno/tique/route');
    expect((await entrada.POST(post({}), c)).status).toBe(404);
    expect((await entrada.GET(post({}), c)).status).toBe(404);
    expect((await POST(post({}))).status).toBe(404);
  });
});
