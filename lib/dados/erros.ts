/** Erros que o servidor pode mostrar à pessoa. O resto é falha interna. */
export class AcessoNegado extends Error {
  constructor(mensagem = 'Você não tem permissão para isto.') { super(mensagem); this.name = 'AcessoNegado'; }
}
export class Conflito extends Error {
  constructor(mensagem: string) { super(mensagem); this.name = 'Conflito'; }
}

/** Traduz o erro do Postgres. Nunca repassa a mensagem original, que pode trazer dado da linha. */
export function traduzir(erro: unknown): unknown {
  const e = erro as { code?: string; constraint_name?: string };
  if (e.code === '42501') return new AcessoNegado();
  if (e.code === '23505') return new Conflito(e.constraint_name === 'alertas_aberto_por_chave' ? 'Já existe um alerta aberto para o mesmo problema.' : e.constraint_name === 'pessoas_email' ? 'Outra pessoa já usa este e-mail.' : 'Este registro já existe. Atualize a página.');
  if (e.code === '23503') return new Conflito('Isto ainda está em uso ou não existe mais. Atualize a página.');
  if (e.code === '55P03') return new Conflito('O sistema está ocupado. Tente de novo.');
  return erro;
}
