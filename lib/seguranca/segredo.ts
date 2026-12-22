import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const resumo = (v: string): string => createHash('sha256').update(v, 'utf8').digest('hex');
/** 32 bytes aleatórios em 43 caracteres. */
export const segredoNovo = (): string => randomBytes(32).toString('base64url');

/** Compara em tempo constante; os resumos igualam o tamanho. Vazio nunca confere. */
export function confere(recebido: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!recebido || !esperado) return false;
  return timingSafeEqual(createHash('sha256').update(recebido).digest(), createHash('sha256').update(esperado).digest());
}

/** O token de Authorization Bearer. */
export const bearer = (h: Headers): string | null => /^Bearer +(\S+)$/i.exec(h.get('authorization') ?? '')?.[1] ?? null;

/** Todo lugar em que a ferramenta pode mandar o token: Bearer, X-OnCall-Token ou senha Basic. */
export function tokensDe(h: Headers): string[] {
  const basic = /^Basic +([A-Za-z0-9+/=]+)$/i.exec(h.get('authorization') ?? '')?.[1];
  const senha = basic ? Buffer.from(basic, 'base64').toString('utf8') : '';
  return [bearer(h), h.get('x-oncall-token')?.trim(), senha.includes(':') ? senha.slice(senha.indexOf(':') + 1) : ''].filter((v): v is string => !!v);
}
