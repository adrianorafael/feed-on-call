/**
 * Estado do domínio de e para o Postgres. O mapa abaixo é a única lista de
 * colunas; a gravação escreve só o que mudou, coluna a coluna.
 */
import { DIA, TETO_DA_TELA, type Contato, type Estado, type Pessoa } from '@/lib/dominio/tipos';
import type { Tx } from './conexao';
import { AcessoNegado } from './erros';

/** v: valor simples; d: data; j: jsonb. */
type Tipo = 'v' | 'd' | 'j';
type Colecao = Exclude<keyof Estado, 'config' | 'pulso'>;
type Linha = Record<string, unknown>;
const campos = (v: string, d = '', j = ''): Record<string, Tipo> =>
  Object.fromEntries([[v, 'v'], [d, 'd'], [j, 'j']].flatMap(([l, t]) => l!.split(' ').filter(Boolean).map((c) => [c, t as Tipo])));

/** Na ordem das dependências: quem é citado vem antes. */
const MAPA = {
  pessoas: campos('id nome email papel fuso ativa', '', 'regrasAlta regrasBaixa silencio'),
  politicas: campos('id nome descricao repeticoes', '', 'passos'),
  equipes: campos('id nome descricao politicaId grupoFeedsm', '', 'membros'),
  escalas: campos('id nome equipeId fuso', '', 'camadas'),
  substituicoes: campos('id escalaId pessoaId motivo criadaPorId', 'de ate criadaEm'),
  servicos: campos('id nome descricao equipeId politicaId prioridadePadrao correlacionar servicoFeedsm', '', 'manutencoes'),
  regras: campos('id nome ordem ativa juncao servicoId equipeId politicaId prioridade silenciar abrirIncidente', '', 'condicoes'),
  origens: campos('id nome conector ativa servicoId exigeToken temAssinatura final sinalDeVidaMin recebidos', 'ultimoSinalEm criadaEm', 'mapeamento'),
  canais: campos('id nome meio ativo equipeId temSegredo', '', 'config ultimoTeste'),
  salas: campos('id titulo estado link comandanteId criadaPorId resumo causa', 'criadaEm encerradaEm', 'notas acoes'),
  alertas: campos(
    'id numero titulo descricao estado prioridade severidade origemId conector chave link recurso servicoOrigem ambiente servicoId equipeId politicaId regraId responsavelId principalId salaId ciclo silenciado ocorrencias enviadoAoFeedsm furaSilencio',
    'cicloInicioEm pausadoDesde adiadoAte ultimaOcorrenciaEm criadoEm atualizadoEm assumidoEm resolvidoEm', 'etiquetas incidente'),
  eventos: campos('id alertaId tipo autorId texto', 'em'),
  avisos: campos('id alertaId ciclo ordinal pessoaId canalId contatoId meio destino tentativa situacao erro', 'criadoEm enviarApos enviadoEm'),
  envios: campos('id alertaId status tentativas situacao erro', 'proximaEm criadoEm'),
} satisfies Record<Colecao, Record<string, Tipo>>;
const ORDEM = Object.keys(MAPA) as Colecao[];
/** Filhos do alerta: saem junto com ele, por cascata. */
const DO_ALERTA: ReadonlySet<Colecao> = new Set(['eventos', 'avisos', 'envios']);
const CONFIG = campos('organizacao fuso politicaPadraoId reabrirEmMin correlacaoMin retencaoDias silencioMotivo feedsmAtivo feedsmUrl feedsmTemCredencial feedsmResolverJunto', 'silencioAte', 'feedsmPrioridades');
const PULSO = campos('avisos falhas', 'ultimoEm');

const coluna = (c: string) => c.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);
const tabela = (t: string) => `oncall.${t}`;

function deLinha<T>(l: Linha, mapa: Record<string, Tipo>): T {
  return Object.fromEntries(Object.entries(mapa).map(([c, t]) => { const v = l[coluna(c)]; return [c, t === 'd' && v instanceof Date ? v.toISOString() : v ?? null]; })) as T;
}
/** JSON com chaves em ordem: o jsonb não guarda a ordem em que recebeu. */
function canonico(v: unknown): string {
  return JSON.stringify(v ?? null, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}
const igual = (t: Tipo, a: unknown, b: unknown) => (t === 'j' ? canonico(a) === canonico(b) : t === 'd' && a && b ? Date.parse(a as string) === Date.parse(b as string) : (a ?? null) === (b ?? null));

/**
 * `trabalho` deixa de fora a linha do tempo e os avisos do que já foi resolvido há mais de um dia.
 * `tela` traz os abertos e os últimos TETO_DA_TELA alertas, com a linha do tempo deles.
 */
export async function lerEstado(tx: Tx, recorte: 'tudo' | 'trabalho' | 'tela', agora = Date.now()): Promise<Estado> {
  const desde = new Date(agora - DIA);
  const vivos = tx`select id from oncall.alertas where estado <> 'resolvido' or atualizado_em > ${desde}`;
  const naTela = tx`select id from oncall.alertas where estado <> 'resolvido' or id in (select id from oncall.alertas order by criado_em desc limit ${TETO_DA_TELA})`;
  const filtro: Partial<Record<Colecao, unknown>> = recorte === 'tudo' ? {} : recorte === 'tela' ? {
    alertas: tx`where id in (${naTela})`, eventos: tx`where alerta_id in (${naTela})`, avisos: tx`where alerta_id in (${naTela})`, envios: tx`where alerta_id in (${naTela})`,
  } : {
    eventos: tx`where alerta_id in (${vivos})`,
    avisos: tx`where alerta_id in (${vivos}) or situacao in ('pendente', 'enviando') or criado_em > ${desde}`,
    envios: tx`where situacao = 'pendente' or criado_em > ${desde}`,
  };
  const [listas, contatos, [config], [pulso]] = await Promise.all([
    Promise.all(ORDEM.map((k) => tx<Linha[]>`select ${tx(Object.keys(MAPA[k]).map(coluna))} from ${tx(tabela(k))} ${(filtro[k] ?? tx``) as ReturnType<typeof tx>} order by seq`)),
    lerContatos(tx),
    tx<Linha[]>`select * from oncall.config`,
    tx<Linha[]>`select * from oncall.pulso`,
  ]);
  const e = Object.fromEntries(ORDEM.map((k, i) => [k, listas[i]!.map((l) => deLinha(l, MAPA[k]))])) as unknown as Estado;
  const porPessoa = Map.groupBy(contatos, (c) => c.pessoa_id);
  for (const p of e.pessoas) p.contatos = (porPessoa.get(p.id) ?? []).map(({ id, meio, valor, rotulo }) => ({ id, meio, valor, rotulo }));
  e.config = subirConfig(deLinha(config!, CONFIG));
  e.pulso = deLinha(pulso!, PULSO);
  return e;
}
type LinhaDeContato = Contato & { pessoa_id: string };
async function lerContatos(tx: Tx): Promise<LinhaDeContato[]> {
  const [r] = await tx<{ motor: boolean }[]>`select current_user <> 'oncall_pessoa' as motor`;
  // A RLS entrega os contatos que o ator pode ver; a função traz os outros, com máscara.
  return r!.motor
    ? tx<LinhaDeContato[]>`select pessoa_id, id, meio, valor, rotulo from oncall.contatos order by pessoa_id, posicao`
    : tx<LinhaDeContato[]>`select * from (select pessoa_id, id, posicao, meio, valor, rotulo from oncall.contatos union all select * from oncall.contatos_mascarados()) c order by pessoa_id, posicao`;
}

function subirConfig(l: Linha): Estado['config'] {
  const { feedsmAtivo: ativo, feedsmUrl: url, feedsmPrioridades: prioridades, feedsmTemCredencial: temCredencial, feedsmResolverJunto: resolverJunto, ...resto } = l;
  return { ...resto, feedsm: { ativo, url, prioridades, temCredencial, resolverJunto } } as Estado['config'];
}
function descerConfig({ feedsm: f, ...resto }: Estado['config']): Linha {
  return { id: 1, ...resto, feedsmAtivo: f.ativo, feedsmUrl: f.url, feedsmPrioridades: f.prioridades, feedsmTemCredencial: f.temCredencial, feedsmResolverJunto: f.resolverJunto };
}

const paraLinha = (o: Linha, cs: string[]) => Object.fromEntries(cs.map((c) => [coluna(c), o[c] ?? null]));

/** Insere em lote. O Postgres converte cada campo para o tipo da coluna. */
async function inserir(tx: Tx, t: string, linhas: Linha[], cs: string[]): Promise<void> {
  if (!linhas.length) return;
  const cols = cs.map(coluna);
  await tx`insert into ${tx(tabela(t))} (${tx(cols)}) select ${tx(cols)} from jsonb_populate_recordset(null::${tx(tabela(t))}, ${JSON.stringify(linhas.map((l) => paraLinha(l, cs)))}::text::jsonb)`;
}
/** Muda só as colunas dadas. Linha que a RLS escondeu vira erro, não silêncio. */
async function mudar(tx: Tx, t: string, linhas: Linha[], cs: string[], chave = ['id']): Promise<void> {
  const r = await tx`update ${tx(tabela(t))} as t set ${cs.map((c, i) => tx`${i ? tx`, ` : tx``}${tx(coluna(c))} = n.${tx(coluna(c))}`)}
    from jsonb_populate_recordset(null::${tx(tabela(t))}, ${JSON.stringify(linhas.map((l) => paraLinha(l, [...chave, ...cs])))}::text::jsonb) as n
    where ${chave.map((c, i) => tx`${i ? tx` and ` : tx``}t.${tx(coluna(c))} = n.${tx(coluna(c))}`)}`;
  if (r.count !== linhas.length) throw new AcessoNegado();
}

type Diferenca = { novos: Linha[]; mudancas: { cs: string[]; linhas: Linha[] }[]; idos: string[] };
function comparar(antes: Linha[], depois: Linha[], mapa: Record<string, Tipo>): Diferenca {
  const eram = new Map(antes.map((x) => [x.id as string, x]));
  const novos: Linha[] = [];
  const grupos = new Map<string, { cs: string[]; linhas: Linha[] }>();
  for (const x of depois) {
    const a = eram.get(x.id as string);
    if (!a) { novos.push(x); continue; }
    eram.delete(x.id as string);
    const cs = Object.entries(mapa).filter(([c, t]) => !igual(t, a[c], x[c])).map(([c]) => c);
    if (!cs.length) continue;
    const g = grupos.get(cs.join()) ?? { cs, linhas: [] };
    g.linhas.push(x);
    grupos.set(cs.join(), g);
  }
  return { novos, mudancas: [...grupos.values()], idos: [...eram.keys()] };
}

/** Grava a diferença entre dois estados. Fora disto, nada muda no banco. */
export async function gravarDiferenca(tx: Tx, antes: Estado, depois: Estado): Promise<void> {
  const dif = Object.fromEntries(ORDEM.map((k) => [k, comparar(antes[k] as unknown as Linha[], depois[k] as unknown as Linha[], MAPA[k])])) as Record<Colecao, Diferenca>;
  const saiu = new Set(dif.alertas.idos);
  for (const k of [...ORDEM].reverse()) {
    if (DO_ALERTA.has(k)) {
      // Histórico não se apaga sozinho: só junto com o alerta.
      const orfao = (antes[k] as { id: string; alertaId: string }[]).find((x) => dif[k].idos.includes(x.id) && !saiu.has(x.alertaId));
      if (orfao) throw new Error(`Tentativa de apagar histórico em ${k}`);
      continue;
    }
    // Apagar primeiro é seguro: o domínio recusa apagar o que ainda está em uso, e a chave estrangeira confere.
    if (dif[k].idos.length) {
      const r = await tx`delete from ${tx(tabela(k))} where id = any (${dif[k].idos}::text[])`;
      if (r.count !== dif[k].idos.length) throw new AcessoNegado();
    }
  }
  for (const k of ORDEM) {
    // Quem resolve vem antes de quem abre, para a chave do alerta aberto ficar livre.
    const resolve = (g: { linhas: Linha[] }) => Number(g.linhas.some((l) => l.estado !== 'resolvido'));
    const grupos = k === 'alertas' ? dif[k].mudancas.flatMap((g) => [true, false].map((r) => ({ cs: g.cs, linhas: g.linhas.filter((l) => (l.estado === 'resolvido') === r) })).filter((x) => x.linhas.length)).sort((a, b) => resolve(a) - resolve(b)) : dif[k].mudancas;
    for (const g of grupos) await mudar(tx, k, g.linhas, g.cs);
    await inserir(tx, k, dif[k].novos, Object.keys(MAPA[k]));
    if (k === 'pessoas') await gravarContatos(tx, antes.pessoas, depois.pessoas);
  }
  for (const [t, mapa, a, d] of [['config', CONFIG, descerConfig(antes.config), descerConfig(depois.config)], ['pulso', PULSO, { ...antes.pulso }, { id: 1, ...depois.pulso }]] as [string, Record<string, Tipo>, Linha, Linha][]) {
    const cs = Object.entries(mapa).filter(([c, tipo]) => !igual(tipo, a[c], d[c])).map(([c]) => c);
    if (cs.length) await mudar(tx, t, [d], cs);
  }
}

/** Troca a lista inteira da pessoa que mudou. Contato mascarado nunca chega aqui: ninguém o altera. */
async function gravarContatos(tx: Tx, antes: Pessoa[], depois: Pessoa[]): Promise<void> {
  const eram = new Map(antes.map((p) => [p.id, p.contatos]));
  const mudaram = depois.filter((p) => canonico(eram.get(p.id) ?? []) !== canonico(p.contatos));
  if (!mudaram.length) return;
  const esperados = mudaram.reduce((n, p) => n + (eram.get(p.id)?.length ?? 0), 0);
  const r = await tx`delete from oncall.contatos where pessoa_id = any (${mudaram.map((p) => p.id)}::text[])`;
  if (r.count !== esperados) throw new AcessoNegado();
  await inserir(tx, 'contatos', mudaram.flatMap((p) => p.contatos.map((c, posicao) => ({ ...c, pessoaId: p.id, posicao }))), ['pessoaId', 'id', 'posicao', 'meio', 'valor', 'rotulo']);
}
