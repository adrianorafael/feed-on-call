import { writeFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { VistaDoConvite } from '@/lib/servidor/responder';
import { Entrar } from '@/telas/entrar';
import { Responder } from '@/telas/responder';

const vista = (x: Partial<VistaDoConvite> = {}, estado: VistaDoConvite['alerta']['estado'] = 'disparado'): VistaDoConvite => ({
  pessoa: 'Rafael Costa', fuso: 'America/Sao_Paulo', servico: 'Checkout', responsavel: null, meu: false, velho: false, ...x,
  alerta: { numero: 'ALR0000123', titulo: 'Checkout com 18% de erro 500', descricao: 'A taxa de erro passou de 5% nos últimos 10 minutos.', prioridade: 'P1', estado, criadoEm: '2026-12-22T15:00:00Z', recurso: 'checkout-api' },
});
const pagina = (nome: string, html: string) => { if (process.env.PASTA_DAS_TELAS) writeFileSync(`${process.env.PASTA_DAS_TELAS}/${nome}.html`, html); return html; };
const responder = (nome: string, v: VistaDoConvite | null) => pagina(nome, renderToStaticMarkup(createElement(Responder, { vista: v, acao: async () => ({ ok: true, mensagem: '' }) })));

it('responder mostra só o que ainda dá para fazer', () => {
  const livre = responder('responder', vista());
  expect(livre).toContain('value="assumir"');
  expect(livre).toContain('value="resolver"');
  expect(responder('meu', vista({ meu: true }, 'em_atendimento'))).not.toContain('value="assumir"');
  for (const h of [responder('alheio', vista({ responsavel: 'Camila' }, 'em_atendimento')), responder('velho', vista({ velho: true })), responder('resolvido', vista({}, 'resolvido')), responder('vencido', null)]) expect(h).not.toContain('<form');
});
it('entrar começa pelo e-mail e não usa style, que a CSP barra', () => {
  const h = pagina('entrar', renderToStaticMarkup(createElement(Entrar, { acao: async (e) => e, volta: '/alertas' })));
  expect(h).toContain('type="email"');
  expect(h).toContain('name="volta" value="/alertas"');
  expect(h + responder('responder', vista())).not.toContain('style=');
});
