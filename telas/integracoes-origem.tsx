'use client';
/** Assistente de cada ferramenta: criar a origem, pegar o endereço, configurar lá e testar. */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { novoId, usePlantao, useRascunho, type Segredos } from '@/components/plantao';
import { Area, Botao, Cabecalho, Codigo, Copiar, Dialogo, EstadoDoAlertaEtiqueta, Faixa, Icone, Marcar, Menu, Migalhas, Selecao, Texto } from '@/components/ui';
import { conector as doCatalogo, normalizar, porMapeamento, sugerirMapeamento, type Conector } from '@/lib/dominio/conectores/catalogo';
import type { Mapeamento, Origem } from '@/lib/dominio/tipos';
import { dataHora, haQuanto, minutosEmTexto } from '@/lib/formatos';
import { ErroGeral, Excluir, Rico, useNaUrl } from './comum-b';
import { calada, SituacaoDaOrigem } from './integracoes';
import { NOME_DA_SEVERIDADE } from './regras';

const aceitaToken = (c: Conector) => c.credencial === 'cabecalho' || c.credencial === 'assinatura';
const migalhas: [string, string][] = [['/integracoes', 'Integrações']];

/** Fictício: só para a demonstração mostrar a mesma tela. */
function inventar(n: number): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function useCredenciais() {
  const { demo, servidor, ajustar, urlBase, avisar } = usePlantao();
  return async (id: string, assinatura?: string): Promise<Segredos | null> => {
    if (demo) {
      if (assinatura) { ajustar((e) => { const o = e.origens.find((x) => x.id === id); if (o) o.temAssinatura = true; }); return {}; }
      const ident = inventar(32);
      ajustar((e) => { const o = e.origens.find((x) => x.id === id); if (o) o.final = ident.slice(-4); });
      return { endereco: `${urlBase}/api/v1/entrada/${ident}`, token: inventar(32) };
    }
    const r = await servidor!.credenciais(id, assinatura).catch(() => ({ ok: false as const, erro: 'Não conseguimos falar com o servidor. Tente de novo.', segredos: undefined }));
    if (!r.ok) { avisar(r.erro); return null; }
    return r.segredos ?? {};
  };
}

export function NovaOrigem({ conector, guardar }: { conector: Conector; guardar: (id: string, s: Segredos) => void }) {
  const { estado, pode } = usePlantao();
  const { ir } = useNaUrl();
  const gerar = useCredenciais();
  const [id] = useState(novoId);
  const livre = (n: string) => { let x = n; for (let i = 2; estado.origens.some((o) => o.nome.toLowerCase() === x.toLowerCase()); i++) x = `${n} ${i}`; return x; };
  const f = useRascunho({ id, nome: livre(conector.id === 'generico' ? 'Minha ferramenta' : conector.nome), conector: conector.id, ativa: true, servicoId: null as string | null, mapeamento: null as Mapeamento | null, exigeToken: conector.credencial === 'cabecalho', sinalDeVidaMin: null as number | null });
  const [gerando, setGerando] = useState(false);
  if (!pode({ tipo: 'origem.salvar', dados: f.r })) return <><Migalhas itens={migalhas} atual={conector.nome} /><Cabecalho titulo={conector.nome} sub={conector.resumo} /><Faixa tom="informacao" icone="info">Só um administrador conecta ferramentas.</Faixa></>;
  const criar = async () => {
    const r = await f.enviar({ tipo: 'origem.salvar', dados: f.r }, 'Origem criada. Agora configure a ferramenta.');
    if (!r.ok) return;
    setGerando(true);
    const s = await gerar(id);
    setGerando(false);
    if (s) guardar(id, s);
    ir({ origem: id }, true);
  };
  return (
    <>
      <Migalhas itens={[...migalhas, ['/integracoes?ver=catalogo', 'Catálogo']]} atual={conector.nome} />
      <Cabecalho titulo={`Conectar ${conector.id === 'generico' ? 'outra ferramenta' : conector.nome}`} sub={conector.resumo} />
      <div className="duas">
        <form className="cartao" noValidate onSubmit={(e) => { e.preventDefault(); void criar(); }}><div className="corpo pilha">
          <ErroGeral erros={f.erros} />
          <div className="grade-campos">
            <Texto rotulo="Nome da origem" value={f.r.nome} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} ajuda="Como ela aparece nos alertas e nas regras." autoFocus />
            <Selecao rotulo="Serviço quando a ferramenta não disser" vazio="Nenhum" opcoes={estado.servicos.map((s) => [s.id, s.nome])} value={f.r.servicoId ?? ''} onValor={(v) => f.mudar({ servicoId: v || null })} />
          </div>
          {conector.id === 'generico' && <Mapeador valor={f.r.mapeamento} erros={f.erros} onValor={(mapeamento) => f.mudar({ mapeamento })} />}
          <SinalDeVida valor={f.r.sinalDeVidaMin} erro={f.erros.sinalDeVidaMin} onValor={(sinalDeVidaMin) => f.mudar({ sinalDeVidaMin })} />
          {aceitaToken(conector) && <Marcar rotulo="Exigir token além do endereço" ajuda="Quem só tem o endereço não consegue mandar alerta." marcado={f.r.exigeToken} onValor={(exigeToken) => f.mudar({ exigeToken })} />}
          <div><Botao tipo="primario" type="submit" carregando={f.enviando || gerando}>Criar e ver o endereço</Botao></div>
        </div></form>
        <section className="cartao" aria-labelledby="depois"><header><h2 id="depois" className="t-titulo-4">O que você vai fazer depois</h2></header><div className="corpo pilha"><Passos conector={conector} /></div></section>
      </div>
    </>
  );
}

function Passos({ conector }: { conector: Conector }) {
  return (
    <>
      <ol className="passos">{conector.passos.map((p) => <li key={p}><p className="quebra"><Rico>{p.replace(' ao lado', '')}</Rico></p></li>)}</ol>
      <p className="t-legenda sec"><Rico>{conector.conferencia}</Rico> {conector.doc && <a href={conector.doc} target="_blank" rel="noreferrer">Documentação oficial</a>}</p>
    </>
  );
}

function SinalDeVida({ valor, onValor, erro }: { valor: number | null; onValor: (v: number | null) => void; erro?: string | undefined }) {
  return (
    <div className="pilha-p">
      <Marcar rotulo="Avisar se a ferramenta ficar em silêncio" ajuda="Abre um alerta quando nada chega no prazo. Bom para quem manda algo sempre, como um teste agendado." marcado={valor !== null} onValor={(v) => onValor(v ? 60 : null)} />
      {valor !== null && <Texto classe="max-w-60" rotulo="Prazo, em minutos" type="number" min={2} max={1_440} value={valor || ''} onValor={(v) => onValor(Number(v))} erro={erro && 'Use de 2 a 1.440 minutos.'} />}
    </div>
  );
}

const CAMPOS_DO_MAPA: [keyof Mapeamento, string, string?][] = [['titulo', 'Título'], ['chave', 'Chave que identifica o problema', 'Igual no disparo e na resolução.'], ['situacao', 'Situação'], ['valoresResolvido', 'Valores que significam resolvido', 'Separe por vírgula.'], ['severidade', 'Severidade'], ['descricao', 'Descrição'], ['recurso', 'Recurso afetado'], ['servico', 'Serviço'], ['link', 'Link'], ['lista', 'Lista de alertas', 'Preencha quando um envio traz vários.']];

function caminhos(v: unknown, prefixo = '', saida: string[] = [], nivel = 0): string[] {
  if (nivel > 5 || saida.length > 200 || !v || typeof v !== 'object') return saida;
  for (const [k, x] of Object.entries(v)) { const c = prefixo ? `${prefixo}.${k}` : k; saida.push(c); caminhos(x, c, saida, nivel + 1); }
  return saida;
}

export function Mapeador({ valor, onValor, erros }: { valor: Mapeamento | null; onValor: (m: Mapeamento) => void; erros: Record<string, string> }) {
  const [amostra, setAmostra] = useState(() => (valor ? '' : JSON.stringify(doCatalogo('generico').exemplos.disparado, null, 2)));
  const lido = useMemo(() => { if (!amostra.trim()) return { vazio: true as const }; try { return { corpo: JSON.parse(amostra) as unknown }; } catch { return { erro: 'Isto não é um JSON completo. Confira aspas e vírgulas.' }; } }, [amostra]);
  const mapa = valor ?? sugerirMapeamento('corpo' in lido ? lido.corpo : {});
  const previa = 'corpo' in lido ? porMapeamento(lido.corpo, mapa) : [];
  const item = 'corpo' in lido ? (mapa.lista ? (lido.corpo as Record<string, unknown[]>)[mapa.lista]?.[0] : Array.isArray(lido.corpo) ? lido.corpo[0] : lido.corpo) : null;
  const escrever = (t: string) => { setAmostra(t); try { onValor(sugerirMapeamento(JSON.parse(t))); } catch { /* continua com o último mapa até o JSON fechar */ } };
  return (
    <fieldset className="grupo-campos pilha"><legend>Ligar os campos</legend>
      <Area rotulo="Amostra do que a ferramenta envia" className="controle mono t-legenda" rows={8} spellCheck={false} value={amostra} onValor={escrever} erro={'erro' in lido ? lido.erro : undefined} ajuda="Cole um corpo real. A amostra não é guardada. Os campos abaixo são preenchidos com o que achamos." />
      <datalist id="caminhos-da-amostra">{caminhos(item).map((c) => <option key={c} value={c} />)}</datalist>
      <div className="grade-campos">{CAMPOS_DO_MAPA.map(([k, r, a]) => <Texto key={k} rotulo={r} className="controle mono" list={k === 'valoresResolvido' ? undefined : 'caminhos-da-amostra'} value={mapa[k]} onValor={(v) => onValor({ ...mapa, [k]: v })} erro={erros[`mapeamento.${k}`]} {...(a ? { ajuda: a } : {})} />)}</div>
      {'corpo' in lido && <div className="pilha-p" role="status"><h3 className="t-rotulo-m">Prévia</h3>{previa.length === 0 ? <p className="erro-campo"><Icone nome="erro" tamanho={16} />Nada foi lido desta amostra. Confira o título e a lista.</p> : previa.slice(0, 3).map((s, i) => (
        <dl key={i} className="definicoes">{([['Título', s.titulo], ['Situação', s.situacao === 'resolvido' ? 'Resolvido' : 'Disparado'], ['Severidade', NOME_DA_SEVERIDADE[s.severidade]], ['Chave', s.chave], ['Recurso', s.recurso], ['Serviço', s.servico]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="quebra">{v || <span className="sec">Vazio</span>}</dd></div>)}</dl>))}
      </div>}
    </fieldset>
  );
}

export function PaginaDaOrigem({ origem: o, segredos, guardar }: { origem: Origem; segredos: Segredos | undefined; guardar: (s: Segredos | null) => void }) {
  const { estado, eu, agora, pode, executar } = usePlantao();
  const { ir } = useNaUrl();
  const [dialogo, setDialogo] = useState<'editar' | 'trocar' | 'excluir' | 'assinatura' | null>(null);
  const c = doCatalogo(o.conector);
  const fechar = () => setDialogo(null);
  const dados = { id: o.id, nome: o.nome, conector: o.conector, ativa: o.ativa, servicoId: o.servicoId, mapeamento: o.mapeamento, exigeToken: o.exigeToken, sinalDeVidaMin: o.sinalDeVidaMin };
  const mexe = pode({ tipo: 'origem.salvar', dados });
  const recentes = estado.alertas.filter((a) => a.origemId === o.id).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 5);
  const muda = calada(o, agora);
  return (
    <>
      <Migalhas itens={migalhas} atual={o.nome} />
      <Cabecalho titulo={o.nome} sub={<span className="fila flex-wrap"><SituacaoDaOrigem origem={o} />{o.nome === c.nome ? c.resumo : c.nome}</span>}>
        {mexe && <><Botao icone="editar" onClick={() => setDialogo('editar')}>Editar</Botao>
          <Menu rotulo="Mais ações">{(f) => <>
            <button type="button" onClick={() => { f(); setDialogo('trocar'); }}><Icone nome="recarregar" />Trocar endereço e token</button>
            {c.credencial === 'assinatura' && <button type="button" onClick={() => { f(); setDialogo('assinatura'); }}><Icone nome="elo" />Trocar segredo da assinatura</button>}
            <button type="button" onClick={() => { f(); void executar({ tipo: 'origem.salvar', dados: { ...dados, ativa: !o.ativa } }, o.ativa ? 'Origem desligada. O que chegar é recusado.' : 'Origem ligada.'); }}><Icone nome={o.ativa ? 'pausa' : 'andamento'} />{o.ativa ? 'Desligar' : 'Ligar'}</button>
            <button type="button" onClick={() => { f(); setDialogo('excluir'); }}><Icone nome="lixo" />Excluir</button></>}</Menu></>}
      </Cabecalho>
      {muda && <Faixa tom="critico" icone="erro">Nada chega desta origem {o.ultimoSinalEm ? haQuanto(o.ultimoSinalEm, agora) : 'desde que foi criada'}. O prazo é de {minutosEmTexto(o.sinalDeVidaMin)}.</Faixa>}
      <div className="duas">
        <div className="pilha">
          {segredos?.endereco && <MostrarUmaVez segredos={segredos} exigeToken={o.exigeToken} aoFechar={() => guardar(null)} />}
          {c.credencial === 'assinatura' && !o.temAssinatura && mexe && <Faixa tom="alerta" icone="atencao"><span>{c.id === 'grafana' ? 'Para conferir a assinatura HMAC, guarde aqui o mesmo segredo que usar no Grafana.' : `Falta o segredo que ${c.nome === 'FeedSM' ? 'o FeedSM' : 'a ferramenta'} mostra. Sem ele, as chamadas são recusadas.`}</span><Botao onClick={() => setDialogo('assinatura')}>Guardar segredo</Botao></Faixa>}
          <section className="cartao" aria-labelledby="config"><header><h2 id="config" className="t-titulo-4">{c.id === 'generico' ? 'Configurar na ferramenta' : `Configurar em ${c.nome}`}</h2></header><div className="corpo pilha"><Passos conector={c} />
            {o.exigeToken && <p className="t-legenda sec">O token vai em <code className="chip mono">Authorization: Bearer</code>, em <code className="chip mono">X-OnCall-Token</code> ou como senha Basic.</p>}
            {c.modelo && <Codigo titulo={c.rotuloDoModelo ?? 'Modelo'} texto={c.modelo} />}</div></section>
          <Testar origem={o} conector={c} segredos={segredos} />
        </div>
        <aside className="pilha" aria-label="Resumo">
          <section className="cartao corpo"><dl className="pilha">
            <Item t="Último sinal">{o.recebidos && o.ultimoSinalEm ? dataHora(o.ultimoSinalEm, eu.fuso) : 'Nenhum ainda'}</Item>
            <Item t="Sinais recebidos">{o.recebidos.toLocaleString('pt-BR')}</Item>
            <Item t="Sinal de vida">{o.sinalDeVidaMin ? `Esperado a cada ${minutosEmTexto(o.sinalDeVidaMin)}` : 'Desligado'}</Item>
            <Item t="Endereço">{o.final ? <>Termina em <span className="mono">{o.final}</span></> : 'Ainda não gerado'}</Item>
            <Item t="Token">{o.exigeToken ? 'Exigido' : 'Não exigido'}</Item>
            {c.credencial === 'assinatura' && <Item t="Assinatura">{o.temAssinatura ? 'Conferida em cada chamada' : 'Sem segredo guardado'}</Item>}
            {c.credencial === 'sns' && <Item t="Assinatura">Certificado da AWS conferido em cada chamada</Item>}
            <Item t="Serviço padrão">{estado.servicos.find((s) => s.id === o.servicoId)?.nome ?? 'Nenhum'}</Item>
          </dl></section>
          <section className="cartao" aria-labelledby="recentes"><header><h2 id="recentes" className="t-titulo-4">Alertas recentes</h2><Link className="t-legenda" href={`/alertas?ver=todos&ferramenta=${o.conector}`}>Ver todos</Link></header>
            {recentes.length === 0 ? <p className="corpo sec">Nenhum alerta desta origem.</p> : <ul className="lista">{recentes.map((a) => <li key={a.id} className="pilha-p"><Link className="titulo-link" href={`/alertas/${a.numero}`}>{a.titulo}</Link><span className="fila flex-wrap t-legenda sec"><EstadoDoAlertaEtiqueta alerta={a} />{haQuanto(a.criadoEm, agora)}</span></li>)}</ul>}</section>
        </aside>
      </div>
      {dialogo === 'editar' && <EditarOrigem dados={dados} conector={c} aoFechar={fechar} />}
      {dialogo === 'trocar' && <Trocar origem={o} guardar={guardar} aoFechar={fechar} />}
      {dialogo === 'assinatura' && <Assinatura origem={o} conector={c} guardar={guardar} aoFechar={fechar} />}
      {dialogo === 'excluir' && <Excluir colecao="origem" id={o.id} nome={o.nome} efeito="O endereço para de funcionar na hora. Os alertas que já chegaram continuam no histórico." aoFechar={fechar} aoExcluir={() => ir({}, true)} />}
    </>
  );
}
const Item = ({ t, children }: { t: string; children: React.ReactNode }) => <div><dt className="t-legenda sec">{t}</dt><dd className="quebra">{children}</dd></div>;

function MostrarUmaVez({ segredos, exigeToken, aoFechar }: { segredos: Segredos; exigeToken: boolean; aoFechar: () => void }) {
  const { demo } = usePlantao();
  return (
    <section className="cartao" aria-labelledby="uma-vez">
      <header><div><h2 id="uma-vez" className="t-titulo-4">Copie agora</h2><p className="t-legenda sec">Não dá para ver de novo depois de sair desta tela.{demo && ' Na demonstração, o endereço é fictício e não recebe nada.'}</p></div></header>
      <div className="corpo pilha">
        {([['Endereço', segredos.endereco], ['Token', exigeToken ? segredos.token : undefined]] as const).map(([r, v]) => v && (
          <div key={r} className="pilha-p"><span className="t-rotulo-m">{r}</span><div className="fila items-start flex-wrap"><code className="mono quebra flex-1 min-w-0 basis-60">{v}</code><Copiar texto={v} rotulo={`Copiar ${r.toLowerCase()}`} /></div></div>))}
        <div><Botao icone="certo" onClick={aoFechar}>Já copiei</Botao></div>
      </div>
    </section>
  );
}

function Testar({ origem: o, conector: c, segredos }: { origem: Origem; conector: Conector; segredos: Segredos | undefined }) {
  const { demo, simular, avisar, pode } = usePlantao();
  const [feito, setFeito] = useState<{ situacao: 'disparado' | 'resolvido'; numero: string | null } | null>(null);
  const [qual, setQual] = useState<'disparado' | 'resolvido'>('disparado');
  // O exemplo do genérico só serve para quem usa os mesmos campos; nos outros, a prévia mostra o que foi lido.
  const enviar = (s: 'disparado' | 'resolvido') => {
    const sinais = normalizar(c.id, c.exemplos[s], o.mapeamento);
    if (sinais.length === 0) { avisar('O exemplo não traz os campos deste mapeamento.'); return; }
    setQual(s);
    setFeito({ situacao: s, numero: simular(o.id, c.id, sinais) });
  };
  const corpo = JSON.stringify(c.exemplos[qual], null, 2);
  const endereco = `${segredos?.endereco ?? 'ENDERECO_DESTA_ORIGEM'}${c.id === 'opentelemetry' ? '/v1/logs' : ''}`;
  if (!pode({ tipo: 'regra.mover', id: 'x', para: 'cima' })) return null;
  return (
    <section className="cartao" aria-labelledby="testar"><header><div><h2 id="testar" className="t-titulo-4">Testar</h2><p className="t-legenda sec">{demo ? 'Faz de conta que a ferramenta mandou o exemplo abaixo.' : 'O teste abre um alerta de verdade e avisa quem está de plantão.'}</p></div></header>
      <div className="corpo pilha">
        {demo ? <div className="fila flex-wrap"><Botao icone="sirene" disabled={!o.ativa} onClick={() => enviar('disparado')}>Enviar disparo</Botao><Botao icone="ok" disabled={!o.ativa} onClick={() => enviar('resolvido')}>Enviar resolução</Botao></div>
          : <div className="fila flex-wrap"><Botao aria-pressed={qual === 'disparado'} onClick={() => setQual('disparado')}>Ver disparo</Botao><Botao aria-pressed={qual === 'resolvido'} onClick={() => setQual('resolvido')}>Ver resolução</Botao></div>}
        <div role="status">{feito && <Faixa tom="sucesso" icone="ok"><span>{feito.situacao === 'resolvido' ? 'Resolução recebida. O alerta aberto pelo exemplo foi fechado.' : feito.numero ? <>Recebido. Virou o <Link href={`/alertas/${feito.numero}`} className="mono">{feito.numero}</Link>.</> : 'Recebido.'}</span></Faixa>}</div>
        {!demo && (c.credencial === 'sns' || (c.credencial === 'assinatura' && !o.exigeToken) ? <p>{c.nome} assina cada chamada, então o teste precisa sair de lá. Use o envio de teste da própria ferramenta.</p>
          : <Codigo titulo="No terminal" texto={`curl -X POST '${endereco}' \\\n  -H 'Content-Type: application/json' \\\n${o.exigeToken ? `  -H 'Authorization: Bearer ${segredos?.token ?? 'TOKEN_DESTA_ORIGEM'}' \\\n` : ''}  -d '${corpo.replace(/'/g, "'\\''")}'`} />)}
        <Codigo titulo={qual === 'disparado' ? 'Exemplo de disparo' : 'Exemplo de resolução'} texto={corpo} />
      </div>
    </section>
  );
}

type Dados = Pick<Origem, 'id' | 'nome' | 'conector' | 'ativa' | 'servicoId' | 'mapeamento' | 'exigeToken' | 'sinalDeVidaMin'>;
function EditarOrigem({ dados, conector, aoFechar }: { dados: Dados; conector: Conector; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const f = useRascunho(dados);
  return (
    <Dialogo titulo={`Editar ${dados.nome}`} aoFechar={aoFechar} largo={conector.id === 'generico'}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'origem.salvar', dados: f.r }, 'Origem salva.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <ErroGeral erros={f.erros} />
        <Texto rotulo="Nome da origem" value={f.r.nome} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} autoFocus />
        <Selecao rotulo="Serviço quando a ferramenta não disser" vazio="Nenhum" opcoes={estado.servicos.map((s) => [s.id, s.nome])} value={f.r.servicoId ?? ''} onValor={(v) => f.mudar({ servicoId: v || null })} />
        {conector.id === 'generico' && <Mapeador valor={f.r.mapeamento} erros={f.erros} onValor={(mapeamento) => f.mudar({ mapeamento })} />}
        <SinalDeVida valor={f.r.sinalDeVidaMin} erro={f.erros.sinalDeVidaMin} onValor={(sinalDeVidaMin) => f.mudar({ sinalDeVidaMin })} />
        {aceitaToken(conector) && <Marcar rotulo="Exigir token além do endereço" marcado={f.r.exigeToken} onValor={(exigeToken) => f.mudar({ exigeToken })} />}
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}
function Trocar({ origem, guardar, aoFechar }: { origem: Origem; guardar: (s: Segredos) => void; aoFechar: () => void }) {
  const gerar = useCredenciais();
  const [enviando, setEnviando] = useState(false);
  return (
    <Dialogo titulo="Trocar endereço e token" aoFechar={aoFechar}><div className="pilha">
      <p>O endereço e o token de agora param de funcionar na hora. {origem.nome} fica sem mandar alerta até você colar os novos lá.</p>
      <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="critico" icone="recarregar" carregando={enviando} onClick={() => { setEnviando(true); void gerar(origem.id).then((s) => { setEnviando(false); if (s) { guardar(s); aoFechar(); } }); }}>Trocar agora</Botao></div>
    </div></Dialogo>
  );
}
function Assinatura({ origem, conector, guardar, aoFechar }: { origem: Origem; conector: Conector; guardar: (s: Segredos) => void; aoFechar: () => void }) {
  const gerar = useCredenciais();
  const { avisar } = usePlantao();
  const [v, setV] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const salvar = async () => {
    if (v.trim().length < 8) { setErro('Cole o segredo inteiro. Ele tem pelo menos 8 caracteres.'); return; }
    setEnviando(true);
    const s = await gerar(origem.id, v.trim());
    setEnviando(false);
    if (s) { if (s.endereco) guardar(s); avisar('Segredo guardado.'); aoFechar(); }
  };
  return (
    <Dialogo titulo="Segredo da assinatura" aoFechar={aoFechar}><form className="pilha" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <Texto rotulo={conector.id === 'sentry' ? 'Client Secret' : conector.id === 'feedsm' ? 'Segredo que o FeedSM mostrou' : 'Segredo'} type="password" autoComplete="off" value={v} onValor={(x) => { setV(x); setErro(''); }} erro={erro} ajuda="Guardamos cifrado. Ninguém consegue ler depois, só trocar." autoFocus />
      <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={enviando}>Guardar</Botao></div>
    </form></Dialogo>
  );
}
