/**
 * O tique (RF-A01 a RF-A09, RF-E08). Uma função que olha o estado e a hora e
 * diz que avisos existem. Quem envia é outra camada. Rodar duas vezes no
 * mesmo instante dá o mesmo resultado, porque a chave do aviso é o que ele é.
 */
import { motivoDoSilencio, novoCiclo, pararAvisos, registrar } from './alertas';
import { abrir } from './entrada';
import { acionamentos, destinatarios, intervaloDaVolta, minutosDoCiclo, nomeDoAlvo, politicaDo } from './escalonamento';
import { instante, local, minutos, naJanela } from './tempo';
import { MINUTO, aberto, iso, peso, urgenciaAlta, type Alerta, type Aviso, type Contato, type Contexto, type Estado, type Meio, type Pessoa, type Prioridade } from './tipos';

/** Depois de uma parada longa, aviso mais velho que isto não sai: avisar tarde confunde. */
export const JANELA_DE_RECUPERACAO = 60 * MINUTO;
export const TENTATIVAS = 3;
export const PRESO_APOS = 3 * MINUTO;
export const TETO_POR_TIQUE = 100;

export const chaveDoAviso = (a: Pick<Aviso, 'alertaId' | 'ciclo' | 'ordinal' | 'pessoaId' | 'canalId' | 'contatoId' | 'tentativa'>) =>
  [a.alertaId, a.ciclo, a.ordinal, a.pessoaId ?? a.canalId, a.contatoId ?? 'canal', a.tentativa].join('.');

export function mascarar(meio: Meio, valor: string): string {
  if (meio === 'email') { const [u = '', d = ''] = valor.split('@'); return `${u.slice(0, 2)}***@${d}`; }
  return valor.length > 4 ? `*** ${valor.slice(-4)}` : '***';
}

/** A sequência de contatos com o instante de cada um (RF-A03 e RF-A04). */
export function contatosNoTempo(p: Pessoa, prioridade: Prioridade, devido: number): { contato: Contato; em: number }[] {
  const l = local(devido, p.fuso);
  const calado = p.silencio.ativo && prioridade !== 'P1' && naJanela(l, p.silencio.de, p.silencio.ate);
  let inicio = devido;
  if (calado && p.silencio.modo === 'segurar') {
    const fim = minutos(p.silencio.ate);
    inicio = instante(l.minuto < fim ? l.dia : l.dia + 1, fim, p.fuso);
  }
  const alta = urgenciaAlta(prioridade) && !(calado && p.silencio.modo === 'baixa');
  const regras = alta ? p.regrasAlta : p.regrasBaixa;
  const usar = regras.length ? regras : p.contatos.map((c) => ({ aposMin: 0, contatoId: c.id }));
  return usar.flatMap((r) => {
    const contato = p.contatos.find((c) => c.id === r.contatoId);
    return contato ? [{ contato, em: inicio + r.aposMin * MINUTO }] : [];
  });
}

function planejar(e: Estado, a: Alerta, ctx: Contexto, existentes: Set<string>): Aviso[] {
  const p = politicaDo(e, a);
  if (!p || p.passos.length === 0) return [];
  const novos: Aviso[] = [];
  const corridos = minutosDoCiclo(a, ctx.agora);
  const inicio = Date.parse(a.cicloInicioEm);
  const lista = acionamentos(p);
  for (const x of lista) {
    if (x.minuto > corridos) break;
    const devido = inicio + x.minuto * MINUTO;
    if (ctx.agora - devido > JANELA_DE_RECUPERACAO + 24 * 60 * MINUTO) continue;
    const quem = destinatarios(e, x.alvos, devido);
    const marca = `passo ${x.ordinal}.${a.ciclo}`;
    if (ctx.agora - devido <= JANELA_DE_RECUPERACAO && !e.eventos.some((v) => v.alertaId === a.id && v.tipo === 'passo' && v.id === `${a.id}.${marca}`)) {
      const nomes = quem.map((q) => (q.tipo === 'pessoa' ? e.pessoas : e.canais).find((y) => y.id === q.id)?.nome).join(', ');
      const volta = x.volta ? ` (volta ${x.volta + 1})` : '';
      e.eventos.push({ id: `${a.id}.${marca}`, alertaId: a.id, tipo: 'passo', em: iso(devido), autorId: null, texto: nomes ? `Passo ${x.passo + 1}${volta}: aviso para ${nomes}.` : `Passo ${x.passo + 1}${volta}: ninguém para avisar em ${x.alvos.map((v) => nomeDoAlvo(e, v)).join(', ') || 'passo sem alvo'}.` });
    }
    for (const q of quem) {
      const base = { alertaId: a.id, ciclo: a.ciclo, ordinal: x.ordinal, tentativa: 1, situacao: 'pendente' as const, criadoEm: iso(ctx.agora), enviarApos: iso(ctx.agora), enviadoEm: null, erro: '' };
      if (q.tipo === 'canal') {
        const c = e.canais.find((y) => y.id === q.id)!;
        if (ctx.agora - devido <= JANELA_DE_RECUPERACAO) novos.push({ ...base, id: '', pessoaId: null, canalId: c.id, contatoId: null, meio: c.meio, destino: c.nome });
        continue;
      }
      const pessoa = e.pessoas.find((y) => y.id === q.id)!;
      for (const { contato, em } of contatosNoTempo(pessoa, a.prioridade, devido)) {
        if (em > ctx.agora || ctx.agora - em > JANELA_DE_RECUPERACAO) continue;
        novos.push({ ...base, id: '', pessoaId: pessoa.id, canalId: null, contatoId: contato.id, meio: contato.meio, destino: mascarar(contato.meio, contato.valor) });
      }
    }
  }
  const ultimo = lista.at(-1)!;
  const fimId = `${a.id}.esgotado.${a.ciclo}`;
  if (corridos >= ultimo.minuto + intervaloDaVolta(p) && !e.eventos.some((v) => v.id === fimId)) {
    e.eventos.push({ id: fimId, alertaId: a.id, tipo: 'esgotado', em: iso(ctx.agora), autorId: null, texto: 'Todos os passos foram feitos e ninguém assumiu.' });
  }
  return novos.map((v) => ({ ...v, id: chaveDoAviso(v) })).filter((v) => !existentes.has(v.id));
}

/** Um minuto de trabalho. `e` é uma cópia e sai alterado. */
export function tique(e: Estado, ctx: Contexto): void {
  const agora = ctx.agora;
  for (const o of e.origens) {
    if (!o.ativa || !o.sinalDeVidaMin) continue;
    const calada = agora - Date.parse(o.ultimoSinalEm ?? o.criadaEm) > o.sinalDeVidaMin * MINUTO;
    const chave = `sinal-de-vida:${o.id}`;
    if (calada && !e.alertas.some((a) => aberto(a) && a.chave === chave)) {
      abrir(e, { situacao: 'disparado', chave, titulo: `${o.nome} parou de mandar sinal`, descricao: `Sem notícia há mais de ${o.sinalDeVidaMin} minutos. Pode ser a ferramenta, a rede ou a credencial.`, severidade: 'alta', prioridade: 'P2', recurso: o.nome, servico: '', ambiente: '', link: '', ocorridoEm: null, etiquetas: {} }, o.id, 'sinal-de-vida', ctx);
    }
  }

  for (const v of e.avisos) {
    if (v.situacao === 'enviando' && agora - Date.parse(v.enviadoEm ?? v.criadoEm) > PRESO_APOS) { v.situacao = 'falhou'; v.erro ||= 'O envio não terminou a tempo.'; }
  }

  const vivos = new Map<string, Alerta>();
  for (const a of e.alertas) {
    if (!aberto(a)) continue;
    if (a.estado === 'adiado' && a.adiadoAte && Date.parse(a.adiadoAte) <= agora) {
      novoCiclo(a, ctx);
      registrar(e, ctx, a.id, 'retomado', 'O adiamento acabou. O escalonamento recomeçou.', null);
    }
    if (a.estado !== 'disparado' || a.principalId) continue;
    const motivo = motivoDoSilencio(e, a, agora);
    if (motivo) {
      if (!a.pausadoDesde) {
        a.pausadoDesde = iso(agora);
        pararAvisos(e, a);
        if (motivo !== 'regra') registrar(e, ctx, a.id, 'silenciado', motivo === 'manutencao' ? 'Serviço em manutenção. O escalonamento parou.' : 'Silêncio geral ligado. O escalonamento parou.', null);
      }
      a.silenciado = motivo;
      continue;
    }
    if (a.pausadoDesde) {
      a.cicloInicioEm = iso(Date.parse(a.cicloInicioEm) + agora - Date.parse(a.pausadoDesde));
      Object.assign(a, { pausadoDesde: null, silenciado: null });
      registrar(e, ctx, a.id, 'retomado', 'O silêncio acabou. O escalonamento continua de onde parou.', null);
    }
    vivos.set(a.id, a);
  }

  const existentes = new Set(e.avisos.map((v) => v.id));
  const novos: Aviso[] = [];
  for (const v of e.avisos) {
    const a = vivos.get(v.alertaId);
    if (v.situacao !== 'falhou' || !a || a.ciclo !== v.ciclo) continue;
    if (v.tentativa < TENTATIVAS) {
      const outra: Aviso = { ...v, tentativa: v.tentativa + 1, situacao: 'pendente', criadoEm: iso(agora), enviarApos: iso(agora + v.tentativa * MINUTO), enviadoEm: null, erro: '' };
      outra.id = chaveDoAviso(outra);
      if (!existentes.has(outra.id)) novos.push(outra);
    } else if (!e.eventos.some((x) => x.id === `${v.id}.falha`)) {
      e.eventos.push({ id: `${v.id}.falha`, alertaId: v.alertaId, tipo: 'aviso_falhou', em: iso(agora), autorId: null, texto: `Aviso não saiu depois de ${TENTATIVAS} tentativas: ${v.erro}` });
    }
  }
  for (const a of [...vivos.values()].sort((x, y) => peso(x.prioridade) - peso(y.prioridade))) novos.push(...planejar(e, a, ctx, existentes));

  // Um aviso por contato e por alerta em cada tique: o passo mais adiantado vale, os outros ficam registrados.
  const melhor = new Map<string, Aviso>();
  for (const v of novos) {
    const k = `${v.alertaId}|${v.contatoId ?? v.canalId}`;
    const m = melhor.get(k);
    if (!m || v.ordinal > m.ordinal) melhor.set(k, v);
  }
  let vagas = TETO_POR_TIQUE;
  for (const v of novos) {
    if (melhor.get(`${v.alertaId}|${v.contatoId ?? v.canalId}`) !== v) { e.avisos.push({ ...v, situacao: 'cancelado', erro: 'Um passo mais adiantado já avisou esta pessoa.' }); continue; }
    if (vagas-- > 0) e.avisos.push(v);
  }
  e.pulso = {
    ultimoEm: iso(agora), avisos: e.avisos.filter((v) => v.situacao === 'pendente').length,
    falhas: e.avisos.filter((v) => v.situacao === 'falhou' && agora - Date.parse(v.criadoEm) < 24 * 60 * MINUTO).length,
  };
}

/** Avisos prontos para sair, os mais graves antes. */
export function aEnviar(e: Estado, agora: number): Aviso[] {
  const pr = new Map(e.alertas.map((a) => [a.id, peso(a.prioridade)]));
  return e.avisos.filter((v) => v.situacao === 'pendente' && Date.parse(v.enviarApos) <= agora)
    .sort((a, b) => (pr.get(a.alertaId) ?? 9) - (pr.get(b.alertaId) ?? 9)).slice(0, TETO_POR_TIQUE);
}
