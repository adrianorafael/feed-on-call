/** Persistência da instalação (ADR 0001). Sem regra de negócio: carrega, entrega ao domínio e grava a diferença. */
import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { comoAtor } from './conexao';
import type { Ator, Dados, OrigemAutenticavel } from './contrato';
import { gravarDiferenca, lerEstado } from './estado';

export { AcessoNegado, Conflito } from './erros';

const MOTOR: Ator = { tipo: 'motor' };
/** A chave pode levar IP ou identificador externo: no banco fica só o hash. */
const resumo = (v: string) => createHash('sha256').update(v).digest('hex');

export const dados: Dados = {
  carregar: (ator) => comoAtor(ator, 'leitura', (tx) => lerEstado(tx, 'tela')),

  transacionar: (ator, f) => comoAtor(ator, 'travada', async (tx) => {
    const agora = Date.now();
    const antes = await lerEstado(tx, 'trabalho', agora);
    const [s] = await tx<{ proximo: string }[]>`select (last_value + is_called::int)::text as proximo from oncall.numero_do_alerta`;
    let usados = 0;
    const { estado, resultado } = f(structuredClone(antes), {
      agora, atorId: ator.tipo === 'pessoa' ? ator.pessoaId : null, id: randomUUID,
      numero: () => `ALR${String(Number(s!.proximo) + usados++).padStart(7, '0')}`,
    });
    if (!estado) return resultado;
    if (usados) await tx`select nextval('oncall.numero_do_alerta') from generate_series(1, ${usados}::int)`;
    await gravarDiferenca(tx, antes, estado);
    return resultado;
  }),

  vincularPessoa: (usuarioId) => comoAtor(MOTOR, 'escrita', async (tx) => (await tx<{ id: string | null }[]>`select oncall.vincular_pessoa(${usuarioId}::uuid) as id`)[0]!.id),
  emailAtivo: (email) => comoAtor(MOTOR, 'leitura', async (tx) => (await tx`select 1 from oncall.pessoas where ativa and lower(email) = lower(${email.trim()}::text)`).count > 0),

  origemPorIdentificador: (hash) => comoAtor(MOTOR, 'leitura', async (tx) => (await tx<OrigemAutenticavel[]>`
    select o.id, o.conector, o.ativa, o.exige_token as "exigeToken", s.token_hash as "tokenHash", s.assinatura_cifrada as "assinaturaCifrada", s.topico
      from oncall.segredos_da_origem s join oncall.origens o on o.id = s.origem_id where s.identificador_hash = ${hash}`)[0] ?? null),
  gravarCredenciaisDaOrigem: (ator, id, c) => comoAtor(ator, 'escrita', async (tx) => { await tx`select oncall.gravar_credenciais_da_origem(${id}, ${c.identificadorHash}, ${c.tokenHash}, ${c.assinaturaCifrada}, ${c.final})`; }),

  gravarAssinaturaDaOrigem: (ator, id, cifrada) => comoAtor(ator, 'escrita', async (tx) => { await tx`select oncall.gravar_assinatura_da_origem(${id}, ${cifrada})`; }),

  fixarTopicoDaOrigem: (id, topico) => comoAtor(MOTOR, 'escrita', async (tx) => (await tx`update oncall.segredos_da_origem set topico = ${topico} where origem_id = ${id} and (topico is null or topico = ${topico})`).count > 0),
  ultimoTique: () => comoAtor(MOTOR, 'leitura', async (tx) => (await tx<{ em: Date | null }[]>`select ultimo_em as em from oncall.pulso`)[0]?.em?.toISOString() ?? null),

  segredoDoCanal: (id) => comoAtor(MOTOR, 'leitura', async (tx) => (await tx<{ cifrado: string }[]>`select cifrado from oncall.segredos_do_canal where canal_id = ${id}`)[0]?.cifrado ?? null),
  gravarSegredoDoCanal: (ator, id, cifrado) => comoAtor(ator, 'escrita', async (tx) => { await tx`select oncall.gravar_segredo_do_canal(${id}, ${cifrado})`; }),
  credencialDoFeedsm: () => comoAtor(MOTOR, 'leitura', async (tx) => (await tx<{ cifrado: string }[]>`select cifrado from oncall.segredo_do_feedsm`)[0]?.cifrado ?? null),
  gravarCredencialDoFeedsm: (ator, cifrado) => comoAtor(ator, 'escrita', async (tx) => { await tx`select oncall.gravar_credencial_do_feedsm(${cifrado})`; }),

  dentroDoLimite: (chave, maximo, janelaSeg) => comoAtor(MOTOR, 'escrita', async (tx) => (await tx<{ ok: boolean }[]>`select oncall.contar_no_limite(${resumo(chave)}, ${maximo}::int, ${janelaSeg}::int) as ok`)[0]!.ok),
  primeiraVez: (chave) => comoAtor(MOTOR, 'escrita', async (tx) => (await tx<{ ok: boolean }[]>`select oncall.usar_chave(${resumo(chave)}) as ok`)[0]!.ok),
};
