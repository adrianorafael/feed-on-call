'use client';
import Link from 'next/link';
import { Cabecalho } from '@/components/ui';

const TECLAS: [string[], string][] = [
  [['N'], 'Abrir um alerta'], [['Ctrl', 'K'], 'Buscar'], [['J'], 'Próximo da lista'], [['K'], 'Anterior da lista'], [['X'], 'Marcar para agir em lote'], [['R'], 'Resolver o alerta escolhido'], [['Enter'], 'Abrir o alerta escolhido'], [['Esc'], 'Fechar a janela'],
];
const CONCEITOS: [string, string, string, string][] = [
  ['Alerta', 'Um problema que uma ferramenta contou. Se ela repetir, o alerta conta mais uma ocorrência e não avisa de novo. Quando ela diz que passou, ele se resolve sozinho.', '/alertas', 'Ver alertas'],
  ['Origem', 'Uma ferramenta conectada. Cada uma tem endereço próprio, que funciona como senha.', '/integracoes', 'Ver integrações'],
  ['Regra', 'Decide para onde vai o que chega: serviço, prioridade ou silêncio. Vale a primeira que casar.', '/servicos?ver=regras', 'Ver regras'],
  ['Escala', 'Quem responde em cada hora. As camadas se somam e a última vence. Uma substituição vence todas.', '/escalas', 'Ver escalas'],
  ['Escalonamento', 'Quem é avisado, em que ordem e com que espera. Assumir, adiar ou resolver para tudo.', '/escalonamento', 'Ver escalonamento'],
  ['Alertas relacionados', 'Problemas do mesmo serviço, em poucos minutos, entram no primeiro. Quem está de plantão recebe um chamado, não dez.', '/configuracoes', 'Mudar o prazo'],
  ['Sala de crise', 'Para quando o problema pede mais gente: um comandante, uma linha do tempo e o que fazer depois.', '/salas', 'Ver salas'],
];

export function Ajuda() {
  return (
    <>
      <Cabecalho titulo="Ajuda" sub="O que fazer quando o telefone toca e como o Feed on-call decide quem chamar." />
      <div className="duas">
        <div className="pilha">
          <section className="cartao" aria-labelledby="tocou"><header><h2 id="tocou" className="t-titulo-4">Recebi um aviso</h2></header><div className="corpo"><ol className="passos">
            <li><p><strong className="font-seminegrito">Assuma.</strong> Pelo link do aviso ou pela lista. O escalonamento para e o resto da equipe sabe que é com você.</p></li>
            <li><p><strong className="font-seminegrito">Precisa de ajuda?</strong> Chame uma pessoa ou use Escalar agora para adiantar o próximo passo.</p></li>
            <li><p><strong className="font-seminegrito">Não dá para resolver já?</strong> Adie. Ninguém é avisado até lá, e depois o escalonamento recomeça do primeiro passo.</p></li>
            <li><p><strong className="font-seminegrito">Resolva</strong> e escreva em uma frase o que funcionou. A próxima pessoa agradece.</p></li>
          </ol></div></section>
          <section className="cartao" aria-labelledby="conceitos"><header><h2 id="conceitos" className="t-titulo-4">Os nomes que usamos</h2></header><dl className="lista-ajuda">{CONCEITOS.map(([t, d, href, l]) => <div key={t} className="px-4 py-3 border-t border-borda-sutil first:border-t-0"><dt className="t-corpo-m-forte">{t}</dt><dd className="texto-corrido">{d} <Link href={href}>{l}</Link></dd></div>)}</dl></section>
        </div>
        <div className="pilha">
          <section className="cartao" aria-labelledby="teclas"><header><h2 id="teclas" className="t-titulo-4">Atalhos</h2></header><dl className="corpo pilha-p">{TECLAS.map(([k, d]) => <div key={d} className="fila justify-between"><dt>{d}</dt><dd className="fila gap-1">{k.map((x) => <kbd key={x}>{x}</kbd>)}</dd></div>)}</dl></section>
          <section className="cartao corpo pilha-p"><h2 className="t-titulo-4">Não recebi o aviso</h2><p>Confira nesta ordem.</p><ul className="pilha-p">
            <li><Link href="/meu-plantao">Seus contatos e o horário de silêncio</Link></li><li><Link href="/integracoes?ver=saida">O último teste do canal</Link></li><li><Link href="/configuracoes">O motor de avisos e o silêncio geral</Link></li></ul>
            <p className="t-legenda sec">A aba Avisos de cada alerta mostra quem foi avisado, por onde e o que falhou.</p></section>
        </div>
      </div>
    </>
  );
}
