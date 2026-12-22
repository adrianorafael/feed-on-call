/** A porta das ferramentas (RF-E01 a RF-E09). A rota só entrega a requisição; tudo o que decide está aqui. */
import 'server-only';
import type { Dados, OrigemAutenticavel } from '@/lib/dados/contrato';
import { MAXIMO_DE_SINAIS, conector } from '@/lib/dominio/conectores/catalogo';
import { objeto, texto } from '@/lib/dominio/conectores/leitura';
import { receber } from '@/lib/dominio/entrada';
import type { Alerta, Estado, Sinal } from '@/lib/dominio/tipos';
import { codigoDoErro, registro } from '@/lib/registro';
import { conferirAssinatura } from '@/lib/seguranca/assinaturas';
import { chaveDoIp, ipDoCliente } from '@/lib/seguranca/ip';
import { decifrar } from '@/lib/seguranca/cifra';
import { pedir as pedirDeVerdade, type Pedir } from '@/lib/seguranca/saida';
import { confere, resumo, tokensDe } from '@/lib/seguranca/segredo';
import { conferirSns, enderecoDoSns } from '@/lib/seguranca/sns';
import { lerCorpo } from './corpo';

export const CHAMADAS_POR_MINUTO = 300;
/** Contagem à parte, por endereço de rede: quem só tem a URL não gasta o limite da ferramenta. */
const POR_IP = 600;
export type DepsDaEntrada = { dados: Dados; pedir?: Pedir; chave?: Buffer; agora?: () => number };

const json = (corpo: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store', ...extra } });
const erro = (status: number, mensagem: string, extra?: Record<string, string>) => json({ erro: mensagem }, status, extra);
const demais = () => erro(429, 'Chamadas demais. Tente em um minuto.', { 'retry-after': '60' });
export const naoEncontrado = () => erro(404, 'Não encontrado.');

/** Sufixos aceitos depois do endereço: o do OTLP, o da Events API v2 e o que força a resolução. */
const SUFIXOS = new Set(['', 'encerrar', 'v1/logs', 'v2/enqueue']);

async function acharOrigem(dados: Dados, identificador: string, resto: string): Promise<OrigemAutenticavel | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(identificador) || !SUFIXOS.has(resto)) return null;
  const o = await dados.origemPorIdentificador(resumo(identificador));
  return o?.ativa ? o : null;
}

/** GET: a ferramenta ou a pessoa confere se o endereço existe. Não conta como sinal. */
export async function verificarEndereco(identificador: string, resto: string, d: DepsDaEntrada): Promise<Response> {
  const o = await acharOrigem(d.dados, identificador, resto);
  if (!o) return naoEncontrado();
  if (!(await d.dados.dentroDoLimite(`verificar:${o.id}`, CHAMADAS_POR_MINUTO, 60))) return demais();
  return json({ situacao: 'pronto', mensagem: 'Endereço certo. Mande os alertas com POST.' });
}

async function autenticar(o: OrigemAutenticavel, req: Request, bruto: Buffer, corpo: unknown, d: DepsDaEntrada, agora: number): Promise<boolean> {
  // SNS não manda cabeçalho próprio: a assinatura da AWS é a credencial.
  // Ela prova que veio da AWS, não de quem: o tópico confirmado primeiro é o único que vale.
  if (o.conector === 'cloudwatch') {
    const m = objeto(corpo);
    if (o.topico ? texto(m.TopicArn) !== o.topico : texto(m.Type) !== 'SubscriptionConfirmation') return false;
    return conferirSns(corpo, agora, d.pedir ?? pedirDeVerdade);
  }
  if (o.assinaturaCifrada) {
    const segredo = decifrar(o.assinaturaCifrada, `origem:${o.id}`, d.chave);
    if (segredo === null) { registro.erro('entrada.segredo_ilegivel', { origem: o.id }); return false; }
    const c = conferirAssinatura(o.conector, req.headers, bruto, segredo, agora);
    if (c !== 'ausente') return c === 'ok';
    // Com segredo configurado, falta de assinatura só passa com o token certo, e só onde a ferramenta pode escolher.
    if (o.conector !== 'grafana') return false;
  } else if (o.conector === 'feedsm') return false;
  // Sem segredo guardado, o Sentry só entra por token.
  else if (!o.exigeToken) return o.conector !== 'sentry';
  const tokens = tokensDe(req.headers);
  // Quem já fala com o PagerDuty só sabe mandar a chave no corpo.
  if (o.conector === 'events-v2') tokens.push(texto(objeto(corpo).routing_key));
  return tokens.some((t) => confere(resumo(t), o.tokenHash));
}

/** Reentrega atrasada de um disparo que já foi resolvido não reabre o alerta. Só onde a hora é a do próprio evento. */
function atrasado(e: Estado, o: OrigemAutenticavel, s: Sinal): boolean {
  if (s.situacao !== 'disparado' || !s.ocorridoEm || (o.conector !== 'feedsm' && o.conector !== 'cloudwatch')) return false;
  const t = Date.parse(s.ocorridoEm);
  return e.alertas.some((a) => a.origemId === o.id && a.chave === s.chave && a.resolvidoEm !== null && Date.parse(a.resolvidoEm) > t && Date.parse(a.criadoEm) >= t);
}

export async function receberChamada(req: Request, identificador: string, resto: string, d: DepsDaEntrada): Promise<Response> {
  const o = await acharOrigem(d.dados, identificador, resto);
  if (!o) return naoEncontrado();
  const ip = ipDoCliente(req.headers);
  if (!(await d.dados.dentroDoLimite(`chegada:${o.id}:${ip ? chaveDoIp(ip) : ''}`, POR_IP, 60))) return demais();

  if (/protobuf/i.test(req.headers.get('content-type') ?? '')) return erro(415, 'Mande em JSON.');
  const bruto = await lerCorpo(req);
  if (bruto === 'grande') return erro(413, 'O corpo passa de 1 MB.');
  if (bruto === 'ilegivel') return erro(400, 'Não deu para ler o corpo.');
  let corpo: unknown;
  let legivel = true;
  try { corpo = JSON.parse(bruto.toString('utf8')); } catch { legivel = false; }

  const agora = (d.agora ?? Date.now)();
  if (!(await autenticar(o, req, bruto, corpo, d, agora))) {
    registro.aviso('entrada.recusada', { origem: o.id, conector: o.conector });
    return erro(401, 'Credencial recusada.');
  }
  if (!(await d.dados.dentroDoLimite(`entrada:${o.id}`, CHAMADAS_POR_MINUTO, 60))) return demais();
  if (!legivel) return erro(400, 'O corpo não é um JSON válido.');

  if (o.conector === 'cloudwatch') {
    const m = objeto(corpo);
    if (texto(m.Type) === 'UnsubscribeConfirmation') return json({ recebidos: 0 });
    if (texto(m.Type) === 'SubscriptionConfirmation') {
      const u = enderecoDoSns(texto(m.SubscribeURL));
      const r = u ? await (d.pedir ?? pedirDeVerdade)(u.href) : null;
      const certo = !!r?.ok && r.status === 200 && (await d.dados.fixarTopicoDaOrigem(o.id, texto(m.TopicArn)));
      registro[certo ? 'info' : 'aviso']('entrada.sns_confirmacao', { origem: o.id, certo });
      return certo ? json({ confirmado: true }) : erro(502, 'A AWS não aceitou a confirmação. Ela tenta de novo.');
    }
  }

  let r;
  try {
    r = await d.dados.transacionar({ tipo: 'motor' }, (estado, ctx) => {
      const cadastro = estado.origens.find((x) => x.id === o.id);
      const lidos = conector(o.conector).normalizar(corpo, cadastro?.mapeamento ?? null);
      const sinais = lidos.slice(0, MAXIMO_DE_SINAIS).map((s) => (resto === 'encerrar' ? { ...s, situacao: 'resolvido' as const } : s)).filter((s) => !atrasado(estado, o, s));
      const contagem = receber(estado, o.id, o.conector, sinais, ctx);
      const ultimo = (chave: string): Alerta | undefined => estado.alertas.filter((a) => a.origemId === o.id && a.chave === chave).sort((x, y) => y.criadoEm.localeCompare(x.criadoEm))[0];
      const alertas = [...new Map(sinais.map((s) => ultimo(s.chave)).filter((a) => a !== undefined).map((a) => [a.id, a])).values()];
      return { estado, resultado: { recebidos: lidos.length, cortados: Math.max(0, lidos.length - MAXIMO_DE_SINAIS), ...contagem, alertas: alertas.map((a) => a.numero), externo: alertas[0] ? { externalId: alertas[0].id, externalNumber: alertas[0].numero } : {}, chave: sinais[0]?.chave ?? '' } };
    });
  } catch (e) {
    registro.erro('entrada.falhou', { origem: o.id, conector: o.conector, codigo: codigoDoErro(e) });
    // 503 faz a ferramenta tentar de novo: perder alerta calado é o pior resultado.
    return erro(503, 'Não conseguimos gravar agora. Tente de novo.', { 'retry-after': '30' });
  }
  if (r.cortados) registro.aviso('entrada.cortada', { origem: o.id, cortados: r.cortados });

  if (o.conector === 'opentelemetry') return json({});
  if (o.conector === 'events-v2') return json({ status: 'success', message: 'Event processed', dedup_key: texto(objeto(corpo).dedup_key) || r.chave.replace(/^pd:/, '') }, 202);
  const { externo, chave: _chave, cortados, ...resposta } = r;
  void _chave;
  return json({ ...resposta, ...(cortados ? { cortados } : {}), ...externo, ...(r.recebidos === 0 ? { aviso: 'Nenhum sinal reconhecido neste corpo.' } : {}) });
}
