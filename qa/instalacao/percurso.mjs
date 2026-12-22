/**
 * O percurso da instalação, com o app já subindo na PORTA_APP (ver rodar.sh):
 * do primeiro administrador ao alerta resolvido, com três papéis, a CSP
 * bloqueando e o banco de verdade por baixo.
 */
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import postgres from 'postgres';
import { subirSupabase } from './supabase-falso.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = `http://localhost:${process.env.PORTA_APP}`;
const ADMIN = 'ana@exemplo.com.br', RESP = 'rui@exemplo.com.br', OBS = 'olga@exemplo.com.br', FORA = 'estranho@exemplo.com.br';
const TELEFONE = '+5511987654321';
const ROTAS = ['/', '/alertas', '/salas', '/escalas', '/equipes', '/escalonamento', '/servicos', '/servicos?ver=regras', '/integracoes', '/integracoes?ver=catalogo', '/integracoes?ver=saida', '/integracoes?ver=feedsm', '/integracoes?ferramenta=generico', '/relatorios', '/configuracoes', '/configuracoes?ver=pessoas', '/meu-plantao', '/ajuda'];

const falhas = [];
const falhar = (t) => { falhas.push(t); console.log('FALHOU', t); };
const conferir = (ok, t, visto) => (ok ? console.log('ok', t) : falhar(visto === undefined ? t : `${t}. Veio: ${JSON.stringify(visto)?.slice(0, 300)}`));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(f, t, ms = 8_000) {
  const fim = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > fim) throw new Error(`Não aconteceu a tempo: ${t}`); await esperar(100); }
}

// O dono do banco enxerga por baixo da RLS: serve para conferir, nunca para o app.
const sql = postgres({ host: process.env.SOCKET_DO_BANCO, port: Number(process.env.PORTA_PG), database: 'postgres', username: 'supabase_admin', max: 3, onnotice: () => {} });
const supabase = await subirSupabase({ porta: Number(process.env.PORTA_AUTH), sql });
// Rui usa o projeto que ainda assina com o segredo antigo; o token da Olga dura pouco e se renova a cada página.
supabase.perfil.set(RESP, { antigo: true });
supabase.perfil.set(OBS, { segundos: 80 });

// O anti-SSRF tem que barrar antes de conectar. Na 443, onde um aviso para https://localhost bateria.
let batidas = 0;
const receptor = createServer((s) => { batidas++; s.destroy(); });
const receptorNoAr = await new Promise((r) => { receptor.once('error', () => r(false)); receptor.listen(443, () => r(true)); });

const navegador = await chromium.launch();
/** Um contexto por pessoa. Qualquer erro de console, de página ou violação de CSP é falha. */
async function abrir(quem, opcoes = {}) {
  const c = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', permissions: ['clipboard-read', 'clipboard-write'], ...opcoes });
  const p = await c.newPage();
  p.setDefaultTimeout(8_000);
  const onde = () => `${quem} em ${p.url().replace(BASE, '').replace(/(responder\/).+/, '$1...')}`;
  p.on('pageerror', (e) => falhar(`${onde()}: ${e.message.slice(0, 300)}`));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') falhar(`${onde()}: ${m.text().slice(0, 300)}`); });
  p.on('response', (r) => { if (r.status() >= 500) falhar(`${onde()}: HTTP ${r.status()} em ${new URL(r.url()).pathname}`); });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI} ${e.sample}`)));
  return p;
}
const botao = (p, nome, exato = true) => p.getByRole('button', { name: nome, exact: exato });
const dialogo = (p) => p.getByRole('dialog');
async function salvar(p, nome) { await dialogo(p).getByRole('button', { name: nome, exact: true }).click(); await dialogo(p).waitFor({ state: 'detached' }); }

async function entrar(p, email, volta = '') {
  await p.goto(`${BASE}/entrar${volta}`);
  await p.getByLabel('E-mail').fill(email);
  await botao(p, 'Receber código').click();
  await p.getByLabel('Código').waitFor();
  await p.getByLabel('Código').fill(await ate(() => supabase.codigos.get(email), `código para ${email}`));
  await botao(p, 'Entrar').click();
  await p.waitForURL((u) => u.pathname !== '/entrar');
}
async function varrer(p, quem) {
  const antes = falhas.length;
  const botoes = new Set();
  for (const r of ROTAS) {
    const x = await p.goto(BASE + r);
    if (!x?.ok()) falhar(`${quem} ${r}: status ${x?.status()}`);
    await p.waitForTimeout(80);
    const a = await p.evaluate(() => ({ h1: document.querySelectorAll('main h1').length, estilo: document.querySelectorAll('main [style]').length, botoes: [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()) }));
    if (a.h1 !== 1) falhar(`${quem} ${r}: ${a.h1} títulos h1`);
    if (a.estilo) falhar(`${quem} ${r}: ${a.estilo} elementos com style inline`);
    a.botoes.forEach((b) => botoes.add(b));
  }
  if (falhas.length === antes) console.log(`ok ${quem}: ${ROTAS.length} telas sem erro de console nem violação de CSP`);
  return botoes;
}

/** Guarda as Server Actions que a tela mandou, para repetir com a sessão de outra pessoa. */
const acoes = new Map();
function gravarAcoes(p) {
  p.on('request', (r) => {
    const id = r.headers()['next-action'];
    if (!id || r.method() !== 'POST') return;
    const corpo = r.postData() ?? '';
    const tipo = /"tipo":"([\w.]+)"/.exec(corpo)?.[1];
    if (tipo) acoes.set(tipo, { id, corpo }); else acoes.set(id, { id, corpo });
  });
}
async function repetir(contexto, id, args) {
  const r = await contexto.request.post(`${BASE}/`, { headers: { 'next-action': id, 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: BASE }, data: JSON.stringify(args), maxRedirects: 0 });
  const t = await r.text();
  return { status: r.status(), ok: /"ok":true/.test(t), erro: /"erro":"([^"]*)"/.exec(t)?.[1] ?? null };
}
const retrato = async () => JSON.stringify(await sql`select (select jsonb_agg(to_jsonb(t) order by t.id) from oncall.pessoas t) p, (select jsonb_agg(to_jsonb(t) order by t.id) from oncall.equipes t) q, (select jsonb_agg(to_jsonb(t) order by t.id) from oncall.politicas t) k,
  (select jsonb_agg(to_jsonb(t) order by t.origem_id) from oncall.segredos_da_origem t) s, (select jsonb_agg(to_jsonb(t) order by t.canal_id) from oncall.segredos_do_canal t) c, (select jsonb_agg(to_jsonb(t) order by t.id) from oncall.alertas t) a, (select to_jsonb(t) from oncall.config t) g`);

const tique = (autorizacao) => fetch(`${BASE}/api/interno/tique`, { method: 'POST', headers: autorizacao ? { authorization: autorizacao } : {} });
/** O mesmo formato de lib/seguranca/link-assinado.ts, refeito aqui: o link só sai pelo provedor, que o teste não chama. */
function linkDoAviso(alertaId, ciclo, pessoaId) {
  const curto = (id) => Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url');
  const base = [curto(alertaId), ciclo.toString(36), curto(pessoaId), Math.floor(Date.now() / 1_000 + 3_600).toString(36)].join('.');
  return `${BASE}/responder/${base}.${createHmac('sha256', process.env.FEEDONCALL_SEGREDO_LINKS).update(`responder:${base}`).digest().subarray(0, 16).toString('base64url')}`;
}

async function percurso() {
  // Subida e primeiro administrador ----------------------------------------
  await ate(async () => { try { return (await fetch(`${BASE}/api/saude`)).ok; } catch { return false; } }, 'o app responder em /api/saude', 30_000);
  console.log('ok /api/saude alcança o banco');
  const criarAdmin = () => spawnSync(process.execPath, ['scripts/primeiro-administrador.mjs', 'Ana Admin', ADMIN], { env: { PATH: process.env.PATH, FEEDONCALL_BANCO_URL: process.env.FEEDONCALL_BANCO_URL }, encoding: 'utf8' });
  const primeira = criarAdmin();
  conferir(primeira.status === 0, 'o script cria o primeiro administrador', primeira.stderr);
  const segunda = criarAdmin();
  conferir(segunda.status === 1 && /Já existe um administrador/.test(segunda.stderr), 'o script recusa um segundo', segunda.stderr);

  // Entrar -------------------------------------------------------------------
  const a = await abrir('Ana');
  gravarAcoes(a);
  await a.goto(`${BASE}/escalas`);
  conferir(a.url() === `${BASE}/entrar?volta=%2Fescalas`, 'sem sessão, manda entrar e guarda a volta', a.url());
  await a.getByLabel('E-mail').fill(FORA);
  await botao(a, 'Receber código').click();
  await a.getByLabel('Código').waitFor();
  await esperar(300);
  conferir(supabase.contagem.otp === 0, 'e-mail sem cadastro vê a mesma tela e não gera código');
  await botao(a, 'Usar outro e-mail').click();
  await a.getByLabel('E-mail').fill(ADMIN);
  await botao(a, 'Receber código').click();
  const codigo = await ate(() => supabase.codigos.get(ADMIN), 'código da Ana');
  await a.getByLabel('Código').fill(codigo === '000000' ? '111111' : '000000');
  await botao(a, 'Entrar').click();
  await a.getByText('Código errado ou vencido').waitFor();
  await a.getByLabel('Código').fill(`${codigo.slice(0, 3)} ${codigo.slice(3)}`);
  await botao(a, 'Entrar').click();
  await a.waitForURL(`${BASE}/escalas`);
  conferir(true, 'recusa o código errado, aceita o certo e volta para onde ia');
  await varrer(a, 'Ana, banco vazio');

  // Cadastros pela tela ------------------------------------------------------
  await a.goto(`${BASE}/configuracoes?ver=pessoas`);
  for (const [nome, email, papel] of [['Rui Responsável', RESP, 'responsavel'], ['Olga Observadora', OBS, 'observador']]) {
    await botao(a, 'Nova pessoa').click();
    await dialogo(a).getByLabel('Nome').fill(nome);
    await dialogo(a).getByLabel('E-mail').fill(email);
    await dialogo(a).getByLabel('Papel').selectOption(papel);
    await salvar(a, 'Salvar');
    await a.locator('main table').getByText(email).waitFor();
  }
  conferir(true, 'cria pessoas');

  await a.goto(`${BASE}/equipes`);
  await botao(a, 'Nova equipe').click();
  await dialogo(a).getByLabel('Nome da equipe').fill('Plataforma');
  await dialogo(a).getByLabel('Acrescentar pessoa').selectOption({ label: 'Rui Responsável' });
  await salvar(a, 'Salvar equipe');
  await a.waitForURL(/\/equipes\/[\w-]{36}$/);
  await a.getByRole('heading', { name: 'Plataforma', level: 1 }).waitFor();
  conferir(true, 'cria equipe e abre a página dela');

  await a.goto(`${BASE}/escalas`);
  await botao(a, 'Nova escala').click();
  await dialogo(a).getByLabel('Nome da escala').fill('Plantão da Plataforma');
  await dialogo(a).getByLabel('Acrescentar pessoa').selectOption({ label: 'Rui Responsável' });
  await salvar(a, 'Salvar escala');
  await a.waitForURL(/\/escalas\/[\w-]{36}$/);
  await a.getByText(/Rui Responsável está de plantão/).waitFor();
  conferir(true, 'cria escala e já há alguém de plantão');

  // Canal que aponta para dentro: o aviso tem que falhar, e nada pode chegar no receptor.
  await a.goto(`${BASE}/integracoes?ver=saida`);
  await botao(a, 'Novo canal').click();
  await dialogo(a).getByLabel('Meio').selectOption('webhook');
  await dialogo(a).getByLabel('Nome').fill('Receptor local');
  await dialogo(a).getByRole('button', { name: 'Salvar e pôr a credencial' }).click();
  await dialogo(a).getByLabel('Endereço').fill('https://localhost/gancho');
  await dialogo(a).getByLabel('Segredo da assinatura (opcional)').fill('segredo-de-teste-local');
  await salvar(a, 'Guardar');
  await botao(a, 'Testar').click({ timeout: 4_000 });
  await botao(a, 'Mandar teste').click();
  await dialogo(a).getByText('O endereço aponta para uma rede interna.').waitFor();
  await botao(a, 'Cancelar').click();
  await a.getByText('Teste falhou').waitFor({ timeout: 4_000 });
  conferir(true, 'guarda a credencial do canal e barra o teste para a rede interna');

  await a.goto(`${BASE}/escalonamento`);
  await botao(a, 'Nova política').click();
  await dialogo(a).getByLabel('Nome da política').fill('Padrão');
  const alvo = dialogo(a).getByLabel('Acrescentar quem avisar no passo 1');
  await alvo.selectOption({ label: 'Plantão da Plataforma' });
  await alvo.selectOption({ label: 'Receptor local' });
  await salvar(a, 'Salvar política');
  await a.getByRole('heading', { name: 'Padrão' }).waitFor();
  await a.goto(`${BASE}/configuracoes`);
  await a.getByLabel('Escalonamento padrão').selectOption({ label: 'Padrão' });
  await botao(a, 'Salvar').click();
  await a.getByText('Configurações salvas.').waitFor();
  conferir(true, 'cria política e a torna padrão');

  await a.goto(`${BASE}/servicos`);
  await botao(a, 'Novo serviço').click();
  await dialogo(a).getByLabel('Nome', { exact: true }).fill('Checkout');
  await dialogo(a).getByLabel('Juntar alertas próximos').uncheck();
  await salvar(a, 'Salvar');
  await a.locator('main table').getByText('Checkout').waitFor();
  conferir(true, 'cria serviço');

  await a.goto(`${BASE}/integracoes?ver=catalogo`);
  await a.getByRole('link', { name: /Outra ferramenta|qualquer/i }).first().click();
  await a.getByLabel('Nome da origem').fill('Monitor da loja');
  await a.getByLabel('Serviço quando a ferramenta não disser').selectOption({ label: 'Checkout' });
  await botao(a, 'Criar e ver o endereço').click();
  await a.waitForURL(/origem=/);
  const copiar = async (r) => { await botao(a, `Copiar ${r}`).click(); await botao(a, 'Copiado').waitFor(); const v = await a.evaluate(() => navigator.clipboard.readText()); await botao(a, 'Copiado').waitFor({ state: 'detached' }); return v; };
  const endereco = await copiar('endereço');
  const token = await copiar('token');
  conferir(endereco.startsWith(`${BASE}/api/v1/entrada/`) && token.length === 43, 'cria origem e copia endereço e token');
  await a.getByText(`Termina em ${endereco.slice(-4)}`).waitFor({ timeout: 4_000 });
  await botao(a, 'Já copiei').click();
  await a.reload();
  conferir(!(await a.content()).includes(token) && !(await a.content()).includes(endereco), 'endereço e token não aparecem de novo');

  // Quem está de plantão ------------------------------------------------------
  const r = await abrir('Rui');
  gravarAcoes(r);
  await entrar(r, RESP, `?volta=${encodeURIComponent('//fora.exemplo.com')}`);
  conferir(r.url() === `${BASE}/`, 'volta para fora do site é ignorada', r.url());
  await r.goto(`${BASE}/meu-plantao`);
  await botao(r, 'Acrescentar contato').click();
  await r.getByLabel('Contato', { exact: true }).fill(TELEFONE);
  await botao(r, 'Salvar meus avisos').click();
  await r.getByText('Seus avisos foram atualizados.').waitFor();
  await r.reload();
  conferir(await r.getByLabel('Contato', { exact: true }).inputValue() === TELEFONE, 'o responsável cadastra o próprio contato');

  // Alerta por HTTP -----------------------------------------------------------
  const mandar = (corpo, cabecalhos = { authorization: `Bearer ${token}` }, url = endereco) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...cabecalhos }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
  const disparo = { alert: { name: 'Pagamentos fora do ar', id: 'pag-1', status: 'firing', severity: 'critical', host: 'loja-01' } };
  conferir((await fetch(endereco)).status === 200, 'GET confere o endereço');
  const recusas = [(await mandar(disparo, {})).status, (await mandar(disparo, { authorization: 'Bearer errado' })).status, (await mandar(disparo, undefined, `${endereco.slice(0, -4)}AAAA`)).status, (await mandar('{', undefined)).status];
  conferir(recusas.join() === '401,401,404,400', 'recusa sem token, token errado, endereço errado e JSON quebrado', recusas);
  const x = await mandar(disparo);
  const recebido = await x.json();
  conferir(x.status === 200 && recebido.criados === 1, 'aceita o alerta', recebido);
  const numero = recebido.externalNumber;
  conferir((await (await mandar(disparo, { 'x-oncall-token': token })).json()).repetidos === 1, 'a repetição soma e não cria outro');

  await a.goto(`${BASE}/`);
  await a.getByRole('link', { name: 'Pagamentos fora do ar' }).waitFor();
  conferir(await a.getByRole('heading', { name: '1 alerta espera alguém' }).isVisible(), 'o alerta aparece na tela Agora');

  // Motor ---------------------------------------------------------------------
  const avisos = () => sql`select meio, tentativa, situacao, erro from oncall.avisos order by meio, tentativa`;
  await ate(async () => (await avisos()).filter((v) => v.situacao === 'falhou').length === 2, 'o motor rodar logo depois da entrada');
  conferir((await tique()).status === 401 && (await tique('Bearer errado')).status === 401 && (await fetch(`${BASE}/api/interno/tique`)).status === 405, 'o tique recusa quem não tem o segredo');
  const t1 = await tique(`Bearer ${process.env.CRON_SECRET}`);
  const c1 = await t1.json();
  conferir(t1.status === 200 && c1.avisos === 0, 'o tique roda e não repete aviso no mesmo minuto', c1);
  await sql`update oncall.avisos set enviar_apos = now() - interval '1 second' where situacao = 'pendente'`;
  const c2 = await (await tique(`Bearer ${process.env.CRON_SECRET}`)).json();
  conferir(c2.avisos === 2 && c2.falhas === 2, 'no minuto seguinte, tenta de novo o que falhou', c2);
  const lista = await avisos();
  conferir(lista.filter((v) => v.meio === 'webhook' && v.erro === 'O endereço aponta para uma rede interna.').length === 2, 'o webhook para dentro da rede é barrado', lista);
  conferir(batidas === 0, `nada chegou ao receptor local${receptorNoAr ? '' : ' (a porta 443 não abriu: conferido só pelo registro do aviso)'}`);

  await a.goto(`${BASE}/alertas/${numero}`);
  await a.getByRole('tab', { name: /Avisos/ }).click();
  await a.getByText('O endereço aponta para uma rede interna.').first().waitFor();
  await a.getByText('Nenhum canal ativo para este meio. Cadastre em Integrações.').first().waitFor();
  conferir(true, 'a tela mostra por que cada aviso falhou');

  // Responder pelo link, no telefone e sem sessão -----------------------------
  const [alerta] = await sql`select id, ciclo from oncall.alertas where numero = ${numero}`;
  const [rui] = await sql`select id from oncall.pessoas where email = ${RESP}`;
  const situacao = async () => (await sql`select estado, responsavel_id from oncall.alertas where numero = ${numero}`)[0];
  const link = linkDoAviso(alerta.id, alerta.ciclo, rui.id);
  const m = await abrir('Link do aviso', { viewport: { width: 360, height: 740 } });
  await m.goto(`${link.slice(0, -3)}AAA`);
  conferir(await m.getByRole('heading', { name: 'Este link não vale mais' }).isVisible(), 'link adulterado não abre o alerta');
  await m.goto(link);
  await m.getByRole('heading', { name: 'Pagamentos fora do ar' }).waitFor();
  conferir((await situacao()).estado === 'disparado', 'abrir o link não muda nada');
  await botao(m, 'Assumir').click();
  await m.getByText('O alerta é seu. O escalonamento parou.').waitFor();
  const depois = await situacao();
  conferir(depois.estado === 'em_atendimento' && depois.responsavel_id === rui.id, 'assume pelo link', depois);
  await m.getByText('Em atendimento').waitFor();
  await botao(m, 'Resolver').click();
  await m.getByText('Resolvido.', { exact: true }).waitFor();
  conferir((await situacao()).estado === 'resolvido', 'resolve pelo link');

  // Responsável, na tela -------------------------------------------------------
  const botoesDoRui = await varrer(r, 'Rui');
  const soAdmin = ['Nova equipe', 'Nova política', 'Novo serviço', 'Nova regra', 'Novo canal', 'Nova pessoa', 'Silenciar tudo', 'Nova escala', 'Criar e ver o endereço', 'Testar canal', 'Trocar credencial', 'Editar', 'Excluir'];
  conferir(!soAdmin.some((b) => botoesDoRui.has(b)) && botoesDoRui.has('Novo alerta'), 'o responsável não vê ação de administrador', soAdmin.filter((b) => botoesDoRui.has(b)));
  const segundo = (await (await mandar({ alert: { name: 'Fila parada', id: 'fila-1', status: 'firing', severity: 'warning' } })).json()).externalNumber;
  await r.goto(`${BASE}/alertas`);
  await r.getByRole('link', { name: 'Fila parada' }).click();
  await botao(r, 'Assumir').click();
  await r.locator('.topo').getByText('Em atendimento').waitFor();
  await r.getByLabel('Anotação').fill('Reiniciei a fila.');
  await botao(r, 'Salvar anotação').click();
  await r.locator('.nota').getByText('Reiniciei a fila.').waitFor();
  await botao(r, 'Resolver').click();
  await dialogo(r).getByLabel(/O que resolveu/).fill('Consumidor travado.');
  await salvar(r, 'Resolver');
  await r.locator('.topo').getByText('Resolvido').waitFor();
  conferir(true, 'o responsável assume, anota e resolve na tela');
  await r.keyboard.press('n');
  await dialogo(r).getByLabel('O que está acontecendo').fill('Aberto à mão');
  await dialogo(r).getByLabel('Serviço').selectOption({ label: 'Checkout' });
  await botao(r, 'Abrir e avisar').click();
  await r.getByRole('heading', { name: 'Aberto à mão', level: 1 }).waitFor();
  conferir(segundo !== numero && /\/alertas\/ALR/.test(r.url()), 'o responsável abre alerta à mão');
  const terceiro = r.url().split('/').at(-1);
  await mandar({ alert: { name: 'Disco cheio', id: 'disco-1', status: 'firing', severity: 'warning' } });
  const resolvido = await (await mandar({ alert: { name: 'Disco cheio', id: 'disco-1', status: 'resolved', severity: 'warning' } })).json();
  conferir(resolvido.resolvidos === 1, 'a ferramenta resolve o próprio alerta', resolvido);

  // FeedSM, ida e volta -----------------------------------------------------------
  await a.goto(`${BASE}/integracoes?ver=feedsm`);
  await a.getByLabel('Integração ligada').check();
  await a.getByLabel('Endereço do webhook de entrada').fill('https://localhost/entrada');
  await botao(a, 'Salvar').click();
  await a.getByText('Integração com o FeedSM salva.').waitFor();
  await a.getByLabel('Token do webhook de entrada').fill('token-ficticio-do-feedsm');
  await botao(a, 'Guardar token').click();
  await botao(a, 'Trocar token').waitFor({ timeout: 4_000 });
  await a.goto(`${BASE}/alertas/${terceiro}`);
  await botao(a, 'Mais ações').click();
  await botao(a, 'Abrir incidente no FeedSM').click();
  await a.getByText('Pedido enviado, aguardando o número').waitFor();
  const envio = await ate(async () => (await sql`select v.situacao, v.erro from oncall.envios v join oncall.alertas t on t.id = v.alerta_id where t.numero = ${terceiro} and v.erro <> ''`)[0], 'o envio ao FeedSM ser tentado');
  conferir(envio.situacao === 'pendente' && envio.erro === 'O endereço aponta para uma rede interna.' && batidas === 0, 'o envio ao FeedSM sai, é barrado na rede interna e fica para nova tentativa', envio);

  await a.goto(`${BASE}/integracoes?ferramenta=feedsm`);
  await botao(a, 'Criar e ver o endereço').click();
  await a.waitForURL(/origem=/);
  const doFeedsm = await copiar('endereço');
  const assinado = (segredo, corpo, t = Math.floor(Date.now() / 1_000)) => mandar(corpo, { 'x-feedsm-timestamp': String(t), 'x-feedsm-assinatura': `v1=${createHmac('sha256', segredo).update(`v1:${t}:${corpo}`).digest('hex')}` }, doFeedsm).then((y) => y.status);
  const incidente = JSON.stringify({ id_evento: 'evt_1', tipo: 'incidente.criado', ocorrido_em: new Date().toISOString(), dados: { numero: 'INC0004512', titulo: 'VPN não conecta', prioridade: 'P2', url: 'https://servicos.exemplo.com/INC0004512' } });
  const semSegredo = await assinado('segredo-do-feedsm', incidente);
  await botao(a, 'Guardar segredo').click();
  await dialogo(a).getByLabel('Segredo que o FeedSM mostrou').fill('segredo-do-feedsm');
  await salvar(a, 'Guardar');
  await a.getByText('Conferida em cada chamada').waitFor({ timeout: 4_000 });
  const respostas = [semSegredo, await assinado('outro-segredo', incidente), await assinado('segredo-do-feedsm', incidente, Math.floor(Date.now() / 1_000) - 600), await assinado('segredo-do-feedsm', incidente)];
  conferir(respostas.join() === '401,401,401,200', 'a origem assinada só aceita a assinatura certa e recente', respostas);
  await a.goto(`${BASE}/alertas`);
  await a.getByRole('link', { name: 'VPN não conecta' }).waitFor();
  conferir(true, 'o incidente do FeedSM vira alerta');

  // Observadora ------------------------------------------------------------------
  const o = await abrir('Olga');
  await entrar(o, OBS);
  const botoesDaOlga = await varrer(o, 'Olga');
  await o.goto(`${BASE}/alertas/${terceiro}`);
  await o.getByRole('heading', { name: 'Aberto à mão' }).waitFor();
  (await o.locator('button').allTextContents()).forEach((b) => botoesDaOlga.add(b.trim()));
  await o.goto(`${BASE}/escalas`);
  await o.locator('main a[href^="/escalas/"]').first().click();
  await o.getByRole('heading', { name: 'Plantão da Plataforma', level: 1 }).waitFor();
  (await o.locator('button').allTextContents()).forEach((b) => botoesDaOlga.add(b.trim()));
  const mexem = [...soAdmin, 'Guardar token', 'Trocar token', 'Guardar segredo', 'Novo alerta', 'Assumir', 'Resolver', 'Adiar', 'Mais ações', 'Abrir sala', 'Salvar anotação', 'Pôr substituto', 'Assumir agora', 'Assumir plantão', 'Cobrir', 'Salvar'];
  conferir(!mexem.some((b) => botoesDaOlga.has(b)), 'a observadora não vê botão que muda algo', mexem.filter((b) => botoesDaOlga.has(b)));
  await o.keyboard.press('n');
  await esperar(200);
  conferir(await dialogo(o).count() === 0, 'a tecla N não abre alerta para a observadora');
  conferir(supabase.contagem.token > 5, 'a sessão curta se renova sozinha a cada página', supabase.contagem);
  const visto = await (await o.context().request.get(`${BASE}/configuracoes?ver=pessoas`)).text();
  conferir(!visto.includes(TELEFONE.slice(1)) && visto.includes(TELEFONE.slice(-4)), 'a observadora recebe só a máscara do telefone de outra pessoa');

  // As mesmas chamadas, à força: esconder o botão não é permissão -----------------
  const acaoDoComando = acoes.get('equipe.salvar').id;
  const ids = [...acoes.values()].filter((v) => v.id !== acaoDoComando);
  const origens = (await sql`select id from oncall.origens`).map((v) => v.id);
  const deCredencial = ids.find((v) => origens.some((i) => v.corpo.includes(i)))?.id;
  const origemId = origens[0];
  const [canal] = await sql`select id from oncall.canais`;
  const deCanal = ids.find((v) => v.corpo.includes('localhost/gancho'))?.id;
  const [aberto] = await sql`select id from oncall.alertas where numero = ${terceiro}`;
  const equipe = JSON.parse(acoes.get('equipe.salvar').corpo)[0];
  equipe.dados = { ...equipe.dados, nome: 'Invadida' };
  const [olga] = await sql`select id from oncall.pessoas where email = ${OBS}`;
  const virarAdmin = (id, email) => ({ tipo: 'pessoa.salvar', dados: { id, nome: 'Invasor', email, papel: 'administrador', fuso: 'America/Sao_Paulo', ativa: true } });
  const politica = JSON.parse(acoes.get('politica.salvar').corpo)[0];
  const foto = await retrato();
  const antes = falhas.length;
  const tentativas = [
    ['Olga muda equipe', o, acaoDoComando, [equipe]], ['Olga assume alerta', o, acaoDoComando, [{ tipo: 'alerta.assumir', ids: [aberto.id] }]], ['Olga se promove', o, acaoDoComando, [virarAdmin(olga.id, OBS)]],
    ['Olga abre alerta', o, acaoDoComando, [{ tipo: 'alerta.criar', titulo: 'Invadido', descricao: '', servicoId: null, equipeId: null, prioridade: 'P1' }]], ['Olga troca o endereço da origem', o, deCredencial, [origemId]],
    ['Rui muda política', r, acaoDoComando, [{ ...politica, dados: { ...politica.dados, nome: 'Invadida' } }]], ['Rui se promove', r, acaoDoComando, [virarAdmin(rui.id, RESP)]], ['Rui silencia tudo', r, acaoDoComando, [{ tipo: 'silencio.geral', minutos: 60, motivo: '' }]],
    ['Rui troca o endereço da origem', r, deCredencial, [origemId]], ['Rui troca a credencial do canal', r, deCanal, [canal.id, { url: 'https://localhost/outro' }]], ['sem sessão, muda equipe', m, acaoDoComando, [equipe]], ['sem sessão, troca endereço', m, deCredencial, [origemId]],
  ];
  for (const [nome, p, id, args] of tentativas) {
    const v = id ? await repetir(p.context(), id, args) : null;
    if (!v || v.ok || !v.erro) falhar(`${nome}: deveria ser recusado com uma frase. Veio: ${JSON.stringify(v)}`);
  }
  conferir(await retrato() === foto && falhas.length === antes, `${tentativas.length} chamadas proibidas são recusadas e nada muda no banco`);
  // Controle: a mesma chamada, com quem pode, passa. Sem isto, a recusa acima não provaria nada.
  const controle = await repetir(a.context(), acaoDoComando, [{ ...equipe, dados: { ...equipe.dados, nome: 'Plataforma' } }]);
  conferir(controle.ok, 'a mesma chamada passa com a administradora', controle);

  // Tirar o acesso e sair ---------------------------------------------------------
  await a.goto(`${BASE}/configuracoes?ver=pessoas`);
  await botao(a, 'Editar Olga Observadora').click();
  await dialogo(a).getByLabel('Pode entrar e ser avisada').uncheck();
  await salvar(a, 'Salvar');
  await o.goto(`${BASE}/`);
  conferir(new URL(o.url()).pathname === '/entrar', 'quem perde o acesso cai na próxima página', o.url());

  const saidas = supabase.contagem.logout;
  await botao(a, 'Sair').click();
  await a.waitForURL(`${BASE}/entrar`);
  await a.goto(`${BASE}/`);
  conferir(new URL(a.url()).pathname === '/entrar' && supabase.contagem.logout === saidas + 1 && !(await a.context().cookies()).some((c) => c.name.startsWith('sb-')), 'sair encerra a sessão no navegador e no Supabase');

  // O que ficou no registro ---------------------------------------------------------
  conferir(supabase.contagem.jwks > 0 && supabase.contagem.user > 0, 'confere a assinatura nova pelo JWKS e a antiga pelo Supabase', supabase.contagem);
  conferir(supabase.inesperados.length === 0, 'o app só chama o que foi imitado do Supabase', supabase.inesperados);
  const log = readFileSync(process.env.REGISTRO_DO_APP, 'utf8');
  const sujeira = [token, endereco.slice(-43), TELEFONE.slice(1), ADMIN, RESP, 'segredo-de-teste-local', 'segredo-do-feedsm', 'token-ficticio-do-feedsm', process.env.SENHA_DO_BANCO, process.env.CRON_SECRET].filter((s) => log.includes(s)).length;
  conferir(sujeira === 0, 'o registro do app não traz segredo, e-mail nem telefone');
  const erros = log.split('\n').filter((l) => /"nivel":"erro"|⨯|Error:|Warning:/.test(l));
  conferir(erros.length === 0, 'o registro do app não traz erro', erros.slice(0, 5));
}

try { await percurso(); } catch (e) {
  falhar(e.message.split('\n').slice(0, 6).join(' '));
  const linha = /percurso\.mjs:(\d+)/.exec(e.stack ?? '')?.[1];
  if (linha) console.log(`  parou na linha ${linha} de percurso.mjs`);
  for (const c of navegador.contexts()) for (const p of c.pages()) console.log(`  ${p.url().replace(/(responder\/).+/, '$1...')}`, (await p.locator('.recado, [role=alert], .erro-campo').allTextContents().catch(() => [])).join(' | ').slice(0, 300));
  if (process.env.CAPTURA) await navegador.contexts().at(-1)?.pages()[0]?.screenshot({ path: process.env.CAPTURA }).catch(() => {});
} finally {
  await navegador.close();
  supabase.parar();
  receptor.close();
  await sql.end({ timeout: 2 });
}
console.log(falhas.length ? `${falhas.length} falhas` : 'Tudo certo.');
process.exit(falhas.length ? 1 : 0);
