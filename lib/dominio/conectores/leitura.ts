/** Leitura defensiva de JSON alheio: nada aqui lança nem confia em tipo. */
import type { Severidade, Sinal } from '../tipos';

export type Objeto = Record<string, unknown>;
export const objeto = (v: unknown): Objeto => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Objeto) : {});
export const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** O Postgres recusa NUL e metade de emoji, e a recusa derrubaria a gravação inteira. */
export const limpar = (v: string): string => v.replaceAll('\u0000', '').toWellFormed();
/** Corta sem partir caractere. */
export const cortar = (v: string, n: number): string => { const t = limpar(v); return t.length <= n ? t : t.slice(0, /[\uD800-\uDBFF]/.test(t[n - 1]!) ? n - 1 : n); };
/** Limpa todo texto de um valor vindo de fora, chaves inclusive. */
export function limparTudo(v: unknown): unknown {
  if (typeof v === 'string') return limpar(v);
  if (Array.isArray(v)) return v.map(limparTudo);
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [limpar(k), limparTudo(x)])) : v;
}
export function texto(v: unknown): string {
  if (typeof v === 'string') return limpar(v).trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}
export const primeiro = (...vs: unknown[]): string => { for (const v of vs) { const t = texto(v); if (t) return t; } return ''; };

/** Caminho com pontos: `data.itens.0.nome`. Só propriedade própria. */
export function caminho(raiz: unknown, c: string): unknown {
  let v = raiz;
  for (const p of c.replace(/^\$\.?/, '').replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)) {
    if (!v || typeof v !== 'object' || !Object.hasOwn(v, p)) return undefined;
    v = (v as Objeto)[p];
  }
  return v;
}

/** Etiquetas de objeto, de `["chave:valor"]`, de `[[chave, valor]]`, de `[{tag, value}]` ou de texto com vírgulas. */
export function etiquetas(...fontes: unknown[]): Record<string, string> {
  const saida: Record<string, string> = {};
  const por = (k: string, v: string) => {
    const chave = cortar(k.trim(), 100);
    if (chave && chave !== '__proto__' && Object.keys(saida).length < 50) saida[chave] = cortar(v.trim(), 500);
  };
  const par = (s: string) => { const i = s.search(/[:=]/); if (i > 0) por(s.slice(0, i), s.slice(i + 1)); else if (s.trim()) por(s, 'sim'); };
  for (const f of fontes) {
    if (typeof f === 'string') f.split(',').forEach(par);
    else if (Array.isArray(f)) f.forEach((x) => {
      if (typeof x === 'string') par(x);
      else if (Array.isArray(x)) por(texto(x[0]), texto(x[1]));
      else { const o = objeto(x); por(primeiro(o.tag, o.key, o.name), primeiro(o.value, 'sim')); }
    });
    else for (const [k, v] of Object.entries(objeto(f))) if (texto(v)) por(k, texto(v));
  }
  return saida;
}

const SEVERIDADES: [RegExp, Severidade][] = [
  [/^(critical|critica|crítica|crit|fatal|disaster|desastre|emergency|page|p1|sev0|5|availability|down)$/, 'critica'],
  [/^(high|alta|error|erro|major|p2|sev1|4|custom_alert)$/, 'alta'],
  [/^(medium|media|média|average|warning|warn|aviso|moderate|p3|sev2|3|performance|resource_contention)$/, 'media'],
  [/^(low|baixa|minor|notice|p4|sev3|2|no severity)$/, 'baixa'],
  [/^(info|information|informational|informativa|debug|ok|normal|none|p5|sev4|1|0|not classified)$/, 'informativa'],
];
/** Traduz o vocabulário das ferramentas; o desconhecido vira média, nunca some. */
export function severidade(v: unknown, padrao: Severidade = 'media'): Severidade {
  const s = texto(v).toLowerCase().replace(/^error_event$/, 'error');
  return SEVERIDADES.find(([r]) => r.test(s))?.[1] ?? padrao;
}

/** Como `severidade`, mas o vazio fica sem resposta, para o serviço decidir. */
export const severidadeDita = (v: unknown): Severidade | undefined => (texto(v) ? severidade(v) : undefined);

export function data(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  let n: number;
  const s = texto(v);
  if (/^\d+(\.\d+)?$/.test(s)) {
    n = Number(s);
    if (n > 1e17) n /= 1e6; else if (n > 1e14) n /= 1e3; else if (n < 1e11) n *= 1e3;
  } else n = Date.parse(s);
  return Number.isFinite(n) && n > 0 && n < 4e12 ? new Date(n).toISOString() : null;
}

/** Só http e https viram link; o resto é descartado. */
export function link(...vs: unknown[]): string {
  for (const v of vs) {
    const s = texto(v);
    try { const u = new URL(s); if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.username) return u.href.slice(0, 2_000); } catch { /* não é endereço */ }
  }
  return '';
}

export function sinal(s: { [K in keyof Sinal]?: Sinal[K] | undefined } & { chave: string }): Sinal {
  const corta = (v: string | undefined, n: number) => cortar(v ?? '', n);
  return {
    situacao: s.situacao ?? 'disparado', chave: corta(s.chave, 255), titulo: corta(s.titulo, 200) || 'Alerta sem título',
    descricao: corta(s.descricao, 8_000), severidade: s.severidade ?? 'media', semSeveridade: s.severidade === undefined && !s.prioridade, prioridade: s.prioridade ?? null,
    recurso: corta(s.recurso, 200), servico: corta(s.servico, 120), ambiente: corta(s.ambiente, 80), link: s.link ?? '',
    ocorridoEm: s.ocorridoEm ?? null, etiquetas: s.etiquetas ?? {},
  };
}
