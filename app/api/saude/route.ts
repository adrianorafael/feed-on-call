/** Para o monitor externo: diz só se o serviço responde com o banco. O motivo fica no registro. */
import { connection } from 'next/server';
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
    // A leitura mais leve do contrato; o endereço é reservado e nunca existe.
    await Promise.race([dados.emailAtivo('saude@feed-on-call.invalid'), tempo]); // scan-secrets:allow
    return responder({ situacao: 'ok' }, 200);
  } catch (e) {
    registro.erro('saude', { codigo: codigoDoErro(e) });
    return responder({ situacao: 'indisponivel' }, 503);
  } finally { clearTimeout(relogio); }
}
