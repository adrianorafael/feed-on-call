'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { LinhaDoPlantao } from '@/components/linha-do-plantao';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { BotaoExcluir, ErroGeral, SoLeitura, buracos, doCampo, fusos, juntar, mover, naPosicao, paraCampo, semPosicao } from '@/components/plantao-comum';
import { Avatar, Botao, BotaoIcone, Cabecalho, Dialogo, Etiqueta, Faixa, Migalhas, Selecao, Texto, Vazio } from '@/components/ui';
import { ESQUEMAS } from '@/lib/dominio/comandos';
import { agoraEDepois } from '@/lib/dominio/escalas';
import { dataDe, local } from '@/lib/dominio/tempo';
import { DIA, HORA, type Camada, type Escala, type Restricao } from '@/lib/dominio/tipos';
import { NOMES_DOS_DIAS, dataHora, diaCurto, plural, quando } from '@/lib/formatos';
import { AssumirPlantao } from './agora';

const DIAS = NOMES_DOS_DIAS.map((d) => d.slice(0, 3));
export function rotacaoEmTexto(c: Camada): string {
  if (c.rotacao === 'horas') return `Troca a cada ${plural(c.cada, 'hora', 'horas')}, a partir das ${c.trocaHora}`;
  if (c.rotacao === 'diaria') return `Troca ${c.cada === 1 ? 'todo dia' : `a cada ${c.cada} dias`} às ${c.trocaHora}`;
  return `Troca ${c.cada === 1 ? 'toda semana' : `a cada ${c.cada} semanas`}, ${NOMES_DOS_DIAS[c.trocaDia]} às ${c.trocaHora}`;
}
function restricaoEmTexto(r: Restricao): string {
  const d = [...r.dias].sort();
  const dias = d.length === 7 ? 'todos os dias' : d.join() === '1,2,3,4,5' ? 'segunda a sexta' : juntar(d.map((x) => DIAS[x]!));
  return `${dias}, ${r.de === r.ate ? 'o dia todo' : `${r.de} às ${r.ate}`}`;
}

export function TelaDaEscala({ id }: { id: string }) {
  const { estado, eu, agora, executar, pode, motivo } = usePlantao();
  const [salto, setSalto] = useState(0);
  const [editar, setEditar] = useState(false);
  const [assumir, setAssumir] = useState(false);
  const [troca, setTroca] = useState<{ de: number; ate: number } | null>(null);
  const e = estado.escalas.find((x) => x.id === id);
  if (!e) return <Vazio pagina icone="busca" titulo="Esta escala não existe"><Link href="/escalas">Voltar para as escalas</Link></Vazio>;
  const equipe = estado.equipes.find((q) => q.id === e.equipeId);
  const { atual, proximo } = agoraEDepois(e, estado.substituicoes, agora);
  const nome = (x?: string) => estado.pessoas.find((p) => p.id === x)?.nome ?? '';
  const vazios = buracos(e, estado.substituicoes, agora);
  const subs = estado.substituicoes.filter((s) => s.escalaId === id && Date.parse(s.ate) > agora).sort((a, b) => a.de.localeCompare(b.de));
  const mudar = motivo({ tipo: 'escala.salvar', dados: e });
  const trocar = pode({ tipo: 'substituicao.criar', escalaId: id, pessoaId: eu.id, de: '', ate: '', motivo: '' });
  const inicio = agora + salto * 14 * DIA;
  const quem = nome(atual?.plantao?.pessoaId);
  return (
    <>
      <Migalhas itens={[['/escalas', 'Escalas']]} atual={e.nome} />
      <Cabecalho titulo={e.nome} sub={<>{equipe && <Link href={`/equipes/${equipe.id}`}>{equipe.nome}</Link>}. {quem ? `${quem} está de plantão até ${quando(atual!.ate, agora, eu.fuso)}` : 'Ninguém está de plantão agora'}{proximo ? `. Depois, ${nome(proximo.plantao!.pessoaId)}, ${quando(proximo.de, agora, eu.fuso)}` : ''}.</>}>
        {trocar && <Botao tipo="primario" icone="chamar" onClick={() => setTroca({ de: Math.ceil(agora / HORA) * HORA, ate: Math.ceil(agora / HORA) * HORA + 12 * HORA })}>Pôr substituto</Botao>}
        {atual?.plantao?.pessoaId !== eu.id && pode({ tipo: 'plantao.assumir', escalaId: id, horas: 4 }) && <Botao icone="assumir" onClick={() => setAssumir(true)}>Assumir agora</Botao>}
        {!mudar && <Botao icone="editar" onClick={() => setEditar(true)}>Editar</Botao>}
        <BotaoExcluir colecao="escala" id={id} nome={e.nome} voltar="/escalas" />
      </Cabecalho>
      <SoLeitura motivo={mudar} />
      <section className="cartao" aria-labelledby="linha">
        <header><h2 id="linha" className="t-titulo-4">{salto === 0 ? 'Próximos 14 dias' : `${diaCurto(inicio, eu.fuso)} a ${diaCurto(inicio + 13 * DIA, eu.fuso)}`}</h2>
          <div className="acoes"><Botao tipo="terciario" disabled={salto === 0} onClick={() => setSalto(0)}>Hoje</Botao><Botao onClick={() => setSalto((x) => x - 1)}>Anteriores</Botao><Botao onClick={() => setSalto((x) => x + 1)}>Seguintes</Botao></div></header>
        <div className="corpo"><LinhaDoPlantao escalas={[e]} dias={14} de={inicio} semNome /></div>
      </section>
      <div className="duas">
        <section className="cartao" aria-labelledby="camadas">
          <header><h2 id="camadas" className="t-titulo-4">Camadas</h2>{e.camadas.length > 1 && <span className="t-legenda sec">Quando duas valem ao mesmo tempo, a de cima responde.</span>}</header>
          <ul className="lista">{e.camadas.map((_, n) => e.camadas[e.camadas.length - 1 - n]!).map((c) => (
            <li key={c.id} className="pilha-p">
              <div><p className="t-corpo-m-forte">{c.nome}</p><p className="t-legenda sec">{rotacaoEmTexto(c)}. {c.restricoes.length ? `Vale ${juntar(c.restricoes.map(restricaoEmTexto))}.` : 'Vale o tempo todo.'}</p></div>
              {c.participantes.length ? <ol className="fila flex-wrap gap-4">{c.participantes.map((p, i) => <li key={`${p}${i}`} className="fila"><Avatar nome={nome(p)} pequeno />{nome(p)}</li>)}</ol> : <p className="sec">Ninguém nesta camada.</p>}
            </li>))}</ul>
        </section>
        <aside className="pilha">
          <section className="cartao" aria-labelledby="subs"><header><h2 id="subs" className="t-titulo-4">Substituições</h2></header>
            {subs.length === 0 ? <p className="corpo sec">Nenhuma troca marcada.</p> : <ul className="lista">{subs.map((s) => (
              <li key={s.id} className="pilha-p"><div className="linha items-start"><Avatar nome={nome(s.pessoaId)} pequeno /><div className="cresce"><p className="t-corpo-m-forte">{nome(s.pessoaId)}</p><p className="t-legenda sec">{dataHora(s.de, eu.fuso)} até {dataHora(s.ate, eu.fuso)}{s.motivo && `. ${s.motivo}`}</p></div>
                {pode({ tipo: 'substituicao.excluir', id: s.id }) && <Botao tipo="terciario" onClick={() => void executar({ tipo: 'substituicao.excluir', id: s.id }, 'Substituição desfeita.')}>Desfazer</Botao>}</div></li>))}</ul>}
          </section>
          <section className="cartao" aria-labelledby="buracos"><header><h2 id="buracos" className="t-titulo-4">Sem ninguém</h2>{vazios.length > 0 && <Etiqueta tom="alerta" icone="atencao">{vazios.length}</Etiqueta>}</header>
            {vazios.length === 0 ? <p className="corpo sec">Os próximos 14 dias estão cobertos.</p> : <ul className="lista">{vazios.slice(0, 5).map((v) => (
              <li key={v.de} className="linha"><p className="cresce t-legenda">{dataHora(v.de, eu.fuso)}<br /><span className="sec">até {dataHora(v.ate, eu.fuso)}</span></p>{trocar && <Botao tipo="terciario" onClick={() => setTroca({ de: v.de, ate: v.ate })}>Cobrir</Botao>}</li>))}
              {vazios.length > 5 && <li className="t-legenda sec">E mais {vazios.length - 5} nos próximos 14 dias.</li>}</ul>}
          </section>
        </aside>
      </div>
      {editar && <EditarEscala escala={e} aoFechar={() => setEditar(false)} />}
      {assumir && <AssumirPlantao escala={e} aoFechar={() => setAssumir(false)} />}
      {troca && <Substituir escala={e} {...troca} aoFechar={() => setTroca(null)} />}
    </>
  );
}

export function Substituir({ escala, de, ate, aoFechar }: { escala: Escala; de: number; ate: number; aoFechar: () => void }) {
  const { estado, eu, pode } = usePlantao();
  const f = useRascunho({ pessoaId: '', de: paraCampo(de, eu.fuso), ate: paraCampo(ate, eu.fuso), motivo: '' });
  const membros = estado.equipes.find((q) => q.id === escala.equipeId)?.membros.map((m) => m.pessoaId) ?? [];
  const pessoas = estado.pessoas.filter((p) => p.ativa && p.papel !== 'observador' && pode({ tipo: 'substituicao.criar', escalaId: escala.id, pessoaId: p.id, de: '', ate: '', motivo: '' }))
    .sort((a, b) => Number(membros.includes(b.id)) - Number(membros.includes(a.id)) || a.nome.localeCompare(b.nome));
  const quem = pessoas.find((p) => p.id === f.r.pessoaId);
  return (
    <Dialogo titulo={`Pôr substituto no ${escala.nome}`} aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'substituicao.criar', escalaId: escala.id, pessoaId: f.r.pessoaId, de: doCampo(f.r.de, eu.fuso), ate: doCampo(f.r.ate, eu.fuso), motivo: f.r.motivo }, 'Substituição marcada.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <Selecao rotulo="Quem fica de plantão" vazio="Escolha" opcoes={pessoas.map((p) => [p.id, membros.includes(p.id) ? p.nome : `${p.nome} (outra equipe)`])} value={f.r.pessoaId} onValor={(pessoaId) => f.mudar({ pessoaId })} erro={f.erros.pessoaId && 'Escolha uma pessoa.'} autoFocus required />
        {quem && quem.contatos.length === 0 && <Faixa tom="alerta" icone="atencao">{quem.nome} não cadastrou contato e não receberia aviso.</Faixa>}
        <div className="grade-campos">
          <Texto rotulo="Começa" type="datetime-local" value={f.r.de} onValor={(v) => f.mudar({ de: v })} erro={f.erros.de} required />
          <Texto rotulo="Termina" type="datetime-local" value={f.r.ate} onValor={(v) => f.mudar({ ate: v })} erro={f.erros.ate} required />
        </div>
        <Texto rotulo="Motivo (opcional)" value={f.r.motivo} onValor={(v) => f.mudar({ motivo: v })} erro={f.erros.motivo} maxLength={200} />
        <p className="ajuda">Horário no seu fuso, {eu.fuso.replaceAll('_', ' ')}.</p>
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Marcar</Botao></div>
      </form>
    </Dialogo>
  );
}

const camadaNova = (inicio: string, n: number): Camada => ({ id: novoId(), nome: n ? `Camada ${n + 1}` : 'Semana', inicio, trocaHora: '09:00', trocaDia: 1, rotacao: 'semanal', cada: 1, participantes: [], restricoes: [] });

export function EditarEscala({ escala, aoFechar }: { escala?: Escala; aoFechar: () => void }) {
  const { estado, eu, agora, pode } = usePlantao();
  const router = useRouter();
  const [inicial] = useState<Escala>(() => {
    const minhas = estado.equipes.filter((q) => pode({ tipo: 'equipe.salvar', dados: q }));
    return escala ?? { id: novoId(), nome: '', equipeId: minhas[0]?.id ?? '', fuso: eu.fuso, camadas: [camadaNova(dataDe(local(agora, eu.fuso).dia), 0)] };
  });
  const f = useRascunho(inicial);
  const equipes = estado.equipes.filter((q) => q.id === f.r.equipeId || pode({ tipo: 'equipe.salvar', dados: q }));
  const valida = useMemo(() => ESQUEMAS.escala.omit({ nome: true }).safeParse(f.r).success, [f.r]);
  const camada = (i: number, p: Partial<Camada>) => f.mudar({ camadas: naPosicao(f.r.camadas, i, p) });
  return (
    <Dialogo largo titulo={escala ? `Editar ${escala.nome}` : 'Nova escala'} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'escala.salvar', dados: f.r }, 'Escala salva.').then((r) => { if (r.ok) { aoFechar(); if (!escala) router.push(`/escalas/${f.r.id}`); } }); }}>
        <Texto rotulo="Nome da escala" value={f.r.nome} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} maxLength={80} autoFocus />
        <div className="grade-campos">
          <Selecao rotulo="Equipe" opcoes={equipes.map((q) => [q.id, q.nome])} value={f.r.equipeId} onValor={(equipeId) => f.mudar({ equipeId })} erro={f.erros.equipeId} />
          <Selecao rotulo="Fuso dos horários" opcoes={fusos(f.r.fuso)} value={f.r.fuso} onValor={(fuso) => f.mudar({ fuso })} erro={f.erros.fuso} />
        </div>
        {f.r.camadas.map((c, i) => <CamposDaCamada key={c.id} c={c} i={i} total={f.r.camadas.length} equipeId={f.r.equipeId} erros={f.erros} mudar={(p) => camada(i, p)} remover={() => f.mudar({ camadas: semPosicao(f.r.camadas, i) })} mover={(d) => f.mudar({ camadas: mover(f.r.camadas, i, d) })} />)}
        {f.erros.camadas && <p className="erro-campo">{f.erros.camadas}</p>}
        <div className="acoes"><Botao icone="camadas" onClick={() => f.mudar({ camadas: [...f.r.camadas, camadaNova(dataDe(local(agora, f.r.fuso).dia), f.r.camadas.length)] })} disabled={f.r.camadas.length >= 8}>Acrescentar camada</Botao><span className="ajuda">A última camada tem preferência sobre as anteriores.</span></div>
        <section className="pilha-p" aria-label="Prévia"><h3 className="t-rotulo-m">Como fica nos próximos 14 dias</h3>{valida ? <LinhaDoPlantao escalas={[f.r]} dias={14} semNome /> : <p className="sec">Complete os horários para ver a prévia.</p>}</section>
        <ErroGeral erros={f.erros} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar escala</Botao></div>
      </form>
    </Dialogo>
  );
}

function CamposDaCamada({ c, i, total, equipeId, erros, mudar, remover, mover: andar }: { c: Camada; i: number; total: number; equipeId: string; erros: Record<string, string>; mudar: (p: Partial<Camada>) => void; remover: () => void; mover: (d: -1 | 1) => void }) {
  const { estado } = usePlantao();
  const membros = estado.equipes.find((q) => q.id === equipeId)?.membros.map((m) => m.pessoaId) ?? [];
  const nome = (x: string) => estado.pessoas.find((p) => p.id === x)?.nome ?? 'Pessoa excluída';
  const livres = estado.pessoas.filter((p) => p.ativa && p.papel !== 'observador' && !c.participantes.includes(p.id)).sort((a, b) => Number(membros.includes(b.id)) - Number(membros.includes(a.id)) || a.nome.localeCompare(b.nome));
  const erro = (k: string) => erros[`camadas.${i}.${k}`];
  const numero = (v: string) => Math.max(0, Math.trunc(Number(v)) || 0);
  return (
    <fieldset className="grupo-campos pilha"><legend>Camada {i + 1}</legend>
      <div className="fila items-end flex-wrap md:flex-nowrap"><Texto classe="w-full min-w-0 md:flex-1" rotulo="Nome da camada" value={c.nome} onValor={(v) => mudar({ nome: v })} erro={erro('nome')} maxLength={80} />
        {total > 1 && <><BotaoIcone icone="sobe" rotulo={`Subir a camada ${i + 1}`} disabled={i === 0} onClick={() => andar(-1)} /><BotaoIcone icone="desce" rotulo={`Descer a camada ${i + 1}`} disabled={i === total - 1} onClick={() => andar(1)} /><BotaoIcone icone="lixo" rotulo={`Remover a camada ${i + 1}`} onClick={remover} /></>}</div>
      <div className="em-linha">
        <Selecao rotulo="Troca" opcoes={[['semanal', 'Por semana'], ['diaria', 'Por dia'], ['horas', 'Por horas']]} value={c.rotacao} onValor={(v) => mudar({ rotacao: v as Camada['rotacao'] })} />
        <Texto rotulo={c.rotacao === 'semanal' ? 'A cada quantas semanas' : c.rotacao === 'diaria' ? 'A cada quantos dias' : 'A cada quantas horas'} type="number" min={1} max={168} value={c.cada || ''} onValor={(v) => mudar({ cada: numero(v) })} erro={erro('cada') && 'Use de 1 a 168.'} />
        {c.rotacao === 'semanal' && <Selecao rotulo="Dia da troca" opcoes={NOMES_DOS_DIAS.map((d, n) => [String(n), d] as const)} value={String(c.trocaDia)} onValor={(v) => mudar({ trocaDia: Number(v) })} />}
        <Texto rotulo="Hora da troca" type="time" value={c.trocaHora} onValor={(v) => mudar({ trocaHora: v })} erro={erro('trocaHora')} />
        <Texto rotulo="Começa em" type="date" value={c.inicio} onValor={(v) => mudar({ inicio: v })} erro={erro('inicio') && 'Escolha a data.'} />
      </div>
      <div className="pilha-p"><p className="campo-rotulo">Ordem do rodízio</p>
        {c.participantes.length === 0 && <p className="sec">Escolha quem entra no rodízio.</p>}
        <ol className="pilha-p">{c.participantes.map((p, n) => <li key={p} className="fila"><span className="num sec">{n + 1}</span><span className="so-largo"><Avatar nome={nome(p)} pequeno /></span><span className="flex-1 min-w-0">{nome(p)}</span><BotaoIcone icone="sobe" rotulo={`Subir ${nome(p)}`} disabled={n === 0} onClick={() => mudar({ participantes: mover(c.participantes, n, -1) })} /><BotaoIcone icone="desce" rotulo={`Descer ${nome(p)}`} disabled={n === c.participantes.length - 1} onClick={() => mudar({ participantes: mover(c.participantes, n, 1) })} /><BotaoIcone icone="fechar" rotulo={`Tirar ${nome(p)}`} onClick={() => mudar({ participantes: semPosicao(c.participantes, n) })} /></li>)}</ol>
        <Selecao rotulo="Acrescentar pessoa" vazio="Escolha" opcoes={livres.map((p) => [p.id, membros.includes(p.id) ? p.nome : `${p.nome} (outra equipe)`])} value="" onValor={(v) => { if (v) mudar({ participantes: [...c.participantes, v] }); }} />
      </div>
      <div className="pilha-p"><p className="campo-rotulo">Quando vale</p>
        {c.restricoes.length === 0 && <p className="sec">O tempo todo.</p>}
        {c.restricoes.map((r, n) => {
          const muda = (p: Partial<Restricao>) => mudar({ restricoes: naPosicao(c.restricoes, n, p) });
          return (
            <div key={n} className="pilha-p border-b border-borda-sutil pb-3">
              <div className="segmentos self-start max-w-full flex-wrap" role="group" aria-label={`Dias da janela ${n + 1}`}>{DIAS.map((d, x) => <button key={d} type="button" className="!px-2" aria-pressed={r.dias.includes(x)} aria-label={NOMES_DOS_DIAS[x]} onClick={() => muda({ dias: r.dias.includes(x) ? r.dias.filter((y) => y !== x) : [...r.dias, x].sort() })}>{d}</button>)}</div>
              {erro(`restricoes.${n}.dias`) && <p className="erro-campo">{erro(`restricoes.${n}.dias`)}</p>}
              <div className="em-linha"><Texto rotulo="Das" type="time" value={r.de} onValor={(v) => muda({ de: v })} erro={erro(`restricoes.${n}.de`)} /><Texto rotulo="Até" type="time" value={r.ate} onValor={(v) => muda({ ate: v })} erro={erro(`restricoes.${n}.ate`)} /><Botao icone="lixo" onClick={() => mudar({ restricoes: semPosicao(c.restricoes, n) })}>Remover janela</Botao></div>
            </div>);
        })}
        <div><Botao icone="novo" onClick={() => mudar({ restricoes: [...c.restricoes, { dias: [1, 2, 3, 4, 5], de: '08:00', ate: '18:00' }] })}>Limitar a dias e horas</Botao></div>
      </div>
    </fieldset>
  );
}
