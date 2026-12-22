'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LinhaDoPlantao } from '@/components/linha-do-plantao';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { BotaoExcluir, ErroGeral, SoLeitura, naPosicao, semPosicao } from '@/components/plantao-comum';
import { Avatar, Botao, BotaoIcone, Cabecalho, Dialogo, EstadoDoAlertaEtiqueta, Etiqueta, Icone, Migalhas, PrioridadeEtiqueta, Selecao, Texto, Vazio } from '@/components/ui';
import { plantaoEm } from '@/lib/dominio/escalas';
import { aberto, peso, type Equipe, type PapelNaEquipe } from '@/lib/dominio/tipos';
import { haQuanto } from '@/lib/formatos';

export function TelaDaEquipe({ id }: { id: string }) {
  const { estado, agora, motivo } = usePlantao();
  const [editar, setEditar] = useState(false);
  const q = estado.equipes.find((x) => x.id === id);
  if (!q) return <Vazio pagina icone="busca" titulo="Esta equipe não existe"><Link href="/equipes">Voltar para as equipes</Link></Vazio>;
  const escalas = estado.escalas.filter((e) => e.equipeId === id);
  const servicos = estado.servicos.filter((s) => s.equipeId === id);
  const alertas = estado.alertas.filter((a) => a.equipeId === id && aberto(a) && !a.principalId).sort((a, b) => peso(a.prioridade) - peso(b.prioridade));
  const deles = new Set(escalas.map((e) => plantaoEm(e, estado.substituicoes, agora)?.pessoaId));
  const politica = estado.politicas.find((p) => p.id === q.politicaId) ?? estado.politicas.find((p) => p.id === estado.config.politicaPadraoId);
  const nao = motivo({ tipo: 'equipe.salvar', dados: q });
  return (
    <>
      <Migalhas itens={[['/equipes', 'Equipes']]} atual={q.nome} />
      <Cabecalho titulo={q.nome} sub={q.descricao}>{!nao && <Botao icone="editar" onClick={() => setEditar(true)}>Editar</Botao>}<BotaoExcluir colecao="equipe" id={id} nome={q.nome} voltar="/equipes" /></Cabecalho>
      <SoLeitura motivo={nao} />
      <section className="cartao" aria-labelledby="plantao"><header><h2 id="plantao" className="t-titulo-4">Plantão nos próximos 7 dias</h2><Link href="/escalas">Ver escalas</Link></header>
        {escalas.length ? <div className="corpo"><LinhaDoPlantao escalas={escalas} dias={7} /></div> : <p className="corpo sec">Esta equipe não tem escala.</p>}
      </section>
      <div className="duas">
        <div className="pilha">
          <section className="cartao" aria-labelledby="membros"><header><h2 id="membros" className="t-titulo-4">Pessoas</h2></header>
            {q.membros.length === 0 ? <p className="corpo sec">Ninguém nesta equipe.</p> : <ul className="lista">{q.membros.map((m) => {
              const p = estado.pessoas.find((x) => x.id === m.pessoaId);
              return p && <li key={p.id} className="linha quebravel"><Avatar nome={p.nome} /><div className="cresce"><p className="t-corpo-m-forte">{p.nome}</p><p className="t-legenda sec">{m.papel === 'gestor' ? 'Gestor' : 'Responsável'}</p></div>
                {deles.has(p.id) && <Etiqueta tom="informacao" icone="sino">De plantão</Etiqueta>}{p.contatos.length === 0 && <Etiqueta tom="critico" icone="erro">Sem contato</Etiqueta>}{!p.ativa && <Etiqueta tom="neutro" icone="pausa">Inativa</Etiqueta>}</li>;
            })}</ul>}
          </section>
          <section className="cartao" aria-labelledby="abertos"><header><h2 id="abertos" className="t-titulo-4">Alertas abertos</h2><Link href={`/alertas?equipe=${encodeURIComponent(id)}`}>Ver na lista</Link></header>
            {alertas.length === 0 ? <p className="corpo sec">Nenhum alerta aberto.</p> : <ul className="lista">{alertas.slice(0, 6).map((a) => <li key={a.id} className="linha quebravel"><PrioridadeEtiqueta p={a.prioridade} curta /><div className="cresce"><Link href={`/alertas/${a.numero}`} className="titulo-link">{a.titulo}</Link><p className="t-legenda sec">{haQuanto(a.criadoEm, agora)}</p></div><EstadoDoAlertaEtiqueta alerta={a} /></li>)}</ul>}
          </section>
        </div>
        <aside className="cartao corpo" aria-label="Resumo"><dl className="pilha">
          <div><dt className="t-legenda sec">Escalonamento</dt><dd>{politica ? <Link href="/escalonamento">{politica.nome}</Link> : 'Nenhum. Os alertas não avisam ninguém.'}{politica && !q.politicaId && <span className="sec"> (padrão)</span>}</dd></div>
          <div><dt className="t-legenda sec">Grupo no FeedSM</dt><dd>{q.grupoFeedsm || 'Não informado'}</dd></div>
          <div><dt className="t-legenda sec">Escalas</dt><dd className="pilha-p">{escalas.length ? escalas.map((e) => <Link key={e.id} href={`/escalas/${e.id}`}>{e.nome}</Link>) : 'Nenhuma'}</dd></div>
          <div><dt className="t-legenda sec">Serviços</dt><dd>{servicos.length ? servicos.map((s) => s.nome).join(', ') : 'Nenhum'}</dd></div>
        </dl></aside>
      </div>
      {editar && <EditarEquipe equipe={q} aoFechar={() => setEditar(false)} />}
    </>
  );
}

export function EditarEquipe({ equipe, aoFechar }: { equipe?: Equipe; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const router = useRouter();
  const [inicial] = useState<Equipe>(() => equipe ?? { id: novoId(), nome: '', descricao: '', politicaId: null, grupoFeedsm: '', membros: [] });
  const f = useRascunho(inicial);
  const nome = (x: string) => estado.pessoas.find((p) => p.id === x)?.nome ?? 'Pessoa excluída';
  const livres = estado.pessoas.filter((p) => p.ativa && !f.r.membros.some((m) => m.pessoaId === p.id));
  return (
    <Dialogo largo titulo={equipe ? `Editar ${equipe.nome}` : 'Nova equipe'} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'equipe.salvar', dados: f.r }, 'Equipe salva.').then((r) => { if (r.ok) { aoFechar(); if (!equipe) router.push(`/equipes/${f.r.id}`); } }); }}>
        <div className="grade-campos">
          <Texto rotulo="Nome da equipe" value={f.r.nome} onValor={(v) => f.mudar({ nome: v })} erro={f.erros.nome} maxLength={80} autoFocus />
          <Texto rotulo="Do que cuida" value={f.r.descricao} onValor={(v) => f.mudar({ descricao: v })} erro={f.erros.descricao} maxLength={200} />
          <Selecao rotulo="Escalonamento" vazio="Usar a política padrão" opcoes={estado.politicas.map((p) => [p.id, p.nome])} value={f.r.politicaId ?? ''} onValor={(v) => f.mudar({ politicaId: v || null })} ajuda="Vale quando o serviço não tem política própria." />
          <Texto rotulo="Grupo no FeedSM" value={f.r.grupoFeedsm} onValor={(v) => f.mudar({ grupoFeedsm: v })} erro={f.erros.grupoFeedsm} maxLength={120} ajuda="O mesmo nome do grupo que recebe o incidente." />
        </div>
        <fieldset className="grupo-campos pilha-p"><legend>Pessoas</legend>
          {f.r.membros.length === 0 && <p className="sec">Escolha quem faz parte.</p>}
          <ul className="pilha-p">{f.r.membros.map((m, i) => <li key={m.pessoaId} className="linha quebravel"><Avatar nome={nome(m.pessoaId)} pequeno /><span className="cresce">{nome(m.pessoaId)}</span>
            <span className="controle-com-icone"><select className="controle !w-auto pr-9" aria-label={`Papel de ${nome(m.pessoaId)}`} value={m.papel} onChange={(e) => f.mudar({ membros: naPosicao(f.r.membros, i, { papel: e.target.value as PapelNaEquipe }) })}><option value="responsavel">Responsável</option><option value="gestor">Gestor</option></select><Icone nome="seta-baixo" tamanho={16} /></span>
            <BotaoIcone icone="fechar" rotulo={`Tirar ${nome(m.pessoaId)}`} onClick={() => f.mudar({ membros: semPosicao(f.r.membros, i) })} /></li>)}</ul>
          <Selecao rotulo="Acrescentar pessoa" vazio="Escolha" opcoes={livres.map((p) => [p.id, p.nome])} value="" onValor={(v) => { if (v) f.mudar({ membros: [...f.r.membros, { pessoaId: v, papel: 'responsavel' }] }); }} ajuda="Gestor muda a equipe, a escala e as substituições." />
        </fieldset>
        <ErroGeral erros={f.erros} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar equipe</Botao></div>
      </form>
    </Dialogo>
  );
}
