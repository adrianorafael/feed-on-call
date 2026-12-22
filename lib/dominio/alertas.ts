/** O que muda num alerta, num lugar só. As funções alteram o estado recebido (sempre uma cópia). */
import { DIA, MINUTO, aberto, iso, peso, type Alerta, type Contexto, type Estado, type Prioridade, type TipoDeEvento } from './tipos';

export function registrar(e: Estado, ctx: Contexto, alertaId: string, tipo: TipoDeEvento, texto: string, autorId: string | null = ctx.atorId): void {
  e.eventos.push({ id: ctx.id(), alertaId, tipo, em: iso(ctx.agora), autorId, texto });
}

export const relacionados = (e: Estado, a: Alerta) => e.alertas.filter((x) => x.principalId === a.id);

export function pararAvisos(e: Estado, a: Alerta): void {
  for (const v of e.avisos) if (v.alertaId === a.id && v.situacao === 'pendente') v.situacao = 'cancelado';
}

export function novoCiclo(a: Alerta, ctx: Contexto): void {
  Object.assign(a, {
    estado: 'disparado', ciclo: a.ciclo + 1, cicloInicioEm: iso(ctx.agora), pausadoDesde: null, adiadoAte: null,
    // Relacionado não tem escalonamento próprio; sem soltar daqui, ninguém seria avisado.
    principalId: null, silenciado: a.silenciado === 'regra' ? 'regra' : null, furaSilencio: false,
    responsavelId: null, assumidoEm: null, resolvidoEm: null, atualizadoEm: iso(ctx.agora),
  });
}

export function assumir(e: Estado, a: Alerta, pessoaId: string, ctx: Contexto): void {
  const nome = e.pessoas.find((p) => p.id === pessoaId)?.nome ?? '';
  const troca = a.estado === 'em_atendimento' && a.responsavelId !== pessoaId;
  if (a.estado === 'em_atendimento' && !troca) return;
  pararAvisos(e, a);
  Object.assign(a, { estado: 'em_atendimento', responsavelId: pessoaId, assumidoEm: a.assumidoEm ?? iso(ctx.agora), adiadoAte: null, pausadoDesde: null, silenciado: a.silenciado === 'regra' ? 'regra' : null, atualizadoEm: iso(ctx.agora) });
  registrar(e, ctx, a.id, 'assumido', troca ? `${nome} assumiu no lugar de quem estava.` : `${nome} assumiu o alerta.`, pessoaId);
  for (const r of relacionados(e, a)) if (r.estado === 'disparado') assumir(e, r, pessoaId, ctx);
}

/**
 * Resolve o alerta. Quando é uma pessoa, os relacionados vão junto; quando é
 * a ferramenta, o relacionado ainda aberto assume o lugar do principal, para
 * que nada fique escondido.
 */
export function resolver(e: Estado, a: Alerta, ctx: Contexto, texto: string, porPessoa: boolean): void {
  if (!aberto(a)) return;
  const eraDe = a.responsavelId;
  pararAvisos(e, a);
  Object.assign(a, { estado: 'resolvido', resolvidoEm: iso(ctx.agora), adiadoAte: null, pausadoDesde: null, atualizadoEm: iso(ctx.agora) });
  registrar(e, ctx, a.id, 'resolvido', texto);
  if (a.enviadoAoFeedsm) enfileirar(e, a, 'resolvido', ctx);
  const filhos = relacionados(e, a).filter(aberto);
  if (porPessoa) { filhos.forEach((f) => resolver(e, f, ctx, `Resolvido junto com ${a.numero}.`, true)); return; }
  const [novo, ...resto] = filhos.sort((x, y) => peso(x.prioridade) - peso(y.prioridade) || x.criadoEm.localeCompare(y.criadoEm));
  if (!novo) return;
  novo.principalId = null;
  resto.forEach((f) => { f.principalId = novo.id; });
  if (eraDe) return;
  novoCiclo(novo, ctx);
  registrar(e, ctx, novo.id, 'reaberto', `${a.numero} foi resolvido e este continua aberto. O escalonamento começou.`);
}

export function enfileirar(e: Estado, a: Alerta, status: 'disparado' | 'resolvido', ctx: Contexto): void {
  if (!e.config.feedsm.ativo || a.conector === 'feedsm') return;
  if (status === 'disparado') { if (a.enviadoAoFeedsm) return; a.enviadoAoFeedsm = true; }
  e.envios.push({ id: ctx.id(), alertaId: a.id, status, tentativas: 0, proximaEm: iso(ctx.agora), situacao: 'pendente', erro: '', criadoEm: iso(ctx.agora) });
  registrar(e, ctx, a.id, 'feedsm', status === 'disparado' ? 'Incidente pedido ao FeedSM.' : 'Resolução enviada ao FeedSM.', null);
}

/** O problema voltou: o FeedSM precisa de um disparo novo, com a mesma chave, para reabrir o incidente. */
export function reabrirNoFeedsm(e: Estado, a: Alerta, ctx: Contexto): void {
  if (!a.enviadoAoFeedsm || !e.config.feedsm.ativo) return;
  a.enviadoAoFeedsm = false;
  enfileirar(e, a, 'disparado', ctx);
}

/**
 * Muda a prioridade. Se ela sobe e ninguém assumiu, o escalonamento recomeça:
 * quem recebeu um aviso de urgência baixa, ou nenhum por causa do horário de
 * silêncio, precisa receber o de agora (RF-A04). Relacionado que passa do
 * principal ganha escalonamento próprio (RF-R05).
 */
export function mudarPrioridade(e: Estado, a: Alerta, nova: Prioridade, ctx: Contexto, texto: string): void {
  const sobe = peso(nova) < peso(a.prioridade);
  a.prioridade = nova;
  a.atualizadoEm = iso(ctx.agora);
  const principal = a.principalId ? e.alertas.find((x) => x.id === a.principalId) : undefined;
  const recomeca = sobe && a.estado === 'disparado' && a.silenciado !== 'regra' && (!principal || peso(nova) < peso(principal.prioridade));
  if (recomeca) { const fura = a.furaSilencio; pararAvisos(e, a); novoCiclo(a, ctx); a.furaSilencio = fura; }
  registrar(e, ctx, a.id, 'prioridade', recomeca ? `${texto} O escalonamento recomeçou.` : texto);
}

export function criarAlerta(ctx: Contexto, dados: Partial<Alerta> & { titulo: string; prioridade: Prioridade }): Alerta {
  const em = iso(ctx.agora);
  return {
    id: ctx.id(), numero: ctx.numero(), descricao: '', estado: 'disparado', severidade: 'media', origemId: null, conector: 'manual', chave: '', link: '',
    recurso: '', servicoOrigem: '', ambiente: '', etiquetas: {}, servicoId: null, equipeId: null, politicaId: null, regraId: null, responsavelId: null,
    principalId: null, salaId: null, ciclo: 1, cicloInicioEm: em, pausadoDesde: null, silenciado: null, adiadoAte: null, ocorrencias: 1, ultimaOcorrenciaEm: em,
    criadoEm: em, atualizadoEm: em, assumidoEm: null, resolvidoEm: null, incidente: null, enviadoAoFeedsm: false, furaSilencio: false, ...dados,
  };
}

/** Por que o alerta está sem avisar, se estiver (RF-A09). */
export function motivoDoSilencio(e: Estado, a: Alerta, agora: number): Alerta['silenciado'] {
  if (a.silenciado === 'regra') return 'regra';
  if (a.furaSilencio) return null;
  const s = e.servicos.find((x) => x.id === a.servicoId);
  if (s?.manutencoes.some((m) => Date.parse(m.de) <= agora && agora < Date.parse(m.ate))) return 'manutencao';
  return e.config.silencioAte && agora < Date.parse(e.config.silencioAte) ? 'geral' : null;
}

/** Corta o que passou da retenção; alerta aberto nunca sai. */
export function podar(e: Estado, agora: number): void {
  const limite = iso(agora - e.config.retencaoDias * DIA);
  const ids = new Set(e.alertas.filter((a) => aberto(a) || a.atualizadoEm > limite).map((a) => a.id));
  e.alertas = e.alertas.filter((a) => ids.has(a.id));
  e.eventos = e.eventos.filter((x) => ids.has(x.alertaId));
  e.avisos = e.avisos.filter((x) => ids.has(x.alertaId));
}

export const janelaDeReabertura = (e: Estado) => e.config.reabrirEmMin * MINUTO;
