/** Quem está de plantão (RF-P01 a RF-P05). */
import { diaDe, instante, local, minutos, naJanela } from './tempo';
import { HORA, MINUTO, type Camada, type Escala, type Estado, type Substituicao } from './tipos';

export type Plantao = { pessoaId: string; camadaId: string | null; substituicaoId: string | null };
export type Trecho = { de: number; ate: number; plantao: Plantao | null };

/** Número do turno; o primeiro turno também cobre o que vem antes da primeira troca. */
function turno(c: Camada, t: number, fuso: string): number | null {
  const inicio = diaDe(c.inicio);
  const troca = minutos(c.trocaHora);
  const cada = Math.max(1, c.cada);
  const comeco = instante(inicio, troca, fuso);
  if (c.rotacao === 'horas') return t < comeco ? null : Math.floor((t - comeco) / (cada * HORA));
  const l = local(t, fuso);
  const dia = l.minuto >= troca ? l.dia : l.dia - 1;
  if (c.rotacao === 'diaria') return dia < inicio ? null : Math.floor((dia - inicio) / cada);
  if (l.dia < inicio) return null;
  const semanaInicio = (((inicio + 4) % 7) + 7) % 7;
  const primeira = inicio + ((c.trocaDia - semanaInicio + 7) % 7);
  return Math.max(0, Math.floor((dia - primeira) / (7 * cada)));
}

export function pessoaDaCamada(c: Camada, t: number, fuso: string): string | null {
  if (c.participantes.length === 0) return null;
  const n = turno(c, t, fuso);
  if (n === null) return null;
  if (c.restricoes.length > 0) {
    const l = local(t, fuso);
    if (!c.restricoes.some((r) => naJanela(l, r.de, r.ate, r.dias))) return null;
  }
  return c.participantes[n % c.participantes.length] ?? null;
}

/** Substituição vence toda camada; entre camadas, a de cima (última) vence. */
export function plantaoEm(e: Escala, subs: Substituicao[], t: number): Plantao | null {
  let sub: Substituicao | null = null;
  for (const s of subs) {
    if (s.escalaId === e.id && Date.parse(s.de) <= t && t < Date.parse(s.ate) && (!sub || s.criadaEm >= sub.criadaEm)) sub = s;
  }
  if (sub) return { pessoaId: sub.pessoaId, camadaId: null, substituicaoId: sub.id };
  for (let i = e.camadas.length - 1; i >= 0; i--) {
    const c = e.camadas[i]!;
    const pessoaId = pessoaDaCamada(c, t, e.fuso);
    if (pessoaId) return { pessoaId, camadaId: c.id, substituicaoId: null };
  }
  return null;
}

const igual = (a: Plantao | null, b: Plantao | null) =>
  a?.pessoaId === b?.pessoaId && a?.camadaId === b?.camadaId && a?.substituicaoId === b?.substituicaoId;

/** Trechos contínuos entre dois instantes, com a troca achada no minuto. */
export function trechos(e: Escala, subs: Substituicao[], de: number, ate: number): Trecho[] {
  const passo = 30 * MINUTO;
  const pontos = new Set<number>([de]);
  for (let t = Math.ceil(de / passo) * passo; t < ate; t += passo) pontos.add(t);
  for (const s of subs) {
    if (s.escalaId !== e.id) continue;
    for (const t of [Date.parse(s.de), Date.parse(s.ate)]) if (t > de && t < ate) pontos.add(t);
  }
  const saida: Trecho[] = [];
  let anterior = de;
  for (const t of [...pontos].sort((a, b) => a - b)) {
    const p = plantaoEm(e, subs, t);
    const ultimo = saida.at(-1);
    if (ultimo && igual(ultimo.plantao, p)) { anterior = t; continue; }
    let corte = t;
    if (ultimo) {
      let lo = anterior;
      let hi = t;
      while (hi - lo > MINUTO) {
        const meio = Math.floor((lo + hi) / 2 / MINUTO) * MINUTO;
        if (meio <= lo) break;
        if (igual(plantaoEm(e, subs, meio), p)) hi = meio; else lo = meio;
      }
      corte = hi;
      ultimo.ate = corte;
    }
    saida.push({ de: corte, ate, plantao: p });
    anterior = t;
  }
  return saida;
}

/** O trecho atual e o próximo, olhando até 14 dias à frente. */
export function agoraEDepois(e: Escala, subs: Substituicao[], t: number): { atual: Trecho | null; proximo: Trecho | null } {
  const ts = trechos(e, subs, t, t + 14 * 24 * HORA);
  return { atual: ts[0] ?? null, proximo: ts.find((x, i) => i > 0 && x.plantao && x.plantao.pessoaId !== ts[0]?.plantao?.pessoaId) ?? null };
}

/** Escalas em que a pessoa está de plantão agora. */
export function plantoesDe(estado: Estado, pessoaId: string, t: number): Escala[] {
  return estado.escalas.filter((e) => plantaoEm(e, estado.substituicoes, t)?.pessoaId === pessoaId);
}

/** Horas de plantão por pessoa num intervalo (relatório de carga). */
export function horasPorPessoa(estado: Estado, de: number, ate: number): Map<string, number> {
  const total = new Map<string, number>();
  for (const e of estado.escalas) for (const t of trechos(e, estado.substituicoes, de, ate)) {
    if (t.plantao) total.set(t.plantao.pessoaId, (total.get(t.plantao.pessoaId) ?? 0) + (t.ate - t.de) / HORA);
  }
  return total;
}
