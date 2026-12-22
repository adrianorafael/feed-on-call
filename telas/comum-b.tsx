'use client';
/** Peças usadas pelas telas de serviços, integrações, relatórios e configurações. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { usePlantao } from '@/components/plantao';
import { Botao, Dialogo, Faixa } from '@/components/ui';
import { usos } from '@/lib/dominio/comandos';
import { diaDe, instante, local, minutos } from '@/lib/dominio/tempo';

/** Estado da tela no endereço, para dar para mandar o link a alguém. */
export function useNaUrl() {
  const q = useSearchParams();
  const router = useRouter();
  const caminho = usePathname();
  return {
    ler: (k: string) => q.get(k) ?? '',
    ir: (p: Record<string, string>, limpar = false) => {
      const n = new URLSearchParams(limpar ? undefined : q);
      for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); else n.delete(k);
      router.push(`${caminho}${n.size ? `?${n}` : ''}`, { scroll: limpar });
    },
  };
}

/** Texto do catálogo: o que vem entre crases aparece como código. */
export function Rico({ children }: { children: string }): ReactNode {
  return children.split('`').map((t, i) => (i % 2 ? <code key={i} className="chip mono">{t}</code> : t));
}

const dois = (n: number) => String(n).padStart(2, '0');
export function paraCampo(iso: string, fuso: string): string {
  const l = local(Date.parse(iso), fuso);
  return `${new Date(l.dia * 86_400_000).toISOString().slice(0, 10)}T${dois(Math.floor(l.minuto / 60))}:${dois(l.minuto % 60)}`;
}
export function doCampo(v: string, fuso: string): string {
  const [d, h] = v.split('T');
  return d && h ? new Date(instante(diaDe(d), minutos(h.slice(0, 5)), fuso)).toISOString() : '';
}

export function ErroGeral({ erros }: { erros: Record<string, string> }) {
  const chaves = Object.keys(erros).filter(Boolean);
  if (!erros['']) return null;
  return <div role="alert"><Faixa tom="critico" icone="erro">{chaves.length ? 'Confira os campos marcados.' : erros['']}</Faixa></div>;
}

type Colecao = Parameters<typeof usos>[1];
export function Excluir({ colecao, id, nome, efeito, aoFechar, aoExcluir }: { colecao: Colecao; id: string; nome: string; efeito: string; aoFechar: () => void; aoExcluir?: () => void }) {
  const { estado, executar } = usePlantao();
  const [enviando, setEnviando] = useState(false);
  const u = usos(estado, colecao, id);
  const excluir = async () => {
    setEnviando(true);
    const r = await executar({ tipo: 'excluir', colecao, id }, `${nome} foi excluído.`);
    setEnviando(false);
    if (r.ok) { aoFechar(); aoExcluir?.(); }
  };
  return (
    <Dialogo titulo={`Excluir ${nome}`} aoFechar={aoFechar}>
      <div className="pilha">
        {u.length ? <Faixa tom="alerta" icone="atencao"><span>Ainda está em uso por {u.join(', ')}. Troque lá antes de excluir.</span></Faixa> : <p>{efeito}</p>}
        <div className="botoes"><Botao onClick={aoFechar}>{u.length ? 'Fechar' : 'Cancelar'}</Botao>{u.length === 0 && <Botao tipo="critico" icone="lixo" carregando={enviando} onClick={() => void excluir()}>Excluir</Botao>}</div>
      </div>
    </Dialogo>
  );
}
