/** O banco e `impedimento` precisam dar a mesma resposta, comando a comando e pessoa a pessoa. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ambiente, semear, tentar, type Pessoa } from './apoio';
import { impedimento, type Comando } from '@/lib/dominio/comandos';
import { DIA, HORA, iso, type Estado } from '@/lib/dominio/tipos';
import { encerrar } from '@/lib/dados/conexao';

const dono = ambiente('papeis');
const agora = Date.now();
let estado: Estado;
let atores: Record<string, Pessoa>;
let comandos: [string, Comando][];

beforeAll(async () => {
  ({ estado, atores } = await semear(dono, agora));
  const a = estado.alertas.find((x) => x.chave === 'dd:checkout')!;
  const atendido = estado.alertas.find((x) => x.chave === 'cw:conexoes')!;
  const filho = estado.alertas.find((x) => x.principalId === atendido.id && x.estado !== 'resolvido')!;
  const vpn = estado.alertas.find((x) => x.chave === 'z:vpn')!;
  const sala = estado.salas.find((x) => x.estado === 'aberta')!;
  const de = <T extends { id: string }>(l: T[], id: string) => structuredClone(l.find((x) => x.id === id)!);
  const perfil = (id: string) => { const { contatos, regrasAlta, regrasBaixa, silencio } = de(estado.pessoas, id); return { contatos: contatos.map((c, i) => (i ? c : { ...c, valor: '+5511911112222' })), regrasAlta, regrasBaixa, silencio, fuso: 'America/Recife' }; };
  // O esquema do comando descarta os campos que não são do formulário.
  const novaEscala = (equipeId: string) => ({ ...de(estado.escalas, 'e-redes'), id: 'e-nova', nome: 'Escala nova', equipeId });
  const origem = de(estado.origens, 'o-zabbix');
  const canal = de(estado.canais, 'n-slack');
  const pessoa = (id: string) => { const { nome, email, papel, fuso, ativa } = de(estado.pessoas, id); return { id, nome, email, papel, fuso, ativa }; };
  comandos = ([
    { tipo: 'alerta.criar', titulo: 'Site fora do ar', descricao: '', servicoId: 'v-checkout', equipeId: null, prioridade: 'P1' },
    { tipo: 'alerta.assumir', ids: [a.id] }, { tipo: 'alerta.assumir', ids: [atendido.id] }, { tipo: 'alerta.resolver', ids: [atendido.id], nota: 'Feito' }, { tipo: 'alerta.adiar', ids: [a.id], minutos: 60 },
    { tipo: 'alerta.escalar', id: vpn.id }, { tipo: 'alerta.chamar', id: a.id, pessoaId: 'p-debora' }, { tipo: 'alerta.prioridade', id: a.id, prioridade: 'P3' }, { tipo: 'alerta.anotar', id: a.id, texto: 'Vendo' },
    { tipo: 'alerta.reabrir', id: atendido.id }, { tipo: 'alerta.separar', id: filho.id }, { tipo: 'alerta.incidente', id: vpn.id },
    { tipo: 'sala.abrir', titulo: 'Checkout', link: '', alertaIds: [a.id] }, { tipo: 'sala.editar', id: sala.id, titulo: 'Outro nome', link: '', comandanteId: 'p-lucas' }, { tipo: 'sala.anotar', id: sala.id, texto: 'Nota' },
    { tipo: 'sala.vincular', id: sala.id, alertaId: a.id, dentro: true }, { tipo: 'sala.situacao', id: sala.id, aberta: false }, { tipo: 'sala.posIncidente', id: sala.id, resumo: 'R', causa: 'C', acoes: [] },
    ...['e-plataforma', 'e-dados', 'e-redes'].map((escalaId) => ({ tipo: 'plantao.assumir' as const, escalaId, horas: 2 })),
    ...['p-debora', 'p-mariana', 'p-lucas', 'p-carla'].map((pessoaId) => ({ tipo: 'substituicao.criar' as const, escalaId: 'e-dados', pessoaId, de: iso(agora + DIA), ate: iso(agora + DIA + HORA), motivo: '' })),
    { tipo: 'substituicao.excluir', id: 's-1' },
    ...['p-lucas', 'p-carla', 'p-rafael'].map((pessoaId) => ({ tipo: 'perfil.salvar' as const, pessoaId, dados: perfil(pessoaId) })),
    { tipo: 'regra.mover', id: 'r-vpn', para: 'cima' }, { tipo: 'silencio.geral', minutos: 30, motivo: 'Teste' }, { tipo: 'config.salvar', dados: { ...estado.config, retencaoDias: 90 } },
    { tipo: 'equipe.salvar', dados: { ...de(estado.equipes, 'q-dados'), descricao: 'Outra' } }, { tipo: 'equipe.salvar', dados: { ...de(estado.equipes, 'q-redes'), membros: [{ pessoaId: 'p-tiago', papel: 'responsavel' }] } },
    { tipo: 'equipe.salvar', dados: { ...de(estado.equipes, 'q-redes'), id: 'q-nova', nome: 'Equipe nova' } },
    { tipo: 'escala.salvar', dados: { ...de(estado.escalas, 'e-redes'), nome: 'Outro nome' } }, { tipo: 'escala.salvar', dados: { ...de(estado.escalas, 'e-redes'), equipeId: 'q-dados' } }, { tipo: 'escala.salvar', dados: novaEscala('q-redes') },
    { tipo: 'politica.salvar', dados: { ...de(estado.politicas, 'k-dados'), repeticoes: 3 } }, { tipo: 'servico.salvar', dados: { ...de(estado.servicos, 'v-vpn'), descricao: 'Outra' } },
    { tipo: 'regra.salvar', dados: { ...de(estado.regras, 'r-vpn'), ativa: false } }, { tipo: 'origem.salvar', dados: { ...origem, nome: 'Zabbix novo' } }, { tipo: 'origem.salvar', dados: { ...origem, id: 'o-nova', nome: 'Outra origem' } },
    { tipo: 'canal.salvar', dados: { ...canal, ativo: false } }, { tipo: 'canal.salvar', dados: { ...canal, id: 'n-novo', nome: 'Outro canal' } },
    { tipo: 'pessoa.salvar', dados: { ...pessoa('p-lucas'), papel: 'administrador' } }, { tipo: 'pessoa.salvar', dados: { ...pessoa('p-carla'), papel: 'administrador' } }, { tipo: 'pessoa.salvar', dados: { ...pessoa('p-carla'), id: 'p-nova', email: 'nova@aurora.example' } }, // scan-secrets:allow
    { tipo: 'excluir', colecao: 'regra', id: 'r-vpn' }, { tipo: 'excluir', colecao: 'origem', id: 'o-zabbix' },
  ] satisfies Comando[]).map((c, i) => [`${i} ${c.tipo}`, c] as [string, Comando]);
}, 30_000);
afterAll(async () => { await encerrar(); await dono.end(); });

describe('o banco responde como o domínio', () => {
  // Administrador, gestoras, responsáveis de duas equipes e observadora.
  it.each(['p-rafael', 'p-debora', 'p-tiago', 'p-mariana', 'p-lucas', 'p-carla'])('%s', async (id) => {
    const diferentes: string[] = [];
    let negados = 0;
    for (const [nome, c] of comandos) {
      const nao = impedimento(estado, id, c);
      // Quando o domínio nega, o teste passa por cima dele: só a RLS está na frente.
      const r = await tentar(atores[id]!, c, nao !== null);
      if (nao) negados++;
      // Estado que o próprio domínio recusa (já está de plantão, por exemplo) não mede permissão.
      if (r.startsWith('Error: domínio: Você já está de plantão')) continue;
      if (r !== (nao ? 'negado' : 'gravou')) diferentes.push(`${nome}: domínio ${nao ? 'nega' : 'deixa'}, banco ${r}`);
    }
    expect(diferentes).toEqual([]);
    expect(negados > 0).toBe(id !== 'p-rafael');
  }, 60_000);

  it('gestora exclui a escala da própria equipe, e a de outra não', async () => {
    await dono`update oncall.politicas set passos = '[{"esperaMin": 0, "alvos": [{"tipo": "pessoa", "id": "p-rafael"}]}]'`;
    const c = (id: string): Comando => ({ tipo: 'excluir', colecao: 'escala', id });
    expect(await tentar(atores['p-debora']!, c('e-dados'))).toBe('gravou');
    expect(await tentar(atores['p-debora']!, c('e-redes'), true)).toBe('negado');
    expect(await tentar(atores['p-mariana']!, c('e-dados'), true)).toBe('negado');
  });
});
