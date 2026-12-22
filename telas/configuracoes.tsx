'use client';
import Link from 'next/link';
import { useState } from 'react';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { Abas, Avatar, Botao, BotaoIcone, Cabecalho, Dialogo, Etiqueta, Faixa, Marcar, Selecao, Texto } from '@/components/ui';
import { MINUTO, type Papel, type Pessoa } from '@/lib/dominio/tipos';
import { dataHora, haQuanto, plural } from '@/lib/formatos';
import { ErroGeral, useNaUrl } from './comum-b';

const FUSOS = ['America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha', 'America/Bahia', 'America/Fortaleza', 'America/New_York', 'Europe/Lisbon', 'UTC'];
const PAPEL: Record<Papel, [string, string]> = {
  administrador: ['Administrador', 'Muda tudo e vê os contatos de todos.'], responsavel: ['Responsável', 'Atende alertas e troca plantões da própria equipe.'], observador: ['Observador', 'Só vê.'],
};
const opcoesDeFuso = (atual: string) => [...new Set([atual, ...FUSOS])].map((f) => [f, f.replace(/_/g, ' ')] as const);

export function Configuracoes() {
  const { estado } = usePlantao();
  const { ler, ir } = useNaUrl();
  const ver = ler('ver') || 'geral';
  return (
    <>
      <Cabecalho titulo="Configurações" sub="O que vale para toda a organização." />
      <Abas rotulo="Configurações" atual={ver} onAba={(v) => ir({ ver: v === 'geral' ? '' : v }, true)} abas={[['geral', 'Geral'], ['pessoas', 'Pessoas', estado.pessoas.length]]}>
      {ver === 'pessoas' ? <Pessoas /> : <div className="duas"><Geral /><div className="pilha"><Motor /><Silencio /><section className="cartao corpo pilha-p"><h2 className="t-titulo-4">Em outros lugares</h2><Link href="/integracoes?ver=saida">Canais de saída</Link><Link href="/integracoes?ver=feedsm">Integração com o FeedSM</Link><Link href="/meu-plantao">Seus contatos e avisos</Link></section></div></div>}
      </Abas>
    </>
  );
}

function Geral() {
  const { estado, pode, motivo } = usePlantao();
  const c = estado.config;
  const { temCredencial: _, ...feedsm } = c.feedsm;
  void _;
  const f = useRascunho({ organizacao: c.organizacao, fuso: c.fuso, politicaPadraoId: c.politicaPadraoId, reabrirEmMin: c.reabrirEmMin, correlacaoMin: c.correlacaoMin, retencaoDias: c.retencaoDias });
  // O bloco do FeedSM vem do estado de agora: quem edita é a outra tela.
  const comando = { tipo: 'config.salvar' as const, dados: { ...f.r, feedsm } };
  const mexe = pode(comando);
  const numero = (k: 'reabrirEmMin' | 'correlacaoMin' | 'retencaoDias', rotulo: string, ajuda: string, min: number, max: number) => (
    <Texto rotulo={rotulo} type="number" min={min} max={max} value={Number.isNaN(f.r[k]) ? '' : f.r[k]} onValor={(v) => f.mudar({ [k]: v === '' ? NaN : Number(v) })} erro={f.erros[k] && `Use um número inteiro de ${min} a ${max.toLocaleString('pt-BR')}.`} ajuda={ajuda} />);
  return (
    <form className="cartao" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar(comando, 'Configurações salvas.'); }}>
      <header><h2 className="t-titulo-4">Geral</h2></header>
      <fieldset disabled={!mexe} className="corpo pilha border-0 m-0 min-w-0">
        {!mexe && <Faixa tom="informacao" icone="info">{motivo(comando)}</Faixa>}
        <ErroGeral erros={f.erros} />
        <div className="grade-campos">
          <Texto rotulo="Organização" value={f.r.organizacao} onValor={(organizacao) => f.mudar({ organizacao })} erro={f.erros.organizacao} />
          <Selecao rotulo="Fuso dos relatórios" opcoes={opcoesDeFuso(f.r.fuso)} value={f.r.fuso} onValor={(fuso) => f.mudar({ fuso })} erro={f.erros.fuso} />
          <Selecao classe="largo" rotulo="Escalonamento padrão" vazio="Nenhum" opcoes={estado.politicas.map((p) => [p.id, p.nome])} value={f.r.politicaPadraoId ?? ''} onValor={(v) => f.mudar({ politicaPadraoId: v || null })} ajuda={f.r.politicaPadraoId ? 'Usado quando o alerta não tem serviço nem equipe.' : 'Sem ele, um alerta sem serviço não avisa ninguém.'} />
          {numero('correlacaoMin', 'Juntar alertas em até, minutos', 'Do mesmo serviço. Zero desliga.', 0, 240)}
          {numero('reabrirEmMin', 'Reabrir se voltar em até, minutos', 'Depois disso, vira um alerta novo.', 0, 1_440)}
          {numero('retencaoDias', 'Guardar alertas por, dias', 'Os resolvidos há mais tempo são apagados.', 7, 730)}
        </div>
        {mexe && <div><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>}
      </fieldset>
    </form>
  );
}

function Motor() {
  const { estado, agora, eu, demo } = usePlantao();
  const p = estado.pulso;
  const parado = !p.ultimoEm || agora - Date.parse(p.ultimoEm) > 4 * MINUTO;
  const presos = estado.avisos.filter((v) => v.situacao === 'pendente' && agora - Date.parse(v.enviarApos) > 3 * MINUTO).length;
  return (
    <section className="cartao" aria-labelledby="motor"><header><h2 id="motor" className="t-titulo-4">Motor de avisos</h2><Etiqueta tom={parado ? 'critico' : 'sucesso'} icone={parado ? 'erro' : 'ok'}>{parado ? 'Parado' : 'Funcionando'}</Etiqueta></header>
      <div className="corpo pilha">
        {parado && <p>Ninguém é avisado enquanto ele não rodar. Confira se o agendamento chama <code className="chip mono">/api/interno/tique</code> a cada minuto.</p>}
        <dl className="definicoes">
          <div><dt>Última passada</dt><dd>{p.ultimoEm ? <time dateTime={p.ultimoEm} title={dataHora(p.ultimoEm, eu.fuso)}>{haQuanto(p.ultimoEm, agora)}</time> : 'Nunca'}</dd></div>
          <div><dt>Avisos na última</dt><dd>{p.avisos}</dd></div>
          <div><dt>Falhas na última</dt><dd>{p.falhas}</dd></div>
          <div><dt>Avisos atrasados</dt><dd>{presos}</dd></div>
        </dl>
        {demo && <p className="ajuda">Na demonstração, ele roda no seu navegador a cada 5 segundos.</p>}
      </div>
    </section>
  );
}

function Silencio() {
  const { estado, agora, eu, executar, pode } = usePlantao();
  const [aberto, setAberto] = useState(false);
  const [minutos, setMinutos] = useState('60');
  const [motivo, setMotivo] = useState('');
  const ligado = estado.config.silencioAte !== null && Date.parse(estado.config.silencioAte) > agora;
  const mexe = pode({ tipo: 'silencio.geral', minutos: null, motivo: '' });
  return (
    <section className="cartao" aria-labelledby="silencio"><header><h2 id="silencio" className="t-titulo-4">Silêncio geral</h2><Etiqueta tom={ligado ? 'alerta' : 'neutro'} icone={ligado ? 'sino-off' : 'sino'}>{ligado ? 'Ligado' : 'Desligado'}</Etiqueta></header>
      <div className="corpo pilha">
        <p>{ligado ? `Ninguém é avisado até ${dataHora(estado.config.silencioAte!, eu.fuso)}.${estado.config.silencioMotivo ? ` Motivo: ${estado.config.silencioMotivo}` : ''}` : 'Para uma parada programada de tudo. Os alertas continuam entrando na lista, sem avisar ninguém.'}</p>
        {mexe && <div>{ligado ? <Botao icone="sino-toca" onClick={() => void executar({ tipo: 'silencio.geral', minutos: null, motivo: '' }, 'Avisos ligados de novo.')}>Ligar os avisos</Botao> : <Botao icone="sino-off" onClick={() => setAberto(true)}>Silenciar tudo</Botao>}</div>}
      </div>
      {aberto && <Dialogo titulo="Silenciar tudo" aoFechar={() => setAberto(false)}><form className="pilha" onSubmit={(e) => { e.preventDefault(); void executar({ tipo: 'silencio.geral', minutos: Number(minutos), motivo }, 'Silêncio geral ligado.').then((r) => { if (r.ok) setAberto(false); }); }}>
        <Faixa tom="alerta" icone="atencao">Nem alerta P1 avisa alguém enquanto isto estiver ligado.</Faixa>
        <Selecao rotulo="Por quanto tempo" opcoes={[['30', '30 minutos'], ['60', '1 hora'], ['120', '2 horas'], ['240', '4 horas'], ['480', '8 horas']]} value={minutos} onValor={setMinutos} autoFocus />
        <Texto rotulo="Motivo (opcional)" value={motivo} onValor={setMotivo} maxLength={200} />
        <div className="botoes"><Botao onClick={() => setAberto(false)}>Cancelar</Botao><Botao tipo="critico" type="submit" icone="sino-off">Silenciar tudo</Botao></div>
      </form></Dialogo>}
    </section>
  );
}

function Pessoas() {
  const { estado, eu, pode } = usePlantao();
  const [editar, setEditar] = useState<Pessoa | null>(null);
  const nova: Pessoa = { id: '', nome: '', email: '', papel: 'responsavel', fuso: estado.config.fuso, ativa: true, contatos: [], regrasAlta: [], regrasBaixa: [], silencio: { ativo: false, de: '22:00', ate: '07:00', modo: 'segurar' } };
  const mexe = pode({ tipo: 'pessoa.salvar', dados: nova });
  const emEscala = new Set(estado.escalas.flatMap((e) => e.camadas.flatMap((c) => c.participantes)));
  return (
    <section className="cartao" aria-labelledby="pessoas"><header><div><h2 id="pessoas" className="t-titulo-4">Pessoas</h2><p className="t-legenda sec">Quem está ativo entra com um código que chega no e-mail.</p></div>{mexe && <Botao icone="novo" onClick={() => setEditar({ ...nova, id: novoId() })}>Nova pessoa</Botao>}</header>
      <div className="tabela-caixa"><table className="tabela responsiva"><thead><tr><th>Pessoa</th><th>Papel</th><th>Equipes</th><th>Contatos</th>{mexe && <th><span className="visualmente-oculto">Ações</span></th>}</tr></thead>
        <tbody>{estado.pessoas.map((p) => (
          <tr key={p.id} className="max-md:relative">
            <td className="max-md:!pr-12"><span className="fila"><Avatar nome={p.nome} /><span className="min-w-0"><strong className="t-corpo-m-forte">{p.nome}</strong>{p.id === eu.id && <span className="sec"> (você)</span>}<span className="t-legenda sec block quebra">{p.email}</span></span></span></td>
            <td data-r="Papel">{p.ativa ? PAPEL[p.papel][0] : <Etiqueta tom="neutro" icone="pausa">Sem acesso</Etiqueta>}</td>
            <td data-r="Equipes">{estado.equipes.filter((q) => q.membros.some((m) => m.pessoaId === p.id)).map((q) => q.nome).join(', ') || <span className="sec">Nenhuma</span>}</td>
            <td data-r="Contatos">{p.contatos.length ? plural(p.contatos.length, 'contato', 'contatos') : emEscala.has(p.id) && p.ativa ? <Etiqueta tom="critico" icone="erro">No plantão, sem contato</Etiqueta> : <span className="sec">Nenhum</span>}</td>
            {mexe && <td className="max-md:absolute max-md:top-2 max-md:right-2"><BotaoIcone icone="editar" rotulo={`Editar ${p.nome}`} onClick={() => setEditar(p)} /></td>}
          </tr>))}</tbody></table></div>
      {editar && <EditarPessoa pessoa={editar} aoFechar={() => setEditar(null)} />}
    </section>
  );
}

function EditarPessoa({ pessoa, aoFechar }: { pessoa: Pessoa; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const nova = !estado.pessoas.some((p) => p.id === pessoa.id);
  const f = useRascunho({ id: pessoa.id, nome: pessoa.nome, email: pessoa.email, papel: pessoa.papel, fuso: pessoa.fuso, ativa: pessoa.ativa });
  const escalas = estado.escalas.filter((e) => e.camadas.some((c) => c.participantes.includes(pessoa.id)));
  return (
    <Dialogo titulo={nova ? 'Nova pessoa' : `Editar ${pessoa.nome}`} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'pessoa.salvar', dados: f.r }, nova ? 'Pessoa criada. Peça para ela entrar e cadastrar os contatos.' : 'Pessoa salva.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <ErroGeral erros={f.erros} />
        <Texto rotulo="Nome" value={f.r.nome} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} autoFocus />
        <Texto rotulo="E-mail" type="email" value={f.r.email} onValor={(email) => f.mudar({ email })} erro={f.erros.email} ajuda="É com ele que a pessoa entra." />
        <div className="grade-campos">
          <Selecao rotulo="Papel" opcoes={(Object.keys(PAPEL) as Papel[]).map((p) => [p, PAPEL[p][0]])} value={f.r.papel} onValor={(p) => f.mudar({ papel: p as Papel })} ajuda={PAPEL[f.r.papel][1]} />
          <Selecao rotulo="Fuso" opcoes={opcoesDeFuso(f.r.fuso)} value={f.r.fuso} onValor={(fuso) => f.mudar({ fuso })} erro={f.erros.fuso} />
        </div>
        <Marcar rotulo="Pode entrar e ser avisada" marcado={f.r.ativa} onValor={(ativa) => f.mudar({ ativa })} />
        {!f.r.ativa && escalas.length > 0 && <Faixa tom="alerta" icone="atencao"><span>Ainda está em {escalas.map((e) => e.nome).join(', ')}. Tire da escala, senão o turno fica sem ninguém.</span></Faixa>}
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}
