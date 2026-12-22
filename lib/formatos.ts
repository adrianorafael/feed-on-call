/** Datas e números como o FeedSM escreve: 03/12/2026 às 17:31. */
import { DIA, HORA, MINUTO } from './dominio/tipos';
import { local } from './dominio/tempo';

const memo = new Map<string, Intl.DateTimeFormat>();
const f = (fuso: string, o: Intl.DateTimeFormatOptions) => {
  const k = fuso + JSON.stringify(o);
  let x = memo.get(k);
  if (!x) memo.set(k, (x = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, ...o })));
  return x;
};
const ms = (v: string | number) => (typeof v === 'number' ? v : Date.parse(v));
export const horaDe = (v: string | number, fuso: string) => f(fuso, { hour: '2-digit', minute: '2-digit' }).format(ms(v));
export const dataHora = (v: string | number, fuso: string) => `${f(fuso, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(ms(v))} às ${horaDe(v, fuso)}`;
export const diaCurto = (v: string | number, fuso: string) => f(fuso, { weekday: 'short', day: '2-digit', month: '2-digit' }).format(ms(v)).replace('.', '');
export const diaLongo = (v: string | number, fuso: string) => { const t = f(fuso, { weekday: 'long', day: 'numeric', month: 'long' }).format(ms(v)); return t[0]!.toUpperCase() + t.slice(1); };

/** "até 18:00", "até amanhã às 09:00" ou "até seg, 28/12 às 09:00". */
export function quando(v: string | number, agora: number, fuso: string): string {
  const d = local(ms(v), fuso).dia - local(agora, fuso).dia;
  if (d === 0) return horaDe(v, fuso);
  return `${d === 1 ? 'amanhã' : d === -1 ? 'ontem' : diaCurto(v, fuso)} às ${horaDe(v, fuso)}`;
}
export function haQuanto(v: string | number, agora: number): string {
  const d = agora - ms(v);
  if (d < MINUTO) return 'agora';
  return `há ${d < HORA ? `${Math.floor(d / MINUTO)} min` : d < DIA ? `${Math.floor(d / HORA)} h` : d < 2 * DIA ? '1 dia' : `${Math.floor(d / DIA)} dias`}`;
}
export function minutosEmTexto(m: number | null): string {
  if (m === null) return 'sem dados';
  if (m < 1) return 'menos de 1 min';
  const total = Math.round(m);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const r = total % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
/** Contagem regressiva: "4 min 12 s". */
export function regressiva(d: number): string {
  const s = Math.max(0, Math.round(d / 1_000));
  return s >= 3_600 ? minutosEmTexto(s / 60) : s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const NOMES_DOS_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;
