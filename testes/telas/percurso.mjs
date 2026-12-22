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
const ROTAS = ['/', '/alertas', '/alertas?ver=resolvidos', '/alertas/ALR0000303', '/alertas/ALR9999999', '/salas', '/escalas', '/equipes', '/escalonamento', '/servicos', '/integracoes', '/relatorios', '/configuracoes', '/meu-plantao', '/ajuda'];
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
async function varrer(largura, tema) {
  const p = await pagina(largura, tema);
  await p.goto(BASE + '/salas');
  const sala = await p.locator('main a[href^="/salas/"]').first().getAttribute('href');
  await p.goto(BASE + '/escalas');
  const escala = await p.locator('main a[href^="/escalas/"]').first().getAttribute('href');
  await p.goto(BASE + '/equipes');
  const equipe = await p.locator('main a[href^="/equipes/"]').first().getAttribute('href');
  for (const r of [...ROTAS, sala, escala, equipe]) {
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
  console.log(`ok ${ROTAS.length + 3} rotas em ${largura} ${tema}`);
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
  await Promise.all([varrer(1280, 'light'), varrer(360, 'light'), varrer(1280, 'dark'), fluxos()].map((x) => x.catch((e) => falhar(e.message.split('\n').slice(0, 3).join(' ')))));
} finally { await navegador.close(); servidor?.kill(); }
console.log(falhas.length ? `${falhas.length} falhas` : 'Tudo certo.');
process.exit(falhas.length ? 1 : 0);
