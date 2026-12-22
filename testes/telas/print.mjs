/** Print de uma ou mais rotas: node testes/telas/print.mjs <pasta> </rota[=nome]>... ; LARGURA, TEMA, BASE por ambiente. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [pasta, ...rotas] = process.argv.slice(2);
const largura = Number(process.env.LARGURA ?? 1440);
const base = process.env.BASE ?? 'http://localhost:3100';
const n = await chromium.launch();
const c = await n.newContext({ viewport: { width: largura, height: largura < 600 ? 800 : 900 }, deviceScaleFactor: 2, colorScheme: process.env.TEMA === 'escuro' ? 'dark' : 'light', locale: 'pt-BR' });
const p = await c.newPage();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('eval')) console.log('console:', m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('erro:', e.message.slice(0, 300)));
for (const r of rotas) {
  const [rota, nome = rota.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'inicio'] = (r.match(/^([^=]*(?:\?.*)?)(?:=([\w-]+))?$/) ?? [r, r]).slice(1);
  await p.goto(base + rota, { waitUntil: 'load' });
  await p.waitForTimeout(700);
  const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (sobra > 0) console.log(`${rota}: rolagem horizontal de ${sobra} px`);
  await p.screenshot({ path: `${pasta}/${nome}-${largura}${process.env.TEMA === 'escuro' ? '-escuro' : ''}.png`, fullPage: process.env.TUDO !== 'nao' });
}
await n.close();
