'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BotaoAssumir, DialogoAdiar, DialogoResolver, Escada } from '@/components/alerta';
import { usePlantao } from '@/components/plantao';
import { Abas, Avatar, Botao, Dialogo, EstadoDoAlertaEtiqueta, Etiqueta, Faixa, ICONE_DO_MEIO, Icone, Menu, Migalhas, NOME_DO_MEIO, PrioridadeEtiqueta, Selecao, Texto, Vazio, type NomeDoIcone } from '@/components/ui';
import { relacionados } from '@/lib/dominio/alertas';
import { nomeDoConector } from '@/lib/dominio/conectores/catalogo';
import { politicaDo } from '@/lib/dominio/escalonamento';
import { aberto, type Alerta, type Prioridade, type SituacaoDoAviso, type TipoDeEvento } from '@/lib/dominio/tipos';
import { dataHora, haQuanto, horaDe, plural } from '@/lib/formatos';
import { OPCOES_DE_PRIORIDADE } from './novo-alerta';

const ICONE_DO_EVENTO: Record<TipoDeEvento, NomeDoIcone> = {
  criado: 'sirene', ocorrencia: 'recarregar', agrupado: 'juntar', passo: 'sino', aviso_falhou: 'erro', esgotado: 'erro', assumido: 'assumir', resolvido: 'ok', adiado: 'pausa', reaberto: 'recarregar', escalado: 'sobe', chamado: 'chamar',
  prioridade: 'atencao', nota: 'mensagem', silenciado: 'sino-off', retomado: 'sino-toca', sala: 'mensagem', feedsm: 'ticket',
};
const SITUACAO: Record<SituacaoDoAviso, [Parameters<typeof Etiqueta>[0]['tom'], NomeDoIcone, string]> = {
  pendente: ['neutro', 'ponto', 'Na fila'], enviando: ['informacao', 'andamento', 'Enviando'], enviado: ['sucesso', 'ok', 'Enviado'], falhou: ['critico', 'erro', 'Falhou'], cancelado: ['neutro', 'fechar', 'Cancelado'],
};

export function TelaDoAlerta({ numero }: { numero: string }) {
  const { estado, eu, agora, executar, pode } = usePlantao();
  const [aba, setAba] = useState('atividade');
  const [dialogo, setDialogo] = useState<'resolver' | 'adiar' | 'chamar' | 'sala' | 'prioridade' | null>(null);
  const a = estado.alertas.find((x) => x.numero === numero);
  if (!a) return <Vazio pagina icone="busca" titulo={`${numero} não foi encontrado`}><p className="sec">Confira o número. Alertas antigos saem depois do prazo de retenção.</p><Link href="/alertas">Voltar para os alertas</Link></Vazio>;
  const fechar = () => setDialogo(null);
  const agir = pode({ tipo: 'alerta.assumir', ids: [a.id] });
  const filhos = relacionados(estado, a);
  const principal = estado.alertas.find((x) => x.id === a.principalId);
  const avisos = estado.avisos.filter((v) => v.alertaId === a.id).sort((x, y) => y.criadoEm.localeCompare(x.criadoEm));
  const sala = estado.salas.find((s) => s.id === a.salaId);
  const responsavel = estado.pessoas.find((p) => p.id === a.responsavelId);
  const politica = politicaDo(estado, a);
  const item = (texto: string, icone: NomeDoIcone, f: () => void) => ({ texto, icone, f });
  const menu = [
    ...(aberto(a) ? [item('Escalar agora', 'sobe', () => void executar({ tipo: 'alerta.escalar', id: a.id }, 'Próximo passo adiantado.')), item('Chamar uma pessoa', 'chamar', () => setDialogo('chamar')), item('Mudar a prioridade', 'atencao', () => setDialogo('prioridade'))] : []),
    ...(aberto(a) && !a.incidente && !a.enviadoAoFeedsm && estado.config.feedsm.ativo ? [item('Abrir incidente no FeedSM', 'ticket', () => void executar({ tipo: 'alerta.incidente', id: a.id }, 'Pedido enviado ao FeedSM.'))] : []),
    ...(!sala && aberto(a) ? [item('Abrir sala de crise', 'mensagem', () => setDialogo('sala'))] : []),
    ...(principal && aberto(a) ? [item(`Separar de ${principal.numero}`, 'juntar', () => void executar({ tipo: 'alerta.separar', id: a.id }, 'Separado. Agora ele aciona o plantão sozinho.'))] : []),
    ...(a.estado !== 'disparado' ? [item('Reabrir e avisar de novo', 'recarregar', () => void executar({ tipo: 'alerta.reabrir', id: a.id }, 'Reaberto. O plantão está sendo avisado.'))] : []),
  ];
  return (
    <>
      <Migalhas itens={[['/alertas', 'Alertas']]} atual={a.numero} />
      <div className="topo">
        <div><div className="fila flex-wrap"><EstadoDoAlertaEtiqueta alerta={a} /><PrioridadeEtiqueta p={a.prioridade} />{a.ocorrencias > 1 && <span className="t-legenda sec">{a.ocorrencias} ocorrências, última {haQuanto(a.ultimaOcorrenciaEm, agora)}</span>}</div>
          <h1 className="t-titulo-2 quebra" tabIndex={-1}>{a.titulo}</h1></div>
        {agir && <div className="acoes">
          {aberto(a) && a.responsavelId !== eu.id && <BotaoAssumir alertas={[a]} tipo={a.estado === 'disparado' ? 'primario' : 'secundario'} />}
          {aberto(a) && <Botao tipo={a.responsavelId === eu.id ? 'primario' : 'secundario'} icone="certo" onClick={() => setDialogo('resolver')}>Resolver</Botao>}
          {aberto(a) && <Botao icone="pausa" onClick={() => setDialogo('adiar')}>Adiar</Botao>}
          {menu.length > 0 && <Menu rotulo="Mais ações">{(f) => menu.map((m) => <button key={m.texto} type="button" onClick={() => { f(); m.f(); }}><Icone nome={m.icone} />{m.texto}</button>)}</Menu>}
        </div>}
      </div>
      {principal && aberto(a) && <Faixa tom="informacao" icone="juntar"><span>Relacionado a <Link href={`/alertas/${principal.numero}`}>{principal.numero}</Link>, {principal.titulo}. Este alerta não aciona ninguém sozinho.</span></Faixa>}
      {sala && <Faixa tom={sala.estado === 'aberta' ? 'critico' : 'informacao'} icone="mensagem"><span>{sala.estado === 'aberta' ? 'Sala de crise aberta' : 'Sala de crise encerrada'}: <Link href={`/salas/${sala.id}`}>{sala.titulo}</Link></span>{sala.link && sala.estado === 'aberta' && <a href={sala.link} target="_blank" rel="noreferrer">Entrar na reunião</a>}</Faixa>}

      <div className="duas">
        <div className="pilha">
          {a.descricao && <section className="cartao" aria-label="Descrição"><p className="corpo quebra linhas">{a.descricao}</p>{a.link && <p className="corpo border-t border-borda-sutil !py-2"><a href={a.link} target="_blank" rel="noreferrer" className="link-texto gap-1">Abrir em {nomeDoConector(a.conector)}<Icone nome="fora" tamanho={16} /></a></p>}</section>}
          <Abas rotulo="Partes do alerta" atual={aba} onAba={setAba} abas={[['atividade', 'Atividade'], ['avisos', 'Avisos', avisos.length], ['relacionados', 'Relacionados', filhos.length], ['dados', 'Dados recebidos']]}>
          {aba === 'atividade' && <Atividade alerta={a} />}
          {aba === 'avisos' && <div className="cartao">{avisos.length === 0 ? <Vazio icone="sino" titulo="Nenhum aviso ainda"><p className="sec">Os avisos aparecem aqui assim que o primeiro passo rodar.</p></Vazio> : (
            <div className="tabela-caixa"><table className="tabela responsiva"><thead><tr><th>Quem</th><th>Meio</th><th>Situação</th><th>Passo</th><th>Hora</th></tr></thead><tbody>
              {avisos.map((v) => { const [tom, icone, t] = SITUACAO[v.situacao]; return (
                <tr key={v.id}><td className="t-corpo-m-forte">{(v.pessoaId ? estado.pessoas : estado.canais).find((x) => x.id === (v.pessoaId ?? v.canalId))?.nome}</td>
                  <td><span className="fila"><Icone nome={ICONE_DO_MEIO[v.meio]} tamanho={16} /><span>{NOME_DO_MEIO[v.meio]}<br /><span className="t-legenda sec">{v.destino}</span></span></span></td>
                  <td><div><Etiqueta tom={tom} icone={icone}>{t}</Etiqueta>{v.erro && <p className="t-legenda sec quebra">{v.erro}</p>}</div></td>
                  <td data-r="Passo">{v.ordinal >= 1_000 ? 'Chamado' : (v.ordinal % (politica?.passos.length || 1)) + 1}{v.tentativa > 1 ? `, tentativa ${v.tentativa}` : ''}</td><td data-r="Hora" className="num">{horaDe(v.enviadoEm ?? v.criadoEm, eu.fuso)}</td></tr>); })}
            </tbody></table></div>)}</div>}
          {aba === 'relacionados' && <div className="cartao">{filhos.length === 0 ? <Vazio icone="juntar" titulo="Nenhum relacionado"><p className="sec">Alertas do mesmo serviço, em até {estado.config.correlacaoMin} min, entram aqui em vez de avisar de novo.</p></Vazio> : <ul className="lista">{filhos.map((f) => <li key={f.id} className="linha quebravel"><PrioridadeEtiqueta p={f.prioridade} curta /><div className="cresce"><Link href={`/alertas/${f.numero}`} className="titulo-link">{f.titulo}</Link><p className="t-legenda sec">{nomeDoConector(f.conector)}, {f.recurso}, {haQuanto(f.criadoEm, agora)}</p></div><EstadoDoAlertaEtiqueta alerta={f} /></li>)}</ul>}</div>}
          {aba === 'dados' && <div className="cartao corpo pilha"><dl className="definicoes">
            {([['Ferramenta', nomeDoConector(a.conector)], ['Origem', estado.origens.find((o) => o.id === a.origemId)?.nome ?? 'Nenhuma'], ['Serviço informado', a.servicoOrigem || 'Não veio'], ['Ambiente', a.ambiente || 'Não veio'], ['Severidade informada', a.severidade], ['Chave de deduplicação', a.chave]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="quebra">{v}</dd></div>)}
          </dl>{Object.keys(a.etiquetas).length > 0 && <div className="pilha-p"><h3 className="t-legenda sec">Etiquetas</h3><div className="fila flex-wrap">{Object.entries(a.etiquetas).map(([k, v]) => <span key={k} className="chip"><span className="sec">{k}</span> {v}</span>)}</div></div>}</div>}
          </Abas>
        </div>
        <aside className="pilha" aria-label="Resumo">
          <section className="cartao"><header><h2 className="t-titulo-4">Escalonamento</h2>{politica && <Link href="/escalonamento" className="t-legenda">{politica.nome}</Link>}</header><div className="corpo pilha-p">
            {a.estado === 'em_atendimento' && responsavel && <div className="linha pb-3"><Avatar nome={responsavel.nome} /><p><strong className="font-seminegrito">{responsavel.nome}</strong> está cuidando.<br /><span className="t-legenda sec">Assumiu {dataHora(a.assumidoEm!, eu.fuso)}. O escalonamento parou.</span></p></div>}
            {a.estado === 'adiado' && <p className="pb-2">Volta a avisar em {dataHora(a.adiadoAte!, eu.fuso)}.</p>}
            {a.estado === 'resolvido' && <p className="pb-2">Resolvido {dataHora(a.resolvidoEm!, eu.fuso)}.</p>}
            {a.silenciado && a.estado === 'disparado' ? <p className="sec">Silenciado: ninguém é avisado. Use Escalar agora se precisar.</p> : (a.estado === 'disparado' || a.estado === 'em_atendimento') && <Escada alerta={a} />}
          </div></section>
          <section className="cartao corpo"><h2 className="visualmente-oculto">Detalhes</h2><dl className="pilha">
            <Item t="Serviço">{estado.servicos.find((s) => s.id === a.servicoId)?.nome ?? 'Nenhum'}</Item>
            <Item t="Recurso afetado">{a.recurso || 'Não informado'}</Item>
            <Item t="Equipe">{estado.equipes.find((q) => q.id === a.equipeId)?.nome ?? 'Nenhuma'}</Item>
            <Item t="Responsável">{responsavel?.nome ?? 'Ninguém ainda'}</Item>
            <Item t="Recebido">{dataHora(a.criadoEm, eu.fuso)}</Item>
            <Item t="Incidente no FeedSM">{a.incidente ? <a href={a.incidente.url} target="_blank" rel="noreferrer" className="mono">{a.incidente.numero}</a> : a.enviadoAoFeedsm ? 'Pedido enviado, aguardando o número' : 'Não aberto'}</Item>
          </dl></section>
        </aside>
      </div>
      {dialogo === 'resolver' && <DialogoResolver alertas={[a]} aoFechar={fechar} />}
      {dialogo === 'adiar' && <DialogoAdiar alertas={[a]} aoFechar={fechar} />}
      {dialogo === 'chamar' && <Chamar alerta={a} aoFechar={fechar} />}
      {dialogo === 'prioridade' && <MudarPrioridade alerta={a} aoFechar={fechar} />}
      {dialogo === 'sala' && <AbrirSala alerta={a} aoFechar={fechar} />}
    </>
  );
}
const Item = ({ t, children }: { t: string; children: React.ReactNode }) => <div><dt className="t-legenda sec">{t}</dt><dd className="quebra">{children}</dd></div>;

function Atividade({ alerta }: { alerta: Alerta }) {
  const { estado, eu, executar, pode } = usePlantao();
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);
  const eventos = estado.eventos.filter((e) => e.alertaId === alerta.id).sort((x, y) => y.em.localeCompare(x.em));
  const enviar = async () => { if (!nota.trim()) return; setEnviando(true); const r = await executar({ tipo: 'alerta.anotar', id: alerta.id, texto: nota }, 'Anotação salva.'); setEnviando(false); if (r.ok) setNota(''); };
  return (
    <div className="pilha">
      {pode({ tipo: 'alerta.anotar', id: alerta.id, texto: 'x' }) && (
        <form className="cartao" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <label className="corpo block"><span className="visualmente-oculto">Anotação</span><textarea className="campo-embutido block w-full resize-none" rows={2} placeholder="Anote o que você descobriu ou fez." value={nota} maxLength={5_000} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void enviar(); }} /></label>
          <div className="fila justify-between px-4 py-2 border-t border-borda-sutil"><span className="ajuda so-largo">Ctrl + Enter salva</span><Botao type="submit" carregando={enviando} disabled={!nota.trim()}>Salvar anotação</Botao></div>
        </form>)}
      <div className="fila items-baseline flex-wrap"><h2 className="t-titulo-4">Linha do tempo</h2><span className="t-legenda sec">Mais recentes primeiro. {plural(eventos.length, 'evento', 'eventos')}.</span></div>
      <ol className="tempo">{eventos.map((e) => {
        const autor = estado.pessoas.find((p) => p.id === e.autorId);
        if (e.tipo === 'nota') return <li key={e.id}><div className="nota pilha-p"><div className="fila"><Avatar nome={autor?.nome ?? '?'} pequeno /><strong className="font-seminegrito">{autor?.nome}</strong><time dateTime={e.em} className="t-legenda sec">{dataHora(e.em, eu.fuso)}</time></div><p className="quebra linhas">{e.texto}</p></div></li>;
        const comAutor = autor && !e.texto.startsWith(autor.nome);
        return <li key={e.id} className={e.tipo === 'aviso_falhou' || e.tipo === 'esgotado' ? 'ruim' : ''}><Icone nome={ICONE_DO_EVENTO[e.tipo]} tamanho={16} /><p className="quebra">{e.texto}{comAutor && <span className="sec"> {autor.nome}</span>}</p><time dateTime={e.em} className="t-legenda sec num">{dataHora(e.em, eu.fuso)}</time></li>;
      })}</ol>
    </div>
  );
}

function Chamar({ alerta, aoFechar }: { alerta: Alerta; aoFechar: () => void }) {
  const { estado, eu, executar } = usePlantao();
  const [id, setId] = useState('');
  const opcoes = estado.pessoas.filter((p) => p.ativa && p.id !== eu.id && p.papel !== 'observador').map((p) => [p.id, p.contatos.length ? p.nome : `${p.nome} (sem contato)`] as const);
  return (
    <Dialogo titulo="Chamar uma pessoa" aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); if (id) void executar({ tipo: 'alerta.chamar', id: alerta.id, pessoaId: id }, 'Chamado enviado.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <Selecao rotulo="Quem" vazio="Escolha" opcoes={opcoes} value={id} onValor={setId} ajuda="A pessoa é avisada agora, em todos os contatos dela, mesmo em horário de silêncio." autoFocus required />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" disabled={!id}>Chamar</Botao></div>
      </form>
    </Dialogo>
  );
}
function MudarPrioridade({ alerta, aoFechar }: { alerta: Alerta; aoFechar: () => void }) {
  const { executar } = usePlantao();
  const [p, setP] = useState<string>(alerta.prioridade);
  return (
    <Dialogo titulo="Mudar a prioridade" aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void executar({ tipo: 'alerta.prioridade', id: alerta.id, prioridade: p as Prioridade }, 'Prioridade atualizada.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <Selecao rotulo="Prioridade" opcoes={OPCOES_DE_PRIORIDADE} value={p} onValor={setP} ajuda="P1 e P2 usam os contatos de urgência alta. P1 ignora o horário de silêncio." autoFocus />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit">Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}
export function AbrirSala({ alerta, aoFechar }: { alerta?: Alerta; aoFechar: () => void }) {
  const { executar } = usePlantao();
  const router = useRouter();
  const [titulo, setTitulo] = useState(alerta?.titulo.slice(0, 160) ?? '');
  const [link, setLink] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  return (
    <Dialogo titulo="Abrir sala de crise" aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void executar({ tipo: 'sala.abrir', titulo, link, alertaIds: alerta ? [alerta.id] : [] }, 'Sala aberta. Você é o comandante.').then((r) => { if (r.ok) { aoFechar(); router.push(`/salas/${r.id}`); } else setErros(r.campos ?? {}); }); }}>
        <Texto rotulo="Nome da sala" value={titulo} onValor={setTitulo} erro={erros.titulo} maxLength={160} autoFocus required />
        <Texto rotulo="Link da reunião (opcional)" type="url" placeholder="https://" value={link} onValor={setLink} erro={erros.link} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit">Abrir sala</Botao></div>
      </form>
    </Dialogo>
  );
}
