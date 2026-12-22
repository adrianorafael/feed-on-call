'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlantao } from '@/components/plantao';
import { Avatar, Cabecalho, Faixa, NOME_DO_MEIO, Segmentos, Selecao, Vazio } from '@/components/ui';
import { NOME_DA_PRIORIDADE } from '@/lib/dominio/mensagens';
import { relatorio } from '@/lib/dominio/metricas';
import { dataDe } from '@/lib/dominio/tempo';
import { DIA, PRIORIDADES, TETO_DA_TELA } from '@/lib/dominio/tipos';
import { minutosEmTexto, plural } from '@/lib/formatos';
import { useNaUrl } from './comum-b';

type R = ReturnType<typeof relatorio>;

export function Relatorios() {
  const { estado, agora, demo } = usePlantao();
  const { ler, ir } = useNaUrl();
  const dias = [7, 14, 30, 90].includes(Number(ler('dias'))) ? Number(ler('dias')) : 14;
  const equipe = estado.equipes.find((q) => q.id === ler('equipe'))?.id ?? null;
  // Recalcula por minuto, não a cada batida do relógio.
  const minuto = Math.floor(agora / 60_000) * 60_000;
  const r = useMemo(() => relatorio(estado, minuto, dias, equipe), [estado, minuto, dias, equipe]);
  return (
    <>
      <Cabecalho titulo="Relatórios" sub={`Últimos ${dias} dias${equipe ? `, equipe ${estado.equipes.find((q) => q.id === equipe)?.nome}` : ''}.`} />
      <div className="filtros">
        <div className="flex flex-none flex-col items-start gap-1.5 max-md:col-span-full [&_button]:whitespace-nowrap lg:[&_button]:!min-h-7.5"><span className="campo-rotulo">Período</span><Segmentos rotulo="Período" opcoes={[['7', '7 dias'], ['14', '14 dias'], ['30', '30 dias'], ['90', '90 dias']]} valor={String(dias)} onValor={(v) => ir({ dias: v })} /></div>
        <Selecao rotulo="Equipe" vazio="Todas" opcoes={estado.equipes.map((q) => [q.id, q.nome])} value={equipe ?? ''} onValor={(v) => ir({ equipe: v })} />
      </div>
      {!demo && estado.alertas.length >= TETO_DA_TELA && Date.parse(estado.alertas.reduce((m, a) => (a.criadoEm < m ? a.criadoEm : m), estado.alertas[0]!.criadoEm)) > agora - dias * DIA && <Faixa tom="alerta" icone="info">O período tem mais alertas do que esta tela carrega. Os números cobrem só os {TETO_DA_TELA.toLocaleString('pt-BR')} mais recentes.</Faixa>}
      {r.total === 0 ? <section className="cartao"><Vazio icone="grafico" titulo="Nenhum alerta neste período"><p className="sec">Aumente o período ou escolha outra equipe.</p></Vazio></section> : <>
        <section className="cartao" aria-label="Resumo do período"><div className="indicadores">
          <Numero t="Tempo até assumir, mediana" v={minutosEmTexto(r.assumir.mediana)} s={r.assumir.media === null ? 'Ninguém assumiu ainda' : `Média de ${minutosEmTexto(r.assumir.media)}`} />
          <Numero t="Tempo até resolver, mediana" v={minutosEmTexto(r.resolver.mediana)} s={r.resolver.media === null ? 'Nada foi resolvido ainda' : `Média de ${minutosEmTexto(r.resolver.media)}`} />
          <Numero t="Acionamentos" v={String(r.acionamentos)} s={`${(r.acionamentos / dias).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por dia`} />
          <Numero t="Sinais que não acordaram ninguém" v={`${Math.round(r.reducao * 100)}%`} s={`${r.sinais} sinais viraram ${plural(r.acionamentos, 'acionamento', 'acionamentos')}`} />
        </div></section>
        <PorDia r={r} dias={dias} />
        <div className="metades"><PorServico r={r} /><PorMeio r={r} /></div>
        <Carga r={r} />
      </>}
    </>
  );
}
const Numero = ({ t, v, s }: { t: string; v: string; s: string }) => <div><span className="t-legenda sec">{t}</span><strong>{v}</strong><span className="t-legenda sec">{s}</span></div>;

const dataCurta = (dia: number) => { const [, m, d] = dataDe(dia).split('-'); return `${d}/${m}`; };

/** Barras empilhadas. A gravidade fica na base, junto ao eixo, porque é ela que se compara. */
function PorDia({ r, dias }: { r: R; dias: number }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(960);
  const [ativo, setAtivo] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([x]) => { if (x) setLargura(Math.max(260, Math.floor(x.contentRect.width))); });
    if (caixa.current) o.observe(caixa.current);
    return () => o.disconnect();
  }, []);
  const total = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const maximo = Math.max(1, ...r.porDia.map((d) => total(d.valores)));
  const passo = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1_000].find((p) => maximo / p <= 4) ?? Math.ceil(maximo / 4);
  const teto = Math.ceil(maximo / passo) * passo;
  const [esq, topo, base, alto] = [32, 10, 170, 196];
  const vao = (largura - esq) / r.porDia.length;
  const barra = Math.min(28, Math.max(2, vao * 0.68));
  const y = (n: number) => base - (n / teto) * (base - topo);
  const rotulo = Math.ceil(48 / vao);
  const foco = ativo === null ? null : r.porDia[ativo];
  return (
    <section className="cartao" aria-labelledby="por-dia">
      <header><h2 id="por-dia" className="t-titulo-4">Alertas por dia</h2>
        <ul className="fila flex-wrap t-legenda">{PRIORIDADES.map((p, i) => <li key={p} className="fila gap-1"><svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" className={`legenda-g${i}`} /></svg>{p} {NOME_DA_PRIORIDADE[p]}</li>)}</ul></header>
      <div className="corpo pilha-p"><div ref={caixa}>
        <svg className="grafico" width={largura} height={alto} viewBox={`0 0 ${largura} ${alto}`} aria-hidden="true" onPointerLeave={() => setAtivo(null)}>
          {Array.from({ length: teto / passo + 1 }, (_, i) => i * passo).map((n) => <g key={n}><line className="grade" x1={esq} x2={largura} y1={y(n)} y2={y(n)} /><text x={esq - 8} y={y(n) + 4} textAnchor="end">{n}</text></g>)}
          {r.porDia.map((d, i) => {
            const cx = esq + vao * i + vao / 2;
            const antes = d.valores.map((_, k) => d.valores.slice(0, k).reduce((a, b) => a + b, 0));
            return (
              <g key={d.dia} onPointerEnter={() => setAtivo(i)} onPointerDown={() => setAtivo(i)}>
                <rect x={esq + vao * i} y={topo} width={vao} height={base - topo} className={ativo === i ? 'fundo' : ''} fill={ativo === i ? undefined : 'transparent'} />
                {d.valores.map((n, k) => { const cima = antes[k]! + n; return n > 0 && <rect key={k} className={`g${k}`} x={cx - barra / 2} width={barra} y={y(cima)} height={Math.max(1, y(antes[k]!) - y(cima) - (cima < total(d.valores) ? 2 : 0))} rx="1.5" />; })}
                {i % rotulo === 0 && <text x={cx} y={base + 18} textAnchor="middle">{dataCurta(d.dia)}</text>}
              </g>);
          })}
        </svg></div>
        <p className="t-legenda sec so-largo" aria-hidden="true">{foco ? `${dataCurta(foco.dia)}: ${plural(total(foco.valores), 'alerta', 'alertas')}${total(foco.valores) ? ` (${PRIORIDADES.map((p, k) => (foco.valores[k] ? `${foco.valores[k]} ${p}` : '')).filter(Boolean).join(', ')})` : ''}` : 'Passe o cursor sobre um dia para ver os números.'}</p>
        <details><summary className="link-texto cursor-pointer t-legenda">Ver em tabela</summary><div className="tabela-caixa"><table className="tabela"><caption className="visualmente-oculto">Alertas por dia e prioridade, últimos {dias} dias</caption>
          <thead><tr><th>Dia</th>{PRIORIDADES.map((p) => <th key={p} className="dir">{p}</th>)}<th className="dir">Total</th></tr></thead>
          <tbody>{[...r.porDia].reverse().map((d) => <tr key={d.dia}><th scope="row">{dataCurta(d.dia)}</th>{d.valores.map((n, k) => <td key={k} className="dir">{n}</td>)}<td className="dir">{total(d.valores)}</td></tr>)}</tbody></table></div></details>
      </div>
    </section>
  );
}

function Barra({ valor, maximo }: { valor: number; maximo: number }) {
  return <svg className="grafico" height="8" aria-hidden="true"><rect className="fundo" width="100%" height="8" rx="4" /><rect className="barra-h" width={`${(valor / Math.max(1, maximo)) * 100}%`} height="8" rx="4" /></svg>;
}

function PorServico({ r }: { r: R }) {
  const maximo = Math.max(...r.porServico.map((x) => x.total), 1);
  return (
    <section className="cartao" aria-labelledby="por-servico"><header><h2 id="por-servico" className="t-titulo-4">Quem mais aciona</h2></header>
      {r.porServico.length === 0 ? <p className="corpo sec">Nenhum acionamento ligado a serviço.</p> : <ul className="lista">{r.porServico.map((x) => (
        <li key={x.servico.id} className="pilha-p"><div className="fila justify-between"><strong className="t-corpo-m-forte">{x.servico.nome}</strong><span className="num">{plural(x.total, 'acionamento', 'acionamentos')}</span></div><Barra valor={x.total} maximo={maximo} /><p className="t-legenda sec">{x.assumir.mediana === null ? 'Ninguém assumiu ainda' : `Assumido em ${minutosEmTexto(x.assumir.mediana)}`}, {x.resolver.mediana === null ? 'nada resolvido ainda' : `resolvido em ${minutosEmTexto(x.resolver.mediana)}`}</p></li>))}</ul>}
    </section>
  );
}

function PorMeio({ r }: { r: R }) {
  const maximo = Math.max(...r.porMeio.map((x) => x.total), 1);
  return (
    <section className="cartao" aria-labelledby="por-meio"><header><h2 id="por-meio" className="t-titulo-4">Avisos por meio</h2></header>
      {r.porMeio.length === 0 ? <p className="corpo sec">Nenhum aviso saiu neste período.</p> : <ul className="lista">{r.porMeio.map((x) => (
        <li key={x.meio} className="pilha-p"><div className="fila justify-between"><strong className="t-corpo-m-forte">{NOME_DO_MEIO[x.meio]}</strong><span className="num">{x.total}</span></div><Barra valor={x.total} maximo={maximo} /><p className="t-legenda sec">{x.falhas ? `${plural(x.falhas, 'falha', 'falhas')}, ${Math.round((x.falhas / x.total) * 100)}% do total` : 'Nenhuma falha'}</p></li>))}</ul>}
    </section>
  );
}

function Carga({ r }: { r: R }) {
  return (
    <section className="cartao" aria-labelledby="carga"><header><div><h2 id="carga" className="t-titulo-4">Peso do plantão</h2><p className="t-legenda sec">Aviso de madrugada conta entre 22:00 e 07:00, no fuso de cada pessoa.</p></div></header>
      {r.porPessoa.length === 0 ? <p className="corpo sec">Ninguém ficou de plantão neste período.</p> : (
        <div className="tabela-caixa"><table className="tabela responsiva"><thead><tr><th>Pessoa</th><th className="dir">Horas de plantão</th><th className="dir">Avisos</th><th className="dir">De madrugada</th><th className="dir">Alertas assumidos</th></tr></thead>
          <tbody>{r.porPessoa.map((x) => <tr key={x.pessoa.id}><td><span className="fila"><Avatar nome={x.pessoa.nome} pequeno /><strong className="t-corpo-m-forte">{x.pessoa.nome}</strong></span></td><td className="dir" data-r="Horas">{x.horas}</td><td className="dir" data-r="Avisos">{x.avisos}</td><td className="dir" data-r="De madrugada">{x.deNoite}</td><td className="dir" data-r="Assumidos">{x.assumidos}</td></tr>)}</tbody></table></div>)}
    </section>
  );
}
