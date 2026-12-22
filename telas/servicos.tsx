'use client';
import Link from 'next/link';
import { useState } from 'react';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { Abas, Area, Botao, BotaoIcone, Cabecalho, Dialogo, Etiqueta, Icone, Marcar, Menu, PrioridadeEtiqueta, Selecao, Texto, Vazio } from '@/components/ui';
import { aberto, HORA, iso, type Prioridade, type Servico } from '@/lib/dominio/tipos';
import { plural, quando } from '@/lib/formatos';
import { doCampo, ErroGeral, Excluir, paraCampo, useNaUrl } from './comum-b';
import { OPCOES_DE_PRIORIDADE } from './novo-alerta';
import { Regras } from './regras';

export function Servicos() {
  const { estado, eu, agora, pode } = usePlantao();
  const { ler, ir } = useNaUrl();
  const ver = ler('ver') || 'servicos';
  const [editar, setEditar] = useState<Servico | null>(null);
  const [excluir, setExcluir] = useState<Servico | null>(null);
  const [manutencao, setManutencao] = useState<Servico | null>(null);
  const modelo: Servico = { id: '', nome: '', descricao: '', equipeId: estado.equipes[0]?.id ?? '', politicaId: null, prioridadePadrao: 'P3', correlacionar: true, manutencoes: [], servicoFeedsm: '' };
  const mexe = pode({ tipo: 'servico.salvar', dados: modelo });
  return (
    <>
      <Cabecalho titulo="Serviços e rotas" sub="O serviço diz de quem é o problema. As regras decidem o que fazer com cada alerta que chega.">
        {ver === 'servicos' && mexe && <Botao tipo="primario" icone="novo" onClick={() => setEditar({ ...modelo, id: novoId() })}>Novo serviço</Botao>}
      </Cabecalho>
      <Abas rotulo="Serviços e rotas" atual={ver} onAba={(v) => ir({ ver: v === 'servicos' ? '' : v }, true)} abas={[['servicos', 'Serviços', estado.servicos.length], ['regras', 'Regras', estado.regras.length]]}>
      {ver === 'regras' ? <Regras /> : (
        <section className="cartao" aria-label="Lista de serviços">
          {estado.servicos.length === 0 ? <Vazio icone="rota" titulo="Nenhum serviço ainda"><p className="sec">Cadastre o que sua empresa opera, como Checkout ou Banco de dados, e diga qual equipe responde.</p></Vazio> : (
            <div className="tabela-caixa"><table className="tabela responsiva">
              <thead><tr><th>Serviço</th><th>Situação</th><th>Equipe</th><th>Escalonamento</th><th>Prioridade padrão</th>{mexe && <th><span className="visualmente-oculto">Ações</span></th>}</tr></thead>
              <tbody>{estado.servicos.map((s) => {
                const n = estado.alertas.filter((a) => a.servicoId === s.id && aberto(a)).length;
                const parada = s.manutencoes.find((m) => Date.parse(m.de) <= agora && agora < Date.parse(m.ate));
                const proxima = s.manutencoes.filter((m) => Date.parse(m.de) > agora).sort((a, b) => a.de.localeCompare(b.de))[0];
                const equipe = estado.equipes.find((q) => q.id === s.equipeId);
                const politica = estado.politicas.find((p) => p.id === (s.politicaId ?? equipe?.politicaId ?? estado.config.politicaPadraoId));
                return (
                  <tr key={s.id} className="max-md:relative">
                    <td className="max-md:!pr-12"><div><strong className="t-corpo-m-forte">{s.nome}</strong><p className="t-legenda sec">{s.descricao}</p></div></td>
                    <td><div className="pilha-p">{parada ? <Etiqueta tom="neutro" icone="sino-off">Manutenção até {quando(parada.ate, agora, eu.fuso)}</Etiqueta> : n ? <Link href={`/alertas?servico=${s.id}`}>{plural(n, 'alerta aberto', 'alertas abertos')}</Link> : <Etiqueta tom="sucesso" icone="ok">Sem alertas</Etiqueta>}{proxima && <span className="t-legenda sec">Manutenção {quando(proxima.de, agora, eu.fuso)}</span>}</div></td>
                    <td data-r="Equipe">{equipe?.nome}</td>
                    <td data-r="Escalonamento"><span>{politica?.nome ?? <span className="erro-campo">Nenhum</span>}{!s.politicaId && politica && <span className="t-legenda sec block">{equipe?.politicaId ? 'Vem da equipe' : 'Padrão geral'}</span>}</span></td>
                    <td data-r="Prioridade padrão"><PrioridadeEtiqueta p={s.prioridadePadrao} /></td>
                    {mexe && <td className="max-md:absolute max-md:top-2 max-md:right-2"><Menu rotulo={`Ações de ${s.nome}`}>{(f) => <>
                      <button type="button" onClick={() => { f(); setEditar(s); }}><Icone nome="editar" />Editar</button>
                      <button type="button" onClick={() => { f(); setManutencao(s); }}><Icone nome="sino-off" />Manutenções</button>
                      <button type="button" onClick={() => { f(); setExcluir(s); }}><Icone nome="lixo" />Excluir</button></>}</Menu></td>}
                  </tr>);
              })}</tbody>
            </table></div>)}
        </section>)}
      </Abas>
      {editar && <EditarServico servico={editar} aoFechar={() => setEditar(null)} />}
      {manutencao && <Manutencoes servico={manutencao} aoFechar={() => setManutencao(null)} />}
      {excluir && <Excluir colecao="servico" id={excluir.id} nome={excluir.nome} efeito="Os alertas antigos continuam no histórico, sem serviço." aoFechar={() => setExcluir(null)} />}
    </>
  );
}

function EditarServico({ servico, aoFechar }: { servico: Servico; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const f = useRascunho(servico);
  const novo = !estado.servicos.some((s) => s.id === servico.id);
  const equipe = estado.equipes.find((q) => q.id === f.r.equipeId);
  const herdada = estado.politicas.find((p) => p.id === (equipe?.politicaId ?? estado.config.politicaPadraoId));
  return (
    <Dialogo titulo={novo ? 'Novo serviço' : `Editar ${servico.nome}`} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'servico.salvar', dados: f.r }, 'Serviço salvo.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <ErroGeral erros={f.erros} />
        <Texto rotulo="Nome" ajuda="Se a ferramenta mandar este mesmo nome, o alerta já chega ligado ao serviço." value={f.r.nome} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} autoFocus />
        <Area rotulo="Descrição (opcional)" rows={2} value={f.r.descricao} onValor={(descricao) => f.mudar({ descricao })} erro={f.erros.descricao} />
        <div className="grade-campos">
          <Selecao rotulo="Equipe responsável" vazio="Escolha" opcoes={estado.equipes.map((q) => [q.id, q.nome])} value={f.r.equipeId} onValor={(equipeId) => f.mudar({ equipeId })} erro={f.erros.equipeId ? 'Escolha a equipe.' : undefined} />
          <Selecao rotulo="Escalonamento" vazio={herdada ? `O da equipe (${herdada.nome})` : 'O da equipe'} opcoes={estado.politicas.map((p) => [p.id, p.nome])} value={f.r.politicaId ?? ''} onValor={(v) => f.mudar({ politicaId: v || null })} />
          <Selecao rotulo="Prioridade padrão" opcoes={OPCOES_DE_PRIORIDADE} value={f.r.prioridadePadrao} onValor={(p) => f.mudar({ prioridadePadrao: p as Prioridade })} ajuda="Vale para alerta aberto à mão e quando a ferramenta não diz a gravidade." />
          <Texto rotulo="Nome no FeedSM (opcional)" placeholder={f.r.nome} value={f.r.servicoFeedsm} onValor={(servicoFeedsm) => f.mudar({ servicoFeedsm })} erro={f.erros.servicoFeedsm} ajuda="Só se for diferente daqui." />
        </div>
        <Marcar rotulo="Juntar alertas próximos" ajuda={`Alertas deste serviço em até ${estado.config.correlacaoMin} min entram no primeiro, sem avisar de novo.`} marcado={f.r.correlacionar} onValor={(correlacionar) => f.mudar({ correlacionar })} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}

function Manutencoes({ servico, aoFechar }: { servico: Servico; aoFechar: () => void }) {
  const { eu, agora } = usePlantao();
  const f = useRascunho({ ...servico, manutencoes: servico.manutencoes.filter((m) => Date.parse(m.ate) > agora) });
  const l = f.r.manutencoes;
  const mudar = (i: number, p: Partial<Servico['manutencoes'][number]>) => f.mudar({ manutencoes: l.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  const nova = () => { const de = Math.ceil(agora / (15 * 60_000)) * 15 * 60_000; f.mudar({ manutencoes: [...l, { id: novoId(), de: iso(de), ate: iso(de + 2 * HORA), motivo: '' }] }); };
  return (
    <Dialogo titulo={`Manutenções de ${servico.nome}`} aoFechar={aoFechar} largo>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'servico.salvar', dados: f.r }, 'Manutenções salvas.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <ErroGeral erros={f.erros} />
        <p className="sec">Durante a janela, os alertas entram na lista e ninguém é avisado. Horários no fuso {eu.fuso}.</p>
        {l.map((m, i) => (
          <fieldset key={m.id} className="grupo-campos"><legend>Janela {i + 1}</legend>
            <div className="grade-campos">
              <Texto rotulo="Começa" type="datetime-local" value={m.de && paraCampo(m.de, eu.fuso)} onValor={(v) => mudar(i, { de: doCampo(v, eu.fuso) })} erro={f.erros[`manutencoes.${i}.de`]} />
              <Texto rotulo="Termina" type="datetime-local" value={m.ate && paraCampo(m.ate, eu.fuso)} onValor={(v) => mudar(i, { ate: doCampo(v, eu.fuso) })} erro={f.erros[`manutencoes.${i}.ate`]} />
              <div className="largo flex items-end gap-3"><Texto classe="flex-1" rotulo="Motivo" value={m.motivo} onValor={(motivo) => mudar(i, { motivo })} erro={f.erros[`manutencoes.${i}.motivo`]} />
              <BotaoIcone icone="lixo" rotulo={`Tirar a janela ${i + 1}`} onClick={() => f.mudar({ manutencoes: l.filter((x) => x.id !== m.id) })} /></div>
            </div>
          </fieldset>))}
        {l.length === 0 && <p>Nenhuma manutenção marcada.</p>}
        <div><Botao icone="novo" onClick={nova}>Marcar manutenção</Botao></div>
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}
