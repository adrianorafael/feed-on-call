'use server';
/** Server Actions do app. Cada uma é um endpoint público: confere o modo, a sessão e a entrada sozinha. */
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import type { Resposta, Segredos } from '@/components/plantao';
import { AcessoNegado, Conflito, dados } from '@/lib/dados';
import type { Comando } from '@/lib/dominio/comandos';
import { env } from '@/lib/env';
import { codigoDoErro, registro } from '@/lib/registro';
import * as fazer from './comandar';
import { rodarMotorDepois } from './motor';
import { clienteDaPessoa, lerSessao } from './sessao';

async function comSessao<R extends Resposta>(nome: string, f: (d: fazer.DepsDeComando) => Promise<R>): Promise<R | Resposta> {
  try {
    const ator = await lerSessao();
    if (!ator) return { ok: false, erro: 'Sua sessão acabou. Entre de novo para continuar.' };
    return await f({ dados, ator, urlBase: env.urlBase });
  } catch (e) {
    // Estes dois são escritos por nós para a pessoa ler.
    if (e instanceof AcessoNegado || e instanceof Conflito) return { ok: false, erro: e.message };
    registro.erro('acao.falhou', { acao: nome, codigo: codigoDoErro(e) });
    return { ok: false, erro: 'Não conseguimos concluir. Tente de novo.' };
  }
}

export async function executar(c: Comando): Promise<Resposta> {
  const r = await comSessao('executar', (d) => fazer.executarComando(c, d));
  // Abrir, chamar e escalar avisam na hora, sem esperar o próximo minuto.
  if (r.ok && /^(alerta|silencio)\./.test(String(c?.tipo))) after(() => rodarMotorDepois({ dados }));
  return r;
}
export async function credenciais(origemId: string, assinatura?: string): Promise<Resposta & { segredos?: Segredos }> {
  return comSessao('credenciais', (d) => fazer.gerarCredenciais(origemId, assinatura, d));
}
export async function segredoDoCanal(canalId: string, segredos: Record<string, string>): Promise<Resposta> {
  return comSessao('segredoDoCanal', (d) => fazer.guardarSegredoDoCanal(canalId, segredos, d));
}
export async function testarCanal(canalId: string, destino: string): Promise<Resposta> {
  return comSessao('testarCanal', (d) => fazer.testarCanal(canalId, destino, d));
}
export async function credencialDoFeedsm(token: string): Promise<Resposta> {
  return comSessao('credencialDoFeedsm', (d) => fazer.guardarCredencialDoFeedsm(token, d));
}
export async function sair(): Promise<void> {
  if (env.modo !== 'instalacao') return;
  try { await (await clienteDaPessoa()).auth.signOut({ scope: 'local' }); } catch (e) { registro.aviso('sessao.sair', { codigo: codigoDoErro(e) }); }
  redirect('/entrar');
}
