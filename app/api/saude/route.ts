/** Para o monitor externo: banco no ar e motor rodando. Motor parado é ninguém avisado, então também é 503. */
import { connection } from 'next/server';
import { MINUTO } from '@/lib/dominio/tipos';
import { env } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';

const responder = (corpo: unknown, status: number) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store' } });

export async function GET(): Promise<Response> {
  await connection();
  if (env.modo !== 'instalacao') return responder({ erro: 'Não encontrado.' }, 404);
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    const { dados } = await import('@/lib/dados');
    const tempo = new Promise<never>((_, r) => { relogio = setTimeout(() => r(new Error('tempo')), 5_000); });
    const ultimo = await Promise.race([dados.ultimoTique(), tempo]);
    if (ultimo && Date.now() - Date.parse(ultimo) > 5 * MINUTO) return responder({ situacao: 'motor_parado' }, 503);
    return responder({ situacao: 'ok' }, 200);
  } catch (e) {
    registro.erro('saude', { codigo: codigoDoErro(e) });
    return responder({ situacao: 'indisponivel' }, 503);
  } finally { clearTimeout(relogio); }
}
