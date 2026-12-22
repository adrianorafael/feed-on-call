/**
 * Tudo o que uma pessoa pode mandar fazer, com validação e permissão.
 * `aplicar` serve à demonstração (navegador) e à instalação (servidor).
 */
import { z } from 'zod';
import { assumir, criarAlerta, enfileirar, mudarPrioridade, novoCiclo, pararAvisos, reabrirNoFeedsm, registrar, resolver } from './alertas';
import { CATALOGO } from './conectores/catalogo';
import { limparTudo } from './conectores/leitura';
import { plantaoEm } from './escalas';
import { andamento } from './escalonamento';
import { chaveDoAviso, contatosNoTempo, mascarar } from './motor';
import { expressaoSegura } from './roteamento';
import { fusoValido } from './tempo';
import {
  CAMPOS_DE_REGRA, HORA, MEIOS_DE_GRUPO, MEIOS_PESSOAIS, MINUTO, OPERADORES, PRIORIDADES, aberto, iso, type Alerta, type Contexto, type Estado, type Pessoa,
} from './tipos';

// Sem isto o zod sonda `eval` no navegador, e a CSP registra violação.
z.config({ jitless: true });

const id = z.string().min(1).max(64);
const idOuNulo = id.nullable();
const tituloDaSala = z.string().trim().min(2, 'Use pelo menos 2 caracteres.').max(160, 'Use até 160 caracteres.');
const nome = z.string().trim().min(2, 'Use pelo menos 2 caracteres.').max(80, 'Use até 80 caracteres.');
const curto = z.string().trim().max(200, 'Use até 200 caracteres.');
const longo = z.string().trim().max(5_000, 'Use até 5.000 caracteres.');
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato 09:00.');
const instante = z.iso.datetime({ message: 'Escolha data e hora.' });
const prioridade = z.enum(PRIORIDADES);
const fuso = z.string().max(60).refine(fusoValido, 'Fuso desconhecido.');
const enderecoHttps = z.string().trim().max(500).refine((v) => v === '' || (URL.canParse(v) && new URL(v).protocol === 'https:'), 'Use um endereço que comece com https://.');
const lote = z.array(id).min(1).max(100);

const contato = z.object({ id, meio: z.enum(MEIOS_PESSOAIS), valor: z.string().trim().min(3, 'Preencha o contato.').max(254), rotulo: z.string().trim().max(40) }).superRefine((c, ctx) => {
  const telefone = c.meio === 'sms' || c.meio === 'voz' || c.meio === 'whatsapp';
  if (telefone && !/^\+[1-9]\d{7,14}$/.test(c.valor)) ctx.addIssue({ code: 'custom', path: ['valor'], message: 'Use o formato internacional, como +5511987654321.' });
  if (c.meio === 'email' && !z.email().safeParse(c.valor).success) ctx.addIssue({ code: 'custom', path: ['valor'], message: 'Este e-mail não parece certo.' });
  if (c.meio === 'telegram' && !/^-?\d{5,20}$/.test(c.valor)) ctx.addIssue({ code: 'custom', path: ['valor'], message: 'Use o número do chat, só com dígitos.' });
});
const regraPessoal = z.object({ aposMin: z.number().int().min(0).max(120), contatoId: id });
const regrasPessoais = z.array(regraPessoal).max(10).refine((l) => new Set(l.map((r) => `${r.contatoId}+${r.aposMin}`)).size === l.length, 'Duas regras chamam o mesmo contato no mesmo minuto. Mude uma delas.');
const perfil = z.object({
  contatos: z.array(contato).max(10), regrasAlta: regrasPessoais, regrasBaixa: regrasPessoais,
  silencio: z.object({ ativo: z.boolean(), de: hora, ate: hora, modo: z.enum(['segurar', 'baixa']) }), fuso,
});

const camada = z.object({
  id, nome, inicio: z.iso.date(), trocaHora: hora, trocaDia: z.number().int().min(0).max(6), rotacao: z.enum(['diaria', 'semanal', 'horas']),
  cada: z.number().int().min(1).max(168), participantes: z.array(id).max(50),
  restricoes: z.array(z.object({ dias: z.array(z.number().int().min(0).max(6)).min(1, 'Escolha pelo menos um dia.').max(7), de: hora, ate: hora })).max(10),
});
const alvo = z.object({ tipo: z.enum(['escala', 'pessoa', 'equipe', 'canal']), id });
const condicao = z.object({ campo: z.enum(CAMPOS_DE_REGRA), chave: z.string().trim().max(100), operador: z.enum(OPERADORES), valor: curto }).superRefine((c, ctx) => {
  if (c.operador !== 'existe' && !c.valor) ctx.addIssue({ code: 'custom', path: ['valor'], message: 'Preencha o valor.' });
  if (c.campo === 'etiqueta' && !c.chave) ctx.addIssue({ code: 'custom', path: ['chave'], message: 'Diga o nome da etiqueta.' });
  const erro = c.operador === 'expressao' ? expressaoSegura(c.valor) : null;
  if (erro) ctx.addIssue({ code: 'custom', path: ['valor'], message: erro });
});
const mapeamento = z.object({ lista: curto, titulo: z.string().trim().min(1, 'Diga de onde sai o título.').max(200), descricao: curto, chave: curto, severidade: curto, situacao: curto, valoresResolvido: curto, recurso: curto, servico: curto, link: curto });

export const ESQUEMAS = {
  equipe: z.object({ id, nome, descricao: curto, politicaId: idOuNulo, membros: z.array(z.object({ pessoaId: id, papel: z.enum(['gestor', 'responsavel']) })).max(100), grupoFeedsm: z.string().trim().max(120) }),
  escala: z.object({ id, nome, equipeId: id, fuso, camadas: z.array(camada).min(1, 'A escala precisa de uma camada.').max(8) }),
  politica: z.object({ id, nome, descricao: curto, passos: z.array(z.object({ esperaMin: z.number().int().min(0).max(1_440), alvos: z.array(alvo).min(1, 'Escolha quem avisar.').max(10) })).min(1, 'A política precisa de um passo.').max(10), repeticoes: z.number().int().min(0).max(5) }),
  servico: z.object({
    id, nome, descricao: curto, equipeId: id, politicaId: idOuNulo, prioridadePadrao: prioridade, correlacionar: z.boolean(), servicoFeedsm: z.string().trim().max(120),
    manutencoes: z.array(z.object({ id, de: instante, ate: instante, motivo: curto }).refine((m) => m.de < m.ate, { path: ['ate'], message: 'O fim precisa vir depois do começo.' })).max(20),
  }),
  regra: z.object({ id, nome, ordem: z.number().int().min(0).max(10_000), ativa: z.boolean(), juncao: z.enum(['todas', 'qualquer']), condicoes: z.array(condicao).min(1, 'A regra precisa de uma condição.').max(10), servicoId: idOuNulo, equipeId: idOuNulo, politicaId: idOuNulo, prioridade: prioridade.nullable(), silenciar: z.boolean(), abrirIncidente: z.boolean() }),
  origem: z.object({ id, nome, conector: z.enum(CATALOGO.map((c) => c.id) as [string, ...string[]]), ativa: z.boolean(), servicoId: idOuNulo, mapeamento: mapeamento.nullable(), exigeToken: z.boolean(), sinalDeVidaMin: z.number().int().min(2).max(1_440).nullable() }),
  canal: z.object({ id, nome, meio: z.enum([...MEIOS_PESSOAIS, ...MEIOS_DE_GRUPO]), ativo: z.boolean(), equipeId: idOuNulo, config: z.record(z.string().max(40), z.string().trim().max(500)) }),
  pessoa: z.object({ id, nome, email: z.email('Este e-mail não parece certo.').max(254).transform((v) => v.toLowerCase()), papel: z.enum(['administrador', 'responsavel', 'observador']), fuso, ativa: z.boolean() }),
  config: z.object({
    organizacao: nome, fuso, politicaPadraoId: idOuNulo, reabrirEmMin: z.number().int().min(0).max(1_440), correlacaoMin: z.number().int().min(0).max(240), retencaoDias: z.number().int().min(7).max(730),
    feedsm: z.object({ ativo: z.boolean(), url: enderecoHttps, prioridades: z.array(prioridade).max(4), resolverJunto: z.boolean() }),
  }),
};
const salvar = <T extends keyof typeof ESQUEMAS>(t: T) => z.object({ tipo: z.literal(`${t}.salvar` as const), dados: ESQUEMAS[t] });
const COLECAO = { equipe: 'equipes', escala: 'escalas', politica: 'politicas', servico: 'servicos', regra: 'regras', origem: 'origens', canal: 'canais' } as const;

export const EsquemaComando = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('alerta.criar'), titulo: z.string().trim().min(3, 'Escreva o que está acontecendo.').max(200), descricao: longo, servicoId: idOuNulo, equipeId: idOuNulo, prioridade }),
  z.object({ tipo: z.literal('alerta.assumir'), ids: lote }),
  z.object({ tipo: z.literal('alerta.resolver'), ids: lote, nota: longo }),
  z.object({ tipo: z.literal('alerta.adiar'), ids: lote, minutos: z.number().int().min(5).max(7 * 1_440) }),
  z.object({ tipo: z.literal('alerta.escalar'), id }),
  z.object({ tipo: z.literal('alerta.chamar'), id, pessoaId: id }),
  z.object({ tipo: z.literal('alerta.prioridade'), id, prioridade }),
  z.object({ tipo: z.literal('alerta.anotar'), id, texto: longo.min(1, 'Escreva a anotação.') }),
  z.object({ tipo: z.literal('alerta.reabrir'), id }),
  z.object({ tipo: z.literal('alerta.separar'), id }),
  z.object({ tipo: z.literal('alerta.incidente'), id }),
  z.object({ tipo: z.literal('sala.abrir'), titulo: tituloDaSala, link: enderecoHttps, alertaIds: z.array(id).max(50) }),
  z.object({ tipo: z.literal('sala.editar'), id, titulo: tituloDaSala, link: enderecoHttps, comandanteId: idOuNulo }),
  z.object({ tipo: z.literal('sala.anotar'), id, texto: longo.min(1, 'Escreva a anotação.') }),
  z.object({ tipo: z.literal('sala.vincular'), id, alertaId: id, dentro: z.boolean() }),
  z.object({ tipo: z.literal('sala.situacao'), id, aberta: z.boolean() }),
  z.object({ tipo: z.literal('sala.posIncidente'), id, resumo: longo, causa: longo, acoes: z.array(z.object({ id, texto: curto.min(3, 'Descreva a ação.'), responsavelId: idOuNulo, prazo: z.union([z.literal(''), z.iso.date()]), feita: z.boolean() })).max(50) }),
  z.object({ tipo: z.literal('plantao.assumir'), escalaId: id, horas: z.number().int().min(1).max(24) }),
  z.object({ tipo: z.literal('substituicao.criar'), escalaId: id, pessoaId: id, de: instante, ate: instante, motivo: curto }).refine((s) => s.de < s.ate, { path: ['ate'], message: 'O fim precisa vir depois do começo.' }),
  z.object({ tipo: z.literal('substituicao.excluir'), id }),
  z.object({ tipo: z.literal('perfil.salvar'), pessoaId: id, dados: perfil }),
  z.object({ tipo: z.literal('regra.mover'), id, para: z.enum(['cima', 'baixo']) }),
  z.object({ tipo: z.literal('silencio.geral'), minutos: z.number().int().min(5).max(1_440).nullable(), motivo: curto }),
  z.object({ tipo: z.literal('excluir'), colecao: z.enum(['equipe', 'escala', 'politica', 'servico', 'regra', 'origem', 'canal']), id }),
  salvar('equipe'), salvar('escala'), salvar('politica'), salvar('servico'), salvar('regra'), salvar('origem'), salvar('canal'), salvar('pessoa'), salvar('config'),
]);
export type Comando = z.input<typeof EsquemaComando>;
export type Resultado = { ok: true; estado: Estado; id?: string } | { ok: false; erro: string; campos?: Record<string, string> };

/** O token guardado é de um FeedSM: em outro servidor ele precisa ser colado de novo. */
const hostDe = (url: string) => (URL.canParse(url) ? new URL(url).host : '');

class Recusa extends Error {}
const recusar = (m: string): never => { throw new Recusa(m); };
const achar = <T extends { id: string }>(l: T[], x: string, oQue: string): T => l.find((y) => y.id === x) ?? recusar(`${oQue} não existe mais. Atualize a página.`);

const gere = (e: Estado, p: Pessoa, equipeId: string | null | undefined) =>
  p.papel === 'administrador' || (p.papel === 'responsavel' && e.equipes.some((q) => q.id === equipeId && q.membros.some((m) => m.pessoaId === p.id && m.papel === 'gestor')));

/**
 * A mesma pergunta que a RLS faz no banco, para a tela esconder o que não pode.
 *
 * @returns `null` quando pode, ou a frase para mostrar.
 */
export function impedimento(e: Estado, atorId: string | null, c: Comando): string | null {
  const p = e.pessoas.find((x) => x.id === atorId && x.ativa);
  if (!p) return 'Entre de novo para continuar.';
  if (p.papel === 'administrador') return null;
  if (c.tipo === 'perfil.salvar') return c.pessoaId === p.id ? null : 'Só a própria pessoa ou um administrador muda estes contatos.';
  if (p.papel === 'observador') return 'Seu acesso é só de leitura.';
  if (c.tipo.startsWith('alerta.') || c.tipo.startsWith('sala.')) return null;
  const daEscala = (x: string) => e.escalas.find((y) => y.id === x)?.equipeId;
  const membro = (eq: string | undefined) => e.equipes.some((q) => q.id === eq && q.membros.some((m) => m.pessoaId === p.id));
  switch (c.tipo) {
    case 'plantao.assumir': return membro(daEscala(c.escalaId)) ? null : 'Só quem é da equipe assume este plantão.';
    case 'substituicao.criar': return gere(e, p, daEscala(c.escalaId)) || (membro(daEscala(c.escalaId)) && c.pessoaId === p.id) ? null : 'Só o gestor da equipe põe outra pessoa no plantão.';
    case 'substituicao.excluir': { const s = e.substituicoes.find((x) => x.id === c.id); return s && (s.pessoaId === p.id || s.criadaPorId === p.id || gere(e, p, daEscala(s.escalaId))) ? null : 'Só o gestor da equipe ou quem criou desfaz esta troca.'; }
    case 'equipe.salvar': return gere(e, p, c.dados.id) ? null : 'Só o gestor muda a equipe.';
    case 'escala.salvar': return gere(e, p, daEscala(c.dados.id) ?? c.dados.equipeId) && gere(e, p, c.dados.equipeId) ? null : 'Só o gestor da equipe muda a escala.';
    case 'excluir': return c.colecao === 'escala' && gere(e, p, daEscala(c.id)) ? null : 'Só um administrador exclui isto.';
    default: return 'Só um administrador muda isto.';
  }
}

/** Onde um cadastro é usado; impede apagar o que ainda aciona alguém. */
export function usos(e: Estado, colecao: keyof typeof COLECAO, x: string): string[] {
  const alvos = e.politicas.filter((p) => p.passos.some((s) => s.alvos.some((a) => a.tipo === colecao && a.id === x))).map((p) => `política ${p.nome}`);
  const n = (l: { nome: string }[], r: string) => l.map((y) => `${r} ${y.nome}`);
  switch (colecao) {
    case 'equipe': return [...alvos, ...n(e.servicos.filter((s) => s.equipeId === x), 'serviço'), ...n(e.escalas.filter((s) => s.equipeId === x), 'escala'), ...n(e.regras.filter((s) => s.equipeId === x), 'regra')];
    case 'escala': case 'canal': return alvos;
    case 'politica': return [...(e.config.politicaPadraoId === x ? ['configurações, como política padrão'] : []), ...n(e.equipes.filter((s) => s.politicaId === x), 'equipe'), ...n(e.servicos.filter((s) => s.politicaId === x), 'serviço'), ...n(e.regras.filter((s) => s.politicaId === x), 'regra')];
    case 'servico': return [...n(e.regras.filter((s) => s.servicoId === x), 'regra'), ...n(e.origens.filter((s) => s.servicoId === x), 'origem')];
    default: return [];
  }
}

function conferirReferencias(e: Estado, c: Comando): void {
  const pessoa = (x: string) => achar(e.pessoas, x, 'Uma das pessoas');
  if (c.tipo === 'escala.salvar') { achar(e.equipes, c.dados.equipeId, 'A equipe'); c.dados.camadas.forEach((k) => k.participantes.forEach(pessoa)); }
  if (c.tipo === 'equipe.salvar') c.dados.membros.forEach((m) => pessoa(m.pessoaId));
  if (c.tipo === 'servico.salvar') achar(e.equipes, c.dados.equipeId, 'A equipe');
  if (c.tipo === 'politica.salvar') {
    const l = { escala: e.escalas, pessoa: e.pessoas, equipe: e.equipes, canal: e.canais };
    c.dados.passos.forEach((s) => s.alvos.forEach((a) => achar(l[a.tipo] as { id: string }[], a.id, 'Um dos alvos')));
  }
  const p = c.tipo === 'equipe.salvar' || c.tipo === 'servico.salvar' || c.tipo === 'regra.salvar' ? c.dados.politicaId : c.tipo === 'config.salvar' ? c.dados.politicaPadraoId : null;
  if (p) achar(e.politicas, p, 'A política');
  const s = c.tipo === 'regra.salvar' || c.tipo === 'origem.salvar' ? c.dados.servicoId : null;
  if (s) achar(e.servicos, s, 'O serviço');
}

function executar(e: Estado, c: z.output<typeof EsquemaComando>, ctx: Contexto): string | undefined {
  const eu = ctx.atorId!;
  const alertas = (ids: string[]) => ids.map((x) => achar(e.alertas, x, 'O alerta'));
  const vivo = (x: string): Alerta => { const a = achar(e.alertas, x, 'O alerta'); return aberto(a) ? a : recusar('O alerta já foi resolvido.'); };
  const sala = (x: string) => achar(e.salas, x, 'A sala');
  switch (c.tipo) {
    case 'alerta.criar': {
      const s = e.servicos.find((x) => x.id === c.servicoId);
      const equipeId = s?.equipeId ?? c.equipeId;
      const politicaId = s?.politicaId ?? e.equipes.find((x) => x.id === equipeId)?.politicaId ?? e.config.politicaPadraoId;
      if (!politicaId) recusar('Escolha um serviço ou uma equipe com política de escalonamento. Sem ela, ninguém seria avisado.');
      const a = criarAlerta(ctx, { titulo: c.titulo, descricao: c.descricao, prioridade: c.prioridade, servicoId: s?.id ?? null, equipeId, politicaId });
      a.chave = `manual:${a.id}`;
      e.alertas.push(a);
      registrar(e, ctx, a.id, 'criado', 'Alerta aberto à mão.');
      if (e.config.feedsm.prioridades.includes(a.prioridade)) enfileirar(e, a, 'disparado', ctx);
      return a.numero;
    }
    case 'alerta.assumir': alertas(c.ids).filter(aberto).forEach((a) => assumir(e, a, eu, ctx)); return;
    case 'alerta.resolver':
      alertas(c.ids).filter(aberto).forEach((a) => { if (c.nota) registrar(e, ctx, a.id, 'nota', c.nota); a.responsavelId ??= eu; resolver(e, a, ctx, 'Resolvido.', true); });
      return;
    case 'alerta.adiar': {
      const ate = iso(ctx.agora + c.minutos * MINUTO);
      alertas(c.ids).filter(aberto).forEach((a) => {
        pararAvisos(e, a);
        Object.assign(a, { estado: 'adiado', adiadoAte: ate, principalId: null, atualizadoEm: iso(ctx.agora) });
        registrar(e, ctx, a.id, 'adiado', `Adiado por ${c.minutos < 60 ? `${c.minutos} min` : `${Math.floor(c.minutos / 60)} h${c.minutos % 60 ? ` ${c.minutos % 60} min` : ''}`}. Depois disso, o escalonamento recomeça.`);
      });
      return;
    }
    case 'alerta.escalar': {
      const a = vivo(c.id);
      if (a.estado !== 'disparado') { novoCiclo(a, ctx); registrar(e, ctx, a.id, 'reaberto', 'Devolvido ao escalonamento.'); }
      if (a.pausadoDesde) a.cicloInicioEm = iso(Date.parse(a.cicloInicioEm) + ctx.agora - Date.parse(a.pausadoDesde));
      Object.assign(a, { silenciado: null, principalId: null, pausadoDesde: null, furaSilencio: true });
      const prox = andamento(e, a, ctx.agora)?.proximo ?? recusar('Não há mais passos para adiantar. Chame uma pessoa.');
      if (prox.minuto > 0) a.cicloInicioEm = iso(ctx.agora - prox.minuto * MINUTO);
      registrar(e, ctx, a.id, 'escalado', `Passo ${prox.passo + 1} adiantado.`);
      return;
    }
    case 'alerta.chamar': {
      const a = vivo(c.id);
      const p = achar(e.pessoas, c.pessoaId, 'A pessoa');
      if (!p.ativa) recusar(`${p.nome} está com o acesso desativado.`);
      const contatos = contatosNoTempo({ ...p, silencio: { ...p.silencio, ativo: false } }, a.prioridade, ctx.agora);
      if (contatos.length === 0) recusar(`${p.nome} não cadastrou contato.`);
      const chamadas = e.avisos.filter((v) => v.pessoaId === p.id && v.ordinal >= 1_000 && ctx.agora - Date.parse(v.criadoEm) < 10 * MINUTO);
      if (chamadas.some((v) => v.alertaId === a.id && ctx.agora - Date.parse(v.criadoEm) < 5 * MINUTO)) recusar(`${p.nome} já recebeu um pedido há menos de 5 minutos.`);
      // Ligação custa dinheiro e a fila é a mesma dos avisos de verdade.
      if (new Set(chamadas.map((v) => `${v.alertaId}.${v.ordinal}`)).size >= 5) recusar(`${p.nome} já recebeu 5 pedidos em 10 minutos.`);
      const n = e.avisos.filter((v) => v.alertaId === a.id && v.ordinal >= 1_000).length;
      for (const contatoUnico of new Map(contatos.map((x) => [x.contato.id, x.contato])).values()) {
        const v = { alertaId: a.id, ciclo: a.ciclo, ordinal: 1_000 + n, pessoaId: p.id, canalId: null, contatoId: contatoUnico.id, meio: contatoUnico.meio, destino: mascarar(contatoUnico.meio, contatoUnico.valor), tentativa: 1, situacao: 'pendente' as const, criadoEm: iso(ctx.agora), enviarApos: iso(ctx.agora), enviadoEm: null, erro: '' };
        e.avisos.push({ ...v, id: chaveDoAviso(v) });
      }
      registrar(e, ctx, a.id, 'chamado', `Pedido de ajuda enviado a ${p.nome}.`);
      return;
    }
    case 'alerta.prioridade': { const a = vivo(c.id); if (a.prioridade === c.prioridade) return; mudarPrioridade(e, a, c.prioridade, ctx, `Prioridade mudou de ${a.prioridade} para ${c.prioridade}.`); return; }
    case 'alerta.anotar': achar(e.alertas, c.id, 'O alerta').atualizadoEm = iso(ctx.agora); registrar(e, ctx, c.id, 'nota', c.texto); return;
    case 'alerta.reabrir': { const a = achar(e.alertas, c.id, 'O alerta'); if (a.estado === 'disparado') recusar('O alerta já está disparado.'); const outro = a.estado === 'resolvido' && e.alertas.find((x) => x.id !== a.id && aberto(x) && x.origemId === a.origemId && x.chave === a.chave); if (outro) recusar(`O mesmo problema já está aberto em ${outro.numero}.`); if (a.estado === 'resolvido') reabrirNoFeedsm(e, a, ctx); novoCiclo(a, ctx); Object.assign(a, { silenciado: null, furaSilencio: true }); registrar(e, ctx, a.id, 'reaberto', 'Reaberto. O escalonamento recomeçou.'); return; }
    case 'alerta.separar': { const a = vivo(c.id); a.principalId = null; if (a.estado === 'disparado') a.cicloInicioEm = iso(ctx.agora); registrar(e, ctx, a.id, 'agrupado', 'Separado do alerta principal. Tem escalonamento próprio agora.'); return; }
    case 'alerta.incidente': {
      const a = vivo(c.id);
      if (!e.config.feedsm.ativo) recusar('Ligue a integração com o FeedSM em Configurações.');
      if (a.incidente || a.enviadoAoFeedsm) recusar('Este alerta já foi enviado ao FeedSM.');
      enfileirar(e, a, 'disparado', ctx);
      return;
    }
    case 'sala.abrir': {
      const s = { id: ctx.id(), titulo: c.titulo, estado: 'aberta' as const, link: c.link, comandanteId: eu, criadaEm: iso(ctx.agora), criadaPorId: eu, encerradaEm: null, notas: [], resumo: '', causa: '', acoes: [] };
      e.salas.push(s);
      alertas(c.alertaIds).forEach((a) => { a.salaId = s.id; registrar(e, ctx, a.id, 'sala', `Entrou na sala de crise ${s.titulo}.`); });
      return s.id;
    }
    case 'sala.editar': Object.assign(sala(c.id), { titulo: c.titulo, link: c.link, comandanteId: c.comandanteId }); return;
    case 'sala.anotar': sala(c.id).notas.push({ id: ctx.id(), em: iso(ctx.agora), autorId: eu, texto: c.texto }); return;
    case 'sala.vincular': { const s = sala(c.id); const a = achar(e.alertas, c.alertaId, 'O alerta'); a.salaId = c.dentro ? s.id : null; registrar(e, ctx, a.id, 'sala', c.dentro ? `Entrou na sala de crise ${s.titulo}.` : `Saiu da sala de crise ${s.titulo}.`); return; }
    case 'sala.situacao': { const s = sala(c.id); s.estado = c.aberta ? 'aberta' : 'encerrada'; s.encerradaEm = c.aberta ? null : iso(ctx.agora); return; }
    case 'sala.posIncidente': Object.assign(sala(c.id), { resumo: c.resumo, causa: c.causa, acoes: c.acoes }); return;
    case 'plantao.assumir': {
      const k = achar(e.escalas, c.escalaId, 'A escala');
      if (plantaoEm(k, e, ctx.agora)?.pessoaId === eu) recusar('Você já está de plantão nesta escala.');
      e.substituicoes.push({ id: ctx.id(), escalaId: k.id, pessoaId: eu, de: iso(ctx.agora), ate: iso(ctx.agora + c.horas * HORA), motivo: 'Assumiu o plantão', criadaPorId: eu, criadaEm: iso(ctx.agora) });
      return;
    }
    case 'substituicao.criar': achar(e.escalas, c.escalaId, 'A escala'); if (!achar(e.pessoas, c.pessoaId, 'A pessoa').ativa) recusar('Escolha uma pessoa com acesso ativo.'); e.substituicoes.push({ id: ctx.id(), escalaId: c.escalaId, pessoaId: c.pessoaId, de: c.de, ate: c.ate, motivo: c.motivo, criadaPorId: eu, criadaEm: iso(ctx.agora) }); return;
    case 'substituicao.excluir': e.substituicoes = e.substituicoes.filter((x) => x.id !== c.id); return;
    case 'perfil.salvar': {
      const ids = new Set(c.dados.contatos.map((x) => x.id));
      if ([...c.dados.regrasAlta, ...c.dados.regrasBaixa].some((r) => !ids.has(r.contatoId))) recusar('Uma regra aponta para um contato que não existe mais.');
      Object.assign(achar(e.pessoas, c.pessoaId, 'A pessoa'), c.dados);
      return;
    }
    case 'regra.mover': {
      const l = [...e.regras].sort((a, b) => a.ordem - b.ordem);
      const i = l.findIndex((x) => x.id === c.id);
      const j = c.para === 'cima' ? i - 1 : i + 1;
      if (i >= 0 && l[j]) [l[i], l[j]] = [l[j]!, l[i]!];
      l.forEach((x, n) => { x.ordem = n; });
      return;
    }
    case 'silencio.geral': e.config.silencioAte = c.minutos ? iso(ctx.agora + c.minutos * MINUTO) : null; e.config.silencioMotivo = c.minutos ? c.motivo : ''; return;
    case 'excluir': {
      const u = usos(e, c.colecao, c.id);
      if (u.length) recusar(`Ainda está em uso por ${u.slice(0, 3).join(', ')}${u.length > 3 ? ` e mais ${u.length - 3}` : ''}. Troque lá antes de excluir.`);
      const k = COLECAO[c.colecao];
      (e as Record<string, unknown>)[k] = (e[k] as { id: string }[]).filter((x) => x.id !== c.id);
      if (c.colecao === 'escala') e.substituicoes = e.substituicoes.filter((x) => x.escalaId !== c.id);
      return;
    }
    case 'config.salvar': e.config = { ...e.config, ...c.dados, feedsm: { ...e.config.feedsm, ...c.dados.feedsm, temCredencial: e.config.feedsm.temCredencial && hostDe(c.dados.feedsm.url) === hostDe(e.config.feedsm.url) } }; return;
    case 'pessoa.salvar': {
      const outra = e.pessoas.find((p) => p.email.toLowerCase() === c.dados.email && p.id !== c.dados.id);
      if (outra) recusar(`${outra.nome} já usa este e-mail.`);
      const atual = e.pessoas.find((p) => p.id === c.dados.id);
      if (atual?.papel === 'administrador' && (c.dados.papel !== 'administrador' || !c.dados.ativa) && !e.pessoas.some((p) => p.id !== atual.id && p.ativa && p.papel === 'administrador')) recusar('Esta é a única conta de administrador. Promova outra pessoa antes.');
      if (atual) Object.assign(atual, c.dados);
      else e.pessoas.push({ ...c.dados, contatos: [], regrasAlta: [], regrasBaixa: [], silencio: { ativo: false, de: '22:00', ate: '07:00', modo: 'segurar' } });
      return;
    }
    default: {
      const k = c.tipo.split('.')[0] as keyof typeof COLECAO;
      const l = e[COLECAO[k]] as { id: string; nome: string }[];
      if (k !== 'regra' && l.some((x) => x.id !== c.dados.id && x.nome.toLowerCase() === c.dados.nome.toLowerCase())) recusar('Já existe um cadastro com este nome.');
      const atual = l.find((x) => x.id === c.dados.id);
      if (atual) { if (c.tipo === 'origem.salvar' && c.dados.conector !== (atual as unknown as { conector: string }).conector) recusar('A ferramenta de uma origem não muda. Crie outra origem.'); Object.assign(atual, c.dados); return c.dados.id; }
      const extra = k === 'origem' ? { temAssinatura: false, final: '', ultimoSinalEm: null, recebidos: 0, criadaEm: iso(ctx.agora) } : k === 'canal' ? { temSegredo: false, ultimoTeste: null } : {};
      l.push({ ...c.dados, ...extra });
      return c.dados.id;
    }
  }
}

/**
 * Valida, confere permissão e aplica um comando numa cópia do estado.
 *
 * @returns O estado novo, ou a frase que a tela mostra.
 */
export function aplicar(estado: Estado, comando: unknown, ctx: Contexto): Resultado {
  const v = EsquemaComando.safeParse(limparTudo(comando));
  if (!v.success) {
    const campos: Record<string, string> = {};
    for (const i of v.error.issues) campos[i.path.filter((x) => x !== 'dados').join('.')] ??= i.message;
    return { ok: false, erro: Object.values(campos)[0] ?? 'Confira os campos.', campos };
  }
  const nao = impedimento(estado, ctx.atorId, v.data as Comando);
  if (nao) return { ok: false, erro: nao };
  const e = structuredClone(estado);
  try {
    conferirReferencias(e, v.data as Comando);
    const x = executar(e, v.data, ctx);
    return { ok: true, estado: e, ...(x ? { id: x } : {}) };
  } catch (erro) {
    if (erro instanceof Recusa) return { ok: false, erro: erro.message };
    throw erro;
  }
}
