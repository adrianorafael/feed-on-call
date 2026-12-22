/** Responder pelo link do aviso (RF-A08). Ler nunca muda nada; só `responderAlerta` muda. */
import 'server-only';
import type { Dados } from '@/lib/dados/contrato';
import { aplicar } from '@/lib/dominio/comandos';
import type { Alerta, Estado } from '@/lib/dominio/tipos';
import { lerConvite, type Convite } from '@/lib/seguranca/link-assinado';
import { resumo } from '@/lib/seguranca/segredo';

export type VistaDoConvite = {
  pessoa: string; alerta: Pick<Alerta, 'numero' | 'titulo' | 'descricao' | 'prioridade' | 'estado' | 'criadoEm' | 'recurso'>;
  servico: string; responsavel: string | null; meu: boolean; fuso: string; velho: boolean;
};
export type RespostaDoConvite = { ok: boolean; mensagem: string };
const VENCIDO: RespostaDoConvite = { ok: false, mensagem: 'Este link venceu ou não vale mais. Entre no Feed on-call para responder.' };

function achar(e: Estado, c: Convite) {
  const pessoa = e.pessoas.find((p) => p.id === c.pessoaId && p.ativa);
  const alerta = e.alertas.find((a) => a.id === c.alertaId);
  return pessoa && alerta ? { pessoa, alerta, velho: alerta.ciclo !== c.ciclo } : null;
}

export async function verConvite(token: string, d: { dados: Dados; segredo?: string; agora?: number }): Promise<VistaDoConvite | null> {
  const c = lerConvite(token, d.agora ?? Date.now(), d.segredo);
  if (!c) return null;
  const e = await d.dados.carregar({ tipo: 'motor' });
  const x = achar(e, c);
  if (!x) return null;
  const { numero, titulo, descricao, prioridade, estado, criadoEm, recurso, responsavelId } = x.alerta;
  return {
    pessoa: x.pessoa.nome, fuso: x.pessoa.fuso, velho: x.velho, meu: responsavelId === x.pessoa.id, alerta: { numero, titulo, descricao, prioridade, estado, criadoEm, recurso },
    servico: e.servicos.find((s) => s.id === x.alerta.servicoId)?.nome ?? '', responsavel: e.pessoas.find((p) => p.id === responsavelId)?.nome ?? null,
  };
}

export async function responderAlerta(token: string, acao: 'assumir' | 'resolver', d: { dados: Dados; segredo?: string; agora?: number }): Promise<RespostaDoConvite> {
  const c = lerConvite(token, d.agora ?? Date.now(), d.segredo);
  if (!c) return VENCIDO;
  if (!(await d.dados.dentroDoLimite(`responder:${resumo(token)}`, 20, 600))) return { ok: false, mensagem: 'Muitas tentativas. Espere alguns minutos.' };
  return d.dados.transacionar<RespostaDoConvite>({ tipo: 'motor' }, (e, ctx) => {
    const x = achar(e, c);
    if (!x || x.velho) return { estado: null, resultado: VENCIDO };
    if (x.alerta.estado === 'resolvido') return { estado: null, resultado: { ok: true, mensagem: 'Este alerta já foi resolvido.' } };
    if (acao === 'assumir' && x.alerta.responsavelId === x.pessoa.id) return { estado: null, resultado: { ok: true, mensagem: 'O alerta já é seu.' } };
    if (acao === 'assumir' && x.alerta.estado === 'em_atendimento') return { estado: null, resultado: { ok: false, mensagem: 'Outra pessoa assumiu antes. Entre no Feed on-call se precisar trocar.' } };
    const ids = [x.alerta.id];
    // O link não tem sessão: quem age é a pessoa do convite, com a permissão dela conferida pelo domínio.
    const r = aplicar(e, acao === 'assumir' ? { tipo: 'alerta.assumir', ids } : { tipo: 'alerta.resolver', ids, nota: '' }, { ...ctx, atorId: x.pessoa.id });
    return r.ok ? { estado: r.estado, resultado: { ok: true, mensagem: acao === 'assumir' ? 'O alerta é seu. O escalonamento parou.' : 'Resolvido.' } } : { estado: null, resultado: { ok: false, mensagem: r.erro } };
  });
}
