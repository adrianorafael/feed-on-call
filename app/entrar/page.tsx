import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { env } from '@/lib/env';
import { caminhoSeguro } from '@/lib/servidor/caminho';

export const metadata: Metadata = { title: 'Entrar' };
export default async function Pagina({ searchParams }: { searchParams: Promise<{ volta?: string | string[] }> }) {
  if (env.modo !== 'instalacao') redirect('/');
  const volta = caminhoSeguro((await searchParams).volta);
  const { lerSessao } = await import('@/lib/servidor/sessao');
  if (await lerSessao()) redirect(volta);
  const [{ Entrar }, { entrar }] = await Promise.all([import('@/telas/entrar'), import('@/lib/servidor/entrar')]);
  return <Entrar acao={entrar} volta={volta} />;
}
