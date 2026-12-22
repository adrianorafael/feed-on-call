'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePlantao } from '@/components/plantao';
import { Abas, Botao, Cabecalho, Etiqueta, PrioridadeEtiqueta, Vazio } from '@/components/ui';
import { peso } from '@/lib/dominio/tipos';
import { dataHora, haQuanto, minutosEmTexto, plural } from '@/lib/formatos';
import { AbrirSala } from './alerta';

export function Salas() {
  const { estado, eu, agora, pode } = usePlantao();
  const [aba, setAba] = useState('aberta');
  const [nova, setNova] = useState(false);
  const lista = estado.salas.filter((s) => s.estado === aba).sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
  const n = (x: string) => estado.salas.filter((s) => s.estado === x).length;
  return (
    <>
      <Cabecalho titulo="Salas de crise" sub="Um lugar para coordenar quando o problema envolve mais de uma pessoa.">
        {pode({ tipo: 'sala.abrir', titulo: '', link: '', alertaIds: [] }) && <Botao tipo="primario" icone="novo" onClick={() => setNova(true)}>Abrir sala</Botao>}
      </Cabecalho>
      <Abas rotulo="Situação" atual={aba} onAba={setAba} abas={[['aberta', 'Abertas', n('aberta')], ['encerrada', 'Encerradas', n('encerrada')]]}>
      <section className="cartao" aria-label="Lista de salas">
        {lista.length === 0 ? <Vazio icone="mensagem" titulo={aba === 'aberta' ? 'Nenhuma sala aberta' : 'Nenhuma sala encerrada'}><p className="sec">{aba === 'aberta' ? 'Abra uma aqui ou pelo menu de um alerta.' : 'Salas encerradas guardam o resumo e as ações do incidente.'}</p></Vazio> : (
          <ul className="lista">{lista.map((s) => {
            const alertas = estado.alertas.filter((a) => a.salaId === s.id).sort((a, b) => peso(a.prioridade) - peso(b.prioridade));
            const pendentes = s.acoes.filter((x) => !x.feita).length;
            const comandante = estado.pessoas.find((p) => p.id === s.comandanteId);
            return (
              <li key={s.id} className="linha quebravel">
                {alertas[0] && <PrioridadeEtiqueta p={alertas[0].prioridade} curta />}
                <div className="cresce"><Link href={`/salas/${s.id}`} className="titulo-link">{s.titulo}</Link>
                  <p className="t-legenda sec">{comandante ? `${comandante.nome} comanda` : 'Sem comandante'}, {plural(alertas.length, 'alerta', 'alertas')}, {s.encerradaEm ? `durou ${minutosEmTexto((Date.parse(s.encerradaEm) - Date.parse(s.criadaEm)) / 60_000)}` : `aberta ${haQuanto(s.criadaEm, agora)}`}</p></div>
                {s.estado === 'encerrada' && (s.resumo ? pendentes > 0 && <Etiqueta tom="alerta" icone="ponto">{plural(pendentes, 'ação pendente', 'ações pendentes')}</Etiqueta> : <Etiqueta tom="alerta" icone="editar">Falta o resumo</Etiqueta>)}
                <time className="t-legenda sec" dateTime={s.criadaEm}>{dataHora(s.criadaEm, eu.fuso)}</time>
              </li>);
          })}</ul>)}
      </section>
      </Abas>
      {nova && <AbrirSala aoFechar={() => setNova(false)} />}
    </>
  );
}
