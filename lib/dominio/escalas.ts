/** Quem está de plantão (RF-P01 a RF-P05). */
import { diaDe, instante, local, minutos, naJanela } from './tempo';
import { HORA, MINUTO, type Camada, type Escala, type Estado, type Substituicao } from './tipos';

export type Plantao = { pessoaId: string; camadaId: string | null; substituicaoId: string | null };
/** O que decide o plantão além da escala. */
export type Quadro = Pick<Estado, 'substituicoes' | 'pessoas'>;
export type Trecho = { de: number; ate: number; plantao: Plantao | null };

/** Número do turno; o primeiro turno também cobre o que vem antes da primeira troca. */
function turno(c: Camada, t: number, fuso: string): number | null {
  const inicio = diaDe(c.inicio);
  const troca = minutos(c.trocaHora);
  const cada = Math.max(1, c.cada);
  // Dias inteiros contam no calendário, para a troca ficar na mesma hora no horário de verão.
  const emDias = c.rotacao === 'diaria' ? cada : c.rotacao === 'horas' && cada % 24 === 0 ? cada / 24 : null;
  if (c.rotacao === 'horas' && !emDias) {
    const comeco = instante(inicio, troca, fuso);
    return t < comeco ? null : Math.floor((t - comeco) / (cada * HORA));
  }
  const l = local(t, fuso);
  // Pelo instante, não pelo relógio: na noite em que uma hora se repete, a troca é uma só.
  const dia = t >= instante(l.dia, troca, fuso) ? l.dia : l.dia - 1;
  if (emDias) return dia < inicio ? null : Math.floor((dia - inicio) / emDias);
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

/**
 * Substituição vence toda camada; entre camadas, a de cima (última) vence.
 * Pessoa desativada não cobre nada: a camada de baixo assume ou aparece o buraco.
 */
export function plantaoEm(e: Escala, q: Quadro, t: number): Plantao | null {
  const cobre = (id: string) => q.pessoas.find((p) => p.id === id)?.ativa !== false;
  let sub: Substituicao | null = null;
  for (const s of q.substituicoes) {
    if (s.escalaId === e.id && cobre(s.pessoaId) && Date.parse(s.de) <= t && t < Date.parse(s.ate) && (!sub || s.criadaEm >= sub.criadaEm)) sub = s;
  }
  if (sub) return { pessoaId: sub.pessoaId, camadaId: null, substituicaoId: sub.id };
  for (let i = e.camadas.length - 1; i >= 0; i--) {
    const c = e.camadas[i]!;
    const pessoaId = pessoaDaCamada(c, t, e.fuso);
    if (pessoaId && cobre(pessoaId)) return { pessoaId, camadaId: c.id, substituicaoId: null };
  }
  return null;
}

const igual = (a: Plantao | null, b: Plantao | null) =>
  a?.pessoaId === b?.pessoaId && a?.camadaId === b?.camadaId && a?.substituicaoId === b?.substituicaoId;

/** Trechos contínuos entre dois instantes, com a troca achada no minuto. */
export function trechos(e: Escala, q: Quadro, de: number, ate: number): Trecho[] {
  const passo = 30 * MINUTO;
  const pontos = new Set<number>([de]);
  for (let t = Math.ceil(de / passo) * passo; t < ate; t += passo) pontos.add(t);
  // As bordas das camadas, para um buraco menor que o passo também aparecer.
  const bordas = [...new Set(e.camadas.flatMap((c) => [c.trocaHora, ...c.restricoes.flatMap((r) => [r.de, r.ate])]))].map(minutos);
  for (let dia = local(de, e.fuso).dia; dia <= local(ate, e.fuso).dia; dia++) for (const m of bordas) { const t = instante(dia, m, e.fuso); if (t > de && t < ate) pontos.add(t); }
  for (const s of q.substituicoes) {
    if (s.escalaId !== e.id) continue;
    for (const t of [Date.parse(s.de), Date.parse(s.ate)]) if (t > de && t < ate) pontos.add(t);
  }
  const saida: Trecho[] = [];
  let anterior = de;
  for (const t of [...pontos].sort((a, b) => a - b)) {
    const p = plantaoEm(e, q, t);
    const ultimo = saida.at(-1);
    if (ultimo && igual(ultimo.plantao, p)) { anterior = t; continue; }
    let corte = t;
    if (ultimo) {
      let lo = anterior;
      let hi = t;
      while (hi - lo > MINUTO) {
        const meio = Math.floor((lo + hi) / 2 / MINUTO) * MINUTO;
        if (meio <= lo) break;
        if (igual(plantaoEm(e, q, meio), p)) hi = meio; else lo = meio;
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
export function agoraEDepois(e: Escala, q: Quadro, t: number): { atual: Trecho | null; proximo: Trecho | null } {
  const ts = trechos(e, q, t, t + 14 * 24 * HORA);
  return { atual: ts[0] ?? null, proximo: ts.find((x, i) => i > 0 && x.plantao && x.plantao.pessoaId !== ts[0]?.plantao?.pessoaId) ?? null };
}

/** Escalas em que a pessoa está de plantão agora. */
export function plantoesDe(estado: Estado, pessoaId: string, t: number): Escala[] {
  return estado.escalas.filter((e) => plantaoEm(e, estado, t)?.pessoaId === pessoaId);
}

/** Horas de plantão por pessoa num intervalo já passado: quem saiu depois também trabalhou. */
export function horasPorPessoa(estado: Estado, de: number, ate: number): Map<string, number> {
  const total = new Map<string, number>();
  for (const e of estado.escalas) for (const t of trechos(e, { substituicoes: estado.substituicoes, pessoas: [] }, de, ate)) {
    if (t.plantao) total.set(t.plantao.pessoaId, (total.get(t.plantao.pessoaId) ?? 0) + (t.ate - t.de) / HORA);
  }
  return total;
}
