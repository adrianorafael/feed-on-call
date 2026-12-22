/** O que as Server Actions fazem, sem sessão nem Next: assim dá para testar com dados em memória. */
import 'server-only';
import { z } from 'zod';
import type { Resposta, Segredos } from '@/components/plantao';
import type { Ator, Dados } from '@/lib/dados/contrato';
import { aplicar } from '@/lib/dominio/comandos';
import { conector } from '@/lib/dominio/conectores/catalogo';
import { mensagemDe } from '@/lib/dominio/mensagens';
import { MEIOS_DE_GRUPO, iso, type Meio, type Pessoa } from '@/lib/dominio/tipos';
import { criarAlerta } from '@/lib/dominio/alertas';
import { cifrar } from '@/lib/seguranca/cifra';
import type { Pedir } from '@/lib/seguranca/saida';
import { resumo, segredoNovo } from '@/lib/seguranca/segredo';
import { SEGREDO_DO_MEIO, enviarAviso } from './envio';
import { segredosDoCanal } from './motor';

export type AtorPessoa = Extract<Ator, { tipo: 'pessoa' }>;
export type DepsDeComando = { dados: Dados; ator: AtorPessoa; chave?: Buffer; urlBase: string; pedir?: Pedir };

const Id = z.string().min(1).max(64);
const SO_ADMIN = { ok: false, erro: 'Só um administrador mexe em credencial.' } as const;
const INVALIDO = { ok: false, erro: 'Confira os campos.' } as const;

export async function executarComando(comando: unknown, d: DepsDeComando): Promise<Resposta> {
  return d.dados.transacionar<Resposta>(d.ator, (e, ctx) => {
    const r = aplicar(e, comando, ctx);
    return r.ok ? { estado: r.estado, resultado: { ok: true, ...(r.id ? { id: r.id } : {}) } } : { estado: null, resultado: r };
  });
}

/** Lê o estado como a pessoa e confere o papel. O banco confere de novo pela RLS. */
async function comoAdmin(d: DepsDeComando) {
  const estado = await d.dados.carregar(d.ator);
  const eu: Pessoa | undefined = estado.pessoas.find((p) => p.id === d.ator.pessoaId && p.ativa);
  return eu?.papel === 'administrador' ? estado : null;
}

export async function gerarCredenciais(origemId: unknown, assinatura: unknown, d: DepsDeComando): Promise<Resposta & { segredos?: Segredos }> {
  const id = Id.safeParse(origemId);
  const a = z.string().trim().min(8, 'O segredo é curto demais.').max(500).optional().safeParse(assinatura || undefined);
  if (!id.success) return INVALIDO;
  if (!a.success) return { ok: false, erro: 'O segredo da assinatura precisa ter de 8 a 500 caracteres.' };
  const estado = await comoAdmin(d);
  if (!estado) return SO_ADMIN;
  const origem = estado.origens.find((o) => o.id === id.data);
  if (!origem) return { ok: false, erro: 'A origem não existe mais. Atualize a página.' };
  if (a.data && conector(origem.conector).credencial !== 'assinatura') return { ok: false, erro: 'Esta ferramenta não usa segredo de assinatura.' };
  const assinaturaCifrada = a.data ? cifrar(a.data, `origem:${origem.id}`, d.chave) : null;
  // O endereço já está na ferramenta e a pessoa só cola o segredo: ele não pode mudar agora.
  if (assinaturaCifrada && origem.final) {
    await d.dados.gravarAssinaturaDaOrigem(d.ator, origem.id, assinaturaCifrada);
    return { ok: true, segredos: { feito: 'Segredo da assinatura guardado. O endereço continua o mesmo.' } };
  }
  const identificador = segredoNovo();
  const token = segredoNovo();
  await d.dados.gravarCredenciaisDaOrigem(d.ator, origem.id, { identificadorHash: resumo(identificador), tokenHash: resumo(token), assinaturaCifrada, final: identificador.slice(-4) });
  return { ok: true, segredos: { endereco: `${d.urlBase}/api/v1/entrada/${identificador}`, token, feito: 'O endereço e o token anteriores deixaram de valer.' } };
}

export async function guardarSegredoDoCanal(canalId: unknown, segredos: unknown, d: DepsDeComando): Promise<Resposta> {
  const id = Id.safeParse(canalId);
  const s = z.record(z.string().regex(/^[a-zA-Z]{1,40}$/), z.string().trim().max(2_000)).safeParse(segredos);
  if (!id.success || !s.success) return INVALIDO;
  const estado = await comoAdmin(d);
  if (!estado) return SO_ADMIN;
  const canal = estado.canais.find((c) => c.id === id.data);
  if (!canal) return { ok: false, erro: 'O canal não existe mais. Atualize a página.' };
  const campo = SEGREDO_DO_MEIO[canal.meio];
  const cheios = Object.fromEntries(Object.entries(s.data).filter(([, v]) => v));
  if (!cheios[campo]) return { ok: false, erro: 'Preencha a credencial.', campos: { [campo]: 'Preencha a credencial.' } };
  if (campo === 'url' && !(URL.canParse(cheios[campo]) && new URL(cheios[campo]).protocol === 'https:')) return { ok: false, erro: 'Use um endereço que comece com https://.', campos: { url: 'Use um endereço que comece com https://.' } };
  await d.dados.gravarSegredoDoCanal(d.ator, canal.id, cifrar(JSON.stringify(cheios), `canal:${canal.id}`, d.chave));
  return { ok: true };
}

const DESTINO: Partial<Record<Meio, RegExp>> = { sms: /^\+[1-9]\d{7,14}$/, voz: /^\+[1-9]\d{7,14}$/, whatsapp: /^\+[1-9]\d{7,14}$/, telegram: /^-?\d{5,20}$/, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ };

export async function testarCanal(canalId: unknown, destino: unknown, d: DepsDeComando): Promise<Resposta> {
  const id = Id.safeParse(canalId);
  const para = z.string().trim().max(254).safeParse(destino ?? '');
  if (!id.success || !para.success) return INVALIDO;
  const estado = await comoAdmin(d);
  if (!estado) return SO_ADMIN;
  const canal = estado.canais.find((c) => c.id === id.data);
  if (!canal) return { ok: false, erro: 'O canal não existe mais. Atualize a página.' };
  const forma = DESTINO[canal.meio];
  if (!(MEIOS_DE_GRUPO as readonly string[]).includes(canal.meio) && forma && !forma.test(para.data)) return { ok: false, erro: 'Confira para onde mandar o teste.', campos: { destino: 'Confira o formato deste contato.' } };
  if (!(await d.dados.dentroDoLimite(`teste:${d.ator.pessoaId}`, 10, 600))) return { ok: false, erro: 'Muitos testes seguidos. Espere alguns minutos.' };
  const agora = Date.now();
  const amostra = criarAlerta({ agora, atorId: null, id: () => 'teste', numero: () => 'TESTE' }, { titulo: 'Teste do Feed on-call. Não é um alerta de verdade.', prioridade: 'P4' });
  const r = await enviarAviso({ id: `teste.${canal.id}.${agora}`, meio: canal.meio, destino: para.data, config: canal.config, segredos: await segredosDoCanal(d, canal.id), mensagem: mensagemDe(amostra, '', '', d.urlBase) }, d.pedir);
  await d.dados.transacionar(d.ator, (e, ctx) => {
    const c = e.canais.find((x) => x.id === canal.id);
    if (c) c.ultimoTeste = { em: iso(ctx.agora), ok: r.ok, detalhe: r.ok ? 'Aceito pelo provedor' : r.erro };
    return { estado: c ? e : null, resultado: null };
  });
  return r.ok ? { ok: true } : r;
}

export async function guardarCredencialDoFeedsm(token: unknown, d: DepsDeComando): Promise<Resposta> {
  const t = z.string().trim().regex(/^[\w.~+/=-]{20,200}$/).safeParse(token);
  if (!t.success) return { ok: false, erro: 'Este token não parece certo. Copie de novo do FeedSM.' };
  if (!(await comoAdmin(d))) return SO_ADMIN;
  await d.dados.gravarCredencialDoFeedsm(d.ator, cifrar(t.data, 'feedsm', d.chave));
  return { ok: true };
}
