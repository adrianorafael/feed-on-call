/** Contas dos relatórios. Tempo em minutos. Mediana junto da média, porque um alerta esquecido distorce a média. */
import { horasPorPessoa } from './escalas';
import { local } from './tempo';
import { DIA, MINUTO, PRIORIDADES, type Alerta, type Estado } from './tipos';

export type Duracao = { media: number | null; mediana: number | null; n: number };
export function duracao(v: number[]): Duracao {
  if (v.length === 0) return { media: null, mediana: null, n: 0 };
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return { media: o.reduce((a, b) => a + b, 0) / o.length, mediana: o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2, n: o.length };
}
const entre = (a: string, b: string | null) => (b ? (Date.parse(b) - Date.parse(a)) / MINUTO : null);
const numeros = (v: (number | null)[]) => v.filter((x): x is number => x !== null && x >= 0);
export const tempoAteAssumir = (as: Alerta[]) => duracao(numeros(as.map((a) => entre(a.criadoEm, a.assumidoEm))));
export const tempoAteResolver = (as: Alerta[]) => duracao(numeros(as.map((a) => entre(a.criadoEm, a.resolvidoEm))));

export function relatorio(e: Estado, agora: number, dias: number, equipeId: string | null) {
  const fuso = e.config.fuso;
  const hoje = local(agora, fuso).dia;
  const doPeriodo = e.alertas.filter((a) => (!equipeId || a.equipeId === equipeId) && local(Date.parse(a.criadoEm), fuso).dia > hoje - dias);
  const principais = doPeriodo.filter((a) => !a.principalId && a.silenciado !== 'regra');
  const ids = new Set(doPeriodo.map((a) => a.id));
  const avisos = e.avisos.filter((v) => ids.has(v.alertaId) && (v.situacao === 'enviado' || v.situacao === 'falhou'));
  const sinais = doPeriodo.reduce((n, a) => n + a.ocorrencias, 0);
  const horas = horasPorPessoa(e, agora - dias * DIA, agora);
  const porPessoa = e.pessoas.filter((p) => p.ativa && (!equipeId || e.equipes.find((q) => q.id === equipeId)?.membros.some((m) => m.pessoaId === p.id))).map((p) => {
    const recebidos = avisos.filter((v) => v.pessoaId === p.id && v.situacao === 'enviado');
    const deNoite = recebidos.filter((v) => { const l = local(Date.parse(v.enviadoEm ?? v.criadoEm), p.fuso); return l.minuto < 7 * 60 || l.minuto >= 22 * 60; });
    return { pessoa: p, horas: Math.round(horas.get(p.id) ?? 0), avisos: recebidos.length, deNoite: deNoite.length, assumidos: doPeriodo.filter((a) => a.responsavelId === p.id).length };
  }).filter((x) => x.horas || x.avisos || x.assumidos).sort((a, b) => b.avisos - a.avisos);
  return {
    total: doPeriodo.length, acionamentos: principais.length, sinais,
    /** Quanto do que chegou não virou acionamento: repetição, relacionado e silenciado. */
    reducao: sinais ? 1 - principais.length / sinais : 0,
    assumir: tempoAteAssumir(principais), resolver: tempoAteResolver(principais),
    porDia: Array.from({ length: dias }, (_, i) => { const dia = hoje - dias + 1 + i; const as = doPeriodo.filter((a) => local(Date.parse(a.criadoEm), fuso).dia === dia); return { dia, valores: PRIORIDADES.map((p) => as.filter((a) => a.prioridade === p).length) }; }),
    porServico: e.servicos.map((s) => { const as = principais.filter((a) => a.servicoId === s.id); return { servico: s, total: as.length, assumir: tempoAteAssumir(as), resolver: tempoAteResolver(as) }; }).filter((x) => x.total).sort((a, b) => b.total - a.total),
    porMeio: [...new Set(avisos.map((v) => v.meio))].map((m) => { const vs = avisos.filter((v) => v.meio === m); return { meio: m, total: vs.length, falhas: vs.filter((v) => v.situacao === 'falhou').length }; }).sort((a, b) => b.total - a.total),
    porPessoa,
  };
}
