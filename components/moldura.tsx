'use client';
/** NavLateral e BarraSuperior (Figma 10:695 e 39:2347), com a navegação do plantão. */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { aberto } from '@/lib/dominio/tipos';
import { usePlantao } from './plantao';
import { Avatar, Botao, BotaoIcone, focarTitulo, Icone, type NomeDoIcone } from './ui';
import { NovoAlerta } from '@/telas/novo-alerta';

type Item = [href: string, texto: string, icone: NomeDoIcone, n?: number];

export function trocarTema() {
  const h = document.documentElement;
  const escuro = h.dataset.tema ? h.dataset.tema === 'escuro' : matchMedia('(prefers-color-scheme: dark)').matches;
  h.dataset.tema = escuro ? 'claro' : 'escuro';
  document.cookie = `feed-on-call-tema=${h.dataset.tema}; path=/; max-age=31536000; samesite=lax`;
}

export function Moldura({ children }: { children: ReactNode }) {
  const { estado, eu, demo, recado, avisar, servidor, pode } = usePlantao();
  const abre = pode({ tipo: 'alerta.criar', titulo: '', descricao: '', servicoId: null, equipeId: null, prioridade: 'P2' });
  const caminho = usePathname();
  const router = useRouter();
  const [gaveta, setGaveta] = useState(false);
  const [novo, setNovo] = useState(false);
  const busca = useRef<HTMLInputElement>(null);
  const nav = useRef<HTMLElement>(null);
  const botaoDoMenu = useRef<HTMLButtonElement>(null);
  const semDono = estado.alertas.filter((a) => a.estado === 'disparado' && !a.principalId && !a.silenciado).length;
  const grupos: Item[][] = [
    [['/', 'Agora', 'agora'], ['/alertas', 'Alertas', 'sirene', semDono], ['/salas', 'Salas de crise', 'mensagem', estado.salas.filter((s) => s.estado === 'aberta').length]],
    [['/escalas', 'Escalas', 'calendario'], ['/equipes', 'Equipes', 'pessoas'], ['/escalonamento', 'Escalonamento', 'passos']],
    [['/servicos', 'Serviços e rotas', 'rota'], ['/integracoes', 'Integrações', 'plugue'], ['/relatorios', 'Relatórios', 'grafico']],
  ];
  const atual = (href: string) => (href === '/' ? caminho === '/' : caminho.startsWith(href)) ? 'page' as const : undefined;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); busca.current?.focus(); return; }
      if (e.key === 'Escape') setGaveta(false);
      const alvo = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || alvo.closest('input, textarea, select, dialog, [contenteditable]')) return;
      if (e.key === 'n' && abre) { e.preventDefault(); setNovo(true); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [abre]);
  useEffect(() => {
    if (!gaveta) return;
    const botao = botaoDoMenu.current;
    const larga = matchMedia('(min-width: 1024px)');
    const fechar = () => setGaveta(false);
    nav.current?.querySelector('a')?.focus();
    larga.addEventListener('change', fechar);
    return () => { larga.removeEventListener('change', fechar); botao?.focus(); };
  }, [gaveta]);
  // Quem estava com o foco saiu da página (Assumir, trocar de tela): o foco vai para o título, e não se perde.
  useEffect(() => {
    let ultimo: Element | null = null;
    const marcar = () => { ultimo = document.activeElement; };
    const olhar = new MutationObserver(() => {
      if (!ultimo || ultimo.isConnected) return;
      if (document.activeElement === document.body) focarTitulo();
      ultimo = document.activeElement === document.body ? ultimo : document.activeElement;
    });
    document.addEventListener('focusin', marcar); document.addEventListener('click', marcar, true);
    olhar.observe(document.body, { childList: true, subtree: true });
    return () => { document.removeEventListener('focusin', marcar); document.removeEventListener('click', marcar, true); olhar.disconnect(); };
  }, []);

  return (
    <div className="app">
      <a href="#conteudo" className="ir-para-conteudo" inert={gaveta}>Ir para o conteúdo</a>
      <nav className="nav" aria-label="Principal" data-aberta={gaveta ? 'sim' : 'nao'} ref={nav}>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático; next/image injeta style e a CSP barra */}
        <Link href="/" className="marca" onClick={() => setGaveta(false)}><img src="/marca/logotipo-horizontal-negativo.svg" alt="Feed on-call, início" width="141" height="24" /></Link>
        <div className="flex flex-col gap-0.5">
          {grupos.map((g, i) => (
            <div key={i} className="contents">
              {i > 0 && <hr />}
              {g.map(([href, t, icone, n]) => <Link key={href} href={href} className="nav-item" aria-current={atual(href)} onClick={() => setGaveta(false)}><Icone nome={icone} />{t}{n ? <span className="n">{n}</span> : null}</Link>)}
            </div>
          ))}
        </div>
        <div className="pe">
          <Link href="/meu-plantao" aria-current={atual('/meu-plantao')} onClick={() => setGaveta(false)}><Avatar nome={eu.nome} /><span className="min-w-0 t-legenda"><strong className="t-corpo-m">{eu.nome}</strong>Meu plantão</span></Link>
          <Link href="/configuracoes" className="nav-item !px-2" aria-label="Configurações" title="Configurações" aria-current={atual('/configuracoes')} onClick={() => setGaveta(false)}><Icone nome="ajustes" /></Link>
          {!demo && <button type="button" className="nav-item !px-2 border-0 bg-transparent cursor-pointer" aria-label="Sair" title="Sair" onClick={() => void servidor?.sair()}><Icone nome="sair" /></button>}
        </div>
      </nav>
      {gaveta && <button type="button" className="veu" aria-label="Fechar o menu" onClick={() => setGaveta(false)} />}
      <div className="min-w-0" inert={gaveta}>
        {demo && <div className="faixa-demo"><Icone nome="info" tamanho={16} /><span>Demonstração com dados fictícios. Nenhum aviso sai de verdade e recarregar a página recomeça.</span></div>}
        <header className="barra">
          <span className="so-estreito"><BotaoIcone ref={botaoDoMenu} icone="menu" rotulo="Abrir o menu" aria-expanded={gaveta} onClick={() => setGaveta(true)} /></span>
          <form role="search" className="min-w-0" onSubmit={(e) => { e.preventDefault(); router.push(`/alertas?ver=todos&busca=${encodeURIComponent(busca.current?.value ?? '')}`); }}>
            <label className="controle"><Icone nome="busca" /><input ref={busca} type="search" name="busca" className="campo-embutido w-full" placeholder="Buscar alertas" aria-label="Buscar alertas" /><kbd className="so-largo">Ctrl K</kbd></label>
          </form>
          <div className="fim">
            {abre && <><span className="so-largo fila"><Botao tipo="primario" icone="novo" onClick={() => setNovo(true)}>Novo alerta</Botao><kbd aria-hidden="true">N</kbd></span>
            <span className="so-estreito"><BotaoIcone icone="novo" rotulo="Novo alerta" onClick={() => setNovo(true)} /></span></>}
            <BotaoIcone icone="lua" rotulo="Trocar entre claro e escuro" onClick={trocarTema} />
            <Link href="/ajuda" className="botao-icone" aria-label="Ajuda" title="Ajuda"><Icone nome="ajuda" /></Link>
          </div>
        </header>
        {estado.config.silencioAte && <FaixaDeSilencio />}
        <main id="conteudo" className="miolo">{children}</main>
      </div>
      {novo && <NovoAlerta aoFechar={() => setNovo(false)} />}
      <div role="status" aria-live="polite">{recado && <div className="recado"><span>{recado}</span><button type="button" className="border-0 bg-transparent text-inherit cursor-pointer p-1" aria-label="Fechar o recado" onClick={() => avisar('')}><Icone nome="fechar" tamanho={16} /></button></div>}</div>
      <span className="visualmente-oculto">{estado.alertas.filter(aberto).length} alertas abertos</span>
    </div>
  );
}

function FaixaDeSilencio() {
  const { estado, agora, executar, pode } = usePlantao();
  const ate = Date.parse(estado.config.silencioAte!);
  if (ate <= agora) return null;
  const c = { tipo: 'silencio.geral', minutos: null, motivo: '' } as const;
  return (
    <div className="faixa-demo" role="alert"><Icone nome="sino-off" tamanho={16} /><span>Silêncio geral ligado por mais {Math.ceil((ate - agora) / 60_000)} min. Ninguém está sendo avisado.</span>
      {pode(c) && <button type="button" className="link-texto border-0 bg-transparent cursor-pointer" onClick={() => void executar(c, 'Avisos ligados de novo.')}>Ligar os avisos</button>}
    </div>
  );
}
