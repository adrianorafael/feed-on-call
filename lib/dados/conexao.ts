/** Conexão única por processo. `oncall_app` só faz algo depois de assumir um papel. */
import 'server-only';
import postgres, { type TransactionSql } from 'postgres';
import { instalacao } from '@/lib/env';
import { AcessoNegado, traduzir } from './erros';
import type { Ator } from './contrato';

const guarda = globalThis as { bancoOncall?: postgres.Sql };

function banco(): postgres.Sql {
  if (guarda.bancoOncall) return guarda.bancoOncall;
  const url = new URL(instalacao().FEEDONCALL_BANCO_URL);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return (guarda.bancoOncall = postgres(url.href, {
    max: 5, idle_timeout: 20, connect_timeout: 10,
    // O pooler do Supabase em modo transação não guarda comando preparado.
    prepare: false,
    ...(local || url.searchParams.has('sslmode') ? {} : { ssl: 'require' as const }),
    onnotice: () => {},
  }));
}

export type Tx = TransactionSql;

/** Trava única da instalação (ADR 0001). O mesmo número está em criar_primeiro_administrador. */
const TRAVA = 7_302_614;

/**
 * Abre uma transação já no papel do ator. A trava vem antes da primeira
 * leitura, para a leitura enxergar o que a transação anterior gravou.
 */
export async function comoAtor<T>(ator: Ator, modo: 'leitura' | 'escrita' | 'travada', f: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await banco().begin(modo === 'leitura' ? 'isolation level repeatable read read only' : 'isolation level read committed', async (tx) => {
      await tx`select set_config('statement_timeout', '15s', true), set_config('lock_timeout', '10s', true), set_config('request.jwt.claims', ${ator.tipo === 'pessoa' ? JSON.stringify({ sub: ator.usuarioId, role: 'authenticated' }) : ''}, true)`;
      if (modo === 'travada') await tx`select pg_advisory_xact_lock(${TRAVA})`;
      if (ator.tipo === 'motor') { await tx`set local role oncall_motor`; return f(tx); }
      await tx`set local role oncall_pessoa`;
      const [eu] = await tx<{ id: string | null }[]>`select oncall.eu() as id`;
      if (!eu?.id || eu.id !== ator.pessoaId) throw new AcessoNegado('Entre de novo para continuar.');
      return f(tx);
    }) as T;
  } catch (erro) {
    throw traduzir(erro);
  }
}

/** Fecha as conexões. Só para testes e scripts. */
export async function encerrar(): Promise<void> {
  await guarda.bancoOncall?.end({ timeout: 5 });
  delete guarda.bancoOncall;
}
