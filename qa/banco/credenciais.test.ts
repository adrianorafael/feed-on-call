import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ambiente, MOTOR, semear, type Pessoa } from './apoio';
import { dados } from '@/lib/dados';
import { encerrar } from '@/lib/dados/conexao';

const dono = ambiente('credenciais');
const rodar = promisify(execFile);
let atores: Record<string, Pessoa>;
const h = (c: string) => c.repeat(64);

/** Antes da semente: o banco ainda não tem ninguém. */
const script = (...a: string[]) => rodar('node', ['scripts/primeiro-administrador.mjs', ...a], { env: process.env }).then((r) => ({ codigo: 0, texto: r.stdout }), (e: { code: number; stderr: string }) => ({ codigo: e.code, texto: e.stderr }));
let primeiro: Awaited<ReturnType<typeof script>>[];
let criada: unknown[];
beforeAll(async () => {
  primeiro = [await script('Ana'), await script('Ana Lima', 'ANA@aurora.example'), await script('Outra Pessoa', 'outra@aurora.example')]; // scan-secrets:allow
  criada = [...await dono`select nome, email, papel from oncall.pessoas`];
  // A semente parte do estado de exemplo e tira a pessoa criada aqui.
  ({ atores } = await semear(dono, Date.now()));
}, 30_000);
afterAll(async () => { await encerrar(); await dono.end(); });

it('o script cria o primeiro administrador e só o primeiro', async () => {
  expect(primeiro.map((x) => x.codigo)).toEqual([2, 0, 1]);
  expect(primeiro[2]!.texto).toContain('Já existe um administrador ativo');
  expect(criada).toEqual([{ nome: 'Ana Lima', email: 'ana@aurora.example', papel: 'administrador' }]); // scan-secrets:allow
});

describe('segredos', () => {
  const c = { identificadorHash: h('a'), tokenHash: h('b'), assinaturaCifrada: 'cifrado', final: 'AbCd' };
  it('quem administra grava, o motor confere, e gravar de novo troca o endereço', async () => {
    const admin = atores['p-rafael']!;
    await dados.gravarCredenciaisDaOrigem(admin, 'o-grafana', c);
    expect(await dados.origemPorIdentificador(h('a'))).toEqual({ id: 'o-grafana', conector: 'grafana', ativa: true, exigeToken: false, tokenHash: h('b'), assinaturaCifrada: 'cifrado', topico: null });
    expect([await dados.fixarTopicoDaOrigem('o-grafana', 't1'), await dados.fixarTopicoDaOrigem('o-grafana', 't2'), await dados.fixarTopicoDaOrigem('o-grafana', 't1')]).toEqual([true, false, true]);
    await dados.gravarCredenciaisDaOrigem(admin, 'o-grafana', { ...c, identificadorHash: h('c'), assinaturaCifrada: null, final: 'WxYz' });
    expect(await dados.origemPorIdentificador(h('a'))).toBeNull();
    expect((await dados.carregar(admin)).origens.find((o) => o.id === 'o-grafana')).toMatchObject({ final: 'WxYz', temAssinatura: true });
    expect(await dados.origemPorIdentificador(h('c'))).toMatchObject({ assinaturaCifrada: 'cifrado', topico: null });
    await dados.gravarSegredoDoCanal(admin, 'n-email', 'x1');
    expect(await dados.segredoDoCanal('n-email')).toBe('x1');
    expect(await dados.segredoDoCanal('n-sms')).toBeNull();
    await dados.gravarCredencialDoFeedsm(admin, 'x2');
    expect(await dados.credencialDoFeedsm()).toBe('x2');
    // Mudar o caminho mantém o token; mudar o servidor o apaga.
    const url = (v: string) => dados.transacionar(admin, (e) => { const f = e.config.feedsm; if (new URL(v).host !== new URL(f.url || 'https://x.example').host) f.temCredencial = false; f.url = v; return { estado: e, resultado: null }; });
    await url('https://sm.example/a'); await dados.gravarCredencialDoFeedsm(admin, 'x3');
    await url('https://sm.example/b');
    expect(await dados.credencialDoFeedsm()).toBe('x3');
    await url('https://outro.example/b');
    expect(await dados.credencialDoFeedsm()).toBeNull();
    expect(await dados.ultimoTique()).toEqual(expect.any(String));
  });
  it('quem não administra não grava', async () => {
    for (const id of ['p-debora', 'p-carla']) {
      await expect(dados.gravarCredenciaisDaOrigem(atores[id]!, 'o-sentry', c)).rejects.toMatchObject({ name: 'AcessoNegado' });
      await expect(dados.gravarSegredoDoCanal(atores[id]!, 'n-sms', 'x')).rejects.toMatchObject({ name: 'AcessoNegado' });
      await expect(dados.gravarCredencialDoFeedsm(atores[id]!, 'x')).rejects.toMatchObject({ name: 'AcessoNegado' });
    }
  });
  it('origem que não existe não ganha credencial', async () => {
    await expect(dados.gravarCredenciaisDaOrigem(MOTOR, 'o-nada', { ...c, identificadorHash: h('d') })).rejects.toMatchObject({ name: 'Conflito' });
  });
});

describe('entrada de pessoas', () => {
  const conta = async (email: string, confirmado: boolean) => (await dono<{ id: string }[]>`insert into auth.users (email, email_confirmed_at) values (${email}, ${confirmado ? new Date() : null}) returning id`)[0]!.id;
  it('só pessoa ativa recebe código', async () => {
    expect(await dados.emailAtivo(' CARLA.mendes@aurora.example ')).toBe(true); // scan-secrets:allow
    expect(await dados.emailAtivo('ninguem@aurora.example')).toBe(false); // scan-secrets:allow
  });
  it('e-mail sem confirmação ou desconhecido não liga conta', async () => {
    expect(await dados.vincularPessoa(await conta('lucas.ferreira@aurora.example', false))).toBeNull(); // scan-secrets:allow
    expect(await dados.vincularPessoa(await conta('ninguem@aurora.example', true))).toBeNull(); // scan-secrets:allow
    expect(await dados.vincularPessoa(crypto.randomUUID())).toBeNull();
    expect(await dados.vincularPessoa(atores['p-lucas']!.usuarioId)).toBe('p-lucas');
  });
  it('trocar o e-mail da pessoa derruba a conta antiga na hora', async () => {
    await dados.transacionar(atores['p-rafael']!, (e) => { e.pessoas.find((p) => p.id === 'p-lucas')!.email = 'lucas.novo@aurora.example'; return { estado: e, resultado: null }; }); // scan-secrets:allow
    await expect(dados.carregar(atores['p-lucas']!)).rejects.toThrow('Entre de novo');
    expect(await dados.vincularPessoa(atores['p-lucas']!.usuarioId)).toBeNull();
    expect(await dados.vincularPessoa(await conta('lucas.novo@aurora.example', true))).toBe('p-lucas'); // scan-secrets:allow
  });
});

describe('limite e idempotência', () => {
  it('conta certo com chamadas ao mesmo tempo', async () => {
    // Janela longa para o teste não cair numa virada.
    const r = await Promise.all(Array.from({ length: 12 }, () => dados.dentroDoLimite('origem:x', 5, 86_400)));
    expect(r.filter(Boolean)).toHaveLength(5);
    expect(await dados.dentroDoLimite('origem:y', 5, 86_400)).toBe(true);
  });
  it('a primeira vez é uma só', async () => {
    const r = await Promise.all(Array.from({ length: 8 }, () => dados.primeiraVez('evt:1')));
    expect(r.filter(Boolean)).toHaveLength(1);
  });
  it('não guarda a chave em claro e apaga o vencido', async () => {
    expect(await dono`select 1 from oncall.limites where chave like 'origem%' union all select 1 from oncall.chaves_usadas where chave like 'evt%'`).toHaveLength(0);
    await dono`update oncall.limites set expira_em = now() - interval '1 hour'`;
    await dono`update oncall.chaves_usadas set expira_em = now() - interval '1 hour'`;
    expect(await dados.primeiraVez('evt:1')).toBe(true);
    await dados.dentroDoLimite('origem:z', 5, 86_400);
    expect(await dono`select 1 from oncall.limites where expira_em < now() union all select 1 from oncall.chaves_usadas where expira_em < now()`).toHaveLength(0);
  });
});
