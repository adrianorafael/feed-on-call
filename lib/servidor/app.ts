import 'server-only';
import type { AcoesDoServidor } from '@/components/plantao';
import { dados } from '@/lib/dados';
import type { Estado } from '@/lib/dominio/tipos';
import * as acoes from './acoes';
import { exigirSessao } from './sessao';

/** O que o layout do app precisa. Sem sessão, redireciona para /entrar. */
export async function prepararApp(): Promise<{ estado: Estado; euId: string; servidor: AcoesDoServidor }> {
  const ator = await exigirSessao();
  const { executar, credenciais, segredoDoCanal, testarCanal, credencialDoFeedsm, sair } = acoes;
  return { estado: await dados.carregar(ator), euId: ator.pessoaId, servidor: { executar, credenciais, segredoDoCanal, testarCanal, credencialDoFeedsm, sair } };
}
