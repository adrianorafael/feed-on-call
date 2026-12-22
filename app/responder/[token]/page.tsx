import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { env } from '@/lib/env';

// O endereço é uma credencial: não vai no Referer de nenhum link.
export const metadata: Metadata = { title: 'Responder ao alerta', referrer: 'no-referrer' };

/** Abrir não muda nada: leitor de e-mail e aplicativo de mensagem abrem links sozinhos. */
export default async function Pagina({ params }: { params: Promise<{ token: string }> }) {
  if (env.modo !== 'instalacao') notFound();
  const { token } = await params;
  const [{ dados }, { verConvite }, { Responder }, { responder }] = await Promise.all([import('@/lib/dados'), import('@/lib/servidor/responder'), import('@/telas/responder'), import('@/lib/servidor/responder-acao')]);
  return <Responder vista={await verConvite(token, { dados })} acao={responder.bind(null, token)} />;
}
