/** CSP com nonce por requisição. Bloqueia fora do `next dev`, onde o Next precisa de eval. */
export const cabecalhoCsp = (dev: boolean) => (dev ? 'content-security-policy-report-only' : 'content-security-policy');

export function gerarNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export function montarCsp(nonce: string, supabase: string | null): string {
  const s = supabase ? ` ${new URL(supabase).origin}` : '';
  return ["default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`, `style-src 'self' 'nonce-${nonce}'`, "img-src 'self' data:", "font-src 'self'",
    `connect-src 'self'${s}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
}
