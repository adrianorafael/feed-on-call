/** O contrato com o FeedSM 0.22.0 (RF-F01 e RF-F02). */
import { nomeDoConector } from './conectores/catalogo';
import { cortar } from './conectores/leitura';
import type { Alerta, EnvioAoFeedsm, Estado, Prioridade } from './tipos';

/** O inverso da matriz RN-300 do FeedSM: cada par devolve a mesma prioridade lá. */
export const IMPACTO_E_URGENCIA: Record<Prioridade, { impacto: 'alto' | 'medio' | 'baixo'; urgencia: 'alta' | 'media' | 'baixa' }> = {
  P1: { impacto: 'alto', urgencia: 'alta' }, P2: { impacto: 'alto', urgencia: 'media' },
  P3: { impacto: 'medio', urgencia: 'media' }, P4: { impacto: 'baixo', urgencia: 'baixa' },
};

export const tituloParaFeedsm = (a: Alerta) => cortar(`${a.numero} ${a.titulo}`, 200);

/** Payload genérico, versão 1. O número no título liga o incidente de volta (RF-F06). */
export function corpoParaFeedsm(e: Estado, a: Alerta, status: EnvioAoFeedsm['status'], urlBase: string): Record<string, unknown> {
  const s = e.servicos.find((x) => x.id === a.servicoId);
  const q = e.equipes.find((x) => x.id === a.equipeId);
  const servico = s?.servicoFeedsm || s?.nome;
  return {
    versao: '1', evento: 'alerta', status, chave_deduplicacao: `feed-on-call:${a.numero}`, chave_correlacao: `feed-on-call:${a.numero}`,
    titulo: tituloParaFeedsm(a), descricao: a.descricao || a.titulo, ...IMPACTO_E_URGENCIA[a.prioridade],
    ...(servico ? { servico_afetado: servico } : {}), ...(q?.grupoFeedsm ? { grupo: q.grupoFeedsm } : {}),
    link_origem: `${urlBase}/alertas/${a.numero}`, ocorrido_em: a.criadoEm,
    detalhes: { ferramenta: nomeDoConector(a.conector), recurso: a.recurso, ambiente: a.ambiente, link: a.link },
  };
}

/** Minutos até a próxima tentativa; depois da última, a fila desiste e a tela mostra. */
export const ESPERAS_DO_FEEDSM = [1, 5, 15, 60, 240];
