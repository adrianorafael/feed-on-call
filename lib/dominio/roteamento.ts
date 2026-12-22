/** Regras, prioridade e expressão segura (RF-R01 a RF-R04). */
import type { Condicao, Estado, Prioridade, Regra, Severidade, Sinal } from './tipos';

const LIMITE = 2_000;

/**
 * Recusa repetição dentro de grupo repetido, `(a+)+`, e alternância repetida,
 * que levam o motor do JavaScript a tempo exponencial, e retrovisores.
 */
export function expressaoSegura(fonte: string): string | null {
  if (fonte.length > 200) return 'Use até 200 caracteres.';
  try { new RegExp(fonte, 'iu'); } catch { return 'A expressão não é válida.'; }
  if (/\\[1-9]|\(\?<?[=!]/.test(fonte)) return 'Retrovisor e olhar em volta não são aceitos.';
  const pilha: boolean[] = [];
  for (let i = 0; i < fonte.length; i++) {
    const c = fonte[i]!;
    if (c === '\\') { i++; continue; }
    if (c === '[') { while (i < fonte.length && fonte[i] !== ']') { if (fonte[i] === '\\') i++; i++; } continue; }
    if (c === '(') pilha.push(false);
    else if (c === '|' && pilha.length) pilha[pilha.length - 1] = true;
    else if (c === '+' || c === '*' || c === '{') { if (pilha.length) pilha[pilha.length - 1] = true; }
    else if (c === ')') {
      const arriscado = pilha.pop() ?? false;
      const depois = fonte[i + 1];
      if (arriscado && (depois === '+' || depois === '*' || depois === '{')) return 'Repetição dentro de repetição não é aceita.';
      if (arriscado && pilha.length) pilha[pilha.length - 1] = true;
    }
  }
  if ((fonte.match(/[+*]/g) ?? []).length > 4) return 'Use no máximo quatro repetições.';
  return null;
}

type Fonte = Sinal & { ferramenta: string; origem: string };

function valorDe(s: Fonte, c: Condicao): string {
  if (c.campo === 'etiqueta') return s.etiquetas[c.chave] ?? '';
  return String(s[c.campo] ?? '');
}

export function condicaoCasa(s: Fonte, c: Condicao): boolean {
  const v = valorDe(s, c).slice(0, LIMITE).toLowerCase();
  const alvo = c.valor.trim().toLowerCase();
  switch (c.operador) {
    case 'igual': return v === alvo;
    case 'diferente': return v !== alvo;
    case 'contem': return v.includes(alvo);
    case 'nao_contem': return !v.includes(alvo);
    case 'comeca': return v.startsWith(alvo);
    case 'existe': return v !== '';
    case 'expressao': return expressaoSegura(c.valor) === null && new RegExp(c.valor, 'iu').test(v.slice(0, 500));
  }
}

export function regraCasa(s: Fonte, r: Regra): boolean {
  if (!r.ativa || r.condicoes.length === 0) return false;
  return r.juncao === 'todas' ? r.condicoes.every((c) => condicaoCasa(s, c)) : r.condicoes.some((c) => condicaoCasa(s, c));
}

export const PRIORIDADE_DA_SEVERIDADE: Record<Severidade, Prioridade> = {
  critica: 'P1', alta: 'P2', media: 'P3', baixa: 'P4', informativa: 'P4',
};

export type Destino = {
  regra: Regra | null; servicoId: string | null; equipeId: string | null; politicaId: string | null; prioridade: Prioridade;
  silenciar: boolean; abrirIncidente: boolean;
};

/** Para onde o sinal vai. Usado na entrada e no testador (RF-R06). */
export function rotear(estado: Estado, s: Sinal, ferramenta: string, origemId: string | null): Destino {
  const origem = estado.origens.find((o) => o.id === origemId);
  const fonte: Fonte = { ...s, ferramenta, origem: origem?.nome ?? '' };
  const regra = [...estado.regras].sort((a, b) => a.ordem - b.ordem).find((r) => regraCasa(fonte, r)) ?? null;
  const porNome = estado.servicos.find((x) => x.nome.toLowerCase() === s.servico.toLowerCase());
  const servico = estado.servicos.find((x) => x.id === (regra?.servicoId ?? porNome?.id ?? origem?.servicoId));
  const equipeId = regra?.equipeId ?? servico?.equipeId ?? null;
  const equipe = estado.equipes.find((e) => e.id === equipeId);
  return {
    regra, servicoId: servico?.id ?? null, equipeId,
    politicaId: regra?.politicaId ?? servico?.politicaId ?? equipe?.politicaId ?? estado.config.politicaPadraoId,
    prioridade: regra?.prioridade ?? s.prioridade ?? PRIORIDADE_DA_SEVERIDADE[s.severidade] ?? servico?.prioridadePadrao ?? 'P3',
    silenciar: regra?.silenciar ?? false, abrirIncidente: regra?.abrirIncidente ?? false,
  };
}
