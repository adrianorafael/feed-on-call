/**
 * Contrato entre a persistência (lib/dados/index.ts) e quem a usa
 * (lib/servidor/*). Nenhuma regra de negócio mora aqui: a regra é de lib/dominio.
 */
import type { Contexto, Estado } from '@/lib/dominio/tipos';

/** `pessoa` roda com RLS da pessoa; `motor` é o papel oncall_motor. */
export type Ator = { tipo: 'pessoa'; usuarioId: string; pessoaId: string } | { tipo: 'motor' };

export type OrigemAutenticavel = {
  id: string; conector: string; ativa: boolean; exigeToken: boolean;
  /** SHA-256 em hex. */
  tokenHash: string | null;
  /** Segredo de assinatura cifrado (AES-256-GCM, AAD `origem:<id>`). */
  assinaturaCifrada: string | null;
  /** Tópico do SNS já confirmado, só no CloudWatch. */
  topico: string | null;
};

export interface Dados {
  /** Estado que o ator pode ver. Contato alheio vem mascarado para quem não administra. */
  carregar(ator: Ator): Promise<Estado>;
  /**
   * Trava, carrega, chama `f` e grava a diferença na mesma transação. `f` pode
   * mudar o estado recebido ou devolver outro. `estado: null` desiste sem gravar.
   */
  transacionar<T>(ator: Ator, f: (estado: Estado, ctx: Contexto) => { estado: Estado | null; resultado: T }): Promise<T>;

  /** Liga o usuário do Supabase à pessoa ativa de mesmo e-mail e devolve o id dela. */
  vincularPessoa(usuarioId: string): Promise<string | null>;
  /** Usado só no servidor antes de mandar o código; a resposta à tela é sempre neutra. */
  emailAtivo(email: string): Promise<boolean>;

  origemPorIdentificador(identificadorHash: string): Promise<OrigemAutenticavel | null>;
  gravarCredenciaisDaOrigem(ator: Ator, origemId: string, c: { identificadorHash: string; tokenHash: string; assinaturaCifrada: string | null; final: string }): Promise<void>;

  /** Guarda só o segredo de assinatura. Endereço e token continuam valendo. */
  /** Amarra a origem ao primeiro tópico do SNS confirmado. Falso quando já é de outro. */
  fixarTopicoDaOrigem(origemId: string, topico: string): Promise<boolean>;
  /** Quando o motor rodou pela última vez; nulo antes da primeira. */
  ultimoTique(): Promise<string | null>;
  gravarAssinaturaDaOrigem(ator: Ator, origemId: string, assinaturaCifrada: string): Promise<void>;

  /** Segredos cifrados do canal, AAD `canal:<id>`. Só o motor lê. */
  segredoDoCanal(canalId: string): Promise<string | null>;
  gravarSegredoDoCanal(ator: Ator, canalId: string, cifrado: string): Promise<void>;
  /** Credencial do FeedSM (token do webhook de entrada e segredo da assinatura), AAD `feedsm`. */
  credencialDoFeedsm(): Promise<string | null>;
  gravarCredencialDoFeedsm(ator: Ator, cifrado: string): Promise<void>;

  /** Conta a chamada na janela; false quando passou do máximo. */
  dentroDoLimite(chave: string, maximo: number, janelaSeg: number): Promise<boolean>;
  /** Grava a chave de idempotência; false quando já existia. */
  primeiraVez(chave: string): Promise<boolean>;
}
