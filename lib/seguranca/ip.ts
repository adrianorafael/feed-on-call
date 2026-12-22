/** IP do cliente, só para chave de limite. Adaptado do FeedSM. */
import { isIP } from 'node:net';
import { env } from '@/lib/env';

/** O mínimo de `Headers` que esta função lê. */
export type LeitorDeCabecalhos = { get(nome: string): string | null };

/**
 * Lê o IP do cliente do cabeçalho que a hospedagem escreve. Sem um configurado,
 * vale o último do `x-forwarded-for`: é o que o proxy da frente acrescentou, e
 * os anteriores quem chama inventa.
 *
 * @param cabecalhos - Cabeçalhos da requisição (Request.headers ou headers() do Next).
 * @param confiavel - Cabeçalho escrito pela hospedagem, ou null.
 * @returns O primeiro endereço válido e sem zona, ou null.
 */
export function ipDoCliente(cabecalhos: LeitorDeCabecalhos, confiavel: string | null = env.cabecalhoDoIp): string | null {
  const ip = (confiavel ? cabecalhos.get(confiavel)?.split(',')[0] : cabecalhos.get('x-forwarded-for')?.split(',').at(-1))?.trim();
  return ip && !ip.includes('%') && isIP(ip) !== 0 ? ip : null;
}

/**
 * Chave do limite por IP (revisão da spec 0019, achado 3): o IPv4 inteiro;
 * o IPv6 pelo prefixo /64 (`2001:db8:0:1::/64`), porque quem tem um /64 troca
 * de endereço a cada tentativa e nunca encheria o balde de um endereço só. O
 * IPv4 dentro do IPv6 (`::ffff:203.0.113.7`) conta como o IPv4. A zona
 * (`%eth0`) é descartada.
 *
 * @param ip - Endereço já conferido por `ipDoCliente`.
 * @returns A chave; texto que não é IP volta como veio, em minúsculas.
 */
export function chaveDoIp(ip: string): string {
  const semZona = ip.trim().split('%')[0] ?? '';
  if (isIP(semZona) === 4) return semZona;
  if (isIP(semZona) !== 6) return semZona.toLowerCase();
  const grupos = gruposDoIpv6(semZona.toLowerCase());
  if (!grupos) return semZona.toLowerCase();
  // ::ffff:a.b.c.d (IPv4 mapeado): o IPv4.
  if (grupos.slice(0, 5).every((g) => g === 0) && grupos[5] === 0xffff) {
    const [a, b] = [grupos[6]!, grupos[7]!];
    return `${a >> 8}.${a & 0xff}.${b >> 8}.${b & 0xff}`;
  }
  return `${grupos.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`;
}

/** Os oito grupos de 16 bits de um IPv6 válido (com `::` e IPv4 no fim), ou null. */
function gruposDoIpv6(ip: string): number[] | null {
  let texto = ip;
  const ipv4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(texto);
  if (ipv4) {
    const [a, b, c, d] = ipv4[1]!.split('.').map(Number) as [number, number, number, number];
    texto = `${texto.slice(0, ipv4.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [cabeca, cauda] = texto.split('::') as [string, string | undefined];
  const parte = (t: string | undefined) => (t ? t.split(':').map((g) => Number.parseInt(g, 16)) : []);
  const inicio = parte(cabeca);
  const fim = parte(cauda);
  const zeros = cauda === undefined ? 0 : 8 - inicio.length - fim.length;
  const grupos = [...inicio, ...Array<number>(Math.max(zeros, 0)).fill(0), ...fim];
  return grupos.length === 8 && grupos.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? grupos : null;
}
