'use client';
import { useState } from 'react';
import { novoId, usePlantao, useRascunho } from '@/components/plantao';
import { Botao, Dialogo, Etiqueta, Faixa, ICONE_DO_MEIO, Icone, Marcar, Menu, NOME_DO_MEIO, Selecao, Texto, Vazio } from '@/components/ui';
import { MEIOS_DE_GRUPO, MEIOS_PESSOAIS, type Canal, type Meio } from '@/lib/dominio/tipos';
import { haQuanto } from '@/lib/formatos';
import { ErroGeral, Excluir } from './comum-b';

type CampoDoCanal = [chave: string, rotulo: string, exemplo: string, ajuda?: string];
const twilio = (de: string): Descricao => ({ provedor: 'Twilio', config: [['conta', 'Account SID', 'AC...'], ['de', 'Número de origem', de]], segredos: [['token', 'Auth Token', '']], teste: ['Telefone', '+5511987654321'] });
type Descricao = { provedor: string; config: CampoDoCanal[]; segredos: CampoDoCanal[]; teste: [string, string] | null };
/** As chaves de `segredos` são as que o servidor lê ao enviar. */
export const CAMPOS_DO_CANAL: Record<Meio, Descricao> = {
  voz: twilio('+551130000000'), sms: twilio('+551130000000'), whatsapp: { ...twilio('+14155238886'), config: [...twilio('+14155238886').config, ['modelo', 'Content SID do modelo (opcional)', 'HX...', 'Sem modelo aprovado, o WhatsApp só entrega a quem escreveu nas últimas 24 horas.']] },
  telegram: { provedor: 'Bot do Telegram', config: [], segredos: [['token', 'Token do bot', '', 'O BotFather mostra ao criar o bot.']], teste: ['Número do chat', '123456789'] },
  email: { provedor: 'Resend', config: [['de', 'Remetente', 'plantao@suaempresa.com.br', 'O domínio precisa estar verificado no provedor.']], segredos: [['chave', 'Chave de API', '']], teste: ['E-mail', 'voce@suaempresa.com.br'] }, // scan-secrets:allow
  push: { provedor: 'IFTTT Webhooks', config: [['evento', 'Nome do evento', 'feed_on_call']], segredos: [['chave', 'Chave do Webhooks', '']], teste: null },
  slack: { provedor: 'Incoming Webhook', config: [], segredos: [['url', 'Endereço do webhook', 'https://hooks.slack.com/services/...']], teste: null },
  teams: { provedor: 'Workflows', config: [], segredos: [['url', 'Endereço do fluxo', 'https://', 'Crie no Teams com o gatilho "quando uma solicitação de webhook é recebida".']], teste: null },
  webhook: { provedor: 'Qualquer endereço HTTPS', config: [], segredos: [['url', 'Endereço', 'https://'], ['assinatura', 'Segredo da assinatura (opcional)', '']], teste: null },
};
const meioDeGrupo = (m: Meio) => (MEIOS_DE_GRUPO as readonly string[]).includes(m);

export function Canais() {
  const { estado, agora, pode } = usePlantao();
  const [editar, setEditar] = useState<Canal | null>(null);
  const [segredo, setSegredo] = useState<Canal | null>(null);
  const [testar, setTestar] = useState<Canal | null>(null);
  const [excluir, setExcluir] = useState<Canal | null>(null);
  const novo: Canal = { id: '', nome: '', meio: 'sms', ativo: true, equipeId: null, config: {}, temSegredo: false, ultimoTeste: null };
  const mexe = pode({ tipo: 'canal.salvar', dados: novo });
  const usados = new Set(estado.pessoas.flatMap((p) => (p.ativa ? p.contatos.map((c) => c.meio) : [])));
  const faltam = MEIOS_PESSOAIS.filter((m) => usados.has(m) && !estado.canais.some((c) => c.meio === m && c.ativo && c.temSegredo));
  return (
    <div className="pilha">
      {faltam.length > 0 && <Faixa tom="alerta" icone="atencao"><span>Há gente com {faltam.map((m) => NOME_DO_MEIO[m]).join(', ')} cadastrado e nenhum canal ligado para isso. Estes contatos não recebem aviso.</span></Faixa>}
      <section className="cartao" aria-labelledby="canais">
        <header><div><h2 id="canais" className="t-titulo-4">Canais de saída</h2><p className="t-legenda sec">O provedor que leva o aviso até cada contato ou grupo.</p></div>{mexe && <Botao icone="novo" onClick={() => setEditar({ ...novo, id: novoId() })}>Novo canal</Botao>}</header>
        {estado.canais.length === 0 ? <Vazio icone="enviar" titulo="Nenhum canal ligado"><p className="sec">Sem canal, o alerta aparece aqui dentro e não chega a ninguém. Comece por ligação ou SMS.</p></Vazio> : (
          <ul className="lista">{estado.canais.map((c) => (
            <li key={c.id} className="linha quebravel">
              <span className="sigla"><Icone nome={ICONE_DO_MEIO[c.meio]} /></span>
              <div className="cresce"><strong className="t-corpo-m-forte">{c.nome}</strong><p className="t-legenda sec quebra">{[NOME_DO_MEIO[c.meio], CAMPOS_DO_CANAL[c.meio].provedor, c.config.de, estado.equipes.find((q) => q.id === c.equipeId)?.nome].filter(Boolean).join(', ')}</p></div>
              <span className="t-legenda">{!c.ativo ? <Etiqueta tom="neutro" icone="pausa">Desligado</Etiqueta> : !c.temSegredo ? <Etiqueta tom="alerta" icone="atencao">Falta a credencial</Etiqueta> : c.ultimoTeste ? <Etiqueta tom={c.ultimoTeste.ok ? 'sucesso' : 'critico'} icone={c.ultimoTeste.ok ? 'ok' : 'erro'}>{c.ultimoTeste.ok ? 'Teste passou' : 'Teste falhou'} {haQuanto(c.ultimoTeste.em, agora)}</Etiqueta> : <Etiqueta tom="alerta" icone="ponto">Nunca testado</Etiqueta>}
                {c.ultimoTeste && !c.ultimoTeste.ok && <span className="sec block quebra">{c.ultimoTeste.detalhe}</span>}</span>
              {mexe && <span className="fila">{c.temSegredo ? <Botao onClick={() => setTestar(c)}>Testar</Botao> : <Botao onClick={() => setSegredo(c)}>Pôr credencial</Botao>}
                <Menu rotulo={`Ações de ${c.nome}`}>{(f) => <>
                  <button type="button" onClick={() => { f(); setEditar(c); }}><Icone nome="editar" />Editar</button>
                  <button type="button" onClick={() => { f(); setSegredo(c); }}><Icone nome="recarregar" />Trocar credencial</button>
                  <button type="button" onClick={() => { f(); setExcluir(c); }}><Icone nome="lixo" />Excluir</button></>}</Menu></span>}
            </li>))}</ul>)}
      </section>
      {editar && <EditarCanal canal={editar} aoFechar={() => setEditar(null)} aoCriar={(c) => { setEditar(null); setSegredo(c); }} />}
      {segredo && <Credencial canal={segredo} aoFechar={() => setSegredo(null)} />}
      {testar && <Testar canal={testar} aoFechar={() => setTestar(null)} />}
      {excluir && <Excluir colecao="canal" id={excluir.id} nome={excluir.nome} efeito="Os contatos deste meio deixam de receber aviso, se não houver outro canal." aoFechar={() => setExcluir(null)} />}
    </div>
  );
}

function EditarCanal({ canal, aoFechar, aoCriar }: { canal: Canal; aoFechar: () => void; aoCriar: (c: Canal) => void }) {
  const { estado } = usePlantao();
  const novo = !estado.canais.some((c) => c.id === canal.id);
  const f = useRascunho({ id: canal.id, nome: canal.nome, meio: canal.meio, ativo: canal.ativo, equipeId: canal.equipeId, config: canal.config });
  const [faltando, setFaltando] = useState<string[]>([]);
  const d = CAMPOS_DO_CANAL[f.r.meio];
  const salvar = async () => {
    const vazios = d.config.filter(([k, r]) => !r.includes('opcional') && !f.r.config[k]?.trim()).map(([k]) => k);
    setFaltando(vazios);
    if (vazios.length) return;
    const r = await f.enviar({ tipo: 'canal.salvar', dados: f.r }, 'Canal salvo.');
    if (r.ok) { if (novo) aoCriar({ ...canal, ...f.r }); else aoFechar(); }
  };
  return (
    <Dialogo titulo={novo ? 'Novo canal' : `Editar ${canal.nome}`} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
        <ErroGeral erros={f.erros} />
        <Selecao rotulo="Meio" opcoes={[...MEIOS_PESSOAIS, ...MEIOS_DE_GRUPO].map((m) => [m, NOME_DO_MEIO[m]])} value={f.r.meio} disabled={!novo} onValor={(m) => { f.mudar({ meio: m as Meio, config: {} }); setFaltando([]); }} ajuda={`Usa ${d.provedor}.`} />
        <Texto rotulo="Nome" value={f.r.nome} placeholder={meioDeGrupo(f.r.meio) ? 'Slack #plantao' : `${d.provedor}, ${NOME_DO_MEIO[f.r.meio]}`} onValor={(nome) => f.mudar({ nome })} erro={f.erros.nome} autoFocus />
        {d.config.map(([k, r, ex, a]) => <Texto key={k} rotulo={r} placeholder={ex} value={f.r.config[k] ?? ''} onValor={(v) => f.mudar({ config: { ...f.r.config, [k]: v } })} erro={faltando.includes(k) ? 'Preencha este campo.' : f.erros[`config.${k}`]} {...(a ? { ajuda: a } : {})} />)}
        {meioDeGrupo(f.r.meio) && <Selecao rotulo="Equipe (opcional)" vazio="Nenhuma" opcoes={estado.equipes.map((q) => [q.id, q.nome])} value={f.r.equipeId ?? ''} onValor={(v) => f.mudar({ equipeId: v || null })} ajuda="Para ser avisado, o canal precisa estar em um passo do escalonamento." />}
        <Marcar rotulo="Canal ligado" marcado={f.r.ativo} onValor={(ativo) => f.mudar({ ativo })} />
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={f.enviando}>{novo ? 'Salvar e pôr a credencial' : 'Salvar'}</Botao></div>
      </form>
    </Dialogo>
  );
}

function Credencial({ canal, aoFechar }: { canal: Canal; aoFechar: () => void }) {
  const { demo, ajustar, servidor, avisar } = usePlantao();
  const d = CAMPOS_DO_CANAL[canal.meio];
  const [v, setV] = useState<Record<string, string>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const salvar = async () => {
    const e: Record<string, string> = {};
    for (const [k, r] of d.segredos) {
      const t = v[k]?.trim() ?? '';
      if (!t && !r.includes('opcional')) e[k] = 'Preencha este campo.';
      else if (k === 'url' && !(URL.canParse(t) && new URL(t).protocol === 'https:')) e[k] = 'Use um endereço que comece com https://.';
    }
    setErros(e);
    if (Object.keys(e).length) return;
    setEnviando(true);
    const limpos = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()]).filter(([, x]) => x)) as Record<string, string>;
    const r = demo ? { ok: true as const } : await servidor!.segredoDoCanal(canal.id, limpos).catch(() => ({ ok: false as const, erro: 'Não conseguimos falar com o servidor. Tente de novo.' }));
    setEnviando(false);
    if (!r.ok) { setErros({ '': r.erro }); return; }
    if (demo) ajustar((x) => { const c = x.canais.find((y) => y.id === canal.id); if (c) { c.temSegredo = true; c.ultimoTeste = null; } });
    avisar('Credencial guardada. Faça um teste.');
    aoFechar();
  };
  return (
    <Dialogo titulo={`Credencial de ${canal.nome}`} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
        <ErroGeral erros={erros} />
        {demo && <Faixa tom="informacao" icone="info">Na demonstração, escreva qualquer coisa. Nada é guardado nem enviado.</Faixa>}
        {d.segredos.map(([k, r, ex, a], i) => <Texto key={k} rotulo={r} type={k === 'url' ? 'url' : 'password'} autoComplete="off" placeholder={ex} value={v[k] ?? ''} onValor={(x) => setV({ ...v, [k]: x })} erro={erros[k]} autoFocus={i === 0} {...(a ? { ajuda: a } : {})} />)}
        <p className="ajuda">Guardamos cifrado. Ninguém consegue ler depois, só trocar.</p>
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" carregando={enviando}>Guardar</Botao></div>
      </form>
    </Dialogo>
  );
}

function Testar({ canal, aoFechar }: { canal: Canal; aoFechar: () => void }) {
  const { demo, ajustar, servidor, avisar, eu } = usePlantao();
  const d = CAMPOS_DO_CANAL[canal.meio];
  const [destino, setDestino] = useState(eu.contatos.find((c) => c.meio === canal.meio)?.valor ?? '');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    if (d.teste && !destino.trim()) { setErro('Diga para onde mandar o teste.'); return; }
    setEnviando(true);
    const r = demo ? { ok: true as const } : await servidor!.testarCanal(canal.id, destino.trim()).catch(() => ({ ok: false as const, erro: 'Não conseguimos falar com o servidor. Tente de novo.' }));
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); return; }
    if (demo) ajustar((x) => { const c = x.canais.find((y) => y.id === canal.id); if (c) c.ultimoTeste = { em: new Date().toISOString(), ok: true, detalhe: 'Simulado' }; });
    avisar(demo ? 'Teste simulado. Nada saiu de verdade.' : 'O provedor aceitou. Confira se chegou.');
    aoFechar();
  };
  return (
    <Dialogo titulo={`Testar ${canal.nome}`} aoFechar={aoFechar}>
      <form className="pilha" noValidate onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        {d.teste ? <Texto rotulo={d.teste[0]} placeholder={d.teste[1]} value={destino} onValor={(v) => { setDestino(v); setErro(''); }} erro={erro} ajuda="Vai uma mensagem curta de teste, sem alerta." autoFocus /> : <><p>Vai uma mensagem curta de teste, sem alerta, para o destino guardado na credencial.</p>{erro && <p className="erro-campo" role="alert"><Icone nome="erro" tamanho={16} />{erro}</p>}</>}
        <div className="botoes"><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" type="submit" icone="enviar" carregando={enviando}>Mandar teste</Botao></div>
      </form>
    </Dialogo>
  );
}
