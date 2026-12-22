'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { LinhaDoPlantao } from '@/components/linha-do-plantao';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { ErroGeral, fusos, naPosicao, semPosicao } from '@/components/plantao-comum';
import { Botao, BotaoIcone, Cabecalho, Etiqueta, Faixa, ICONE_DO_MEIO, Icone, Marcar, NOME_DO_MEIO, Selecao, Texto, Vazio } from '@/components/ui';
import { trechos } from '@/lib/dominio/escalas';
import { DIA, HORA, MEIOS_PESSOAIS, type Contato, type Escala, type MeioPessoal, type Pessoa, type RegraPessoal } from '@/lib/dominio/tipos';
import { minutosEmTexto, quando } from '@/lib/formatos';
import { Substituir } from './escala';

const EXEMPLO: Record<MeioPessoal, string> = { voz: '+5511987654321', sms: '+5511987654321', whatsapp: '+5511987654321', telegram: 'Número do chat', email: 'voce@empresa.com.br', push: 'Nome do evento no IFTTT' }; // scan-secrets:allow
const perfilDe = (p: Pessoa) => ({ contatos: p.contatos, regrasAlta: p.regrasAlta, regrasBaixa: p.regrasBaixa, silencio: p.silencio, fuso: p.fuso });

export function MeuPlantao() {
  const { estado, eu, agora, pode } = usePlantao();
  const [troca, setTroca] = useState<{ escala: Escala; de: number; ate: number } | null>(null);
  const minhas = estado.escalas.filter((e) => e.camadas.some((c) => c.participantes.includes(eu.id)) || estado.substituicoes.some((s) => s.escalaId === e.id && s.pessoaId === eu.id && Date.parse(s.ate) > agora));
  const turnos = minhas.flatMap((e) => trechos(e, estado, agora, agora + 30 * DIA).filter((t) => t.plantao?.pessoaId === eu.id).map((t) => ({ ...t, escala: e }))).sort((a, b) => a.de - b.de);
  const ja = turnos.filter((t) => t.de <= agora);
  const proximo = turnos.find((t) => t.de > agora);
  return (
    <>
      <Cabecalho titulo="Meu plantão" sub={ja.length ? `Você está de plantão em ${ja.map((t) => t.escala.nome).join(' e ')} até ${quando(ja[0]!.ate, agora, eu.fuso)}.` : proximo ? `Seu próximo turno começa ${quando(proximo.de, agora, eu.fuso)}.` : 'Você não tem turno nos próximos 30 dias.'} />
      {eu.contatos.length === 0 && <Faixa tom="critico" icone="erro">Você não tem contato cadastrado. Nenhum alerta chega até você.</Faixa>}
      {minhas.length > 0 && <section className="cartao" aria-labelledby="linha"><header><h2 id="linha" className="t-titulo-4">Minhas escalas, 14 dias</h2><span className="t-legenda sec">Seus turnos têm borda azul.</span></header><div className="corpo"><LinhaDoPlantao escalas={minhas} dias={14} /></div></section>}
      <div className="duas">
        <Perfil key={eu.id} />
        <section className="cartao" aria-labelledby="turnos"><header><h2 id="turnos" className="t-titulo-4">Meus turnos</h2></header>
          {turnos.length === 0 ? <Vazio icone="calendario" titulo="Nenhum turno marcado"><Link href="/escalas">Ver escalas</Link></Vazio> : <ul className="lista">{turnos.slice(0, 6).map((t) => (
            <li key={`${t.escala.id}${t.de}`} className="pilha-p"><div><p className="t-corpo-m-forte">{t.de <= agora ? 'Agora' : quando(t.de, agora, eu.fuso)}</p><p className="t-legenda sec">{t.escala.nome}, {t.ate >= agora + 30 * DIA ? 'sem fim marcado' : `${minutosEmTexto((t.ate - t.de) / 60_000)}, até ${quando(t.ate, agora, eu.fuso)}`}</p></div>
              <div className="fila">{t.plantao!.substituicaoId && <Etiqueta tom="informacao" icone="recarregar">Substituição</Etiqueta>}{pode({ tipo: 'substituicao.criar', escalaId: t.escala.id, pessoaId: '', de: '', ate: '', motivo: '' }) && <Botao tipo="terciario" className="-ml-2.5" onClick={() => setTroca({ escala: t.escala, de: Math.max(t.de, Math.ceil(agora / HORA) * HORA), ate: t.ate })}>Achar substituto</Botao>}</div></li>))}</ul>}
          {turnos.length > 6 && <p className="corpo t-legenda sec border-t border-borda-sutil">E mais {turnos.length - 6} em 30 dias.</p>}
        </section>
      </div>
      {troca && <Substituir {...troca} aoFechar={() => setTroca(null)} />}
    </>
  );
}

function Perfil() {
  const { eu } = usePlantao();
  const f = useRascunho(perfilDe(eu));
  const mudou = useMemo(() => JSON.stringify(f.r) !== JSON.stringify(perfilDe(eu)), [f.r, eu]);
  const contato = (i: number, p: Partial<Contato>) => f.mudar({ contatos: naPosicao(f.r.contatos, i, p) });
  const remover = (c: Contato) => f.mudar({ contatos: f.r.contatos.filter((x) => x.id !== c.id), regrasAlta: f.r.regrasAlta.filter((r) => r.contatoId !== c.id), regrasBaixa: f.r.regrasBaixa.filter((r) => r.contatoId !== c.id) });
  const s = f.r.silencio;
  const silencio = (p: Partial<typeof s>) => f.mudar({ silencio: { ...s, ...p } });
  return (
    <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void f.enviar({ tipo: 'perfil.salvar', pessoaId: eu.id, dados: f.r }, 'Seus avisos foram atualizados.'); }}>
      <section className="cartao" aria-labelledby="contatos"><header><h2 id="contatos" className="t-titulo-4">Meus contatos</h2><span className="t-legenda sec">Só você e os administradores veem o valor completo.</span></header>
        {f.r.contatos.length === 0 && <p className="corpo sec">Cadastre pelo menos dois meios. Se um falhar, o outro chega.</p>}
        <ul className="lista">{f.r.contatos.map((c, i) => (
          <li key={c.id} className="linha items-end quebravel">
            <span className="so-largo self-center"><Icone nome={ICONE_DO_MEIO[c.meio]} /></span>
            <div className="cresce em-linha">
              <Selecao rotulo="Meio" opcoes={MEIOS_PESSOAIS.map((m) => [m, NOME_DO_MEIO[m]])} value={c.meio} onValor={(v) => contato(i, { meio: v as MeioPessoal })} />
              <Texto rotulo="Contato" value={c.valor} placeholder={EXEMPLO[c.meio]} onValor={(valor) => contato(i, { valor })} erro={f.erros[`contatos.${i}.valor`]} />
              <Texto rotulo="Apelido" value={c.rotulo} maxLength={40} onValor={(rotulo) => contato(i, { rotulo })} />
            </div>
            <BotaoIcone icone="lixo" rotulo={`Remover ${NOME_DO_MEIO[c.meio]} ${c.rotulo}`} onClick={() => remover(c)} />
          </li>))}</ul>
        <div className="corpo border-t border-borda-sutil"><Botao icone="novo" disabled={f.r.contatos.length >= 10} onClick={() => f.mudar({ contatos: [...f.r.contatos, { id: novoId(), meio: 'sms', valor: '', rotulo: '' }] })}>Acrescentar contato</Botao></div>
      </section>
      <section className="cartao" aria-labelledby="regras"><header><h2 id="regras" className="t-titulo-4">Como quero ser avisado</h2></header>
        <div className="corpo metades">
          <Regras titulo="Urgência alta, P1 e P2" regras={f.r.regrasAlta} contatos={f.r.contatos} mudar={(regrasAlta) => f.mudar({ regrasAlta })} />
          <Regras titulo="Urgência baixa, P3 e P4" regras={f.r.regrasBaixa} contatos={f.r.contatos} mudar={(regrasBaixa) => f.mudar({ regrasBaixa })} />
        </div>
      </section>
      <section className="cartao" aria-labelledby="silencio"><header><h2 id="silencio" className="t-titulo-4">Horário de silêncio</h2></header>
        <div className="corpo pilha">
          <Marcar rotulo="Ligar o horário de silêncio" ajuda="P1 sempre avisa, em qualquer horário." marcado={s.ativo} onValor={(ativo) => silencio({ ativo })} />
          {s.ativo && <><div className="grade-campos"><Texto rotulo="Das" type="time" value={s.de} onValor={(de) => silencio({ de })} erro={f.erros['silencio.de']} /><Texto rotulo="Até" type="time" value={s.ate} onValor={(ate) => silencio({ ate })} erro={f.erros['silencio.ate']} /></div>
            <Selecao rotulo="Nesse horário" opcoes={[['segurar', 'Guardar os avisos até o fim do silêncio'], ['baixa', 'Avisar pelos contatos de urgência baixa']]} value={s.modo} onValor={(v) => silencio({ modo: v as typeof s.modo })} /></>}
          <Selecao rotulo="Meu fuso" opcoes={fusos(f.r.fuso)} value={f.r.fuso} onValor={(fuso) => f.mudar({ fuso })} erro={f.erros.fuso} />
        </div>
      </section>
      <ErroGeral erros={f.erros} />
      <div className="acoes"><Botao tipo="primario" type="submit" carregando={f.enviando} disabled={!mudou}>Salvar meus avisos</Botao>{mudou && <><Botao onClick={() => f.setR(perfilDe(eu))}>Descartar</Botao><span className="t-legenda sec">Há mudanças que ainda não foram salvas.</span></>}</div>
    </form>
  );
}

/** O primeiro contato ainda sem regra; se todos têm, o primeiro de novo, 5 minutos depois da última. */
function proximaRegra(regras: RegraPessoal[], contatos: Contato[]): RegraPessoal {
  const ultimo = Math.max(0, ...regras.map((r) => r.aposMin));
  const livre = contatos.find((c) => !regras.some((r) => r.contatoId === c.id));
  return livre ? { aposMin: ultimo, contatoId: livre.id } : { aposMin: Math.min(120, ultimo + 5), contatoId: contatos[0]!.id };
}

function Regras({ titulo, regras, contatos, mudar }: { titulo: string; regras: RegraPessoal[]; contatos: Contato[]; mudar: (r: RegraPessoal[]) => void }) {
  const nomes = contatos.map((c) => [c.id, `${NOME_DO_MEIO[c.meio]}${c.rotulo && c.rotulo !== NOME_DO_MEIO[c.meio] ? `, ${c.rotulo}` : ''}`] as const);
  return (
    <fieldset className="grupo-campos pilha-p"><legend>{titulo}</legend>
      {regras.length === 0 && <p className="sec">{contatos.length ? 'Sem regra: todos os contatos ao mesmo tempo.' : 'Cadastre um contato primeiro.'}</p>}
      {regras.map((r, i) => (
        <div key={i} className="fila items-end">
          <Texto classe="w-20 flex-none" rotulo="Após (min)" type="number" min={0} max={120} value={r.aposMin} onValor={(v) => mudar(naPosicao(regras, i, { aposMin: Math.min(120, Math.max(0, Math.trunc(Number(v)) || 0)) }))} />
          <Selecao classe="flex-1 min-w-0" rotulo="Avisar por" opcoes={nomes} value={r.contatoId} onValor={(contatoId) => mudar(naPosicao(regras, i, { contatoId }))} />
          <BotaoIcone icone="fechar" rotulo={`Remover a regra ${i + 1} de ${titulo}`} onClick={() => mudar(semPosicao(regras, i))} />
        </div>))}
      {contatos.length > 0 && <div><Botao icone="novo" disabled={regras.length >= 10} onClick={() => mudar([...regras, proximaRegra(regras, contatos)])}>Acrescentar</Botao></div>}
    </fieldset>
  );
}
