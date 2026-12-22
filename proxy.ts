/** CSP por requisição e, na instalação, renovação da sessão. Não é barreira de autorização. */
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { cabecalhoCsp, gerarNonce, montarCsp } from '@/lib/seguranca/csp';

export async function proxy(request: NextRequest) {
  const csp = montarCsp(gerarNonce(), env.supabase);
  const sessao = env.modo === 'instalacao' ? await (await import('@/lib/servidor/sessao-no-proxy')).renovarSessao(request) : null;
  const h = new Headers(request.headers);
  h.set(cabecalhoCsp(env.dev), csp);
  h.set('x-oncall-caminho', request.nextUrl.pathname + request.nextUrl.search);
  const r = NextResponse.next({ request: { headers: h } });
  for (const { name, value, options } of sessao?.cookies ?? []) r.cookies.set(name, value, options);
  for (const [k, v] of Object.entries(sessao?.cabecalhos ?? {})) r.headers.set(k, v);
  r.headers.set(cabecalhoCsp(env.dev), csp);
  return r;
}
export const config = { matcher: ['/((?!_next/static/[\\w./-]+$|_next/image$|api/|apple-icon\\.png$|icon\\.svg$|fontes/[\\w.-]+$|marca/[\\w.-]+$).*)'] };
