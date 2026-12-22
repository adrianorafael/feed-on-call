/**
 * O motor em três tempos: decide e marca numa transação, envia fora dela e
 * grava o resultado em outra. Se cair no meio, o aviso fica "enviando" e o
 * próximo tique o trata como falha depois de três minutos (RF-A05 e RF-A06).
 */
import 'server-only';
import type { Dados } from '@/lib/dados/contrato';
import { podar, registrar } from '@/lib/dominio/alertas';
import { ESPERAS_DO_FEEDSM, corpoParaFeedsm } from '@/lib/dominio/feedsm';
import { mensagemDe } from '@/lib/dominio/mensagens';
import { PRESO_APOS, aEnviar, tique } from '@/lib/dominio/motor';
import { MINUTO, iso, type Canal, type Estado, type Meio } from '@/lib/dominio/tipos';
import { env } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';
import { decifrar } from '@/lib/seguranca/cifra';
import { assinarConvite } from '@/lib/seguranca/link-assinado';
import { FRASE_DA_FALHA, pedir as pedirDeVerdade, type Pedir } from '@/lib/seguranca/saida';
import { enviarAviso, type AvisoParaFora, type ResultadoDoEnvio } from './envio';

export type DepsDoMotor = { dados: Dados; pedir?: Pedir; chave?: Buffer; segredoDosLinks?: string; urlBase?: string };
export type ResumoDoMotor = { avisos: number; falhas: number; feedsm: number };
const AO_MESMO_TEMPO = 20;

/** O canal que leva um contato pessoal: o da equipe do alerta antes do geral; o de outra equipe, nunca. */
export function canalPara(e: Estado, meio: Meio, equipeId: string | null): Canal | null {
  const l = e.canais.filter((c) => c.ativo && c.meio === meio);
  return l.find((c) => c.equipeId !== null && c.equipeId === equipeId) ?? l.find((c) => c.equipeId === null) ?? null;
}

type Tarefa = { id: string; canalId: string; pedido: Omit<AvisoParaFora, 'segredos'> } | { id: string; erro: string };
type Remessa = { id: string; url: string; corpo: string };

async function emLotes<T, R>(itens: T[], f: (x: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = new Array<R>(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(AO_MESMO_TEMPO, itens.length) }, async () => { while (i < itens.length) { const n = i++; saida[n] = await f(itens[n]!); } }));
  return saida;
}

export async function segredosDoCanal(d: DepsDoMotor, canalId: string): Promise<Record<string, string>> {
  const cifrado = await d.dados.segredoDoCanal(canalId);
  const texto = cifrado ? decifrar(cifrado, `canal:${canalId}`, d.chave) : null;
  return texto ? (JSON.parse(texto) as Record<string, string>) : {};
}

export async function rodarMotor(d: DepsDoMotor): Promise<ResumoDoMotor> {
  const pedir = d.pedir ?? pedirDeVerdade;
  const urlBase = d.urlBase ?? env.urlBase;

  const { tarefas, remessas } = await d.dados.transacionar({ tipo: 'motor' }, (e, ctx) => {
    podar(e, ctx.agora);
    tique(e, ctx);
    const tarefas: Tarefa[] = aEnviar(e, ctx.agora).flatMap((v): Tarefa[] => {
      const a = e.alertas.find((x) => x.id === v.alertaId);
      if (!a) return [];
      v.situacao = 'enviando';
      v.enviadoEm = iso(ctx.agora);
      const pessoa = e.pessoas.find((p) => p.id === v.pessoaId);
      const contato = pessoa?.contatos.find((c) => c.id === v.contatoId);
      const canal = v.canalId ? e.canais.find((c) => c.id === v.canalId && c.ativo) ?? null : canalPara(e, v.meio, a.equipeId);
      if (!v.canalId && !contato) return [{ id: v.id, erro: 'O contato foi apagado.' }];
      if (!canal) return [{ id: v.id, erro: 'Nenhum canal ativo para este meio. Cadastre em Integrações.' }];
      const link = pessoa ? `${urlBase}/responder/${assinarConvite({ alertaId: a.id, ciclo: a.ciclo, pessoaId: pessoa.id }, ctx.agora, d.segredoDosLinks)}` : `${urlBase}/alertas/${a.numero}`;
      const mensagem = mensagemDe(a, e.servicos.find((s) => s.id === a.servicoId)?.nome ?? '', e.equipes.find((q) => q.id === a.equipeId)?.nome ?? '', link);
      return [{ id: v.id, canalId: canal.id, pedido: { id: v.id, meio: v.meio, destino: contato?.valor ?? '', config: canal.config, mensagem } }];
    });
    const { ativo, url } = e.config.feedsm;
    const remessas: Remessa[] = ativo && url ? e.envios.filter((v) => v.situacao === 'pendente' && Date.parse(v.proximaEm) <= ctx.agora
      // A resolução espera o disparo do mesmo alerta chegar.
      && !(v.status === 'resolvido' && e.envios.some((x) => x.alertaId === v.alertaId && x.status === 'disparado' && x.situacao === 'pendente')))
      .slice(0, AO_MESMO_TEMPO).flatMap((v) => {
        const a = e.alertas.find((x) => x.id === v.alertaId);
        if (!a) { v.situacao = 'falhou'; v.erro = 'O alerta saiu da retenção.'; return []; }
        v.tentativas++;
        // Reserva: outro tique só pega este envio se este processo morrer.
        v.proximaEm = iso(ctx.agora + PRESO_APOS);
        return [{ id: v.id, url, corpo: JSON.stringify(corpoParaFeedsm(e, a, v.status, urlBase)) }];
      }) : [];
    return { estado: e, resultado: { tarefas, remessas } };
  });
  if (tarefas.length + remessas.length === 0) return { avisos: 0, falhas: 0, feedsm: 0 };

  const segredos = new Map<string, Promise<Record<string, string>>>();
  const segredosDe = (id: string) => { let p = segredos.get(id); if (!p) segredos.set(id, (p = segredosDoCanal(d, id))); return p; };
  const enviarTarefa = async (t: Tarefa): Promise<ResultadoDoEnvio> => {
    if ('erro' in t) return { ok: false, erro: t.erro };
    try { return await enviarAviso({ ...t.pedido, segredos: await segredosDe(t.canalId) }, pedir); } catch (e) {
      registro.erro('motor.envio', { aviso: t.id, codigo: codigoDoErro(e) });
      return { ok: false, erro: 'O envio falhou por um erro nosso.' };
    }
  };
  let credencial: string | null = null;
  const enviarRemessa = async (r: Remessa): Promise<ResultadoDoEnvio> => {
    if (!credencial) return { ok: false, erro: 'Falta a credencial do FeedSM em Configurações.' };
    const x = await pedir(r.url, { metodo: 'POST', corpo: r.corpo, cabecalhos: { 'content-type': 'application/json; charset=utf-8', authorization: `Bearer ${credencial}` } });
    return !x.ok ? { ok: false, erro: FRASE_DA_FALHA[x.falha] } : x.status >= 200 && x.status < 300 ? { ok: true } : { ok: false, erro: `O FeedSM recusou (HTTP ${x.status}).` };
  };

  // O plantão não espera o FeedSM: as duas filas andam juntas e cada chamada tem teto de tempo (RF-F05).
  const [dosAvisos, doFeedsm] = await Promise.all([
    emLotes(tarefas, enviarTarefa),
    (async () => {
      if (!remessas.length) return [];
      try { const c = await d.dados.credencialDoFeedsm(); credencial = c ? decifrar(c, 'feedsm', d.chave) : null; } catch (e) { registro.erro('motor.feedsm', { codigo: codigoDoErro(e) }); }
      return emLotes(remessas, enviarRemessa);
    })(),
  ]);

  await d.dados.transacionar({ tipo: 'motor' }, (e, ctx) => {
    const avisos = new Map(e.avisos.map((v) => [v.id, v]));
    tarefas.forEach((t, i) => {
      const v = avisos.get(t.id);
      const r = dosAvisos[i]!;
      // Outro tique pode ter dado este aviso por preso; aí a decisão dele vale.
      if (v?.situacao !== 'enviando') return;
      Object.assign(v, r.ok ? { situacao: 'enviado', enviadoEm: iso(ctx.agora), erro: '' } : { situacao: 'falhou', enviadoEm: null, erro: r.erro });
    });
    remessas.forEach((t, i) => {
      const v = e.envios.find((x) => x.id === t.id);
      const r = doFeedsm[i]!;
      if (v?.situacao !== 'pendente') return;
      if (r.ok) { v.situacao = 'enviado'; v.erro = ''; return; }
      v.erro = r.erro;
      const espera = ESPERAS_DO_FEEDSM[v.tentativas - 1];
      if (espera !== undefined) { v.proximaEm = iso(ctx.agora + espera * MINUTO); return; }
      v.situacao = 'falhou';
      const a = e.alertas.find((x) => x.id === v.alertaId);
      if (!a) return;
      // Libera o botão "Abrir incidente" para tentar de novo.
      if (v.status === 'disparado') a.enviadoAoFeedsm = false;
      registrar(e, ctx, a.id, 'feedsm', `O FeedSM não recebeu depois de ${v.tentativas} tentativas: ${r.erro}`, null);
    });
    return { estado: e, resultado: null };
  });
  return { avisos: tarefas.length, falhas: dosAvisos.filter((r) => !r.ok).length, feedsm: remessas.length };
}

/** Para `after()`: roda logo depois da resposta e nunca derruba quem chamou. O agendador cobre a falha. */
export async function rodarMotorDepois(d: DepsDoMotor): Promise<void> {
  try { await rodarMotor(d); } catch (e) { registro.erro('motor.depois', { codigo: codigoDoErro(e) }); }
}
