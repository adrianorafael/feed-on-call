/** Endereço de entrada das ferramentas. As regras estão em lib/servidor/entrada.ts. */
import { after } from 'next/server';
import { env } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';
import { naoEncontrado, receberChamada, verificarEndereco } from '@/lib/servidor/entrada';

export const maxDuration = 60;
type C = { params: Promise<{ identificador: string; resto?: string[] }> };

async function atender(c: C, f: (id: string, resto: string, dados: typeof import('@/lib/dados').dados) => Promise<Response>): Promise<Response> {
  if (env.modo !== 'instalacao') return naoEncontrado();
  const { identificador, resto = [] } = await c.params;
  try {
    return await f(identificador, resto.join('/'), (await import('@/lib/dados')).dados);
  } catch (e) {
    registro.erro('entrada.erro', { codigo: codigoDoErro(e) });
    return Response.json({ erro: 'Não conseguimos atender agora. Tente de novo.' }, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
}
export const GET = (_: Request, c: C) => atender(c, (id, resto, dados) => verificarEndereco(id, resto, { dados }));
export const POST = (req: Request, c: C) => atender(c, async (id, resto, dados) => {
  const r = await receberChamada(req, id, resto, { dados });
  // Quem está de plantão é avisado já, sem esperar o próximo minuto.
  if (r.ok) after(async () => (await import('@/lib/servidor/motor')).rodarMotorDepois({ dados }));
  return r;
});
