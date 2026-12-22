/** Hora local e fuso, sem biblioteca: só Intl. O horário de verão sai da base do próprio ambiente. */
import { DIA, MINUTO } from './tipos';

const formatadores = new Map<string, Intl.DateTimeFormat>();
const deslocamentos = new Map<string, number>();
const QUARTO = 15 * MINUTO;

function formatador(fuso: string): Intl.DateTimeFormat {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formatadores.set(fuso, f);
  }
  return f;
}

export function fusoValido(fuso: string): boolean {
  try { formatador(fuso); return true; } catch { return false; }
}

/** Diferença entre a hora local e UTC, em ms, no instante dado. */
export function deslocamento(ms: number, fuso: string): number {
  const bloco = Math.floor(ms / QUARTO) * QUARTO;
  const chave = `${fuso}|${bloco}`;
  const guardado = deslocamentos.get(chave);
  if (guardado !== undefined) return guardado;
  const p: Record<string, number> = {};
  for (const { type, value } of formatador(fuso).formatToParts(bloco)) if (type !== 'literal') p[type] = Number(value);
  const d = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - bloco;
  if (deslocamentos.size > 50_000) deslocamentos.clear();
  deslocamentos.set(chave, d);
  return d;
}

export type Local = {
  /** Dias desde 1970-01-01 no calendário local. */ dia: number;
  /** Minutos desde a meia-noite local. */ minuto: number;
  /** 0 é domingo. */ semana: number;
};

export function local(ms: number, fuso: string): Local {
  const l = ms + deslocamento(ms, fuso);
  const dia = Math.floor(l / DIA);
  return { dia, minuto: Math.floor((l - dia * DIA) / MINUTO), semana: (((dia + 4) % 7) + 7) % 7 };
}

/** "HH:mm" em minutos. */
export function minutos(hora: string): number {
  const [h, m] = hora.split(':');
  return Number(h) * 60 + Number(m);
}

/** "AAAA-MM-DD" em dias desde 1970. */
export function diaDe(data: string): number {
  return Math.floor(Date.parse(`${data}T00:00:00Z`) / DIA);
}
export const dataDe = (dia: number) => new Date(dia * DIA).toISOString().slice(0, 10);

/** O instante de uma hora local. Hora que não existe (início do horário de verão) avança para a primeira que existe. */
export function instante(dia: number, minuto: number, fuso: string): number {
  const alvo = dia * DIA + minuto * MINUTO;
  const a = alvo - deslocamento(alvo - DIA, fuso);
  const b = alvo - deslocamento(alvo + DIA, fuso);
  if (a + deslocamento(a, fuso) === alvo) return a;
  if (b + deslocamento(b, fuso) === alvo) return b;
  return Math.max(a, b);
}

/** Janela diária que pode cruzar a meia-noite; início igual ao fim vale o dia todo. */
export function naJanela(l: Local, de: string, ate: string, dias?: number[]): boolean {
  const i = minutos(de);
  const f = minutos(ate);
  const vale = (d: number) => !dias || dias.includes(d);
  if (i === f) return vale(l.semana);
  if (i < f) return vale(l.semana) && l.minuto >= i && l.minuto < f;
  return (vale(l.semana) && l.minuto >= i) || (vale((l.semana + 6) % 7) && l.minuto < f);
}
