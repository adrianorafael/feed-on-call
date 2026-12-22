/** O texto que chega ao telefone. Curto, sem marcação e com o que decide: gravidade, o quê e onde. */
import type { Alerta, Prioridade } from './tipos';

export const NOME_DA_PRIORIDADE: Record<Prioridade, string> = { P1: 'Crítica', P2: 'Alta', P3: 'Média', P4: 'Baixa' };

export type Mensagem = { titulo: string; curta: string; falada: string; linhas: [string, string][]; link: string; textoDoLink: string };

export function mensagemDe(a: Alerta, servico: string, equipe: string, link: string): Mensagem {
  const onde = [servico, a.recurso].filter(Boolean).join(', ');
  const titulo = a.titulo.length > 110 ? `${a.titulo.slice(0, 107)}...` : a.titulo;
  return {
    titulo: `${a.prioridade} ${a.titulo}`, link, textoDoLink: 'Ver e assumir',
    curta: `${a.prioridade} ${titulo}${onde ? ` (${onde.slice(0, 60)})` : ''}. ${a.numero}. Assumir: ${link}`,
    falada: `Feed on-call. Alerta de prioridade ${NOME_DA_PRIORIDADE[a.prioridade].toLowerCase()}. ${titulo}. ${servico ? `Serviço ${servico}. ` : ''}Abra o link que enviamos ou entre no Feed on-call para assumir.`,
    linhas: ([['Alerta', a.numero], ['Prioridade', `${a.prioridade} ${NOME_DA_PRIORIDADE[a.prioridade]}`], ['Serviço', servico], ['Recurso', a.recurso], ['Equipe', equipe], ['Ambiente', a.ambiente]] as [string, string][]).filter(([, v]) => v),
  };
}
