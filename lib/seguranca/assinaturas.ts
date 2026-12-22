/** Assinaturas HMAC das ferramentas, sempre sobre o corpo bruto. */
import 'server-only';
import { createHmac } from 'node:crypto';
import { MINUTO } from '@/lib/dominio/tipos';
import { confere } from './segredo';

const hmac = (segredo: string, ...partes: (string | Buffer)[]) => { const h = createHmac('sha256', segredo); partes.forEach((p) => h.update(p)); return h.digest('hex'); };
const TOLERANCIA = 5 * MINUTO;
const recente = (segundos: string, agora: number) => /^\d{1,12}$/.test(segundos) && Math.abs(agora - Number(segundos) * 1_000) <= TOLERANCIA;

/** `ausente` deixa a rota tentar o token; `invalida` recusa sem segunda chance. */
export type Conferencia = 'ok' | 'ausente' | 'invalida';
const veredito = (ok: boolean): Conferencia => (ok ? 'ok' : 'invalida');

export function conferirAssinatura(conector: string, h: Headers, corpo: Buffer, segredo: string, agora: number): Conferencia {
  if (conector === 'sentry') {
    const a = h.get('sentry-hook-signature');
    return a ? veredito(confere(a.toLowerCase(), hmac(segredo, corpo))) : 'ausente';
  }
  if (conector === 'grafana') {
    const a = h.get('x-grafana-alerting-signature');
    if (!a) return 'ausente';
    // O nome do cabeçalho de hora é escolha de quem configura; aceitamos o que o guia desta origem pede.
    const t = h.get('x-grafana-alerting-timestamp');
    return veredito(t === null ? confere(a.toLowerCase(), hmac(segredo, corpo)) : recente(t, agora) && confere(a.toLowerCase(), hmac(segredo, `${t}:`, corpo)));
  }
  if (conector === 'feedsm') {
    const a = h.get('x-feedsm-assinatura');
    const t = h.get('x-feedsm-timestamp');
    if (!a || !t) return 'ausente';
    const esperado = hmac(segredo, `v1:${t}:`, corpo);
    // Na troca de segredo, o FeedSM manda uma assinatura para cada um.
    return veredito(recente(t, agora) && a.split(',').slice(0, 5).some((x) => confere(/^v1=([0-9a-f]{64})$/i.exec(x.trim())?.[1]?.toLowerCase(), esperado)));
  }
  return 'ausente';
}
