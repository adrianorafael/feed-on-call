/** Passos no tempo (RF-A01 e RF-A02). */
import { plantaoEm } from './escalas';
import { MINUTO, aberto, type Alerta, type Alvo, type Estado, type Politica } from './tipos';

export type Acionamento = { ordinal: number; passo: number; volta: number; minuto: number; alvos: Alvo[] };
export type Destinatario = { tipo: 'pessoa' | 'canal'; id: string; por: string };

/** Espera antes de recomeçar a lista: a do último passo, ou 5 minutos. */
export const intervaloDaVolta = (p: Politica) => p.passos.at(-1)?.esperaMin || 5;

/** Todos os acionamentos de um ciclo, em minutos desde o início dele. */
export function acionamentos(p: Politica): Acionamento[] {
  const saida: Acionamento[] = [];
  let minuto = 0;
  for (let volta = 0; volta <= p.repeticoes; volta++) {
    if (volta > 0) minuto += intervaloDaVolta(p);
    p.passos.forEach((s, passo) => {
      minuto += s.esperaMin;
      saida.push({ ordinal: volta * p.passos.length + passo, passo, volta, minuto, alvos: s.alvos });
    });
  }
  return saida;
}

export function politicaDo(estado: Estado, a: Alerta): Politica | null {
  return estado.politicas.find((p) => p.id === a.politicaId) ?? null;
}

/** Minutos de escalonamento já corridos; a pausa não conta (RF-A09). */
export function minutosDoCiclo(a: Alerta, agora: number): number {
  return ((a.pausadoDesde ? Date.parse(a.pausadoDesde) : agora) - Date.parse(a.cicloInicioEm)) / MINUTO;
}

export type Andamento = {
  lista: Acionamento[]; atual: Acionamento | null; proximo: Acionamento | null; proximoEm: number | null; esgotado: boolean;
};

export function andamento(estado: Estado, a: Alerta, agora: number): Andamento | null {
  const p = politicaDo(estado, a);
  if (!p || !aberto(a)) return null;
  const lista = acionamentos(p);
  const corridos = minutosDoCiclo(a, agora);
  const atual = lista.findLast((x) => x.minuto <= corridos) ?? null;
  const proximo = lista.find((x) => x.minuto > corridos) ?? null;
  const correndo = a.estado === 'disparado' && !a.pausadoDesde && !a.principalId;
  return {
    lista, atual, proximo,
    proximoEm: proximo && correndo ? Date.parse(a.cicloInicioEm) + proximo.minuto * MINUTO : null,
    esgotado: a.estado === 'disparado' && !proximo && atual !== null && corridos >= atual.minuto + intervaloDaVolta(p),
  };
}

/** Transforma alvos em pessoas e canais no instante dado, sem repetir. */
export function destinatarios(estado: Estado, alvos: Alvo[], t: number): Destinatario[] {
  const saida = new Map<string, Destinatario>();
  const pessoa = (id: string, por: string) => {
    if (estado.pessoas.find((p) => p.id === id)?.ativa && !saida.has(id)) saida.set(id, { tipo: 'pessoa', id, por });
  };
  for (const alvo of alvos) {
    if (alvo.tipo === 'pessoa') pessoa(alvo.id, '');
    else if (alvo.tipo === 'escala') {
      const e = estado.escalas.find((x) => x.id === alvo.id);
      const p = e && plantaoEm(e, estado.substituicoes, t);
      if (p) pessoa(p.pessoaId, e.nome);
    } else if (alvo.tipo === 'equipe') {
      const e = estado.equipes.find((x) => x.id === alvo.id);
      e?.membros.forEach((m) => pessoa(m.pessoaId, e.nome));
    } else {
      const c = estado.canais.find((x) => x.id === alvo.id);
      if (c?.ativo && !saida.has(c.id)) saida.set(c.id, { tipo: 'canal', id: c.id, por: '' });
    }
  }
  return [...saida.values()];
}

export function nomeDoAlvo(estado: Estado, a: Alvo): string {
  const lista: { id: string; nome: string }[] = a.tipo === 'pessoa' ? estado.pessoas : a.tipo === 'escala' ? estado.escalas : a.tipo === 'equipe' ? estado.equipes : estado.canais;
  return lista.find((x) => x.id === a.id)?.nome ?? 'Alvo excluído';
}
