/**
 * Registro em JSON, uma linha por fato. Só códigos, contagens e identificadores
 * internos: nunca corpo recebido, contato, endereço secreto nem mensagem de erro
 * de terceiro, que pode trazer qualquer um deles.
 */
type Campos = Record<string, string | number | boolean | null>;
type Nivel = 'info' | 'aviso' | 'erro';

const SENSIVEL = /token|segredo|senha|secret|authorization|email|telefone|destino|contato|corpo/i;
export function linha(nivel: Nivel, evento: string, campos: Campos = {}): string {
  const limpos = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, SENSIVEL.test(k) ? '[oculto]' : typeof v === 'string' ? v.slice(0, 200) : v]));
  return JSON.stringify({ em: new Date().toISOString(), nivel, evento, ...limpos });
}
export const registro = {
  info: (evento: string, campos?: Campos) => console.info(linha('info', evento, campos)),
  aviso: (evento: string, campos?: Campos) => console.warn(linha('aviso', evento, campos)),
  erro: (evento: string, campos?: Campos) => console.error(linha('erro', evento, campos)),
};

/** Classe e código do erro, sem a mensagem. */
export function codigoDoErro(e: unknown): string {
  if (!(e instanceof Error)) return 'desconhecido';
  const codigo = (e as { code?: unknown }).code;
  return typeof codigo === 'string' && /^\w{1,40}$/.test(codigo) ? `${e.name}:${codigo}` : e.name;
}
