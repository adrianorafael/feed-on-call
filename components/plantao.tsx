'use client';
/**
 * Provedor do estado. Na demonstração, aplica os comandos no navegador e faz
 * o motor andar. Na instalação, manda o comando ao servidor e recarrega.
 */
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { aplicar, impedimento, type Comando } from '@/lib/dominio/comandos';
import { simularEnvio } from '@/lib/dominio/exemplo';
import { receber } from '@/lib/dominio/entrada';
import { tique } from '@/lib/dominio/motor';
import type { Contexto, Estado, Pessoa, Sinal } from '@/lib/dominio/tipos';

export type Resposta = { ok: true; id?: string } | { ok: false; erro: string; campos?: Record<string, string> };
export type Segredos = { endereco?: string; token?: string; feito?: string };
export type AcoesDoServidor = {
  executar: (c: Comando) => Promise<Resposta>;
  credenciais: (origemId: string, assinatura?: string) => Promise<Resposta & { segredos?: Segredos }>;
  segredoDoCanal: (canalId: string, segredos: Record<string, string>) => Promise<Resposta>;
  testarCanal: (canalId: string, destino: string) => Promise<Resposta>;
  credencialDoFeedsm: (token: string) => Promise<Resposta>;
  sair: () => Promise<void>;
};
type Valor = {
  estado: Estado; eu: Pessoa; agora: number; demo: boolean; urlBase: string; servidor: AcoesDoServidor | null;
  executar: (c: Comando, recado?: string) => Promise<Resposta>; pode: (c: Comando) => boolean; motivo: (c: Comando) => string | null;
  /** Só na demonstração: faz de conta que a ferramenta chamou. */
  simular: (origemId: string, conector: string, sinais: Sinal[]) => string | null;
  /** Só na demonstração: muda o que no servidor seria credencial. */
  ajustar: (f: (e: Estado) => void) => void;
  recado: string; avisar: (t: string) => void;
};
const Ctx = createContext<Valor | null>(null);
export function usePlantao(): Valor {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlantao fora do provedor');
  return v;
}

export function novoId(): string { return crypto.randomUUID(); }
function contexto(e: Estado, agora: number, atorId: string | null): Contexto {
  let n = e.alertas.reduce((m, a) => Math.max(m, Number(a.numero.slice(3))), 0);
  return { agora, atorId, id: novoId, numero: () => `ALR${String(++n).padStart(7, '0')}` };
}

export function ProvedorPlantao({ inicial, euId, agoraInicial, demo, urlBase, servidor: acoes, children }: {
  inicial: Estado; euId: string; agoraInicial: number; demo: boolean; urlBase: string; servidor: AcoesDoServidor | null; children: ReactNode;
}) {
  const router = useRouter();
  const [local, setLocal] = useState(inicial);
  const [agora, setAgora] = useState(agoraInicial);
  const [recado, setRecado] = useState('');
  const estado = demo ? local : inicial;
  const atual = useRef(estado);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { atual.current = estado; }, [estado]);

  // Credencial e teste gravam por fora de `executar`: sem recarregar, a tela mostraria o estado antigo até o próximo ciclo.
  const servidor = useMemo<AcoesDoServidor | null>(() => {
    if (!acoes) return null;
    const eRecarrega = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { const r = await f(...a); router.refresh(); return r; };
    return { ...acoes, credenciais: eRecarrega(acoes.credenciais), segredoDoCanal: eRecarrega(acoes.segredoDoCanal), testarCanal: eRecarrega(acoes.testarCanal), credencialDoFeedsm: eRecarrega(acoes.credencialDoFeedsm) };
  }, [acoes, router]);

  const gravar = useCallback((e: Estado) => { atual.current = e; setLocal(e); setAgora(Date.now()); }, []);
  const avisar = useCallback((t: string) => { setRecado(t); clearTimeout(relogio.current); relogio.current = setTimeout(() => setRecado(''), 6_000); }, []);

  useEffect(() => {
    const bater = () => {
      if (document.hidden) return;
      const t = Date.now();
      if (!demo) { setAgora(t); router.refresh(); return; }
      const e = structuredClone(atual.current);
      tique(e, contexto(e, t, null));
      simularEnvio(e, t);
      gravar(e);
    };
    const i = setInterval(bater, demo ? 5_000 : 15_000);
    return () => clearInterval(i);
  }, [demo, gravar, router]);

  const executar = useCallback(async (c: Comando, texto?: string): Promise<Resposta> => {
    let r: Resposta;
    if (demo) {
      const t = Date.now();
      const x = aplicar(atual.current, c, contexto(atual.current, t, euId));
      if (x.ok) { tique(x.estado, contexto(x.estado, t, null)); simularEnvio(x.estado, t); gravar(x.estado); }
      r = x.ok ? { ok: true, ...(x.id ? { id: x.id } : {}) } : x;
    } else {
      try { r = await servidor!.executar(c); } catch { r = { ok: false, erro: 'Não conseguimos falar com o servidor. Nada foi alterado. Tente de novo.' }; }
      if (r.ok) router.refresh();
    }
    if (r.ok) { if (texto) avisar(texto); } else if (!r.campos) avisar(r.erro);
    return r;
  }, [demo, euId, gravar, router, servidor, avisar]);

  const eu = estado.pessoas.find((p) => p.id === euId)!;
  const valor = useMemo<Valor>(() => ({
    estado, eu, agora, demo, urlBase, servidor, executar, recado, avisar,
    motivo: (c) => impedimento(estado, euId, c), pode: (c) => impedimento(estado, euId, c) === null,
    simular: (origemId, conector, sinais) => {
      const t = Date.now();
      const e = structuredClone(atual.current);
      receber(e, origemId, conector, sinais, contexto(e, t, null));
      tique(e, contexto(e, t, null)); simularEnvio(e, t); gravar(e);
      return e.alertas.find((a) => a.chave === sinais[0]?.chave && a.origemId === origemId && a.estado !== 'resolvido')?.numero ?? null;
    },
    ajustar: (f) => { const e = structuredClone(atual.current); f(e); gravar(e); },
  }), [estado, eu, agora, demo, urlBase, servidor, executar, recado, avisar, euId, gravar]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** Relógio de um segundo, só para quem mostra contagem. */
export function useSegundo(): number {
  const { agora } = usePlantao();
  const [t, setT] = useState(agora);
  useEffect(() => { const i = setInterval(() => setT(Date.now()), 1_000); return () => clearInterval(i); }, []);
  return Math.max(t, agora);
}
/** Formulário de um cadastro: rascunho, erros por campo e envio. */
export function useRascunho<T extends object>(inicial: T) {
  const [r, setR] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const { executar } = usePlantao();
  return {
    r, erros, enviando, setR, mudar: (p: Partial<T>) => setR((x) => ({ ...x, ...p })),
    enviar: async (c: Comando, recado: string): Promise<Resposta> => {
      setEnviando(true);
      const x = await executar(c, recado);
      setEnviando(false);
      setErros(x.ok ? {} : { ...x.campos, '': x.erro });
      return x;
    },
  };
}
