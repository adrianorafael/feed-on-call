'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePlantao, type Segredos } from '@/components/plantao';
import { Abas, BotaoLink, Cabecalho, Etiqueta, Icone, Texto, Vazio } from '@/components/ui';
import { CATALOGO, nomeDoConector, type Conector } from '@/lib/dominio/conectores/catalogo';
import { MINUTO, type Origem } from '@/lib/dominio/tipos';
import { haQuanto } from '@/lib/formatos';
import { Canais } from './integracoes-canais';
import { FeedSM } from './integracoes-feedsm';
import { NovaOrigem, PaginaDaOrigem } from './integracoes-origem';
import { useNaUrl } from './comum-b';

const GRUPOS: Conector['grupo'][] = ['Monitoramento', 'Nuvem', 'Aplicação e logs', 'Padrões abertos', 'Outros'];
export const sigla = (nome: string) => { const p = nome.replace(/[()]/g, '').split(/\s+/); return (p.length > 1 ? p[0]![0]! + p[1]![0]! : nome.slice(0, 2)).toUpperCase(); };
export const calada = (o: Origem, agora: number) => o.ativa && o.sinalDeVidaMin !== null && agora - Date.parse(o.ultimoSinalEm ?? o.criadaEm) > o.sinalDeVidaMin * MINUTO;

export function Integracoes() {
  const { estado } = usePlantao();
  const { ler, ir } = useNaUrl();
  // Endereço e token só existem aqui, até a pessoa sair da tela.
  const [segredos, setSegredos] = useState<Record<string, Segredos>>({});
  const guardar = (id: string, s: Segredos | null) => setSegredos((x) => { const n = { ...x }; if (s) n[id] = { ...n[id], ...s }; else delete n[id]; return n; });
  const ver = ler('ver') || 'entrada';
  const origem = estado.origens.find((o) => o.id === ler('origem'));
  const ferramenta = CATALOGO.find((c) => c.id === ler('ferramenta'));
  if (origem) return <PaginaDaOrigem key={origem.id} origem={origem} segredos={segredos[origem.id]} guardar={(s) => guardar(origem.id, s)} />;
  if (ferramenta) return <NovaOrigem key={ferramenta.id} conector={ferramenta} guardar={guardar} />;
  return (
    <>
      <Cabecalho titulo="Integrações" sub="De onde os alertas chegam e por onde os avisos saem.">{ver === 'entrada' && <BotaoLink tipo="primario" icone="novo" href="/integracoes?ver=catalogo">Conectar ferramenta</BotaoLink>}</Cabecalho>
      <Abas rotulo="Integrações" atual={ver} onAba={(v) => ir({ ver: v === 'entrada' ? '' : v }, true)} abas={[['entrada', 'Entrada', estado.origens.length], ['catalogo', 'Catálogo', CATALOGO.length], ['saida', 'Canais de saída', estado.canais.length], ['feedsm', 'FeedSM']]}>
      {ver === 'catalogo' ? <Catalogo /> : ver === 'saida' ? <Canais /> : ver === 'feedsm' ? <FeedSM /> : <Entrada />}
      </Abas>
    </>
  );
}

export function SituacaoDaOrigem({ origem }: { origem: Origem }) {
  const { agora } = usePlantao();
  if (!origem.ativa) return <Etiqueta tom="neutro" icone="pausa">Desligada</Etiqueta>;
  if (calada(origem, agora)) return <Etiqueta tom="critico" icone="erro">Em silêncio</Etiqueta>;
  if (!origem.final) return <Etiqueta tom="alerta" icone="atencao">Sem endereço</Etiqueta>;
  if (!origem.recebidos) return <Etiqueta tom="alerta" icone="ponto">Aguardando</Etiqueta>;
  return <Etiqueta tom="sucesso" icone="ok">Recebendo</Etiqueta>;
}

function Entrada() {
  const { estado, agora } = usePlantao();
  return (
    <section className="cartao" aria-label="Origens conectadas">
      {estado.origens.length === 0 ? <Vazio icone="plugue" titulo="Nenhuma ferramenta conectada"><p className="sec">Escolha a sua no catálogo. Leva uns minutos e dá para testar com um exemplo.</p><Link href="/integracoes?ver=catalogo">Abrir o catálogo</Link></Vazio> : (
        <div className="tabela-caixa"><table className="tabela responsiva">
          <thead><tr><th>Origem</th><th>Situação</th><th>Último sinal</th><th>Sinal de vida</th><th className="dir">Recebidos</th></tr></thead>
          <tbody>{estado.origens.map((o) => (
            <tr key={o.id}>
              <td><span className="fila"><span className="sigla" aria-hidden="true">{sigla(nomeDoConector(o.conector))}</span><span><Link className="titulo-link" href={`/integracoes?origem=${o.id}`}>{o.nome}</Link>{o.nome !== nomeDoConector(o.conector) && <span className="t-legenda sec block">{nomeDoConector(o.conector)}</span>}</span></span></td>
              <td><SituacaoDaOrigem origem={o} /></td>
              <td data-r="Último sinal">{o.recebidos && o.ultimoSinalEm ? haQuanto(o.ultimoSinalEm, agora) : 'Nenhum ainda'}</td>
              <td data-r="Sinal de vida">{o.sinalDeVidaMin ? `A cada ${o.sinalDeVidaMin} min` : <span className="sec">Desligado</span>}</td>
              <td data-r="Recebidos" className="dir">{o.recebidos.toLocaleString('pt-BR')}</td>
            </tr>))}</tbody>
        </table></div>)}
    </section>
  );
}

function Catalogo() {
  const { estado } = usePlantao();
  const [busca, setBusca] = useState('');
  const limpo = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const achados = CATALOGO.filter((c) => limpo(`${c.nome} ${c.resumo} ${c.grupo}`).includes(limpo(busca.trim())));
  return (
    <div className="pilha">
      <div className="filtros"><Texto rotulo="Buscar ferramenta" classe="busca" type="search" placeholder="Zabbix, CloudWatch, Sentry" value={busca} onValor={setBusca} autoFocus /></div>
      {achados.length === 0 && <Vazio icone="busca" titulo="Não temos um conector com este nome"><p className="sec">Quase toda ferramenta que manda webhook em JSON funciona: cole uma amostra e ligue os campos.</p><Link href="/integracoes?ferramenta=generico">Conectar outra ferramenta</Link></Vazio>}
      {GRUPOS.map((g) => { const l = achados.filter((c) => c.grupo === g); return l.length > 0 && (
        <section key={g} className="pilha-p" aria-label={g}><h2 className="t-titulo-4">{g}</h2>
          <ul className="catalogo">{l.map((c) => { const n = estado.origens.filter((o) => o.conector === c.id).length; return (
            <li key={c.id}><Link href={`/integracoes?ferramenta=${c.id}`}><span className="sigla" aria-hidden="true">{sigla(c.nome)}</span><span className="min-w-0 flex-1"><strong className="t-corpo-m-forte">{c.nome}</strong><span className="t-legenda sec block">{c.resumo}</span></span>{n > 0 && <span className="chip"><Icone nome="certo" tamanho={16} />{n === 1 ? 'Conectada' : `${n} origens`}</span>}</Link></li>); })}</ul>
        </section>); })}
    </div>
  );
}
