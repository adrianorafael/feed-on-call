'use client';
/** O que se repete onde um alerta aparece: ações, contagem e escada. */
import { useState } from 'react';
import { andamento, destinatarios, nomeDoAlvo } from '@/lib/dominio/escalonamento';
import { MINUTO, type Alerta } from '@/lib/dominio/tipos';
import { horaDe, minutosEmTexto, regressiva } from '@/lib/formatos';
import { usePlantao, useSegundo } from './plantao';
import { Area, Botao, Dialogo, Faixa, Icone, Selecao } from './ui';

export const ADIAMENTOS = [['30', '30 minutos'], ['60', '1 hora'], ['240', '4 horas'], ['480', '8 horas'], ['1440', '1 dia'], ['4320', '3 dias']] as const;

export function BotaoAssumir({ alertas, tipo = 'secundario' }: { alertas: Alerta[]; tipo?: 'primario' | 'secundario' }) {
  const { executar, pode } = usePlantao();
  const c = { tipo: 'alerta.assumir' as const, ids: alertas.map((a) => a.id) };
  if (!pode(c)) return null;
  return <Botao tipo={tipo} icone="assumir" onClick={() => void executar(c, alertas.length === 1 ? `${alertas[0]!.numero} é seu. O escalonamento parou.` : `${alertas.length} alertas são seus.`)}>Assumir</Botao>;
}

export function DialogoResolver({ alertas, aoFechar }: { alertas: Alerta[]; aoFechar: () => void }) {
  const { executar, estado } = usePlantao();
  const [nota, setNota] = useState('');
  const ids = alertas.map((a) => a.id);
  const junto = estado.alertas.filter((x) => x.estado !== 'resolvido' && x.principalId && ids.includes(x.principalId) && !ids.includes(x.id)).length;
  return (
    <Dialogo titulo={alertas.length === 1 ? `Resolver ${alertas[0]!.numero}` : `Resolver ${alertas.length} alertas`} aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void executar({ tipo: 'alerta.resolver', ids, nota }, 'Resolvido.').then((r) => { if (r.ok) aoFechar(); }); }}>
        {junto > 0 && <Faixa tom="informacao" icone="juntar">{junto === 1 ? 'O alerta relacionado será resolvido junto.' : `Os ${junto} alertas relacionados serão resolvidos junto.`}</Faixa>}
        <Area rotulo="O que resolveu? (opcional)" ajuda="Ajuda quem pegar o mesmo problema da próxima vez." value={nota} onValor={setNota} maxLength={5_000} autoFocus />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" icone="certo">Resolver</Botao></div>
      </form>
    </Dialogo>
  );
}
export function DialogoAdiar({ alertas, aoFechar }: { alertas: Alerta[]; aoFechar: () => void }) {
  const { executar } = usePlantao();
  const [m, setM] = useState('60');
  return (
    <Dialogo titulo={alertas.length === 1 ? `Adiar ${alertas[0]!.numero}` : `Adiar ${alertas.length} alertas`} aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void executar({ tipo: 'alerta.adiar', ids: alertas.map((a) => a.id), minutos: Number(m) }, 'Adiado. O escalonamento recomeça depois.').then((r) => { if (r.ok) aoFechar(); }); }}>
        <Selecao rotulo="Por quanto tempo" opcoes={ADIAMENTOS} value={m} onValor={setM} ajuda="Ninguém é avisado nesse tempo. Depois, o escalonamento recomeça do primeiro passo." autoFocus />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" icone="pausa">Adiar</Botao></div>
      </form>
    </Dialogo>
  );
}

/** Quem é o próximo e em quanto tempo. É a frase que decide se dá para esperar. */
export function ProximoAviso({ alerta }: { alerta: Alerta }) {
  const { estado } = usePlantao();
  const t = useSegundo();
  const x = andamento(estado, alerta, t);
  if (!x) return <span className="erro-campo"><Icone nome="erro" tamanho={16} />Sem política. Ninguém será avisado.</span>;
  if (alerta.silenciado) return <span className="sec">{alerta.silenciado === 'regra' ? 'Silenciado por regra' : alerta.silenciado === 'manutencao' ? 'Serviço em manutenção' : 'Silêncio geral'}</span>;
  if (!x.proximo) return <span className="erro-campo"><Icone nome="erro" tamanho={16} />{x.esgotado ? 'Todos foram avisados e ninguém assumiu' : 'Último passo feito'}</span>;
  const nomes = destinatarios(estado, x.proximo.alvos, x.proximoEm!).map((d) => (d.tipo === 'pessoa' ? estado.pessoas : estado.canais).find((p) => p.id === d.id)?.nome.split(' ')[0] ?? '');
  return <span><span className="sec">{nomes.length ? `${nomes.length > 2 ? `${nomes[0]} e mais ${nomes.length - 1}` : nomes.join(' e ')} em ` : 'Próximo passo em '}</span><strong className="num font-medio">{regressiva(x.proximoEm! - t)}</strong></span>;
}

/** Escada do escalonamento. O ponto Brasa marca onde estamos. */
export function Escada({ alerta }: { alerta: Alerta }) {
  const { estado, eu } = usePlantao();
  const segundo = useSegundo();
  // Quem assumiu ou resolveu parou a escada naquele instante: passo depois disso não aconteceu.
  const parou = alerta.estado === 'resolvido' ? alerta.assumidoEm ?? alerta.resolvidoEm : alerta.estado === 'em_atendimento' ? alerta.assumidoEm : alerta.pausadoDesde;
  const t = parou ? Math.min(segundo, Date.parse(parou)) : segundo;
  const x = andamento(estado, alerta, t);
  if (!x) return <Faixa tom="critico" icone="erro">Este alerta não tem política de escalonamento. Chame alguém pelo botão acima.</Faixa>;
  const inicio = Date.parse(alerta.cicloInicioEm);
  const parado = alerta.estado !== 'disparado' || alerta.pausadoDesde !== null || alerta.principalId !== null;
  const volta = x.atual?.volta ?? 0;
  const total = Math.max(...x.lista.map((s) => s.volta)) + 1;
  return (
    <div className="pilha-p">
      {total > 1 && <p className="t-legenda sec">Volta {volta + 1} de {total}</p>}
      <ol className="escada">
        {x.lista.filter((s) => s.volta === volta).map((s) => {
          const devido = inicio + s.minuto * MINUTO;
          const atual = s.ordinal === x.atual?.ordinal;
          const feito = x.atual !== null && s.ordinal <= x.atual.ordinal;
          const quem = destinatarios(estado, s.alvos, devido);
          return (
            <li key={s.ordinal} className={feito ? 'feito' : 'espera'} aria-current={atual && !parado ? 'step' : undefined}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">{atual && !parado ? <circle className="ponto" cx="10" cy="10" r="6" /> : <circle className={feito ? 'cheio' : 'vazio'} cx="10" cy="10" r="4.5" />}</svg>
              <div className="min-w-0">
                <p className="t-rotulo-m">{quem.length ? quem.map((q) => (q.tipo === 'pessoa' ? estado.pessoas : estado.canais).find((p) => p.id === q.id)?.nome).join(', ') : <span className="text-estado-critico-texto">Ninguém</span>}</p>
                <p className="t-legenda sec">{s.alvos.map((a) => nomeDoAlvo(estado, a)).join(', ')}</p>
              </div>
              <span className="t-legenda num sec text-right">{feito ? horaDe(devido, eu.fuso) : parado ? `+${minutosEmTexto(s.minuto)}` : <strong className="text-texto-primario font-medio">{regressiva(devido - t)}</strong>}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
