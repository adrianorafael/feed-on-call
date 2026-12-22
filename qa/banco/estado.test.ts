import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ambiente, contexto, MOTOR, semear, type Pessoa } from './apoio';
import { aplicar } from '@/lib/dominio/comandos';
import { receber } from '@/lib/dominio/entrada';
import { podar } from '@/lib/dominio/alertas';
import { mascarar } from '@/lib/dominio/motor';
import { sinal } from '@/lib/dominio/conectores/leitura';
import { DIA, TETO_DA_TELA, iso, type Estado } from '@/lib/dominio/tipos';
import { dados } from '@/lib/dados';
import { encerrar } from '@/lib/dados/conexao';

const dono = ambiente('estado');
let estado: Estado;
let atores: Record<string, Pessoa>;
beforeAll(async () => { ({ estado, atores } = await semear(dono, Date.now())); });
afterAll(async () => { await encerrar(); await dono.end(); });

describe('ida e volta', () => {
  it('o motor lê exatamente o que foi gravado, na mesma ordem', async () => {
    expect(await dados.carregar(MOTOR)).toEqual(estado);
  });
  it('quem administra lê tudo; os outros veem o contato alheio com a máscara do domínio', async () => {
    expect(await dados.carregar(atores['p-rafael']!)).toEqual(estado);
    const visto = await dados.carregar(atores['p-lucas']!);
    const esperado = structuredClone(estado);
    for (const p of esperado.pessoas) if (p.id !== 'p-lucas') for (const c of p.contatos) c.valor = mascarar(c.meio, c.valor);
    expect(visto).toEqual(esperado);
    expect(JSON.stringify(visto)).not.toContain('+5511900000102');
  });
  it('gravar sem mudar nada não escreve nada', async () => {
    const antes = await dono`select id, xmin::text from oncall.alertas order by id`;
    await dados.transacionar(MOTOR, (e) => ({ estado: structuredClone(e), resultado: null }));
    expect(await dono`select id, xmin::text from oncall.alertas order by id`).toEqual(antes);
  });
});

describe('transacionar', () => {
  it('desiste sem gravar e desfaz quando a função falha', async () => {
    const mexer = (e: Estado) => { e.alertas[0]!.titulo = 'mudou'; return e; };
    expect(await dados.transacionar(MOTOR, (e) => { mexer(e); return { estado: null, resultado: 7 }; })).toBe(7);
    await expect(dados.transacionar(MOTOR, (e) => { mexer(e); throw new Error('parou'); })).rejects.toThrow('parou');
    expect((await dados.carregar(MOTOR)).alertas[0]!.titulo).toBe(estado.alertas[0]!.titulo);
  });
  it('numera em sequência e não repete número depois de uma falha', async () => {
    const abrir = (falhar: boolean) => dados.transacionar(MOTOR, (e, ctx) => {
      receber(e, 'o-zabbix', 'zabbix', [sinal({ chave: ctx.id(), titulo: 'Um' }), sinal({ chave: ctx.id(), titulo: 'Dois' })], ctx);
      if (falhar) throw new Error('parou');
      return { estado: e, resultado: e.alertas.slice(-2).map((a) => Number(a.numero.slice(3))) };
    });
    const [a, b] = await abrir(false);
    expect(b).toBe(a! + 1);
    await expect(abrir(true)).rejects.toThrow('parou');
    expect(await abrir(false)).toEqual([b! + 1, b! + 2]);
  });
  it('reabrir por cima de um alerta igual já aberto dá uma frase, não um erro interno', async () => {
    const [velho] = await dados.transacionar(MOTOR, (e, ctx) => {
      e.config.reabrirEmMin = 0;
      const s = sinal({ chave: 'repetido', titulo: 'Repetido' });
      receber(e, 'o-sentry', 'sentry', [s], ctx);
      receber(e, 'o-sentry', 'sentry', [{ ...s, situacao: 'resolvido' }], ctx);
      receber(e, 'o-sentry', 'sentry', [s], ctx);
      e.config.reabrirEmMin = 15;
      return { estado: e, resultado: e.alertas.filter((a) => a.chave === 'repetido').map((a) => a.id) };
    });
    await expect(dados.transacionar(atores['p-lucas']!, (e, ctx) => {
      const r = aplicar(e, { tipo: 'alerta.reabrir', id: velho! }, ctx);
      if (!r.ok) throw new Error(r.erro);
      return { estado: r.estado, resultado: null };
    })).rejects.toThrow('O mesmo problema já está aberto em ALR');
  });
  it('se dois abertos iguais passarem do domínio, o banco recusa com uma frase', async () => {
    await expect(dados.transacionar(MOTOR, (e, ctx) => {
      const a = e.alertas.find((x) => x.chave === 'repetido' && x.estado === 'resolvido')!;
      Object.assign(a, { estado: 'disparado', resolvidoEm: null, atualizadoEm: new Date(ctx.agora).toISOString() });
      return { estado: e, resultado: null };
    })).rejects.toThrow('Já existe um alerta aberto para o mesmo problema.');
  });
  it('apagar histórico sem o alerta é recusado; a retenção leva o alerta e o que é dele', async () => {
    await expect(dados.transacionar(MOTOR, (e) => { e.eventos = e.eventos.slice(1); return { estado: e, resultado: null }; })).rejects.toThrow('histórico');
    const alvo = estado.alertas.find((a) => a.estado === 'resolvido')!;
    await dono`update oncall.alertas set atualizado_em = ${iso(Date.now() - 200 * DIA)} where id = ${alvo.id}`;
    await dados.transacionar(MOTOR, (e, ctx) => { podar(e, ctx.agora); return { estado: e, resultado: null }; });
    const [r] = await dono`select (select count(*) from oncall.alertas where id = ${alvo.id})::int as a, (select count(*) from oncall.eventos where alerta_id = ${alvo.id})::int as e, (select count(*) from oncall.alertas)::int as total`;
    expect(r).toMatchObject({ a: 0, e: 0 });
    expect(r!.total).toBeGreaterThan(90);
  });
  it('o relógio e quem pede vêm do servidor', async () => {
    const c = await dados.transacionar(atores['p-lucas']!, (_, ctx) => ({ estado: null, resultado: ctx }));
    expect(c.atorId).toBe('p-lucas');
    expect(Math.abs(c.agora - Date.now())).toBeLessThan(5_000);
    expect(contexto(null).atorId).toBeNull();
  });
});

it('mede a leitura com 10 mil alertas', async () => {
  await dono`insert into oncall.alertas (id, numero, titulo, estado, prioridade, severidade, conector, chave, ciclo, ciclo_inicio_em, ocorrencias, ultima_ocorrencia_em, criado_em, atualizado_em)
    select 'v' || i, 'ALR' || (5000000 + i), 'Volume', 'resolvido', 'P3', 'media', 'zabbix', 'v' || i, 1, now(), 1, now(), now() - interval '40 days', now() - interval '40 days' from generate_series(1, 10000) i`;
  await dono`insert into oncall.eventos (id, alerta_id, tipo, em, texto) select 'v' || i || '.' || j, 'v' || i, 'nota', now() - interval '40 days', 'Texto de volume para medir' from generate_series(1, 10000) i, generate_series(1, 8) j`;
  const t0 = performance.now();
  const tudo = await dados.carregar(MOTOR);
  const t1 = performance.now();
  await dados.transacionar(MOTOR, (e) => ({ estado: e, resultado: null }));
  process.stdout.write(`10 mil alertas e 80 mil eventos: carregar ${Math.round(t1 - t0)} ms (${Math.round(JSON.stringify(tudo).length / 1e6)} MB), transacionar ${Math.round(performance.now() - t1)} ms\n`);
  expect(tudo.alertas.length).toBeGreaterThanOrEqual(TETO_DA_TELA);
  expect(tudo.alertas.length).toBeLessThan(TETO_DA_TELA + 200);
});
