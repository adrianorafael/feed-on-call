/** Link do aviso (RF-A08): alerta, ciclo, pessoa e validade, com HMAC. Curto, porque vai por SMS. */
import 'server-only';
import { createHmac } from 'node:crypto';
import { instalacao } from '@/lib/env';
import { HORA } from '@/lib/dominio/tipos';
import { confere } from './segredo';

export type Convite = { alertaId: string; ciclo: number; pessoaId: string };
export const VALIDADE_DO_LINK = 24 * HORA;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const curto = (id: string) => (UUID.test(id) ? Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url') : `~${Buffer.from(id).toString('base64url')}`);
const longo = (s: string) => (s.startsWith('~') ? Buffer.from(s.slice(1), 'base64url').toString('utf8') : Buffer.from(s, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'));
/** 128 bits bastam para uma assinatura que vale um dia. */
const assinar = (base: string, segredo: string) => createHmac('sha256', segredo).update(`responder:${base}`).digest().subarray(0, 16).toString('base64url');

export function assinarConvite(c: Convite, agora: number, segredo = instalacao().FEEDONCALL_SEGREDO_LINKS): string {
  const base = [curto(c.alertaId), c.ciclo.toString(36), curto(c.pessoaId), Math.floor((agora + VALIDADE_DO_LINK) / 1_000).toString(36)].join('.');
  return `${base}.${assinar(base, segredo)}`;
}
export function lerConvite(token: string, agora: number, segredo = instalacao().FEEDONCALL_SEGREDO_LINKS): Convite | null {
  if (token.length > 400) return null;
  const i = token.lastIndexOf('.');
  const base = token.slice(0, i);
  if (i < 0 || !confere(token.slice(i + 1), assinar(base, segredo))) return null;
  const [a, ciclo, p, ate] = base.split('.');
  if (!a || !ciclo || !p || !ate || parseInt(ate, 36) * 1_000 <= agora) return null;
  return { alertaId: longo(a), ciclo: parseInt(ciclo, 36), pessoaId: longo(p) };
}
