'use client';
import { useState } from 'react';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { Botao, BotaoIcone, Dialogo, Etiqueta, Icone, Marcar, Menu, PrioridadeEtiqueta, Segmentos, Selecao, Texto, Vazio } from '@/components/ui';
import { nomeDoConector } from '@/lib/dominio/conectores/catalogo';
import { sinal } from '@/lib/dominio/conectores/leitura';
import { rotear } from '@/lib/dominio/roteamento';
import { CAMPOS_DE_REGRA, OPERADORES, SEVERIDADES, type CampoDeRegra, type Condicao, type Estado, type Operador, type Prioridade, type Regra, type Severidade } from '@/lib/dominio/tipos';
import { ErroGeral, Excluir } from './comum-b';
import { OPCOES_DE_PRIORIDADE } from './novo-alerta';

const CAMPO: Record<CampoDeRegra, string> = { titulo: 'título', descricao: 'descrição', recurso: 'recurso', servico: 'serviço informado', ambiente: 'ambiente', severidade: 'severidade', ferramenta: 'ferramenta', origem: 'origem', etiqueta: 'etiqueta' };
const OPERADOR: Record<Operador, string> = { igual: 'é igual a', diferente: 'é diferente de', contem: 'contém', nao_contem: 'não contém', comeca: 'começa com', expressao: 'casa com a expressão', existe: 'existe' };
export const NOME_DA_SEVERIDADE: Record<Severidade, string> = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa', informativa: 'Informativa' };

function frase(r: Regra): string {
  const p = r.condicoes.map((c) => `${CAMPO[c.campo]}${c.campo === 'etiqueta' ? ` ${c.chave}` : ''} ${OPERADOR[c.operador]}${c.operador === 'existe' ? '' : ` "${c.campo === 'ferramenta' ? nomeDoConector(c.valor) : c.valor}"`}`);
  return `Quando ${p.join(r.juncao === 'todas' ? ' e ' : ' ou ')}`;
}
function efeitos(e: Estado, r: Regra): string[] {
  const n = (l: { id: string; nome: string }[], x: string | null) => l.find((y) => y.id === x)?.nome;
  return [r.servicoId && `vai para ${n(e.servicos, r.servicoId)}`, r.equipeId && `equipe ${n(e.equipes, r.equipeId)}`, r.politicaId && `usa ${n(e.politicas, r.politicaId)}`, r.prioridade && `prioridade ${r.prioridade}`, r.silenciar && 'não avisa ninguém', r.abrirIncidente && 'abre incidente no FeedSM'].filter((x): x is string => !!x);
}

export function Regras() {
  const { estado, executar, pode } = usePlantao();
  const [editar, setEditar] = useState<Regra | null>(null);
  const [excluir, setExcluir] = useState<Regra | null>(null);
  const [casou, setCasou] = useState<string | null>(null);
  const lista = [...estado.regras].sort((a, b) => a.ordem - b.ordem);
  const mexe = pode({ tipo: 'regra.mover', id: 'x', para: 'cima' });
  const nova = () => setEditar({ id: novoId(), nome: '', ordem: (lista.at(-1)?.ordem ?? -1) + 1, ativa: true, juncao: 'todas', condicoes: [{ campo: 'titulo', chave: '', operador: 'contem', valor: '' }], servicoId: null, equipeId: null, politicaId: null, prioridade: null, silenciar: false, abrirIncidente: false });
  return (
    <div className="duas">
      <section className="cartao" aria-labelledby="regras">
        <header><div><h2 id="regras" className="t-titulo-4">Regras, na ordem</h2><p className="t-legenda sec">Vale a primeira que casar. As outras não são lidas.</p></div>{mexe && <Botao icone="novo" onClick={nova}>Nova regra</Botao>}</header>
        {lista.length === 0 ? <Vazio icone="rota" titulo="Nenhuma regra"><p className="sec">Sem regra, o alerta segue o nome do serviço, a origem e a severidade que a ferramenta mandou.</p></Vazio> : (
          <ol className="lista">{lista.map((r, i) => (
            <li key={r.id} className="linha" data-casou={casou === r.id ? 'sim' : undefined}>
              <span className="num sec">{i + 1}</span>
              <div className="cresce pilha-p">
                <p className="fila flex-wrap"><strong className="font-seminegrito">{r.nome}</strong>{!r.ativa && <Etiqueta tom="neutro" icone="pausa">Desligada</Etiqueta>}{casou === r.id && <Etiqueta tom="informacao" icone="certo">Casa com o teste</Etiqueta>}</p>
                <p className="t-legenda sec quebra">{frase(r)}: {efeitos(estado, r).join(', ') || 'segue sem mudança'}.</p>
              </div>
              {mexe && <span className="fila gap-0">
                <span className="so-largo flex"><span className={i === 0 ? 'opacity-35' : ''}><BotaoIcone icone="sobe" rotulo={`Subir ${r.nome}`} aria-disabled={i === 0 || undefined} onClick={() => { if (i) void executar({ tipo: 'regra.mover', id: r.id, para: 'cima' }, `${r.nome} subiu.`); }} /></span>
                  <span className={i === lista.length - 1 ? 'opacity-35' : ''}><BotaoIcone icone="desce" rotulo={`Descer ${r.nome}`} aria-disabled={i === lista.length - 1 || undefined} onClick={() => { if (i < lista.length - 1) void executar({ tipo: 'regra.mover', id: r.id, para: 'baixo' }, `${r.nome} desceu.`); }} /></span></span>
                <Menu rotulo={`Ações de ${r.nome}`}>{(f) => <>
                  <button type="button" onClick={() => { f(); setEditar(r); }}><Icone nome="editar" />Editar</button>
                  {i > 0 && <button type="button" onClick={() => { f(); void executar({ tipo: 'regra.mover', id: r.id, para: 'cima' }, `${r.nome} subiu.`); }}><Icone nome="sobe" />Subir</button>}
                  {i < lista.length - 1 && <button type="button" onClick={() => { f(); void executar({ tipo: 'regra.mover', id: r.id, para: 'baixo' }, `${r.nome} desceu.`); }}><Icone nome="desce" />Descer</button>}
                  <button type="button" onClick={() => { f(); void executar({ tipo: 'regra.salvar', dados: { ...r, ativa: !r.ativa } }, r.ativa ? 'Regra desligada.' : 'Regra ligada.'); }}><Icone nome={r.ativa ? 'pausa' : 'andamento'} />{r.ativa ? 'Desligar' : 'Ligar'}</button>
                  <button type="button" onClick={() => { f(); setExcluir(r); }}><Icone nome="lixo" />Excluir</button></>}</Menu>
              </span>}
            </li>))}
          </ol>)}
      </section>
      <Simulador aoCasar={setCasou} />
      {editar && <EditarRegra regra={editar} aoFechar={() => setEditar(null)} />}
      {excluir && <Excluir colecao="regra" id={excluir.id} nome={excluir.nome} efeito="Os próximos alertas passam a seguir a regra seguinte que casar." aoFechar={() => setExcluir(null)} />}
    </div>
  );
}

/** Usa a mesma função da entrada, então o que aparece aqui é o que vai acontecer. */
function Simulador({ aoCasar }: { aoCasar: (id: string | null) => void }) {
  const { estado } = usePlantao();
  const [s, setS] = useState({ titulo: 'Erros no pagamento por cartão', servico: '', recurso: '', ambiente: 'producao', severidade: 'alta' as Severidade, origemId: '', chave: '', valor: '' });
  const [feito, setFeito] = useState(false);
  const mudar = (p: Partial<typeof s>) => { setS({ ...s, ...p }); setFeito(false); aoCasar(null); };
  const origem = estado.origens.find((o) => o.id === s.origemId);
  const d = rotear(estado, sinal({ chave: 'teste', titulo: s.titulo, servico: s.servico, recurso: s.recurso, ambiente: s.ambiente, severidade: s.severidade, etiquetas: s.chave ? { [s.chave]: s.valor } : {} }), origem?.conector ?? 'proprio', s.origemId || null);
  const nome = (l: { id: string; nome: string }[], x: string | null) => l.find((y) => y.id === x)?.nome;
  return (
    <section className="cartao" aria-labelledby="simulador">
      <header><div><h2 id="simulador" className="t-titulo-4">Testar um alerta</h2><p className="t-legenda sec">Mostra o caminho sem avisar ninguém.</p></div></header>
      <form className="corpo pilha" onSubmit={(e) => { e.preventDefault(); setFeito(true); aoCasar(d.regra?.id ?? null); }}>
        <Texto rotulo="Título" value={s.titulo} onValor={(titulo) => mudar({ titulo })} required />
        <Selecao rotulo="Origem" vazio="Qualquer uma" opcoes={estado.origens.map((o) => [o.id, o.nome])} value={s.origemId} onValor={(origemId) => mudar({ origemId })} />
        <Texto rotulo="Serviço informado" value={s.servico} onValor={(servico) => mudar({ servico })} list="servicos-do-teste" /><datalist id="servicos-do-teste">{estado.servicos.map((x) => <option key={x.id} value={x.nome} />)}</datalist>
        <div className="em-linha">
          <Texto rotulo="Ambiente" value={s.ambiente} onValor={(ambiente) => mudar({ ambiente })} />
          <Selecao rotulo="Severidade" opcoes={SEVERIDADES.map((x) => [x, NOME_DA_SEVERIDADE[x]])} value={s.severidade} onValor={(v) => mudar({ severidade: v as Severidade })} />
          <Texto rotulo="Etiqueta" placeholder="regiao" value={s.chave} onValor={(chave) => mudar({ chave })} />
          <Texto rotulo="Valor dela" placeholder="sa-east-1" value={s.valor} onValor={(valor) => mudar({ valor })} />
        </div>
        <div><Botao type="submit" icone="andamento">Testar</Botao></div>
        <div role="status">{feito && <dl className="pilha-p border-t border-borda-sutil pt-4">
          <Par t="Regra que casou">{d.regra?.nome ?? 'Nenhuma'}</Par>
          <Par t="Serviço">{nome(estado.servicos, d.servicoId) ?? 'Nenhum'}</Par>
          <Par t="Equipe">{nome(estado.equipes, d.equipeId) ?? 'Nenhuma'}</Par>
          <Par t="Escalonamento">{d.silenciar ? 'Ninguém é avisado' : nome(estado.politicas, d.politicaId) ?? 'Nenhum: ninguém seria avisado'}</Par>
          <Par t="Prioridade"><PrioridadeEtiqueta p={d.prioridade} /></Par>
          <Par t="Incidente no FeedSM">{estado.config.feedsm.ativo && !d.silenciar && (d.abrirIncidente || estado.config.feedsm.prioridades.includes(d.prioridade)) ? 'Abre sozinho' : 'Não abre'}</Par>
        </dl>}</div>
      </form>
    </section>
  );
}
const Par = ({ t, children }: { t: string; children: React.ReactNode }) => <div className="fila justify-between"><dt className="t-legenda sec">{t}</dt><dd className="t-corpo-m-forte text-right">{children}</dd></div>;

function EditarRegra({ regra, aoFechar }: { regra: Regra; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const f = useRascunho(regra);
  const novo = !estado.regras.some((x) => x.id === regra.id);
  const mudar = (i: number, p: Partial<Condicao>) => f.mudar({ condicoes: f.r.condicoes.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const ferramentas = [...new Set(estado.origens.map((o) => o.conector))].map((x) => [x, nomeDoConector(x)] as const);
  return (
    <Dialogo titulo={novo ? 'Nova regra' : `Editar ${regra.nome}`} aoFechar={aoFechar} largo>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'regra.salvar', dados: f.r }, 'Regra salva.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <ErroGeral erros={f.erros} />
        <Texto rotulo="Nome" placeholder="Pagamento é sempre crítico" value={f.r.nome} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} autoFocus />
        <fieldset className="grupo-campos pilha"><legend>Quando</legend>
          <div><Segmentos rotulo="Como juntar as condições" opcoes={[['todas', 'Todas casam'], ['qualquer', 'Qualquer uma casa']]} valor={f.r.juncao} onValor={(v) => f.mudar({ juncao: v as Regra['juncao'] })} /></div>
          {f.r.condicoes.map((c, i) => (
            <div key={i} className="em-linha items-start">
              <Selecao rotulo="Campo" opcoes={CAMPOS_DE_REGRA.map((x) => [x, CAMPO[x]])} value={c.campo} onValor={(v) => mudar(i, { campo: v as CampoDeRegra, valor: '', chave: '' })} />
              {c.campo === 'etiqueta' && <Texto rotulo="Nome da etiqueta" value={c.chave} onValor={(chave) => mudar(i, { chave })} erro={f.erros[`condicoes.${i}.chave`]} />}
              <Selecao rotulo="Comparação" opcoes={OPERADORES.map((x) => [x, OPERADOR[x]])} value={c.operador} onValor={(v) => mudar(i, { operador: v as Operador })} />
              {c.operador !== 'existe' && (c.campo === 'ferramenta' && (c.operador === 'igual' || c.operador === 'diferente')
                ? <Selecao rotulo="Valor" vazio="Escolha" opcoes={ferramentas} value={c.valor} onValor={(valor) => mudar(i, { valor })} erro={f.erros[`condicoes.${i}.valor`]} />
                : c.campo === 'severidade' ? <Selecao rotulo="Valor" vazio="Escolha" opcoes={SEVERIDADES.map((x) => [x, NOME_DA_SEVERIDADE[x]])} value={c.valor} onValor={(valor) => mudar(i, { valor })} erro={f.erros[`condicoes.${i}.valor`]} />
                  : <Texto rotulo="Valor" value={c.valor} onValor={(valor) => mudar(i, { valor })} erro={f.erros[`condicoes.${i}.valor`]} />)}
              {f.r.condicoes.length > 1 && <span className="self-end"><BotaoIcone icone="lixo" rotulo={`Tirar a condição ${i + 1}`} onClick={() => f.mudar({ condicoes: f.r.condicoes.filter((_, j) => j !== i) })} /></span>}
            </div>))}
          {f.r.condicoes.length < 10 && <div><Botao tipo="terciario" icone="novo" onClick={() => f.mudar({ condicoes: [...f.r.condicoes, { campo: 'titulo', chave: '', operador: 'contem', valor: '' }] })}>Outra condição</Botao></div>}
        </fieldset>
        <fieldset className="grupo-campos pilha"><legend>Fazer</legend>
          <div className="grade-campos">
            <Selecao rotulo="Serviço" vazio="Não mudar" opcoes={estado.servicos.map((x) => [x.id, x.nome])} value={f.r.servicoId ?? ''} onValor={(v) => f.mudar({ servicoId: v || null })} />
            <Selecao rotulo="Prioridade" vazio="Não mudar" opcoes={OPCOES_DE_PRIORIDADE} value={f.r.prioridade ?? ''} onValor={(v) => f.mudar({ prioridade: (v || null) as Prioridade | null })} />
            <Selecao rotulo="Equipe" vazio="A do serviço" opcoes={estado.equipes.map((x) => [x.id, x.nome])} value={f.r.equipeId ?? ''} onValor={(v) => f.mudar({ equipeId: v || null })} />
            <Selecao rotulo="Escalonamento" vazio="O do serviço ou da equipe" opcoes={estado.politicas.map((x) => [x.id, x.nome])} value={f.r.politicaId ?? ''} onValor={(v) => f.mudar({ politicaId: v || null })} />
          </div>
          <Marcar rotulo="Não avisar ninguém" ajuda="O alerta entra na lista como silenciado." marcado={f.r.silenciar} onValor={(silenciar) => f.mudar({ silenciar })} />
          <Marcar rotulo="Abrir incidente no FeedSM" marcado={f.r.abrirIncidente} onValor={(abrirIncidente) => f.mudar({ abrirIncidente })} />
        </fieldset>
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}
