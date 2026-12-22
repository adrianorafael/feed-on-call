'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { Botao, Etiqueta, Faixa, PrioridadeEtiqueta } from '@/components/ui';
import { dataHora } from '@/lib/formatos';
import type { RespostaDoConvite, VistaDoConvite } from '@/lib/servidor/responder';

/** Tela de uma mão só, no telefone, às três da manhã: o que é, de quem é e um botão grande. */
export function Responder({ vista, acao }: { vista: VistaDoConvite | null; acao: (a: RespostaDoConvite | null, f: FormData) => Promise<RespostaDoConvite> }) {
  const [resposta, enviar, enviando] = useActionState(acao, null);
  const a = vista?.alerta;
  const parado = !vista || vista.velho || a?.estado === 'resolvido';
  const livre = !parado && (a?.estado === 'disparado' || a?.estado === 'adiado');
  return (
    <div className="responder">
      {/* eslint-disable @next/next/no-img-element -- SVG estático; next/image injeta style e a CSP barra */}
      <img className="logo-claro" src="/marca/logotipo-horizontal.svg" alt="Feed on-call" width="141" height="24" />
      <img className="logo-escuro" src="/marca/logotipo-horizontal-negativo.svg" alt="Feed on-call" width="141" height="24" />
      {/* eslint-enable @next/next/no-img-element */}
      <main>
        {!vista || !a ? (
          <><h1 className="t-titulo-2">Este link não vale mais</h1><p>Ele dura 24 horas e serve para um aviso só. Entre no Feed on-call para ver o alerta.</p></>
        ) : (
          <>
            <div className="pilha-p">
              <div className="fila flex-wrap"><PrioridadeEtiqueta p={a.prioridade} /><span className="mono">{a.numero}</span>
                {a.estado === 'resolvido' ? <Etiqueta tom="sucesso" icone="ok">Resolvido</Etiqueta> : a.estado === 'em_atendimento' ? <Etiqueta tom="informacao" icone="andamento">Em atendimento</Etiqueta> : a.estado === 'adiado' ? <Etiqueta tom="alerta" icone="pausa">Adiado</Etiqueta> : <Etiqueta tom="critico" icone="sino-toca">Disparado</Etiqueta>}</div>
              <h1 className="t-titulo-2 quebra">{a.titulo}</h1>
              <p className="sec">{[vista.servico, a.recurso].filter(Boolean).join(', ')}{vista.servico || a.recurso ? '. ' : ''}Recebido em {dataHora(a.criadoEm, vista.fuso)}.</p>
            </div>
            {a.descricao && <p className="quebra linhas">{a.descricao.slice(0, 600)}{a.descricao.length > 600 ? '...' : ''}</p>}
            {vista.velho ? <Faixa tom="alerta" icone="info">Este link é de um aviso antigo. O alerta recomeçou depois dele.</Faixa>
              : a.estado === 'em_atendimento' && !vista.meu && <Faixa tom="informacao" icone="assumir">{vista.responsavel ?? 'Outra pessoa'} já está cuidando.</Faixa>}
            <div aria-live="polite">{resposta && <Faixa tom={resposta.ok ? 'sucesso' : 'critico'} icone={resposta.ok ? 'ok' : 'erro'}>{resposta.mensagem}</Faixa>}</div>
            {(livre || (!parado && vista.meu)) && (
              <form action={enviar} className="pilha">
                {livre && <Botao className="enorme" tipo="primario" icone="assumir" type="submit" name="acao" value="assumir" carregando={enviando}>Assumir</Botao>}
                <Botao className="enorme" tipo={livre ? 'secundario' : 'primario'} icone="certo" type="submit" name="acao" value="resolver" carregando={enviando}>Resolver</Botao>
                <p className="ajuda">Você responde como {vista.pessoa}. Se não for você, feche esta página.</p>
              </form>)}
          </>
        )}
        <p>{a ? <Link href={`/alertas/${a.numero}`}>Abrir o alerta completo</Link> : <Link href="/entrar">Entrar no Feed on-call</Link>}</p>
      </main>
    </div>
  );
}
