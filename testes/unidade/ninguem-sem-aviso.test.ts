/** Regressão do QA da versão 0.1.0: cada caso já deixou um alerta sem avisar ninguém. */
import { describe, expect, it } from 'vitest';
import { aplicar, type Comando } from '@/lib/dominio/comandos';
import { sinal } from '@/lib/dominio/conectores/leitura';
import { receber } from '@/lib/dominio/entrada';
import { plantaoEm, trechos } from '@/lib/dominio/escalas';
import { destinatarios } from '@/lib/dominio/escalonamento';
import { EU, cadastroDeExemplo, simularEnvio } from '@/lib/dominio/exemplo';
import { tique } from '@/lib/dominio/motor';
import { rotear } from '@/lib/dominio/roteamento';
import { HORA, MINUTO, iso, type Camada, type Contexto, type Escala, type Estado, type Sinal } from '@/lib/dominio/tipos';
import { minutosEmTexto } from '@/lib/formatos';

const AGORA = Date.parse('2026-12-22T15:00:00Z');
let n = 0;
const ctx = (agora = AGORA, atorId: string | null = null): Contexto => ({ agora, atorId, id: () => `id${++n}`, numero: () => `ALR${String(++n).padStart(7, '0')}` });
const base = () => { const e = cadastroDeExemplo(AGORA); e.regras = []; e.origens.forEach((o) => { o.sinalDeVidaMin = null; }); return e; };
const mandar = (e: Estado, chave: string, x: Partial<Sinal> = {}, t = AGORA) => receber(e, 'o-datadog', 'datadog', [sinal({ chave, titulo: `Alerta ${chave}`, severidade: 'critica', servico: 'Checkout', ...x })], ctx(t));
const correr = (e: Estado, de: number, ate = de, falha?: () => string) => { for (let t = de; t <= ate; t += MINUTO) { tique(e, ctx(t)); simularEnvio(e, t, falha); } };
const mandou = (e: Estado, c: Comando, t = AGORA) => { const r = aplicar(e, c, ctx(t, EU)); if (!r.ok) throw new Error(r.erro); return r.estado; };
const pessoais = (e: Estado) => e.avisos.filter((v) => v.pessoaId && v.situacao === 'enviado');
const calar = (e: Estado) => e.pessoas.forEach((p) => { p.silencio = { ativo: true, de: '22:00', ate: '07:00', modo: 'segurar' }; });

describe('motor parado', () => {
  it.each([0, 2])('duas horas fora, %i repetições: o alerta começa do primeiro passo na volta', (repeticoes) => {
    const e = base(); e.politicas.forEach((p) => { p.repeticoes = repeticoes; });
    e.pulso.ultimoEm = iso(AGORA);
    mandar(e, 'a');
    correr(e, AGORA + 2 * HORA);
    expect(pessoais(e).length).toBeGreaterThan(0);
    expect(e.eventos.some((x) => x.tipo === 'esgotado')).toBe(false);
  });
  it('o passo 1 saiu antes da parada: os outros saem depois', () => {
    const e = base(); e.politicas.forEach((p) => { p.repeticoes = 0; });
    mandar(e, 'a'); correr(e, AGORA);
    correr(e, AGORA + 2 * HORA, AGORA + 3 * HORA);
    expect(new Set(e.avisos.map((v) => v.ordinal)).size).toBe(e.politicas.find((p) => p.id === e.alertas[0]!.politicaId)!.passos.length);
  });
  it('aviso guardado até as 7h sai mesmo se o motor só voltar às 8h30', () => {
    const e = base(); calar(e); e.politicas.forEach((p) => { p.repeticoes = 0; });
    const t = Date.parse('2026-12-23T04:00:00Z');
    mandar(e, 'a', { severidade: 'alta' }, t);
    correr(e, t, t + 5 * HORA);
    expect(pessoais(e)).toHaveLength(0);
    correr(e, Date.parse('2026-12-23T11:30:00Z'));
    expect(pessoais(e).length).toBeGreaterThan(0);
  });
});

describe('pessoa que manda avisar é obedecida', () => {
  const par = () => { const e = base(); mandar(e, 'a'); mandar(e, 'b', {}, AGORA + MINUTO); expect(e.alertas[1]!.principalId).toBe(e.alertas[0]!.id); return e; };
  it.each(['alerta.resolver', 'alerta.assumir'] as const)('reabrir um relacionado depois de %s', (tipo) => {
    let e = par();
    const ids = [e.alertas[0]!.id];
    e = mandou(e, tipo === 'alerta.resolver' ? { tipo, ids, nota: '' } : { tipo, ids }, AGORA + 2 * MINUTO);
    e = mandou(e, { tipo: 'alerta.reabrir', id: e.alertas[1]!.id }, AGORA + 3 * MINUTO);
    correr(e, AGORA + 3 * MINUTO);
    expect(pessoais(e).some((v) => v.alertaId === e.alertas[1]!.id)).toBe(true);
  });
  it.each(['manutencao', 'geral'])('escalar agora durante silêncio (%s)', (qual) => {
    let e = base();
    if (qual === 'geral') e.config.silencioAte = iso(AGORA + 3 * HORA);
    else e.servicos.forEach((s) => { s.manutencoes = [{ id: 'm', de: iso(AGORA), ate: iso(AGORA + 3 * HORA), motivo: '' }]; });
    mandar(e, 'a'); correr(e, AGORA);
    expect(e.avisos).toHaveLength(0);
    e = mandou(e, { tipo: 'alerta.escalar', id: e.alertas[0]!.id }, AGORA + 40 * MINUTO);
    correr(e, AGORA + 40 * MINUTO, AGORA + 42 * MINUTO);
    expect(pessoais(e).length).toBeGreaterThan(0);
    expect(e.alertas[0]!.silenciado).toBeNull();
  });
  it('subir para P1 no horário de silêncio avisa na hora', () => {
    let e = base(); calar(e); e.politicas.forEach((p) => { p.repeticoes = 0; });
    const t = Date.parse('2026-12-23T02:00:00Z');
    mandar(e, 'a', { severidade: 'alta' }, t);
    correr(e, t, t + 150 * MINUTO);
    expect(pessoais(e)).toHaveLength(0);
    e = mandou(e, { tipo: 'alerta.prioridade', id: e.alertas[0]!.id, prioridade: 'P1' }, t + 150 * MINUTO);
    correr(e, t + 150 * MINUTO);
    expect(pessoais(e).length).toBeGreaterThan(0);
  });
  it('relacionado que fica mais grave que o principal aciona; menos grave, não', () => {
    let e = base();
    mandar(e, 'a', { severidade: 'media' }); mandar(e, 'b', { severidade: 'media' });
    const id = e.alertas[1]!.id;
    e = mandou(e, { tipo: 'alerta.prioridade', id, prioridade: 'P4' });
    expect(e.alertas[1]!.principalId).not.toBeNull();
    e = mandou(e, { tipo: 'alerta.prioridade', id, prioridade: 'P1' });
    correr(e, AGORA);
    expect(e.avisos.some((v) => v.alertaId === id)).toBe(true);
  });
  it('pedido de ajuda que falha é repetido, mesmo com alguém no alerta', () => {
    let e = base(); mandar(e, 'a');
    e = mandou(e, { tipo: 'alerta.assumir', ids: [e.alertas[0]!.id] });
    e = mandou(e, { tipo: 'alerta.chamar', id: e.alertas[0]!.id, pessoaId: 'p-lucas' });
    correr(e, AGORA, AGORA + 15 * MINUTO, () => 'sem crédito');
    expect(Math.max(...e.avisos.map((v) => v.tentativa))).toBe(3);
    expect(e.eventos.some((x) => x.tipo === 'aviso_falhou')).toBe(true);
  });
});

describe('quem cobre de verdade', () => {
  it('pessoa desativada vira buraco ou passa à camada de baixo, e não pode ser chamada nem substituir', () => {
    const e = base(); mandar(e, 'a');
    const k = e.escalas[0]!;
    e.pessoas.find((x) => x.id === plantaoEm(k, e, AGORA)!.pessoaId)!.ativa = false;
    const depois = plantaoEm(k, e, AGORA);
    expect(destinatarios(e, [{ tipo: 'escala', id: k.id }], AGORA).map((d) => d.id)).toEqual(depois ? [depois.pessoaId] : []);
    const fora = e.pessoas.find((x) => !x.ativa)!.id;
    for (const c of [{ tipo: 'alerta.chamar', id: e.alertas[0]!.id, pessoaId: fora }, { tipo: 'substituicao.criar', escalaId: k.id, pessoaId: fora, de: iso(AGORA), ate: iso(AGORA + HORA), motivo: '' }]) expect(aplicar(e, c, ctx(AGORA, EU)).ok).toBe(false);
  });
  it('a linha do tempo diz quando a pessoa não tem contato', () => {
    const e = base(); e.pessoas.forEach((p) => { p.contatos = []; });
    mandar(e, 'a'); correr(e, AGORA);
    expect(e.eventos.find((x) => x.tipo === 'passo')!.texto).toContain('não cadastrou contato');
  });
  const camada = (x: Partial<Camada>): Camada => ({ id: 'c', nome: 'c', inicio: '2026-01-01', trocaHora: '09:00', trocaDia: 1, rotacao: 'diaria', cada: 1, participantes: ['a', 'b', 'c'], restricoes: [], ...x });
  const escala = (c: Camada, fuso = 'America/New_York'): Escala => ({ id: 'k', nome: 'k', equipeId: 'q', fuso, camadas: [c] });
  const vazio = { substituicoes: [], pessoas: [] };
  it('turno de 24 horas troca na mesma hora local depois do horário de verão', () => {
    const t = trechos(escala(camada({ rotacao: 'horas', cada: 24, inicio: '2026-03-01' })), vazio, Date.parse('2026-03-10T00:00:00Z'), Date.parse('2026-03-11T00:00:00Z'));
    expect(iso(t[1]!.de)).toBe('2026-03-10T13:00:00.000Z');
  });
  it('na noite em que a hora se repete, a troca é uma só', () => {
    expect(trechos(escala(camada({ trocaHora: '01:30', inicio: '2026-10-01' })), vazio, Date.parse('2026-11-01T04:00:00Z'), Date.parse('2026-11-01T12:00:00Z'))).toHaveLength(2);
  });
  it('buraco de 15 minutos aparece', () => {
    const t = trechos(escala(camada({ restricoes: [{ dias: [0, 1, 2, 3, 4, 5, 6], de: '09:20', ate: '09:05' }] }), 'America/Sao_Paulo'), vazio, Date.parse('2026-12-10T10:00:00Z'), Date.parse('2026-12-10T18:00:00Z'));
    expect(t.filter((x) => !x.plantao).map((x) => [iso(x.de), iso(x.ate)])).toEqual([['2026-12-10T12:05:00.000Z', '2026-12-10T12:20:00.000Z']]);
  });
});

describe('entrada', () => {
  it('sem gravidade informada, vale o padrão do serviço', () => {
    const e = base();
    expect(rotear(e, sinal({ chave: 'x', titulo: 'x', servico: 'Checkout' }), 'proprio', null).prioridade).toBe(e.servicos.find((s) => s.nome === 'Checkout')!.prioridadePadrao);
    expect(rotear(e, sinal({ chave: 'x', titulo: 'x', servico: 'Checkout', severidade: 'baixa' }), 'proprio', null).prioridade).toBe('P4');
  });
  it('a mesma chave que volta mais grave sobe a prioridade, uma vez, e nunca desce', () => {
    const e = base(); mandar(e, 'a', { severidade: 'media' }); correr(e, AGORA);
    mandar(e, 'a', {}, AGORA + MINUTO); mandar(e, 'a', {}, AGORA + 2 * MINUTO); mandar(e, 'a', { severidade: 'baixa' }, AGORA + 3 * MINUTO);
    expect([e.alertas[0]!.prioridade, e.alertas[0]!.ciclo]).toEqual(['P1', 2]);
  });
  it('alerta reaberto volta ao FeedSM', () => {
    const e = base(); e.config.feedsm.ativo = true; e.config.feedsm.prioridades = ['P1'];
    mandar(e, 'a'); mandar(e, 'a', { situacao: 'resolvido' }, AGORA + MINUTO); mandar(e, 'a', {}, AGORA + 5 * MINUTO);
    expect(e.envios.map((x) => x.status)).toEqual(['disparado', 'resolvido', 'disparado']);
  });
  it('sinal de vida resolvido à mão não renasce a cada minuto', () => {
    let e = base(); const o = e.origens[1]!; o.sinalDeVidaMin = 30; o.ultimoSinalEm = iso(AGORA - HORA);
    correr(e, AGORA);
    for (let m = 1; m <= 5; m++) { const ids = e.alertas.filter((a) => a.estado !== 'resolvido').map((a) => a.id); if (ids.length) e = mandou(e, { tipo: 'alerta.resolver', ids, nota: '' }, AGORA + m * MINUTO); correr(e, AGORA + m * MINUTO); }
    expect(e.alertas).toHaveLength(1);
  });
  it('minutos arredondam antes de virar hora', () => {
    expect([minutosEmTexto(59.6), minutosEmTexto(119.7)]).toEqual(['1 h', '2 h']);
  });
});
