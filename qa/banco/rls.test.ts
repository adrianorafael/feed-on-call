/** SQL direto, sem passar pelo domínio: o que cada papel do banco consegue. */
import type { TransactionSql } from 'postgres';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ambiente, semear, type Pessoa } from './apoio';
import { dados } from '@/lib/dados';
import { encerrar } from '@/lib/dados/conexao';
import type { Estado } from '@/lib/dominio/tipos';

const dono = ambiente('rls');
const app = postgres(process.env.FEEDONCALL_BANCO_URL!, { max: 1 });
let estado: Estado;
let atores: Record<string, Pessoa>;
beforeAll(async () => { ({ estado, atores } = await semear(dono, Date.now())); });
afterAll(async () => { await encerrar(); await app.end(); await dono.end(); });

/** Roda e desfaz. Devolve quantas linhas o comando alcançou, ou o código do erro. */
async function como(papel: string, sub: string | null, f: (tx: TransactionSql) => PromiseLike<{ count: number }>, sql = dono): Promise<number | string> {
  let n = 0;
  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(sub ? { sub, role: 'authenticated' } : {})}, true), set_config('role', ${papel}, true)`;
      n = (await f(tx)).count;
      throw new Error('desfazer');
    });
  } catch (e) { const c = (e as { code?: string }).code; if (c) return c; if ((e as Error).message !== 'desfazer') throw e; }
  return n;
}
const pessoa = (id: string, f: Parameters<typeof como>[2]) => como('oncall_pessoa', atores[id]!.usuarioId, f);
const NEGADO = '42501';

describe('quem não passa pelo servidor', () => {
  it('anon, authenticated e service_role não alcançam tabela nem função', async () => {
    const tabelas = (await dono<{ t: string }[]>`select 'oncall.' || tablename as t from pg_tables where schemaname = 'oncall'`).map((x) => x.t);
    expect(tabelas.length).toBe(22);
    for (const papel of ['anon', 'authenticated', 'service_role']) {
      for (const t of tabelas) expect(await como(papel, atores['p-rafael']!.usuarioId, (tx) => tx`select 1 from ${tx(t)}`), `${papel} ${t}`).toBe(NEGADO);
      expect(await como(papel, null, (tx) => tx`select oncall.criar_primeiro_administrador('Alguém', 'a@b.example')`)).toBe(NEGADO); // scan-secrets:allow
      expect(await como(papel, null, (tx) => tx`select * from oncall.contatos_mascarados()`)).toBe(NEGADO);
    }
  });
  it('oncall_app sem assumir papel não lê nada', async () => {
    await expect(app`select 1 from oncall.pessoas`).rejects.toMatchObject({ code: NEGADO });
    await expect(app`select 1 from auth.users`).rejects.toMatchObject({ code: NEGADO });
  });
  it('toda tabela tem RLS e nenhuma função ficou para PUBLIC', async () => {
    expect(await dono`select relname from pg_class where relnamespace = 'oncall'::regnamespace and relkind = 'r' and not relrowsecurity`).toHaveLength(0);
    expect(await dono`select proname from pg_proc p where pronamespace = 'oncall'::regnamespace and (proacl is null or exists (select from aclexplode(proacl) where grantee = 0))`).toHaveLength(0);
    expect(await dono`select proname from pg_proc where pronamespace = 'oncall'::regnamespace and prosecdef and not coalesce(proconfig @> array['search_path=""'], false)`).toHaveLength(0);
  });
});

describe('pessoa', () => {
  it('sem conta ligada, ou desativada, não vê nada', async () => {
    expect(await como('oncall_pessoa', null, (tx) => tx`select 1 from oncall.alertas`)).toBe(0);
    expect(await como('oncall_pessoa', crypto.randomUUID(), (tx) => tx`select 1 from oncall.pessoas`)).toBe(0);
    await dono`update oncall.pessoas set ativa = false where id = 'p-bruno'`;
    expect(await pessoa('p-bruno', (tx) => tx`select 1 from oncall.alertas`)).toBe(0);
    await expect(dados.carregar(atores['p-bruno']!)).rejects.toThrow('Entre de novo');
    await dono`update oncall.pessoas set ativa = true where id = 'p-bruno'`;
    await expect(dados.carregar({ ...atores['p-bruno']!, pessoaId: 'p-rafael' })).rejects.toThrow('Entre de novo');
  });
  it('lê só os próprios contatos; quem administra lê todos', async () => {
    const total = estado.pessoas.reduce((n, p) => n + p.contatos.length, 0);
    expect(await pessoa('p-lucas', (tx) => tx`select 1 from oncall.contatos`)).toBe(4);
    expect(await pessoa('p-lucas', (tx) => tx`select 1 from oncall.contatos_mascarados() where valor ~ '^[+0-9]{6,}$'`)).toBe(0);
    expect(await pessoa('p-rafael', (tx) => tx`select 1 from oncall.contatos`)).toBe(total);
  });
  it.each(['p-lucas', 'p-rafael'])('%s não lê segredo, hash, limite nem auth.users', async (id) => {
    for (const t of ['oncall.segredos_da_origem', 'oncall.segredos_do_canal', 'oncall.segredo_do_feedsm', 'oncall.limites', 'oncall.chaves_usadas', 'auth.users'])
      expect(await pessoa(id, (tx) => tx`select 1 from ${tx(t)}`), t).toBe(NEGADO);
  });
  it('não se promove, não muda o próprio e-mail nem o vínculo', async () => {
    expect(await pessoa('p-lucas', (tx) => tx`update oncall.pessoas set papel = 'administrador' where id = 'p-lucas'`)).toBe(NEGADO);
    expect(await pessoa('p-lucas', (tx) => tx`update oncall.pessoas set email = 'outro@aurora.example' where id = 'p-lucas'`)).toBe(NEGADO); // scan-secrets:allow
    expect(await pessoa('p-carla', (tx) => tx`update oncall.pessoas set papel = 'responsavel' where id = 'p-carla'`)).toBe(NEGADO);
    expect(await pessoa('p-rafael', (tx) => tx`update oncall.pessoas set usuario_id = null where id = 'p-lucas'`)).toBe(NEGADO);
    expect(await pessoa('p-lucas', (tx) => tx`update oncall.pessoas set fuso = 'America/Recife' where id <> 'p-lucas'`)).toBe(0);
    expect(await pessoa('p-lucas', (tx) => tx`update oncall.equipes set membros = '[{"pessoaId": "p-lucas", "papel": "gestor"}]'`)).toBe(0);
    expect(await pessoa('p-lucas', (tx) => tx`select oncall.criar_primeiro_administrador('Alguém', 'a@b.example')`)).toBe(NEGADO); // scan-secrets:allow
    expect(await pessoa('p-lucas', (tx) => tx`select oncall.vincular_pessoa(${atores['p-rafael']!.usuarioId}::uuid)`)).toBe(NEGADO);
    expect(await pessoa('p-rafael', (tx) => tx`update oncall.pessoas set papel = 'responsavel' where id = 'p-rafael'`)).toBe('23514');
  });
  it('não falsifica nem apaga histórico', async () => {
    const a = estado.alertas.at(-1)!.id;
    for (const id of ['p-lucas', 'p-rafael']) {
      expect(await pessoa(id, (tx) => tx`delete from oncall.alertas`)).toBe(NEGADO);
      expect(await pessoa(id, (tx) => tx`update oncall.eventos set texto = ''`)).toBe(NEGADO);
      expect(await pessoa(id, (tx) => tx`delete from oncall.eventos`)).toBe(NEGADO);
      expect(await pessoa(id, (tx) => tx`update oncall.alertas set titulo = '' where id = ${a}`)).toBe(NEGADO);
      expect(await pessoa(id, (tx) => tx`insert into oncall.eventos (id, alerta_id, tipo, em, autor_id, texto) values ('x', ${a}, 'nota', now(), 'p-debora', 'Não fui eu')`)).toBe(NEGADO);
      expect(await pessoa(id, (tx) => tx`update oncall.pulso set falhas = 0`)).toBe(NEGADO);
    }
  });
  it('só cria aviso de chamado e só cancela o que está na fila', async () => {
    const a = estado.alertas.at(-1)!.id;
    const aviso = (ordinal: number, situacao: string) => (tx: TransactionSql) => tx`insert into oncall.avisos (id, alerta_id, ciclo, ordinal, pessoa_id, contato_id, meio, destino, tentativa, situacao, criado_em, enviar_apos)
      values (${`${a}.1.${ordinal}.p-debora.c.1`}, ${a}, 1, ${ordinal}, 'p-debora', 'c', 'sms', '***', 1, ${situacao}, now(), now())`;
    expect(await pessoa('p-lucas', aviso(1_000, 'pendente'))).toBe(1);
    expect(await pessoa('p-lucas', aviso(0, 'pendente'))).toBe(NEGADO);
    expect(await pessoa('p-lucas', aviso(1_000, 'enviado'))).toBe(NEGADO);
    expect(await pessoa('p-carla', aviso(1_000, 'pendente'))).toBe(NEGADO);
    expect(await pessoa('p-lucas', (tx) => tx`update oncall.avisos set situacao = 'cancelado' where situacao = 'enviado'`)).toBe(0);
  });
});

describe('motor', () => {
  const motor = (f: Parameters<typeof como>[2]) => como('oncall_motor', null, f);
  it('não mexe em cadastro nem em pessoa', async () => {
    expect(await motor((tx) => tx`update oncall.pessoas set papel = 'administrador'`)).toBe(NEGADO);
    expect(await motor((tx) => tx`update oncall.contatos set valor = ''`)).toBe(NEGADO);
    expect(await motor((tx) => tx`delete from oncall.equipes`)).toBe(NEGADO);
    expect(await motor((tx) => tx`update oncall.config set feedsm_url = ''`)).toBe(NEGADO);
    expect(await motor((tx) => tx`update oncall.eventos set texto = ''`)).toBe(NEGADO);
  });
  it('o mesmo aviso não entra duas vezes, nem com id que não é a chave', async () => {
    const v = estado.avisos[0]!;
    const copia = (id: string) => (tx: TransactionSql) => tx`insert into oncall.avisos (id, alerta_id, ciclo, ordinal, pessoa_id, canal_id, contato_id, meio, destino, tentativa, situacao, criado_em, enviar_apos)
      select ${id}, alerta_id, ciclo, ordinal, pessoa_id, canal_id, contato_id, meio, destino, tentativa, 'pendente', now(), now() from oncall.avisos where id = ${v.id}`;
    expect(await motor(copia(v.id))).toBe('23505');
    expect(await motor(copia('outro'))).toBe('23514');
  });
  it('dois alertas abertos com a mesma origem e chave são recusados', async () => {
    const a = estado.alertas.find((x) => x.estado !== 'resolvido')!;
    expect(await motor((tx) => tx`insert into oncall.alertas (id, numero, titulo, estado, prioridade, severidade, origem_id, conector, chave, ciclo, ciclo_inicio_em, ocorrencias, ultima_ocorrencia_em, criado_em, atualizado_em)
      values ('dup', 'ALR9999999', 'x', 'disparado', 'P1', 'alta', ${a.origemId}, 'zabbix', ${a.chave}, 1, now(), 1, now(), now(), now())`)).toBe('23505');
  });
});
