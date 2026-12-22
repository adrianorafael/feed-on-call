'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePlantao, useRascunho } from '@/components/plantao';
import { Botao, Etiqueta, Faixa, Icone, Marcar, PrioridadeEtiqueta, Texto } from '@/components/ui';
import { IMPACTO_E_URGENCIA } from '@/lib/dominio/feedsm';
import { PRIORIDADES } from '@/lib/dominio/tipos';
import { haQuanto } from '@/lib/formatos';
import { ErroGeral } from './comum-b';

const NIVEL = { alto: 'alto', alta: 'alta', medio: 'médio', media: 'média', baixo: 'baixo', baixa: 'baixa' } as const;
const SITUACAO = { pendente: ['alerta', 'ponto', 'Na fila'], enviado: ['sucesso', 'ok', 'Enviado'], falhou: ['critico', 'erro', 'Falhou'] } as const;

export function FeedSM() {
  const { estado, agora, pode, motivo, demo, ajustar, servidor, avisar } = usePlantao();
  const c = estado.config;
  const { temCredencial, ...feedsm } = c.feedsm;
  const f = useRascunho(feedsm);
  const [token, setToken] = useState('');
  const [erroDoToken, setErroDoToken] = useState('');
  const [guardando, setGuardando] = useState(false);
  const comando = { tipo: 'config.salvar' as const, dados: { organizacao: c.organizacao, fuso: c.fuso, politicaPadraoId: c.politicaPadraoId, reabrirEmMin: c.reabrirEmMin, correlacaoMin: c.correlacaoMin, retencaoDias: c.retencaoDias, feedsm: f.r } };
  const mexe = pode(comando);
  const [semUrl, setSemUrl] = useState(false);
  const volta = estado.origens.find((o) => o.conector === 'feedsm' && o.ativa);
  const envios = [...estado.envios].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 6);
  const guardar = async () => {
    if (token.trim().length < 20) { setErroDoToken('Cole o token inteiro, como o FeedSM mostrou.'); return; }
    setGuardando(true);
    const r = demo ? { ok: true as const } : await servidor!.credencialDoFeedsm(token.trim()).catch(() => ({ ok: false as const, erro: 'Não conseguimos falar com o servidor. Tente de novo.' }));
    setGuardando(false);
    if (!r.ok) { setErroDoToken(r.erro); return; }
    if (demo) ajustar((e) => { e.config.feedsm.temCredencial = true; });
    setToken(''); setErroDoToken(''); avisar('Token guardado.');
  };
  return (
    <div className="duas">
      <div className="pilha">
        {!mexe && <Faixa tom="informacao" icone="info">{motivo(comando)}</Faixa>}
        {f.r.ativo && !temCredencial && <Faixa tom="alerta" icone="atencao">Falta o token. Sem ele, nenhum incidente é aberto.</Faixa>}
        <form className="cartao" noValidate onSubmit={(e) => { e.preventDefault(); if (f.r.ativo && !f.r.url.trim()) { setSemUrl(true); return; } void f.enviar(comando, 'Integração com o FeedSM salva.'); }}>
          <header><div><h2 className="t-titulo-4">Abrir incidentes no FeedSM</h2><p className="t-legenda sec">O alerta vira incidente, com impacto e urgência que dão a mesma prioridade lá.</p></div></header>
          <fieldset disabled={!mexe} className="corpo pilha border-0 m-0 min-w-0">
            <ErroGeral erros={f.erros} />
            <Marcar rotulo="Integração ligada" marcado={f.r.ativo} onValor={(ativo) => f.mudar({ ativo })} />
            <Texto rotulo="Endereço do webhook de entrada" type="url" placeholder="https://suaempresa.com.br/api/v1/webhooks/entrada/whk_..." value={f.r.url} onValor={(url) => { f.mudar({ url }); setSemUrl(false); }} erro={semUrl ? 'Cole o endereço antes de ligar.' : f.erros['feedsm.url']} ajuda="No FeedSM, em Administração e Integrações, crie um webhook de entrada genérico, versão 1." />
            <fieldset className="grupo-campos"><legend>Abrir sozinho para</legend>
              {PRIORIDADES.map((p) => <label key={p} className="opcao w-full"><input type="checkbox" checked={f.r.prioridades.includes(p)} onChange={(e) => f.mudar({ prioridades: PRIORIDADES.filter((x) => (x === p ? e.target.checked : f.r.prioridades.includes(x))) })} /><PrioridadeEtiqueta p={p} /><span className="t-legenda sec">impacto {NIVEL[IMPACTO_E_URGENCIA[p].impacto]}, urgência {NIVEL[IMPACTO_E_URGENCIA[p].urgencia]}</span></label>)}
              <p className="ajuda">As outras podem ser abertas à mão, no alerta, ou por uma regra.</p>
            </fieldset>
            <Marcar rotulo="Avisar o FeedSM quando o alerta for resolvido" marcado={f.r.resolverJunto} onValor={(resolverJunto) => f.mudar({ resolverJunto })} ajuda="Sem isto, quem atende encerra o incidente no FeedSM." />
            {mexe && <div><Botao tipo="primario" type="submit" carregando={f.enviando}>Salvar</Botao></div>}
          </fieldset>
        </form>
        {mexe && <form className="cartao" noValidate onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <header><h2 className="t-titulo-4">Token</h2><Etiqueta tom={temCredencial ? 'sucesso' : 'alerta'} icone={temCredencial ? 'ok' : 'atencao'}>{temCredencial ? 'Guardado' : 'Não guardado'}</Etiqueta></header>
          <div className="corpo pilha"><Texto rotulo={temCredencial ? 'Novo token' : 'Token do webhook de entrada'} type="password" autoComplete="off" value={token} onValor={(v) => { setToken(v); setErroDoToken(''); }} erro={erroDoToken} ajuda="Guardamos cifrado. Ninguém consegue ler depois, só trocar." /><div><Botao type="submit" carregando={guardando}>{temCredencial ? 'Trocar token' : 'Guardar token'}</Botao></div></div>
        </form>}
      </div>
      <aside className="pilha" aria-label="Situação da integração">
        <section className="cartao corpo pilha-p"><h2 className="t-titulo-4">Volta do FeedSM</h2>
          <p>{volta ? 'O FeedSM avisa quando o incidente é criado e quando fecha. É assim que o número aparece no alerta.' : 'Para o número do incidente aparecer no alerta, conecte também o FeedSM como origem.'}</p>
          <Link href={volta ? `/integracoes?origem=${volta.id}` : '/integracoes?ferramenta=feedsm'}>{volta ? 'Ver a origem' : 'Conectar o FeedSM'}</Link></section>
        <section className="cartao" aria-labelledby="envios"><header><h2 id="envios" className="t-titulo-4">Últimos envios</h2></header>
          {envios.length === 0 ? <p className="corpo sec">Nada foi enviado ainda.</p> : <ul className="lista">{envios.map((v) => { const a = estado.alertas.find((x) => x.id === v.alertaId); const [tom, icone, t] = SITUACAO[v.situacao]; return (
            <li key={v.id} className="pilha-p"><div className="fila justify-between"><Link href={`/alertas/${a?.numero}`} className="mono">{a?.numero}</Link><Etiqueta tom={tom} icone={icone}>{t}</Etiqueta></div><p className="t-legenda sec">{v.status === 'disparado' ? 'Abertura' : 'Resolução'}, {haQuanto(v.criadoEm, agora)}{v.tentativas > 1 ? `, ${v.tentativas} tentativas` : ''}</p>{v.erro && <p className="erro-campo"><Icone nome="erro" tamanho={16} />{v.erro}</p>}</li>); })}</ul>}
        </section>
      </aside>
    </div>
  );
}
