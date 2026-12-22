/** Renova a sessão do Supabase em cada página. Não decide acesso: isso é de `exigirSessao`. */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest } from 'next/server';
import { instalacao } from '@/lib/env';

export type SessaoRenovada = { cookies: { name: string; value: string; options: CookieOptions }[]; cabecalhos: Record<string, string> };

export async function renovarSessao(request: NextRequest): Promise<SessaoRenovada> {
  const saida: SessaoRenovada = { cookies: [], cabecalhos: {} };
  const i = instalacao();
  const supabase = createServerClient(i.NEXT_PUBLIC_SUPABASE_URL, i.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(novos, cabecalhos) {
        // Na requisição, para esta mesma página ler o token novo; na resposta, para o navegador.
        for (const { name, value } of novos) request.cookies.set(name, value);
        saida.cookies.push(...novos);
        Object.assign(saida.cabecalhos, cabecalhos);
      },
    },
  });
  // Nada entre criar o cliente e getClaims(): é ele que renova.
  try { await supabase.auth.getClaims(); } catch { /* sem rede: a página confere de novo e manda entrar */ }
  return saida;
}
