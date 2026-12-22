/**
 * Percurso das telas na demonstração, com o build de produção:
 *   npm run build && npm run test:telas
 * Confere em cada rota: status, violação de CSP, erro de console, rolagem
 * horizontal, nome acessível dos controles e um h1. Depois, os fluxos.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORTA = process.env.PORTA ?? '3177';
const BASE = process.env.BASE ?? `http://localhost:${PORTA}`;
const ROTAS = ['/', '/alertas', '/alertas?ver=resolvidos', '/alertas/ALR9999999', '/salas', '/escalas', '/equipes', '/escalonamento', '/servicos', '/integracoes', '/relatorios', '/configuracoes', '/meu-plantao', '/ajuda'];
const falhas = [];
const falhar = (t) => { falhas.push(t); console.log('FALHOU', t); };
const conferir = (ok, t) => (ok ? console.log('ok', t) : falhar(t));

let servidor;
if (!process.env.BASE) {
  servidor = spawn('node_modules/.bin/next', ['start', '-p', PORTA], { env: { ...process.env, FEEDONCALL_MODO: 'demonstracao' }, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* ainda subindo */ }
    if (i > 60) { servidor.kill(); throw new Error('O servidor não subiu. Rode npm run build antes.'); }
    await new Promise((r) => setTimeout(r, 250));
  }
}
const navegador = await chromium.launch();
async function pagina(largura, tema) {
  const c = await navegador.newContext({ viewport: { width: largura, height: 800 }, colorScheme: tema, locale: 'pt-BR' });
  const p = await c.newPage();
  p.setDefaultTimeout(8_000);
  const onde = () => `${new URL(p.url()).pathname} em ${largura} ${tema}`;
  p.on('pageerror', (e) => falhar(`${onde()}: ${e.message.slice(0, 200)}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) falhar(`${onde()}: ${m.text().slice(0, 200)}`); });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`)));
  return p;
}
/** Endereço do primeiro da lista. O número muda com os dados de exemplo, por isso não fica fixo aqui. */
const primeiro = async (p, lista) => { await p.goto(BASE + lista); return p.locator(`main a[href^="${lista}/"]`).first().getAttribute('href'); };
async function varrer(largura, tema) {
  const p = await pagina(largura, tema);
  const [alerta, sala, escala, equipe] = [await primeiro(p, '/alertas'), await primeiro(p, '/salas'), await primeiro(p, '/escalas'), await primeiro(p, '/equipes')];
  for (const r of [...ROTAS, alerta, sala, escala, equipe]) {
    const x = await p.goto(BASE + r);
    if (!x?.ok()) falhar(`${r}: status ${x?.status()}`);
    await p.waitForTimeout(150);
    const a = await p.evaluate(() => ({
      sobra: document.documentElement.scrollWidth - innerWidth,
      h1: document.querySelectorAll('main h1').length,
      mudos: [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')].filter((e) => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.textContent?.trim() || e.labels?.length || e.querySelector('img[alt]'))).map((e) => e.outerHTML.slice(0, 90)),
      estilo: document.querySelectorAll('main [style]').length,
    }));
    if (a.sobra > 0) falhar(`${r} em ${largura}: rolagem horizontal de ${a.sobra} px`);
    if (a.h1 !== 1) falhar(`${r}: ${a.h1} títulos h1`);
    if (a.mudos.length) falhar(`${r}: controle sem nome: ${a.mudos[0]}`);
    if (a.estilo) falhar(`${r}: ${a.estilo} elementos com style inline`);
  }
  console.log(`ok ${ROTAS.length + 4} rotas em ${largura} ${tema}`);
}
const foco = (p) => p.evaluate(() => { const e = document.activeElement; return e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent ?? e.textContent.trim().slice(0, 60); });
const focoEm = async (p, nome, t) => { const ok = await p.waitForFunction((n) => { const e = document.activeElement; return (e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent ?? e.textContent.trim()) === n; }, nome, { timeout: 2_000 }).then(() => true, () => false); conferir(ok, ok ? t : `${t}: o foco está em "${await foco(p)}"`); };
/** Do ponto de vista de quem olha: dentro da janela e sem nada por cima ou cortando. */
const inteiro = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]].every(([x, y]) => e.contains(document.elementFromPoint(x, y))); });
async function teclado() {
  const p = await pagina(1280, 'light');
  await p.goto(BASE + '/');
  await p.waitForLoadState('networkidle');
  await p.keyboard.press('Tab');
  conferir(await inteiro(p.getByRole('link', { name: 'Ir para o conteúdo' })), 'o link de pular aparece por cima do menu');
  await p.keyboard.press('n');
  await focoEm(p, 'O que está acontecendo', 'N põe o foco no primeiro campo');
  await p.keyboard.type('Aberto só no teclado');
  await p.keyboard.press('Enter');
  await p.getByRole('heading', { level: 1, name: 'Aberto só no teclado' }).waitFor({ timeout: 4_000 }).then(() => conferir(true, 'N, digitar e Enter abre o alerta com o texto'), () => falhar('N, digitar e Enter perdeu o texto'));

  await p.goto(BASE + await primeiro(p, '/alertas'));
  await p.waitForLoadState('networkidle');
  const titulo = await p.locator('main h1').textContent();
  await p.getByRole('button', { name: 'Resolver' }).focus();
  await p.keyboard.press('Enter');
  await focoEm(p, 'O que resolveu? (opcional)', 'Resolver põe o foco no campo');
  await p.keyboard.press('Escape');
  await focoEm(p, 'Resolver', 'Esc devolve o foco a quem abriu');
  await p.getByRole('button', { name: 'Adiar' }).click();
  await p.getByRole('button', { name: 'Cancelar' }).click();
  await focoEm(p, 'Adiar', 'Cancelar devolve o foco a quem abriu');
  await p.getByRole('button', { name: 'Mais ações' }).focus();
  await p.keyboard.press('Enter');
  await p.getByRole('button', { name: 'Mudar a prioridade' }).focus();
  await p.keyboard.press('Enter');
  await focoEm(p, 'Prioridade', 'diálogo aberto pelo menu põe o foco no campo');
  await p.keyboard.press('Escape');
  await focoEm(p, 'Mais ações', 'Esc devolve o foco ao botão do menu de ações');
  await p.getByLabel('Anotação').focus();
  conferir(await p.getByLabel('Anotação').evaluate((e) => getComputedStyle(e).outlineStyle !== 'none'), 'a anotação mostra o foco');
  const aba = p.getByRole('tab', { selected: true });
  conferir(await p.locator(`[role=tabpanel][id="${await aba.getAttribute('aria-controls')}"][aria-labelledby="${await aba.getAttribute('id')}"]`).count() === 1, 'a aba aponta para o painel');
  await p.getByRole('button', { name: 'Assumir', exact: true }).focus();
  await p.keyboard.press('Enter');
  await focoEm(p, titulo, 'depois de Assumir, o foco vai para o título');
  await p.getByRole('button', { name: 'Resolver' }).focus();
  await p.keyboard.press('Enter');
  await p.getByRole('dialog').getByRole('button', { name: 'Resolver' }).click();
  await focoEm(p, titulo, 'depois de Resolver, o foco vai para o título');

  for (const [rota, altura] of [['/servicos', 800], ['/servicos', 560], ['/servicos?ver=regras', 800], ['/integracoes?ver=saida', 800]]) {
    await p.setViewportSize({ width: 1280, height: altura });
    await p.goto(BASE + rota);
    await p.waitForLoadState('networkidle');
    await p.getByRole('button', { name: /^Ações de/ }).last().click();
    conferir(await inteiro(p.locator('.menu > div')), `o menu da última linha aparece inteiro em ${rota}, altura ${altura}`);
  }
  await p.close();
}
async function contraste() {
  for (const tema of ['light', 'dark']) {
    const p = await pagina(1280, tema);
    await p.goto(BASE + await primeiro(p, '/alertas'));
    const pior = await p.evaluate(() => {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const luz = (cor, fundo) => { c.fillStyle = fundo; c.fillRect(0, 0, 1, 1); c.fillStyle = cor; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); };
      return Math.min(...[...document.querySelectorAll('[placeholder]')].map((e) => {
        let f = e; while (getComputedStyle(f).backgroundColor === 'rgba(0, 0, 0, 0)') f = f.parentElement;
        const fundo = getComputedStyle(f).backgroundColor;
        const [a, b] = [luz(getComputedStyle(e, '::placeholder').color, fundo), luz(fundo, fundo)].sort((x, y) => y - x);
        return (a + 0.05) / (b + 0.05);
      }));
    });
    conferir(pior >= 4.5, `texto de exemplo com contraste ${pior.toFixed(2)} no tema ${tema}`);
    await p.close();
  }
}
async function toque() {
  const p = await pagina(360, 'light');
  const baixos = () => p.evaluate(() => [...document.querySelectorAll('.botao, .botao-icone, .controle, .aba, .segmentos button, .menu > div button, .nav-item')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height < 43.5).map((e) => `${e.textContent.trim().slice(0, 30) || e.getAttribute('aria-label') || e.className} com ${Math.round(e.getBoundingClientRect().height)} px`));
  for (const r of ['/', '/alertas', await primeiro(p, '/alertas'), '/salas', '/escalas', '/equipes', '/servicos', '/servicos?ver=regras', '/integracoes', '/integracoes?ver=saida', '/relatorios', '/configuracoes', '/meu-plantao']) {
    await p.goto(BASE + r);
    await p.waitForLoadState('networkidle');
    const acoes = p.getByRole('button', { name: /^(Ações de|Mais ações)/ });
    if (await acoes.count()) await acoes.last().click();
    const b = await baixos();
    conferir(b.length === 0, `alvo de 44 px em ${r}${b.length ? `: ${b.length} menores, como ${b[0]}` : ''}`);
  }
  await p.goto(BASE + '/');
  await p.waitForLoadState('networkidle');
  await p.getByRole('button', { name: 'Abrir o menu' }).focus();
  await p.keyboard.press('Enter');
  let fora = '';
  for (let i = 0; i < 25; i++) { await p.keyboard.press('Tab'); fora ||= await p.evaluate(() => { const e = document.activeElement; return e === document.body || e.closest('nav.nav, .veu') ? '' : e.textContent.trim() || e.outerHTML.slice(0, 60); }); }
  conferir(!fora, `o Tab fica na gaveta${fora ? `: saiu para ${fora}` : ''}`);
  await p.keyboard.press('Escape');
  await focoEm(p, 'Abrir o menu', 'Esc fecha a gaveta e devolve o foco');
  await p.close();
}
async function silencio() {
  const p = await pagina(1280, 'light');
  await p.goto(BASE + '/configuracoes');
  await p.waitForLoadState('networkidle');
  await p.getByRole('button', { name: /^Silenciar/ }).click();
  const d = p.getByRole('dialog');
  for (const c of await d.locator('input:not([type=checkbox]), textarea').all()) await c.fill('Teste');
  await d.locator('button[type=submit]').click();
  await d.waitFor({ state: 'detached' });
  await p.getByRole('link', { name: 'Agora' }).click();
  const h1 = p.locator('main h1');
  await h1.filter({ hasNotText: 'Configurações' }).waitFor();
  const t = await h1.textContent();
  conferir(/^\d+ alertas? em silêncio$/.test(t), `o título conta o que está em silêncio: ${t}`);
  conferir(await p.locator('section[aria-labelledby=sem-dono]').getByText(/^(Silêncio geral|Silenciado por regra|Serviço em manutenção)$/).count() === Number.parseInt(t, 10), 'Sem dono lista os silenciados com o motivo');
}
async function fluxos() {
  const p = await pagina(1280, 'light');
  await p.goto(BASE + '/');
  await p.keyboard.press('n');
  await p.getByLabel('O que está acontecendo').fill('Loja fora do ar no teste');
  await p.getByRole('dialog').getByLabel('Serviço').selectOption({ label: 'Checkout' });
  await p.getByRole('button', { name: 'Abrir e avisar' }).click();
  await p.waitForURL(/\/alertas\/ALR/);
  conferir(await p.getByRole('heading', { name: 'Loja fora do ar no teste' }).isVisible(), 'abre alerta pelo teclado');
  await p.getByRole('tab', { name: /Avisos/ }).click();
  conferir(await p.locator('main table tbody tr').count() > 0, 'o plantão foi avisado');
  await p.getByRole('button', { name: 'Assumir', exact: true }).click();
  conferir(await p.locator('.topo').getByText('Em atendimento').isVisible(), 'assume e para o escalonamento');
  await p.getByRole('tab', { name: 'Atividade' }).click();
  await p.getByLabel('Anotação').fill('Reiniciei o serviço.');
  await p.getByRole('button', { name: 'Salvar anotação' }).click();
  conferir(await p.locator('.nota').getByText('Reiniciei o serviço.').isVisible(), 'anota na linha do tempo');
  await p.getByRole('button', { name: 'Resolver' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Resolver' }).click();
  await p.locator('.topo').getByText('Resolvido').waitFor();
  conferir(true, 'resolve');
  await p.getByRole('link', { name: 'Agora' }).click();
  await p.goto(BASE + '/alertas');
  await p.keyboard.press('j'); await p.keyboard.press('x');
  conferir(await p.getByRole('toolbar').isVisible(), 'J e X marcam pela lista');
  await p.getByLabel('Prioridade').selectOption('P1');
  await p.waitForURL(/prioridade=P1/);
  conferir(await p.locator('tbody .etiqueta.p1').count() === await p.locator('tbody tr').count(), 'filtro de prioridade');
  const q = await pagina(360, 'light');
  await q.goto(BASE + '/');
  await q.getByRole('button', { name: 'Abrir o menu' }).click();
  await q.locator('nav.nav').getByRole('link', { name: 'Escalas' }).click();
  await q.waitForURL(/\/escalas$/);
  conferir(await q.locator('nav.nav').getAttribute('data-aberta') === 'nao', 'gaveta abre, navega e fecha no celular');
}
try {
  await Promise.all([varrer(1280, 'light'), varrer(360, 'light'), varrer(1280, 'dark'), fluxos(), teclado(), contraste(), toque(), silencio()].map((x) => x.catch((e) => falhar(e.message.split('\n').slice(0, 3).join(' ')))));
} finally { await navegador.close(); servidor?.kill(); }
console.log(falhas.length ? `${falhas.length} falhas` : 'Tudo certo.');
process.exit(falhas.length ? 1 : 0);
