/** Prepara o ambiente fictício e um banco com o estado de exemplo. Importe antes de lib/dados. */
import postgres from 'postgres';
import { aplicar, type Comando } from '@/lib/dominio/comandos';
import { estadoDeExemplo } from '@/lib/dominio/exemplo';
import type { Contexto, Estado } from '@/lib/dominio/tipos';
import type { Ator } from '@/lib/dados/contrato';
import { comoAtor } from '@/lib/dados/conexao';
import { gravarDiferenca, lerEstado } from '@/lib/dados/estado';

export type Pessoa = Extract<Ator, { tipo: 'pessoa' }>;
export const MOTOR: Ator = { tipo: 'motor' };

export function ambiente(caso: string) {
  const servidor = process.env.BANCO_DE_TESTE ?? '127.0.0.1:55432';
  Object.assign(process.env, {
    FEEDONCALL_MODO: 'instalacao', FEEDONCALL_URL: 'http://localhost:3000', FEEDONCALL_BANCO_URL: `postgres://oncall_app@${servidor}/t_${caso}`,
    FEEDONCALL_CHAVE_CIFRA: Buffer.alloc(32).toString('base64'), FEEDONCALL_SEGREDO_LINKS: 'x'.repeat(32), CRON_SECRET: 'x'.repeat(32),
    NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'ficticia',
  });
  return postgres(`postgres://postgres@${servidor}/t_${caso}`, { max: 4, onnotice: () => {} });
}

/** Grava o exemplo como dono do banco e cria uma conta para cada pessoa. */
export async function semear(dono: postgres.Sql, agora: number): Promise<{ estado: Estado; atores: Record<string, Pessoa> }> {
  const estado = estadoDeExemplo(agora);
  await dono.begin(async (tx) => { await gravarDiferenca(tx, await lerEstado(tx, 'tudo'), estado); });
  // O gatilho solta a credencial quando o servidor do FeedSM muda, e a semente acabou de mudá-lo.
  await dono`update oncall.config set feedsm_tem_credencial = ${estado.config.feedsm.temCredencial}`;
  await dono`select setval('oncall.numero_do_alerta', ${Math.max(...estado.alertas.map((a) => Number(a.numero.slice(3))))})`;
  const atores: Record<string, Pessoa> = {};
  const { dados } = await import('@/lib/dados');
  for (const p of estado.pessoas) {
    const [u] = await dono<{ id: string }[]>`insert into auth.users (email, email_confirmed_at) values (${p.email.toUpperCase()}, now()) returning id`;
    const pessoaId = await dados.vincularPessoa(u!.id);
    if (pessoaId !== p.id) throw new Error(`vínculo errado: ${pessoaId}`);
    atores[p.id] = { tipo: 'pessoa', usuarioId: u!.id, pessoaId: p.id };
  }
  return { estado, atores };
}

let n = 90_000;
export const contexto = (atorId: string | null, agora = Date.now()): Contexto => ({ agora, atorId, id: () => crypto.randomUUID(), numero: () => `ALR${String(++n).padStart(7, '0')}` });

class Desfazer extends Error {}
/** Grava como a pessoa e desfaz. Com `forcar`, o domínio a trata como administradora, para só o banco dizer não. */
export async function tentar(ator: Pessoa, c: Comando, forcar = false): Promise<'gravou' | 'negado' | string> {
  try {
    await comoAtor(ator, 'travada', async (tx) => {
      const antes = await lerEstado(tx, 'trabalho');
      const base = structuredClone(antes);
      const eu = base.pessoas.find((p) => p.id === ator.pessoaId)!;
      const papel = eu.papel;
      if (forcar) eu.papel = 'administrador';
      const r = aplicar(base, c, contexto(ator.pessoaId));
      if (!r.ok) throw new Error(`domínio: ${r.erro}`);
      const depois = r.estado.pessoas.find((p) => p.id === ator.pessoaId)!;
      if (forcar && depois.papel === 'administrador' && !(c.tipo === 'pessoa.salvar' && c.dados.id === ator.pessoaId)) depois.papel = papel;
      await gravarDiferenca(tx, antes, r.estado);
      await tx`set constraints all immediate`;
      throw new Desfazer();
    });
    return 'nada';
  } catch (e) {
    if (e instanceof Desfazer) return 'gravou';
    if (e instanceof Error && e.name === 'AcessoNegado') return 'negado';
    return `${(e as Error).name}: ${(e as Error).message}`;
  }
}
