'use client';
import Link from 'next/link';
import { useState } from 'react';
import { LinhaDoPlantao } from '@/components/linha-do-plantao';
import { usePlantao } from '@/components/plantao';
import { SoLeitura, buracos } from '@/components/plantao-comum';
import { Avatar, Botao, Cabecalho, Etiqueta, Segmentos, Vazio } from '@/components/ui';
import { agoraEDepois } from '@/lib/dominio/escalas';
import { plural, quando } from '@/lib/formatos';
import { EditarEscala } from './escala';

export function Escalas() {
  const { estado, eu, agora } = usePlantao();
  const [dias, setDias] = useState('14');
  const [nova, setNova] = useState(false);
  const podeCriar = eu.papel === 'administrador' || estado.equipes.some((q) => q.membros.some((m) => m.pessoaId === eu.id && m.papel === 'gestor'));
  const nome = (id?: string) => estado.pessoas.find((p) => p.id === id)?.nome ?? '';
  return (
    <>
      <Cabecalho titulo="Escalas" sub="Quem responde, quando troca e onde falta gente.">
        {podeCriar && estado.equipes.length > 0 && <Botao tipo="primario" icone="novo" onClick={() => setNova(true)}>Nova escala</Botao>}
      </Cabecalho>
      {!podeCriar && <SoLeitura motivo="Só o gestor da equipe ou um administrador cria escala." />}
      {estado.escalas.length === 0 ? <section className="cartao"><Vazio icone="calendario" titulo="Nenhuma escala ainda"><p className="sec">Crie uma escala para que os alertas achem quem está de plantão.</p></Vazio></section> : (
        <>
          <section className="cartao" aria-labelledby="linha">
            <header><h2 id="linha" className="t-titulo-4">Linha do plantão</h2><Segmentos rotulo="Período" opcoes={[['3', '3 dias'], ['7', '7 dias'], ['14', '14 dias']]} valor={dias} onValor={setDias} /></header>
            <div className="corpo"><LinhaDoPlantao escalas={estado.escalas} dias={Number(dias)} /></div>
          </section>
          <section className="cartao" aria-label="Todas as escalas"><div className="tabela-caixa"><table className="tabela responsiva">
            <thead><tr><th>Escala</th><th>De plantão agora</th><th>Depois</th><th>Próximos 14 dias</th></tr></thead>
            <tbody>{estado.escalas.map((e) => {
              const { atual, proximo } = agoraEDepois(e, estado.substituicoes, agora);
              const b = buracos(e, estado.substituicoes, agora).length;
              const quem = nome(atual?.plantao?.pessoaId);
              return (
                <tr key={e.id}>
                  <td><div><Link href={`/escalas/${e.id}`} className="titulo-link">{e.nome}</Link><p className="t-legenda sec">{estado.equipes.find((q) => q.id === e.equipeId)?.nome}</p></div></td>
                  <td>{quem ? <span className="fila"><Avatar nome={quem} pequeno /><span>{quem}<br /><span className="t-legenda sec">até {quando(atual!.ate, agora, eu.fuso)}</span></span></span> : <Etiqueta tom="critico" icone="atencao">Ninguém</Etiqueta>}</td>
                  <td data-r="Depois">{proximo ? <span>{nome(proximo.plantao!.pessoaId)}<span className="t-legenda sec">, {quando(proximo.de, agora, eu.fuso)}</span></span> : <span className="sec">Sem troca</span>}</td>
                  <td>{b ? <Etiqueta tom="alerta" icone="atencao">{plural(b, 'período sem ninguém', 'períodos sem ninguém')}</Etiqueta> : <Etiqueta tom="sucesso" icone="ok">Coberta</Etiqueta>}</td>
                </tr>);
            })}</tbody>
          </table></div></section>
        </>)}
      {nova && <EditarEscala aoFechar={() => setNova(false)} />}
    </>
  );
}
