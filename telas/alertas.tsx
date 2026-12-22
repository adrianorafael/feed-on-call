'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BotaoAssumir, DialogoAdiar, DialogoResolver, ProximoAviso } from '@/components/alerta';
import { usePlantao } from '@/components/plantao';
import { Abas, Botao, Cabecalho, EstadoDoAlertaEtiqueta, PrioridadeEtiqueta, Selecao, Texto, Vazio } from '@/components/ui';
import { CATALOGO, nomeDoConector } from '@/lib/dominio/conectores/catalogo';
import { aberto, peso, type Alerta } from '@/lib/dominio/tipos';
import { dataHora, haQuanto } from '@/lib/formatos';
import { OPCOES_DE_PRIORIDADE } from './novo-alerta';

const PAGINA = 25;

export function Alertas() {
  const { estado, eu, agora, pode } = usePlantao();
  const q = useSearchParams();
  const router = useRouter();
  const caminho = usePathname();
  const g = (k: string) => q.get(k) ?? '';
  const ver = g('ver') || 'abertos';
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(-1);
  const [limite, setLimite] = useState(PAGINA);
  const [dialogo, setDialogo] = useState<{ tipo: 'resolver' | 'adiar'; alertas: Alerta[] } | null>(null);
  const filtrar = (p: Record<string, string>) => {
    const n = new URLSearchParams(q);
    for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); else n.delete(k);
    setMarcados(new Set()); setCursor(-1); setLimite(PAGINA);
    router.replace(`${caminho}${n.size ? `?${n}` : ''}`, { scroll: false });
  };

  const testes: Record<string, (a: Alerta) => boolean> = useMemo(() => ({
    abertos: aberto, 'sem-dono': (a) => a.estado === 'disparado' && !a.principalId && !a.silenciado, meus: (a) => aberto(a) && a.responsavelId === eu.id,
    adiados: (a) => a.estado === 'adiado', resolvidos: (a) => a.estado === 'resolvido', todos: () => true,
  }), [eu.id]);
  const [busca, equipe, servico, prioridade, ferramenta] = ['busca', 'equipe', 'servico', 'prioridade', 'ferramenta'].map(g) as [string, string, string, string, string];
  const base = useMemo(() => {
    const t = busca.toLowerCase();
    return estado.alertas.filter((a) => (!equipe || a.equipeId === equipe) && (!servico || a.servicoId === servico) && (!prioridade || a.prioridade === prioridade) && (!ferramenta || a.conector === ferramenta)
      && (!t || [a.numero, a.titulo, a.descricao, a.recurso, a.incidente?.numero ?? '', ...Object.values(a.etiquetas)].some((v) => v.toLowerCase().includes(t))));
  }, [estado.alertas, busca, equipe, servico, prioridade, ferramenta]);
  const lista = useMemo(() => base.filter(testes[ver] ?? aberto).sort((a, b) => ver === 'resolvidos' || ver === 'todos' ? b.criadoEm.localeCompare(a.criadoEm) : Number(a.estado !== 'disparado') - Number(b.estado !== 'disparado') || Number(!!a.principalId) - Number(!!b.principalId) || peso(a.prioridade) - peso(b.prioridade) || a.criadoEm.localeCompare(b.criadoEm)), [base, testes, ver]);
  const visiveis = lista.slice(0, limite);
  const escolhidos = lista.filter((a) => marcados.has(a.id) && aberto(a));
  const podeAgir = pode({ tipo: 'alerta.assumir', ids: ['x'] });
  const marcar = useCallback((id: string) => setMarcados((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }), []);

  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input:not([type=checkbox]), textarea, select, dialog')) return;
      const a = visiveis[cursor];
      if (e.key === 'j') setCursor((c) => Math.min(c + 1, visiveis.length - 1));
      else if (e.key === 'k') setCursor((c) => Math.max(c - 1, 0));
      else if (!a) return;
      else if (e.key === 'x' && podeAgir) marcar(a.id);
      else if (e.key === 'Enter' && !(e.target as HTMLElement).closest('a, button')) router.push(`/alertas/${a.numero}`);
      else if (e.key === 'r' && podeAgir && aberto(a)) setDialogo({ tipo: 'resolver', alertas: [a] });
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', t);
    return () => document.removeEventListener('keydown', t);
  }, [cursor, visiveis, marcar, podeAgir, router]);
  useEffect(() => { document.querySelector('[data-cursor="sim"]')?.scrollIntoView({ block: 'nearest' }); }, [cursor]);

  const n = (k: string) => base.filter(testes[k]!).length;
  const filtrado = !!(busca || equipe || servico || prioridade || ferramenta);
  return (
    <>
      <Cabecalho titulo="Alertas" sub={<span className="so-largo"><kbd>J</kbd> e <kbd>K</kbd> andam pela lista, <kbd>X</kbd> marca, <kbd>R</kbd> resolve e <kbd>Enter</kbd> abre.</span>} />
      <Abas rotulo="Situação" atual={ver} onAba={(v) => filtrar({ ver: v === 'abertos' ? '' : v })} abas={[['abertos', 'Abertos', n('abertos')], ['sem-dono', 'Sem dono', n('sem-dono')], ['meus', 'Meus', n('meus')], ['adiados', 'Adiados', n('adiados')], ['resolvidos', 'Resolvidos', n('resolvidos')], ['todos', 'Todos']]}>
      <div className="filtros">
        <Texto key={busca} rotulo="Buscar" classe="busca" type="search" defaultValue={busca} placeholder="Número, título, recurso ou etiqueta" onValor={() => {}} onBlur={(e) => { if (e.target.value !== busca) filtrar({ busca: e.target.value }); }} onKeyDown={(e) => { if (e.key === 'Enter') filtrar({ busca: e.currentTarget.value }); }} />
        <Selecao rotulo="Equipe" vazio="Todas" opcoes={estado.equipes.map((x) => [x.id, x.nome])} value={equipe} onValor={(v) => filtrar({ equipe: v })} />
        <Selecao rotulo="Serviço" vazio="Todos" opcoes={estado.servicos.map((x) => [x.id, x.nome])} value={servico} onValor={(v) => filtrar({ servico: v })} />
        <Selecao rotulo="Prioridade" vazio="Todas" opcoes={OPCOES_DE_PRIORIDADE} value={prioridade} onValor={(v) => filtrar({ prioridade: v })} />
        <Selecao rotulo="Ferramenta" vazio="Todas" opcoes={CATALOGO.filter((c) => estado.origens.some((o) => o.conector === c.id)).map((c) => [c.id, c.nome])} value={ferramenta} onValor={(v) => filtrar({ ferramenta: v })} />
        {filtrado && <Botao tipo="terciario" onClick={() => filtrar({ busca: '', equipe: '', servico: '', prioridade: '', ferramenta: '' })}>Limpar</Botao>}
      </div>
      <section className="cartao" aria-label="Lista de alertas">
        {escolhidos.length > 0 && (
          <div className="lote" role="toolbar" aria-label="Ações em lote"><strong className="font-seminegrito">{escolhidos.length} marcados</strong>
            <BotaoAssumir alertas={escolhidos} /><Botao icone="certo" onClick={() => setDialogo({ tipo: 'resolver', alertas: escolhidos })}>Resolver</Botao><Botao icone="pausa" onClick={() => setDialogo({ tipo: 'adiar', alertas: escolhidos })}>Adiar</Botao><Botao tipo="terciario" onClick={() => setMarcados(new Set())}>Desmarcar</Botao>
          </div>)}
        {lista.length === 0 ? <Vazio icone={filtrado ? 'busca' : 'ok'} titulo={filtrado ? 'Nenhum alerta com estes filtros' : 'Nenhum alerta aqui'}><p className="sec">{filtrado ? 'Tire um filtro ou procure em Todos.' : 'Quando uma ferramenta avisar, o alerta aparece nesta lista.'}</p></Vazio> : (
          <div className="tabela-caixa"><table className="tabela responsiva lista-alertas">
            <thead><tr>{podeAgir && <th><input type="checkbox" className="marca-caixa" aria-label="Marcar todos os visíveis" checked={visiveis.filter(aberto).length > 0 && visiveis.filter(aberto).every((a) => marcados.has(a.id))} onChange={(e) => setMarcados(new Set(e.target.checked ? visiveis.filter(aberto).map((a) => a.id) : []))} /></th>}<th>Número</th><th>Alerta</th><th>Prioridade</th><th>Situação</th><th>Responsável ou próximo aviso</th><th>Recebido</th></tr></thead>
            <tbody>{visiveis.map((a, i) => {
              const p = estado.pessoas.find((x) => x.id === a.responsavelId);
              const principal = estado.alertas.find((x) => x.id === a.principalId);
              return (
                <tr key={a.id} data-cursor={i === cursor ? 'sim' : undefined} data-marcada={marcados.has(a.id) ? 'sim' : undefined}>
                  {podeAgir && <td>{aberto(a) && <input type="checkbox" className="marca-caixa" checked={marcados.has(a.id)} aria-label={`Marcar ${a.numero}`} onChange={() => marcar(a.id)} />}</td>}
                  <td className="numero"><Link href={`/alertas/${a.numero}`} className="mono">{a.numero}</Link></td>
                  <td className="inteira"><div><Link href={`/alertas/${a.numero}`} className="titulo-link">{a.titulo}</Link><p className="t-legenda sec">{[estado.servicos.find((s) => s.id === a.servicoId)?.nome ?? a.servicoOrigem, nomeDoConector(a.conector), a.ocorrencias > 1 ? `${a.ocorrencias} ocorrências` : ''].filter(Boolean).join(', ')}</p></div></td>
                  <td><PrioridadeEtiqueta p={a.prioridade} /></td>
                  <td><EstadoDoAlertaEtiqueta alerta={a} /></td>
                  <td className="t-legenda inteira">{p ? p.nome : principal && aberto(a) ? <span className="sec">Relacionado a <Link href={`/alertas/${principal.numero}`}>{principal.numero}</Link></span> : a.estado === 'disparado' ? <ProximoAviso alerta={a} /> : a.adiadoAte ? <span className="sec">Volta em {dataHora(a.adiadoAte, eu.fuso)}</span> : <span className="sec">Ninguém</span>}</td>
                  <td className="t-legenda sec fim"><time dateTime={a.criadoEm} title={dataHora(a.criadoEm, eu.fuso)}>{haQuanto(a.criadoEm, agora)}</time></td>
                </tr>);
            })}</tbody>
          </table></div>)}
        {lista.length > 0 && <div className="corpo fila justify-between flex-wrap border-t border-borda-sutil"><span className="t-legenda sec">Mostrando {visiveis.length} de {lista.length}</span>{visiveis.length < lista.length && <Botao onClick={() => setLimite((l) => l + PAGINA)}>Carregar mais</Botao>}</div>}
      </section>
      </Abas>
      {dialogo?.tipo === 'resolver' && <DialogoResolver alertas={dialogo.alertas} aoFechar={() => { setDialogo(null); setMarcados(new Set()); }} />}
      {dialogo?.tipo === 'adiar' && <DialogoAdiar alertas={dialogo.alertas} aoFechar={() => { setDialogo(null); setMarcados(new Set()); }} />}
    </>
  );
}
