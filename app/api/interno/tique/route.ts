/** Um minuto do motor. Chamado pelo agendador com `Authorization: Bearer <CRON_SECRET>`. */
import { env, instalacao } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';
import { bearer, confere } from '@/lib/seguranca/segredo';

export const maxDuration = 120;
const responder = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req: Request): Promise<Response> {
  if (env.modo !== 'instalacao') return responder({ erro: 'Não encontrado.' }, 404);
  try {
    if (!confere(bearer(req.headers), instalacao().CRON_SECRET)) return responder({ erro: 'Não autorizado.' }, 401);
    const { dados } = await import('@/lib/dados');
    const r = await (await import('@/lib/servidor/motor')).rodarMotor({ dados });
    registro.info('motor.tique', r);
    return responder(r);
  } catch (e) {
    registro.erro('motor.tique', { codigo: codigoDoErro(e) });
    return responder({ erro: 'O motor não terminou.' }, 500);
  }
}
