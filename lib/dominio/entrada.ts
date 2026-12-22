/** Do sinal ao alerta: vínculo com o FeedSM, deduplicação, roteamento e correlação (RF-E06, RF-E07, RF-R05). */
import { criarAlerta, enfileirar, janelaDeReabertura, mudarPrioridade, novoCiclo, reabrirNoFeedsm, registrar, resolver } from './alertas';
import { nomeDoConector } from './conectores/catalogo';
import { tituloParaFeedsm } from './feedsm';
import { rotear } from './roteamento';
import { MINUTO, aberto, iso, peso, type Alerta, type Contexto, type Estado, type Severidade, type Sinal } from './tipos';

const GRAVIDADE: Severidade[] = ['critica', 'alta', 'media', 'baixa', 'informativa'];

export type Recebimento = { criados: number; repetidos: number; reabertos: number; resolvidos: number; ignorados: number };

/** Nosso número no título do incidente liga o INC ao alerta e evita o vaivém (RF-F06). */
const NOSSO_NUMERO = /^ALR\d{7,}(?= )/;

/**
 * Aplica os sinais de uma chamada. `e` é uma cópia e sai alterado.
 *
 * @returns Quantos alertas cada sinal mexeu.
 */
export function receber(e: Estado, origemId: string | null, conectorId: string, sinais: Sinal[], ctx: Contexto): Recebimento {
  const r: Recebimento = { criados: 0, repetidos: 0, reabertos: 0, resolvidos: 0, ignorados: 0 };
  const origem = e.origens.find((o) => o.id === origemId);
  if (origem) {
    origem.ultimoSinalEm = iso(ctx.agora);
    origem.recebidos += sinais.length;
    const mudo = e.alertas.find((a) => aberto(a) && a.chave === `sinal-de-vida:${origem.id}`);
    if (mudo) { resolver(e, mudo, ctx, `${origem.nome} voltou a mandar sinal.`, false); r.resolvidos++; }
  }
  for (const s of sinais) {
    if (conectorId === 'feedsm') {
      const numero = NOSSO_NUMERO.exec(s.titulo)?.[0];
      // Só vale o incidente que nós abrimos: citar o número de um alerta não pode fechá-lo nem esconder outro problema.
      const nosso = e.alertas.find((a) => a.numero === numero && (a.incidente?.numero === s.recurso
        || (a.enviadoAoFeedsm && (!a.incidente || (s.situacao === 'disparado' && s.titulo === tituloParaFeedsm(a).trim())))));
      if (nosso) {
        // Reaberto fora da janela do FeedSM, o problema ganha um incidente novo.
        if (nosso.incidente?.numero !== s.recurso) {
          nosso.incidente = { numero: s.recurso, url: s.link };
          registrar(e, ctx, nosso.id, 'feedsm', `Incidente ${s.recurso} aberto no FeedSM.`, null);
        }
        if (s.situacao === 'resolvido' && aberto(nosso)) {
          if (e.config.feedsm.resolverJunto) { resolver(e, nosso, ctx, `${s.recurso} foi resolvido no FeedSM.`, false); r.resolvidos++; }
          else registrar(e, ctx, nosso.id, 'feedsm', `${s.recurso} foi resolvido no FeedSM. O alerta continua aberto.`, null);
        }
        continue;
      }
    }
    const mesmos = e.alertas.filter((a) => a.chave === s.chave && a.origemId === origemId);
    const vivo = mesmos.find(aberto);
    if (s.situacao === 'resolvido') {
      if (vivo) { resolver(e, vivo, ctx, `Resolvido por ${nomeDoConector(conectorId)}.`, false); r.resolvidos++; } else r.ignorados++;
      continue;
    }
    if (vivo) {
      vivo.ocorrencias++;
      vivo.ultimaOcorrenciaEm = vivo.atualizadoEm = iso(ctx.agora);
      // Piorou na ferramenta: sobe junto. Nunca desce sozinho, nem desfaz o que uma pessoa escolheu sem fato novo.
      if (GRAVIDADE.indexOf(s.severidade) < GRAVIDADE.indexOf(vivo.severidade)) {
        vivo.severidade = s.severidade;
        const p = rotear(e, s, conectorId, origemId).prioridade;
        if (peso(p) < peso(vivo.prioridade)) mudarPrioridade(e, vivo, p, ctx, `A ferramenta agravou o problema: de ${vivo.prioridade} para ${p}.`);
      }
      if (vivo.ocorrencias === 2 || vivo.ocorrencias % 10 === 0) registrar(e, ctx, vivo.id, 'ocorrencia', `Repetiu ${vivo.ocorrencias} vezes.`, null);
      r.repetidos++;
      continue;
    }
    const recente = mesmos.find((a) => a.resolvidoEm && ctx.agora - Date.parse(a.resolvidoEm) < janelaDeReabertura(e));
    if (recente) {
      recente.ocorrencias++;
      recente.ultimaOcorrenciaEm = iso(ctx.agora);
      reabrirNoFeedsm(e, recente, ctx);
      novoCiclo(recente, ctx);
      registrar(e, ctx, recente.id, 'reaberto', 'O problema voltou. O escalonamento recomeçou.', null);
      r.reabertos++;
      continue;
    }
    abrir(e, s, origemId, conectorId, ctx);
    r.criados++;
  }
  return r;
}

export function abrir(e: Estado, s: Sinal, origemId: string | null, conectorId: string, ctx: Contexto): Alerta {
  const d = rotear(e, s, conectorId, origemId);
  const a = criarAlerta(ctx, {
    titulo: s.titulo, descricao: s.descricao, prioridade: d.prioridade, severidade: s.severidade, origemId, conector: conectorId, chave: s.chave, link: s.link,
    recurso: s.recurso, servicoOrigem: s.servico, ambiente: s.ambiente, etiquetas: s.etiquetas, servicoId: d.servicoId, equipeId: d.equipeId, politicaId: d.politicaId,
    regraId: d.regra?.id ?? null, silenciado: d.silenciar ? 'regra' : null,
  });
  if (conectorId === 'feedsm') a.incidente = { numero: s.recurso, url: s.link };
  const principal = d.silenciar ? null : acharPrincipal(e, a, ctx.agora);
  a.principalId = principal?.id ?? null;
  e.alertas.push(a);
  registrar(e, ctx, a.id, 'criado', d.regra ? `Recebido de ${nomeDoConector(conectorId)}. Regra: ${d.regra.nome}.` : conectorId === 'manual' ? 'Alerta aberto à mão.' : `Recebido de ${nomeDoConector(conectorId)}.`);
  if (d.silenciar) registrar(e, ctx, a.id, 'silenciado', 'A regra manda registrar sem avisar ninguém.', null);
  if (principal) {
    registrar(e, ctx, a.id, 'agrupado', `Relacionado a ${principal.numero}. Ninguém é acionado de novo.`, null);
    registrar(e, ctx, principal.id, 'agrupado', `${a.numero} entrou como relacionado: ${a.titulo}`, null);
    if (principal.estado === 'em_atendimento') Object.assign(a, { estado: 'em_atendimento', responsavelId: principal.responsavelId, assumidoEm: iso(ctx.agora) });
  } else if (!d.silenciar && (d.abrirIncidente || e.config.feedsm.prioridades.includes(a.prioridade))) enfileirar(e, a, 'disparado', ctx);
  return a;
}

/** RF-R05: mesmo serviço, dentro da janela, e o que já está aberto é tão grave quanto. */
function acharPrincipal(e: Estado, a: Alerta, agora: number): Alerta | null {
  const s = e.servicos.find((x) => x.id === a.servicoId);
  if (!s?.correlacionar || e.config.correlacaoMin === 0 || a.conector === 'manual') return null;
  return e.alertas.find((x) => aberto(x) && !x.principalId && x.servicoId === s.id && x.silenciado !== 'regra' && x.estado !== 'adiado'
    && agora - Date.parse(x.ultimaOcorrenciaEm) <= e.config.correlacaoMin * MINUTO && peso(x.prioridade) <= peso(a.prioridade)) ?? null;
}
