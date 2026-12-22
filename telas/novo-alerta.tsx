'use client';
import { useRouter } from 'next/navigation';
import { usePlantao, useRascunho } from '@/components/plantao';
import { Area, Botao, Dialogo, Selecao, Texto } from '@/components/ui';
import { NOME_DA_PRIORIDADE } from '@/lib/dominio/mensagens';
import { PRIORIDADES, type Prioridade } from '@/lib/dominio/tipos';

export const OPCOES_DE_PRIORIDADE = PRIORIDADES.map((p) => [p, `${p} ${NOME_DA_PRIORIDADE[p]}`] as const);

export function NovoAlerta({ aoFechar }: { aoFechar: () => void }) {
  const { estado, avisar } = usePlantao();
  const router = useRouter();
  const f = useRascunho({ titulo: '', descricao: '', servicoId: '', prioridade: 'P2' as Prioridade });
  const servico = estado.servicos.find((s) => s.id === f.r.servicoId);
  const equipe = estado.equipes.find((e) => e.id === servico?.equipeId);
  const enviar = async () => {
    const r = await f.enviar({ tipo: 'alerta.criar', ...f.r, servicoId: f.r.servicoId || null, equipeId: null }, 'Alerta aberto. O plantão está sendo avisado.');
    if (r.ok) { aoFechar(); if (r.id) router.push(`/alertas/${r.id}`); } else avisar(r.erro);
  };
  return (
    <Dialogo titulo="Novo alerta" aoFechar={aoFechar}>
      <form className="pilha" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <Texto rotulo="O que está acontecendo" value={f.r.titulo} onValor={(titulo) => f.mudar({ titulo })} erro={f.erros.titulo} maxLength={200} autoFocus required />
        <div className="grade-campos">
          <Selecao rotulo="Serviço" vazio="Não sei" opcoes={estado.servicos.map((s) => [s.id, s.nome])} value={f.r.servicoId} onValor={(servicoId) => f.mudar({ servicoId, prioridade: estado.servicos.find((s) => s.id === servicoId)?.prioridadePadrao ?? f.r.prioridade })} />
          <Selecao rotulo="Prioridade" opcoes={OPCOES_DE_PRIORIDADE} value={f.r.prioridade} onValor={(p) => f.mudar({ prioridade: p as Prioridade })} />
        </div>
        <Area rotulo="Detalhes (opcional)" value={f.r.descricao} onValor={(descricao) => f.mudar({ descricao })} erro={f.erros.descricao} />
        <p className="ajuda">{equipe ? `Vai avisar a equipe ${equipe.nome}.` : 'Sem serviço, vale a política padrão das configurações.'}</p>
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>Abrir e avisar</Botao></div>
      </form>
    </Dialogo>
  );
}
