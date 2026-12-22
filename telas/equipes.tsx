'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePlantao } from '@/components/plantao';
import { SoLeitura } from '@/components/plantao-comum';
import { Avatar, Botao, Cabecalho, Etiqueta, Vazio } from '@/components/ui';
import { plantaoEm } from '@/lib/dominio/escalas';
import { plural } from '@/lib/formatos';
import { EditarEquipe } from './equipe';

export function Equipes() {
  const { estado, eu, agora } = usePlantao();
  const [nova, setNova] = useState(false);
  const admin = eu.papel === 'administrador';
  const nome = (id?: string) => estado.pessoas.find((p) => p.id === id)?.nome ?? '';
  return (
    <>
      <Cabecalho titulo="Equipes" sub="Quem cuida de quê e qual política vale quando um alerta chega.">{admin && <Botao tipo="primario" icone="novo" onClick={() => setNova(true)}>Nova equipe</Botao>}</Cabecalho>
      {!admin && <SoLeitura motivo="Só um administrador cria equipe." />}
      <section className="cartao" aria-label="Lista de equipes">
        {estado.equipes.length === 0 ? <Vazio icone="pessoas" titulo="Nenhuma equipe ainda"><p className="sec">Comece por aqui: escala, serviço e alerta pertencem a uma equipe.</p></Vazio> : (
          <div className="tabela-caixa"><table className="tabela responsiva"><thead><tr><th>Equipe</th><th>Pessoas</th><th>De plantão agora</th><th>Escalonamento</th><th>Grupo no FeedSM</th></tr></thead>
            <tbody>{estado.equipes.map((q) => {
              const escalas = estado.escalas.filter((e) => e.equipeId === q.id);
              const deles = [...new Set(escalas.flatMap((e) => plantaoEm(e, estado.substituicoes, agora)?.pessoaId ?? []))].map(nome);
              const politica = estado.politicas.find((p) => p.id === q.politicaId);
              return (
                <tr key={q.id}>
                  <td><div><Link href={`/equipes/${q.id}`} className="titulo-link">{q.nome}</Link><p className="t-legenda sec">{q.descricao}</p></div></td>
                  <td><span className="fila"><span className="fila gap-1">{q.membros.slice(0, 4).map((m) => <Avatar key={m.pessoaId} nome={nome(m.pessoaId)} pequeno />)}</span><span className="t-legenda sec">{plural(q.membros.length, 'pessoa', 'pessoas')}</span></span></td>
                  <td data-r="Plantão">{deles.length ? deles.join(', ') : escalas.length ? <Etiqueta tom="critico" icone="atencao">Ninguém</Etiqueta> : <span className="sec">Sem escala</span>}</td>
                  <td data-r="Política">{politica?.nome ?? <span className="sec">Política padrão</span>}</td>
                  <td data-r="FeedSM">{q.grupoFeedsm || <span className="sec">Não informado</span>}</td>
                </tr>);
            })}</tbody></table></div>)}
      </section>
      {nova && <EditarEquipe aoFechar={() => setNova(false)} />}
    </>
  );
}
