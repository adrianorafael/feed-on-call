'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BotaoAssumir, ProximoAviso } from '@/components/alerta';
import { LinhaDoPlantao } from '@/components/linha-do-plantao';
import { usePlantao } from '@/components/plantao';
import { Avatar, Botao, Cabecalho, Dialogo, Icone, PrioridadeEtiqueta, Selecao, Vazio } from '@/components/ui';
import { agoraEDepois } from '@/lib/dominio/escalas';
import { relatorio } from '@/lib/dominio/metricas';
import { aberto, peso, type Alerta, type Escala } from '@/lib/dominio/tipos';
import { diaLongo, haQuanto, horaDe, minutosEmTexto, plural, quando } from '@/lib/formatos';

export function Agora() {
  const { estado, eu, agora } = usePlantao();
  const abertos = estado.alertas.filter((a) => aberto(a) && !a.principalId);
  const ordem = (a: Alerta, b: Alerta) => peso(a.prioridade) - peso(b.prioridade) || a.criadoEm.localeCompare(b.criadoEm);
  const semDono = abertos.filter((a) => a.estado === 'disparado' && !a.silenciado).sort(ordem);
  const calados = abertos.filter((a) => a.estado === 'disparado' && a.silenciado && a.silenciado !== 'regra').sort(ordem);
  const cuidando = abertos.filter((a) => a.estado === 'em_atendimento').sort(ordem);
  const r = relatorio(estado, agora, 7, null);
  const minhas = estado.escalas.filter((e) => agoraEDepois(e, estado, agora).atual?.plantao?.pessoaId === eu.id);
  const motorParado = !estado.pulso.ultimoEm || agora - Date.parse(estado.pulso.ultimoEm) > 4 * 60_000;
  const servico = (a: Alerta) => estado.servicos.find((s) => s.id === a.servicoId)?.nome ?? 'Sem serviço';
  return (
    <>
      <Cabecalho titulo={semDono.length ? `${plural(semDono.length, 'alerta espera', 'alertas esperam')} alguém` : calados.length ? `${plural(calados.length, 'alerta', 'alertas')} em silêncio` : 'Tudo sob controle'} sub={`${diaLongo(agora, eu.fuso)}, ${horaDe(agora, eu.fuso)}. ${minhas.length ? `Você está de plantão em ${minhas.map((e) => e.nome).join(' e ')}.` : 'Você não está de plantão agora.'}`} />
      {motorParado && <div className="faixa tom-critico" role="alert"><Icone nome="erro" /><p><strong className="font-seminegrito">O motor de avisos está parado.</strong> Ninguém recebe alerta até ele voltar. Confira o agendamento em Configurações.</p></div>}

      <div className="duas">
        <div className="pilha">
          <section className="cartao" aria-labelledby="sem-dono">
            <header><h2 id="sem-dono" className="t-titulo-4">Sem dono</h2><Link href={semDono.length ? '/alertas?ver=sem-dono' : '/alertas'}>Ver na lista</Link></header>
            {semDono.length + calados.length === 0 ? <Vazio icone="ok" titulo="Nenhum alerta esperando"><p className="sec">Quando um chegar, ele aparece aqui com quem será avisado.</p></Vazio> : (
              <ul className="lista">{[...semDono, ...calados].map((a) => (
                <li key={a.id} className="linha quebravel">
                  <PrioridadeEtiqueta p={a.prioridade} curta />
                  <div className="cresce"><Link href={`/alertas/${a.numero}`} className="titulo-link">{a.titulo}</Link><p className="t-legenda sec">{servico(a)}, {haQuanto(a.criadoEm, agora)}{a.ocorrencias > 1 ? `, ${a.ocorrencias} ocorrências` : ''}</p></div>
                  <div className="t-legenda text-right"><ProximoAviso alerta={a} /></div>
                  <BotaoAssumir alertas={[a]} tipo={a === semDono[0] ? 'primario' : 'secundario'} />
                </li>))}
              </ul>)}
          </section>
          <section className="cartao" aria-labelledby="cuidando">
            <header><h2 id="cuidando" className="t-titulo-4">Em atendimento</h2></header>
            {cuidando.length === 0 ? <p className="corpo sec">Ninguém está cuidando de alerta agora.</p> : (
              <ul className="lista">{cuidando.map((a) => {
                const p = estado.pessoas.find((x) => x.id === a.responsavelId);
                const filhos = estado.alertas.filter((x) => x.principalId === a.id && aberto(x)).length;
                return (
                  <li key={a.id} className="linha quebravel"><PrioridadeEtiqueta p={a.prioridade} curta />
                    <div className="cresce"><Link href={`/alertas/${a.numero}`} className="titulo-link">{a.titulo}</Link><p className="t-legenda sec">{servico(a)}{filhos ? `, ${plural(filhos, 'relacionado', 'relacionados')}` : ''}{a.incidente ? `, ${a.incidente.numero}` : ''}</p></div>
                    {p && <span className="fila"><Avatar nome={p.nome} pequeno /><span className="t-legenda">{p.nome}<br /><span className="sec">{haQuanto(a.assumidoEm ?? a.criadoEm, agora)}</span></span></span>}
                  </li>);
              })}</ul>)}
          </section>
        </div>
        <section className="cartao" aria-labelledby="de-plantao">
          <header><h2 id="de-plantao" className="t-titulo-4">De plantão</h2></header>
          <ul className="lista">{estado.escalas.map((e) => <DePlantao key={e.id} escala={e} />)}</ul>
        </section>
      </div>

      <section className="cartao" aria-labelledby="proximos">
        <header><h2 id="proximos" className="t-titulo-4">Próximos três dias</h2><Link href="/escalas">Ver escalas</Link></header>
        <div className="corpo"><LinhaDoPlantao escalas={estado.escalas} dias={3} /></div>
      </section>
      <section aria-label="Últimos sete dias" className="cartao">
        <div className="indicadores">
          <div><span className="t-legenda sec">Tempo até assumir, mediana</span><strong>{minutosEmTexto(r.assumir.mediana)}</strong></div>
          <div><span className="t-legenda sec">Tempo até resolver, mediana</span><strong>{minutosEmTexto(r.resolver.mediana)}</strong></div>
          <div><span className="t-legenda sec">Acionamentos em 7 dias</span><strong>{r.acionamentos}</strong></div>
          <Link href="/relatorios"><span className="t-legenda sec">Sinais que não acordaram ninguém</span><strong>{Math.round(r.reducao * 100)}%</strong></Link>
        </div>
      </section>
    </>
  );
}

function DePlantao({ escala }: { escala: Escala }) {
  const { estado, eu, agora, pode } = usePlantao();
  const [aberta, setAberta] = useState(false);
  const { atual, proximo } = agoraEDepois(escala, estado, agora);
  const nome = (id?: string) => estado.pessoas.find((p) => p.id === id)?.nome ?? '';
  const quem = atual?.plantao;
  return (
    <li className="pilha-p">
      <div className="linha">
        {quem ? <Avatar nome={nome(quem.pessoaId)} /> : <span className="icone-vazio"><Icone nome="atencao" className="text-estado-critico-texto" /></span>}
        <div className="cresce"><p className="t-corpo-m-forte">{quem ? nome(quem.pessoaId) : 'Ninguém'}</p><p className="t-legenda sec">{escala.nome}</p></div>
        {quem?.pessoaId !== eu.id && pode({ tipo: 'plantao.assumir', escalaId: escala.id, horas: 4 }) && <Botao tipo="terciario" onClick={() => setAberta(true)}>Assumir plantão</Botao>}
      </div>
      <p className="t-legenda sec">{atual ? `Até ${quando(atual.ate, agora, eu.fuso)}. ` : ''}{proximo ? `Depois, ${nome(proximo.plantao!.pessoaId)}${proximo.de !== atual?.ate ? `, ${quando(proximo.de, agora, eu.fuso)}` : ''}.` : ''}</p>
      {aberta && <AssumirPlantao escala={escala} aoFechar={() => setAberta(false)} />}
    </li>
  );
}
export function AssumirPlantao({ escala, aoFechar }: { escala: Escala; aoFechar: () => void }) {
  const { executar } = usePlantao();
  const [h, setH] = useState('4');
  return (
    <Dialogo titulo={`Assumir o ${escala.nome}`} aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void executar({ tipo: 'plantao.assumir', escalaId: escala.id, horas: Number(h) }, 'O plantão é seu a partir de agora.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <Selecao rotulo="Por quanto tempo" opcoes={[['1', '1 hora'], ['4', '4 horas'], ['8', '8 horas'], ['12', '12 horas']]} value={h} onValor={setH} ajuda="Começa agora. Depois, a escala volta ao normal. Dá para desfazer na tela da escala." autoFocus />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit">Assumir plantão</Botao></div>
      </form>
    </Dialogo>
  );
}
