'use client';
/** O que as telas de plantão e pessoas repetem: exclusão, erro geral, buracos e data local. */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { usos } from '@/lib/dominio/comandos';
import { trechos, type Trecho } from '@/lib/dominio/escalas';
import { dataDe, diaDe, instante, local, minutos } from '@/lib/dominio/tempo';
import { DIA, iso, type Escala, type Substituicao } from '@/lib/dominio/tipos';
import { usePlantao } from './plantao';
import { Botao, Dialogo, Faixa, Icone } from './ui';

type Colecao = 'equipe' | 'escala' | 'politica';
const COMO = { equipe: 'a equipe', escala: 'a escala', politica: 'a política' } as const;

/** Exclui um cadastro. Se ainda está em uso, diz onde em vez de deixar tentar. */
export function BotaoExcluir({ colecao, id, nome, voltar }: { colecao: Colecao; id: string; nome: string; voltar?: string }) {
  const { estado, pode, executar } = usePlantao();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const c = { tipo: 'excluir', colecao, id } as const;
  if (!pode(c)) return null;
  const onde = aberto ? usos(estado, colecao, id) : [];
  const excluir = async () => { if ((await executar(c, `${nome}: excluída.`)).ok) { setAberto(false); if (voltar) router.push(voltar); } };
  return (
    <>
      <Botao icone="lixo" onClick={() => setAberto(true)}>Excluir</Botao>
      {aberto && (
        <Dialogo titulo={`Excluir ${COMO[colecao]} ${nome}`} aoFechar={() => setAberto(false)}>
          {onde.length ? <div className="pilha-p"><p>Ainda não dá para excluir. Ela está em uso por:</p><ul className="pilha-p">{onde.map((u) => <li key={u} className="fila"><Icone nome="elo" tamanho={16} />{u}</li>)}</ul><p className="sec">Troque nesses cadastros e volte aqui.</p></div>
            : <p>{colecao === 'escala' ? 'A escala e as substituições dela somem. Isso não tem volta.' : 'Isso não tem volta.'}</p>}
          <div className="botoes"><Botao onClick={() => setAberto(false)}>{onde.length ? 'Fechar' : 'Cancelar'}</Botao>{!onde.length && <Botao tipo="critico" icone="lixo" onClick={() => void excluir()}>Excluir</Botao>}</div>
        </Dialogo>)}
    </>
  );
}

/** Aviso perto do botão: o erro geral, ou quantos campos corrigir num formulário comprido. */
export function ErroGeral({ erros }: { erros: Record<string, string> }) {
  if (!erros['']) return null;
  const n = Object.keys(erros).length - 1;
  return <div role="alert"><Faixa tom="critico" icone="erro">{n ? `Corrija ${n === 1 ? 'o campo marcado' : `os ${n} campos marcados`} acima.` : erros['']}</Faixa></div>;
}
/** Diz por que a pessoa não pode mexer aqui. */
export const SoLeitura = ({ motivo }: { motivo: string | null }) => (motivo ? <p className="t-legenda sec">{motivo}</p> : null);

export function buracos(e: Escala, subs: Substituicao[], agora: number, dias = 14): Trecho[] {
  return trechos(e, subs, agora, agora + dias * DIA).filter((t) => !t.plantao);
}

/** Entre ISO em UTC e o campo datetime-local no fuso da pessoa. */
export function paraCampo(ms: number, fuso: string): string {
  const l = local(ms, fuso);
  return `${dataDe(l.dia)}T${String(Math.floor(l.minuto / 60)).padStart(2, '0')}:${String(l.minuto % 60).padStart(2, '0')}`;
}
export function doCampo(v: string, fuso: string): string {
  const [d, h] = v.split('T');
  return d && h ? iso(instante(diaDe(d), minutos(h), fuso)) : '';
}
export const juntar = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`);
export const semPosicao = <T,>(l: T[], i: number) => l.filter((_, n) => n !== i);
export const naPosicao = <T,>(l: T[], i: number, p: Partial<T>) => l.map((x, n) => (n === i ? { ...x, ...p } : x));
export function mover<T>(l: T[], i: number, d: -1 | 1): T[] {
  const n = [...l];
  if (n[i + d] !== undefined) [n[i], n[i + d]] = [n[i + d]!, n[i]!];
  return n;
}
/** Fusos para escolher, com o atual sempre na lista. */
export function fusos(atual: string) {
  const comuns = ['America/Sao_Paulo', 'America/Manaus', 'America/Rio_Branco', 'America/Noronha', 'America/New_York', 'America/Mexico_City', 'America/Bogota', 'America/Argentina/Buenos_Aires', 'Europe/Lisbon', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Singapore', 'UTC'];
  return (comuns.includes(atual) ? comuns : [atual, ...comuns]).map((f) => [f, f.replaceAll('_', ' ')] as const);
}
