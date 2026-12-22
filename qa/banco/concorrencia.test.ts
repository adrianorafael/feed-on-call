import { afterAll, beforeAll, expect, it } from 'vitest';
import { ambiente, MOTOR, semear, type Pessoa } from './apoio';
import { aplicar } from '@/lib/dominio/comandos';
import { sinal } from '@/lib/dominio/conectores/leitura';
import { receber } from '@/lib/dominio/entrada';
import { aEnviar, tique } from '@/lib/dominio/motor';
import { MINUTO, iso } from '@/lib/dominio/tipos';
import { dados } from '@/lib/dados';
import { encerrar } from '@/lib/dados/conexao';

const dono = ambiente('concorrencia');
let atores: Record<string, Pessoa>;
beforeAll(async () => { ({ atores } = await semear(dono, Date.now())); });
afterAll(async () => { await encerrar(); await dono.end(); });
const em = (n: number) => Array.from({ length: n }, (_, i) => i);

it('vinte sinais iguais ao mesmo tempo viram um alerta com vinte ocorrências', async () => {
  await Promise.all(em(20).map(() => dados.transacionar(MOTOR, (e, ctx) => { receber(e, 'o-datadog', 'datadog', [sinal({ chave: 'junto', titulo: 'Mesmo problema' })], ctx); return { estado: e, resultado: null }; })));
  const r = await dono`select ocorrencias from oncall.alertas where chave = 'junto'`;
  expect(r.map((x) => x.ocorrencias)).toEqual([20]);
});

it('vinte sinais diferentes recebem vinte números seguidos', async () => {
  const n = await Promise.all(em(20).map((i) => dados.transacionar(MOTOR, (e, ctx) => { receber(e, 'o-datadog', 'datadog', [sinal({ chave: `n${i}`, titulo: `Problema ${i}` })], ctx); return { estado: e, resultado: Number(e.alertas.at(-1)!.numero.slice(3)) }; })));
  n.sort((a, b) => a - b);
  expect(n).toEqual(em(20).map((i) => n[0]! + i));
});

it('tiques simultâneos não repetem aviso e cada aviso é retirado uma vez só', async () => {
  await dono`update oncall.alertas set ciclo_inicio_em = ${iso(Date.now() - 6 * MINUTO)} where chave = 'junto'`;
  const retirar = () => dados.transacionar(MOTOR, (e, ctx) => {
    tique(e, ctx);
    const saem = aEnviar(e, ctx.agora);
    for (const v of saem) Object.assign(v, { situacao: 'enviando', enviadoEm: iso(ctx.agora) });
    return { estado: e, resultado: saem.map((v) => v.id) };
  });
  const ids = (await Promise.all(em(8).map(retirar))).flat();
  expect(ids.length).toBeGreaterThan(0);
  expect(new Set(ids).size).toBe(ids.length);
  const [r] = await dono`select count(*)::int as n from oncall.avisos where situacao = 'enviando'`;
  expect(r!.n).toBe(ids.length);
});

it('duas pessoas assumindo ao mesmo tempo: a segunda vê a primeira, nada se perde', async () => {
  const [a] = await dono<{ id: string }[]>`select id from oncall.alertas where chave = 'dd:checkout'`;
  const assumir = (id: string) => dados.transacionar(atores[id]!, (e, ctx) => { const r = aplicar(e, { tipo: 'alerta.assumir', ids: [a!.id] }, ctx); if (!r.ok) throw new Error(r.erro); return { estado: r.estado, resultado: null }; });
  await Promise.all([assumir('p-lucas'), assumir('p-juliana')]);
  const ev = await dono<{ texto: string }[]>`select texto from oncall.eventos where alerta_id = ${a!.id} and tipo = 'assumido' order by seq`;
  expect(ev).toHaveLength(2);
  expect(ev[1]!.texto).toContain('no lugar');
});
