/** Regras, prioridade e expressão segura (RF-R01 a RF-R04). */
import type { Condicao, Estado, Prioridade, Regra, Severidade, Sinal } from './tipos';

const LIMITE = 2_000;

/**
 * O motor do JavaScript não tem limite de tempo. Aceita só o que termina em
 * poucos milissegundos com 300 caracteres: nada de repetição dentro de
 * repetição, retrovisor ou olhar em volta, e poucas repetições no total.
 */
export function expressaoSegura(fonte: string): string | null {
  if (fonte.length > 200) return 'Use até 200 caracteres.';
  try { new RegExp(fonte, 'iu'); } catch { return 'A expressão não é válida.'; }
  if (/\\[1-9k]|\(\?<?[=!]/.test(fonte)) return 'Retrovisor e olhar em volta não são aceitos.';
  const pilha: { varia: boolean; opcoes: boolean }[] = [];
  let abertas = 0; let curtas = 0; let gruposComOpcoes = 0;
  /** Um grupo que casa de mais de um jeito não pode se repetir. */
  let fechouVariando = false;
  for (let i = 0; i < fonte.length; i++) {
    const c = fonte[i]!;
    const grupoAntes = fechouVariando;
    fechouVariando = false;
    if (c === '\\') { i++; continue; }
    if (c === '[') { i++; while (i < fonte.length && fonte[i] !== ']') { if (fonte[i] === '\\') i++; i++; } continue; }
    if (c === '(') { pilha.push({ varia: false, opcoes: false }); if (fonte[i + 1] === '?') i++; continue; }
    if (c === '|') { const g = pilha.at(-1); if (g) { g.varia = true; if (!g.opcoes) { g.opcoes = true; gruposComOpcoes++; } } continue; }
    if (c === ')') { fechouVariando = pilha.pop()?.varia ?? false; const fora = pilha.at(-1); if (fechouVariando && fora) fora.varia = true; continue; }
    if (c !== '*' && c !== '+' && c !== '?' && c !== '{') continue;
    let exata = false; let curta = c === '?';
    if (c === '{') {
      const fim = fonte.indexOf('}', i);
      const [de, ate] = fonte.slice(i + 1, fim).split(',');
      exata = ate === undefined;
      curta = !exata && ate !== '' && Number(ate) - Number(de) <= 3;
      i = fim;
    }
    if (grupoAntes && c !== '?') return 'Repetição dentro de repetição não é aceita.';
    if (fonte[i + 1] === '?') i++;
    if (exata) continue;
    if (curta) curtas++; else abertas++;
    const g = pilha.at(-1);
    if (g) g.varia = true;
  }
  if (abertas > 2 || curtas > 3 || gruposComOpcoes > 3) return 'Use menos repetições: até duas sem limite, como .*, e três opcionais.';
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
    case 'expressao': return expressaoSegura(c.valor) === null && new RegExp(c.valor, 'iu').test(v.slice(0, 300));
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
    prioridade: regra?.prioridade ?? s.prioridade ?? (s.semSeveridade ? servico?.prioridadePadrao : undefined) ?? PRIORIDADE_DA_SEVERIDADE[s.severidade],
    silenciar: regra?.silenciar ?? false, abrirIncidente: regra?.abrirIncidente ?? false,
  };
}
