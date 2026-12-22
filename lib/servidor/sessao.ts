import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { dados } from '@/lib/dados';
import type { Ator } from '@/lib/dados/contrato';
import { env, instalacao } from '@/lib/env';
import { caminhoSeguro } from './caminho';

/** Um cliente por requisição, com a chave pública e os cookies da pessoa. */
export async function clienteDaPessoa() {
  const loja = await cookies();
  const i = instalacao();
  return createServerClient(i.NEXT_PUBLIC_SUPABASE_URL, i.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => loja.getAll(),
      setAll(novos) {
        // Página não grava cookie e o Next lança; quem renova é o proxy.
        try { for (const { name, value, options } of novos) loja.set(name, value, options); } catch { /* página */ }
      },
    },
  });
}

type AtorPessoa = Extract<Ator, { tipo: 'pessoa' }>;
/** Assinatura do token conferida e pessoa ainda ativa, a cada requisição. */
export const lerSessao = cache(async (): Promise<AtorPessoa | null> => {
  if (env.modo !== 'instalacao') return null;
  const { data } = await (await clienteDaPessoa()).auth.getClaims();
  const usuarioId = data?.claims?.sub;
  if (!usuarioId) return null;
  const pessoaId = await dados.vincularPessoa(usuarioId);
  return pessoaId ? { tipo: 'pessoa', usuarioId, pessoaId } : null;
});

/** Para páginas: sem sessão, manda entrar e guarda a volta. */
export async function exigirSessao(): Promise<AtorPessoa> {
  const s = await lerSessao();
  if (s) return s;
  const volta = caminhoSeguro((await headers()).get('x-oncall-caminho'));
  redirect(volta === '/' ? '/entrar' : `/entrar?volta=${encodeURIComponent(volta)}`);
}
