'use client';
import Link from 'next/link';
import { useState } from 'react';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { ErroGeral, naPosicao, semPosicao } from '@/components/plantao-comum';
import { Abas, Area, Avatar, Botao, BotaoIcone, Dialogo, EstadoDoAlertaEtiqueta, Etiqueta, Faixa, Icone, Marcar, Migalhas, PrioridadeEtiqueta, Selecao, Texto, Vazio, type NomeDoIcone } from '@/components/ui';
import { aberto, peso, type Sala } from '@/lib/dominio/tipos';
import { dataHora, haQuanto, minutosEmTexto, plural } from '@/lib/formatos';

export function TelaDaSala({ id }: { id: string }) {
  const { estado, eu, agora, executar, motivo } = usePlantao();
  const [aba, setAba] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<'editar' | 'encerrar' | null>(null);
  const s = estado.salas.find((x) => x.id === id);
  if (!s) return <Vazio pagina icone="busca" titulo="Esta sala não existe"><Link href="/salas">Voltar para as salas</Link></Vazio>;
  const agir = motivo({ tipo: 'sala.situacao', id, aberta: true }) === null;
  const viva = s.estado === 'aberta';
  const comandante = estado.pessoas.find((p) => p.id === s.comandanteId);
  const dono = { tipo: 'sala.editar', id, titulo: s.titulo, link: s.link } as const;
  const atual = aba ?? (viva ? 'andamento' : 'pos');
  return (
    <>
      <Migalhas itens={[['/salas', 'Salas de crise']]} atual={s.titulo} />
      <div className="topo">
        <div>
          <div className="fila flex-wrap">{viva ? <Etiqueta tom="critico" icone="andamento">Aberta</Etiqueta> : <Etiqueta tom="neutro" icone="ok">Encerrada</Etiqueta>}<span className="t-legenda sec">{s.encerradaEm ? `Durou ${minutosEmTexto((Date.parse(s.encerradaEm) - Date.parse(s.criadaEm)) / 60_000)}` : `Aberta ${haQuanto(s.criadaEm, agora)}`}</span></div>
          <h1 className="t-titulo-2 quebra" tabIndex={-1}>{s.titulo}</h1>
        </div>
        <div className="acoes">
          {viva && s.link && <a href={s.link} target="_blank" rel="noreferrer" className="botao botao--primario"><Icone nome="fora" /><span>Entrar na reunião</span></a>}
          {agir && viva && <Botao tipo={s.link ? 'secundario' : 'primario'} icone="certo" onClick={() => setDialogo('encerrar')}>Encerrar</Botao>}
          {agir && !viva && <Botao icone="recarregar" onClick={() => void executar({ tipo: 'sala.situacao', id, aberta: true }, 'Sala reaberta.')}>Reabrir</Botao>}
          {agir && <Botao icone="editar" onClick={() => setDialogo('editar')}>Editar</Botao>}
        </div>
      </div>
      {viva && !comandante && <Faixa tom="alerta" icone="atencao"><span>Ninguém comanda esta sala. Alguém precisa tomar as decisões.</span>{agir && <Botao onClick={() => void executar({ ...dono, comandanteId: eu.id }, 'Você comanda a sala.')}>Assumir o comando</Botao>}</Faixa>}
      <div className="duas">
        <div className="pilha">
          <Abas rotulo="Partes da sala" atual={atual} onAba={setAba} abas={[['andamento', 'Andamento', s.notas.length], ['pos', 'Pós-incidente', s.acoes.length]]}>
          {atual === 'andamento' ? <Andamento sala={s} agir={agir} /> : <section className="cartao corpo" aria-label="Pós-incidente">{agir ? <PosIncidente sala={s} /> : <LerPosIncidente sala={s} />}</section>}
          </Abas>
        </div>
        <aside className="pilha" aria-label="Resumo">
          <section className="cartao"><header><h2 className="t-titulo-4">Comandante</h2></header><div className="corpo linha">
            {comandante ? <><Avatar nome={comandante.nome} /><div className="cresce"><p className="t-corpo-m-forte">{comandante.nome}</p><p className="t-legenda sec">Decide e distribui as tarefas</p></div></> : <p className="cresce sec">Ninguém ainda.</p>}
            {agir && viva && comandante && comandante.id !== eu.id && <Botao tipo="terciario" onClick={() => void executar({ ...dono, comandanteId: eu.id }, 'Você comanda a sala.')}>Assumir</Botao>}
          </div></section>
          <Ligados sala={s} agir={agir} />
        </aside>
      </div>
      {dialogo === 'editar' && <Editar sala={s} aoFechar={() => setDialogo(null)} />}
      {dialogo === 'encerrar' && <Dialogo largo titulo="Encerrar a sala" aoFechar={() => setDialogo(null)}><p className="sec">Registre enquanto está fresco. Dá para completar depois.</p><PosIncidente sala={s} encerrar aoFechar={() => { setDialogo(null); setAba(null); }} /></Dialogo>}
    </>
  );
}

function Andamento({ sala, agir }: { sala: Sala; agir: boolean }) {
  const { estado, eu, executar } = usePlantao();
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => { if (!nota.trim() || enviando) return; setEnviando(true); const r = await executar({ tipo: 'sala.anotar', id: sala.id, texto: nota }, 'Anotação salva.'); setEnviando(false); if (r.ok) setNota(''); };
  const nome = (x: string | null) => estado.pessoas.find((p) => p.id === x)?.nome ?? '';
  const alertas = estado.alertas.filter((a) => a.salaId === sala.id);
  const itens: { id: string; em: string; icone: NomeDoIcone; texto: string; autor?: string }[] = [
    ...sala.notas.map((n) => ({ id: n.id, em: n.em, icone: 'mensagem' as const, texto: n.texto, autor: nome(n.autorId) })),
    { id: 'abriu', em: sala.criadaEm, icone: 'mensagem' as const, texto: `${nome(sala.criadaPorId)} abriu a sala.` },
    ...(sala.encerradaEm ? [{ id: 'fechou', em: sala.encerradaEm, icone: 'ok' as const, texto: 'Sala encerrada.' }] : []),
    ...estado.eventos.flatMap((e) => {
      const a = alertas.find((x) => x.id === e.alertaId);
      if (!a || e.em < sala.criadaEm || !['assumido', 'resolvido', 'reaberto', 'prioridade'].includes(e.tipo)) return [];
      return [{ id: e.id, em: e.em, icone: e.tipo === 'resolvido' ? 'ok' as const : e.tipo === 'assumido' ? 'assumir' as const : 'atencao' as const, texto: `${a.numero}: ${e.texto}` }];
    }),
  ].sort((a, b) => b.em.localeCompare(a.em));
  return (
    <>
      {agir && sala.estado === 'aberta' && (
        <form className="cartao" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <label className="corpo block"><span className="visualmente-oculto">Anotação</span><textarea className="campo-embutido block w-full resize-none" rows={2} placeholder="O que mudou? Decisão, hipótese ou próximo passo." value={nota} maxLength={5_000} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void enviar(); }} /></label>
          <div className="fila justify-between px-4 py-2 border-t border-borda-sutil"><span className="ajuda so-largo">Ctrl + Enter salva</span><Botao type="submit" carregando={enviando} disabled={!nota.trim()}>Salvar anotação</Botao></div>
        </form>)}
      <div className="fila items-baseline flex-wrap"><h2 className="t-titulo-4">Linha do tempo</h2><span className="t-legenda sec">Mais recentes primeiro. {plural(itens.length, 'registro', 'registros')}.</span></div>
      <ol className="tempo">{itens.map((i) => i.autor !== undefined
        ? <li key={i.id}><div className="nota pilha-p"><div className="fila"><Avatar nome={i.autor || '?'} pequeno /><strong className="font-seminegrito">{i.autor}</strong><time dateTime={i.em} className="t-legenda sec">{dataHora(i.em, eu.fuso)}</time></div><p className="quebra linhas">{i.texto}</p></div></li>
        : <li key={i.id}><Icone nome={i.icone} tamanho={16} /><p className="quebra">{i.texto}</p><time dateTime={i.em} className="t-legenda sec num">{dataHora(i.em, eu.fuso)}</time></li>)}</ol>
    </>
  );
}

function Ligados({ sala, agir }: { sala: Sala; agir: boolean }) {
  const { estado, executar } = usePlantao();
  const dentro = estado.alertas.filter((a) => a.salaId === sala.id).sort((a, b) => peso(a.prioridade) - peso(b.prioridade));
  const fora = estado.alertas.filter((a) => aberto(a) && !a.salaId).sort((a, b) => peso(a.prioridade) - peso(b.prioridade));
  return (
    <section className="cartao"><header><h2 className="t-titulo-4">Alertas ligados</h2></header>
      {dentro.length === 0 ? <p className="corpo sec">Nenhum alerta nesta sala.</p> : (
        <ul className="lista">{dentro.map((a) => (
          <li key={a.id} className="linha items-start"><div className="cresce pilha-p"><Link href={`/alertas/${a.numero}`} className="titulo-link">{a.titulo}</Link><div className="fila flex-wrap"><PrioridadeEtiqueta p={a.prioridade} curta /><EstadoDoAlertaEtiqueta alerta={a} /></div></div>
            {agir && <BotaoIcone icone="fechar" rotulo={`Tirar ${a.numero} da sala`} onClick={() => void executar({ tipo: 'sala.vincular', id: sala.id, alertaId: a.id, dentro: false }, `${a.numero} saiu da sala.`)} />}</li>))}</ul>)}
      {agir && sala.estado === 'aberta' && fora.length > 0 && <div className="corpo border-t border-borda-sutil"><Selecao rotulo="Ligar outro alerta" vazio="Escolha um alerta aberto" opcoes={fora.map((a) => [a.id, `${a.prioridade} ${a.titulo}`] as const)} value="" onValor={(alertaId) => { if (alertaId) void executar({ tipo: 'sala.vincular', id: sala.id, alertaId, dentro: true }, 'Alerta ligado à sala.'); }} /></div>}
    </section>
  );
}

function PosIncidente({ sala, encerrar, aoFechar }: { sala: Sala; encerrar?: boolean; aoFechar?: () => void }) {
  const { estado, executar } = usePlantao();
  const f = useRascunho({ resumo: sala.resumo, causa: sala.causa, acoes: sala.acoes });
  const enviar = async () => {
    const r = await f.enviar({ tipo: 'sala.posIncidente', id: sala.id, ...f.r }, encerrar ? '' : 'Pós-incidente salvo.');
    if (!r.ok || !encerrar) return;
    if ((await executar({ tipo: 'sala.situacao', id: sala.id, aberta: false }, 'Sala encerrada.')).ok) aoFechar?.();
  };
  const pessoas = estado.pessoas.filter((p) => p.ativa).map((p) => [p.id, p.nome] as const);
  return (
    <form className="pilha" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <Area rotulo="Resumo" ajuda="O que aconteceu, quem foi afetado e por quanto tempo." rows={3} value={f.r.resumo} onValor={(resumo) => f.mudar({ resumo })} erro={f.erros.resumo} />
      <Area rotulo="Causa" ajuda="O que permitiu o problema. Fale do sistema, não de pessoas." rows={3} value={f.r.causa} onValor={(causa) => f.mudar({ causa })} erro={f.erros.causa} />
      <fieldset className="grupo-campos pilha"><legend>Ações para não repetir</legend>
        {f.r.acoes.length === 0 && <p className="sec">Nenhuma ação ainda.</p>}
        {f.r.acoes.map((a, i) => {
          const muda = (p: Partial<typeof a>) => f.mudar({ acoes: naPosicao(f.r.acoes, i, p) });
          return (
            <div key={a.id} className="pilha-p border-b border-borda-sutil pb-4">
              <Texto rotulo={`Ação ${i + 1}`} value={a.texto} onValor={(texto) => muda({ texto })} erro={f.erros[`acoes.${i}.texto`]} maxLength={200} />
              <div className="em-linha">
                <Selecao rotulo="Responsável" vazio="Ninguém" opcoes={pessoas} value={a.responsavelId ?? ''} onValor={(v) => muda({ responsavelId: v || null })} />
                <Texto rotulo="Prazo" type="date" value={a.prazo} onValor={(prazo) => muda({ prazo })} erro={f.erros[`acoes.${i}.prazo`]} />
                <div className="fila justify-between"><Marcar rotulo="Feita" marcado={a.feita} onValor={(feita) => muda({ feita })} /><BotaoIcone icone="lixo" rotulo={`Remover a ação ${i + 1}`} onClick={() => f.mudar({ acoes: semPosicao(f.r.acoes, i) })} /></div>
              </div>
            </div>);
        })}
        <div><Botao icone="novo" onClick={() => f.mudar({ acoes: [...f.r.acoes, { id: novoId(), texto: '', responsavelId: null, prazo: '', feita: false }] })}>Acrescentar ação</Botao></div>
      </fieldset>
      <ErroGeral erros={f.erros} />
      <div className={encerrar ? 'botoes' : 'acoes'}>{encerrar && <Botao onClick={() => aoFechar?.()}>Cancelar</Botao>}<Botao tipo="primario" type="submit" carregando={f.enviando}>{encerrar ? 'Encerrar sala' : 'Salvar'}</Botao></div>
    </form>
  );
}
function LerPosIncidente({ sala }: { sala: Sala }) {
  return <dl className="pilha"><div><dt className="t-legenda sec">Resumo</dt><dd className="linhas">{sala.resumo || 'Ainda não escrito.'}</dd></div><div><dt className="t-legenda sec">Causa</dt><dd className="linhas">{sala.causa || 'Ainda não escrita.'}</dd></div><div><dt className="t-legenda sec">Ações</dt>{sala.acoes.length === 0 ? <dd>Nenhuma.</dd> : sala.acoes.map((a) => <dd key={a.id}>{a.texto} ({a.feita ? 'feita' : 'pendente'})</dd>)}</div></dl>;
}

function Editar({ sala, aoFechar }: { sala: Sala; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const f = useRascunho({ titulo: sala.titulo, link: sala.link, comandanteId: sala.comandanteId ?? '' });
  return (
    <Dialogo titulo="Editar a sala" aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'sala.editar', id: sala.id, titulo: f.r.titulo, link: f.r.link, comandanteId: f.r.comandanteId || null }, 'Sala atualizada.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <Texto rotulo="Nome da sala" value={f.r.titulo} onValor={(titulo) => f.mudar({ titulo })} erro={f.erros.titulo} maxLength={80} autoFocus required />
        <Texto rotulo="Link da reunião (opcional)" type="url" placeholder="https://" value={f.r.link} onValor={(link) => f.mudar({ link })} erro={f.erros.link} />
        <Selecao rotulo="Comandante" vazio="Ninguém" opcoes={estado.pessoas.filter((p) => p.ativa && p.papel !== 'observador').map((p) => [p.id, p.nome])} value={f.r.comandanteId} onValor={(comandanteId) => f.mudar({ comandanteId })} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}
