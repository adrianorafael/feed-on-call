/** Volta depois de entrar: só caminho deste site. Barra dupla e barra invertida levariam para fora. */
export function caminhoSeguro(v: unknown): string {
  if (typeof v !== 'string' || v.length > 500 || !/^\/(?![/\\])[^\\\s]*$/.test(v)) return '/';
  const u = new URL(v, 'https://interno.invalid');
  return u.origin === 'https://interno.invalid' && !u.pathname.startsWith('//') && !u.pathname.startsWith('/entrar') ? u.pathname + u.search : '/';
}
