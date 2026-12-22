/**
 * Toda chamada para fora passa aqui. Só HTTPS na 443. O nome é resolvido uma
 * vez, todos os endereços precisam ser públicos, e a conexão usa o endereço
 * conferido (sem isso, um DNS que muda de resposta alcançaria a rede interna).
 * Redirecionamento não é seguido. Adaptado do FeedSM.
 */
import 'server-only';
import { lookup } from 'node:dns/promises';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { request as https, type RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { enderecoNaoPublico } from './enderecos';

export type Falha = 'endereco' | 'dns' | 'destino_nao_publico' | 'tempo' | 'rede' | 'resposta_grande';
export type RespostaExterna = { ok: true; status: number; corpo: string } | { ok: false; falha: Falha };
export type Pedido = { metodo?: 'GET' | 'POST'; cabecalhos?: Record<string, string>; corpo?: string };
export type OpcoesDaSaida = {
  resolver?: (host: string) => Promise<{ address: string; family: number }[]>;
  transporte?: (o: RequestOptions, aoResponder: (r: IncomingMessage) => void) => ClientRequest;
  tempoMs?: number;
  /** Só nos testes, com servidor local. */
  porta?: number;
};
export type Pedir = (url: string, p?: Pedido) => Promise<RespostaExterna>;

export const TEMPO_MS = 10_000;
const TETO_DA_RESPOSTA = 64 * 1024;

export const FRASE_DA_FALHA: Record<Falha, string> = {
  endereco: 'O endereço precisa começar com https:// e usar a porta padrão.', dns: 'O nome do servidor não foi encontrado.', destino_nao_publico: 'O endereço aponta para uma rede interna.',
  tempo: 'O provedor não respondeu em 10 segundos.', rede: 'A conexão com o provedor falhou.', resposta_grande: 'O provedor respondeu mais do que o esperado.',
};

export async function pedir(url: string, p: Pedido = {}, o: OpcoesDaSaida = {}): Promise<RespostaExterna> {
  let alvo: URL;
  try { alvo = new URL(url); } catch { return { ok: false, falha: 'endereco' }; }
  if (alvo.protocol !== 'https:' || alvo.port !== '' || alvo.username || alvo.password) return { ok: false, falha: 'endereco' };
  const host = alvo.hostname.replace(/^\[|\]$/g, '');
  const tempo = o.tempoMs ?? TEMPO_MS;
  const inicio = Date.now();

  let enderecos: { address: string; family: number }[];
  if (isIP(host)) enderecos = [{ address: host, family: isIP(host) }];
  else {
    let relogio: ReturnType<typeof setTimeout> | undefined;
    try {
      enderecos = await Promise.race([
        (o.resolver ?? ((h) => lookup(h, { all: true, verbatim: true })))(host),
        new Promise<never>((_, recusar) => { relogio = setTimeout(() => recusar(new Error('tempo')), tempo); }),
      ]);
    } catch { return { ok: false, falha: 'dns' }; } finally { clearTimeout(relogio); }
  }
  const destino = enderecos[0];
  if (!destino) return { ok: false, falha: 'dns' };
  if (enderecos.some((e) => enderecoNaoPublico(e.address))) return { ok: false, falha: 'destino_nao_publico' };

  const corpo = p.corpo === undefined ? null : Buffer.from(p.corpo, 'utf8');
  return new Promise((resolver) => {
    let req: ClientRequest | undefined;
    let feito = false;
    const fim = (r: RespostaExterna) => { if (feito) return; feito = true; clearTimeout(relogio); resolver(r); };
    const relogio = setTimeout(() => { fim({ ok: false, falha: 'tempo' }); req?.destroy(); }, Math.max(1, tempo - (Date.now() - inicio)));
    try {
      req = (o.transporte ?? https)({
        hostname: host, ...(isIP(host) ? {} : { servername: host }), port: o.porta ?? 443, path: alvo.pathname + alvo.search, method: p.metodo ?? (corpo ? 'POST' : 'GET'), agent: false,
        headers: { 'user-agent': 'feed-on-call', ...p.cabecalhos, ...(corpo ? { 'content-length': corpo.length } : {}) },
        lookup: (_h, op, cb) => { if (op.all) cb(null, [destino]); else cb(null, destino.address, destino.family); },
      }, (r) => {
        const partes: Buffer[] = [];
        let lidos = 0;
        r.on('data', (b: Buffer) => { lidos += b.length; if (lidos > TETO_DA_RESPOSTA) { fim({ ok: false, falha: 'resposta_grande' }); r.destroy(); } else partes.push(b); });
        r.on('end', () => fim({ ok: true, status: r.statusCode ?? 0, corpo: Buffer.concat(partes).toString('utf8') }));
        r.on('error', () => fim({ ok: false, falha: 'rede' }));
        r.on('close', () => fim({ ok: false, falha: 'rede' }));
      });
      req.on('error', () => fim({ ok: false, falha: 'rede' }));
      req.end(corpo ?? undefined);
    } catch { fim({ ok: false, falha: 'rede' }); }
  });
}
