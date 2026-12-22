'use client';
/**
 * A linha do plantão: quem responde, quando troca e onde há buraco. SVG
 * desenhado na largura medida, porque a CSP não deixa usar style.
 */
import { useEffect, useRef, useState } from 'react';
import { trechos, type Trecho } from '@/lib/dominio/escalas';
import { instante, local } from '@/lib/dominio/tempo';
import { DIA, type Escala, type Substituicao } from '@/lib/dominio/tipos';
import { dataHora, diaCurto, horaDe } from '@/lib/formatos';
import { usePlantao } from './plantao';

/** Turnos seguidos da mesma pessoa viram um só no desenho, mesmo de camadas diferentes. */
function juntar(t: Trecho[]): Trecho[] {
  const r: Trecho[] = [];
  for (const s of t) {
    const u = r.at(-1);
    if (u && u.plantao?.pessoaId === s.plantao?.pessoaId && u.plantao?.substituicaoId === s.plantao?.substituicaoId) u.ate = s.ate; else r.push({ ...s });
  }
  return r;
}
const ALTURA = 30;
const VAO = 14;

export function LinhaDoPlantao({ escalas, substituicoes, dias, de, semNome }: { escalas: Escala[]; substituicoes?: Substituicao[]; dias: number; de?: number; semNome?: boolean }) {
  const { estado, eu, agora } = usePlantao();
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(960);
  useEffect(() => {
    const o = new ResizeObserver(([x]) => { if (x) setLargura(Math.max(300, Math.floor(x.contentRect.width))); });
    if (caixa.current) o.observe(caixa.current);
    return () => o.disconnect();
  }, []);
  const fuso = eu.fuso;
  const hoje = local(de ?? agora, fuso).dia;
  const inicio = instante(hoje, 0, fuso);
  const fim = instante(hoje + dias, 0, fuso);
  const lado = semNome || largura < 640 ? 0 : 168;
  const x = (t: number) => lado + ((Math.min(Math.max(t, inicio), fim) - inicio) / (fim - inicio)) * (largura - lado - 1);
  const faixa = ALTURA + VAO + (lado || semNome ? 0 : 16);
  const topo = 26;
  const altura = topo + escalas.length * faixa;
  const quadro = { pessoas: estado.pessoas, substituicoes: substituicoes ?? estado.substituicoes };
  const nome = (id: string) => estado.pessoas.find((p) => p.id === id)?.nome ?? '';
  const linhas = escalas.map((e) => ({ e, t: juntar(trechos(e, quadro, inicio, fim)) }));
  const cada = largura - lado < dias * 62 ? Math.ceil((dias * 62) / (largura - lado)) : 1;
  const agoraX = x(agora);
  return (
    <div ref={caixa}>
      <svg className="plantao" width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} aria-hidden="true">
        {Array.from({ length: dias }, (_, i) => {
          const t = instante(hoje + i, 0, fuso);
          return <g key={i}><line className="dia" x1={x(t)} x2={x(t)} y1={i % cada === 0 ? 4 : topo} y2={altura - VAO + 4} />{i % cada === 0 && x(t) + 62 < largura && <text x={x(t) + 6} y={14}>{hoje + i === local(agora, fuso).dia ? 'hoje' : diaCurto(t + DIA / 2, fuso)}</text>}</g>;
        })}
        {linhas.map(({ e, t }, i) => {
          const y = topo + i * faixa + (lado || semNome ? 0 : 16);
          return (
            <g key={e.id}>
              {!semNome && <text className="nome" x={0} y={lado ? y + 19 : y - 5}>{lado && e.nome.length > 25 ? `${e.nome.slice(0, 24)}…` : e.nome}</text>}
              {t.map((s) => {
                const a = x(s.de) + 1;
                const l = Math.max(1, x(s.ate) - x(s.de) - 2);
                const vivo = s.de <= agora && agora < s.ate;
                if (!s.plantao) return <g key={s.de}><title>{`Ninguém de plantão, ${dataHora(s.de, fuso)} até ${dataHora(s.ate, fuso)}`}</title><rect className="buraco" x={a} y={y} width={l} height={ALTURA} rx="4" />{l > 76 && <text className="descoberto" x={a + 8} y={y + 19}>Ninguém</text>}</g>;
                const n = nome(s.plantao.pessoaId);
                const cabe = l > n.length * 7 + 14 ? n : l > n.split(' ')[0]!.length * 7.4 + 12 ? n.split(' ')[0] : l > 24 ? n.split(' ').map((p) => p[0]).join('') : '';
                const cl = [vivo ? 'agora' : '', s.plantao.pessoaId === eu.id ? 'meu' : '', s.plantao.substituicaoId ? 'troca' : ''].join(' ');
                return <g key={s.de}><title>{`${n}, ${dataHora(s.de, fuso)} até ${dataHora(s.ate, fuso)}${s.plantao.substituicaoId ? ' (substituição)' : ''}`}</title><rect className={`turno ${cl}`} x={a} y={y} width={l} height={ALTURA} rx="4" /><text className={`nome ${vivo ? 'agora' : ''}`} x={a + 7} y={y + 19}>{cabe}</text></g>;
              })}
            </g>
          );
        })}
        {agora >= inicio && agora < fim && <g><line className="fio" x1={agoraX} x2={agoraX} y1={20} y2={altura - VAO + 6} /><circle className="ponto" cx={agoraX} cy={20} r="4.5" /></g>}
      </svg>
      <ul className="visualmente-oculto">
        {linhas.flatMap(({ e, t }) => t.slice(0, 40).map((s) => <li key={`${e.id}${s.de}`}>{e.nome}: {s.plantao ? nome(s.plantao.pessoaId) : 'ninguém'}, de {dataHora(s.de, fuso)} até {horaDe(s.ate, fuso)}</li>))}
      </ul>
    </div>
  );
}
