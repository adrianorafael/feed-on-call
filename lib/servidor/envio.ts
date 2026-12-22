/**
 * Um aviso para fora (RF-A07). Cada meio monta o pedido do provedor; a saída
 * segura é de lib/seguranca/saida.ts. O erro devolvido vai para a tela: nunca
 * leva token, endereço nem texto do provedor.
 */
import 'server-only';
import { createHmac } from 'node:crypto';
import type { Mensagem } from '@/lib/dominio/mensagens';
import type { Meio } from '@/lib/dominio/tipos';
import { FRASE_DA_FALHA, pedir as pedirDeVerdade, type Pedido, type Pedir } from '@/lib/seguranca/saida';

export type AvisoParaFora = { id: string; meio: Meio; destino: string; config: Record<string, string>; segredos: Record<string, string>; mensagem: Mensagem };
export type ResultadoDoEnvio = { ok: true } | { ok: false; erro: string };

export const PROVEDOR: Record<Meio, string> = { voz: 'Twilio', sms: 'Twilio', whatsapp: 'Twilio', telegram: 'Telegram', email: 'Resend', push: 'IFTTT', slack: 'Slack', teams: 'Teams', webhook: 'O destino' };
/** O segredo principal de cada meio. Os outros são opcionais. */
export const SEGREDO_DO_MEIO: Record<Meio, string> = { voz: 'token', sms: 'token', whatsapp: 'token', telegram: 'token', email: 'chave', push: 'chave', slack: 'url', teams: 'url', webhook: 'url' };

const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ');
const slack = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** O cartão do Teams lê Markdown: sem isto, um título de fora viraria link. */
const teams = (s: string) => s.replace(/\]\s*(?=[([])/g, '] ').replace(/</g, '‹');
const JSON_CT = { 'content-type': 'application/json; charset=utf-8' };
const emJson = (corpo: unknown, cabecalhos: Record<string, string> = {}): Pedido => ({ metodo: 'POST', cabecalhos: { ...JSON_CT, ...cabecalhos }, corpo: JSON.stringify(corpo) });
const hostEh = (url: string, ...sufixos: string[]) => URL.canParse(url) && sufixos.some((s) => { const h = new URL(url).hostname; return h === s || h.endsWith(`.${s}`); });

export function montar(a: AvisoParaFora): { url: string; pedido: Pedido } | { erro: string } {
  const { mensagem: m, config: c, destino } = a;
  const segredo = a.segredos[SEGREDO_DO_MEIO[a.meio]]?.trim();
  if (!segredo) return { erro: 'O canal está sem credencial.' };
  switch (a.meio) {
    case 'sms': case 'whatsapp': case 'voz': {
      if (!/^AC[0-9a-zA-Z]{10,40}$/.test(c.conta ?? '')) return { erro: 'A conta da Twilio no canal não parece certa.' };
      const wa = a.meio === 'whatsapp' ? 'whatsapp:' : '';
      const p = new URLSearchParams({ To: `${wa}${destino}`, From: `${wa}${c.de ?? ''}` });
      if (a.meio === 'voz') p.set('Twiml', `<Response><Pause length="1"/><Say language="pt-BR" loop="2">${xml(m.falada)}</Say></Response>`);
      // Fora da janela de 24 horas, o WhatsApp só entrega modelo aprovado.
      else if (wa && c.modelo) { p.set('ContentSid', c.modelo); p.set('ContentVariables', JSON.stringify({ 1: m.titulo.slice(0, 200), 2: m.link })); }
      else p.set('Body', m.curta.slice(0, 1_500));
      return { url: `https://api.twilio.com/2010-04-01/Accounts/${c.conta}/${a.meio === 'voz' ? 'Calls' : 'Messages'}.json`, pedido: { metodo: 'POST', corpo: p.toString(), cabecalhos: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${c.conta}:${segredo}`).toString('base64')}` } } };
    }
    case 'telegram':
      if (!/^\d{5,15}:[\w-]{20,80}$/.test(segredo)) return { erro: 'O token do Telegram não parece certo.' };
      return { url: `https://api.telegram.org/bot${segredo}/sendMessage`, pedido: emJson({ chat_id: destino, text: m.curta.slice(0, 4_000), link_preview_options: { is_disabled: true } }) };
    case 'email':
      return { url: 'https://api.resend.com/emails', pedido: emJson({ from: c.de ?? '', to: [destino], subject: m.titulo.replace(/\s+/g, ' ').slice(0, 200), text: [...m.linhas.map(([k, v]) => `${k}: ${v}`), '', `${m.textoDoLink}: ${m.link}`].join('\n') }, { authorization: `Bearer ${segredo}`, 'idempotency-key': a.id.slice(0, 256) }) };
    case 'push': {
      const evento = c.evento || 'feed_on_call';
      return { url: `https://maker.ifttt.com/trigger/${encodeURIComponent(evento)}/with/key/${encodeURIComponent(segredo)}`, pedido: emJson({ value1: m.titulo, value2: m.linhas.map(([k, v]) => `${k}: ${v}`).join(', ').slice(0, 1_000), value3: m.link }) };
    }
    case 'slack':
      if (!hostEh(segredo, 'hooks.slack.com', 'hooks.slack-gov.com')) return { erro: 'O endereço não é de um webhook do Slack.' };
      return { url: segredo, pedido: emJson({ text: slack(m.titulo), blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: `*${slack(m.titulo)}*`.slice(0, 2_900) } },
        { type: 'section', fields: m.linhas.slice(0, 10).map(([k, v]) => ({ type: 'mrkdwn', text: `*${slack(k)}*\n${slack(v)}`.slice(0, 1_900) })) },
        { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: m.textoDoLink }, url: m.link }] },
      ] }) };
    case 'teams':
      if (!hostEh(segredo, 'webhook.office.com', 'logic.azure.com', 'api.powerplatform.com', 'powerautomate.com')) return { erro: 'O endereço não é de um webhook do Teams ou do Power Automate.' };
      return { url: segredo, pedido: emJson({ type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4',
        body: [{ type: 'TextBlock', size: 'Medium', weight: 'Bolder', wrap: true, text: teams(m.titulo) }, { type: 'FactSet', facts: m.linhas.map(([title, value]) => ({ title, value: teams(value) })) }],
        actions: [{ type: 'Action.OpenUrl', title: m.textoDoLink, url: m.link }],
      } }] }) };
    case 'webhook': {
      const corpo = JSON.stringify({ versao: '1', id: a.id, titulo: m.titulo, link: m.link, dados: Object.fromEntries(m.linhas) });
      const t = String(Math.floor(Date.now() / 1_000));
      const assinatura: Record<string, string> = a.segredos.assinatura ? { 'x-oncall-timestamp': t, 'x-oncall-assinatura': `v1=${createHmac('sha256', a.segredos.assinatura).update(`v1:${t}:${corpo}`).digest('hex')}` } : {};
      return { url: segredo, pedido: { metodo: 'POST', corpo, cabecalhos: { ...JSON_CT, ...assinatura } } };
    }
  }
}

export async function enviarAviso(a: AvisoParaFora, pedir: Pedir = pedirDeVerdade): Promise<ResultadoDoEnvio> {
  const p = montar(a);
  if ('erro' in p) return { ok: false, erro: p.erro };
  const r = await pedir(p.url, p.pedido);
  if (!r.ok) return { ok: false, erro: FRASE_DA_FALHA[r.falha] };
  if (r.status >= 200 && r.status < 300) return { ok: true };
  let codigo = '';
  if (PROVEDOR[a.meio] === 'Twilio') try { const n = (JSON.parse(r.corpo) as { code?: unknown }).code; if (typeof n === 'number') codigo = `, código ${n}`; } catch { /* sem código */ }
  return { ok: false, erro: `${PROVEDOR[a.meio]} recusou (HTTP ${r.status}${codigo}).` };
}
