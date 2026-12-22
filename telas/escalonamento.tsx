'use client';
import { useMemo, useState } from 'react';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { BotaoExcluir, ErroGeral, SoLeitura, juntar, mover, naPosicao, semPosicao } from '@/components/plantao-comum';
import { Botao, BotaoIcone, Cabecalho, Dialogo, Etiqueta, Icone, NOME_DO_MEIO, Segmentos, Texto, Vazio } from '@/components/ui';
import { usos } from '@/lib/dominio/comandos';
import { acionamentos, destinatarios, nomeDoAlvo } from '@/lib/dominio/escalonamento';
import { contatosNoTempo } from '@/lib/dominio/motor';
import { MINUTO, PRIORIDADES, type Alvo, type Estado, type Passo, type Politica, type Prioridade } from '@/lib/dominio/tipos';
import { minutosEmTexto, plural, quando } from '@/lib/formatos';

const GRUPO = { escala: 'De plantão em', pessoa: 'Pessoa', equipe: 'Equipe inteira', canal: 'Canal' } as const;

export function Escalonamento() {
  const { estado, eu } = usePlantao();
  const [p, setP] = useState<Prioridade>('P1');
  const [editar, setEditar] = useState<Politica | 'nova' | null>(null);
  const admin = eu.papel === 'administrador';
  return (
    <>
      <Cabecalho titulo="Escalonamento" sub="Quem é avisado, em que ordem e quanto tempo cada um tem para assumir.">{admin && <Botao tipo="primario" icone="novo" onClick={() => setEditar('nova')}>Nova política</Botao>}</Cabecalho>
      {!admin && <SoLeitura motivo="Só um administrador muda as políticas." />}
      {estado.politicas.length === 0 ? <section className="cartao"><Vazio icone="passos" titulo="Nenhuma política ainda"><p className="sec">Sem uma política, os alertas não avisam ninguém.</p></Vazio></section> : <>
        <div className="fila flex-wrap"><span>Se chegar agora um alerta</span><Segmentos rotulo="Prioridade da prévia" opcoes={PRIORIDADES.map((x) => [x, x])} valor={p} onValor={(v) => setP(v as Prioridade)} /></div>
        {estado.politicas.map((k) => {
          const onde = usos(estado, 'politica', k.id).map((u) => (u.startsWith('config') ? 'configurações (padrão)' : u));
          return (
            <section key={k.id} className="cartao" aria-labelledby={`p-${k.id}`}>
              <header><div className="min-w-0"><h2 id={`p-${k.id}`} className="t-titulo-4">{k.nome}</h2><p className="t-legenda sec">{k.descricao}</p></div>{admin && <div className="acoes"><Botao icone="editar" onClick={() => setEditar(k)}>Editar</Botao><BotaoExcluir colecao="politica" id={k.id} nome={k.nome} /></div>}</header>
              <div className="corpo"><PreviaDaPolitica politica={k} prioridade={p} /></div>
              <p className="t-legenda sec px-4 py-3 border-t border-borda-sutil">{onde.length ? `Usada por ${juntar(onde)}.` : 'Ainda não é usada.'}</p>
            </section>);
        })}</>}
      {editar && <EditarPolitica {...(editar === 'nova' ? {} : { politica: editar })} prioridade={p} aoFechar={() => setEditar(null)} />}
    </>
  );
}

/** "Telegram e SMS na hora, Ligação depois de 2 min". */
function comoAvisa(estado: Estado, pessoaId: string, prioridade: Prioridade, devido: number, fuso: string): string {
  const p = estado.pessoas.find((x) => x.id === pessoaId);
  const l = p ? contatosNoTempo(p, prioridade, devido) : [];
  if (!l.length) return '';
  const grupos = new Map<number, string[]>();
  for (const x of l) grupos.set(x.em, [...(grupos.get(x.em) ?? []), NOME_DO_MEIO[x.contato.meio]]);
  const adiado = l[0]!.em - devido > 120 * MINUTO;
  return [...grupos].map(([em, m]) => `${juntar([...new Set(m)])} ${em === devido ? 'na hora' : adiado ? `só ${quando(em, devido, fuso)}` : `depois de ${minutosEmTexto((em - devido) / MINUTO)}`}`).join(', ');
}

/** A escada com quem seria avisado se um alerta chegasse agora. */
function PreviaDaPolitica({ politica, prioridade }: { politica: Politica; prioridade: Prioridade }) {
  const { estado, eu, agora } = usePlantao();
  const lista = acionamentos(politica);
  const fim = lista.at(-1)?.minuto ?? 0;
  return (
    <div className="pilha-p">
      <ol className="escada">{lista.filter((s) => s.volta === 0).map((s, i) => {
        const devido = agora + s.minuto * MINUTO;
        const quem = destinatarios(estado, s.alvos, devido);
        return (
          <li key={s.ordinal}>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">{i === 0 ? <circle className="ponto" cx="10" cy="10" r="6" /> : <circle className="vazio" cx="10" cy="10" r="4.5" />}</svg>
            <div className="min-w-0 pilha-p">
              {quem.length === 0 && <div><Etiqueta tom="critico" icone="atencao">Ninguém seria avisado</Etiqueta></div>}
              {quem.map((d) => {
                const canal = d.tipo === 'canal' ? estado.canais.find((c) => c.id === d.id) : null;
                const como = canal ? `${NOME_DO_MEIO[canal.meio]} na hora` : comoAvisa(estado, d.id, prioridade, devido, eu.fuso);
                return <div key={d.id}><p className="t-rotulo-m">{canal?.nome ?? estado.pessoas.find((p) => p.id === d.id)?.nome}{d.por && <span className="sec font-normal">, {d.por}</span>}</p><p className={como ? 't-legenda sec' : 'erro-campo'}>{como || 'Sem contato cadastrado, não recebe aviso'}</p></div>;
              })}
              {quem.length === 0 && <p className="t-legenda sec">{s.alvos.map((a) => nomeDoAlvo(estado, a)).join(', ')}</p>}
            </div>
            <span className="t-legenda num sec">{s.minuto === 0 ? 'na hora' : `+${minutosEmTexto(s.minuto)}`}</span>
          </li>);
      })}</ol>
      <p className="t-legenda sec">{politica.repeticoes ? `Se ninguém assumir, repete ${plural(politica.repeticoes, 'vez', 'vezes')}. O último passo sai em ${minutosEmTexto(fim)}.` : 'Não repete. Depois do último passo, o alerta fica marcado como sem resposta.'}</p>
    </div>
  );
}

function EditarPolitica({ politica, prioridade, aoFechar }: { politica?: Politica; prioridade: Prioridade; aoFechar: () => void }) {
  const { estado } = usePlantao();
  const [inicial] = useState<Politica>(() => politica ?? { id: novoId(), nome: '', descricao: '', repeticoes: 1, passos: [{ esperaMin: 0, alvos: [] }] });
  const f = useRascunho(inicial);
  const passo = (i: number, p: Partial<Passo>) => f.mudar({ passos: naPosicao(f.r.passos, i, p) });
  const opcoes = useMemo(() => ([['escala', estado.escalas], ['equipe', estado.equipes], ['pessoa', estado.pessoas.filter((p) => p.ativa && p.papel !== 'observador')], ['canal', estado.canais.filter((c) => ['slack', 'teams', 'webhook'].includes(c.meio))]] as [Alvo['tipo'], { id: string; nome: string }[]][]), [estado.escalas, estado.equipes, estado.pessoas, estado.canais]);
  const numero = (v: string) => Math.max(0, Math.trunc(Number(v)) || 0);
  return (
    <Dialogo largo titulo={politica ? `Editar ${politica.nome}` : 'Nova política'} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'politica.salvar', dados: f.r }, 'Política salva. Vale para os próximos passos dos alertas abertos.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <div className="grade-campos"><Texto rotulo="Nome da política" value={f.r.nome} onValor={(v) => f.mudar({ nome: v })} erro={f.erros.nome} maxLength={80} autoFocus /><Texto rotulo="Descrição (opcional)" value={f.r.descricao} onValor={(v) => f.mudar({ descricao: v })} erro={f.erros.descricao} maxLength={200} /></div>
        {f.r.passos.map((s, i) => (
          <fieldset key={i} className="grupo-campos pilha-p"><legend>Passo {i + 1}</legend>
            <div className="fila items-end flex-wrap"><Texto classe="flex-1 min-w-0" rotulo={i === 0 ? 'Esperar antes de começar (min)' : 'Se ninguém assumir em (min)'} type="number" min={0} max={1440} value={s.esperaMin} onValor={(v) => passo(i, { esperaMin: numero(v) })} erro={f.erros[`passos.${i}.esperaMin`] && 'Use de 0 a 1440 minutos.'} />
              {f.r.passos.length > 1 && <><BotaoIcone icone="sobe" rotulo={`Subir o passo ${i + 1}`} disabled={i === 0} onClick={() => f.mudar({ passos: mover(f.r.passos, i, -1) })} /><BotaoIcone icone="desce" rotulo={`Descer o passo ${i + 1}`} disabled={i === f.r.passos.length - 1} onClick={() => f.mudar({ passos: mover(f.r.passos, i, 1) })} /><BotaoIcone icone="lixo" rotulo={`Remover o passo ${i + 1}`} onClick={() => f.mudar({ passos: semPosicao(f.r.passos, i) })} /></>}</div>
            <p className="campo-rotulo">Avisar</p>
            {s.alvos.length > 0 && <ul className="fila flex-wrap">{s.alvos.map((a, n) => <li key={`${a.tipo}${a.id}`} className="chip"><span className="sec">{GRUPO[a.tipo]}</span> {nomeDoAlvo(estado, a)}<BotaoIcone icone="fechar" rotulo={`Tirar ${nomeDoAlvo(estado, a)} do passo ${i + 1}`} onClick={() => passo(i, { alvos: semPosicao(s.alvos, n) })} /></li>)}</ul>}
            <span className="controle-com-icone"><select className="controle pr-9" aria-label={`Acrescentar quem avisar no passo ${i + 1}`} aria-invalid={f.erros[`passos.${i}.alvos`] ? true : undefined} value="" onChange={(e) => { const [tipo, id] = [e.target.value.slice(0, e.target.value.indexOf(':')), e.target.value.slice(e.target.value.indexOf(':') + 1)]; if (id) passo(i, { alvos: [...s.alvos, { tipo: tipo as Alvo['tipo'], id }] }); }}>
              <option value="">Acrescentar escala, equipe, pessoa ou canal</option>
              {opcoes.map(([t, l]) => <optgroup key={t} label={GRUPO[t]}>{l.filter((x) => !s.alvos.some((a) => a.tipo === t && a.id === x.id)).map((x) => <option key={x.id} value={`${t}:${x.id}`}>{x.nome}</option>)}</optgroup>)}
            </select><Icone nome="seta-baixo" tamanho={16} /></span>
            {f.erros[`passos.${i}.alvos`] && <p className="erro-campo">{f.erros[`passos.${i}.alvos`]}</p>}
          </fieldset>))}
        {f.erros.passos && <p className="erro-campo">{f.erros.passos}</p>}
        <div><Botao icone="novo" disabled={f.r.passos.length >= 10} onClick={() => f.mudar({ passos: [...f.r.passos, { esperaMin: 10, alvos: [] }] })}>Acrescentar passo</Botao></div>
        <Texto rotulo="Repetir tudo quantas vezes" type="number" min={0} max={5} value={f.r.repeticoes} onValor={(v) => f.mudar({ repeticoes: numero(v) })} erro={f.erros.repeticoes && 'Use de 0 a 5.'} ajuda="Conta depois da primeira volta. Zero não repete." />
        <section className="pilha-p" aria-label="Prévia"><h3 className="t-rotulo-m">Se chegar agora um {prioridade}</h3><PreviaDaPolitica politica={f.r} prioridade={prioridade} /></section>
        <ErroGeral erros={f.erros} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar política</Botao></div>
      </form>
    </Dialogo>
  );
}
