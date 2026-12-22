/**
 * Único lugar que lê process.env. Na demonstração nada é obrigatório; na
 * instalação, falta de variável derruba a subida com o nome dela, sem valor.
 */
import { z } from 'zod';

const vazioVira = (v: unknown) => (v === '' ? undefined : v);
const texto = (min = 1) => z.preprocess(vazioVira, z.string().min(min));
const endereco = z.preprocess(vazioVira, z.url({ protocol: /^https?$/ }));
const Instalacao = z.object({
  FEEDONCALL_URL: endereco,
  FEEDONCALL_BANCO_URL: texto(),
  FEEDONCALL_CHAVE_CIFRA: z.preprocess(vazioVira, z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'precisa ser 32 bytes em base64')),
  FEEDONCALL_SEGREDO_LINKS: texto(32),
  CRON_SECRET: texto(32),
  NEXT_PUBLIC_SUPABASE_URL: endereco,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: texto(),
});
export type AmbienteDaInstalacao = z.infer<typeof Instalacao>;

const bruto = process.env;
export const env = {
  modo: bruto.FEEDONCALL_MODO === 'instalacao' ? ('instalacao' as const) : ('demonstracao' as const),
  dev: bruto.NODE_ENV === 'development',
  /** Endereço público, sem barra no fim. Na demonstração, um exemplo. */
  urlBase: (bruto.FEEDONCALL_URL || 'https://oncall.exemplo.com.br').replace(/\/+$/, ''),
  /** Cabeçalho com o IP do cliente, escrito pela hospedagem. */
  cabecalhoDoIp: bruto.FEEDONCALL_CABECALHO_IP || (bruto.VERCEL ? 'x-vercel-forwarded-for' : null),
  /** Origem do Supabase para a CSP; nula na demonstração. */
  supabase: bruto.FEEDONCALL_MODO === 'instalacao' ? bruto.NEXT_PUBLIC_SUPABASE_URL || null : null,
};

let lida: AmbienteDaInstalacao | null = null;
/** Variáveis da instalação, conferidas uma vez. Nunca chame na demonstração. */
export function instalacao(): AmbienteDaInstalacao {
  if (lida) return lida;
  const r = Instalacao.safeParse(bruto);
  if (!r.success) throw new Error(`Configuração incompleta: ${r.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  return (lida = r.data);
}
